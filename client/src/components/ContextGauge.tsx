import type { ContextUsage } from "@chat-local/shared";

const SIZE = 40;
const STROKE = 3;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Jauge de contexte circulaire (haut droite de la conversation) : arc
 * proportionnel aux tokens utilisés sur le budget, pourcentage au centre.
 * Passe en rouge à 90 % du budget — au-delà, les plus anciens messages sont
 * retirés du contexte et le modèle commence à « oublier ». L'infobulle donne
 * le détail en tokens.
 */
export function ContextGauge({ usage }: { usage: ContextUsage }) {
  const ratio = Math.min(1, usage.tokens / usage.limit);
  const percent = Math.round(ratio * 100);
  const danger = ratio >= 0.9;

  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={usage.limit}
      aria-valuenow={usage.tokens}
      aria-label="Contexte envoyé au modèle"
      title={`contexte : ${usage.tokens.toLocaleString("fr-FR")} / ${usage.limit.toLocaleString("fr-FR")} tokens (estimation grossière : caractères / 4)`}
      className="relative"
      style={{ width: SIZE, height: SIZE }}
    >
      <svg width={SIZE} height={SIZE} className="-rotate-90" aria-hidden>
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--raised)"
          strokeWidth={STROKE}
        />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={danger ? "var(--danger)" : "var(--accent)"}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE * ratio} ${CIRCUMFERENCE}`}
          className="transition-all duration-300"
        />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center font-mono text-[10px] ${
          danger ? "text-danger" : "text-muted"
        }`}
      >
        {percent}%
      </span>
    </div>
  );
}