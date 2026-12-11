import { describe, it, expect, afterEach } from "vitest";
import { buildEnv, registerUser, teardown, type Env } from "./conversations/test-utils.js";

describe("GET /api/model-status", () => {
  let env: Env | null = null;

  afterEach(async () => {
    if (env !== null) {
      await teardown(env);
      env = null;
    }
  });

  it("renvoie en ligne quand le modèle répond", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");

    const response = await fetch(`${env.baseUrl}/api/model-status`, {
      headers: { cookie: sid },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ online: true, model: "modele-test" });
  });

  it("renvoie hors ligne quand le modèle est éteint", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");
    // On éteint le faux modèle : l'URL configurée refuse désormais les connexions.
    await env.mock.close();

    const response = await fetch(`${env.baseUrl}/api/model-status`, {
      headers: { cookie: sid },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ online: false, model: "modele-test" });
  });

  it("exige une session (401 sans cookie)", async () => {
    env = await buildEnv({});
    const response = await fetch(`${env.baseUrl}/api/model-status`);
    expect(response.status).toBe(401);
  });
});