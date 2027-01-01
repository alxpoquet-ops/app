import { dateDe, ecartJours, jourSemaine, plusJours } from './dates';
import type { Case, Etat, Journee, Tache } from './types';

/**
 * L'agenda ne stocke presque rien : la prochaine fois se déduit de la dernière et du rythme.
 * Les deux téléphones font donc le même calcul, et annuler une tâche remet l'agenda comme avant.
 */
export const TOUR = 'tour', LIBRE = 'libre';
/** Elle revient toute seule, ou elle est prévue une fois. Sinon elle se fait quand il faut. */
export const planifiee = (x: Tache) => revient(x) || !!x.unique;
const revient = (x: Tache) => !!x.rythme || !!x.jours?.length;
const choisie = (x: Tache) => (x.prochain && x.prochain.apres === (x.dernier?.quand ?? 0) ? x.prochain : null);

/** La fois d'après, à partir d'une date. */
function suivante(x: Tache, date: string) {
  if (!x.jours?.length) return plusJours(date, x.rythme);
  let d = plusJours(date, 1);
  while (!x.jours.includes(jourSemaine(d))) d = plusJours(d, 1);
  return d;
}
/** La date de la prochaine fois, même si elle est passée. null : quand il faut, ou déjà faite pour de bon. */
export function prochaine(x: Tache, aujourdhui: string): string | null {
  const c = choisie(x);
  if (c) return c.date;
  if (!planifiee(x)) return null;
  if (x.unique) return x.dernier ? null : aujourdhui;
  if (x.dernier) return suivante(x, dateDe(x.dernier.quand));
  return x.jours?.length ? suivante(x, plusJours(aujourdhui, -1)) : aujourdhui;
}
/** Qui s'en charge la prochaine fois. null : le premier qui peut. */
export function quiFait(etat: Etat, x: Tache): string | null {
  const ids = etat.membres.map((m) => m.id);
  if (ids.length < 2) return ids[0] ?? null;
  const c = choisie(x);
  if (c && (c.qui === null || ids.includes(c.qui))) return c.qui;
  if (x.qui === LIBRE) return null;
  if (x.qui && ids.includes(x.qui)) return x.qui;
  // Chacun son tour : à l'autre, après la dernière personne qui l'a faite.
  return x.dernier ? ids.find((i) => i !== x.dernier!.membre)! : ids[0];
}
/** Tout ce qui est prévu entre deux dates. Le passé n'y est pas ; ce qui est en retard attend aujourd'hui. */
export function agendaDe(etat: Etat, de: string, a: string, t: number): Case[] {
  const auj = dateDe(t); const l: Case[] = []; const ids = etat.membres.map((m) => m.id);
  for (const tache of etat.taches) {
    const due = prochaine(tache, auj);
    if (!due) continue;
    let date = due < auj ? auj : due, qui = quiFait(etat, tache);
    const tourne = ids.length > 1 && (tache.qui ?? TOUR) === TOUR;
    for (let rang = 0; date <= a; rang++) {
      if (date >= de) l.push({ date, tache, qui, retard: rang ? 0 : Math.max(0, ecartJours(due, auj)), rang });
      if (tache.unique || !revient(tache)) break;
      date = suivante(tache, date);
      qui = tourne ? ids.find((i) => i !== qui)! : tache.qui === LIBRE ? null : ids.includes(tache.qui!) ? tache.qui! : qui;
    }
  }
  return l.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : y.retard - x.retard || y.tache.points - x.tache.points));
}

// ---- Répartir
const HORIZON = 14;
/** Le week-end on a plus de temps : une même charge y pèse moins. */
const force = (date: string) => (jourSemaine(date) > 4 ? 1.6 : 1);
/** Pose toutes les tâches sur les jours qui viennent, à parts égales. Même résultat sur les deux téléphones. */
export function planifier(etat: Etat, t: number, seulement?: Tache) {
  const auj = dateDe(t), fin = plusJours(auj, HORIZON - 1); const ids = etat.membres.map((m) => m.id);
  if (!ids.length) return;
  const charge = new Map<string, number>(); const total = new Map(ids.map((i) => [i, 0]));
  const peser = (l: { date: string; qui: string | null }[], points: number, ecrire: boolean) => {
    let cout = 0; const plus = new Map<string, number>();
    for (const { date, qui } of l) for (const i of qui ? [qui] : ids) {
      const n = qui ? points : points / ids.length, k = `${date}/${i}`, avant = (charge.get(k) ?? 0) / force(date), apres = avant + n / force(date);
      cout += apres ** 2 - avant ** 2; plus.set(i, (plus.get(i) ?? 0) + n);
      if (ecrire) { charge.set(k, (charge.get(k) ?? 0) + n); total.set(i, total.get(i)! + n); }
    }
    const sommes = ids.map((i) => total.get(i)! + (ecrire ? 0 : plus.get(i) ?? 0));
    return cout + (Math.max(...sommes) - Math.min(...sommes)) ** 2 * .35;
  };
  const cases = (x: Tache, date: string, qui: string | null) =>
    agendaDe({ ...etat, taches: [{ ...x, prochain: { apres: x.dernier?.quand ?? 0, date, qui } }] }, auj, fin, t);
  const periode = (x: Tache) => (x.jours?.length ? 7 / x.jours.length : x.rythme);
  const aPoser = etat.taches.filter((x) => prochaine(x, auj) && (!seulement || x === seulement));
  if (seulement) for (const x of etat.taches) if (x !== seulement && prochaine(x, auj)) peser(agendaDe({ ...etat, taches: [x] }, auj, fin, t), x.points, true);
  // Les tâches de tous les jours d'abord, puis les plus lourdes : les petites bouchent les trous.
  for (const x of aPoser.map((x, i) => ({ x, i })).sort((a, b) => periode(a.x) - periode(b.x) || b.x.points - a.x.points || a.i - b.i).map((o) => o.x)) {
    const due = prochaine(x, auj)!;
    // Déjà prévue plus tard, ou à une date fixe : on ne touche pas au jour, seulement à la personne.
    const fixe = due > auj && !!x.dernier || !revient(x) || !!seulement;
    const jours = fixe ? [due < auj ? auj : due] : Array.from({ length: Math.min(HORIZON, Math.max(1, x.jours?.length ? 7 : x.rythme)) }, (_, i) => plusJours(auj, i)).filter((d) => !x.jours?.length || x.jours.includes(jourSemaine(d)));
    const qui: (string | null)[] = ids.length < 2 ? ids : x.qui === LIBRE ? [null] : x.qui && ids.includes(x.qui) ? [x.qui] : ids;
    let mieux = { cout: Infinity, date: jours[0], qui: qui[0] };
    for (const date of jours) for (const q of qui) { const cout = peser(cases(x, date, q), x.points, false); if (cout < mieux.cout - 1e-6) mieux = { cout, date, qui: q }; }
    x.prochain = { apres: x.dernier?.quand ?? 0, date: fixe ? due : mieux.date, qui: mieux.qui };
    peser(cases(x, mieux.date, mieux.qui), x.points, true);
  }
}

/** Choisit la prochaine fois à la main, sans perdre de quoi annuler la dernière. */
export function choisir(x: Tache, date: string, qui: string | null) {
  const avant = choisie(x)?.avant;
  x.prochain = { apres: x.dernier?.quand ?? 0, date, qui, ...(avant ? { avant } : {}) };
}
/**
 * Une tâche vient d'être cochée. La fois suivante est pour l'autre, sauf si sa journée est déjà bien plus chargée :
 * sans ça, à force de retards et de coups de main, tout finit du même côté.
 */
export function enchainer(etat: Etat, x: Tache) {
  const avant = x.prochain && { apres: x.prochain.apres, date: x.prochain.date, qui: x.prochain.qui };
  if (avant) delete x.prochain;
  const ids = etat.membres.map((m) => m.id);
  if (ids.length !== 2 || !x.dernier || !revient(x) || x.unique || (x.qui ?? TOUR) !== TOUR) { if (avant) x.prochain = avant; return; }
  const quand = x.dernier.quand, date = suivante(x, dateDe(quand)), tour = quiFait(etat, x);
  const autres = { ...etat, taches: etat.taches.filter((y) => y !== x) };
  const charge = (l: Case[], i: string) => l.reduce((n, c) => n + (c.qui === i ? c.tache.points : 0), 0);
  const jour = agendaDe(autres, date, date, quand), semaine = agendaDe(autres, plusJours(date, -3), plusJours(date, 3), quand);
  const cout = (i: string) => { const o = ids.find((y) => y !== i)!; return Math.max(0, charge(jour, i) + x.points - charge(jour, o)) + Math.max(0, charge(semaine, i) + x.points - charge(semaine, o)) * .3 + (i === tour ? 0 : 14); };
  const qui = cout(ids[0]) === cout(ids[1]) ? tour : cout(ids[0]) < cout(ids[1]) ? ids[0] : ids[1];
  x.prochain = { apres: quand, date, qui, ...(avant ? { avant } : {}) };
}
/** Le geste est annulé : la tâche retrouve sa dernière fois et ce qui était prévu. */
export function defaire(x: Tache, quand: number, dernier: Tache['dernier']) {
  if (x.dernier?.quand !== quand) return;
  x.dernier = dernier;
  if (x.prochain?.apres !== quand) return;
  if (x.prochain.avant) x.prochain = x.prochain.avant; else delete x.prochain;
}

// ---- La journée parfaite : tout ce qui était prévu pour soi le matin
/** Note, une fois par jour, ce qui attend chacun. */
export function planDuJour(etat: Etat, t: number) {
  const auj = dateDe(t); const plans = etat.agenda!.plans;
  for (const d of Object.keys(plans)) if (d < plusJours(auj, -3)) delete plans[d];
  const l = agendaDe(etat, auj, auj, t);
  plans[auj] = Object.fromEntries(etat.membres.map((m) => [m.id, l.filter((c) => c.qui === m.id).map((c) => c.tache.id)]));
}
/** Où en est la journée de quelqu'un. Ce que l'autre a fait à sa place ne compte pas. `sauf` : une entrée qu'on s'apprête à annuler. */
export function avanceeJournee(etat: Etat, id: string, date: string, sauf = '') {
  const plan = etat.agenda?.plans[date]?.[id] ?? [];
  const faites = etat.journal.filter((e) => e.type === 'tache' && e.tacheId && e.id !== sauf && dateDe(e.quand) === date);
  const attend = (etat.aConfirmer ?? []).filter((g) => g.tacheId && dateDe(g.quand) === date);
  const reste = plan.filter((x) => etat.taches.some((y) => y.id === x) && !faites.some((e) => e.tacheId === x && e.membre !== id));
  return {
    prevues: reste.length,
    validees: reste.filter((x) => faites.some((e) => e.tacheId === x)).length,
    cochees: reste.filter((x) => faites.some((e) => e.tacheId === x) || attend.some((g) => g.tacheId === x && g.membre === id)).length,
  };
}
export const journeeDe = (etat: Etat, date: string, id: string): Journee | null => etat.calendrier[date]?.[id] ?? null;

/** Une tâche prévue une seule fois s'en va le lendemain, quand elle est faite et validée. */
export function oublierUniques(etat: Etat, t: number) {
  const auj = dateDe(t);
  const garde = etat.taches.filter((x) => !(x.unique && x.dernier && !choisie(x) && dateDe(x.dernier.quand) < auj && !etat.aConfirmer?.some((g) => g.tacheId === x.id)));
  const change = garde.length !== etat.taches.length;
  if (change) etat.taches = garde;
  return change;
}

// ---- Dire le rythme et les dates en clair
export const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const ecrireDate = (date: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' }).format(Date.parse(date)).replace(/^./, (l) => l.toUpperCase()).replace(/(^|\s)1 (?=\p{L})/u, '$11er ');
/** Aujourd'hui, Demain, puis le nom du jour, puis la date. */
export function direJour(date: string, aujourdhui: string) {
  const n = ecartJours(aujourdhui, date);
  return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n === -1 ? 'Hier' : n > 0 && n < 7 ? ecrireDate(date, { weekday: 'long' }) : ecrireDate(date, { weekday: 'short', day: 'numeric', month: 'long' });
}
export function direRythme(x: Pick<Tache, 'rythme' | 'jours' | 'unique'>) {
  if (x.unique) return 'Une seule fois';
  if (x.jours?.length) {
    if (x.jours.length === 7) return 'Tous les jours';
    const l = [...x.jours].sort().map((j) => JOURS[j]); const t = `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`;
    return l.length === 1 ? `Tous les ${l[0]}s` : t[0].toUpperCase() + t.slice(1);
  }
  const n = x.rythme;
  if (!n) return 'Quand il faut';
  if (n === 1) return 'Tous les jours';
  if (n === 365) return 'Tous les ans';
  if (n % 30 === 0) return n === 30 ? 'Tous les mois' : `Tous les ${n / 30} mois`;
  if (n % 7 === 0) return n === 7 ? 'Toutes les semaines' : `Toutes les ${n / 7} semaines`;
  return `Tous les ${n} jours`;
}
