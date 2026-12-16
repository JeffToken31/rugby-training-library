import { repartirEffectif } from "./equipes";
import { nextRotation, nouveauBloc } from "./session-edit";
import type { SessionBlock, SessionGroup } from "./types";

/** Une minute de travail au moins par tour. Le reste va aux premiers tours. */
export function repartirMinutes(total: number, nombre: number): number[] | null {
  if (!Number.isSafeInteger(total) || !Number.isInteger(nombre) || nombre < 1 || total < nombre) return null;
  return repartirEffectif(total, nombre);
}

/** Un groupe par station, chaque groupe passe une fois à chaque station. */
export function creerCircuit(groupes: SessionGroup[], duree: number): SessionBlock {
  const minutes = repartirMinutes(duree, groupes.length);
  if (!minutes) throw new RangeError("Prévoyez au moins une minute par atelier.");
  const block = nouveauBloc("WORKSHOPS", groupes);
  const tours = block.rounds!;
  block.duration_min = duree;
  tours[0].work_min = minutes[0];
  for (const travail of minutes.slice(1)) {
    const tour = nextRotation(tours[tours.length - 1]);
    tour.work_min = travail;
    tours.push(tour);
  }
  return block;
}

/** Compléter un bloc existant à durée constante, sans déplacer ses transitions. */
export function dureesCircuit(block: SessionBlock, nombre: number): number[] | null {
  const tours = block.rounds;
  if (block.kind !== "WORKSHOPS" || !tours?.length || nombre <= tours.length) return null;
  let travail = 0, transitions = 0;
  for (const tour of tours) {
    if (!Number.isInteger(tour.work_min) || tour.work_min < 1 ||
        !Number.isInteger(tour.transition_min) || tour.transition_min < 0) return null;
    travail += tour.work_min;
    transitions += tour.transition_min;
  }
  return travail + transitions === block.duration_min ? repartirMinutes(travail, nombre) : null;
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
  const minutes = tourComplet ? dureesCircuit(block, nombre) : null;
  if (nombre === avant.length && !minutes) {
    // Une simple modification des groupes préserve les exceptions de chaque tour.
    for (const tour of tours) {
      for (const slot of tour.assignments) slot.group_id = ids.get(slot.group_id) ?? slot.group_id;
    }
  } else {
    // Repartir du premier tour, même après suppression d’une rotation intermédiaire.
    // Les nouvelles stations restent à choisir.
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

  if (minutes === null) return;
  while (tours.length < nombre) {
    const nouveau = nextRotation(tours[tours.length - 1]);
    nouveau.transition_min = 0;
    tours.push(nouveau);
  }
  tours.forEach((tour, i) => { tour.work_min = minutes[i]; });
}
