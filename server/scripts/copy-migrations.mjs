// tsc ne copie pas les fichiers .sql : on recopie le dossier des migrations
// dans dist pour que le serveur compilé les trouve à côté de son code.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, "../src/db/migrations");
const outDir = path.resolve(here, "../dist/db/migrations");

mkdirSync(outDir, { recursive: true });
for (const file of readdirSync(srcDir)) {
  if (file.endsWith(".sql")) {
    copyFileSync(path.join(srcDir, file), path.join(outDir, file));
  }
}