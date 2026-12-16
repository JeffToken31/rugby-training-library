"""Contrôles structurels des brouillons de séance ; aucune validation pédagogique.

`validate` retourne des erreurs bloquantes, sans préfixe, et des avertissements
non bloquants préfixés « Avertissement — » : dépassement du créneau (le temps
planifié peut dépasser le créneau, l'éducateur ajuste) et total partiel (une
durée de bloc manque). La marge est dérivée (créneau − planifié) et jamais
stockée.

Un brouillon malformé (champ manquant côté plan : un groupe sans « id », une
affectation sans « group_id »…) lève `PlanMalforme` avec un message lisible ;
l'API le transforme en 400, jamais en 500.
"""


class PlanMalforme(ValueError):
    """Brouillon malformé (champ manquant côté plan) : message lisible, à
    transformer en 400 côté API (jamais 500)."""


def entier(value):
    """Normalise en `int` strict : entier accepté, flottant entier normalisé
    (7.0 → 7 — en JSON, 7.0 et 7 sont indistinguables), le reste (bool compris)
    → `None`. Miroir front : `Number.isInteger` (voir web/lib/session.ts)."""
    if type(value) is bool:
        return None
    if type(value) is int:
        return value
    if type(value) is float and value.is_integer():
        return int(value)
    return None


def positive(value):
    valeur = entier(value)
    return valeur is not None and valeur > 0


def clef_obligatoire(objet, clef, libelle):
    """Valeur de `clef` dans `objet`, ou `PlanMalforme` lisible si absente.

    `libelle` = ce que l'objet est dans le brouillon (« Groupe », « Affectation »).
    """
    if clef not in objet:
        raise PlanMalforme(libelle + " sans '" + clef + "'")
    return objet[clef]


def rotation_invalide(rotation):
    """Travail entier positif + transition entière ≥ 0 (flottants entiers
    normalisés par `entier`, comme côté front)."""
    transition = entier(rotation.get("transition_min"))
    return not positive(rotation.get("work_min")) or transition is None or transition < 0


def minutage(blocks, plan):
    """Créneau, temps planifié et total partiel (décision du 17 novembre)."""
    errors = []
    creneau = entier(plan.get("creneau_min"))
    if creneau is None or creneau <= 0:
        errors.append("Créneau invalide : 'creneau_min' absent ou non strictement positif.")
        creneau = None
    sans_duree = [b.get("label") or b.get("kind") for b in blocks if b.get("duration_min") is None]
    if sans_duree:
        errors.append("Avertissement — Le total est partiel : durée manquante sur " + ", ".join(sans_duree) + ".")
        return errors
    total = sum(entier(b["duration_min"]) for b in blocks)
    if total != entier(plan.get("duration_min")):
        errors.append("Durée totale différente de la somme des blocs")
        return errors
    if creneau is not None and total > creneau:
        errors.append("Avertissement — Dépassement du créneau : %d min planifiées pour un créneau de %d min." % (total, creneau))
    return errors


def _valider_terrains(block, group_ids, errors):
    """Terrains d'opposition (v2 U8) : chaque terrain porte un groupe et des
    relais de coachs successifs. Groupe inexistant, relais de durée invalide ou
    même coach sur deux terrains au même moment → avertissements NON bloquants ;
    le brouillon reste modifiable (cadrage parcours 3 : « rendre le choix à
    revoir visible et permettre de garder le brouillon »)."""
    presences = []  # (coach, debut, fin, index_terrain)
    for index, terrain in enumerate(block.get("terrains", [])):
        numero = index + 1
        gid = terrain.get("group_id")
        if gid not in group_ids:
            errors.append("Avertissement — Terrain " + str(numero) + " : groupe « " + str(gid) + " » inexistant, choix à revoir.")
        debut = 0
        for relais in terrain.get("relays", []):
            minutes = entier(relais.get("min"))
            if minutes is None or minutes <= 0:
                errors.append("Avertissement — Relais de durée invalide sur le terrain " + str(numero) + ", choix à revoir.")
                continue
            coach = relais.get("coach")
            if coach:
                presences.append((coach, debut, debut + minutes, index))
            debut += minutes
    conflits = set()
    for i in range(len(presences)):
        for j in range(i + 1, len(presences)):
            coach_a, debut_a, fin_a, terrain_a = presences[i]
            coach_b, debut_b, fin_b, terrain_b = presences[j]
            if coach_a == coach_b and terrain_a != terrain_b and debut_a < fin_b and debut_b < fin_a:
                conflits.add(coach_a)
    for coach in sorted(conflits):
        errors.append("Avertissement — Coach « " + str(coach) + " » sur deux terrains au même moment, choix à revoir.")


def _liste_de_noms(valeur):
    return isinstance(valeur, list) and all(isinstance(n, str) and n.strip() for n in valeur)


def _joueurs_groupes(groupes):
    """Les places sans prénom sont permises, jamais plus de noms que de places."""
    noms = []
    for groupe in groupes:
        joueurs = groupe.get("joueurs")
        if joueurs is None:  # Certaines anciennes séances contiennent explicitement null.
            continue
        if not _liste_de_noms(joueurs) or not positive(groupe.get("players")) or len(joueurs) > groupe["players"]:
            return None
        noms.extend(joueurs)
    return noms


def _groupes_bloc(plan, block, numero, errors):
    """Valide la répartition propre au bloc, sans muter les groupes de séance."""
    prefixe = f"Bloc {numero} : "
    groupes = block["groups"]
    if block.get("kind") == "PAUSE":
        errors.append(prefixe + "une pause ne peut pas avoir ses propres groupes.")
        return None
    if not isinstance(groupes, list) or not groupes or any(
        not isinstance(g, dict) or not isinstance(g.get("id"), str) or not g["id"].strip()
        or (g.get("name") is not None and not isinstance(g["name"], str))
        for g in groupes
    ):
        errors.append(prefixe + "groupes manquants ou mal renseignés.")
        return None
    ids = [g["id"] for g in groupes]
    if len(set(ids)) != len(ids):
        errors.append(prefixe + "plusieurs groupes ont le même identifiant.")
        return None
    if any(not positive(g.get("players")) for g in groupes):
        errors.append(prefixe + "chaque groupe doit avoir un effectif entier positif.")
        return ids

    absents = plan.get("absents", [])
    inscrits = _joueurs_groupes(plan.get("groups", []))
    repartis = _joueurs_groupes(groupes)
    if not _liste_de_noms(absents) or inscrits is None or repartis is None:
        errors.append(prefixe + "vérifiez les listes de joueurs et les effectifs de chaque groupe.")
        return ids
    absents = set(absents)
    presents = [n for n in inscrits if n not in absents]
    # Un absent déjà retiré des groupes n'est pas à décompter une deuxième fois.
    total = entier(plan.get("players"))
    if total is None or sum(g["players"] for g in groupes) != total - (len(inscrits) - len(presents)):
        errors.append(prefixe + "le total des groupes doit correspondre au nombre de présents.")
    if len(set(inscrits)) != len(inscrits) or len(set(repartis)) != len(repartis) or set(repartis) != set(presents):
        errors.append(prefixe + "chaque joueur présent doit figurer une seule fois, sans joueur absent ni ajouté.")
    return ids


def validate(plan, catalogue):
    errors = []
    records = {e["id"]:e for e in catalogue["exercises"]}
    groups = plan.get("groups", [])
    group_ids = [clef_obligatoire(g, "id", "Groupe") for g in groups]
    if not groups or len(set(group_ids)) != len(group_ids):
        errors.append("Groupes absents ou répétés")
    if any(not positive(g.get("players")) for g in groups):
        errors.append("Effectifs de groupe invalides")
    elif sum(g["players"] for g in groups) != plan.get("players"):
        errors.append("Effectif total différent de la somme des groupes")
    blocks = plan.get("blocks", [])
    if not blocks:
        errors.append("Durées de blocs invalides")
    elif any(b.get("duration_min") is not None and not positive(b["duration_min"]) for b in blocks):
        errors.append("Durées de blocs invalides")
    else:
        errors.extend(minutage(blocks, plan))
    for numero, block in enumerate(blocks, 1):
        ids_bloc = group_ids
        if "groups" in block:
            ids_bloc = _groupes_bloc(plan, block, numero, errors)
            if ids_bloc is None:
                continue
        refs = list(block.get("variant_ids", []))
        rounds = block.get("rounds", [])
        if rounds:
            duree_bloc = block.get("duration_min")
            if any(rotation_invalide(x) for x in rounds):
                errors.append("Durée de rotation invalide")
            elif duree_bloc is not None and sum(x["work_min"] + x["transition_min"] for x in rounds) != duree_bloc:
                errors.append("Durées de rotation incohérentes")
            for rotation in rounds:
                slots = rotation.get("assignments", [])
                if sorted(clef_obligatoire(s, "group_id", "Affectation") for s in slots) != sorted(ids_bloc):
                    errors.append("Chaque groupe doit être affecté une fois par rotation")
                if len({clef_obligatoire(s, "station_id", "Affectation") for s in slots}) != len(slots):
                    errors.append("Atelier occupé par plusieurs groupes simultanément")
                refs += [clef_obligatoire(s, "variant_id", "Affectation") for s in slots]
        if block.get("terrains"):
            _valider_terrains(block, ids_bloc, errors)
        for eid in refs:
            if eid is None:
                continue  # « À choisir » : affectation sans exercice (variante du
                          # club ou station supplémentaire), autorisé dans un brouillon.
            if eid not in records:
                errors.append("Exercice inconnu : " + str(eid))
    return errors


def valider_seance(plan, catalogue):
    """Valider un brouillon de séance et retourner le détail pour l'UI.

    `session_plan.validate` renvoie une liste mélangée d'erreurs bloquantes
    (sans préfixe) et d'avertissements (préfixe « Avertissement — »). On les
    sépare ici : les avertissements sont informatifs (dépassement du créneau,
    total partiel) et n'empêchent pas la séance ; les erreurs bloquantes
    l'empêchent. On ajoute la minutage dérivée (marge, opposition).
    """
    try:
        erreurs = validate(plan, catalogue)
    except PlanMalforme:
        raise
    except (KeyError, TypeError, AttributeError) as exc:
        # Filet M1 : un champ manquant/inattendu côté brouillon est une erreur
        # utilisateur → 400 lisible (« Plan malformé »), jamais 500.
        raise PlanMalforme(str(exc))
    bloquantes = [m for m in erreurs if not m.startswith("Avertissement")]
    avertissements = [m for m in erreurs if m.startswith("Avertissement")]
    return {
        "valide": not bloquantes,
        "erreurs": bloquantes,
        "avertissements": avertissements,
        "minutage": minutage_derivee(plan),
    }


def minutage_derivee(plan):
    """Minutage dérivée pour l'affichage, jamais stockée.

    - `creneau_min` : la fenêtre totale (90 min).
    - `planifie_min` : somme des durées de blocs connues.
    - `marge_min` : créneau − planifié (peut être négative → dépassement).
    - `opposition_min` : somme des blocs d'opposition (Jeu inclus, la
      trame compte « opposition » comme tout bloc de Jeu/Atelier en
      condition d'opposition).
    """
    blocks = plan.get("blocks", [])
    # m1 : durées normalisées par session_plan.entier (flottants entiers →
    # entier strict), identiques au miroir front (Number.isInteger) — l'ancien
    # code comptait 7.0 dans opposition mais pas dans planifie (incohérence).
    durees = [entier(b.get("duration_min")) for b in blocks]
    planifie = sum(d for d in durees if d is not None)
    creneau = entier(plan.get("creneau_min")) or 0
    opposition = sum(
        entier(b.get("duration_min")) or 0
        for b in blocks
        if b.get("kind") in ("OPPOSITION", "JEU")
    )
    return {
        "creneau_min": creneau,
        "planifie_min": planifie,
        "marge_min": creneau - planifie,
        "opposition_min": opposition,
        "partiel": any(d is None for d in durees),
    }
