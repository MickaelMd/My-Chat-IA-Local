import type { CharacterDTO } from "@chat-local/shared";
import { Avatar } from "./Avatar";

interface CharacterCardProps {
  character: CharacterDTO;
  onOpen: () => void;
}

/**
 * Carte de la galerie role play : fond `--panel`, bordure `--border`, avatar
 * rond 56 px (sinon initiale du nom), nom et phrase d'accroche en mono
 * `--muted`. Clic = page du personnage.
 */
export function CharacterCard({ character, onOpen }: CharacterCardProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-[3px] border border-border bg-panel p-4 text-left transition-colors hover:border-accent"
    >
      <Avatar avatarId={character.avatar_id} name={character.name} size={56} />
      <span className="min-w-0">
        <span className="block truncate text-sm text-text">{character.name}</span>
        <span className="mt-0.5 block truncate font-mono text-xs text-muted">
          {character.tagline}
        </span>
      </span>
    </button>
  );
}