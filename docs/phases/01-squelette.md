# Phase 01 — Squelette, configuration, base de données

## Objectif
Un projet qui démarre, avec la base SQLite et le schéma complet (y compris l'arbre des messages).

## À faire
- npm workspaces `server`, `client`, `shared` ; scripts racine `dev`, `build`, `start`, `typecheck`, `test`.
- `.env.example`, chargement de la config côté serveur avec validation zod.
- Fastify qui écoute sur HOST:PORT, route `GET /api/health` -> `{ok:true}`.
- Système de migrations + migration `001_init.sql` avec tout le schéma de AGENTS.md.
- `server/src/tree.ts` : fonctions pures `pathToRoot`, `siblingsOf`, `deepestLatestLeaf`,
  `subtreeIds`, avec tests vitest couvrant branches multiples et suppression.
- Client Vite + React + Tailwind avec les variables de couleur et les polices de DESIGN.md,
  qui affiche « chat-local/ » et le résultat de `/api/health`.
- `.gitignore` (node_modules, dist, data, .env).

## Hors périmètre
Authentification, interface de chat.

## Critères d'acceptation
- `npm run dev` ouvre le client qui affiche `ok` depuis l'API.
- Au premier démarrage, `data/app.db` est créé avec toutes les tables.
- `npm test` passe (tests de `tree.ts`), `npm run typecheck` passe.
- `npm run build && npm start` sert le client sur http://localhost:3000.
