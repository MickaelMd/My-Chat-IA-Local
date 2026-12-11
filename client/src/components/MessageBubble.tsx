import { useEffect, useRef, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import type { AttachmentDTO, MessageDTO } from "@chat-local/shared";
import { Avatar } from "./Avatar";
import { Lightbox } from "./Lightbox";
import { Markdown } from "./Markdown";
import { MessageActions } from "./MessageActions";

/** Source d'un avatar de bulle (personnage ou persona), phase 11. */
export interface BubbleAvatar {
  /** Identifiant d'attachment ; `null` = initiale du nom. */
  avatarId: string | null;
  name: string;
}

/** Bloc `réflexion/` repliable, affiché au-dessus de la réponse assistant. */
function ReasoningBlock({ reasoning }: { reasoning: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 rounded-[3px] border border-border bg-bg/40">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left"
      >
        <ChevronRight
          size={14}
          aria-hidden
          className={`text-muted transition-transform ${open ? "rotate-90" : ""}`}
        />
        <span className="font-mono text-xs text-muted">réflexion/</span>
      </button>
      {open && (
        <div className="border-t border-border px-3 py-2">
          <p className="whitespace-pre-wrap font-mono text-xs leading-5 text-muted">{reasoning}</p>
        </div>
      )}
    </div>
  );
}

/** Vignette d'image dans une bulle ; un clic ouvre l'aperçu en grand. */
function AttachmentThumb({
  attachment,
  onOpen,
}: {
  attachment: AttachmentDTO;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Agrandir ${attachment.filename}`}
      title={`Agrandir ${attachment.filename}`}
      className="shrink-0"
    >
      <img
        src={attachment.url}
        alt={attachment.filename}
        className="h-24 w-24 rounded-[3px] border border-border object-cover"
      />
    </button>
  );
}

/**
 * Texte d'un message utilisateur en mode RP : les `*actions*` sont rendues en
 * italique gris sans les étoiles (comme les réponses du personnage), le reste
 * du texte est préservé tel quel (pas de markdown complet).
 */
function RpText({ content }: { content: string }) {
  // Regex recreée à chaque appel : une regex globale conserve `lastIndex`.
  const action = /(?<!\*)\*([^*]+)\*(?!\*)/g;
  const parts: Array<{ action: boolean; text: string }> = [];
  let cursor = 0;
  let match = action.exec(content);
  while (match !== null) {
    if (match.index > cursor) {
      parts.push({ action: false, text: content.slice(cursor, match.index) });
    }
    parts.push({ action: true, text: match[1] });
    cursor = match.index + match[0].length;
    match = action.exec(content);
  }
  if (cursor < content.length) parts.push({ action: false, text: content.slice(cursor) });
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((part, index) =>
        part.action ? (
          <em key={index} className="text-muted">
            {part.text}
          </em>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

export interface MessageBubbleProps {
  message: MessageDTO;
  /** Branche courante (1-based parmi les frères) ; null s'il n'y a qu'une branche. */
  branch: { index: number; total: number } | null;
  /** Nombre de messages supprimés avec ce message (sous-arbre inclus). */
  deleteCount: number;
  /** Pendant la génération : la ligne d'actions est masquée. */
  busy: boolean;
  /**
   * Édition d'un message. L'appelant décide du mécanisme : message utilisateur
   * = nouveau frère via `parentId` ; message de l'assistant **en mode RP** =
   * édition **en place** (cette discussion seulement, sans nouvelle réponse).
   * `keptAttachmentIds` = images conservées (l'appelant en fait des copies).
   */
  onEdit: (content: string, keptAttachmentIds: string[]) => void;
  onRegenerate: () => void;
  onDelete: () => void;
  /** Branche précédente (-1) ou suivante (+1). */
  onBranch: (step: -1 | 1) => void;
  /** Mode role play : les `*actions*` sont rendues en `--muted` et les avatars s'affichent. */
  rp?: boolean;
  /** Avatar du personnage (bulle assistant) ; ignoré hors mode RP. */
  characterAvatar?: BubbleAvatar | null;
  /** Avatar du persona (bulle utilisateur) ; ignoré hors mode RP. */
  personaAvatar?: BubbleAvatar | null;
}

/**
 * Bulle de message façon DESIGN.md : assistant à gauche, utilisateur à droite
 * (bordure gauche accent). Sous la bulle, une ligne d'actions discrète (visible
 * au survol, toujours visible sur mobile) : compteur de branches `‹ n/total ›`
 * avec flèches, puis copier, éditer (tous les messages utilisateur, et les
 * messages de l'assistant en mode RP), régénérer (assistant), supprimer (avec
 * confirmation indiquant le nombre de messages du sous-arbre).
 * En mode RP (`rp`) : avatar rond de 32 px à côté de la bulle (personnage à
 * gauche, persona à droite), `*actions*` du personnage en `--muted` et les
 * `*actions*` de l'utilisateur rendues en italique gris (sans les étoiles).
 */
export function MessageBubble({
  message,
  branch,
  deleteCount,
  busy,
  onEdit,
  onRegenerate,
  onDelete,
  onBranch,
  rp = false,
  characterAvatar = null,
  personaAvatar = null,
}: MessageBubbleProps) {
  const isUser = message.role === "user";
  const streaming = message.status === "streaming";
  // En mode RP, un rond de 32 px à côté de la bulle : personnage à gauche,
  // persona à droite. En mode chat, jamais d'avatar (comportement inchangé).
  const avatar = rp ? (isUser ? personaAvatar : characterAvatar) : null;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  /** Images conservées pendant l'édition (retirables une à une). */
  const [keptIds, setKeptIds] = useState<string[]>([]);
  /** Image ouverte dans l'aperçu en grand (null si fermé). */
  const [lightbox, setLightbox] = useState<AttachmentDTO | null>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  // À l'ouverture de l'édition : brouillon = contenu du message, toutes les
  // images conservées, focus en fin.
  useEffect(() => {
    if (!editing) return;
    setDraft(message.content);
    setKeptIds(message.attachments.map((attachment) => attachment.id));
    const area = draftRef.current;
    if (area !== null) {
      area.focus();
      area.setSelectionRange(area.value.length, area.value.length);
    }
  }, [editing, message.content, message.attachments]);

  const submitEdit = (): void => {
    const content = draft.trim();
    setEditing(false);
    const unchanged =
      content === message.content && keptIds.length === message.attachments.length;
    if (unchanged) return;
    if (content === "" && keptIds.length === 0) return;
    onEdit(content, keptIds);
  };

  return (
    <div className={`group flex flex-col ${isUser ? "items-end" : "items-start"}`}>
      {/* Ligne bulle + avatar (mode RP) : l'avatar est aligné avec le haut de
          la bulle ; utilisateur à droite (avatar à droite de la bulle). */}
      <div className={`flex max-w-[85%] items-start gap-2 ${isUser ? "flex-row-reverse" : ""}`}>
        {avatar !== null && (
          <Avatar avatarId={avatar.avatarId} name={avatar.name} size={32} />
        )}
        <div
          className={`min-w-0 rounded-2xl px-[18px] py-[14px] text-text ${
            isUser ? "border-l-2 border-accent bg-bubble" : "bg-bubble"
          }`}
        >
          {!isUser && message.reasoning !== null && message.reasoning !== "" && (
            <ReasoningBlock reasoning={message.reasoning} />
          )}

          {!editing && message.attachments.length > 0 && (
            <div className={`mb-2 flex flex-wrap gap-2 ${isUser ? "justify-end" : ""}`}>
              {message.attachments.map((attachment) => (
                <AttachmentThumb
                  key={attachment.id}
                  attachment={attachment}
                  onOpen={() => setLightbox(attachment)}
                />
              ))}
            </div>
          )}

          {editing ? (
            <div className="flex flex-col gap-2">
              {message.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {message.attachments
                    .filter((attachment) => keptIds.includes(attachment.id))
                    .map((attachment) => (
                      <div key={attachment.id} className="relative">
                        <img
                          src={attachment.url}
                          alt={attachment.filename}
                          className="h-14 w-14 rounded-[3px] border border-border object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setKeptIds((current) =>
                              current.filter((id) => id !== attachment.id),
                            )
                          }
                          aria-label={`Retirer ${attachment.filename}`}
                          title="Retirer"
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-raised text-muted hover:text-accent"
                        >
                          <X size={12} aria-hidden />
                        </button>
                      </div>
                    ))}
                </div>
              )}
              <textarea
                ref={draftRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setEditing(false);
                }}
                rows={3}
                className="w-[min(520px,70vw)] resize-y rounded-[3px] border border-border bg-bg px-2 py-1 text-sm text-text outline-none focus:border-accent"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-[3px] bg-raised px-3 py-1 font-mono text-xs text-muted hover:text-accent"
                >
                  annuler
                </button>
                <button
                  type="button"
                  onClick={submitEdit}
                  className="rounded-[3px] bg-accent px-3 py-1 font-mono text-xs text-white hover:bg-accent-hi"
                >
                  envoyer
                </button>
              </div>
            </div>
          ) : isUser ? (
            message.content !== "" &&
            (rp ? (
              <RpText content={message.content} />
            ) : (
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            ))
          ) : (
            <div className="break-words">
              <Markdown content={message.content} rp={rp} />
              {streaming && (
                <span aria-hidden className="ml-0.5 inline-block animate-pulse text-accent">
                  ▍
                </span>
              )}
            </div>
          )}

          {message.status === "error" && (
            <p className="mt-2 font-mono text-xs text-danger">la réponse a échoué</p>
          )}
        </div>
      </div>

      {!busy && (
        <MessageActions
          message={message}
          branch={branch}
          deleteCount={deleteCount}
          rp={rp}
          onEdit={() => setEditing(true)}
          onRegenerate={onRegenerate}
          onDelete={onDelete}
          onBranch={onBranch}
        />
      )}

      {lightbox !== null && (
        <Lightbox
          url={lightbox.url}
          filename={lightbox.filename}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}