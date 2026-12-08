"""Exceptions métier du store applicatif.

Centralisées ici pour éviter les imports croisés entre les modules de
domaine ; chacune correspond à un code HTTP rendu par la couche API.
"""


class AccountExists(Exception):
    """Login déjà enregistré (→ HTTP 409 côté API)."""


class CoachExists(Exception):
    """Nom de coach déjà présent pour le compte (→ HTTP 409 côté API)."""


class JoueurExists(Exception):
    """Joueur déjà présent pour le club (→ HTTP 409 côté API)."""