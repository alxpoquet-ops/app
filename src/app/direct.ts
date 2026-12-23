/**
 * Le direct : mon personnage bouge chez l'autre pendant que je le touche, et le sien chez moi.
 * Rien de tout ça n'entre dans la partie : c'est une simple pose, la dernière remplace la précédente.
 * Avec WordPress, on échange de petits messages, rapprochés seulement quand les deux sont là et que ça bouge.
 */
import { useEffect, useState } from 'preact/hooks';
import { habitDe, lookValide } from '../partage/garderobe';
import type { Look, Place, Tenue, Vue } from '../partage/types';
import type { Geste } from './trois/plateau';
import { echangerPose } from './wordpress';

interface Pose { a: number; g: [number, Geste] | null; t: Tenue | null; l: Look | null }
export interface EnDirect { tenue: Tenue | null; look: Look | null }

const mienne: Pose = { a: 0, g: null, t: null, l: null };
const RIEN: EnDirect = { tenue: null, look: null };
let sienne = RIEN;
const ecoutes = new Set<() => void>();
let moi = '', autre = '', la = false;
let envoye = '', envoyeA = 0, bougeA = 0, geste = -1, recue = '';
/** Envoi par la liaison permanente (l'autre serveur), si elle existe. */
let prise: ((texte: string) => void) | null = null;
let nouvelles: () => void = () => undefined;
const moteur = () => import('./trois/plateau');

const texte = () => JSON.stringify({ ...mienne, a: Math.round(mienne.a * 100) / 100 });
const ici = () => location.hash.replace(/^#\/?/, '').split('/')[0];
let touche = Date.now();
addEventListener('pointerdown', () => { touche = Date.now(); planifier(0); }, { passive: true });
addEventListener('hashchange', () => planifier(0));

function publier(p: Partial<Pose>) { Object.assign(mienne, p); planifier(0); }
/** Ce que je porte dans la cabine, même sans l'avoir acheté. null en sortant. */
export function montrerTenue(tenue: Tenue | null, look: Look | null = null) { publier({ t: tenue, l: look }); }
export function montrerGeste(cle: string, g: Geste) { if (cle === moi) publier({ g: [Date.now() % 1e9, g] }); }

/** À chaque nouvelle de la partie : qui est là ? */
export function suivre(vue: Vue, relire: () => void, envoi: typeof prise) {
  nouvelles = relire; prise = envoi;
  if (vue.moi !== moi) { moi = vue.moi; void moteur().then((m) => m.ecouter(moi, (a) => publier({ a }))).catch(() => undefined); }
  autre = vue.membres.find((m) => m.id !== moi)?.id ?? '';
  const avant = la; la = !!autre && vue.presents.includes(autre);
  if (!la && avant) oublier();
  if (la && !avant) { envoye = ''; planifier(0); }
}
function oublier() {
  recue = ''; bougeA = 0;
  void moteur().then((m) => m.orienter(autre, null)).catch(() => undefined);
  if (sienne !== RIEN) { sienne = RIEN; ecoutes.forEach((f) => f()); }
}

/** L'autre vient de bouger. `age` : depuis combien de temps, en millisecondes. */
export function recevoirPose(brut: string, age = 0) {
  // Sans nouvelles depuis un moment : son appli s'est fermée au milieu d'un geste.
  if (age > 25_000) { if (recue) oublier(); return; }
  if (brut === recue || !autre) return;
  let p: Partial<Pose>;
  try { p = JSON.parse(brut) ?? {}; } catch { return; }
  const premiere = !recue; recue = brut; bougeA = Date.now();
  const angle = typeof p.a === 'number' && Math.abs(p.a) < 1e4 ? p.a : 0;
  const [n, g] = Array.isArray(p.g) ? p.g : [-1, 'wave' as Geste];
  const neuf = n !== geste && !premiere && (g === 'wave' || g === 'jump'); geste = n;
  void moteur().then((m) => { m.orienter(autre, angle); if (neuf) m.animer(autre, g); }).catch(() => undefined);
  const tenue = p.t && typeof p.t === 'object' ? Object.fromEntries(Object.entries(p.t).filter(([place, id]) => habitDe(id)?.place === (place as Place))) as Tenue : null;
  const suite = { tenue, look: lookValide(p.l) };
  if (JSON.stringify(suite) !== JSON.stringify(sienne)) { sienne = suite; ecoutes.forEach((f) => f()); }
}
/** Le direct tourne et dit déjà quand la partie change : inutile de la relire souvent. */
export const veille = () => !prise && Date.now() - reponduA < 4000;
export function useDirect(): EnDirect {
  const [s, setS] = useState(sienne);
  useEffect(() => { const f = () => setS(sienne); f(); ecoutes.add(f); return () => { ecoutes.delete(f); }; }, []);
  return s;
}

// ---- Le rythme
let reponduA = 0;
let minuterie = 0, prevu = Infinity, enCours = false, absente = false;
function planifier(ms: number) {
  if (enCours || absente || !la || document.hidden) return;
  const quand = Date.now() + ms;
  if (quand >= prevu) return;
  clearTimeout(minuterie); prevu = quand; minuterie = window.setTimeout(() => void battre(), ms);
}
async function battre() {
  prevu = Infinity;
  if (!la || document.hidden) return;
  const t = texte();
  // Une cabine ouverte se rappelle à l'autre de temps en temps, pour ne pas passer pour une appli fermée.
  const aDire = t !== envoye || (!!mienne.t && Date.now() - envoyeA > 8000);
  if (prise) {
    if (aDire) { prise(t); envoye = t; envoyeA = Date.now(); }
    return planifier(aDire ? 70 : 8000);
  }
  const regarde = ['', 'duo', 'autre'].includes(ici());
  const calme = Date.now() - Math.max(touche, bougeA) > 60_000;
  if (!aDire && (!regarde || calme)) return planifier(mienne.t ? 8000 : 3000);
  enCours = true;
  const r = await echangerPose(aDire ? t : '');
  enCours = false;
  if (r === 'inconnu') { absente = true; return; } // extension du site trop ancienne : le reste marche sans
  if (r) {
    reponduA = Date.now();
    if (aDire) { envoye = t; envoyeA = Date.now(); }
    if (r.autre) recevoirPose(r.autre, r.age);
    if (r.change) nouvelles();
  }
  const vif = texte() !== envoye || Date.now() - bougeA < 4000;
  planifier(!r ? 4000 : vif ? 220 : ici() === 'autre' ? 900 : 1800);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { envoye = ''; planifier(0); } });
