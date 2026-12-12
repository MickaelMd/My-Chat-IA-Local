/**
 * Convertisseur d'image (phase 14) : ajout des images par collage,
 * glisser-déposer (calque `déposer/`) ou sélecteur ; réglages du lot ;
 * estimation avec debounce ; liste avec statuts ; conversion 3 en parallèle ;
 * téléchargement **uniquement au clic**. Aucune image n'est conservée côté
 * serveur (conversion sans état, phase 13).
 */

import { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, Trash2 } from "lucide-react";
import { downloadBlob, downloadZip, type ZipEntry } from "./downloads";
import { formatBytes } from "./logic";
import { FileRow } from "./FileRow";
import { SettingsPanel } from "./SettingsPanel";
import { useImageConverter } from "./useImageConverter";

const primaryButton =
  "flex items-center gap-2 rounded-[3px] bg-accent px-4 py-2 text-sm text-white hover:bg-accent-hi disabled:opacity-60";
const ghostButton =
  "flex items-center gap-2 rounded-[3px] border border-border bg-panel px-4 py-2 text-sm text-text enabled:hover:text-accent disabled:opacity-60";

export function ImageConverterTool() {
  const converter = useImageConverter();
  const { files, settings, rejections } = converter;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [zipping, setZipping] = useState(false);
  const dragDepthRef = useRef(0);

  // Collage : tant que l'outil est monté, Ctrl/Cmd+V ajoute les images du
  // presse-papiers (plusieurs possibles). `addFiles` est stable.
  const { addFiles } = converter;
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      const pasted = event.clipboardData?.files;
      if (pasted === undefined || pasted.length === 0) return;
      addFiles(Array.from(pasted));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const openPicker = (): void => fileInputRef.current?.click();

  /** « Tout télécharger (ZIP) » : uniquement au clic ; archive en mémoire. */
  const handleDownloadAll = async (): Promise<void> => {
    const entries: ZipEntry[] = [];
    for (const entry of files) {
      if (
        entry.status === "done" &&
        entry.resultBlob !== null &&
        entry.outputName !== null &&
        entry.convertedSignature === converter.signatureFor(entry)
      ) {
        entries.push({ name: entry.outputName, blob: entry.resultBlob });
      }
    }
    if (entries.length === 0) return;
    setZipping(true);
    try {
      await downloadZip(entries, "images-converties.zip");
    } catch {
      // ZIP fabriqué en mémoire : rien à réparer, le bouton redevient actif.
    } finally {
      setZipping(false);
    }
  };

  const onDrop = (event: React.DragEvent): void => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  };

  const convertibleCount = files.filter((entry) => {
    if (entry.status === "converting") return false;
    return !(
      entry.status === "done" &&
      entry.convertedSignature === converter.signatureFor(entry)
    );
  }).length;

  // Fichiers convertis **et à jour** : seuls éligibles au téléchargement,
  // un par un ou via le ZIP.
  const freshConvertedCount = files.filter(
    (entry) =>
      entry.status === "done" &&
      entry.resultBlob !== null &&
      entry.convertedSignature === converter.signatureFor(entry),
  ).length;

  const totalOriginal = files.reduce((sum, entry) => sum + entry.file.size, 0);
  const totalAfter = files.reduce(
    (sum, entry) => sum + (entry.resultBytes ?? entry.estimatedBytes ?? 0),
    0,
  );
  const pendingEstimate = files.filter(
    (entry) => entry.resultBytes === null && entry.estimatedBytes === null,
  ).length;
  const allConverted = files.length > 0 && files.every((entry) => entry.status === "done");

  return (
    <section
      className="relative flex flex-col gap-4"
      onDragEnter={(event) => {
        event.preventDefault();
        dragDepthRef.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {dragging && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[3px] border-2 border-dashed border-accent bg-bg/85">
          <span className="font-mono text-sm text-accent">déposer/</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-sm text-text">convertisseur d'image/</p>
          <p className="font-mono text-[11px] text-muted">
            └── conversion entièrement locale — aucune image n'est conservée
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={openPicker} className={ghostButton}>
            <FolderOpen size={14} aria-hidden /> Choisir des fichiers
          </button>
          <button
            type="button"
            onClick={converter.convertAll}
            disabled={files.length === 0 || convertibleCount === 0}
            className={primaryButton}
          >
            Convertir tout
            {convertibleCount > 0 && (
              <span className="font-mono text-xs">({convertibleCount})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadAll()}
            disabled={freshConvertedCount === 0 || zipping}
            className={ghostButton}
            title="Télécharger les images converties et à jour dans un ZIP (fabriqué dans le navigateur)"
          >
            <Download size={14} aria-hidden />
            {zipping ? "préparation…" : "Tout télécharger (ZIP)"}
            {freshConvertedCount > 0 && !zipping && (
              <span className="font-mono text-xs">({freshConvertedCount})</span>
            )}
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files !== null) {
            converter.addFiles(Array.from(event.target.files));
          }
          event.target.value = ""; // le même fichier peut être re-sélectionné
        }}
      />

      {/* Zone de dépôt cliquable (3e façon d'ajouter, avec le collage). */}
      <button
        type="button"
        onClick={openPicker}
        className="flex flex-col items-center gap-1 rounded-[3px] border border-dashed border-border bg-panel px-4 py-8 text-center hover:border-accent"
      >
        <span className="font-mono text-xs text-muted">glisser-déposer/</span>
        <span className="font-mono text-[11px] text-muted">
          └── ou cliquer pour choisir, ou coller (Ctrl/Cmd+V) — 50 fichiers,
          25 Mo/fichier max
        </span>
      </button>

      {rejections !== null && (
        <p role="alert" className="flex items-start gap-2 text-xs text-danger">
          <span className="flex-1">{rejections}</span>
          <button
            type="button"
            onClick={converter.dismissRejections}
            aria-label="Fermer"
            className="font-mono text-muted hover:text-danger"
          >
            ✕
          </button>
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <SettingsPanel settings={settings} onChange={converter.updateSettings} />

        <div className="flex min-w-0 flex-col gap-2">
          {files.length === 0 ? (
            <p className="font-mono text-xs text-muted">
              aucune image dans le lot — coller, glisser-déposer ou choisir des
              fichiers
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {files.map((entry) => (
                <FileRow
                  key={entry.id}
                  entry={entry}
                  batchFormat={settings.format}
                  currentSignature={converter.signatureFor(entry)}
                  onConvert={() => converter.convertOne(entry.id)}
                  onDownload={() => {
                    if (entry.resultBlob !== null && entry.outputName !== null) {
                      downloadBlob(entry.resultBlob, entry.outputName);
                    }
                  }}
                  onRemove={() => converter.removeFile(entry.id)}
                  onFormatChange={(format) =>
                    converter.setFormatOverride(entry.id, format)
                  }
                />
              ))}
            </ul>
          )}

          {files.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
              <p className="font-mono text-xs text-muted">
                └── {files.length} fichier{files.length > 1 ? "s" : ""} ·{" "}
                {formatBytes(totalOriginal)} →{" "}
                <span className="text-text">
                  {formatBytes(totalAfter)}
                  {pendingEstimate > 0 ? " (estimation…)" : ""}
                  {allConverted && pendingEstimate === 0 ? " (réel)" : ""}
                </span>
              </p>
              <button
                type="button"
                onClick={converter.clearAll}
                className="flex items-center gap-1 rounded-[3px] bg-raised px-2 py-1 font-mono text-xs text-muted hover:text-danger"
              >
                <Trash2 size={12} aria-hidden /> Vider la liste
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}