import { useEffect, useMemo, useRef, useState } from "react";
import type { Card, CatalogueView, Fiche, SessionPlan } from "../lib/types";
import { fetchCatalogue, fetchFiche } from "../lib/api";
import { confirmerDeconnexion, fetchMoi, seDeconnecter, type Moi } from "../lib/auth";
import { appliquerThemeClub } from "../lib/theme";
import { consommerPrefill, type PrefillPayload } from "../lib/prefill";
import { loadDraft, prepareGuestTransfer } from "../lib/draft";
import CatalogueBrowser from "../components/CatalogueBrowser";
import FicheDetail from "../components/FicheDetail";
import SessionBuilder from "../components/SessionBuilder";
import MySessions from "../components/MySessions";
import TerrainView from "../components/TerrainView";
import WorkspaceNav from "../components/WorkspaceNav";

const catalogue = "ateliers";
function readRoute() {
  const part = window.location.hash.slice(1);
  return /^(ateliers|seances|preparer|terrain|fiche\/[\w.-]+)$/.test(part) ? part : catalogue;
}
function go(part: string) {
  if (readRoute() !== part) window.location.hash = part;
}

export default function Home() {
  const [route, setRoute] = useState(catalogue);
  const [view, setView] = useState<CatalogueView | null>(null);
  const [loadError, setLoadError] = useState("");
  const [moi, setMoi] = useState<Moi | null>(null);
  const [ready, setReady] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [details, setDetails] = useState<Fiche | null>(null);
  const [ficheError, setFicheError] = useState("");
  const [editor, setEditor] = useState<{key:number, plan?:SessionPlan, fromAccount?:boolean, fresh?:boolean, prefill?:PrefillPayload} | null>(null);
  const [activePlan, setActivePlan] = useState<SessionPlan | null>(null);
  const [terrain, setTerrain] = useState<SessionPlan | null>(null);
  const [chosen, setChosen] = useState<Card | null>(null);
  const [picking, setPicking] = useState(false);
  const choose = useRef<((c: Card) => void) | null>(null);
  const editorCount = useRef(0);
  const scrolls = useRef(new Map<string, number>());
  const ficheId = route.startsWith("fiche/") ? route.slice(6) : null;

  useEffect(() => {
    let live = true;
    let previous = readRoute();
    setRoute(previous);
    const changed = () => {
      const current = readRoute();
      scrolls.current.set(previous, window.scrollY);
      previous = current;
      if (current !== catalogue && !current.startsWith("fiche/")) {
        choose.current = null;
        setPicking(false);
      }
      setRoute(current);
    };
    window.addEventListener("hashchange", changed);
    fetchCatalogue().then(v => { if (live) setView(v); })
      .catch((e: Error) => { if (live) setLoadError(e.message); });
    fetchMoi().then(m => {
      if (!live) return;
      setMoi(m);
      const prefill = consommerPrefill(m?.login ?? null);
      if (prefill) {
        setEditor({key: ++editorCount.current, fresh: true, prefill});
        go("preparer");
      }
    }).catch(() => {
      if (live) setAccountError("Compte inaccessible. Seules les données invitées sont disponibles.");
    }).finally(() => { if (live) setReady(true); });
    return () => { live = false; window.removeEventListener("hashchange", changed); };
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => window.scrollTo(0, scrolls.current.get(route) ?? 0));
    return () => cancelAnimationFrame(frame);
  }, [route]);

  useEffect(() => {
    if (!ficheId) return;
    let live = true;
    setDetails(null);
    setFicheError("");
    fetchFiche(ficheId).then(f => { if (live) setDetails(f); })
      .catch((e: Error) => { if (live) setFicheError(e.message); });
    return () => { live = false; };
  }, [ficheId]);

  useEffect(() => {
    if (ready && route === "preparer" && !editor) {
      setEditor({key: ++editorCount.current, plan: loadDraft(moi?.login ?? null)?.plan});
    }
  }, [route, ready, editor, moi]);

  useEffect(() => {
    try { if (localStorage.getItem("rtrl-theme") === "dark") setTheme("dark"); } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    appliquerThemeClub(moi?.theme ?? null);
  }, [moi, theme]);

  const {tagLabels, titles} = useMemo(() => ({
    tagLabels: Object.fromEntries((view?.tag_taxonomy.tags ?? []).map(t => [t.id, t.label])),
    titles: Object.fromEntries((view?.cards ?? []).map(c => [c.id, c.title])),
  }), [view]);

  function start(plan?: SessionPlan, fromAccount = false) {
    setChosen(null);
    setEditor({key: ++editorCount.current, plan, fromAccount, fresh: !plan});
    setActivePlan(plan ?? null);
    scrolls.current.delete("preparer");
    go("preparer");
  }
  function useCard(id: string) {
    const card = view?.cards.find(c => c.id === id);
    if (!card || !ready) return;
    if (choose.current) {
      choose.current(card);
      choose.current = null;
      setPicking(false);
    } else {
      if (!editor) start(loadDraft(moi?.login ?? null)?.plan);
      setChosen(card);
    }
    go("preparer");
  }
  function openTerrain(plan: SessionPlan) {
    setTerrain(plan);
    scrolls.current.delete("terrain");
    go("terrain");
  }
  async function logout() {
    if (!moi || !confirmerDeconnexion(moi.login)) return;
    try { await seDeconnecter(moi.login); window.location.replace("/"); }
    catch (e) { setAccountError(e instanceof Error ? e.message : "Déconnexion impossible."); }
  }

  const section = route === catalogue || ficheId ? "ateliers" : "seances";
  const displayedFiche = details?.id === ficheId ? details : null;
  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title-row">
          {ficheId && <button className="back-btn" onClick={() => go(catalogue)} aria-label="Retour au catalogue">←</button>}
          {moi?.theme?.logo && <img className="app-logo" src={moi.theme.logo} alt="Logo du club" />}
          <h1 className="app-title">{route === "preparer" ? "Préparer ma séance" : route === "terrain" ? "Vue terrain" : "Rugby Training Library"}</h1>
          {moi ? <button className="compte-logout" onClick={() => void logout()} aria-label={`Se déconnecter (${moi.login})`}>Se déconnecter</button>
            : <a className="compte-link" onClick={event => {
              if (route !== "preparer" || !activePlan || !prepareGuestTransfer(activePlan)) return;
              event.preventDefault();
              window.location.assign("/connexion?retour=brouillon");
            }} href={section === "seances" ? "/connexion?retour=seances" : "/connexion"}>Espace coach</a>}
          <button className="theme-btn" aria-label={theme === "light" ? "Passer en thème sombre" : "Passer en thème clair"} onClick={() => {
            const next = theme === "light" ? "dark" : "light";
            setTheme(next);
            try { localStorage.setItem("rtrl-theme", next); } catch {}
          }}>{theme === "light" ? "🌙" : "☀️"}</button>
        </div>
        <WorkspaceNav active={section}/>
      </header>
      <main className="app-main">
        {accountError && <p role="status">{accountError}</p>}
        <div hidden={route !== catalogue}>
          {picking && <p className="return-editor"><button onClick={() => go("preparer")}>Annuler le choix et revenir à la séance</button></p>}
          <CatalogueBrowser view={view} loadError={loadError} tagLabels={tagLabels}
            onOpen={id => go("fiche/" + id)} onUse={useCard}/>
        </div>
        {ficheId && (
          <>
            <FicheDetail fiche={displayedFiche} tagLabels={tagLabels} error={ficheError || null}
              onOpenRelated={id => go("fiche/" + id)} cardTitles={titles}/>
            {displayedFiche && <div className="bottom-cta">
              {activePlan && <small>{activePlan.title}</small>}
              <button disabled={!ready || !view} onClick={() => useCard(ficheId)}>
                {picking ? "Choisir cet atelier" : "Ajouter à ma séance"}
              </button>
            </div>}
          </>
        )}
        {route === "seances" && ready && <MySessions moi={moi} onOpen={start} onTerrain={openTerrain}/>}
        {editor && ready && <div hidden={route !== "preparer"}>
          <SessionBuilder key={editor.key} view={view} moi={moi} prefill={editor.prefill ?? null}
            initialDraft={editor.plan} initialFromAccount={editor.fromAccount} fresh={editor.fresh} chosenExercise={chosen}
            onConsumeExercise={() => setChosen(null)} onPlanChange={setActivePlan}
            onBrowseExercises={fn => { choose.current = fn; setPicking(true); go(catalogue); }}
            onTerrain={openTerrain}/>
        </div>}
        {route === "terrain" && ready && <TerrainView plan={terrain ?? activePlan ?? loadDraft(moi?.login ?? null)?.plan ?? null}/>}
        {!ready && section === "seances" && <p role="status">Ouverture de votre espace…</p>}
      </main>
      {route === catalogue && !picking && <div className="bottom-cta">
        <button disabled={!ready} onClick={() => start()}>Nouvelle séance</button>
      </div>}
    </div>
  );
}
