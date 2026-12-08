# Rugby Training Library

L’application aide les éducateurs à choisir des ateliers et à préparer leurs séances. [PROJECT.md](PROJECT.md) décrit le périmètre et les décisions produit.

## Se repérer dans le code

| Si tu veux modifier… | Commence ici |
|---|---|
| Un écran ou la navigation | [web/pages/](web/pages/) contient les pages Next.js. Les écrans du catalogue, du constructeur et de la vue terrain se trouvent dans [web/components/](web/components/). |
| Une route de l’API | Le routage et la fonction `application` vivent dans [backend/http/router.py](backend/http/router.py) ; [webapp.py](webapp.py) reste le point d’entrée qui démarre le serveur et sert le front compilé dans `web/out/`. Les gestionnaires de routes sont répartis par domaine dans [backend/http/](backend/http/). |
| Une règle de séance | [backend/domain/session_plan.py](backend/domain/session_plan.py) valide les plans côté serveur. [web/lib/session.ts](web/lib/session.ts) calcule le retour immédiat dans le navigateur. Les deux utilisent les mêmes [cas de test](tests/vectors.json). |
| La persistance des comptes, équipes ou séances | [backend/storage/app_store.py](backend/storage/app_store.py) est la façade du store ; les écritures SQLite sont réparties par domaine dans [backend/storage/](backend/storage/). La base applicative est `data/app.sqlite` par défaut, configurable via `RTRL_APP_DB`. |
| Le contenu du catalogue | [data/manifest.json](data/manifest.json) répertorie les entrées versionnées. Le package [corpus/](corpus/) reconstruit le catalogue dans une base distincte, `data/rugby-v2.sqlite`, et produit [les exports](exports/) ; [pipeline.py](pipeline.py) n’en est que le point d’entrée. Le serveur lit [APPLICATION.json](exports/APPLICATION.json) au démarrage. |

Le code Python tient en deux packages à la racine : **`backend/`** (le serveur applicatif — `config`, `catalogue`, `domain/`, `http/`, `storage/`) et **`corpus/`** (la construction et l’export du catalogue, hors ligne). La racine ne conserve que des points d’entrée fins (`webapp.py`, `pipeline.py`, `exercise_tags.py`). Cette séparation prépare la v2 (voir [docs/v2-cadrage.md](docs/v2-cadrage.md)) : les entités club, les rôles et les présences s’ajouteront dans `backend/` — domaine, routes et stockage par domaine — sans toucher au catalogue.

**Suivre un brouillon de l’écran jusqu’à la base.** Quand l’éducateur modifie une séance, [SessionBuilder.tsx](web/components/SessionBuilder.tsx) conserve sa copie sur l’appareil via [draft.ts](web/lib/draft.ts). Quand il choisit « Enregistrer sur mon compte », [auth.ts](web/lib/auth.ts) envoie `PUT /api/brouillons/{id}`. Dans [backend/http/sessions.py](backend/http/sessions.py), `route_brouillons` identifie le compte, puis appelle `AppStore.upsert_draft` pour enregistrer son brouillon.

**[Ouvrir le catalogue complet](exports/CATALOGUE.md)**

Toutes les fiches, catégories, durées, repères coach, adaptations, sources et rapprochements sont réunis dans ce catalogue. Les anciennes vues séparées redirigent vers ses sections. Les fiches individuelles contiennent le même contenu pour un partage direct.

Le [catalogue livré](exports/CATALOGUE.md#controle) compte 173 fiches, 22 familles proposées et huit échauffements. Le nombre de fiches inclut des variantes.

## Lancer l’application

Avec Node.js 22 et Python 3, exécuter depuis la racine du dépôt.

```sh
cd web
npm ci
npm run test:vectors
npm run build
cd ..
python3 webapp.py
```

Ouvrir `http://localhost:8347`. **Ateliers** permet de trouver une fiche et de l’ajouter à une station. **Mes séances** réunit les copies de cet appareil et celles du compte. **Mon équipe** prépare une séance depuis un effectif. Dans la vue terrain, utiliser « Garder sur ce téléphone » avant la première lecture hors connexion. Sur un réseau local en HTTP, le fichier HTML téléchargé se rouvre directement depuis les téléchargements.

## Reconstruire et vérifier

Depuis la racine du dépôt dans WSL, Python standard uniquement :

```sh
python3 pipeline.py
python3 -m unittest discover -s tests -q
```

La reconstruction utilise les fichiers versionnés, sans réseau. Elle fonctionne aussi avec une base vierge :

```sh
python3 pipeline.py --db /tmp/rugby-rebuild.sqlite --out /tmp/rugby-exports
```

Les fichiers dans [exports/](exports/) sont générés depuis les entrées versionnées. Pour corriger le corpus, modifier les entrées et régénérer les sorties. La base SQLite et les captures brutes sont locales et ignorées par Git. Un clone peut reconstruire les descriptions sans les captures. Les indicateurs de disponibilité locale dépendent de la machine.

## Repères pour travailler sur le catalogue

| Élément | Rôle |
|---|---|
| [data/manifest.json](data/manifest.json) | Ordre des lots et compléments d’application |
| [corpus/catalogue_v2.py](corpus/catalogue_v2.py), [corpus/enrichments.py](corpus/enrichments.py) | Import et historique documentaire dans SQLite |
| [corpus/application_data.py](corpus/application_data.py) | Vue d’application, classement, observations et audit |
| [docs/CONTRAT_APPLICATION.md](docs/CONTRAT_APPLICATION.md) | Structure de la vue JSON consommée par l’application et exemple de la trame 70/90 |
| [tests/](tests/) | Contrôles de reconstruction, de provenance et d’intégrité du catalogue, ainsi que tests des séances et de l’API |

Les bilans datés et les anciennes missions de collecte sont recensés dans l’[inventaire des archives](archive/README.md).

## Tags combinables

Les fiches possèdent des tags combinables, répartis en 17 compétences et 9 formes de jeu dans l’export actuel. Les affectations éditoriales sont dans `data/exercise-tags.json` ; les thèmes historiques et familles restent conservés. Une fiche peut apparaître sous Passe, Soutien et Surnombre sans être dupliquée. Les neuf descriptions insuffisantes sont classées provisoirement.

```sh
python3 exercise_tags.py skill:passe format:surnombre
python3 exercise_tags.py skill:passe skill:reception --match any
python3 exercise_tags.py skill:plaquage --include-incomplete
```

Par défaut, les filtres se combinent avec ET et excluent les fiches trop incomplètes. `--match any` applique OU, toujours sans dupliquer les résultats. Les tags ne certifient pas la sécurité ou l’adéquation U8. Les effectifs, durées et matériel restent des paramètres séparés.

## Échauffements collectés
L’étiquette WARMUP signale les situations publiées comme échauffements. Les étapes « mise en mouvement », « mobilité » et « préparation spécifique » relèvent du classement éditorial. [Échauffements dans le catalogue](exports/CATALOGUE.md#echauffements). Recherche combinable : `python3 exercise_tags.py --usage WARMUP`. Les autres fiches sans usage qualifié ne sont pas déclarées impropres à l’échauffement.
