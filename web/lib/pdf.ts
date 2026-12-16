// Lot 7 — « fiche de séance terrain » générée en PDF côté client (téléphone
// du coach), puis partagée via la feuille de partage native (navigator.share).
//
// Choix tranchés (cadrage 04, D1=A / D2=A) : génération locale dans le
// navigateur → PDF A4 rasterisé (html2canvas + jsPDF) → vrai File →
// navigator.share. Zéro changement Python, zéro nouvel endpoint : le contenu
// est déjà servi par les API existantes (proposition + fiches).
//
// La fiche reprend la proposition enregistrée, avec les prénoms des groupes.
// Les descriptions des ateliers restent dans la vue terrain.

import type { ConseilCoach, Fiche, FieldEntry, SessionGroup } from "./types";
import type { Moi, Proposition } from "./auth";
import { BADGE_LABELS, CORE_FIELDS, FIELD_LABELS } from "./format";
import { groupesPresents } from "./phase-groups";
import { fieldText, nomGroupePdf, terrainDuPlan } from "./terrain";
import { enrePour } from "./theme";
export { atelierIdsDuPlan } from "./terrain";

// Rubriques d'une fiche, en texte : les 4 rubriques cœur d'abord (Objectif,
// Organisation, Déroulement, Consignes), puis le reste des rubriques présentes
// (en compact), dans l'ordre du corpus.
function ficheRows(f: Fiche): { label: string; value: string; core: boolean }[] {
  const present = (e: FieldEntry | undefined): e is FieldEntry =>
    !!e && e.state === "PRESENT" && e.value != null;
  const rows: { label: string; value: string; core: boolean }[] = [];
  for (const k of CORE_FIELDS) {
    const e = f.fields[k];
    if (present(e)) rows.push({ label: FIELD_LABELS[k], value: fieldText(e.value), core: true });
  }
  const core = new Set<string>(CORE_FIELDS as unknown as string[]);
  for (const [k, e] of Object.entries(f.fields)) {
    if (core.has(k)) continue;
    if (present(e)) rows.push({ label: FIELD_LABELS[k] ?? k, value: fieldText(e.value), core: false });
  }
  return rows;
}

// --- Construction du DOM de la feuille (couleurs explicites en clair : le PDF
// doit rester lisible et clair quelle que soit la thème de l'app sur le
// téléphone ; les classes .pdf-* sont définies dans globals.css). ---

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string | null,
  text: string | null
): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function encartsGroupes(groupes: SessionGroup[]): HTMLElement {
  const groupsWrap = el("div", "pdf-groups", null);
  groupes.forEach((g, i) => {
    const box = el("div", "pdf-group", null);
    const gh = el("div", "pdf-group-head", null);
    gh.appendChild(el("span", "pdf-group-name", nomGroupePdf(g, i)));
    gh.appendChild(el("span", "pdf-group-count", g.players + (g.players > 1 ? " joueurs" : " joueur")));
    box.appendChild(gh);
    const prenom = (g.joueurs ?? []).map((x) => (x ?? "").trim()).filter(Boolean).join(", ");
    if (prenom) box.appendChild(el("p", "pdf-group-prenoms", prenom));
    groupsWrap.appendChild(box);
  });
  return groupsWrap;
}

function buildSheet(
  p: Proposition,
  moi: Moi,
  fiches: Record<string, Fiche>,
  conseils: ConseilCoach[] = []
): HTMLElement {
  const theme = moi.theme;
  const sheet = el("div", "pdf-sheet", null);
  // Identité du club → rôles d'impression (variables CSS). Repli : vert de l'app.
  // Fond blanc / texte sombre quelle que soit la thème de l'app sur le téléphone.
  const primary = theme?.couleurs.primary || "#0b5d3b";
  sheet.style.setProperty("--pdf-primary", primary);
  sheet.style.setProperty("--pdf-ink", enrePour(primary));
  if (theme?.couleurs.secondary) sheet.style.setProperty("--pdf-secondary", theme.couleurs.secondary);

  // Fiche PDF + aperçu : noms de groupes (résolus par identifiant) et titres
  // courts des deux variantes du club. Les autres sorties gardent leurs règles.
  const terrain = terrainDuPlan(p.plan, fiches, p.titre || p.plan.title, p.minutage, {
    nomsGroupes: true,
    titresCourts: true,
  });

  // En-tête compact : logo facultatif + titre + équipe + date.
  const head = el("div", "pdf-head", null);
  if (theme?.logo) {
    const img = document.createElement("img");
    img.className = "pdf-logo";
    img.alt = "";
    img.src = theme.logo;
    // Sans logo ou si le chargement échoue : on libère l'espace, la fiche sort quand même.
    img.addEventListener("error", () => img.remove());
    head.appendChild(img);
  }
  const headMain = el("div", "pdf-head-main", null);
  headMain.appendChild(el("h1", "pdf-title", terrain.titre));
  const subBits: string[] = [];
  if (terrain.equipe) subBits.push(terrain.equipe);
  if (p.saved_at) subBits.push(savedLabel(p.saved_at));
  if (subBits.length) headMain.appendChild(el("div", "pdf-sub", subBits.join("  ·  ")));
  head.appendChild(headMain);
  sheet.appendChild(head);

  // Minutage (créneau / planifié / marge / opposition).
  const m = p.minutage;
  const min = el("div", "pdf-minut", null);
  const cell = (label: string, value: number | null) => {
    const d = el("div", null, null);
    d.appendChild(el("b", null, value != null ? String(value) : "—"));
    d.appendChild(el("span", null, label));
    min.appendChild(d);
  };
  cell("créneau", m.creneau_min);
  cell("planifié", m.planifie_min);
  cell("marge", m.marge_min);
  cell("opposition", m.opposition_min);
  sheet.appendChild(min);

  // Éducateurs, effectif, objectif (compacts).
  const metaBits: string[] = [];
  if (terrain.coachs) metaBits.push("Éducateurs : " + terrain.coachs);
  if (terrain.effectif != null) metaBits.push("Effectif : " + terrain.effectif);
  if (terrain.objectif) metaBits.push("Objectif : " + terrain.objectif);
  if (metaBits.length) sheet.appendChild(el("p", "pdf-meta-line", metaBits.join("   ·   ")));

  // Encarts groupes : libellé, effectif, prénoms (une seule fois).
  // Prénoms saisis « prénom seul » par le club (RGPD formel renvoyé en V2) :
  // imprimés tels quels, sans coupure au premier espace. Sans liste : effectif seul.
  if (p.plan.note && p.plan.note.trim()) {
    sheet.appendChild(el("p", "pdf-preparer", "À préparer avant le terrain : " + p.plan.note.trim()));
  }
  sheet.appendChild(encartsGroupes(groupesPresents(p.plan)));

  // Appel du jour : joueurs absents (champ facultatif du plan).
  const absents = (p.plan.absents ?? []).map((x) => (x ?? "").trim()).filter(Boolean);
  if (absents.length > 0) {
    sheet.appendChild(el("p", "pdf-absents", "Absents du jour : " + absents.join(", ")));
  }

  // Accueil facultatif.
  if (terrain.accueil) sheet.appendChild(el("p", "pdf-accueil", "Avant la séance : " + terrain.accueil));

  // Blocs à la suite.
  const blocksWrap = el("div", "pdf-blocks", null);
  for (const [index, b] of terrain.blocs.entries()) {
    const block = el("section", "pdf-block", null);
    const head = b.titre + (b.duree != null ? " · " + b.duree + " min" : " · durée à préciser");
    block.appendChild(el("h3", "pdf-block-head", head));
    const groupesLocaux = p.plan.blocks[index].groups;
    if (groupesLocaux?.length) block.appendChild(encartsGroupes(groupesLocaux));
    if (b.coach) {
      const ch = el("p", "pdf-charge", null);
      ch.appendChild(document.createTextNode("En charge : "));
      ch.appendChild(el("strong", null, b.coach));
      block.appendChild(ch);
    }
    if (b.consigne) block.appendChild(el("p", "pdf-consigne", "Consigne : " + b.consigne));
    for (const t of b.terrains) {
      const terr = el("div", "pdf-terrain", null);
      terr.appendChild(el("h4", "pdf-terrain-groupe", t.groupe));
      for (const r of t.relais) {
        const rel = el("p", null, null);
        rel.appendChild(document.createTextNode(r.min + " min"));
        if (r.coach) {
          rel.appendChild(document.createTextNode(" · Coach : "));
          rel.appendChild(el("strong", null, r.coach));
        } else {
          rel.appendChild(document.createTextNode(" · Coach à attribuer"));
        }
        terr.appendChild(rel);
      }
      block.appendChild(terr);
    }
    // Les rotations mentionnent déjà leurs ateliers sur chaque ligne de groupe.
    if (!b.rotations.length && b.ateliersPerso.length) {
      block.appendChild(el("p", "pdf-affectation", b.ateliersPerso.map(a => a.titre).join(" · ")));
    }
    for (const rotation of b.rotations) {
      block.appendChild(el("h4", "pdf-rotations", rotation.titre));
      for (const ligne of rotation.affectations)
        block.appendChild(el("p", "pdf-affectation", ligne));
    }

    blocksWrap.appendChild(block);
  }
  sheet.appendChild(blocksWrap);

  // Pied de page : provenance / statut du snapshot.
  const foot = el("div", "pdf-foot", null);
  foot.textContent =
    `Proposition n°${p.id} — ${p.valide ? "structure vérifiée" : "structure à corriger"}` +
    ` · fiche générée depuis Rugby Training Library (vue du snapshot immuable).`;
  sheet.appendChild(foot);

  return sheet;
}

function buildAtelier(
  fiche: Fiche | undefined,
  conseils: ConseilCoach[] = []
): HTMLElement {
  if (!fiche) {
    const wrap = el("div", "pdf-atelier", null);
    wrap.appendChild(el("h4", "pdf-atelier-title", "Atelier"));
    wrap.appendChild(el("p", "pdf-atelier-missing", "Fiche non trouvée dans le catalogue."));
    return wrap;
  }
  const wrap = el("div", "pdf-atelier", null);
  const title = el("h4", "pdf-atelier-title", fiche.title);
  if (fiche.state === "INCOMPLETE") {
    title.appendChild(el("span", "pdf-atelier-incomplete", BADGE_LABELS.INCOMPLETE));
  }
  wrap.appendChild(title);

  const rows = ficheRows(fiche);
  for (const r of rows.filter((x) => x.core)) {
    const field = el("div", "pdf-field", null);
    field.appendChild(el("h5", null, r.label));
    field.appendChild(el("p", null, r.value));
    wrap.appendChild(field);
  }
  const others = rows.filter((x) => !x.core);
  if (others.length > 0) {
    const dl = el("div", "pdf-details", null);
    for (const r of others) {
      const line = el("div", null, null);
      const b = el("b", null, r.label + " : ");
      line.appendChild(b);
      line.appendChild(document.createTextNode(r.value));
      dl.appendChild(line);
    }
    wrap.appendChild(dl);
  }

  // Conseils coach (data/coach-cues.json via GET /api/conseils) : l'origine
  // reste lisible sur le papier, comme dans l'app.
  for (const c of conseils) {
    if (!c.success_indicator && !c.coach_observation) continue;
    const origine =
      c.origin === "AI_INFERRED"
        ? "proposition IA"
        : c.origin === "USER_REPORTED"
          ? "observation utilisateur"
          : c.origin;
    const cue = el("div", "pdf-cue", null);
    cue.appendChild(el("h5", null, `Conseil coach — ${origine}`));
    if (c.success_indicator)
      cue.appendChild(el("p", null, `Indice de réussite : ${c.success_indicator}`));
    if (c.coach_observation)
      cue.appendChild(el("p", null, `À observer : ${c.coach_observation}`));
    wrap.appendChild(cue);
  }
  return wrap;
}

// Horodatage lisible (ISO → « 19/11/2026, 14:03 ») — même format que l'app.
function savedLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("fr-FR", { hour12: false });
}

// Nom de fichier lisible (slug du titre), pour la pièce jointe WhatsApp.
function filenameFrom(titre: string): string {
  const slug = (titre || "seance")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60) || "seance";
  return `${slug}.pdf`;
}

// --- Génération : on rend le DOM hors écran, on le capture, on le découpe en
// pages A4, on produit un vrai File. ---

// Aperçu (v1.1 L1) : les pages de la fiche, en images, exactement telles
// qu'elles seront partagées — même DOM (buildSheet), même capture
// (html2canvas, scale 2), même découpage (sliceA4) que generateSessionPdf.
// L'aperçu est la pièce elle-même : rien n'est ajouté ni retiré pour l'écran.
export async function renderSheetPages(
  p: Proposition,
  moi: Moi,
  fiches: Record<string, Fiche>,
  conseils: ConseilCoach[] = []
): Promise<{ pages: { data: string; hPx: number }[]; pageH: number }> {
  // Import dynamique : la lib (lourde) ne se charge qu'ici, jamais côté
  // serveur (composant client).
  const h2c = await import("html2canvas");
  const html2canvas = h2c.default;

  const holder = document.createElement("div");
  holder.className = "pdf-holder";
  const sheet = buildSheet(p, moi, fiches, conseils);
  holder.appendChild(sheet);
  document.body.appendChild(holder);
  try {
    // Logo (facultatif) : attendre son chargement avant la capture ; s'il échoue,
    // buildSheet l'a déjà retiré — l'espace est libéré, la fiche sort quand même.
    const imgs = Array.from(sheet.querySelectorAll("img"));
    await Promise.all(imgs.map((img) =>
      img.complete
        ? Promise.resolve(null)
        : new Promise((r) => {
            img.addEventListener("load", () => r(null));
            img.addEventListener("error", () => r(null));
          })
    ));
    // Un frame pour laisser le navigateur disposer le contenu hors écran.
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const canvas = await html2canvas(sheet, {
      scale: 2,
      backgroundColor: "#ffffff",
      logging: false,
    });
    return {
      pages: sliceA4(canvas),
      pageH: Math.round((canvas.width * 297) / 210),
    };
  } finally {
    holder.remove();
  }
}

// Découpe d'un canvas (ratio A4) en tranches de la hauteur d'une page A4.
function sliceA4(canvas: HTMLCanvasElement): { data: string; hPx: number }[] {
  const pageH = Math.round((canvas.width * 297) / 210); // px de hauteur d'une page A4
  const pages: { data: string; hPx: number }[] = [];
  let y = 0;
  while (y < canvas.height) {
    const h = Math.min(pageH, canvas.height - y);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = h;
    const ctx = slice.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    pages.push({ data: slice.toDataURL("image/jpeg", 0.92), hPx: h });
    y += h;
  }
  return pages;
}

export async function generateSessionPdf(
  p: Proposition,
  moi: Moi,
  fiches: Record<string, Fiche>,
  conseils: ConseilCoach[] = []
): Promise<File> {
  // Import dynamique : la lib (lourde) ne se charge qu'au moment du
  // partage, et jamais côté serveur (composant client).
  const { jsPDF } = await import("jspdf");
  // Une seule voie de rasterisation : aperçu et pièce partagée sont le
  // même rendu (v1.1 L1).
  const { pages, pageH } = await renderSheetPages(p, moi, fiches, conseils);
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  pages.forEach((pg, i) => {
    const hMm = (pg.hPx / pageH) * 297;
    if (i > 0) pdf.addPage();
    pdf.addImage(pg.data, "JPEG", 0, 0, 210, hMm);
  });
  const blob = pdf.output("blob");
  return new File([blob], filenameFrom(terrainDuPlan(p.plan, fiches, p.titre || p.plan.title, p.minutage).titre), {
    type: "application/pdf",
  });
}

// Le partage lui-même (fichier → texte → téléchargement + lien WhatsApp)
// vit dans ./share — ce module ne produit que le PDF.
