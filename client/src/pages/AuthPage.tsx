import { useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";

type Mode = "login" | "register";

const inputClass =
  "mt-1 w-full rounded-[3px] border border-border bg-bubble px-3 py-2 text-text placeholder:text-muted";

/** Page connexion / inscription, façon DESIGN.md : carte --panel centrée, titre mono. */
export function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result =
      mode === "login"
        ? await login(username, password)
        : await register(username, password);
    setBusy(false);
    if (result) setError(result);
  }

  function switchMode(): void {
    setMode(mode === "login" ? "register" : "login");
    setError(null);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="w-[360px] rounded-[3px] border border-border bg-panel p-8"
      >
        <h1 className="font-mono text-xl text-muted">chat-local/</h1>
        <p className="mt-1 font-mono text-xs text-muted">
          └── {mode === "login" ? "connexion" : "inscription"}
        </p>

        <label htmlFor="username" className="mt-6 block font-mono text-xs text-muted">
          utilisateur/
        </label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          required
          minLength={3}
          maxLength={32}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className={inputClass}
        />

        <label htmlFor="password" className="mt-4 block font-mono text-xs text-muted">
          mot de passe/
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />

        {error && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
        >
          {busy ? "…" : mode === "login" ? "Se connecter" : "Créer le compte"}
        </button>

        <button
          type="button"
          onClick={switchMode}
          className="mt-3 font-mono text-xs text-muted hover:text-accent"
        >
          {mode === "login" ? "└── créer un compte" : "└── se connecter"}
        </button>
      </form>
    </main>
  );
}