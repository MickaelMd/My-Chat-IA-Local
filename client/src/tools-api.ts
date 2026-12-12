import type { ToolDTO } from "@chat-local/shared";
import { request } from "./api";

/**
 * API des outils pratiques (page `/outils`). Module séparé (comme
 * `admin-api.ts`) : `GET /api/tools` ne renvoie que les outils **activés**
 * par l'admin — un outil désactivé est invisible, « comme s'il n'existait
 * pas ». Réutilise le `request` générique de `api.ts`.
 */
export const toolsApi = {
  listEnabled: (): Promise<ToolDTO[]> => request("GET", "/api/tools"),
};