"""Lot 1 — Catalogue mobile : API JSON + service du front statique.

Socle : Python standard (wsgiref), aucune dépendance externe.

Lecture seule sur `exports/APPLICATION.json` (vue de lecture v1) : le fichier
est lu à froid une fois au démarrage, jamais réécrit. Les adaptations de
durée / effectif / organisation restent dans la séance (lots suivants).

Routes :
  GET /api/catalogue          → vue complète (fiches + taxonomie + familles
                                + échauffements + politique inconnus)
  GET /api/recherche?q=...    → même liste de fiches, filtrée (titre,
                                original_title, résumé, libellés de tags ; insensible aux
                                accents) ; paramètres optionnels :
                                tags=<id,id>, match=all|any,
                                include_incomplete=true, usage=WARMUP
                                (sémantique identique à exercise_tags.select)
  GET /api/fiches/<id>        → fiche complète (404 si absente)
  GET /api/seances/trame-u8   → trame de référence U8 70/90, préremplie
                                (data/session-draft.example.json)
  POST /api/seances/valider   → validation d'un brouillon de séance (JSON) :
                                erreurs bloquantes, avertissements non
                                bloquants, minutage dérivée (marge, total
                                d'opposition)
  POST /api/auth/inscription  → création de compte (lot 5, A1 : comptes
                                locaux hors-ligne) ; 201 + cookie de session
  POST /api/auth/login        → connexion ; 401 à message unique (compte
                                inconnu / mot de passe erroné indistincts)
  POST /api/auth/deconnexion  → fin de session (cookie purgé)
  GET  /api/moi               → compte courant ; 401 sans session
  GET|PUT|DELETE
     /api/brouillons[/id]     → brouillons du compte (lot 5, B1) ; 404, pas
                                403, sur les brouillons d'autrui (C1)
  GET|POST
     /api/propositions[/<id>] → propositions de séance du compte (lot 5, D1 :
                                snapshot immuable + résultat de validation)
  GET|POST
     /api/coachs[/<id>]       → coachs disponibles : union des comptes et
                                des coachs sans compte ajoutés par nom
                                (v1.1, 2026-11-24) ; POST {nom, club?} →
                                409 si doublon, DELETE → 404 ; 401 sans
                                session. Brouillons et propositions restent
                                strictement privés (C1)
  GET|POST
     /api/joueurs[/<joueur>]  → magasin joueurs par club (lot P3, cadrage 05,
                                2026-11-26) : clé = nom du club du compte
                                appelant, commun à tous les comptes du club ;
                                POST {joueur} → 201 (409 si doublon,
                                insensible à la casse), DELETE → 404 ; 401
                                sans session. Prénom + nom uniquement —
                                aucun autre champ accepté ni stocké (RGPD
                                v1.1)
  GET|POST
     /api/equipes[/<id>]      → équipes d'effectif du compte (nom requis,
                                club, catégorie, effectif et coachs
                                rattachés facultatifs — tailles flexibles) ;
                                PUT = mise à jour complète ; 404, pas 403,
                                sur les équipes d'autrui (C1)
  GET /api/conseils           → conseils coach (data/coach-cues.json, lu à
                                chaque requête ; fichier absent →
                                {"records": []} — le contenu s'ajoute sans
                                code ni redémarrage)
  PUT /api/club/theme         → identité du club actif (couleurs
                                hexadécimales + logo PNG/SVG en base64, lot
                                peaufinage B 2026-11-25, v2-cadrage §3.4) ;
                                commun au club, servi dans GET /api/moi
  GET /*                      → front statique (web/out/), fallback index.html

Tous les POST acceptent un corps JSON plafonné à 2 Mo (413 au-delà).
"""

from http import HTTPStatus
from urllib.parse import parse_qs, unquote

from backend import catalogue
from backend.http import accounts, sessions, teams
from backend.http.protocol import error, json_response, static_response


def application(environ, start_response):
    path = environ.get("PATH_INFO", "/")
    method = environ.get("REQUEST_METHOD", "GET")

    if path == "/api/catalogue":
        status, headers, body = json_response(HTTPStatus.OK, catalogue.catalogue_view())
    elif path == "/api/recherche":
        qs = parse_qs(environ.get("QUERY_STRING", ""))
        query = (qs.get("q") or [""])[0].strip()
        tags = [t for t in (qs.get("tags") or [""])[0].split(",") if t]
        raw_match = (qs.get("match") or ["all"])[0]
        match = raw_match if raw_match in ("all", "any") else "all"
        # Défaut produit : les fiches incomplètes sont affichées (avec leur
        # badge d'état). `include_incomplete=false` les masque.
        include_incomplete = (qs.get("include_incomplete") or ["true"])[0].lower() not in ("0", "false", "non")
        raw_usage = (qs.get("usage") or [""])[0]
        usage = raw_usage or None
        results = catalogue.select_catalogue(query=query, tag_ids=tags, match=match,
                                   include_incomplete=include_incomplete, usage=usage)
        status, headers, body = json_response(HTTPStatus.OK, {"count": len(results), "cards": results})
    elif path.startswith("/api/fiches/"):
        eid = unquote(path[len("/api/fiches/"):]).strip("/")
        fiche = catalogue.fiche_for(eid) if eid else None
        if fiche is None:
            status, headers, body = json_response(HTTPStatus.NOT_FOUND, {"error": "fiche introuvable", "id": eid})
        else:
            status, headers, body = json_response(HTTPStatus.OK, fiche)
    elif path == "/api/seances/trame-u8":
        status, headers, body = json_response(HTTPStatus.OK, sessions.TRAME_U8)
    elif path == "/api/seances/valider":
        if method != "POST":
            status, headers, body = error(405)
        else:
            status, headers, body = sessions.route_validation(environ)
    elif path in ("/api/auth/inscription", "/api/auth/login", "/api/auth/deconnexion"):
        # 405 explicite : sans cette branche, un GET tomberait dans le
        # fallback statique (index.html, 200).
        if method != "POST":
            status, headers, body = error(405)
        elif path == "/api/auth/inscription":
            status, headers, body = accounts.route_inscription(environ)
        elif path == "/api/auth/login":
            status, headers, body = accounts.route_login(environ)
        else:
            status, headers, body = accounts.route_deconnexion(environ)
    elif path == "/api/moi":
        if method != "GET":
            status, headers, body = error(405)
        else:
            status, headers, body = accounts.route_moi(environ)
    elif path == "/api/club/theme":
        # 405 explicite : sans cette branche, un GET tomberait dans le
        # fallback statique (index.html, 200).
        if method != "PUT":
            status, headers, body = error(405)
        else:
            status, headers, body = teams.route_club_theme(environ)
    elif path == "/api/brouillons" or path.startswith("/api/brouillons/"):
        status, headers, body = sessions.route_brouillons(environ)
    elif path == "/api/propositions" or path.startswith("/api/propositions/"):
        status, headers, body = sessions.route_propositions(environ)
    elif path == "/api/coachs" or path.startswith("/api/coachs/"):
        status, headers, body = teams.route_coachs(environ)
    elif path == "/api/joueurs" or path.startswith("/api/joueurs/"):
        status, headers, body = teams.route_joueurs(environ)
    elif path == "/api/clubs":
        # Public (lot L1, cadrage 06) : les suggestions du formulaire
        # d'inscription sont nécessaires avant toute session. Noms de club
        # seulement (table comptes) : aucune donnée personnelle.
        if method != "GET":
            status, headers, body = error(405)
        else:
            status, headers, body = teams.route_clubs()
    elif path == "/api/equipes" or path.startswith("/api/equipes/"):
        status, headers, body = teams.route_equipes(environ)
    elif path == "/api/conseils":
        if method != "GET":
            status, headers, body = error(405)
        else:
            status, headers, body = json_response(HTTPStatus.OK, catalogue.conseils())
    elif method == "GET" or method == "HEAD":
        status, headers, body = static_response(path)
    else:
        status, headers, body = error(405)

    start_response(status, headers)
    if method == "HEAD":
        return [b""]
    return body
