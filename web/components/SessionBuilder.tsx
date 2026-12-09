import Sheet from "./Sheet";
import ExerciseMedia from "./ExerciseMedia";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, InputHTMLAttributes } from "react";
import type {
  Card,
  CatalogueView,
  Equipe,
  GroupeEquipe,
  SeanceCheck,
  SessionBlock,
  SessionPlan,
} from "../lib/types";
import ProposalPdf from "./ProposalPdf";
import { fetchTrameU8, validerSeance } from "../lib/api";
import { duplicateSession, loadDraft, newSession, parseImport, prepareGuestTransfer, recoverLegacyDraft, saveDraft } from "../lib/draft";
import {
  chargerBrouillon,
  chargerProposition,
  creerProposition,
  listerBrouillons,
  listerCoachs,
  listerEquipes,
  listerPropositions,
  sauvegarderBrouillon,
  supprimerBrouillon,
  supprimerProposition,
} from "../lib/auth";
import type {
  BrouillonRef,
  CoachRef,
  Moi,
  Proposition,
  PropositionRef,
} from "../lib/auth";
import {
  basculerPresences,
  joueursCoches,
  repartirEffectif,
  redistribuerPresences,
  roundRobinJoueurs,
} from "../lib/equipes";
import type { PrefillPayload } from "../lib/prefill";
import { selectCards } from "../lib/filter";
import { BADGE_LABELS, cardDurationLabel } from "../lib/format";
import { etatParIdDe, KIND_LABELS, validerLocale } from "../lib/session";

import { assignExercise, nextRotation } from "../lib/session-edit";
import type { ExerciseTarget as PickerTarget } from "../lib/session-edit";

const BADGE_CLASS: Record<string, string> = {
  INCOMPLETE: "badge-red",
  PROPOSED_OBJECTIVE: "badge-amber",
  REPORTED_OBSERVATION: "badge-slate",
};

function clonePlan(plan: SessionPlan): SessionPlan {
  return structuredClone(plan);
}

// Horodatage lisible d'une sauvegarde (ISO → « 19/11/2026, 14:03 »).
function savedLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("fr-FR", { hour12: false });
}

// Le premier toucher ou la tabulation sélectionne les minutes à remplacer.
// Un second toucher dans le champ conserve le placement manuel du curseur.
function MinutesInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const firstPress = useRef(false);
  return <input {...props}
    onPointerDown={e => { firstPress.current = document.activeElement !== e.currentTarget; }}
    onFocus={e => e.currentTarget.select()}
    onClick={e => {
      if (firstPress.current) e.currentTarget.select();
      firstPress.current = false;
    }}
  />;
}

function CoachSelect({ label, value, coaches, onChange }: {
  label: string;
  value?: string | null;
  coaches: CoachRef[];
  onChange: (name: string | null) => void;
}) {
  return (
    <label className="seance-block-coach field">
      <span className="field-label">{label}</span>
      <select className="select-input" aria-label={label} value={value ?? ""}
        onChange={e => onChange(e.target.value || null)}>
        <option value="">— non attribué —</option>
        {value && !coaches.some(c => c.nom === value) && <option value={value}>{value}</option>}
        {coaches.map(c => <option key={(c.login ? "c:" : "n:") + c.nom} value={c.nom}>
          {c.nom}{c.club ? ` (${c.club})` : ""}
        </option>)}
      </select>
    </label>
  );
}

export default function SessionBuilder({
  view,
  moi,
  prefill,
  initialDraft,
  initialFromAccount = false,
  fresh = false,
  chosenExercise,
  onConsumeExercise,
  onBrowseExercises,
  onTerrain,
  onPlanChange,
}: {
  initialDraft?: SessionPlan | null;
  initialFromAccount?: boolean;
  fresh?: boolean;
  chosenExercise?: Card | null;
  onConsumeExercise?: () => void;
  onBrowseExercises?: (onChoose: (card: Card) => void) => void;
  onTerrain?: (plan: SessionPlan) => void;
  onPlanChange?: (plan: SessionPlan) => void;
  view: CatalogueView | null;
  moi: Moi | null;
  // Lot L4 : snapshot écrit par la page « club » — appliqué à la première
  // ouverture, sur la copie de la trame (la trame vierge reste le retour).
  prefill?: PrefillPayload | null;
}) {
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [serverCheck, setServerCheck] = useState<SeanceCheck | null>(null);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Lot 4 — persistance client (localStorage) : la trame de départ est
  // conservée pour pouvoir y repartir ; un brouillon existant est proposé
  // dans un bandeau avant de continuer (jamais de perte silencieuse).
  const [template, setTemplate] = useState<SessionPlan | null>(null);
  const login = moi?.login ?? null;
  const [saveError, setSaveError] = useState(false);
  const [savedAccountPlan, setSavedAccountPlan] = useState<SessionPlan | null>(null);
  const [assignmentScope, setAssignmentScope] = useState<"station" | "round">("station");
  const [destination, setDestination] = useState("");
  const [linkedCard, setLinkedCard] = useState<Card | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const onPlanChangeRef = useRef(onPlanChange);
  onPlanChangeRef.current = onPlanChange;
  useEffect(() => {
    if (plan) onPlanChangeRef.current?.(plan);
  }, [plan]);
  useEffect(() => {
    if (chosenExercise) {
      setLinkedCard(chosenExercise);
      setDestination("");
      onConsumeExercise?.();
    }
  }, [chosenExercise, onConsumeExercise]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Lot 5 — persistance par compte (si connecté) : les listes de brouillons
  // et de propositions sont légères (sans plan, comme l'API) ; le résultat
  // de la dernière proposition est affiché en place (D1 : snapshot immuable,
  // validité figée au moment de l'enregistrement).
  const [brouillons, setBrouillons] = useState<BrouillonRef[]>([]);
  const [propositions, setPropositions] = useState<PropositionRef[]>([]);
  const [compteBusy, setCompteBusy] = useState(false);
  const [compteMsg, setCompteMsg] = useState<string | null>(null);
  const [propResult, setPropResult] = useState<Proposition | null>(null);

  // Équipes d'effectif + « coachs disponibles » (tranché 2026-11-22) : les
  // listes sont celles du compte connecté ; la séance conserve son propre
  // snapshot d'équipe (D1), et les coachs cochés alimentent `coaches`
  // (compte) + `coach_logins` (identifiants présents).
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [coachRefs, setCoachRefs] = useState<CoachRef[]>([]);
  const [coachMsg, setCoachMsg] = useState<string | null>(null);

  // Présences à l’attachement (lot P5, workflows 2026-11-26) : la liste
  // complète des joueurs de l’équipe attachée (null = rien à afficher),
  // les cases par joueur (map vide = tous présents), et — quand le
  // préremplissage est en mode « groupes nommés » — la source de
  // répartition, pour qu’un joueur récoché revienne dans SON groupe.
  const [joueursEquipe, setJoueursEquipe] = useState<string[] | null>(null);
  const [presences, setPresences] = useState<Record<string, boolean>>({});
  const [groupesSource, setGroupesSource] = useState<GroupeEquipe[] | null>(
    null
  );

  const saveOnDevice = (p: SessionPlan) => {
    const at = saveDraft(p, login);
    setSavedAt(at);
    setSaveError(at === null);
  };

  useEffect(() => {
    let live = true;
    const saved = fresh || prefill || initialDraft ? null : loadDraft(login);
    if (initialDraft) {
      setPlan(clonePlan(initialDraft));
      if (initialFromAccount) setSavedAccountPlan(initialDraft);
      saveOnDevice(initialDraft);
    } else if (saved) {
      setPlan(saved.plan);
      setSavedAt(saved.saved_at);
    }
    fetchTrameU8()
      .then((p) => {
        if (!live) return;
        // La trame vierge reste le point de retour ; le préremplissage (lot
        // L4) s'applique sur une copie, avec la même logique que attachEquipe.
        setTemplate(p);
        if (initialDraft || saved) return;
        p = newSession(p);
        if (prefill) {
          const base = clonePlan(p);
          base.team = prefill.team;
          const groupes = base.groups ?? [];
          const groupesEquipe = prefill.groupes ?? [];
          const noms = prefill.joueurs;
          if (groupesEquipe.length > 0) {
            // Cadrage 07 (Q2) : les groupes de la séance sont EXACTEMENT les
            // groupes nommés de l'équipe — un pour un (nom + joueurs), plus
            // de mappage positionnel sur la trame. La trame ne sert que de
            // réceptacle : chaque rotation d'ateliers finit avec un slot par
            // groupe ; les slots dont la lettre de groupe existe dans la
            // trame (A, B…) conservent station et atelier préremplis, les
            // autres obtiennent une station unique + un atelier prérempli.
            const groupesFinaux: {
              id: string;
              name: string;
              players: number;
              joueurs?: string[];
            }[] = [];
            for (const ge of groupesEquipe) {
              const gid = nextGroupId(groupesFinaux);
              const copie: {
                id: string;
                name: string;
                players: number;
                joueurs?: string[];
              } = { id: gid, name: ge.nom, players: ge.joueurs.length };
              if (ge.joueurs.length > 0) copie.joueurs = ge.joueurs;
              groupesFinaux.push(copie);
            }
            base.groups = groupesFinaux;
            for (const b of base.blocks ?? []) {
              if (b.kind !== "WORKSHOPS") continue;
              for (const r of b.rounds ?? []) {
                const ids = new Set(groupesFinaux.map((g) => g.id));
                r.assignments = r.assignments.filter((s) => ids.has(s.group_id));
                for (const g of groupesFinaux) {
                  if (r.assignments.some((s) => s.group_id === g.id)) continue;
                  const used = new Set(r.assignments.map((s) => s.station_id));
                  let k = r.assignments.length + 1;
                  let station = `station-${k}`;
                  while (used.has(station)) {
                    k += 1;
                    station = `station-${k}`;
                  }
                  r.assignments.push({
                    group_id: g.id,
                    station_id: station,
                    variant_id: null,
                  });
                }
              }
            }
          } else if (noms.length > 0) {
            const parGroupe = roundRobinJoueurs(noms, groupes.map((g) => g.id));
            base.groups = groupes.map((g) => {
              const r = parGroupe[g.id] ?? [];
              const copie = { ...g, players: r.length };
              if (r.length > 0) copie.joueurs = r;
              else copie.joueurs = undefined;
              return copie;
            });
          } else if (prefill.team.effectif !== null) {
            const parts = repartirEffectif(prefill.team.effectif, groupes.length);
            base.groups = groupes.map((g, i) => ({
              ...g,
              players: parts[i] ?? 0,
              joueurs: undefined,
            }));
          }
          // P5 — les cases de présence suivent la même liste de joueurs
          // qu’au préremplissage ; aucune absence par défaut.
          if (groupesEquipe.length > 0) {
            // Mode nommé : l’union ordonnée des joueurs des groupes — la
            // règle serveur (un joueur au plus dans un groupe) garantit
            // qu’il n’y a pas de doublons.
            setJoueursEquipe(groupesEquipe.flatMap((ge) => ge.joueurs));
            setGroupesSource(groupesEquipe);
          } else if (noms.length > 0) {
            setJoueursEquipe(noms);
            setGroupesSource(null);
          } else {
            setJoueursEquipe(null);
            setGroupesSource(null);
          }
          setPresences({});
          base.players = (base.groups ?? []).reduce((a, x) => a + x.players, 0);
          if (prefill.coach_par_defaut) {
            base.coach_logins = [prefill.coach_par_defaut];
            base.coaches = 1;
            base.coach_principal = prefill.coach_par_defaut;
          }
          setPlan(base);
          saveOnDevice(base);
        } else {
          setPlan(p);
          saveOnDevice(p);
        }
      })
      .catch((e: Error) => live && setLoadError(e.message));
    return () => {
      live = false;
    };
    // `prefill` est stable : posé par la page « club » avant l'ouverture
    // (consommation unique) — l'effet ne doit se jouer qu'à la première
    // ouverture du constructeur.
  }, []);

  // Lot 5 : listes du compte au montage (référencées par l'identité « moi »,
  // jamais d'appel sans session). L'échec se signale dans la section, jamais
  // de silence.
  useEffect(() => {
    let live = true;
    if (!moi) return;
    listerBrouillons()
      .then((l) => live && setBrouillons(l))
      .catch((e: Error) => live && setCompteMsg(e.message));
    listerPropositions()
      .then((l) => live && setPropositions(l))
      .catch((e: Error) => live && setCompteMsg(e.message));
    return () => {
      live = false;
    };
  }, [moi]);

  // Équipes du compte + liste « coachs disponibles » (tous les comptes
  // enregistrés) au montage, si connecté. L'échec se signale dans la
  // section — jamais de silence.
  useEffect(() => {
    let live = true;
    if (!moi) return;
    listerEquipes()
      .then((l) => live && setEquipes(l))
      .catch((e: Error) => live && setCoachMsg(e.message));
    listerCoachs()
      .then((l) => live && setCoachRefs(l))
      .catch((e: Error) => live && setCoachMsg(e.message));
    return () => {
      live = false;
    };
  }, [moi]);

  const cards: Card[] = view?.cards ?? [];
  const etatParId = useMemo(() => etatParIdDe(cards), [cards]);
  const cardById = useMemo(() => {
    const m: Record<string, Card> = {};
    for (const c of cards) m[c.id] = c;
    return m;
  }, [cards]);

  // Miroir local, recalculé à chaque changement de plan (même ordre de
  // messages que le serveur) — c'est le feedback immédiat de l'édition.
  const localCheck = useMemo(
    () => (plan ? validerLocale(plan, etatParId) : null),
    [plan, etatParId]
  );

  const min = useMemo(() => (plan ? localCheck!.minutage : null), [plan, localCheck]);

  // Mutation du plan : copie profonde, application, resynchronisation de la
  // durée totale (somme des blocs) pour rester cohérent avec le validateur.
  // Le brouillon est sauvegardé à chaud (localStorage) après chaque mutation.
  const updatePlan = (fn: (draft: SessionPlan) => void) => {
    if (!plan) return;
    const draft = clonePlan(plan);
    fn(draft);
    draft.duration_min = (draft.blocks ?? []).reduce<number>(
      (acc, b) => (typeof b.duration_min === "number" ? acc + b.duration_min : acc),
      0
    );
    setPlan(draft);
    saveOnDevice(draft);
    setServerCheck(null);
    setServerTime(null);
  };

  const addBlock = (kind: SessionPlan["blocks"][number]["kind"]) => {
    updatePlan((draft) => {
      const block: SessionBlock = {
        kind,
        label: KIND_LABELS[kind] ?? kind,
        duration_min: 10,
        variant_ids: [],
      };
      if (kind === "WORKSHOPS") {
        block.rounds = [
          {
            work_min: 10,
            transition_min: 0,
            assignments: (draft.groups ?? []).map((g, i) => ({
              group_id: g.id,
              station_id: `station-${i + 1}`,
              variant_id: null,
            })),
          },
        ];
      }
      draft.blocks.push(block);
    });
  };

  const removeBlock = (bi: number) =>
    updatePlan((draft) => {
      draft.blocks.splice(bi, 1);
    });

  const addRound = (bi: number) =>
    updatePlan((draft) => {
      const b = draft.blocks[bi];
      const rounds = b.rounds ?? [];
      if (rounds.length === 0) return;
      const last = rounds[rounds.length - 1];
      b.rounds = [...rounds, nextRotation(last)];
      b.duration_min = b.rounds.reduce(
        (a, r) => a + r.work_min + r.transition_min,
        0
      );
    });

  const removeRound = (bi: number, ri: number) =>
    updatePlan((draft) => {
      const b = draft.blocks[bi];
      const rounds = b.rounds;
      if (!rounds || rounds.length <= 1) return;
      rounds.splice(ri, 1);
      b.duration_min = rounds.reduce((a, r) => a + r.work_min + r.transition_min, 0);
    });

  // Parcours 3 — oppositions : terrains et relais de coachs. Un terrain porte
  // un groupe existant et des relais successifs (coach + minutes). Les deux
  // gestes restent distincts : « + Relais » (encadrement) sur un terrain,
  // « + Ajouter un terrain en parallèle » (autre groupe, même moment) sur le bloc.
  const addTerrain = (bi: number) =>
    updatePlan((draft) => {
      const b = draft.blocks[bi];
      const terrains = b.terrains ?? [];
      const used = new Set(terrains.map((t) => t.group_id));
      const libre = (draft.groups ?? []).find((g) => !used.has(g.id));
      const gid = libre?.id ?? (draft.groups ?? [])[0]?.id ?? "";
      b.terrains = [...terrains, { group_id: gid, relays: [{ coach: null, min: b.duration_min ?? 0 }] }];
    });

  const removeTerrain = (bi: number, ti: number) =>
    updatePlan((draft) => {
      const b = draft.blocks[bi];
      if (!b.terrains) return;
      if (b.terrains.length <= 1) { b.terrains = []; return; }
      b.terrains.splice(ti, 1);
    });

  const addRelay = (bi: number, ti: number) =>
    updatePlan((draft) => {
      const t = draft.blocks[bi].terrains?.[ti];
      if (t) t.relays.push({ coach: null, min: 0 });
    });

  const removeRelay = (bi: number, ti: number, rli: number) =>
    updatePlan((draft) => {
      const t = draft.blocks[bi].terrains?.[ti];
      if (!t || t.relays.length <= 1) return;
      t.relays.splice(rli, 1);
    });

  // Lettre interne libre pour un nouveau groupe — le préremplissage «
  // groupes nommés » l'utilise : l'équipe choisie impose ses groupes à la
  // séance (cadrage 07 — plus de création de groupe à la main dans le
  // builder).
  const nextGroupId = (groups: { id: string }[]): string => {
    for (const letter of "ABCDEFGHIJKLMNOPQR") {
      if (!groups.some((g) => g.id === letter)) return letter;
    }
    let n = 27;
    while (groups.some((g) => g.id === "G" + n)) n += 1;
    return "G" + n;
  };

  // Équipe d'effectif : attachée à la séance comme snapshot (D1) — la séance
  // conserve son instantané ; les éditions ultérieures de l'équipe ne la
  // modifient pas.
  // Cadrage 07 (Q2) : l'équipe a des groupes nommés → les groupes de la
  // séance sont EXACTEMENT ces groupes (1:1, nom + joueurs) ; sinon
  // repli Lot L3 (v1.1) : le snapshot est réparti dans les groupes
  // EXISTANTS — nombre de groupes inchangé (chaque rotation a un slot
  // par groupe) ; joueurs nommés → round-robin, un nom par case ; sinon
  // l'effectif déclaré réparti numériquement ; équipe sans effectif →
  // groupes inchangés.
  // Lot P5 (workflows 2026-11-26) : les joueurs nommés alimentent en plus
  // la liste des cases de présence — par défaut tous cochés (aucune
  // absence) ; le mode de répartition reste plat (round-robin), le mode
  // nommé étant réservé au préremplissage « groupes ».
  const attachEquipe = (id: string) => {
    // Les cases suivent l’équipe choisie : liste complète des joueurs
    // nommés (ou null), aucune absence, mode plat.
    const eq = equipes.find((x) => x.id === id);
    setPresences({});
    if (id && eq && eq.groupes.length > 0) {
      // Cadrage 07 (Q2) : les groupes de la séance sont EXACTEMENT les
      // groupes nommés de l'équipe (1:1, nom + joueurs) — idem
      // préremplissage. La trame n'est plus mappée : un slot par groupe
      // dans chaque rotation d'ateliers (station unique, atelier
      // prérempli pour les nouveaux).
      const joueursGroupes = eq.groupes.flatMap((ge) => ge.joueurs);
      setJoueursEquipe(joueursGroupes.length > 0 ? joueursGroupes : null);
      setGroupesSource(eq.groupes);
      updatePlan((d) => {
        const groupesFinaux: {
          id: string;
          name: string;
          players: number;
          joueurs?: string[];
        }[] = [];
        for (const ge of eq.groupes) {
          const gid = nextGroupId(groupesFinaux);
          const copie: {
            id: string;
            name: string;
            players: number;
            joueurs?: string[];
          } = { id: gid, name: ge.nom, players: ge.joueurs.length };
          if (ge.joueurs.length > 0) copie.joueurs = ge.joueurs;
          groupesFinaux.push(copie);
        }
        d.team = {
          id: eq.id,
          nom: eq.nom,
          club: eq.club,
          categorie: eq.categorie,
          effectif: eq.effectif,
        };
        d.groups = groupesFinaux;
        for (const b of d.blocks ?? []) {
          if (b.kind !== "WORKSHOPS") continue;
          for (const r of b.rounds ?? []) {
            const ids = new Set(groupesFinaux.map((g) => g.id));
            r.assignments = r.assignments.filter((s) => ids.has(s.group_id));
            for (const g of groupesFinaux) {
              if (r.assignments.some((s) => s.group_id === g.id)) continue;
              const used = new Set(r.assignments.map((s) => s.station_id));
              let k = r.assignments.length + 1;
              let station = `station-${k}`;
              while (used.has(station)) {
                k += 1;
                station = `station-${k}`;
              }
              r.assignments.push({
                group_id: g.id,
                station_id: station,
                variant_id: null,
              });
            }
          }
        }
        d.players = (d.groups ?? []).reduce((a, x) => a + x.players, 0);
      });
      return;
    }
    const nomsEquipe = eq ? eq.joueurs ?? [] : [];
    setJoueursEquipe(nomsEquipe.length > 0 ? nomsEquipe : null);
    setGroupesSource(null);
    updatePlan((d) => {
      if (!id) {
        d.team = null;
        return;
      }
      if (!eq) return;
      d.team = {
        id: eq.id,
        nom: eq.nom,
        club: eq.club,
        categorie: eq.categorie,
        effectif: eq.effectif,
      };
      const groups = d.groups ?? [];
      const noms = eq.joueurs ?? [];
      if (noms.length > 0) {
        const parGroupe = roundRobinJoueurs(noms, groups.map((g) => g.id));
        d.groups = groups.map((g) => {
          const r = parGroupe[g.id] ?? [];
          const copie = { ...g, players: r.length };
          if (r.length > 0) copie.joueurs = r;
          else copie.joueurs = undefined;
          return copie;
        });
      } else if (eq.effectif !== null) {
        const parts = repartirEffectif(eq.effectif, groups.length);
        d.groups = groups.map((g, i) => ({
          ...g,
          players: parts[i] ?? 0,
          joueurs: undefined,
        }));
      }
      d.players = (d.groups ?? []).reduce((a, x) => a + x.players, 0);
    });
  };

  // P5 — bascule d’une case de présence : la répartition est recalculée
  // depuis la source — un joueur décoché n’est dans AUCUN groupe, un
  // joueur récoché revient dans le sien (son groupe nommé ou son slot
  // round-robin). L’effectif validé suit le compte des groupes.
  const basculerPresence = (nom: string) => {
    const suivant = basculerPresences(presences, nom);
    setPresences(suivant);
    updatePlan((d) => {
      if (!joueursEquipe) return;
      d.groups = redistribuerPresences(
        d.groups ?? [],
        joueursEquipe,
        suivant,
        groupesSource,
      );
      d.players = (d.groups ?? []).reduce((a, x) => a + x.players, 0);
    });
  };

  // Retirer un joueur nommé d'un groupe : le total du groupe suit les noms
  // (l'effectif est dérivé, jamais stocké à part). Le joueur n'est PAS
  // renvoyé dans l'équipe — la séance est une copie ; ré-attacher
  // rétablit la répartition.
  const retirerJoueur = (gid: string, nom: string) =>
    updatePlan((d) => {
      const grp = (d.groups ?? []).find((x) => x.id === gid);
      if (!grp) return;
      const rest = (grp.joueurs ?? []).filter((n) => n !== nom);
      if (rest.length === 0) {
        grp.players = 0;
        grp.joueurs = undefined;
      } else {
        grp.joueurs = rest;
        grp.players = rest.length;
      }
      d.players = (d.groups ?? []).reduce((a, x) => a + x.players, 0);
    });

  // « Utiliser les M déclarés » (bannière de divergence) : effacer les
  // noms et répartir numériquement l'effectif déclaré sur les groupes.
  const appliquerEffectifDeclare = () =>
    updatePlan((d) => {
      const m = d.team?.effectif;
      if (m === null || m === undefined) return;
      const groups = d.groups ?? [];
      const parts = repartirEffectif(m, groups.length);
      d.groups = groups.map((g, i) => ({
        ...g,
        players: parts[i] ?? 0,
        joueurs: undefined,
      }));
      d.players = (d.groups ?? []).reduce((a, x) => a + x.players, 0);
    });

  // « Coachs disponibles » : le compte d'« Éducateurs » est dérivé des
  // identifiants cochés — la consigne de validation compte les coachs, la
  // trace conserve les identifiants (login ou nom libre, v1.1).
  const toggleCoach = (identifiant: string) =>
    updatePlan((d) => {
      const cur = new Set(d.coach_logins ?? []);
      if (cur.has(identifiant)) cur.delete(identifiant);
      else cur.add(identifiant);
      d.coach_logins = [...cur];
      d.coaches = d.coach_logins.length;
    });

  const groupLabel = (gid: string) => {
    const g = (plan?.groups ?? []).find((x) => x.id === gid);
    // Nom libre (lot « peaufinage ») : le label affiché est `name` s'il y en
    // a un, sinon la lettre interne — l'`id` reste la clé, jamais l'affichage.
    return g ? `Groupe ${g.name ?? g.id}` : gid;
  };

  const runServerCheck = async () => {
    if (!plan || checking) return;
    setChecking(true);
    setServerError(null);
    try {
      const res = await validerSeance(plan);
      setServerCheck(res);
      setServerTime(new Date().toLocaleTimeString("fr-FR", { hour12: false }));
    } catch (e) {
      setServerError((e as Error).message);
      setServerCheck(null);
    } finally {
      setChecking(false);
    }
  };

  // Le résultat serveur est la référence : on signale tout écart avec le
  // miroir local (normalement nul — les deux sont le même contrat).
  const serverDiverges =
    serverCheck !== null &&
    localCheck !== null &&
    JSON.stringify({
      valide: serverCheck.valide,
      erreurs: serverCheck.erreurs,
      avertissements: serverCheck.avertissements,
    }) !==
      JSON.stringify({
        valide: localCheck.valide,
        erreurs: localCheck.erreurs,
        avertissements: localCheck.avertissements,
      });

  const pickForTarget = (id: string, target: PickerTarget, scope: "station" | "round") => {
    updatePlan(d => assignExercise(d.blocks[target.blockIndex], target, id, scope));
    setPicker(null);
    setPickerQuery("");
    setActionMsg("Atelier ajouté à la séance.");
  };

  const openPicker = (target: PickerTarget) => {
    setPicker(target);
    setAssignmentScope("station");
  };

  const pickerResults = picker
    ? selectCards(cards, { tags: view?.tag_taxonomy.tags, query: pickerQuery, includeIncomplete: true })
    : [];

  // --- Lot 4 : reprise / export / import / effacement du brouillon. ---

  // Applique un plan (reprise, import, trame) et remet à zéro les états
  // dépendants : résultat serveur, picker, erreur d'import.
  const applyPlan = (p: SessionPlan) => {
    setPlan(clonePlan(p));
    setSavedAccountPlan(null);
    setJoueursEquipe(null);
    setGroupesSource(null);
    setPresences({});
    setPropResult(null);
    setServerCheck(null);
    setServerTime(null);
    setServerError(null);
    setPicker(null);
    setPickerQuery("");
  };

  const openNewSession = () => {
    if (!template) return;
    const created = newSession(template);
    applyPlan(created);
    saveOnDevice(created);
    setImportError(null);
    setActionMsg("Nouvelle séance créée. Le brouillon précédent reste dans Mes séances.");
  };

  // Export : le plan brut (même contrat que le validateur) en fichier JSON.
  const exportDraft = () => {
    if (!plan) return;
    const blob = new Blob([JSON.stringify(plan, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    a.href = url;
    a.download = `seance-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const onImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permet de ré-importer le même fichier
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const p = parseImport(String(reader.result ?? ""));
      if (!p) {
        setImportError(
          "Fichier invalide : attendu un plan de séance JSON (export de cette application)."
        );
        return;
      }
      const imported = newSession(p);
      applyPlan(imported);
      saveOnDevice(imported);
      setImportError(null);
    };
    reader.onerror = () => setImportError("Lecture du fichier impossible.");
    reader.readAsText(file);
  };

  // --- Lot 5 : enregistrements sur le compte (si connecté). ---

  // Upsert par identifiant de séance : le même plan remplace son brouillon,
  // sans doublon dans la liste (le serveur est la référence).
  const saveToAccount = async () => {
    if (!plan || !moi || compteBusy) return;
    setCompteBusy(true);
    setCompteMsg(null);
    setPropResult(null);
    try {
      const ref = await sauvegarderBrouillon(plan.id, plan.title, plan);
      setSavedAccountPlan(plan);
      setBrouillons((prev) =>
        [...prev.filter((b) => b.id !== ref.id), ref].sort((a, b) =>
          b.saved_at.localeCompare(a.saved_at)
        )
      );
      setCompteMsg(
        `Séance « ${plan.title} » sauvegardée sur votre compte le ${savedLabel(ref.saved_at)}.`
      );
    } catch (e) {
      setCompteMsg(
        e instanceof Error ? e.message : "Sauvegarde sur le compte impossible."
      );
    } finally {
      setCompteBusy(false);
    }
  };

  // Reprise : le plan complet du brouillon est réappliqué dans le
  // constructeur (mêmes états remis à zéro que tout autre applyPlan).
  const reprendreBrouillon = async (id: string) => {
    if (!moi || compteBusy) return;
    setCompteBusy(true);
    setCompteMsg(null);
    setPropResult(null);
    try {
      const b = await chargerBrouillon(id);
      applyPlan(b.plan);
      recoverLegacyDraft(b.plan, moi.login);
      saveOnDevice(b.plan);
      setSavedAccountPlan(b.plan);
      setCompteMsg(`Brouillon « ${b.titre} » repris dans le constructeur.`);
    } catch (e) {
      setCompteMsg(
        e instanceof Error ? e.message : "Reprise du brouillon impossible."
      );
    } finally {
      setCompteBusy(false);
    }
  };

  const supprimerDuCompte = async (id: string) => {
    if (!moi || compteBusy) return;
    setCompteBusy(true);
    setCompteMsg(null);
    try {
      await supprimerBrouillon(id);
      setBrouillons((prev) => prev.filter((b) => b.id !== id));
      setCompteMsg("Brouillon supprimé du compte.");
    } catch (e) {
      setCompteMsg(e instanceof Error ? e.message : "Suppression impossible.");
    } finally {
      setCompteBusy(false);
    }
  };

  // D1 : la proposition est un snapshot immuable — la validité, les erreurs
  // et la minutage sont figés au moment de l'enregistrement serveur.
  const enregistrerProposition = async () => {
    if (!plan || !moi || compteBusy) return;
    setCompteBusy(true);
    setCompteMsg(null);
    try {
      const p = await creerProposition(plan.title, plan);
      setPropResult(p);
      setPropositions((prev) =>
        [...prev.filter((x) => x.id !== p.id), p].sort((a, b) => b.id - a.id)
      );
    } catch (e) {
      setCompteMsg(
        e instanceof Error
          ? e.message
          : "Enregistrement de la proposition impossible."
      );
    } finally {
      setCompteBusy(false);
    }
  };

  if (loadError && !plan) {
    return (
      <div className="empty">
        <h2>Trame de référence indisponible</h2>
        <p>{loadError}</p>
      </div>
    );
  }
  if (!plan || !localCheck || !min) {
    return (
      <>
        <div className="skeleton skeleton-line" style={{ width: "50%" }} />
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </>
    );
  }

  const targets: { label: string; target: PickerTarget; scope: "round" | "station" }[] = [];
  if (linkedCard) {
    for (const [blockIndex, block] of plan.blocks.entries()) {
      if (block.kind === "OPPOSITION") continue;
      if (block.kind !== "WORKSHOPS") {
        targets.push({label: block.label, target: {kind: "block", blockIndex}, scope: "round"});
        continue;
      }
      const stations = new Set<string>();
      for (const [roundIndex, round] of (block.rounds ?? []).entries()) {
        for (const [slotIndex, slot] of round.assignments.entries()) {
          const target: PickerTarget = {kind: "slot", blockIndex, roundIndex, slotIndex};
          if (!stations.has(slot.station_id)) {
            stations.add(slot.station_id);
            targets.push({label: block.label + " · station " + slot.station_id + " · tous les tours", target, scope: "station"});
          }
          targets.push({label: block.label + " · station " + slot.station_id + " · tour " + (roundIndex + 1), target, scope: "round"});
        }
      }
    }
  }

  const incompleteTitles = (plan.blocks ?? []).flatMap(block => [
    ...(block.variant_ids ?? []),
    ...(block.rounds ?? []).flatMap(r => r.assignments.map(a => a.variant_id)),
  ]).filter((id): id is string => !!id && cardById[id]?.state === "INCOMPLETE")
    .map(id => cardById[id].title);

  return (
    <div className="seance">
      <header className="seance-heading">
        {plan.source_proposition_id != null && <p>Variante de la proposition n°{plan.source_proposition_id}</p>}
        <p role="status">{saveError ? "Sauvegarde sur cet appareil indisponible. Exportez la séance pour la conserver."
          : savedAt ? "Enregistrée sur cet appareil" : "Enregistrement sur cet appareil en attente"}
          {moi && (savedAccountPlan && JSON.stringify(savedAccountPlan) === JSON.stringify(plan)
            ? " · Enregistrée sur mon compte" : " · Version actuelle à enregistrer sur mon compte")}
        </p>
        {actionMsg && <p role="status">{actionMsg}</p>}
        {loadError && <p>Trame indisponible. Votre séance enregistrée reste accessible.</p>}
        <div className="session-actions">
          <button onClick={() => document.getElementById("effectif-seance")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Effectif et encadrement</button>
          {moi && <button disabled={compteBusy} onClick={() => void saveToAccount()}>Enregistrer sur mon compte</button>}
          {onTerrain && <button onClick={() => onTerrain(plan)}>Vue terrain</button>}
        </div>
      </header>
      <section className="seance-compact sig">
        <label className="field">
          <span className="field-label">Titre de la séance</span>
          <input
            className="text-input"
            type="text"
            value={plan.title}
            onChange={(e) => updatePlan((d) => void (d.title = e.target.value))}
          />
        </label>
        <label className="field">
          <span className="field-label">Objectif de la séance</span>
          <input className="text-input" value={plan.objective ?? ""}
            onChange={(e) => updatePlan(d => { d.objective = e.target.value; })} />
        </label>
        <label className="field">
          <span className="field-label">Créneau (min)</span>
          <MinutesInput
            className="num-input"
            type="number"
            inputMode="numeric"
            min={0}
            step={5}
            value={plan.creneau_min}
            onChange={(e) =>
              updatePlan((d) => {
                d.creneau_min = Number.isInteger(+e.target.value) ? +e.target.value : 0;
              })
            }
          />
        </label>
      </section>
      {linkedCard && (
        <section className="seance-block" aria-label="Ajouter la fiche à la séance">
          <h2>Ajouter « {linkedCard.title} »</h2>
          {targets.length === 0 && <p>Ajoutez un bloc d’ateliers ou de jeu pour y placer cette fiche.</p>}
          <label className="field">Bloc ou station
            <select className="select-input" value={destination} onChange={e => setDestination(e.target.value)}>
              <option value="">Choisir la destination…</option>
              {targets.map((entry, i) => <option key={i} value={i}>{entry.label}</option>)}
            </select>
          </label>
          <button className="apply-btn" disabled={destination === ""} onClick={() => {
            const entry = targets[Number(destination)];
            if (!entry) return;
            pickForTarget(linkedCard.id, entry.target, entry.scope);
            setLinkedCard(null);
          }}>Ajouter à ce bloc</button>
          <button className="reset-btn" onClick={() => setLinkedCard(null)}>Annuler</button>
        </section>
      )}
      <section className="seance-head">
        <h2>Effectif et encadrement</h2>
        <div className="field-row">
          {moi ? (
            <div className="field">
              <span className="field-label">Coachs disponibles</span>
              {coachRefs.length === 0 && (
                <p className="club-banner">
                  Aucun coach enregistré — les coachs se gèrent depuis la page
                  club : <a href="/club">ouvrir la page club</a>.
                </p>
              )}
              {coachRefs.length > 0 && (
                <div className="coach-list">
                  {coachRefs.map((c) => (
                    <label className="coach-row" key={(c.login ? "c:" : "n:") + c.nom}>
                      <input
                        type="checkbox"
                        aria-label={`Coach ${c.nom}`}
                        checked={(plan.coach_logins ?? []).includes(c.nom)}
                        onChange={() => toggleCoach(c.nom)}
                      />
                      <span className="coach-name">{c.nom}</span>
                      {c.club ? <span className="coach-club">{c.club}</span> : null}
                    </label>
                  ))}
                </div>
              )}
              {coachMsg ? <p className="form-error">{coachMsg}</p> : null}
              <label className="field" style={{ marginTop: 8 }}>
                <span className="field-label">Coach principal de la séance</span>
                <select
                  className="select-input"
                  aria-label="Coach principal de la séance"
                  value={plan.coach_principal ?? ""}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.coach_principal = e.target.value || null;
                    })
                  }
                >
                  <option value="">— non défini —</option>
                  {coachRefs.map((c) => (
                    <option key={(c.login ? "c:" : "n:") + c.nom} value={c.nom}>
                      {c.nom}
                      {c.club ? ` (${c.club})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <label className="field">
              <span className="field-label">Éducateurs</span>
              <input
                className="num-input"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={plan.coaches ?? 0}
                onChange={(e) =>
                  updatePlan((d) => {
                    d.coaches = Number.isInteger(+e.target.value) ? +e.target.value : 0;
                  })
                }
              />
            </label>
          )}
        </div>
        <div className="field-row groups-row" id="effectif-seance" role="group" aria-label="Effectifs par groupe">
          {(plan.groups ?? []).map((g) => (
            <div className="field group-cell" key={g.id}>
              <span className="field-label">Groupe {g.name ?? g.id} (joueurs)</span>
              <div className="group-cell-row">
                <input
                  className="num-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  aria-label={`Effectif du groupe ${g.name ?? g.id}`}
                  value={g.players}
                  disabled={(g.joueurs?.length ?? 0) > 0}
                  title={
                    (g.joueurs?.length ?? 0) > 0
                      ? "Effectif dérivé des joueurs nommés (lot L3)"
                      : undefined
                  }
                  onChange={(e) =>
                    updatePlan((d) => {
                      const grp = d.groups.find((x) => x.id === g.id);
                      if (!grp) return;
                      grp.players = Number.isInteger(+e.target.value) ? +e.target.value : 0;
                      d.players = d.groups.reduce((a, x) => a + x.players, 0);
                    })
                  }
                />
              </div>
              {(g.joueurs?.length ?? 0) > 0 && (
                <div className="group-joueurs">
                  {(g.joueurs ?? []).map((nom) => (
                    <span className="assigned-chip" key={nom}>
                      {nom}
                      <button
                        className="chip-x"
                        aria-label={`Retirer ${nom} du groupe ${g.name ?? g.id}`}
                        onClick={() => retirerJoueur(g.id, nom)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          <label className="field">
            <span className="field-label">Total</span>
            <span className="total-players" aria-live="polite">{plan.players}</span>
          </label>
        </div>
        {moi && (
          <div className="team-block">
            <span className="field-label">Équipe (effectif enregistré)</span>
            {equipes.length === 0 && (
              <p className="club-banner">
                Aucune équipe enregistrée — les équipes se gèrent depuis la
                page club : <a href="/club">ouvrir la page club</a>.
              </p>
            )}
            <div className="team-row">
              <select
                className="select-input"
                aria-label="Équipe d'effectif"
                value={plan.team?.id ?? ""}
                onChange={(e) => attachEquipe(e.target.value)}
              >
                <option value="">— Aucune équipe —</option>
                {equipes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nom}
                    {e.categorie ? ` (${e.categorie})` : ""}
                  </option>
                ))}
              </select>
            </div>
            {plan.team && (
              <p className="team-snapshot">
                {plan.team.nom}
                {plan.team.club ? ` — ${plan.team.club}` : ""}
                {plan.team.categorie ? ` — ${plan.team.categorie}` : ""}
                {plan.team.effectif !== null ? ` — ${plan.team.effectif} joueurs` : ""}
              </p>
            )}
            {(() => {
              // P5 — présence à l’attachement : une case par joueur de
              // l’équipe (cochée par défaut) ; seuls les joueurs cochés
              // sont répartis dans les groupes.
              if (!joueursEquipe || joueursEquipe.length === 0) return null;
              const presents = joueursCoches(joueursEquipe, presences);
              return (
                <div className="presence-block">
                  <span className="field-label" aria-live="polite">
                    Présences — {presents.length}/{joueursEquipe.length} présents
                  </span>
                  <div className="presence-list">
                    {joueursEquipe.map((nom) => (
                      <label className="presence-item" key={nom}>
                        <input
                          type="checkbox"
                          aria-label={`Présence de ${nom}`}
                          checked={presences[nom] !== false}
                          onChange={() => basculerPresence(nom)}
                        />
                        {nom}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}
            {(() => {
              // Divergence lot L3 : joueurs nommés ≠ effectif déclaré.
              // L'effectif validé reste le compte des groupes (plan.players) ;
              // la bannière signale l'écart et propose le ramener à l'effectif.
              const m = plan.team?.effectif ?? null;
              const n = (plan.groups ?? []).reduce(
                (a, g) => a + (g.joueurs?.length ?? 0),
                0
              );
              if (m === null || n === 0 || n === m) return null;
              return (
                <div className="divergence-banner" role="status">
                  <span>
                    {n} joueurs nommés pour {m} joueurs déclarés —
                    l'effectif validé compte {plan.players}.
                  </span>
                  <button
                    className="link-btn"
                    onClick={appliquerEffectifDeclare}
                  >
                    Utiliser les {m} déclarés
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </section>

      {/* Minutage dérivée — jamais stockée, recalculée à chaque frappe. */}
      <div className="seance-stats" aria-live="polite">
        <div className="stat-tile">
          <span className="stat-value">{min.creneau_min}</span>
          <span className="stat-label">Créneau (min)</span>
        </div>
        <div className="stat-tile">
          <span className="stat-value">
            {min.planifie_min}
            {min.partiel && <span className="stat-hint"> (partiel)</span>}
          </span>
          <span className="stat-label">Planifié (min)</span>
        </div>
        <div className={"stat-tile" + (min.marge_min < 0 ? " stat-neg" : "")}>
          <span className="stat-value">{min.marge_min}</span>
          <span className="stat-label">{min.marge_min < 0 ? "Dépassement (min)" : "Marge (min)"}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-value">{min.opposition_min}</span>
          <span className="stat-label">Opposition (min)</span>
        </div>
      </div>

      <section className="seance-accueil">
        <label className="field">
          <span className="field-label">Avant la séance (facultatif)</span>
          <textarea
            className="text-input"
            rows={2}
            value={plan.accueil ?? ""}
            placeholder="Ex. : Vagues de passes pendant l'installation des plots"
            onChange={(e) => updatePlan(d => { d.accueil = e.target.value; })}
          />
        </label>
      </section>

      <section className="seance-blocks">
        <h2>Blocs de la séance</h2>
        <ol className="timeline">
          {plan.blocks.map((b, bi) => (
            <li className="seance-block" key={bi}>
              <details>
                <summary>{bi + 1}. {b.label || KIND_LABELS[b.kind]} · {b.duration_min == null ? "Durée à préciser" : b.duration_min + " min"}</summary>
              <div className="check-actions">
                <button disabled={bi === 0} onClick={() => updatePlan(d => {
                  const [moved] = d.blocks.splice(bi, 1);
                  d.blocks.splice(bi - 1, 0, moved);
                })}>Monter</button>
                <button disabled={bi + 1 === plan.blocks.length} onClick={() => updatePlan(d => {
                  const [moved] = d.blocks.splice(bi, 1);
                  d.blocks.splice(bi + 1, 0, moved);
                })}>Descendre</button>
                <button onClick={() => updatePlan(d => {
                  d.blocks.splice(bi + 1, 0, structuredClone(d.blocks[bi]));
                })}>Dupliquer le bloc</button>
              </div>
              <div className="seance-block-head">
                <span className={"kind-badge kind-" + b.kind}>{KIND_LABELS[b.kind] ?? b.kind}</span>
                <input
                  className="block-label"
                  type="text"
                  aria-label="Libellé du bloc"
                  value={b.label}
                  onChange={(e) =>
                    updatePlan((d) => void (d.blocks[bi].label = e.target.value))
                  }
                />
                <button
                  className="block-delete"
                  aria-label={`Supprimer le bloc ${b.label}`}
                  onClick={() => {
                    if (window.confirm("Retirer ce bloc de la séance ?")) removeBlock(bi);
                  }}
                >
                  ×
                </button>
              </div>

              {(moi || b.coach) && (b.kind !== "WORKSHOPS" || b.coach) && (
                <CoachSelect label={`Coach en charge du bloc ${b.label}`} value={b.coach} coaches={coachRefs}
                  onChange={name => updatePlan(d => { d.blocks[bi].coach = name; })}/>
              )}

              {b.kind === "WORKSHOPS" ? (
                <div className="workshops">
                  {(b.rounds ?? []).map((r, ri) => (
                    <div className="rotation" key={ri}>
                      <div className="rotation-head">
                        <span className="rotation-title">Rotation {ri + 1}</span>
                        {(b.rounds ?? []).length > 1 && (
                          <button
                            className="block-delete"
                            aria-label={`Supprimer la rotation ${ri + 1}`}
                            onClick={() => removeRound(bi, ri)}
                          >
                            ×
                          </button>
                        )}
                      </div>
                      {(moi || r.coach) && (
                        <CoachSelect label={`Coach de la rotation ${ri + 1}`} value={r.coach} coaches={coachRefs}
                          onChange={name => updatePlan(d => { d.blocks[bi].rounds![ri].coach = name; })}/>
                      )}
                      <div className="field-row">
                        <label className="field">
                          <span className="field-label">Travail (min)</span>
                          <MinutesInput
                            className="num-input"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            value={r.work_min}
                            onChange={(e) =>
                              updatePlan((d) => {
                                const blk = d.blocks[bi];
                                const rnd = blk.rounds![ri];
                                const v = Number.isInteger(+e.target.value) ? +e.target.value : 0;
                                rnd.work_min = v;
                                blk.duration_min = blk.rounds!.reduce(
                                  (a, x) => a + x.work_min + x.transition_min,
                                  0
                                );
                              })
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Transition (min)</span>
                          <MinutesInput
                            className="num-input"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={r.transition_min}
                            onChange={(e) =>
                              updatePlan((d) => {
                                const blk = d.blocks[bi];
                                const rnd = blk.rounds![ri];
                                const v = Number.isInteger(+e.target.value) ? +e.target.value : 0;
                                rnd.transition_min = v;
                                blk.duration_min = blk.rounds!.reduce(
                                  (a, x) => a + x.work_min + x.transition_min,
                                  0
                                );
                              })
                            }
                          />
                        </label>
                      </div>
                      {r.assignments.map((s, si) => (
                        <div className="slot-row" key={si}>
                          <button
                            className="slot-pick"
                            onClick={() =>
                              openPicker({ kind: "slot", blockIndex: bi, roundIndex: ri, slotIndex: si })
                            }
                          >
                            <span className="slot-who">
                              {groupLabel(s.group_id)} → {s.station_id}
                            </span>
                            <span className="slot-exercise">
                              {s.variant_id
                                ? cardById[s.variant_id]?.title ?? s.variant_id
                                : s.titre
                                  ? s.titre
                                  : "Choisir un exercice…"}
                            </span>
                          </button>
                          {(moi || s.coach) && (
                            <CoachSelect
                              label={`Coach — ${groupLabel(s.group_id)}, station ${s.station_id}`}
                              value={s.coach}
                              coaches={coachRefs}
                              onChange={name => updatePlan(d => {
                                d.blocks[bi].rounds![ri].assignments[si].coach = name;
                              })}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                  <div className="rotation-foot">
                    <span className="stat-label">
                      Durée du bloc : {b.duration_min} min (somme des rotations)
                    </span>
                    <button className="add-round-btn" onClick={() => addRound(bi)}>
                      + Rotation
                    </button>
                  </div>
                </div>
              ) : (
                <div className="simple-block">
                  <label className="field">
                    <span className="field-label">Durée (min)</span>
                    <MinutesInput
                      className="num-input"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={b.duration_min ?? ""}
                      onChange={(e) =>
                        updatePlan((d) => {
                          // n4 : champ vide → durée non saisie (null, « total partiel »
                          // honnête) plutôt que 0 (bloc « 0 min » trompeur).
                          d.blocks[bi].duration_min =
                            e.target.value === ""
                              ? null
                              : Number.isInteger(+e.target.value)
                                ? +e.target.value
                                : 0;
                        })
                      }
                    />
                  </label>
                  {b.kind === "OPPOSITION" && (
                    <>
                      <label className="field">
                        <span className="field-label">Consigne de l'opposition (facultatif)</span>
                        <textarea className="text-input" rows={2} value={b.consigne ?? ""}
                          onChange={(e) => updatePlan(d => { d.blocks[bi].consigne = e.target.value; })} />
                      </label>
                      <div className="opposition-terrains">
                        <span className="field-label">Terrains et relais de coachs</span>
                        {(b.terrains ?? []).map((t, ti) => (
                          <div className="terrain-card" key={ti}>
                            <div className="field-row">
                              <label className="field">
                                <span className="field-label">Groupe du terrain {ti + 1}</span>
                                <select className="select-input" value={t.group_id}
                                  onChange={(e) => updatePlan(d => { d.blocks[bi].terrains![ti].group_id = e.target.value; })}>
                                  <option value="">— groupe —</option>
                                  {(plan.groups ?? []).map(g => <option key={g.id} value={g.id}>{groupLabel(g.id)}</option>)}
                                </select>
                              </label>
                              {(b.terrains ?? []).length > 1 && (
                                <button className="block-delete" aria-label={`Supprimer le terrain ${ti + 1}`}
                                  onClick={() => removeTerrain(bi, ti)}>×</button>
                              )}
                            </div>
                            {t.relays.map((r, rli) => (
                              <div className="relay-row" key={rli}>
                                <CoachSelect label={`Relais ${rli + 1} — coach`} value={r.coach} coaches={coachRefs}
                                  onChange={name => updatePlan(d => { d.blocks[bi].terrains![ti].relays[rli].coach = name; })} />
                                <label className="field">
                                  <span className="field-label">Minutes</span>
                                  <MinutesInput className="num-input" type="number" inputMode="numeric" min={0} step={1}
                                    value={r.min}
                                    onChange={(e) => updatePlan(d => { d.blocks[bi].terrains![ti].relays[rli].min = Number.isInteger(+e.target.value) ? +e.target.value : 0; })} />
                                </label>
                                {t.relays.length > 1 && (
                                  <button className="block-delete" aria-label={`Supprimer le relais ${rli + 1}`}
                                    onClick={() => removeRelay(bi, ti, rli)}>×</button>
                                )}
                              </div>
                            ))}
                            <button className="add-round-btn" onClick={() => addRelay(bi, ti)}>+ Relais</button>
                          </div>
                        ))}
                        <button className="add-round-btn" onClick={() => addTerrain(bi)}>
                          {(b.terrains ?? []).length === 0 ? "+ Ajouter un terrain" : "+ Ajouter un terrain en parallèle"}
                        </button>
                      </div>
                    </>
                  )}
                  {b.variant_ids.length > 0 && (
                    <div className="assigned-row">
                      {b.variant_ids.map((id, i) => (
                        <button
                          className="chip assigned-chip"
                          key={id + "-" + i}
                          title="Retirer de ce bloc"
                          onClick={() =>
                            updatePlan((d) => {
                              d.blocks[bi].variant_ids.splice(i, 1);
                            })
                          }
                        >
                          {cardById[id]?.title ?? id} <span className="chip-x">×</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {b.kind !== "OPPOSITION" && (
                    <button className="add-round-btn" onClick={() => openPicker({ kind: "block", blockIndex: bi })}>
                      + Exercice
                    </button>
                  )}
                </div>
              )}
              </details>
            </li>
          ))}
        </ol>

        <h3 className="add-block-title">Ajouter un bloc</h3>
        <div className="add-block-row">
          {(Object.keys(KIND_LABELS) as SessionPlan["blocks"][number]["kind"][]).map((k) => (
            <button key={k} className="add-block-btn" onClick={() => addBlock(k)}>
              + {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </section>

      <section className="seance-notes">
        <h2>À préparer avant le terrain</h2>
        {incompleteTitles.length > 0 && <p className="check-warn-text">
          Fiche à compléter avant utilisation : {[...new Set(incompleteTitles)].join(", ")}.
        </p>}
        <label className="field">Consignes et réglages pour cette séance
          <textarea className="text-input" value={plan.note ?? ""}
            onChange={e => updatePlan(d => { d.note = e.target.value; })} />
        </label>
          {plan.pending_decisions?.length ? (
            <ul>
              {plan.pending_decisions.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          ) : null}
      </section>

      <section className="seance-check">
        <h2>Vérification des durées et des affectations</h2>
        {!view ? <p>Catalogue indisponible. Les références des ateliers pourront être vérifiées à la reconnexion.</p> : localCheck.valide ? (
          <p className="check-ok">Les durées et les affectations sont cohérentes.</p>
        ) : (
          <ul className="check-errs">
            {localCheck.erreurs.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
        {localCheck.avertissements.length > 0 && (
          <ul className="check-warns">
            {localCheck.avertissements.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        )}
        <div className="check-actions">
          <button className="apply-btn" onClick={runServerCheck} disabled={checking}>
            {checking ? "Vérification en cours…" : "Vérifier sur le serveur"}
          </button>
        </div>
        {serverError && <p className="check-err-text">Vérification serveur impossible : {serverError}</p>}
        {serverCheck && serverTime && (
          <div className="seance-server-result">
            <p className={"check-ok " + (serverDiverges ? "check-diverge" : "")}>
              Serveur, {serverTime} : {serverCheck.valide ? "valide" : "non valide"} —{" "}
              {serverCheck.erreurs.length} erreur{serverCheck.erreurs.length > 1 ? "s" : ""},{" "}
              {serverCheck.avertissements.length} avertissement
              {serverCheck.avertissements.length > 1 ? "s" : ""}.
            </p>
            {serverDiverges && (
              <p>
                Résultat serveur différent du calcul local (le serveur fait foi) :
              </p>
            )}
            {serverDiverges && (
              <>
                {serverCheck.erreurs.map((e, i) => (
                  <p className="check-err-text" key={"e" + i}>{e}</p>
                ))}
                {serverCheck.avertissements.map((a, i) => (
                  <p className="check-warn-text" key={"a" + i}>{a}</p>
                ))}
              </>
            )}
          </div>
        )}
      </section>

      <section className="seance-save">
        <h2>Sauvegarde et reprise</h2>
        <p className="save-status" aria-live="polite">
          {saveError ? "Échec de la sauvegarde sur cet appareil." : savedAt
            ? `Brouillon sauvegardé le ${savedLabel(savedAt)} (ce navigateur).`
            : "Aucun brouillon sauvegardé pour l'instant."}
        </p>
        {plan.groups.some(g => g.joueurs?.length) && <p>La sauvegarde JSON inclut les noms saisis. Pour les autres éducateurs, utilisez la fiche de terrain.</p>}
        <div className="check-actions">
          <button className="apply-btn" onClick={exportDraft}>
            ⬇ Exporter (JSON)
          </button>
          <button className="reset-btn" onClick={() => fileRef.current?.click()}>
            ⬆ Importer (JSON)
          </button>
          <button className="reset-btn" onClick={openNewSession} disabled={!template}>
            Créer une autre séance U8
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={onImportFile}
        />
        {importError && <p className="check-err-text">{importError}</p>}

        {moi ? (
          <div className="compte-seance">
            <h3>Sur votre compte</h3>
            <p className="save-status" aria-live="polite">
              {compteMsg ??
                `Connecté en tant que ${moi.login} : vos brouillons et vos propositions restent sur ce compte, sur tous vos appareils.`}
            </p>
            <div className="check-actions">
              <button
                className="apply-btn"
                onClick={() => void saveToAccount()}
                disabled={compteBusy}
              >
                {compteBusy ? "…" : "💾 Sauvegarder sur mon compte"}
              </button>
              <button
                className="reset-btn"
                onClick={() => void enregistrerProposition()}
                disabled={compteBusy}
              >
                Enregistrer comme proposition
              </button>
            </div>
            {brouillons.length > 0 && (
              <div className="compte-liste">
                <h4>Mes brouillons</h4>
                {brouillons.map((b) => (
                  <div className="compte-ligne" key={b.id}>
                    <span className="compte-ligne-titre">
                      {b.titre}
                      <small>{savedLabel(b.saved_at)}</small>
                    </span>
                    <span className="compte-ligne-actions">
                      <button
                        onClick={() => void reprendreBrouillon(b.id)}
                        disabled={compteBusy}
                      >
                        Reprendre
                      </button>
                      <button
                        className="danger"
                        onClick={() => {
                          if (window.confirm("Supprimer ce brouillon du compte ?")) void supprimerDuCompte(b.id);
                        }}
                        disabled={compteBusy}
                      >
                        Supprimer
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {propositions.length > 0 && (
              <div className="compte-liste">
                <h4>Mes propositions</h4>
                {propositions.map((p) => (
                  <div className="compte-ligne" key={p.id}>
                    <span className="compte-ligne-titre">
                      {p.titre}{" "}
                      {p.valide ? (
                        <span className="badge badge-green">Structure cohérente</span>
                      ) : (
                        <span className="badge badge-red">Structure à corriger</span>
                      )}
                      <small>{savedLabel(p.saved_at)}</small>
                    </span>
                    <button disabled={compteBusy} onClick={async () => {
                      setCompteBusy(true);
                      try {
                        const source = await chargerProposition(p.id);
                        const copy = duplicateSession(source.plan, source.id);
                        applyPlan(copy);
                        saveOnDevice(copy);
                        setActionMsg("Variante créée à partir de la proposition n°" + source.id + ".");
                        window.scrollTo({top: 0});
                      } catch (e) {
                        setCompteMsg(e instanceof Error ? e.message : "Reprise impossible.");
                      } finally {
                        setCompteBusy(false);
                      }
                    }}>Utiliser comme base</button>
                    <ProposalPdf moi={moi} proposition={p} disabled={compteBusy}/>
                    <button className="danger" disabled={compteBusy} onClick={async () => {
                      if (!window.confirm(`Supprimer la proposition n°${p.id} « ${p.titre} » ? Les copies et variantes déjà créées restent indépendantes.`)) return;
                      setCompteBusy(true);
                      try {
                        await supprimerProposition(p.id);
                        setPropositions(list => list.filter(x => x.id !== p.id));
                        setCompteMsg("Proposition n°" + p.id + " supprimée.");
                      } catch (e) {
                        setCompteMsg(e instanceof Error ? e.message : "Suppression impossible.");
                      } finally {
                        setCompteBusy(false);
                      }
                    }}>Supprimer</button>
                  </div>
                ))}
              </div>
            )}
            {propResult && (
              <div className="seance-server-result">
                <p className="check-ok">
                  Proposition n°{propResult.id} enregistrée —{" "}
                  {propResult.valide ? "structure cohérente" : "structure à corriger"} :{" "}
                  {propResult.erreurs.length} erreur
                  {propResult.erreurs.length > 1 ? "s" : ""},{" "}
                  {propResult.avertissements.length} avertissement
                  {propResult.avertissements.length > 1 ? "s" : ""}.
                </p>
                {propResult.erreurs.map((e, i) => (
                  <p className="check-err-text" key={"e" + i}>
                    {e}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="compte-invite">
            <button type="button" className="reset-btn" onClick={() => {
              if (prepareGuestTransfer(plan)) window.location.assign("/connexion?retour=brouillon");
              else setImportError("Le stockage de ce téléphone est indisponible. Exportez votre brouillon avant de vous connecter.");
            }}>Se connecter avec ce brouillon</button>
          </p>
        )}
      </section>

      {picker && (
        <Sheet title="Choisir un exercice" onClose={() => setPicker(null)}>
            {picker.kind === "slot" && (
              <label className="field">Appliquer le choix à
                <select className="select-input" value={assignmentScope}
                  onChange={e => setAssignmentScope(e.target.value as "station" | "round")}>
                  <option value="station">Cette station, toutes les rotations</option>
                  <option value="round">Cette rotation uniquement</option>
                </select>
              </label>
            )}
            {onBrowseExercises && <button className="filters-btn" onClick={() => {
              const target = picker;
              setPicker(null);
              onBrowseExercises(card => pickForTarget(card.id, target, assignmentScope));
            }}>Parcourir les fiches et les filtres</button>}
            <input
              className="search-input"
              type="search"
              placeholder="Rechercher (titre, résumé, titre original)…"
              aria-label="Rechercher un exercice"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
            />
            <div className="picker-list">
              {pickerResults.length === 0 && <p className="picker-empty">Aucun exercice ne correspond.</p>}
              {pickerResults.map((c) => (
                <div className="picker-item" key={c.id}>
                  <button
                    className="picker-row"
                    onClick={() => pickForTarget(c.id, picker, assignmentScope)}
                  >
                    <span className="card-title">{c.title}</span>
                    <span className="picker-meta">
                      {BADGE_LABELS[c.state] && (
                        <span className={"badge " + BADGE_CLASS[c.state]}>{BADGE_LABELS[c.state]}</span>
                      )}
                      {cardDurationLabel(c.planning_min_seconds, c.planning_max_seconds, c.duration_status)}
                    </span>
                  </button>
                  <ExerciseMedia card={c} compact />
                </div>
              ))}
            </div>
        </Sheet>
      )}

    </div>
  );
}
