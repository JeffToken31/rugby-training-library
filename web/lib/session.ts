// Lot 3 — miroir client exact de backend/domain/session_plan.py.
// Le but : recalcul immédiat (live) des contrôles structurels dans l'UI,
// avec les mêmes messages et le même ordre que le serveur. Le bouton
// « Vérifier (serveur) » reste la référence (POST /api/seances/valider).

import { groupesPresents } from "./phase-groups";
import type {
  Card,
  MinutageDerivee,
  SeanceCheck,
  SessionBlock,
  SessionGroup,
  SessionPlan,
} from "./types";

// Mêmes libellés de blocs que le validateur compte.
export const KIND_LABELS: Record<string, string> = {
  OPPOSITION: "Opposition",
  WORKSHOPS: "Ateliers",
  JEU: "Jeu",
  WARMUP: "Échauffement",
  PAUSE: "Pause",
};

// Miroir de session_plan.positive / entier : entier strict > 0, flottants
// entiers normalisés (7.0 → 7) — en JSON, 7.0 et 7 sont indistinguables.
// En JS, boolean n'est pas number, pas de faux positif.
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

// Miroir de session_plan.minutage_derivee (tous les types, jamais stockée).
export function minutageDerivee(plan: SessionPlan): MinutageDerivee {
  // m1 : durées normalisées comme session_plan.entier (flottants entiers →
  // entier strict, le reste → null) — mêmes ensets acceptés que le serveur.
  const entier = (v: unknown): number | null =>
    typeof v === "number" && Number.isInteger(v) ? (v as number) : null;
  const blocks = plan.blocks ?? [];
  const durees = blocks.map((b) => entier(b.duration_min));
  const planifie = durees.reduce<number>(
    (acc, d) => (d === null ? acc : acc + d),
    0
  );
  let creneau = entier(plan.creneau_min);
  if (creneau === null) creneau = 0;
  const opposition = blocks.reduce<number>(
    (acc, b) =>
      b.kind === "OPPOSITION" || b.kind === "JEU"
        ? acc + (entier(b.duration_min) ?? 0)
        : acc,
    0
  );
  return {
    creneau_min: creneau,
    planifie_min: planifie,
    marge_min: creneau - planifie,
    opposition_min: opposition,
    partiel: durees.some((d) => d === null),
  };
}

// Miroir de session_plan.minutage (contrôles sur le créneau/total).
function minutageContrôles(blocks: { duration_min: number | null; label: string; kind: string }[], plan: SessionPlan, errors: string[]): boolean {
  const creneau = plan.creneau_min;
  if (!positive(creneau)) {
    errors.push("Créneau invalide : 'creneau_min' absent ou non strictement positif.");
    return false;
  }
  const sansDuree = blocks
    .filter((b) => b.duration_min === null || b.duration_min === undefined)
    .map((b) => b.label || b.kind);
  if (sansDuree.length > 0) {
    errors.push(
      "Avertissement — Le total est partiel : durée manquante sur " +
        sansDuree.join(", ") +
        "."
    );
    return false;
  }
  const total = blocks.reduce((acc, b) => acc + (b.duration_min as number), 0);
  if (total !== plan.duration_min) {
    errors.push("Durée totale différente de la somme des blocs");
    return false;
  }
  if (total > creneau) {
    errors.push(
      "Avertissement — Dépassement du créneau : " +
        total +
        " min planifiées pour un créneau de " +
        creneau +
        " min."
    );
  }
  return true;
}

// Miroir de session_plan._valider_terrains : avertissements NON bloquants sur
// les terrains d'opposition (groupe inexistant, relais de durée invalide, même
// coach sur deux terrains au même moment). Le brouillon reste modifiable.
function validerTerrains(block: SessionBlock, groupIds: string[], errors: string[]): void {
  const entier = (v: unknown): number | null =>
    typeof v === "number" && Number.isInteger(v) ? (v as number) : null;
  const presences: Array<[string, number, number, number]> = [];
  const terrains = block.terrains ?? [];
  terrains.forEach((terrain, index) => {
    const numero = index + 1;
    const gid = terrain.group_id;
    if (!groupIds.includes(gid)) {
      errors.push("Avertissement — Terrain " + numero + " : groupe « " + String(gid) + " » inexistant, choix à revoir.");
    }
    let debut = 0;
    for (const relais of terrain.relays ?? []) {
      const minutes = entier(relais.min);
      if (minutes === null || minutes <= 0) {
        errors.push("Avertissement — Relais de durée invalide sur le terrain " + numero + ", choix à revoir.");
        continue;
      }
      const coach = relais.coach;
      if (coach) {
        presences.push([coach, debut, debut + minutes, index]);
      }
      debut += minutes;
    }
  });
  const conflits = new Set<string>();
  for (let i = 0; i < presences.length; i++) {
    for (let j = i + 1; j < presences.length; j++) {
      const [coachA, debutA, finA, terrainA] = presences[i];
      const [coachB, debutB, finB, terrainB] = presences[j];
      if (coachA === coachB && terrainA !== terrainB && debutA < finB && debutB < finA) {
        conflits.add(coachA);
      }
    }
  }
  for (const coach of Array.from(conflits).sort()) {
    errors.push("Avertissement — Coach « " + coach + " » sur deux terrains au même moment, choix à revoir.");
  }
}

function listeDeNoms(valeur: unknown): valeur is string[] {
  return Array.isArray(valeur) && valeur.every(n => typeof n === "string" && n.trim() !== "");
}

function joueursGroupes(groupes: SessionGroup[]): string[] | null {
  const noms: string[] = [];
  for (const groupe of groupes) {
    const joueurs = groupe.joueurs;
    if (joueurs == null) continue;
    if (!listeDeNoms(joueurs) || !positive(groupe.players) || joueurs.length > groupe.players) return null;
    for (const nom of joueurs) noms.push(nom);
  }
  return noms;
}

// Miroir de _groupes_bloc : les places anonymes restent dans l'effectif.
// Les noms ne sont jamais repris dans les messages d'erreur.
function validerGroupesBloc(
  plan: SessionPlan, block: SessionBlock, numero: number, errors: string[]
): string[] | null {
  const prefixe = "Bloc " + numero + " : ";
  const groupes = block.groups;
  if (block.kind === "PAUSE") {
    errors.push(prefixe + "une pause ne peut pas avoir ses propres groupes.");
    return null;
  }
  if (!Array.isArray(groupes) || !groupes.length || groupes.some(g =>
    !g || typeof g.id !== "string" || !g.id.trim() ||
    (g.name != null && typeof g.name !== "string")
  )) {
    errors.push(prefixe + "groupes manquants ou mal renseignés.");
    return null;
  }
  const ids = groupes.map(g => g.id);
  if (new Set(ids).size !== ids.length) {
    errors.push(prefixe + "plusieurs groupes ont le même identifiant.");
    return null;
  }
  if (groupes.some(g => !positive(g.players))) {
    errors.push(prefixe + "chaque groupe doit avoir un effectif entier positif.");
    return ids;
  }

  const absents = plan.absents === undefined ? [] : plan.absents;
  const inscrits = joueursGroupes(plan.groups ?? []);
  const repartis = joueursGroupes(groupes);
  if (!listeDeNoms(absents) || inscrits === null || repartis === null) {
    errors.push(prefixe + "vérifiez les listes de joueurs et les effectifs de chaque groupe.");
    return ids;
  }
  const nomsPresents = plan.groups ? groupesPresents(plan).flatMap(g => g.joueurs ?? []) : [];
  const presents = new Set(nomsPresents);
  const total = groupes.reduce((somme, g) => somme + g.players, 0);
  if (!Number.isInteger(plan.players) || total !== plan.players - (inscrits.length - nomsPresents.length)) {
    errors.push(prefixe + "le total des groupes doit correspondre au nombre de présents.");
  }
  if (new Set(inscrits).size !== inscrits.length || new Set(repartis).size !== repartis.length ||
      repartis.length !== presents.size || repartis.some(n => !presents.has(n))) {
    errors.push(prefixe + "chaque joueur présent doit figurer une seule fois, sans joueur absent ni ajouté.");
  }
  return ids;
}

// Miroir de session_plan.validate : mêmes erreurs, même ordre.
// `etatParId` = état qualité (ex. "INCOMPLETE") par id de fiche.
export function validerLocale(
  plan: SessionPlan,
  etatParId: Record<string, string>
): SeanceCheck {
  const errors: string[] = [];
  const groups = plan.groups ?? [];
  const groupIds = groups.map((g) => g.id);
  if (groups.length === 0 || new Set(groupIds).size !== groupIds.length) {
    errors.push("Groupes absents ou répétés");
  }
  if (groups.some((g) => !positive(g.players))) {
    errors.push("Effectifs de groupe invalides");
  } else if (groups.reduce((a, g) => a + g.players, 0) !== plan.players) {
    errors.push("Effectif total différent de la somme des groupes");
  }
  const blocks = plan.blocks ?? [];
  if (blocks.length === 0) {
    errors.push("Durées de blocs invalides");
  } else if (
    blocks.some(
      (b) => b.duration_min !== null && b.duration_min !== undefined && !positive(b.duration_min)
    )
  ) {
    errors.push("Durées de blocs invalides");
  } else {
    minutageContrôles(blocks, plan, errors);
  }
  for (const [index, block] of blocks.entries()) {
    const idsBloc = block.groups === undefined ? groupIds : validerGroupesBloc(plan, block, index + 1, errors);
    if (idsBloc === null) continue;
    const refs: (string | null)[] = [...(block.variant_ids ?? [])];
    const rounds = block.rounds ?? [];
    if (rounds.length > 0) {
      const dureeBloc = block.duration_min;
      const rotationInvalide = rounds.some(
        (x) =>
          !positive(x.work_min) ||
          typeof x.transition_min !== "number" ||
          !Number.isInteger(x.transition_min) ||
          x.transition_min < 0
      );
      if (rotationInvalide) {
        errors.push("Durée de rotation invalide");
      } else if (
        dureeBloc !== null &&
        dureeBloc !== undefined &&
        rounds.reduce((a, x) => a + x.work_min + x.transition_min, 0) !== dureeBloc
      ) {
        errors.push("Durées de rotation incohérentes");
      }
      for (const rotation of rounds) {
        const slots = rotation.assignments ?? [];
        const slotGroups = slots.map((s) => s.group_id).sort();
        const planGroups = [...idsBloc].sort();
        if (
          slotGroups.length !== planGroups.length ||
          slotGroups.some((v, i) => v !== planGroups[i])
        ) {
          errors.push("Chaque groupe doit être affecté une fois par rotation");
        }
        if (new Set(slots.map((s) => s.station_id)).size !== slots.length) {
          errors.push("Atelier occupé par plusieurs groupes simultanément");
        }
        refs.push(...slots.map((s) => s.variant_id));
      }
    }
    if (block.terrains && block.terrains.length > 0) {
      validerTerrains(block, idsBloc, errors);
    }
    for (const eid of refs) {
      if (eid === null || eid === undefined) continue; // « À choisir » : pas d'exercice
      if (!(eid in etatParId)) {
        errors.push("Exercice inconnu : " + String(eid));
      }
    }
  }
  const bloquantes = errors.filter((m) => !m.startsWith("Avertissement"));
  const avertissements = errors.filter((m) => m.startsWith("Avertissement"));
  return {
    valide: bloquantes.length === 0,
    erreurs: bloquantes,
    avertissements,
    minutage: minutageDerivee(plan),
  };
}

// État qualité par id, dérivé du catalogue (miroir de BY_ID côté API).
export function etatParIdDe(cards: Card[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const c of cards) m[c.id] = c.state;
  return m;
}
