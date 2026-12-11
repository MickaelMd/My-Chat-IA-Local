import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Seulement les sources : on n'exécute pas les tests compilés dans `dist`.
    include: ["src/**/*.test.ts"],
  },
});