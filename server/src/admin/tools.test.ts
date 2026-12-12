import { describe, expect, it } from "vitest";
import type { ToolDTO } from "@chat-local/shared";
import { buildEnv, registerUser, teardown } from "../conversations/test-utils.js";
import type { ToolDefinition } from "../tools/registry.js";

/**
 * Socle outils : registre injecté (le registre réel est vide pour l'instant),
 * activation/désactivation par l'admin, et règle « un outil désactivé est
 * invisible » sur `GET /api/tools` (page `/outils`).
 */

const FAKE_TOOLS: readonly ToolDefinition[] = [
  { id: "image-converter", label: "Convertisseur d'image", description: "Convertit une image." },
  { id: "autre-outil", label: "Autre outil", description: "Second outil de test." },
];

async function toolsEnv() {
  return buildEnv({}, "", { adminUsernames: ["alice"], tools: FAKE_TOOLS });
}

function dtoOf(tools: ToolDTO[], id: string): ToolDTO {
  const found = tools.find((tool) => tool.id === id);
  if (found === undefined) throw new Error(`Outil absent de la liste : ${id}`);
  return found;
}

describe("activation des outils (admin)", () => {
  it("exige une session (401) puis le droit admin (403)", async () => {
    const env = await toolsEnv();
    const anonymous = await env.app.inject({ method: "GET", url: "/api/admin/tools" });
    expect(anonymous.statusCode).toBe(401);

    const sid = await registerUser(env.app, "bob");
    const forbidden = await env.app.inject({
      method: "GET",
      url: "/api/admin/tools",
      headers: { cookie: sid },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json()).toEqual({ error: "Accès réservé à l'administrateur." });
    await teardown(env);
  });

  it("liste tous les outils du registre, désactivés par défaut", async () => {
    const env = await toolsEnv();
    const alice = await registerUser(env.app, "alice");

    const response = await env.app.inject({
      method: "GET",
      url: "/api/admin/tools",
      headers: { cookie: alice },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      { id: "image-converter", label: "Convertisseur d'image", description: "Convertit une image.", enabled: false },
      { id: "autre-outil", label: "Autre outil", description: "Second outil de test.", enabled: false },
    ]);
    await teardown(env);
  });

  it("active puis désactive un outil (état persistant)", async () => {
    const env = await toolsEnv();
    const alice = await registerUser(env.app, "alice");

    const activated = await env.app.inject({
      method: "PUT",
      url: "/api/admin/tools/image-converter",
      headers: { cookie: alice },
      payload: { enabled: true },
    });
    expect(activated.statusCode).toBe(200);
    expect(activated.json()).toMatchObject({ id: "image-converter", enabled: true });

    // L'état persists : la liste admin le montre activé.
    const listed = await env.app.inject({
      method: "GET",
      url: "/api/admin/tools",
      headers: { cookie: alice },
    });
    expect(dtoOf(listed.json() as ToolDTO[], "image-converter").enabled).toBe(true);

    const deactivated = await env.app.inject({
      method: "PUT",
      url: "/api/admin/tools/image-converter",
      headers: { cookie: alice },
      payload: { enabled: false },
    });
    expect(deactivated.json()).toMatchObject({ id: "image-converter", enabled: false });
    await teardown(env);
  });

  it("refuse un outil inconnu (404) et un corps invalide (400)", async () => {
    const env = await toolsEnv();
    const alice = await registerUser(env.app, "alice");

    const unknown = await env.app.inject({
      method: "PUT",
      url: "/api/admin/tools/outil-inexistant",
      headers: { cookie: alice },
      payload: { enabled: true },
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual({ error: "Outil introuvable." });

    const invalid = await env.app.inject({
      method: "PUT",
      url: "/api/admin/tools/image-converter",
      headers: { cookie: alice },
      payload: { enabled: "oui" },
    });
    expect(invalid.statusCode).toBe(400);
    await teardown(env);
  });
});

describe("GET /api/tools (page /outils)", () => {
  it("exige une session (401)", async () => {
    const env = await toolsEnv();
    const anonymous = await env.app.inject({ method: "GET", url: "/api/tools" });
    expect(anonymous.statusCode).toBe(401);
    await teardown(env);
  });

  it("ne renvoie que les outils activés : désactivé = inexistant", async () => {
    const env = await toolsEnv();
    const alice = await registerUser(env.app, "alice");

    // Aucun outil activé : liste vide pour tout le monde.
    const empty = await env.app.inject({
      method: "GET",
      url: "/api/tools",
      headers: { cookie: alice },
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual([]);

    // Un seul activé : seul lui apparaît.
    await env.app.inject({
      method: "PUT",
      url: "/api/admin/tools/autre-outil",
      headers: { cookie: alice },
      payload: { enabled: true },
    });
    const response = await env.app.inject({
      method: "GET",
      url: "/api/tools",
      headers: { cookie: alice },
    });
    expect(response.json()).toEqual([
      { id: "autre-outil", label: "Autre outil", description: "Second outil de test.", enabled: true },
    ]);
    await teardown(env);
  });
});