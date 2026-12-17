# My-Chat-Ia-Local

Un clone de ChatGPT **100 % local** branché sur un modèle servi par [llama.cpp](https://github.com/ggml-org/llama.cpp) (API compatible OpenAI). Vos conversations, vos images et vos personnages ne quittent **jamais** votre machine : aucun CDN, aucune télémétrie, tout fonctionne hors ligne une fois les dépendances installées.

- 💬 **Chat** : réponses en streaming, arrêteable, arbres de conversations avec branches (‹ 1/2 ›), images jointes (glisser-déposer), rendu Markdown + coloration de code, bloc « raisonnement » du modèle.
- 🎭 **Role play** : discutez avec des personnages créés par vos soins (façon Character.AI) — description, dialogues d'exemple, premier message, avatars, personas joueur, instructions globales avec `{{char}}` / `{{user}}`.
- 🖼️ **Outils** (page `/outils`) : liste des outils activés, chacun avec sa **page dédiée**. Convertisseur d'image **entièrement local et sans état** — aucune image n'est conservée côté serveur ; ZIP multi-fichiers fabriqué dans le navigateur. Convertisseur **images → PDF** 100 % navigateur (aperçu fidèle, multi-images par page, réordonnancement, allègement au choix) — aucune image n'est envoyée au serveur.
- 🛠️ **Administration** : profils de connexion (plusieurs serveurs/models), choix du modèle actif à chaud, gestion des comptes (promotion admin, bans temporaires, suppression, recherche, dernière activité), activation des outils.
- 👥 **Multi-utilisateur** simple : chaque compte ne voit que ses conversations.
- 🇫🇷 Interface en **français**, thème sombre, responsive (macOS + Windows).

---

## Stack technique

| Côté | Technologies |
| --- | --- |
| Serveur | Node.js, TypeScript strict (ESM), Fastify, `better-sqlite3` (SQL à la main), `bcryptjs`, `zod`, SSE ; convertisseur d'image : `sharp`, `heic-convert`, `bmp-js` |
| Client | React, Vite, Tailwind CSS v4, `react-markdown` + `remark-gfm`, `lucide-react`, `fflate` (ZIP navigateur), `pdf-lib` + `@dnd-kit` (convertisseur images → PDF), polices Inter + JetBrains Mono (auto-hébergées) |
| Base de données | SQLite (fichier unique dans `data/`), migrations `.sql` numérotées appliquées au démarrage |
| Tests | Vitest (234 tests) |
| Modèle | tout serveur compatible OpenAI `/v1/chat/completions` — llama.cpp en local, Ollama, etc. |

Le projet est un **monorepo npm workspaces** :

```
server/    API Fastify + accès SQLite + appel au modèle
client/    React + Vite
shared/    types TypeScript partagés (DTO de l'API) et fonctions pures
data/      base SQLite + images envoyées  (ignoré par git, recréé au démarrage)
docs/      DESIGN.md, PROGRESS.md, phases/
scripts/   scripts npm (aucun script bash/PowerShell : multiplateforme)
```

---

## Prérequis

1. **Node.js** — version LTS recommandée (≥ 20). Vérifier :
   ```
   node --version
   ```
2. **Un serveur de modèle** compatible OpenAI. Avec llama.cpp :
   ```
   llama-server -m <chemin/vers/le-modele>.gguf --port 8080 --host 127.0.0.1
   ```
   ou, en mode « routeur » (plusieurs GGUF dans un dossier, le nom du modèle
   choisi à la volée) :
   ```
   llama-server --models-dir <dossier-des-gguf> --port 8080 --host 127.0.0.1
   ```
   L'API doit répondre sur `http://127.0.0.1:8080/v1` (test :
   `http://127.0.0.1:8080/v1/models` dans un navigateur).

   > Ollama fonctionne aussi : pointe `LLM_BASE_URL` vers son endpoint
   > compatible OpenAI (`http://127.0.0.1:11434/v1`).

---

## Installation

```
git clone https://github.com/MickaelMd/My-Chat-IA-Local.git
cd My-Chat-IA-Local
npm install
```

Copier ensuite la configuration d'exemple et l'adapter :

```
copy .env.example .env        (Windows)
cp .env.example .env          (macOS / Linux)
```

### Variables du `.env`

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `3000` | Port du serveur HTTP. |
| `HOST` | `0.0.0.0` | Interface d'écoute — `0.0.0.0` rend le site accessible depuis le réseau local (téléphone, autres PCs). |
| `LLM_BASE_URL` | `http://127.0.0.1:8080/v1` | URL de base de l'API du modèle (compatible OpenAI). |
| `LLM_MODEL` | `qwen4-35b-a3b` | Nom du modèle envoyé dans les requêtes (choisit le GGUF en mode routeur llama.cpp). |
| `SYSTEM_PROMPT` | *(vide)* | Prompt système global des conversations « chat ». |
| `ALLOW_REGISTER` | `true` | `false` = inscription fermée (seuls les comptes existants peuvent se connecter). |
| `ADMIN_USERNAMES` | *(vide)* | Comptes admin au démarrage, séparés par des virgules. **Semis** : ces comptes deviennent admin ; personne n'est jamais rétrogradé automatiquement. La gestion des droits se fait ensuite depuis la page admin. |
| `DATA_DIR` | `./data` | Dossier de la base SQLite et des images envoyées. |

---

## Lancement

### Mode production (un seul processus)

```
npm run build
npm start
```

Fastify sert **l'API et le client compilé** sur `http://localhost:3000`
(`http://<IP-de-la-machine>:3000` depuis le réseau local). C'est le mode recommandé.

### Mode développement (rechargement à chaud)

```
npm run dev
```

- serveur : `tsx watch` sur le port `3000` ;
- client : Vite sur `http://localhost:5173` (redirige `/api` vers le serveur).

### Autres commandes

| Commande | Effet |
| --- | --- |
| `npm run typecheck` | Compile `shared` puis vérifie les types de `server` et `client` (strict). |
| `npm test` | Lance les tests Vitest du serveur. |
| `npm run build` | Compile `shared`, `server` et `client`. |

---

## Premier pas

1. Démarrer le serveur de modèle (llama.cpp), puis `npm start`.
2. Ouvrir `http://localhost:3000` et **créer un compte** (si
   `ALLOW_REGISTER=true`).
3. Pour devenir administrateur : ajouter votre nom à `ADMIN_USERNAMES` dans
   `.env` **avant** la création du compte, ou le promouvoir depuis la page
   admin par un autre admin. Au prochain démarrage, un bouton `Shield`
   apparaît dans la barre latérale et la page `/admin` est accessible :
   - **profils de connexion** : plusieurs serveurs/models, test de connexion,
     détection des modèles, choix du modèle actif à chaud (repli `.env`) ;
   - **administrateurs/** : recherche de comptes, promotion/rétrogradation,
     **bans temporaires** (1 h / 1 j / 7 j ou durée libre — le compte banni
     est refusé partout et revient tout seul à l'échéance), **suppression**
     (cascade), dates de création et de dernière activité ;
   - **outils/** : activez le **convertisseur d'image** et le
     **convertisseur images → PDF** pour qu'ils apparaissent sur la page
     `/outils` (un outil désactivé est invisible pour tous).

> ⚠️ Le **dernier administrateur actif** ne peut être ni rétrogradé, ni banni,
> ni supprimé : il reste toujours au moins un compte admin.

---

## Fonctionnalités en détail

### Chat
- **Arbre de conversations** : chaque message a un parent ; les messages d'un
  même parent sont des **branches** (‹ 1/2 ›). Éditer un message crée une
  nouvelle branche ; régénérer crée une réponse sœur ; le fil affiché et le
  contexte envoyé au modèle = chemin de la feuille courante jusqu'à la racine.
- **Streaming SSE** avec bouton « stop » : la réponse partielle est
  enregistrée (`status: stopped`).
- **Raisonnement** : les deltas `reasoning_content` du modèle sont stockés et
  affichés dans un bloc repliable.
- **Images** : glisser-déposer n'importe où dans la fenêtre, coller depuis le
  presse-papiers, ou bouton `ImagePlus` (png/jpeg/webp, 10 Mo max). Elles sont
  envoyées au modèle en base64 et servies depuis `data/`.
- **Jauge de contexte** : au-delà d'environ 100 000 tokens estimés
  (caractères / 4), les plus anciens messages du chemin sont retirés du
  contexte envoyé.
- Titre de conversation **généré automatiquement** au premier échange.

### Role play (onglet dédié)
- **Personnages** : nom, accroche, description, dialogues d'exemple, premier
  message, avatar. Une discussion RP est une conversation avec
  `character_id` — tout l'arbre de messages, les branches et le streaming sont
  réutilisés tels quels.
- **Personas** : qui vous êtes dans le RP (nom, description, avatar) ; un
  persona par défaut ; sinon repli sur le nom d'utilisateur.
- **Instructions globales** avec remplacement de `{{char}}` (nom du
  personnage) et `{{user}}` (nom du persona). Le `SYSTEM_PROMPT` du `.env` ne
  s'y applique pas.
- Contexte RP = instructions + description du personnage + exemples de
  dialogues + bloc persona + historique.

### Outils (page `/outils`)
- **Liste + pages dédiées** : `/outils` liste les outils activés (une carte
  par outil) ; chaque outil a sa page `/outils/<id>` avec lien de retour. Un
  outil désactivé est invisible (« comme s'il n'existait pas »).
- **Convertisseur d'image** : JPEG, PNG, WebP, AVIF, TIFF, GIF, BMP, ICO,
  SVG et HEIC/HEIF en entrée ; qualité, redimensionnement, EXIF, fond
  d'aplatissement ; estimation du poids avant conversion ; conversion en
  parallèle ; ZIP multi-fichiers.
- **Convertisseur images → PDF** : assembler des images en PDF **entièrement
  dans le navigateur** — aucune route serveur, aucune image envoyée, rien de
  conservé. Ajout par collage, glisser-déposer ou sélecteur ; déposer des
  fichiers **sur une page les empile toutes dessus** (multi-images par page,
  ordre de superposition réglable « premier plan / arrière-plan »), ailleurs
  une page par image ; formats A3/A4/A5/Letter/Legal/taille de l'image,
  orientation globale **ou par page**, marges, fond ; déplacement,
  redimensionnement et **rotation libre des images à la souris** (poignées
  de rotation hors des coins, angle quelconque, aimantation aux quarts de
  tour ; boutons ±90° conservés) sur l'aperçu ; miniatures réordonnables ; « alléger le pdf » (résolution
  maximale, qualité JPEG, préréglages impression/équilibré/allégé) ; poids
  estimé par génération réelle ; téléchargement uniquement au clic. L'aperçu
  utilise la même fonction pure de mise en page que la génération (`shared/`).
- **Entièrement local et sans état** : le fichier arrive en mémoire, est
  converti en mémoire, le résultat repart dans la réponse — **rien n'est
  conservé côté serveur** (pas de disque, pas de base, pas de cache) et le
  ZIP est fabriqué **dans le navigateur** (`fflate`).
- **Activation admin** : chaque outil existe dans le registre du code ;
  l'admin active/désactive les outils depuis `/admin` → « outils/ ». Un
  outil désactivé est invisible pour tous (« comme s'il n'existait pas »).

### Sécurité
- Sessions par cookie `sid` (`httpOnly`, `sameSite=lax`, 30 jours) ; le
  navigateur ne parle **jamais** directement au modèle.
- Toute route `/api/*` (sauf `/api/auth/*` et `/api/health`) exige une
  session ; chaque requête vérifie que la conversation/le message/l'image
  appartient bien à l'utilisateur connecté.
- Mots de passe hashés avec `bcryptjs` (pur JavaScript — aucune compilation
  native, install OK sur Windows comme sur macOS).
- Messages d'erreur français, sans énumération de comptes.

---

## API (résumé)

```
POST   /api/auth/register | login | logout        GET /api/auth/me
GET    /api/conversations                          POST /api/conversations
PATCH/DELETE /api/conversations/:id               GET /api/conversations/:id
PUT    /api/conversations/:id/leaf                POST /api/conversations/:id/messages   (SSE)
POST   /api/messages/:id/regenerate | reply       DELETE /api/messages/:id
POST   /api/uploads                               GET  /api/uploads/:id
GET    /api/rp/characters | personas | instructions   (+ création/modification/suppression)
POST   /api/rp/characters/:id/discussions         GET  /api/rp/characters/:id/discussions
GET    /api/admin/users                           PATCH/DELETE /api/admin/users/:id
POST/DELETE /api/admin/users/:id/ban              PATCH /api/admin/users/:id {isAdmin}
GET/PUT /api/admin/selection                      CRUD /api/admin/profiles
GET    /api/admin/tools                           PUT /api/admin/tools/:id {enabled}
GET    /api/tools                                POST /api/tools/image-converter/estimate
POST   /api/tools/image-converter/convert        GET  /api/health
GET    /api/model-status
```

Le détail complet vit dans `docs/PROGRESS.md` (journal du projet) et dans le
code (`server/src/`).

---

## Données et migrations

- La base SQLite vit dans `DATA_DIR` (`./data` par défaut) — **elle n'est pas
  versionnée**. Supprimer le dossier = repartir de zéro.
- Les migrations sont des fichiers `.sql` numérotés dans
  `server/src/db/migrations/`, appliqués automatiquement au démarrage dans
  l'ordre (`001_init`, `002_roleplay`, `003_admin_connexions`,
  `004_user_bans`, `005_user_last_seen`, `006_tools`…).
- IDs = UUID texte ; dates = millisecondes Unix ; `ON DELETE CASCADE` partout
  (supprimer un compte emporte sessions, conversations, messages,
  attachments…).

---

## Dépannage

| Problème | Piste |
| --- | --- |
| « Le modèle est injoignable. Vérifiez que le serveur est démarré. » | llama.cpp (ou l'API compatible OpenAI) n'est pas lancé, ou `LLM_BASE_URL` est incorrect. Testez `/v1/models` dans un navigateur. |
| Port 3000 déjà pris | Changez `PORT` dans `.env`. |
| Le site ne répond pas depuis un autre appareil | `HOST=0.0.0.0` dans `.env` ; autorisez le port dans le pare-feu Windows/macOS. |
| Modification client invisible en dev (`:5173`) | Le watcher Vite a parfois raté un fichier : touchez le fichier (mtime) ou redémarrez `npm run dev`. |
| `better-sqlite3` ne compile pas | NODE_VERSION trop récent/ancien par rapport aux binaires prébuildés ; repassez sur une version LTS de Node. |
| Impossible de se reconnecter après un ban | Normal : le compte revient **automatiquement** à l'échéance, ou un admin peut lever le ban depuis `/admin`. |
| Plus aucun compte admin (cas de pépin) | Ajoutez votre nom à `ADMIN_USERNAMES` dans `.env` et redémarrez : le semis **promeut** les comptes listés au démarrage, votre compte redevient admin. |

---

## Licence

Projet personnel — aucun fichier de licence pour l'instant. Considérez-le
comme « tout droits réservés » tant qu'une licence n'y est pas ajoutée.
