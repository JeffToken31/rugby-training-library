import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { bibliothequesPourSeance, copierAtelier, RUBRIQUES_ATELIER } from "../lib/ateliers";
import { creerAtelier, listerAteliers, listerBibliotheques } from "../lib/auth";
import type { AtelierEquipe, BibliothequeEquipe, Moi } from "../lib/auth";
import { fold, selectCards } from "../lib/filter";
import { BADGE_LABELS, cardDurationLabel } from "../lib/format";
import type { ExerciseChoice } from "../lib/session-edit";
import type { AtelierPerso, Card, CatalogueView, SessionPlan } from "../lib/types";
import ExerciseMedia from "./ExerciseMedia";
import Sheet from "./Sheet";
import styles from "./ExercisePicker.module.css";

const BADGE_CLASS: Record<string, string> = {
  INCOMPLETE: "badge-red",
  PROPOSED_OBJECTIVE: "badge-amber",
  REPORTED_OBSERVATION: "badge-slate",
};

const exemples = {
  objectif: "Se replacer vite en soutien",
  organisation: "Deux files, un couloir de 10 × 5 m",
  deroulement: "Départ, enchaînement, changement de rôle…",
  consignes: "Les points à rappeler aux joueurs",
  materiel: "4 plots, 2 ballons…",
};

type Scope = "station" | "round";
type Props = {
  view: CatalogueView | null;
  moi: Moi | null;
  team: SessionPlan["team"];
  rotation: boolean;
  current?: AtelierPerso;
  onClose: () => void;
  onPick: (choice: ExerciseChoice, scope: Scope) => void;
  onBrowse?: (onChoose: (card: Card) => void) => void;
};

function teamLabel(b: BibliothequeEquipe) {
  return [b.nom, b.categorie].filter(Boolean).join(" · ");
}

export default function ExercisePicker({ view, moi, team, rotation, current, onClose, onPick, onBrowse }: Props) {
  const [scope, setScope] = useState<Scope>("station");
  const [query, setQuery] = useState("");
  const [libraries, setLibraries] = useState<BibliothequeEquipe[] | null>(moi?.club ? null : []);
  const [libraryId, setLibraryId] = useState("");
  const [items, setItems] = useState<AtelierEquipe[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState<AtelierPerso | null>(null);
  const [editing, setEditing] = useState(false);
  const [saveForTeam, setSaveForTeam] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const club = moi?.club;
    if (!club) return;
    let live = true;
    listerBibliotheques().then(all => {
      if (!live) return;
      const available = bibliothequesPourSeance(all, team, club);
      setLibraries(available);
      if (available.length === 1) setLibraryId(available[0].id);
    }).catch(() => {
      if (!live) return;
      setLibraries([]);
      setLoadError("Équipes indisponibles. Vous pouvez créer un atelier pour cette séance.");
    });
    return () => { live = false; };
  }, [moi, team]);

  useEffect(() => {
    if (!libraryId) return;
    let live = true;
    listerAteliers(libraryId).then(list => {
      if (live) setItems(list);
    }).catch(() => {
      if (live) setLoadError("Impossible de charger les ateliers de l’équipe. Rouvrez ce panneau pour réessayer.");
    });
    return () => { live = false; };
  }, [libraryId]);

  function openForm(existing?: AtelierPerso) {
    setForm(existing ?? { titre: query.trim().slice(0, 100) });
    setEditing(!!existing);
    setSaveForTeam(!existing);
    setError("");
    requestAnimationFrame(() => {
      titleRef.current?.closest("dialog")?.scrollTo(0, 0);
      titleRef.current?.focus({ preventScroll: true });
    });
  }

  const library = libraries?.find(b => b.id === libraryId);
  const share = !!library && saveForTeam;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form || saving) return;
    if (!form.titre.trim()) {
      setError("Donnez un nom à votre atelier.");
      titleRef.current?.focus();
      return;
    }
    const atelier = copierAtelier(form);
    if (!share || !library) {
      onPick(atelier, scope);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await creerAtelier(library.id, atelier);
      onPick(saved, scope);
    } catch (e) {
      setSaving(false);
      const uncertain = e instanceof TypeError || e instanceof DOMException;
      if (uncertain) setSaveForTeam(false);
      setError(uncertain
        ? "Enregistrement non confirmé. Ajoutez l’atelier à la séance et vérifiez la liste de l’équipe avant de le renvoyer."
        : (e instanceof Error ? e.message : "Enregistrement impossible.") +
          " Réessayez ou décochez le partage pour garder cet atelier dans la séance.");
    }
  }

  const destination = libraries && libraries.length > 1 && (
    <label className="field">
      <span className="field-label">Ateliers de l’équipe</span>
      <select className="select-input" value={libraryId} disabled={saving}
        onChange={event => {
          setItems(null);
          setLoadError("");
          setLibraryId(event.target.value);
          setSaveForTeam(!editing);
        }}>
        <option value="">Choisir une équipe…</option>
        {libraries.map(b => <option key={b.id} value={b.id}>{teamLabel(b)}</option>)}
      </select>
    </label>
  );

  const terms = fold(query).split(" ").filter(Boolean);
  const matches = !form && library ? items?.filter(a => {
    const text = fold([a.titre, ...RUBRIQUES_ATELIER.map(({key}) => a[key])].join(" "));
    return terms.every(t => text.includes(t));
  }) : [];
  const cards = form ? [] : selectCards(view?.cards ?? [], {
    tags: view?.tag_taxonomy.tags, query, includeIncomplete: true,
  });

  return (
    <Sheet title={form ? editing ? "Adapter cet atelier" : "Créer un atelier" : "Choisir un atelier"}
      onClose={() => { if (!saving) onClose(); }} className={styles.sheet}>
      <div className={styles.stack}>
        {rotation && <label className="field">
          <span className="field-label">Appliquer le choix à</span>
          <select className="select-input" value={scope} disabled={saving}
            onChange={e => setScope(e.target.value as Scope)}>
            <option value="station">Cette station, toutes les rotations</option>
            <option value="round">Cette rotation uniquement</option>
          </select>
        </label>}
        {form ? (
          <form onSubmit={submit} className={styles.stack}>
            <label className="field">
              <span className="field-label">Nom de l’atelier (obligatoire)</span>
              <input ref={titleRef} className="text-input" required maxLength={100} disabled={saving}
                placeholder="Ex. Le relais des couleurs" value={form.titre}
                onChange={e => { setError(""); setForm({...form, titre: e.target.value}); }} />
            </label>
            <details className={styles.details} open={editing || undefined}>
              <summary>Détails de l’atelier <span>Facultatif</span></summary>
              <div className={styles.stack}>
                {RUBRIQUES_ATELIER.map(({key, label}) => (
                  <label className="field" key={key}>
                    <span className="field-label">{label}</span>
                    <textarea className="text-input" rows={key === "deroulement" ? 3 : 2}
                      value={form[key] ?? ""} placeholder={exemples[key]} maxLength={1000} disabled={saving}
                      onChange={e => setForm({...form, [key]: e.target.value})} />
                  </label>
                ))}
              </div>
            </details>
            {destination}
            {loadError && <p role="status" className={styles.hint}>{loadError}</p>}
            {library ? (
              <label className={styles.sharing}>
                <input type="checkbox" checked={saveForTeam} disabled={saving}
                  onChange={e => { setError(""); setSaveForTeam(e.target.checked); }} />
                <span><strong>{editing ? "Créer une nouvelle fiche pour l’équipe" : "Garder aussi pour l’équipe"}</strong>
                  <span>{[moi?.club, teamLabel(library)].join(" · ")}</span>
                  {share && <small>Réutilisable par les coachs. Évitez les noms de joueurs.</small>}
                </span>
              </label>
            ) : !loadError && <p className={styles.hint} role="status">
              {libraries === null ? "Chargement des équipes…" :
                libraries.length ? "Choisissez une équipe pour y conserver cet atelier, ou ajoutez-le seulement à la séance." :
                !moi?.club ? "Cet atelier restera dans la séance. Un compte avec club et équipe permet de le réutiliser." :
                "Cet atelier restera dans la séance. Vérifiez votre équipe dans « Mon équipe » pour le réutiliser."}
            </p>}
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <div className="sheet-footer">
              <button type="button" className="reset-btn" disabled={saving}
                onClick={() => { setForm(null); setEditing(false); }}>Retour</button>
              <button className="apply-btn" type="submit" disabled={saving || libraries === null}>
                {saving ? "Enregistrement…" : editing ? "Appliquer" : "Ajouter à la séance"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <button type="button" className="apply-btn" onClick={() => openForm()}>+ Créer un atelier</button>
            {current && <button className="filters-btn" onClick={() => openForm(current)}>
              Adapter « {current.titre} » pour la séance
            </button>}
            <input className="search-input" type="search" placeholder="Rechercher un atelier…"
              aria-label="Rechercher un exercice" value={query} onChange={e => setQuery(e.target.value)} />
            {destination}
            {loadError && <p className={styles.hint} role="status">{loadError}</p>}
            {library && <section className={styles.library}>
              <h3>Ateliers de l’équipe <span>{teamLabel(library)}</span></h3>
              {!loadError && !matches && <p className={styles.hint} role="status">Chargement…</p>}
              {matches?.length === 0 && <p className={styles.hint}>{items?.length
                ? "Aucun atelier de l’équipe ne correspond."
                : "Créez un premier atelier pour le retrouver ici."}</p>}
              {matches?.map(a => (
                <div key={a.id} className={styles.teamItem}>
                  <button type="button" className="picker-row" onClick={() => onPick(a, scope)}>
                    <strong>{a.titre}</strong>
                    {a.objectif && <span className={styles.excerpt}>{a.objectif}</span>}
                  </button>
                  {RUBRIQUES_ATELIER.some(({key}) => a[key]) && (
                    <details>
                      <summary>Voir la fiche</summary>
                      {RUBRIQUES_ATELIER.map(({key, label}) => a[key] && (
                        <p key={key}><strong>{label}</strong> · {a[key]}</p>
                      ))}
                    </details>
                  )}
                </div>
              ))}
            </section>}
            <section>
              <div className={styles.heading}>
                <h3>Catalogue</h3>
                {onBrowse && <button type="button" className="filters-btn" onClick={() => {
                  onClose();
                  onBrowse(card => onPick(card.id, scope));
                }}>Fiches et filtres</button>}
              </div>
              <div className="picker-list">
                {cards.length === 0 && <p className="picker-empty">{view
                  ? "Aucun exercice ne correspond." : "Catalogue indisponible."}</p>}
                {cards.map(c => (
                  <div className="picker-item" key={c.id}>
                    <button className="picker-row" onClick={() => onPick(c.id, scope)}>
                      <span className="card-title">{c.title}</span>
                      <span className="picker-meta">
                        {BADGE_LABELS[c.state] && (
                          <span className={"badge " + BADGE_CLASS[c.state]}>{BADGE_LABELS[c.state]}</span>
                        )}
                        {cardDurationLabel(c.planning_min_seconds, c.planning_max_seconds, c.duration_status)}
                      </span>
                    </button>
                    <ExerciseMedia card={c} compact />
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </Sheet>
  );
}
