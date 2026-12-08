// Partage de la fiche de séance — PC / Android / iPhone (tranché 2026-11-22).
//
// Chaîne de canaux, du plus riche au plus sobre :
//   1. `navigator.share` avec le fichier PDF (Android, Edge/Chrome desktop
//      à jour, iPhone 16+) — la pièce jointe va directement au groupe.
//   2. `navigator.share` avec le récapitulatif texte seul (iPhone : le
//      partage de fichiers n'est pas toujours pris en charge) — le PDF est
//      téléchargé en complément sur l'appareil pour la pièce jointe.
//   3. Téléchargement du PDF (PC sans API de partage) — à joindre à la main.
// Un lien « WhatsApp avec le récap » est offert en complément, sans compte ni
// configuration : il ouvre une conversation avec le texte déjà encodé.
//
// Aucune donnée personnelle d'enfant : le récap se limite à deux lignes (titre
// de la séance et renvoi à la fiche PDF), sans joueurs ni coachs. Aucun lien
// public : le dépôt n'expose pas d'URL de séance — l'EN ATTENTE d'un partage
// par lien est documenté au rapport.

import { anonymiser } from "./terrain";
import type { Fiche } from "./types";
import type { Proposition } from "./auth";

export type PartageMode = "shared" | "text-shared" | "downloaded" | "cancelled";

// --- Téléchargement de secours (PC, ou complément du partage texte). ---

export function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// --- Récapitulatif texte d'une proposition (retouche PDF : le PDF fait foi).
// Deux lignes au maximum, même pour une séance longue : la première identifie
// la séance (l'équipe seulement si renseignée et distincte du titre, puis le
// titre), la seconde renvoie à la fiche PDF. Les champs libres passent par la
// même anonymisation que le reste : les prénoms des enfants deviennent « joueur ».
// Ni « Préparée le… », ni heure, ni effectif, ni noms d'enfants ou de coachs,
// ni blocs, ni rotations, ni consignes, ni signature. Même texte pour le
// partage natif et WhatsApp ; on évite « PDF ci-joint » (certains téléphones
// téléchargent le fichier pour qu'on le joigne à la main).

export function recapTextePlan(p: Proposition, _fiches: Record<string, Fiche> = {}): string {
  const clean = anonymiser(p.plan);
  const titre = clean(p.titre || p.plan.title || "").trim() || "Séance";
  const equipe = p.plan.team?.nom ? clean(p.plan.team.nom).trim() : "";
  // L'équipe n'est ajoutée que si renseignée et n'apparaissant pas déjà dans le
  // titre : sinon l'information n'est pas distincte (répétition inutile).
  const distincte = !!equipe && !titre.toLowerCase().includes(equipe.toLowerCase());
  const identite = distincte ? equipe + " · " + titre : titre;
  return identite + "\nLe déroulé est dans la fiche PDF.";
}

// Lien WhatsApp sans numéro de destinataire : la conversation se choisit
// dans l'app ; le texte part déjà encodé (pas d'URL de séance : aucune).
export function lienWhatsApp(texte: string): string {
  return "https://wa.me/?text=" + encodeURIComponent(texte);
}

// --- Chaîne de canaux (fichier → texte → téléchargement). ---

export function partagerPieceJointe(file: File, recap: string): Promise<PartageMode> {
  const n = navigator;
  const hasShare = typeof n.share === "function";
  const canFiles =
    hasShare && typeof n.canShare === "function" && n.canShare({ files: [file] });

  if (canFiles) {
    // Fichier + légende : Android et desktop modernes ; la légende part avec
    // la pièce jointe (groupe WhatsApp, e-mail, …).
    return n
      .share({ files: [file], text: recap, title: file.name })
      .then(() => "shared" as const)
      .catch((err: unknown) => {
        if (err && (err as { name?: string }).name === "AbortError")
          return "cancelled" as const;
        // Échec inattendu du partage de fichiers → on retombe sur le texte,
        // puis le téléchargement.
        if (hasShare) {
          return n
            .share({ text: recap })
            .then(() => {
              download(file);
              return "text-shared" as const;
            })
            .catch((err2: unknown) => {
              if (err2 && (err2 as { name?: string }).name === "AbortError")
                return "cancelled" as const;
              download(file);
              return "downloaded" as const;
            });
        }
        download(file);
        return "downloaded" as const;
      });
  }
  if (hasShare) {
    // iPhone (et quelques navigateurs) : texte seul. Le PDF est téléchargé
    // en complément pour pouvoir le joindre à la main si besoin.
    return n
      .share({ text: recap })
      .then(() => {
        download(file);
        return "text-shared" as const;
      })
      .catch((err: unknown) => {
        if (err && (err as { name?: string }).name === "AbortError")
          return "cancelled" as const;
        download(file);
        return "downloaded" as const;
      });
  }
  download(file);
  return Promise.resolve("downloaded");
}
