import type {
  BanUserBody,
  ConnectionProfileDTO,
  CreateConnectionProfileBody,
  LlmSelectionDTO,
  ModelListResponse,
  SetLlmSelectionBody,
  SetToolEnabledBody,
  SetUserAdminBody,
  TestProfileResult,
  ToolDTO,
  UpdateConnectionProfileBody,
  UserDTO,
} from "@chat-local/shared";
import { request } from "./api";

/**
 * API admin (phase 12) : profils de connexion, sélection globale du modèle et
 * comptes administrateurs. Module séparé de `api.ts` (déjà au-dessus de la
 * limite de 250 lignes) ; réutilise son `request` générique et sa
 * `RequestError`.
 */
export const adminApi = {
  listProfiles: (): Promise<ConnectionProfileDTO[]> => request("GET", "/api/admin/profiles"),

  createProfile: (body: CreateConnectionProfileBody): Promise<ConnectionProfileDTO> =>
    request("POST", "/api/admin/profiles", body),

  updateProfile: (id: string, body: UpdateConnectionProfileBody): Promise<ConnectionProfileDTO> =>
    request("PATCH", `/api/admin/profiles/${encodeURIComponent(id)}`, body),

  /** Si le profil était actif, la sélection retombe sur le `.env` côté serveur. */
  deleteProfile: (id: string): Promise<{ ok: true }> =>
    request("DELETE", `/api/admin/profiles/${encodeURIComponent(id)}`),

  /** « Tester la connexion » : `{ok:true}` ou `{ok:false, error}` (jamais 4xx). */
  testProfile: (id: string): Promise<TestProfileResult> =>
    request("POST", `/api/admin/profiles/${encodeURIComponent(id)}/test`),

  /** « Détecter les modèles » : ids annoncés par `{baseUrl}/models`. */
  listProfileModels: (id: string): Promise<ModelListResponse> =>
    request("GET", `/api/admin/profiles/${encodeURIComponent(id)}/models`),

  getSelection: (): Promise<LlmSelectionDTO> => request("GET", "/api/admin/selection"),

  /** Change le profil et le modèle actifs ; `profileId: null` = repli `.env`. */
  setSelection: (body: SetLlmSelectionBody): Promise<LlmSelectionDTO> =>
    request("PUT", "/api/admin/selection", body),

  /** Tous les comptes (page administration) : nom + droit admin. */
  listUsers: (): Promise<UserDTO[]> => request("GET", "/api/admin/users"),

  /** Accorde ou retire le droit admin (le dernier administrateur est protégé). */
  setUserAdmin: (id: number, body: SetUserAdminBody): Promise<UserDTO> =>
    request("PATCH", `/api/admin/users/${id}`, body),

  /** Supprime le compte (cascade) ; refusé pour soi-même et le dernier admin. */
  deleteUser: (id: number): Promise<{ ok: true }> =>
    request("DELETE", `/api/admin/users/${id}`),

  /** Bannit le compte pour `minutes` minutes (1 min à un an). */
  banUser: (id: number, body: BanUserBody): Promise<UserDTO> =>
    request("POST", `/api/admin/users/${id}/ban`, body),

  /** Lève le ban éventuel (idempotent). */
  unbanUser: (id: number): Promise<UserDTO> => request("DELETE", `/api/admin/users/${id}/ban`),

  /** Tous les outils du registre avec leur état d'activation. */
  listTools: (): Promise<ToolDTO[]> => request("GET", "/api/admin/tools"),

  /** Active ou désactive un outil ; désactivé = invisible pour tous (`/outils`). */
  setToolEnabled: (id: string, body: SetToolEnabledBody): Promise<ToolDTO> =>
    request("PUT", `/api/admin/tools/${encodeURIComponent(id)}`, body),
};