-- Bans temporaires des comptes (gestion depuis la page administration).
-- `banned_until` = horodatage Unix en millisecondes ; NULL = pas banni. Un ban
-- expiré (horodatage passé) ne bloque plus le compte.

ALTER TABLE users ADD COLUMN banned_until INTEGER;