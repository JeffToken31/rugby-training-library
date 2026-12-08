import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import {
  clearAccountDrafts, duplicateSession, listDrafts, loadDraft, newSession,
  parseImport, recoverLegacyDraft, saveDraft,
} from "../lib/draft";
import { assignExercise, nextRotation } from "../lib/session-edit";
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
    assert.deepEqual((JSON.parse(raw) as SessionPlan).blocks, template.blocks);
  } finally {
    if (old) Object.defineProperty(globalThis, "window", old);
    else Reflect.deleteProperty(globalThis, "window");
  }
}
