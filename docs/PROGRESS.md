# PROGRESS.md

Projet : **phases 01 → 17 terminées** — chat, role play,
administration, page **outils/** avec son socle d'activation admin, le
**convertisseur d'image complet** (serveur phase 13, client phase 14, ZIP
navigateur + registre phase 15), le **convertisseur images → PDF** (phase 16 :
100 % navigateur, aucune route serveur) étendu en **phase 17** (multi-images
par page, superposition), enrichi depuis (orientation par page, **rotation
libre des images à la souris**), plus la page paramètres, la recherche
dans les conversations, la jauge de contexte (post-phase 07), les correctifs
post-phase 11 (persona affiché « par défaut », édition en place des messages
de l'assistant **réservée au role play**, envoi « continue » à vide en RP,
*actions* de l'utilisateur rendues en italique gris en RP), le favicon et le
glisser-déposer d'images dans toute la fenêtre (post-phase 06) — restent les
vérifications humaines listées dans « Reste ».

## Fait — convertisseur PDF : rotation libre des images à la souris

En plus des boutons ±90°, chaque image se tourne **à la souris à n'importe
quel angle** : quatre poignées de rotation (cercles) juste hors des coins de
la sélection ; en glissant, l'angle se calcule au `atan2` depuis le centre de
l'image, avec **aimantation au quart de tour le plus proche à ±4°**. Le
modèle passe d'angles fixes (0/90/180/270°) à un **angle libre en degrés** :
`normalizeRotation` ramène dans [0, 360), `rotateImageBy(45°, 90°) = 135°`
conserve l'offset.

- **Fonctions pures shared** : nouvelle `rotatedBounds` (boîte englobante
  tournée ; quart de tour exact, sans bruit flottant) ; `computeImageLayout`
  redessine le rectangle aux dimensions **non tournées** (la rotation pivot
  autour du centre, elle ne les modifie pas), « ajuster »/« remplir »
  échellent sur la boîte tournée (l'image tournée entière tient dans la zone,
  quel que soit l'angle), pixels cibles = boîte tournée à la densité affichée
  (jamais au-delà des pixels sources) ; `rotatedNativeSize` (format « taille
  de l'image », orientation « auto ») délègue à `rotatedBounds`.
- **Client** : la feuille (`ImageLayer`) fait tourner **tout le bloc** (corps
  + poignées de redimensionnement + poignées de rotation) via
  `transform: rotate(θ)` ; les deltas de redimensionnement sont projetés dans
  les axes de l'image tournée (sinon le coin glisse) ; miniatures
  (`Thumbnails`) et aperçu de glisser (`DragPreview`) alignés sur la même
  technique ; pourcentage de « taille réelle » sur les dimensions natives
  **non tournées**, angle courant affiché arrondi ; au survol des poignées de
  rotation, le curseur « main » laisse place à un **curseur de rotation façon
  Photoshop** (flèche courbe en cercle, data-URI SVG dans `cursors.ts`, repli
  « grab » si non supporté).
- **PDF** : `encodeViaCanvas` réencode aux pixels cibles de la boîte
  englobante tournée (l'image non tournée y est dessinée, tournée autour du
  centre) ; `pdf-build.ts` intègre cette image **centrée sur le rectangle
  dessiné** ; intégration directe (octets d'origine) uniquement à rotation
  nulle ; la clé de cache d'intégration inclut l'angle.
- **Tests** : bloc « rotation d'image (angle libre) » réécrit et étendu
  (`normalizeRotation`, angle libre + quarts de tour, boîte 45° carrée,
  ajuster avec boîte tournée dans la zone, pixels carrés à 45°, 300 dpi) ;
  **249 tests au total**.
- Vérifié dans le navigateur : glisser d'une poignée → image à 45° (rendu,
  poignées et angle affiché) ; PDF téléchargé = image embarquée **990×990 px**
  (boîte englobante à la densité affichée), dessinée **centrée** sur 538,6 pt
  de côté (plein largeur de la zone de contenu A4). `npm run typecheck` ✓,
  `npm test` **249/249** ✓, `npm run build -w client` ✓.

## Fait — convertisseur PDF : rotation des images (quarts de tour)

Chaque image peut être **tournée par quarts de tour** (0°/90°/180°/270°) :
boutons « tourner/ » sens horaire et antihoraire dans la barre d'outils de
l'image, angle courant affiché. La rotation vit dans le placement
(`ImagePlacement.rotation`) — par image, comme les autres réglages.

- **Fonctions pures shared** : `computeImageLayout` et `resolvePdfPageSize`
  prennent la rotation en compte — à 90°/270° les dimensions natives sont
  permutées (`rotatedNativeSize`), le rectangle dessiné est celui de l'image
  **tournée**, les pixels cibles de rééchantillonnage sont ceux de l'image
  tournée ; le format « taille de l'image » et l'orientation « auto » suivent
  les dimensions tournées. Nouvelle fonction pure `rotateImageBy` (cycle
  horaire/antihoraire). Le fichier `pdf-layout.ts` (> 250 lignes) est découpé
  en `pdf-page.ts` (pages/réglages) + `pdf-layout.ts` (placement des images).
- **Aperçu** : rotation CSS dans les trois rendus (feuille `ImageLayer`,
  `DragOverlay` `DragPreview`, miniatures `Thumbnails`) — boîte non tournée
  aux dimensions permutées, centrée sur le rectangle dessiné ; le pourcentage
  de « taille réelle » porte sur les dimensions effectives après rotation.
- **PDF** : la rotation est **intégrée aux pixels** via le canvas
  (`encodeViaCanvas` tourne le canvas autour de son centre) — voie d'encodage
  unique, l'aperçu correspond donc toujours au PDF final ; l'intégration
  directe (octets d'origine) n'est plus utilisée qu'à rotation nulle ; la clé
  de cache d'intégration inclut la rotation.
- **Tests** : 10 nouveaux tests rotation (`pdf-layout.test.ts` : cycles,
  permutation des dimensions, ajuster/taille réelle/personnalisée, pixels
  cibles 300 dpi, formats « taille de l'image » et orientation « auto ») ;
  **244 tests au total**.
- **Correctif de test connexe** : le test de confidentialité du convertisseur
  d'image (`errors.test.ts`) comparait tout `os.tmpdir()` et échouait de
  façon intermittente quand une autre suite parallèle supprimait son dossier
  `chat-local-test-*` entre les deux relevés — ces dossiers (appartenant aux
  autres suites) sont désormais exclus de la comparaison.
- Vérifié : `npm run typecheck` ✓, `npm test` **244/244** ✓,
  `npm run build -w client` ✓.

## Fait — convertisseur PDF : orientation par page

Chaque page porte son propre réglage d'orientation, **en plus du réglage
global** : le bouton d'orientation (en-tête de feuille) cycle
`réglage global → portrait → paysage → global`. L'icône suit l'orientation
effective (rectangle vertical/horizontal) et s'accentue quand la page surcharge
le global ; l'infobulle précise l'état courant et la prochaine étape.
Modèle : `PdfPage.orientation` (`null` = suit le global) ; la fonction pure
`settingsForPage` (`document-actions.ts`) applique la surcharge et sert à la
fois à la feuille, aux miniatures, à la barre d'outils image, à l'aperçu de
glisser et à la génération PDF (`pdf-build.ts`) — l'aperçu correspond toujours
au PDF final. Dupliquer une page copie son orientation. Refactor au passage :
zone « à vide » extraite dans `EmptyDropZone.tsx` (fichiers < 250 lignes).
**Changer l'orientation globale réinitialise les surcharges par page**
(`resetPageOrientations`) : toutes les pages suivent le nouveau réglage et les
boutons d'orientation reviennent en repos (plus de bouton « bleu activé »
orphelin).

## Fait — convertisseur PDF : miniatures alignées sur les pages (correctif)

Les deux colonnes (miniatures « pages/ » et feuilles « page/ ») dérivaient
verticalement au fil des pages (hauteurs de blocs différentes). Chaque
miniature est désormais posée **dans la ligne de sa page** (colonne gauche
fixe de 80 px + feuille) : l'alignement est garanti par construction.
`Thumbnails.tsx` devient `PageThumbnail` (composant par page) ; le tri par
glisser-déposer des miniatures et la navigation au clic sont conservés
(`SortableContext` englobe les lignes). `PageSheet` porte `maxWidth` sur sa
racine ; la feuille est **collée à gauche, juste après sa miniature**
(`mx-auto`/`flex-1` retirés — ils la centraient loin de la miniature) et
réduite à **480 px** de large (demande utilisateur : « un peu trop grosse »).
La miniature est centrée **verticalement sur sa feuille** (`items-center` :
auparavant elle s'alignait sur l'en-tête « page/ », au-dessus de la feuille).

## Fait — phase 17 : convertisseur images → PDF, multi-images par page

La phase A (une image par page) étant acquise, la liste `PdfPage.imageIds`
est exploitée **sans changement de modèle de données** :

- **Multi-images par page** : déposer des fichiers **sur une feuille** les
  empile tous sur cette page (un seul fichier ou un lot) ; déposer ailleurs
  (en-tête, réglages, fond de section) ou utiliser le collage / le sélecteur
  conserve le comportement phase A « une page par image ». Chaque image
  reste indépendante : sélection, modes de taille, poignées, alignement,
  suppression. Survol d'une feuille : bordure accentuée + indication
  « déposer sur la page/ » ; le calque `déposer/` global ne s'affiche plus
  au-dessus d'une feuille (devenu `pointer-events-none`, purement
  informatif) et son texte précise la règle (empiler sur une page, une page
  par image ailleurs).
- **Superposition (z-order)** : boutons « arrière-plan / premier plan » de
  la barre d'outils de l'image (`withImageZOrder`, fonction pure). L'ordre
  de `imageIds` fait foi **à la fois** pour l'aperçu (empilement CSS), les
  miniatures et le PDF (ordre de `drawImage`) — l'aperçu correspond toujours
  au PDF final.
- **Refactor** : décodage des fichiers extrait dans `images.ts`
  (`decodeFiles`, réutilisé par `addFiles` et `addFilesToPage`) ;
  `imagesOfPage` vit dans `document-actions.ts`. Toutes les transformations
  restent des fonctions pures ; tous les fichiers < 250 lignes.
- **Reste (facultatif, spec phase 17)** : réglages par page (fond, marges
  surclassables par page) — l'orientation est devenue par page (section
  suivante) ; le fond et les marges restent globaux au document.
- Vérifié : `npm run typecheck` et `npm test` passent (234 tests ; la
  fonction pure shared n'évolue pas).

## Fait — page `/outils/` : liste + page par outil (demande utilisateur)

La page `/outils` n'affiche plus **tous les outils à la suite** : elle devient
une **liste** (une carte par outil activé : label, description, mention
« bientôt disponible » si pas de composant client), et chaque outil a sa
**page dédiée** :

- Routage : `/outils` = liste (`ToolListView.tsx`), `/outils/<id>` = page de
  l'outil (`ToolDetailView.tsx`), dans `client/src/pages/tools/`. Le helper
  `toolIdFromPath` est ajouté à `router.ts`. La coque (barre latérale, tiroir
  mobile) et le chargement des outils activés (`GET /api/tools`) restent dans
  `ToolsPage.tsx`, qui aiguille selon le chemin.
- Page dédiée : lien de retour `← outils/`, puis le composant de l'outil —
  **sans titre dupliqué** (chaque outil affiche le sien dans son en-tête).
  Un outil **désactivé ou inconnu** donne « outil introuvable » (cohérent
  avec « comme s'il n'existait pas »).
- Barre latérale : chaque entrée **navigue** vers `/outils/<id>` (au lieu de
  défiler vers une ancre) et l'outil affiché est **surligné** (nouvelle prop
  `activeToolId`).
- Vérifié : `npm run typecheck` et `npm test` passent (234 tests).

## Fait — phase 16 : convertisseur images → PDF (PHASE A)

Nouvel outil `image-to-pdf` : assembler des images en PDF, **entièrement
local** — aucune route serveur, aucune image envoyée, rien de conservé.
Interface dans `client/src/tools/pdf-converter/` (17 fichiers, tous < 250
lignes), mise en page dans `shared/src/pdf-layout.ts`.

- **Fonction pure unique de mise en page** (`shared/src/pdf-layout.ts`,
  exportée par `index.ts`) : `computeImageLayout(image, settings)` renvoie la
  page (formats A3/A4/A5/Letter/Legal/« taille de l'image », orientation
  portrait/paysage/auto), le rectangle dessiné en **points PDF** (marges en mm
  converties) et les **pixels cibles** de rééchantillonnage. Testée par le
  workspace serveur (`server/src/pdf-layout.test.ts`, 18 tests, précédent
  établi `tree.test.ts`). **Elle sert à la fois à la prévisualisation et à la
  génération du PDF** : l'aperçu correspond au PDF final. « Taille réelle » =
  pixels → points à 96 dpi (convention navigateur).
- **Génération `pdf-lib`** (`pdf-build.ts`) : même code pour le poids estimé
  et le téléchargement ; fond de page dessiné, images intégrées telles quelles
  (JPEG/PNG à la résolution d'origine) ou **réencodées via canvas** aux pixels
  cibles (JPEG à la qualité réglée, PNG si transparence détectée) ; cache
  d'intégration par image + pixels cibles.
- **Ajout des images (3 façons)** : collage Ctrl/Cmd+V, glisser-déposer de
  fichiers (calque `déposer/` identique au convertisseur), sélecteur
  (`multiple`, `accept="image/*"`). Limites et validations réutilisées
  (`converter/add-files.ts` : 50 fichiers, 25 Mo) ; **format illisible par le
  navigateur (HEIC…) → message clair par fichier**, les autres passent. Chaque
  image crée sa page. Décodage `createImageBitmap` (`images.ts`).
- **Pages** : feuilles au bon format (ratio CSS, fond réglable) avec images
  positionnées d'après la fonction pure ; colonne de **miniatures**
  (`Thumbnails.tsx`, réordonnables par glisser-déposer, clic = défilement vers
  la feuille) ; boutons ajouter une page vide / supprimer / dupliquer par
  page ; « Nouvelle page » est aussi **cible de dépôt** d'une image.
- **Placement des images** : quatre modes (ajuster, remplir, taille réelle,
  personnalisée), **déplacement à la souris avec suivi en direct** (dnd-kit +
  `DragOverlay` : l'image suit le curseur ; même page → décalage
  en points via l'échelle mesurée de la feuille, autre page → déplacement),
  **redimensionnement par quatre poignées** (proportions verrouillées par
  défaut, case pour les déverrouiller ; redimensionner hors mode «
  personnalisée » bascule en mode personnalisée, coin opposé fixe), curseur de
  taille en pourcentage, boutons d'alignement (centré, haut, bas, gauche,
  droite). Poignées = frères du corps draggable (leur `pointerdown` ne
  déclenche jamais un glisser dnd-kit). *Correctif post-phase 16* : le
  `pointerdown` de l'image écrasait l'activateur dnd-kit (impossible de
  déplacer une image) — suppression de l'écrasement, sélection au clic,
  désélection au clic sur le fond de la page uniquement, et `DragOverlay`
  (`DragPreview.tsx`) pour le suivi en direct du curseur.
- **Réglages du document** (`SettingsPanel.tsx`) : format, orientation, marges
  (préréglages + saisie mm), couleur de fond, nom du fichier ; groupe
  **« alléger le pdf/ »** comme le panneau qualité de l'outil d'image :
  résolution maximale (72/150/300 dpi ou originale), qualité JPEG (1–100),
  préréglages « impression » (300/90), « équilibré » (150/80), « allégé »
  (72/60). Sous 1024 px, les réglages passent dans un **tiroir**
  (`SettingsDrawer.tsx`). Le panneau est placé **à gauche** (colonne 280 px,
  comme le convertisseur d'image) et l'aperçu des pages est **plus large**
  (feuille jusqu'à 760 px ; elle remplit la colonne disponible).
- **Poids estimé** (`estimate.ts`) : génération **réelle** du PDF en mémoire,
  debounce **500 ms** aux changements de qualité/résolution/mise en page,
  indicateur « calcul… », affichage « ≈ 1,2 Mo ». Aucun téléchargement
  automatique.
- **Téléchargement uniquement au clic** : « Télécharger le PDF » (actif s'il y
  a au moins une image), `<a download>` programmatique (`downloadBlob`
  réutilisé), nom `pdfFileName(fileName)` (extension normalisée, testée).
- **État 100 % en mémoire** : pages, images (URLs de prévisualisation
  révoquées au retrait), réglages — un rechargement repart de zéro.
  Transformations du document en **fonctions pures** (`document-actions.ts`).
- **Intégration** : registre serveur `KNOWN_TOOLS` (id `image-to-pdf`,
  désactivé par défaut — activation admin classique) et registre client
  (`client/src/tools/registry.tsx`). **Aucune route `/api/tools/image-to-pdf/*`**.
- **Dépendances ajoutées côté client uniquement** (autorisées) : `pdf-lib`,
  `@dnd-kit/core`, `@dnd-kit/sortable` (`@dnd-kit/utilities` volontairement
  non utilisé — transformation CSS écrite à la main).
- Documentation : `AGENTS.md` mis à jour en amont (section « Convertisseur
  images → PDF — règle *aucun serveur, jamais* »), phases 16/17 écrites dans
  `docs/phases/`.
- Vérifié : `npm run typecheck` ✓, `npm test` **234/234** ✓,
  `npm run build` ✓.

## Fait — phase 15 : convertisseur d'image (ZIP, registre, finitions)

- **ZIP « Tout télécharger »** (`downloads.ts`) : bouton à côté de
  « Convertir tout », **uniquement au clic** ; l'archive est fabriquée
  **dans le navigateur** avec `fflate` (`zip` asynchrone, un `Uint8Array` par
  entrée convertie **et à jour**), puis téléchargée via le même `<a
  download>` programmatique que le téléchargement unitaire. Le serveur ne
  génère jamais de ZIP (règle « aucune image conservée » respectée à la
  lettre). Bouton grisé (`disabled:opacity-60`) tant qu'aucune image
  convertie à jour n'existe.
- **Registre client** (`client/src/tools/registry.tsx`) : `id` d'outil →
  composant React ; `toolComponent(id)` renvoie `null` si l'outil n'a pas
  d'interface. `ToolsPage` monte chaque outil activé via le registre ; un
  outil sans composant affiche la carte « bientôt disponible ». Le câblage
  minimal de la phase 14 (rendu conditionnel de l'outil) est remplacé par ce
  registre, conformément à sa spec.
- **Barre latérale outils** (`ToolsSidebar.tsx`) : liste désormais les
  outils **activés** (avant : « aucun outil pour l'instant » codé en dur) ;
  chaque entrée défile en douceur vers la section de l'outil (ancre
  `outil-<id>` + `scroll-mt-4`) et ferme le tiroir sous 768 px.
- **Correctifs d'interface** (remontés par l'utilisateur) :
  - interrupteur admin `/admin` → « outils/ » : le rond du switch sortait du
    bouton / se décalait selon l'état (position statique d'un span absolu
    dans un `<button>` + bordure 1 px seulement à l'état désactivé) ;
    corrigé avec `left-0` explicite, bordure dans les deux états et
    translations recalculées ;
  - bouton « Tout télécharger (ZIP) » : grisé comme « Convertir tout » quand
    impossible (`disabled:opacity-60` + survol désactivé via `enabled:hover`).
- **Correctif post-phase 14** : `crypto.randomUUID()` n'existe que dans les
  contextes sécurisés (HTTPS/localhost) — sur un accès HTTP via l'IP du
  réseau local, l'ajout de fichiers plantait. Remplacé par `newId()`
  (`logic.ts`) : `randomUUID` si disponible, sinon `getRandomValues`, sinon
  `Math.random`. C'était le seul usage de l'API crypto côté client.
- Documentation : README mis à jour (section « Outils », routes API des
  outils, migration `006_tools`, stack `fflate`).
- Vérifié : `npm run typecheck` ✓, `npm test` **216/216** ✓,
  `npm run build` ✓.

## Fait — phase 14 : convertisseur d'image (client)

Interface complète de l'outil dans `client/src/tools/converter/` (12 fichiers,
tous < 250 lignes) : ajout des images, réglages du lot, estimation du poids,
liste avec statuts, conversion en parallèle, téléchargement au clic.

- **Ajout — les trois façons du cahier des charges** : collage (`paste` écouté
  tant que l'outil est monté, plusieurs images possibles), glisser-déposer
  (calque `déposer/` : bordure pointillée accent + label mono au centre,
  compteur de profondeur pour ne pas clignoter entre les enfants), sélecteur
  de fichiers (`multiple`, `accept="image/*"` — bouton + zone cliquable).
  Validation par fichier : 50 max/lot, 25 Mo/fichier, types image ; refus
  signalés dans une bannière français dismissible, les autres passent ;
  doublons (nom + taille) ignorés en silence.
- **Réglages** (`SettingsPanel.tsx`, panneau unique) : format du lot (8
  sorties), **modifiable par fichier** (sélecteur par ligne, « lot (…) » par
  défaut) ; curseur qualité 1–100 (JPEG/WebP/AVIF), « niveau de compression »
  pour PNG, **désactivé avec explication** pour GIF/TIFF/BMP/ICO ; case sans
  perte WebP/AVIF (qualité alors ignorée) ; redimensionnement largeur/hauteur
  max facultatif ; « supprimer les métadonnées (EXIF) » **coché par défaut** ;
  couleur de fond d'aplatissement (défaut blanc).
- **Estimation** (`estimation.ts`) : `POST …/estimate` par fichier, **debounce
  300 ms** sur tout changement de réglage ou de format (digest réglages +
  overrides — les changements de statut ne recalculent pas) ; **cache par
  signature** (`nom:taille|options`) pour ne jamais re-interroger le serveur
  à l'identique ; indicateur « calcul… » ; ligne « poids d'origine → estimé
  (−xx %) » ; total du lot affiché en bas.
- **Conversion** (`conversion.ts` + `converter-pool.ts`) : « Convertir tout »
  et « Convertir » par ligne ; file **3 en parallèle** ; noms de sortie
  réservés au lancement, sans doublon (`photo.png` → `photo.jpg`, reconversion
  réutilisant son propre nom) ; erreurs **isolées par fichier** (message
  français) ; résultat en **Blob mémoire** — rien ne se télécharge tout seul.
- **À reconvertir** : dès qu'un réglage change après conversion, la ligne
  affiche « terminé · à reconvertir » et son bouton Télécharger est désactivé
  jusqu'à relance (estimation relancée automatiquement).
- **Téléchargement** (`downloads.ts`) : uniquement au clic, `<a download>`
  programmatique sur le Blob (geste utilisateur) ; ZIP en phase 15.
- **Montage** : `ToolsPage.tsx` rend `ImageConverterTool` dès que l'outil est
  activé par l'admin (câblage minimal assumé pour rendre la phase testable ;
  le registre client `tools/registry.tsx` et les cartes « bientôt disponible »
  arrivent en phase 15, conformément à sa spec).
- Logique pure testable isolée (`logic.ts` : options résolues, signature,
  « −xx % », poids lisible, noms uniques ; `add-files.ts` : validation,
  dédoublonnage, messages de refus) — le projet n'a pas de runner de tests
  client, la validation passe par le typecheck et les critères manuels.
- Vérifié : `npm run typecheck` ✓, `npm test` **216/216** ✓.

## Fait — phase 13 : convertisseur d'image (serveur)

Deux routes **sans état** pour convertir des images entièrement en mémoire —
**aucune image n'est conservée** : pas d'écriture disque (y compris le
dossier temporaire du système), pas de SQLite, pas de cache, pas de
réutilisation de `/api/uploads` ; les logs ne contiennent ni nom ni contenu
de fichier. Le ZIP multi-fichiers et l'interface viendront en phases 15 → 14.

- **Routes** (`server/src/tools/converter/routes.ts`, session requise) :
  - `POST /api/tools/image-converter/estimate` (multipart `file` + champ
    `options` JSON) → `{bytes}` : l'estimation **relance la conversion
    réelle** et renvoie la taille du buffer produit (garantie d'exactitude) ;
  - `POST /api/tools/image-converter/convert` → binaire `image/<ext>` avec
    `Content-Disposition: attachment; filename="converted.<ext>"` (nom
    générique — jamais le nom d'origine). Une requête = un fichier ; le
    client (phase 14) orchestre 2–3 conversions en parallèle, erreurs
    isolées par fichier.
- **Pipeline** (`convert.ts`) : détection du format d'entrée par **octets
  magiques** (`formats.ts` : JPEG, PNG, WebP, AVIF, GIF, TIFF, BMP, ICO,
  SVG, HEIC/HEIF — marques ISO-BMFF pour AVIF/HEIC, sniffage textuel pour
  SVG) ; `sharp` pour tout sauf BMP (ni lu ni écrit par sharp → pont
  `bmp-js`, `bmp.ts`) et HEIC (`heic-convert` → PNG → sharp) ; ICO lu/écrit
  à la main (`ico.ts`, conteneur ICONDIR, borné à 256 px comme le format
  l'exige). Toujours `.autoOrient()` (l'orientation EXIF est gravée dans les
  pixels) ; `stripMetadata: false` conserve les métadonnées avec orientation
  remise à 1 ; aplatissement sur fond (`#ffffff` par défaut) pour les sorties
  opaques JPEG/BMP ; qualité PNG mappée sur `compressionLevel` ; GIF/WebP
  animés en entrée = première frame seule (comportement sharp par défaut).
- **Erreurs** (statuts du cahier des charges, messages français, jamais le
  nom du fichier) : 400 options invalides / plusieurs fichiers / pas de
  fichier / requête non multipart, 413 au-delà de 25 Mo/fichier
  (`CONVERTER_MAX_FILE_BYTES`), 415 format d'entrée non reconnu, 500 échec
  de décodage. Limites multipart **par requête** (`request.parts({ limits })`)
  — l'enregistrement du plugin reste à 10 Mo comme avant.
- **Registre** : `image-converter` ajouté à `KNOWN_TOOLS` (désactivé par
  défaut — l'admin l'active depuis `/admin`, section « outils/ »).
- **Types partagés** (`shared/src/index.ts`) : `ImageOutputFormat`,
  `ConvertOptions` (format, qualité 1–100, sans perte WebP/AVIF,
  `maxWidth`/`maxHeight`, `stripMetadata`, `background`), `EstimateResponse`.
  Déclarations locales `vendor.d.ts` pour `bmp-js` et `heic-convert` (pas de
  types embarqués).
- **Bugs corrigés pendant les tests** (trouvés par les tests, pas par
  relecture) : pas de boucle RGB/ABGR confondus dans l'encodeur BMP (ne
  marchait que pour 1 pixel) ; offsets de l'en-tête BMPFileHeader décalés
  dans `wrapIcoDibAsBmp` (écriture hors bornes).
- **Tests** : 31 nouveaux (`server/src/tools/converter/`) —
  `errors.test.ts` (10 : 401 même avec corps complet, 400/413/415/500
  français, requête non multipart, **confidentialité : ensemble des chemins
  de `data/` inchangé et aucun fichier neuf dans `os.tmpdir()` après
  estimate + convert**), `flows.test.ts` (11 : PNG → JPEG/WebP/AVIF/TIFF/GIF
  re-décodés, WebP/AVIF sans perte, GIF animé → PNG, SVG → PNG pixel vérifié,
  aller-retours BMP et ICO, réduction bornée, aplatissement fond coloré/blanc,
  orientation EXIF gravée + métadonnées, **estimation exactement égale à la
  conversion**, `Content-Disposition` générique), `units.test.ts` (10 :
  octets magiques, conteneur ICO, pont BMP rouge/vert). **216 tests au total,
  19 fichiers.**
- **Décisions techniques** : sharp étiquette le conteneur AVIF « heif » dans
  `metadata().format` (attendu, test ajusté) ; le HEIC ne peut pas être
  testé automatiquement (`heic-convert` sait décoder mais pas encoder) →
  vérification manuelle par l'utilisateur ; sondes ponctuelles
  (`scripts/probe-*.mjs`, supprimées) ont validé les layouts `bmp-js` (ABGR
  en 24 et 32 bits), `autoOrient`, `withMetadata({orientation: 1})` et le
  rendu SVG.
- Dépendances autorisées installées : `sharp@0.35.6`, `heic-convert@2.1.0`,
  `bmp-js@0.1.0` (serveur uniquement).
- Vérifié : `npm run typecheck` ✓, `npm test` **216/216** ✓.
- Reste pour le convertisseur : client (phase 14 : ajout collage /
  glisser-déposer / sélecteur, 50 fichiers/lot, réglages, estimation avec
  debounce 300 ms, téléchargement au clic) puis ZIP navigateur `fflate`
  (phase 15) ; vérification manuelle du HEIC.

## Fait — socle d'activation des outils (section admin « outils/ »)

Les outils pratiques de `/outils` sont désormais **activables par l'admin** :
un outil désactivé est invisible pour tous, « comme s'il n'existait pas ».
Le registre d'outils étant vide pour l'instant (socle demandé par
l'utilisateur), la section admin affiche « aucun outil défini » ; chaque
futur outil (convertisseur d'image, etc.) s'ajoute au registre et devient
activable sans autre changement.

- **Serveur** : `tools/registry.ts` (`ToolDefinition`, `KNOWN_TOOLS` vide,
  `findTool`), `tools/db.ts` (table `tool_states` — migration
  `006_tools.sql` ; une ligne par outil **activé**, upsert, absent =
  désactivé), `tools/routes.ts` (`GET /api/tools` : seulement les outils
  activés, session requise), `admin/tools.ts` (`GET /api/admin/tools` :
  tout le registre avec état ; `PUT /api/admin/tools/:id {enabled}` : 404
  outil inconnu, 400 corps invalide). Le registre est injectable par
  dépendances (`AdminRoutesDeps.tools`, option `tools` de `buildEnv`) pour
  les tests.
- **Partagés** : `ToolDTO` (`id`, `label`, `description`, `enabled`) et
  `SetToolEnabledBody`.
- **Client** : section « outils/ » dans `/admin` (`components/AdminTools.tsx`
  — interrupteur `role="switch"` par outil, état vide, erreurs françaises),
  ajoutée sous « administrateurs/ » dans `AdminPage.tsx` ;
  `client/src/tools-api.ts` (`listEnabled`) ; `ToolsPage.tsx` affiche
  maintenant les outils renvoyés par `GET /api/tools` (état vide inchangé
  tant que le registre est vide).
- **Tests** : `admin/tools.test.ts` (6 : 401/403, liste désactivée par
  défaut, activation/désactivation persistantes, 404/400, `GET /api/tools`
  ne renvoie que les activés). **185 tests au total, 16 fichiers.**
- Vérifié : `npm run typecheck` ✓, `npm test` **185/185** ✓, migration 006
  appliquée à `data/app.db`, routes actives sur le serveur de dev (401 sans
  session).

## Fait — page outils/ (socle des futurs outils, demande utilisateur)

Troisième mode de l'application, à côté de `chat/` et `roleplay/` : la page
`/outils`, pour l'instant **vide d'outils** (socle pour un futur convertisseur
d'image, etc.) :

- `client/src/pages/ToolsPage.tsx` : coque identique aux autres modes —
  en-tête `outils/` + sous-titre `└── outils pratiques (convertisseur
  d'image, etc.)`, état vide DESIGN.md (icône `Wrench`, grand `outils/`,
  « └── aucun outil pour l'instant »), tiroir mobile avec fil d'ariane
  `└── outils/`.
- `client/src/components/ToolsSidebar.tsx` : barre latérale sur le modèle de
  `RoleplaySidebar` (label `outils/`, liste vide, statut du modèle,
  utilisateur + bouton admin + déconnexion ; pas de bouton paramètres,
  spécifique au role play).
- `ModeTabs.tsx` : le sélecteur de mode gagne un troisième onglet `outils/`
  (route `/outils`), visible depuis toutes les barres latérales ; type
  `active` étendu à `"chat" | "roleplay" | "outils"`.
- `App.tsx` : `/outils` (et `/outils/…`) → `ToolsPage`, avant le repli
  `ChatPage`. Le serveur n'a pas bougé : en production le gestionnaire 404
  renvoie déjà `index.html` pour toute route non `/api`, et Vite fait le
  repli SPA en dev.
- Vérifié : `npm run typecheck` et `npm test` passent (179 tests).

## Fait — glisser-déposer d'images dans toute la fenêtre (post-phase 06)

Le glisser-déposer des images n'était possible **que sur la pilule du
composeur** ; lâcher une image ailleurs sur la page faisait naviguer le
navigateur vers l'image (conversation perdue) et le retour visuel se
limitait à la bordure de la pilule. Désormais, dans `Composer.tsx` :

- Les écouteurs `dragover` / `dragleave` / `drop` sont posés **au niveau de
  la fenêtre** (`window.addEventListener` dans un `useEffect`) : une image
  lâchée n'importe où dans la page (messages, barre latérale, en-tête…) est
  jointe au message comme avant. `dragover` est préventé **seulement quand
  le glissement contient des fichiers** (`dataTransfer.types` ⊇ `Files`) :
  le navigateur ne navigue plus vers l'image déposée, et les autres
  glissements (sélection de texte, URL) gardent le comportement natif.
- Surface de dépôt pleine page (`fixed inset-0 z-[60]`,
  `pointer-events-none`) pendant le glisser : bordire accent en pointillés,
  fond `bg-bg/80`, carte centrale « Déposez pour joindre une image au
  message » + rappel des limites (PNG/JPEG/WebP, 10 Mo, 8 images). Elle se
  masque quand le pointeur quitte la fenêtre (`dragleave` avec
  `relatedTarget === null`) ou au dépôt.
- Les gestionnaires propres à la pilule (`onDragOver`/`onDragLeave`/
  `onDrop`, état `dragOver`) ont été supprimés : la fenêtre les remplace,
  donc plus de flicker entre enfants de la pilule et pas de double
  téléversement.
- La chaîne d'attache est inchangée : mêmes pré-vérifications client
  (type, taille, compte), même `POST /api/uploads`, mêmes vignettes, même
  limite de 8 images ; marche aussi en mode RP (même `ChatPage`).
- Vérifié : `npm run typecheck` et `npm test` passent (162 tests),
  `npm run build` OK. Reste la vérification humaine (voir « Reste »).

## Fait — phase 12 : compte admin et profils de connexion

Comme les « connexions » de SillyTavern : un compte admin gère des profils
de connexion (type d'API `ollama`/`llamacpp`, URL, clé facultative), teste
la connexion, détecte les modèles et choisit **un profil actif + un modèle
actif** — au choix **global et immédiat** pour tous les utilisateurs et
toutes les conversations (anciennes comprises). Les utilisateurs normaux
n'ont aucun choix ; la gestion du contexte (troncature, jauge) n'est pas
touchée.

- Migration `server/src/db/migrations/003_admin_connexions.sql` (additive) :
  `users.is_admin`, table `connection_profiles` (clé `api_key` **jamais**
  renvoyée au client ni loguée — seul `hasApiKey`), table `llm_selection`
  (ligne unique `id = 1`, `profile_id` FK `ON DELETE SET NULL` : supprimer
  le profil actif fait retomber la sélection sur le `.env`).
- **Bootstrap admin** (`ADMIN_USERNAMES` dans `.env`, séparés par des
  virgules ; `.env.example` à jour) : `syncAdminUsers` au démarrage est un
  **semis** — les noms listés passent admin, **personne n'est rétrogradé**
  (sinon les admins ajoutés depuis la page admin seraient démis à chaque
  redémarrage). Liste absente ou vide : `is_admin` inchangé. L'inscription
  vérifie la liste : un nouveau compte nommé dans `ADMIN_USERNAMES` naît
  admin (`UserDTO.isAdmin`). La gestion des droits vit depuis dans la page
  administration (ci-dessous) : la base est la source de vérité.
- **Garde admin** (`server/src/admin/guard.ts`) : hook `preHandler` sur
  toutes les routes `/api/admin/*` — 401 sans session (hook global), 403
  « Accès réservé à l'administrateur. » pour un compte non admin.
- **Routes admin** (`server/src/admin/`) :
  - `GET/POST /api/admin/profiles`, `PATCH/DELETE /:id` (zod : nom ≤ 100,
    URL http(s) — `/` finales retirées, type `llamacpp`/`ollama` ; 400
    français ; clé vide ou absente à la modification = **conservée**) ;
  - `POST /:id/test` (« tester la connexion ») : probe `GET {baseUrl}/models`
    avec délai 5 s (`AbortSignal.timeout`), renvoie toujours 200
    `{ok:true}` ou `{ok:false, error}` en français ;
  - `GET /:id/models` (« détecter les modèles ») : ids des modèles annoncés
    par `{baseUrl}/models` (endpoint compatible OpenAI pour **les deux**
    types), 502 en cas d'échec de la probe ;
  - `GET/PUT /api/admin/selection` : `{profile, model}` (`null`/`null` =
    repli `.env`) ; `PUT` exige un profil existant (404) et un modèle non
    vide (400) ; `{profileId: null}` efface le choix.
  - **Comptes (gestion admin)** (`server/src/admin/users.ts`, ajouté après
    coup) : `GET /api/admin/users` (tous les comptes, `UserDTO` sans hash),
    `PATCH /api/admin/users/:id` `{isAdmin}` (promotion/rétrogradation),
    `DELETE /api/admin/users/:id` (suppression, cascade SQLite),
    `POST /api/admin/users/:id/ban` `{minutes}` (1 min à un an) et
    `DELETE /api/admin/users/:id/ban` (lever le ban, idempotent). 404 si
    compte inconnu, 400 si corps invalide. Garde-fous : **le dernier
    administrateur actif** ne peut être ni rétrogradé, ni banni, ni supprimé
    (400, message français dédié ; les comptes bannis ne comptent pas comme
    admins actifs) ; impossible de se supprimer ou de se bannir soi-même.
    **Bans** (migration `004_user_bans.sql`, colonne `users.banned_until`,
    horodatage ms ou `NULL`) : un compte banni est refusé **403
    « Compte banni jusqu'au <date>. »** par le hook d'authentification sur
    toute route protégée, et la connexion est refusée (403, après vérification
    des identifiants) ; un ban **expiré** ne bloque plus (revient
    automatiquement). **Dernière activité** (migration `005_user_last_seen.sql`,
    colonne `users.last_seen_at`) : notée automatiquement par le hook
    d'authentification (toute requête avec une session valide, y compris
    `/api/auth/me`) et par la connexion, **au plus une fois par minute**
    (anti-spam : sinon chaque requête ferait une écriture SQLite) ; les
    comptes bannis ne comptent pas. Côté client, section « administrateurs/ »
    (`components/AdminUsers.tsx` + `components/AdminUserRow.tsx` +
    `components/AdminBanPicker.tsx`) : recherche
    par nom d'utilisateur, badges `admin/` et `banni/` (date en infobulle),
    ligne `créé le <date> · vu le <date>` (ou « jamais vu »), promouvoir, retirer (✓/✗), bannir (durées 1 h / 1 j / 7 j ou saisie
    libre en minutes — le choix de durée fait office de confirmation), lever
    le ban, supprimer (✓/✗) ; marqueur `(vous)`, pas de ban ni de suppression
    sur soi-même ; se rétrograder soi-même redirige vers `/`. Helpers
    `listUsers` / `setUserAdmin` / `deleteUser` / `banUser` / `unbanUser`
    dans `client/src/admin-api.ts`.
- **Résolution au moment de l'appel** (`server/src/llm.ts`) :
  `resolveLlmTarget(db, fallback)` lit `llm_selection` à **chaque requête**
  (envoi, régénération, réponse auto, titre automatique,
  `GET /api/model-status` — tous passent désormais par elle), sans cache :
  le changement de l'admin s'applique immédiatement, partout. `LlmConfig`
  gagne `apiKey?` → en-tête `Authorization: Bearer` uniquement si clé. Le
  nom du modèle est **toujours** envoyé dans le corps (mode routeur
  llama.cpp `--models-dir` : le champ `model` choisit le GGUF à la volée,
  comme Ollama). Message d'erreur du modèle généralisé (« Le modèle est
  injoignable. Vérifiez que le serveur est démarré. »).
- **Parseur de flux** : les chunks sans `choices` (notamment `timings`,
  ajouté par llama.cpp/Ollama en fin de flux) sont ignorés — prouvé par un
  test avec un faux serveur écrivant des lignes SSE brutes ; `reasoning_content`
  reste optionnel (Ollama sans reasoning → aucun bloc vide).
- **Types partagés** : `ConnectionProfileDTO`, `CreateConnectionProfileBody`,
  `UpdateConnectionProfileBody`, `LlmSelectionDTO`, `SetLlmSelectionBody`,
  `TestProfileResult`, `ModelListResponse`, `UserDTO.isAdmin`,
  `UserDTO.bannedUntil`, `UserDTO.createdAt`, `UserDTO.lastSeenAt`,
  `SetUserAdminBody`, `BanUserBody`.
- **Client** :
  - Route `/admin` (`App.tsx`, réservée à `user.isAdmin`, sinon redirection
    `/`) + page `pages/AdminPage.tsx` façon DESIGN.md : titre mono `admin/`,
    `└── profils de connexion`, carte « modèle/ » (profil + modèle actifs ou
    « repli sur le .env », select de profil, « détecter les modèles » →
    puces cliquables + **saisie libre en repli**, bouton « activer » et
    « retirer (repli .env) » ; changer de profil réinitialise le choix de
    modèle), liste des profils en `└──` ;
  - `components/ProfileCard.tsx` : nom, badge `ollama/` ou `llama.cpp/`,
    URL, marqueur `actif/`, « tester la connexion » → `└── en ligne`
    (accent) ou `└── injoignable : <raison>` (`--danger`), « détecter les
    modèles » → liste sous le profil, édition et suppression avec
    confirmation **dans l'interface** (✓/✗, aucun `confirm()` natif) ;
  - `components/ProfileEditor.tsx` (modal comme `CharacterEditor`) : nom,
    type (select), URL, clé en champ mot de passe — placeholder « •••
    définie » si une clé existe, **jamais la valeur réelle**, champ vide =
    conservée ;
  - bouton `Shield` (« Administration ») dans les **trois** barres latérales
    (`Sidebar`, `RoleplaySidebar`, `RpDiscussionSidebar`), visible
    uniquement pour `user.isAdmin` ;
  - `client/src/admin-api.ts` : `listProfiles`, `createProfile`,
    `updateProfile`, `deleteProfile`, `testProfile`, `listProfileModels`,
    `getSelection`, `setSelection`, `listUsers`, `setUserAdmin`, `deleteUser`,
    `banUser`, `unbanUser` (module
    séparé : `api.ts` dépassait déjà la limite de 250 lignes ; il exporte
    désormais `request`).
- Tests : **35 nouveaux, 179 au total, 15 fichiers** —
  `admin/profiles.test.ts` (9 : 401/403 + inscription admin, CRUD, aucune
  fuite de clé, validations 400 françaises, conservation de clé, test de
  connexion en ligne/injoignable, détection via le faux modèle) ;
  `admin/selection.test.ts` (5 : repli `.env` par défaut, 404/400,
  **message suivant envoyé au second faux modèle avec le modèle choisi et
  `Bearer <clé>`**, conversation ancienne comprise, suppression du profil
  actif → repli `.env`, `profileId: null`) ;
  `admin/users.test.ts` (17 : 401/403, liste des comptes sans hash,
  promotion → accès admin effectif, rétrogradation → 403, **dernier
  administrateur protégé (400)**, 404/400, **suppression (cascade : compte +
  session disparus, 401 ensuite ; auto-suppression 400)**, **ban (accès
  403 « Compte banni jusqu'au… », connexion refusée, ban expiré → retour,
  lever le ban idempotent, auto-ban 404/400 corps invalides)**,
  **dernière utilisation (première requête notée, anti-spam 60 s, connexion
  notée, compte banni non compté)**, semis
  `ADMIN_USERNAMES` sans rétrogradation) ;
  `llm.test.ts` (4 : parseur ignorant `timings`, `resolveLlmTarget` sans
  sélection / avec profil / après suppression du profil).
- Vérifié : `npm run typecheck` et `npm test` passent (**179 tests**) ;
  `npm run build` OK.
- Reste pour la phase 12 : vérifications humaines (voir « Reste ») — dont
  mettre `ADMIN_USERNAMES` dans le `.env` pour obtenir l'accès admin.

## Fait — favicon « prompt terminal »

- Trois propositions dessinées à la main en SVG (`docs/favicon/` + page
  `docs/favicon/preview.html` : rendus 16/32/64 px sur fonds sombre et clair,
  fausse barre d'onglets) ; la génération par IA avait échoué (fournisseur non
  configuré), le SVG est donc exact et minuscule.
- La proposition retenue par l'utilisateur est la **1 — prompt terminal `>_`** :
  carré sombre `#0d0f13` borduré `#2a2d34`, chevron + souligné en accent
  `#4c8dff`, dans l'esprit DESIGN.md.
- Intégration : `client/public/favicon.svg` + déclinaisons raster
  (`favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png` 180 px,
  rasterisées via le canvas du navigateur) ; `client/index.html` déclare
  `rel="icon"` SVG + `alternate icon` PNG 16/32 + `apple-touch-icon`.
- Vérifié : dimensions des PNG contrôlées (16/32/180), `npm run build` OK,
  les 4 fichiers servis en 200 avec le bon `content-type` sur le dev (5173)
  comme sur la prod (3000), balises présentes dans le HTML servi.

## Fait — post-phase 11 : correctifs persona, édition RP, « continue », *actions*
- **Bug du sélecteur de persona corrigé** : choisir un persona était bien pris
  en compte dans la discussion, mais le sélecteur affichait « par défaut »
  quand le persona choisi était aussi le persona par défaut (le détail de
  conversation n'exposait que le persona *résolu*, sans l'identifiant brut).
  - `ConversationDetailDTO` gagne `persona_id: string | null` (le choix
    **explicite** de la discussion ; `null` = « par défaut »), renvoyé par
    `GET /api/conversations/:id` et par la création de discussion RP.
  - `useChat` expose `personaId` ; `PersonaSelect` prend `selectedId` (l'id
    brut) au lieu du persona résolu : « par défaut » n'est coché que si aucun
    persona n'est choisi explicitement. Le persona résolu (`persona`) sert
    toujours aux avatars des bulles.
- **Édition en place des messages de l'assistant, réservée aux discussions RP** :
  - Nouvelle route `PATCH /api/messages/:id` `{content}`
    (`server/src/conversations/messages.ts`) : réservée aux messages
    **assistant d'une discussion RP** (toutes profondeurs, premier message
    compris — sans touche au premier message global du personnage) ;
    propriété vérifiée en SQL (`findOwnedMessage` → 404 uniforme), contenu
    validé par zod (non vide, ≤ 100 000 caractères, 400 en français sinon ;
    400 « Seuls les messages de l'assistant peuvent être modifiés ici. » pour
    un message utilisateur ; 400 « L'édition en place est réservée aux
    discussions de role play. » en mode chat). Mise à jour **en place**
    (`updateMessageContent`, `db/messages.ts`) + rafraîchissement de
    `conversations.updated_at` ; aucune réponse du modèle n'est déclenchée ;
    les messages suivants du fil restent en place. Les messages utilisateur
    conservent leur édition existante (nouveau frère via `POST /messages`) ;
    « Régénérer » reste disponible sur chaque réponse.
  - Client : `api.updateMessageContent`, `useChat.editMessage` (rechargement
    + rafraîchissement des listes ensuite) ; le crayon d'édition s'affiche sur
    **tous les messages utilisateur** et sur les messages de l'assistant
    **uniquement en mode RP** (`MessageActions` gagne la prop `rp`) ;
    `ChatPage` aiguille sur `chat.editMessage` pour un message assistant en RP
    seulement — en mode chat, pas de crayon (régénération uniquement).
- **Envoi « continue » à vide en RP** (`POST /api/conversations/:id/messages`) :
  un contenu vide sans image n'est plus rejeté par le schéma zod ; la route
  décide — en mode chat, 400 « Le message ne peut pas être vide. » (inchangé) ;
  en mode RP, **aucun message utilisateur n'est inséré** : une réponse
  assistant est créée enfant de `current_leaf_id` (la continuation reprend
  l'histoire là où elle s'est arrêtée), streamée normalement (mêmes événements
  SSE, sans `user_message`), la feuille courante avance, et aucun titre
  automatique n'est déclenché. Discussion RP sans message : 400 « Aucun
  message à continuer dans cette discussion. ». Côté client, `Composer` gagne
  la prop `allowEmpty` (activée en RP) : le bouton envoyer reste actif à vide
  (infobulle « Envoyer (à vide : continuer l'histoire) »).
- **`*actions*` de l'utilisateur en italique gris en RP** (`MessageBubble.tsx`,
  composant local `RpText`) : dans une discussion RP, le texte d'un message
  utilisateur rend les segments `*…*` en `<em>` `--muted` **sans les étoiles**
  (transformation ciblée sur les astérisques uniquement — pas de markdown
  complet, le reste du texte est préservé tel quel ; les `**` doubles sont
  laissés tels quels). Le contenu est stocké et envoyé **brut** (le modèle
  voit les astérisques). Mode chat : rendu inchangé.
- Tests : 6 nouveaux (`messages.test.ts` : édition en place du premier message
  RP sans réponse + `updated_at`, édition en place d'une réponse RP
  intermédiaire avec suite intacte et feuille inchangée, refus message
  utilisateur 400 français, refus mode chat 400 français, contenu vide 400 /
  introuvable / autrui 404, envoi vide en RP = continuation sans message
  utilisateur avec contexte vérifié via le faux modèle) ; le test « contenu
  vide » du chat garde son refus 400. Les tests persona de `routes.test.ts`
  (`persona_id` brut, `null` par défaut) restent verts. Total : **144 tests,
  11 fichiers**.
- Vérifié : `npm run typecheck` et `npm test` passent (**144 tests**) ;
  `npm run build` OK.

## Fait — phase 11 : role play, interface de discussion (client)
- Route `/c/:id` partagée : `useChat` expose désormais `character`, `persona`
  (résolu) et `changePersona` (litus depuis le détail de la conversation) ;
  `ChatPage` passe en mode RP quand `character` est présent — mêmes endpoints,
  mêmes logique d'arbre, aucune duplication.
- Barre latérale adaptée (`components/RpDiscussionSidebar.tsx`) : en mode RP,
  le sélecteur reste sur `roleplay/`, fil d'ariane `└── personnages/` →
  `└── <personnage>` (deux boutons de retour) → label `discussions/`, bouton
  « nouvelle discussion », liste des discussions du personnage (`└──`, actif
  surligné, titre auto), même coque que les autres barres (tiroir < 768 px,
  statut modèle, réglages RP, déconnexion).
- Avatars à côté des bulles (`MessageBubble.tsx`) : props `rp`,
  `characterAvatar`, `personaAvatar` ; rond 32 px aligné avec le haut de la
  bulle (personnage à gauche, persona à droite, repli initiale via `Avatar`).
  Mode chat : aucun avatar, comportement inchangé.
- *Actions en italique* : `Markdown` gagne la prop `rp` ; CSS
  `.markdown-rp em { color: var(--muted) }` dans `index.css` — uniquement dans
  les bulles RP, le chat garde le rendu actuel.
- En-tête RP (`ChatPage.tsx`) : nom du personnage + accroche mono `--muted`
  au-dessus du fil, à droite la jauge de contexte (déplacée ici en mode RP pour
  ne pas recouvrir le sélecteur ; en mode chat elle reste en absolu en haut à
  droite) et le sélecteur `persona/` (`components/PersonaSelect.tsx`, menu mono
  listant mes personas + « par défaut »).
- Sélecteur de persona : `api.setConversationPersona` (`PATCH
  /api/conversations/:id` avec `personaId`, `null` = par défaut) ; « par
  défaut » coché quand le persona résolu est le persona par défaut ; le choix
  rechargement le détail → l'avatar utilisateur des bulles suit.
- `ChatPage` : liste des discussions du personnage rechargée à l'ouverture et à
  chaque fin de génération / nouvelle discussion (tick) ; Ctrl/Cmd+K crée une
  nouvelle discussion en mode RP ; suppression de la conversation courante en
  mode RP → retour à la page du personnage ; titre mobile en repli sur le nom
  du personnage ; placeholder de barre latérale pendant le chargement du détail
  (évite le flash de la barre de chat sur une discussion RP).
- Vérifié : `npm run typecheck` et `npm test` passent (**137 tests, 11
  fichiers** — inchangés, aucun test client n'existe) ; `npm run build` OK.
  Smoke test navigateur (compte jetable supprimé ensuite) : premier message
  d'accueil avec avatar du personnage à gauche, avatar du persona à droite,
  changement de persona suivi par l'avatar (M → L), *actions* en `--muted`,
  fil d'ariane et liste des discussions, titre automatique dans la barre,
  jauge de contexte dans l'en-tête RP, mode chat inchangé (pas d'avatars,
  jauge flottante, recherche).

## Fait — phase 10 : role play, interface (client)
- Sélecteur de mode (`components/ModeTabs.tsx`) : onglets mono `chat/` et
  `roleplay/` en haut des barres latérales (chat et RP), pilotés par la route
  (`/` = chat, `/roleplay…` = role play) ; onglet actif `--text` + soulignement
  1 px `--accent`, pas de pillule.
- Routage (`App.tsx`) : `/roleplay` = galerie, `/roleplay/personnages/:id` =
  page personnage, `/roleplay/reglages` = réglages RP ; helpers
  `isRoleplayPath` / `characterIdFromPath` dans `router.ts`. La discussion RP
  (`/c/:id`) reste servie par `ChatPage` (rendu RP = phase 11).
- Barre latérale RP (`components/RoleplaySidebar.tsx`) : même coque que le chat
  (tiroir < 768 px, statut du modèle, utilisateur/déconnexion/réglages), label
  `personnages/`, bouton « nouveau personnage », liste des personnages en
  `└──` (clic = page personnage, actif surligné).
- Galerie (`pages/RoleplayPage.tsx` + `CharacterCard.tsx`) : grille responsive
  1 → 2 → 3 colonnes, cartes `--panel` bordurées (avatar rond 56 px ou initiale
  mono, nom, accroche mono `--muted`), état vide `└── aucun personnage pour
  l'instant` + bouton, bouton réglages RP dans l'en-tête.
- Page personnage (`pages/CharacterPage.tsx`) : bouton retour galerie, en-tête
  (avatar, nom, accroche, édition, « nouvelle discussion » →
  `POST /api/rp/characters/:id/discussions` puis navigation `/c/:id`),
  description et exemples de dialogues en sections repliables (`Collapsible`),
  historique des discussions en `└──`, « personnage introuvable » si id inconnu.
- Éditeur de personnage (`components/CharacterEditor.tsx`, modal) : nom,
  accroche, description, exemples de dialogues (facultatifs), premier message,
  avatar (upload `POST /api/uploads`, aperçu rond, « retirer l'avatar ») ;
  création et modification dans le même modal ; suppression avec confirmation
  **dans l'interface** (✓/✗, aucun `confirm()` natif) ; Échap ferme.
- Réglages RP (`pages/RpSettingsPage.tsx`) : carte « personas/ »
  (`components/RpPersonas.tsx` : liste `└──` avec avatar, nom, description,
  badge `défaut/`, choix du persona par défaut ✓, édition via `PersonaEditor` modal — nom,
  description, avatar —, suppression avec confirmation) et carte « instructions/ »
  (textarea pré-remplie depuis `GET /api/rp/instructions`, aide `{{char}}`/
  `{{user}}`, « rétablir le texte par défaut », indicateur « modifications non
  enregistrées »).
- `DEFAULT_RP_INSTRUCTIONS` déplacée de `server/src/db/rp-settings.ts` vers
  `shared` (source unique serveur/client ; le serveur la ré-exporte, imports
  existants inchangés) pour le bouton « rétablir le texte par défaut ».
- Client : `api.ts` gagne les 12 helpers RP (personnages, discussions,
  personas, instructions) ; hook `useCharacters` ; composant `Avatar` réutilisable
  (galerie, page personnage, personas, bulles en phase 11).
- Accessibilité/style : `aria-label` + `title` sur tous les boutons icônes,
  `role="dialog"`/`aria-modal` sur les modales, `role="alert"`/`role="status"`,
  pas de débordement prévu à 375 px (colonnes empilées, `truncate`, tiroir).
- Vérifié : `npm run typecheck` et `npm test` passent (**137 tests, 11
  fichiers** — inchangés, aucun test client n'existe) ; `npm run build` OK.
- Reste pour la phase 11 : rendu de la discussion RP dans `ChatPage` (bulles
  avec avatar du personnage, sélecteur de persona).

## Fait — phase 09 : role play, discussions (serveur)
- **Une discussion RP est une conversation avec `character_id` renseigné** :
  tous les endpoints de messages existants (envoi, régénération, réponse,
  branches, suppression) fonctionnent tels quels ; `stream.ts` calcule le
  prompt système effectif via `systemPromptForConversation`
  (`server/src/rp/context.ts`) — prompt global en mode chat, contexte RP
  assemblé sur une discussion RP.
- Contexte RP (`rp/context.ts`) : **un seul message système** = instructions
  globales (défaut `DEFAULT_RP_INSTRUCTIONS` sinon enregistrées) + bloc
  « Personnage : <nom> » + description + exemples de dialogues (s'ils sont
  renseignés) + bloc « Utilisateur : <nom> » + description. `{{char}}`/`{{user}}`
  remplacés partout (`substituteRpVariables`), y compris dans les exemples et
  le premier message. Le `SYSTEM_PROMPT` global ne s'y applique pas. Troncature
  100 000 tokens et jauge de contexte inchangées.
- Résolution du persona (`resolveRpPersona`) : `conversations.persona_id` →
  persona par défaut → nom d'utilisateur (description vide).
- Nouvelles routes (`server/src/rp/discussions.ts`) :
  - `POST /api/rp/characters/:id/discussions` : crée la conversation, insère
    le premier message du personnage (assistant racine, `status: "complete"`,
    variables déjà remplacées), le place comme `current_leaf_id`, renvoie le
    détail complet (conversation + messages + `character` + `persona`) ;
  - `GET /api/rp/characters/:id/discussions` : historique (liste légère),
    les plus récentes d'abord. Ownership → 404.
- `PATCH /api/conversations/:id` accepte désormais `personaId` (en plus de
  `title`) : 400 si la conversation n'est pas RP, 404 si le persona n'est pas
  à l'utilisateur ; `personaId: null` revient au persona par défaut.
- `GET /api/conversations` et sa recherche `?q=` **excluent les discussions RP**
  (`character_id IS NULL`) ; `ConversationDetailDTO` gagne `character` et
  `persona` (résolus : conversation → défaut → `null`).
- Suppression d'un personnage : ses discussions partent déjà en cascade
  (phase 08) ; la colonne `persona_id` a `ON DELETE SET NULL`, donc la
  suppression d'un persona (même explicite) fait retomber la discussion sur le
  persona par défaut.
- Tests : 16 nouveaux (`server/src/rp/discussions.test.ts`) — création avec
  premier message substitué, contexte envoyé au modèle vérifié via le faux
  modèle (instructions + description + exemples + persona, substitutions,
  absence du `SYSTEM_PROMPT`), résolution et changement de persona, liste du
  chat sans les discussions RP, historique par personnage, ownership,
  régénération avec contexte RP, jauge de contexte, cascade de suppression
  avec fichiers d'images, repli après suppression du persona par défaut.
- Vérifié : `npm run typecheck` et `npm test` passent (**137 tests, 11
  fichiers**) ; `npm run build` OK.
- Aucun client dans cette phase (phases 10 → 11).

## Fait — phase 08 : role play, données et API (serveur)
- Migration `server/src/db/migrations/002_roleplay.sql` (appliquée au
  démarrage, additive — rien ne casse la base existante) : tables
  `characters` (avec `example_dialogs`), `personas` (multiples, `is_default`,
  index partiel UNIQUE « un défaut par utilisateur »), `rp_settings` ;
  colonnes `conversations.character_id` et `conversations.persona_id`
  (NULL = persona par défaut résolu à l'appel au modèle) + index.
  **Une discussion RP reste une conversation** : l'arbre de messages est
  réutilisé tel quel (phases 09 → 11).
- Types partagés (`shared/src/index.ts`) : `CharacterDTO`, `PersonaDTO`,
  `CreateCharacterBody`, `UpdateCharacterBody`, `CreatePersonaBody`,
  `UpdatePersonaBody`, `UpdateInstructionsBody`.
- Routes (`server/src/rp/`, protégées par le hook d'authentification) :
  - `GET/POST /api/rp/characters`, `PATCH/DELETE /api/rp/characters/:id`
    (zod : nom ≤ 100, accroche ≤ 200, description/premier message non vides,
    exemples de dialogues ≤ 5 000 facultatifs ; ownership → 404) ;
  - `GET/POST /api/rp/personas`, `PATCH/DELETE /api/rp/personas/:id`
    (premier persona = défaut ; `isDefault: true` retire le défaut aux
    autres en transaction ; suppression du défaut → un autre prend le relais) ;
  - `GET/PUT /api/rp/instructions` (texte par défaut `DEFAULT_RP_INSTRUCTIONS`
    exporté depuis `db/rp-settings.ts`, variables `{{char}}`/`{{user}}`).
- Avatars = attachments (`POST /api/uploads` déjà en place) : garde ajoutée
  dans `findAvailableAttachments` — un attachment servant d'avatar (personnage
  ou persona) ne peut plus être rattaché à un message. Suppression
  personnage/persona : fichiers des images des discussions et avatar plus
  référencé retirés du disque (`isAvatarReferenced` dans `db/characters.ts`).
- Câblé dans `index.ts` et `conversations/test-utils.ts` (l'environnement de
  test complet connaît donc déjà les routes RP).
- Tests : 20 nouveaux (`server/src/rp/routes.test.ts`) — CRUD personnages
  (+ exemples de dialogues), validations, ownership, cascade de suppression
  des discussions, avatar refusé comme image de message, personas multiples +
  défaut + repli à la suppression, instructions par défaut puis modifiées,
  suppression de compte en cascade, 401 sans session.
- Vérifié : `npm run typecheck` et `npm test` passent (**121 tests, 10
  fichiers**) ; `npm run build` OK (migration copiée dans `dist`).
- Aucun client dans cette phase (phases 10 → 11).

## Fait — jauge de contexte (post-phase 07)
- Serveur : nouvelle route `GET /api/conversations/:id/context`
  (`server/src/conversations/routes.ts`) renvoyant `{tokens, limit}` (type
  partagé `ContextUsage`). L'estimation réutilise **exactement** le calcul de
  l'appel au modèle : `contextUsage` (`conversations/stream.ts`) reconstruit
  le contexte de la feuille courante (prompt système + chemin jusqu'à la
  racine, images comprises, troncature appliquée) et compte
  caractères / 4 (`estimateTokens` et `TOKEN_BUDGET` exportés depuis
  `llm.ts`, la troncature `trimToTokenBudget` les utilise désormais).
  Ownership vérifié (404), session requise (401). `ConversationRoutesDeps`
  prend maintenant `systemPrompt` (câblé dans `index.ts` et les tests).
- Client : **jauge circulaire** en haut à droite de la conversation
  (`components/ContextGauge.tsx`, posée en absolu dans `<main>`, sous
  l'en-tête mobile) — anneau SVG de 40 px, pourcentage au centre, accent puis
  `--danger` à ≥ 90 % du budget, infobulle avec le détail en tokens. Hook
  `useContextUsage` : rechargement à chaque changement de conversation, à
  chaque changement de branche (`chat.leafId`, désormais exposé par
  `useChat`) et à la fin de chaque génération (`onSettled`). Échec de
  requête = jauge masquée, jamais bloquante.
- Tests : 4 nouveaux (`routes.test.ts`) — conversation vide à 0 token,
  prompt système inclus dans l'estimation, tokens des messages du chemin
  affiché (feuille fixée en base), 401 sans session / 404 pour la
  conversation d'un autre.
- Vérifié : `npm run typecheck` et `npm test` passent (**101 tests, 9
  fichiers**) ; `npm run build` OK.

## Fait — recherche dans les conversations (post-phase 07)
- Serveur : `GET /api/conversations` accepte un terme optionnel `?q=`
  (`server/src/conversations/routes.ts`, validé par zod : ≤ 100 caractères,
  400 sinon). La recherche (`searchConversations` dans `db/conversations.ts`)
  compare le **titre** et le **contenu des messages** en minuscules
  (`LOWER(...) LIKE ? ESCAPE '\'`), correspondance **littérale** (les
  caractères `\`, `%`, `_` du terme sont échappés), et ne renvoie que les
  conversations de l'utilisateur connecté, les plus récentes d'abord. Sans
  `q`, la liste complète est renvoyée (rétrocompatible).
- Client : zone de recherche sous le bouton « nouvelle conversation » dans la
  barre latérale (`Sidebar.tsx`, icône `Search`, champ mono `rechercher…`,
  `sr-only` + `htmlFor`). Le hook `useConversations` expose `query`/`setQuery`
  avec **debounce 250 ms** avant la requête serveur ; état vide affiché
  `└── aucun résultat pour « … »`. `api.listConversations(query?)`.
- Tests : 6 nouveaux (`routes.test.ts`) — par titre (insensible à la casse),
  par contenu de message, isolation entre utilisateurs, `%`/`_` littéraux,
  aucun résultat, terme trop long 400.
- Vérifié : `npm run typecheck` et `npm test` passent (**97 tests, 9
  fichiers**) ; `npm run build` OK.

## Fait — page paramètres (post-phase 07, demande utilisateur)
- Routes (`server/src/auth/settings.ts`, protégées par le hook d'auth comme
  tout `/api/*`) :
  - `POST /api/settings/password` `{currentPassword, newPassword}` : vérifie
    l'actuel par `bcryptjs` (403 « Mot de passe actuel incorrect. »), hash le
    nouveau (10 rounds, `BCRYPT_ROUNDS` exporté depuis `routes.ts`), met à jour
    le hash (`updatePasswordHash`). Les autres sessions restent ouvertes.
    Nouveau mot de passe ≥ 8 caractères (400 sinon).
  - `DELETE /api/settings/account` `{password}` : vérifie le mot de passe
    (403 sinon), puis supprime le compte — tout part en cascade SQLite
    (sessions, conversations, messages, attachments) et les fichiers d'images
    sur disque sont retirés (`attachmentPathsForUser` + `deleteUploadFiles`) ;
    le cookie `sid` est effacé.
  - Types partagés : `ChangePasswordBody`, `DeleteAccountBody`. Helpers SQLite
    ajoutés : `updatePasswordHash`, `deleteUser` (`db/users.ts`),
    `attachmentPathsForUser` (`db/attachments.ts`).
- Client : page `client/src/pages/SettingsPage.tsx` (route `/parametres`,
  gérée dans `App.tsx`) façon DESIGN.md — titre mono `paramètres/`,
  `└── compte de <nom>`, bouton retour carré. Deux cartes `--panel` :
  changement de mot de passe (actuel / nouveau / confirmation, contrôle de
  correspondance côté client, message `└── mot de passe mis à jour` en accent)
  et zone dangereuse « supprimer le compte/ » (bouton bordé `--danger`,
  confirmation par saisie du mot de passe, puis `logout()` → retour à la page
  de connexion). Labels `htmlFor`, `role="alert"`/`role="status"`,
  `aria-label` + `title` sur les boutons icônes.
- Barre latérale (`Sidebar.tsx`) : bouton **roue dentée** (`Settings`,
  lucide) à côté de la déconnexion (`aria-label` + `title` « Paramètres »),
  prop `onOpenSettings` câblée dans `ChatPage.tsx` (ferme le tiroir mobile,
  navigue vers `/parametres`). `api.ts` : `changePassword`, `deleteAccount`.
- Tests (`server/src/auth/settings.test.ts`, 7 tests) : changement de mot de
  passe (ancien refusé / nouveau accepté), actuel incorrect 403, nouveau trop
  court 400, 401 sans session ; suppression de compte refusée si mauvais mot
  de passe (compte intact), suppression complète (utilisateur, sessions,
  conversations, attachments en base + fichier image sur disque + cookie
  effacé + `/api/auth/me` 401 ensuite), 401 sans session.
- Vérifié : `npm run typecheck` et `npm test` passent (**91 tests, 9
  fichiers**) ; `npm run build` OK.

## Fait — phase 07 (style et finitions)
- Statut du modèle (`server/src/model-status.ts`) : `GET /api/model-status`
  (session requise comme tout `/api/*`) interroge `{LLM_BASE_URL}/models` avec
  un délai de 3 s (`AbortSignal.timeout`) et renvoie `{online, model}` — jamais
  d'erreur : panne ou délai dépassé → `online: false`. Le navigateur ne parle
  toujours pas directement au modèle. Type partagé `ModelStatusResponse`.
  Le faux modèle (`mock-model.ts`) répond désormais à `GET /v1/models`
  (liste de modèles). 3 tests (`model-status.test.ts`) : en ligne, hors ligne
  (modèle éteint), 401 sans session.
- Indicateur dans la barre latérale (`Sidebar.tsx` + hook
  `useModelStatus`, polling 20 s) : label mono `modèle/ en ligne` (point
  accent), `modèle/ hors ligne` (point + texte `--danger`) ou
  `modèle/ vérification…` pendant la première vérification ; `api.getModelStatus`.
- Raccourcis clavier (`ChatPage.tsx`) : **Ctrl/Cmd+K** crée une nouvelle
  conversation (`preventDefault` pour capter le raccourci du navigateur) ;
  **Échap** ferme le tiroir mobile s'il est ouvert, sinon arrête la génération
  (`chat.stop`). L'aperçu d'image garde la priorité (son Échap est en phase
  capture avec `stopPropagation`).
- États vides : sans conversation sélectionnée, bloc centré titre mono
  `chat-local/` + invite `└── sélectionne ou crée une conversation` + bouton ;
  conversation sans message, bloc centré `chat-local/` +
  `└── écris le premier message` (conteneur `min-h-full` pour centrer) ;
  liste vide de la barre latérale inchangée (`└── aucune conversation pour
  l'instant`).
- Accessibilité : **infobulle (`title`) + `aria-label` sur tous les boutons
  icônes** (menu/tiroir, déconnexion, croix d'erreur, chevrons de branches,
  copier/éditer/régénérer/supprimer/annuler/confirmer, renommage, vignettes
  d'images, envoi/stop/image, fermeture de l'aperçu) ; icônes décoratives en
  `aria-hidden`. Navigation clavier existante conservée (←/→ branches,
  `:focus-visible` contour accent global).
- Anti-débordement 375 px : textarea du composeur en `min-w-0` (les boutons
  ne débordent plus), tableaux markdown dans un conteneur `overflow-x-auto`
  bordé (styles `th`/`td` dans `index.css`), `overflow-wrap: anywhere` sur
  code et liens markdown, images markdown bornées à 100 %.
- Vérifié : `npm run typecheck` et `npm test` passent (**84 tests, 8
  fichiers**) ; `npm run build` OK.

## Fait — phase 06 (envoyer des images)
- Uploads (`server/src/uploads/`) : `POST /api/uploads` (multipart, champ `file`)
  et `GET /api/uploads/:id` (réservé au propriétaire, 404 sinon). Types
  autorisés png/jpeg/webp uniquement, 10 Mo max. Nom de fichier aléatoire
  (`crypto.randomUUID()` + extension) dans `DATA_DIR/uploads/`. Réponses
  d'erreur françaises : « Aucun fichier reçu. », « Type de fichier non pris en
  charge (PNG, JPEG, WebP uniquement). », « Fichier trop volumineux (10 Mo
  maximum). », « Image introuvable ou déjà utilisée. ».
- Limite de taille appliquée par la route elle-même (`readBounded` recopie en
  comptant les octets + `file.file.truncated`) et non par
  `@fastify/multipart` (`throwFileSizeLimit: false`) : le client reçoit un vrai
  413 JSON français au lieu d'une erreur technique du plugin. Une requête non
  multipart renvoie aussi 400 « Aucun fichier reçu. » (l'erreur 406 du plugin
  est capturée et remplacée).
- `server/src/db/attachments.ts` : insertion, rattachement (`message_id`),
  lecture par message, suppression par message. Table `attachments` déjà prévue
  par `001_init.sql` (cascade sur `user_id`/`message_id`) — aucune migration.
- Validation à l'envoi (`POST /api/conversations/:id/messages`) :
  `attachmentIds` (zod, max 8) — tous les ids doivent exister, appartenir à
  l'utilisateur et être non rattachés (`message_id IS NULL`), sinon 400. Contenu
  vide autorisé si au moins une image. Les pièces jointes sont rattachées au
  message user avant le stream.
- Contexte multimodal (`buildContext`) : les images des messages du chemin sont
  relues sur disque et envoyées en `{type:"image_url",
  image_url:{url:"data:<mime>;base64,..."}}` ; `contentLength` compte la longueur
  de la data URL pour l'estimation de budget. Régénération et réponse automatique
  incluses (le contexte est reconstruit par id de message).
- Nettoyage des fichiers sur disque : suppression d'un message (son sous-arbre)
  et d'une conversation. La conversation vérifie la propriété **avant** de
  toucher aux fichiers (ne jamais supprimer les fichiers d'un autre
  utilisateur).
- Types partagés : `AttachmentDTO`, `MessageDTO.attachments`,
  `SendMessageBody.attachmentIds`, `UploadResponse`.
- Client : `Composer.tsx` — bouton image (rond bordé, icône `ImagePlus`),
  input fichier caché, glisser-déposer (bordure accentuée au survol), collage
  (`paste`), vignettes 56 px au-dessus du champ avec croix de retrait, envoi
  immédiat à l'ajout, validation type/taillo locale (mêmes messages français),
  max 8 images, envoi possible avec images seules. `MessageBubble.tsx` :
  vignettes des pièces jointes (clic = aperçu), mode édition avec les images
  conservées retirables. `Lightbox.tsx` : aperçu plein écran (Échap, voile,
  croix ; keydown en phase capture pour ne pas déclencher la navigation de
  branches en arrière-plan). `api.ts` : `uploadImage`, `reuploadImages`.
- Édition avec images : le client **re-téléverse** les images conservées
  (`reuploadImages` : re-fetch de chaque blob puis re-POST) pour que le nouveau
  message frère ait ses propres copies ; les images retirées sont simplement
  abandonnées. `useChat` expose `reportError` pour afficher un échec de
  re-téléversement dans la bannière d'erreur.
- Tests : `server/src/uploads/files.test.ts` (validation type/taille/nom) et
  `server/src/uploads/uploads.test.ts` (10 tests : upload + rattachement,
  413/406/400 français, isolation entre utilisateurs sur `GET /api/uploads/:id`,
  images dans le contexte envoyé au modèle, conservation/retrait à l'édition,
  suppression des fichiers à la suppression message/conversation). Total :
  **81 tests**.
- Vérifié : `npm run typecheck` et `npm test` passent (81 tests, 7 fichiers) ;
  `npm run build` OK. La reconnaissance d'image réelle reste à vérifier contre
  llama.cpp lancé avec `--mmproj` (prérequis manuel).
- Incident corrigé en cours de route : `app.close()` des tests pouvait bloquer
  ~70 s quand une requête multipart était refusée 401 sans consommer son corps
  (connexion keep-alive laissée à moitié parsée). Deux correctifs : le garde
  d'authentification draine le corps avant le 401 (`request.raw.resume()`), et
  les envs de test créent Fastify avec `forceCloseConnections: true`. Suite
  passée de 6,6 s à 2,4 s.

## Fait — phase 05 (branches : éditer, régénérer, supprimer)
- Logique d'arbre enrichie dans `shared/src/tree.ts` : `leafAfterDeletion(nodes,
  deletedId, currentLeafId)` — la feuille est conservée si elle pointe **hors** du
  sous-arbre supprimé (suppression latérale = fil inchangé), sinon frère le plus
  récent puis descente, sinon parent, sinon `null`. 7 nouveaux tests dans
  `server/src/tree.test.ts`.
- Flux SSE factorisé dans `server/src/conversations/stream.ts`
  (`streamAssistantReply`) : en-têtes, relais des deltas `content` /
  `reasoning_content`, stop (`stopped`), erreur (`error`), titre automatique via
  `onComplete` ; la détection de déconnexion (`reply.raw.on("close")` +
  `writableEnded` faux) reste intacte. `messages.ts` (~117 lignes) délègue.
- `server/src/conversations/branches.ts` : `PUT /api/conversations/:id/leaf`
  (descente `deepestLatestLeaf`, renvoie `{current_leaf_id}`), `POST
  /api/messages/:id/regenerate` (nouveau message assistant **frère**, contexte =
  chemin jusqu'au `parent_id` de la réponse régénérée, flux sans `user_message`,
  refus 400 sur un message user), `DELETE /api/messages/:id` (sous-arbre via
  `subtreeIds`, nouvelle feuille via `leafAfterDeletion`). Propriété via
  `findOwnedMessage` (jointure conversations, filtre `user_id`) → 404 uniforme.
- Édition du message racine : `POST /messages` distingue `parentId` absent
  (enfant de la feuille courante) de `parentId: null` (frère de niveau racine) ;
  test associé (`branches.test.ts`).
- Client : `client/src/api.ts` — `streamRequest` générique (envoi et
  régénération partagent la lecture SSE), `regenerateMessageStream`,
  `api.setLeaf`, `api.deleteMessage`. `client/src/hooks/useChat.ts` refactorisé :
  `runTurn` pilote envoi et régénération, actions `send(content, parentId)`,
  `switchLeaf`, `regenerate`, `removeMessage`, exposition de `flat` (toutes
  branches) pour les compteurs. Logique SSE pure extraite dans
  `client/src/hooks/sse-turn.ts` (`applySseEvent`).
- UI : `client/src/components/MessageActions.tsx` — ligne d'actions DESIGN.md sous
  chaque bulle (visible au survol, toujours visible sous 768 px) : compteur
  `‹ n/total ›` mono avec flèches (seulement s'il y a plusieurs branches), copier,
  éditer (user), régénérer (assistant), supprimer avec confirmation indiquant le
  nombre de messages du sous-arbre. `MessageBubble.tsx` : mode édition (textarea +
  annuler/envoyer, Échap annule) ; `ChatPage.tsx` : câblage des actions et calcul
  de la position de branche (`siblingsOf`) et du sous-arbre (`subtreeIds`).
- Tests : `server/src/conversations/branches.test.ts` (12 tests : descente leaf +
  404/400, contexte et frères de la régénération, 3 régénérations = 4 frères
  navigables, réponse automatique `POST /messages/:id/reply` après suppression
  d'une réponse sans frère + 400/404, suppression latérale / sans frère / racine
  / propriété, scénario d'acceptation « édition du 2e message » branche 2/2 avec
  suite intacte en 1/2, édition du premier message). Helpers de test extraits
  dans `server/src/conversations/test-utils.ts`. Total : **64 tests**.
- Vérifié : `npm run typecheck` et `npm test` passent (64 tests, 5 fichiers) ;
  `npm run build` OK.
- Ajustements post-phase 05 :
  - Compteur de branches : à la dernière branche (ex. 2/2), la flèche `›` et la
    flèche droite du clavier **génèrent une nouvelle réponse** (comme « Régénérer
    la réponse ») au lieu d'être bloquées. Les messages utilisateur ne se
    régénèrent pas : leur flèche reste désactivée (le serveur refuse la
    régénération d'un message user).
  - Navigation clavier globale (`ChatPage.tsx`) : les flèches **←/→** naviguent
    entre les branches du message « actif » (dernier survolé ou contenant le
    focus) ; à la dernière branche d'une réponse assistant, **→ génère** une
    nouvelle version — on peut enchaîner les flèches sans re-cibler (l'ancre est
    un indice dans le fil : après changement de branche, le message à la même
    position est le frère atteint). Ignoré pendant le streaming et quand la
    saisie (textarea/champ) a le focus ; le compteur reste focusable au clavier
    (`tabIndex`, `role="group"`).
  - Curseur « clic » partout : règle globale `cursor: pointer` sur
    `button:not(:disabled)`, `a[href]`, `label[for]` (`index.css`, `@layer base`)
    — Tailwind v4 ne l'applique plus par défaut aux boutons ; voile du tiroir
    mobile (`Sidebar.tsx`) en `cursor-pointer` aussi.
  - Compteur de branches **toujours visible** dès qu'il y a plusieurs versions
    (`MessageActions.tsx`) : il sort du conteneur en `opacity-0` (l'opacité
    parent s'appliquant à toute la sous-arborescence) ; seules les actions
    (copier, éditer, régénérer, supprimer) restent au survol, toujours visibles
    sur mobile.
  - Réponse automatique après suppression : supprimer une réponse assistant
    **sans frère** fait remonter la feuille au message utilisateur parent, qui
    se retrouve sans réponse. Nouvelle route `POST /api/messages/:id/reply`
    (`branches.ts`) : insère un assistant **enfant** du message user et stream
    la réponse (400 si le message visé n'est pas un user, 404 si pas au
    propriétaire). Côté client (`useChat.ts`), après suppression, si la feuille
    est un message utilisateur sans enfant, la réponse est régénérée
    automatiquement (`replyToMessageStream`, même flux SSE, stoppage possible).

## Fait — phase 04 (chat avec streaming)
- `server/src/llm.ts` : appel streaming à `{LLM_BASE_URL}/chat/completions`
  (`streamChatCompletion`, lecture du flux SSE amont, extraction de `content` et
  `reasoning_content`, annulation par `AbortSignal`) ; appel non streamé
  (`completeOnce`, pour le titre) ; `LlmError` porte un message français affiché
  tel quel ; `trimToTokenBudget` retire les plus anciens messages du chemin quand
  le contexte estimé (caractères / 4) dépasse 100 000 tokens.
- `POST /api/conversations/:id/messages` (`server/src/conversations/messages.ts`) :
  message user enfant de `parentId` (défaut : `current_leaf_id`), message assistant
  `streaming`, puis relais SSE des 6 événements (`user_message`, `assistant_start`,
  `delta`, `reasoning`, `done`, `error`) ; met `current_leaf_id` et `updated_at` à
  jour ; contexte = chemin du message jusqu'à la racine (`pathToRoot`) + prompt système.
- Stop : le client annule le fetch ; le serveur détecte la fermeture via
  `reply.raw.on("close")` (avec `writableEnded` encore faux) et annule l'appel au
  modèle — la réponse partielle est enregistrée `status='stopped'`.
- Erreur du modèle (serveur éteint, HTTP != 200, flux coupé) : `status='error'`,
  événement `error` avec message français, serveur stable (testé).
- Titre automatique (`server/src/conversations/title.ts`) : après la première
  réponse, appel non streamé, écriture via `UPDATE ... WHERE title IS NULL`
  (jamais par-dessus un renommage) ; échec silencieux.
- Logique d'arbre déplacée dans `shared/src/tree.ts` (`pathToRoot`, `siblingsOf`,
  `deepestLatestLeaf`, `subtreeIds`, `TreeNode`) pour que le client et le serveur
  partagent la même logique ; `server/src/tree.ts` ne fait que réexporter.
  Types partagés ajoutés : `SseEvent`, `SendMessageBody`,
  `ConversationDetailDTO.current_leaf_id`.
- Client : `sendMessageStream` (`client/src/api.ts`, `fetch` + `ReadableStream`,
  événements `data:` séparés par `\n\n`) ; `useChat` (`client/src/hooks/useChat.ts`,
  liste plate optimiste + feuille courante, traite les 6 événements, recharge le
  détail serveur et rafraîchit la barre latérale à la fin de chaque flux, coupe un
  flux en cours au changement de conversation ou au démontage).
- Composants : `Markdown.tsx` (react-markdown + remark-gfm, coloration highlight.js
  thème github-dark, bouton copier sur les blocs de code, code inline `bg-raised`),
  `MessageBubble.tsx` (user à droite / assistant à gauche, bloc `réflexion/`
  repliable fermé par défaut, curseur `▍` clignotant pendant le streaming, marqueur
  « la réponse a échoué »), `Composer.tsx` (pill DESIGN.md, textarea qui s'agrandit
  jusqu'à 8 lignes, Entrée envoyer / Maj+Entrée nouvelle ligne, bouton rond blanc
  flèche-haut → bouton carré stop pendant le streaming).
- `ChatPage.tsx` : fil = chemin depuis la feuille courante, colonne centrée
  `max-w-[760px]`, en-tête mono `└── titre`, défilement automatique collé en bas
  sauf si l'utilisateur est remonté (> 80 px), bannière d'erreur fermable au-dessus
  de la barre de saisie, états chargement / erreur de chargement / conversation vide.
- Tests : `server/src/conversations/messages.test.ts` (9 tests : événements SSE,
  persistance, stop partiel `stopped`, erreur modèle `error`, titre automatique,
  titre non écrasé, contexte multi-tours, 404/401/400) + `mock-model.ts` (faux
  serveur llama.cpp configurable). Total : 45 tests.
- Vérifié : `npm run typecheck` et `npm test` passent (45 tests) ; `npm run build` OK ;
  bout en bout contre le vrai llama.cpp : réponse affichée fragment par fragment
  (reasoning compris), titre automatique posé (« Demande de salutation en trois mots »),
  contexte retenu au tour suivant (« Quelle est ma couleur préférée ? » → « Vert sapin. ») ;
  `npm run dev` démarre sans erreur (Vite 5173 + serveur 3000).

## Fait — phase 03 (conversations et barre latérale)
- Routes CRUD (`server/src/conversations/routes.ts`) : `GET /api/conversations` (liste triée
  par `updated_at` décroissant), `POST /api/conversations` (201), `PATCH /:id` (renommage,
  titre 1–200 caractères validé par zod, 400 sinon), `DELETE /:id` (200 `{ok:true}`),
  `GET /:id` (conversation + tous ses messages en liste plate, `ConversationDetailDTO`).
- Propriété systématique : toutes les requêtes SQL filtrent par `user_id`
  (`server/src/db/conversations.ts`, requêtes préparées) ; une conversation d'un autre
  utilisateur renvoie 404 `{error:"Conversation introuvable."}` — jamais 403 (pas de
  fuite d'existence). 401 si pas de session (hook d'authentification).
- Le renommage rafraîchit aussi `updated_at` (la liste est triée par date de modification).
- DTO partagés ajoutés à `@chat-local/shared` : `ConversationDTO`, `MessageDTO`,
  `ConversationDetailDTO`, `RenameConversationBody`.
- Client : routeur minimal maison (`client/src/router.ts`, `usePathname` + `navigate`,
  aucune dépendance supplémentaire) ; URL `/c/:id` pour la conversation courante.
- Barre latérale (`client/src/components/Sidebar.tsx` + `ConversationItem.tsx`) : label
  mono `conversations/`, bouton « nouvelle conversation », liste en arborescence `└──`
  façon DESIGN.md, renommage en place (Entrée valide, Échap annule) et suppression avec
  confirmation dans l'interface (« cette conversation ? » — aucun `confirm()` natif) ;
  pied de liste avec nom d'utilisateur + déconnexion.
- `client/src/pages/ChatPage.tsx` : disposition barre latérale + zone principale ; sous
  768 px la barre latérale devient un tiroir superposé (bouton menu, bouton de fermeture,
  voile cliquable) ; bannière d'erreur en français ; la zone principale affiche un
  repère « N message(s) » en attendant la phase 04.
- `client/src/api.ts` : helpers fetch typés + `RequestError` (status + message français
  du serveur) ; `client/src/hooks/useConversations.ts` : liste + mutations.
- Tests d'intégration (`server/src/conversations/routes.test.ts`, 11 tests) : CRUD
  complet, liste triée, titre vide/sur-longueur 400, isolation entre deux utilisateurs
  (404 sur lecture/renommage/suppression de la conversation de l'autre), 401 sans session.
- Vérifié : `npm run typecheck` et `npm test` passent (36 tests) ; `npm run build` OK ;
  flux complet contrôlé dans un navigateur : création (URL `/c/:id`), renommage en place,
  suppression avec confirmation, persistance après rechargement ; un second utilisateur
  (« bob ») ne voit pas les conversations d'« alice » et obtient « Conversation introuvable. »
  en ouvrant son URL ; tiroir hors champ sous 768 px et statique au-dessus (`md:`).
- Utilisateurs de test supprimés de `data/app.db` après les vérifications.

## Fait — phase 02 (authentification)
- Routes `/api/auth/register|login|logout|me` (`server/src/auth/routes.ts`) :
  username 3–32 caractères, mot de passe 8 minimum (validation zod, messages français) ;
  hash `bcryptjs` (10 rounds) ; session en base, cookie `sid` httpOnly, sameSite=lax,
  sans `secure`, durée 30 jours ; l'inscription est refusée (403) si `ALLOW_REGISTER=false`.
- Hook `preHandler` (`server/src/auth/guard.ts`) : toutes les routes `/api/*` hors
  `/api/auth/*` et `/api/health` exigent une session valide (401 sinon) et remplissent
  `request.user` ; sur `/api/auth/*` et `/api/health`, le cookie est lu s'il existe
  (sans bloquer), ce qui permet à `GET /api/auth/me` de renvoyer l'utilisateur courant.
- Accès base : `server/src/db/users.ts` et `server/src/db/sessions.ts` (requêtes
  préparées uniquement) ; purge des sessions échues au démarrage du serveur.
- DTO partagés dans `@chat-local/shared` : `UserDTO` (jamais le hash), `ApiError`,
  `AuthCredentials`, `HealthResponse`.
- Client : `AuthProvider` + `useAuth` (`client/src/auth/AuthContext.tsx`) qui appelle
  `/api/auth/me` au chargement (un rechargement garde la session) ; page
  connexion/inscription (`client/src/pages/AuthPage.tsx`, style DESIGN.md : carte
  `--panel`, titres mono, bascule login ↔ register) ; redirection vers la page de
  connexion si non connecté ; en-tête avec nom d'utilisateur + bouton déconnexion.
- Erreurs en français affichées telles quelles par l'API : « Identifiants invalides. »
  (même message pour un compte inconnu — pas d'énumération), « Ce nom d'utilisateur est
  déjà pris. », « Le mot de passe doit contenir au moins 8 caractères. », etc.
- Tests d'intégration (`server/src/auth/routes.test.ts`, 9 tests) : inscription,
  doublon 409, mot de passe court 400, ALLOW_REGISTER=false 403, connexion, mauvais
  mot de passe = même réponse qu'un compte inconnu, session conservée puis détruite au
  logout, `/api/health` public, route protégée 401 sans cookie, cookie inconnu 401.
- Vérifié : `npm run typecheck` et `npm test` passent (25 tests) ; flux complet contrôlé
  dans un navigateur : création de compte → session conservée au rechargement →
  déconnexion → erreur « Identifiants invalides. » sur mauvais mot de passe →
  reconnexion OK ; hash bcrypt seul en base, aucun mot de passe en clair dans les logs.

## Fait — phase 01 (squelette, configuration, base de données)
- npm workspaces `server`, `client`, `shared` ; scripts racine `dev`, `build`, `start`,
  `typecheck`, `test` (tout en scripts npm, cross-platform).
- `.env.example` + configuration serveur (`server/src/config.ts`) validée avec zod ;
  `.env` facultatif à la racine du dépôt, les variables d'environnement priment.
- Fastify écoute sur HOST:PORT ; route `GET /api/health` → `{ok:true}` ;
  `@fastify/cookie` et `@fastify/multipart` déjà enregistrés ; arrêt propre (SIGINT/SIGTERM).
- Système de migrations (`server/src/db/index.ts`, table `_migrations`, transactions) +
  `001_init.sql` avec tout le schéma de AGENTS.md (users, sessions, conversations,
  messages, attachments, index, `ON DELETE CASCADE`).
- `server/src/tree.ts` : `pathToRoot`, `siblingsOf`, `deepestLatestLeaf`, `subtreeIds`
  (fonctions pures, détection de cycles) + 16 tests vitest (branches multiples,
  suppression, feuille la plus récente, départage à date égale).
- Client Vite + React + Tailwind v4 : variables de couleur et polices du DESIGN.md
  (Inter + JetBrains Mono via `@fontsource`, aucun CDN) ; écran « chat-local/ » +
  résultat de `/api/health` (proxy Vite `/api` → serveur).
- `.gitignore` (node_modules, dist, data, .env).
- Vérifié : `npm run build && npm start` sert le client sur http://localhost:3000 et crée
  `data/app.db` avec toutes les tables ; `npm run dev` affiche « ok » depuis l'API.

## Reste
- Vérifications humaines :
  - Glisser-déposer : faire glisser une image **n'importe où** dans une
    conversation (sur les messages, la barre latérale, l'en-tête) → la
    surface de dépôt apparaît, l'image est jointe au message (vignette),
    l'envoi passe par `POST /api/uploads`. Lâcher une image **hors** de la
    fenêtre ou un fichier non image → pas de navigation du navigateur,
    message d'erreur clair. Le collage (presse-papiers) et le bouton
    `ImagePlus` marchent toujours.
  - Comptes admin : page admin → section « administrateurs/ » : promouvoir un
    compte normal (il accède alors à `/admin` et au bouton Shield), le
    retirer (confirmation ✓/✗) ; le **dernier** admin ne peut pas être retiré
    (bouton désactivé + 400 côté serveur). **Recherche** par nom d'utilisateur
    (filtre instantané, message « aucun compte ne correspond »). **Ban** :
    bannir un compte (1 h / 1 j / 7 j ou durée libre en minutes) → badge
    `banni/` avec la date en infobulle ; ce compte ne peut plus rien faire
    (403 « Compte banni jusqu'au… » partout, connexion refusée) et revient
    tout seul à l'échéance ; « lever le ban » rétablit l'accès. **Suppression**
    (✓/✗) : le compte et tout ce qui dépend de lui disparaissent (impossible
    de supprimer son propre compte ni le dernier admin). **Dates** : chaque
    ligne affiche `créé le <date heure> · vu le <date heure>` (ou « jamais
    vu ») — la « dernière utilisation » se met à jour au plus une fois par
    minute ; visiter le site avec un compte puis regarder la page admin.
    Redémarrer le serveur
    avec `ADMIN_USERNAMES` renseigné : les comptes ajoutés depuis la page
    admin **gardent** leur droit (semis, plus de rétrogradation automatique).
    Retirer un nom de `ADMIN_USERNAMES` ne démet plus personne (c'est la page
    admin qui gère).
  - Phase 12 : mettre `ADMIN_USERNAMES=mickael` (ou un autre compte) dans
    le `.env` puis redémarrer le serveur ; le bouton `Shield` apparaît dans
    les barres latérales. Créer un profil (p. ex. llama.cpp local ou
    Ollama), le tester, détecter ses modèles, l'activer avec un modèle :
    **le tour suivant, dans n'importe quelle conversation** (ancienne ou
    nouvelle), passe par ce modèle (vérifier via les logs du serveur ou la
    réponse). Recharger la page admin : le champ clé est vide, placeholder
    « ••• définie ». Supprimer le profil actif : repli `.env` sans coupure.
    Côté utilisateur normal : aucun bouton admin, aucun choix de modèle,
    l'indicateur `modèle/` suit le modèle actif. Passe visuelle 375 px de la
    page admin. Avec un vrai Ollama (sans `reasoning_content`, sans
    timings) : streaming, stop et affichage corrects, aucun bloc vide.
   - Phase 13 (convertisseur, routes serveur) : activer
     « convertisseur d'image » depuis `/admin` → section « outils/ », puis
     vérifier les deux routes (ex. via une requête multipart ou l'interface
     réseau) : une conversion PNG → JPEG/WebP/AVIF/TIFF/GIF/BMP/ICO, un SVG,
     un fichier > 25 Mo (413), un fichier non image (415). **Vérification
     manuelle du HEIC/HEIF** : `heic-convert` ne sait pas encoder, ce format
     n'est donc pas testable automatiquement — convertir un vrai `.heic` à la
     main. Vérifier aussi qu'aucun fichier n'apparaît dans `data/` ni dans le
     dossier temporaire après des conversions.
   - Phase 14 (convertisseur, client) : dans `/outils` (outil activé), ajouter
     des images par **collage**, **glisser-déposer** (calque `déposer/` visible
     pendant le survol, pas de navigation du navigateur) et **sélecteur** ;
     dépasser 50 fichiers ou 25 Mo → seuls les fichiers en cause sont refusés
     (bannière). Changer format/qualité → les estimations se recalculent seules
     (~300 ms, « calcul… »), le total du lot est affiché ; une ligne convertie
     affiche « avant → réel » avec bouton Télécharger actif, **rien ne se
     télécharge sans clic** ; changer un réglage après conversion → « à
     reconvertir » et téléchargement désactivé ; un fichier en échec affiche son
     erreur sans bloquer les autres ; deux `photo.png` → `photo.jpg` et
     `photo-2.jpg`. Passe visuelle 375 px (réglages et liste empilés).
    - Phase 15 (ZIP, registre, sidebar) : convertir plusieurs images puis
      « Tout télécharger (ZIP) » → un `images-converties.zip` propre,
      fabriqué côté navigateur (aucune requête supplémentaire au serveur) ;
      le bouton est grisé tant qu'aucune image convertie à jour n'existe ;
      changer un réglage après conversion → le ZIP n'inclut que les images
      à jour. Sidebar `/outils` : la liste affiche les outils activés et le
      clic défile vers l'outil ; désactiver l'outil dans `/admin` → il
      disparaît de la sidebar et de la page. Vérifier aussi l'interrupteur
      admin dans les deux états (rond bien dans le bouton).
    - Phase 16 (convertisseur images → PDF) : activer « convertisseur images →
      PDF » depuis `/admin` → section « outils/ », puis dans `/outils` :
      ajouter des images par **collage**, **glisser-déposer** et **sélecteur**
      (chaque image crée sa page) ; un fichier illisible (ex. `.heic`) affiche
      un message clair sans bloquer les autres. Vérifier dans l'onglet réseau
      qu'**aucune image ni aucun PDF ne transite par le serveur**. Réordonner
      les pages par les miniatures ; déplacer une image d'une page à l'autre ;
      déposer une image sur « Nouvelle page » ; redimensionner par les poignées
      (proportions verrouillées, case à cocher) ; aligner ; changer format,
      orientation, marges, fond. Changer résolution/qualité → « calcul… » puis
      « ≈ poids » (~500 ms) ; préréglages « impression / équilibré / allégé ».
      « Télécharger le PDF » désactivé sans image, actif sinon ; **rien ne se
      télécharge sans clic** ; le PDF téléchargé correspond à l'aperçu et pèse
      moins quand la résolution est réduite. Recharger la page → tout repart de
      zéro. Passe visuelle 375 px (réglages dans le tiroir).
    - Phase 17 (multi-images par page) : déposer **plusieurs fichiers d'un
      coup sur une feuille** → ils s'empilent tous sur cette page (indication
      « déposer sur la page/ » pendant le survol, calque `déposer/` masqué) ;
      déposer hors feuille → une page par image ; sélectionner une image puis
      « premier plan / arrière-plan » (barre d'outils) → l'ordre change dans
      l'aperçu, les miniatures **et** le PDF téléchargé ; déposer une image
      (dnd-kit) par-dessus une autre d'une page l'y ajoute sans toucher aux
      autres ; le poids estimé se recalcule et le téléchargement reste au
      clic.
  - Post-phase 11 : dans une discussion RP, le sélecteur de persona affiche
    bien le nom du persona choisi (y compris le persona par défaut choisi
    explicitement) ; éditer un message de l'assistant (premier message ou
    réponse intermédiaire) le modifie uniquement dans cette discussion (le
    premier message du personnage, dans l'éditeur de personnage, reste
    inchangé), la suite du fil est conservée et aucune réponse n'est
    déclenchée ; **en mode chat, aucun crayon n'apparaît sur les réponses de
    l'assistant** (régénération uniquement).
  - Post-phase 11 (nouveautés RP) : dans une discussion RP, envoyer un message
    **vide** (bouton envoyer cliquable à vide) fait continuer l'histoire sans
    qu'aucun message utilisateur n'apparaisse ; les `*actions*` tapées dans un
    message utilisateur RP s'affichent en italique gris sans étoiles (le texte
    reste brut en base) ; en mode chat, l'envoi vide est toujours refusé.
  - Phase 11 : passe visuelle à 375 px de la discussion RP (en-tête, avatars,
    tiroir de barre latérale) ; parcours complet : édition, régénération,
    branches et suppression dans une discussion RP ; changement de persona puis
    vérification de l'avatar et du contexte envoyé au modèle.
  - Phase 10 : parcours complet dans un navigateur — créer un personnage
    (avec avatar), l'ouvrir, lancer une discussion, gérer personas et
    instructions ; passe visuelle à 375 px.
  - Phase 06 : reconnaissance d'image réelle avec llama.cpp lancé avec
    `--mmproj`.
  - Phase 07 : passe visuelle à 375 px de large (aucun débordement),
    indicateurs clavier (Ctrl/Cmd+K, Échap), indicateur `modèle/` avec et sans
    llama.cpp.
  - Page paramètres : changer son mot de passe puis se reconnecter avec le
    nouveau ; supprimer un compte jetable et vérifier la connexion ensuite.
  - Recherche : taper dans la zone « rechercher… » (titre et contenu des
    messages), vider le champ pour retrouver la liste complète.
  - Jauge de contexte : vérifier qu'elle monte après chaque réponse, qu'elle
    suit les changements de branche et passe en rouge près de la limite.

## Décisions prises
- Outils (socle) — un outil « existe » s'il figure au **registre du code**
  (`server/src/tools/registry.ts`, `KNOWN_TOOLS`) : ce sont les développeurs
  qui ajoutent les outils, pas les admins. La base ne stocke que l'**état
  d'activation** (`tool_states`, une ligne par outil activé, upsert) : absent
  = désactivé, donc **désactivé par défaut**. « Désactivé = invisible » est
  appliqué côté serveur : `GET /api/tools` (page `/outils`) ne renvoie que
  les activés, la page n'a aucune logique de filtrage. Le registre est vide
  pour l'instant (choix utilisateur « socle seulement ») : la section admin
  « outils/ » affiche « aucun outil défini » et attend le premier outil.
- Phase 12 — `ADMIN_USERNAMES` est un **semis** des comptes admin au
  démarrage quand la liste est non vide (les noms listés passent admin) ;
  **aucune rétrogradation automatique**, car la gestion des droits se fait
  depuis la page administration (`PATCH /api/admin/users/:id`) : la base est
  la source de vérité, le `.env` ne sert qu'amorcer les premiers admins.
  (Première version : la liste rétrogradait aussi les autres — abandonné dès
  que la page admin permet d'ajouter des admins, sinon ils seraient démis à
  chaque redémarrage.) L'inscription consulte la même liste : un compte
  nommé naît admin.
- Phase 12 — le **dernier administrateur actif** ne peut être ni rétrogradé,
  ni banni, ni supprimé (400 côté serveur, boutons désactivés côté client) :
  on ne peut jamais se retrouver sans compte admin. Les comptes **bannis ne
  comptent pas** comme admins actifs (ils ne peuvent rien faire). Se
  rétrograder soi-même est permis s'il reste un autre admin (la page
  redirige alors vers `/`) ; on ne peut jamais se bannir ni se supprimer
  soi-même.
- Phase 12 — le **ban est temporaire et auto-expirant** (`users.banned_until`,
  horodatage ms) : pas de statut « banni » persistant à réinitialiser — le
  hook d'authentification compare l'horodatage à l'heure courante, donc un ban
  échu libère le compte automatiquement. La connexion refuse un compte banni
  **après** vérification des identifiants (pas d'énumération). Aucune session
  n'est détruite au ban : la garde 403 suffit, et lever le ban rend l'accès
  sans nouveau login.
- Phase 12 — la **dernière utilisation** est tracée par le hook
  d'authentification (`users.last_seen_at`, migration `005_user_last_seen.sql`)
  et non déduite de l'historique : une simple visite (même sans message)
  compte. Écriture **bornée à une par minute** par compte (sinon chaque
  requête — polling compris — ferait un `UPDATE` SQLite). Les comptes bannis
  ne sont pas tracés. Les comptes existants démarrent à « jamais vu »
  (aucune donnée devinée) : la valeur apparaît dès leur première visite.
- Phase 12 — la sélection est relue à **chaque appel au modèle** (aucun
  cache) : le changement de l'admin s'applique au tour suivant, partout, y
  compris aux conversations existantes et à l'indicateur `modèle/`. Le nom du
  modèle est toujours envoyé dans le corps de la requête — compatible du mode
  routeur llama.cpp (`--models-dir`, sans `-m`) comme d'Ollama.
- Phase 12 — les helpers admin vivent dans `client/src/admin-api.ts` (et non
  dans `api.ts`, déjà au-dessus de la limite de 250 lignes d'AGENTS.md) ;
  `api.ts` exporte son `request` générique pour les réutiliser.
- Phase 12 — la clé API n'est jamais renvoyée au client (seul `hasApiKey`)
  ni loguée ; à la modification, une clé **vide ou absente la conserve**
  (placeholder « ••• définie », jamais la valeur réelle pré-remplie).
- Phase 12 — « tester la connexion » renvoie toujours 200 avec le résultat
  (`{ok:true}` / `{ok:false, error}`) : c'est un diagnostic affiché, pas une
  erreur HTTP. « détecter les modèles » renvoie 502 si la probe échoue.
- Post-phase 11 — le sélecteur de persona s'appuie sur le `persona_id` **brut**
  de la conversation (exposé dans le détail) et non sur le persona résolu :
  un persona par défaut choisi explicitement s'affiche par son nom, « par
  défaut » ne veut plus dire « aucun choix ». Le choix explicite reste un
  choix figé : si le persona par défaut change ensuite dans les réglages, la
  discussion continue d'utiliser celui qu'elle avait choisi.
- Post-phase 11 — l'édition d'un message de l'assistant se fait **en place**
  (`PATCH /api/messages/:id`, réservé au rôle assistant **d'une discussion
  RP**) plutôt qu'en nouveau frère : corriger une réponse (premier message
  compris) ne crée pas de branche et ne déclenche pas de réponse ; les
  messages suivants restent en place et le modèle verra la version corrigée au
  tour suivant. Le premier message global du personnage
  (`characters.first_message`) n'est jamais touché — la modification ne
  concerne que la discussion courante. En mode chat, pas de crayon sur les
  réponses (régénération uniquement) ; le serveur refuse aussi le PATCH hors
  RP (400). Les messages utilisateur gardent l'édition « nouveau frère +
  réponse » et le bouton « Régénérer » reste disponible sur chaque réponse
  assistant.
- Post-phase 11 — l'envoi **vide** en RP est un « continue » assumé : aucun
  message utilisateur n'est inséré, la réponse reprend la feuille courante
  (l'histoire continue là où elle s'est arrêtée). Le choix est fait côté
  serveur (la conversation RP est connue de la route) ; en mode chat le refus
  400 d'origine est conservé. Le modèle reçoit le contexte existant sans
  nouveau message user ; aucun titre automatique n'est déclenché par la
  continuation.
- Post-phase 11 — les `*actions*` de l'utilisateur en RP sont rendues par une
  transformation **ciblée sur les astérisques** (`RpText`, regex locale
  `/(?<!\*)\*([^*]+)\*(?!\*)/g` → `<em>` `--muted`) et non par un markdown
  complet : le reste du texte (liens, dièses, backticks…) reste préservé tel
  quel, sans surprise de rendu. Le contenu est stocké et envoyé brut — le
  modèle voit les astérisques, comme dans les exemples de dialogues.
- Accès réseau local : le serveur écoute déjà sur `0.0.0.0:3000` (défaut
  `HOST`, aucun `.env` nécessaire) ; `client/vite.config.ts` passe
  `server.host: true` pour exposer le dev server aux autres PC du réseau :
  **http://\<ip-de-la-machine\>:5173** en dev (`/api` proxifié vers le serveur)
  ou **http://\<ip-de-la-machine\>:3000** en production (`npm start`, sert
  l'API et le client compilés dans un seul processus). Pare-feu Windows :
  `node.exe` déjà autorisé en entrant (profil Public — le réseau Ethernet est
  en profil Public ; TCP/UDP, tous ports). Vite accepte par défaut les
  requêtes adressées à une adresse IP (pas besoin de `allowedHosts`).
- Role play (phase 11) : `ChatPage` bascule en mode RP **uniquement** si le
  détail de la conversation renvoie `character` — mêmes endpoints et même
  logique d'arbre que le chat, zéro duplication. La jauge de contexte vit dans
  l'en-tête RP (à côté du sélecteur de persona) pour ne pas le recouvrir ; en
  mode chat elle reste en absolu en haut à droite. Placeholder de barre
  latérale pendant le chargement du détail (évite le flash de la barre de chat
  sur une discussion RP). En mode RP, Ctrl/Cmd+K et « nouvelle discussion »
  créent une discussion du personnage ; supprimer la discussion courante
  ramène à la page du personnage. Sans persona enregistré, l'avatar utilisateur
  des bulles retombe sur l'initiale du nom d'utilisateur.
- Role play (phase 10) : l'éditeur de personnage est un **modal** (pas de page
  dédiée) ; « nouvelle discussion » appelle directement l'API puis navigue vers
  `/c/:id` (le rendu RP de la discussion est la phase 11) ; les réglages RP ont
  une page dédiée `/roleplay/reglages` (comme `/parametres`) plutôt qu'un modal,
  avec la barre latérale RP accessible depuis la galerie et la page personnage.
  `DEFAULT_RP_INSTRUCTIONS` vit désormais dans `shared` (source unique pour le
  bouton « rétablir le texte par défaut »).
- Role play (phase 09) : `PATCH /api/conversations/:id` avec `personaId`
  refuse les conversations non-RP (400) et les personas d'autrui (404) ;
  `personaId: null` est accepté pour revenir au persona par défaut. Le
  `persona` du détail de conversation vaut `null` quand l'utilisateur n'a
  aucun persona (le repli « nom d'utilisateur » ne concerne que le contexte
  envoyé au modèle, pas l'API).
- Role play (phase 08) : aucune décision non tranchée par l'utilisateur n'a
  été prise en son absence ; les propositions par défaut (premier message
  éditable comme n'importe quel message, titre automatique réutilisé) sont
  appliquées. Personas : plusieurs par utilisateur, un seul par défaut,
  **aucun persona auto-créé** — le premier créé devient le défaut.
- `@chat-local/shared` compile vers `dist` (types `.d.ts` + JS) ; serveur et client
  l'importent depuis là. Les scripts racine `dev`, `build`, `typecheck` compilent `shared`
  en premier.
- Les migrations `.sql` sont recopiées dans `dist` par `server/scripts/copy-migrations.mjs`
  (tsc ne copie pas les non-TS) ; le runner les cherche à côté de son code, en `src` comme
  en `dist`.
- `npm run dev` = `scripts/dev.mjs` (script Node, pas de dépendance supplémentaire) :
  compile `shared`, puis lance tsx et Vite en parallèle.
- Tailwind v4 via `@tailwindcss/vite` ; palette du DESIGN.md exposée à Tailwind par
  `@theme inline` au-dessus des variables `:root` (utilitaires `bg-bg`, `text-muted`, …).
- Vite 8 écoute sur `localhost` (IPv6) : en dev, ouvrir http://localhost:5173.
- vitest restreint à `src/**/*.test.ts` (`server/vitest.config.ts`) pour ne pas exécuter
  les tests compilés dans `dist`.
- Dépendances installées en majeures courantes : fastify 5, zod 4, better-sqlite3 13,
  React 19, Vite 8, Tailwind 4, TypeScript épinglé en 5.9 (pas la 7 native, plus risquée).
- Le hook d'authentification attache `request.user` partout y compris sur `/api/auth/*`
  (sans exiger de session sur ces routes) : `GET /api/auth/me` renvoie alors l'utilisateur
  courant, ou 401 si le cookie est absent/invalide.
- Login : hash bcrypt comparé même quand l'utilisateur n'existe pas, et message
  d'erreur identique — pas d'énumération de comptes.
- Pas de react-router : routeur minimal maison (`client/src/router.ts`) car aucune
  dépendance supplémentaire n'est autorisée sans demande ; la sélection vit dans l'URL.
- Isolation multi-utilisateur appliquée en SQL (`WHERE id = ? AND user_id = ?`) :
  404 uniforme, jamais 403 (on ne confirme pas l'existence d'une conversation).
- `DELETE /api/conversations/:id` renvoie 200 `{ok:true}` (pas 204) pour garder un corps
  JSON homogène avec le reste de l'API.
- `lucide-react` installé (autorisé par AGENTS.md) pour les icônes de la barre latérale ;
  coloration du code en phase 04 avec `highlight.js` (et non shiki) : déjà installé,
  plus léger, thème github-dark importé depuis `node_modules` (aucun CDN).
- Flux SSE sortant : `reply.hijack()` + écritures directes sur `reply.raw` (Fastify
  ne gère pas le streaming incrémental). Détection de déconnexion du client :
  `reply.raw.on("close")` avec `writableEnded` encore faux — sous Node 26,
  `request.raw.on("close")` se déclenche à la consommation de la requête, pas à la
  déconnexion (piège corrigé en cours de phase 04).
- Logique d'arbre dans `/shared` (et non dupliquée) : `pathToRoot` sert à la fois au
  serveur (contexte envoyé au modèle) et au client (fil affiché) ; `server/src/tree.ts`
  réexporte pour ne pas changer les imports existants.
- Titre automatique : `max_tokens` 512 au lieu des 30 prévus par la phase — avec un
  modèle de raisonnement, tout le budget part en `reasoning_content` et `content`
  reste vide (`finish_reason: "length"`, vérifié contre qwen4-35b-a3b) ; 512 laisse
  la place au raisonnement + à la réponse courte, et l'échec reste silencieux.
- Lecture SSE côté client : `fetch` + `ReadableStream` (pas `EventSource`, qui ne
  supporte pas POST) ; les chunks non parseables sont ignorés, les lignes `data:`
  sont découpées sur les `\n\n`.
- `useChat` tient une liste plate optimiste (les événements SSE arrivent en direct)
  et recharge le détail de la conversation depuis le serveur à chaque fin de flux
  (vérité serveur : feuille, statut `stopped`, titre) ; un `activeIdRef` évite les
  mises à jour obsolètes après un changement de conversation.
- Phase 05 — `parentId` de `POST /messages` : absent = enfant de la feuille
  courante, `null` = frère de niveau racine (édition du premier message). Le type
  `SendMessageBody.parentId?: string | null` porte cette distinction.
- Phase 05 — la logique SSE d'envoi et de régénération vit dans une seule fonction
  (`streamAssistantReply`) : la régénération réutilise exactement le même protocole
  (mêmes événements, même stop, même erreur), sans l'événement `user_message`.
- Phase 05 — suppression latérale : `leafAfterDeletion` conserve la feuille
  courante si elle est hors du sous-arbre supprimé, pour que supprimer une branche
  inactive ne déplace pas le fil affiché.
- Phase 05 — le client calcule compteurs de branches et tailles de sous-arbre
  (`siblingsOf`, `subtreeIds` de `/shared`) sur la liste plate complète, sans
  requête supplémentaire ; les fonctions pures lèvent sur message inconnu, d'où
  les `try/catch` défensifs dans `ChatPage`.
- Phase 05 — copie presse-papiers via `navigator.clipboard` sans repli `execCommand`
  (site en HTTP sur le réseau local : l'API peut être indisponible, l'échec est
  silencieux).
- Phase 06 — la limite de 10 Mo est appliquée par la route (`readBounded` +
  `truncated`) et non par `@fastify/multipart` (`throwFileSizeLimit: false`),
  pour renvoyer un 413 JSON français compréhensible au lieu de l'erreur
  technique du plugin.
- Phase 06 — l'édition d'un message avec images re-téléverse les images
  conservées côté client (copies indépendantes par message frère) ; alternative
  retenue plutôt que le partage d'une même ligne `attachments` entre frères,
  qui rendrait la suppression d'un message destructrice pour l'autre branche.
- Phase 06 — `GET /api/uploads/:id` passe par le garde d'authentification
  existant (cookie `sid`) : les balises `<img>` du navigateur l'envoient
  automatiquement, aucune route publique par id n'est nécessaire.
- Phase 06 — le garde d'authentification draine le corps de la requête avant de
  répondre 401 (`request.raw.resume()`) : sinon une requête multipart refusée
  laisse la connexion keep-alive à moitié parsée et `app.close()` (tests) ou la
  fermeture serveur traîne jusqu'au délai d'en-têtes.
- Phase 07 — le statut du modèle passe par le serveur (`GET /api/model-status`,
  délai 3 s) et non par un appel direct du navigateur à `/v1/models` (règle
  AGENTS.md) ; la route ne renvoie jamais d'erreur (indicateur, pas d'alerte).
- Phase 07 — Échap : tiroir mobile d'abord, puis arrêt de la génération ;
  l'aperçu d'image intercepte Échap en phase capture (il se ferme sans arrêter
  une génération éventuelle). Ctrl/Cmd+K fonctionne partout, y compris dans la
  zone de saisie (pas de raccourci concurrent dans un textarea).
- Phase 07 — pas de refonte des couleurs/espacements : la palette et les
  composants de DESIGN.md étaient déjà en place (phases 01 → 06) ; la passe a
  porté sur les états manquants (infobulles), les états vides et les
  débordements sur écran étroit.
- Post-phase 07 — la page paramètres vit sous `/api/settings/*` (et non
  `/api/auth/*`) pour rester derrière le garde d'authentification sans
  l'exempter ; le changement de mot de passe ne ferme pas les autres sessions
  (usage familial sur réseau local, simplicité) et la suppression de compte
  exige le mot de passe + une confirmation explicite dans l'interface.
- Post-phase 07 — recherche : terme optionnel sur la route liste existante
  (`?q=`) plutôt qu'une route dédiée, recherche SQL `LIKE` simple (pas de
  FTS5 : suffisant pour un usage familial, `LOWER()` ne gère pas les accents
  en casse — « École » ne trouvera pas « école », acceptable en local),
  debounce côté client pour ne pas marteler le serveur à chaque frappe.
- Post-phase 07 — jauge de contexte : estimation volontairement identique à
  celle de la troncature (caractères / 4, images comprises via leur data
  URL) pour que la jauge reflète ce qui est réellement envoyé au modèle, pas
  un tokeniseur différent. Rafraîchie aux moments clés (conversation,
  branche, fin de génération) plutôt qu'en polling.