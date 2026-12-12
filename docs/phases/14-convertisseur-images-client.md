# Phase 14 — Convertisseur d'images : interface (ajout, réglages, estimation)

Cœur de l'outil côté navigateur : ajout des images (trois façons obligatoires),
réglages, estimation du poids, liste des fichiers avec statuts et file de
conversion. Le ZIP « Tout télécharger » et l'intégration dans `/outils`
viennent en phase 15.

## À faire
- **Structure** (`client/src/tools/converter/`, fichiers < 250 lignes) :
  - `ImageConverterTool.tsx` — composant principal (monté par la page
    `/outils` quand l'outil est activé) ;
  - `useImageConverter.ts` — état et logique : liste des fichiers, réglages,
    marquage « à reconvertir », file de conversion (2–3 en parallèle) ;
  - `add-files.ts` — validation et dédoublonnage à l'ajout ;
  - `downloads.ts` — téléchargement **au seul clic** (un fichier, phase 14 ;
    ZIP phase 15).
- **Ajout des images — trois façons, toutes obligatoires** :
  - **Coller** (`Ctrl/Cmd+V`) : écoute `paste` tant que la page est ouverte,
    plusieurs images possibles depuis le presse-papiers ;
  - **Glisser-déposer** sur la page ; pendant le survol, calque
    semi-transparent, bordure pointillée couleur accent, label mono
    `déposer/` au centre ;
  - **Bouton / zone cliquable** ouvrant le sélecteur de fichiers
    (`multiple`, `accept="image/*"`).
  - Validation à l'ajout : **50 fichiers par lot**, **25 Mo par fichier**,
    types image uniquement ; refus clair par fichier concerné, les autres
    passent.
- **Réglages** (panneau unique, style DESIGN.md) :
  - format de sortie : sélecteur pour **tout le lot**, modifiable **par
    fichier** (défaut = choix du lot) ;
  - qualité : curseur 1–100 pour JPEG/WebP/AVIF ; **PNG : niveau de
    compression** ; GIF/TIFF/BMP/ICO : curseur **désactivé avec explication**
    (« ce format n'a pas de réglage de qualité ») ; case « sans perte » pour
    WebP et AVIF uniquement ;
  - redimensionnement facultatif : largeur **ou** hauteur maximale (px),
    proportions conservées ;
  - case « supprimer les métadonnées (EXIF) », **cochée par défaut** ;
  - transparence : vers JPEG/BMP, aplatir sur un fond dont la **couleur est
    choisie** (défaut blanc).
- **Estimation du poids** :
  - par fichier : « poids d'origine → poids estimé (−xx %) » ;
  - l'estimation vient de `POST …/estimate` (vraie taille d'encodage côté
    serveur, rien n'est conservé) ;
  - recalcul quand format, qualité ou redimensionnement changent, **délai
    300 ms** (debounce), indicateur « calcul… » pendant ce temps ;
  - **total du lot** affiché en bas.
- **Liste et statut** — chaque fichier est une ligne :
  miniature (via `createImageBitmap` / `URL.createObjectURL`), nom, format et
  dimensions d'origine, poids avant → après (estimé puis réel après
  conversion), statut (`en attente / calcul… / conversion… / terminé /
  erreur : <message>`), bouton retirer, bouton télécharger (actif seulement
  quand la ligne est convertie et à jour).
- **Conversion** :
  - boutons « Convertir tout » et « Convertir » par ligne ;
  - file côté client avec **2 à 3 conversions en parallèle** ;
  - nom de sortie : nom d'origine + nouvelle extension, **sans doublons**
    (`photo.png` → `photo.jpg` ; deux `photo.png` → `photo-2.jpg`…) ;
  - à la fin d'une conversion, le résultat reste **en mémoire** (Blob) : rien
    ne se télécharge tout seul (règle phase 15 également).
- **« À reconvertir »** : si un réglage (format, qualité, redimensionnement,
  aplatissement, EXIF) change **après** une conversion, la ligne passe en
  « à reconvertir » et son bouton télécharger est désactivé jusqu'à relance.
- **Téléchargement — uniquement sur clic** (rappel) : aucun téléchargement
  automatique, aucune fenêtre/pop-up ; le clic sur « Télécharger » déclenche
  un `<a download>` programmatique sur le Blob (geste utilisateur).
- **Tests** : la logique pure est extraite dans des modules testables
  (dédoublonnage des noms de sortie, validation des limits, calcul du
  « −xx % », règles de marquage « à reconvertir ») ; typecheck client.

## Critères d'acceptation
- J'ajoute des images par collage, par glisser-déposer (calque `déposer/`
  visible pendant le survol) et par le sélecteur ; au-delà de 50 fichiers ou
  25 Mo/fichier, seul le(s) fichier(s) en cause est/sont refusé(s).
- Je change le format ou la qualité : les estimations se recalculent seules
  (~300 ms, indicateur visible) ; le total du lot est affiché.
- Une ligne convertie affiche « poids avant → poids réel » et un bouton
  Télécharger actif ; **rien ne se télécharge sans clic**.
- Si je change un réglage après conversion, la ligne indique « à reconvertir »
  et son téléchargement est désactivé.
- Un fichier en échec affiche son erreur sans bloquer les autres.
- Style conforme à `docs/DESIGN.md` (labels mono, boutons carrés, accent
  bleu) ; passe visuelle 375 px.
- `npm run typecheck` et `npm test` passent.