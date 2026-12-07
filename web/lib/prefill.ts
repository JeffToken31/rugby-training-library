// Lot L4 (2026-11-25) — préremplissage du constructeur de séance depuis la
// page « club ». Persistance 100 % client (sessionStorage) : la page écrit un
// snapshot, le constructeur le consomme UNE SEULE FOIS à l'ouverture — aucun
// écran intermédiaire, aucun appel réseau. Le snapshot est le même contrat
// que l'attachement d'équipe dans le constructeur (D1 : la séance conserve
// son instantané, indépendamment des éditions ultérieures de l'équipe).

import type { SessionPlan } from "./types";

const KEY = "rtrl-prefill-v2";

// Snapshot de l'équipe : même forme que `SessionPlan.team`.
export type PrefillTeam = NonNullable<SessionPlan["team"]>;

export type PrefillPayload = {
  team: PrefillTeam;
  // Joueurs de l'équipe (prénom + nom, RGPD v1.1), ordre saisi.
  joueurs: string[];
  // Coach par défaut (nom ou login) : premier coach rattaché à l'équipe,
  // sinon le compte connecté — null si aucune des deux.
  coach_par_defaut: string | null;
  // Groupes nommés de l'équipe (lot peaufinage C) : présents si le coach
  // en a créés ; optionnel — les snapshots antérieurs n'ont pas le champ.
  groupes?: { nom: string; joueurs: string[] }[];
};

function isPrefillTeam(t: unknown): t is PrefillTeam {
  if (typeof t !== "object" || t === null) return false;
  const o = t as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.nom === "string" &&
    (o.club === null || typeof o.club === "string") &&
    (o.categorie === null || typeof o.categorie === "string") &&
    (o.effectif === null || typeof o.effectif === "number")
  );
}

function isPrefillGroupes(g: unknown): boolean {
  if (!Array.isArray(g)) return false;
  return g.every((x) => {
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    return (
      typeof o.nom === "string" &&
      Array.isArray(o.joueurs) &&
      (o.joueurs as unknown[]).every((j) => typeof j === "string")
    );
  });
}

function isPrefill(p: unknown): p is PrefillPayload {
  if (typeof p !== "object" || p === null) return false;
  const o = p as Record<string, unknown>;
  return (
    isPrefillTeam(o.team) &&
    Array.isArray(o.joueurs) &&
    (o.joueurs as unknown[]).every((j) => typeof j === "string") &&
    (o.coach_par_defaut === null || typeof o.coach_par_defaut === "string") &&
    // Champ optionnel (lot peaufinage C) : absent sur les snapshots
    // antérieurs, validé s'il est présent.
    (o.groupes === undefined || isPrefillGroupes(o.groupes))
  );
}

// Le transfert Club → séance appartient au compte et à cet onglet seulement.
export function ecrirePrefill(p: PrefillPayload, login: string): void {
  window.sessionStorage.setItem(KEY, JSON.stringify({ login, plan: p }));
}

export function clearPrefill(): void {
  try {
    window.sessionStorage.removeItem(KEY);
    window.localStorage.removeItem("rtrl-prefill-v1");
  } catch { /* Stockage désactivé sur cet appareil. */ }
}

export function consommerPrefill(login: string | null): PrefillPayload | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    clearPrefill();
    if (!raw || !login) return null;
    const value = JSON.parse(raw);
    return value?.login === login && isPrefill(value.plan) ? value.plan : null;
  } catch {
    return null;
  }
}
