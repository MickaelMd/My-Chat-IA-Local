import { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { UserDTO } from "@chat-local/shared";
import { adminApi } from "../admin-api";
import { RequestError } from "../api";
import { useAuth } from "../auth/AuthContext";
import { AdminUserRow, type RowAction } from "./AdminUserRow";
import { navigate } from "../router";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Section « administrateurs/ » de la page admin (phase 12) : liste de tous les
 * comptes avec recherche, et gestion — promouvoir/rétirer le droit admin,
 * bannir (1 h/1 j/7 j ou durée personnalisée)/lever le ban, supprimer. Le
 * dernier administrateur actif ne peut être ni rétrogradé, ni banni, ni
 * supprimé (garde aussi côté serveur). `ADMIN_USERNAMES` du `.env` n'est qu'un
 * semis au démarrage : ici, la base est la source de vérité.
 */
export function AdminUsers() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [action, setAction] = useState<RowAction | null>(null);
  const [query, setQuery] = useState("");

  const reload = useCallback(async (): Promise<void> => {
    try {
      setUsers(await adminApi.listUsers());
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Remplace un compte par sa version mise à jour dans la liste. */
  function applyUpdate(updated: UserDTO): void {
    setUsers((current) => current?.map((u) => (u.id === updated.id ? updated : u)) ?? null);
  }

  async function onSetAdmin(target: UserDTO, isAdmin: boolean): Promise<void> {
    setBusyId(target.id);
    setError(null);
    try {
      const updated = await adminApi.setUserAdmin(target.id, { isAdmin });
      applyUpdate(updated);
      setAction(null);
      // Se rétrograder soi-même : on quitte aussitôt la page admin.
      if (user !== null && updated.id === user.id && !isAdmin) navigate("/");
    } catch (err) {
      setError(messageOf(err));
      setAction(null);
    } finally {
      setBusyId(null);
    }
  }

  async function onBan(target: UserDTO, minutes: number): Promise<void> {
    setBusyId(target.id);
    setError(null);
    try {
      applyUpdate(await adminApi.banUser(target.id, { minutes }));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusyId(null);
    }
  }

  async function onUnban(target: UserDTO): Promise<void> {
    setBusyId(target.id);
    setError(null);
    try {
      applyUpdate(await adminApi.unbanUser(target.id));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusyId(null);
    }
  }

  async function onDelete(target: UserDTO): Promise<void> {
    setBusyId(target.id);
    setError(null);
    try {
      await adminApi.deleteUser(target.id);
      setUsers((current) => current?.filter((u) => u.id !== target.id) ?? null);
      setAction(null);
    } catch (err) {
      setError(messageOf(err));
      setAction(null);
    } finally {
      setBusyId(null);
    }
  }

  // Recherche simple par nom d'utilisateur (insensible à la casse).
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return users;
    return users?.filter((account) => account.username.toLowerCase().includes(needle)) ?? null;
  }, [users, query]);

  const adminCount = users?.filter((account) => account.isAdmin).length ?? 0;

  return (
    <section aria-label="Comptes et droit administrateur" className="mt-6">
      <h2 className="font-mono text-xs text-muted">administrateurs/</h2>
      <p className="mt-1 font-mono text-xs text-muted">
        └── ADMIN_USERNAMES (.env) ne crée que les premiers admins au démarrage ; droits, bans et
        suppressions se gèrent ici, pour tous les comptes
      </p>

      {/* Recherche par nom d'utilisateur. */}
      <div className="relative mt-3 max-w-[320px]">
        <label htmlFor="admin-user-search" className="sr-only">
          Rechercher un compte
        </label>
        <Search
          size={14}
          aria-hidden
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          id="admin-user-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="rechercher un compte…"
          autoComplete="off"
          className="w-full rounded-[3px] border border-border bg-bubble py-1.5 pl-8 pr-2 font-mono text-xs text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </div>

      {error !== null && (
        <p role="alert" className="mt-2 font-mono text-xs text-danger">
          └── {error}
        </p>
      )}

      {filtered === null ? (
        <p className="mt-3 font-mono text-xs text-muted">chargement…</p>
      ) : filtered.length === 0 ? (
        <p className="mt-3 font-mono text-xs text-muted">
          └── aucun compte ne correspond à « {query.trim()} »
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {filtered.map((account) => (
            <AdminUserRow
              key={account.id}
              account={account}
              isSelf={user !== null && account.id === user.id}
              soleAdmin={account.isAdmin && adminCount <= 1}
              busy={busyId === account.id}
              locked={busyId !== null && busyId !== account.id}
              action={action}
              onAction={setAction}
              onSetAdmin={(isAdmin) => void onSetAdmin(account, isAdmin)}
              onBan={(minutes) => void onBan(account, minutes)}
              onUnban={() => void onUnban(account)}
              onDelete={() => void onDelete(account)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}