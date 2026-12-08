"""Routes des clubs, coachs, joueurs et équipes."""

import base64
import re
from http import HTTPStatus
from urllib.parse import unquote

from backend.catalogue import fold
from backend.config import app_db_path
from backend.storage import app_store
from backend.http.protocol import error, json_response, read_json_body, require_account


def route_clubs():
    """Noms de club proposés au formulaire d’inscription."""
    with app_store.AppStore(app_db_path()) as store:
        return json_response(HTTPStatus.OK, {"clubs": store.list_clubs()})


def route_club_theme(environ):
    """PUT /api/club/theme → identité du club actif (lot peaufinage B,
    2026-11-25 ; v2-cadrage §3.4, option A). Corps :
    {"couleurs": {"primary": "#0b5d3b", "secondary": "#..." | null,
    "accent": "#..." | null}, "logo": base64 | null} — logo null/absent
    supprime l'ancien. L'identité est commune au club (clé = nom du club) ;
    elle est servie par GET /api/moi, qui applique le thème à toute la
    surface de l'app côté client (web/lib/theme.ts)."""
    err, data = read_json_body(environ)
    if err is not None:
        return json_response(err, data)
    if not isinstance(data, dict):
        return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identité du club JSON attendue."})
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if not compte["club"]:
            return json_response(
                HTTPStatus.BAD_REQUEST,
                {"error": "Impossible de définir une identité sans club renseigné."},
            )
        couleurs = data.get("couleurs")
        if not isinstance(couleurs, dict):
            return json_response(HTTPStatus.BAD_REQUEST, {"error": "Couleurs attendues (hexadécimales #RRGGBB)."})
        primary = couleurs.get("primary")
        if primary is None or not app_store.couleur_ok(primary):
            return json_response(HTTPStatus.BAD_REQUEST, {"error": "La couleur principale est requise (hexadécimale #RRGGBB)."})
        secondaire = couleurs.get("secondary")
        accent = couleurs.get("accent")
        if secondaire in ("", "null"):
            secondaire = None
        if accent in ("", "null"):
            accent = None
        for cle, valeur in (("secondaire", secondaire), ("accent", accent)):
            if valeur is not None and not app_store.couleur_ok(valeur):
                return json_response(HTTPStatus.BAD_REQUEST, {"error": "Couleur %s invalide (hexadécimale #RRGGBB attendue)." % cle})
        logo_raw = data.get("logo")
        logo = None
        logo_mime = None
        if logo_raw not in (None, ""):
            if not isinstance(logo_raw, str):
                return json_response(HTTPStatus.BAD_REQUEST, {"error": "Logo invalide (base64 attendu)."})
            try:
                logo = base64.b64decode(logo_raw, validate=True)
            except (ValueError, TypeError):
                return json_response(HTTPStatus.BAD_REQUEST, {"error": "Logo invalide (base64 illisible)."})
            logo_mime = app_store.mime_logo(logo)
            if logo_mime is None or not app_store.logo_ok(logo, logo_mime):
                return json_response(HTTPStatus.BAD_REQUEST, {"error": "Logo refusé (PNG ou SVG statique, 500 Ko maximum)."})
        theme = store.set_club_theme(
            compte["club"],
            {"primary": primary, "secondary": secondaire, "accent": accent},
            logo,
            logo_mime,
        )
    return json_response(HTTPStatus.OK, {"theme": theme})


def _equipe_id(nom: str, existing: set) -> str:
    """Slug d'équipe dérivé du nom (sans accents, insensible à la casse) ;
    suffixé en cas de collision (« u8-1 », « u8-1-2 » …). Miroir simple du
    fold() de la recherche ; borné à 128 caractères (DRAFT_ID_RE)."""
    base = re.sub(r"[^a-z0-9]+", "-", fold(nom)).strip("-")
    if not base:
        base = "equipe"
    if len(base) > 128:
        base = base[:128]
    if base not in existing:
        return base
    n = 2
    while f"{base}-{n}" in existing:
        n += 1
    return f"{base}-{n}"


def route_coachs(environ):
    """GET|POST /api/coachs ; DELETE /api/coachs/<id> — « coachs
    disponibles » : liste filtrée par le club du compte appelant (lot P2,
    cadrage 05, 2026-11-26) ; l'union globale inter-clubs n'est plus
    restituée."""
    method = environ.get("REQUEST_METHOD", "GET")
    parts = [unquote(p) for p in environ["PATH_INFO"].split("/") if p]
    coach_id = parts[2] if len(parts) > 2 else None
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if coach_id is None:
            if method == "GET":
                return json_response(HTTPStatus.OK, {"coachs": store.list_coaches(compte["id"], compte["club"])})
            if method == "POST":
                err, data = read_json_body(environ)
                if err is not None:
                    return json_response(err, data)
                if not isinstance(data, dict):
                    return json_response(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Objet JSON requis (nom du coach au minimum)."},
                    )
                try:
                    coach = store.ajouter_coach(
                        compte["id"], data.get("nom"), data.get("club")
                    )
                except app_store.CoachExists:
                    return json_response(
                        HTTPStatus.CONFLICT,
                        {"error": "Un coach de ce nom existe déjà pour votre compte."},
                    )
                except ValueError as exc:
                    return json_response(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return json_response(HTTPStatus.CREATED, coach)
            return error(405)
        if len(parts) != 3:
            return json_response(
                HTTPStatus.BAD_REQUEST, {"error": "Identifiant de coach invalide."}
            )
        if method != "DELETE":
            return error(405)
        try:
            store.supprimer_coach(compte["id"], coach_id)
        except ValueError:
            return json_response(HTTPStatus.NOT_FOUND, {"error": "Coach introuvable."})
        return json_response(HTTPStatus.OK, {"ok": True})


def route_joueurs(environ):
    """GET|POST /api/joueurs ; DELETE /api/joueurs/<joueur> — magasin
    joueurs par club (lot P3, cadrage 05, 2026-11-26) : clé = nom du club du
    compte appelant, commun à tous les comptes du club — le gestionnaire
    saisit, les coachs lisent. Prénom + nom uniquement (RGPD v1.1) : aucun
    autre champ n'est accepté ni stocké."""
    method = environ.get("REQUEST_METHOD", "GET")
    parts = [unquote(p) for p in environ["PATH_INFO"].split("/") if p]
    joueur_id = parts[2] if len(parts) > 2 else None
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if joueur_id is None:
            if method == "GET":
                return json_response(
                    HTTPStatus.OK,
                    {"joueurs": store.list_joueurs_club(compte["club"])},
                )
            if method == "POST":
                if not compte["club"]:
                    return json_response(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Impossible d'ajouter des joueurs sans club renseigné."},
                    )
                err, data = read_json_body(environ)
                if err is not None:
                    return json_response(err, data)
                if not isinstance(data, dict):
                    return json_response(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Objet JSON requis (nom du joueur au minimum)."},
                    )
                try:
                    joueur = store.ajouter_joueur_club(compte["club"], data.get("joueur"))
                except app_store.JoueurExists:
                    return json_response(
                        HTTPStatus.CONFLICT,
                        {"error": "Un joueur de ce nom existe déjà pour ce club."},
                    )
                except ValueError as exc:
                    return json_response(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return json_response(HTTPStatus.CREATED, joueur)
            return error(405)
        if len(parts) != 3:
            return json_response(
                HTTPStatus.BAD_REQUEST, {"error": "Identifiant de joueur invalide."}
            )
        if method != "DELETE":
            return error(405)
        try:
            store.supprimer_joueur_club(compte["club"], joueur_id)
        except ValueError:
            return json_response(HTTPStatus.NOT_FOUND, {"error": "Joueur introuvable."})
        return json_response(HTTPStatus.OK, {"ok": True})


def route_equipes(environ):
    """GET|POST /api/equipes ; GET|PUT|DELETE /api/equipes/<id>
    (équipes d'effectif du compte, tranché 2026-11-22) ; 404, pas 403,
    sur les équipes d'autrui (C1)."""
    method = environ.get("REQUEST_METHOD", "GET")
    parts = [unquote(p) for p in environ["PATH_INFO"].split("/") if p]
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if len(parts) == 2:
            if method == "GET":
                return json_response(
                    HTTPStatus.OK, {"equipes": store.list_equipes(compte["id"])}
                )
            if method == "POST":
                err, data = read_json_body(environ)
                if err is not None:
                    return json_response(err, data)
                if not isinstance(data, dict):
                    return json_response(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Objet JSON requis (nom de l'équipe au minimum)."},
                    )
                team_id = data.get("id")
                if team_id is None:
                    nom = data.get("nom")
                    existing = {e["id"] for e in store.list_equipes(compte["id"])}
                    team_id = _equipe_id(nom if isinstance(nom, str) else "", existing)
                try:
                    equipe = store.upsert_equipe(
                        compte["id"], team_id, data.get("nom"),
                        data.get("club"), data.get("categorie"),
                        data.get("effectif"), data.get("coachs"),
                        data.get("joueurs"), data.get("groupes"),
                    )
                except ValueError as exc:
                    return json_response(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return json_response(HTTPStatus.CREATED, equipe)
            return error(405)
        if len(parts) != 3:
            return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identifiant d'équipe invalide."})
        team_id = parts[2]
        if not app_store.draft_id_ok(team_id):
            return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identifiant d'équipe invalide."})
        if method == "GET":
            equipe = store.get_equipe(compte["id"], team_id)
            if equipe is None:
                return json_response(HTTPStatus.NOT_FOUND, {"error": "Équipe introuvable."})
            return json_response(HTTPStatus.OK, equipe)
        if method == "PUT":
            err, data = read_json_body(environ)
            if err is not None:
                return json_response(err, data)
            if not isinstance(data, dict):
                return json_response(HTTPStatus.BAD_REQUEST, {"error": "Objet JSON requis."})
            try:
                equipe = store.upsert_equipe(
                    compte["id"], team_id, data.get("nom"),
                    data.get("club"), data.get("categorie"),
                    data.get("effectif"), data.get("coachs"),
                    data.get("joueurs"), data.get("groupes"),
                )
            except ValueError as exc:
                return json_response(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return json_response(HTTPStatus.OK, equipe)
        if method == "DELETE":
            store.delete_equipe(compte["id"], team_id)
            return json_response(HTTPStatus.OK, {"ok": True})
        return error(405)
