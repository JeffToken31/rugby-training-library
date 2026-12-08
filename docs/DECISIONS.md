# Décisions produit

## 2026-12-08 — Création de séance U8 depuis le téléphone

**Modèle.** La séance porte désormais le coach par affectation de station, les terrains d'opposition avec relais de coachs successifs (`terrains[].relays[]`, la somme des relais d'un terrain valant la durée du bloc), la consigne d'opposition et la rubrique facultative « Avant la séance » (`accueil`), affichée en tête de la vue terrain et hors minutage. Tous ces champs sont optionnels : les séances et propositions V1 existantes restent valables et lisibles, et un coach de bloc ou de rotation conserve sa portée d'origine.

**Variantes du club.** Les ateliers des nouvelles séances sont « 1+1 contre 1 — soutien au poteau » et « Plaquage 1 contre 1 — choix du couloir », variantes décrites par le club et non fiches du catalogue : elles portent un titre, la provenance « variante du club » et leurs réglages dans la séance, avec un exercice non référencé. Une station supplémentaire peut rester « À choisir » sans bloquer. Reprendre ou dupliquer un brouillon conserve ses propres ateliers, même différents de ces nouveaux défauts.

**Export anonymisé (point 4 tranché).** Le modèle exporté/importé inclut les coachs (éducateurs, adultes) ainsi que titre, provenance, réglages, consignes, terrains/relays et accueil. Les prénoms des enfants (mineurs) restent anonymisés en « joueur », comme l'anonymisation existante. Limite assumée : un coach dont le nom correspondrait à celui d'un enfant serait de fait masqué.

**Validation non bloquante.** Un exercice non référencé n'est plus une erreur bloquante. Les terrains d'opposition (groupe inexistant, relais de durée invalide, même coach sur deux terrains au même moment) produisent des avertissements qui laissent le brouillon modifiable. La parité Python/TypeScript est verrouillée par six nouveaux vecteurs (relais et simultanéité, conflit de coach, groupe inexistant, atelier à choisir, variante du club, accueil hors minutage).

## 2026-12-07 — Parcours éducateur et accès provisoires

Les entrées Ateliers, Mes séances et Mon équipe desservent la préparation U8. La fiche a une adresse stable, et le choix d’un atelier depuis la bibliothèque ou depuis une station conserve la séance en cours. Les groupes tournent entre stations. Une modification de station peut porter sur tous les tours ou sur le seul tour choisi.

Chaque nouvelle séance reçoit son propre identifiant. Reprendre conserve cet identifiant. Dupliquer crée un autre brouillon. Une copie de proposition conserve son identifiant d’origine. Les brouillons du compte restent privés. Les copies locales sont séparées par compte et par invité. Le départ explicite du compte retire ses copies de cet appareil. Un ancien brouillon local dépourvu de propriétaire ne peut être repris sous une identité sur la seule foi de sa présence dans le navigateur.

Les fiches peu décrites restent choisissables, comme le prévoit la décision du 22 novembre déjà inscrite dans les tests. La cohérence du minutage et des groupes et les avertissements de préparation sont affichés séparément. La validation structurelle autorise le partage existant. L’éducateur apprécie les conditions de pratique.

La fiche terrain indique l’effectif du jour, les rotations, les stations et les consignes. Sa copie hors connexion se prépare avant le départ au terrain. Les listes nominatives de joueurs restent dans les outils de préparation.

**Arbitrage sur les droits.** Les comptes conservent les mêmes droits d’administration du club jusqu’à la future V2. Le RBAC est reporté. Le répertoire des joueurs et l’identité visuelle sont communs au club. Les équipes enregistrées, brouillons et propositions conservent leur périmètre par compte.

## 2026-11-17 — Authentification simple des éducateurs en V1

**Décision.** La V1 comprend une authentification simple des éducateurs pour identifier l’auteur, conserver ses brouillons et rattacher ses propositions à son compte. La gestion des clubs, les rôles avancés et les invitations restent hors périmètre.

**Impact.** Le choix du mécanisme d’authentification, du stockage et des règles précises de consultation et de reprise reste à définir. Cette décision décrit le produit visé, pas une fonctionnalité déjà disponible.

## 2026-11-17 — Représentation du créneau dans les brouillons

**Décision.** Le brouillon porte `creneau_min` (créneau de la séance, entier strictement positif) ; `duration_min` reste le temps planifié, égal à la somme des blocs. La marge est dérivée (créneau − planifié), jamais stockée. Un temps planifié supérieur au créneau déclenche un avertissement non bloquant ; un créneau absent ou invalide est une erreur. Un bloc sans durée reste écriable : le total est alors marqué partiel par un avertissement qui nomme le réglage manquant.

**Raison.** L’audit du socle (mission `audit-socle-70-90`) a montré que la cible 70/90 n’existait ni dans le code ni dans les données et que le validateur la rejetait par sa seule égalité stricte ; l’arbitrage A1–A3 du checkpoint du 17 novembre choisit un champ explicite plutôt qu’une marge stockée et un avertissement plutôt qu’un refus, pour rester conforme au retour informatif demandé par [l’interface des séances](INTERFACE_SEANCES.md#trame-et-calcul-du-temps).

**Impact.** Le brouillon d’exemple est remplacé par la [trame de référence](#2026-11-17-trame-u8-et-marge-operationnelle) (70 planifiées sur 90, ateliers en deux rotations) ; la question ouverte « Créneau et temps planifié » est clôturée ; le [contrat](CONTRAT_APPLICATION.md#exemple-structurel-et-contrôles-existants) décrit la nouvelle représentation.

## 2026-11-17 — Trame U8 et marge opérationnelle

**Décision.** Pour 90 minutes de créneau, recommander environ 50 minutes d’opposition et deux ateliers pour environ 20 minutes au total. La trame de référence planifie environ 70 minutes, avec environ 20 minutes de marge. Les affectations simultanées se comptent une fois par rotation et le constructeur laisse l’éducateur ajuster la trame.

**Raison.** Les retours terrain et une formation d’éducateur ont conduit à donner davantage de place à l’opposition et à ménager du temps pour la logistique et les imprévus.

**Impact.** Cette décision remplace la trame à trois ateliers de 6 à 8 minutes, la récréation fixe et le remplissage systématique des 90 minutes du [cadrage de septembre](../archive/docs-legacy/PROJECT_2026-09-16.md) et de son [exemple](../archive/docs-legacy/SEANCE_EXEMPLE.md). Voir la [trame active](INTERFACE_SEANCES.md#trame-et-calcul-du-temps) et sa [représentation dans les brouillons](#2026-11-17-representation-du-creneau-dans-les-brouillons).

## 2026-11-17 — Bibliothèque et préparation de séances comme cœur du MVP

**Décision.** Priorité à la recherche d’ateliers et à la préparation mobile de séances depuis le corpus existant. L’éducateur garde la main sur ses brouillons et crée une nouvelle proposition pour reprendre une séance partagée. Les réglages d’une séance restent distincts des données sources.

**Raison.** Répondre aux deux usages prioritaires avec le corpus disponible et permettre aux éducateurs de réutiliser leurs propositions.

**Impact.** Les objectifs quantitatifs de collecte et les scénarios de gestion de club ou de saison documentés en septembre restent historiques. Le [périmètre actuel](PRODUCT_SCOPE.md) situe l’assistance IA après le parcours manuel.

## Questions ouvertes

| Sujet | Décision ou vérification attendue |
| --- | --- |
| Créneau et temps planifié | Clôturée le 17 novembre : [représentation du créneau dans les brouillons](#2026-11-17-representation-du-creneau-dans-les-brouillons). |
| Sauvegarde et accès | Définir le mécanisme d’authentification simple, le stockage, qui peut consulter ou reprendre une proposition et ce qui doit être conservé si une fiche évolue. |
| Partage | Déterminer quels modes livrer en premier et préciser le contenu de la fiche PDF ou imprimée pour le terrain. |
| Réglages de terrain | Confirmer les valeurs initiales utiles pour l’effectif, les groupes, les éducateurs, le matériel et les règles de contact du club. |
