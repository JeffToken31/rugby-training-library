"""Persistance des comptes et des jetons de session (domaine « comptes »).

Mixin composé dans `AppStore` (voir app_store.py). Couvre l'identité (A1) :
création/lecture de compte, authentification calculée même compte absent
(anti-fuite chronométrie), et jetons de session signés HMAC-SHA256.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
import time

from backend.storage.base import SESSION_SECONDS, _hash_password, _utcnow_iso
from backend.storage.errors import AccountExists
from backend.storage.validation import (
    CATEGORIES,
    MAX_CLUB,
    categorie_ok,
    normalize_login,
    password_ok,
)


class AccountStoreMixin:
    """Comptes et jetons de session ; méthodes ajoutées à AppStore."""

    def create_account(
        self,
        login: str,
        password: str,
        club: str | None = None,
        categorie: str | None = None,
    ) -> dict:
        """Crée un compte (lot club : `club` et `categorie` facultatifs).

        `club` : texte de ≤ MAX_CLUB caractères (un club vide est stocké
        comme NULL) ; `categorie` : une valeur de la liste contrôlée
        CATEGORIES. Lève ValueError si un champ est invalide.
        """
        login = normalize_login(login)
        if not password_ok(password):
            raise ValueError(password)
        if club is not None:
            if not isinstance(club, str):
                raise ValueError("Le nom du club doit être un texte.")
            club = club.strip() or None
            if club is not None and len(club) > MAX_CLUB:
                raise ValueError("Le nom du club est trop long (80 caractères maximum).")
        if not categorie_ok(categorie):
            raise ValueError(
                "Catégorie invalide (attendue : " + ", ".join(CATEGORIES) + " ou absente)."
            )
        salt = secrets.token_bytes(16)
        pw_hash = _hash_password(password, salt)
        now = _utcnow_iso()
        try:
            cur = self.conn.execute(
                "INSERT INTO comptes (login, salt_hex, pw_hash_hex, created_at, "
                "club, categorie) VALUES (?, ?, ?, ?, ?, ?)",
                (login, salt.hex(), pw_hash.hex(), now, club, categorie),
            )
        except sqlite3.IntegrityError:
            raise AccountExists(login)
        self.conn.commit()
        return {
            "id": cur.lastrowid,
            "login": login,
            "created_at": now,
            "club": club,
            "categorie": categorie,
        }

    def get_account(self, account_id: int):
        row = self.conn.execute(
            "SELECT id, login, created_at, club, categorie FROM comptes "
            "WHERE id = ?",
            (account_id,),
        ).fetchone()
        if row is None:
            return None
        return {
            "id": row[0],
            "login": row[1],
            "created_at": row[2],
            "club": row[3],
            "categorie": row[4],
        }

    def authenticate(self, login, password):
        """Compte (dict) si le login ET le mot de passe sont corrects, sinon
        None. Le hachage est calculé même si le compte est absent, afin de
        ne pas créer de fuite par chronométrie."""
        norm = None
        if isinstance(login, str):
            try:
                norm = normalize_login(login)
            except ValueError:
                norm = None
        row = None
        if norm is not None:
            row = self.conn.execute(
                "SELECT id, salt_hex, pw_hash_hex FROM comptes WHERE login = ?",
                (norm,),
            ).fetchone()
        if row is None:
            if not isinstance(password, str):
                password = ""
            _hash_password(password, b"\x00" * 16)
            return None
        computed = _hash_password(password, bytes.fromhex(row[1]))
        if not hmac.compare_digest(computed, bytes.fromhex(row[2])):
            return None
        return self.get_account(row[0])

    # ---------------------------------------------------- session signée
    def make_session_token(self, account_id: int, ttl_seconds: int | None = None) -> str:
        """Jeton « <compte_id>.<expiration_epoch>.<signature HMAC-SHA256> »."""
        ttl = SESSION_SECONDS if ttl_seconds is None else ttl_seconds
        expiry = int(time.time()) + ttl
        payload = f"{int(account_id)}.{expiry}".encode("ascii")
        sig = hmac.new(self._session_key, payload, hashlib.sha256).hexdigest()
        return f"{int(account_id)}.{expiry}.{sig}"

    def check_session_token(self, token):
        """Identifiant du compte si le jeton est valide (3 parties, entiers,
        signature exacte, non expiré, compte toujours présent), sinon None."""
        if not isinstance(token, str):
            return None
        parts = token.split(".")
        if len(parts) != 3:
            return None
        try:
            account_id = int(parts[0])
            expiry = int(parts[1])
        except ValueError:
            return None
        payload = f"{account_id}.{expiry}".encode("ascii")
        expected = hmac.new(self._session_key, payload, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(parts[2], expected):
            return None
        if expiry <= time.time():
            return None
        row = self.conn.execute(
            "SELECT id FROM comptes WHERE id = ?", (account_id,)
        ).fetchone()
        return account_id if row is not None else None