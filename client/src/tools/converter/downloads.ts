/**
 * Téléchargement des images converties (phases 14–15) — **uniquement au clic**.
 *
 * Aucun téléchargement automatique, aucune fenêtre/pop-up : le clic sur
 * « Télécharger » (un fichier) ou « Tout télécharger (ZIP) » déclenche un
 * `<a download>` programmatique sur le Blob déjà en mémoire (geste
 * utilisateur).
 *
 * Le ZIP est fabriqué **dans le navigateur** avec `fflate` (`zip` asynchrone) :
 * le serveur ne génère jamais de ZIP (règle de confidentialité : rien n'est
 * conservé, rien ne transite).
 */

import { zip } from "fflate";

/** Une entrée du ZIP : nom de sortie + image convertie. */
export interface ZipEntry {
  name: string;
  blob: Blob;
}

/** Télécharge un Blob sous le nom donné (révocation de l'URL après clic). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // L'URL doit survivre au démarrage du téléchargement chez certains
  // navigateurs ; elle est révoquée un instant plus tard.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * « Tout télécharger (ZIP) » : l'archive est construite en mémoire
 * (`fflate.zip` asynchrone, un `Uint8Array` par entrée), puis téléchargée
 * sous le nom donné. Appelée **uniquement** sur clic de l'utilisateur.
 */
export async function downloadZip(
  entries: readonly ZipEntry[],
  zipName: string,
): Promise<void> {
  const files: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    files[entry.name] = new Uint8Array(await entry.blob.arrayBuffer());
  }
  const archive = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    zip(files, (err, data) => {
      if (err !== null) reject(err);
      else resolve(data);
    });
  });
  downloadBlob(new Blob([archive], { type: "application/zip" }), zipName);
}