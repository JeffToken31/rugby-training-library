# Confort mobile après création d’une séance U8

**Point de départ.** L’éducateur a réussi à préparer sa séance et valide son contenu. Le prochain lot doit lui permettre de repérer une action, revenir à un bloc et retrouver une séance enregistrée avec moins de défilement. Les règles de composition, les options, le minutage et les données des séances font partie des acquis à préserver. Le seul nouveau geste métier demandé est la suppression de ses enregistrements.

## 1. Répartir les couleurs du club

Le dépôt possède déjà un moteur de thème et des surfaces utilisant `--accent-soft`. Observer d’abord les écrans rendus avec un vrai contraste de palette. Le problème rapporté concerne le poids visuel des boutons face au reste de la page. [Thème](../web/lib/theme.ts) · [Styles](../web/styles/globals.css)

- Dans la navigation, marquer la rubrique active par un soulignement et une légère teinte. Dans la séance, reprendre cette teinte sur le résumé du bloc ouvert, les en-têtes de cartes et les repères de section. Garder les zones de lecture calmes. Une couleur secondaire vive doit pouvoir donner un fond pâle en mode clair et un fond atténué en mode sombre.
- Réserver l’aplat principal à l’action prioritaire d’une zone. Donner aux actions secondaires un traitement plus discret tout en gardant une cible tactile confortable. Conserver un signe distinctif pour sélection, focus et erreur, même en niveaux de gris.
- Rejouer catalogue → fiche → séance, Club → séance et Mes séances → aperçu, avec un club sans thème, une principale seule et un duo très vif. Tester le retrait de la couleur facultative. Vérifier les paires texte/fond réelles en clair et sombre.

## 2. Raccourcir les pages tout en gardant chaque réglage accessible

Les blocs de séance ont déjà un `details/summary`. Les listes de brouillons et propositions sont déroulées intégralement, et les propositions sont accessibles depuis deux écrans. [Constructeur](../web/components/SessionBuilder.tsx) · [Mes séances](../web/components/MySessions.tsx)

- Conserver la chronologie et les actions enregistrer/reprendre faciles à trouver. Regrouper les réglages secondaires dans des sections repliables avec un résumé utile, par exemple « Effectif · 17 joueurs · 2 groupes ». Un résumé de bloc indique son titre, sa durée et un éventuel point à corriger. Une erreur dans une section fermée doit permettre de retrouver le champ concerné.
- Dans le constructeur, replier l’historique par défaut. Dans Mes séances, montrer les éléments récents en premier, le nombre total et un bouton « Afficher plus ». Permettre d’atteindre la plus ancienne proposition. Replier, rouvrir, consulter une fiche ou revenir de l’aperçu conserve la saisie et le contexte. Éviter les accordéons imbriqués quand un simple résumé suffit.
- Recette avec 30 propositions fictives et un brouillon en cours. Enregistrer, ouvrir la dernière proposition puis retrouver une ancienne. Vérifier toutes les options existantes, notamment groupes, ateliers, rotations, coachs, terrains, relais et accueil.

## 3. Supprimer un enregistrement choisi

La suppression d’un brouillon du compte existe. Les propositions ont des routes de création et de lecture. Prévoir leur suppression dans le stockage, l’API et les deux listes visibles par l’éducateur. [Routes](../backend/http/sessions.py) · [Persistance](../backend/storage/drafts.py)

- Distinguer « Supprimer de ce téléphone », « Supprimer le brouillon du compte » et « Supprimer la proposition » selon l’élément. Confirmer avec le titre et, pour une proposition, son numéro. Une suppression vise uniquement l’enregistrement sélectionné. Conserver les copies et variantes indépendantes, y compris si l’original est supprimé. Expliquer l’origine devenue indisponible si un lien y mène.
- Pour la proposition, cibler l’identifiant **et** le compte authentifié côté serveur. Respecter les conventions existantes pour une session absente ou un élément inaccessible. Afficher la réussite après confirmation du serveur. En cas d’échec, laisser l’élément visible et permettre de réessayer.
- Recette sur données fictives : annuler une suppression, la confirmer, recharger les deux vues, vérifier une variante conservée et l’isolement entre deux comptes. Après suppression du dernier élément, donner accès à « Nouvelle séance ». Le nettoyage individuel suffit au besoin exprimé.

## 4. Rééquilibrer le PDF à agencement constant

Comparer sur une même feuille une opposition à deux terrains et deux relais avec deux ateliers en rotation. Examiner le rendu à taille A4 réelle ainsi que l’aperçu mobile. [Feuille PDF](../web/lib/pdf.ts)

- Donner au texte utile de l’opposition (groupe, coach, durée du relais) un corps comparable à celui des affectations d’atelier. Rapprocher les relais de leur terrain et réduire les blancs verticaux superflus. Dans les ateliers, distinguer chaque tour avec une courte ligne d’en-tête et des affectations compactes, en évitant les répétitions.
- Atténuer les grands titres si nécessaire. Utiliser l’alignement, la graisse et les espacements pour séparer les niveaux. Une réduction globale de police aggraverait le problème de l’opposition.
- Conserver logo, couleurs, composition nominative des groupes, titres courts, accueil et minutage. Sur la séance de référence, l’aperçu et le PDF téléchargé tiennent sur une page, sans chevauchement ni ligne coupée. Le partage reste disponible pour une proposition portant « Structure à corriger ».

## Vérification transversale et livraison

Tester à 320 et 390 px, avec un nom de groupe long, des titres sur deux lignes, des prénoms composés et plusieurs actions par carte. Les lignes doivent revenir à la ligne et les boutons rester atteignables au toucher et au clavier. Vérifier l’absence de débordement horizontal de la page, de textes masqués et d’actions superposées. Reprendre une séance enregistrée avant les modifications et comparer son contenu après ouverture et fermeture des sections.

Fournir les captures avant/après des mêmes écrans avec la même palette, l’aperçu et le PDF de recette, les commandes de test et les limites observées. Employer des données fictives. Conserver le travail local pour revue.

## Prompt pour Cline / Qwen 4

> Lis AGENTS.md, PROJECT.md, les documents actifs et docs/CADRAGE_CONFORT_MOBILE_U8.md. Le contenu de la séance est validé. Exécute les quatre lots de ce dernier document sur l’existant. Commence par capturer le parcours mobile et le PDF de référence. Répartis légèrement les couleurs du club dans la navigation, les cartes et les sections. Rends les pages et les historiques plus courts à parcourir en préservant chaque option et la saisie. Ajoute la suppression individuelle des enregistrements avec confirmation et contrôle du propriétaire. Rééquilibre le texte des oppositions et des ateliers dans le PDF. Vérifie les parcours, les données existantes, les cas de suppression et le vrai PDF, puis livre les résultats et les comparaisons avant/après en local pour revue.
