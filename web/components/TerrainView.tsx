import { useEffect, useRef, useState } from "react";
import { RUBRIQUES_ATELIER } from "../lib/ateliers";
import { fetchFiche } from "../lib/api";
import { download } from "../lib/share";
import { atelierIdsDuPlan, terrainDuPlan, type FicheTerrain } from "../lib/terrain";
import { conserverTerrain } from "../lib/terrain-offline";
import type { Fiche, SessionPlan } from "../lib/types";

const styles = `
.terrain-sheet{font:1rem/1.5 system-ui,sans-serif;color:#14251e;background:#fff;padding:1rem;max-width:45rem;margin:auto;overflow-wrap:anywhere}
.terrain-sheet *{box-sizing:border-box}
.terrain-sheet h2,.terrain-sheet h3,.terrain-sheet p{margin:.25rem 0 .55rem}
.terrain-sheet h2{font-size:1.55rem;line-height:1.18}
.terrain-sheet h3{font-size:1.12rem}
.terrain-sheet h4{margin:.6rem 0 .2rem}
.terrain-sheet ul{margin:.2rem 0 .8rem;padding-left:1.35rem}
.terrain-sheet details{border-top:2px solid #cddbd1;padding:.5rem 0}
.terrain-sheet summary{cursor:pointer;min-height:44px;padding:.6rem 0;font-weight:700}
.terrain-sheet details[open] summary{color:#145c40}
.terrain-sheet .terrain-metrics{font-weight:650;margin:.7rem 0}
`;

function Feuille({ fiche }: { fiche: FicheTerrain }) {
  const m = fiche.minutage;
  return <article className="terrain-sheet">
    <h2>{fiche.titre}</h2>
    {fiche.equipe && <p>{fiche.equipe}</p>}
    <p className="terrain-metrics">Créneau {m.creneau_min} min · {m.planifie_min} min planifiées · {m.marge_min < 0
      ? -m.marge_min + " min de dépassement" : m.marge_min + " min de marge"} · {m.opposition_min} min d’opposition{m.partiel && " (total partiel)"}</p>
    <p><strong>Effectif de séance</strong> · {fiche.effectif ?? "À préciser"}</p>
    {fiche.groupes.length > 0 && <p>{fiche.groupes.join(" / ")}</p>}
    {fiche.coachs && <p><strong>Éducateurs</strong> · {fiche.coachs}</p>}
    {fiche.objectif && <p><strong>Objectif</strong> · {fiche.objectif}</p>}
    {fiche.accueil && <p><strong>Avant la séance</strong> · {fiche.accueil}</p>}
    {fiche.blocs.map((b, i) => <details name="bloc-terrain" key={i} open={i === 0}>
      <summary>{i + 1}. {b.titre} · {b.duree != null ? b.duree + " min" : "durée à préciser"}</summary>
      {b.groupes.length > 0 && <p><strong>Groupes de cette phase</strong> · {b.groupes.join(" / ")}</p>}
      {b.coach && <p><strong>En charge</strong> · {b.coach}</p>}
      {b.consigne && <p><strong>Consigne</strong> · {b.consigne}</p>}
      {b.terrains.length > 0 && <div className="terrain-terrains">
        {b.terrains.map((t, ti) => <div key={ti}>
          <h4>{t.groupe}</h4>
          <ul>{t.relais.map((r, ri) => <li key={ri}>{r.min} min{r.coach ? " · Coach : " + r.coach : " · Coach à attribuer"}</li>)}</ul>
        </div>)}
      </div>}
      {b.rotations.map((r, ri) => <div key={ri}>
        <h4>{r.titre}</h4>
        <ul>{r.affectations.map((ligne, ai) => <li key={ai}>{ligne}</li>)}</ul>
      </div>)}
      {b.ateliers.map((a, ai) => <div key={ai}><h4>{a.titre}</h4><p>{a.consigne}</p></div>)}
      {b.ateliersPerso.map((a, ai) => {
        const rubriques = RUBRIQUES_ATELIER.filter(({ key }) => a[key]);
        if (b.rotations.length && !rubriques.length) return null;
        return <div key={ai}>
          <h4>{a.titre}</h4>
          {rubriques.map(({ key, label }) => (
            <p key={key} style={{ whiteSpace: "pre-line" }}><strong>{label}</strong> · {a[key]}</p>
          ))}
        </div>;
      })}
    </details>)}
  </article>;
}

type Charge = { ids: string; fiches: Record<string, Fiche>; echecs: number };

export default function TerrainView({ plan }: { plan: SessionPlan | null }) {
  const [charge, setCharge] = useState<Charge | null>(null);
  const [essai, setEssai] = useState(0);
  const [urlLocale, setUrlLocale] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const liste = JSON.stringify(plan ? atelierIdsDuPlan(plan) : []);
  useEffect(() => {
    let actif = true;
    const ids: string[] = JSON.parse(liste);
    void Promise.allSettled(ids.map(fetchFiche)).then((resultats) => {
      if (!actif) return;
      const fiches: Record<string, Fiche> = {};
      let echecs = 0;
      for (const r of resultats) {
        if (r.status === "fulfilled") fiches[r.value.id] = r.value;
        else echecs++;
      }
      setCharge({ ids: liste, fiches, echecs });
    });
    return () => { actif = false; };
  }, [liste, essai]);

  useEffect(() => {
    setUrlLocale(null);
    setMessage("");
  }, [plan, liste]);

  if (!plan) return <p>Choisissez une séance dans « Mes séances » pour ouvrir sa fiche terrain.</p>;
  const pret = charge?.ids === liste;
  const fiche = terrainDuPlan(plan, pret ? charge.fiches : {});

  const html = () => {
    if (!ref.current) throw new Error("Fiche indisponible.");
    // Le DOM React ne contient que la projection publique échappée, sans plan JSON.
    return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiche terrain rugby</title><style>' +
      styles + '</style></head><body>' + ref.current.innerHTML + '</body></html>';
  };
  const exporter = () => {
    download(new File([html()], "seance-terrain.html", { type: "text/html;charset=utf-8" }));
    setMessage("Ouvrez seance-terrain.html depuis vos téléchargements, même en mode avion.");
  };
  const conserver = async () => {
    setEnCours(true);
    try {
      if (!window.isSecureContext || !("serviceWorker" in navigator) || !("caches" in window)) {
        exporter();
        return;
      }
      const url = await conserverTerrain(html());
      setUrlLocale(url);
      setMessage("Ouvrez la copie puis ajoutez-la aux favoris pour la retrouver en mode avion.");
    } catch {
      exporter();
    } finally { setEnCours(false); }
  };
  return <section aria-label="Fiche terrain">
    <style>{styles}</style>
    <div className="check-actions">
      <button className="apply-btn" disabled={!pret || enCours} onClick={() => void conserver()}>
        {enCours ? "Enregistrement…" : "Garder sur ce téléphone"}
      </button>
      <button className="reset-btn" disabled={!pret} onClick={exporter}>Télécharger la fiche HTML</button>
    </div>
    {!pret && <p role="status">Chargement des consignes…</p>}
    {pret && charge.echecs > 0 && <p role="status">Certaines fiches sont indisponibles. <button onClick={() => setEssai((v) => v + 1)}>Réessayer</button></p>}
    <p role="status">{message}</p>
    {urlLocale && <p><a href={urlLocale}>Ouvrir la copie hors ligne</a></p>}
    <div ref={ref}><Feuille fiche={fiche} /></div>
  </section>;
}
