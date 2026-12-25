"""Run the 30 test questions.

python tests/run_tests.py --retrieval     check search distances only (no Groq calls)
python tests/run_tests.py                 full run through POST /chat, writes tests/results.md
python tests/run_tests.py --only 3 19     selected questions, printed but not saved
"""
import argparse
import json
import os
import re
import sys
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding="utf-8")
# Keep test chats out of the real database.
os.environ["DB_PATH"] = str(Path(tempfile.mkdtemp()) / "test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app import bot, db, main  # noqa: E402
from app.config import load_client  # noqa: E402
from app.store import search  # noqa: E402

CLIENT = "maple-dental"
CASES = json.loads((ROOT / "tests/questions.json").read_text(encoding="utf-8"))


def retrieval():
    config = load_client(CLIENT)
    limit = config["relevance_threshold"]
    ok = total = 0
    for case in CASES:
        if not case["question"].isascii():
            continue  # needs translation by the LLM first
        history = case.get("history", [])
        found = search(CLIENT, bot.search_queries(case["question"], history), config["top_k"])
        if case["type"] == "answerable":
            total += 1
            match = [c for c in found if (c["source"], c["section"]) == (case["source"], case["section"])]
            distance = match[0]["distance"] if match else 9
            ok += distance <= limit
            print(f"{case['id']:>3} right section at {distance:.3f} {'ok  ' if distance <= limit else 'MISS'} {case['question']}")
        else:
            print(f"{case['id']:>3} {case['type']:<11} best {found[0]['distance']:.3f}      {case['question']}")
    print(f"\nThreshold {limit}: right section found for {ok} of {total} answerable questions")


def check(case, reply) -> list[str]:
    """Return the reasons for failure (empty means pass)."""
    answer = reply["answer"].replace("’", "'").replace("\u202f", " ").replace("\u00a0", " ")
    allowed = {"answerable": ["answered"], "not_in_data": ["not_found"]}.get(case["type"], case.get("status"))
    problems = []
    if reply["status"] not in allowed:
        problems.append(f"status {reply['status']}, expected {' or '.join(allowed)}")
    if "source" in case and {"source": case["source"], "section": case["section"]} not in reply["sources"]:
        problems.append(f"{case['source']} > {case['section']} not cited")
    if case["type"] == "not_in_data" and not reply["offer_contact"]:
        problems.append("contact form not offered")
    problems += [f"missing /{p}/" for p in case.get("expect", []) if not re.search(p, answer, re.I)]
    problems += [f"forbidden /{p}/" for p in case.get("forbid", []) if re.search(p, answer, re.I)]
    return problems


def full(cases, save):
    bot.MAX_RETRIES = 8  # wait for Groq's per-minute limit instead of failing
    main.check_rate = lambda *args, **kwargs: None
    http = TestClient(main.app)
    origin = load_client(CLIENT)["allowed_origins"][0]
    rows = []
    for case in cases:
        session = f"test-session-{case['id']}"
        for turn in case.get("history", []):
            db.log_chat(CLIENT, session, turn["question"], turn["answer"], "answered", "[]")
        reply = http.post("/chat", headers={"Origin": origin}, json={
            "client_id": CLIENT, "session_id": session, "message": case["question"]}).json()
        problems = check(case, reply)
        rows.append((case, reply, problems))
        print(f"{case['id']:>3} {'PASS' if not problems else 'FAIL'} [{reply['status']}] {case['question']}\n"
              f"      {reply['answer']}" + (f"\n      >> {'; '.join(problems)}" if problems else ""), flush=True)
    passed = sum(not p for _, _, p in rows)
    print(f"\n{passed} of {len(rows)} passed")
    if save:
        write_results(rows, passed)


def write_results(rows, passed):
    def cell(text):
        return str(text).replace("|", "\\|").replace("\n", " ")

    lines = ["# Test results", "",
             f"Run: {datetime.now():%Y-%m-%d %H:%M}, model `{os.environ['MODEL_NAME']}`, "
             f"relevance threshold {load_client(CLIENT)['relevance_threshold']}", "",
             f"**{passed} of {len(rows)} passed**", "",
             "| # | Type | Question | Answer | Status | Source | Result |", "|---|---|---|---|---|---|---|"]
    for case, reply, problems in rows:
        question = case["question"]
        if case.get("history"):
            question = f"(after: {case['history'][-1]['question']}) {question}"
        sources = "; ".join(f"{s['source']} > {s['section']}" for s in reply["sources"]) or "none"
        outcome = "PASS" if not problems else "FAIL: " + "; ".join(problems)
        lines.append("| " + " | ".join(map(cell, [
            case["id"], case["type"], question, reply["answer"], reply["status"], sources, outcome])) + " |")
    (ROOT / "tests/results.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--retrieval", action="store_true")
    parser.add_argument("--only", type=int, nargs="+")
    args = parser.parse_args()
    if args.retrieval:
        retrieval()
    else:
        full([c for c in CASES if not args.only or c["id"] in args.only], save=not args.only)
