import { useEffect, useState } from 'preact/hooks';
import { recevoirPose, suivre, veille } from './direct';
import { habitDe, HABITS } from '../partage/garderobe';
import { attentesDe, autreDe, BONUS_DEFI, BONUS_MISSION, dateDe, direJour, medailleDe, missionDe, objectifDe, pointsDe, totalDe } from '../partage/regles';
import { cocher, gagner, pluie, saluer } from './effets';
import { son } from './sons';
import { coque } from './telephone';
import { apiWordpress, effacer, jouer, ouvrir, reprendre, SERVEUR } from './wordpress';
import type { Action, Evenement, Humeur, Look, Semaine, Teinte, Vue } from '../partage/types';

/** Tout ce que l'écran a besoin de savoir, et la liaison avec la maison. */
export interface Fete { type: 'niveau' | 'palier' | 'collection' | 'champion' | 'validee' | 'objectif' | 'cadeau' | 'parfait' | 'medaille'; evt: Evenement | ({ type: 'champion' } & Semaine) }
interface Magasin {
  jeton: string | null;
  vue: Vue | null;
  enLigne: boolean;
  fetes: Fete[];
  message: { texte: string; erreur?: boolean; action?: { nom: string; faire: () => void } } | null;
  bulloji: { humeur: Humeur; de: string } | null;
  installer: (() => void) | null;
}

const CLE = 'calecon.jeton';
const onglet = crypto.randomUUID();
const m: Magasin = { jeton: localStorage.getItem(CLE), vue: null, enLigne: true, fetes: [], message: null, bulloji: null, installer: null };
if (SERVEUR && m.jeton) m.vue = reprendre(m.jeton, onglet);
const abonnes = new Set<() => void>();
const changer = (p: Partial<Magasin>) => { Object.assign(m, p); abonnes.forEach((f) => f()); };

export function useMagasin(): Magasin {
  const [, refaire] = useState({});
  useEffect(() => {
    const f = () => refaire({});
    abonnes.add(f);
    f();
    return () => { abonnes.delete(f); };
  }, []);
  return m;
}

// ---- Messages en bas d'écran
let finMessage = 0;
export function dire(texte: string, plus: { erreur?: boolean; action?: { nom: string; faire: () => void } } = {}) {
  clearTimeout(finMessage);
  changer({ message: { texte, ...plus } });
  finMessage = window.setTimeout(() => changer({ message: null }), plus.action ? 6000 : 3500);
}
export const fermerMessage = () => changer({ message: null });
export const finFete = () => changer({ fetes: m.fetes.slice(1) });

// ---- Échanges
type Reponse<T> = ({ ok: true } & T) | { ok: false; refus: string };
export async function api<T = {}>(methode: string, chemin: string, corps?: unknown): Promise<Reponse<T>> {
  if (SERVEUR) {
    if (m.jeton) ouvrir(m.jeton, onglet);
    const r = await apiWordpress(chemin, corps ?? {});
    if (!r.ok && r.statut === 401 && m.jeton) oublier();
    return r;
  }
  try {
    const r = await fetch(`/api/${chemin}`, {
      method: methode,
      headers: { 'Content-Type': 'application/json', ...(m.jeton ? { Authorization: `Bearer ${m.jeton}` } : {}) },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
    const j = (await r.json()) as Reponse<T>;
    if (r.status === 401 && m.jeton) oublier();
    return j;
  } catch {
    return { ok: false, refus: 'Pas de réseau. Réessaie dans un instant.' };
  }
}

let ouvert = false;
/** Appli fermée, on a raté ça : à l'ouverture, on le raconte quand même. */
const RATTRAPE = new Set<Evenement['type']>(['validee', 'habitOffert', 'offerte', 'reponse', 'collection', 'palier', 'confie', 'parfait', 'medaille']);
/** Gagnés par moi pendant que l'appli était fermée, quand l'autre a validé. */
const MIENS = new Set<Evenement['type']>(['palier', 'collection', 'parfait', 'medaille']);
/** `sur` : false tant que le site n'a pas répondu. On montre l'action, et le bilan attendra. */
function recevoir(vue: Vue, evts: Evenement[], sur = true) {
  // Une réponse lente ne doit pas effacer un état plus récent. Avec WordPress, tout arrive déjà dans l'ordre.
  if (SERVEUR || !m.vue || vue.maintenant >= m.vue.maintenant) changer({ vue });
  if (sur) bilan(vue);
  if (!ouvert) evts = sur ? evts.filter((e) => RATTRAPE.has(e.type) && !('membre' in e && e.membre === vue.moi && !MIENS.has(e.type))) : evts;
  if (sur) ouvert = true;
  raconter(vue, evts);
}
function bilan(vue: Vue) {
  suivre(vue, () => void relever(), prise ? (t) => { if (prise?.readyState === 1) prise.send(`d${t}`); } : null);
  // Le résultat de la semaine passée s'affiche une fois sur chaque téléphone.
  const fini = vue.palmares[0];
  if (fini && localStorage.getItem('calecon.champion') !== fini.debut) {
    localStorage.setItem('calecon.champion', fini.debut);
    changer({ fetes: [...m.fetes, { type: 'champion', evt: { type: 'champion', ...fini } }] });
  }
  // L'objectif de la semaine se fête une fois, même s'il a été atteint pendant que l'appli était fermée.
  const but = objectifDe(vue);
  if (pointsDe(vue, vue.moi) < but) { if (localStorage.getItem('calecon.objectif') === vue.semaine.debut) localStorage.removeItem('calecon.objectif'); }
  else if (vue.membres.length > 1 && localStorage.getItem('calecon.objectif') !== vue.semaine.debut) {
    localStorage.setItem('calecon.objectif', vue.semaine.debut);
    changer({ fetes: [...m.fetes, { type: 'objectif', evt: { type: 'objectif', membre: vue.moi, objectif: but } }] });
  }
  // Pareil pour les tâches validées pendant ce temps : on le raconte à l'ouverture.
  const total = totalDe(vue, vue.moi), niveau = vue.membres.find((x) => x.id === vue.moi)!.niveauVu;
  const [vu, niveauVu] = (localStorage.getItem('calecon.vu') ?? `${total} ${niveau}`).split(' ').map(Number);
  if (!ouvert && total > vu && vue.membres.length > 1) {
    dire(`Pendant ton absence : +${total - vu} points validés !`); son('fete'); pluie(90);
    if (niveau > niveauVu) changer({ fetes: [...m.fetes, { type: 'niveau', evt: { type: 'niveau', membre: vue.moi, niveau, habits: HABITS.filter((h) => h.niveau && h.niveau > niveauVu && h.niveau <= niveau).map((h) => h.id) } }] });
  }
  localStorage.setItem('calecon.vu', `${total} ${niveau}`);
}
function raconter(vue: Vue, evts: Evenement[]) {
  const nom = (id: string) => vue.membres.find((x) => x.id === id)?.nom ?? '';
  for (const e of evts) {
    if (e.type === 'niveau' && e.membre === vue.moi) changer({ fetes: [...m.fetes, { type: 'niveau', evt: e }] });
    if (e.type === 'palier') { if (e.membre === vue.moi) changer({ fetes: [...m.fetes, { type: 'palier', evt: e }] }); else dire(`${nom(e.membre)} arrive à ${e.seuil} points et gagne ${e.bons > 1 ? `${e.bons} bons` : 'un bon'}`); }
    if (e.type === 'objectif' && e.membre !== vue.moi) dire(`${nom(e.membre)} atteint l’objectif de la semaine !`);
    if (e.type === 'collection') { if (e.membre === vue.moi) changer({ fetes: [...m.fetes, { type: 'collection', evt: e }] }); else dire(`${nom(e.membre)} complète une collection !`); }
    if (e.type === 'habit' && e.membre !== vue.moi) dire(`${nom(e.membre)} s’offre « ${habitDe(e.id)?.nom} »`);
    if (e.type === 'habitOffert' && e.a === vue.moi) changer({ fetes: [...m.fetes, { type: 'cadeau', evt: e }] });
    if (e.type === 'fait' && e.membre === vue.moi) {
      const g = attentesDe(vue, vue.moi).at(-1);
      dire(`Bravo ! ${autreDe(vue, vue.moi)?.nom} doit valider « ${e.texte} »`, { action: g && { nom: 'Annuler', faire: () => void agir({ type: 'geste.annuler', id: g.id }) } });
      navigator.vibrate?.(30);
      cocher();
    }
    if (e.type === 'fait' && e.membre !== vue.moi) {
      const ids = attentesDe(vue, e.membre).map((g) => g.id);
      son('coucou'); navigator.vibrate?.([40, 60, 40]);
      dire(ids.length > 1 ? `${nom(e.membre)} a fait ${ids.length} tâches` : `${nom(e.membre)} a fait « ${e.texte} »`, { action: { nom: 'Valider', faire: () => void agir({ type: 'geste.valider', ids, oui: true }) } });
    }
    if (e.type === 'confirme' && e.a === vue.moi) {
      const quoi = e.noms.length > 1 ? `${e.noms.length} tâches` : `« ${e.noms[0]} »`;
      if (e.oui) { gagner(e.points, e.bulles); navigator.vibrate?.([30, 40, 30]); dire(`${nom(e.membre)} valide ${quoi} : +${e.points} points !${e.bulles < e.points ? ' Plafond de bulles atteint.' : ''}`); }
      else dire(`${nom(e.membre)} n’a pas validé ${quoi}. Parlez-en !`);
    }
    if (e.type === 'confirme' && e.membre === vue.moi) dire(e.oui ? `C’est validé : +${e.points} points pour ${nom(e.a)}` : 'La tâche redevient à faire');
    if (e.type === 'gain' && e.membre === vue.moi && vue.membres.length < 2) {
      const geste = vue.journal.find((x) => x.type === 'tache' && x.membre === vue.moi);
      dire(`+${e.points} pour ${e.texte.toLowerCase()}${e.bulles < e.points ? '. Plafond de bulles atteint' : ''}`, {
        action: geste && { nom: 'Annuler', faire: () => void agir({ type: 'geste.annuler', id: geste.id }) },
      });
      navigator.vibrate?.(30);
      cocher(); gagner(e.points, e.bulles);
    }
    if (e.type === 'duel') { if (e.membre === vue.moi) reussir('Défi du jour gagné', BONUS_DEFI); else dire(`${nom(e.membre)} gagne le défi du jour`); }
    if (e.type === 'mission') { if (e.membre === vue.moi) reussir(`« ${missionDe(e.id)?.nom} » réussi`, BONUS_MISSION); else dire(`${nom(e.membre)} réussit un défi de la semaine`); }
    if (e.type === 'bulloji' && e.de !== vue.moi) {
      changer({ bulloji: { humeur: e.humeur, de: e.de } });
      navigator.vibrate?.([40, 60, 40]);
      son('coucou'); saluer(e.humeur, { x: innerWidth / 2, y: innerHeight * .4 }, 28);
      setTimeout(() => changer({ bulloji: null }), 2600);
    }
    if (e.type === 'accord' && e.membre !== vue.moi) dire(`${nom(e.membre)} te demande : ${e.carte.titre}`);
    if (e.type === 'reponse' && e.membre !== vue.moi) dire(e.oui ? `C’est oui pour ${e.carte.titre} !` : `${nom(e.membre)} ne veut pas. Propose autre chose !`);
    if (e.type === 'aValider') { if (e.membre === vue.moi) dire(`C’est parti ! ${vue.membres.find((x) => x.id !== vue.moi)?.nom ?? 'L’autre'} doit valider`); else { son('coucou'); navigator.vibrate?.([40, 60, 40]); } }
    if (e.type === 'validee' && e.membre !== vue.moi) { if (e.oui) changer({ fetes: [...m.fetes, { type: 'validee', evt: e }] }); else dire(`${nom(e.membre)} dit « pas maintenant ». Ton bon reste à toi.`); }
    if (e.type === 'offerte' && e.a === vue.moi) changer({ fetes: [...m.fetes, { type: 'cadeau', evt: e }] });
    if (e.type === 'parfait') { if (e.membre === vue.moi) changer({ fetes: [...m.fetes, { type: 'parfait', evt: e }] }); else dire(`${nom(e.membre)} réussit une journée parfaite !`); }
    if (e.type === 'medaille') { if (e.membre === vue.moi) changer({ fetes: [...m.fetes, { type: 'medaille', evt: e }] }); else dire(`${nom(e.membre)} gagne la médaille « ${medailleDe(e.id)?.nom} »`); }
    if (e.type === 'coffre' && e.membre !== vue.moi) dire(`${nom(e.membre)} ouvre un coffre : ${e.habit ? `« ${habitDe(e.habit)?.nom} »` : e.bon ? 'un bon' : `${e.bulles} bulles`}`);
    if (e.type === 'confie' && e.a === vue.moi) { son('coucou'); navigator.vibrate?.([40, 60, 40]); dire(`${nom(e.de)} te confie « ${e.texte} » : ${direJour(e.date, dateDe(vue.maintenant)).toLowerCase()}`); }
    if (e.type === 'arrivee') dire(`${nom(e.membre)} a rejoint la maison`);
  }
}

/** Un défi réussi se fête sans arrêter ce qu'on fait. */
function reussir(quoi: string, bulles: number) {
  dire(`${quoi} : +${bulles} bulles !`); son('fete'); pluie(100); navigator.vibrate?.([30, 50, 30, 50, 60]);
}

export async function agir(action: Action): Promise<Evenement[] | null> {
  // Avec WordPress, les règles sont dans le téléphone : on montre le résultat sans attendre. Le bon à gratter et le coffre, eux, attendent leur vrai tirage.
  if (SERVEUR && m.jeton && action.type !== 'bon.gratter' && action.type !== 'coffre.ouvrir') {
    ouvrir(m.jeton, onglet);
    const j = jouer(action);
    if (j && 'refus' in j) { dire(j.refus, { erreur: true }); return null; }
    if (j) {
      recevoir(j.tout.vue, j.tout.evts, false);
      void j.suite.then((s) => {
        if (s.statut === 401) return oublier();
        if (!s.ok) { changer({ vue: s.vue }); dire(s.statut || !/réseau/.test(s.refus ?? '') ? s.refus! : 'Pas de réseau : ce n’est pas enregistré. Réessaie dans un instant.', { erreur: true }); } else recevoir(s.vue, s.evts);
      });
      return j.tout.evts;
    }
  }
  const r = await api<{ vue: Vue; evts: Evenement[] }>('POST', 'action', { action, onglet });
  if (!r.ok) { dire(r.refus, { erreur: true }); return null; }
  recevoir(r.vue, r.evts);
  return r.evts;
}
// ---- Direct : la prise se ferme quand l'appli passe en arrière-plan (les notifications prennent le relais)
let prise: WebSocket | null = null;
let essais = 0;
let relance = 0;
let enCours = false;
let dernierAppui = Date.now();
addEventListener('pointerdown', () => { dernierAppui = Date.now(); });
/** Sans liaison permanente : l'appli demande les nouvelles toutes les 3 s, moins souvent si personne n'y touche. */
async function relever() {
  if (enCours) return;
  enCours = true;
  const r = await api<{ vue: Vue; evts: Evenement[]; pareil?: boolean }>('GET', 'etat').catch(() => ({ ok: false, refus: '' }) as const).finally(() => { enCours = false; });
  if (!m.jeton || document.hidden) return;
  if (r.ok) { essais = 0; if (!m.enLigne) changer({ enLigne: true }); if (!r.pareil || !ouvert || r.vue.maintenant - m.vue!.maintenant > 30_000) recevoir(r.vue, r.evts); } else if (++essais > 1) changer({ enLigne: false });
  clearTimeout(relance);
  relance = window.setTimeout(brancher, essais ? Math.min(20_000, 1500 * 2 ** essais) : Date.now() - dernierAppui > 90_000 ? 10_000 : veille() ? 8000 : 3000);
}
export function brancher() {
  clearTimeout(relance);
  if (!m.jeton || document.hidden || prise) return;
  if (SERVEUR) { coque?.relier(SERVEUR, m.jeton); void relever(); return; }
  const url = new URL('/api/direct', location.href);
  url.protocol = url.protocol.replace('http', 'ws');
  const ws = new WebSocket(url, ['calecon', m.jeton, onglet]);
  prise = ws;
  const pouls = window.setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 40_000);
  ws.onopen = () => { essais = 0; changer({ enLigne: true }); };
  ws.onmessage = (e) => {
    if (e.data === 'pong') return;
    const { vue, evts, pose } = JSON.parse(e.data as string);
    if (pose) recevoirPose(pose); else recevoir(vue, evts);
  };
  ws.onclose = () => {
    clearInterval(pouls);
    if (prise === ws) prise = null;
    if (document.hidden || !m.jeton) return;
    if (++essais > 1) changer({ enLigne: false });
    // Un jeton révoqué ne se voit pas sur la prise : on demande l'état, qui répond 401.
    if (essais === 2) void api<{ vue: Vue }>('GET', 'etat').then((r) => r.ok && recevoir(r.vue, []));
    relance = window.setTimeout(brancher, Math.min(20_000, 600 * 2 ** essais));
  };
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { const p = prise; prise = null; p?.close(); } else { essais = 0; brancher(); }
});
window.addEventListener('online', () => { essais = 0; brancher(); });

// ---- Entrée et sortie
export function entrer(jeton: string) {
  localStorage.setItem(CLE, jeton); effacer(); ouvert = false;
  changer({ jeton, vue: null });
  void navigator.storage?.persist?.();
  location.hash = '#/';
  brancher();
}
function oublier() {
  for (const c of [CLE, 'calecon.vu', 'calecon.objectif', 'calecon.champion']) localStorage.removeItem(c);
  effacer(); ouvert = false;
  coque?.relier('', '');
  const p = prise; prise = null; p?.close();
  changer({ jeton: null, vue: null });
}
export const creerMaison = (nom: string, teinte: Teinte, look: Look) => api<{ jeton: string }>('POST', 'maison', { nom, teinte, look });

// ---- Installation et notifications
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  const invite = e as Event & { prompt: () => Promise<unknown> };
  changer({ installer: () => { void invite.prompt(); changer({ installer: null }); } });
});
export const notificationsPossibles = () => !!coque || !SERVEUR && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
export async function activerNotifications(): Promise<boolean> {
  if (coque) {
    coque.activer();
    // Android pose sa question par-dessus l'appli : on attend la réponse.
    for (let i = 0; i < 120 && !coque.notifications(); i++) await new Promise((f) => setTimeout(f, 250));
    const ok = coque.notifications();
    dire(ok ? 'Notifications activées' : 'Notifications refusées. Tu peux changer d’avis dans les réglages du téléphone.', { erreur: !ok });
    return ok;
  }
  if ((await Notification.requestPermission()) !== 'granted') {
    dire('Les notifications sont bloquées dans les réglages d’Android.', { erreur: true });
    return false;
  }
  const c = await api<{ cle: string }>('GET', 'push');
  if (!c.ok) { dire(c.refus, { erreur: true }); return false; }
  try {
    const sw = await navigator.serviceWorker.ready;
    const abo = (await sw.pushManager.getSubscription()) ?? (await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: c.cle }));
    const r = await api('POST', 'push', { abonnement: abo.toJSON(), actif: true });
    if (!r.ok) { dire(r.refus, { erreur: true }); return false; }
    dire('Notifications activées');
    return true;
  } catch {
    dire('Ce téléphone a refusé l’abonnement aux notifications.', { erreur: true });
    return false;
  }
}
export async function couperNotifications() {
  if (coque) { coque.couper(); return dire('Notifications coupées'); }
  const abo = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (abo) { await api('POST', 'push', { abonnement: abo.toJSON(), actif: false }); await abo.unsubscribe(); }
  dire('Notifications coupées');
}
export async function notificationsActives() {
  if (coque) return coque.notifications();
  if (!notificationsPossibles() || Notification.permission !== 'granted') return false;
  return !!(await (await navigator.serviceWorker.ready).pushManager.getSubscription());
}
