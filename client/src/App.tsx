import { useEffect } from "react";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { AdminPage } from "./pages/AdminPage";
import { AuthPage } from "./pages/AuthPage";
import { CharacterPage } from "./pages/CharacterPage";
import { ChatPage } from "./pages/ChatPage";
import { RoleplayPage } from "./pages/RoleplayPage";
import { RpSettingsPage } from "./pages/RpSettingsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ToolsPage } from "./pages/ToolsPage";
import { characterIdFromPath, isRoleplayPath, navigate, usePathname } from "./router";

export function App() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}

function Root() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const isAdminPath = pathname.startsWith("/admin");

  // Page admin (phase 12) : réservée à `user.isAdmin`, sinon redirection `/`.
  useEffect(() => {
    if (user !== null && isAdminPath && !user.isAdmin) navigate("/");
  }, [isAdminPath, user]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg">
        <p className="font-mono text-sm text-muted">chargement…</p>
      </main>
    );
  }

  // Non connecté : redirection vers la page de connexion.
  if (!user) {
    return <AuthPage />;
  }

  if (isAdminPath) {
    // Le cas non admin redirige vers `/` (effet ci-dessus) ; entre-temps rien.
    return user.isAdmin ? <AdminPage /> : null;
  }

  if (pathname.startsWith("/parametres")) {
    return <SettingsPage />;
  }

  // Mode role play (phase 10) : `/roleplay/reglages`, `/roleplay/personnages/:id`
  // et la galerie `/roleplay`. La discussion RP (`/c/:id`) reste gérée par
  // ChatPage (phase 11).
  if (isRoleplayPath(pathname)) {
    if (pathname.startsWith("/roleplay/reglages")) {
      return <RpSettingsPage />;
    }
    if (characterIdFromPath(pathname) !== null) {
      return <CharacterPage />;
    }
    return <RoleplayPage />;
  }

  // Mode outils : `/outils` (socle des futurs outils pratiques).
  if (pathname === "/outils" || pathname.startsWith("/outils/")) {
    return <ToolsPage />;
  }

  return <ChatPage />;
}