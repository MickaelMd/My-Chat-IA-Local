import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Écoute sur toutes les interfaces : les autres PC du réseau local peuvent
    // ouvrir http://<ip-de-la-machine>:5173 (le proxy `/api` reste local).
    host: true,
    port: 5173,
    proxy: {
      // En dev, le client passe par Vite ; `/api` est redirigé vers le serveur.
      "/api": {
        target: "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
});