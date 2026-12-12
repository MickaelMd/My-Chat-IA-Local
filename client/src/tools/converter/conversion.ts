/**
 * File de conversion du convertisseur (phase 14) : réservation des noms de
 * sortie sans doublon (`photo.png` → `photo.jpg`, deux `photo.png` →
 * `photo-2.jpg`…), exécution bornée (2–3 en parallèle) et erreurs **isolées
 * par fichier**. Le résultat reste en mémoire (Blob) : rien ne se télécharge
 * sans clic.
 */

import { convertImage } from "./api";
import type { ConverterPool } from "./converter-pool";
import { optionsSignature, resolveOptions, uniqueOutputName } from "./logic";
import type { ConverterSettings } from "./logic";
import { errorMessage, type ConverterFile } from "./types";

export interface ConversionQueueDeps {
  getFiles: () => ConverterFile[];
  getSettings: () => ConverterSettings;
  patchFile: (id: string, patch: Partial<ConverterFile>) => void;
  /** Passe les lignes réservées en « conversion… ». */
  markConverting: (nameById: ReadonlyMap<string, string>) => void;
  /** Appelée après chaque tâche (succès ou erreur) : relance les estimations. */
  onSettled: () => void;
  pool: ConverterPool;
}

export function createConversionQueue(deps: ConversionQueueDeps) {
  /** Identifiants en file ou en cours de conversion (anti double-lancement). */
  const pending = new Set<string>();

  return {
    /** Met en file la conversion des identifiants donnés (déjà à jour ignorés). */
    enqueue(ids: readonly string[]): void {
      const jobs: Array<{ id: string; name: string }> = [];
      for (const id of ids) {
        if (pending.has(id)) continue;
        const entry = deps.getFiles().find((f) => f.id === id);
        if (entry === undefined || entry.status === "converting") continue;
        pending.add(id);
        // Noms déjà réservés par les autres fichiers ; la reconversion peut
        // réutiliser son propre nom.
        const taken = new Set<string>();
        for (const other of deps.getFiles()) {
          if (other.id !== id && other.outputName !== null) {
            taken.add(other.outputName.toLowerCase());
          }
        }
        for (const job of jobs) taken.add(job.name.toLowerCase());
        const format = entry.formatOverride ?? deps.getSettings().format;
        jobs.push({ id, name: uniqueOutputName(entry.file.name, format, taken) });
      }
      if (jobs.length === 0) return;

      const nameById = new Map(jobs.map((job) => [job.id, job.name]));
      deps.markConverting(nameById);

      for (const job of jobs) {
        deps.pool.add(async () => {
          try {
            const entry = deps.getFiles().find((f) => f.id === job.id);
            if (entry === undefined) return; // fichier retiré entre-temps
            const options = resolveOptions(deps.getSettings(), entry.formatOverride);
            const sig = optionsSignature(options);
            const blob = await convertImage(entry.file, options);
            deps.patchFile(job.id, {
              status: "done",
              resultBlob: blob,
              resultBytes: blob.size,
              outputName: job.name,
              convertedSignature: sig,
              error: null,
            });
          } catch (err) {
            deps.patchFile(job.id, { status: "error", error: errorMessage(err) });
          } finally {
            pending.delete(job.id);
            deps.onSettled();
          }
        });
      }
    },
  };
}