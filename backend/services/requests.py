from contextlib import contextmanager
from threading import Lock


class DuplicateRequest(Exception):
    pass


class RequestGate:
    """Reject identical concurrent work in this single-process local service."""
    def __init__(self):
        self._lock = Lock()
        self._active = set()

    @contextmanager
    def claim(self, key):
        with self._lock:
            if key in self._active:
                raise DuplicateRequest
            self._active.add(key)
        try:
            yield
        finally:
            with self._lock:
                self._active.remove(key)
