# Phase 08 — Role play : personnages, persona et instructions (serveur)

Aucune interface dans cette phase : uniquement les données et l'API.

## À faire
- Migration `server/src/db/migrations/002_roleplay.sql` (aucune table
  existante n'est modifiée en dehors de la colonne ajoutée) :
```sql
CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  example_dialogs TEXT NOT NULL DEFAULT '',
  first_message TEXT NOT NULL,
  avatar_id TEXT REFERENCES attachments(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Personas multiples par utilisateur ; un seul « par défaut ».
CREATE TABLE personas (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  avatar_id TEXT REFERENCES attachments(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE rp_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  instructions TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Discussions RP = conversations avec un personnage renseigné.
-- `persona_id` NULL = « utiliser le persona par défaut » (résolu au moment
-- de l'appel au modèle).
ALTER TABLE conversations ADD COLUMN character_id TEXT
  REFERENCES characters(id) ON DELETE CASCADE;
ALTER TABLE conversations ADD COLUMN persona_id TEXT
  REFERENCES personas(id) ON DELETE SET NULL;

CREATE INDEX idx_characters_user ON characters(user_id, updated_at DESC);
CREATE INDEX idx_personas_user ON personas(user_id);
CREATE UNIQUE INDEX idx_personas_default ON personas(user_id) WHERE is_default = 1;
CREATE INDEX idx_conversations_character ON conversations(character_id);
```
- Types partagés (`shared/src/index.ts`) : `CharacterDTO` (avec
  `exampleDialogs`), `PersonaDTO`, corps de création/modification
  (`CreateCharacterBody`, `UpdateCharacterBody`, `CreatePersonaBody`,
  `UpdatePersonaBody`, `UpdateInstructionsBody`).
- Routes (`server/src/rp/characters.ts`, `rp/personas.ts`,
  `rp/instructions.ts`, protégées par la session comme tout `/api/*`) :
  - `GET /api/rp/characters` — liste (les plus récentes d'abord) ;
  - `POST /api/rp/characters` — création (zod : nom ≤ 100, accroche ≤ 200,
    description et premier message non vides, exemples de dialogues
    facultatifs) ;
  - `PATCH /api/rp/characters/:id` et `DELETE /api/rp/characters/:id`
    (ownership ; la suppression emporte les discussions en cascade SQL) ;
  - **personas multiples** : `GET /api/rp/personas` (liste),
    `POST /api/rp/personas`, `PATCH /api/rp/personas/:id` (dont
    `{isDefault: true}` qui retire le défaut des autres — index partiel
    UNIQUE), `DELETE /api/rp/personas/:id` (les discussions concernées
    retombent sur le persona par défaut via `persona_id` NULL). Premier
    persona créé = par défaut. Aucun persona auto-créé : tant qu'il n'y en a
    pas, `{{user}}` vaut le nom d'utilisateur (description vide) ;
  - `GET /api/rp/instructions` — renvoie les instructions enregistrées ou le
    texte par défaut (`DEFAULT_RP_INSTRUCTIONS`, exporté) ;
    `PUT /api/rp/instructions`.
- Avatars : réutilisation de `POST /api/uploads` (attachment non rattaché) et
  de `GET /api/uploads/:id` pour l'affichage. Garde complémentaire :
  `findAvailableAttachments` doit ignorer les attachments déjà référencés
  comme avatar d'un personnage ou d'un persona (impossible de les « voler »
  comme image de message). Suppression personnage/persona : `avatar_id` passe
  à NULL ; le fichier sur disque est supprimé s'il n'est plus référencé.
- Tests (`server/src/rp/*.test.ts`) : CRUD personnages (avec exemples de
  dialogues), ownership (404 pour autrui), validations (champs
  vides/trop longs), CRUD personas multiples + un seul défaut + suppression
  du défaut (repli), instructions par défaut puis modifiées, avatar en cours
  d'utilisation refusé comme image de message, cascade de suppression du
  compte.

## Critères d'acceptation
- Je crée, modifie et supprime mes personnages via l'API ; je ne vois ni ne
  touche jamais ceux des autres.
- Je gère plusieurs personas avec un seul par défaut ; la suppression du
  persona par défaut bascule la responsabilité sur un autre.
- Mes instructions sont récupérables et modifiables ; le texte par défaut est
  présent tant que je n'ai rien enregistré.
- La suppression de mon compte (réglages) emporte personnages, personas et
  instructions (cascade).
- `npm run typecheck` et `npm test` passent.