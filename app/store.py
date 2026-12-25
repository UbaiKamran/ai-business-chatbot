"""ChromaDB access. Each client has its own collection."""
from functools import lru_cache
from threading import Lock

import chromadb
from chromadb.api.shared_system_client import SharedSystemClient
from chromadb.config import Settings
from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2

from .config import STORAGE_DIR


MARKER = STORAGE_DIR / "last_ingest"
_open = {"client": None, "version": None}
_lock = Lock()


def _client():
    """Open the database, and reopen it after an ingest by another process.
    Without this a running server would keep using its old index."""
    version = MARKER.stat().st_mtime_ns if MARKER.exists() else 0
    with _lock:
        if _open["client"] is None or _open["version"] != version:
            SharedSystemClient.clear_system_cache()
            _open["client"] = chromadb.PersistentClient(
                path=str(STORAGE_DIR / "chroma"), settings=Settings(anonymized_telemetry=False)
            )
            _open["version"] = version
        return _open["client"]


def mark_ingested():
    MARKER.write_text("The server reloads its index when this file changes.\n")


@lru_cache
def _embedder():
    return ONNXMiniLM_L6_V2()  # one shared instance, so the model loads once


def get_collection(client_id: str):
    return _client().get_or_create_collection(
        f"client_{client_id}",
        embedding_function=_embedder(),
        configuration={"hnsw": {"space": "cosine"}},
    )


def search(client_id: str, queries: list[str], top_k: int) -> list[dict]:
    """Return the closest chunks over all queries, best first."""
    collection = get_collection(client_id)
    if collection.count() == 0:
        return []
    found = collection.query(query_texts=queries, n_results=top_k)
    best = {}
    for ids, docs, metas, distances in zip(
        found["ids"], found["documents"], found["metadatas"], found["distances"]
    ):
        for id_, doc, meta, distance in zip(ids, docs, metas, distances):
            if id_ not in best or distance < best[id_]["distance"]:
                best[id_] = {"text": doc, "distance": distance, **meta}
    return sorted(best.values(), key=lambda c: c["distance"])[:top_k]
