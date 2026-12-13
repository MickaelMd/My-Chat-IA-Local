# AGENTS.md — chat-local

Clone local de ChatGPT branché sur un modèle Qwen4 servi par llama.cpp (API compatible OpenAI).
Multi-utilisateur simple, conversations en **arbre** (branches ‹ 1/2 ›), streaming, images,
onglet « role play » (discussion avec des personnages), page « outils » (outils pratiques locaux).
Interface en français, thème sombre uniquement.

## Avant chaque tâche
1. Lis `docs/PROGRESS.md` pour savoir où en est le projet.
2. Lis le fichier de la phase en cours dans `docs/phases/`. Ne fais **que** cette phase.
3. Pour tout ce qui touche à l'interface, lis `docs/DESIGN.md`.
4. À la fin : `npm run typecheck` et `npm test` doivent passer, puis mets à jour `docs/PROGRESS.md`
   (ce qui est fait, ce qui reste, décisions prises).

## Stack (ne pas changer sans demander)
- Node.js LTS, TypeScript strict partout, ESM.
- Serveur : Fastify, `@fastify/cookie`, `@fastify/static`, `@fastify/multipart`, `zod` pour valider les entrées.
- Base : SQLite via `better-sqlite3`, requêtes SQL écrites à la main (pas d'ORM), requêtes préparées uniquement.
- Mots de passe : `bcryptjs` (pas `bcrypt`, pour éviter la compilation native sous Windows).
- Client : React + Vite + Tailwind, `react-markdown` + `remark-gfm`, coloration du code avec `shiki` ou `highlight.js`.
- Icônes : `lucide-react`. Polices : `@fontsource/inter` et `@fontsource/jetbrains-mono` (aucun CDN, tout doit marcher hors ligne).
- Tests : `vitest`.
- **N'ajoute aucune autre dépendance sans le demander.**

## Structure (npm workspaces)
```
/server   API Fastify + accès SQLite + appel au modèle
/client   React + Vite
/shared   types TypeScript partagés (DTO de l'API)
/data     base SQLite et images envoyées (ignoré par git)
/docs     DESIGN.md, PROGRESS.md, phases/
```

## Commandes (racine)
- `npm run dev` : serveur + Vite en parallèle (Vite redirige `/api` vers le serveur).
- `npm run build` : compile client et serveur.
- `npm start` : un seul processus ; Fastify sert l'API **et** le client compilé.
- `npm run typecheck`, `npm test`.

## Règles impératives
- **Multiplateforme macOS + Windows** : aucun script bash ou PowerShell, uniquement des scripts npm.
  Chemins avec `path.join` / `path.resolve`, jamais de `/` ou `\` en dur.
- Configuration dans `.env` (fournis `.env.example`) :
  `PORT=3000`, `HOST=0.0.0.0`, `LLM_BASE_URL=http://127.0.0.1:8080/v1`, `LLM_MODEL=qwen4-35b-a3b`,
  `SYSTEM_PROMPT=`, `ALLOW_REGISTER=true`, `DATA_DIR=./data`.
- Site servi en HTTP sur le réseau local : cookies `httpOnly`, `sameSite=lax`, **sans** `secure`.
- Le navigateur ne parle **jamais** directement au modèle : tout passe par le serveur.
- Toute route `/api/*` sauf `/api/auth/*` exige une session. Toute requête vérifie que la
  conversation, le message ou l'image appartient bien à l'utilisateur connecté.
- Migrations : fichiers `.sql` numérotés dans `server/src/db/migrations/`, appliqués au démarrage.
- Fichiers courts : un fichier dépassant ~250 lignes doit être découpé.
- Pas de `any`. Les types de l'API vivent dans `/shared`.

## Schéma de données
```
users(id INTEGER PK, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at INTEGER)
sessions(id TEXT PK, user_id INTEGER FK, expires_at INTEGER)
conversations(id TEXT PK, user_id INTEGER FK, title TEXT, current_leaf_id TEXT NULL,
              created_at INTEGER, updated_at INTEGER)
messages(id TEXT PK, conversation_id TEXT FK, parent_id TEXT NULL FK messages,
         role TEXT CHECK(role IN ('user','assistant')), content TEXT NOT NULL,
         reasoning TEXT NULL, status TEXT CHECK(status IN ('complete','streaming','stopped','error')),
         created_at INTEGER)
attachments(id TEXT PK, user_id INTEGER FK, message_id TEXT NULL FK, filename TEXT, mime TEXT,
            size INTEGER, path TEXT, created_at INTEGER)
```
IDs texte = `crypto.randomUUID()`. Dates = millisecondes Unix. `ON DELETE CASCADE` partout.

## Conversations en arbre (règles)
- Chaque message a un `parent_id`. Les messages de même parent sont des **frères** (= les branches).
- `conversations.current_leaf_id` = dernier message affiché. Le fil affiché et le contexte envoyé
  au modèle = chemin de `current_leaf_id` jusqu'à la racine, remis dans l'ordre.
- **Envoyer** : nouveau message user enfant de `current_leaf_id`, puis réponse assistant enfant de celui-ci.
- **Éditer** un message user : nouveau message user **frère** (même `parent_id`), puis réponse.
- **Régénérer** une réponse : nouveau message assistant **frère** de la réponse.
- **Changer de branche** vers un message : descendre depuis lui en prenant à chaque niveau
  l'enfant le plus récent, jusqu'à une feuille ; elle devient `current_leaf_id`.
- **Supprimer** un message supprime tout son sous-arbre ; `current_leaf_id` passe au frère le plus
  récent s'il existe (puis descente comme ci-dessus), sinon au parent.
- Toute cette logique est dans `server/src/tree.ts`, en fonctions pures, **avec tests vitest**.

## API
```
POST   /api/auth/register  {username, password}    (refusé si ALLOW_REGISTER=false)
POST   /api/auth/login     {username, password}
POST   /api/auth/logout
GET    /api/auth/me
GET    /api/conversations                          liste (id, title, updated_at), plus récentes d'abord
POST   /api/conversations                          crée une conversation vide
PATCH  /api/conversations/:id      {title}
DELETE /api/conversations/:id
GET    /api/conversations/:id                      conversation + TOUS ses messages (liste plate avec parent_id)
PUT    /api/conversations/:id/leaf {messageId}     change de branche, renvoie le nouveau current_leaf_id
POST   /api/conversations/:id/messages {parentId, content, attachmentIds}   -> flux SSE
POST   /api/messages/:id/regenerate                                         -> flux SSE
POST   /api/messages/:id/reply        (réponse auto : enfant d'un message user) -> flux SSE
DELETE /api/messages/:id
POST   /api/uploads   (multipart, png/jpeg/webp, 10 Mo max)  -> {id, url}
GET    /api/uploads/:id
```
Éditer = `POST /messages` avec `parentId` = parent du message édité.

### Flux SSE (réponse du serveur)
Événements, une ligne `data: {json}` chacun :
`{type:"user_message", message}` · `{type:"assistant_start", message}` ·
`{type:"delta", content}` · `{type:"reasoning", content}` · `{type:"done", message}` · `{type:"error", error}`.
Le client lit le flux avec `fetch` + `ReadableStream` (pas `EventSource`, car c'est un POST).
**Stop** : le client annule le `fetch` ; le serveur détecte la fermeture, annule l'appel au modèle
(`AbortController`) et enregistre la réponse partielle avec `status='stopped'`.

## Onglet « Role play » (phases 08 → 11, voir `docs/phases/`)
Second mode de l'application (façon Character.AI) : discuter avec des personnages.
Le mode chat existant ne change pas.

### Données (migration `002_roleplay.sql`)
```
characters(id TEXT PK, user_id FK, name TEXT, tagline TEXT, description TEXT,
           example_dialogs TEXT, first_message TEXT,
           avatar_id TEXT NULL FK attachments, created_at, updated_at)
personas(id TEXT PK, user_id FK, name TEXT, description TEXT,
         is_default INTEGER, avatar_id TEXT NULL FK attachments, created_at, updated_at)
rp_settings(user_id INTEGER PK FK, instructions TEXT, updated_at)
conversations.character_id TEXT NULL FK characters ON DELETE CASCADE
conversations.persona_id TEXT NULL FK personas ON DELETE SET NULL
```
**Une discussion RP est une conversation avec `character_id` renseigné** : tout
l'arbre de messages, le streaming, les branches et les endpoints de messages
existants sont réutilisés tels quels. Avatars = attachments non rattachés
(`POST /api/uploads`, servis par `GET /api/uploads/:id`).

### API
```
GET    /api/rp/characters                            liste
POST   /api/rp/characters                           crée {name, tagline, description, exampleDialogs?, firstMessage, avatarId?}
PATCH  /api/rp/characters/:id                       modifie
DELETE /api/rp/characters/:id                       supprime (discussions en cascade)
GET    /api/rp/personas                             liste (un seul persona par défaut)
POST   /api/rp/personas                             crée {name, description, avatarId?}
PATCH  /api/rp/personas/:id                         modifie (dont {isDefault: true})
DELETE /api/rp/personas/:id                        supprime (repli sur le défaut)
GET    /api/rp/instructions                        (défaut si non enregistré)
PUT    /api/rp/instructions                        {instructions}
POST   /api/rp/characters/:id/discussions          nouvelle discussion (insère le premier message)
GET    /api/rp/characters/:id/discussions          historique des discussions
PATCH  /api/conversations/:id                      {title} ou {personaId} (discussion RP)
```

### Règles
- `GET /api/conversations` et sa recherche excluent les discussions RP
  (`character_id IS NOT NULL`) ; le détail d'une conversation RP renvoie
  `character: CharacterDTO | null` et `persona: PersonaDTO | null`.
- Le **premier message** du personnage est un message assistant racine
  (`status: "complete"`), placé comme `current_leaf_id` à la création.
- **Contexte RP** : un message système = instructions globales (avec
  `{{char}}` → nom du personnage et `{{user}}` → nom du persona remplacés)
  + bloc description du personnage + exemples de dialogues + bloc persona. Le
  `SYSTEM_PROMPT` global ne s'y applique pas. Troncature et jauge de contexte
  s'appliquent tels quels.
- **Persona résolu** ainsi : `conversations.persona_id` → sinon le persona
  par défaut (`is_default`) → sinon le nom d'utilisateur (description vide).
- Suppression d'un personnage : ses discussions partent en cascade ; la
  suppression du compte emporte tout (cascade existante via `users`).

## Outils pratiques (page `/outils`)
Second mode de l'application, à côté de `chat/` et `roleplay/` : des outils
pratiques **sans IA**. Socle en place (registre + activation admin) ;
convertisseur d'images terminé (phases 13 → 15) ; convertisseur **images →
PDF** terminé (phases 16 → 17, voir `docs/phases/`).

### Socle (existant)
- Un outil « existe » s'il figure au registre du code
  (`server/src/tools/registry.ts`, `KNOWN_TOOLS`) ; l'admin active/désactive
  chacun depuis `/admin` (table `tool_states`, migration `006_tools.sql`).
- `GET /api/tools` ne renvoie **que les outils activés** : désactivé =
  invisible pour tous, « comme s'il n'existait pas ».

### Convertisseur d'images — règle « aucune image conservée »
- Conversion **entièrement locale, sans état** : le fichier arrive en mémoire,
  est converti par `sharp` en mémoire, le résultat part dans la réponse, puis
  plus rien n'existe côté serveur.
- **Interdits pour cet outil** : `saveRequestFiles()` (uniquement `toBuffer()`),
  écriture disque (y compris le dossier temporaire du système), SQLite, cache,
  réutilisation de `/api/uploads` ou du dossier `data/uploads`.
- Les logs ne contiennent **ni nom ni contenu de fichier** (route, statut et
  durée seulement).
- Le ZIP multi-fichiers est fabriqué **dans le navigateur** (`fflate`) ; le
  serveur ne génère aucun ZIP.
- Dépendances autorisées par l'utilisateur : `sharp`, `heic-convert`, `bmp-js`
  (serveur), `fflate` (client). Aucune autre.
- Routes (session requise, 25 Mo/fichier max, 50 fichiers/lot côté client) :
```
POST   /api/tools/image-converter/estimate   (multipart: file + options JSON) -> {bytes}
POST   /api/tools/image-converter/convert    (multipart: file + options JSON) -> binaire image/<ext>
```
  Une requête = un fichier ; le client orchestre 2–3 conversions en parallèle.

### Convertisseur images → PDF — règle « aucun serveur, jamais »
Outil 100 % navigateur (phases 16 → 17) : assembler des images en PDF avec
prévisualisation. **Aucune route serveur, aucune image envoyée au serveur,
rien de sauvegardé nulle part** (contrairement au convertisseur d'images,
qui a des routes serveur mais sans conservation).
- Dépendances autorisées par l'utilisateur (uniquement côté `client`) :
  `pdf-lib` (génération du PDF), `@dnd-kit/core` + `@dnd-kit/sortable`
  (réordonnancement des pages et déplacement des images). Aucune autre.
- JPEG/PNG intégrés tels quels ; autres formats lisibles par le navigateur
  convertis via canvas ; format illisible → message par fichier, sans bloquer.
- **Fonctions pures de mise en page** dans `shared/` (`pdf-layout.ts` :
  `computeImageLayout` ; `pdf-page.ts` : taille/orientation de page), testées
  par le workspace serveur (précédent `tree.test.ts`) : elles servent à la
  fois à la prévisualisation et à la génération du PDF — l'aperçu correspond
  au PDF final. La **rotation libre à la souris** (angle quelconque, poignées
  de rotation hors des coins, aimantation aux quarts de tour à ±4°, boutons
  ±90° conservés) est intégrée partout : le rectangle dessiné porte les
  dimensions **non tournées** et tourne via CSS autour de son centre ; les
  modes « ajuster »/« remplir » échellent sur la boîte englobante **tournée**
  (`rotatedBounds`) ; pixels cibles = boîte tournée à la densité affichée ;
  PDF avec la rotation **intégrée aux pixels via canvas**, l'image tournée
  centrée sur sa boîte englobante.
- Poids estimé = génération réelle du PDF en mémoire (debounce 500 ms) ;
  téléchargement **uniquement au clic**, aucune pop-up.
- **Alléger le PDF au choix** (comme le panneau qualité du convertisseur
  d'images) : résolution maximale (72/150/300 dpi ou originale), qualité
  JPEG (1–100), préréglages « impression / équilibré / allégé » ; les
  images sont rééchantillonnées/réencodées avant intégration et le poids
  estimé suit chaque changement.
- L'état de l'outil vit en mémoire dans la page (rechargement = zéro) ;
  il figure au registre serveur (`KNOWN_TOOLS`, id `image-to-pdf`) et au
  registre client (`client/src/tools/registry.tsx`) : activation admin
  classique, l'outil n'a **aucune** route `/api/tools/image-to-pdf/*`.

## Appel au modèle
`POST {LLM_BASE_URL}/chat/completions` avec `{model, messages, stream: true}`.
Les deltas peuvent contenir `content` et `reasoning_content` : stocke le second dans `messages.reasoning`.
Images : relues sur disque et envoyées en `{type:"image_url", image_url:{url:"data:<mime>;base64,..."}}`.
Si le contexte estimé (caractères / 4) dépasse 100 000 tokens, retire les plus anciens messages du chemin.
