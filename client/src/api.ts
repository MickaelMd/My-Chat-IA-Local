import type {
  AttachmentDTO,
  ChangePasswordBody,
  CharacterDTO,
  ContextUsage,
  ConversationDTO,
  ConversationDetailDTO,
  CreateCharacterBody,
  CreatePersonaBody,
  DeleteAccountBody,
  MessageDTO,
  ModelStatusResponse,
  PersonaDTO,
  SendMessageBody,
  SetLeafResponse,
  SseEvent,
  UpdateCharacterBody,
  UpdateInstructionsBody,
  UpdatePersonaBody,
  UploadResponse,
} from "@chat-local/shared";

/** Erreur API portant le message français renvoyé par le serveur. */
export class RequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Extrait le message d'erreur français d'une réponse non OK (corps JSON sinon défaut). */
async function errorFrom(response: Response, data: unknown): Promise<RequestError> {
  let message = "Une erreur est survenue. Réessayez.";
  if (typeof data === "object" && data !== null && "error" in data) {
    const { error } = data as { error: unknown };
    if (typeof error === "string") message = error;
  }
  return new RequestError(response.status, message);
}

/** Requête JSON générique ; lève une `RequestError` si la réponse n'est pas OK. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  let payload: string | undefined;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const init: RequestInit = { method, headers };
  if (payload !== undefined) init.body = payload;
  const response = await fetch(path, init);

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Corps vide : rien à extraire.
  }

  if (!response.ok) {
    throw await errorFrom(response, data);
  }
  return data as T;
}

/** Options de lecture du flux SSE de l'envoi de message. */
export interface StreamOptions {
  /** Annulation : couper le fetch stoppe la génération côté serveur. */
  signal?: AbortSignal;
  /** Appelé pour chaque événement reçu, dans l'ordre. */
  onEvent: (event: SseEvent) => void;
}

/**
 * Ouvre un flux SSE en POST (`fetch` + `ReadableStream`, pas `EventSource` :
 * c'est un POST) et transmet les événements `data: {json}` à `onEvent` au fil
 * de l'eau. Une réponse non OK lève une `RequestError`.
 */
async function streamRequest(path: string, body: unknown, options: StreamOptions): Promise<void> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  if (options.signal !== undefined) init.signal = options.signal;
  const response = await fetch(path, init);

  if (!response.ok) {
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      // Corps vide : message par défaut.
    }
    throw await errorFrom(response, data);
  }
  if (response.body === null) {
    throw new RequestError(response.status, "Le serveur n'a renvoyé aucun flux.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const chunk = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      dispatchChunk(chunk, options);
      boundary = buffer.indexOf("\n\n");
    }
  }
}

/** Envoie un message (édition = `parentId` du message édité) et lit sa réponse. */
export async function sendMessageStream(
  conversationId: string,
  body: SendMessageBody,
  options: StreamOptions,
): Promise<void> {
  await streamRequest(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    body,
    options,
  );
}

/** Régénère une réponse assistant (nouveau frère) et lit le flux, sans `user_message`. */
export async function regenerateMessageStream(
  messageId: string,
  options: StreamOptions,
): Promise<void> {
  await streamRequest(`/api/messages/${encodeURIComponent(messageId)}/regenerate`, {}, options);
}

/** Répond à un message utilisateur (nouvel enfant assistant) et lit le flux. */
export async function replyToMessageStream(
  messageId: string,
  options: StreamOptions,
): Promise<void> {
  await streamRequest(`/api/messages/${encodeURIComponent(messageId)}/reply`, {}, options);
}

/** Envoie une image (multipart) ; le serveur renvoie son identifiant et son URL. */
export async function uploadImage(file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file, file.name);
  const response = await fetch("/api/uploads", { method: "POST", body: form });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Corps vide : rien à extraire.
  }
  if (!response.ok) {
    throw await errorFrom(response, data);
  }
  return data as UploadResponse;
}

/**
 * Re-envoie les images conservées lors d'une édition : chaque image est
 * retéléchargée puis ré-envoyée, afin que le nouveau message (frère de
 * l'original) possède ses propres copies — les branches restent indépendantes.
 * Renvoie les nouveaux identifiants, dans l'ordre.
 */
export async function reuploadImages(attachments: AttachmentDTO[]): Promise<string[]> {
  const ids: string[] = [];
  for (const attachment of attachments) {
    const blob = await fetch(attachment.url).then((response) => {
      if (!response.ok) throw new RequestError(response.status, "Image introuvable.");
      return response.blob();
    });
    const file = new File([blob], attachment.filename, { type: attachment.mime });
    const uploaded = await uploadImage(file);
    ids.push(uploaded.id);
  }
  return ids;
}

/** Distribue les lignes `data:` d'un fragment SSE ; ignore ce qui est illisible. */
function dispatchChunk(chunk: string, options: StreamOptions): void {
  for (const line of chunk.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (payload === "") continue;
    try {
      options.onEvent(JSON.parse(payload) as SseEvent);
    } catch {
      // Fragment illisible : ignoré, le flux continue.
    }
  }
}

export const api = {
  listConversations: (query?: string): Promise<ConversationDTO[]> =>
    request("GET", query ? `/api/conversations?q=${encodeURIComponent(query)}` : "/api/conversations"),

  createConversation: (): Promise<ConversationDTO> =>
    request("POST", "/api/conversations", {}),

  renameConversation: (id: string, title: string): Promise<ConversationDTO> =>
    request("PATCH", `/api/conversations/${encodeURIComponent(id)}`, { title }),

  /** Change le persona d'une discussion RP ; `null` = revenir au persona par défaut. */
  setConversationPersona: (id: string, personaId: string | null): Promise<ConversationDTO> =>
    request("PATCH", `/api/conversations/${encodeURIComponent(id)}`, { personaId }),

  deleteConversation: (id: string): Promise<{ ok: true }> =>
    request("DELETE", `/api/conversations/${encodeURIComponent(id)}`),

  getConversation: (id: string): Promise<ConversationDetailDTO> =>
    request("GET", `/api/conversations/${encodeURIComponent(id)}`),

  setLeaf: (id: string, messageId: string): Promise<SetLeafResponse> =>
    request("PUT", `/api/conversations/${encodeURIComponent(id)}/leaf`, { messageId }),

  deleteMessage: (messageId: string): Promise<{ ok: true }> =>
    request("DELETE", `/api/messages/${encodeURIComponent(messageId)}`),

  /**
   * Édite en place un message de l'assistant d'une **discussion RP** (y compris
   * le premier message) : la modification ne concerne que cette discussion,
   * sans nouvelle réponse. En mode chat, les réponses se corrigent par la
   * régénération.
   */
  updateMessageContent: (messageId: string, content: string): Promise<MessageDTO> =>
    request("PATCH", `/api/messages/${encodeURIComponent(messageId)}`, { content }),

  getModelStatus: (): Promise<ModelStatusResponse> =>
    request("GET", "/api/model-status"),

  getContextUsage: (id: string): Promise<ContextUsage> =>
    request("GET", `/api/conversations/${encodeURIComponent(id)}/context`),

  changePassword: (body: ChangePasswordBody): Promise<{ ok: true }> =>
    request("POST", "/api/settings/password", body),

  deleteAccount: (body: DeleteAccountBody): Promise<{ ok: true }> =>
    request("DELETE", "/api/settings/account", body),

  // --- Role play (personnages, personas, instructions, discussions) ---

  listCharacters: (): Promise<CharacterDTO[]> => request("GET", "/api/rp/characters"),

  createCharacter: (body: CreateCharacterBody): Promise<CharacterDTO> =>
    request("POST", "/api/rp/characters", body),

  updateCharacter: (id: string, body: UpdateCharacterBody): Promise<CharacterDTO> =>
    request("PATCH", `/api/rp/characters/${encodeURIComponent(id)}`, body),

  deleteCharacter: (id: string): Promise<{ ok: true }> =>
    request("DELETE", `/api/rp/characters/${encodeURIComponent(id)}`),

  listCharacterDiscussions: (id: string): Promise<ConversationDTO[]> =>
    request("GET", `/api/rp/characters/${encodeURIComponent(id)}/discussions`),

  createDiscussion: (id: string): Promise<ConversationDetailDTO> =>
    request("POST", `/api/rp/characters/${encodeURIComponent(id)}/discussions`, {}),

  listPersonas: (): Promise<PersonaDTO[]> => request("GET", "/api/rp/personas"),

  createPersona: (body: CreatePersonaBody): Promise<PersonaDTO> =>
    request("POST", "/api/rp/personas", body),

  updatePersona: (id: string, body: UpdatePersonaBody): Promise<PersonaDTO> =>
    request("PATCH", `/api/rp/personas/${encodeURIComponent(id)}`, body),

  deletePersona: (id: string): Promise<{ ok: true }> =>
    request("DELETE", `/api/rp/personas/${encodeURIComponent(id)}`),

  getRpInstructions: (): Promise<{ instructions: string }> =>
    request("GET", "/api/rp/instructions"),

  saveRpInstructions: (body: UpdateInstructionsBody): Promise<{ ok: true }> =>
    request("PUT", "/api/rp/instructions", body),
};