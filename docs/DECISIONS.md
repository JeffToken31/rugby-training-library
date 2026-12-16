# Décisions produit

## 2026-12-16 — Circuit complet des ateliers

À la création, prévoir un groupe de présents par atelier et un passage par atelier pour chaque groupe. La durée proposée est de 20 minutes, modifiable. L’ajout d’ateliers conserve les exercices et propose le circuit complet avec possibilité de garder le nombre de rotations actuel. La répartition reste modifiable dans le bloc.

Cette décision remplace les conditions de circuit complet de « Groupes par phase », y compris la divisibilité. Conserver les transitions du bloc et déduire leur durée avant de répartir le travail en minutes entières. Ajouter une minute à chacun des premiers tours jusqu’à épuisement du reste.

## 2026-12-16 — Groupes par phase

La séance conserve l’appel et les groupes principaux sans modifier l’équipe enregistrée. Chaque bloc hors pause peut avoir sa propre répartition. Elle doit conserver l’effectif présent et, si les joueurs sont nommés, inclure chaque présent une seule fois.

Les ateliers gardent leurs rotations par défaut. Le circuit complet est proposé si les groupes sont plus nombreux que les rotations et si les rotations existantes, de même durée et sans transition, couvrent tout le bloc. Sa durée doit être divisible par le nombre de groupes en minutes entières.

La fiche PDF indique les prénoms des présents dans les groupes principaux et détaille les répartitions adaptées dans les blocs concernés. Le modèle JSON conserve les effectifs et les affectations avec des groupes anonymes, sans prénoms ni liste d’absents.

## 2026-12-16 — Ateliers créés en séance

Les fiches créées par les coachs sont stockées dans la base applicative, séparément du catalogue de référence. Une séance en conserve une copie autonome, sans identifiant de bibliothèque. Les brouillons et les propositions restent propres à chaque compte.

Comme les équipes V1 sont locales au compte, la bibliothèque commune est identifiée par le club du compte, la catégorie de l’équipe et son nom normalisé (casse et espaces). Les équipes portant un autre club explicite et les doublons ambigus sur le compte sont exclus. Un changement de nom ou de catégorie peut changer la bibliothèque proposée. Les anciennes séances gardent leur copie.

Un coach sans équipe enregistrée dans sa catégorie retrouve la bibliothèque déjà alimentée si son club ne compte qu’une équipe dans cette catégorie. Sinon, il doit enregistrer son équipe sous le même nom et dans la même catégorie. Ce partage ne transmet ni groupes ni joueurs. Les rattachements restent déclaratifs en V1, sans vérification de l’appartenance au club.

## 2026-12-08 — Retouche PDF après recette éducateur

**Qui encadre quel groupe.** La fiche PDF et son aperçu emploient, pour chaque opposition et chaque rotation, le **nom enregistré du groupe**, résolu par identifiant — le même libellé qu'à l'encart des effectifs. Repli « Groupe A/B » pour les anciennes séances sans nom, « Groupe à préciser » pour une référence introuvable. Les deux variantes du club sont présentées sous leur **titre court** (« 1+1 contre 1 », « Plaquage 1 contre 1 ») ; le détail qui suit le tiret reste dans la séance et les autres intitulés personnalisés — tiret compris — sont préservés. La vue terrain, le modèle JSON réutilisable et les autres vues gardent leurs règles.

**Typographie, page unique conservée.** Titre principal et chiffres du minutage réduits ; taille de lecture commune (13 px) aux lignes groupe, atelier et coach, les sections se distinguant par la graisse et l'espacement. La page A4 unique, le logo, les couleurs du club et les prénoms des encarts sont conservés.

**Partage condensé.** Le PDF fait foi : le texte de partage se limite à deux lignes — la séance identifiée (titre, précédé de l'équipe seulement si renseignée et distincte du titre) et « Le déroulé est dans la fiche PDF. » — sans date, heure, effectif, noms d'enfants ou de coachs, blocs, rotations, consignes ni signature. Les champs libres passent par l'anonymisation existante (prénoms des enfants en « joueur »). Même légende pour le partage natif et le texte WhatsApp ; « PDF ci-joint » est évité, certains téléphones téléchargeant le PDF à joindre à la main.

## 2026-12-08 — Fiche PDF de séance : prénoms des groupes, une page A4

**Évolution ciblée (cadrage « fiche terrain sur une page », lot 1).** La fiche PDF de terrain — aperçu et fichier partagé, même moteur de rendu — mentionne désormais les prénoms des groupes de la séance enregistrée, avec les exercices, durées, relais de coachs et accueil. Le club saisit des prénoms seuls ; la chaîne est imprimée telle quelle, sans coupure au premier espace ni déduction de prénom. Le RGPD formel (consentement, conservation, suppression) reste renvoyé en V2.

**Périmètre limité au PDF.** Le texte de partage, le modèle JSON réutilisable (anonymisé) et les autres vues gardent leurs règles actuelles. La composition des groupes figure une seule fois ; la chronologie reprend leurs libellés courts. Les descriptions longues du catalogue restent consultables dans l'application (la feuille ne les répète pas).

**Une page, débordement visible.** Composition visée sur une page A4 portrait, corps utile d'au moins 10 points à l'impression. Le débordement est détecté et signalé dans l'aperçu avant export : ni deuxième page silencieuse, ni consigne coupée, ni prénom masqué. Identité du club (couleur principale, secondaire, logo) appliquée au papier, avec repli propre sans logo ni thème ; fond blanc et texte sombre même en thème sombre téléphone.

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
