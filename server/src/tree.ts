/**
 * Logique de l'arbre des messages : vit dans `@chat-local/shared` pour être
 * partagée avec le client (fil affiché), et est réexportée ici — AGENTS.md
 * demande que cette logique reste accessible depuis `server/src/tree.ts`,
 * avec ses tests (`tree.test.ts`).
 */
export {
  pathToRoot,
  siblingsOf,
  deepestLatestLeaf,
  subtreeIds,
  leafAfterDeletion,
} from "@chat-local/shared";
export type { TreeNode } from "@chat-local/shared";