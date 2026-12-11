import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { ArrowUp, ImagePlus, Square, X } from "lucide-react";
import { uploadImage } from "../api";
import { errorMessage } from "../hooks/sse-turn";

/** Hauteur max du champ ≈ 8 lignes (15 px × 1.6) + paddings verticaux. */
const MAX_HEIGHT_PX = 212;

/** Images maximum par message (limite du serveur, `messages.ts`). */
const MAX_IMAGES = 8;

/** Formats acceptés (mime), identiques à la liste du serveur. */
const ACCEPTED_MIMES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
const ACCEPT_INPUT = "image/png,image/jpeg,image/webp";

/** 10 Mo : même borne que le serveur. */
const MAX_BYTES = 10 * 1024 * 1024;

const TYPE_ERROR = "Type de fichier non autorisé. Formats acceptés : PNG, JPEG, WebP.";
const SIZE_ERROR = "Fichier trop volumineux. Taille maximale : 10 Mo.";
const COUNT_ERROR = "Au plus 8 images par message.";

/** Image prête à être envoyée : déjà téléversée, identifiant serveur en main. */
interface PendingImage {
  id: string;
  url: string;
  filename: string;
}

interface ComposerProps {
  /** Pendant la génération, le bouton envoyer devient un carré « stop ». */
  streaming: boolean;
  /**
   * Mode role play : un envoi à vide est permis — c'est un « continue », la
   * réponse du personnage reprend l'histoire là où elle s'est arrêtée.
   */
  allowEmpty?: boolean;
  /** `attachmentIds` = images déjà téléversées (vides si aucun texte seul). */
  onSend: (content: string, attachmentIds: string[]) => void;
  onStop: () => void;
}

/**
 * Barre de saisie DESIGN.md : pilule arrondie, champ qui grandit jusqu'à 8
 * lignes, Entrée = envoyer, Maj+Entrée = nouvelle ligne. À droite, bouton rond
 * blanc (flèche noire) qui devient un carré « stop » pendant la génération, et
 * à côté un bouton rond bordé pour joindre une image (presse-papiers accepté
 * aussi). Les images jointes apparaissent en vignettes 56 px au-dessus du
 * champ, avec une croix pour retirer. En mode RP (`allowEmpty`), l'envoi à
 * vide reste possible : c'est un « continue ».
 *
 * Glisser-déposer : géré au niveau de la **fenêtre** — une image lâchée
 * n'importe où dans la page est jointe au message (au lieu que le navigateur
 * navigue vers l'image), avec une surface de dépôt pleine page pendant le
 * glisser.
 */
export function Composer({ streaming, allowEmpty = false, onSend, onStop }: ComposerProps) {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  /** Pendant qu'on fait glisser des fichiers sur la fenêtre : surface de dépôt visible. */
  const [windowDrag, setWindowDrag] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-hauteur : on repart de « auto » pour mesurer, puis on plafonne.
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight, MAX_HEIGHT_PX)}px`;
    area.style.overflowY = area.scrollHeight > MAX_HEIGHT_PX ? "auto" : "hidden";
  }, [value]);

  /** Téléverse chaque fichier (avec pré-vérifications client) et ajoute les vignettes. */
  const addFiles = useCallback(
    async (files: File[]): Promise<void> => {
      if (files.length === 0) return;
      setUploadError(null);

      const room = MAX_IMAGES - pending.length;
      if (room <= 0) {
        setUploadError(COUNT_ERROR);
        return;
      }
      const accepted: File[] = [];
      let problem: string | null = null;
      for (const file of files) {
        if (!ACCEPTED_MIMES.includes(file.type)) problem = TYPE_ERROR;
        else if (file.size > MAX_BYTES) problem = SIZE_ERROR;
        else accepted.push(file);
      }
      if (problem !== null) setUploadError(problem);

      const chosen = accepted.slice(0, room);
      if (accepted.length > room) setUploadError(COUNT_ERROR);
      if (chosen.length === 0) return;

      setUploading(true);
      const added: PendingImage[] = [];
      for (const file of chosen) {
        try {
          const uploaded = await uploadImage(file);
          added.push({ id: uploaded.id, url: uploaded.url, filename: uploaded.filename });
        } catch (err: unknown) {
          setUploadError(errorMessage(err));
        }
      }
      if (added.length > 0) setPending((current) => [...current, ...added]);
      setUploading(false);
    },
    [pending.length],
  );

  const removePending = (id: string): void => {
    setPending((current) => current.filter((image) => image.id !== id));
  };

  // Glisser-déposer d'images **partout dans la fenêtre** : sans `preventDefault`
  // sur « dragover », le navigateur naviguerait vers l'image lâchée (et la
  // conversation serait perdue) ; « drop » ne se déclenche que si « dragover »
  // a été préventé. On ne touche qu'aux glissements contenant des fichiers —
  // les autres (sélection de texte, URL…) gardent le comportement natif.
  useEffect(() => {
    const hasFiles = (event: globalThis.DragEvent): boolean =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const onDragOver = (event: globalThis.DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setWindowDrag(true);
    };
    const onDragLeave = (event: globalThis.DragEvent): void => {
      // Le pointeur quitte la fenêtre (pas seulement un élément enfant).
      if (event.relatedTarget === null) setWindowDrag(false);
    };
    const onDrop = (event: globalThis.DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setWindowDrag(false);
      void addFiles(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [addFiles]);

  const submit = (): void => {
    if (streaming || uploading) return;
    const content = value.trim();
    // En mode RP, l'envoi à vide est un « continue » : il passe.
    if (content === "" && pending.length === 0 && !allowEmpty) return;
    onSend(content, pending.map((image) => image.id));
    setValue("");
    setPending([]);
    setUploadError(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  /** Coller depuis le presse-papiers : les images sont détectées et téléversées. */
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    event.preventDefault();
    void addFiles(files);
  };

  const canSend =
    (value.trim() !== "" || pending.length > 0 || allowEmpty) && !streaming && !uploading;

  return (
    <div className="border-t border-border bg-bg px-4 py-3">
      <div className="mx-auto w-full max-w-[760px]">
        {pending.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {pending.map((image) => (
              <div key={image.id} className="relative">
                <img
                  src={image.url}
                  alt={image.filename}
                  className="h-14 w-14 rounded-[3px] border border-border object-cover"
                />
                <button
                  type="button"
                  onClick={() => removePending(image.id)}
                  aria-label={`Retirer ${image.filename}`}
                  title="Retirer"
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-raised text-muted hover:text-accent"
                >
                  <X size={12} aria-hidden />
                </button>
              </div>
            ))}
          </div>
        )}

        {uploadError !== null && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {uploadError}
          </p>
        )}

        <div className="flex items-end gap-2 rounded-3xl border border-border bg-panel px-3 py-2">
          <textarea
            ref={areaRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            rows={1}
            placeholder="Message…"
            aria-label="Message"
            className="min-w-0 flex-1 resize-none bg-transparent py-1.5 text-text placeholder:text-muted focus:outline-none"
          />

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_INPUT}
            multiple
            className="hidden"
            aria-hidden
            tabIndex={-1}
            onChange={(event) => {
              void addFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={streaming || uploading}
            aria-label="Joindre une image"
            title="Joindre une image"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border text-muted hover:text-accent disabled:opacity-40"
          >
            <ImagePlus size={18} aria-hidden />
          </button>

          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Arrêter la génération"
              title="Arrêter"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] bg-white text-black"
            >
              <Square size={14} fill="currentColor" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label={allowEmpty ? "Envoyer (à vide : continuer)" : "Envoyer"}
              title={allowEmpty ? "Envoyer (à vide : continuer l'histoire)" : "Envoyer"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-black disabled:opacity-40"
            >
              <ArrowUp size={18} aria-hidden />
            </button>
          )}
        </div>
      </div>

      {windowDrag && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center border-2 border-dashed border-accent bg-bg/80 p-4"
        >
          <div className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-panel px-6 py-5 text-center">
            <ImagePlus size={22} className="text-accent" aria-hidden />
            <p className="text-sm text-text">Déposez pour joindre une image au message</p>
            <p className="text-xs text-muted">PNG, JPEG ou WebP · 10 Mo max · 8 images par message</p>
          </div>
        </div>
      )}
    </div>
  );
}