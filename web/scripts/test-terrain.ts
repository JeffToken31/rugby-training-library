import { strict as assert } from "node:assert";
import type { Proposition } from "../lib/auth";
import { parseImport } from "../lib/draft";
import { recapTextePlan } from "../lib/share";
import { atelierIdsDuPlan, modelePartage, terrainDuPlan } from "../lib/terrain";
import { minutageDerivee, validerLocale } from "../lib/session";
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

  testerGroupesParPhase();
  testerGroupesVides();
}

function testerGroupesParPhase() {
  const noms = Array.from({ length: 20 }, (_, i) => "PrénomTest" + (i + 1));
  const locaux = ["local-vert", "local-bleu", "local-rouge", "principal-un"].map((id, i) => ({
    id, name: "Section privée " + (i + 1), players: 5, joueurs: noms.slice(i * 5, i * 5 + 5),
  }));
  const plan: SessionPlan = {
    id: "phases", title: "Séance par phases", players: 21, absents: ["TestAbsent"],
    duration_min: 40, creneau_min: 50,
    groups: [
      { id: "principal-un", name: "Principaux rouges", players: 11, joueurs: [...noms.slice(0, 10), "TestAbsent"] },
      { id: "principal-deux", name: "Principaux bleus", players: 10, joueurs: noms.slice(10) },
    ],
    blocks: [
      { kind: "OPPOSITION", label: "Début", duration_min: 10, variant_ids: [],
        terrains: [{ group_id: "principal-un", relays: [{ coach: "Coach 1", min: 10 }] }] },
      { kind: "WORKSHOPS", label: "Ateliers", duration_min: 20, variant_ids: [], groups: locaux,
        rounds: [0, 1, 2, 3].map(tour => ({
          work_min: 5, transition_min: 0,
          assignments: locaux.map((g, i) => ({
            group_id: g.id, station_id: String(1 + (i + tour) % 4), variant_id: null,
            atelier: { titre: "Parcours " + (1 + (i + tour) % 4) }, coach: "Coach " + (i + 1),
          })),
        })) },
      { kind: "OPPOSITION", label: "Fin", duration_min: 10, variant_ids: [], groups: [...locaux].reverse(),
        terrains: [{ group_id: "local-vert", relays: [{ coach: "Coach 3", min: 10 }] }] },
    ],
  };
  const initial = JSON.stringify(plan);
  const terrain = terrainDuPlan(plan, {});
  assert.equal(terrain.effectif, 20);
  assert.deepEqual(terrain.groupes, ["Groupe A · 10 joueurs", "Groupe B · 10 joueurs"]);
  assert.deepEqual(terrain.blocs[0].groupes, []);
  assert.equal(terrain.blocs[0].terrains[0].groupe, "Groupe A");
  assert.deepEqual(terrain.blocs[1].groupes, ["A", "B", "C", "D"].map(g => "Groupe " + g + " · 5 joueurs"));
  assert.equal(terrain.blocs[1].rotations[1].affectations[3], "Groupe D → station 1 · Parcours 1 · Coach : Coach 4");
  assert.equal(terrain.blocs[2].terrains[0].groupe, "Groupe D");
  const pdf = terrainDuPlan(plan, {}, "Séance", undefined, { nomsGroupes: true });
  assert.equal(pdf.blocs[0].terrains[0].groupe, "Principaux rouges");
  assert.equal(pdf.blocs[1].rotations[0].affectations[3], "Section privée 4 → station 4 · Parcours 4 · Coach : Coach 4");
  assert.equal(pdf.blocs[2].terrains[0].groupe, "Section privée 1");
  const modele = modelePartage(plan, 11);
  assert.equal(modele.players, 20);
  assert.deepEqual(modele.groups, [{ id: "A", players: 10 }, { id: "B", players: 10 }]);
  assert.equal(modele.blocks[0].groups, undefined);
  assert.equal(modele.blocks[0].terrains?.[0].group_id, "A");
  assert.deepEqual(modele.blocks[1].groups, ["A", "B", "C", "D"].map(id => ({ id, players: 5 })));
  assert.equal(modele.blocks[1].rounds?.[2].assignments[3].group_id, "D");
  assert.equal(modele.blocks[2].terrains?.[0].group_id, "D");
  const reprise = parseImport(JSON.stringify(modele));
  assert.ok(reprise);
  assert.deepEqual(validerLocale(reprise, {}).erreurs, []);
  for (const sortie of [terrain, modele]) {
    assert.doesNotMatch(JSON.stringify(sortie), /PrénomTest|TestAbsent|Section privée|Principaux|principal-un|local-vert/);
  }
  assert.equal(JSON.stringify(plan), initial);
  // Les absences déjà déduites ne sont jamais soustraites une deuxième fois.
  plan.groups[0].joueurs = noms.slice(0, 10);
  plan.groups[0].players = 10;
  plan.players = 20;
  assert.equal(terrainDuPlan(plan, {}).effectif, 20);
  assert.equal(modelePartage(plan, 12).players, 20);
}

function testerGroupesVides() {
  const groups = [
    { id: "g1", players: 1, joueurs: ["TestAbsent"] },
    { id: "g2", players: 2, joueurs: ["TestUn", "TestDeux"] },
  ];
  const locaux = groups.map((g, i) => ({ id: g.id, players: 1, joueurs: [groups[1].joueurs[i]] }));
  const plan: SessionPlan = {
    id: "appel", title: "TestAbsent", players: 3, absents: ["TestAbsent"], groups,
    duration_min: 40, creneau_min: 50,
    blocks: [undefined, locaux].flatMap(groupes => [
      { kind: "OPPOSITION" as const, label: "Match", duration_min: 10, variant_ids: [], groups: groupes,
        terrains: groups.map(g => ({ group_id: g.id, relays: [{ coach: null, min: 10 }] })) },
      { kind: "WORKSHOPS" as const, label: "Circuit", duration_min: 10, variant_ids: [], groups: groupes,
        rounds: [0, 1].map(tour => ({ work_min: 5, transition_min: 0,
          assignments: groups.map((g, i) => ({
            group_id: g.id, station_id: String(1 + (i + tour) % 2), variant_id: null,
          })),
        })) },
    ]),
  };
  const initial = structuredClone(plan);
  assert.deepEqual(validerLocale(plan, {}).erreurs, []);
  const fichier = JSON.stringify(modelePartage(plan, 13));
  assert.doesNotMatch(fichier, /TestAbsent|TestUn|TestDeux/);
  const copie = parseImport(fichier);
  assert.ok(copie);
  assert.deepEqual(validerLocale(copie, {}).erreurs, []);
  assert.equal(copie.players, 2);
  assert.deepEqual(copie.groups, [{ id: "A", players: 2 }]);
  assert.deepEqual(copie.blocks[0].terrains?.map(t => t.group_id), ["A"]);
  assert.deepEqual(copie.blocks[1].rounds?.map(t => t.assignments.map(a => [a.group_id, a.station_id])),
    [[["A", "2"]], [["A", "1"]]]);
  assert.deepEqual(copie.blocks[2].terrains?.map(t => t.group_id), ["A", "B"]);
  assert.deepEqual(copie.blocks[3].rounds?.map(t => t.assignments.map(a => a.group_id)),
    [["A", "B"], ["A", "B"]]);
  assert.deepEqual(plan, initial);
  assert.throws(() => modelePartage({ ...plan, absents: groups.flatMap(g => g.joueurs) }, 14),
    /au moins un joueur présent/);
}
