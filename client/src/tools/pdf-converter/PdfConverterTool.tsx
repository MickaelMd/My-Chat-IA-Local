/**
 * Convertisseur images → PDF (phases 16 → 17) : **100 % navigateur** — aucune
 * image n'est envoyée au serveur, rien n'est conservé (aucune route). Ajout
 * par collage, glisser-déposer (calque `déposer/`) ou sélecteur ; déposer des
 * fichiers **sur une page les empile toutes dessus**, ailleurs une page par
 * image ; pages en feuilles + miniatures réordonnables ; images
 * déplaçables/redimensionnables sur l'aperçu avec ordre de superposition ;
 * poids estimé (génération réelle, debounce 500 ms) ; téléchargement
 * **uniquement au clic**.
 */

import { useEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, pointerWithin } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { computeImageLayout, pdfFileName } from "@chat-local/shared";
import { downloadBlob } from "../converter/downloads";
import { buildPdf } from "./pdf-build";
import { imagesOfPage } from "./document-actions";
import { usePdfDocument } from "./usePdfDocument";
import { usePdfDrag } from "./usePdfDrag";
import { usePdfEstimate } from "./estimate";
import { PageSheet } from "./components/PageSheet";
import { PageThumbnail } from "./components/Thumbnails";
import { SettingsPanel } from "./components/SettingsPanel";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { ToolHeader } from "./components/ToolHeader";
import { ImageToolbar } from "./components/ImageToolbar";
import { DragPreview } from "./components/DragPreview";

export function PdfConverterTool() {
  const api = usePdfDocument();
  const { doc, settings, rejections, selectedImageId } = api;
  const drag = usePdfDrag(doc, api);
  const estimate = usePdfEstimate(doc, settings);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  // Feuille survolée par un fichier glissé (null sinon) : le dépôt l'empile.
  const [dropPageId, setDropPageId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Collage : tant que l'outil est monté, Ctrl/Cmd+V ajoute les images.
  const { addFiles } = api;
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      const pasted = event.clipboardData?.files;
      if (pasted === undefined || pasted.length === 0) return;
      void addFiles(Array.from(pasted));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const selectedImage =
    doc.images.find((image) => image.id === selectedImageId) ?? null;

  /** « Télécharger le PDF » : génération en mémoire, **uniquement au clic**. */
  const handleDownload = async (): Promise<void> => {
    if (doc.images.length === 0) return;
    setDownloading(true);
    try {
      const blob = await buildPdf(doc, settings);
      downloadBlob(blob, pdfFileName(settings.fileName));
    } catch {
      // Rien à réparer : le bouton redevient actif.
    } finally {
      setDownloading(false);
    }
  };

  const navigateToPage = (pageId: string): void => {
    document
      .getElementById(`page-sheet-${pageId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <DndContext
      sensors={drag.sensors}
      collisionDetection={pointerWithin}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      onDragCancel={drag.onDragCancel}
    >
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
        onDrop={(event) => {
          event.preventDefault();
          dragDepthRef.current = 0;
          setDragging(false);
          const targetPageId = dropPageId;
          setDropPageId(null);
          const files = Array.from(event.dataTransfer.files);
          if (files.length === 0) return;
          // Sur une feuille : tout s'empile ; ailleurs : une page par image.
          if (targetPageId !== null) {
            void api.addFilesToPage(files, targetPageId);
          } else {
            void addFiles(files);
          }
        }}
      >
        {dragging && dropPageId === null && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1 rounded-[3px] border-2 border-dashed border-accent bg-bg/85">
            <span className="font-mono text-sm text-accent">déposer/</span>
            <span className="font-mono text-[11px] text-muted">
              └── sur une page : les images s'empilent · ailleurs : une page
              par image
            </span>
          </div>
        )}

        <ToolHeader
          imageCount={doc.images.length}
          downloading={downloading}
          estimateBytes={estimate.bytes}
          estimating={estimate.computing}
          onPickFiles={() => fileInputRef.current?.click()}
          onAddPage={api.addEmptyPage}
          onOpenSettings={() => setSettingsOpen(true)}
          onDownload={() => void handleDownload()}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files !== null) {
              void addFiles(Array.from(event.target.files));
            }
            event.target.value = "";
          }}
        />

        {rejections !== null && (
          <p role="alert" className="flex items-start gap-2 text-xs text-danger">
            <span className="flex-1">{rejections}</span>
            <button
              type="button"
              onClick={api.dismissRejections}
              aria-label="Fermer"
              className="font-mono text-muted hover:text-danger"
            >
              ✕
            </button>
          </p>
        )}

        {selectedImage !== null && (
          <ImageToolbar
            image={selectedImage}
            layout={computeImageLayout(selectedImage.placement, settings)}
            settings={settings}
            onPlacementChange={(patch) => api.updatePlacement(selectedImage.id, patch)}
            onToggleLock={(locked) => api.setLockAspect(selectedImage.id, locked)}
            onBringToFront={() => api.bringToFront(selectedImage.id)}
            onSendToBack={() => api.sendToBack(selectedImage.id)}
            onRemove={() => api.removeImage(selectedImage.id)}
          />
        )}

        <div className="flex gap-4">
          <div className="hidden w-[280px] shrink-0 lg:block">
            <SettingsPanel settings={settings} onChange={api.updateSettings} />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {doc.pages.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-[3px] border border-dashed border-border bg-panel px-4 py-16 text-center hover:border-accent"
              >
                <span className="font-mono text-xs text-muted">glisser-déposer/</span>
                <span className="font-mono text-[11px] text-muted">
                  └── ou cliquer pour choisir, ou coller (Ctrl/Cmd+V) — chaque
                  image crée sa page
                </span>
              </button>
            ) : (
              <SortableContext
                items={doc.pages.map((page) => page.id)}
                strategy={verticalListSortingStrategy}
              >
                {/* Une ligne par page : miniature (colonne gauche) + feuille.
                    `items-center` : la miniature se centre verticalement sur
                    sa feuille (et non sur l'en-tête « page/ ») ; la miniature
                    reste triable. */}
                {doc.pages.map((page, index) => (
                  <div key={page.id} className="flex items-center gap-4">
                    <div className="hidden w-[80px] shrink-0 md:block">
                      <PageThumbnail
                        pageId={page.id}
                        index={index}
                        doc={doc}
                        settings={settings}
                        onNavigate={navigateToPage}
                      />
                    </div>
                    <PageSheet
                      page={page}
                      images={imagesOfPage(doc, page.id)}
                      settings={settings}
                      selectedImageId={selectedImageId}
                      fileDragOver={dropPageId === page.id}
                      onFileDragChange={setDropPageId}
                      onSelectImage={api.selectImage}
                      onPlacementChange={api.updatePlacement}
                      onScaleChange={drag.handleScaleChange}
                      onDuplicate={() => api.duplicatePage(page.id)}
                      onRemove={() => api.removePage(page.id)}
                    />
                  </div>
                ))}
              </SortableContext>
            )}
          </div>
        </div>

        <p className="font-mono text-[11px] text-muted">
          └── {doc.pages.length} page{doc.pages.length > 1 ? "s" : ""} ·{" "}
          {doc.images.length} image{doc.images.length > 1 ? "s" : ""} — état en
          mémoire seulement (un rechargement repart de zéro)
        </p>
      </section>

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onChange={api.updateSettings}
        onClose={() => setSettingsOpen(false)}
      />

      {drag.activeImageId !== null && (
        <DragOverlay dropAnimation={null}>
          <DragPreview
            doc={doc}
            settings={settings}
            imageId={drag.activeImageId}
            getScale={drag.getScale}
          />
        </DragOverlay>
      )}
    </DndContext>
  );
}