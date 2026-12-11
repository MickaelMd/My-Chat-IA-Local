# Phase 09 — Role play : discussions (serveur)

Les discussions RP réutilisent **l'arbre de messages existant** : une
discussion est une conversation avec `character_id` renseigné. Tous les
endpoints de messages (envoi, régénération, réponse, changement de branche,
suppression) sont réutilisés tels quels ; le serveur détecte
`character_id` et adapte le contexte envoyé au modèle.

## À faire
- `POST /api/rp/characters/:id/discussions` — crée la conversation
  (`character_id` renseigné, `persona_id` NULL par défaut = « persona par
  défaut »), insère le **premier message du personnage** en message assistant
  racine (`status: "complete"`, `{{char}}`/`{{user}}` déjà remplacés) et le
  place comme `current_leaf_id` ; renvoie le détail de la discussion.
- `PATCH /api/conversations/:id` accepte désormais `personaId` (en plus de
  `title`) pour changer le persona d'une discussion RP (400 si la conversation
  n'est pas RP). `persona_id` NULL = persona par défaut résolu à chaque appel.
- `GET /api/rp/characters/:id/discussions` — **historique des conversations
  par personnage** : liste (id, titre, `updated_at`), les plus récentes
  d'abord.
- `GET /api/conversations` exclut désormais les discussions RP
  (`character_id IS NOT NULL`) ; la recherche `?q=` du chat aussi (le mode RP
  n'a pas de recherche pour l'instant).
- Contexte RP (`server/src/rp/context.ts`) : un seul message système
  assemblé ainsi :
  1. les **instructions globales** (`rp_settings`, texte par défaut sinon)
     avec `{{char}}` → nom du personnage et `{{user}}` → nom du persona ;
  2. un bloc « Personnage : <nom> » suivi de sa description/personnalité ;
  3. les **exemples de dialogues** du personnage s'ils sont renseignés ;
  4. un bloc « Utilisateur : <nom du persona> » suivi de sa description.

  **Résolution du persona** : `conversations.persona_id` → sinon le persona
  par défaut de l'utilisateur → sinon le nom d'utilisateur (description
  vide). `{{char}}`/`{{user}}` sont aussi remplacés dans les exemples de
  dialogues et le premier message. `buildContext`
  (`conversations/stream.ts`) l'utilise quand la conversation a un
  personnage ; le `SYSTEM_PROMPT` global ne s'y applique pas. La troncature
  (100 000 tokens) et la **jauge de contexte** s'appliquent tels quels à ce
  contexte.
- `ConversationDetailDTO` gagne `character: CharacterDTO | null` et
  `persona: PersonaDTO | null` (résolu comme ci-dessus — le client aura le
  nom et l'avatar pour les bulles et le sélecteur) ; `toConversationDTO`
  reste inchangé (liste légère).
- Tests (`server/src/rp/discussions.test.ts` + ajustements) : création avec
  premier message racine ; contexte envoyé au modèle = instructions +
  description + exemples + persona avec substitutions vérifiées (via le faux
  modèle qui inspecte le corps de la requête) ; substitution dans le premier
  message ; résolution du persona (discussions → défaut → nom d'utilisateur) ;
  changement de persona via PATCH ; liste du chat sans les discussions RP et
  inversement ; historique par personnage ; ownership (404) ; suppression
  d'un personnage = suppression de ses discussions (cascade messages +
  fichiers d'images) ; suppression du persona par défaut = repli ; jauge de
  contexte cohérente sur une discussion RP.

## Critères d'acceptation
- Créer une discussion démarre avec le premier message du personnage, affiché
  comme une réponse assistant.
- Le modèle reçoit bien instructions + personnalité + exemples de dialogues +
  persona (test), et respecte la troncature comme en mode chat.
- Changer le persona d'une discussion change ce que le modèle sait de moi
  (test sur le corps envoyé).
- Les discussions RP n'apparaissent jamais dans la liste du chat, et mes
  discussions RP n'apparaissent pas chez les autres.
- Toutes les fonctions du chat marchent sur une discussion RP via les
  endpoints existants (streaming, stop, éditer, supprimer, régénérer,
  branches ‹ n/total ›).
- `npm run typecheck` et `npm test` passent.