"""Lecture et réponse WSGI, fichiers statiques et cookie de session."""

import json
import os
from http import HTTPStatus

from backend.config import STATIC_DIR
from backend.storage import app_store

MAX_BODY = 2 * 1000 * 1000


def json_response(status, body, set_cookie=None):
    payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(payload))),
        ("Cache-Control", "no-store"),
    ]
    if set_cookie is not None:
        headers.append(("Set-Cookie", set_cookie))
    return f"{status.value} {status.phrase}", headers, [payload]


def static_response(path):
    """Servir web/out/<path> avec garde anti path traversal + fallback SPA."""
    if path in ("", "/"):
        path = "/index.html"
    candidate = os.path.realpath(os.path.join(STATIC_DIR, path.lstrip("/")))
    # URL propre (ex. /connexion) → résolution vers connexion.html. Sans ce test,
    # le fichier « connexion » (sans extension) n'existant pas, le fallback SPA
    # renvoyait index.html (le catalogue) au lieu du formulaire de connexion.
    if not os.path.isfile(candidate) and os.path.isfile(candidate + ".html"):
        candidate = candidate + ".html"
    if not candidate.startswith(os.path.realpath(STATIC_DIR) + os.sep) and \
       candidate != os.path.realpath(os.path.join(STATIC_DIR, "index.html")):
        return error(404)
    if not os.path.isfile(candidate):
        index = os.path.join(STATIC_DIR, "index.html")
        if not os.path.isfile(index):
            return error(404)
        candidate = index
    with open(candidate, "rb") as fh:
        data = fh.read()
    ctype = {
        ".html": "text/html; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".ico": "image/x-icon",
        ".txt": "text/plain; charset=utf-8",
    }.get(os.path.splitext(candidate)[1], "application/octet-stream")
    status = HTTPStatus.OK
    return (
        f"{status.value} {status.phrase}",
        [
            ("Content-Type", ctype),
            ("Content-Length", str(len(data))),
            ("Cache-Control", "no-cache" if candidate.endswith("index.html") else "public, max-age=300"),
        ],
        [data],
    )


def error(code):
    status = HTTPStatus(code)
    payload = json.dumps({"error": status.description or "erreur"}, ensure_ascii=False).encode("utf-8")
    return (
        f"{status.value} {status.phrase}",
        [("Content-Type", "application/json; charset=utf-8"), ("Content-Length", str(len(payload)))],
        [payload],
    )


def _cookie_value(environ, name):
    """Valeur du cookie `name` dans HTTP_COOKIE, ou None."""
    for part in environ.get("HTTP_COOKIE", "").split(";"):
        key, _, value = part.strip().partition("=")
        if key == name:
            return value
    return None


def session_cookie(token):
    """Cookie de session : HttpOnly (jamais lisible par le front), SameSite=Lax."""
    return (
        f"{app_store.COOKIE_NAME}={token}; HttpOnly; Path=/; "
        f"SameSite=Lax; Max-Age={app_store.SESSION_SECONDS}"
    )


def clear_session_cookie():
    return f"{app_store.COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0"


def require_account(environ, store):
    """Compte (dict) si le cookie de session est valide, sinon None."""
    account_id = store.check_session_token(_cookie_value(environ, app_store.COOKIE_NAME))
    if account_id is None:
        return None
    return store.get_account(account_id)


def read_json_body(environ):
    """Corps JSON borné : (HTTPStatus, {"error": …}) en cas d'échec,
    (None, valeur) sinon. Plafond commun à tous les POST (2 Mo)."""
    try:
        length = int(environ.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    if length > MAX_BODY:
        return HTTPStatus(413), {"error": "Corps de requête trop volumineux (2 Mo maximum)."}
    if length < 0:
        # M2 : une longueur négative bloquait le read tant que la connexion
        # restait ouverte ; refusée d'abord, 400 lisible.
        return HTTPStatus.BAD_REQUEST, {"error": "Longueur de requête invalide."}
    raw = environ["wsgi.input"].read(length) if length else b""
    if not raw:
        return HTTPStatus.BAD_REQUEST, {"error": "Corps de requête vide."}
    try:
        return None, json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return HTTPStatus.BAD_REQUEST, {"error": "Corps JSON invalide."}
