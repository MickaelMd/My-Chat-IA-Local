/**
 * État du document PDF (phase 16) : pages, images, réglages — **100 % en
 * mémoire** (un rechargement repart de zéro). Les transformations vivent
 * dans `document-actions.ts` (fonctions pures) ; le hook gère l'état,
 * l'ajout asynchrone (décodage) et la révocation des URLs de prévisualisation.
 */

import { useCallback, useMemo, useState } from "react";
import type { ImagePlacement, PdfDocumentSettings } from "@chat-local/shared";
import { newId } from "../converter/logic";
import { validateIncoming } from "../converter/add-files";
import { decodeImageSize } from "./images";
import { DEFAULT_PDF_SETTINGS } from "./settings";
import {
  withDuplicatedPage,
  withEmptyPage,
  withImageOnPage,
  withLockAspect,
  withMovedPage,
  withNewImages,
  withPageForImage,
  withPlacement,
  withoutImage,
  withoutPage,
} from "./document-actions";
import type { PdfDocument, PdfImage, RejectionBanner } from "./types";

/** Placement initial d'une image : mode « ajuster », sans décalage. */
function initialPlacement(width: number, height: number): ImagePlacement {
  return {
    sourceWidth: width,
    sourceHeight: height,
    fitMode: "fit",
    customWidth: null,
    customHeight: null,
    offsetX: 0,
    offsetY: 0,
  };
}

export interface PdfDocumentApi {
  doc: PdfDocument;
  settings: PdfDocumentSettings;
  rejections: RejectionBanner;
  selectedImageId: string | null;
  addFiles: (files: readonly File[]) => Promise<void>;
  dismissRejections: () => void;
  addEmptyPage: () => void;
  addPageWithImage: (imageId: string) => void;
  removePage: (pageId: string) => void;
  duplicatePage: (pageId: string) => void;
  movePage: (fromId: string, toId: string) => void;
  /** Déplace une image vers une page (phase A : elle quitte l'ancienne). */
  moveImageToPage: (imageId: string, pageId: string) => void;
  removeImage: (imageId: string) => void;
  updatePlacement: (imageId: string, patch: Partial<ImagePlacement>) => void;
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

  /** Ajout (collage, dépôt, sélecteur) : décodage puis une page par image. */
  const addFiles = useCallback(async (files: readonly File[]): Promise<void> => {
    const validation = validateIncoming(files, 0, new Set());
    const failures: string[] = validation.rejected.map(
      (item) => `${item.name} (${item.reason})`,
    );
    const newImages: PdfImage[] = [];

    for (const file of validation.accepted) {
      const size = await decodeImageSize(file);
      if (size === null) {
        failures.push(`${file.name} (format illisible par le navigateur)`);
        continue;
      }
      newImages.push({
        id: newId(),
        file,
        previewUrl: URL.createObjectURL(file),
        sourceWidth: size.width,
        sourceHeight: size.height,
        lockAspect: true,
        placement: initialPlacement(size.width, size.height),
      });
    }

    if (newImages.length > 0) {
      setDoc((current) => withNewImages(current, newImages));
      setSelectedImageId(newImages[newImages.length - 1].id);
    }
    setRejections(
      failures.length === 0
        ? null
        : `${failures.length} fichier(s) refusé(s) : ${failures.join(", ")}.`,
    );
  }, []);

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
      dismissRejections,
      addEmptyPage,
      addPageWithImage,
      removePage,
      duplicatePage,
      movePage,
      moveImageToPage,
      removeImage,
      updatePlacement,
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
      dismissRejections,
      addEmptyPage,
      addPageWithImage,
      removePage,
      duplicatePage,
      movePage,
      moveImageToPage,
      removeImage,
      updatePlacement,
      setLockAspect,
      selectImage,
      updateSettings,
    ],
  );
}

/** Révoque l'URL de prévisualisation d'une image (mémoire navigateur). */
function revokePreview(doc: PdfDocument, imageId: string): void {
  const image = doc.images.find((item) => item.id === imageId);
  if (image !== undefined) URL.revokeObjectURL(image.previewUrl);
}