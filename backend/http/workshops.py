"""Bibliothèques d’ateliers accessibles au coach connecté."""

from http import HTTPStatus

from backend.config import app_db_path
from backend.http.protocol import error, json_response, read_json_body, require_account
from backend.storage import app_store


def route_ateliers(environ):
    method = environ.get("REQUEST_METHOD", "GET")
    ident = environ["PATH_INFO"].removeprefix("/api/ateliers-equipe").strip("/")
    with app_store.AppStore(app_db_path()) as store:
        compte = require_account(environ, store)
        if compte is None:
            return json_response(HTTPStatus.UNAUTHORIZED, {"error": "Authentification requise."})
        if method == "POST":
            if not ident:
                return error(405)
            err, data = read_json_body(environ)
            if err is not None:
                return json_response(err, data)
            # Une équipe ne doit pas changer entre l’autorisation et l’ajout.
            store.conn.execute("BEGIN IMMEDIATE")
        bibliotheques = store.bibliotheques_ateliers(compte)
        if not ident:
            return json_response(HTTPStatus.OK, {"bibliotheques": list(bibliotheques.values())})
        cible = bibliotheques.get(ident)
        if cible is None:
            return json_response(HTTPStatus.NOT_FOUND, {"error": "Bibliothèque introuvable."})
        if method == "GET":
            ateliers = store.list_ateliers(compte["club"], cible)
            return json_response(HTTPStatus.OK, {"ateliers": ateliers})
        try:
            atelier = store.ajouter_atelier(compte["club"], cible, data)
        except ValueError as exc:
            return json_response(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        return json_response(HTTPStatus.CREATED, atelier)
