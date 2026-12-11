import { describe, expect, it } from "vitest";
import {
  deepestLatestLeaf,
  leafAfterDeletion,
  pathToRoot,
  siblingsOf,
  subtreeIds,
  type TreeNode,
} from "./tree.js";

function node(id: string, parent_id: string | null, created_at: number): TreeNode {
  return { id, parent_id, created_at };
}

/**
 * Arbre de référence :
 *
 * r1
 * ├── a1 ── a1a
 * │    └── a1b ── a1b1
 * ├── a2 ── a2a
 * └── a3
 */
const arbre: TreeNode[] = [
  node("r1", null, 1),
  node("a1", "r1", 2),
  node("a2", "r1", 3),
  node("a3", "r1", 8),
  node("a1a", "a1", 4),
  node("a1b", "a1", 5),
  node("a1b1", "a1b", 6),
  node("a2a", "a2", 7),
];

describe("pathToRoot", () => {
  it("remet le chemin de la racine à la feuille dans l'ordre chronologique", () => {
    const chemin = pathToRoot(arbre, "a1b1");
    expect(chemin.map((n) => n.id)).toEqual(["r1", "a1", "a1b", "a1b1"]);
  });

  it("fonctionne pour la racine elle-même", () => {
    expect(pathToRoot(arbre, "r1").map((n) => n.id)).toEqual(["r1"]);
  });

  it("traite un message dont le parent est absent comme une racine", () => {
    const orphelins = [node("x", "inexistant", 1), node("y", null, 2)];
    expect(pathToRoot(orphelins, "x").map((n) => n.id)).toEqual(["x"]);
  });

  it("échoue si la feuille est introuvable", () => {
    expect(() => pathToRoot(arbre, "fantome")).toThrow(/introuvable/);
  });

  it("échoue sur un cycle", () => {
    const cycle = [node("x", "y", 1), node("y", "x", 2)];
    expect(() => pathToRoot(cycle, "x")).toThrow(/cycle/i);
  });
});

describe("siblingsOf", () => {
  it("retourne les frères d'un message, lui inclus, triés par création", () => {
    const freres = siblingsOf(arbre, "a1b");
    expect(freres.map((n) => n.id)).toEqual(["a1a", "a1b"]);
  });

  it("fonctionne pour les enfants de la racine", () => {
    expect(siblingsOf(arbre, "a2").map((n) => n.id)).toEqual(["a1", "a2", "a3"]);
  });

  it("échoue si le message est introuvable", () => {
    expect(() => siblingsOf(arbre, "fantome")).toThrow(/introuvable/);
  });
});

describe("deepestLatestLeaf", () => {
  it("descend vers l'enfant le plus récent jusqu'à une feuille", () => {
    expect(deepestLatestLeaf(arbre, "r1").id).toBe("a3");
  });

  it("traverse plusieurs niveaux", () => {
    expect(deepestLatestLeaf(arbre, "a1").id).toBe("a1b1");
  });

  it("retourne le nœud lui-même s'il n'a pas d'enfant", () => {
    expect(deepestLatestLeaf(arbre, "a1b1").id).toBe("a1b1");
  });

  it("départage à date égale de façon déterministe", () => {
    const aExAequeo = [
      node("r", null, 1),
      node("b", "r", 5),
      node("a", "r", 5),
    ];
    expect(deepestLatestLeaf(aExAequeo, "r").id).toBe("b");
  });
});

describe("subtreeIds", () => {
  it("retourne le sous-arbre complet, racine incluse, en parcours préfixe", () => {
    expect(subtreeIds(arbre, "a1")).toEqual(["a1", "a1a", "a1b", "a1b1"]);
  });

  it("retourne tout l'arbre depuis la racine", () => {
    expect(subtreeIds(arbre, "r1")).toEqual([
      "r1",
      "a1",
      "a1a",
      "a1b",
      "a1b1",
      "a2",
      "a2a",
      "a3",
    ]);
  });

  it("simulation de suppression : retirer a1 laisse un arbre cohérent", () => {
    const restants = arbre.filter((n) => !subtreeIds(arbre, "a1").includes(n.id));
    expect(restants.map((n) => n.id)).toEqual(["r1", "a2", "a3", "a2a"]);
    expect(siblingsOf(restants, "a2").map((n) => n.id)).toEqual(["a2", "a3"]);
    expect(deepestLatestLeaf(restants, "r1").id).toBe("a3");
    expect(pathToRoot(restants, "a2a").map((n) => n.id)).toEqual(["r1", "a2", "a2a"]);
  });

  it("échoue si la racine est introuvable", () => {
    expect(() => subtreeIds(arbre, "fantome")).toThrow(/introuvable/);
  });
});

describe("leafAfterDeletion", () => {
  it("conserve la feuille si elle pointe hors du sous-arbre supprimé", () => {
    expect(leafAfterDeletion(arbre, "a1", "a3")).toBe("a3");
    expect(leafAfterDeletion(arbre, "a1", "a2a")).toBe("a2a");
  });

  it("passe au frère le plus récent puis descend (suppression a1a, feuille a1a)", () => {
    // Frères de a1a : a1a, a1b → le plus récent est a1b, on descend vers a1b1.
    expect(leafAfterDeletion(arbre, "a1a", "a1a")).toBe("a1b1");
  });

  it("passe au frère le plus récent (suppression a2, feuille a2a)", () => {
    expect(leafAfterDeletion(arbre, "a2", "a2a")).toBe("a3");
  });

  it("remonte au parent si le message n'a pas de frère (suppression a1b1)", () => {
    expect(leafAfterDeletion(arbre, "a1b1", "a1b1")).toBe("a1b");
  });

  it("renvoie null si la racine est supprimée", () => {
    expect(leafAfterDeletion(arbre, "r1", "a1b1")).toBeNull();
  });

  it("feuille nulle : descend depuis le frère le plus récent restant", () => {
    // Suppression de a3, feuille inconnue → frères restants a1, a2 → a2a.
    expect(leafAfterDeletion(arbre, "a3", null)).toBe("a2a");
  });

  it("échoue si le message supprimé est introuvable", () => {
    expect(() => leafAfterDeletion(arbre, "fantome", "a3")).toThrow(/introuvable/);
  });
});