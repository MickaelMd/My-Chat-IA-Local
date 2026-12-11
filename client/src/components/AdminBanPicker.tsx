import { useState } from "react";
import { Check, X } from "lucide-react";
import { iconButton, smallButton } from "./admin-user-styles";

/** Durées de ban proposées en un clic. */
const BAN_PRESETS: ReadonlyArray<{ label: string; minutes: number }> = [
  { label: "1 h", minutes: 60 },
  { label: "1 j", minutes: 60 * 24 },
  { label: "7 j", minutes: 60 * 24 * 7 },
];

interface AdminBanPickerProps {
  username: string;
  /** Une requête est en cours pour ce compte. */
  busy: boolean;
  onBan: (minutes: number) => void;
  onCancel: () => void;
}

/**
 * Choix de la durée d'un ban (deuxième ligne de la ligne « un compte ») :
 * durées en un clic (1 h / 1 j / 7 j) ou saisie libre en minutes. Le choix de
 * la durée fait office de confirmation : cliquer banne immédiatement.
 */
export function AdminBanPicker({ username, busy, onBan, onCancel }: AdminBanPickerProps) {
  const [minutes, setMinutes] = useState("");
  const customValid = /^\d+$/.test(minutes.trim()) && Number(minutes) >= 1;

  function applyBan(value: string): void {
    setMinutes("");
    onBan(Number(value));
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border pt-2">
      <span className="font-mono text-xs text-muted">bannir :</span>
      {BAN_PRESETS.map((preset) => (
        <button
          key={preset.label}
          type="button"
          onClick={() => applyBan(String(preset.minutes))}
          disabled={busy}
          aria-label={`Bannir ${username} pendant ${preset.label}`}
          title={`Bannir pendant ${preset.label}`}
          className={smallButton}
        >
          {preset.label}
        </button>
      ))}
      <label className="sr-only" htmlFor="ban-minutes-input">
        Durée personnalisée en minutes
      </label>
      <input
        id="ban-minutes-input"
        type="number"
        min={1}
        step={1}
        value={minutes}
        onChange={(event) => setMinutes(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && customValid) applyBan(minutes);
        }}
        placeholder="min"
        className="w-16 rounded-[3px] border border-border bg-bubble px-2 py-1 font-mono text-xs text-text placeholder:text-muted focus:border-accent focus:outline-none"
      />
      <button
        type="button"
        onClick={() => applyBan(minutes)}
        disabled={!customValid || busy}
        aria-label="Confirmer le ban pour cette durée"
        title="Bannir pour cette durée"
        className={`${iconButton} disabled:opacity-40`}
      >
        <Check size={14} aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => {
          setMinutes("");
          onCancel();
        }}
        disabled={busy}
        aria-label="Annuler le ban"
        title="Annuler"
        className={`${iconButton} hover:text-danger`}
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}