/**
 * Registre client minimal (phase 15) : identifiant d'outil → composant React
 * monté sur la page `/outils`. Le registre serveur (`KNOWN_TOOLS` côté
 * `server`, activation admin) reste la seule source de vérité sur ce qui
 * **existe** ; ce registre mappe ce qui a une interface client. Un outil
 * activé sans composant ici affiche une carte « bientôt disponible ».
 */

import type { ComponentType } from "react";
import { ImageConverterTool } from "./converter/ImageConverterTool";
import { PdfConverterTool } from "./pdf-converter/PdfConverterTool";

const TOOL_COMPONENTS: Readonly<Record<string, ComponentType>> = {
  "image-converter": ImageConverterTool,
  "image-to-pdf": PdfConverterTool,
};

/** Composant associé à un identifiant d'outil (`null` s'il n'existe pas). */
export function toolComponent(id: string): ComponentType | null {
  return TOOL_COMPONENTS[id] ?? null;
}