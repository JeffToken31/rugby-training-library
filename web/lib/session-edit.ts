import type { SessionBlock, SessionRound } from "./types";

export type ExerciseTarget =
  | { kind: "slot"; blockIndex: number; roundIndex: number; slotIndex: number }
  | { kind: "block"; blockIndex: number };

export function assignExercise(block: SessionBlock, target: ExerciseTarget, id: string, scope: "station" | "round") {
  if (block.kind === "OPPOSITION") return;
  if (target.kind === "block") {
    block.variant_ids ??= [];
    if (!block.variant_ids.includes(id)) block.variant_ids.push(id);
    return;
  }
  const slot = block.rounds?.[target.roundIndex]?.assignments[target.slotIndex];
  if (!slot) return;
  if (scope === "round") {
    slot.variant_id = id;
    return;
  }
  for (const round of block.rounds ?? []) {
    for (const other of round.assignments) {
      if (other.station_id === slot.station_id) other.variant_id = id;
    }
  }
}

export function nextRotation(last: SessionRound): SessionRound {
  const next = structuredClone(last);
  delete next.coach;
  for (const [i, slot] of next.assignments.entries()) {
    const nextStation = last.assignments[(i + 1) % last.assignments.length];
    slot.station_id = nextStation.station_id;
    slot.variant_id = nextStation.variant_id;
  }
  return next;
}
