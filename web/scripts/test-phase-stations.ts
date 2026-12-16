import { strict as assert } from "node:assert";
import { parseImport } from "../lib/draft";
import { validerLocale } from "../lib/session";
import { adapterStations, creerCircuit, dureesCircuit } from "../lib/phase-stations";
import type { SessionBlock, SessionGroup, SessionPlan } from "../lib/types";

export function testPhaseStations() {
  const deux: SessionGroup[] = [{ id: "A", players: 10 }, { id: "B", players: 10 }];
  const quatre = ["N", "E", "S", "O"].map(id => ({ id, players: 5 }));
  const modele: SessionBlock = {
    kind: "WORKSHOPS", label: "Circuit", duration_min: 20, variant_ids: [], coach: "Responsable",
    rounds: [
      { work_min: 10, transition_min: 0, coach: "Premier", assignments: [
        { group_id: "A", station_id: "1", variant_id: null, coach: "Nord",
          atelier: { titre: "Relais", consignes: "Se replacer" } },
        { group_id: "B", station_id: "station-2", variant_id: "fiche-test", coach: "Sud" },
      ] },
      { work_min: 10, transition_min: 0, coach: "Second", assignments: [
        { group_id: "A", station_id: "station-2", variant_id: null, titre: "Jeu",
          provenance: "variante du club", reglages: "Deux ballons", coach: "Est" },
        { group_id: "B", station_id: "1", variant_id: null, coach: "Ouest",
          atelier: { titre: "Relais adapté", objectif: "Courir" } },
      ] },
    ],
  };

  const stable = structuredClone(modele);
  stable.rounds![1].assignments.reverse();
  const original = structuredClone(stable);
  adapterStations(stable, deux, quatre.slice(0, 2));
  assert.deepEqual(stable.rounds![1].assignments.map(s => s.group_id), ["E", "N"]);
  adapterStations(stable, quatre.slice(0, 2), deux);
  assert.deepEqual(stable, original);

  const agrandi = structuredClone(modele);
  adapterStations(agrandi, deux, quatre);
  const tours = agrandi.rounds!;
  assert.equal(tours.length, 2);
  assert.deepEqual(tours.map(t => [t.work_min, t.transition_min, t.coach]),
    [[10, 0, "Premier"], [10, 0, "Second"]]);
  assert.deepEqual(tours.map(t => t.assignments.map(s => s.station_id)),
    [["1", "station-2", "3", "4"], ["station-2", "3", "4", "1"]]);
  for (const [i, tour] of tours.entries()) {
    assert.deepEqual(tour.assignments.map(s => s.group_id), quatre.map(g => g.id));
    for (const slot of tour.assignments) {
      const source = modele.rounds![i].assignments.find(s => s.station_id === slot.station_id);
      assert.deepEqual(slot, source ? { ...source, group_id: slot.group_id }
        : { group_id: slot.group_id, station_id: slot.station_id, variant_id: null });
    }
  }
  adapterStations(agrandi, quatre, deux);
  assert.deepEqual(agrandi, modele);

  const trois = ["A", "B", "C"].map((id, i) => ({ id, players: i === 2 ? 6 : 7 }));
  assert.throws(() => creerCircuit(trois, 2), RangeError);
  assert.throws(() => creerCircuit([], 20), RangeError);
  assert.deepEqual(creerCircuit(quatre, 4).rounds!.map(t => t.work_min), [1, 1, 1, 1]);
  const neuf = creerCircuit(trois, 20);
  assert.equal(neuf.kind, "WORKSHOPS");
  assert.equal(neuf.groups, undefined);
  assert.equal(neuf.duration_min, 20);
  assert.deepEqual(neuf.rounds!.map(t => [t.work_min, t.transition_min]), [[7, 0], [7, 0], [6, 0]]);
  const numero = (id: string) => id.replace(/^station-/, "");
  for (const groupe of trois) {
    const passages = neuf.rounds!.map(t => t.assignments.find(s => s.group_id === groupe.id)!);
    assert.deepEqual(passages.map(s => numero(s.station_id)).sort(), ["1", "2", "3"]);
    assert.ok(passages.every(s => s.variant_id === null && !s.atelier && !s.titre));
  }
  const plan: SessionPlan = {
    id: "circuit", title: "Test", players: 20, groups: deux, duration_min: 20, creneau_min: 90,
    blocks: [{ ...neuf, groups: trois }],
  };
  assert.deepEqual(validerLocale(plan, {}).erreurs, []);
  assert.deepEqual(parseImport(JSON.stringify(plan)), plan);

  const incomplet = structuredClone(neuf);
  const [retire] = incomplet.rounds!.splice(1, 1);
  incomplet.duration_min = neuf.duration_min! - retire.work_min - retire.transition_min;
  adapterStations(incomplet, trois, trois, true);
  assert.equal(incomplet.duration_min, 13);
  assert.equal(incomplet.rounds!.length, 3);
  assert.equal(incomplet.rounds!.reduce((sum, t) => sum + t.work_min + t.transition_min, 0), 13);
  for (const groupe of trois) {
    const passages = incomplet.rounds!.map(t => t.assignments.find(s => s.group_id === groupe.id)!);
    assert.deepEqual(passages.map(s => numero(s.station_id)).sort(), ["1", "2", "3"]);
  }

  const adapte = structuredClone(modele);
  adapterStations(adapte, deux, trois, true);
  assert.equal(adapte.duration_min, 20);
  assert.equal(adapte.coach, modele.coach);
  assert.deepEqual(adapte.rounds!.map(t => [t.work_min, t.coach]),
    [[7, "Premier"], [7, "Second"], [6, undefined]]);
  for (const [i, tour] of adapte.rounds!.entries()) {
    assert.deepEqual(tour.assignments.map(s => s.group_id), ["A", "B", "C"]);
    assert.deepEqual(tour.assignments.map(s => numero(s.station_id)),
      [["1", "2", "3"], ["2", "3", "1"], ["3", "1", "2"]][i]);
    for (const slot of tour.assignments) {
      const source = modele.rounds![i]?.assignments.find(s => s.station_id === slot.station_id);
      if (source) assert.deepEqual(slot, { ...source, group_id: slot.group_id });
      if (numero(slot.station_id) === "3") {
        assert.equal(slot.variant_id, null);
        assert.equal(slot.atelier, undefined);
        assert.equal(slot.titre, undefined);
      }
    }
  }

  assert.deepEqual(dureesCircuit(modele, 4), [5, 5, 5, 5]);
  const complet = structuredClone(modele);
  adapterStations(complet, deux, quatre, true);
  const circuit = complet.rounds!;
  assert.deepEqual(circuit.map(t => t.work_min), [5, 5, 5, 5]);
  assert.deepEqual(circuit.map(t => t.coach), ["Premier", "Second", undefined, undefined]);
  assert.equal(circuit.reduce((sum, t) => sum + t.work_min + t.transition_min, 0), complet.duration_min);
  for (const [i, tour] of circuit.entries()) {
    assert.equal(new Set(tour.assignments.map(s => s.station_id)).size, 4);
    assert.deepEqual(tour.assignments.map(s => s.group_id), quatre.map(g => g.id));
    assert.equal(new Set(circuit.map(t => t.assignments[i].station_id)).size, 4);
  }
  const relais = circuit.map(t => t.assignments.find(s => s.station_id === "1")!.atelier!);
  assert.deepEqual(relais.map(a => a.titre), ["Relais", "Relais adapté", "Relais adapté", "Relais adapté"]);
  relais[2].titre = "Autre";
  assert.equal(relais[1].titre, "Relais adapté");
  assert.equal(relais[3].titre, "Relais adapté");
  adapterStations(complet, quatre, deux, true);
  assert.equal(circuit.length, 4);
  assert.deepEqual(circuit.map(t => t.assignments[0].station_id), ["1", "station-2", "1", "station-2"]);

  for (const n of [0, 1, 2, 2.5, 21]) assert.equal(dureesCircuit(modele, n), null);
  assert.deepEqual(dureesCircuit(modele, 20), Array(20).fill(1));
  const transition = structuredClone(modele);
  transition.rounds![0].transition_min = 1;
  transition.rounds![1].transition_min = 2;
  transition.rounds![1].work_min = 7;
  assert.deepEqual(dureesCircuit(transition, 3), [6, 6, 5]);
  assert.equal(dureesCircuit(transition, 18), null);
  adapterStations(transition, deux, trois, true);
  assert.deepEqual(transition.rounds!.map(t => [t.work_min, t.transition_min]), [[6, 1], [6, 2], [5, 0]]);
  assert.equal(transition.duration_min, 20);
  const inegaux = structuredClone(modele);
  inegaux.rounds![0].work_min = 8;
  inegaux.rounds![1].work_min = 12;
  assert.deepEqual(dureesCircuit(inegaux, 3), [7, 7, 6]);
  const negatif = structuredClone(modele);
  negatif.rounds![0].transition_min = -1;
  negatif.duration_min = 19;
  const tropCourt = structuredClone(modele);
  for (const tour of tropCourt.rounds!) tour.work_min = 1;
  tropCourt.duration_min = 2;
  const zero = structuredClone(modele);
  for (const tour of zero.rounds!) tour.work_min = 0;
  zero.duration_min = 0;
  for (const cas of [negatif, tropCourt, zero, { ...modele, duration_min: 19 }, { ...modele, rounds: [] }]) {
    assert.equal(dureesCircuit(cas, 4), null);
    const normal = structuredClone(cas);
    const demande = structuredClone(cas);
    adapterStations(normal, deux, quatre);
    adapterStations(demande, deux, quatre, true);
    assert.deepEqual(demande, normal);
  }

  const opposition: SessionBlock = {
    kind: "OPPOSITION", duration_min: 12, label: "Match", variant_ids: [],
    terrains: quatre.map(g => ({ group_id: g.id, relays: [{ coach: "Coach " + g.id, min: 12 }] })),
  };
  const terrains = structuredClone(opposition.terrains!);
  adapterStations(opposition, quatre, deux, true);
  assert.deepEqual(opposition.terrains, terrains.map((t, i) => ({ ...t, group_id: deux[i]?.id ?? "" })));
  const jeu: SessionBlock = { ...modele, kind: "JEU" };
  assert.equal(dureesCircuit(jeu, 4), null);
  const copie = structuredClone(jeu);
  adapterStations(jeu, deux, quatre, true);
  assert.deepEqual(jeu, copie);
}
