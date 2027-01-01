/** Du personnage enregistré (positions dans des listes) aux modèles à afficher. */
import { BARBES, CHEVEUX, COIFFURES, COULEURS_DESSOUS, habitDe, PEAUX, SILHOUETTES, TETES, YEUX } from '../../partage/garderobe';
import type { Look, Place, Tenue as Porte } from '../../partage/types';
import type { Allure, Case, Tenue } from './bonhomme';

const CASES: Record<Place, Case> = { haut: 'top', bas: 'bottom', chaussures: 'shoes', tete: 'hat', visage: 'face', dos: 'back', compagnon: 'pet', personnage: 'perso' };
export const allureDe = (l: Look): Allure => ({
  corps: SILHOUETTES[l.silhouette].f, tete: TETES[l.tete].f, coiffure: COIFFURES[l.coiffure].f, barbe: BARBES[l.barbe].f, peau: PEAUX[l.peau], cheveux: CHEVEUX[l.cheveux], yeux: YEUX[l.yeux],
  dessous: l.dessous ? 2 : 1, couleurDessous: COULEURS_DESSOUS[l.couleurDessous],
});
export function tenueDe(t: Porte): Tenue {
  const r: Tenue = {};
  for (const [place, id] of Object.entries(t)) { const piece = id?.startsWith('objet:') ? { f: id.slice(6) } : habitDe(id)?.piece; if (piece) r[CASES[place as Place]] = piece; }
  return r;
}
