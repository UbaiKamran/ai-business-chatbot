"""Opens the demo: loads the documents, starts the server and shows the website.
Double-click start.bat to run this."""
import os
import re
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".env"
PORT = 8100
SITE = f"http://localhost:{PORT}"
os.chdir(ROOT)


def is_ours() -> bool:
    try:
        return b"business-chat" in urllib.request.urlopen(f"http://127.0.0.1:{PORT}/widget.js", timeout=3).read()
    except OSError:
        return False


def check_settings():
    text = ENV.read_text(encoding="utf-8-sig") if ENV.exists() else ""
    key = re.search(r"^\s*GROQ_API_KEY\s*=\s*(\S+)", text, re.M)
    if not key or key[1].startswith("your_"):
        sys.exit("The file .env needs your Groq key. Copy .env.example to .env, add the key, then open start.bat again.")
    if not re.search(r"^\s*ADMIN_PASSWORD\s*=\s*\S+", text, re.M):
        print("Choose a password for your admin page (8 or more letters, numbers, - or _).")
        print("Press Enter to skip. The admin page then stays off.")
        while password := input("Password: ").strip():
            if re.fullmatch(r"[A-Za-z0-9_-]{8,}", password):
                with ENV.open("a", encoding="utf-8") as file:
                    file.write(("" if not text or text.endswith("\n") else "\n") + f"ADMIN_PASSWORD={password}\n")
                print("Saved in .env.\n")
                break
            print("Please use at least 8 letters, numbers, - or _.")


def open_when_ready():
    for _ in range(120):
        if is_ours():
            print(f"\nWebsite:    {SITE}\nAdmin page: {SITE}/admin\n\nKeep this window open. Close it to stop the website.")
            webbrowser.open(SITE)
            return
        time.sleep(0.5)


if is_ours():
    print("The website is already running. Opening it.")
    webbrowser.open(SITE)
    sys.exit()
with socket.socket() as probe:
    if probe.connect_ex(("127.0.0.1", PORT)) == 0:
        sys.exit(f"Another program is using port {PORT}. Close it, then open start.bat again.")

check_settings()
print("Starting. This takes a few seconds.\n")

import uvicorn  # noqa: E402

from app.config import client_names  # noqa: E402
from app.ingest import ingest  # noqa: E402

for client_id in client_names():
    ingest(client_id)
threading.Thread(target=open_when_ready, daemon=True).start()
uvicorn.run("app.main:app", host="127.0.0.1", port=PORT, log_level="warning")
