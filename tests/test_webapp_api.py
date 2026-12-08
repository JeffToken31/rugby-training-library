"""Lot 1 — API de webapp.py, testée en WSGI (pas de serveur lancé).

Critère 4 du charter : la cohérence des filtres tags avec
exercise_tags.select est vérifiée sur trois cas (all, any,
incomplètes incluses). La recherche est vérifiée pour
l'insensibilité aux accents et les 3 champs (titre, original_title,
résumé).
"""
import io
import json
import tempfile
import unittest
import unicodedata
from pathlib import Path
from unittest import mock
from urllib.parse import quote

from backend import catalogue
from corpus import exercise_tags as tags
import webapp

ROOT = Path(__file__).resolve().parents[1]


def _fold_independent(text):
    """Même pliage accents, écrit à part pour rester indépendant de webapp."""
    if not text:
        return ""
    return unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode("ascii").lower()


def call(path, method="GET", query="", data=None):
    captured = {}

    def start_response(status, headers):
        captured["status"] = status
        captured["headers"] = dict(headers)

    environ = {"PATH_INFO": path, "REQUEST_METHOD": method, "QUERY_STRING": query}
    if data is not None:
        raw = data if isinstance(data, (bytes, bytearray)) else json.dumps(data, ensure_ascii=False).encode("utf-8")
        environ["wsgi.input"] = io.BytesIO(raw)
        environ["CONTENT_LENGTH"] = str(len(raw))
    body = b"".join(webapp.application(environ, start_response))
    code = int(captured["status"].split(" ", 1)[0])
    return code, captured["headers"], body


def call_json(path, query="", data=None, method="GET"):
    code, headers, body = call(path, query=query, data=data, method=method)
    return code, json.loads(body)


class WebappApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads((ROOT / "exports/APPLICATION.json").read_text(encoding="utf-8"))

    def _expected_search(self, q):
        qf = _fold_independent(q)
        out = []
        for e in self.payload["exercises"]:
            if (
                qf in _fold_independent(e.get("title"))
                or qf in _fold_independent(e.get("original_title"))
                or qf in _fold_independent(e.get("summary"))
            ):
                out.append(e["id"])
        return out

    # ------------------------------------------------------------------
    # /api/catalogue
    # ------------------------------------------------------------------
    def test_catalogue_view_shape_and_counts(self):
        code, view = call_json("/api/catalogue")
        self.assertEqual(code, 200)
        # 173 : + ffr-m8-lecture-jeu-11c1 (fiche ajoutée le 2026-11-24) ;
        # visible par défaut (DOCUMENTED_CORE) → 164 visibles.
        self.assertEqual(view["summary"]["records"], 173)
        # Le catalogue complet est livré (173 cartes) ; la sélection
        # « masquer les incomplètes » est réappliquée côté client sur
        # default_visible. Par défaut : 164 visibles, 9 incomplètes masquées.
        self.assertEqual(len(view["cards"]), 173)
        default_visible = [c for c in view["cards"] if c["default_visible"]]
        self.assertEqual(len(default_visible), 164)
        self.assertEqual(len(view["tag_taxonomy"]["tags"]), 26)
        self.assertEqual(len(view["families"]), 22)
        self.assertTrue(view["policy"]["note"])
        self.assertIn("collection", view["policy"])

    def test_catalogue_media_join_official(self):
        code, view = call_json("/api/catalogue")
        # 4 fiches ont une vidéo candidate dans le rattachement officiel ;
        # 3 d'entre elles sont INCOMPLETES (default_visible = False).
        with_video = {c["id"] for c in view["cards"] if c["media"]["video"]}
        self.assertEqual(
            with_video,
            {
                "ffr-carre-atelier",
                "ffr-carre2-atelier",
                "ffr-gazelles-atelier",
                "ffr-protege-atelier",
            },
        )
        # Seul le carré2 est visible par défaut.
        visible_video = {
            c["id"] for c in view["cards"] if c["media"]["video"] and c["default_visible"]
        }
        self.assertEqual(visible_video, {"ffr-carre2-atelier"})
        # La capture locale est absente dans la copie mission : indicateur honnête.
        for c in view["cards"]:
            if c["media"]["video"] is not None:
                self.assertFalse(c["media"]["local_capture"]["available"])

    def test_media_join_complete_with_incomplete_included(self):
        code, body = call_json("/api/recherche", query="include_incomplete=true")
        self.assertEqual(body["count"], 173)
        with_video = {c["id"] for c in body["cards"] if c["media"]["video"]}
        self.assertEqual(
            with_video,
            {
                "ffr-carre-atelier",
                "ffr-carre2-atelier",
                "ffr-gazelles-atelier",
                "ffr-protege-atelier",
            },
        )

    # ------------------------------------------------------------------
    # /api/recherche
    # ------------------------------------------------------------------
    def test_recherche_default_no_params(self):
        # Défaut produit (2026-11-18) : les fiches incomplètes sont
        # affichées, badge d'état à l'appui.
        code, body = call_json("/api/recherche")
        self.assertEqual(code, 200)
        self.assertEqual(body["count"], 173)
        self.assertEqual(len(body["cards"]), 173)

    def test_recherche_hide_incomplete(self):
        code, body = call_json("/api/recherche", query="include_incomplete=false")
        self.assertEqual(code, 200)
        self.assertEqual(body["count"], 164)
        self.assertEqual(len(body["cards"]), 164)

    def test_recherche_accent_insensitive(self):
        # « récupérer » accentué ou non tombe sur le même ensemble.
        expected = self._expected_search("recuperer")
        self.assertGreater(len(expected), 0)
        for q in ("recuperer", "récupérer", "RECUPERER"):
            code, body = call_json("/api/recherche", query=f"q={quote(q)}")
            self.assertEqual(code, 200)
            self.assertEqual([c["id"] for c in body["cards"]], expected, f"q={q!r}")

    def test_recherche_matches_exercise_tags_select_all(self):
        # Parité explicite sur l'ensemble visible (incomplètes masquées) :
        # le défaut produit « incomplètes affichées » est testé ailleurs.
        tag_ids = ["skill:passe", "format:surnombre"]
        expected = [e["id"] for e in tags.select(self.payload, tag_ids)]
        code, body = call_json(
            "/api/recherche",
            query="tags=skill%3Apasse,format%3Asurnombre&match=all&include_incomplete=false",
        )
        self.assertEqual(code, 200)
        self.assertEqual([c["id"] for c in body["cards"]], expected)

    def test_recherche_matches_exercise_tags_select_any(self):
        tag_ids = ["skill:passe", "format:surnombre"]
        expected = [e["id"] for e in tags.select(self.payload, tag_ids, "any")]
        code, body = call_json(
            "/api/recherche",
            query="tags=skill%3Apasse,format%3Asurnombre&match=any&include_incomplete=false",
        )
        self.assertEqual(code, 200)
        self.assertEqual([c["id"] for c in body["cards"]], expected)

    def test_recherche_matches_exercise_tags_select_incomplete(self):
        tag_ids = ["skill:plaquage"]
        expected = [e["id"] for e in tags.select(self.payload, tag_ids, include_incomplete=True)]
        self.assertEqual(expected, ["bib-plaquage-a-genoux", "bib-plaquage-balise",
                                     "bib-plaquage-soutien", "bib-plaquage-tenue",
                                     "ffr-guide-m8-1c1", "ffr-plaquage-atelier",
                                     "wr-gir-bulldog"])
        code, body = call_json(
            "/api/recherche", query="tags=skill%3Aplaquage&include_incomplete=true"
        )
        self.assertEqual(code, 200)
        self.assertEqual([c["id"] for c in body["cards"]], expected)

    def test_recherche_usage_warmup(self):
        expected = [
            e["id"]
            for e in tags.select(self.payload, session_use="WARMUP")
        ]
        self.assertEqual(len(expected), 8)
        code, body = call_json("/api/recherche", query="usage=WARMUP")
        self.assertEqual(code, 200)
        self.assertEqual(body["count"], 8)
        self.assertEqual([c["id"] for c in body["cards"]], expected)

    def test_recherche_tag_inconnu_permissif(self):
        # n1 (tranché le 2026-11-22) : un tag inconnu donne 0 carte (200,
        # liste vide), pas une erreur — écart délibéré documenté dans le
        # docstring de catalogue.select_catalogue. Le validateur
        # exercise_tags.select reste strict sur le même tag.
        code, body = call_json("/api/recherche", query="tags=skill:invented")
        self.assertEqual(code, 200)
        self.assertEqual(body["count"], 0)
        self.assertEqual(body["cards"], [])
        with self.assertRaises(ValueError):
            tags.select(self.payload, ["skill:invented"])

    # ------------------------------------------------------------------
    # /api/fiches/<id>
    # ------------------------------------------------------------------
    def test_fiche_exists(self):
        code, fiche = call_json("/api/fiches/au-pop-race")
        self.assertEqual(code, 200)
        self.assertEqual(fiche["id"], "au-pop-race")
        self.assertIn("fields", fiche)
        self.assertIn("objectives", fiche["fields"])
        self.assertEqual(fiche["quality"]["state"], "DOCUMENTED_CORE")
        self.assertEqual(fiche["state"], "DOCUMENTED_CORE")

    def test_fiche_404(self):
        code, body = call_json("/api/fiches/inconnue-123")
        self.assertEqual(code, 404)
        self.assertIn("error", body)

    def test_fiche_media_video(self):
        code, fiche = call_json("/api/fiches/ffr-carre-atelier")
        self.assertEqual(code, 200)
        self.assertIsNotNone(fiche["media"]["video"])
        self.assertEqual(fiche["media"]["video"]["review_status"], "NOT_VIEWED")

    # ------------------------------------------------------------------
    # Statique
    # ------------------------------------------------------------------
    def test_static_serving(self):
        index = ROOT / "web" / "out" / "index.html"
        if not index.is_file():
            self.skipTest("web/out non construit")
        code, headers, body = call("/")
        self.assertEqual(code, 200)
        self.assertIn("text/html", headers["Content-Type"])
        self.assertIn(b"<html", body)

    def test_url_propre_resoud_vers_sa_page_html(self):
        """Régres. — /connexion renvoie la page de connexion, pas le catalogue.

        Le routage statique doit résoudre une URL propre vers <path>.html avant
        le fallback SPA ; sans cela le fallback servait index.html (le
        catalogue) au lieu du formulaire de connexion.
        """
        index = ROOT / "web" / "out" / "connexion.html"
        if not index.is_file():
            self.skipTest("web/out non construit")
        code, headers, body = call("/connexion")
        self.assertEqual(code, 200)
        self.assertIn("text/html", headers["Content-Type"])
        self.assertIn(b'"page":"/connexion"', body)
        # Pas le catalogue (le fallback SPA) : son marqueur de page est différent.
        self.assertNotIn(b'"page":"/"', body)

    def test_static_path_traversal_blocked(self):
        code, headers, body = call("/../webapp.py")
        self.assertEqual(code, 404)

    def test_head_returns_no_body(self):
        code, headers, body = call("/api/catalogue", method="HEAD")
        self.assertEqual(code, 200)
        self.assertEqual(body, b"")


class SeanceApiTests(unittest.TestCase):
    """Lot 3 — API /api/seances (trame de référence + validation).

    La trame 70/90 est servée telle quelle (gabarit de départ). La
    validation sépare les erreurs bloquantes des avertissements non
    bloquants et retourne la minutage dérivée (marge, opposition).
    """

    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads((ROOT / "exports/APPLICATION.json").read_text(encoding="utf-8"))
        cls.by_id = {e["id"]: e for e in cls.payload["exercises"]}
        cls.incomplete_id = next(
            e["id"] for e in cls.payload["exercises"] if e["quality"]["state"] == "INCOMPLETE"
        )

    def _trame(self):
        code, trame = call_json("/api/seances/trame-u8")
        self.assertEqual(code, 200)
        return json.loads(json.dumps(trame))  # copie profonde indépendante

    def test_trame_renvoit_la_reference_70_90(self):
        trame = self._trame()
        self.assertEqual(trame["duration_min"], 70)
        self.assertEqual(trame["creneau_min"], 90)
        self.assertEqual(len(trame["blocks"]), 3)
        workshops = [b for b in trame["blocks"] if b["kind"] == "WORKSHOPS"]
        self.assertEqual(len(workshops), 1)
        self.assertEqual(len(workshops[0]["rounds"]), 2)
        # Les ateliers de la trame sont les deux variantes du club (cadrage
        # 2026-12-08) : titre + provenance « variante du club », variant_id nul
        # (ce ne sont pas des fiches du catalogue).
        titres = set()
        for rnd in workshops[0]["rounds"]:
            for slot in rnd["assignments"]:
                self.assertIsNone(slot["variant_id"])
                self.assertEqual(slot["provenance"], "variante du club")
                titres.add(slot["titre"])
        self.assertEqual(
            titres,
            {"1+1 contre 1 — soutien au poteau", "Plaquage 1 contre 1 — choix du couloir"},
        )

    def test_valider_trame_reference_ok(self):
        trame = self._trame()
        code, res = call_json("/api/seances/valider", data=trame, method="POST")
        self.assertEqual(code, 200)
        self.assertTrue(res["valide"])
        self.assertEqual(res["erreurs"], [])
        self.assertEqual(res["minutage"]["marge_min"], 20)
        self.assertEqual(res["minutage"]["opposition_min"], 50)
        self.assertEqual(res["minutage"]["creneau_min"], 90)
        self.assertEqual(res["minutage"]["planifie_min"], 70)

    def test_valider_avertissement_non_bloquant(self):
        # Faire dépasser le créneau produit un avertissement, pas une erreur.
        trame = self._trame()
        trame["creneau_min"] = 60  # 70 > 60 → dépassement
        code, res = call_json("/api/seances/valider", data=trame, method="POST")
        self.assertEqual(code, 200)
        self.assertTrue(res["valide"])  # non bloquant
        self.assertEqual(res["erreurs"], [])
        self.assertTrue(any("Dépassement du créneau" in a for a in res["avertissements"]))

    def test_valider_exercice_incomplet_utilisable(self):
        # Tranché 2026-11-22 : une fiche INCOMPLETE reste utilisable en
        # séance — la validation passe, l'incomplétude est déclarée (libellés
        # fiches), elle ne bloque plus.
        trame = self._trame()
        slot = trame["blocks"][1]["rounds"][0]["assignments"][0]
        slot["variant_id"] = self.incomplete_id
        code, res = call_json("/api/seances/valider", data=trame, method="POST")
        self.assertEqual(code, 200)
        self.assertTrue(res["valide"])
        self.assertEqual(res["erreurs"], [])

    def test_valider_exercice_inconnu_refuse(self):
        trame = self._trame()
        slot = trame["blocks"][1]["rounds"][0]["assignments"][0]
        slot["variant_id"] = "n'existe-pas-123"
        code, res = call_json("/api/seances/valider", data=trame, method="POST")
        self.assertEqual(code, 200)
        self.assertFalse(res["valide"])
        self.assertTrue(any("Exercice inconnu" in e for e in res["erreurs"]))

    def test_valider_corps_invalide_400(self):
        code, body = call_json("/api/seances/valider", data=b"{ pas du json }", method="POST")
        self.assertEqual(code, 400)
        self.assertIn("error", body)

    def test_valider_get_405(self):
        code, body = call_json("/api/seances/valider")
        self.assertEqual(code, 405)


class PlanMalformeApiTests(unittest.TestCase):
    """M1/m1/M2 — un brouillon malformé (champ manquant côté plan) vaut 400
    lisible, jamais 500 ; les flottants entiers sont acceptés comme côté front
    (miroir Number.isInteger) ; une Content-Length négative est refusée avant
    le read (qui bloquait le serveur en un thread)."""

    def _trame(self):
        code, trame = call_json("/api/seances/trame-u8")
        self.assertEqual(code, 200)
        return json.loads(json.dumps(trame))  # copie profonde indépendante

    def _valider(self, trame):
        return call_json("/api/seances/valider", data=trame, method="POST")

    def test_groupe_sans_id_400_lisible(self):
        trame = self._trame()
        del trame["groups"][0]["id"]
        code, body = self._valider(trame)
        self.assertEqual(code, 400)
        self.assertEqual(body["error"], "Plan malformé : Groupe sans 'id'")

    def test_affectation_sans_group_id_400_lisible(self):
        trame = self._trame()
        slot = trame["blocks"][1]["rounds"][0]["assignments"][0]
        del slot["group_id"]
        code, body = self._valider(trame)
        self.assertEqual(code, 400)
        self.assertEqual(body["error"], "Plan malformé : Affectation sans 'group_id'")

    def test_affectation_sans_station_id_400_lisible(self):
        trame = self._trame()
        slot = trame["blocks"][1]["rounds"][0]["assignments"][0]
        del slot["station_id"]
        code, body = self._valider(trame)
        self.assertEqual(code, 400)
        self.assertEqual(body["error"], "Plan malformé : Affectation sans 'station_id'")

    def test_affectation_sans_variant_id_400_lisible(self):
        trame = self._trame()
        slot = trame["blocks"][1]["rounds"][0]["assignments"][0]
        del slot["variant_id"]
        code, body = self._valider(trame)
        self.assertEqual(code, 400)
        self.assertEqual(body["error"], "Plan malformé : Affectation sans 'variant_id'")

    def test_flottants_entiers_acceptes_comme_cote_front(self):
        trame = self._trame()
        trame["blocks"][0]["duration_min"] = 20.0
        trame["duration_min"] = 70.0
        trame["creneau_min"] = 90.0
        code, res = self._valider(trame)
        self.assertEqual(code, 200)
        self.assertTrue(res["valide"])
        self.assertEqual(res["erreurs"], [])
        self.assertEqual(res["minutage"]["planifie_min"], 70)
        self.assertEqual(res["minutage"]["creneau_min"], 90)
        self.assertEqual(res["minutage"]["marge_min"], 20)

    def test_flottant_fractionnaire_refuse(self):
        trame = self._trame()
        trame["blocks"][0]["duration_min"] = 20.5
        code, res = self._valider(trame)
        self.assertEqual(code, 200)
        self.assertFalse(res["valide"])
        self.assertIn("Durées de blocs invalides", res["erreurs"])

    def test_contenu_length_negatif_400_avant_read(self):
        # M2 : le read à longueur négative bloquait le serveur ; refus 400.
        raw = b"{}"
        captured = {}

        def start_response(status, headers):
            captured["status"] = status

        # Environ assemblé à la main : call() impose CONTENT_LENGTH = len(raw),
        # ce qui rendrait le cas négatif introuvable.
        environ = {
            "PATH_INFO": "/api/seances/valider",
            "REQUEST_METHOD": "POST",
            "QUERY_STRING": "",
            "wsgi.input": io.BytesIO(raw),
            "CONTENT_LENGTH": "-5",
        }
        body = b"".join(webapp.application(environ, start_response))
        code = int(captured["status"].split(" ", 1)[0])
        self.assertEqual(code, 400)
        self.assertEqual(json.loads(body)["error"], "Longueur de requête invalide.")


# ------------------------------------------------------------------
# /api/conseils (tranché 2026-11-22) : data/coach-cues.json lu à chaque
# requête ; absent ou malformé → {"records": []}, jamais bloquant.
# ------------------------------------------------------------------
class ConseilsApiTests(unittest.TestCase):
    def _call_conseils(self, payload=None, raw=None):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "coach-cues.json"
            if raw is not None:
                p.write_text(raw, encoding="utf-8")
            elif payload is not None:
                p.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            with mock.patch.object(catalogue, "CUES_PATH", str(p)):
                return call_json("/api/conseils")

    def test_fichier_present_livre_les_enregistrements(self):
        payload = {
            "version": 1,
            "scope": "Repères de test",
            "records": [
                {
                    "variant_id": "rc-pairs",
                    "origin": "AI_INFERRED",
                    "success_indicator": "indice",
                    "coach_observation": "à observer",
                }
            ],
        }
        code, body = self._call_conseils(payload)
        self.assertEqual(code, 200)
        self.assertEqual(body["version"], 1)
        self.assertEqual(body["scope"], "Repères de test")
        self.assertEqual(len(body["records"]), 1)
        self.assertEqual(body["records"][0]["variant_id"], "rc-pairs")

    def test_fichier_absent_etat_vide(self):
        code, body = self._call_conseils()
        self.assertEqual(code, 200)
        self.assertEqual(body, {"version": 0, "scope": "", "records": []})

    def test_json_malforme_tolere(self):
        code, body = self._call_conseils(raw="{ pas du json")
        self.assertEqual(code, 200)
        self.assertEqual(body["records"], [])

    def test_records_non_liste_tolere(self):
        code, body = self._call_conseils(payload={"version": 1, "records": "x"})
        self.assertEqual(code, 200)
        self.assertEqual(body["records"], [])

    def test_fichier_du_repos_lecturable(self):
        # Cas nominal : le vrai data/coach-cues.json est servi tel quel.
        code, body = call_json("/api/conseils")
        self.assertEqual(code, 200)
        self.assertGreater(len(body["records"]), 0)
        for r in body["records"]:
            self.assertTrue(r.get("variant_id"))

    def test_post_405(self):
        code, _, _ = call("/api/conseils", method="POST")
        self.assertEqual(code, 405)


if __name__ == "__main__":
    unittest.main()
