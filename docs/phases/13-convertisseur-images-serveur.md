# Phase 13 — Convertisseur d'images : serveur (conversion locale, sans état)

Premier outil réel de la page `/outils` : un convertisseur d'images **entièrement
local**, sans IA, **sans aucune conservation côté serveur**. Le fichier arrive en
mémoire, est converti par `sharp` en mémoire, et le résultat part dans la réponse.
Dès la réponse envoyée, plus rien n'existe.

## Dépendances (autorisées par l'utilisateur)
- `server` : `sharp` (conversion ; binaires prébuildés Windows/macOS, aucune
  compilation), `heic-convert` (décodage HEIC/HEIF via libheif WASM),
  `bmp-js` (lecture/écriture BMP — sharp ne gère ni l'entrée BMP ni la sortie
  BMP). Types `bmp-js` : déclaration locale (`server/src/types/bmp-js.d.ts`),
  pas de paquet `@types`.
- `client` : `fflate` (ZIP, **phase 15**, côté navigateur uniquement).
- Aucune autre dépendance.

## Règles impératives (confidentialité)
- Routes **totalement sans état** : `toBuffer()` uniquement. **Interdits** :
  `saveRequestFiles()`, écriture disque (y compris `os.tmpdir()`), SQLite,
  cache, `/api/uploads`, dossier `data/uploads`.
- Les logs ne contiennent **ni nom ni contenu de fichier** : seul le log de
  requête Fastify par défaut (route, statut, durée) est autorisé.
- Le ZIP est fabriqué **dans le navigateur** (phase 15) ; le serveur ne génère
  aucun ZIP.
- Pas de session « porteuse » d'images : chaque requête renvoie son fichier.
- Les routes restent protégées par la session comme tout `/api/*` (hook
  d'authentification existant).

## Formats
- **Entrée** : JPEG, PNG, WebP, AVIF, GIF, TIFF, BMP (`bmp-js`), ICO
  (conteneur : on extrait le payload PNG ou BMP/DIB et on décode), SVG
  (rasterisé par sharp/librsvg), HEIC/HEIF (`heic-convert` → PNG → sharp).
- **Sortie** : JPEG, PNG, WebP, AVIF, GIF (image fixe), TIFF via sharp ;
  BMP via `bmp-js` (pixels bruts produits par sharp) ; ICO via un petit
  conteneur maison (PNG encapsulé ; si l'image dépasse 256 × 256, elle est
  réduite pour tenir dans 256 × 256 — décision à valider).
- GIF/WebP animés en entrée : première frame uniquement (documenté).
- Format non géré : erreur française claire par fichier, jamais bloquante.

## À faire
- **Registre** : entrée `{ id: "image-converter", label: "Convertisseur
  d'image", description: "…" }` dans `KNOWN_TOOLS` (`tools/registry.ts`).
  L'outil reste **désactivé par défaut** : l'admin l'active depuis `/admin`
  (socle existant).
- **Matrice des formats** (`tools/converter/formats.ts`) : entrées/sorties
  autorisées, mime ↔ extension, message d'erreur français par cas.
- **Pipeline de conversion** (`tools/converter/convert.ts`, fonctions quasi
  pures) : entrée `Buffer + ConvertOptions` → sortie `{ buffer, mime }`.
  - Redimensionnement facultatif : `fit: "inside"` avec `maxWidth`/`maxHeight`
    (proportions conservées, sans agrandissement).
  - Qualité : JPEG/WebP/AVIF 1–100 ; WebP/AVIF `lossless` possible ;
    PNG = niveau de compression (curseur 1–100 mappé sur la compression
    zlib/effort de sharp) ; GIF/TIFF/BMP/ICO : pas de qualité (curseur
    désactivé côté client).
  - Métadonnées : `stripMetadata` (coché par défaut) — par défaut sharp
    applique l'orientation EXIF puis ne conserve rien ; sinon
    `withMetadata()`.
  - Transparence : vers JPEG/BMP, aplatir sur `background` (défaut
    `#ffffff`) via `flatten({ background })`.
  - AVIF lent à l'encodage : accepté (conversion en mémoire, pas de stream).
- **ICO** (`tools/converter/ico.ts`) : lecture (extraction du plus grand
  payload PNG ou BMP/DIB) + écriture (en-têtes ICONDIR/ICONDIRENTRY + PNG).
- **Routes** (`tools/converter/routes.ts`, protégées par la session) :
  - `POST /api/tools/image-converter/estimate` — multipart : `file` +
    champ texte `options` (JSON `ConvertOptions`). Réponse `{ bytes }` :
    taille réelle de l'encodage avec ces réglages, **rien d'autre, rien de
    conservé**.
  - `POST /api/tools/image-converter/convert` — mêmes entrées. Réponse :
    **le fichier converti en binaire** (`Content-Type: image/<ext>`), pas de
    JSON. Une requête = un fichier : le client orchestre 2–3 conversions en
    parallèle et les erreurs sont isolées par fichier.
  - Erreurs : 400 options invalides / format de sortie inconnu, 413 > 25 Mo,
    415 format d'entrée non géré, 500 échec de décodage — tous avec message
    français, jamais le nom du fichier.
- **Limite multipart** : le plugin est actuellement borné à 10 Mo
  (`UPLOAD_MAX_BYTES`). Monter la limite du plugin à ~30 Mo **ou** passer des
  limites par requête (`request.file({ limits })` si supporté par
  `@fastify/multipart` v10) ; dans tous les cas `/api/uploads` garde sa
  borne propre de 10 Mo (`readBounded` + 413) — non-régression. Le
  convertisseur borne lui-même chaque fichier à 25 Mo (lecture bornée).
- **Types partagés** (`shared/src/index.ts`) : `ConvertOptions`
  `{ format, quality, lossless, maxWidth?, maxHeight?, stripMetadata,
  background? }`, `EstimateResponse { bytes }`, constantes des formats.
- **Tests** (`tools/converter/*.test.ts`, via `buildEnv` avec le registre
  injecté) :
  - 401 sans session ; 400/413/415 avec messages français ;
  - conversion PNG → JPEG/WebP/AVIF/TIFF/GIF (taille + mime vérifiés,
    re-décodage par sharp), redimensionnement, aplatissement sur fond
    coloré, EXIF supprimé vs conservé ;
  - BMP aller-retour (bmp-js), ICO aller-retour, estimation = taille exacte
    de l'encodage ;
  - **test confidentialité (exigé)** : après une estimation et une conversion,
    le dossier `data/` (DATA_DIR du test) est inchangé (mêmes noms, même
    nombre de fichiers) et **aucun nouveau fichier n'apparaît dans
    `os.tmpdir()`** (liste comparative avant/après) ;
  - non-régression : les 185 tests existants passent inchangés.
- HEIC : pas de fixture générable en test (heic-convert ne sait pas encoder) ;
  vérification manuelle par l'utilisateur.

## Critères d'acceptation
- `POST /api/tools/image-converter/convert` sur un PNG renvoie un JPEG
  lisible ; sur un HEIC/BMP/ICO/SVG, une image convertie ; sur un format
  inconnu, une erreur française claire — les autres fichiers du lot ne sont
  pas affectés (une requête = un fichier).
- L'estimation renvoie la taille exacte de l'encodage demandé ; rien n'est
  écrit nulle part.
- Vérifié par test : `data/` inchangé et `os.tmpdir()` sans nouveau fichier
  après estimation + conversion.
- Les logs ne mentionnent jamais un nom de fichier.
- `npm run typecheck` et `npm test` passent ; les 185 tests existants passent.