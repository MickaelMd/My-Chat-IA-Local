/**
 * Types du convertisseur images → PDF (phase 16). L'état vit **en mémoire
 * dans la page** : un rechargement repart de zéro (aucune sauvegarde).
 * Les types de mise en page (`ImagePlacement`, `PdfDocumentSettings`) vivent
 * dans `@chat-local/shared` (fonction pure unique, aperçu = PDF final).
 */

import type { ImagePlacement, PdfOrientation } from "@chat-local/shared";

/** Une image ajoutée à l'outil (placement utilisateur + fichier source). */
export interface PdfImage {
  id: string;
  /** Fichier d'origine (jamais envoyé : tout reste dans le navigateur). */
  file: File;
  /** URL de prévisualisation (`createObjectURL`, révoquée au retrait). */
  previewUrl: string;
  sourceWidth: number;
  sourceHeight: number;
  /** Proportions verrouillées pendant le redimensionnement (case à cocher). */
  lockAspect: boolean;
  /** Saisies utilisateur : mode de taille, décalage, personnalisé. */
  placement: ImagePlacement;
}

/**
 * Une page du PDF. `imageIds` est la **liste** des images posées, dans
 * l'ordre de superposition (premier élément = au fond) : une seule image en
 * phase A, plusieurs en phase 17 sans changement de modèle.
 */
export interface PdfPage {
  id: string;
  imageIds: string[];
  /** Surcharge d'orientation **par page** ; `null` = suit le réglage global. */
  orientation: PdfOrientation | null;
}

/** Document complet : pages + images (référencées par id). */
export interface PdfDocument {
  pages: PdfPage[];
  images: PdfImage[];
}

/** Message français d'un refus d'ajout (bannière dismissible). */
export type RejectionBanner = string | null;