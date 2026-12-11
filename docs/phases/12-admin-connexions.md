# Phase 12 — Compte admin et profils de connexion

Comme les « connexions » de SillyTavern : un compte admin gère des profils
(type d'API, URL, clé facultative), détecte les modèles et choisit **un profil
actif et un modèle actif**. Le choix est **global** : il s'applique
immédiatement à tous les utilisateurs et à toutes les conversations, anciennes
comprises. Les utilisateurs normaux n'ont aucun choix. La gestion du contexte
(troncature, jauge) n'est **pas** touchée.

## À faire
- Migration `server/src/db/migrations/003_admin_connexions.sql` (additive) :
```sql
ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;

CREATE TABLE connection_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  api_type TEXT NOT NULL CHECK (api_type IN ('llamacpp', 'ollama')),
  base_url TEXT NOT NULL,
  api_key TEXT,            -- jamais renvoyée au client, jamais loguée
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Sélection globale : une seule ligne (id = 1). `profile_id` NULL = repli
-- sur LLM_BASE_URL / LLM_MODEL du .env.
CREATE TABLE llm_selection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  profile_id TEXT REFERENCES connection_profiles(id) ON DELETE SET NULL,
  model TEXT,
  updated_at INTEGER NOT NULL
);
```
- **Compte admin** (`server/src/admin/`) :
  - Nouvelle variable d'env `ADMIN_USERNAMES` (liste séparée par des virgules,
    ex. `ADMIN_USERNAMES=mickael`) ; `.env.example` mise à jour.
  - Au démarrage du serveur : synchronisation de `is_admin` avec la liste
    (promotion des comptes existants correspondants, rétrogradation des
    autres). Variable absente ou vide → `is_admin` laissé tel quel.
  - À l'inscription : si le nom choisi est dans la liste, `is_admin = 1`
    directement.
  - `UserDTO` gagne `isAdmin: boolean` (donc visible par le client via
    `GET /api/auth/me`).
  - Garde admin : hook `preHandler` sur toutes les routes `/api/admin/*` —
    session requise (401) **et** `isAdmin` (403 « Accès réservé à
    l'administrateur. »).
- **Profils de connexion** (routes `server/src/admin/profiles.ts`, protégées) :
  - `GET /api/admin/profiles` — liste ; `ConnectionProfileDTO` =
    `{id, name, apiType, baseUrl, hasApiKey, createdAt, updatedAt}` —
    **jamais** la clé.
  - `POST /api/admin/profiles` `{name, apiType, baseUrl, apiKey?}` — zod :
    nom ≤ 100 non vide, `apiType` ∈ `llamacpp` | `ollama`, `baseUrl` URL
    http(s) (400 français sinon).
  - `PATCH /api/admin/profiles/:id` — idem ; `apiKey` omis ou vide = inchangée
    (le champ ne se pré-remplit jamais côté client).
  - `DELETE /api/admin/profiles/:id` — si le profil était actif, la sélection
    retombe sur le `.env` (`profile_id` NULL via `ON DELETE SET NULL`).
  - `POST /api/admin/profiles/:id/test` — « tester la connexion » :
    `GET {baseUrl}/models` avec délai court (~5 s, `AbortSignal.timeout`) ;
    renvoie `{ok: true}` ou `{ok: false, error: "…"}` en français (jamais
    d'exception, jamais la clé).
  - `GET /api/admin/profiles/:id/models` — « détecter les modèles » :
    `GET {baseUrl}/models` (endpoint compatible OpenAI pour **les deux**
    types) ; renvoie `{models: string[]}` (ids) ou une erreur française.
- **Sélection globale** (`server/src/admin/selection.ts`) :
  - `GET /api/admin/selection` — `{profile: ConnectionProfileDTO | null,
    model: string | null}` (`null`/`null` = repli `.env`).
  - `PUT /api/admin/selection` `{profileId, model}` — le profil doit exister
    et le modèle être non vide (400 français sinon) ; `{profileId: null}`
    efface le choix (repli `.env`).
- **Résolution au moment de l'appel** (`server/src/llm.ts` + dépendances) :
  - `resolveLlmTarget()` lit `llm_selection` à **chaque requête** (envoi,
    régénération, réponse auto, titre automatique, `GET /api/model-status`) :
    profil actif → `{baseUrl, model, apiKey?}` ; sinon repli sur
    `LLM_BASE_URL` / `LLM_MODEL` du `.env`. Aucun cache : le changement de
    l'admin s'applique immédiatement, partout, y compris aux conversations
    existantes.
  - `LlmConfig` devient `{baseUrl, model, apiKey?}` ; `postChat` ajoute
    `Authorization: Bearer <clé>` uniquement si une clé est renseignée.
  - **Le nom du modèle est toujours envoyé** dans le corps de la requête
    (déjà le cas) : avec llama.cpp lancé en **mode routeur** (sans `-m`, avec
    `--models-dir`), le champ `model` choisit le GGUF à la volée — comme
    Ollama. À documenter dans `.env.example` / README.
  - `reasoning_content` reste optionnel (déjà le cas) : Ollama sans
    reasoning → aucun bloc « réflexion/ », rien à désactiver. Les **stats
    timings** ne sont pas affichées par l'app : le parseur de flux doit
    simplement ignorer le champ `timings` (envoyé par llama.cpp dans le
    dernier chunk) et aucune UI ne doit en dépendre — si elles sont ajoutées
    un jour, elles seront conditionnelles à leur présence.
- **Types partagés** (`shared/src/index.ts`) : `ConnectionProfileDTO`,
  `CreateConnectionProfileBody`, `UpdateConnectionProfileBody`,
  `LlmSelectionDTO`, `TestProfileResult`, `ModelListResponse` ;
  `UserDTO.isAdmin`.
- **Client** :
  - Route `/admin` (`App.tsx`) + page `pages/AdminPage.tsx`, réservée à
    `user.isAdmin` (sinon redirection `/`).
  - Entrée : bouton dans la barre latérale (icône lucide `Shield`,
    `aria-label` + `title` « Administration »), visible uniquement pour
    l'admin.
  - Page façon DESIGN.md : titre mono `admin/`, `└── profils de connexion` ;
    liste des profils en `└──` (nom, badge mono du type `ollama/` ou
    `llama.cpp/`, URL, marqueur `actif/`), et par profil :
    - « tester la connexion » → résultat `└── en ligne` (accent) ou
      `└── injoignable : <raison>` (`--danger`) ;
    - « détecter les modèles » → liste des modèles détectés sous le profil ;
    - éditer / supprimer (confirmation **dans l'interface**, ✓/✗, aucun
      `confirm()` natif).
  - Éditeur de profil (modal comme `CharacterEditor`) : nom, type (select
    `ollama` / `llama.cpp`), URL, clé API en champ mot de passe — placeholder
    « ••• définie » si une clé existe déjà, **jamais la valeur réelle** ;
    champ vide = conservée.
  - Carte « modèle/ » : profil et modèle actifs ; pour le profil actif, liste
    des modèles détectés (clic = choix) + saisie libre en repli si la
    détection est vide ou échoue ; bouton « activer » qui appelle
    `PUT /api/admin/selection`. Changer de profil réinitialise le choix de
    modèle (re-détection nécessaire).
  - Indicateur `modèle/ en ligne` de la barre latérale : inchangé côté UI,
    mais il interroge désormais le profil actif (via la résolution commune).
  - `api.ts` : `listProfiles`, `createProfile`, `updateProfile`,
    `deleteProfile`, `testProfile`, `listProfileModels`, `getSelection`,
    `setSelection`.
- **Tests** (`server/src/admin/*.test.ts`, faux modèle étendu si besoin —
  `mock-model.ts` peut servir de second endpoint) :
  - 401 sans session, 403 pour un utilisateur normal sur toutes les routes
    `/api/admin/*` ;
  - bootstrap `ADMIN_USERNAMES` (promotion au démarrage et à l'inscription) ;
  - CRUD profils ; la clé n'apparaît **jamais** dans les réponses (`hasApiKey`
    seul) ;
  - test de connexion et détection de modèles via le faux modèle (en ligne /
    injoignable / modèle inconnu) ;
  - sélection : mise à jour puis **message suivant envoyé au nouveau
    modèle/URL** (contexte vérifié via le faux modèle), suppression du profil
    actif → repli `.env`, aucun profil → `.env`, modèle toujours présent dans
    le corps de la requête ;
  - non-régression : les 144 tests existants passent inchangés.

## Critères d'acceptation
- En tant qu'utilisateur normal, je ne vois aucun bouton admin et je n'ai
  toujours aucun choix de modèle ; l'indicateur `modèle/` suit le modèle actif.
- En tant qu'admin, je crée un profil Ollama (ou llama.cpp) avec son URL, je
  le teste, je détecte ses modèles, je le rends actif et je choisis le modèle :
  **le tour suivant**, dans n'importe quelle conversation (ancienne ou
  nouvelle), passe par ce modèle — sans rechargement ni action de mon côté.
- La clé API saisie n'est jamais renvoyée au client (rechargement de la page :
  champ vide, placeholder « ••• définie ») ni présente dans les logs.
- Sans profil configuré, l'app se comporte exactement comme aujourd'hui
  (valeurs du `.env`).
- Avec Ollama (sans `reasoning_content`, sans timings), le streaming, le stop
  et l'affichage restent corrects — aucun bloc vide.
- llama.cpp en mode routeur (`--models-dir`, sans `-m`) : le changement de
  modèle actif change réellement le GGUF utilisé, à la volée.
- La gestion du contexte (troncature 100 000 tokens, jauge) est inchangée.
- `npm run typecheck` et `npm test` passent ; passe visuelle 375 px de la page
  admin.