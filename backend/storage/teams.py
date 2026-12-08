"""Persistance des équipes d'effectif du compte (domaine « équipes »).

Mixin composé dans `AppStore` (voir app_store.py). Une équipe est un
dispositif d'effectif rattaché au compte (tranché 2026-11-22) : identifiant
slug, nom (seul champ obligatoire), club et catégorie facultatifs, effectif
facultatif, coachs rattachés, joueurs (prénom + nom, RGPD v1.1) et groupes
nommés. La séance n'est pas une référence vivante : l'attachement d'une
équipe copie ce snapshot dans les groupes (front, lot L3).
"""

from __future__ import annotations

import json

from backend.storage.base import _utcnow_iso
from backend.storage.validation import (
    CATEGORIES,
    MAX_CLUB,
    categorie_ok,
    draft_id_ok,
    normalize_coach_name,
    normalize_login,
    normalize_player_name,
)


class TeamStoreMixin:
    """Équipes d'effectif du compte ; méthodes ajoutées à AppStore."""

    def upsert_equipe(
        self,
        account_id: int,
        team_id: str,
        nom,
        club: str | None = None,
        categorie: str | None = None,
        effectif: int | None = None,
        coachs: list | None = None,
        joueurs: list | None = None,
        groupes: list | None = None,
    ) -> dict:
        """Crée ou met à jour une équipe d'effectif du compte (tranché
        2026-11-22). Seul `nom` est obligatoire (1 à 80 caractères) ;
        club, catégorie, effectif, coachs, joueurs et groupes sont
        facultatifs (tailles flexibles selon le club). PUT = mise à jour
        complète : un champ absent est remis à absent. Lève ValueError si
        un champ est invalide.

        `joueurs` (lot L3, v1.1) : liste de joueurs de l'équipe — prénom +
        nom chacun (RGPD v1.1 : prénom + nom, rien d'autre ; le formulaire
        n'a pas d'autre champ joueur). Chaque élément est normalisé
        (normalize_player_name) et dédoublonné insensiblement à la casse
        (la casse préservée du premier écrit est conservée — c'est le nom
        que le coach aura saisi, affiché tel quel dans les groupes).
        La séance n'est PAS une référence vivante : l'attachement d'une
        équipe copie ce snapshot dans les groupes (front, lot L3).

        `groupes` (lot peaufinage C, 2026-11-25) : liste de groupes nommés
        librement de l'équipe — chaque élément est un objet
        {nom, joueurs}. Le nom est un texte libre de 2 à 80 caractères
        (normalize_coach_name) ; les joueurs du groupe doivent appartenir à
        l'effectif de l'équipe (`joueurs`) et un joueur ne peut appartenir
        qu'à un seul groupe (doublons intra-groupe et inter-groupes
        rejetés) — la page « club » sépare effetifs et groupes, les
        joueurs d'un groupe sont les joueurs de l'effectif, rien d'autre.
        """
        if not draft_id_ok(team_id):
            raise ValueError(
                "Identifiant d'équipe invalide (1 à 128 caractères : "
                "lettres, chiffres, « . _ - »)."
            )
        if not isinstance(nom, str):
            raise ValueError("Nom d'équipe requis (texte de 1 à 80 caractères).")
        nom = nom.strip()
        if not (1 <= len(nom) <= MAX_CLUB):
            raise ValueError("Nom d'équipe requis (texte de 1 à 80 caractères).")
        if club is not None:
            if not isinstance(club, str):
                raise ValueError("Le club doit être un texte (80 caractères maximum).")
            club = club.strip() or None
            if club is not None and len(club) > MAX_CLUB:
                raise ValueError("Le nom du club est trop long (80 caractères maximum).")
        if not categorie_ok(categorie):
            raise ValueError(
                "Catégorie invalide (attendue : " + ", ".join(CATEGORIES) + " ou absente)."
            )
        if effectif is not None:
            if isinstance(effectif, bool) or not isinstance(effectif, int) or effectif < 0:
                raise ValueError("Effectif invalide (entier positif, ou champ absent).")
        if coachs is None:
            coachs = []
        if not isinstance(coachs, list):
            raise ValueError(
                "Les coachs rattachés doivent être une liste de logins ou de noms."
            )
        norm_coachs = []
        for c in coachs:
            try:
                c2 = normalize_login(c)
            except ValueError:
                # v1.1 (2026-11-24) : un coach sans compte est désigné par
                # son nom libre (« Marie Dupont ») — repli après le login.
                try:
                    c2 = normalize_coach_name(c)
                except ValueError:
                    raise ValueError(
                        "Identifiant de coach invalide dans la liste des coachs "
                        "rattachés (login, ou nom libre de 2 à 80 caractères)."
                    )
            if c2 not in norm_coachs:
                norm_coachs.append(c2)
        if joueurs is None:
            joueurs = []
        if not isinstance(joueurs, list):
            raise ValueError(
                "Les joueurs doivent être une liste de « prénom + nom » "
                "(ou champ absent)."
            )
        norm_joueurs = []
        _joueurs_vus = set()
        for j in joueurs:
            try:
                j2 = normalize_player_name(j)
            except ValueError:
                raise ValueError(
                    "Nom de joueur invalide dans la liste des joueurs "
                    "(prénom + nom, 2 à 80 caractères)."
                )
            cle = j2.casefold()
            if cle in _joueurs_vus:
                continue
            _joueurs_vus.add(cle)
            norm_joueurs.append(j2)
        if groupes is None:
            groupes = []
        if not isinstance(groupes, list):
            raise ValueError(
                "Les groupes doivent être une liste d’objets {nom, joueurs} "
                "(ou champ absent)."
            )
        effectif_cles = {j.casefold() for j in norm_joueurs}
        groupes_cles: set = set()
        norm_groupes = []
        for g in groupes:
            if not isinstance(g, dict):
                raise ValueError(
                    "Chaque groupe doit être un objet {nom, joueurs} dans la "
                    "liste des groupes."
                )
            try:
                gnom = normalize_coach_name(g.get("nom"))
            except ValueError:
                raise ValueError(
                    "Nom de groupe invalide (texte libre de 2 à 80 caractères)."
                )
            gmembres = g.get("joueurs")
            if gmembres is None:
                gmembres = []
            if not isinstance(gmembres, list):
                raise ValueError(
                    "Les joueurs d’un groupe doivent être une liste de "
                    "« prénom + nom »."
                )
            membres_norm = []
            for j in gmembres:
                try:
                    j2 = normalize_player_name(j)
                except ValueError:
                    raise ValueError(
                        "Nom de joueur invalide dans un groupe (prénom + nom, "
                        "2 à 80 caractères)."
                    )
                cle = j2.casefold()
                if cle not in effectif_cles:
                    raise ValueError(
                        f"Le joueur « {j2} » du groupe « {gnom} » ne fait pas "
                        "partie de l’effectif de l’équipe."
                    )
                if cle in groupes_cles:
                    raise ValueError(
                        f"Le joueur « {j2} » est présent dans plusieurs "
                        "groupes (un joueur au plus dans un groupe)."
                    )
                groupes_cles.add(cle)
                membres_norm.append(j2)
            norm_groupes.append({"nom": gnom, "joueurs": membres_norm})
        now = _utcnow_iso()
        self.conn.execute(
            "INSERT INTO equipes (id, compte_id, nom, club, categorie, effectif, "
            "coachs_json, joueurs_json, groupes_json, saved_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (compte_id, id) DO UPDATE SET nom = excluded.nom, "
            "club = excluded.club, categorie = excluded.categorie, "
            "effectif = excluded.effectif, coachs_json = excluded.coachs_json, "
            "joueurs_json = excluded.joueurs_json, "
            "groupes_json = excluded.groupes_json, "
            "saved_at = excluded.saved_at",
            (
                team_id,
                account_id,
                nom,
                club,
                categorie,
                effectif,
                json.dumps(norm_coachs, ensure_ascii=False),
                json.dumps(norm_joueurs, ensure_ascii=False),
                json.dumps(norm_groupes, ensure_ascii=False),
                now,
            ),
        )
        self.conn.commit()
        return {
            "id": team_id,
            "nom": nom,
            "club": club,
            "categorie": categorie,
            "effectif": effectif,
            "coachs": norm_coachs,
            "joueurs": norm_joueurs,
            "groupes": norm_groupes,
            "saved_at": now,
        }

    def list_equipes(self, account_id: int):
        """Équipes du compte, plus récente en premier."""
        rows = self.conn.execute(
            "SELECT id, nom, club, categorie, effectif, coachs_json, "
            "joueurs_json, groupes_json, saved_at "
            "FROM equipes WHERE compte_id = ? ORDER BY saved_at DESC, id",
            (account_id,),
        ).fetchall()
        return [_equipe_dict(r) for r in rows]

    def get_equipe(self, account_id: int, team_id: str):
        row = self.conn.execute(
            "SELECT id, nom, club, categorie, effectif, coachs_json, "
            "joueurs_json, groupes_json, saved_at "
            "FROM equipes WHERE compte_id = ? AND id = ?",
            (account_id, team_id),
        ).fetchone()
        return _equipe_dict(row) if row is not None else None

    def delete_equipe(self, account_id: int, team_id: str) -> bool:
        cur = self.conn.execute(
            "DELETE FROM equipes WHERE compte_id = ? AND id = ?",
            (account_id, team_id),
        )
        self.conn.commit()
        return cur.rowcount > 0


def _equipe_dict(row) -> dict:
    """Ligne (id, nom, club, categorie, effectif, coachs_json, joueurs_json,
    groupes_json, saved_at)."""
    return {
        "id": row[0],
        "nom": row[1],
        "club": row[2],
        "categorie": row[3],
        "effectif": row[4],
        "coachs": json.loads(row[5]),
        "joueurs": json.loads(row[6]),
        "groupes": json.loads(row[7]),
        "saved_at": row[8],
    }