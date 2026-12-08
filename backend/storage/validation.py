"""Validation des entrées du store applicatif.

Concentré ici : les constantes de domaine que les validateurs appliquent
(MAX_CLUB, CATEGORIES, limites de mot de passe), les expressions régulières
de format, et les fonctions `normalize_*` / `*_ok` utilisées par les modules
de persistance et par la couche HTTP. Ce module ne dépend d'aucune autre
part du store : il ne fait que valider des valeurs.
"""

from __future__ import annotations

import re

# Lot club (cadrage 03) : club = texte facultatif ≤ 80 caractères ;
# catégorie = liste contrôlée, facultative.
MAX_CLUB = 80
CATEGORIES = ("babys", "U6", "U8", "U10", "U12", "U14", "U16", "U18", "Autre")

MIN_PASSWORD = 8
MAX_PASSWORD = 128

LOGIN_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{1,31}$")
DRAFT_ID_RE = re.compile(r"^[a-z0-9._-]{1,128}$", re.IGNORECASE)


def normalize_login(login: str) -> str:
    """Normalise (trim + minuscules) et valide le login.

    Lève ValueError si le login normalisé n'est pas composé de 2 à 32
    caractères parmi lettres, chiffres, « . _ - » (sans espace ni accent).
    """
    if not isinstance(login, str):
        raise ValueError(login)
    login = login.strip().lower()
    if not LOGIN_RE.fullmatch(login):
        raise ValueError(login)
    return login


def normalize_coach_name(nom) -> str:
    """Nom d'un coach sans compte (tranché v1.1, 2026-11-24) : texte libre,
    trim + espaces internes ramenés à un seul, 2 à 80 caractères.

    Indépendant de normalize_login : un nom contient espaces et accents, un
    login non. Lève ValueError sinon.
    """
    if not isinstance(nom, str):
        raise ValueError(nom)
    nom = " ".join(nom.split())
    if not (2 <= len(nom) <= MAX_CLUB):
        raise ValueError(nom)
    return nom


def normalize_player_name(nom) -> str:
    """Joueur d'une équipe enregistrée (lot L3, v1.1) : prénom + nom,
    même forme que normalize_coach_name — texte, trim + espaces internes
    ramenés à un seul, 2 à 80 caractères. RGPD v1.1 : rien d'autre n'est
    collecté (le formulaire n'a pas d'autre champ joueur). Lève ValueError
    sinon.
    """
    return normalize_coach_name(nom)


def password_ok(password) -> bool:
    return isinstance(password, str) and MIN_PASSWORD <= len(password) <= MAX_PASSWORD


def club_ok(club) -> bool:
    """Nom de club : absent (None) ou texte de ≤ MAX_CLUB caractères."""
    if club is None:
        return True
    return isinstance(club, str) and len(club.strip()) <= MAX_CLUB


# Lot peaufinage B (2026-11-25) — identité du club (v2-cadrage §3.4, option A) :
# couleurs hexadécimales + logo PNG ou SVG statique ≤ 500 Ko. Le logo est une
# marque du club, pas une donnée personnelle (pas de contrainte RGPD).
COULEUR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
LOGO_MAX_OCTETS = 500 * 1000
_MIME_LOGO = ("image/png", "image/svg+xml")
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
_SVG_DYNAMIQUE_RE = re.compile(r"(<script|javascript:|on\w+\s*=)", re.IGNORECASE)


def couleur_ok(couleur) -> bool:
    """Couleur du club : absente (None) ou hexadécimale #RRGGBB."""
    if couleur is None:
        return True
    return isinstance(couleur, str) and COULEUR_RE.fullmatch(couleur) is not None


def mime_logo(data):
    """Format du logo d'après les octets seuls (v2-cadrage §3.4 : le type,
    la taille, pas d'exécutables) : « image/png » (signature), « image/svg+xml »
    (texte UTF-8 commençant par <svg ou <?xml), ou None."""
    if not data or not isinstance(data, (bytes, bytearray)):
        return None
    if data.startswith(_PNG_MAGIC):
        return "image/png"
    try:
        texte = bytes(data).decode("utf-8")
    except UnicodeDecodeError:
        return None
    debut = texte.lstrip()
    if debut.startswith("<svg") or debut.startswith("<?xml"):
        return "image/svg+xml"
    return None


def logo_ok(data, mime) -> bool:
    """Logo du club : PNG ou SVG UTF-8 statique, ≤ 500 Ko.

    Le SVG est du texte : on refuse scripts, URIs javascript: et attributs
    événementiels (onload=…). Pas de décodage PNG complet — la signature et
    la taille suffisent au périmètre (v2-cadrage §3.4).
    """
    if mime_logo(data) != mime or len(data) > LOGO_MAX_OCTETS:
        return False
    if mime == "image/svg+xml":
        return _SVG_DYNAMIQUE_RE.search(data.decode("utf-8")) is None
    return True


def categorie_ok(categorie) -> bool:
    """Catégorie : absente (None) ou présente dans la liste contrôlée."""
    return categorie is None or categorie in CATEGORIES


def draft_id_ok(draft_id) -> bool:
    return isinstance(draft_id, str) and bool(DRAFT_ID_RE.fullmatch(draft_id))