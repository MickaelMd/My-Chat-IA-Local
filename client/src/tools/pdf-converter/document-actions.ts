/**
 * Actions pures sur le document PDF (phases 16 → 17) : chaque fonction
 * transforme un `PdfDocument` et renvoie un nouveau document (aucun effet de
 * bord — la révocation des URLs de prévisualisation reste dans le hook). Le
 * modèle en liste (`imageIds`) porte le multi-images par page et son ordre de
 * superposition (fond → premier plan).
 */

import { newId } from "../converter/logic";
import type {
  ImagePlacement,
  PdfDocumentSettings,
  PdfOrientation,
} from "@chat-local/shared";
import type { PdfDocument, PdfImage, PdfPage } from "./types";

/** Ajoute des images, chacune sur sa nouvelle page. */
export function withNewImages(
  doc: PdfDocument,
  images: readonly PdfImage[],
): PdfDocument {
  if (images.length === 0) return doc;
  const pages: PdfPage[] = images.map((image) => ({
    id: newId(),
    imageIds: [image.id],
    orientation: null,
  }));
  return {
    pages: [...doc.pages, ...pages],
    images: [...doc.images, ...images],
  };
}

/** Ajoute une page vide en fin de document. */
export function withEmptyPage(doc: PdfDocument): PdfDocument {
  return {
    ...doc,
    pages: [...doc.pages, { id: newId(), imageIds: [], orientation: null }],
  };
}

/** Déplace une image vers une toute nouvelle page (déposer sur « nouvelle page »). */
export function withPageForImage(
  doc: PdfDocument,
  imageId: string,
): PdfDocument {
  return {
    ...doc,
    pages: [
      ...doc.pages.map((page) => ({
        ...page,
        imageIds: page.imageIds.filter((id) => id !== imageId),
      })),
      { id: newId(), imageIds: [imageId], orientation: null },
    ],
  };
}

/** Supprime une page et les images qui lui appartenaient. */
export function withoutPage(doc: PdfDocument, pageId: string): PdfDocument {
  const page = doc.pages.find((item) => item.id === pageId);
  const removedIds = new Set(page?.imageIds ?? []);
  return {
    pages: doc.pages.filter((item) => item.id !== pageId),
    images: doc.images.filter((image) => !removedIds.has(image.id)),
  };
}

/** Duplique une page juste après elle (les images sont partagées). */
export function withDuplicatedPage(
  doc: PdfDocument,
  pageId: string,
): PdfDocument {
  const index = doc.pages.findIndex((page) => page.id === pageId);
  if (index < 0) return doc;
  const pages = [...doc.pages];
  pages.splice(index + 1, 0, {
    id: newId(),
    imageIds: [...doc.pages[index].imageIds],
    orientation: doc.pages[index].orientation,
  });
  return { ...doc, pages };
}

/** Réordonne les pages (déplacement de `fromId` vers la position `toId`). */
export function withMovedPage(
  doc: PdfDocument,
  fromId: string,
  toId: string,
): PdfDocument {
  const from = doc.pages.findIndex((page) => page.id === fromId);
  const to = doc.pages.findIndex((page) => page.id === toId);
  if (from < 0 || to < 0 || from === to) return doc;
  const pages = [...doc.pages];
  const [moved] = pages.splice(from, 1);
  pages.splice(to, 0, moved);
  return { ...doc, pages };
}

/** Place une image sur une page (retirée de ses pages précédentes). */
export function withImageOnPage(
  doc: PdfDocument,
  imageId: string,
  pageId: string,
): PdfDocument {
  return {
    ...doc,
    pages: doc.pages.map((page) => {
      if (page.id === pageId) {
        return page.imageIds.includes(imageId)
          ? page
          : { ...page, imageIds: [...page.imageIds, imageId] };
      }
      return { ...page, imageIds: page.imageIds.filter((id) => id !== imageId) };
    }),
  };
}

/** Retire une image de toutes ses pages. */
export function withoutImage(doc: PdfDocument, imageId: string): PdfDocument {
  return {
    pages: doc.pages.map((page) => ({
      ...page,
      imageIds: page.imageIds.filter((id) => id !== imageId),
    })),
    images: doc.images.filter((image) => image.id !== imageId),
  };
}

/** Met à jour le placement d'une image. */
export function withPlacement(
  doc: PdfDocument,
  imageId: string,
  patch: Partial<ImagePlacement>,
): PdfDocument {
  return {
    ...doc,
    images: doc.images.map((image) =>
      image.id === imageId
        ? { ...image, placement: { ...image.placement, ...patch } }
        : image,
    ),
  };
}

/** Verrou de proportions (état client, hors mise en page shared). */
export function withLockAspect(
  doc: PdfDocument,
  imageId: string,
  locked: boolean,
): PdfDocument {
  return {
    ...doc,
    images: doc.images.map((image) =>
      image.id === imageId ? { ...image, lockAspect: locked } : image,
    ),
  };
}

/** Ajoute plusieurs images à une page (empilées dans l'ordre donné). */
export function withImagesOnPage(
  doc: PdfDocument,
  images: readonly PdfImage[],
  pageId: string,
): PdfDocument {
  if (images.length === 0) return doc;
  const ids = images.map((image) => image.id);
  return {
    pages: doc.pages.map((page) =>
      page.id === pageId
        ? { ...page, imageIds: [...page.imageIds, ...ids] }
        : page,
    ),
    images: [...doc.images, ...images],
  };
}

/**
 * Superposition d'une image dans sa page : `"front"` la place en dernier
 * (dessinée au premier plan), `"back"` en premier (au fond). L'aperçu
 * (empilement CSS) et le PDF (ordre de `drawImage`) suivent `imageIds`.
 */
export function withImageZOrder(
  doc: PdfDocument,
  imageId: string,
  position: "front" | "back",
): PdfDocument {
  return {
    ...doc,
    pages: doc.pages.map((page) => {
      if (!page.imageIds.includes(imageId)) return page;
      const others = page.imageIds.filter((id) => id !== imageId);
      return {
        ...page,
        imageIds:
          position === "front"
            ? [...others, imageId]
            : [imageId, ...others],
      };
    }),
  };
}

/** Images d'une page, dans l'ordre de superposition (fond → premier plan). */
export function imagesOfPage(doc: PdfDocument, pageId: string): PdfImage[] {
  const page = doc.pages.find((item) => item.id === pageId);
  if (page === undefined) return [];
  return page.imageIds
    .map((id) => doc.images.find((image) => image.id === id))
    .filter((image): image is PdfImage => image !== undefined);
}

/** Cycle d'orientation par page : global → portrait → paysage → global. */
export function nextPageOrientation(
  current: PdfOrientation | null,
): PdfOrientation | null {
  if (current === null) return "portrait";
  if (current === "portrait") return "landscape";
  return null;
}

/** Fixe (ou réinitialise à `null`) l'orientation d'une page. */
export function withPageOrientation(
  doc: PdfDocument,
  pageId: string,
  orientation: PdfOrientation | null,
): PdfDocument {
  return {
    ...doc,
    pages: doc.pages.map((page) =>
      page.id === pageId ? { ...page, orientation } : page,
    ),
  };
}

/**
 * Réglages appliqués à une page : surcharge d'orientation par page si
 * renseignée, sinon le réglage global. Sert à la feuille, aux miniatures et
 * à la génération du PDF — l'aperçu correspond toujours au PDF final.
 */
export function settingsForPage(
  settings: PdfDocumentSettings,
  page: Pick<PdfPage, "orientation">,
): PdfDocumentSettings {
  return {
    ...settings,
    orientation: page.orientation ?? settings.orientation,
  };
}

/** Page contenant une image, sinon `null`. */
export function pageOfImage(doc: PdfDocument, imageId: string): PdfPage | null {
  return doc.pages.find((page) => page.imageIds.includes(imageId)) ?? null;
}

/**
 * Réinitialise les surcharges d'orientation de **toutes** les pages (elles
 * suivent de nouveau le réglage global). Appelée quand l'orientation globale
 * change : plus de bouton « bleu activé » orphelin du nouveau réglage.
 */
export function resetPageOrientations(doc: PdfDocument): PdfDocument {
  if (doc.pages.every((page) => page.orientation === null)) return doc;
  return {
    ...doc,
    pages: doc.pages.map((page) => ({ ...page, orientation: null })),
  };
}