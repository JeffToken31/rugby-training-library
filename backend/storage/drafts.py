"""Persistance des brouillons et des propositions de séance.

Mixin composé dans `AppStore` (voir app_store.py). Brouillons (B1) : un
enregistrement par (compte, draft_id), écrasé à chaque sauvegarde.
Propositions (D1) : snapshot immuable du plan + résultat de validation au
moment de l'enregistrement — l'évolution d'une fiche ne modifie pas
rétroactivement les séances conservées. Strictement privé par compte (C1).
"""

from __future__ import annotations

import json

from backend.storage.base import _utcnow_iso


class DraftStoreMixin:
    """Brouillons et propositions d'un compte ; méthodes ajoutées à AppStore."""

    # ---------------------------------------------------------- brouillons
    def upsert_draft(self, account_id: int, draft_id: str, titre: str, plan) -> dict:
        now = _utcnow_iso()
        plan_json = json.dumps(plan, ensure_ascii=False)
        self.conn.execute(
            "INSERT INTO brouillons (compte_id, draft_id, titre, plan_json, saved_at) "
            "VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT (compte_id, draft_id) DO UPDATE SET "
            "titre = excluded.titre, plan_json = excluded.plan_json, "
            "saved_at = excluded.saved_at",
            (account_id, draft_id, titre, plan_json, now),
        )
        self.conn.commit()
        return {"id": draft_id, "titre": titre, "saved_at": now}

    def list_drafts(self, account_id: int):
        """Références légères (sans le plan), plus récent en premier."""
        rows = self.conn.execute(
            "SELECT draft_id, titre, saved_at FROM brouillons "
            "WHERE compte_id = ? ORDER BY saved_at DESC, draft_id",
            (account_id,),
        ).fetchall()
        return [{"id": r[0], "titre": r[1], "saved_at": r[2]} for r in rows]

    def get_draft(self, account_id: int, draft_id: str):
        row = self.conn.execute(
            "SELECT draft_id, titre, plan_json, saved_at FROM brouillons "
            "WHERE compte_id = ? AND draft_id = ?",
            (account_id, draft_id),
        ).fetchone()
        if row is None:
            return None
        return {
            "id": row[0],
            "titre": row[1],
            "plan": json.loads(row[2]),
            "saved_at": row[3],
        }

    def delete_draft(self, account_id: int, draft_id: str) -> bool:
        cur = self.conn.execute(
            "DELETE FROM brouillons WHERE compte_id = ? AND draft_id = ?",
            (account_id, draft_id),
        )
        self.conn.commit()
        return cur.rowcount > 0

    # ------------------------------------------------------- propositions
    def save_proposal(self, account_id: int, titre: str, plan, check: dict) -> dict:
        """Enregistre le snapshot immuable de la séance (décision D1) avec
        le résultat de validation au moment de l'enregistrement."""
        now = _utcnow_iso()
        cur = self.conn.execute(
            "INSERT INTO propositions (compte_id, titre, plan_json, valide, "
            "erreurs_json, avertissements_json, minutage_json, saved_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                account_id,
                titre,
                json.dumps(plan, ensure_ascii=False),
                1 if check.get("valide") else 0,
                json.dumps(check.get("erreurs", []), ensure_ascii=False),
                json.dumps(check.get("avertissements", []), ensure_ascii=False),
                json.dumps(check.get("minutage", {}), ensure_ascii=False),
                now,
            ),
        )
        self.conn.commit()
        return {
            "id": cur.lastrowid,
            "titre": titre,
            "valide": bool(check.get("valide")),
            "saved_at": now,
        }

    def list_proposals(self, account_id: int):
        """Références légères (sans le plan), plus récente en premier."""
        rows = self.conn.execute(
            "SELECT id, titre, valide, saved_at FROM propositions "
            "WHERE compte_id = ? ORDER BY id DESC",
            (account_id,),
        ).fetchall()
        return [
            {"id": r[0], "titre": r[1], "valide": bool(r[2]), "saved_at": r[3]}
            for r in rows
        ]

    def get_proposal(self, account_id: int, proposal_id: int):
        row = self.conn.execute(
            "SELECT id, titre, plan_json, valide, erreurs_json, "
            "avertissements_json, minutage_json, saved_at FROM propositions "
            "WHERE compte_id = ? AND id = ?",
            (account_id, proposal_id),
        ).fetchone()
        if row is None:
            return None
        return {
            "id": row[0],
            "titre": row[1],
            "plan": json.loads(row[2]),
            "valide": bool(row[3]),
            "erreurs": json.loads(row[4]),
            "avertissements": json.loads(row[5]),
            "minutage": json.loads(row[6]),
            "saved_at": row[7],
        }

    def delete_proposal(self, account_id: int, proposal_id: int) -> bool:
        """Suppression individuelle d'une proposition (lot confort mobile 3) ;
        strictement limitée au compte appelant (C1) — une variante ou la copie
        d'un autre compte n'est jamais touchée."""
        cur = self.conn.execute(
            "DELETE FROM propositions WHERE compte_id = ? AND id = ?",
            (account_id, proposal_id),
        )
        self.conn.commit()
        return cur.rowcount > 0