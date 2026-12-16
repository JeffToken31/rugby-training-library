import { nextRotation } from "./session-edit";
import type { SessionBlock, SessionGroup } from "./types";

/** Durée de chaque tour si l'on peut compléter le circuit à budget constant. */
export function minutesTourComplet(block: SessionBlock, nombre: number): number | null {
  const tours = block.rounds;
  if (block.kind !== "WORKSHOPS" || !tours?.length ||
      !Number.isInteger(nombre) || nombre <= tours.length) return null;
  const travail = tours[0].work_min;
  if (!Number.isInteger(travail) || travail <= 0 ||
      !tours.every(tour => tour.work_min === travail && tour.transition_min === 0)) return null;
  const total = travail * tours.length;
  return total === block.duration_min && total % nombre === 0 ? total / nombre : null;
}

/** Modifie uniquement les affectations et, sur demande, les tours du bloc. */
export function adapterStations(
  block: SessionBlock, avant: SessionGroup[], apres: SessionGroup[], tourComplet = false,
): void {
  const ids = new Map(avant.map((g, i) => [g.id, apres[i]?.id]));
  if (block.kind === "OPPOSITION") {
    for (const terrain of block.terrains ?? []) terrain.group_id = ids.get(terrain.group_id) ?? "";
    return;
  }
  const tours = block.rounds;
  if (block.kind !== "WORKSHOPS" || !tours?.length) return;
  const nombre = apres.length;
  if (nombre !== 2 && block.label === "Deux ateliers en rotation") block.label = "Ateliers";
  if (nombre === avant.length) {
    // Une répartition à taille égale préserve même les exceptions d'un seul tour.
    for (const tour of tours) {
      for (const slot of tour.assignments) slot.group_id = ids.get(slot.group_id) ?? slot.group_id;
    }
  } else {
    // Conserver l'ordre du premier tour et réutiliser les stations des suivants
    // si le premier était incomplet. Les nouvelles places restent à choisir.
    const stations = [...new Set(tours.flatMap(tour => tour.assignments.map(s => s.station_id)))];
    const numeros = new Set(stations.map(id => id.replace(/^station-/, "")));
    for (let n = 1; stations.length < nombre; n++) {
      if (!numeros.has(String(n))) stations.push(String(n));
    }
    tours.forEach((tour, index) => {
      const parStation = new Map(tour.assignments.map(slot => [slot.station_id, slot]));
      tour.assignments = apres.map((g, i) => {
        const station = stations[(i + index) % nombre];
        const slot = parStation.get(station);
        return slot ? { ...slot, group_id: g.id }
          : { group_id: g.id, station_id: station, variant_id: null };
      });
    });
  }

  const minutes = tourComplet ? minutesTourComplet(block, nombre) : null;
  if (minutes === null) return;
  for (const tour of tours) tour.work_min = minutes;
  while (tours.length < nombre) tours.push(nextRotation(tours[tours.length - 1]));
}
