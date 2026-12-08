# Finaliser une séance U8 depuis le téléphone

Document de travail pour Cline / Qwen 4. Le besoin prioritaire est de partir d’un effectif déjà réparti, préparer qui encadre quel groupe à quel moment, puis retrouver ces choix au bord du terrain. Les exemples ci-dessous servent à la recette. Les durées et les noms de coachs sont illustratifs.

## Ce que montre le dépôt

- Le parcours « Mon équipe » transmet déjà l’effectif et les groupes nommés. Le constructeur en fait une copie dans la séance. Conserver ce parcours et les ajustements de présence qui fonctionnent.
- La trame livrée prévoit 20 minutes d’opposition, 20 minutes d’ateliers puis 30 minutes d’opposition. Ses stations utilisent `rc-pairs` et `rc-two-one`. Ce sont « Passer avec un soutien en retrait » et « Deux contre un sans contact ». Elles expliquent pourquoi une séance neuve ne présente pas les deux ateliers attendus. [Trame versionnée](../data/session-draft.example.json)
- Depuis une équipe, le constructeur conserve les affectations dont le groupe correspond et initialise à vide l’exercice des affectations supplémentaires. Ce constat ne permet pas de conclure qu’un ancien brouillon a été effacé. Comparer les entrées « Nouvelle séance », « Mon équipe » et « Reprendre » séparément. [Constructeur](../web/components/SessionBuilder.tsx)
- Le bloc porte un coach facultatif. Un tour d’ateliers porte aussi un coach facultatif, mais chaque affectation contient seulement le groupe, la station et l’exercice. L’opposition n’a pas d’affectation structurée de groupes ni de relais de coachs. [Types de séance](../web/lib/types.ts)

## Parcours à livrer

**1. Retrouver les deux ateliers sur une nouvelle séance.** Afficher leur titre dès l’ouverture du bloc, conserver le choix de chaque station quand les groupes permutent et permettre de le remplacer. Vérifier les deux chemins de création, avec deux groupes nommés puis avec un groupe supplémentaire. Une station supplémentaire peut rester « À choisir ». Reprendre ou dupliquer un brouillon conserve ses propres ateliers, même s’ils diffèrent des nouveaux défauts.

Les deux ateliers habituels sont identifiés par l’éducateur. Libellés courts proposés pour les stations et la vue terrain :

| Titre à afficher | Variante pratiquée au club, décrite par l’éducateur |
|---|---|
| **1+1 contre 1 — soutien au poteau** | Un attaquant, un soutien, un défenseur. Dans un couloir étroit (environ 2 m de large au maximum selon l’éducateur), l’attaquant choisit gauche ou droite. Pendant que le défenseur plaque, le soutien va au poteau et revient pour récupérer le ballon et tenter de marquer. |
| **Plaquage 1 contre 1 — choix du couloir** | Un attaquant et un défenseur, sans soutien. L’attaquant choisit à gauche ou à droite entre deux micro-couloirs espacés d’environ 1 m. Le défenseur se concentre sur le plaquage. |

**Comparaison avec le catalogue.** La fiche `ffr-m8-lecture-jeu-11c1` prévoit quatre joueurs avec un opposant en réserve. C’est le défenseur qui va toucher un plot. Dans la variante du club, le détour du soutien retarde son arrivée. La fiche `ffr-guide-m8-1c1` partage le duel attaquant/défenseur, mais prévoit une alternance droite/gauche dans un rectangle de 9 × 8 m. Le choix du micro-couloir par l’attaquant est propre à la description du club. La fiche `ffr-plaquage-atelier` est trop incomplète pour établir une correspondance. [Catalogue livré](../exports/CATALOGUE.md)

Pour cette livraison, le besoin est de reconnaître et retrouver ces deux titres dans la séance. Conserver la provenance « variante du club » et ses réglages dans la séance. Un rapprochement éventuel avec une fiche documentaire doit rester explicite. Vérifier après sauvegarde et réouverture que les titres terrain restent visibles, même sans lien vers une fiche.

**2. Encadrer les ateliers simultanés.** Dans un tour, chaque ligne affiche groupe, station, atelier et coach. Le coach se règle sur cette ligne. Pouvoir conserver le même éducateur à une station pour les deux tours, le changer au second tour ou laisser l’affectation à compléter. Modifier une ligne laisse les autres choix intacts.

| Temps | Station plaquage | Station 1+1 contre 1 |
|---|---|---|
| 0–10 min | Groupe A avec Camille | Groupe B avec Alex |
| 10–20 min | Groupe B avec Sam | Groupe A avec Alex |

Cette recette demande trois éducateurs sur l’ensemble du bloc et deux en même temps. Le bloc dure 20 minutes. Le choix de Sam au deuxième tour conserve Camille au premier tour et Alex à l’autre station.

**3. Attribuer groupes et relais dans une opposition.** Partir d’un seul terrain et sélectionner un ou plusieurs groupes existants par leur nom. Proposer « Ajouter un relais » pour un changement d’encadrement et « Ajouter un terrain en parallèle » pour un autre groupe qui joue au même moment. Ces deux gestes doivent rester distincts sur téléphone. L’opposition conserve sa durée et sa consigne, sans proposer d’y ajouter un exercice.

| Opposition de 30 min | Terrain 1 · groupe A | Terrain 2 facultatif · groupe B |
|---|---|---|
| 0–15 min | Camille | Alex |
| 15–30 min | Sam | Jo |

Tester d’abord le terrain 1 seul, puis ajouter le terrain 2. Dans les deux cas, le compteur avance de **30 minutes**. Les deux relais du terrain 1 gardent le même groupe. Un terrain peut aussi avoir un seul coach pendant tout le bloc. Les noms et effectifs proviennent des groupes déjà préparés. Si un groupe disparaît ou qu’un coach est placé sur deux terrains au même moment, rendre le choix à revoir visible et permettre de garder le brouillon.

**4. Préparer le rituel d’accueil.** Décision de l’éducateur. Prévoir une rubrique facultative « Avant la séance », au-dessus des blocs dans le constructeur. Le club peut y saisir « Vagues de passes » pendant l’installation des plots. En vue terrain, afficher l’accueil renseigné en tête, avant l’opposition d’ouverture. Si la séance ne prévoit aucun accueil, la vue terrain commence au premier bloc. Vérifier les deux cas sur la trame de référence : 70 minutes planifiées, 50 minutes d’opposition et 20 minutes de marge dans les deux cas.

## Recette de bout en bout

Sur un téléphone ou en émulation mobile, créer depuis une équipe fictive, préparer les deux situations ci-dessus, régler l’accueil, enregistrer, fermer puis rouvrir depuis « Mes séances ». Vérifier les groupes, les ateliers, les relais et le minutage dans le brouillon local, sur le compte, dans la proposition, en vue terrain hors ligne et dans le PDF. Vérifier aussi la duplication et le modèle exporté/importé en respectant l’anonymisation existante.

Ouvrir une séance V1 qui porte uniquement un coach de bloc ou de rotation. Conserver ce rôle à sa portée d’origine et laisser les affectations détaillées inconnues. Vérifier que les nouveaux défauts ne réécrivent aucune proposition existante. Utiliser uniquement des données fictives pour la recette.

## Prompt à copier dans Cline avec Qwen 4

> Reprends le dépôt rugby-training-library sur la branche `mission/20261208-creation-seance-u8`. Vérifie la branche active et les modifications locales avec `git status`. Lis AGENTS.md, PROJECT.md, ses documents actifs et docs/CADRAGE_CREATION_SEANCE_U8.md. Ta mission est de rendre la préparation U8 utilisable selon les quatre parcours et leurs recettes. Commence par reproduire les deux chemins de création et la reprise d’un ancien brouillon sur une base locale de test. Distingue la trame livrée, les affectations générées depuis l’équipe et les choix enregistrés par l’utilisateur.
>
> Avant toute modification structurante, présente le plus petit changement de modèle permettant les relais successifs par terrain et le coach par affectation de station. Fais valider le choix de modèle. Utilise les deux libellés terrain proposés ci-dessus pour les variantes décrites par le club. Préserve leur provenance et leurs titres jusqu’au PDF. Le rituel facultatif en tête de vue terrain, hors minutage, est acté. Priorité aux ateliers et oppositions, puis à l’accueil. Préserve l’effectif, les groupes nommés, les brouillons V1 et les propositions déjà enregistrées. Respecte le périmètre V1 et les rôles actuels.
>
> Après validation, réalise le parcours de bout en bout. Vérifie édition, sauvegarde, lecture terrain, PDF et partage. Garde cohérents les calculs Python et TypeScript, ajoute des cas de régression pour les relais et la simultanéité, exécute la suite Python, les vecteurs TypeScript, le build et la recette mobile. Rapporte les résultats observés et toute limite. Laisse les changements en local pour la revue avant le push et la mise en ligne.
