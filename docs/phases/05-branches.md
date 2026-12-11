# Phase 05 — Branches : éditer, régénérer, supprimer

## À faire
- `POST /api/messages/:id/regenerate` (nouveau frère assistant, flux SSE).
- Édition : bouton éditer sur un message user -> la bulle devient un champ texte avec
  « annuler » / « envoyer » ; l'envoi appelle `POST /messages` avec le parent du message édité.
- `PUT /api/conversations/:id/leaf` et compteur `‹ n/total ›` sous les messages qui ont des frères ;
  les flèches changent de branche.
- `DELETE /api/messages/:id` (sous-arbre) avec confirmation dans l'interface indiquant combien de
  messages seront supprimés.
- Bouton copier sur chaque message.

## Critères d'acceptation
- J'édite le 2e message d'une conversation de 6 messages : une branche 2/2 apparaît, la suite
  est régénérée, et je peux revenir à 1/2 et retrouver l'ancienne suite intacte.
- Régénérer 3 fois une réponse donne `‹ 4/4 ›` et je peux naviguer entre les 4.
- Supprimer un message retire son sous-arbre et l'affichage reste cohérent.
- La branche affichée est conservée après rechargement.
- Les tests de `tree.ts` couvrent ces scénarios.
