interface AvatarProps {
  /** Identifiant d'attachment (`avatar_id`) ; `null` = pas d'avatar. */
  avatarId: string | null;
  /** Nom affiché : sert à l'initiale de repli et à l'attribut `alt`. */
  name: string;
  /** Diamètre en pixels (carré ; l'élément est rendu rond). */
  size: number;
  /** Classes supplémentaires (ex. bordure). */
  className?: string;
}

/**
 * Avatar rond : image de l'attachment s'il existe, sinon initiale du nom en
 * mono sur fond `--raised` (repli DESIGN.md). Utilisé par la galerie, la page
 * personnage, les personas et (phase 11) les bulles de discussion.
 */
export function Avatar({ avatarId, name, size, className = "" }: AvatarProps) {
  const style = { width: size, height: size };
  if (avatarId !== null) {
    return (
      <img
        src={`/api/uploads/${encodeURIComponent(avatarId)}`}
        alt={name}
        style={style}
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      style={{ ...style, fontSize: Math.round(size * 0.4) }}
      className={`flex shrink-0 select-none items-center justify-center rounded-full bg-raised font-mono text-muted ${className}`}
    >
      {initial}
    </span>
  );
}