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
  GET /api/ateliers-equipe    → bibliothèques accessibles au coach
  GET|POST
     /api/ateliers-equipe/<id> → ateliers de la bibliothèque de l’équipe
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
from backend.http import accounts, sessions, teams, workshops
from backend.http.protocol import error, json_response, static_response


def _exact(path, pattern):
    """Correspondance exacte : path == pattern."""
    return path == pattern


def _prefix(path, pattern):
    """Correspondance par préfixe de segment : path == pattern ou
    path.startswith(pattern + "/") — ex. /api/brouillons et /api/brouillons/<id>.
    « /api/brouillonsX » ne correspond PAS (le segment doit être séparé par /)."""
    return path == pattern or path.startswith(pattern + "/")


def _startswith(path, pattern):
    """Correspondance par préfixe brut : path.startswith(pattern) — ex.
    /api/fiches/<id> (le motif inclut le « / » final ; « /api/fiches » seul
    ne correspond pas et tombe dans le fallback statique, comme avant)."""
    return path.startswith(pattern)


# --- Gestionnaires des routes dont la logique était inline dans application --

def _handle_catalogue(environ):
    return json_response(HTTPStatus.OK, catalogue.catalogue_view())


def _handle_recherche(environ):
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
    return json_response(HTTPStatus.OK, {"count": len(results), "cards": results})


def _handle_fiche(environ):
    eid = unquote(environ.get("PATH_INFO", "/")[len("/api/fiches/"):]).strip("/")
    fiche = catalogue.fiche_for(eid) if eid else None
    if fiche is None:
        return json_response(HTTPStatus.NOT_FOUND, {"error": "fiche introuvable", "id": eid})
    return json_response(HTTPStatus.OK, fiche)


def _handle_trame(environ):
    return json_response(HTTPStatus.OK, sessions.TRAME_U8)


def _handle_conseils(environ):
    return json_response(HTTPStatus.OK, catalogue.conseils())


def _handle_clubs(environ):
    return teams.route_clubs()


# --- Table de routes ---------------------------------------------------------
# (correspondance, motif, méthodes autorisées ou None = toutes, gestionnaire).
# L'ordre compte : la première route dont le motif correspond au chemin l'emporte.
# Méthodes : un chemin qui correspond avec une méthode non autorisée rend 405
# (et non le fallback statique) — d'où les entrées à méthodes explicites.
# Ajouter une route (v2 : clubs, présences, calendrier…) = ajouter une entrée ici.
_ROUTES = [
    (_exact, "/api/catalogue", None, _handle_catalogue),
    (_exact, "/api/recherche", None, _handle_recherche),
    (_startswith, "/api/fiches/", None, _handle_fiche),
    (_exact, "/api/seances/trame-u8", None, _handle_trame),
    (_exact, "/api/seances/valider", {"POST"}, sessions.route_validation),
    (_exact, "/api/auth/inscription", {"POST"}, accounts.route_inscription),
    (_exact, "/api/auth/login", {"POST"}, accounts.route_login),
    (_exact, "/api/auth/deconnexion", {"POST"}, accounts.route_deconnexion),
    (_exact, "/api/moi", {"GET"}, accounts.route_moi),
    (_exact, "/api/club/theme", {"PUT"}, teams.route_club_theme),
    (_prefix, "/api/brouillons", None, sessions.route_brouillons),
    (_prefix, "/api/propositions", None, sessions.route_propositions),
    (_prefix, "/api/coachs", None, teams.route_coachs),
    (_prefix, "/api/joueurs", None, teams.route_joueurs),
    (_exact, "/api/clubs", {"GET"}, _handle_clubs),
    (_prefix, "/api/equipes", None, teams.route_equipes),
    (_prefix, "/api/ateliers-equipe", {"GET", "POST"}, workshops.route_ateliers),
    (_exact, "/api/conseils", {"GET"}, _handle_conseils),
]


def application(environ, start_response):
    path = environ.get("PATH_INFO", "/")
    method = environ.get("REQUEST_METHOD", "GET")
    for matcher, pattern, methods, handler in _ROUTES:
        if matcher(path, pattern):
            if methods is None or method in methods:
                status, headers, body = handler(environ)
            else:
                status, headers, body = error(405)
            break
    else:
        # Aucune route d'API : le front statique (web/out/) pour GET/HEAD,
        # 405 pour toute autre méthode.
        if method == "GET" or method == "HEAD":
            status, headers, body = static_response(path)
        else:
            status, headers, body = error(405)
    start_response(status, headers)
    if method == "HEAD":
        return [b""]
    return body
