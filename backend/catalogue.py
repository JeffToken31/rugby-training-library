"""Vue de lecture pour l'application : recherche, fiches, médias et conseils."""

import json
import os
import re
import unicodedata

from backend.config import APP_DIR, CUES_PATH, DATA_PATH


def _load_payload():
    with open(DATA_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


PAYLOAD = _load_payload()
EXERCISES = PAYLOAD["exercises"]
BY_ID = {e["id"]: e for e in EXERCISES}


def fold(text):
    """Minuscules + sans accents : « é » et « e » tombent ensemble."""
    if not text:
        return ""
    normalized = unicodedata.normalize("NFD", text).lower()
    normalized = re.sub(r"[\u0300-\u036f]", "", normalized).replace("œ", "oe").replace("æ", "ae")
    return " ".join(re.sub("[’‘']", " ", normalized).split())


TAG_LABELS = {tag["id"]: tag["label"] for tag in PAYLOAD["tag_taxonomy"]["tags"]}


def _search_match(terms, e):
    """Chaque terme peut apparaître dans les titres, le résumé ou les tags."""
    fields = [e.get(key) or "" for key in ("title", "original_title", "summary")]
    fields.extend(TAG_LABELS.get(tag, "") for tag in e.get("tag_ids", []))
    text = fold(" ".join(fields))
    return all(term in text for term in terms)


def select_catalogue(query=None, tag_ids=(), match="all", include_incomplete=True, usage=None):
    """Filtrer la vue catalogue.

    La sémantique des tags est identique à exercise_tags.select
    (« all » = tous les tags demandés présents ; « any » = au moins un),
    sauf un écart délibéré : un tag inconnu donne 0 carte ici (le filtre
    est permissif, l'API répond 200 avec une liste vide) là où
    exercise_tags.select lève ValueError (« Filtre inconnu ») — la vue
    utilisateur n'a pas à connaître le taxon en avance, le validateur
    catalogue oui. Les fiches incomplètes sont affichées par défaut
    (défaut produit : tout le catalogue, avec badge d'état) ; usage =
    « WARMUP » restreint à session_uses.
    """
    wanted = [t for t in tag_ids if t]
    terms = fold(query).split()
    out = []
    for e in EXERCISES:
        if not include_incomplete and not e["quality"]["default_visible"]:
            continue
        if usage is not None and usage not in e.get("session_uses", []):
            continue
        if wanted and match == "all" and not set(wanted) <= set(e.get("tag_ids", [])):
            continue
        if wanted and match == "any" and not (set(wanted) & set(e.get("tag_ids", []))):
            continue
        if terms and not _search_match(terms, e):
            continue
        out.append(card_for(e))
    return out


def card_for(e):
    """Carte de liste : l'essentiel de la fiche, sans les rubriques longues."""
    pd = e.get("planning_duration") or {}
    return {
        "id": e["id"],
        "title": e["title"],
        "original_title": e.get("original_title"),
        "summary": e.get("summary"),
        "state": e["quality"]["state"],
        "default_visible": e["quality"]["default_visible"],
        "tag_ids": e.get("tag_ids", []),
        "session_uses": e.get("session_uses", []),
        "planning_min_seconds": pd.get("min_seconds"),
        "planning_max_seconds": pd.get("max_seconds"),
        "duration_status": pd.get("status"),
        "media": media_for(e),
        "video_link": media_link_for(e),
    }


def media_for(e):
    """Médias d'une fiche, selon le rattachement officiel du catalogue.

    Le rattachement fiche → supplément est `m8_candidates` (unified_catalogue) :
    une vidéo candidate au plus par fiche, jamais les liens bruts du PDF.
    Libellé officiel : « Lien extrait du PDF fourni : vidéo candidate.
    Association issue des annotations, visionnage non validé. »
    La « capture locale » = l'archive PDF du supplément, indiquée seulement
    si elle est réellement présente sur la machine (indicateur, pas une copie).
    """
    result = {"video": None, "local_capture": None}
    for sup in PAYLOAD.get("source_supplements", []):
        url = (sup.get("m8_candidates") or {}).get(e["id"])
        if url is None:
            continue
        archive = sup.get("local_archive")
        result["video"] = {
            "url": url,
            "review_status": sup.get("video_review_status"),
        }
        result["local_capture"] = {
            "archive": archive,
            "available": _archive_present(archive),
            "redistribute_pdf": sup.get("redistribute_pdf", False),
        }
        break
    return result


def _archive_present(path):
    """L'archive est-elle sur la machine ? (indicateur, jamais une copie)."""
    if not path:
        return False
    full = os.path.join(APP_DIR, path) if not os.path.isabs(path) else path
    return os.path.isfile(full)


def media_link_for(e):
    """Lien vidéo attaché à la fiche lors de la relecture (172 fiches, 2026-11-22).

    Provenance : data/media-links-20261122.json, contrôlée à la charge
    (application_data.build). Trois états possibles :
    - url + is_variant False : l'exercice filmé (source documentaire ou
      recherche) ;
    - url + is_variant True : variante filmée, l'écart est annoncé dans
      variant_note ;
    - url None : pas de lien, pas de variante — déclaré tel quel.
    Distinct de media_for (suppléments PDF) ; les deux restent visibles.
    """
    link = PAYLOAD.get("media_links", {}).get(e["id"])
    if not link or not link.get("url"):
        return None
    return {
        "url": link["url"],
        "title": link.get("title"),
        "is_variant": link["is_variant"],
        "variant_note": link.get("variant_note"),
        "origin": link["origin"],
    }


def fiche_for(eid):
    e = BY_ID.get(eid)
    if e is None:
        return None
    out = card_for(e)
    out.update({
        "theme": e.get("theme"),
        "fields": e.get("fields", {}),
        "documentary_fields": e.get("documentary_fields", {}),
        "u8_adaptation": e.get("u8_adaptation"),
        "u8_proposed_settings": e.get("u8_proposed_settings"),
        "participants_scope": e.get("participants_scope"),
        "age_source": e.get("age_source"),
        "source": e.get("source"),
        "locator": e.get("locator"),
        "references": e.get("references"),
        "observation": e.get("observation"),
        "coach_cues": e.get("coach_cues"),
        "source_conflicts": e.get("source_conflicts"),
        "bout_seconds": e.get("bout_seconds"),
        "preparation_questions": e.get("preparation_questions"),
        "planning_duration": e.get("planning_duration"),
        "tagging": e.get("tagging"),
        "missing_review": e.get("missing_review"),
        "duplicate_review": e.get("duplicate_review"),
        "session_uses": e.get("session_uses", []),
        "warmup_usage": e.get("warmup_usage"),
        "quality": e["quality"],
    })
    return out


def catalogue_view():
    return {
        "schema_version": PAYLOAD.get("schema_version"),
        "field_names": PAYLOAD.get("field_names"),
        "families": PAYLOAD.get("families"),
        "canonical_game_groups": PAYLOAD.get("canonical_game_groups"),
        "summary": PAYLOAD.get("summary"),
        "policy": PAYLOAD.get("policy"),
        "tag_taxonomy": PAYLOAD.get("tag_taxonomy"),
        "warmup_collection": PAYLOAD.get("warmup_collection"),
        # Le catalogue complet (fiches non visibles par défaut comprises) :
        # le front réapplique la même sélection que select_catalogue (miroir
        # testé dans web/lib/filter.ts) et pilote lui-même l'interrupteur
        # « incomplètes ». Livrer seulement les visibles rendrait cet
        # interrupteur hors d'usage côté client.
        "cards": select_catalogue(include_incomplete=True),
    }


def conseils():
    """GET /api/conseils → conseils coach (data/coach-cues.json).

    Lecture fraîche à chaque requête : ajouter ou corriger des conseils
    dans le fichier ne demande ni code ni redémarrage. Fichier absent ou
    illisible → {"records": []} : la section est vide, jamais bloquante.
    Contenu général de l'app (pas de données de compte) : pas
    d'authentification requise.
    """
    try:
        with open(CUES_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = {"version": 0, "scope": "", "records": []}
    if not isinstance(data, dict) or not isinstance(data.get("records"), list):
        data = {"version": 0, "scope": "", "records": []}
    return data
