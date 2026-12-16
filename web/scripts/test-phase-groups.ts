import { strict as assert } from "node:assert";
import { actualiserPhase, deplacerJoueur, effectif, groupesPresents, repartirPhase } from "../lib/phase-groups";
import { duplicateSession, parseImport } from "../lib/draft";
import { validerLocale } from "../lib/session";
import type { SessionGroup, SessionPlan } from "../lib/types";

export function testPhaseGroups() {
  const groups = ["Bleus", "Rouges"].map((name, i) => ({
    id: String(i), name, players: 10, joueurs: Array.from({length: 10}, (_, j) => name + j),
  }));
  const main = structuredClone(groups);
  const quatre = repartirPhase(groups, 4);
  const sizes = (list: SessionGroup[]) => list.map(g => g.players);
  assert.deepEqual(sizes(quatre), [5, 5, 5, 5]);
  assert.deepEqual(quatre[0].joueurs, groups[0].joueurs.slice(0, 5));
  assert.deepEqual(quatre[3].joueurs, groups[1].joueurs.slice(5));
  const adaptes = deplacerJoueur(quatre, 0, 3, "Bleus0");
  assert.deepEqual(sizes(adaptes), [4, 5, 5, 6]);
  assert.equal(adaptes[3].joueurs?.at(-1), "Bleus0");
  assert.deepEqual(deplacerJoueur(adaptes, 0, 3, "Bleus0"), adaptes);
  assert.deepEqual(deplacerJoueur(adaptes, 0, 3), adaptes);
  assert.deepEqual(sizes(quatre), [5, 5, 5, 5]);
  const plan: SessionPlan = {
    id: "seance", title: "Test", players: 20, groups, duration_min: 30, creneau_min: 50,
    blocks: [{kind: "JEU", duration_min: 10, variant_ids: [], label: "Jeu", groups: adaptes},
      {kind: "OPPOSITION", duration_min: 20, variant_ids: [], label: "Match"}],
  };
  assert.deepEqual(validerLocale(plan, {}).erreurs, []);
  assert.deepEqual(parseImport(JSON.stringify(plan)), plan);
  const copy = duplicateSession(plan);
  copy.blocks[0].groups![0].name = "Violets";
  assert.equal(adaptes[0].name, undefined);
  assert.deepEqual(groups, main);
  const absent = {...plan, absents: ["Bleus2", "Déjà retiré"]};
  const presents = groupesPresents(absent);
  assert.deepEqual(sizes(presents), [9, 10]);
  assert.equal(effectif(presents), 19);
  const sansAbsent = actualiserPhase(adaptes, presents);
  assert.deepEqual(sizes(sansAbsent), [3, 5, 5, 6]);
  assert.ok(!sansAbsent.flatMap(g => g.joueurs).includes("Bleus2"));
  assert.ok(sansAbsent[3].joueurs?.includes("Bleus0"));
  assert.deepEqual(sizes(actualiserPhase(sansAbsent, groups)), [4, 5, 5, 6]);
  assert.deepEqual(sizes(repartirPhase(presents, 4)), [5, 5, 5, 4]);
  assert.equal(plan.blocks[1].groups, undefined);
  assert.deepEqual(groups, main);
  const chiffres = repartirPhase([{id: "A", players: 20}], 4);
  assert.deepEqual(sizes(deplacerJoueur(chiffres, 1, 0)), [6, 4, 5, 5]);
  assert.deepEqual(sizes(actualiserPhase(chiffres, [{id: "A", players: 9}])), [3, 2, 2, 2]);
  assert.deepEqual(sizes(actualiserPhase(chiffres, groupesPresents(plan))), [5, 5, 5, 5]);
  const mix = [{id:"A", players: 8, joueurs:["Un", "Deux", "Trois", "Quatre"]}];
  const mixtes = actualiserPhase(chiffres, mix);
  assert.equal(effectif(mixtes), 8);
  assert.deepEqual(mixtes.flatMap(g => g.joueurs ?? []).sort(), [...mix[0].joueurs].sort());
  for (const bad of [false, [], [{id: 3, players: 2}], [{id: "A", players: 1, joueurs: [false]}]]) {
    assert.equal(parseImport(JSON.stringify({...plan, blocks:[{...plan.blocks[0], groups: bad}]})), null);
  }
  for (let total = 1; total <= 40; total++) {
    for (let n = 1; n <= total; n++) {
      const test = repartirPhase([{id: "X", players: total}], n);
      assert.equal(effectif(test), total);
      assert.equal(new Set(test.map(g => g.id)).size, n);
      assert.ok(Math.max(...sizes(test)) - Math.min(...sizes(test)) <= 1);
    }
  }
}
