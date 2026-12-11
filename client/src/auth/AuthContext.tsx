import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { UserDTO } from "@chat-local/shared";

interface AuthContextValue {
  user: UserDTO | null;
  loading: boolean;
  /** Renvoie un message d'erreur français, ou `null` en cas de succès. */
  login: (username: string, password: string) => Promise<string | null>;
  register: (username: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; data: unknown }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Corps vide : rien à extraire.
  }
  return { ok: response.ok, data };
}

function errorMessage(data: unknown, fallback: string): string {
  if (typeof data === "object" && data !== null && "error" in data) {
    const { error } = data as { error: unknown };
    if (typeof error === "string") return error;
  }
  return fallback;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [loading, setLoading] = useState(true);

  // Au chargement, on demande la session courante : un rechargement la garde.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: UserDTO | null) => {
        if (!cancelled) setUser(data);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const authenticate = useCallback(
    async (url: string, username: string, password: string): Promise<string | null> => {
      const { ok, data } = await postJson(url, { username, password });
      if (!ok) {
        return errorMessage(data, "Connexion impossible. Réessayez.");
      }
      setUser(data as UserDTO);
      return null;
    },
    [],
  );

  const login = useCallback(
    (username: string, password: string) => authenticate("/api/auth/login", username, password),
    [authenticate],
  );

  const register = useCallback(
    (username: string, password: string) => authenticate("/api/auth/register", username, password),
    [authenticate],
  );

  const logout = useCallback(async () => {
    await postJson("/api/auth/logout", {});
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, register, logout }),
    [user, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth doit être utilisé dans <AuthProvider>.");
  }
  return context;
}