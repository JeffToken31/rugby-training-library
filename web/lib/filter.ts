import type { Card, Tag } from "./types";

// Même normalisation que backend.catalogue.fold, y compris les apostrophes de clavier mobile.
export function fold(text: string | null | undefined): string {
  return (text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae")
    .replace(/[’‘']/g, " ").replace(/\s+/g, " ").trim();
}

export function findMatchingTag(query: string, tags: Tag[]): Tag | undefined {
  const value = fold(query);
  return value ? tags.find((tag) => fold(tag.label) === value) : undefined;
}

export interface FilterOptions {
  query?: string;
  tags?: Tag[];
  tagIds?: string[];
  match?: "all" | "any";
  includeIncomplete?: boolean;
  usage?: string | null;
}

export function selectCards(cards: Card[], opts: FilterOptions = {}): Card[] {
  const wanted = (opts.tagIds ?? []).filter(Boolean);
  const match = opts.match ?? "all";
  const terms = fold(opts.query).split(" ").filter(Boolean);
  const labels = new Map((opts.tags ?? []).map((tag) => [tag.id, tag.label]));
  return cards.filter((card) => {
    if (!opts.includeIncomplete && !card.default_visible) return false;
    if (opts.usage && !card.session_uses.includes(opts.usage)) return false;
    if (wanted.length && match === "all" && !wanted.every((id) => card.tag_ids.includes(id))) return false;
    if (wanted.length && match === "any" && !wanted.some((id) => card.tag_ids.includes(id))) return false;
    if (!terms.length) return true;
    const searchText = fold([card.title, card.original_title, card.summary, ...card.tag_ids.map((id) => labels.get(id))].join(" "));
    return terms.every((term) => searchText.includes(term));
  });
}
