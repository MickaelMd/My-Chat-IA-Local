# Phase 10 — Role play : interface (sélecteur, galerie, personnages, réglages)

Interface de la phase 09 ; la discussion RP elle-même arrive en phase 11.

## À faire
- **Sélecteur en haut de la barre latérale** : deux onglets mono
  `chat/` et `roleplay/` au-dessus du label « conversations/ », pilotés par
  la route (`/` = chat, `/roleplay…` = role play). L'onglet actif en
  `--text`, l'autre en `--muted`, soulignement 1 px `--accent` sous l'actif
  (style DESIGN.md, aucun pillule).
- **Route `/roleplay` — galerie** : grille responsive (1→2→3 colonnes) de
  cartes `--panel` bord `--border` : avatar (rond 56 px, sinon initiale du
  nom en mono), nom, phrase d'accroche en mono `--muted`. Clic = page du
  personnage. État vide façon DESIGN.md (`chat-local/` → `roleplay/` :
  « └── aucun personnage pour l'instant » + bouton principal). Bouton
  « nouveau personnage ».
- **Éditeur de personnage** : modal (pas de page dédiée) avec les champs nom,
  phrase d'accroche, description/personnalité (zone texte libre), **exemples
  de dialogues** (zone texte libre, facultative — aide le style du RP),
  premier message, avatar (upload via `POST /api/uploads`, aperçu rond,
  bouton retirer). Création et modification (même modal), bouton supprimer
  avec confirmation dans l'interface (aucun `confirm()` natif, comme les
  conversations).
- **Page personnage `/roleplay/personnages/:id`** : en-tête (avatar, nom,
  accroche, description repliable, exemples de dialogues repliables), bouton
  « nouvelle discussion » (appelle `POST /api/rp/characters/:id/discussions`
  puis navigue vers la discussion), **historique de ses discussions** en
  arborescence `└──` (titre mono `--muted`, actif en `--text`), bouton retour
  galerie.
- **Barre latérale en mode role play** : liste des personnages (mêmes
  `ConversationItem`-like `└──`, clic = page personnage) + bouton « nouveau
  personnage » ; le sélecteur reste visible.
- **Page « paramètres RP » `/roleplay/reglages`** (page dédiée, comme
  `/parametres` mais propre au RP) :
  - carte « personas/ » : **liste de mes personas** (ligne `└──` : avatar,
    nom, description courte, badge `défaut/`), bouton « nouveau persona »,
    édition inline ou modal (nom, description, avatar), choix du persona par
    défaut (radio/bouton « définir par défaut »), suppression avec
    confirmation (le persona par défaut supprimé bascule sur un autre ou
    n'en laisse aucun → repli sur le nom d'utilisateur) ;
  - carte « instructions/ » : zone texte, texte par défaut pré-rempli,
    bouton « rétablir le texte par défaut », aide rappelant les variables
    `{{char}}` et `{{user}}`.
  Accès depuis la galerie (bouton icône réglages) et la barre latérale RP.
- `api.ts` : helpers pour toutes les routes RP ; routes gérées dans `App.tsx`
  comme `/parametres` (pages sans la barre de chat, mais avec la barre
  latérale RP).

## Critères d'acceptation
- Le sélecteur bascule entre `chat/` et `roleplay/` et l'état est visible
  dans la barre latérale comme dans la zone principale.
- Je crée un personnage avec avatar, accroche et exemples de dialogues, il
  apparaît dans la galerie ; je le modifie, je le supprime (avec
  confirmation).
- Sur la page du personnage, je vois l'historique de toutes ses discussions
  et je peux en démarrer une nouvelle.
- Je gère plusieurs personas (création, modification, suppression, choix du
  défaut) et mes instructions RP ; le texte d'instructions par défaut est là
  au premier passage et rétabissable.
- Aucun débordement à 375 px, `aria-label` + infobulles sur tous les boutons
  icônes, thème sombre et style DESIGN.md respectés.
- `npm run typecheck` et `npm test` passent (tests client existants + le
  possible).