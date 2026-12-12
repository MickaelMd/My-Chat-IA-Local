/**
 * Orchestration du glisser-déposer (phase 16) : capteurs dnd-kit, gestion
 * des dépôts d'images (même page → décalage en points via l'échelle mesurée
 * de la feuille ; autre page → déplacement) et réordonnancement des pages
 * par les miniatures.
 */

import { useCallback, useRef, useState } from "react";
import {
  PointerSensor,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { NEW_PAGE_DROP_ID, pageIdOfDrop, type DragData } from "./dnd";
import type { PdfDocumentApi } from "./usePdfDocument";
import type { PdfDocument } from "./types";

export interface PdfDragApi {
  sensors: ReturnType<typeof useSensors>;
  onDragStart: (event: DragStartEvent) => void;
  onDragEnd: (event: DragEndEvent) => void;
  onDragCancel: (event: DragCancelEvent) => void;
  handleScaleChange: (pageId: string, scale: number) => void;
  /** Échelle points → pixels d'une feuille mesurée (aperçu de glisser). */
  getScale: (pageId: string) => number;
  /** Image en cours de glisser (null sinon) — pilote le DragOverlay. */
  activeImageId: string | null;
}

/** Hook de drag : à monter dans le composant qui contient le DndContext. */
export function usePdfDrag(
  doc: PdfDocument,
  api: PdfDocumentApi,
): PdfDragApi {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  // Échelle points → pixels de chaque feuille (décalages au déposage).
  const scalesRef = useRef(new Map<string, number>());
  const [activeImageId, setActiveImageId] = useState<string | null>(null);

  const handleScaleChange = useCallback((pageId: string, scale: number): void => {
    scalesRef.current.set(pageId, scale);
  }, []);

  const getScale = useCallback((pageId: string): number => {
    return scalesRef.current.get(pageId) ?? 1;
  }, []);

  /** Démarrage du glisser : on suit l'image (DragOverlay) et on la sélectionne. */
  const onDragStart = (event: DragStartEvent): void => {
    const data = event.active.data.current as DragData | undefined;
    if (data?.kind === "image" && data.imageId !== undefined) {
      setActiveImageId(data.imageId);
      api.selectImage(data.imageId);
    } else {
      setActiveImageId(null);
    }
  };

  const onDragCancel = (_event: DragCancelEvent): void => {
    setActiveImageId(null);
  };

  const onDragEnd = (event: DragEndEvent): void => {
    setActiveImageId(null);
    const { active, over } = event;
    if (over === null) return;
    const data = active.data.current as DragData | undefined;
    const overId = String(over.id);

    if (data?.kind === "image" && data.imageId !== undefined) {
      handleImageDrop(data.imageId, overId, event.delta.x, event.delta.y);
      return;
    }
    if (data?.kind === "page") {
      const targetId = pageIdOfDrop(overId);
      if (targetId !== null && targetId !== String(active.id)) {
        api.movePage(String(active.id), targetId);
      }
    }
  };

  /** Dépôt d'une image : même page → décalage ; autre page → déplacement. */
  const handleImageDrop = (
    imageId: string,
    overId: string,
    deltaX: number,
    deltaY: number,
  ): void => {
    if (overId === NEW_PAGE_DROP_ID) {
      api.addPageWithImage(imageId);
      return;
    }
    const targetPageId = pageIdOfDrop(overId);
    if (targetPageId === null) return;
    const sourcePage = doc.pages.find((page) => page.imageIds.includes(imageId));
    if (sourcePage === undefined) return;
    if (sourcePage.id === targetPageId) {
      const image = doc.images.find((item) => item.id === imageId);
      if (image === undefined) return;
      const scale = scalesRef.current.get(targetPageId) ?? 1;
      api.updatePlacement(imageId, {
        offsetX: image.placement.offsetX + deltaX / scale,
        offsetY: image.placement.offsetY + deltaY / scale,
      });
    } else {
      api.moveImageToPage(imageId, targetPageId);
    }
  };

  return {
    sensors,
    onDragStart,
    onDragEnd,
    onDragCancel,
    handleScaleChange,
    getScale,
    activeImageId,
  };
}