import { habitDe } from './garderobe';
import type { Compteur, Etat, Evenement, Icone, Membre } from './types';

/** Seize médailles, chacune en bronze, en argent puis en or. Elles ne se perdent jamais. */
export interface Medaille { id: string; nom: string; icone: Icone | 'cadeau'; seuils: [number, number, number]; info: (n: number) => string; valeur: (etat: Etat, m: Membre) => number }
export const RANGS = ['', 'bronze', 'argent', 'or'];
export const BONUS_MEDAILLE = [0, 20, 50, 120];

const famille = (...icones: Icone[]) => (etat: Etat, m: Membre) => etat.taches.reduce((s, x) => s + (icones.includes(x.icone) ? m.faites[x.id] ?? 0 : 0), 0);
const compteur = (c: Compteur) => (_: Etat, m: Membre) => m.compteurs?.[c] ?? 0;
const s = (n: number, mot: string) => `${n.toLocaleString('fr-FR')} ${mot}${n > 1 ? 's' : ''}`;
export const MEDAILLES: Medaille[] = [
  { id: 'taches', nom: 'Mains en or', icone: 'etoile', seuils: [20, 150, 600], info: (n) => `${s(n, 'tâche')} de l’agenda`, valeur: (_, m) => Object.values(m.faites).reduce((a, b) => a + b, 0) },
  { id: 'parfaites', nom: 'Journées parfaites', icone: 'etoile', seuils: [3, 20, 75], info: (n) => s(n, 'journée parfaite').replace('journée ', n > 1 ? 'journées ' : 'journée '), valeur: (_, m) => m.parfaites?.total ?? 0 },
  { id: 'points', nom: 'Gros compteur', icone: 'calcul', seuils: [500, 3000, 12000], info: (n) => `${s(n, 'point')} en tout`, valeur: (e, m) => e.frise.points[m.id] ?? 0 },
  { id: 'serie', nom: 'Sans relâche', icone: 'coeur', seuils: [5, 20, 60], info: (n) => `${n} jours de suite`, valeur: (_, m) => m.serie.record },
  { id: 'cuisine', nom: 'Grand chef', icone: 'casserole', seuils: [10, 60, 250], info: (n) => `${n} fois en cuisine`, valeur: famille('casserole', 'assiette') },
  { id: 'linge', nom: 'Linge tout propre', icone: 'linge', seuils: [5, 25, 80], info: (n) => `${n} fois le linge`, valeur: famille('linge', 'machine') },
  { id: 'proprete', nom: 'Maison qui brille', icone: 'balai', seuils: [10, 60, 200], info: (n) => `${n} coups de propre`, valeur: famille('balai', 'loque', 'bain', 'fenetre', 'poubelle', 'aspi', 'frigo') },
  { id: 'papiers', nom: 'Bureau rangé', icone: 'papier', seuils: [5, 25, 80], info: (n) => `${n} fois les papiers`, valeur: famille('papier', 'calcul', 'courrier') },
  { id: 'douceur', nom: 'Nid douillet', icone: 'lit', seuils: [10, 60, 250], info: (n) => `${n} lits, salons ou câlins`, valeur: famille('lit', 'canape', 'coeur') },
  { id: 'aides', nom: 'Coup de main', icone: 'outil', seuils: [3, 20, 75], info: (n) => `${s(n, 'tâche')} de l’autre`, valeur: compteur('aides') },
  { id: 'missions', nom: 'Défis relevés', icone: 'fenetre', seuils: [3, 15, 50], info: (n) => `${s(n, 'défi')} de la semaine`, valeur: compteur('missions') },
  { id: 'semaines', nom: 'En tête', icone: 'etoile', seuils: [1, 6, 20], info: (n) => `${s(n, 'semaine')} gagnée${n > 1 ? 's' : ''}`, valeur: (e, m) => e.palmares.filter((x) => x.gagnants.includes(m.id)).length },
  { id: 'habits', nom: 'Belle garde-robe', icone: 'linge', seuils: [8, 35, 90], info: (n) => `${n} habits`, valeur: (_, m) => m.habits.filter((h) => !['compagnon', 'personnage'].includes(habitDe(h)?.place ?? 'compagnon')).length },
  { id: 'amis', nom: 'Bande de copains', icone: 'coeur', seuils: [3, 12, 30], info: (n) => `${n} compagnons et personnages`, valeur: (_, m) => m.habits.filter((h) => ['compagnon', 'personnage'].includes(habitDe(h)?.place ?? '')).length },
  { id: 'cadeaux', nom: 'Grand cœur', icone: 'cadeau', seuils: [1, 8, 30], info: (n) => `${s(n, 'cadeau').replace(/s$/, 'x')} à l’autre`, valeur: compteur('cadeaux') },
  { id: 'coucous', nom: 'Petits mots', icone: 'courrier', seuils: [10, 60, 250], info: (n) => `${s(n, 'bulloji')}`, valeur: compteur('coucous') },
];
export const medailleDe = (id: string) => MEDAILLES.find((x) => x.id === id);
export const rangDe = (etat: Etat, m: Membre, x: Medaille) => { const v = x.valeur(etat, m); return x.seuils.filter((n) => v >= n).length; };
export const compter = (m: Membre, c: Compteur, n = 1) => { (m.compteurs ??= {})[c] = Math.max(0, (m.compteurs[c] ?? 0) + n); };

/** Donne les médailles qui viennent d'être gagnées. `tout` : sans rien dire, pour une partie déjà commencée. */
export function decerner(etat: Etat, evts: Evenement[] | null) {
  for (const m of etat.membres) {
    const l = (m.medailles ??= {});
    for (const x of MEDAILLES) {
      const rang = rangDe(etat, m, x);
      for (let r = (l[x.id] ?? 0) + 1; r <= rang; r++) {
        l[x.id] = r;
        if (!evts) continue;
        m.bulles += BONUS_MEDAILLE[r];
        if (r === 3) m.coffres = (m.coffres ?? 0) + 1;
        evts.push({ type: 'medaille', membre: m.id, id: x.id, rang: r });
      }
    }
  }
}
