/**
 * Poids estimé du PDF (phase 16) : **génération réelle** du document en
 * mémoire (`buildPdf`, même code que le téléchargement), recalculée avec un
 * délai de 500 ms quand un réglage de qualité/résolution ou la mise en page
 * change. Aucun téléchargement n'est déclenché — indicateur « calcul… »
 * pendant ce temps.
 */

import { useEffect, useRef, useState } from "react";
import type { PdfDocumentSettings } from "@chat-local/shared";
import { buildPdf } from "./pdf-build";
import type { PdfDocument } from "./types";

/** Signature de ce qui influence le poids (le nom du fichier, non). */
function estimateSignature(
  doc: PdfDocument,
  settings: PdfDocumentSettings,
): string {
  return JSON.stringify({
    pages: doc.pages.map((page) => page.imageIds),
    images: doc.images.map((image) => ({
      id: image.id,
      type: image.file.type,
      size: image.file.size,
      placement: image.placement,
    })),
    pageSize: settings.pageSize,
    orientation: settings.orientation,
    margins: settings.margins,
    backgroundColor: settings.backgroundColor,
    maxResolution: settings.maxResolution,
    jpegQuality: settings.jpegQuality,
  });
}

export interface PdfEstimate {
  /** Poids en octets, sinon `null` (jamais calculé ou échec). */
  bytes: number | null;
  /** Un calcul est en cours ou attendu (debounce). */
  computing: boolean;
}

/** Hook du poids estimé : debounce 500 ms, annulation des calculs périmés. */
export function usePdfEstimate(
  doc: PdfDocument,
  settings: PdfDocumentSettings,
): PdfEstimate {
  const [estimate, setEstimate] = useState<PdfEstimate>({
    bytes: null,
    computing: false,
  });
  const runRef = useRef(0);
  const signature = estimateSignature(doc, settings);
  const hasImages = doc.images.length > 0;

  useEffect(() => {
    if (!hasImages) {
      setEstimate({ bytes: null, computing: false });
      return;
    }
    let cancelled = false;
    setEstimate((current) => ({ ...current, computing: true }));
    const run = ++runRef.current;
    const timer = window.setTimeout(async () => {
      try {
        const blob = await buildPdf(doc, settings);
        if (!cancelled && run === runRef.current) {
          setEstimate({ bytes: blob.size, computing: false });
        }
      } catch {
        if (!cancelled && run === runRef.current) {
          setEstimate({ bytes: null, computing: false });
        }
      }
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, hasImages]);

  return estimate;
}