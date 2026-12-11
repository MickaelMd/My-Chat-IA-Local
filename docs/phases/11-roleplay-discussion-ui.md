# Phase 11 — Role play : interface de discussion

Affichage des discussions RP. Le chat existant ne doit régresser d'aucune
manière : les ajouts sont conditionnels (`character` présent ou non).

## À faire
- **Route `/c/:id` partagée** : `ChatPage` lit `character` dans le détail de
  la conversation (`ConversationDetailDTO`) ; si présent, la page passe en
  mode RP (même `useChat`, mêmes endpoints).
- **Barre latérale adaptée** : en mode RP, le sélecteur reste sur `roleplay/`
  et la liste affiche les discussions du personnage courant (fil d'ariane
  `└── personnages/ … └── discussions/`), avec retour vers la page du
  personnage.
- **Avatars à côté des bulles** (`MessageBubble`) : bulle assistant = avatar
  du personnage, bulle utilisateur = avatar du persona (sinon initiale).
  Ronds 32 px alignés avec le haut de la bulle, masqués en mode chat
  (comportement actuel inchangé).
- ***Actions en italique*** : dans les bulles RP, le rendu `*action*`
  (markdown existant) est stylé en `--muted` (classe ciblée sur `em` dans
  les bulles RP uniquement) ; le chat normal garde le rendu actuel.
- **En-tête RP** : nom du personnage + accroche discrets au-dessus du fil
  (mono `--muted`), façon titre de la zone principale.
- **Sélecteur de persona** : dans l'en-tête RP (ou la barre latérale RP), un
  petit menu mono `persona/` listant mes personas + « par défaut » ; le choix
  appelle `PATCH /api/conversations/:id` avec `personaId` et met à jour
  l'avatar utilisateur affiché. Un seul choix par discussion.
- **Jauge de contexte** : déjà fonctionnelle (phase 09) — vérifier qu'elle
  suit les discussions RP (changement de branche, fin de génération).
- **Premier message** : affiché comme une réponse assistant (bulle gauche,
  avatar du personnage), non éditable/supprimable par l'utilisateur ? —
  décision : éditable/supprimable comme n'importe quel message (la cascade
  gère le reste) ; si le premier message est supprimé, la règle existante
  « un message utilisateur ne reste jamais sans réponse » s'applique, sinon
  la discussion repart de la racine.
- Tests : rendu conditionnel des avatars/italiques (si testable en client),
  non-régression du chat (tests existants), navigation sélecteur.

## Critères d'acceptation
- J'ouvre une discussion RP : le premier message du personnage m'accueille,
  son avatar est à gauche de sa bulle, le mien (persona) à droite des mes
  messages.
- Je peux changer le persona de la discussion depuis le sélecteur `persona/`
  et l'avatar/bulles suivent.
- Les *actions en italique* s'affichent dans une couleur discrète.
- Streaming, stop, éditer, supprimer, régénérer et branches ‹ n/total ›
  fonctionnent à l'identique qu'en chat ou en RP.
- Le mode chat est inchangé (bulles, liste, recherche, jauge).
- `npm run typecheck` et `npm test` passent ; passe visuelle 375 px.