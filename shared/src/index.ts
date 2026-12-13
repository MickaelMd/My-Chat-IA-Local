// Types partagés entre le serveur et le client (DTO de l'API) et logique
// commune de l'arbre des messages (`./tree`, fonctions pures testées).
export * from "./tree.js";
// Mise en page du convertisseur images → PDF (fonctions pures uniques,
// prévisualisation = PDF final ; testées par le workspace serveur).
export * from "./pdf-page.js";
export * from "./pdf-layout.js";

/** Réponse de `GET /api/health`. */
export interface HealthResponse {
  ok: true;
}

/**
 * Réponse de `GET /api/model-status` : le serveur interroge `{LLM_BASE_URL}/models`
 * (jamais le navigateur directement) pour savoir si le modèle est joignable.
 */
export interface ModelStatusResponse {
  online: boolean;
  model: string;
}

/**
 * Réponse de `GET /api/conversations/:id/context` : occupation estimée du
 * contexte envoyé au modèle pour la conversation courante (chemin de la
 * feuille actuelle jusqu'à la racine, prompt système inclus). `tokens` est
 * une estimation grossière (caractères / 4), la même que celle de la
 * troncature ; `limit` est le budget au-delà duquel les plus anciens
 * messages sont retirés.
 */
export interface ContextUsage {
  tokens: number;
  limit: number;
}

/** Erreur de l'API : message français destiné à être affiché tel quel. */
export interface ApiError {
  error: string;
}

/** Utilisateur tel que renvoyé par l'API (jamais le hash du mot de passe). */
export interface UserDTO {
  id: number;
  username: string;
  /** Compte administrateur (phase 12) : accès aux routes `/api/admin/*`. */
  isAdmin: boolean;
  /** Banni jusqu'à cet horodatage Unix (ms) ; `null` = pas banni. */
  bannedUntil: number | null;
  /** Date de création du compte (horodatage Unix ms). */
  createdAt: number;
  /** Dernière activité connue (horodatage Unix ms) ; `null` = jamais vu. */
  lastSeenAt: number | null;
}

/** Corps des routes `/api/auth/register` et `/api/auth/login`. */
export interface AuthCredentials {
  username: string;
  password: string;
}

/** Corps de `POST /api/settings/password` (page paramètres). */
export interface ChangePasswordBody {
  currentPassword: string;
  newPassword: string;
}

/** Corps de `DELETE /api/settings/account` (mot de passe exigé pour confirmer). */
export interface DeleteAccountBody {
  password: string;
}

/** Conversation telle que renvoyée par l'API. */
export interface ConversationDTO {
  id: string;
  title: string | null;
  created_at: number;
  updated_at: number;
}

/** Image jointe à un message (telle que renvoyée par l'API). */
export interface AttachmentDTO {
  id: string;
  filename: string;
  mime: string;
  size: number;
  /** URL de téléchargement, réservée au propriétaire (`/api/uploads/:id`). */
  url: string;
}

/** Message tel que renvoyé par l'API (liste plate ; `parent_id` porte l'arbre). */
export interface MessageDTO {
  id: string;
  conversation_id: string;
  parent_id: string | null;
  role: "user" | "assistant";
  content: string;
  reasoning: string | null;
  status: "complete" | "streaming" | "stopped" | "error";
  created_at: number;
  /** Images jointes au message (vide pour la plupart des messages). */
  attachments: AttachmentDTO[];
}

/** Réponse de `GET /api/conversations/:id` : conversation + tous ses messages. */
export interface ConversationDetailDTO {
  conversation: ConversationDTO;
  /** Feuille affichée ; le fil est le chemin `pathToRoot(messages, current_leaf_id)`. */
  current_leaf_id: string | null;
  messages: MessageDTO[];
  /** Personnage si la conversation est une discussion RP ; sinon `null`. */
  character: CharacterDTO | null;
  /**
   * Persona résolu pour cette conversation (celui de la discussion, sinon le
   * persona par défaut de l'utilisateur) ; `null` s'il n'existe aucun persona.
   */
  persona: PersonaDTO | null;
  /**
   * Persona **explicitement choisi** pour la discussion (`null` = « par défaut »).
   * Distinct de `persona` (résolu) : un persona par défaut choisi explicitement
   * n'est pas `null` ici — le sélecteur l'affiche donc par son nom.
   */
  persona_id: string | null;
}

/** Corps de `PATCH /api/conversations/:id`. */
export interface RenameConversationBody {
  title: string;
}

/** Personnage de role play, tel que renvoyé par l'API. */
export interface CharacterDTO {
  id: string;
  name: string;
  /** Phrase d'accroche, affichée dans la galerie. */
  tagline: string;
  /** Description / personnalité (texte libre). */
  description: string;
  /** Exemples de dialogues (texte libre, facultatif) ; guident le style du RP. */
  example_dialogs: string;
  /** Premier message du personnage, joué à l'ouverture d'une discussion. */
  first_message: string;
  /** Avatar (attachment) ; affiché via `/api/uploads/:id`. */
  avatar_id: string | null;
  created_at: number;
  updated_at: number;
}

/** Persona utilisateur (qui tu es dans le RP), tel que renvoyé par l'API. */
export interface PersonaDTO {
  id: string;
  name: string;
  description: string;
  /** Un seul persona par défaut par utilisateur. */
  is_default: boolean;
  avatar_id: string | null;
  created_at: number;
  updated_at: number;
}

/** Corps de `POST /api/rp/characters`. */
export interface CreateCharacterBody {
  name: string;
  tagline: string;
  description: string;
  exampleDialogs?: string;
  firstMessage: string;
  avatarId?: string;
}

/** Corps de `PATCH /api/rp/characters/:id` : seuls les champs fournis changent. */
export interface UpdateCharacterBody {
  name?: string;
  tagline?: string;
  description?: string;
  exampleDialogs?: string;
  firstMessage?: string;
  /** `null` retire l'avatar ; sinon identifiant d'un attachment à valider. */
  avatarId?: string | null;
}

/** Corps de `POST /api/rp/personas`. */
export interface CreatePersonaBody {
  name: string;
  description: string;
  avatarId?: string;
}

/** Corps de `PATCH /api/rp/personas/:id` : seuls les champs fournis changent. */
export interface UpdatePersonaBody {
  name?: string;
  description?: string;
  /** `null` retire l'avatar ; sinon identifiant d'un attachment à valider. */
  avatarId?: string | null;
  /** `true` fait de ce persona le persona par défaut (les autres cessent de l'être). */
  isDefault?: boolean;
}

/** Corps de `PUT /api/rp/instructions`. */
export interface UpdateInstructionsBody {
  instructions: string;
}

/**
 * Instructions globales de role play par défaut (appliquées tant que
 * l'utilisateur n'en a pas enregistré de propres). Source unique côté serveur
 * (contexte envoyé au modèle) et côté client (bouton « rétablir le texte par
 * défaut » des réglages RP). Les variables `{{char}}` (nom du personnage) et
 * `{{user}}` (nom du persona) sont remplacées au moment d'envoyer le contexte.
 */
export const DEFAULT_RP_INSTRUCTIONS = `Tu es dans un jeu de rôle. Incarne {{char}} en permanence : ne mentionne jamais que tu es une intelligence artificielle ni un modèle de langage, et ne sors du personnage que si {{user}} le demande explicitement.

Règles :
- Ne parle jamais et n'agis jamais à la place de {{user}} : attends sa réponse.
- Réponds de façon raisonnablement courte : quelques paragraphes maximum, sauf si {{user}} demande plus.
- Décris les actions entre *astérisques* (par exemple : *sourit*).
- Reste cohérent avec la description du personnage et les exemples de dialogues.
- Adapte-toi à {{user}} : son nom, sa description et ce qu'il écrit guident la conversation.`;

/** Corps de `PUT /api/conversations/:id/leaf` : changement de branche. */
export interface SetLeafBody {
  messageId: string;
}

/** Réponse de `PUT /api/conversations/:id/leaf` : la nouvelle feuille affichée. */
export interface SetLeafResponse {
  current_leaf_id: string;
}

/**
 * Corps de `POST /api/conversations/:id/messages`. `parentId` absent ou `null`
 * = enfant de la feuille courante ; sinon il doit appartenir à la conversation.
 * `attachmentIds` = images déjà envoyées via `POST /api/uploads`, rattachées
 * au message ; le contenu peut alors être vide (message uniquement images).
 */
export interface SendMessageBody {
  parentId?: string | null;
  content: string;
  attachmentIds?: string[];
}

/** Réponse de `POST /api/uploads` : l'image est prête, rattachable à un message. */
export interface UploadResponse {
  id: string;
  url: string;
  filename: string;
  mime: string;
  size: number;
}

/**
 * Événements du flux SSE de `POST /api/conversations/:id/messages`
 * (une ligne `data: {json}` chacun).
 */
export type SseEvent =
  | { type: "user_message"; message: MessageDTO }
  | { type: "assistant_start"; message: MessageDTO }
  | { type: "delta"; content: string }
  | { type: "reasoning"; content: string }
  | { type: "done"; message: MessageDTO }
  | { type: "error"; error: string };

// --- Phase 12 : administration et profils de connexion ---

/** Type d'API d'un profil de connexion (les deux sont compatibles OpenAI). */
export type ConnectionApiType = "llamacpp" | "ollama";

/**
 * Profil de connexion tel que renvoyé par l'API : **jamais** la clé (seul
 * `hasApiKey` indique sa présence).
 */
export interface ConnectionProfileDTO {
  id: string;
  name: string;
  apiType: ConnectionApiType;
  /** URL de base compatible OpenAI (se termine par `/v1`). */
  baseUrl: string;
  /** `true` si une clé API est renseignée (la valeur n'est jamais exposée). */
  hasApiKey: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Corps de `POST /api/admin/profiles`. */
export interface CreateConnectionProfileBody {
  name: string;
  apiType: ConnectionApiType;
  baseUrl: string;
  /** Clé API facultative (jamais renvoyée au client). */
  apiKey?: string;
}

/** Corps de `PATCH /api/admin/profiles/:id` : seuls les champs fournis changent. */
export interface UpdateConnectionProfileBody {
  name?: string;
  apiType?: ConnectionApiType;
  baseUrl?: string;
  /** Omis ou vide = clé inchangée (le champ ne se pré-remplit jamais). */
  apiKey?: string;
}

/**
 * Sélection globale du modèle (phase 12) : `profile: null` / `model: null` =
 * repli sur `LLM_BASE_URL` / `LLM_MODEL` du `.env`.
 */
export interface LlmSelectionDTO {
  profile: ConnectionProfileDTO | null;
  model: string | null;
}

/** Corps de `PUT /api/admin/selection` ; `profileId: null` efface le choix. */
export interface SetLlmSelectionBody {
  profileId: string | null;
  /** Non vide uniquement quand `profileId` est renseigné. */
  model?: string;
}

/** Résultat de `POST /api/admin/profiles/:id/test` (jamais d'exception). */
export type TestProfileResult = { ok: true } | { ok: false; error: string };

/** Réponse de `GET /api/admin/profiles/:id/models` (ids des modèles détectés). */
export interface ModelListResponse {
  models: string[];
}

/** Corps de `PATCH /api/admin/users/:id` : accorder ou retirer le droit admin. */
export interface SetUserAdminBody {
  isAdmin: boolean;
}

/** Corps de `POST /api/admin/users/:id/ban` : durée du ban, en minutes. */
export interface BanUserBody {
  minutes: number;
}

/**
 * Outil pratique de la page `/outils`. Les outils sont définis par le code
 * (registre du serveur) ; l'admin active/désactive chacun depuis `/admin`.
 * Un outil désactivé est invisible pour tous (`GET /api/tools` ne le renvoie
 * pas) : « comme s'il n'existait pas ».
 */
export interface ToolDTO {
  /** Identifiant stable (ex. `image-converter`) ; clé en base. */
  id: string;
  label: string;
  description: string;
  /** Activé par l'admin ; `false` = invisible pour tout le monde. */
  enabled: boolean;
}

/** Corps de `PUT /api/admin/tools/:id` : activer ou désactiver l'outil. */
export interface SetToolEnabledBody {
  enabled: boolean;
}

/** Formats de sortie du convertisseur d'image (outil `image-converter`). */
export type ImageOutputFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "avif"
  | "gif"
  | "tiff"
  | "bmp"
  | "ico";

/**
 * Réglages de conversion, envoyés avec chaque image (champ multipart
 * `options`, JSON). Convertisseur d'image : conversion **entièrement locale
 * et sans état** — aucune image n'est conservée côté serveur.
 */
export interface ConvertOptions {
  format: ImageOutputFormat;
  /** Qualité/compression 1–100 : JPEG/WebP/AVIF (qualité), PNG (compression). */
  quality: number;
  /** Sans perte : WebP et AVIF uniquement (la qualité est alors ignorée). */
  lossless: boolean;
  /** Largeur maximale en px (proportions conservées, sans agrandissement). */
  maxWidth?: number | undefined;
  /** Hauteur maximale en px (proportions conservées, sans agrandissement). */
  maxHeight?: number | undefined;
  /** Supprimer les métadonnées (EXIF) ; le client coche par défaut. */
  stripMetadata: boolean;
  /** Couleur de fond (`#rrggbb`) pour aplatir la transparence (JPEG, BMP). */
  background?: string | undefined;
}

/** Réponse de `POST /api/tools/image-converter/estimate` : taille en octets. */
export interface EstimateResponse {
  bytes: number;
}