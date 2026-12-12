/**
 * Hook du convertisseur d'image (phase 14) : état du lot, réglages,
 * ajouts/retraits. Les estimations (debounce 300 ms) et la file de conversion
 * (2–3 en parallèle) vivent dans `estimation.ts` et `conversion.ts`.
 * Les fichiers restent **en mémoire** (`File` / `Blob`) ; rien ne se
 * télécharge sans clic.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ImageOutputFormat } from "@chat-local/shared";
import { fileKey, rejectionMessage, validateIncoming } from "./add-files";
import { ConverterPool } from "./converter-pool";
import { createConversionQueue } from "./conversion";
import { createEstimator, type EstimatorUpdate } from "./estimation";
import {
  DEFAULT_SETTINGS,
  newId,
  optionsSignature,
  resolveOptions,
  type ConverterSettings,
} from "./logic";
import type { ConverterFile } from "./types";

const PARALLELISM = 3;

export function useImageConverter() {
  const [files, setFiles] = useState<ConverterFile[]>([]);
  const [settings, setSettings] = useState<ConverterSettings>(DEFAULT_SETTINGS);
  const [rejections, setRejections] = useState<string | null>(null);

  const filesRef = useRef(files);
  filesRef.current = files;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const poolRef = useRef<ConverterPool | null>(null);
  if (poolRef.current === null) poolRef.current = new ConverterPool(PARALLELISM);

  const patchFile = useCallback((id: string, patch: Partial<ConverterFile>): void => {
    setFiles((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  }, []);

  const applyUpdates = useCallback((updates: readonly EstimatorUpdate[]): void => {
    setFiles((prev) =>
      prev.map((entry) => {
        const update = updates.find((u) => u.id === entry.id);
        return update === undefined ? entry : { ...entry, ...update.patch };
      }),
    );
  }, []);

  const signatureFor = useCallback(
    (entry: ConverterFile): string =>
      optionsSignature(resolveOptions(settingsRef.current, entry.formatOverride)),
    [],
  );
  const optionsOf = useCallback(
    (entry: ConverterFile) => resolveOptions(settingsRef.current, entry.formatOverride),
    [],
  );

  const estimatorRef = useRef<ReturnType<typeof createEstimator> | null>(null);
  if (estimatorRef.current === null) {
    estimatorRef.current = createEstimator({
      getFiles: () => filesRef.current,
      signatureOf: signatureFor,
      patchFile,
      applyUpdates,
      pool: poolRef.current,
      optionsOf,
    });
  }

  const queueRef = useRef<ReturnType<typeof createConversionQueue> | null>(null);
  if (queueRef.current === null) {
    queueRef.current = createConversionQueue({
      getFiles: () => filesRef.current,
      getSettings: () => settingsRef.current,
      patchFile,
      markConverting: (nameById) =>
        setFiles((prev) =>
          prev.map((entry) => {
            const name = nameById.get(entry.id);
            return name === undefined
              ? entry
              : { ...entry, status: "converting" as const, error: null, outputName: name };
          }),
        ),
      onSettled: () => estimatorRef.current?.refresh(),
      pool: poolRef.current,
    });
  }

  // Digest des facteurs de recalcul : réglages du lot + format par fichier.
  // Les seuls changements de statut ne déclenchent pas de recalcul.
  const digest = useMemo(() => {
    const batch = optionsSignature(resolveOptions(settings, null));
    const overrides = files
      .map((entry) => `${entry.id}:${entry.formatOverride ?? ""}`)
      .join(",");
    return `${batch}|${overrides}`;
  }, [settings, files]);

  useEffect(() => {
    const timer = window.setTimeout(() => estimatorRef.current?.refresh(), 300);
    return () => window.clearTimeout(timer);
  }, [digest]);

  const addFiles = useCallback((incoming: readonly File[]): void => {
    const current = filesRef.current;
    const keys = new Set(current.map((entry) => fileKey(entry.file)));
    const { accepted, rejected } = validateIncoming(incoming, current.length, keys);
    setRejections(rejected.length > 0 ? rejectionMessage(rejected) : null);
    if (accepted.length === 0) return;
    const added: ConverterFile[] = accepted.map((file) => ({
      id: newId(),
      file,
      previewUrl: URL.createObjectURL(file),
      width: null,
      height: null,
      formatOverride: null,
      status: "waiting",
      estimating: false,
      estimatedBytes: null,
      estimatedSignature: null,
      resultBlob: null,
      resultBytes: null,
      outputName: null,
      convertedSignature: null,
      error: null,
    }));
    setFiles((prev) => [...prev, ...added]);
    for (const entry of added) {
      const image = new Image();
      image.onload = (): void => {
        setFiles((prev) =>
          prev.map((f) =>
            f.id === entry.id
              ? { ...f, width: image.naturalWidth, height: image.naturalHeight }
              : f,
          ),
        );
      };
      image.src = entry.previewUrl;
    }
  }, []);

  const removeFile = useCallback((id: string): void => {
    const target = filesRef.current.find((entry) => entry.id === id);
    if (target !== undefined) URL.revokeObjectURL(target.previewUrl);
    setFiles((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  const clearAll = useCallback((): void => {
    for (const entry of filesRef.current) URL.revokeObjectURL(entry.previewUrl);
    setFiles([]);
    setRejections(null);
  }, []);

  const setFormatOverride = useCallback(
    (id: string, format: ImageOutputFormat | null): void => {
      setFiles((prev) =>
        prev.map((entry) =>
          entry.id === id ? { ...entry, formatOverride: format } : entry,
        ),
      );
    },
    [],
  );

  const convertOne = useCallback((id: string): void => {
    queueRef.current?.enqueue([id]);
  }, []);

  const convertAll = useCallback((): void => {
    const ids = filesRef.current
      .filter((entry) => {
        if (entry.status === "converting") return false;
        if (
          entry.status === "done" &&
          entry.convertedSignature === signatureFor(entry)
        ) {
          return false; // déjà converti et à jour
        }
        return true;
      })
      .map((entry) => entry.id);
    queueRef.current?.enqueue(ids);
  }, [signatureFor]);

  const updateSettings = useCallback((patch: Partial<ConverterSettings>): void => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const dismissRejections = useCallback((): void => setRejections(null), []);

  // Révoquer les prévisualisations au démontage.
  useEffect(
    () => () => {
      for (const entry of filesRef.current) URL.revokeObjectURL(entry.previewUrl);
    },
    [],
  );

  return {
    files,
    settings,
    rejections,
    updateSettings,
    dismissRejections,
    addFiles,
    removeFile,
    clearAll,
    convertOne,
    convertAll,
    setFormatOverride,
    signatureFor,
  };
}