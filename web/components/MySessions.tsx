import { useEffect, useRef, useState } from "react";
import {
  chargerBrouillon, chargerProposition, listerBrouillons, listerPropositions,
  supprimerBrouillon, supprimerProposition,
  type BrouillonRef, type Moi, type PropositionRef,
} from "../lib/auth";
import { clearDraft, duplicateSession, listDrafts, loadDraft, newSession, parseImport, recoverLegacyDraft } from "../lib/draft";
import { modelePartage } from "../lib/terrain";
import { download } from "../lib/share";
import ProposalPdf from "./ProposalPdf";
import type { SessionPlan } from "../lib/types";

interface Props {
  moi: Moi | null;
  onOpen: (plan?: SessionPlan, fromAccount?: boolean) => void;
  onTerrain: (plan: SessionPlan) => void;
}

function savedTime(value: string) {
  return new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export default function MySessions({ moi, onOpen, onTerrain }: Props) {
  const [local, setLocal] = useState(() => listDrafts(moi?.login ?? null));
  const [showAll, setShowAll] = useState(false);
  const [drafts, setDrafts] = useState<BrouillonRef[]>([]);
  const [proposals, setProposals] = useState<PropositionRef[]>([]);
  const [loading, setLoading] = useState(Boolean(moi));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errorMessage = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorMessage.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const active = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    if (moi) {
      Promise.all([listerBrouillons(), listerPropositions()])
        .then(([d, p]) => {
          if (!cancelled) { setDrafts(d); setProposals(p); }
        })
        .catch((e: Error) => { if (!cancelled) setError(e.message); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }
    return () => { cancelled = true; active.current = false; };
  }, [moi]);

  async function fromAccount(get: () => Promise<{plan: SessionPlan}>, use: (plan: SessionPlan) => void) {
    setBusy(true);
    setError("");
    try {
      const { plan } = await get();
      if (active.current) use(plan);
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "Séance indisponible.");
    } finally {
      if (active.current) setBusy(false);
    }
  }

  function resumeAccount(plan: SessionPlan) {
    if (!moi) return;
    const localCopy = loadDraft(moi.login, plan.id);
    if (localCopy && JSON.stringify(localCopy.plan) !== JSON.stringify(plan) &&
        !window.confirm("Remplacer la copie différente de ce téléphone par la version du compte ?")) return;
    recoverLegacyDraft(plan, moi.login);
    onOpen(plan, true);
  }

  // Lot confort mobile 3 : suppression individuelle, confirmée par le titre
  // (et le numéro pour une proposition). En cas d'échec réseau l'élément
  // reste visible et l'action demeure réessayable.
  function removeLocal(id: string) {
    if (!window.confirm("Supprimer cette copie de ce téléphone ? Une version enregistrée sur le compte n'est pas touchée.")) return;
    clearDraft(moi?.login ?? null, id);
    setLocal(listDrafts(moi?.login ?? null));
  }

  async function removeAccountDraft(ref: BrouillonRef) {
    if (!window.confirm(`Supprimer le brouillon « ${ref.titre} » du compte ?`)) return;
    setBusy(true);
    setError("");
    try {
      await supprimerBrouillon(ref.id);
      if (active.current) setDrafts(d => d.filter(x => x.id !== ref.id));
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "Suppression impossible.");
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function removeProposal(ref: PropositionRef) {
    if (!window.confirm(`Supprimer la proposition n°${ref.id} « ${ref.titre} » ? Les copies et variantes déjà créées restent indépendantes.`)) return;
    setBusy(true);
    setError("");
    try {
      await supprimerProposition(ref.id);
      if (active.current) setProposals(p => p.filter(x => x.id !== ref.id));
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "Suppression impossible.");
    } finally {
      if (active.current) setBusy(false);
    }
  }

  return (
    <section className="my-sessions">
      <div className="sessions-heading">
        <h2>Mes séances</h2>
        <button className="primary-action" onClick={() => onOpen()}>Nouvelle séance</button>
      </div>
      <button className="tag-suggestion" onClick={() => fileInput.current?.click()}>Importer une séance</button>
      <input type="file" accept=".json,application/json" hidden ref={fileInput} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        try {
          const plan = parseImport(await file.text());
          if (!plan) throw new Error("Choisissez une séance JSON exportée depuis l’application.");
          if (active.current) onOpen(newSession(plan));
        } catch (e) {
          if (active.current) setError(e instanceof Error ? e.message : "Lecture du fichier impossible.");
        }
      }}/>
      {error && <p ref={errorMessage} role="alert">{error}</p>}
      <h3>Sur ce téléphone</h3>
      {local.length === 0 && <p>Aucun brouillon enregistré sur cet appareil.</p>}
      {local.map(({plan, saved_at}) => (
        <article className="session-item" key={plan.id}>
          <h4>{plan.title}</h4>
          <small>Modifié le {savedTime(saved_at)}</small>
          <div className="session-actions">
            <button onClick={() => onOpen(plan)}>Reprendre</button>
            <button onClick={() => onOpen(duplicateSession(plan))}>Dupliquer</button>
            <button onClick={() => onTerrain(plan)}>Vue terrain</button>
            <button className="danger" onClick={() => removeLocal(plan.id)}>Supprimer de ce téléphone</button>
          </div>
        </article>
      ))}
      <h3>Sur mon compte</h3>
      {!moi && <a href="/connexion?retour=seances">Se connecter pour retrouver mes séances</a>}
      {loading && <p role="status">Chargement des séances…</p>}
      {moi && !loading && !error && !drafts.length && !proposals.length && <p>Aucune séance enregistrée sur ce compte.</p>}
      {drafts.map(ref => (
        <article className="session-item" key={ref.id}>
          <h4>{ref.titre}</h4>
          <small>Brouillon enregistré le {savedTime(ref.saved_at)}</small>
          <div className="session-actions">
            <button disabled={busy} onClick={() => void fromAccount(() => chargerBrouillon(ref.id), resumeAccount)}>Reprendre</button>
            <button disabled={busy} onClick={() => void fromAccount(() => chargerBrouillon(ref.id), p => onOpen(duplicateSession(p)))}>Dupliquer</button>
            <button disabled={busy} onClick={() => void fromAccount(() => chargerBrouillon(ref.id), onTerrain)}>Vue terrain</button>
            <button className="danger" disabled={busy} onClick={() => void removeAccountDraft(ref)}>Supprimer le brouillon</button>
          </div>
        </article>
      ))}
      {proposals.length > 0 && (
      <details className="propositions-block">
      <summary>Propositions enregistrées ({proposals.length})</summary>
      {(showAll ? proposals : proposals.slice(0, 5)).map(ref => (
        <article className="session-item" key={ref.id}>
          <h4>{ref.titre}</h4>
          <small>Proposition n°{ref.id} du {savedTime(ref.saved_at)}</small>
          <div className="session-actions">
            {ref.valide && <button disabled={busy} onClick={() => void fromAccount(() => chargerProposition(ref.id), plan => {
              const content = JSON.stringify(modelePartage(plan, ref.id), null, 2);
              download(new File([content], `modele-seance-${ref.id}.json`, {type: "application/json"}));
            })}>Exporter un modèle réutilisable</button>}
            {moi && <ProposalPdf moi={moi} proposition={ref} disabled={busy}/>}
            <button disabled={busy} onClick={() => void fromAccount(() => chargerProposition(ref.id), onTerrain)}>Vue terrain</button>
            <button disabled={busy} onClick={() => void fromAccount(() => chargerProposition(ref.id), p => onOpen(duplicateSession(p, ref.id)))}>Utiliser comme base</button>
            <button className="danger" disabled={busy} onClick={() => void removeProposal(ref)}>Supprimer la proposition</button>
          </div>
        </article>
      ))}
      {proposals.length > 5 && (
        <button className="load-more-btn" onClick={() => setShowAll(v => !v)}>
          {showAll ? "Réduire la liste" : `Afficher les ${proposals.length} propositions`}
        </button>
      )}
      </details>
      )}
    </section>
  );
}
