import type { Database } from "better-sqlite3";
import type { ToolDTO } from "@chat-local/shared";
import type { ToolDefinition } from "./registry.js";

interface ToolStateRow {
  tool_id: string;
  enabled: number;
  updated_at: number;
}

/** Ligne d'état d'un outil, sinon `undefined` (outil jamais activé = désactivé). */
function findState(db: Database, toolId: string): ToolStateRow | undefined {
  return db
    .prepare("SELECT tool_id, enabled, updated_at FROM tool_states WHERE tool_id = ?")
    .get(toolId) as ToolStateRow | undefined;
}

/** Un outil est activé s'il a une ligne `enabled = 1` (absent = désactivé). */
export function isToolEnabled(db: Database, toolId: string): boolean {
  const state = findState(db, toolId);
  return state !== undefined && state.enabled === 1;
}

/** Active ou désactive un outil (upsert : la ligne n'existe qu'une fois basculé). */
export function setToolEnabled(db: Database, toolId: string, enabled: boolean): void {
  db.prepare(
    `INSERT INTO tool_states (tool_id, enabled, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(tool_id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`,
  ).run(toolId, enabled ? 1 : 0, Date.now());
}

/** DTO d'un outil : définition du registre + état en base. */
export function toToolDTO(db: Database, tool: ToolDefinition): ToolDTO {
  return {
    id: tool.id,
    label: tool.label,
    description: tool.description,
    enabled: isToolEnabled(db, tool.id),
  };
}

/** Tous les outils du registre avec leur état (page administration). */
export function listToolDTOs(
  db: Database,
  tools: readonly ToolDefinition[],
): ToolDTO[] {
  return tools.map((tool) => toToolDTO(db, tool));
}

/** Uniquement les outils activés (`GET /api/tools`, page `/outils`). */
export function listEnabledToolDTOs(
  db: Database,
  tools: readonly ToolDefinition[],
): ToolDTO[] {
  return tools.filter((tool) => isToolEnabled(db, tool.id)).map((tool) => toToolDTO(db, tool));
}