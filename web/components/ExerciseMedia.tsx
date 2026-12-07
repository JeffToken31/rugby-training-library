import type { Card } from "../lib/types";
import { ORIGIN_LABELS } from "../lib/format";

interface Props { card: Card; compact?: boolean }

export default function ExerciseMedia({ card, compact = false }: Props) {
  const film = card.video_link;
  const candidate = card.media.video;
  const duplicate = Boolean(film && candidate?.url === film.url);
  const local = card.media.local_capture;
  if (!film && !candidate && !local?.available) {
    return compact ? null : <p>Aucun média associé.</p>;
  }
  return (
    <>
      {film && (
        <a href={film.url} target="_blank" rel="noopener noreferrer">
          {film.is_variant ? "Variante filmée" : "Vidéo de l’exercice"}
        </a>
      )}
      {!compact && film && (
        <p>{film.title} <span className="origin-tag">{ORIGIN_LABELS[film.origin] ?? film.origin}</span>
          {film.variant_note && <> · {film.variant_note}</>}
        </p>
      )}
      {candidate && !duplicate && (
        <a href={candidate.url} target="_blank" rel="noopener noreferrer">Vidéo candidate du PDF</a>
      )}
      {!compact && candidate && (
        <p className="note">
          {duplicate ? "Ce lien figure aussi dans le PDF fourni." : "Association issue des annotations du PDF fourni."}
          {candidate.review_status === "NOT_VIEWED" && " Visionnage non vérifié dans ce relevé."}
        </p>
      )}
      {!compact && local?.available && <p className="note">Capture disponible sur le serveur.</p>}
    </>
  );
}
