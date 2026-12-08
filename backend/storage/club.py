"""Persistance de l'identité du club et du magasin joueurs (domaine « club »).

Mixin composé dans `AppStore` (voir app_store.py). Deux premières briques
partagées au niveau du club (D4), avant l'entité club de la v2 :
- identité du club (lot peaufinage B, 2026-11-25) : couleurs + logo, clé =
  nom du club (strip) — v2-cadrage §3.4, option A (variables CSS runtime) ;
- magasin joueurs par club (lot P3, cadrage 05, 2026-11-26) : prénom + nom
  uniquement (RGPD v1.1), commun à tous les comptes du club.
"""

from __future__ import annotations

import base64

from backend.storage.base import _utcnow_iso
from backend.storage.errors import JoueurExists
from backend.storage.validation import MAX_CLUB, normalize_player_name


class ClubStoreMixin:
    """Identité du club et magasin joueurs ; méthodes ajoutées à AppStore."""

    # ---------------------------------- identité du club (lot peaufinage B)
    def get_club_theme(self, club):
        """Identité du club (couleurs + logo en data URI) ou None si le club
        n'en a pas. La clé est le nom du club normalisé (strip) — même règle
        que l'enregistrement. Le logo est renvoyé prêt à afficher (data URI)."""
        if not isinstance(club, str):
            return None
        row = self.conn.execute(
            "SELECT couleur_primary, couleur_secondaire, couleur_accent, "
            "logo_mime, logo FROM clubs WHERE club = ?",
            (club.strip(),),
        ).fetchone()
        if row is None:
            return None
        logo = None
        if row[4] is not None:
            b64 = base64.b64encode(row[4]).decode("ascii")
            logo = "data:%s;base64,%s" % (row[3], b64)
        return {
            "couleurs": {
                "primary": row[0],
                "secondary": row[1],
                "accent": row[2],
            },
            "logo": logo,
        }

    def set_club_theme(self, club, couleurs, logo, logo_mime):
        """Crée ou remplace l'identité du club (upsert). `logo` : octets
        (PNG/SVG validés) ou None pour retirer le logo. Renvoie l'identité
        enregistrée, telle qu'elle sera servie par get_club_theme."""
        now = _utcnow_iso()
        self.conn.execute(
            "INSERT INTO clubs (club, couleur_primary, couleur_secondaire, "
            "couleur_accent, logo_mime, logo, saved_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (club) DO UPDATE SET "
            "couleur_primary = excluded.couleur_primary, "
            "couleur_secondaire = excluded.couleur_secondaire, "
            "couleur_accent = excluded.couleur_accent, "
            "logo_mime = excluded.logo_mime, "
            "logo = excluded.logo, "
            "saved_at = excluded.saved_at",
            (
                club.strip(),
                couleurs["primary"],
                couleurs["secondary"],
                couleurs["accent"],
                logo_mime,
                logo,
                now,
            ),
        )
        self.conn.commit()
        return self.get_club_theme(club)

    def list_clubs(self):
        """Noms de club distincts (table comptes) pour les suggestions du
        formulaire d'inscription (lot L1, cadrage 06, 2026-11-27) : non
        vides, strip, dé-doublonnés casefold (accents comptent — même règle
        d'orthographe que partout dans l'app), ordre alphabétique. Les noms
        seuls : l'endpoint est public (le formulaire s'utilise sans
        session), aucune donnée personnelle n'est livrée."""
        rows = self.conn.execute(
            "SELECT club FROM comptes "
            "WHERE club IS NOT NULL AND TRIM(club) != '' ORDER BY id"
        ).fetchall()
        par_canon = {}
        for (raw,) in rows:
            if not isinstance(raw, str):
                continue
            club = raw.strip()
            if not club:
                continue
            par_canon.setdefault(club.casefold(), club)
        return [par_canon[cle] for cle in sorted(par_canon)]

    # ---------------------------------------------------- magasin joueurs par club
    def ajouter_joueur_club(self, club, joueur) -> dict:
        """Ajoute un joueur au magasin du club (lot P3, cadrage 05,
        2026-11-26, D4). Clé = nom du club (strip, même règle que `clubs`) :
        le magasin est commun à tous les comptes du club — le gestionnaire
        saisit, les coachs lisent. Joueur = prénom + nom uniquement (RGPD
        v1.1) : aucun autre champ n'est accepté ni stocké. Lève ValueError
        si le club ou le nom est invalide, JoueurExists si un joueur de ce
        nom existe déjà pour le club (comparaison insensible à la casse :
        le doublon est une faute de frappe, elle se corrige par une
        suppression)."""
        if not isinstance(club, str) or not club.strip():
            raise ValueError("Nom de club requis (texte de 80 caractères au plus).")
        club = club.strip()
        if len(club) > MAX_CLUB:
            raise ValueError("Nom de club trop long (80 caractères au plus).")
        joueur = normalize_player_name(joueur)
        if self.conn.execute(
            "SELECT 1 FROM joueurs_club WHERE club = ? "
            "AND joueur = ? COLLATE NOCASE",
            (club, joueur),
        ).fetchone() is not None:
            raise JoueurExists(joueur)
        now = _utcnow_iso()
        self.conn.execute(
            "INSERT INTO joueurs_club (club, joueur, saved_at) VALUES (?, ?, ?)",
            (club, joueur, now),
        )
        self.conn.commit()
        return {"club": club, "joueur": joueur, "saved_at": now}

    def supprimer_joueur_club(self, club, joueur) -> None:
        """Retire un joueur du magasin du club (lot P3). Lève ValueError si
        le club est absent/vide, si le nom est invalide ou si le joueur est
        inconnu pour ce club (comparaison insensible à la casse)."""
        if not isinstance(club, str) or not club.strip():
            raise ValueError("Nom de club requis (texte de 80 caractères au plus).")
        joueur = normalize_player_name(joueur)
        cur = self.conn.execute(
            "DELETE FROM joueurs_club WHERE club = ? "
            "AND joueur = ? COLLATE NOCASE",
            (club.strip(), joueur),
        )
        if cur.rowcount != 1:
            raise ValueError("Joueur introuvable.")
        self.conn.commit()

    def list_joueurs_club(self, club):
        """Magasin joueurs du club (lot P3, clé = nom du club) : liste de
        chaînes prénom + nom, ordre alphabétique insensible à la casse. Un
        club sans joueur — ou un nom de club absent/vide — renvoie la liste
        vide. Le magasin n'est rattaché à aucun compte : tout compte qui
        connaît le club lit la même liste."""
        if not isinstance(club, str) or not club.strip():
            return []
        rows = self.conn.execute(
            "SELECT joueur FROM joueurs_club WHERE club = ? "
            "ORDER BY joueur COLLATE NOCASE",
            (club.strip(),),
        ).fetchall()
        return [r[0] for r in rows]