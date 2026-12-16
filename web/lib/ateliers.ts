import type { BibliothequeEquipe } from "./auth";
import type { AtelierPerso, SessionPlan } from "./types";

export const RUBRIQUES_ATELIER = [
  { key: "objectif", label: "Objectif" },
  { key: "organisation", label: "Organisation" },
  { key: "deroulement", label: "Déroulement" },
  { key: "consignes", label: "Consignes" },
  { key: "materiel", label: "Matériel" },
] as const;

export function atelierValide(value: unknown): value is AtelierPerso {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const a = value as Partial<AtelierPerso>;
  return typeof a.titre === "string" && !!a.titre.trim() &&
    RUBRIQUES_ATELIER.every(({key}) => {
      const field = a[key];
      return field === undefined || typeof field === "string";
    });
}

/** Une séance ne conserve que les champs du formulaire, jamais la clé de l'équipe. */
export function copierAtelier(
  source: AtelierPerso,
  transformer: (texte: string) => string = texte => texte,
): AtelierPerso {
  const copie: AtelierPerso = { titre: transformer(source.titre.trim()) };
  for (const {key} of RUBRIQUES_ATELIER) {
    const texte = source[key]?.trim();
    if (texte) copie[key] = transformer(texte);
  }
  return copie;
}

/** Dans une séance liée, ne jamais basculer par défaut vers une autre équipe. */
export function bibliothequesPourSeance(
  bibliotheques: BibliothequeEquipe[],
  equipe: SessionPlan["team"],
  club: string,
) {
  if (equipe?.club && equipe.club !== club) return [];
  return equipe ? bibliotheques.filter(b => b.equipe_id === equipe.id &&
    b.categorie === equipe.categorie && b.nom.trim().toLowerCase() === equipe.nom.trim().toLowerCase())
    : bibliotheques;
}
