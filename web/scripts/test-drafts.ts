import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import {
  clearAccountDrafts, duplicateSession, listDrafts, loadDraft, newSession,
  parseImport, recoverLegacyDraft, saveDraft,
} from "../lib/draft";
import { bibliothequesPourSeance } from "../lib/ateliers";
import { assignExercise, nextRotation, nouveauBloc } from "../lib/session-edit";
import { minutageDerivee } from "../lib/session";
import type { SessionPlan } from "../lib/types";

export function testDrafts() {
  const values = new Map<string, string>();
  const localStorage = {
    get length() { return values.size; },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value: {localStorage}, configurable: true });
  try {
    const raw = readFileSync("../data/session-draft.example.json", "utf8");
    const template = parseImport(raw);
    assert.ok(template);
    for (const kind of ["OPPOSITION", "JEU", "WARMUP", "PAUSE"] as const) {
      const simple = nouveauBloc(kind, template.groups);
      assert.equal(simple.kind, kind);
      assert.equal(simple.duration_min, 10);
      assert.deepEqual(simple.variant_ids, []);
      assert.equal(simple.rounds, undefined);
    }

    const plan = newSession(template);
    plan.blocks[0].groups = [{ id: "X", players: 14 }];
    const ateliers = nouveauBloc("WORKSHOPS", plan.groups);
    assert.equal(ateliers.kind, "WORKSHOPS");
    assert.equal(ateliers.groups, undefined);
    assert.equal(ateliers.duration_min, 10);
    assert.equal(ateliers.rounds?.length, 1);
    const tour = ateliers.rounds![0];
    assert.equal(tour.work_min, 10);
    assert.equal(tour.transition_min, 0);
    assert.deepEqual(tour.assignments, [
      { group_id: "A", station_id: "station-1", variant_id: null },
      { group_id: "B", station_id: "station-2", variant_id: null },
    ]);
    plan.blocks.splice(1, 0, ateliers);
    plan.duration_min = minutageDerivee(plan).planifie_min;
    assert.equal(plan.duration_min, 80);
    assert.ok(saveDraft(plan, "compte-insertion"));
    assert.deepEqual(loadDraft("compte-insertion", plan.id)?.plan, plan);

    const autre = nouveauBloc("WORKSHOPS", [...plan.groups, { id: "Z", players: 2 }]);
    assert.deepEqual(autre.rounds![0].assignments.map(s => s.group_id), ["A", "B", "Z"]);
    autre.rounds![0].assignments[0].variant_id = "fiche-test";
    assert.equal(tour.assignments[0].variant_id, null);

    const first = newSession(template);
    const second = newSession(template);
    assert.notEqual(first.id, second.id);
    first.title = "Mercredi";
    second.title = "Samedi";
    assert.ok(saveDraft(first, "compte-a"));
    assert.ok(saveDraft(second, "compte-a"));
    assert.equal(listDrafts("compte-a").length, 2);
    assert.deepEqual(loadDraft("compte-a", first.id)?.plan, first);
    assert.equal(loadDraft(null), null);
    assert.equal(loadDraft("compte-b"), null);
    const copy = duplicateSession(first, 42);
    assert.notEqual(copy.id, first.id);
    assert.equal(copy.source_proposition_id, 42);
    assert.deepEqual(copy.blocks, first.blocks);

    const legacy = {saved_at: "2020-01-01", plan: template};
    values.set("rtrl-seance-draft-v1", JSON.stringify(legacy));
    assert.deepEqual(listDrafts("compte-b"), []);
    recoverLegacyDraft(second, "compte-b");
    assert.ok(values.has("rtrl-seance-draft-v1"));
    recoverLegacyDraft(template, "compte-a");
    assert.ok(!values.has("rtrl-seance-draft-v1"));
    assert.equal(loadDraft("compte-a", template.id)?.plan.id, template.id);
    saveDraft(second, "compte-b");
    clearAccountDrafts("compte-a");
    assert.deepEqual(listDrafts("compte-a"), []);
    assert.deepEqual(loadDraft("compte-b", second.id)?.plan, second);
    assert.equal(parseImport('{"id":"malformé"}'), null);

    const block = first.blocks.find(b => b.kind === "WORKSHOPS")!;
    const rounds = block.rounds!;
    const target = {kind: "slot" as const, blockIndex: 1, roundIndex: 0, slotIndex: 0};
    assignExercise(block, target, "fiche-test", "station");
    assert.equal(rounds[0].assignments[0].variant_id, "fiche-test");
    assert.equal(rounds[1].assignments[1].variant_id, "fiche-test");
    assert.notEqual(rounds[1].assignments[0].variant_id, "fiche-test");
    assignExercise(block, target, "exception", "round");
    assert.equal(rounds[0].assignments[0].variant_id, "exception");
    assert.equal(rounds[1].assignments[1].variant_id, "fiche-test");
    const opposition = first.blocks.find(b => b.kind === "OPPOSITION")!;
    assignExercise(opposition, {kind: "block", blockIndex: 0}, "fiche-test", "round");
    assert.deepEqual(opposition.variant_ids, []);

    rounds[0].coach = "Coach A";
    rounds[1].coach = "Coach B";
    const savedRounds = parseImport(JSON.stringify(first))?.blocks.find(b => b.kind === "WORKSHOPS")?.rounds;
    assert.deepEqual(savedRounds?.map(r => r.coach), ["Coach A", "Coach B"]);
    const next = nextRotation(rounds[0]);
    assert.equal(next.coach, undefined);
    assert.equal(rounds[0].coach, "Coach A");
    assert.deepEqual(next.assignments.map(x => x.station_id), ["2", "1"]);
    assert.equal(next.assignments[1].variant_id, "exception");
    assert.deepEqual(next.assignments.map(x => x.group_id), ["A", "B"]);
    const atelier = { id: "interne", titre: "  Relais  ", consignes: " Regarder " };
    const station = rounds[0].assignments[0];
    station.coach = "Coach 1";
    station.titre = "Ancienne variante";
    station.provenance = "variante du club";
    station.reglages = "anciens réglages";
    assignExercise(block, target, atelier, "station");
    assert.equal(station.variant_id, null);
    assert.deepEqual(station.atelier, { titre: "Relais", consignes: "Regarder" });
    assert.equal(station.titre, undefined);
    assert.equal(station.reglages, undefined);
    assert.equal(station.provenance, undefined);
    assert.equal(station.coach, "Coach 1");
    assert.deepEqual(rounds[1].assignments[1].atelier, station.atelier);
    assert.notEqual(rounds[1].assignments[1].atelier, station.atelier);
    const rotation = nextRotation(rounds[0]);
    assert.deepEqual(rotation.assignments[1].atelier, station.atelier);
    assert.equal(rotation.assignments[0].atelier, undefined);
    assert.equal(rotation.assignments[0].coach, "Coach 1");
    assignExercise(block, target, { titre: "Exception" }, "round");
    assert.equal(rounds[1].assignments[1].atelier?.titre, "Relais");
    assert.equal(station.atelier?.titre, "Exception");
    assert.ok(saveDraft(first, "compte-a"));
    assert.deepEqual(loadDraft("compte-a", first.id)?.plan, first);
    assert.deepEqual(duplicateSession(first).blocks, first.blocks);
    assignExercise(block, target, "fiche-test", "station");
    assert.equal(station.atelier, undefined);
    assert.equal(rounds[1].assignments[1].atelier, undefined);

    const jeu = { ...opposition, kind: "JEU" as const, variant_ids: [] as string[] };
    const simple = { kind: "block" as const, blockIndex: 0 };
    assignExercise(opposition, simple, atelier, "round");
    assert.equal(opposition.ateliers, undefined);
    assignExercise(jeu, simple, atelier, "round");
    assert.deepEqual(jeu.ateliers, [{ titre: "Relais", consignes: "Regarder" }]);
    assert.deepEqual(jeu.variant_ids, []);
    first.blocks.push(jeu);
    assert.deepEqual(parseImport(JSON.stringify(first)), first);
    assert.equal(parseImport(JSON.stringify({...first, blocks: [{ ...jeu, ateliers: [{ titre: 3 }] }]})), null);

    const bleu = { id: "1", equipe_id: "b", nom: "Bleus", categorie: "U8" };
    const rouge = { ...bleu, id: "2", equipe_id: "r", nom: "Rouges" };
    const equipe = { id: "b", nom: "Bleus", club: "Test", categorie: "U8", effectif: null };
    assert.deepEqual(bibliothequesPourSeance([bleu, rouge], equipe, "Test"), [bleu]);
    assert.deepEqual(bibliothequesPourSeance([bleu], equipe, "Autre club"), []);
    assert.deepEqual(bibliothequesPourSeance([rouge], equipe, "Test"), []);
    assert.deepEqual(bibliothequesPourSeance([bleu], {...equipe, nom: "Verts"}, "Test"), []);
    assert.deepEqual(bibliothequesPourSeance([bleu, rouge], null, "Test"), [bleu, rouge]);
    assert.deepEqual((JSON.parse(raw) as SessionPlan).blocks, template.blocks);
  } finally {
    if (old) Object.defineProperty(globalThis, "window", old);
    else Reflect.deleteProperty(globalThis, "window");
  }
}
