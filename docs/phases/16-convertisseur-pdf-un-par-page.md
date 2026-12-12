# Phase 16 — Convertisseur images → PDF : outil complet, une image par page

Nouvel outil de la page `/outils` : assembler des images en un PDF, **sans IA
et sans serveur** — aucune image ne quitte le navigateur, aucune route, rien
n'est conservé. Le PDF est généré avec `pdf-lib` côté client.

**Périmètre de cette phase (PHASE A)** : une image par page, les quatre modes
de taille (ajuster, remplir, taille réelle, personnalisée), le déplacement et
le redimensionnement sur l'aperçu, l'ajout/réordonancement/suppression des
pages par glisser-déposer, les réglages du document, le poids estimé et le
téléchargement au clic. Le **multi-images par page avec placement libre
arrivera en phase 17**.

## À faire
- **Dépendance autorisée** : `pdf-lib` côté `client` (génération du PDF),
  `@dnd-kit/core` + `@dnd-kit/sortable` côté `client` (réordonnancement des
  pages et déplacement des images — le drag natif ne suffit pas pour le
  glisser-interne). Le glisser-déposer **de fichiers OS** reste le drag & drop
  natif (calque `déposer/`, comme le convertisseur d'images).
- **Fonction pure de mise en page dans `/shared`** (`shared/src/pdf-layout.ts`,
  exportée par `index.ts`, testée via le workspace serveur comme
  `tree.test.ts`) : `computeImageLayout(image, settings)` renvoie les
  dimensions de page, le rectangle dessiné (pt) et les pixels cibles de
  réencodage. **Elle sert à la fois à la prévisualisation et à la génération
  du PDF** (aperçu = PDF final). Constantes des formats de page en pt
  (A3/A4/A5/Letter/Legal), marges saisies en mm converties en pt.
- **Ajout des images (3 façons)** : collage Ctrl/Cmd+V (plusieurs),
  glisser-déposer de fichiers (calque bordure pointillée accent + label mono
  `déposer/`), bouton/sélecteur de fichiers (`multiple`, `accept="image/*"`).
  Chaque image ajoutée crée **une nouvelle page** (une image par page en
  phase A). Format illisible par le navigateur (ex. HEIC) → message clair sur
  ce fichier, les autres passent. Doublons et limites : réutiliser les motifs
  de `converter/add-files.ts` (bannière de refus dismissible).
- **Pipeline image** (`images.ts` + `encode.ts`) : décodage via
  `createImageBitmap` ; JPEG/PNG intégrés tels quels **sauf** si la
  résolution maximale imposée réduit les pixels ; autres formats lisibles
  (WebP, AVIF, GIF, BMP, SVG…) passés par canvas → JPEG (qualité réglée) ou
  PNG si transparence détectée ; première frame pour les images animées ;
  réencodage aux pixels cibles calculés par `computeImageLayout`.
- **Zone principale** : les pages en feuilles au bon format (fond
  `--panel`/blanc réglable, marges visibles), images dessus ; colonne de
  miniatures pour naviguer (clic = défilement vers la page).
- **Gestes (@dnd-kit)** : réordonner les pages (miniatures ou feuilles),
  déplacer une image d'une page vers une autre (en phase A : l'image cible
  l'échange/remplace), déposer sur le bouton « nouvelle page » pour créer une
  page contenant l'image déposée.
- **Gestes page** : boutons « ajouter une page vide », « supprimer une page »,
  « dupliquer une page ». Supprimer une image la retire de sa page (la page
  vide subsiste).
- **Taille et position par image** : modes « ajuster » (entière, proportions
  gardées), « remplir » (couvre la zone de contenu, rognée par le bord de
  page), « taille réelle » (px → pt à 96 dpi), « personnalisée ». Poignées de
  redimensionnement sur l'aperçu (proportions verrouillées par défaut, case
  pour les déverrouiller — redimensionner hors mode personnalisée bascule en
  mode personnalisée), curseur de taille en pourcentage, boutons d'alignement
  (centré, haut, bas, gauche, droite), déplacement à la souris.
- **Réglages du document** : format de page (A3, A4, A5, Letter, Legal,
  « taille de l'image »), orientation (portrait, paysage, automatique selon
  chaque image), marges (préréglages + saisie), couleur de fond de page,
  nom du fichier PDF modifiable.
- **Alléger le PDF au choix** (comme le panneau qualité du convertisseur
  d'images) : groupe « alléger/ » explicite dans les réglages —
  - **résolution maximale** : 72, 150, 300 dpi ou originale (les images au-delà
    des pixels nécessaires à leur taille affichée sont rééchantillonnées) ;
  - **qualité JPEG** : curseur 1–100 (images réencodées avant intégration) ;
  - **préréglages** en un clic : « impression » (300 dpi, qualité 90),
    « équilibré » (150 dpi, qualité 80), « allégé » (72 dpi, qualité 60) ;
  - le **poids estimé** se recalcule à chaque changement (debounce 500 ms,
    indicateur « calcul… ») : l'utilisateur voit l'effet de chaque curseur
    sur le poids du PDF avant de télécharger.
- **Poids estimé** : génération réelle du PDF en mémoire (`pdf-build.ts`,
  même code que le téléchargement) **debounce 500 ms** aux changements de
  qualité/résolution ; indicateur « calcul… » ; affichage sous forme
  « ~1,2 Mo ». Jamais de téléchargement automatique.
- **Téléchargement : uniquement au clic** — bouton « Télécharger le PDF »
  (actif s'il y a au moins une page avec une image), `<a download>`
  programmatique sur le Blob, nom `<fileName>.pdf`, aucune pop-up.
- **États par image** : sélection d'une image (barre d'outils de l'image :
  modes, alignement, curseur, verrou, supprimer).
- **Intégration** : `client/src/tools/registry.tsx` (`image-to-pdf` →
  composant) + registre serveur `KNOWN_TOOLS` ; activation admin existante ;
  sous 768 px les réglages passent dans un tiroir ; état 100 % en mémoire
  (rechargement = zéro).
- Documentation : `docs/PROGRESS.md` et `README.md` mis à jour en fin de
  phase.

## Critères d'acceptation
- Aucune requête réseau n'est émise par l'outil (sauf `GET /api/tools` du
  socle) : vérification dans l'onglet réseau — aucune image, aucun PDF ne
  transite par le serveur.
- Un PDF téléchargé correspond **exactement** à l'aperçu (mêmes formats de
  page, mêmes rectangles d'images) — la fonction pure shared est le seul
  calcul de mise en page.
- Une image ajoutée par collage, par dépôt ou par sélecteur crée sa page ;
  un fichier illisible (HEIC) affiche un message clair sans bloquer les
  autres.
- Les quatre modes produisent le résultat attendu (ajuster : entière ;
  remplir : couvre et rogne ; réelle : 96 dpi ; personnalisée : saisie) ;
  poignées et curseur redimensionnent (proportions verrouillées par défaut) ;
  les boutons d'alignement placent l'image.
- Pages réordonnables par glisser-déposer ; image déplaçable d'une page à
  l'autre ; dépôt sur « nouvelle page » accepté ; ajouter/supprimer/dupliquer
  une page fonctionne.
- Changer qualité/résolution → poids estimé recalculé (~500 ms, indicateur) ;
  le PDF téléchargé pèse sensiblement moins quand la résolution est réduite ;
  les préréglages « impression / équilibré / allégé » appliquent d'un clic
  résolution + qualité.
- « Télécharger le PDF » désactivé sans image, actif sinon ; **rien ne se
  télécharge sans clic**.
- `shared` : tests vitest de `computeImageLayout` (formats, orientation auto,
  marges, quatre modes, pixels cibles) passent avec `npm test`.
- `npm run typecheck` et `npm test` passent ; tous les fichiers < 250 lignes.