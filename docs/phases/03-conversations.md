# Phase 03 — Conversations et barre latérale

## À faire
- Routes CRUD des conversations (liste, création, renommage, suppression, lecture avec tous les messages).
- Vérification systématique que la conversation appartient à l'utilisateur (sinon 404).
- Client : layout barre latérale + zone principale, liste façon arborescence `└──` (DESIGN.md),
  nouvelle conversation, renommage en place, suppression avec confirmation dans l'interface (pas de `confirm()`).
- URL par conversation : `/c/:id`.

## Critères d'acceptation
- Je crée, renomme, supprime des conversations ; tout persiste après rechargement.
- Un second utilisateur ne voit pas et ne peut pas ouvrir les conversations du premier.
- La barre latérale devient un tiroir sous 768 px.
