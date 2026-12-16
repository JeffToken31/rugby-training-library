import { strict as assert } from "node:assert";
import type { Proposition } from "../lib/auth";
import { parseImport } from "../lib/draft";
import { recapTextePlan } from "../lib/share";
import { atelierIdsDuPlan, modelePartage, terrainDuPlan } from "../lib/terrain";
import { minutageDerivee } from "../lib/session";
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
  // Retouche PDF (2026-12-08) : le partage se limite à deux lignes — la
  // première identifie la séance (équipe puis titre, champs libres anonymisés),
  // la seconde renvoie à la fiche PDF. Ni prénoms, ni coachs, ni effectif,
  // ni consignes, ni stations, ni rotations, ni signature.
  const lignes = texte.split("\n");
  assert.equal(lignes.length, 2);
  assert.equal(lignes[0], "U8 · Mercredi joueur");
  assert.equal(lignes[1], "Le déroulé est dans la fiche PDF.");
  assert.ok(!texte.includes(enfant));
  assert.ok(!texte.includes("Coach"));
  assert.ok(!texte.includes("Regarder devant soi"));
  assert.ok(!texte.includes("station"));
  assert.ok(!texte.includes("Rotation"));
  assert.ok(!texte.includes("Rugby Training Library"));
  // Séance sans équipe : la première ligne se limite au titre.
  const pSansEquipe: Proposition = {id: 2, plan: {...plan, team: null}, titre: "Appuis et soutien",
    valide: true, saved_at: "", erreurs: [], avertissements: [], minutage: t.minutage};
  assert.equal(recapTextePlan(pSansEquipe, fiches), "Appuis et soutien\nLe déroulé est dans la fiche PDF.");
  // Équipe déjà présente dans le titre : non ajoutée (information non distincte).
  const pDoublon: Proposition = {id: 3, plan, titre: "U8 Passer puis soutenir",
    valide: true, saved_at: "", erreurs: [], avertissements: [], minutage: t.minutage};
  assert.equal(recapTextePlan(pDoublon, fiches), "U8 Passer puis soutenir\nLe déroulé est dans la fiche PDF.");
  assert.match(t.blocs[0].rotations[0].titre, /Coach rotation 1$/);
  assert.match(t.blocs[0].rotations[1].titre, /Coach rotation 2$/);
  // Retouche PDF (2026-12-08) : avec les opts PDF (fiche + aperçu), les
  // affectations emploient le nom enregistré du groupe (résolu par identifiant),
  // un groupe sans nom garde sa lettre, les deux variantes du club passent sous
  // leur titre court et les autres intitulés — même avec un tiret — sont préservés.
  const planPdf: SessionPlan = {
    ...plan,
    groups: [{ id: "g1", name: "Les Lynx", joueurs: [enfant], players: 2 }, { id: "g2", players: 3 }],
    blocks: [{
      kind: "WORKSHOPS", label: "Rotations", duration_min: 10, variant_ids: [],
      rounds: [{
        work_min: 5, transition_min: 0, coach: "Coach R",
        assignments: [
          { group_id: "g1", station_id: "1", variant_id: null, titre: "1+1 contre 1 — soutien au poteau" },
          { group_id: "g2", station_id: "2", variant_id: null, titre: "Circulation — variante éducateur" },
        ],
      }],
    }],
  };
  const tPdf = terrainDuPlan(planPdf, fiches, "Pdf", minutageDerivee(planPdf), { nomsGroupes: true, titresCourts: true });
  assert.deepEqual(tPdf.blocs[0].rotations[0].affectations, [
    "Les Lynx → station 1 · 1+1 contre 1",
    "Groupe B → station 2 · Circulation — variante éducateur",
  ]);

  // Les fiches locales n'entraînent aucun chargement depuis le catalogue.
  const atelier = {
    titre: "1+1 contre 1 — parcours de " + enfant,
    objectif: "Soutenir " + enfant,
    organisation: "2 couloirs",
    deroulement: "Départ à gauche\nPuis à droite",
    consignes: "Se replacer après " + enfant,
    materiel: "Plots de TestAbsent",
    id: "identifiant-prive",
  };
  const libre: SessionPlan = {
    ...planPdf,
    absents: ["TestAbsent"],
    blocks: [
      {
        ...planPdf.blocks[0],
        rounds: ["g1", "g2"].map(group_id => ({
          work_min: 5, transition_min: 0,
          assignments: [{ group_id, station_id: "1", variant_id: null, atelier: { ...atelier } }],
        })),
      },
      { kind: "JEU", label: "Jeu", duration_min: 5, variant_ids: ["ex"],
        ateliers: [{ titre: "Les îles" }, { titre: "Relais", materiel: enfant }] },
    ],
  };
  assert.deepEqual(atelierIdsDuPlan(libre), ["ex"]);
  const terrain = terrainDuPlan(libre, fiches, "Terrain", undefined, { titresCourts: true });
  assert.equal(terrain.blocs[0].ateliersPerso.length, 1);
  assert.deepEqual(terrain.blocs[0].rotations.map(r => r.affectations[0]), [
    "Groupe A → station 1 · 1+1 contre 1 — parcours de joueur",
    "Groupe B → station 1 · 1+1 contre 1 — parcours de joueur",
  ]);
  assert.deepEqual(terrain.blocs[0].ateliersPerso[0], {
    titre: "1+1 contre 1 — parcours de joueur",
    objectif: "Soutenir joueur", organisation: "2 couloirs",
    deroulement: atelier.deroulement, consignes: "Se replacer après joueur", materiel: "Plots de joueur",
  });
  assert.deepEqual(terrain.blocs[1].ateliersPerso, [{ titre: "Les îles" }, { titre: "Relais", materiel: "joueur" }]);
  assert.equal(terrain.blocs[1].ateliers[0].titre, "Les portes");
  const copie = modelePartage(libre, 9);
  assert.deepEqual(copie.blocks[0].rounds?.[1].assignments[0].atelier, terrain.blocs[0].ateliersPerso[0]);
  assert.deepEqual(copie.blocks[1].ateliers, terrain.blocs[1].ateliersPerso);
  for (const sortie of [terrain, copie]) {
    assert.doesNotMatch(JSON.stringify(sortie), /Nom de test|TestAbsent|identifiant-prive/);
  }
  assert.equal(libre.blocks[0].rounds?.[0].assignments[0].atelier?.titre, atelier.titre);
  libre.blocks[0].rounds![1].assignments[0].atelier!.consignes = "Autre version";
  assert.equal(terrainDuPlan(libre, fiches).blocs[0].ateliersPerso.length, 2);

  const limite: SessionPlan = {
    ...libre, absents: ["Zed"],
    blocks: [{ kind: "JEU", label: "Jeu", duration_min: 5, variant_ids: [],
      ateliers: [{ titre: enfant }, { titre: "Zed" + "x".repeat(97) }] }],
  };
  const reprise = parseImport(JSON.stringify(modelePartage(limite, 10)));
  assert.equal(reprise?.blocks[0].ateliers?.[0].titre, "joueur");
  assert.equal(reprise?.blocks[0].ateliers?.[1].titre, "joueur" + "x".repeat(97));
}
