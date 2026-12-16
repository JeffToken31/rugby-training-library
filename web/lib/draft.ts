import { atelierValide } from "./ateliers";
import type { SessionPlan } from "./types";

const LEGACY_KEY = "rtrl-seance-draft-v1";

export type SavedDraft = { saved_at: string; plan: SessionPlan };

function prefix(login: string | null): string {
  return "rtrl-draft-v2:" + (login ? "coach:" + encodeURIComponent(login) : "guest") + ":";
}

const stringList = (value: unknown) =>
  Array.isArray(value) && value.every(item => typeof item === "string");
const optionalText = (value: unknown) => value == null || typeof value === "string";

function groupList(value: unknown): boolean {
  return Array.isArray(value) && value.every(g => g && typeof g.id === "string" &&
    typeof g.players === "number" && optionalText(g.name) && (g.joueurs == null || stringList(g.joueurs)));
}

function isPlan(p: unknown): p is SessionPlan {
  if (!p || typeof p !== "object") return false;
  const plan = p as Partial<SessionPlan>;
  if (typeof plan.id !== "string" || typeof plan.title !== "string" ||
      typeof plan.creneau_min !== "number" || typeof plan.players !== "number" ||
      !(plan.duration_min === null || typeof plan.duration_min === "number") ||
      !optionalText(plan.objective) || !optionalText(plan.coach_principal) ||
      !(plan.coaches == null || typeof plan.coaches === "number") ||
      !(plan.source_proposition_id == null || Number.isInteger(plan.source_proposition_id)) ||
      !(plan.coach_logins == null || stringList(plan.coach_logins)) ||
      !(plan.pending_decisions == null || stringList(plan.pending_decisions))) return false;
  if (plan.team != null && (typeof plan.team.id !== "string" || typeof plan.team.nom !== "string" ||
      !optionalText(plan.team.club) || !optionalText(plan.team.categorie) ||
      !(plan.team.effectif == null || typeof plan.team.effectif === "number"))) return false;
  if (!groupList(plan.groups) || (plan.absents != null && !stringList(plan.absents))) return false;
  if (!Array.isArray(plan.blocks)) return false;
  return plan.blocks.every(block => {
    if (!block || typeof block.kind !== "string" || typeof block.label !== "string" ||
        !optionalText(block.coach) || !(block.duration_min === null || typeof block.duration_min === "number")) return false;
    if (block.groups !== undefined && (!groupList(block.groups) || !block.groups.length)) return false;
    // La trame historique omet variant_ids sur les blocs de rotations.
    if (!(block.kind === "WORKSHOPS" && block.variant_ids == null) && !stringList(block.variant_ids)) return false;
    if (block.ateliers !== undefined && (!Array.isArray(block.ateliers) ||
        !block.ateliers.every(atelierValide))) return false;
    if (block.rounds == null) return true;
    return Array.isArray(block.rounds) && block.rounds.every(round => round && optionalText(round.coach) &&
      typeof round.work_min === "number" && typeof round.transition_min === "number" &&
      Array.isArray(round.assignments) && round.assignments.every(slot => slot &&
        typeof slot.station_id === "string" && typeof slot.group_id === "string" && optionalText(slot.variant_id) &&
        (slot.atelier === undefined || (slot.variant_id === null && atelierValide(slot.atelier)))));
  });
}

function readEntry(key: string): SavedDraft | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return value && isPlan(value.plan) && typeof value.saved_at === "string" ? value : null;
  } catch {
    return null;
  }
}

function keysFor(login: string | null): string[] {
  const keys: string[] = [];
  const storage = window.localStorage;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix(login))) keys.push(key);
  }
  return keys;
}

export function listDrafts(login: string | null): SavedDraft[] {
  try {
    return keysFor(login).map(readEntry).filter((d): d is SavedDraft => d !== null)
      .sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  } catch {
    return [];
  }
}

export function loadDraft(login: string | null, id?: string): SavedDraft | null {
  return id === undefined ? listDrafts(login)[0] ?? null : readEntry(prefix(login) + encodeURIComponent(id));
}

export function saveDraft(plan: SessionPlan, login: string | null): string | null {
  try {
    const value: SavedDraft = { saved_at: new Date().toISOString(), plan };
    window.localStorage.setItem(prefix(login) + encodeURIComponent(plan.id), JSON.stringify(value));
    return value.saved_at;
  } catch {
    return null;
  }
}

// Les entrées v1 ne portent aucune appartenance. Seule une copie identique
// obtenue depuis le compte authentifié permet d'en reconnaître le propriétaire.
export function recoverLegacyDraft(verified: SessionPlan, login: string): void {
  const legacy = readEntry(LEGACY_KEY);
  if (!legacy || JSON.stringify(legacy.plan) !== JSON.stringify(verified)) return;
  if (saveDraft(verified, login)) {
    try { window.localStorage.removeItem(LEGACY_KEY); } catch { /* stockage indisponible */ }
  }
}

export function clearDraft(login: string | null, id?: string): void {
  try {
    const keys = id === undefined ? keysFor(login) : [prefix(login) + encodeURIComponent(id)];
    for (const key of keys) window.localStorage.removeItem(key);
  } catch { /* stockage indisponible */ }
}

export function clearAccountDrafts(login: string): void {
  clearDraft(login);
}

export function newSession(template: SessionPlan): SessionPlan {
  const plan = structuredClone(template);
  // getRandomValues est aussi disponible lorsque le club sert l'application sur son LAN en HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  plan.id = "seance-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return plan;
}

export function duplicateSession(source: SessionPlan, sourcePropositionId?: number): SessionPlan {
  const plan = newSession(source);
  plan.title = "Copie de " + source.title;
  if (sourcePropositionId !== undefined) plan.source_proposition_id = sourcePropositionId;
  return plan;
}


// Le passage invité → compte est volontaire et porte sur la seule séance ouverte.
const GUEST_TRANSFER = "rtrl-guest-transfer";

export function prepareGuestTransfer(plan: SessionPlan): boolean {
  if (!saveDraft(plan, null)) return false;
  try {
    window.sessionStorage.setItem(GUEST_TRANSFER, plan.id);
    return true;
  } catch {
    return false;
  }
}

export function takeGuestTransfer(login: string): SessionPlan | null {
  try {
    const id = window.sessionStorage.getItem(GUEST_TRANSFER);
    if (!id) return null;
    window.sessionStorage.removeItem(GUEST_TRANSFER);
    const saved = loadDraft(null, id);
    if (!saved) return null;
    const plan = newSession(saved.plan);
    if (!saveDraft(plan, login)) return null;
    clearDraft(null, id);
    return plan;
  } catch {
    return null;
  }
}

export function parseImport(text: string): SessionPlan | null {
  try {
    const p: unknown = JSON.parse(text);
    return isPlan(p) ? p : null;
  } catch {
    return null;
  }
}
