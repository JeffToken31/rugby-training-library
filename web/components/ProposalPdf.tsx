import { useState } from "react";
import Sheet from "./Sheet";
import { fetchConseils, fetchFiche } from "../lib/api";
import { chargerProposition, type Proposition, type PropositionRef, type Moi } from "../lib/auth";
import { atelierIdsDuPlan, generateSessionPdf, renderSheetPages } from "../lib/pdf";
import { lienWhatsApp, partagerPieceJointe, recapTextePlan } from "../lib/share";
import type { ConseilCoach, Fiche } from "../lib/types";

interface PdfContent {
  prop: Proposition;
  fiches: Record<string, Fiche>;
  conseils: ConseilCoach[];
}

async function loadContent(id: number): Promise<PdfContent> {
  const prop = await chargerProposition(id);
  const [results, conseils] = await Promise.all([
    Promise.allSettled(atelierIdsDuPlan(prop.plan).map(fetchFiche)),
    fetchConseils().then(data => data.records).catch(() => []),
  ]);
  const fiches: Record<string, Fiche> = {};
  for (const result of results) {
    if (result.status === "fulfilled") fiches[result.value.id] = result.value;
  }
  return { prop, fiches, conseils };
}

export default function ProposalPdf({ moi, proposition, disabled = false }: {
  moi: Moi;
  proposition: PropositionRef;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [preview, setPreview] = useState<{
    content: PdfContent;
    pages: { data: string; hPx: number }[];
  } | null>(null);

  async function showPreview() {
    setBusy(true);
    setMessage("");
    try {
      const content = await loadContent(proposition.id);
      const { prop, fiches, conseils } = content;
      const { pages } = await renderSheetPages(prop, moi, fiches, conseils);
      setPreview({ content, pages });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Aperçu indisponible.");
    } finally {
      setBusy(false);
    }
  }

  async function share(content?: PdfContent) {
    setBusy(true);
    setMessage("");
    setWhatsapp("");
    setPreview(null);
    try {
      const { prop, fiches, conseils } = content ?? await loadContent(proposition.id);
      const file = await generateSessionPdf(prop, moi, fiches, conseils);
      const recap = recapTextePlan(prop, fiches);
      const mode = await partagerPieceJointe(file, recap);
      if (mode === "shared") setMessage("PDF partagé.");
      if (mode === "text-shared" || mode === "downloaded") {
        setMessage(mode === "text-shared" ? "Récapitulatif partagé. PDF téléchargé." : "PDF téléchargé, prêt à joindre.");
        setWhatsapp(lienWhatsApp(recap));
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Partage indisponible.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <span className="compte-ligne-actions">
      <button onClick={() => void showPreview()} disabled={busy || disabled}>Aperçu</button>
      <button onClick={() => void share()} disabled={busy || disabled}>
        {busy ? "Génération…" : "Partager en PDF"}
      </button>
    </span>
    {message && <p className="save-status" role="status">{message}</p>}
    {whatsapp && <a className="share-link" href={whatsapp} target="_blank" rel="noreferrer">Ouvrir WhatsApp avec le récapitulatif</a>}
    {preview && <Sheet className="pdf-preview" title="Aperçu de la fiche PDF" onClose={() => setPreview(null)}>
      <p>{preview.pages.length} page{preview.pages.length > 1 ? "s" : ""} pour le terrain.</p>
      {preview.pages.length > 1 && (
        <p className="check-warn-text" role="status">
          Débordement : la fiche dépasserait {preview.pages.length} pages A4. Raccourcissez la séance (consignes, blocs) pour qu’elle tienne sur une page — ni consigne coupée, ni prénom masqué en silence.
        </p>
      )}
      <div className="pdf-preview-pages">
        {preview.pages.map((pg, i) => <img key={i} className="pdf-preview-page" src={pg.data} alt={`Page ${i + 1} de la fiche PDF`}/>)}
      </div>
      <div className="sheet-footer">
        <button className="apply-btn" onClick={() => void share(preview.content)}>Partager en PDF</button>
      </div>
    </Sheet>}
  </>;
}
