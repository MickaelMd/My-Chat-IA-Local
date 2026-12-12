-- État d'activation des outils pratiques (page `/outils`, section admin
-- « outils/ »). Une ligne par outil **activé** par l'admin (upsert) ; un outil
-- absent de cette table est désactivé, donc invisible pour tous les comptes.
CREATE TABLE tool_states (
  tool_id    TEXT PRIMARY KEY NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  updated_at INTEGER NOT NULL
);