"""API des ateliers de l’équipe, sur une base SQLite temporaire par test."""

from test_auth_app import AuthAppTestBase, call_json, token_of


API = "/api/ateliers-equipe"


class AteliersEquipeTests(AuthAppTestBase):
    def compte(self, login="coach.a", club="RC Test", categorie="U8"):
        code, body, cookie = call_json(
            "/api/auth/inscription", "POST",
            data={"login": login, "password": "azerty1234", "club": club, "categorie": categorie},
        )
        self.assertEqual(code, 201, body)
        return token_of(cookie)

    def equipe(self, token, ident="bleus", nom="Les Bleus", categorie="U8", club=None):
        code, body, _ = call_json(
            f"/api/equipes/{ident}", "PUT", cookie=token,
            data={"nom": nom, "categorie": categorie, "club": club},
        )
        self.assertEqual(code, 200, body)

    def biblios(self, token):
        code, body, _ = call_json(API, cookie=token)
        self.assertEqual(code, 200, body)
        return body["bibliotheques"]

    def chemin(self, token, ident="bleus"):
        biblio, = [b for b in self.biblios(token) if b["equipe_id"] == ident]
        return API + "/" + biblio["id"]

    def test_creation_minimale_et_fiche_complete(self):
        token = self.compte()
        self.equipe(token)
        path = self.chemin(token)
        code, simple, _ = call_json(path, "POST", data={"titre": "  Relais  "}, cookie=token)
        self.assertEqual(code, 201, simple)
        self.assertTrue(simple["id"])
        self.assertEqual(simple, {"titre": "Relais", "id": simple["id"]})
        fiche = {
            "titre": "Relais à deux", "objectif": "Passer", "organisation": "Binômes",
            "materiel": "Un ballon", "deroulement": "Courir\nPasser",
            "consignes": "Regarder son partenaire",
        }
        code, complet, _ = call_json(path, "POST", data=fiche, cookie=token)
        self.assertEqual(code, 201, complet)
        self.assertNotEqual(complet["id"], simple["id"])
        self.assertEqual(complet, {**fiche, "id": complet["id"]})
        code, body, _ = call_json(path, cookie=token)
        self.assertEqual(code, 200)
        self.assertEqual(body, {"ateliers": [complet, simple]})

    def test_partage_par_nom_et_categorie_dans_le_club_du_compte(self):
        auteur = self.compte()
        self.equipe(auteur, club="RC Test")
        path = self.chemin(auteur)
        code, fiche, _ = call_json(path, "POST", data={"titre": "Relais"}, cookie=auteur)
        self.assertEqual(code, 201)
        autre = self.compte("coach.b")
        self.equipe(autre, ident="effectif", nom=" LES    bleus ")
        self.assertEqual(self.chemin(autre, "effectif"), path)
        self.assertEqual(call_json(path, cookie=autre)[1], {"ateliers": [fiche]})
        self.equipe(autre, ident="rouges", nom="Les Rouges")
        self.equipe(autre, ident="dix", categorie="U10")
        self.equipe(autre, ident="sans-cat", categorie=None)
        for ident in ("rouges", "dix", "sans-cat"):
            distinct = self.chemin(autre, ident)
            self.assertEqual(call_json(distinct, cookie=autre)[1], {"ateliers": []})
        voisin = self.compte("coach.c", club="RC Autre")
        self.equipe(voisin)
        self.assertEqual(call_json(self.chemin(voisin), cookie=voisin)[1], {"ateliers": []})
        self.assertEqual(call_json(path, cookie=voisin)[0], 404)

    def test_bibliotheque_distante_uniquement_si_equipe_unique_et_fiche_existante(self):
        auteur = self.compte()
        self.equipe(auteur)
        path = self.chemin(auteur)
        collegue = self.compte("coach.b")
        self.assertEqual(self.biblios(collegue), [])
        self.assertEqual(call_json(path, cookie=collegue)[0], 404)
        code, fiche, _ = call_json(path, "POST", data={"titre": "Relais"}, cookie=auteur)
        self.assertEqual(code, 201)
        self.assertEqual(self.biblios(collegue), [{
            "id": path.split("/")[-1], "nom": "Les Bleus", "equipe_id": None, "categorie": "U8",
        }])
        self.assertEqual(call_json(path, cookie=collegue)[1], {"ateliers": [fiche]})
        code, ajout, _ = call_json(path, "POST", data={"titre": "Parcours"}, cookie=collegue)
        self.assertEqual(code, 201)
        self.assertEqual(call_json(path, cookie=auteur)[1], {"ateliers": [ajout, fiche]})
        self.assertEqual(call_json("/api/equipes", cookie=collegue)[1], {"equipes": []})
        # Même sans fiche publiée, un second effectif annule la déduction.
        self.equipe(auteur, ident="rouges", nom="Les Rouges")
        self.assertEqual(self.biblios(collegue), [])
        self.assertEqual(call_json(path, cookie=collegue)[0], 404)
        self.assertEqual(call_json(path, "POST", data={"titre": "X"}, cookie=collegue)[0], 404)
        self.equipe(collegue, ident="mon-equipe")
        self.assertEqual(self.chemin(collegue, "mon-equipe"), path)
        self.assertEqual(call_json(path, cookie=collegue)[1], {"ateliers": [ajout, fiche]})

    def test_acces_et_methode(self):
        token = self.compte()
        self.equipe(token)
        path = self.chemin(token)
        self.assertEqual(call_json(path, "POST", data={"titre": "Relais"}, cookie=token)[0], 201)
        sans_club = self.compte("coach.b", club=None)
        self.equipe(sans_club, club="RC Test")
        voisin = self.compte("coach.c", club="RC Autre")
        self.equipe(voisin, club="RC Test")
        incoherent = self.compte("coach.f")
        self.equipe(incoherent, club="RC Autre")
        autre_cat = self.compte("coach.d", categorie="U10")
        sans_cat = self.compte("coach.e", categorie=None)
        self.assertEqual(call_json(API)[0], 401)
        for cookie in (sans_club, voisin, incoherent, autre_cat, sans_cat):
            self.assertEqual(self.biblios(cookie), [])
            for method in ("GET", "POST"):
                self.assertEqual(call_json(path, method, data={"titre": "X"}, cookie=cookie)[0], 404)
                self.assertEqual(call_json(path, method, data={"titre": "X"})[0], 401)
        self.assertEqual(call_json(path, "DELETE", cookie=token)[0], 405)
        self.assertEqual(call_json(API, "POST", data={"titre": "X"}, cookie=token)[0], 405)
        self.assertEqual(call_json(path + "/suite", cookie=token)[0], 404)

    def test_homonymie_ambigue(self):
        token = self.compte()
        self.equipe(token)
        path = self.chemin(token)
        self.equipe(token, ident="bis", nom="les BLEUS")
        self.assertEqual(self.biblios(token), [])
        self.assertEqual(call_json(path, cookie=token)[0], 404)
        self.assertEqual(call_json(path, "POST", data={"titre": "X"}, cookie=token)[0], 404)

    def test_formulaire_valide_strictement(self):
        token = self.compte()
        self.equipe(token)
        path = self.chemin(token)
        for data in (
            b"{", [], {}, {"titre": " "}, {"titre": None}, {"titre": 4},
            {"titre": "a" * 101}, {"titre": "X", "materiel": "p" * 1001},
            {"titre": "X", "objectif": []}, {"titre": "X", "club": "A"},
            {"titre": "X", "id": "choisi"}, {"titre": "X", "joueurs": []},
        ):
            with self.subTest(data=data):
                code, body, _ = call_json(path, "POST", cookie=token, data=data)
                self.assertEqual(code, 400, body)
        self.assertEqual(call_json(path, cookie=token)[1], {"ateliers": []})
        limite = {"titre": "a" * 100, "consignes": "b" * 1000, "materiel": " "}
        code, fiche, _ = call_json(path, "POST", cookie=token, data=limite)
        self.assertEqual(code, 201, fiche)
        self.assertNotIn("materiel", fiche)
