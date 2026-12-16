"""Fondations du store applicatif : schéma, cycle de vie, migrations, utilitaires.

`BaseStore` ouvre la base SQLite (une connexion par requête — l'API tourne en
un thread par connexion, voir webapp.py), applique le schéma idempotent et
exécute les migrations. Les méthodes de persistance par domaine vivent dans
les modules mixins (`accounts`, `coaches`, `drafts`, `teams`, `club`) ;
`AppStore` (voir app_store.py) les compose en une seule façade.

Décisions du cadrage validé (02-cadrage-lot5-auth.md) :
- A1 : comptes locaux hors-ligne. Mot de passe haché PBKDF2-HMAC-SHA256
  (600 000 itérations, sel aléatoire 16 octets) ; session = jeton signé
  HMAC-SHA256 (clé générée à l'initialisation et conservée en base),
  expiration 30 jours ; déconnexion = retrait du cookie côté client.
- C1 : strictement privé — chaque compte ne voit que ses propres données.
"""

from __future__ import annotations

import hashlib
import os
import secrets
import sqlite3
from datetime import datetime, timezone

COOKIE_NAME = "rtrl_session"
SESSION_DAYS = 30
SESSION_SECONDS = SESSION_DAYS * 24 * 3600
PBKDF2_ITERATIONS = 600_000

_SCHEMA = """
CREATE TABLE IF NOT EXISTS comptes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    login TEXT NOT NULL UNIQUE,
    salt_hex TEXT NOT NULL,
    pw_hash_hex TEXT NOT NULL,
    created_at TEXT NOT NULL,
    club TEXT,
    categorie TEXT
);
CREATE TABLE IF NOT EXISTS brouillons (
    compte_id INTEGER NOT NULL,
    draft_id TEXT NOT NULL,
    titre TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    PRIMARY KEY (compte_id, draft_id)
);
CREATE TABLE IF NOT EXISTS propositions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    compte_id INTEGER NOT NULL,
    titre TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    valide INTEGER NOT NULL,
    erreurs_json TEXT NOT NULL,
    avertissements_json TEXT NOT NULL,
    minutage_json TEXT NOT NULL,
    saved_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS equipes (
    id TEXT NOT NULL,
    compte_id INTEGER NOT NULL,
    nom TEXT NOT NULL,
    club TEXT,
    categorie TEXT,
    effectif INTEGER,
    coachs_json TEXT NOT NULL DEFAULT '[]',
    joueurs_json TEXT NOT NULL DEFAULT '[]',
    groupes_json TEXT NOT NULL DEFAULT '[]',
    saved_at TEXT NOT NULL,
    PRIMARY KEY (compte_id, id)
);
-- Les ateliers communs ne contiennent ni effectif ni copie de la séance.
CREATE TABLE IF NOT EXISTS ateliers_equipe (
    id TEXT PRIMARY KEY NOT NULL,
    club TEXT NOT NULL,
    categorie TEXT NOT NULL,
    equipe TEXT NOT NULL,
    fiche_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ateliers_equipe_portee
    ON ateliers_equipe (club, categorie, equipe);
CREATE TABLE IF NOT EXISTS coachs (
    id TEXT NOT NULL,
    compte_id INTEGER NOT NULL,
    nom TEXT NOT NULL,
    club TEXT,
    saved_at TEXT NOT NULL,
    PRIMARY KEY (compte_id, id)
);
-- Lot peaufinage B (2026-11-25) : identité du club — couleurs + logo
-- (v2-cadrage §3.4, option A). Clé = nom du club (strip) : le thème est
-- commun à tous les comptes du club ; CREATE TABLE IF NOT EXISTS, donc
-- aucune migration pour les bases existantes.
CREATE TABLE IF NOT EXISTS clubs (
    club TEXT PRIMARY KEY,
    couleur_primary TEXT NOT NULL,
    couleur_secondaire TEXT,
    couleur_accent TEXT,
    logo_mime TEXT,
    logo BLOB,
    saved_at TEXT NOT NULL
);
-- Lot P3 (cadrage 05, 2026-11-26) : magasin joueurs par club — première
-- donnée partagée par club (D4). Clé = nom du club (strip, même règle que
-- clubs) : la brique est commune à tous les comptes du club ; l'entité club
-- du v2 (V0) l'absorbe telle quelle (nom → club_id). Joueur = prénom + nom
-- uniquement (RGPD v1.1) : aucun autre champ accepté ni stocké.
CREATE TABLE IF NOT EXISTS joueurs_club (
    club TEXT NOT NULL,
    joueur TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    PRIMARY KEY (club, joueur)
);
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _hash_password(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)


class BaseStore:
    """Accès à la base d'état ; ouverte et fermée par requête."""

    def __init__(self, db_path: str):
        self.db_path = str(db_path)
        parent = os.path.dirname(self.db_path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.executescript(_SCHEMA)
        self._migrate_comptes()
        self._migrate_equipes()
        self._session_key = self._load_session_key()

    # -------------------------------------------------------------- cycle
    def close(self) -> None:
        self.conn.close()

    def __enter__(self) -> "BaseStore":
        return self

    def __exit__(self, exc_type, exc, tb):
        self.close()
        return False

    # ----------------------------------------------------------- migration
    def _migrate_comptes(self) -> None:
        """Migration idempotente (lot club) : ajoute `club` et `categorie`
        sur une base créée avant le lot ; sans effet sur une base neuve
        (les colonnes sont déjà dans le schéma)."""
        colonnes = {
            row[1] for row in self.conn.execute("PRAGMA table_info(comptes)")
        }
        if "club" not in colonnes:
            self.conn.execute("ALTER TABLE comptes ADD COLUMN club TEXT")
        if "categorie" not in colonnes:
            self.conn.execute("ALTER TABLE comptes ADD COLUMN categorie TEXT")

    def _migrate_equipes(self) -> None:
        """Migrations idempotentes : ajoute `joueurs_json` (lot L3, v1.1) et
        `groupes_json` (lot peaufinage C, 2026-11-25) sur une base créée
        avant les lots ; sans effet sur une base neuve (les colonnes sont
        déjà dans le schéma)."""
        colonnes = {
            row[1] for row in self.conn.execute("PRAGMA table_info(equipes)")
        }
        if "joueurs_json" not in colonnes:
            self.conn.execute(
                "ALTER TABLE equipes ADD COLUMN joueurs_json TEXT NOT NULL "
                "DEFAULT '[]'"
            )
        if "groupes_json" not in colonnes:
            self.conn.execute(
                "ALTER TABLE equipes ADD COLUMN groupes_json TEXT NOT NULL "
                "DEFAULT '[]'"
            )

    # ------------------------------------------------------ clé de session
    def _load_session_key(self) -> bytes:
        row = self.conn.execute(
            "SELECT value FROM meta WHERE key = 'session_key'"
        ).fetchone()
        if row is not None:
            return bytes.fromhex(row[0])
        key = secrets.token_hex(32)
        self.conn.execute(
            "INSERT INTO meta (key, value) VALUES ('session_key', ?)", (key,)
        )
        self.conn.commit()
        return bytes.fromhex(key)