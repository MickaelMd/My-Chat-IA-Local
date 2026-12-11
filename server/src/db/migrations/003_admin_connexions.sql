-- Phase 12 — compte admin et profils de connexion (additive).
-- `is_admin` est synchronisé au démarrage avec ADMIN_USERNAMES (la variable
-- absente ou vide laisse la colonne telle quelle).

ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;

-- Profils de connexion gérés par l'admin (type d'API, URL, clé facultative).
-- `api_key` n'est jamais renvoyée au client (seul `hasApiKey` est exposé)
-- ni loguée.
CREATE TABLE connection_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  api_type TEXT NOT NULL CHECK (api_type IN ('llamacpp', 'ollama')),
  base_url TEXT NOT NULL,
  api_key TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Sélection globale : une seule ligne (id = 1), relue à CHAQUE appel au
-- modèle (aucun cache : le changement de l'admin s'applique immédiatement,
-- partout, y compris aux conversations existantes). `profile_id` NULL = repli
-- sur LLM_BASE_URL / LLM_MODEL du .env ; la suppression du profil actif fait
-- retomber la sélection sur le .env via ON DELETE SET NULL.
CREATE TABLE llm_selection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  profile_id TEXT REFERENCES connection_profiles(id) ON DELETE SET NULL,
  model TEXT,
  updated_at INTEGER NOT NULL
);