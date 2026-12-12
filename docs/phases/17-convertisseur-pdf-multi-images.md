# Phase 17 — Convertisseur images → PDF : multi-images par page, placement libre

Phase B : plusieurs images sur une même page avec placement libre. La phase A
(une image par page) est acquise ; cette phase l'étend sans changer le modèle
de données (les pages portent déjà une **liste** d'images placées).

## À faire
- **Multi-images par page** :
  - déposer plusieurs images sur une page (glisser-déposer de fichiers avec
    `Ctrl`/Maj maintenu sur une page existante, ou dépôt multiple sur une
    feuille) les ajoute **toutes à cette page**, empilées ;
  - l'ajout par collage/sélecteur continue de créer une page par image
    (comportement phase A conservé) ;
  - chaque image reste indépendante : sélection, modes de taille, poignées,
    curseur, alignement, suppression — comme en phase A.
- **Placement libre (z-order)** :
  - les images d'une page s'empilent dans l'ordre d'ajout ; boutons
    « premier plan / arrière-plan » (ou clic droit → monter/descendre) pour
    changer l'ordre de superposition ;
  - le PDF dessine les images dans cet ordre (pdf-lib : ordre de
    `drawImage`) ; l'aperçu utilise le même ordre (empilement CSS) — la
    fonction pure shared reste la seule source des rectangles ;
  - déplacement libre à la souris (poignées + déplacement), avec ou sans
    verrou de proportions, par-dessus d'autres images.
- **@dnd-kit** : étendre le déplacement inter-pages à des **copies/déplacements
  multiples** si l'utilisateur dépose une sélection (au minimum : une image à
  la fois, avec possibilité de la déposer sur n'importe quelle page, y compris
  par-dessus une autre image).
- **Réglages par page** (facultatifs si le temps le permet, sinon notés en
  « reste ») : fond et marges surclassables par page ; sinon les réglages
  restent globaux au document.
- **Poids estimé et téléchargement** inchangés (même pipeline `pdf-build.ts`,
  debounce 500 ms, téléchargement uniquement au clic).
- Documentation : `docs/PROGRESS.md` et `README.md` mis à jour.

## Critères d'acceptation
- Plusieurs images sur une page : toutes visibles, superposées dans l'ordre
  prévu ; les boutons premier/arrière-plan inversent l'ordre **et** le PDF
  téléchargé suit le même ordre.
- Déposer une image sur une page existante l'y ajoute sans toucher aux
  autres ; la supprimer la retire de la page sans affecter les autres pages.
- L'aperçu et le PDF restent identiques (même fonction pure) avec des pages
  multi-images.
- Le poids estimé se recalcule correctement (débounce, indicateur) et le
  téléchargement reste strictement au clic.
- `npm run typecheck` et `npm test` passent (tests shared inchangés ou
  étendus si la fonction pure évolue) ; fichiers < 250 lignes.