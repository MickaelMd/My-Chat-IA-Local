import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Racine du dépôt : `server/src` et `server/dist` sont tous deux à un niveau sous `server`. */
export const REPO_ROOT = path.resolve(here, "..", "..");

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  LLM_BASE_URL: z.string().default("http://127.0.0.1:8080/v1"),
  LLM_MODEL: z.string().default("qwen4-35b-a3b"),
  SYSTEM_PROMPT: z.string().default(""),
  ALLOW_REGISTER: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  /**
   * Comptes administrateurs (phase 12), séparés par des virgules
   * (ex. `ADMIN_USERNAMES=mickael`). **Semis** au démarrage : ces comptes
   * deviennent admin, les autres ne sont jamais rétrogradés (la gestion des
   * droits se fait depuis la page administration). Absente ou vide : rien ne
   * change.
   */
  ADMIN_USERNAMES: z.string().default(""),
  DATA_DIR: z.string().default("./data"),
});

export type Config = z.infer<typeof envSchema>;

export interface LoadedConfig extends Config {
  /** Chemin absolu du dossier de données (base SQLite, images). */
  dataDir: string;
  /** Chemin absolu du fichier de base SQLite. */
  dbPath: string;
}

/**
 * Charge la configuration : `.env` à la racine du dépôt (facultatif), puis
 * variables d'environnement déjà présentes (elles priment), validées avec zod.
 */
export function loadConfig(): LoadedConfig {
  const envFile = path.join(REPO_ROOT, ".env");
  if (fs.existsSync(envFile)) {
    // Node >= 20.16 : ne remplace pas les variables déjà définies.
    process.loadEnvFile(envFile);
  }

  const config = envSchema.parse(process.env);
  const dataDir = path.isAbsolute(config.DATA_DIR)
    ? config.DATA_DIR
    : path.join(REPO_ROOT, config.DATA_DIR);

  return { ...config, dataDir, dbPath: path.join(dataDir, "app.db") };
}