import { copierAtelier } from "./ateliers";
import { KIND_LABELS } from "./session";
import type { AtelierPerso, BlockKind, SessionBlock, SessionGroup, SessionRound, SessionSlot } from "./types";

export function nouveauBloc(kind: BlockKind, groups: SessionGroup[]): SessionBlock {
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
        assignments: groups.map((g, i) => ({
          group_id: g.id,
          station_id: `station-${i + 1}`,
          variant_id: null,
        })),
      },
    ];
  }
  return block;
}

export type ExerciseTarget =
  | { kind: "slot"; blockIndex: number; roundIndex: number; slotIndex: number }
  | { kind: "block"; blockIndex: number };

export type ExerciseChoice = string | AtelierPerso;

function setSlot(slot: SessionSlot, choice: ExerciseChoice) {
  // Remplacer aussi la variante historique, sans changer l'encadrement.
  delete slot.titre;
  delete slot.provenance;
  delete slot.reglages;
  delete slot.atelier;
  if (typeof choice === "string") {
    slot.variant_id = choice;
  } else {
    slot.variant_id = null;
    slot.atelier = copierAtelier(choice);
  }
}

export function assignExercise(block: SessionBlock, target: ExerciseTarget, choice: ExerciseChoice, scope: "station" | "round") {
  if (block.kind === "OPPOSITION") return;
  if (target.kind === "block") {
    if (typeof choice === "string") {
      block.variant_ids ??= [];
      if (!block.variant_ids.includes(choice)) block.variant_ids.push(choice);
    } else {
      block.ateliers ??= [];
      block.ateliers.push(copierAtelier(choice));
    }
    return;
  }
  const slot = block.rounds?.[target.roundIndex]?.assignments[target.slotIndex];
  if (!slot) return;
  if (scope === "round") {
    setSlot(slot, choice);
    return;
  }
  for (const round of block.rounds ?? []) {
    for (const other of round.assignments) {
      if (other.station_id === slot.station_id) setSlot(other, choice);
    }
  }
}

export function nextRotation(last: SessionRound): SessionRound {
  const next = structuredClone(last);
  delete next.coach;
  // La fiche complète suit la station, même pour les variantes sans référence.
  const stations = next.assignments;
  next.assignments = stations.map((slot, i) => {
    const source = stations[(i + 1) % stations.length];
    const moved = { ...source, group_id: slot.group_id };
    if (slot.coach === undefined) delete moved.coach;
    else moved.coach = slot.coach;
    return moved;
  });
  return next;
}
