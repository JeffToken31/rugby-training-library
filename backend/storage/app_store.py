"""Lot 5 — État applicatif : comptes, brouillons, propositions.

Premier store écrit de l'application (charter V1), distinct du catalogue
en lecture seule : base SQLite dédiée `data/app.sqlite` (gitignorée,
comme `web/out/`). Python standard uniquement (sqlite3, hashlib, hmac,
secrets).

Décisions du cadrage validé (02-cadrage-lot5-auth.md) :
- A1 : comptes locaux hors-ligne. Mot de passe haché PBKDF2-HMAC-SHA256
  (600 000 itérations, sel aléatoire 16 octets) ; session = jeton signé
  HMAC-SHA256 (clé générée à l'initialisation et conservée en base),
  expiration 30 jours ; déconnexion = retrait du cookie côté client.
- B1 : brouillons et propositions rattachés au compte.
- C1 : strictement privé — chaque compte ne voit que ses propres données.
- D1 : une proposition stocke un snapshot immuable (plan + résultat de
  validation au moment de l'enregistrement) ; l'évolution d'une fiche ne
  modifie pas rétroactivement les séances conservées.

Lot club (03-cadrage-club.md, A/A/A/A validé le 2026-11-20) : le compte
porte deux champs facultatifs — `club` (texte ≤ 80 caractères) et
`categorie` (liste contrôlée babys, U6…U18, Autre). Le club est un simple
libellé : il n'ouvre aucun accès (C1 inchangé).

Séances (tranché 2026-11-22) : une équipe est un dispositif d'effectif
rattaché au compte — identifiant slug, nom (seul champ obligatoire), club et
catégorie facultatifs (mêmes règles que le compte), effectif facultatif
(entier ≥ 0), coachs rattachés (logins enregistrés ou noms libres, duplis
retirés). Les tailles d'effectif varient d'un club à l'autre : tout est
flexible sauf le nom.

Coachs (tranché v1.1, 2026-11-24 ; filtre club, lot P2, 2026-11-26) : un coach sans compte est ajouté par nom
seul (2 à 80 caractères, club facultatif) dans la table `coachs`, clé
(compte_id, id) — chaque compte ne gère que ses propres coachs (C1
inchangé). La liste « coachs disponibles » est filtrée par le club du compte appelant : comptes du même club + coachs nommés du club + les coachs nommés du compte appelant, quel que soit leur libellé de club ; sans club : le compte et ses coachs nommés. Forme unifiée
{nom, login, club, categorie, id} : login = null pour un nom seul. Brouillons
et propositions restent strictement privés (C1 inchangé).

La connexion est ouverte et fermée par requête (l'API tourne en un thread par
connexion : `ThreadingWSGIServer`, voir webapp.py).

Réorganisation (lot « refonte/organisation-code ») : la persistance est
désormais répartie par domaine dans des modules mixins — `base` (schéma,
cycle de vie, migrations, clé de session), `accounts`, `coaches`,
`drafts`, `teams`, `club` — avec `validation` (contrôles d'entrées) et
`errors` (exceptions métier). Ce module reste la **façade** : il compose
`AppStore` et ré-exporte l'API publique d'origine, si bien que
`from backend.storage import app_store` puis `app_store.X` (constantes,
exceptions, validateurs, classe) fonctionnent à l'identique. Aucun
changement de comportement.
"""

from __future__ import annotations

# --- Ré-export de l'API publique d'origine ---------------------------------
# Les tests et la couche HTTP accèdent à `app_store.COOKIE_NAME`,
# `app_store.AccountExists`, `app_store.normalize_login`, etc. ; ces noms
# doivent rester disponibles depuis ce module (d'où les imports « unused »).
from backend.storage.base import (  # noqa: F401
    COOKIE_NAME,
    PBKDF2_ITERATIONS,
    SESSION_DAYS,
    SESSION_SECONDS,
    BaseStore,
    _SCHEMA,
    _hash_password,
    _utcnow_iso,
)
from backend.storage.errors import (  # noqa: F401
    AccountExists,
    CoachExists,
    JoueurExists,
)
from backend.storage.validation import (  # noqa: F401
    CATEGORIES,
    COULEUR_RE,
    DRAFT_ID_RE,
    LOGIN_RE,
    LOGO_MAX_OCTETS,
    MAX_CLUB,
    MAX_PASSWORD,
    MIN_PASSWORD,
    categorie_ok,
    club_ok,
    couleur_ok,
    draft_id_ok,
    logo_ok,
    mime_logo,
    normalize_coach_name,
    normalize_login,
    normalize_player_name,
    password_ok,
)
from backend.storage.accounts import AccountStoreMixin
from backend.storage.coaches import CoachStoreMixin
from backend.storage.drafts import DraftStoreMixin
from backend.storage.teams import TeamStoreMixin
from backend.storage.club import ClubStoreMixin
from backend.storage.workshops import WorkshopStoreMixin


class AppStore(
    BaseStore,
    AccountStoreMixin,
    CoachStoreMixin,
    DraftStoreMixin,
    TeamStoreMixin,
    ClubStoreMixin,
    WorkshopStoreMixin,
):
    """Accès à la base d'état ; ouverte et fermée par requête.

    Compose le socle (`BaseStore` : connexion, schéma, migrations, clé de
    session) et les mixins de persistance par domaine (`AccountStoreMixin`,
    `CoachStoreMixin`, `DraftStoreMixin`, `TeamStoreMixin`,
    `ClubStoreMixin`, `WorkshopStoreMixin`).
    """