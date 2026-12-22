"""Limites por processo. O controle de volume não armazena IPs ou coordenadas."""
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
import json
import math
import threading
import time

MAX_SECONDS = 60   # tempo máximo de espera para uma operação
MAX_PAGES = 40     # número máximo de páginas de resultados de uma operação
MAX_EVENTS = 2000  # número máximo de eventos de uma operação
MAX_BYTES = 8 * 1024 * 1024 # tamanho máximo de resposta de uma operação
CACHE_BYTES = 24 * 1024 * 1024 # tamanho máximo do cache de respostas
REQUESTS_PER_MINUTE = 120 # número máximo de solicitações por minuto para um único processo
MAX_ACTIVE = 3  # preserva uma das quatro threads padrão do Waitress para a saúde


class LimitExceeded(Exception):
    """A resposta não pode ser entregue integralmente."""


class Busy(Exception):
    def __init__(self, delay):
        self.delay = max(1, math.ceil(delay))


def retry_seconds(value):
    """Normaliza Retry-After em segundos, aceitando também datas HTTP."""
    if not value:
        return None
    try:
        return max(0, int(value))
    except ValueError:
        try:
            return max(0, math.ceil(parsedate_to_datetime(value).timestamp() - time.time()))
        except (TypeError, ValueError, OverflowError, OSError):
            return None


class RequestBudget:
    def __init__(self):
        self.lock = threading.Lock()
        self.sent = deque()
        self.resume = 0

    def reserve(self):
        with self.lock:
            now = time.monotonic()
            while self.sent and self.sent[0] <= now - 60:
                self.sent.popleft()
            if now < self.resume:
                raise Busy(self.resume - now)
            if len(self.sent) >= REQUESTS_PER_MINUTE:
                raise Busy(self.sent[0] + 60 - now)
            self.sent.append(now)

    def pause(self, seconds):
        with self.lock:
            self.resume = max(self.resume, time.monotonic() + seconds)


outbound = RequestBudget()
_context = threading.local()


def remaining():
    deadline = getattr(_context, "deadline", None)
    if deadline is None:
        return MAX_SECONDS
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise TimeoutError
    return seconds


def read_body(response):
    """Orçamento acumulado para todas as páginas de uma operação."""
    data = bytearray()
    available = getattr(_context, "available", MAX_BYTES)
    while True:
        remaining()
        chunk = response.read1(min(65536, available + 1))
        if not chunk:
            break
        available -= len(chunk)
        if available < 0:
            raise LimitExceeded
        data.extend(chunk)
    if hasattr(_context, "available"):
        _context.available = available
    return data


class ResponseCache:
    def __init__(self):
        self.entries = {}
        self.pending = {}
        self.lock = threading.Lock()
        self.pool = ThreadPoolExecutor(max_workers=MAX_ACTIVE)
        self.waiters = threading.BoundedSemaphore(MAX_ACTIVE)

    def get(self, key, load, ttl, refresh=False):
        with self.lock:
            saved = self.entries.get(key)
            if not refresh and saved and time.time() < saved[0]:
                return json.loads(saved[1]), True
            if not self.waiters.acquire(blocking=False):
                raise Busy(2)
            try:
                if key not in self.pending:
                    if len(self.pending) >= MAX_ACTIVE:
                        raise Busy(2)
                    deadline = time.monotonic() + MAX_SECONDS
                    task = self.pool.submit(self._load, key, load, ttl, deadline)
                    self.pending[key] = task, deadline
                task, deadline = self.pending[key]
            except Exception:
                self.waiters.release()
                raise
        try:
            return task.result(timeout=max(0, deadline - time.monotonic())), False
        finally:
            self.waiters.release()

    def _load(self, key, load, ttl, deadline):
        _context.deadline = deadline
        _context.available = MAX_BYTES
        try:
            value = load(key)
            remaining()
            try:
                data = json.dumps(value, allow_nan=False, separators=(",", ":")).encode()
            except ValueError as exc:
                raise json.JSONDecodeError("Invalid remote numeric value", "", 0) from exc
            if len(data) > min(MAX_BYTES, CACHE_BYTES):
                raise LimitExceeded
            with self.lock:
                remaining()
                now = time.time()
                for old, (expires, _) in list(self.entries.items()):
                    if old == key or expires <= now:
                        del self.entries[old]
                used = sum(len(item[1]) for item in self.entries.values())
                while self.entries and (len(self.entries) >= 32 or used + len(data) > CACHE_BYTES):
                    _, evicted = self.entries.pop(next(iter(self.entries)))
                    used -= len(evicted)
                self.entries[key] = now + ttl, data
            return value
        finally:
            with self.lock:
                self.pending.pop(key, None)
            del _context.deadline, _context.available
