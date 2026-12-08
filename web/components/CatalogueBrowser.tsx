import { useMemo, useState } from "react";
import type { CatalogueView } from "../lib/types";
import { findMatchingTag, selectCards } from "../lib/filter";
import CatalogCard from "./CatalogCard";
import FiltersSheet from "./FiltersSheet";

const PAGE = 30;

interface Props {
  view: CatalogueView | null;
  loadError: string | null;
  onOpen: (id: string) => void;
  onUse: (id: string) => void;
  tagLabels: Record<string, string>;
}

export default function CatalogueBrowser({ view, loadError, onOpen, onUse, tagLabels }: Props) {
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [match, setMatch] = useState<"all" | "any">("all");
  const [warmupOnly, setWarmupOnly] = useState(false);
  // Défaut produit (décision coach 2026-11-18) : les fiches incomplètes sont
  // affichées avec leur badge d'état ; l'interrupteur sert à les masquer.
  const [showIncomplete, setShowIncomplete] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE);

  const cards = view?.cards ?? [];
  // Couverture réelle du corpus par tag (fiches incomplètes comprises) :
  // un tag « Placage (1) » montre la vérité du catalogue, pas un filtre en panne.
  const tagCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of cards) for (const t of c.tag_ids) m[t] = (m[t] ?? 0) + 1;
    return m;
  }, [cards]);

  const filtered = useMemo(
    () =>
      selectCards(cards, {
        tags: view?.tag_taxonomy.tags,
        query,
        tagIds: selectedTags,
        match,
        includeIncomplete: showIncomplete,
        usage: warmupOnly ? "WARMUP" : null,
      }),
    [cards, view, query, selectedTags, match, showIncomplete, warmupOnly]
  );

  // Fiches masquées uniquement par l'interrupteur « incomplètes » : sert à
  // l'état vide honnête (« 1 fiche incomplète correspond — l'afficher ? »).
  const hiddenIncomplete = useMemo(() => {
    if (showIncomplete || filtered.length > 0) return 0;
    const withAll = selectCards(cards, {
      tags: view?.tag_taxonomy.tags,
      query,
      tagIds: selectedTags,
      match,
      includeIncomplete: true,
      usage: warmupOnly ? "WARMUP" : null,
    });
    return withAll.length - filtered.length;
  }, [cards, view, query, selectedTags, match, showIncomplete, warmupOnly, filtered.length]);

  const shown = filtered.slice(0, visibleCount);

  const toggleTag = (id: string) =>
    setSelectedTags((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const resetFilters = () => {
    setSelectedTags([]);
    setMatch("all");
    setWarmupOnly(false);
    setShowIncomplete(true); // retour au défaut produit : tout afficher
    setQuery("");
  };

  const filtersActive =
    selectedTags.length > 0 || warmupOnly || !showIncomplete || query.trim() !== "";

  const exactTag = findMatchingTag(query, view?.tag_taxonomy.tags ?? []);
  return (
    <section aria-label="Catalogue des ateliers">
      <div className="catalogue-tools">
        <input
          className="search-input"
          type="search"
          placeholder="Titre, compétence ou forme de jeu…"
          aria-label="Rechercher un exercice"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(PAGE);
          }}
        />
        <div className="toolbar-row">
          <button
            className="filters-btn"
            aria-expanded={filtersOpen}
            aria-haspopup="dialog"
            onClick={() => setFiltersOpen(true)}
          >
            Filtres{selectedTags.length > 0 ? ` (${selectedTags.length})` : ""}
          </button>
          <span className="count" aria-live="polite">
            {view ? `${filtered.length} fiche${filtered.length > 1 ? "s" : ""}` : "…"}
          </span>
        </div>

        {exactTag && !selectedTags.includes(exactTag.id) && (
          <button className="tag-suggestion" onClick={() => {
            setSelectedTags(tags => [...tags, exactTag.id]); setQuery(""); setVisibleCount(PAGE);
          }}>Filtrer par {exactTag.label}</button>
        )}
      </div>
      {loadError ? (
          <div className="empty">
            <h2>Catalogue indisponible</h2>
            <p>{loadError}</p>
          </div>
        ) : !view ? (
          <>
            <div className="skeleton skeleton-line" style={{ width: "60%" }} />
            <div className="skeleton skeleton-line" style={{ width: "40%" }} />
            {[0, 1, 2, 3].map((i) => (
              <div className="skeleton skeleton-card" key={i} />
            ))}
          </>
        ) : filtered.length === 0 ? (
          <div className="empty">
            <h2>Aucun résultat</h2>
            {hiddenIncomplete > 0 && (
              <>
                <p>
                  {hiddenIncomplete === 1
                    ? "1 fiche incomplète correspond à ces critères mais est masquée par l'interrupteur « Afficher les fiches incomplètes »."
                    : `${hiddenIncomplete} fiches incomplètes correspondent à ces critères mais sont masquées par l'interrupteur « Afficher les fiches incomplètes ».`}
                </p>
                <button className="load-more-btn" onClick={() => setShowIncomplete(true)}>
                  Inclure les fiches incomplètes
                </button>
              </>
            )}
            <p>
              {hiddenIncomplete === 0 &&
                (filtersActive
                  ? "Aucune fiche ne correspond à ces critères."
                  : "Le catalogue est vide.")}
            </p>
            <button className="load-more-btn" onClick={resetFilters}>
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          <>
            {shown.map((card) => (
              <CatalogCard key={card.id} card={card} tagLabels={tagLabels} onOpen={onOpen} onUse={onUse} />
            ))}
            {filtered.length > shown.length && (
              <button className="load-more-btn" onClick={() => setVisibleCount((n) => n + PAGE)}>
                Continuer ({filtered.length - shown.length} restante{filtered.length - shown.length > 1 ? "s" : ""})
              </button>
            )}
          </>
        )}
      {filtersOpen && (
        <FiltersSheet
          tags={view?.tag_taxonomy?.tags ?? []}
          tagCounts={tagCounts}
          selectedTags={selectedTags}
          onToggleTag={toggleTag}
          warmupOnly={warmupOnly}
          onToggleWarmup={() => setWarmupOnly((v) => !v)}
          showIncomplete={showIncomplete}
          onToggleIncomplete={() => setShowIncomplete((v) => !v)}
          match={match}
          onMatch={setMatch}
          count={filtered.length}
          onReset={resetFilters}
          onApply={() => {
            setVisibleCount(PAGE);
            setFiltersOpen(false);
          }}
        />
      )}

    </section>
  );
}
