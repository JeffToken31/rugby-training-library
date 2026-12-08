# Périmètre produit

## Public et priorités

La première cible est l’éducateur U8 qui prépare sa séance ou consulte une fiche sur son téléphone. La priorité va au catalogue visuel, à la recherche, aux filtres et à la fiche atelier. Viennent ensuite la composition de séance, la sauvegarde, la réutilisation et le partage.

## Trouver et consulter un atelier

La bibliothèque actuelle compte 173 fiches, dont certaines sont des variantes ou des situations proches. Les rapprochements restent visibles et les sources sont conservées. Les [statistiques du catalogue](../exports/CATALOGUE.md#controle) décrivent le corpus livré.

Le catalogue propose la recherche textuelle et des filtres combinables par compétence et forme de jeu. Les filtres de durée, d’effectif, d’espace ou de matériel s’appuient sur les paramètres disponibles. Si une contrainte ne peut pas être vérifiée, distinguer les résultats compatibles des fiches à vérifier. Une fiche peu décrite reste consultable et sélectionnable. Un avertissement de préparation identifie la lacune dans la séance.

La carte facilite l’accès à la fiche, au média disponible et à l’ajout à la séance. La fiche explique l’objectif, l’installation, le déroulement, les consignes, les variantes et ce que l’éducateur peut observer. Elle donne accès aux sources et aux médias disponibles. Une fiche reste utilisable sans média si sa description suffit.

La durée, l’effectif, la difficulté, le niveau de contact et l’adéquation U8 restent inconnus tant qu’ils ne sont pas établis. Distinguer les éléments documentés, les propositions et les observations rapportées. Une durée proposée pour préparer une séance ou une durée observée pour une manche garde son statut d’origine. Décrire une activité ne vaut pas validation pédagogique.

## Préparer une séance U8

Pour un créneau de 90 minutes, la trame vise **environ 50 minutes d’opposition**, avec la possibilité d’en prévoir davantage selon le terrain, et **deux ateliers pour environ 20 minutes au total**. Cela donne **environ 70 minutes planifiées et 20 minutes de marge** dans la trame de référence.

La marge absorbe les retards, l’installation, les consignes, les démonstrations, les transitions, les regroupements, l’hydratation et les imprévus. La trame est indicative et modifiable. Échauffement, jeu, pause ou transition peuvent faire partie de la séance selon les besoins. Voir le [parcours et le calcul du temps](INTERFACE_SEANCES.md).

Une équipe enregistrée peut lister ses joueurs (prénom + nom, un par ligne ; les doublons insensibles à la casse sont retirés, la première occurrence gagne). Attacher l’équipe à une séance **copie** ses joueurs dans les groupes déjà présents dans le plan : le nombre de groupes ne change jamais, les joueurs nommés sont répartis tour par tour (joueur i → groupe i mod k) et chaque nom affiché dans un groupe peut être retiré. Si l’équipe ne donne qu’un effectif, celui-ci est réparti sur les groupes (base + reste aux groupes en premier, 13 sur 2 donne 7 + 6). La séance garde sa copie : retirer un joueur d’un groupe ne modifie pas l’équipe, qui reste la source enregistrée. Quand les joueurs nommés et l’effectif déclaré divergent, le constructeur le signale et propose de repartir sur l’effectif déclaré.

## Page « club » et préremplissage

« Mon équipe » ouvre la rubrique « Effectifs » avec les équipes du compte, leurs groupes, les coachs et les joueurs. La rubrique « Paramètres » rassemble le logo et les couleurs du club. « Voir toutes mes catégories » étend la vue aux autres catégories de ses équipes. Le répertoire des joueurs et les réglages visuels sont partagés au niveau du club. Les comptes ont les mêmes droits d’administration du club jusqu’à la V2.

« Préparer une séance » ouvre une nouvelle copie de la trame U8 pour cette équipe. Lorsque des groupes nommés existent, leurs effectifs et affectations sont repris. Sinon, les joueurs ou l’effectif déclaré sont répartis dans les groupes de la trame. Le coach proposé est le premier rattaché à l’équipe ou, à défaut, le compte connecté. Les changements effectués pendant la préparation restent dans cette séance.

## Sauvegarder, réutiliser et partager

- Une authentification simple des éducateurs fait partie de la V1 : elle permet d’identifier l’auteur, de conserver ses brouillons et de rattacher ses propositions à son compte.
- Un coach peut être ajouté au club **sans compte** (nom seul, club facultatif) ; l’attribution « quel coach gère quoi » se fait par séance (coach principal) et par atelier (coach en charge du bloc). Les noms de coachs figurent dans la fiche PDF de la séance ; les prénoms des joueurs y figurent depuis le cadrage PDF du 8 décembre 2026 (le texte de partage et le modèle JSON anonymisé gardent leurs règles).
- Une séance incomplète peut être sauvegardée en brouillon.
- Reprendre une proposition partagée crée une nouvelle séance qui conserve un lien vers l’original. Une adaptation de durée, d’effectif ou d’organisation appartient à la séance et laisse la fiche source intacte.
- La consultation mobile est prioritaire. Chaque proposition enregistrée donne accès à l’aperçu PDF, au partage natif selon l’appareil et au téléchargement, y compris si sa structure est à corriger. La fiche indique le statut enregistré. Un modèle JSON exporté depuis une proposition structurée peut être repris par un autre coach depuis « Importer une séance ». Le modèle transmet les groupes anonymisés et les identifiants des ateliers. Le lien public de consultation reste une décision future.
- La fiche PDF de terrain — aperçu et fichier partagé, même moteur de rendu — mentionne les **prénoms des groupes** de la séance enregistrée : le club saisit des prénoms seuls, la chaîne est imprimée telle quelle (aucune coupure au premier espace). Le RGPD formel (consentement, conservation, suppression) reste renvoyé en V2. Le **modèle JSON réutilisable** (anonymisé) et les **autres vues** conservent leurs règles actuelles. Le **texte de partage** se limite à deux lignes — la séance identifiée (titre, précédé de son équipe seulement si renseignée et distincte du titre) et le renvoi à la fiche PDF — les champs libres étant anonymisés, avec la même légende pour le partage natif et WhatsApp. La composition des groupes figure une seule fois, la chronologie de la fiche reprend le **nom enregistré de chaque groupe** (résolu par identifiant, repli « Groupe A/B » pour les anciennes séances sans nom) et présente les deux variantes du club sous leur **titre court** (« 1+1 contre 1 », « Plaquage 1 contre 1 ») ; le détail de ces variantes et les autres intitulés personnalisés restent dans la séance ; les descriptions longues du catalogue restent dans l’application. La prévisualisation avant partage est une vue du même contenu que le fichier.

## Assistance IA à terme

L’éducateur pourrait demander un brouillon à partir d’un objectif, d’un effectif, d’un créneau et de contraintes. L’assistance réutilise en priorité les fiches suffisamment décrites de la bibliothèque, par identifiant et selon leurs tags, leur provenance et les contraintes connues. Elle indique les réglages à confirmer, explique brièvement la composition et laisse l’éducateur modifier puis relire la proposition. Une proposition d’IA reste un brouillon et sa durée doit être vérifiable par le même calcul que pour une séance composée manuellement.

## Hors périmètre du MVP

La gestion des joueurs en v1.1 (décision 2026-11-24, re-tranche de la ligne rouge 5 du charter V1) est limitée aux **prénom + nom**, dans le dashboard par club et par catégorie, sans aucun autre champ : minimisation par non-collecte. Le RGPD formel (consentement du représentant légal, conservation, suppression à la sortie, DPA, incident 72 h) est reporté à la V2 (voir `v2-cadrage.md`).

Rester hors périmètre : date de naissance, données de santé, NIR, photos, coordonnées des parents, comptes joueurs, messagerie parents, présences, convocations, calendrier de saison, équipes de plateau, statistiques individuelles, notifications avancées, rôles avancés, invitations et collaboration temps réel. Les intégrations SportEasy et WhatsApp Business sont également hors périmètre.

Voir les [décisions et questions ouvertes](DECISIONS.md).
