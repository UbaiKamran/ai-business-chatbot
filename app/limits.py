"""In-memory rate limiting. Run the server with one worker process."""
import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException

_hits: dict[tuple, deque] = defaultdict(deque)
_lock = Lock()


def check_rate(key: tuple, limit: int, window: int = 60):
    now = time.monotonic()
    with _lock:
        if len(_hits) > 10_000:  # forget idle visitors
            for old in [k for k, v in _hits.items() if not v or v[-1] < now - window]:
                del _hits[old]
        hits = _hits[key]
        while hits and hits[0] < now - window:
            hits.popleft()
        if len(hits) >= limit:
            raise HTTPException(429, "You're sending messages quickly. Please wait a minute and try again.")
        hits.append(now)
