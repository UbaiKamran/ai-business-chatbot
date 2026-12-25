"""Paths, environment settings and client configs."""
import json
import os
import re
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

CLIENTS_DIR = ROOT / "clients"
STORAGE_DIR = Path(os.getenv("STORAGE_DIR", ROOT / "storage"))
DB_PATH = Path(os.getenv("DB_PATH", STORAGE_DIR / "chatbot.db"))

CLIENT_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,48}[a-z0-9]")

DEFAULTS = {
    "relevance_threshold": 0.7,  # cosine distance: lower is stricter
    "top_k": 8,
    "max_message_length": 500,
    "rate_limit_per_minute": 10,
    "allowed_origins": [],
    "lead_note": "",
}


def load_client(client_id: str) -> dict | None:
    """Return the client's config, or None if there is no such client."""
    if not CLIENT_ID.fullmatch(client_id):
        return None
    path = CLIENTS_DIR / client_id / "config.json"
    if not path.is_file():
        return None
    return DEFAULTS | json.loads(path.read_text(encoding="utf-8"))


def client_names() -> dict[str, str]:
    """Client id -> business name, for every valid client folder."""
    configs = {p.parent.name: load_client(p.parent.name) for p in sorted(CLIENTS_DIR.glob("*/config.json"))}
    return {client_id: config["business_name"] for client_id, config in configs.items() if config}


def all_allowed_origins() -> set[str]:
    origins = set()
    for path in CLIENTS_DIR.glob("*/config.json"):
        origins.update((load_client(path.parent.name) or {}).get("allowed_origins", []))
    return origins
