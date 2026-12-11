import http from "node:http";
import type { AddressInfo } from "node:net";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { resolveLlmTarget, streamChatCompletion } from "./llm.js";
import { migrate } from "./db/index.js";
import { createProfile } from "./db/connection-profiles.js";
import { setSelection } from "./db/llm-selection.js";

/**
 * Phase 12 — le parseur de flux ignore les champs parasites (notamment
 * `timings`, ajouté par llama.cpp/Ollama en fin de flux) et `resolveLlmTarget`
 * applique la sélection globale (profil admin sinon repli `.env`).
 */

const openServers: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of openServers.splice(0)) await close();
});

/** Faux modèle qui écrit des lignes SSE brutes, telles quelles. */
async function startRawServer(lines: string[]): Promise<string> {
  const server = http.createServer((req, res) => {
    res.on("error", () => {});
    req.on("data", () => {});
    req.on("end", () => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      for (const line of lines) res.write(line);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  openServers.push(() =>
    new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  );
  return `http://127.0.0.1:${port}/v1`;
}

describe("parseur de flux", () => {
  it("ignore le champ `timings` et les chunks sans contenu", async () => {
    const baseUrl = await startRawServer([
      'data: {"choices":[{"delta":{"content":"bon"}}]}\n\n',
      // Chunk llama.cpp/Ollama : métadonnées seules, sans `choices`.
      'data: {"timings":{"prompt_n":4,"predicted_n":2,"prompt_ms":10,"predicted_ms":20}}\n\n',
      'data: {"choices":[{"delta":{"reasoning_content":"hmmm"}}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
      "data: [DONE]\n\n",
    ]);

    const deltas: string[] = [];
    const reasonings: string[] = [];
    await streamChatCompletion(
      { baseUrl, model: "modele-test" },
      [{ role: "user", content: "Salut" }],
      AbortSignal.timeout(5000),
      {
        onDelta: (content) => deltas.push(content),
        onReasoning: (content) => reasonings.push(content),
      },
    );
    expect(deltas).toEqual(["bon"]);
    expect(reasonings).toEqual(["hmmm"]);
  });
});

describe("resolveLlmTarget", () => {
  function memoryDb(): Database.Database {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    migrate(db);
    return db;
  }

  const fallback = { baseUrl: "http://127.0.0.1:8080/v1", model: "modele-env" };

  it("sans sélection ni profil : repli sur le .env", () => {
    const db = memoryDb();
    expect(resolveLlmTarget(db, fallback)).toEqual(fallback);
    db.close();
  });

  it("profil actif : son URL et le modèle choisi (clé comprise)", () => {
    const db = memoryDb();
    const profile = createProfile(db, {
      name: "p",
      apiType: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
      apiKey: "cle",
    });
    setSelection(db, profile.id, "modele-alt");
    expect(resolveLlmTarget(db, fallback)).toEqual({
      baseUrl: "http://127.0.0.1:11434/v1",
      model: "modele-alt",
      apiKey: "cle",
    });
    db.close();
  });

  it("profil sélectionné supprimé : repli sur le .env", () => {
    const db = memoryDb();
    const profile = createProfile(db, {
      name: "p",
      apiType: "llamacpp",
      baseUrl: "http://127.0.0.1:9999/v1",
    });
    setSelection(db, profile.id, "modele-alt");
    db.prepare("DELETE FROM connection_profiles WHERE id = ?").run(profile.id);
    expect(resolveLlmTarget(db, fallback)).toEqual(fallback);
    db.close();
  });
});