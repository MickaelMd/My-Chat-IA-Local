# Phase 02 — Authentification

## À faire
- Routes `/api/auth/register|login|logout|me` (voir AGENTS.md). Username 3–32 caractères, mot de passe 8 minimum.
- Hash `bcryptjs`, session en base, cookie `sid` httpOnly, sameSite=lax, durée 30 jours.
- Hook Fastify qui protège toutes les routes `/api/*` hors `/api/auth/*` et ajoute `request.user`.
- Client : pages connexion / inscription (style DESIGN.md), redirection si non connecté,
  contexte React pour l'utilisateur courant, bouton déconnexion.
- Messages d'erreur clairs en français (identifiants invalides, nom déjà pris…).

## Critères d'acceptation
- Je crée un compte, je me déconnecte, je me reconnecte ; un rechargement garde la session.
- `GET /api/health` reste public ; une route protégée renvoie 401 sans cookie.
- Avec `ALLOW_REGISTER=false`, l'inscription est refusée.
- Le mot de passe n'apparaît en clair nulle part (base, logs, réponses).
