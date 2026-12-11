# Phase 04 — Chat avec streaming

## À faire
- `server/src/llm.ts` : appel streaming à `{LLM_BASE_URL}/chat/completions`, lecture du flux SSE amont,
  extraction de `content` et `reasoning_content`, annulation via AbortController.
- `POST /api/conversations/:id/messages` : crée le message user (enfant de `parentId`), le message
  assistant `streaming`, relaie les événements SSE définis dans AGENTS.md, enregistre le résultat,
  met à jour `current_leaf_id` et `updated_at`.
- Stop : fermeture du flux côté client -> réponse partielle enregistrée en `stopped`.
- Erreur du modèle (serveur éteint, etc.) -> `status='error'` et message lisible dans l'interface.
- Client : fil affiché = chemin depuis `current_leaf_id` (utilise la même logique que `tree.ts`,
  via `/shared`), barre de saisie de DESIGN.md, bouton envoyer/stop, rendu markdown + blocs de code
  avec bouton copier, bloc `réflexion/` repliable, défilement automatique.
- Titre automatique : après la première réponse, demande au modèle un titre de 6 mots maximum
  (appel non streamé, `max_tokens` 30) et mets-le à jour s'il n'a pas été renommé.

## Hors périmètre
Branches, édition, régénération, images.

## Critères d'acceptation
- Je discute sur plusieurs tours, la réponse s'affiche token par token.
- Stop interrompt la génération et garde le texte déjà reçu.
- Le modèle se souvient du contexte des messages précédents.
- Modèle éteint : message d'erreur, pas de crash du serveur.
