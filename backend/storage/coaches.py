"""Persistance des coachs rattachés à un compte (domaine « coachs »).

Mixin composé dans `AppStore` (voir app_store.py). Un coach sans compte est
ajouté par nom seul (tranché v1.1, 2026-11-24) ; la liste « coachs
disponibles » est filtrée par le club du compte appelant (lot P2, cadrage
05, 2026-11-26). Brouillons et propositions restent strictement privés (C1).
"""

from __future__ import annotations

import re

from backend.storage.base import _utcnow_iso
from backend.storage.errors import CoachExists
from backend.storage.validation import MAX_CLUB, normalize_coach_name


class CoachStoreMixin:
    """Coachs d'un compte ; méthodes ajoutées à AppStore."""

    def list_coaches(self, compte_id: int, club: str | None = None):
        """Liste « coachs disponibles » pour le compte appelant (filtre
        club, lot P2, cadrage 05, 2026-11-26) :
        - compte avec club C : comptes de club C + coachs nommés de club C
          (+ les coachs nommés du compte appelant, quel que soit leur
          libellé de club) ;
        - compte sans club : lui-même + ses coachs nommés.
        L'union globale inter-clubs n'est plus restituée. Forme unifiée
        {nom, login, club, categorie, id} — login = null et id = slug pour
        un nom seul (le slug est nécessaire au retrait par
        DELETE /api/coachs/<id> — lot L4, 2026-11-25) ; id = null pour un
        compte. Brouillons et propositions d'autrui restent strictement
        privés (C1).
        """
        if club is None:
            comptes = self.conn.execute(
                "SELECT login, club, categorie FROM comptes WHERE id = ? ORDER BY login",
                (compte_id,),
            )
            nommes = self.conn.execute(
                "SELECT id, nom, club FROM coachs WHERE compte_id = ? ORDER BY nom",
                (compte_id,),
            )
        else:
            comptes = self.conn.execute(
                "SELECT login, club, categorie FROM comptes WHERE club = ? ORDER BY login",
                (club,),
            )
            nommes = self.conn.execute(
                "SELECT id, nom, club FROM coachs "
                "WHERE club = ? OR compte_id = ? ORDER BY nom",
                (club, compte_id),
            )
        return [
            {"nom": r[0], "login": r[0], "club": r[1], "categorie": r[2], "id": None}
            for r in comptes
        ] + [
            {"nom": r[1], "login": None, "club": r[2], "categorie": None, "id": r[0]}
            for r in nommes
        ]

    def ajouter_coach(self, account_id: int, nom, club: str | None = None) -> dict:
        """Ajoute un coach sans compte au compte (tranché v1.1, 2026-11-24) :
        nom libre (2 à 80 caractères) + club facultatif. Lève ValueError si
        le nom (ou le club) est invalide, CoachExists si un coach de ce nom
        existe déjà pour le compte — comparaison insensible à la casse : un
        doublon est un nom mal orthographié, on le corrige en supprimant.
        """
        nom = normalize_coach_name(nom)
        if club is not None:
            if not isinstance(club, str):
                raise ValueError("Le club doit être un texte (80 caractères maximum).")
            club = club.strip() or None
            if club is not None and len(club) > MAX_CLUB:
                raise ValueError("Le nom du club est trop long (80 caractères maximum).")
        if self.conn.execute(
            "SELECT 1 FROM coachs WHERE compte_id = ? AND nom = ? COLLATE NOCASE",
            (account_id, nom),
        ).fetchone() is not None:
            raise CoachExists(nom)
        base = re.sub(r"[^a-z0-9]+", "-", nom.lower()).strip("-") or "coach"
        coach_id, n = base, 2
        while self.conn.execute(
            "SELECT 1 FROM coachs WHERE compte_id = ? AND id = ?",
            (account_id, coach_id),
        ).fetchone():
            coach_id = f"{base}-{n}"
            n += 1
        now = _utcnow_iso()
        self.conn.execute(
            "INSERT INTO coachs (id, compte_id, nom, club, saved_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (coach_id, account_id, nom, club, now),
        )
        self.conn.commit()
        return {"id": coach_id, "nom": nom, "club": club, "saved_at": now}

    def supprimer_coach(self, account_id: int, coach_id: str) -> None:
        """Supprime un coach nommé du compte (les comptes ne sont pas
        supprimables ici). Lève ValueError si le coach est inconnu."""
        cur = self.conn.execute(
            "DELETE FROM coachs WHERE compte_id = ? AND id = ?",
            (account_id, coach_id),
        )
        if cur.rowcount != 1:
            raise ValueError("Coach inconnu.")
        self.conn.commit()