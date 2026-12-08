# Passation — réorganisation V1

Point d’entrée pour l’agent qui reprend le dépôt (Codex ou autre). Pour
l’organisation détaillée du code, voir [ORGANISATION_CODE.md](ORGANISATION_CODE.md) ;
les règles de contribution, [AGENTS.md](../AGENTS.md) ; le périmètre produit,
[PROJECT.md](../PROJECT.md).

## Intégration de la V1

`main` réunit le parcours éducateur, le correctif DOMPurify et les sept
commits de réorganisation entre `56079c6` et `21c25d6`. Les branches de mission,
de cadrage U8 et de parcours éducateur sont incluses dans cet historique.

Les contrôles d’intégration couvrent les 309 tests Python, les vecteurs
TypeScript, la compilation du front et une reconstruction sur base vierge.
Sur 187 fichiers produits, seul `generated_at` dans `ETAT_COLLECTE.json`
varie. Avec une base de test créée avant la réorganisation, le navigateur
a rouvert un brouillon et téléchargé le PDF d’une proposition existante.

## Ce qui a été fait (cette session)

Chantier de réorganisation V1, **sans aucun changement de comportement** :

1. Packages `corpus/` et `backend/` (reprise du refactoring initial).
2. Store `app_store.py` (1042 lignes) → façade `AppStore` + mixins par domaine.
3. `build()` (application_data) → phases `_load_inputs` / `_build_record` /
   `_attach_supplements` ; correction d’un shadowing (`assignments`).
4. Routage WSGI → table de routes `_ROUTES` (`backend/http/router.py`).
5. `pipeline.run()` (84 lignes) → phases `_collect` / `_build_report` /
   `_etat_markdown`.
6. Doc : `ORGANISATION_CODE.md` + alignement README / CONTRAT_APPLICATION /
   v2-cadrage / PROJECT.

Pour consulter les sept commits du chantier, utiliser `git log --oneline 56079c6..21c25d6`.

## Comment vérifier (avant toute intervention)

```sh
# Depuis la racine du dépôt
(cd web && npm ci && npm run test:vectors && npm run build)
python3 -m unittest discover -s tests -q
controle=$(mktemp -d)
python3 pipeline.py --db "$controle/catalogue.sqlite" --out "$controle/exports"
python3 webapp.py
```

Principe cardinal du chantier : **zéro changement de comportement**. Tout
découpage se prouve par les tests + une empreinte identique avant/après
(`content_sha256` de `APPLICATION.json`, sha256 de `ETAT_COLLECTE.md`).

## Prochaines étapes / points de décision

1. **Charter v2 (Lot 0)** : vrai jalon suivant. `docs/v2-cadrage.md` n’est pas
   validé ; son Lot 0 (arbitrages + base juridique RGPD) **bloque** les
   fondations v2 (tables `clubs`/`saisons`/`membres`, auth multi-rôles, scoping
   par club). Ne pas écrire de code v2 avant validation (AGENTS.md : « jamais
   de décision en silence »).
2. **Laissé tel quel (assumé)** : le style dense de `pipeline.py`,
   `catalogue_v2.py` et `unified_catalogue.py` (vs PEP8 ailleurs). Reformater
   = gros diff, zéro valeur fonctionnelle.

## Notes

- `exports/ETAT_COLLECTE.json` porte un `generated_at` qui change à chaque tour
  de `pipeline.py` : normal (fichier généré), pas une modification
  substantielle. Le `content_sha256` de `APPLICATION.json`, lui, est stable.
- Frontière `corpus/` ↔ `backend/` : le contrat est `exports/APPLICATION.json`
  (voir [CONTRAT_APPLICATION.md](CONTRAT_APPLICATION.md)). `corpus/` produit,
  `backend/` lit à froid.
