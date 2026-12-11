-- Role play (phase 08) : personnages, personas, instructions globales.
-- Une discussion RP est une conversation avec `character_id` renseigné :
-- l'arbre de messages existant est réutilisé tel quel (seule la colonne
-- `character_id` est ajoutée à `conversations`, plus `persona_id` pour le
-- persona choisi par discussion).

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

-- Personas multiples par utilisateur ; un seul « par défaut »
-- (garanti par l'index partiel UNIQUE plus bas).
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