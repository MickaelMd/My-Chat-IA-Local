# Phase 15 — Convertisseur d'images : ZIP, intégration `/outils`, finitions

Dernière phase : le « Tout télécharger (ZIP) » (fabriqué **dans le navigateur**
avec `fflate`), le branchement de l'outil dans la page `/outils` via le socle
d'activation existant, et les finitions.

## À faire
- **Dépendance** : `fflate` côté `client` (autorisée) — ZIP uniquement côté
  navigateur ; le serveur ne génère **jamais** de ZIP.
- **Tout télécharger (ZIP)** (`client/src/tools/converter/downloads.ts`) :
  - bouton actif **seulement** si au moins une image est convertie et à jour ;
  - le ZIP ne se crée et ne se télécharge **qu'au clic** (aucun téléchargement
    automatique en fin de lot, aucune pop-up) ;
  - contenu : les fichiers convertis avec les noms de sortie déjà dédupliqués
    (`photo.jpg`, `photo-2.jpg`…) ;
  - `zip` asynchrone de `fflate` → Blob → `<a download>` au clic.
- **Intégration dans `/outils`** :
  - registre client minimal (`client/src/tools/registry.tsx`) : `id` d'outil →
    composant ; `image-converter` → `ImageConverterTool` ;
  - `ToolsPage.tsx` : pour chaque outil **activé** (`GET /api/tools`, déjà
    filtré serveur), rendu du composant associé ; un outil activé sans
    composant client affiche une carte « bientôt disponible » ; registre vide
    ou aucun outil activé = état vide existant (inchangé) ;
  - l'outil n'apparaît que s'il est **activé par l'admin** (section « outils/ »
    de `/admin`) — « désactivé = comme s'il n'existait pas » reste vrai pour
    l'outil concret.
- **Finitions** :
  - responsive : réglages et liste utilisables sous 768 px (tiroir latéral
    déjà géré par la page) ;
  - vérification manuelle des formats manquants en test : HEIC (décodage),
    SVG (rasterisation), AVIF animé, ICO multi-tailles ;
  - mise à jour de `docs/PROGRESS.md` (fait, décisions : ICO 256 px, première
    frame pour les images animées, limites 50/25 Mo) et de `README.md`
    (fonctionnalités + dépendances ajoutées).

## Critères d'acceptation
- « Tout télécharger (ZIP) » désactivé tant qu'aucune conversion n'est terminée
  et à jour ; au clic, un ZIP se télécharge avec les bons noms, sans doublon.
- Aucun téléchargement ni pop-up automatique, ni à la fin d'une conversion,
  ni à la fin du lot.
- L'outil visible sur `/outils` uniquement quand l'admin l'a activé ; désactivé
  = page à l'état vide.
- Les formats non couverts par les tests automatiques (HEIC, SVG, ICO
  complexes) ont été vérifiés à la main.
- `npm run typecheck`, `npm test` et `npm run build` passent ; `README.md` et
  `docs/PROGRESS.md` à jour.