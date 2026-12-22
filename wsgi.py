"""Entrada do Render. O servidor de desenvolvimento continua em server.py."""
import json
import mimetypes
import os
from http import HTTPStatus

from server import STATIC_DIR, api_response


def application(environ, start_response):
    path = environ["PATH_INFO"]
    method = environ["REQUEST_METHOD"]
    headers = [
        ("Referrer-Policy", "no-referrer"),
        ("X-Frame-Options", "SAMEORIGIN"),
        ("X-Content-Type-Options", "nosniff"),
    ]
    status = HTTPStatus.OK
    mime = "text/plain; charset=utf-8"
    if method not in ("GET", "HEAD"):
        status, body = HTTPStatus.METHOD_NOT_ALLOWED, b"Method not allowed"
        headers.append(("Allow", "GET" if path.startswith("/api/events") else "GET, HEAD"))
    elif path.startswith("/api/"):
        headers.extend([("Cache-Control", "no-store"), ("Vary", "Origin")])
        allowed = os.getenv("FRONTEND_ORIGIN", "https://chrycho.github.io")
        if allowed and allowed == environ.get("HTTP_ORIGIN"):
            headers.append(("Access-Control-Allow-Origin", allowed))
        if method == "HEAD" and path != "/api/health":
            status, data = HTTPStatus.METHOD_NOT_ALLOWED, {"error": "Use GET for event data"}
            headers.append(("Allow", "GET"))
        else:
            data, status = api_response(path, environ.get("QUERY_STRING", ""))
        if "retryAfter" in data:
            headers.extend([("Retry-After", str(data["retryAfter"])),
                            ("Access-Control-Expose-Headers", "Retry-After")])
        body = json.dumps(data, ensure_ascii=False).encode()
        mime = "application/json; charset=utf-8"
    else:
        asset = (STATIC_DIR / (path.lstrip("/") or "index.html")).resolve()
        if asset.is_relative_to(STATIC_DIR) and asset.is_file():
            body = asset.read_bytes()
            mime = mimetypes.guess_type(asset.name)[0] or "application/octet-stream"
            headers.append(("Cache-Control", "no-cache"))
        else:
            status, body = HTTPStatus.NOT_FOUND, b"Not found"
    headers.extend([("Content-Type", mime), ("Content-Length", str(len(body)))])
    start_response(f"{status.value} {status.phrase}", headers)
    return [] if method == "HEAD" else [body]
