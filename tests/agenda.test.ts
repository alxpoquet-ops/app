import { beforeEach, describe, expect, it } from 'vitest';
import { HABITS } from '../src/partage/garderobe';
import {
  agendaDe, ajouterMembre, appliquer, avanceeJournee, BONUS_AIDE, BONUS_PARFAIT, dateDe, direRythme, jourSemaine, MEDAILLES, nouvelEtat, planifier, plusJours, prochaine, quiFait, rafraichir, Refus,
} from '../src/partage/regles';
import { annonces } from '../src/partage/annonces';
import type { Action, Etat, Evenement, Tache } from '../src/partage/types';

let n = 0, t = 0, tirage = 0;
let etat: Etat;
let a = '', b = '';
const base = () => ({ maintenant: t, id: () => `i${++n}`, hasard: () => tirage });
const seul = (moi: string, action: Action) => { t += 61_000; return appliquer(etat, action, { ...base(), moi }); };
const valider = (moi: string): Evenement[] => { const ids = (etat.aConfirmer ?? []).map((g) => g.id); return ids.length ? appliquer(etat, { type: 'geste.valider', ids, oui: true }, { ...base(), moi: moi === a ? b : a }) : []; };
const faire = (moi: string, id: string) => [...seul(moi, { type: 'tache.faire', id }), ...valider(moi)];
const m = (id: string) => etat.membres.find((x) => x.id === id)!;
const auj = () => dateDe(t);
const le = (date: string) => { t = Date.parse(`${date}T10:00:00+01:00`); rafraichir(etat, t); };
const ajouter = (plus: Partial<Extract<Action, { type: 'tache.ajouter' }>> = {}): Tache => {
  seul(a, { type: 'tache.ajouter', nom: `Essai ${n}`, icone: 'balai', points: 10, rythme: 7, qui: 'tour', ...plus });
  return etat.taches.at(-1)!;
};
/** Une seule tâche par personne aujourd'hui : plus simple à suivre. */
const deuxTaches = () => {
  etat.taches = etat.taches.slice(0, 2);
  etat.taches.forEach((x, i) => { x.rythme = 1; x.qui = [a, b][i]; delete x.jours; delete x.unique; x.dernier = null; delete x.prochain; });
  etat.agenda = { pour: 2, plans: {} };
  rafraichir(etat, t);
  return etat.taches.map((x) => x.id);
};

beforeEach(() => {
  t = Date.parse('2026-11-04T10:00:00+01:00');
  n = 0; tirage = 0;
  etat = nouvelEtat('maison', base());
  a = ajouterMembre(etat, 'Glouton', 'bleu', base()).id;
  b = ajouterMembre(etat, 'Praline', 'corail', base()).id;
});

describe('agenda déjà rempli', () => {
  it('pose chaque tâche régulière, pour quelqu’un, à parts égales', () => {
    const l = agendaDe(etat, auj(), plusJours(auj(), 13), t);
    for (const x of etat.taches.filter((y) => y.rythme && y.rythme < 14)) expect(l.some((c) => c.tache === x), x.nom).toBe(true);
    expect(l.every((c) => c.qui === a || c.qui === b)).toBe(true);
    const pour = (id: string) => l.filter((c) => c.qui === id).reduce((s, c) => s + c.tache.points, 0);
    expect(Math.abs(pour(a) - pour(b)) / (pour(a) + pour(b))).toBeLessThan(.06);
    for (let i = 0; i < 7; i++) for (const id of [a, b]) {
      const jour = l.filter((c) => c.date === plusJours(auj(), i) && c.qui === id);
      expect(jour.length, `jour ${i}`).toBeGreaterThan(0);
      expect(jour.length, `jour ${i}`).toBeLessThan(8);
    }
  });
  it('donne le même agenda sur les deux téléphones', () => {
    const copie = structuredClone(etat);
    planifier(etat, t); planifier(copie, t);
    expect(copie).toEqual(etat);
    le(plusJours(auj(), 3)); rafraichir(copie, t);
    expect(copie).toEqual(etat);
    expect(rafraichir(etat, t + 1000)).toBe(false);
  });
  it('donne tout à la seule personne présente, puis partage à l’arrivée de l’autre', () => {
    etat = nouvelEtat('maison', base());
    a = ajouterMembre(etat, 'Glouton', 'bleu', base()).id;
    const toutes = () => agendaDe(etat, auj(), plusJours(auj(), 6), t);
    expect(toutes().every((c) => c.qui === a)).toBe(true);
    b = ajouterMembre(etat, 'Praline', 'corail', base()).id;
    expect(new Set(toutes().map((c) => c.qui))).toEqual(new Set([a, b]));
  });
  it('remet une tâche ratée à aujourd’hui, en retard', () => {
    const x = ajouter({ qui: a, rythme: 7 });
    const date = prochaine(x, auj())!;
    le(plusJours(date, 2));
    expect(agendaDe(etat, auj(), auj(), t).find((c) => c.tache.id === x.id)).toMatchObject({ retard: 2, qui: a });
  });
});

describe('choisir le rythme et la personne', () => {
  it('revient tous les X jours, et passe à l’autre', () => {
    const x = ajouter({ rythme: 3, premiere: auj() });
    const qui = quiFait(etat, x)!; const autre = qui === a ? b : a;
    faire(qui, x.id);
    expect(prochaine(x, auj())).toBe(plusJours(auj(), 3));
    expect(quiFait(etat, x)).toBe(autre);
    expect(agendaDe(etat, auj(), plusJours(auj(), 9), t).filter((c) => c.tache === x).map((c) => c.qui)).toEqual([autre, qui, autre]);
  });
  it('la donne à la même personne si l’autre est déjà bien plus chargé ce jour-là', () => {
    etat.taches = []; const gros = ajouter({ points: 50, rythme: 1, qui: b }); const x = ajouter({ points: 10, rythme: 1, premiere: auj() });
    seul(a, { type: 'tache.confier', id: x.id, a: a } as Action);
    faire(a, x.id);
    expect([prochaine(x, auj()), quiFait(etat, x)]).toEqual([plusJours(auj(), 1), a]);
    expect(quiFait(etat, gros)).toBe(b);
  });
  it('annuler remet aussi ce qui était prévu', () => {
    const x = ajouter({ rythme: 3, premiere: auj() }); const prevu = [prochaine(x, auj()), quiFait(etat, x)];
    seul(a, { type: 'tache.faire', id: x.id });
    expect(prochaine(x, auj())).not.toBe(prevu[0]);
    seul(b, { type: 'geste.valider', ids: etat.aConfirmer!.map((g) => g.id), oui: false });
    expect([prochaine(x, auj()), quiFait(etat, x)]).toEqual(prevu);
    faire(a, x.id); seul(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    expect([prochaine(x, auj()), quiFait(etat, x)]).toEqual(prevu);
  });
  it('reste équilibré pendant deux mois, même avec des oublis', () => {
    let g = 5; const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647; const ecarts: number[] = []; const total = [0, 0];
    for (let d = 0; d < 60; d++) {
      le(plusJours('2026-11-05', d)); const l = agendaDe(etat, auj(), auj(), t).filter((c) => !c.retard);
      const p = [a, b].map((i) => l.reduce((s, c) => s + (c.qui === i ? c.tache.points : 0), 0)); ecarts.push(Math.abs(p[0] - p[1])); total[0] += p[0]; total[1] += p[1];
      for (const c of agendaDe(etat, auj(), auj(), t)) if (c.qui && hasard() < .85) faire(c.qui, c.tache.id);
    }
    expect(ecarts.sort((x, y) => x - y)[30]).toBeLessThanOrEqual(15);
    expect(Math.abs(total[0] - total[1]) / (total[0] + total[1])).toBeLessThan(.06);
  });
  it('revient les jours choisis', () => {
    const x = ajouter({ jours: [0, 4], qui: b });
    const l = agendaDe(etat, auj(), plusJours(auj(), 13), t).filter((c) => c.tache === x);
    expect(l.map((c) => jourSemaine(c.date))).toEqual([4, 0, 4, 0]);
    expect(l.every((c) => c.qui === b)).toBe(true);
    expect(direRythme(x)).toBe('Lundi et vendredi');
  });
  it('une seule fois : elle part le lendemain', () => {
    const x = ajouter({ unique: true, premiere: auj(), qui: a });
    expect(agendaDe(etat, auj(), plusJours(auj(), 40), t).filter((c) => c.tache === x)).toHaveLength(1);
    faire(a, x.id);
    expect(() => seul(b, { type: 'tache.faire', id: x.id })).toThrow('déjà faite');
    expect(etat.taches).toContain(x);
    le(plusJours(auj(), 1));
    expect(etat.taches).not.toContain(x);
  });
  it('le premier qui peut : elle est aux deux', () => {
    const x = ajouter({ qui: 'libre', premiere: auj() });
    expect(quiFait(etat, x)).toBeNull();
    expect(faire(b, x.id).some((e) => e.type === 'gain')).toBe(true);
    expect(etat.journal.find((e) => e.tacheId === x.id)!.aide).toBeUndefined();
  });
  it('reporte, puis confie à l’autre qui est prévenu', () => {
    const x = ajouter({ qui: a, premiere: auj() });
    seul(a, { type: 'tache.reporter', id: x.id, date: plusJours(auj(), 1) });
    expect([prochaine(x, auj()), quiFait(etat, x)]).toEqual([plusJours(auj(), 1), a]);
    const evts = seul(a, { type: 'tache.confier', id: x.id, a: b });
    expect([prochaine(x, auj()), quiFait(etat, x)]).toEqual([plusJours(auj(), 1), b]);
    expect(annonces(etat, evts)).toMatchObject([{ a: b }]);
    faire(b, x.id);
    expect(quiFait(etat, x)).toBe(a);
    for (const date of ['2026-11-01', '2026-13-40', 'demain', '2030-01-01']) expect(() => seul(a, { type: 'tache.reporter', id: x.id, date })).toThrow(Refus);
  });
  it('change le rythme d’une tâche, sans rien casser si l’appli est plus ancienne', () => {
    const x = ajouter({ jours: [1], qui: b });
    seul(a, { type: 'tache.modifier', id: x.id, nom: 'Autre nom', icone: 'balai', points: 20, rythme: 7 });
    expect(x).toMatchObject({ nom: 'Autre nom', jours: [1], qui: b });
    seul(a, { type: 'tache.modifier', id: x.id, nom: 'Autre nom', icone: 'balai', points: 20, rythme: 21, qui: 'tour' });
    expect(x.jours).toBeUndefined();
    expect(direRythme(x)).toBe('Toutes les 3 semaines');
    expect(() => ajouter({ qui: 'inconnu' })).toThrow(Refus);
  });
  it('dit le rythme en clair', () => {
    expect([0, 1, 5, 7, 14, 30, 90, 365].map((rythme) => direRythme({ rythme }))).toEqual(['Quand il faut', 'Tous les jours', 'Tous les 5 jours', 'Toutes les semaines', 'Toutes les 2 semaines', 'Tous les mois', 'Tous les 3 mois', 'Tous les ans']);
  });
});

describe('journée parfaite, coffres et médailles', () => {
  it('fête la journée finie, une fois, et la reprend si on annule', () => {
    const [x] = deuxTaches();
    expect(avanceeJournee(etat, a, auj())).toMatchObject({ prevues: 1, validees: 0 });
    seul(a, { type: 'tache.faire', id: x });
    expect(avanceeJournee(etat, a, auj())).toMatchObject({ cochees: 1, validees: 0 });
    const avant = m(a).bulles;
    expect(valider(a)).toContainEqual({ type: 'parfait', membre: a, total: 1, coffre: false });
    expect(m(a).bulles).toBe(avant + etat.taches[0].points + BONUS_PARFAIT);
    seul(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    expect(m(a)).toMatchObject({ bulles: avant, parfaites: { total: 0 } });
    expect(etat.journal.some((e) => e.type === 'parfait')).toBe(false);
  });
  it('donne un coffre toutes les trois journées parfaites, jamais deux fois', () => {
    const [x] = deuxTaches();
    for (let i = 0; i < 3; i++) { if (i) le(plusJours(auj(), 1)); faire(a, x); }
    expect(m(a)).toMatchObject({ parfaites: { total: 3, vu: 3 }, coffres: 1 });
    seul(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    faire(a, x);
    expect(m(a).coffres).toBe(1);
    expect(() => seul(b, { type: 'coffre.ouvrir' })).toThrow('journées parfaites');
  });
  it('ouvre un coffre : un habit, un bon ou des bulles', () => {
    m(a).coffres = 3;
    const [habits, bons, bulles] = [m(a).habits.length, m(a).aGratter, m(a).bulles];
    tirage = .1; expect(seul(a, { type: 'coffre.ouvrir' })[0]).toMatchObject({ type: 'coffre', habit: expect.any(String) });
    expect(m(a).habits).toHaveLength(habits + 1);
    tirage = .6; seul(a, { type: 'coffre.ouvrir' }); expect(m(a).aGratter).toBe(bons + 1);
    tirage = .9; seul(a, { type: 'coffre.ouvrir' }); expect(m(a).bulles).toBe(bulles + 100);
    expect(m(a).coffres).toBe(0);
  });
  it('remercie pour un coup de main', () => {
    const [x] = deuxTaches();
    const avant = m(b).bulles;
    faire(b, x);
    expect(m(b).bulles).toBe(avant + etat.taches[0].points + BONUS_AIDE);
    expect(m(b).compteurs).toMatchObject({ aides: 1 });
    expect(avanceeJournee(etat, a, auj()).prevues).toBe(0);
  });
  it('donne chaque médaille une seule fois', () => {
    etat.frise.points[a] = 490; etat.frise.paliers[a] = 9;
    const l = faire(a, etat.taches[0].id).filter((e) => e.type === 'medaille');
    expect(l).toEqual([{ type: 'medaille', membre: a, id: 'points', rang: 1 }]);
    expect(faire(b, etat.taches[1].id).filter((e) => e.type === 'medaille')).toEqual([]);
    for (const x of MEDAILLES) for (const k of x.seuils) expect(x.info(k).length, x.id).toBeLessThanOrEqual(32);
  });
});

describe('une partie d’avant l’agenda', () => {
  const ancienne = () => {
    delete etat.agenda;
    etat.taches = etat.taches.slice(0, 5).map(({ id, nom, icone, points, rythme, dernier }) => ({ id, nom, icone, points, rythme, dernier }));
    for (const x of etat.membres) { delete x.medailles; x.habits = []; }
    etat.frise.points[a] = 4000;
  };
  it('reçoit les nouveautés sans rien perdre, pareil sur les deux téléphones', () => {
    ancienne();
    const copie = structuredClone(etat); const noms = etat.taches.map((x) => x.nom);
    expect(rafraichir(etat, t)).toBe(true); rafraichir(copie, t);
    expect(copie).toEqual(etat);
    expect(etat.taches.slice(0, 5).map((x) => x.nom)).toEqual(noms);
    expect(etat.taches.length).toBeGreaterThan(5);
    expect(m(a).medailles!.points).toBe(2);
    expect(m(a).habits).toContain(HABITS.find((h) => h.niveau === 1)!.id);
    expect(agendaDe(etat, auj(), plusJours(auj(), 6), t).length).toBeGreaterThan(5);
    expect(rafraichir(etat, t)).toBe(false);
  });
});
