import { repartirEffectif } from "./equipes";
import type { SessionGroup, SessionPlan } from "./types";

/** Les anciens brouillons peuvent déjà avoir retiré les absents de l'effectif. */
export function groupesPresents(plan: SessionPlan): SessionGroup[] {
  const absents = new Set(plan.absents ?? []);
  return plan.groups.map(g => {
    if (!g.joueurs?.length || !absents.size) return g;
    const joueurs = g.joueurs.filter(n => !absents.has(n));
    return { ...g, joueurs, players: g.players - (g.joueurs.length - joueurs.length) };
  });
}

export function effectif(groupes: SessionGroup[]): number {
  return groupes.reduce((total, g) => total + g.players, 0);
}

export function nomGroupe(g: SessionGroup): string {
  return g.name?.trim() || "Groupe " + g.id;
}

export function sansNom(g: SessionGroup): number {
  return Math.max(0, g.players - (g.joueurs?.length ?? 0));
}

/** Diviser en conservant l'ordre d'origine : deux groupes de dix deviennent
 * deux paires de sous-groupes de cinq, sans mélanger les deux collectifs. */
export function repartirPhase(source: SessionGroup[], nombre: number): SessionGroup[] {
  const parts = repartirEffectif(effectif(source), nombre);
  const noms = source.flatMap(g => g.joueurs ?? []);
  let position = 0;
  return parts.map((players, i) => {
    const id = i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
    const joueurs = noms.slice(position, position + players);
    position += players;
    const groupe: SessionGroup = { id, players };
    if (joueurs.length) groupe.joueurs = joueurs;
    return groupe;
  });
}

/** Déplacer un prénom ou une seule place non nominative, sans changer le total. */
export function deplacerJoueur(
  groupes: SessionGroup[], depart: number, arrivee: number, nom?: string,
): SessionGroup[] {
  const origine = groupes[depart];
  if (!origine || !groupes[arrivee] || depart === arrivee ||
      (nom === undefined ? !sansNom(origine) : !origine.joueurs?.includes(nom))) return groupes;
  const copie = structuredClone(groupes);
  const a = copie[depart], b = copie[arrivee];
  a.players--;
  b.players++;
  if (nom !== undefined) {
    a.joueurs!.splice(a.joueurs!.indexOf(nom), 1);
    if (!a.joueurs!.length) delete a.joueurs;
    (b.joueurs ??= []).push(nom);
  }
  return copie;
}

/** Après l'appel, chacun garde son groupe de phase. Les arrivants vont
 * au groupe le moins nombreux. Aucune station n'est supprimée en cas d'absence. */
export function actualiserPhase(avant: SessionGroup[], presents: SessionGroup[]): SessionGroup[] {
  if (!avant.length) return [];
  const restants = new Set(presents.flatMap(g => g.joueurs ?? []));
  const groupes = avant.map(g => {
    const joueurs = (g.joueurs ?? []).filter(n => restants.delete(n));
    const copie = { ...g, players: joueurs.length + sansNom(g) };
    if (joueurs.length) copie.joueurs = joueurs;
    else delete copie.joueurs;
    return copie;
  });
  const plusPetit = () => groupes.reduce((a, b) => a.players <= b.players ? a : b);
  for (const nom of restants) {
    const cible = plusPetit();
    (cible.joueurs ??= []).push(nom);
    cible.players++;
  }
  // Pour un changement d'effectif déclaré, répartir les places libres
  // sans retirer de prénom, même si le champ a été vidé en cours de saisie.
  const places = presents.reduce((n, g) => n + sansNom(g), 0);
  if (places !== groupes.reduce((n, g) => n + sansNom(g), 0)) {
    let libres = places;
    const ordre = [...groupes].sort((a, b) => (b.joueurs?.length ?? 0) - (a.joueurs?.length ?? 0));
    let total = effectif(presents);
    ordre.forEach((g, i) => {
      const inscrits = g.joueurs?.length ?? 0;
      const ajout = Math.min(libres, Math.max(0, Math.ceil(total / (groupes.length - i)) - inscrits));
      g.players = inscrits + ajout;
      libres -= ajout;
      total -= g.players;
    });
  }
  return groupes;
}
