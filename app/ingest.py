"""Load a client's documents into ChromaDB.

Usage: python -m app.ingest <client_id>
"""
import hashlib
import re
import sys
from collections import Counter

import requests
from bs4 import BeautifulSoup
from pypdf import PdfReader

from .config import CLIENTS_DIR, load_client
from .store import get_collection, mark_ingested

MAX_CHARS = 900  # the embedding model reads about 256 tokens


# Every parser returns text in which headings are marked "# Heading".

def parse_txt(text: str) -> str:
    """Treat short ALL CAPS lines as headings."""
    lines = []
    for line in text.splitlines():
        line = line.strip()
        is_heading = line.isupper() and 3 < len(line) <= 80
        lines.append(f"# {line.capitalize()}" if is_heading else line)
    return "\n".join(lines)


def parse_pdf(path) -> str:
    """Treat lines in a larger font than the body text as headings."""
    pieces = []

    def visit(text, cm, tm, font, size):
        if text:
            pieces.append((text, round(size * abs(tm[3] or 1), 1)))

    for page in PdfReader(path).pages:
        page.extract_text(visitor_text=visit)
        pieces.append(("\n", 0))

    lines, current, current_size = [], "", 0
    for text, size in pieces:
        for part in re.split(r"(\n)", text):
            if part == "\n":
                if current.strip():
                    lines.append((current.strip(), current_size))
                current, current_size = "", 0
            elif part.strip():
                current += part
                current_size = max(current_size, size)
    if current.strip():
        lines.append((current.strip(), current_size))
    if not lines:
        return ""

    sizes = Counter()
    for line, size in lines:
        sizes[size] += len(line)
    body = sizes.most_common(1)[0][0]
    return "\n".join(
        f"# {line}" if size > body * 1.15 and len(line) <= 120 else line for line, size in lines
    )


def parse_html(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "nav", "footer", "noscript", "form", "svg"]):
        tag.decompose()
    lines = []
    for tag in soup.find_all(["h1", "h2", "h3", "h4", "p", "li", "tr", "dt", "dd"]):
        if tag.find_parent(["p", "li", "tr"]):
            continue  # already included in its parent's text
        text = tag.get_text(" ", strip=True)
        if text:
            lines.append(f"# {text}" if re.fullmatch(r"h[1-4]", tag.name) else text)
    return "\n".join(lines)


def chunk(text: str, source: str) -> list[dict]:
    """Split at headings, then split long sections at line breaks."""
    sections, title, lines = [], "", []
    for line in text.splitlines():
        heading = re.match(r"#{1,6}\s+(.+)", line)
        if heading:
            sections.append((title, lines))
            title, lines = heading.group(1).strip(), []
        elif line.strip():
            lines.append(line.strip())
    sections.append((title, lines))

    chunks = []
    for title, lines in sections:
        title = title or source
        parts, current = [], ""
        for line in lines:
            # Break up a single very long paragraph at sentence ends.
            for piece in re.split(r"(?<=[.!?])\s+", line) if len(line) > MAX_CHARS else [line]:
                if current and len(current) + len(piece) > MAX_CHARS:
                    parts.append(current)
                    current = ""
                current += ("\n" if current else "") + piece
        if current:
            parts.append(current)
        for part in parts:
            body = f"{title}\n{part}"
            chunk_id = hashlib.sha256(f"{source}\n{body}".encode()).hexdigest()[:32]
            chunks.append({"id": chunk_id, "text": body, "source": source, "section": title})
    return chunks


def load_documents(client_id: str) -> tuple[list[dict], set[str]]:
    """Return all chunks, plus the sources that could not be read."""
    data_dir = CLIENTS_DIR / client_id / "data"
    chunks, failed = [], set()

    def add(source, read):
        try:
            new = chunk(read(), source)
            if not new:
                raise ValueError("no text found (scanned PDFs are not supported)")
            chunks.extend(new)
            print(f"  {source}: {len(new)} chunks")
        except Exception as error:
            failed.add(source)
            print(f"  FAILED {source}: {error}")

    def fetch(url):
        response = requests.get(url, timeout=15, headers={"User-Agent": "Mozilla/5.0 (site-ingest)"})
        response.raise_for_status()
        return parse_html(response.text)

    for path in sorted(data_dir.rglob("*")):
        source = path.relative_to(data_dir).as_posix()
        kind = path.suffix.lower()
        if source == "urls.txt":
            for url in path.read_text(encoding="utf-8-sig").splitlines():
                url = url.strip()
                if url and not url.startswith("#"):
                    add(url, lambda: fetch(url))
        elif kind == ".md":
            add(source, lambda: path.read_text(encoding="utf-8-sig"))
        elif kind == ".txt":
            add(source, lambda: parse_txt(path.read_text(encoding="utf-8-sig")))
        elif kind == ".pdf":
            add(source, lambda: parse_pdf(path))
    return chunks, failed


def ingest(client_id: str) -> bool:
    if load_client(client_id) is None:
        print(f"No client '{client_id}'. Expected clients/{client_id}/config.json")
        return False
    print(f"Ingesting {client_id}")
    chunks, failed = load_documents(client_id)
    chunks = list({c["id"]: c for c in chunks}.values())
    collection = get_collection(client_id)

    # Add or update current chunks, then remove old ones. If a source could not
    # be read this time, keep what was stored for it.
    if chunks:
        collection.upsert(
            ids=[c["id"] for c in chunks],
            documents=[c["text"] for c in chunks],
            metadatas=[{"source": c["source"], "section": c["section"]} for c in chunks],
        )
    current = {c["id"] for c in chunks}
    stored = collection.get(include=["metadatas"])
    old = [
        id_ for id_, meta in zip(stored["ids"], stored["metadatas"])
        if id_ not in current and meta["source"] not in failed
    ]
    if old:
        collection.delete(ids=old)
    mark_ingested()
    print(f"Done: {collection.count()} chunks stored, {len(old)} old chunks removed")
    return not failed


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(0 if ingest(sys.argv[1]) else 1)
