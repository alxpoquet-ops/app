/**
 * Version téléphone : la partie est gardée par l'extension WordPress, et les règles tournent ici.
 * Chaque écriture porte le numéro de version lu. Si l'autre a joué entre-temps, on relit et on rejoue l'action.
 */
import { annonces } from '../partage/annonces';
import {
  ajouterMembre, appliquer, budgetRestant, nouvelEtat, rafraichir, Refus, type Contexte,
} from '../partage/regles';
import type { Action, Etat, Evenement, Teinte, Vue } from '../partage/types';

export const SERVEUR: string = import.meta.env.VITE_SERVEUR ?? '';
const CLE: string = import.meta.env.VITE_CLE ?? '';

interface Infos { v: number; moi: string; presents: string[]; code: string | null; evts: Evenement[]; doc?: string }
type Rep<T> = ({ ok: true; t: number } & T) | { ok: false; refus: string; statut?: number };

let v = -1;
let etat: Etat | null = null;
let infos: Omit<Infos, 'v' | 'evts' | 'doc'> = { moi: '', presents: [], code: null };
let decalage = 0;
let jeton = '';
let onglet = '';
export function ouvrir(j: string, o: string) { if (j !== jeton) { v = -1; etat = null; enRoute = []; } jeton = j; onglet = o; }

// ---- La dernière partie connue reste sur le téléphone : l'appli s'ouvre dessus sans attendre le réseau
const GARDE = 'calecon.partie';
function garder() {
  try { localStorage.setItem(GARDE, JSON.stringify({ jeton, v, moi: infos.moi, code: infos.code, decalage, etat })); } catch { /* mémoire pleine : on fera sans */ }
}
export const effacer = () => localStorage.removeItem(GARDE);
export function reprendre(j: string, o: string): Vue | null {
  ouvrir(j, o);
  try {
    const g = JSON.parse(localStorage.getItem(GARDE) ?? 'null');
    if (g?.jeton !== j || !g.etat) return null;
    ({ v, etat, decalage } = g); infos = { moi: g.moi, presents: [], code: g.code };
    return vue();
  } catch { v = -1; etat = null; effacer(); return null; }
}

const maintenant = () => Date.now() + decalage;
const idNeuf = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (o) => o.toString(16).padStart(2, '0')).join('');
const contexte = (): Contexte => ({
  moi: infos.moi, maintenant: maintenant(), id: idNeuf, hasard: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
});
/** Le même contexte à chaque fois : rejouer une action redonne la même heure et les mêmes identifiants. */
function figer(): () => Contexte {
  const c = contexte(); const ids: string[] = [], des: number[] = [];
  return () => { let i = 0, j = 0; return { ...c, id: () => ids[i++] ??= idNeuf(), hasard: () => des[j++] ??= c.hasard() }; };
}
/** Les actions déjà montrées à l'écran, que le site n'a pas encore enregistrées. */
let enRoute: { action: Action; ctx: () => Contexte }[] = [];
/** La partie, avec ce qui est en route. */
function prevue(): Etat {
  const e = structuredClone(etat!);
  for (const r of enRoute) try { appliquer(e, r.action, r.ctx()); } catch { /* plus possible : la réponse du site le dira */ }
  return e;
}

async function envoyer<T>(op: string, corps: object = {}, delai = 15_000): Promise<Rep<T>> {
  try {
    // En texte simple : le navigateur n'a pas besoin d'une demande préalable à chaque échange.
    const r = await fetch(SERVEUR, {
      method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ op, jeton, onglet, ...corps }), signal: AbortSignal.timeout(delai),
    });
    const j = (await r.json()) as Rep<T>;
    if (typeof j?.ok !== 'boolean') throw new Error('réponse inattendue');
    if (j.ok) decalage = j.t - Date.now(); else j.statut = r.status;
    return j;
  } catch {
    return { ok: false, refus: 'Pas de réseau. Réessaie dans un instant.' };
  }
}

function vue(): Vue {
  const t = maintenant();
  const e = prevue();
  rafraichir(e, t);
  return {
    ...e, moi: infos.moi, maintenant: t, presents: infos.presents, budgetRestant: budgetRestant(e, t),
    codeInvitation: e.membres.length < 2 ? infos.code : null,
  };
}
function retenir(i: Infos) {
  const { v: nv, evts: _e, doc, ...reste } = i;
  infos = reste;
  if (doc) { etat = JSON.parse(doc) as Etat; v = nv; garder(); }
}

// Une chose à la fois : deux appuis rapides ne se marchent pas dessus.
let file: Promise<unknown> = Promise.resolve();
const aSonTour = <T>(f: () => Promise<T>) => { const p = file.then(f, f); file = p.catch(() => undefined); return p; };

const lire = async () => {
  const r = await envoyer<Infos>('etat', { v });
  if (r.ok) retenir(r);
  return r;
};
async function changer<T>(f: (e: Etat, ctx: Contexte) => { evts: Evenement[]; valeur: T }, ctx?: () => Contexte): Promise<Rep<{ manques: Evenement[]; evts: Evenement[]; valeur: T }>> {
  if (!etat) { const r = await lire(); if (!r.ok) return r; }
  const manques: Evenement[] = []; // ce que l'autre a fait entre-temps, à montrer aussi
  let coupures = 0;
  for (let essai = 0; essai < 6; essai++) {
    const e = structuredClone(etat!);
    const { evts, valeur } = f(e, ctx?.() ?? contexte());
    const doc = JSON.stringify(e);
    let r = await envoyer<{ conflit?: true } & Infos>('ecrire', { v, doc, evts, annonces: annonces(e, evts) }, 10_000);
    // Une petite coupure ne fait pas perdre l'action. Si seule la réponse s'était perdue, le site a déjà ce document.
    while (!r.ok && !r.statut && coupures++ < 2) {
      await new Promise((ok) => setTimeout(ok, 900 * coupures));
      r = await envoyer('ecrire', { v, doc, evts, annonces: annonces(e, evts) }, 10_000);
    }
    if (!r.ok) return r;
    if (!r.conflit || r.doc === doc) { etat = e; v = r.v; garder(); return { ok: true, t: r.t, manques, evts, valeur }; }
    retenir(r);
    manques.push(...r.evts);
  }
  return { ok: false, refus: 'Vous jouez trop vite à deux ! Réessaie.' };
}

/** La pose de chacun, hors de la file : elle ne touche pas à la partie. `change` : la partie a bougé, il faut la relire. */
export async function echangerPose(d: string): Promise<{ autre: string | null; age: number; change: boolean } | 'inconnu' | null> {
  const r = await envoyer<{ v: number; autre: string | null; age: number }>('direct', d ? { d } : {}, 6000);
  if (!r.ok) return r.statut === 400 ? 'inconnu' : null;
  return { autre: r.autre, age: r.age, change: r.v > v };
}

/**
 * Joue l'action tout de suite sur le téléphone, puis l'envoie. `tout` est à montrer sans attendre ;
 * `suite` donne la partie enregistrée, et seulement ce que l'autre a fait entre-temps.
 */
export function jouer(action: Action): { tout: { vue: Vue; evts: Evenement[] }; suite: Promise<{ ok: boolean; refus?: string; statut?: number; vue: Vue; evts: Evenement[] }> } | { refus: string } | null {
  if (!etat) return null;
  const r = { action, ctx: figer() };
  let evts: Evenement[];
  try { evts = appliquer(prevue(), action, r.ctx()); } catch (e) { if (e instanceof Refus) return { refus: e.message }; throw e; }
  enRoute.push(r);
  const suite = aSonTour(async () => {
    let s: { ok: boolean; refus?: string; statut?: number; manques?: Evenement[] };
    try { s = await changer((e, x) => ({ evts: appliquer(e, action, x), valeur: null }), r.ctx); } catch (e) { if (!(e instanceof Refus)) throw e; s = { ok: false, refus: e.message }; } finally { enRoute = enRoute.filter((x) => x !== r); }
    return { ok: s.ok, refus: s.refus, statut: s.statut, vue: vue(), evts: s.manques ?? [] };
  });
  return { tout: { vue: vue(), evts }, suite };
}

/** Même forme de réponses que l'autre serveur : les écrans ne voient pas la différence. */
export async function apiWordpress(chemin: string, c: any): Promise<any> {
  try {
    return await aSonTour(() => traiter(chemin, c));
  } catch (e) {
    if (e instanceof Refus) return { ok: false, refus: e.message };
    throw e;
  }
}
async function traiter(chemin: string, c: any): Promise<any> {
  const ctx = { ...contexte(), moi: '' };
  switch (chemin) {
    case 'maison': {
      const e = nouvelEtat(idNeuf(), ctx);
      ajouterMembre(e, c.nom, c.teinte as Teinte, ctx, c.look);
      return envoyer('creer', { cle: CLE, doc: JSON.stringify(e) });
    }
    case 'code': return envoyer('entrer', { code: c.code, sonde: true });
    case 'rejoindre': {
      let s: any = await envoyer('entrer', { code: c.code, sonde: true });
      if (!s.ok || s.reconnexion) return s.ok ? envoyer('entrer', { code: c.code }) : s;
      for (let essai = 0; essai < 6; essai++) {
        const e = JSON.parse(s.doc) as Etat;
        const m = ajouterMembre(e, c.nom, c.teinte as Teinte, ctx, c.look);
        const evts: Evenement[] = [{ type: 'arrivee', membre: m.id }];
        s = await envoyer('entrer', { code: c.code, v: s.v, doc: JSON.stringify(e), evts, annonces: annonces(e, evts) });
        if (!s.conflit) return s;
      }
      return { ok: false, refus: 'Réessaie dans un instant.' };
    }
    case 'etat': {
      const avant = JSON.stringify([v, infos]);
      const r = await lire();
      return r.ok ? { ok: true, vue: vue(), evts: r.evts, pareil: avant === JSON.stringify([v, infos]) } : r;
    }
    case 'action': {
      const r = await changer((e, x) => ({ evts: appliquer(e, c.action as Action, x), valeur: null }));
      return r.ok ? { ok: true, vue: vue(), evts: [...r.manques, ...r.evts] } : r;
    }
    case 'invitation': {
      const r = await envoyer<{ code: string }>('inviter', { membre: c.membre });
      if (r.ok && !c.membre) infos.code = r.code;
      return r;
    }
  }
  return { ok: false, refus: 'Demande inconnue.' };
}
