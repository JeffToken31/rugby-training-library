"""Emplacement du catalogue livré, du site compilé et de la base applicative."""

import os
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = APP_DIR / "exports" / "APPLICATION.json"
DRAFT_PATH = APP_DIR / "data" / "session-draft.example.json"
CUES_PATH = APP_DIR / "data" / "coach-cues.json"
STATIC_DIR = APP_DIR / "web" / "out"


def app_db_path():
    """Chemin de la base d'état, lu à chaque appel.

    Fonction (pas constante) : les tests fixent RTRL_APP_DB vers un fichier
    temporaire après l'import du module.
    """
    return os.environ.get("RTRL_APP_DB") or os.path.join(APP_DIR, "data", "app.sqlite")
