"""Password-protected admin page: leads, recent questions, unanswered questions."""
import csv
import hmac
import io
import json
import os
import re
import secrets
import time
from html import escape
from urllib.parse import quote

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response

from . import db
from .config import client_names
from .limits import check_rate

router = APIRouter(prefix="/admin")

SESSION_SECONDS = 8 * 3600
_sessions: dict[str, float] = {}  # token -> expiry; restarting the server logs everyone out

HEADERS = {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; "
                               "frame-ancestors 'none'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}
TABS = {"leads": "Leads", "questions": "Recent questions", "unanswered": "Unanswered"}


def page(title: str, body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(
        f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>{escape(title)}</title><link rel="stylesheet" href="/admin/admin.css"></head>
<body>{body}</body></html>""", status_code=status, headers=HEADERS)


def signed_in(request: Request) -> bool:
    now = time.time()
    for token in [t for t, expiry in _sessions.items() if expiry < now]:
        _sessions.pop(token, None)
    return request.cookies.get("admin_session", "") in _sessions


def login_page(error: str = "", status: int = 200) -> HTMLResponse:
    message = f'<p class="error" role="alert">{escape(error)}</p>' if error else ""
    return page("Admin sign in", f"""<main class="login"><h1>Chatbot admin</h1>{message}
<form method="post" action="/admin/login"><label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button>Sign in</button></form></main>""", status)


@router.post("/login")
def login(request: Request, password: str = Form("", max_length=200)):
    expected = os.getenv("ADMIN_PASSWORD", "")
    if not expected:
        return login_page("Admin is turned off. Set ADMIN_PASSWORD in .env and restart the server.", 503)
    try:
        check_rate(("login", request.client.host), 5)
    except HTTPException:
        return login_page("Too many attempts. Please wait a minute.", 429)
    if not hmac.compare_digest(password.encode(), expected.encode()):
        return login_page("Wrong password.", 401)
    token = secrets.token_urlsafe(32)
    _sessions[token] = time.time() + SESSION_SECONDS
    response = RedirectResponse("/admin", 303)
    response.set_cookie("admin_session", token, max_age=SESSION_SECONDS, path="/admin", httponly=True,
                        samesite="strict", secure=request.url.scheme == "https")
    return response


@router.post("/logout")
def logout(request: Request):
    _sessions.pop(request.cookies.get("admin_session", ""), None)
    response = RedirectResponse("/admin", 303)
    response.delete_cookie("admin_session", path="/admin")
    return response


def table(headings: list[str], rows: list[list[str]], empty: str) -> str:
    """Cells must already be escaped."""
    if not rows:
        return f'<p class="empty">{empty}</p>'
    head = "".join(f'<th scope="col">{h}</th>' for h in headings)
    body = "".join("<tr>" + "".join(
        f'<td data-label="{h}">{cell}</td>' for h, cell in zip(headings, row)) + "</tr>" for row in rows)
    return f"<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def source_label(sources: str) -> str:
    return "<br>".join(escape(f"{s['source']}: {s['section']}") for s in json.loads(sources)) or "None"


@router.get("")
def dashboard(request: Request, client: str = "", tab: str = "leads"):
    if not signed_in(request):
        return login_page()
    names = client_names()
    if not names:
        return page("Admin", "<main><h1>No clients yet</h1></main>")
    if client not in names:
        client = next(iter(names))
    if tab not in TABS:
        tab = "leads"

    if tab == "leads":
        rows = [[escape(r["created_at"]), escape(r["name"]), escape(r["contact"]), escape(r["message"]) or "None"]
                for r in db.leads(client)]
        content = table(["Time (UTC)", "Name", "Phone or email", "Message"], rows,
                        "No leads yet. They appear here when a visitor sends the contact form in the chat.")
        if rows:
            content = f'<p><a class="button" href="/admin/leads.csv?client={quote(client)}">Export CSV</a></p>' + content
    else:
        rows = [[escape(r["created_at"]), escape(r["question"]), escape(r["answer"]),
                 f'<span class="status {escape(r["status"])}">{escape(r["status"].replace("_", " "))}</span>',
                 source_label(r["sources"])]
                for r in db.questions(client, unanswered=tab == "unanswered")]
        content = table(["Time (UTC)", "Question", "Answer", "Status", "Sources"], rows,
                        "Nothing here yet." if tab == "questions" else
                        "No unanswered questions. When the bot cannot find an answer, the question is listed here "
                        "so you know what to add to the documents.")

    options = "".join(f'<option value="{escape(c)}"{" selected" if c == client else ""}>{escape(n)}</option>'
                      for c, n in names.items())
    tabs = "".join(f'<a href="/admin?client={quote(client)}&amp;tab={key}"{" aria-current=page" if key == tab else ""}>'
                   f'{label} <b>{count}</b></a>'
                   for (key, label), count in zip(TABS.items(), db.counts(client)))
    return page(f"{names[client]} admin", f"""<header><h1>{escape(names[client])}</h1>
<form class="switch" action="/admin"><input type="hidden" name="tab" value="{tab}">
<label for="client">Client</label><select id="client" name="client">{options}</select><button>Show</button></form>
<form method="post" action="/admin/logout"><button class="quiet">Sign out</button></form></header>
<nav aria-label="Sections">{tabs}</nav><main>{content}</main>""")


def csv_safe(value: str) -> str:
    """Stop spreadsheet programs from running a visitor's text as a formula."""
    if value.lstrip()[:1] in ("=", "+", "-", "@") and not re.fullmatch(r"\+[\d\s().-]+", value):
        return "'" + value
    return value


@router.get("/leads.csv")
def export_leads(request: Request, client: str):
    if not signed_in(request):
        return RedirectResponse("/admin", 303)
    if client not in client_names():
        raise HTTPException(404, "Unknown client.")
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Time (UTC)", "Name", "Phone or email", "Message", "Consent"])
    for r in db.leads(client):
        writer.writerow([r["created_at"], *(csv_safe(r[k]) for k in ("name", "contact", "message")), "Yes"])
    # The BOM makes Excel read accents and other scripts correctly.
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers=HEADERS | {"Content-Disposition": f'attachment; filename="leads-{client}.csv"'})
