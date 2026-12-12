import sharp from "sharp";

/**
 * Pipeline sharp fluide (instance `Sharp`). Le namespace de types de sharp
 * (`sharp.Sharp`) n'est pas accessible en tant que type via l'import par
 * défaut (sharp est un `export =` côté CJS) : on passe par le type de retour
 * de la fonction, qui est `sharp.Sharp` pour tous ses surcharges.
 */
export type SharpPipeline = ReturnType<typeof sharp>;