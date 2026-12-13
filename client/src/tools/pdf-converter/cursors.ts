/**
 * Curseurs personnalisés du convertisseur PDF (data-URI SVG — aucun CDN, tout
 * fonctionne hors ligne). Au survol d'une poignée de rotation, la main
 * « grab » laisse place à un **curseur de rotation façon Photoshop** : une
 * flèche courbe en cercle, blanche cerclée de sombre (lisible sur image
 * claire ou foncée). Repli sur « grab » si le navigateur ne prend pas en
 * charge les curseurs SVG.
 */

/** Flèche courbe : arc de 270° + pointe triangulaire (sens horaire). Chaque
 * trait est double — sombre épais en dessous, blanc dessus = liseré de
 * contraste sur n'importe quel fond. */
const ROTATE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
  '<path d="M 5.5 12 A 6.5 6.5 0 1 1 12 18.5" fill="none" stroke="#141414" stroke-width="4.5" stroke-linecap="round"/>' +
  '<path d="M 7.34 18.5 L 12.59 14.9 L 12.59 22.1 Z" fill="#141414"/>' +
  '<path d="M 5.5 12 A 6.5 6.5 0 1 1 12 18.5" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>' +
  '<path d="M 8.5 18.5 L 12 16.1 L 12 20.9 Z" fill="#ffffff"/>' +
  "</svg>";

/** Curseur de la poignée de rotation : flèche centrée sur le pointeur. */
export const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  ROTATE_SVG,
)}") 12 12, grab`;