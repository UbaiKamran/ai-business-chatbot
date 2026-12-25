"""SQLite storage for chat logs and leads."""
import sqlite3
from contextlib import closing

from .config import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS chat_logs (
    id INTEGER PRIMARY KEY,
    client_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    status TEXT NOT NULL,
    sources TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_chat ON chat_logs (client_id, session_id, id);
CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY,
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    return connection


def init():
    with closing(connect()) as db:
        db.executescript(SCHEMA)


def log_chat(client_id, session_id, question, answer, status, sources):
    with closing(connect()) as db, db:
        db.execute(
            "INSERT INTO chat_logs (client_id, session_id, question, answer, status, sources)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (client_id, session_id, question, answer, status, sources),
        )


def recent_history(client_id, session_id, limit=3) -> list[dict]:
    """The last few successful exchanges, oldest first."""
    with closing(connect()) as db:
        rows = db.execute(
            "SELECT question, answer FROM chat_logs"
            " WHERE client_id = ? AND session_id = ? AND status != 'error'"
            " ORDER BY id DESC LIMIT ?",
            (client_id, session_id, limit),
        ).fetchall()
    return [dict(row) for row in reversed(rows)]


def add_lead(client_id, name, contact, message):
    """Only called after the visitor has given consent."""
    with closing(connect()) as db, db:
        db.execute("INSERT INTO leads (client_id, name, contact, message) VALUES (?, ?, ?, ?)",
                   (client_id, name, contact, message))


def leads(client_id) -> list[sqlite3.Row]:
    with closing(connect()) as db:
        return db.execute("SELECT * FROM leads WHERE client_id = ? ORDER BY id DESC", (client_id,)).fetchall()


def questions(client_id, unanswered=False, limit=200) -> list[sqlite3.Row]:
    only = " AND status = 'not_found'" if unanswered else ""
    with closing(connect()) as db:
        return db.execute(f"SELECT * FROM chat_logs WHERE client_id = ?{only} ORDER BY id DESC LIMIT ?",
                          (client_id, limit)).fetchall()


def counts(client_id) -> tuple[int, int, int]:
    """Number of leads, questions and unanswered questions."""
    with closing(connect()) as db:
        return tuple(db.execute(
            "SELECT (SELECT COUNT(*) FROM leads WHERE client_id = ?1), COUNT(*),"
            " COALESCE(SUM(status = 'not_found'), 0) FROM chat_logs WHERE client_id = ?1", (client_id,)).fetchone())
