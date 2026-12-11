-- Dernière activité du compte : horodatage Unix (ms) noté automatiquement par
-- le hook d'authentification (au plus une fois par minute). `NULL` = jamais vu.

ALTER TABLE users ADD COLUMN last_seen_at INTEGER;
