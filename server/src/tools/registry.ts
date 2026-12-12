/**
 * Registre des outils pratiques de la page `/outils`. Un outil « existe »
 * s'il figure ici : le client sait l'afficher et l'admin peut l'activer ou le
 * désactiver depuis la page administration (`/api/admin/tools`). Un outil
 * désactivé est invisible pour tous (`GET /api/tools` ne le renvoie pas).
 *
 * Chaque outil s'ajoute à cette liste ; il reste **désactivé par défaut**
 * (aucune ligne `tool_states`) : l'admin l'active depuis `/admin`.
 */
export interface ToolDefinition {
  /** Identifiant stable (ex. `image-converter`) ; sert de clé en base. */
  id: string;
  /** Nom affiché (admin et page `/outils`). */
  label: string;
  /** Description courte (admin et page `/outils`). */
  description: string;
}

/** Outils connus par l'application, dans l'ordre d'affichage. */
export const KNOWN_TOOLS: readonly ToolDefinition[] = [
  {
    id: "image-converter",
    label: "Convertisseur d'image",
    description:
      "Convertit des images (JPEG, PNG, WebP, AVIF, GIF, TIFF, BMP, ICO, SVG, HEIC) sans aucune conservation côté serveur.",
  },
  {
    id: "image-to-pdf",
    label: "Convertisseur images → PDF",
    description:
      "Assemble des images en un PDF avec prévisualisation : 100 % navigateur, aucune image n'est envoyée au serveur.",
  },
];

/** Définition d'un outil par son identifiant, sinon `undefined`. */
export function findTool(
  tools: readonly ToolDefinition[],
  id: string,
): ToolDefinition | undefined {
  return tools.find((tool) => tool.id === id);
}