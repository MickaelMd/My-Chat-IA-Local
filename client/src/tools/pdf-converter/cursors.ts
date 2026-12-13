/**
 * Curseurs personnalisés du convertisseur PDF (data-URI SVG — aucun CDN, tout
 * fonctionne hors ligne). La poignée de rotation affiche un **cercle** (pivot
 * avec point central) plutôt que la main « grab » : plus lisible pour une
 * rotation libre. Repli sur « grab » si le navigateur ne prend pas en charge
 * les curseurs SVG.
 */

/** Cercle blanc cerclé de sombre (lisible sur image claire ou foncée). */
const ROTATE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22">' +
  '<circle cx="11" cy="11" r="6.5" fill="none" stroke="#141414" stroke-width="4"/>' +
  '<circle cx="11" cy="11" r="6.5" fill="none" stroke="#ffffff" stroke-width="1.8"/>' +
  '<circle cx="11" cy="11" r="1.5" fill="#ffffff" stroke="#141414" stroke-width="0.8"/>' +
  "</svg>";

/** Curseur de la poignée de rotation : cercle centré sur le pointeur. */
export const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  ROTATE_SVG,
)}") 11 11, grab`;