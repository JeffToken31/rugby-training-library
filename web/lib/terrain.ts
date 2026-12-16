import { copierAtelier } from "./ateliers";
import { ORIGIN_LABELS } from "./format";
import { effectif, groupesPresents } from "./phase-groups";
import { KIND_LABELS, minutageDerivee } from "./session";
import type { AtelierPerso, Fiche, MinutageDerivee, SessionBlock, SessionGroup, SessionPlan } from "./types";

export function atelierIdsDuBloc(block: SessionBlock): string[] {
  return [...new Set([
    ...(block.variant_ids ?? []),
    ...(block.rounds ?? []).flatMap((round) => round.assignments.map((slot) => slot.variant_id)),
  ].filter((id): id is string => !!id))];
}

export function atelierIdsDuPlan(plan: SessionPlan): string[] {
  return [...new Set(plan.blocks.flatMap(atelierIdsDuBloc))];
}

export function fieldText(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(fieldText).filter(Boolean).join(" · ");
  if (typeof value === "object")
    return Object.entries(value).map(([key, item]) => key + " : " + fieldText(item)).join(" · ");
  return String(value);
}

function groupLetter(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
}

export function nomGroupePdf(groupe: SessionGroup, index: number): string {
  return groupe.name?.trim() || "Groupe " + groupLetter(index);
}

function groupeAnonyme(groupe: SessionGroup, index: number) {
  return { id: groupLetter(index), players: groupe.players };
}

// Retouche PDF (cadrage 2026-12-08) : les deux variantes habituelles du club
// sont présentées sous leur titre court sur la fiche ; le détail qui suit le
// tiret reste dans la séance. Limité à ces deux variantes : les autres
// intitulés personnalisés — y compris ceux contenant un tiret — sont préservés.
const TITRES_COURTS_CLUB = ["1+1 contre 1", "Plaquage 1 contre 1"];
function titreCourtClub(titre: string): string {
  const t = titre.trim();
  for (const court of TITRES_COURTS_CLUB) {
    if (t === court || t.startsWith(court + " —")) return court;
  }
  return titre;
}

// Les noms et les identifiants libres des groupes/stations ne quittent pas
// l'éditeur. Masquer aussi un nom de la liste de joueurs recopié dans un titre.
export function anonymiser(plan: SessionPlan) {
  const groupes = [...plan.groups, ...plan.blocks.flatMap((block) => block.groups ?? [])];
  const joueurs = groupes.flatMap((group) => group.joueurs ?? []);
  const names = [...new Set(joueurs.concat(plan.absents ?? []))]
    .filter((name) => typeof name === "string" && name.trim()).sort((a, b) => b.length - a.length);
  const patterns = names.map((name) => new RegExp(
    name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "giu"
  ));
  return (value: string) => patterns.reduce((s, pattern) => s.replace(pattern, "joueur"), value);
}

// Plusieurs groupes passent à la même station. Une seule fiche par contenu,
// mais deux versions différentes d’un même atelier restent consultables.
function ateliersDuCoach(block: SessionBlock, clean: (texte: string) => string) {
  const ateliers = [...(block.ateliers ?? [])];
  for (const tour of block.rounds ?? []) {
    for (const slot of tour.assignments) {
      if (!slot.variant_id && slot.atelier) ateliers.push(slot.atelier);
    }
  }
  const vus = new Set<string>();
  return ateliers.map(a => copierAtelier(a, clean)).filter(a => {
    const cle = JSON.stringify(a);
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

function stationsDuBloc(block: SessionBlock) {
  const ids = [...new Set((block.rounds ?? []).flatMap((r) => r.assignments.map((a) => a.station_id)))];
  const numbers = new Map<string, number>();
  const used = new Set<number>();
  for (const id of ids) {
    const n = /^(?:station-)?([1-9]\d{0,3})$/i.exec(id);
    if (n && !used.has(Number(n[1]))) {
      used.add(Number(n[1]));
      numbers.set(id, Number(n[1]));
    }
  }
  let next = 1;
  for (const id of ids) {
    if (numbers.has(id) || !id) continue;
    while (used.has(next)) next++;
    numbers.set(id, next);
    used.add(next++);
  }
  return numbers;
}

// Une proposition diffusable emporte la structure et les références du catalogue.
// Les identités privées de l'équipe ne font pas partie du fichier de reprise.
export function modelePartage(plan: SessionPlan, propositionId: number): SessionPlan {
  const clean = anonymiser(plan);
  const principaux = groupesPresents(plan);
  const presents = principaux.filter(g => g.players > 0);
  if (!presents.length) throw new Error("Export impossible. Indiquez au moins un joueur présent dans la séance.");
  const vides = new Set(principaux.filter(g => g.players === 0).map(g => g.id));
  return {
    id: "proposition-" + propositionId,
    source_proposition_id: propositionId,
    title: clean(plan.title),
    objective: clean(plan.objective ?? ""),
    status: "DRAFT",
    creneau_min: plan.creneau_min,
    duration_min: plan.duration_min,
    players: effectif(presents),
    coaches: plan.coaches,
    accueil: plan.accueil ? clean(plan.accueil) : null,
    groups: presents.map(groupeAnonyme),
    blocks: plan.blocks.map(block => {
      const stations = stationsDuBloc(block);
      // Un groupe local peut avoir le même identifiant qu’un groupe principal vide.
      const conserver = (item: { group_id: string }) => !!block.groups || !vides.has(item.group_id);
      const groups = new Map((block.groups ?? presents).map((g, i) => [g.id, groupLetter(i)]));
      return {
        kind: block.kind,
        groups: block.groups?.map(groupeAnonyme),
        label: clean(block.label),
        duration_min: block.duration_min,
        variant_ids: [...(block.variant_ids ?? [])],
        ateliers: block.ateliers?.map(a => copierAtelier(a, clean)),
        // Point 4 (2026-12-08) : les coachs (adultes) font partie du modèle
        // exporté/importé ; seuls les prénoms des enfants restent anonymisés.
        coach: block.coach ? clean(block.coach) : null,
        consigne: block.consigne ? clean(block.consigne) : null,
        terrains: block.terrains?.filter(conserver).map(terrain => ({
          group_id: groups.get(terrain.group_id) ?? "",
          relays: terrain.relays.map(relay => ({
            coach: relay.coach ? clean(relay.coach) : null,
            min: relay.min,
          })),
        })),
        rounds: block.rounds?.map(round => ({
          work_min: round.work_min,
          transition_min: round.transition_min,
          coach: round.coach ? clean(round.coach) : null,
          assignments: round.assignments.filter(conserver).map(slot => ({
            group_id: groups.get(slot.group_id) ?? "",
            station_id: String(stations.get(slot.station_id) ?? ""),
            variant_id: slot.variant_id,
            atelier: !slot.variant_id && slot.atelier ? copierAtelier(slot.atelier, clean) : undefined,
            coach: slot.coach ? clean(slot.coach) : null,
            titre: slot.titre ? clean(slot.titre) : null,
            provenance: slot.provenance ? clean(slot.provenance) : null,
            reglages: slot.reglages ? clean(slot.reglages) : null,
          })),
        })),
      };
    }),
  };
}

// Options d'affichage (retouche PDF 2026-12-08). Par défaut (vue terrain,
// modèle de partage, tests) les libellés restent « Groupe A/B » et les intitulés
// complets. La fiche PDF et son aperçu activent les noms de groupes (résolus par
// identifiant) et les titres courts des deux variantes du club.
export interface TerrainDuPlanOpts {
  nomsGroupes?: boolean;
  titresCourts?: boolean;
}

// Projection commune aux trois sorties. Aucun objet du plan d'origine ni
// aucune liste nominative ne sont conservés dans le document de terrain.
export function terrainDuPlan(
  plan: SessionPlan, fiches: Record<string, Fiche>, titre = plan.title,
  minutage: MinutageDerivee = minutageDerivee(plan),
  opts: TerrainDuPlanOpts = {},
) {
  const clean = anonymiser(plan);
  const presents = groupesPresents(plan);
  const nom = (g: SessionGroup, i: number) => opts.nomsGroupes
    ? nomGroupePdf(g, i)
    : "Groupe " + groupLetter(i);
  const resume = (g: SessionGroup, i: number) =>
    nom(g, i) + " · " + g.players + (g.players > 1 ? " joueurs" : " joueur");
  const equipe = plan.team;
  const contexte = equipe ? [equipe.nom, equipe.club, equipe.categorie].filter(Boolean).join(" · ") : "";
  const coaches = [plan.coach_principal, ...(plan.coach_logins ?? [])].filter((s): s is string => !!s);
  return {
    titre: clean(titre || "Séance de rugby"),
    objectif: clean(plan.objective ?? ""),
    equipe: clean(contexte),
    effectif: effectif(presents),
    groupes: presents.map(resume),
    coachs: clean([...new Set(coaches)].join(", ") || (plan.coaches ? String(plan.coaches) : "")),
    minutage,
    accueil: clean(plan.accueil ?? ""),
    blocs: plan.blocks.map((block) => {
      const stations = stationsDuBloc(block);
      const kind = KIND_LABELS[block.kind] ?? "Bloc";
      const groups = new Map((block.groups ?? presents).map((g, i) => [g.id, nom(g, i)]));
      return {
        groupes: block.groups?.map(resume) ?? [],
        titre: clean(block.label && block.label !== kind ? kind + " — " + block.label : kind),
        duree: block.duration_min,
        coach: clean(block.coach ?? ""),
        consigne: clean(block.consigne ?? ""),
        terrains: (block.terrains ?? []).map((t) => ({
          groupe: groups.get(t.group_id) ?? "Groupe à préciser",
          relais: t.relays.map((r) => ({
            coach: r.coach ? clean(r.coach) : "",
            min: r.min,
          })),
        })),
        rotations: (block.rounds ?? []).map((r, i) => ({
          titre: "Rotation " + (i + 1) + " · " + (r.work_min ?? "?") + " min" +
            (r.transition_min ? " + " + r.transition_min + " min de transition" : "") +
            (r.coach ? " · Coach : " + clean(r.coach) : ""),
          affectations: r.assignments.map((s) => {
            const station = stations.get(s.station_id);
            const groupe = groups.get(s.group_id) ?? "Groupe à préciser";
            const titre = s.variant_id
              ? fiches[s.variant_id]?.title ?? "Fiche indisponible"
              : s.atelier ? clean(s.atelier.titre)
              : s.titre ? clean(opts.titresCourts ? titreCourtClub(s.titre) : s.titre) : "Atelier à choisir";
            return groupe + " → " + (station ? "station " + station : "station à préciser") + " · " + titre +
              (s.coach ? " · Coach : " + clean(s.coach) : "");
          }),
        })),
        ateliersPerso: ateliersDuCoach(block, clean),
        ateliers: atelierIdsDuBloc(block).map((id) => {
          const fiche = fiches[id];
          const entry = fiche?.fields.instructions;
          const origine = entry?.origin ? ORIGIN_LABELS[entry.origin] ?? entry.origin : "";
          return {
            titre: fiche?.title ?? "Fiche indisponible",
            consigne: entry?.state === "PRESENT" && entry.value != null
              ? "Consignes" + (origine ? " (" + origine + ")" : "") + " : " + fieldText(entry.value)
              : "Consignes à confirmer",
          };
        }),
      };
    }),
  };
}

export type FicheTerrain = ReturnType<typeof terrainDuPlan>;
