/**
 * Estimations du convertisseur (phase 14) : cache par signature
 * (`nom:taille|options`) pour ne relancer le serveur qu'une seule fois par
 * couple fichier/réglages ; au-delà, file bornée côté hook. Les estimations
 * périmées (réglages changés) sont relancées par `refresh()`.
 */

import type { ConvertOptions } from "@chat-local/shared";
import { estimateImage } from "./api";
import { fileKey } from "./add-files";
import type { ConverterPool } from "./converter-pool";
import type { ConverterFile } from "./types";

export interface EstimatorUpdate {
  id: string;
  patch: Partial<ConverterFile>;
}

export interface EstimatorDeps {
  getFiles: () => ConverterFile[];
  /** Signature des options résolues pour cette ligne, à l'instant T. */
  signatureOf: (entry: ConverterFile) => string;
  patchFile: (id: string, patch: Partial<ConverterFile>) => void;
  applyUpdates: (updates: readonly EstimatorUpdate[]) => void;
  pool: ConverterPool;
  /** Options à envoyer pour une ligne (réglages courants). */
  optionsOf: (entry: ConverterFile) => ConvertOptions;
}

export function createEstimator(deps: EstimatorDeps) {
  const cache = new Map<string, number>();
  const inFlight = new Set<string>();

  return {
    /** Relance les estimations dépassées (cache d'abord, serveur ensuite). */
    refresh(): void {
      const updates: EstimatorUpdate[] = [];
      for (const entry of deps.getFiles()) {
        const sig = deps.signatureOf(entry);
        if (entry.estimatedSignature === sig && entry.estimatedBytes !== null) continue;
        if (entry.status === "converting") continue;
        if (entry.status === "done" && entry.convertedSignature === sig) continue;

        const key = `${fileKey(entry.file)}|${sig}`;
        const cached = cache.get(key);
        if (cached !== undefined) {
          updates.push({
            id: entry.id,
            patch: {
              estimating: false,
              estimatedBytes: cached,
              estimatedSignature: sig,
            },
          });
          continue;
        }
        if (!inFlight.has(key)) {
          inFlight.add(key);
          deps.pool.add(async () => {
            try {
              const bytes = await estimateImage(entry.file, deps.optionsOf(entry));
              cache.set(key, bytes);
              const current = deps.getFiles().find((f) => f.id === entry.id);
              if (current !== undefined && deps.signatureOf(current) === sig) {
                deps.patchFile(entry.id, {
                  estimating: false,
                  estimatedBytes: bytes,
                  estimatedSignature: sig,
                });
              }
            } catch {
              const current = deps.getFiles().find((f) => f.id === entry.id);
              if (current !== undefined) deps.patchFile(entry.id, { estimating: false });
            } finally {
              inFlight.delete(key);
            }
          });
        }
        updates.push({ id: entry.id, patch: { estimating: true } });
      }
      if (updates.length > 0) deps.applyUpdates(updates);
    },
  };
}