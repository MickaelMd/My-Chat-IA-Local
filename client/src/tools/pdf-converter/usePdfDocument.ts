/**
 * État du document PDF (phases 16 → 17) : pages, images, réglages — **100 %
 * en mémoire** (un rechargement repart de zéro). Les transformations vivent
 * dans `document-actions.ts` (fonctions pures) ; le hook gère l'état,
 * l'ajout asynchrone (décodage) et la révocation des URLs de prévisualisation.
 */

import { useCallback, useMemo, useState } from "react";
import type { ImagePlacement, PdfDocumentSettings } from "@chat-local/shared";
import { decodeFiles } from "./images";
import { DEFAULT_PDF_SETTINGS } from "./settings";
import {
  nextPageOrientation,
  withDuplicatedPage,
  withEmptyPage,
  withImageOnPage,
  withImageZOrder,
  withImagesOnPage,
  withLockAspect,
  withMovedPage,
  withNewImages,
  withPageForImage,
  withPageOrientation,
  withPlacement,
  withoutImage,
  withoutPage,
  resetPageOrientations,
} from "./document-actions";
import type { PdfDocument, RejectionBanner } from "./types";

export interface PdfDocumentApi {
  doc: PdfDocument;
  settings: PdfDocumentSettings;
  rejections: RejectionBanner;
  selectedImageId: string | null;
  /** Ajoute des fichiers, **une page par image** (collage, sélecteur, dépôt hors page). */
  addFiles: (files: readonly File[]) => Promise<void>;
  /** Dépôt sur une feuille : les images s'**empilent toutes sur cette page**. */
  addFilesToPage: (files: readonly File[], pageId: string) => Promise<void>;
  dismissRejections: () => void;
  addEmptyPage: () => void;
  addPageWithImage: (imageId: string) => void;
  removePage: (pageId: string) => void;
  duplicatePage: (pageId: string) => void;
  movePage: (fromId: string, toId: string) => void;
  /** Orientation par page : global → portrait → paysage → global. */
  cyclePageOrientation: (pageId: string) => void;
  /** Déplace une image vers une page (elle quitte l'ancienne). */
  moveImageToPage: (imageId: string, pageId: string) => void;
  removeImage: (imageId: string) => void;
  updatePlacement: (imageId: string, patch: Partial<ImagePlacement>) => void;
  /** Superposition : premier plan / arrière-plan dans la page de l'image. */
  bringToFront: (imageId: string) => void;
  sendToBack: (imageId: string) => void;
  /** Verrou de proportions (état client, hors mise en page shared). */
  setLockAspect: (imageId: string, locked: boolean) => void;
  selectImage: (imageId: string | null) => void;
  updateSettings: (patch: Partial<PdfDocumentSettings>) => void;
}

/** Hook principal de l'outil convertisseur images → PDF. */
export function usePdfDocument(): PdfDocumentApi {
  const [doc, setDoc] = useState<PdfDocument>({ pages: [], images: [] });
  const [settings, setSettings] = useState<PdfDocumentSettings>(
    DEFAULT_PDF_SETTINGS,
  );
  const [rejections, setRejections] = useState<RejectionBanner>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);

  /** Ajout (collage, sélecteur, dépôt hors page) : une page par image. */
  const addFiles = useCallback(async (files: readonly File[]): Promise<void> => {
    const { images, failures } = await decodeFiles(files);
    if (images.length > 0) {
      setDoc((current) => withNewImages(current, images));
      setSelectedImageId(images[images.length - 1].id);
    }
    setRejections(rejectionBanner(failures));
  }, []);

  /** Dépôt sur une feuille : tout s'empile sur cette page (repli : pages
   * neuves si la page visée a disparu pendant le décodage). */
  const addFilesToPage = useCallback(
    async (files: readonly File[], pageId: string): Promise<void> => {
      const { images, failures } = await decodeFiles(files);
      if (images.length > 0) {
        setDoc((current) =>
          current.pages.some((page) => page.id === pageId)
            ? withImagesOnPage(current, images, pageId)
            : withNewImages(current, images),
        );
        setSelectedImageId(images[images.length - 1].id);
      }
      setRejections(rejectionBanner(failures));
    },
    [],
  );

  const dismissRejections = useCallback((): void => setRejections(null), []);

  const addEmptyPage = useCallback((): void => {
    setDoc(withEmptyPage);
  }, []);

  const addPageWithImage = useCallback((imageId: string): void => {
    setDoc((current) => withPageForImage(current, imageId));
  }, []);

  const removePage = useCallback((pageId: string): void => {
    setDoc((current) => {
      const page = current.pages.find((item) => item.id === pageId);
      for (const id of page?.imageIds ?? []) revokePreview(current, id);
      return withoutPage(current, pageId);
    });
    setSelectedImageId(null);
  }, []);

  const duplicatePage = useCallback((pageId: string): void => {
    setDoc((current) => withDuplicatedPage(current, pageId));
  }, []);

  const movePage = useCallback((fromId: string, toId: string): void => {
    setDoc((current) => withMovedPage(current, fromId, toId));
  }, []);

  const cyclePageOrientation = useCallback((pageId: string): void => {
    setDoc((current) => {
      const page = current.pages.find((item) => item.id === pageId);
      if (page === undefined) return current;
      return withPageOrientation(
        current,
        pageId,
        nextPageOrientation(page.orientation),
      );
    });
  }, []);

  const moveImageToPage = useCallback((imageId: string, pageId: string): void => {
    setDoc((current) => withImageOnPage(current, imageId, pageId));
  }, []);

  const removeImage = useCallback((imageId: string): void => {
    setDoc((current) => {
      revokePreview(current, imageId);
      return withoutImage(current, imageId);
    });
    setSelectedImageId((current) => (current === imageId ? null : current));
  }, []);

  const bringToFront = useCallback((imageId: string): void => {
    setDoc((current) => withImageZOrder(current, imageId, "front"));
  }, []);

  const sendToBack = useCallback((imageId: string): void => {
    setDoc((current) => withImageZOrder(current, imageId, "back"));
  }, []);

  const updatePlacement = useCallback(
    (imageId: string, patch: Partial<ImagePlacement>): void => {
      setDoc((current) => withPlacement(current, imageId, patch));
    },
    [],
  );

  const setLockAspect = useCallback((imageId: string, locked: boolean): void => {
    setDoc((current) => withLockAspect(current, imageId, locked));
  }, []);

  const selectImage = useCallback((imageId: string | null): void => {
    setSelectedImageId(imageId);
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<PdfDocumentSettings>): void => {
      setSettings((current) => ({ ...current, ...patch }));
      // Changer l'orientation globale réinitialise les surcharges par page :
      // toutes les pages suivent le nouveau réglage, boutons remis en repos.
      if (patch.orientation !== undefined) {
        setDoc((current) => resetPageOrientations(current));
      }
    },
    [],
  );

  return useMemo(
    () => ({
      doc,
      settings,
      rejections,
      selectedImageId,
      addFiles,
      addFilesToPage,
      dismissRejections,
      addEmptyPage,
      addPageWithImage,
      removePage,
      duplicatePage,
      movePage,
      cyclePageOrientation,
      moveImageToPage,
      removeImage,
      updatePlacement,
      bringToFront,
      sendToBack,
      setLockAspect,
      selectImage,
      updateSettings,
    }),
    [
      doc,
      settings,
      rejections,
      selectedImageId,
      addFiles,
      addFilesToPage,
      dismissRejections,
      addEmptyPage,
      addPageWithImage,
      removePage,
      duplicatePage,
      movePage,
      cyclePageOrientation,
      moveImageToPage,
      removeImage,
      updatePlacement,
      bringToFront,
      sendToBack,
      setLockAspect,
      selectImage,
      updateSettings,
    ],
  );
}

/** Bannière de refus en français (`null` si aucun refus). */
function rejectionBanner(failures: readonly string[]): RejectionBanner {
  return failures.length === 0
    ? null
    : `${failures.length} fichier(s) refusé(s) : ${failures.join(", ")}.`;
}

/** Révoque l'URL de prévisualisation d'une image (mémoire navigateur). */
function revokePreview(doc: PdfDocument, imageId: string): void {
  const image = doc.images.find((item) => item.id === imageId);
  if (image !== undefined) URL.revokeObjectURL(image.previewUrl);
}