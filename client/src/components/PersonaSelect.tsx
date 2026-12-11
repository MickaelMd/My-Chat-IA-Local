import type { PersonaDTO } from "@chat-local/shared";

interface PersonaSelectProps {
  /** Personas de l'utilisateur connecté. */
  personas: PersonaDTO[];
  /**
   * Persona explicitement choisi pour la discussion (`persona_id` brut de la
   * conversation) ; `null` = « par défaut » (suit le persona par défaut,
   * même s'il change ensuite dans les réglages).
   */
  selectedId: string | null;
  /** Change le persona de la discussion (`null` = persona par défaut). */
  onChange: (personaId: string | null) => void;
}

/**
 * Sélecteur de persona d'une discussion RP (phase 11) : petit menu mono
 * `persona/` listant mes personas plus « par défaut » (`personaId` = null,
 * résolu côté serveur vers le persona par défaut). Un seul choix par
 * discussion ; l'avatar utilisateur des bulles suit le choix.
 *
 * La valeur vient du `persona_id` brut (et non du persona résolu) : un
 * persona par défaut choisi explicitement s'affiche donc par son nom, pas
 * « par défaut ».
 */
export function PersonaSelect({ personas, selectedId, onChange }: PersonaSelectProps) {
  // « par défaut » coché uniquement quand aucun persona n'est choisi explicitement.
  const value = selectedId ?? "";
  return (
    <label className="flex items-center gap-2">
      <span className="font-mono text-xs text-muted">persona/</span>
      <select
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === "" ? null : next);
        }}
        aria-label="Persona de la discussion"
        title="Persona qui joue à ta place dans le role play"
        className="max-w-[180px] truncate rounded-[3px] border border-border bg-raised px-2 py-1 font-mono text-xs text-text outline-none focus:border-accent"
      >
        <option value="">par défaut</option>
        {personas.map((persona) => (
          <option key={persona.id} value={persona.id}>
            {persona.name}
          </option>
        ))}
      </select>
    </label>
  );
}