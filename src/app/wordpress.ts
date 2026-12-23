/**
 * Version téléphone : la partie est gardée par l'extension WordPress, et les règles tournent ici.
 * Chaque écriture porte le numéro de version lu. Si l'autre a joué entre-temps, on relit et on rejoue l'action.
 */
import { annonces } from '../partage/annonces';
import {
  ajouterMembre, appliquer, autreDe, budgetRestant, dateDe, demanderVoeu, nouvelEtat, rafraichir, Refus, rendreVerdict,
  voeuxRestants, type Contexte, type ReponseGenie,
} from '../partage/regles';
import type { Action, Etat, Evenement, Teinte, Vue } from '../partage/types';

export const SERVEUR: string = import.meta.env.VITE_SERVEUR ?? '';
const CLE: string = import.meta.env.VITE_CLE ?? '';

interface Infos { v: number; moi: string; presents: string[]; genie: boolean; code: string | null; evts: Evenement[]; doc?: string }
type Rep<T> = ({ ok: true; t: number } & T) | { ok: false; refus: string; statut?: number };

let v = -1;
let etat: Etat | null = null;
let infos: Omit<Infos, 'v' | 'evts' | 'doc'> = { moi: '', presents: [], genie: false, code: null };
let decalage = 0;
let jeton = '';
let onglet = '';
export function ouvrir(j: string, o: string) { if (j !== jeton) { v = -1; etat = null; } jeton = j; onglet = o; }

const maintenant = () => Date.now() + decalage;
const idNeuf = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (o) => o.toString(16).padStart(2, '0')).join('');
const contexte = (): Contexte => ({
  moi: infos.moi, maintenant: maintenant(), id: idNeuf, hasard: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
});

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
  const e = structuredClone(etat!);
  rafraichir(e, t);
  return {
    ...e, moi: infos.moi, maintenant: t, presents: infos.presents, genieActif: infos.genie, budgetRestant: budgetRestant(e, t),
    voeuxRestants: voeuxRestants(e, infos.moi, t), codeInvitation: e.membres.length < 2 ? infos.code : null,
  };
}
function retenir(i: Infos) {
  if (i.v < v) return;
  const { v: nv, evts: _e, doc, ...reste } = i;
  infos = reste;
  if (doc) { etat = JSON.parse(doc) as Etat; v = nv; }
}

// Une chose à la fois : deux appuis rapides ne se marchent pas dessus.
let file: Promise<unknown> = Promise.resolve();
const aSonTour = <T>(f: () => Promise<T>) => { const p = file.then(f, f); file = p.catch(() => undefined); return p; };

const lire = async () => {
  const r = await envoyer<Infos>('etat', { v });
  if (r.ok) retenir(r);
  return r;
};
async function changer<T>(f: (e: Etat, ctx: Contexte) => { evts: Evenement[]; valeur: T }): Promise<Rep<{ evts: Evenement[]; valeur: T }>> {
  if (!etat) { const r = await lire(); if (!r.ok) return r; }
  const manques: Evenement[] = []; // ce que l'autre a fait entre-temps, à montrer aussi
  for (let essai = 0; essai < 6; essai++) {
    const e = structuredClone(etat!);
    const { evts, valeur } = f(e, contexte());
    const r = await envoyer<{ conflit?: true } & Infos>('ecrire', { v, doc: JSON.stringify(e), evts, annonces: annonces(e, evts) });
    if (!r.ok) return r;
    if (!r.conflit) { etat = e; v = r.v; return { ok: true, t: r.t, evts: [...manques, ...evts], valeur }; }
    retenir(r);
    manques.push(...r.evts);
  }
  return { ok: false, refus: 'Vous jouez trop vite à deux ! Réessaie.' };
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
      const r = await lire();
      return r.ok ? { ok: true, vue: vue(), evts: r.evts } : r;
    }
    case 'action': {
      const r = await changer((e, x) => ({ evts: appliquer(e, c.action as Action, x), valeur: null }));
      return r.ok ? { ok: true, vue: vue(), evts: r.evts } : r;
    }
    case 'voeu': {
      const pose = await changer((e, x) => ({ evts: [], valeur: demanderVoeu(e, c.texte, x) }));
      if (!pose.ok) return pose;
      const voeu = pose.valeur;
      const moi = etat!.membres.find((m) => m.id === infos.moi)!;
      const r = await envoyer<{ reponse: ReponseGenie }>('genie', {
        texte: voeu.texte, de: moi.nom, autre: autreDe(etat!, moi.id)?.nom ?? '', bulles: moi.bulles,
        budget: budgetRestant(etat!, maintenant()), date: dateDe(maintenant()),
      }, 85_000);
      // Un vœu sans réponse ne compte pas.
      const fin = await changer((e) => {
        if (r.ok) rendreVerdict(e, voeu.id, r.reponse, maintenant()); else e.voeux = e.voeux.filter((w) => w.id !== voeu.id);
        return { evts: [], valeur: null };
      });
      if (!r.ok) return r;
      return fin.ok ? { ok: true, vue: vue(), id: voeu.id } : fin;
    }
    case 'invitation': {
      const r = await envoyer<{ code: string }>('inviter', { membre: c.membre });
      if (r.ok && !c.membre) infos.code = r.code;
      return r;
    }
  }
  return { ok: false, refus: 'Demande inconnue.' };
}
