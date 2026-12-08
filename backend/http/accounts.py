"""Inscription, connexion et consultation du compte courant."""

from http import HTTPStatus

from backend.config import app_db_path
from backend.storage import app_store
from backend.http.protocol import clear_session_cookie, json_response, read_json_body, require_account, session_cookie


def route_inscription(environ):
    """POST /api/auth/inscription → 201 + cookie de session (A1)."""
    err, data = read_json_body(environ)
    if err is not None:
        return json_response(err, data)
    if not isinstance(data, dict):
        return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identifiant et mot de passe requis."})
    login = data.get("login")
    password = data.get("password")
    try:
        app_store.normalize_login(login)
    except ValueError:
        return json_response(
            HTTPStatus.BAD_REQUEST,
            {"error": "Identifiant invalide (2 à 32 caractères : lettres, chiffres, « . _ - », sans espace ni accent)."},
        )
    if not app_store.password_ok(password):
        return json_response(
            HTTPStatus.BAD_REQUEST,
            {"error": "Mot de passe invalide (8 caractères minimum, 128 maximum)."},
        )
    # Lot club (cadrage 03, A/A/A/A) : deux champs facultatifs, validés.
    club = data.get("club")
    if club is not None and isinstance(club, str) and not club.strip():
        club = None  # «   » → absent
    if not app_store.club_ok(club):
        return json_response(
            HTTPStatus.BAD_REQUEST,
            {"error": "Club invalide (texte de 80 caractères maximum, ou champ absent)."},
        )
    categorie = data.get("categorie")
    if not app_store.categorie_ok(categorie):
        return json_response(
            HTTPStatus.BAD_REQUEST,
            {"error": "Catégorie invalide (liste : " + ", ".join(app_store.CATEGORIES) + ", ou champ absent)."},
        )
    with app_store.AppStore(app_db_path()) as store:
        try:
            compte = store.create_account(login, password, club, categorie)
        except app_store.AccountExists:
            return json_response(HTTPStatus.CONFLICT, {"error": "Cet identifiant est déjà utilisé."})
        token = store.make_session_token(compte["id"])
    return json_response(
        HTTPStatus.CREATED,
        {
            "login": compte["login"],
            "created_at": compte["created_at"],
            "club": compte["club"],
            "categorie": compte["categorie"],
        },
        session_cookie(token),
    )


def route_login(environ):
    """POST /api/auth/login → 200 + cookie, ou 401 à message unique
    (compte inconnu / mot de passe erroné indistincts, anti-énumération)."""
    err, data = read_json_body(environ)
    if err is not None:
        return json_response(err, data)
    if not isinstance(data, dict):
        return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identifiant et mot de passe requis."})
    with app_store.AppStore(app_db_path()) as store:
        compte = store.authenticate(data.get("login"), data.get("password"))
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Identifiant ou mot de passe incorrect."})
        token = store.make_session_token(compte["id"])
    return json_response(HTTPStatus.OK, {"login": compte["login"]}, session_cookie(token))


def route_deconnexion(environ):
    """POST /api/auth/deconnexion → purge du cookie (déconnexion = retrait)."""
    return json_response(HTTPStatus.OK, {"ok": True}, clear_session_cookie())


def route_moi(environ):
    """GET /api/moi → compte courant (login, club et catégorie facultatifs,
    + identité du club actif — lot peaufinage B ; null si le club n'en a
    pas), ou 401 sans session."""
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        theme = store.get_club_theme(compte["club"]) if compte["club"] else None
    return json_response(
        HTTPStatus.OK,
        {
            "login": compte["login"],
            "created_at": compte["created_at"],
            "club": compte["club"],
            "categorie": compte["categorie"],
            "theme": theme,
        },
    )
