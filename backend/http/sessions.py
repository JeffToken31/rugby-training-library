"""Routes de la trame U8, de validation, des brouillons et des propositions."""

import json
from http import HTTPStatus
from urllib.parse import unquote

from backend.catalogue import PAYLOAD
from backend.config import DRAFT_PATH, app_db_path
from backend.domain import session_plan
from backend.http.protocol import error, json_response, read_json_body, require_account
from backend.storage import app_store


def _load_draft():
    """Trame de référence U8 (brouillon 70/90), lue à froid au démarrage.

    Le brouillon est un gabarit de départ pour la vue « Nouvelle séance »,
    pas une séance validée ni prête à lancer : les réglages (durées,
    effectifs, organisation) restent à ajuster dans la séance (lot 3).
    """
    with open(DRAFT_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


TRAME_U8 = _load_draft()


def route_validation(environ):
    err, plan = read_json_body(environ)
    if err is not None:
        return json_response(err, plan)
    if not isinstance(plan, dict):
        return json_response(HTTPStatus.BAD_REQUEST, {"error": "brouillon de séance JSON attendu"})
    try:
        return json_response(HTTPStatus.OK, session_plan.valider_seance(plan, PAYLOAD))
    except session_plan.PlanMalforme as exc:
        return json_response(HTTPStatus.BAD_REQUEST, {"error": "Plan malformé : " + str(exc)})


def route_brouillons(environ):
    """GET /api/brouillons ; GET|PUT|DELETE /api/brouillons/<id> (B1, C1)."""
    method = environ.get("REQUEST_METHOD", "GET")
    parts = [unquote(p) for p in environ["PATH_INFO"].split("/") if p]
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if len(parts) == 2:
            if method != "GET":
                return error(405)
            return json_response(HTTPStatus.OK, {"brouillons": store.list_drafts(compte["id"])})
        if len(parts) != 3:
            return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identifiant de brouillon invalide."})
        draft_id = parts[2]
        if not app_store.draft_id_ok(draft_id):
            return json_response(HTTPStatus.BAD_REQUEST, {"error": "Identifiant de brouillon invalide."})
        if method == "GET":
            brouillon = store.get_draft(compte["id"], draft_id)
            if brouillon is None:
                return json_response(HTTPStatus.NOT_FOUND, {"error": "Brouillon introuvable."})
            return json_response(HTTPStatus.OK, brouillon)
        if method == "PUT":
            err, data = read_json_body(environ)
            if err is not None:
                return json_response(err, data)
            if not isinstance(data, dict) or not isinstance(data.get("plan"), dict):
                return json_response(HTTPStatus.BAD_REQUEST, {"error": "Plan de séance requis (objet JSON)."})
            titre = data.get("titre")
            if not (isinstance(titre, str) and titre.strip()):
                existing = store.get_draft(compte["id"], draft_id)
                plan_title = data["plan"].get("title")
                if existing is not None:
                    titre = existing["titre"]
                elif isinstance(plan_title, str) and plan_title.strip():
                    titre = plan_title
                else:
                    titre = "Séance"
            return json_response(
                HTTPStatus.OK,
                store.upsert_draft(compte["id"], draft_id, titre.strip(), data["plan"]),
            )
        if method == "DELETE":
            store.delete_draft(compte["id"], draft_id)
            return json_response(HTTPStatus.OK, {"ok": True})
        return error(405)


def route_propositions(environ):
    """GET|POST /api/propositions ; GET /api/propositions/<id> (B1, D1)."""
    method = environ.get("REQUEST_METHOD", "GET")
    parts = [unquote(p) for p in environ["PATH_INFO"].split("/") if p]
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if len(parts) == 2:
            if method == "GET":
                return json_response(HTTPStatus.OK, {"propositions": store.list_proposals(compte["id"])})
            if method == "POST":
                err, data = read_json_body(environ)
                if err is not None:
                    return json_response(err, data)
                if not isinstance(data, dict) or not isinstance(data.get("plan"), dict):
                    return json_response(HTTPStatus.BAD_REQUEST, {"error": "Plan de séance requis (objet JSON)."})
                titre = data.get("titre")
                if not (isinstance(titre, str) and titre.strip()):
                    plan_title = data["plan"].get("title")
                    titre = plan_title if isinstance(plan_title, str) and plan_title.strip() else "Séance"
                try:
                    check = session_plan.valider_seance(data["plan"], PAYLOAD)
                except session_plan.PlanMalforme as exc:
                    # Brouillon malformé → 400 lisible, proposition non sauvegardée.
                    return json_response(
                        HTTPStatus.BAD_REQUEST, {"error": "Plan malformé : " + str(exc)}
                    )
                res = store.save_proposal(compte["id"], titre.strip(), data["plan"], check)
                return json_response(
                    HTTPStatus.CREATED,
                    {
                        "id": res["id"],
                        "titre": res["titre"],
                        "valide": res["valide"],
                        "erreurs": check["erreurs"],
                        "avertissements": check["avertissements"],
                        "minutage": check["minutage"],
                        "saved_at": res["saved_at"],
                    },
                )
            return error(405)
        if len(parts) == 3 and parts[2].isdigit():
            if method == "DELETE":
                # Lot confort mobile 3 : suppression individuelle ciblée sur
                # l'identifiant ET le compte authentifié (C1) ; 404 si absente.
                if store.get_proposal(compte["id"], int(parts[2])) is None:
                    return json_response(HTTPStatus.NOT_FOUND, {"error": "Proposition introuvable."})
                store.delete_proposal(compte["id"], int(parts[2]))
                return json_response(HTTPStatus.OK, {"ok": True})
            if method != "GET":
                return error(405)
            prop = store.get_proposal(compte["id"], int(parts[2]))
            if prop is None:
                return json_response(HTTPStatus.NOT_FOUND, {"error": "Proposition introuvable."})
            return json_response(HTTPStatus.OK, prop)
        return json_response(HTTPStatus.NOT_FOUND, {"error": "Proposition introuvable."})
