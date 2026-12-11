import http from "node:http";
import type { AddressInfo } from "node:net";
import type { SseEvent } from "@chat-local/shared";

/** Contenu d'un message reçu par le faux modèle : texte ou parties (texte/image). */
export type MockContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export interface MockRequest {
  stream: boolean;
  messages: Array<{ role: string; content: MockContent }>;
  max_tokens?: number;
  /** Nom du modèle envoyé dans le corps (phase 12 : toujours présent). */
  model?: string;
  /** En-tête `Authorization` reçu, s'il y en a un (clé API des profils). */
  authorization?: string;
}

export interface MockModel {
  /** URL de base compatible OpenAI (se termine par `/v1`). */
  baseUrl: string;
  /** Toutes les requêtes reçues, dans l'ordre. */
  requests: MockRequest[];
  close(): Promise<void>;
}

export interface MockBehavior {
  /** Fragments du flux streaming (`content` et/ou `reasoning_content`). */
  deltas?: Array<{ content?: string; reasoning_content?: string }>;
  /** Délai entre deux fragments (ms) — utile pour tester le stop. */
  delayMs?: number;
  /** Si défini : répond ce statut HTTP au lieu du flux. */
  status?: number;
  /** Texte renvoyé par l'appel non streamé (titre automatique). */
  plainText?: string;
}

/** Démarre un faux serveur llama.cpp sur un port libre. */
export async function startMockModel(behavior: MockBehavior): Promise<MockModel> {
  const requests: MockRequest[] = [];
  const server = http.createServer((req, res) => {
    // Si le client coupe en pleine écriture, on évite l'erreur non gérée.
    res.on("error", () => {});

    // `GET /v1/models` : liste des modèles (indicateur de statut du client).
    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ object: "list", data: [{ id: "modele-test", object: "model" }] }));
      return;
    }

    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString();
    });
    req.on("end", () => {
      const body = raw === "" ? {} : (JSON.parse(raw) as Record<string, unknown>);
      const stream = body["stream"] === true;
      const request: MockRequest = {
        stream,
        messages: (body["messages"] ?? []) as Array<{ role: string; content: MockContent }>,
      };
      if (typeof body["max_tokens"] === "number") request.max_tokens = body["max_tokens"];
      if (typeof body["model"] === "string") request.model = body["model"];
      const auth = req.headers["authorization"];
      if (typeof auth === "string") request.authorization = auth;
      requests.push(request);

      if (behavior.status !== undefined) {
        res.writeHead(behavior.status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "panne simulée" } }));
        return;
      }

      if (!stream) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [{ message: { role: "assistant", content: behavior.plainText ?? "" } }],
          }),
        );
        return;
      }

      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const deltas = behavior.deltas ?? [];
      let index = 0;
      const push = (): void => {
        if (index < deltas.length) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: deltas[index] }] })}\n\n`);
          index += 1;
          setTimeout(push, behavior.delayMs ?? 0);
        } else {
          res.write("data: [DONE]\n\n");
          res.end();
        }
      };
      push();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  let closed = false;
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () => {
      if (closed) return Promise.resolve();
      closed = true;
      return new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

/** Démarre puis referme le modèle : l'URL obtenue refuse les connexions. */
export async function deadModelUrl(): Promise<string> {
  const mock = await startMockModel({});
  const url = mock.baseUrl;
  await mock.close();
  return url;
}

/** Lit tous les événements SSE d'une réponse jusqu'à la fermeture du flux. */
export async function readSseEvents(response: Response): Promise<SseEvent[]> {
  const events: SseEvent[] = [];
  if (response.body === null) return events;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separator = buffer.indexOf("\n\n");
    while (separator !== -1) {
      const chunk = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      separator = buffer.indexOf("\n\n");
      for (const line of chunk.split("\n")) {
        if (line.startsWith("data:")) events.push(JSON.parse(line.slice(5)) as SseEvent);
      }
    }
  }
  return events;
}

/** Attend qu'une condition soit vraie (polling court), sinon échec du test. */
export async function waitFor(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Condition non atteinte dans le délai");
}