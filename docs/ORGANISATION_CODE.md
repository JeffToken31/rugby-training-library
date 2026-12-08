# Organisation du code

Référence technique de l’organisation du dépôt et trace du chantier de
réorganisation V1 (branche `refonte/organisation-code`). Pour le périmètre
produit, voir [PROJECT.md](../PROJECT.md) ; pour lancer et reconstruire, voir
[README.md](../README.md).

## Vue d’ensemble

Le dépôt réunit un front Next.js et deux packages Python. Trois scripts à la racine donnent accès aux commandes courantes.

| Élément | Rôle |
|---|---|
| [web/](../web/) | Interface mobile. Les pages sont dans `pages/`, les écrans et composants dans `components/`, les appels API et les calculs côté navigateur dans `lib/`. Le build produit `web/out/`. |
| `backend/` | Le serveur applicatif (Python standard, wsgiref) : lit le catalogue en lecture seule, gère l’état (SQLite), sert le front compilé. |
| `corpus/` | La construction, l’enrichissement et l’export du catalogue, **hors ligne**. |
| `webapp.py`, `pipeline.py`, `exercise_tags.py` | Points d’entrée fins à la racine (shims vers les packages). |

**Frontière `corpus/` ↔ `backend/`** : `corpus/` produit `exports/APPLICATION.json`
(vue de lecture v1) ; `backend/` la lit à froid au démarrage, jamais réécrite.
Le contrat est décrit dans [CONTRAT_APPLICATION.md](CONTRAT_APPLICATION.md).
Les réglages d’une séance (durée, effectif, organisation) restent dans la séance,
pas dans le corpus.

## backend/

| Élément | Rôle |
|---|---|
| `config.py` | Chemins (catalogue livré, front, base) et `RTRL_APP_DB`. |
| `catalogue.py` | Sélection et filtrage des fiches côté API (miroir de `web/lib/filter.ts`). |
| `domain/session_plan.py` | Validation structurelle des séances + minutage dérivé. Déterministe, parité Python/TypeScript verrouillée par `tests/vectors.json`. |
| `http/router.py` | Routage : table `_ROUTES` (correspondance, motif, méthodes, gestionnaire). |
| `http/protocol.py` | Lecture/réponse WSGI, fichiers statiques, cookie de session. |
| `http/accounts.py`, `http/sessions.py`, `http/teams.py` | Gestionnaires par ressource (auth, brouillons/propositions, équipes/coachs/joueurs/thème). |
| `storage/` | Persistance SQLite (voir ci-dessous). |

### storage/ — façade et mixins par domaine

`app_store.py` est une **façade** : il compose la classe `AppStore` et
ré-exporte l’API publique (constantes, exceptions, validateurs). La persistance
est répartie par domaine dans des mixins, composés dans `AppStore` :

| Module | Domaine |
|---|---|
| `base.py` | Schéma, cycle de vie, migrations, clé de session. |
| `accounts.py` | Comptes, authentification, jetons de session. |
| `coaches.py` | Coachs rattachés au compte. |
| `drafts.py` | Brouillons et propositions (snapshot immuable, décision D1). |
| `teams.py` | Équipes d’effectif. |
| `club.py` | Identité du club (thème) et magasin joueurs par club. |
| `validation.py` | Contrôles d’entrées (`normalize_*`, `*_ok`). |
| `errors.py` | Exceptions métier (`AccountExists`, `CoachExists`, `JoueurExists`). |

`from backend.storage import app_store` puis `app_store.X` fonctionne à
l’identique : la façade préserve la surface publique d’origine.

## corpus/

Modules à responsabilités nettes :

| Module | Rôle |
|---|---|
| `pipeline.py` | Reconstruction reproductible ; `run()` orchestre les phases. |
| `catalogue_v2.py` | Import dans le schéma v2 (`schema/v2.sql`). |
| `library.py` | Génération précédente + helpers partagés (`fold`, `canonical`, `source_identity`, `export`). |
| `application_data.py` | Vue de lecture `APPLICATION.json` ; `build()` en phases. |
| `unified_catalogue.py` | Rendu Markdown du catalogue centralisé. |
| `enrichments.py`, `timing.py`, `exercise_tags.py`, `fiche_preparation.py` | Enrichissements, minutages, tags, préparation. |
| `comparisons.py`, `discover.py`, `capture_resources.py` | Comparaisons, découverte, captures de ressources. |

## Le chantier de réorganisation (V1)

Objectif : sortir du monolithe `webapp.py` et du store `app_store.py` (1042 lignes), et rendre le dépôt cohérent et préparé pour la v2 — sans aucun changement de comportement.

| Commit | Chantier |
|---|---|
| `a096b30` | Réorganisation en packages `corpus/` et `backend/`. |
| `767f9c8` | Découpe du store applicatif par domaine (façade + mixins) ; doc alignée. |
| `f0c1fe3` | Extraction des phases de `build()` (application_data) ; correction d’un shadowing. |
| `ea43a29` | Routage WSGI transformé en table de routes. |
| `cae11a2` | Découpe de `pipeline.run()` en phases nommées. |

## Principes directeurs

- **Zéro changement de comportement**, vérifié à chaque étape : suite de tests (309 tests) verte, et pour les données, empreinte identique avant/après (`content_sha256` de `APPLICATION.json`, sha256 de `ETAT_COLLECTE.md`).
- **Provenance et valeurs inconnues préservées** ; distinguer source, observation et adaptation (voir [AGENTS.md](../AGENTS.md)).
- **Python standard uniquement**, SQLite, sous WSL, sans sudo.

## Préparation de la v2

Chaque entité de la v2 — clubs, saisons, membres (rôles), équipes, joueurs, présences, plateaux, digests (voir [v2-cadrage.md](v2-cadrage.md)) — aura sa maison évidente, sans casser l’existant :

- un module de domaine dans `backend/storage/<domaine>.py` ;
- une entrée dans la table `_ROUTES` de `backend/http/router.py` ;
- de la logique métier dans `backend/domain/`.

L’authentification V1 est conservée à l’identique ; le multi-rôles étend le contenu de la session (rôle résolu côté serveur depuis `membres`). Le charter v2 (Lot 0 du cadrage) reste à valider avant d’écrire du code v2.
