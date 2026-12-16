// Contrats de la vue de lecture v1 (exports/APPLICATION.json) — miroir de
// webapp.py. Les formes proviennent des structures vérifiées le 2026-11-18.

export type QualityState =
  | "DOCUMENTED_CORE"
  | "PROPOSED_OBJECTIVE"
  | "REPORTED_OBSERVATION"
  | "INCOMPLETE";

export type DurationStatus =
  | "PLANNING_PROPOSAL"
  | "EXISTING_DURATION"
  | "KNOWN_ROUND_DURATION"
  | "INSUFFICIENT_DESCRIPTION";

export type FieldState =
  | "PRESENT"
  | "NOT_STATED"
  | "NOT_EXTRACTED"
  | "CONFLICTING"
  | "BLOCKED";

export interface Tag {
  id: string;
  label: string;
  dimension: "skill" | "format";
}

export interface Family {
  id: string;
  title: string;
  origin: string;
}

export interface CanonicalGameGroup {
  id: string;
  members: string[];
  origin: string;
  status: string;
  note: string;
}

export interface VideoCandidate {
  url: string;
  review_status: string | null;
}

export interface LocalCapture {
  archive: string | null;
  available: boolean;
  redistribute_pdf: boolean;
}

export interface Media {
  video: VideoCandidate | null;
  local_capture: LocalCapture | null;
}

export interface Card {
  id: string;
  title: string;
  original_title: string | null;
  summary: string | null;
  state: QualityState;
  default_visible: boolean;
  tag_ids: string[];
  session_uses: string[];
  planning_min_seconds: number | null;
  planning_max_seconds: number | null;
  duration_status: DurationStatus | null;
  media: Media;
  video_link?: {
    url: string;
    title: string | null;
    is_variant: boolean;
    variant_note: string | null;
    origin: string;
  } | null;
}

export interface FieldEntry {
  origin: string | null;
  state: FieldState;
  value: string | number | string[] | null;
  provenance: Record<string, unknown> | null;
}

export interface DurationProfile {
  label: string;
  intro_seconds: number;
  round_seconds: number;
  rounds_min: number;
  rounds_max: number;
  between_seconds: number;
  outro_seconds: number;
  extension: string;
}

export interface PlanningDuration {
  variant_id: string;
  origin: string;
  status: DurationStatus;
  basis: string | null;
  profile: DurationProfile | null;
  min_seconds: number | null;
  max_seconds: number | null;
  includes_briefing: boolean;
  includes_group_transition: boolean;
}

export interface SourceEntry {
  access: string | null;
  checked_on: string | null;
  format: string | null;
  id: string;
  language: string | null;
  publisher: string | null;
  qualification_note: string | null;
  resource_type: string | null;
  title: string;
  url: string;
}

export interface PreparationQuestion {
  field: string;
  state: FieldState;
  question: string;
}

export interface WarmupUsage {
  variant_id: string;
  uses: string[];
  usage_origin: string;
  source_id: string | null;
  locator: string | null;
  stage: string | null;
  stage_origin: string | null;
  note: string | null;
}

export interface MissingReview {
  variant_id: string;
  checked_on: string | null;
  basis: string | null;
  conclusion: string | null;
}

export interface QualityDetail {
  state: QualityState;
  missing_core: string[];
  missing_fields: string[];
  core_origins: Record<string, string>;
  coach_validated: boolean;
  u8_suitability: string;
  contact_level: string;
  default_visible: boolean;
}

// Fiche complète : carte + rubriques (route /api/fiches/<id>).
export interface Fiche extends Card {
  theme: string | null;
  fields: Record<string, FieldEntry>;
  documentary_fields: Record<string, FieldEntry>;
  u8_adaptation: string | null;
  u8_proposed_settings: string | Record<string, unknown> | null;
  participants_scope: string | null;
  age_source: string | null;
  source: SourceEntry | null;
  locator: string | null;
  references: Array<{
    source_id: string;
    source: SourceEntry;
    locator: string | null;
    summary: string | null;
  }> | null;
  observation: string | Record<string, unknown> | null;
  coach_cues: string | string[] | Record<string, unknown> | null;
  source_conflicts: Array<{ field: string; note: string }> | null;
  bout_seconds: number | null;
  preparation_questions: PreparationQuestion[];
  planning_duration: PlanningDuration | null;
  tagging: Record<string, unknown> | null;
  missing_review: MissingReview | null;
  duplicate_review: Array<{
    left_id: string;
    right_id: string;
    decision: string;
    reason: string;
    origin: string;
  }> | null;
  warmup_usage: WarmupUsage | null;
  quality: QualityDetail;
}

export interface Summary {
  records: number;
  families: number;
  readiness: Record<string, number>;
  unique_exercises: number | null;
}

export interface Policy {
  collection: string;
  unknown_values: string;
  automatic_merge: boolean;
  note: string;
}

export interface WarmupCollection {
  version: string;
  records: unknown;
  guidance_source_id: string;
  guidance: string;
  screening_notes: string;
}

export interface CatalogueView {
  schema_version: string | null;
  field_names: Record<string, string> | null;
  families: Family[];
  canonical_game_groups: CanonicalGameGroup[];
  summary: Summary;
  policy: Policy;
  tag_taxonomy: { version: string; policy: unknown; tags: Tag[] };
  warmup_collection: WarmupCollection;
  cards: Card[];
}

// ---------------------------------------------------------------------------
// Lot 3 — brouillon de séance (data/session-draft.example.json, webapp.py).
// Miroir du contrat de session_plan.py.
// ---------------------------------------------------------------------------

export type BlockKind = "OPPOSITION" | "WORKSHOPS" | "JEU" | "WARMUP" | "PAUSE";

export interface SessionGroup {
  id: string;
  players: number;
  /** Nom libre affiché (lot « peaufinage » 2026-11-25) : défaut = la lettre
   * (`id`). Les validateurs (Python/TS) ignorent ce champ — l'`id` reste la
   * clé interne et l'identifiant des affectations de rotation. */
  name?: string;
  /** Noms (prénom + nom) copiés de l'équipe attachée, lot L3 — snapshot,
   * jamais de référence vivante. Absent sur les séances sans noms ; les
   * validateurs (Python/TS) ignorent ce champ, seuls `players` comptent. */
  joueurs?: string[];
}

/** Une copie autonome dans la séance, sans identifiant de bibliothèque. */
export interface AtelierPerso {
  titre: string;
  objectif?: string;
  organisation?: string;
  deroulement?: string;
  consignes?: string;
  materiel?: string;
}

export interface SessionSlot {
  atelier?: AtelierPerso;
  group_id: string;
  station_id: string;
  variant_id: string | null;
  /** v2 U8 : coach de cette affectation de station, pour ce tour (facultatif).
   * Absent des snapshots antérieurs — le coach de tour (`SessionRound.coach`)
   * et le coach de bloc restent à leur portée d'origine. */
  coach?: string | null;
  /** v2 U8 : titre affiché de l'atelier quand ce n'est pas une fiche du
   * catalogue (variante du club, ex. « 1+1 contre 1 — soutien au poteau »).
   * Facultatif ; absent des séances antérieures. */
  titre?: string | null;
  /** v2 U8 : provenance du titre (ex. « variante du club »). Facultatif. */
  provenance?: string | null;
  /** v2 U8 : réglages / description de la variante du club, conservés dans la
   * séance. Facultatif. */
  reglages?: string | null;
}

export interface SessionRound {
  coach?: string | null;
  work_min: number;
  transition_min: number;
  assignments: SessionSlot[];
}

/** v2 U8 : relais d'encadrement sur un terrain d'opposition — un coach pour
 * une durée (`min`). La somme des relais d'un terrain = duration_min du bloc. */
export interface OppositionRelay {
  coach: string | null;
  min: number;
}

/** v2 U8 : terrain d'opposition — un groupe existant et ses relais successifs
 * de coachs (« Ajouter un relais »). Plusieurs terrains se jouent en parallèle
 * (« Ajouter un terrain en parallèle »). */
export interface OppositionTerrain {
  group_id: string;
  relays: OppositionRelay[];
}

export interface SessionBlock {
  /** Copie des groupes de présents propre à cette phase. Absente = groupes principaux. */
  groups?: SessionGroup[];
  kind: BlockKind;
  label: string;
  duration_min: number | null;
  variant_ids: string[];
  rounds?: SessionRound[];
  /** Activités libres des blocs sans rotation. */
  ateliers?: AtelierPerso[];
  // v1.1 (2026-11-24) : coach en charge de ce bloc/atelier — nom libre ou
  // login, optionnel (absent dans les snapshots antérieurs).
  coach?: string | null;
  /** v2 U8 : consigne libre du bloc (surtout opposition), facultative. */
  consigne?: string | null;
  /** v2 U8 : terrains + relais de coachs d'un bloc d'opposition. Absent des
   * snapshots antérieurs et des oppositions sans structure de groupes. */
  terrains?: OppositionTerrain[];
}

// Groupe nommé librement d'une équipe (lot peaufinage C, 2026-11-25) : le
// nom est libre (2 à 80 caractères), les joueurs sont des « prénom + nom »
// déjà créés dans l'effectif de l'équipe (le serveur impose l'inclusion et
// l'unicité : un joueur au plus dans un groupe).
export interface GroupeEquipe {
  nom: string;
  joueurs: string[];
}

// Équipe d'effectif enregistrée au compte (tranché 2026-11-22) : nom seul
// champ obligatoire ; club, catégorie, effectif, coachs et joueurs
// facultatifs — les tailles varient d'un club à l'autre.
export interface Equipe {
  id: string;
  nom: string;
  club: string | null;
  categorie: string | null;
  effectif: number | null;
  coachs: string[];
  /** Joueurs de l'équipe (prénom + nom, RGPD v1.1), lot L3 — listés dans
   * l'ordre saisi, dédoublonnés par le serveur. */
  joueurs: string[];
  /** Groupes nommés librement composés des joueurs de l'effectif, lot
   * peaufinage C — vides par défaut, persistance par équipe. */
  groupes: GroupeEquipe[];
  saved_at: string;
}

export interface SessionPlan {
  source_proposition_id?: number;
  schema_version?: number;
  id: string;
  title: string;
  status?: string;
  origin?: string;
  duration_min: number | null;
  creneau_min: number;
  players: number;
  coaches?: number;
  // Tranché 2026-11-22 : coachs présents (liste « coachs disponibles ») —
  // v1.1 (2026-11-24) : login OU nom libre des coachs sans compte ;
  // `coaches` reste le compte affiché et validé.
  coach_logins?: string[];
  // v1.1 (2026-11-24) : nom du coach principal de la séance (optionnel).
  coach_principal?: string | null;
  // Snapshot de l'équipe d'effectif choisie (D1 : la séance conserve son
  // propre instantané, indépendamment des éditions ultérieures de l'équipe).
  team?: {
    id: string;
    nom: string;
    club: string | null;
    categorie: string | null;
    effectif: number | null;
  } | null;
  groups: SessionGroup[];
  /** Appel du jour : noms des joueurs absents ; absent de la liste = présent. */
  absents?: string[];
  objective?: string | null;
  blocks: SessionBlock[];
  pending_decisions?: string[];
  note?: string | null;
  /** v2 U8 : rubrique facultative « Avant la séance » (ex. « Vagues de passes »),
   * affichée en tête de la vue terrain, HORS minutage (ce n'est pas un bloc :
   * elle n'entre ni dans duration_min ni dans opposition_min). */
  accueil?: string | null;
}

export interface MinutageDerivee {
  creneau_min: number;
  planifie_min: number;
  marge_min: number;
  opposition_min: number;
  partiel: boolean;
}

export interface SeanceCheck {
  valide: boolean;
  erreurs: string[];
  avertissements: string[];
  minutage: MinutageDerivee;
}

// Conseils coach (tranché 2026-11-22) : un enregistrement par exercice,
// servi par GET /api/conseils depuis data/coach-cues.json (lu à chaque
// requête — ajouter du contenu ne demande ni code ni redémarrage).
export interface ConseilCoach {
  variant_id: string;
  origin: string;
  reviewed_on?: string | null;
  basis_fields?: string[];
  success_indicator?: string | null;
  coach_observation?: string | null;
}

export interface ConseilsPayload {
  version: number;
  scope: string;
  records: ConseilCoach[];
}
