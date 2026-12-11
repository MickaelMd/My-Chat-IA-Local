/**
 * Logique de l'arbre des messages, en fonctions pures — utilisée à la fois par
 * le serveur (contexte envoyé au modèle) et par le client (fil affiché).
 *
 * Un nœud est un message minimal (`id`, `parent_id`, `created_at`). Les messages
 * de même `parent_id` sont des frères (= les branches). Le fil affiché et le
 * contexte envoyé au modèle est le chemin d'une feuille jusqu'à la racine,
 * remis dans l'ordre chronologique.
 */

export interface TreeNode {
  id: string;
  parent_id: string | null;
  created_at: number;
}

function byCreatedAt(a: TreeNode, b: TreeNode): number {
  return a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function indexNodes(nodes: TreeNode[]): Map<string, TreeNode> {
  const index = new Map<string, TreeNode>();
  for (const node of nodes) {
    if (index.has(node.id)) {
      throw new Error(`Identifiant de message dupliqué : ${node.id}`);
    }
    index.set(node.id, node);
  }
  return index;
}

function childrenOf(nodes: TreeNode[]): Map<string | null, TreeNode[]> {
  const children = new Map<string | null, TreeNode[]>();
  for (const node of nodes) {
    const key = node.parent_id;
    const list = children.get(key);
    if (list) list.push(node);
    else children.set(key, [node]);
  }
  for (const list of children.values()) list.sort(byCreatedAt);
  return children;
}

function requireNode(index: Map<string, TreeNode>, id: string): TreeNode {
  const node = index.get(id);
  if (!node) {
    throw new Error(`Message introuvable : ${id}`);
  }
  return node;
}

/**
 * Chemin d'une feuille jusqu'à la racine, **remis dans l'ordre chronologique**
 * (premier message du fil en premier, `leafId` en dernier) : prêt à être envoyé
 * au modèle ou affiché. Un message dont le parent est absent de la liste est
 * traité comme une racine.
 */
export function pathToRoot(nodes: TreeNode[], leafId: string): TreeNode[] {
  const index = indexNodes(nodes);
  const path: TreeNode[] = [];
  const seen = new Set<string>();

  let current: TreeNode | undefined = index.get(leafId);
  if (!current) {
    throw new Error(`Message introuvable : ${leafId}`);
  }

  while (current) {
    if (seen.has(current.id)) {
      throw new Error(`Cycle détecté dans l'arbre autour de ${current.id}`);
    }
    seen.add(current.id);
    path.push(current);
    current = current.parent_id === null ? undefined : index.get(current.parent_id);
  }

  return path.reverse();
}

/**
 * Tous les frères d'un message, **lui inclus**, triés par ordre de création :
 * ce sont les branches alternatives sous le même parent.
 */
export function siblingsOf(nodes: TreeNode[], messageId: string): TreeNode[] {
  const index = indexNodes(nodes);
  const node = requireNode(index, messageId);
  const siblings = nodes.filter((other) => other.parent_id === node.parent_id);
  return siblings.sort(byCreatedAt);
}

/**
 * Descend depuis `fromId` en prenant à chaque niveau l'enfant le plus récent
 * (à égalité de date, l'identifiant le plus grand pour rester déterministe),
 * jusqu'à une feuille. Si `fromId` n'a pas d'enfant, c'est lui la feuille.
 */
export function deepestLatestLeaf(nodes: TreeNode[], fromId: string): TreeNode {
  const index = indexNodes(nodes);
  const children = childrenOf(nodes);
  const seen = new Set<string>();

  let current = requireNode(index, fromId);
  for (;;) {
    if (seen.has(current.id)) {
      throw new Error(`Cycle détecté dans l'arbre autour de ${current.id}`);
    }
    seen.add(current.id);

    const kids = children.get(current.id);
    if (!kids || kids.length === 0) return current;
    current = kids[kids.length - 1];
  }
}

/**
 * Nouvelle feuille après la suppression du sous-arbre enraciné en `deletedId`.
 *
 * Règle (AGENTS.md) : la feuille passe au frère le plus récent de `deletedId`
 * s'il existe (puis descente vers l'enfant le plus récent, comme
 * `deepestLatestLeaf`), sinon au parent (`null` si le message supprimé était
 * la racine de l'arbre). Raffinement : si `currentLeafId` pointe **hors** du
 * sous-arbre supprimé, elle est conservée telle quelle — supprimer une branche
 * latérale ne doit pas changer le fil affiché.
 */
export function leafAfterDeletion(
  nodes: TreeNode[],
  deletedId: string,
  currentLeafId: string | null,
): string | null {
  const index = indexNodes(nodes);
  const deleted = requireNode(index, deletedId);
  const removed = new Set(subtreeIds(nodes, deletedId));

  if (currentLeafId !== null && !removed.has(currentLeafId)) return currentLeafId;

  const restants = nodes.filter((node) => !removed.has(node.id));
  const freres = restants.filter((node) => node.parent_id === deleted.parent_id);
  if (freres.length > 0) {
    freres.sort(byCreatedAt);
    return deepestLatestLeaf(restants, freres[freres.length - 1].id).id;
  }
  return deleted.parent_id;
}

/**
 * Identifiants du sous-arbre enraciné en `rootId`, **`rootId` inclus**
 * (parcours en profondeur, enfants par ordre de création). Sert à la suppression.
 */
export function subtreeIds(nodes: TreeNode[], rootId: string): string[] {
  const index = indexNodes(nodes);
  const children = childrenOf(nodes);
  const root = requireNode(index, rootId);

  const ids: string[] = [];
  const seen = new Set<string>();

  const visit = (node: TreeNode): void => {
    if (seen.has(node.id)) {
      throw new Error(`Cycle détecté dans l'arbre autour de ${node.id}`);
    }
    seen.add(node.id);
    ids.push(node.id);
    for (const child of children.get(node.id) ?? []) visit(child);
  };

  visit(root);
  return ids;
}