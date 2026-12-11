// Lance le serveur (tsx) et le client (Vite) en parallèle, sans dépendance externe.
// Doit être lancé via npm (`npm run dev`) pour que npm_execpath soit défini.
import { spawn, spawnSync } from "node:child_process";

const npm = process.env.npm_execpath;
if (!npm) {
  console.error("Ce script doit être lancé avec npm : `npm run dev`.");
  process.exit(1);
}

// Le serveur et le client importent @chat-local/shared depuis son `dist` : on le compile d'abord.
const buildShared = spawnSync(process.execPath, [npm, "run", "build", "-w", "shared"], {
  stdio: "inherit",
});
if (buildShared.status !== 0) {
  process.exit(buildShared.status ?? 1);
}

const children = [
  spawn(process.execPath, [npm, "run", "dev", "-w", "server"], { stdio: "inherit" }),
  spawn(process.execPath, [npm, "run", "dev", "-w", "client"], { stdio: "inherit" }),
];

let shuttingDown = false;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}

for (const child of children) {
  child.on("exit", (code) => shutdown(code ?? 1));
}
process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));