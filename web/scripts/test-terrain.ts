import { strict as assert } from "node:assert";
import type { Proposition } from "../lib/auth";
import { recapTextePlan } from "../lib/share";
import { modelePartage, terrainDuPlan } from "../lib/terrain";
import type { Fiche, SessionPlan } from "../lib/types";

export function testerTerrain() {
  const enfant = "Nom de test";
  const plan: SessionPlan = {
    id: "test", title: "Mercredi", objective: "Passer puis soutenir", players: 5,
    duration_min: 10, creneau_min: 15, coach_principal: "Coach de test",
    team: { id: "u8", nom: "U8", club: null, categorie: "U8", effectif: 12 },
    groups: [{id: "g1", name: enfant, joueurs: [enfant], players: 2}, {id: "g2", players: 3}],
    blocks: [{kind: "WORKSHOPS", label: "Passes", duration_min: 10, coach: "Coach atelier", variant_ids: [],
      rounds: [1, 2].map(n => ({
        work_min: 5, transition_min: 0, coach: "Coach rotation " + n,
        assignments: [
          { group_id: "g1", station_id: String(n), variant_id: "ex" },
          { group_id: "g2", station_id: String(3 - n), variant_id: null },
        ],
      })),
    }],
  };
  const fiches = { ex: {
    title: "Les portes", fields: { instructions: {state: "PRESENT", value: ["Regarder devant soi"], origin: "USER_REPORTED"} },
  } as unknown as Fiche };
  const model = modelePartage(plan, 4);
  assert.equal(model.source_proposition_id, 4);
  assert.deepEqual(model.groups, [{ id: "A", players: 2 }, { id: "B", players: 3 }]);
  assert.equal(model.blocks[0].rounds?.[1].assignments[0].station_id, "2");
  assert.ok(!JSON.stringify(model).includes(enfant));
  const t = terrainDuPlan(plan, fiches);
  assert.equal(t.effectif, 5);
  assert.equal(t.minutage.planifie_min, 10);
  assert.equal(t.blocs[0].rotations[1].affectations[0], "Groupe A → station 2 · Les portes");
  assert.equal(t.blocs[0].rotations[1].affectations[1], "Groupe B → station 1 · Atelier à choisir");
  assert.match(t.blocs[0].ateliers[0].consigne, /observation utilisateur.*Regarder/);
  assert.ok(!JSON.stringify(t).includes(enfant));
  const p: Proposition = {id: 1, plan, titre: "Mercredi " + enfant, valide: true, saved_at: "",
    erreurs: [], avertissements: [], minutage: t.minutage};
  const texte = recapTextePlan(p, fiches);
  assert.ok(!texte.includes(enfant));
  assert.ok(!texte.includes("12 joueurs"));
  assert.match(texte, /Effectif de séance : 5/);
  assert.match(texte, /Coach atelier/);
  assert.match(t.blocs[0].rotations[0].titre, /Coach rotation 1$/);
  assert.match(t.blocs[0].rotations[1].titre, /Coach rotation 2$/);
  assert.match(texte, /Rotation 2[^\n]*Coach rotation 2/);
  assert.match(texte, /station 2 · Les portes/);
  assert.match(texte, /Regarder devant soi/);
}
