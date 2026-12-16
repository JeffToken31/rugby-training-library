"""Ateliers des coachs, séparés du catalogue de référence et des effectifs."""

import hashlib
import json
import secrets

_CHAMPS = {"titre", "objectif", "organisation", "deroulement", "consignes", "materiel"}


def _fiche_atelier(data):
    if not isinstance(data, dict) or data.keys() - _CHAMPS:
        raise ValueError("Fiche atelier invalide ou champ inattendu.")
    fiche = {}
    for champ, texte in data.items():
        limite = 100 if champ == "titre" else 1000
        if not isinstance(texte, str) or len(texte.strip()) > limite:
            raise ValueError(f"Champ {champ} invalide ({limite} caractères maximum).")
        if texte.strip():
            fiche[champ] = texte.strip()
    if "titre" not in fiche:
        raise ValueError("Donnez un titre à l’atelier.")
    return fiche


def _portee(club, bibliotheque):
    nom = " ".join(bibliotheque["nom"].split()).casefold()
    return club, bibliotheque["categorie"] or "", nom


def _bibliotheque(club, categorie, nom, equipe_id):
    """Les identifiants d’équipes sont locaux au compte. Le nom normalisé
    dans le club et la catégorie identifie la bibliothèque commune en V1.
    Le condensat sert uniquement d’identifiant, jamais d’autorisation.
    """
    fiche = {"nom": nom, "categorie": categorie, "equipe_id": equipe_id}
    cle = json.dumps(_portee(club, fiche)).encode("utf-8")
    return {"id": hashlib.sha256(cle).hexdigest(), **fiche}


class WorkshopStoreMixin:
    def bibliotheques_ateliers(self, compte):
        """Même périmètre recalculé pour le choix, la lecture et la création."""
        club, categorie = compte["club"], compte["categorie"]
        if not club:
            return {}
        rows = self.conn.execute(
            "SELECT id, nom, categorie, club FROM equipes "
            "WHERE compte_id = ? ORDER BY saved_at DESC, id",
            (compte["id"],),
        )
        result = {}
        ambigues = set()
        equipe_locale = False
        for ident, nom, cat, club_equipe in rows:
            if cat == categorie:
                equipe_locale = True
            if club_equipe is not None and club_equipe != club:
                continue
            biblio = _bibliotheque(club, cat, nom, ident)
            cle = biblio["id"]
            if cle in result:
                ambigues.add(cle)
            result[cle] = biblio
        for cle in ambigues:
            del result[cle]

        if categorie and not equipe_locale:
            partage = self._bibliotheque_unique(club, categorie)
            if partage:
                result[partage["id"]] = partage
        return result

    def _bibliotheque_unique(self, club, categorie):
        """Sans effectif local, ne déduire l’équipe que si le club en a
        une seule dans cette catégorie, même si d’autres n’ont pas publié.
        Aucun joueur, groupe ou identifiant d’équipe d’autrui n’est lu.
        """
        rows = self.conn.execute(
            "SELECT e.nom FROM equipes e JOIN comptes c ON e.compte_id = c.id "
            "WHERE c.club = ? AND e.categorie = ? AND (e.club IS NULL OR e.club = c.club) "
            "ORDER BY e.nom",
            (club, categorie),
        )
        unique = None
        for (nom,) in rows:
            biblio = _bibliotheque(club, categorie, nom, None)
            if unique and unique["id"] != biblio["id"]:
                return None
            unique = biblio
        if unique and self.conn.execute(
            "SELECT 1 FROM ateliers_equipe WHERE club = ? AND categorie = ? AND equipe = ? LIMIT 1",
            _portee(club, unique),
        ).fetchone():
            return unique
        return None

    def list_ateliers(self, club, bibliotheque):
        rows = self.conn.execute(
            "SELECT id, fiche_json FROM ateliers_equipe "
            "WHERE club = ? AND categorie = ? AND equipe = ? ORDER BY rowid DESC",
            _portee(club, bibliotheque),
        )
        return [{"id": ident, **json.loads(fiche)} for ident, fiche in rows]

    def ajouter_atelier(self, club, bibliotheque, data):
        fiche = _fiche_atelier(data)
        ident = secrets.token_hex(16)
        self.conn.execute(
            "INSERT INTO ateliers_equipe (id, club, categorie, equipe, fiche_json) "
            "VALUES (?, ?, ?, ?, ?)",
            (ident, *_portee(club, bibliotheque), json.dumps(fiche, ensure_ascii=False)),
        )
        self.conn.commit()
        return {"id": ident, **fiche}
