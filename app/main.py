"""FastAPI server."""
import json
import re

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import admin, bot, db
from .config import ROOT, all_allowed_origins, load_client
from .limits import check_rate

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware)
db.init()


@app.middleware("http")
async def cors(request: Request, call_next):
    """Browsers may call the API only from origins listed in a client config.
    client_for() also checks the origin against the specific client."""
    origin = request.headers.get("origin")
    allowed = origin in all_allowed_origins() if origin else False
    if request.method == "OPTIONS" and "access-control-request-method" in request.headers:
        response = Response(status_code=204 if allowed else 403)
    else:
        response = await call_next(request)
    if allowed and not request.url.path.startswith("/admin"):
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Methods"] = "GET, POST"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Vary"] = "Origin"
    return response


def client_for(client_id: str, request: Request) -> dict:
    config = load_client(client_id)
    if config is None:
        raise HTTPException(404, "Unknown client.")
    origin = request.headers.get("origin")
    if origin and origin not in config["allowed_origins"]:
        raise HTTPException(403, "This website is not allowed to use this chatbot.")
    return config


@app.get("/widget.js")
def widget_script():
    return FileResponse(ROOT / "widget/widget.js", media_type="text/javascript",
                        headers={"Cache-Control": "no-cache"})


@app.get("/widget-config/{client_id}")
def widget_config(client_id: str, request: Request):
    """Only the settings the widget needs."""
    config = client_for(client_id, request)
    return {key: config[key] for key in ("business_name", "colors", "welcome_message", "suggested_questions",
                                         "contact", "lead_note", "max_message_length")}


class ChatRequest(BaseModel):
    client_id: str = Field(max_length=50)
    session_id: str = Field(pattern=r"^[A-Za-z0-9-]{8,64}$")
    message: str


@app.post("/chat")
def chat(body: ChatRequest, request: Request):
    config = client_for(body.client_id, request)
    check_rate(("chat", request.client.host, body.client_id), config["rate_limit_per_minute"])
    message = body.message.strip()
    if not message:
        raise HTTPException(400, "Please type a question.")
    if len(message) > config["max_message_length"]:
        raise HTTPException(400, f"Please keep messages under {config['max_message_length']} characters.")

    history = db.recent_history(body.client_id, body.session_id)
    reply = bot.answer(body.client_id, config, message, history)
    db.log_chat(body.client_id, body.session_id, message, reply["answer"], reply["status"],
                json.dumps(reply["sources"], ensure_ascii=False))
    return reply


class LeadRequest(BaseModel):
    client_id: str = Field(max_length=50)
    name: str
    contact: str
    message: str = ""
    consent: bool


def is_phone_or_email(value: str) -> bool:
    if re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
        return True
    return bool(re.fullmatch(r"\+?[\d\s().-]+", value)) and 7 <= sum(c.isdigit() for c in value) <= 15


@app.post("/leads")
def create_lead(body: LeadRequest, request: Request):
    config = client_for(body.client_id, request)
    check_rate(("lead", request.client.host, body.client_id), 5)
    name, contact, message = (v.strip() for v in (body.name, body.contact, body.message))
    if not name or len(name) > 100:
        raise HTTPException(400, "Please enter your name (up to 100 characters).")
    if len(contact) > 150 or not is_phone_or_email(contact):
        raise HTTPException(400, "Please enter a valid phone number or email address.")
    if len(message) > 1000:
        raise HTTPException(400, "Please keep the message under 1000 characters.")
    if not body.consent:
        raise HTTPException(400, "Please tick the box so we may contact you.")
    db.add_lead(body.client_id, name, contact, message)
    return {"message": f"Thank you. {config['business_name']} has your request and will contact you. "
                       "Nothing is booked until the team confirms it with you."}


@app.get("/admin/admin.css")
def admin_css():
    return FileResponse(ROOT / "app/admin.css", media_type="text/css", headers={"Cache-Control": "no-cache"})


app.include_router(admin.router)


@app.get("/")
def home():
    return RedirectResponse("/demo/")


app.mount("/demo", StaticFiles(directory=ROOT / "demo", html=True))
