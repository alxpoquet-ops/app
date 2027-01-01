import { existsSync } from 'node:fs';
import { COLLECTIONS, HABITS, habitDe, piecesDe, prixDuJour, vitrine } from '../src/partage/garderobe';
import { beforeEach, describe, expect, it } from 'vitest';
import { avanceeDefi, avanceeMission, defiDe, missionsDe, objectifDe,
  ajouterMembre, appliquer, budgetRestant, dateDe, echeance, joursRestantsDeLaSemaine,
  niveauDe, nouvelEtat, rafraichir, Refus, seuilDe, semaineDe,
} from '../src/partage/regles';
import { annonces } from '../src/partage/annonces';
import type { Action, Etat, Tache } from '../src/partage/types';

let n = 0;
let t = 0;
let tirage = 0;
let etat: Etat;
let a = '';
let b = '';
const base = () => ({ maintenant: t, id: () => `i${++n}`, hasard: () => tirage });
const seul = (moi: string, action: Action) => { t += 61_000; return appliquer(etat, action, { ...base(), moi }); };
/** Une tâche cochée est validée aussitôt par l'autre. */
const faire = (moi: string, action: Action) => {
  const evts = seul(moi, action);
  const ids = (etat.aConfirmer ?? []).map((g) => g.id);
  if (!/^tache\.(faire|imprevu)$/.test(action.type) || !ids.length) return evts;
  return [...evts, ...appliquer(etat, { type: 'geste.valider', ids, oui: true }, { ...base(), moi: moi === a ? b : a })];
};
const tache = (nom: string): Tache => etat.taches.find((x) => x.nom === nom)!;
const m = (id: string) => etat.membres.find((x) => x.id === id)!;

beforeEach(() => {
  t = Date.parse('2026-11-04T10:00:00+01:00');
  tirage = 0;
  etat = nouvelEtat('maison', base());
  a = ajouterMembre(etat, 'Glouton', 'bleu', base()).id;
  b = ajouterMembre(etat, 'Praline', 'corail', base()).id;
});

describe('maison', () => {
  it('part avec une boîte de 42 bons et un bon offert à chacun', () => {
    expect(etat.modele.reduce((s, l) => s + l.nombre, 0)).toBe(42);
    for (const l of etat.modele) { expect(l.titre.length).toBeLessThanOrEqual(28); expect(l.detail.length).toBeLessThanOrEqual(60); }
    expect(etat.membres.map((x) => x.aGratter)).toEqual([1, 1]);
  });
  it('met une tenue entière, avec ses propres habits seulement', () => {
    const [haut, bas] = ['haut', 'bas'].map((p) => HABITS.find((h) => h.place === p)!);
    m(a).habits = [haut.id, bas.id];
    faire(a, { type: 'tenue.mettre', tenue: { haut: haut.id, bas: bas.id } });
    expect(m(a).tenue).toEqual({ haut: haut.id, bas: bas.id });
    expect(() => faire(b, { type: 'tenue.mettre', tenue: { haut: haut.id } })).toThrow('garde-robe');
    faire(a, { type: 'tenue.mettre', tenue: {} });
    expect(m(a).tenue).toEqual({});
  });
  it('refuse une troisième personne', () => expect(() => ajouterMembre(etat, 'Zed', 'vert', base())).toThrow(Refus));
});

describe('tâches', () => {
  it('donne XP, bulles et points de frise', () => {
    faire(a, { type: 'tache.faire', id: tache('Faire à manger').id });
    expect(m(a)).toMatchObject({ xp: 20, bulles: 20, serie: { jours: 1 } });
    expect(etat.frise.points).toEqual({ [a]: 20 });
    expect(etat.semaine.points).toEqual({ [a]: 20 });
    expect(echeance(tache('Faire à manger'), t)).toBe(1);
  });
  it('s’annule et remet tout comme avant', () => {
    faire(a, { type: 'tache.faire', id: tache('Le linge, de A à Z').id });
    faire(a, { type: 'geste.annuler', id: etat.journal[0].id });
    expect(m(a)).toMatchObject({ xp: 0, bulles: 0 });
    expect(etat.frise.points[a]).toBe(0);
    expect(etat.semaine.points[a]).toBe(0);
    expect(tache('Le linge, de A à Z').dernier).toBeNull();
  });
  it('n’annule pas la tâche de l’autre', () => {
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(() => faire(b, { type: 'geste.annuler', id: etat.journal[0].id })).toThrow(Refus);
  });
  it('bloque le double appui', () => {
    const id = tache('Coup de balai').id;
    faire(a, { type: 'tache.faire', id });
    expect(() => appliquer(etat, { type: 'tache.faire', id }, { ...base(), moi: b })).toThrow('déjà noté');
  });
  it('plafonne les bulles et l’XP du jour, mais pas les points, puis remet à zéro le lendemain', () => {
    faire(a, { type: 'tache.faire', id: tache('Travaux').id });
    const evts = faire(a, { type: 'tache.faire', id: tache('Travaux').id });
    expect(m(a).xp).toBe(120);
    expect(evts).toContainEqual(expect.objectContaining({ type: 'gain', points: 80, bulles: 40 }));
    expect(etat.frise.points[a]).toBe(160);
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    expect(m(a).xp).toBe(80);
    expect(etat.frise.points[a]).toBe(80);
    faire(a, { type: 'tache.imprevu', nom: 'Grenier', points: 80 });
    t += 86_400_000;
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(m(a).xp).toBe(130);
    expect(m(a).serie.jours).toBe(2);
  });
  it('donne le défi du jour au premier à trois tâches, une seule fois', () => {
    for (const nom of ['Faire le lit', 'Coup de balai']) { faire(a, { type: 'tache.faire', id: tache(nom).id }); }
    for (const nom of ['Courrier', 'Papiers']) faire(b, { type: 'tache.faire', id: tache(nom).id });
    expect(etat.jour.duel).toBeNull();
    const avant = m(b).bulles;
    expect(faire(b, { type: 'tache.faire', id: tache('La vaisselle').id })).toContainEqual({ type: 'duel', membre: b });
    expect(m(b).bulles).toBeGreaterThanOrEqual(avant + 15 + 15);
    const sesBulles = m(a).bulles;
    faire(a, { type: 'tache.faire', id: tache('Sortir les poubelles').id });
    expect(m(a).bulles).toBe(sesBulles + 10);
    expect(etat.jour.duel).toBe(b);
  });
  it('change de défi chaque jour, avec cinq défis différents, et compte juste pour chacun', () => {
    const noms = Array.from({ length: 5 }, () => { const d = defiDe(etat).nom; t += 86_400_000; rafraichir(etat, t); return d; });
    expect(new Set(noms).size).toBe(5);
    while (defiDe(etat).nom !== 'Un peu de tout') { t += 86_400_000; rafraichir(etat, t); }
    for (let i = 0; i < 3; i++) faire(a, { type: 'tache.faire', id: tache('Faire le lit').id });
    expect([avanceeDefi(etat, a), etat.jour.duel]).toEqual([1, null]);
    faire(a, { type: 'tache.faire', id: tache('Courrier').id }); faire(a, { type: 'tache.faire', id: tache('Papiers').id });
    expect(etat.jour.duel).toBe(a);
  });
  it('donne trois défis par semaine, chacun le sien, une seule fois, sans toucher aux points', () => {
    for (let s = 0; s < 6; s++) { expect(new Set(missionsDe(etat).map((x) => x.id)).size).toBe(3); t += 7 * 86_400_000; rafraichir(etat, t); }
    while (!missionsDe(etat).some((x) => x.id === 'journee')) { t += 7 * 86_400_000; rafraichir(etat, t); }
    const journee = missionsDe(etat).find((x) => x.id === 'journee')!;
    seul(a, { type: 'tache.imprevu', nom: 'Grenier', points: 80 });
    expect(avanceeMission(etat, a, journee)).toBe(0);
    const evts = seul(b, { type: 'geste.valider', ids: etat.aConfirmer!.map((g) => g.id), oui: true });
    expect(evts).toContainEqual({ type: 'mission', membre: a, id: 'journee' });
    expect(annonces(etat, evts).find((x) => x.n.tag === 'mission')).toMatchObject({ a });
    expect([etat.semaine.points[a], etat.frise.points[a], m(a).xp]).toEqual([80, 80, 80]);
    expect(faire(a, { type: 'tache.imprevu', nom: 'Cave', points: 80 }).filter((e) => e.type === 'mission')).toEqual([]);
    expect(etat.semaine.missions![b]).toBeUndefined();
    t += 7 * 86_400_000; rafraichir(etat, t);
    expect(etat.semaine.missions).toBeUndefined();
  });
  it('reprend le défi si la tâche décisive est annulée', () => {
    for (const nom of ['Faire le lit', 'Coup de balai', 'Courrier']) faire(a, { type: 'tache.faire', id: tache(nom).id });
    expect(etat.jour.duel).toBe(a);
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    expect(etat.jour.duel).toBeNull();
    expect(m(a).bulles).toBe(15);
    expect(etat.journal.some((e) => e.type === 'duel')).toBe(false);
  });
});

describe('validation des tâches par l’autre', () => {
  const lit = () => ({ type: 'tache.faire', id: tache('Faire le lit').id }) as const;
  const attente = () => etat.aConfirmer!.map((g) => g.id);
  it('ne donne rien tant que l’autre n’a pas validé', () => {
    expect(seul(a, lit())).toEqual([{ type: 'fait', membre: a, texte: 'Faire le lit', points: 5 }]);
    expect(m(a)).toMatchObject({ xp: 0, bulles: 0 });
    expect([etat.frise.points[a], etat.semaine.points[a], etat.calendrier]).toEqual([undefined, undefined, {}]);
    expect(tache('Faire le lit').dernier).toMatchObject({ membre: a });
    expect(() => seul(a, { type: 'geste.valider', ids: attente(), oui: true })).toThrow('autre de valider');
    const quand = etat.aConfirmer![0].quand;
    expect(seul(b, { type: 'geste.valider', ids: attente(), oui: true })).toMatchObject([{ type: 'confirme', membre: b, a, points: 5, bulles: 5, oui: true }, { type: 'gain', membre: a }]);
    expect(m(a)).toMatchObject({ xp: 5, bulles: 5 });
    expect(etat.journal.find((e) => e.type === 'tache')).toMatchObject({ membre: a, quand });
    expect(etat.aConfirmer).toEqual([]);
    expect(() => seul(b, { type: 'geste.valider', ids: ['i999'], oui: true })).toThrow('déjà réglé');
  });
  it('pas validée ou annulée : la tâche redevient à faire, sans rien compter', () => {
    for (const fin of ['refus', 'annule']) {
      seul(a, lit());
      if (fin === 'refus') expect(seul(b, { type: 'geste.valider', ids: attente(), oui: false })).toMatchObject([{ type: 'confirme', oui: false, points: 0 }]);
      else { expect(() => seul(b, { type: 'geste.annuler', id: attente()[0] })).toThrow(Refus); seul(a, { type: 'geste.annuler', id: attente()[0] }); }
      expect(tache('Faire le lit').dernier).toBeNull();
      expect([m(a).xp, etat.jour.gestes[a], etat.aConfirmer]).toEqual([0, 0, []]);
    }
  });
  it('valide plusieurs tâches d’un coup, et remonte bien le fil d’une tâche faite deux fois', () => {
    seul(a, lit()); seul(a, lit());
    const [un, deux] = attente();
    seul(b, { type: 'geste.valider', ids: [un], oui: false }); seul(b, { type: 'geste.valider', ids: [deux], oui: false });
    expect(tache('Faire le lit').dernier).toBeNull();
    for (const nom of ['Faire le lit', 'Coup de balai', 'Courrier']) seul(a, { type: 'tache.faire', id: tache(nom).id });
    const evts = seul(b, { type: 'geste.valider', ids: attente(), oui: true });
    expect(evts[0]).toMatchObject({ type: 'confirme', points: 25, noms: ['Faire le lit', 'Coup de balai', 'Courrier'] });
    expect(evts).toContainEqual({ type: 'duel', membre: a });
    expect(etat.journal.filter((e) => e.type === 'tache').map((e) => e.texte)).toEqual(['Courrier', 'Coup de balai', 'Faire le lit']);
  });
  it('se valide toute seule après un jour, au bon jour, pareil sur les deux téléphones', () => {
    seul(a, { type: 'tache.faire', id: tache('Travaux').id });
    seul(a, { type: 'tache.faire', id: tache('Comptabilité').id });
    const jour = dateDe(t); const copie = structuredClone(etat);
    t += 23 * 3_600_000; rafraichir(etat, t); expect(m(a).xp).toBe(0);
    t += 2 * 3_600_000; expect(rafraichir(etat, t)).toBe(true);
    rafraichir(copie, t + 5000); expect(copie).toEqual(etat);
    expect([m(a).xp, etat.semaine.points[a], etat.jour.points[a], etat.calendrier[jour][a].points]).toEqual([120, 120, undefined, 120]);
    expect(m(a).aGratter).toBe(2);
    expect(etat.aConfirmer).toEqual([]);
  });
  it('une tâche du dimanche soir compte dans la bonne semaine', () => {
    t = Date.parse('2026-11-08T22:00:00+01:00');
    seul(a, lit());
    t = Date.parse('2026-11-09T07:00:00+01:00'); rafraichir(etat, t);
    expect(etat.palmares[0]).toMatchObject({ points: { [a]: 5 }, gagnants: [] });
    expect(etat.semaine.points).toEqual({});
  });
  it('validée le lendemain, elle comble la série et respecte le plafond du jour où elle a été faite', () => {
    t = Date.parse('2026-11-04T20:00:00+01:00');
    seul(a, { type: 'tache.faire', id: tache('Travaux').id });
    const hier = attente();
    t = Date.parse('2026-11-05T10:00:00+01:00');
    seul(a, lit());
    seul(b, { type: 'geste.valider', ids: [attente()[1]], oui: true });
    seul(b, { type: 'geste.valider', ids: hier, oui: true });
    expect(m(a).serie.jours).toBe(2);
    expect(etat.jour.bulles[a]).toBe(5);
    expect(m(a).bulles).toBe(85 + 20 * (m(a).niveauVu - 1) + 20 * (etat.semaine.missions?.[a]?.length ?? 0));
  });
  it('regroupe les notifications, et prévient la personne quand c’est validé', () => {
    seul(a, lit());
    const n = annonces(etat, seul(a, { type: 'tache.faire', id: tache('Courrier').id }));
    expect(n).toMatchObject([{ a: b, n: { titre: 'Glouton a fait 2 tâches', tag: 'a-valider' } }]);
    expect(annonces(etat, seul(b, { type: 'geste.valider', ids: attente(), oui: true }))).toMatchObject([{ a, n: { titre: 'Praline a validé : +15 points' } }]);
  });
  it('seul à la maison, tout compte tout de suite', () => {
    etat.membres.pop();
    expect(seul(a, lit())).toMatchObject([{ type: 'gain', points: 5 }]);
    expect(etat.aConfirmer ?? []).toEqual([]);
  });
});

describe('semaine', () => {
  const lundi = (d = '2026-11-09') => { t = Date.parse(`${d}T08:00:00+01:00`); return rafraichir(etat, t); };
  const demande = { type: 'demande.faire', titre: 'Massage', detail: '', scene: 'bain', euros: 0 } as const;
  it('remet la semaine à zéro le lundi, garde le total, et donne une demande au meilleur', () => {
    etat.semaine.points = { [a]: 210, [b]: 285 };
    etat.frise.points = { [a]: 900, [b]: 700 };
    lundi();
    expect(etat.palmares).toEqual([{ debut: '2026-11-02', points: { [a]: 210, [b]: 285 }, gagnants: [b], objectif: 280 }]);
    expect(etat.semaine).toEqual({ debut: '2026-11-09', points: {} });
    expect(etat.frise.points).toEqual({ [a]: 900, [b]: 700 });
    expect([m(a).demande, m(b).demande]).toEqual([false, true]);
    expect(rafraichir(etat, t + 1000)).toBe(false);
  });
  it('donne le même résultat sur les deux téléphones', () => {
    etat.semaine.points = { [a]: 400 };
    const copie = structuredClone(etat);
    lundi(); rafraichir(copie, t);
    expect(copie).toEqual(etat);
  });
  it('récompense les deux en cas d’égalité, et personne si personne n’a rien fait', () => {
    etat.semaine.points = { [a]: 300, [b]: 300 };
    lundi();
    expect(etat.palmares[0].gagnants).toEqual([a, b]);
    lundi('2026-11-16');
    expect(etat.palmares).toHaveLength(1);
    expect([m(a).demande, m(b).demande]).toEqual([false, false]);
  });
  it('garde le bon ultime si personne n’atteint l’objectif, même en tête', () => {
    etat.semaine.points = { [a]: 270, [b]: 100 };
    m(b).demande = true;
    lundi();
    expect(etat.palmares[0]).toMatchObject({ gagnants: [], objectif: 280 });
    expect([m(a).demande, m(b).demande]).toEqual([false, false]);
    expect(etat.journal.some((e) => e.type === 'champion')).toBe(false);
  });
  it('fête l’objectif une seule fois, et on peut le changer', () => {
    faire(a, { type: 'reglages.modifier', reglages: { objectif: 140 } });
    expect(() => faire(a, { type: 'reglages.modifier', reglages: { objectif: 10 } })).toThrow(Refus);
    const travaux = () => faire(a, { type: 'tache.faire', id: tache('Travaux').id }).filter((e) => e.type === 'objectif');
    expect([travaux(), travaux(), travaux()]).toEqual([[], [{ type: 'objectif', membre: a, objectif: 140 }], []]);
    delete etat.reglages.objectif;
    expect(objectifDe(etat)).toBe(280);
  });
  it('une seule demande, réservée au meilleur, et l’autre répond', () => {
    expect(() => faire(a, demande)).toThrow('gagne la semaine');
    etat.semaine.points = { [a]: 300, [b]: 290 };
    lundi();
    expect(() => faire(b, demande)).toThrow('gagne la semaine');
    expect(faire(a, demande)[0]).toMatchObject({ type: 'accord', membre: a });
    expect(() => faire(a, demande)).toThrow(Refus);
    const { id } = etat.cartes[0];
    expect(etat.cartes[0]).toMatchObject({ titre: 'Massage', rarete: 'legendaire', statut: 'attente', origine: 'demande' });
    expect(() => faire(a, { type: 'carte.repondre', id, oui: true })).toThrow(Refus);
    expect(() => faire(a, { type: 'carte.utiliser', id })).toThrow(Refus);
    faire(b, { type: 'carte.repondre', id, oui: true });
    expect(etat.cartes[0].statut).toBe('active');
    faire(a, { type: 'carte.utiliser', id });
    expect(m(a).demande).toBe(false);
  });
  it('un refus permet une autre demande, dans le budget', () => {
    etat.semaine.points = { [a]: 300 };
    lundi();
    faire(a, demande);
    faire(b, { type: 'carte.repondre', id: etat.cartes[0].id, oui: false });
    expect(m(a).demande).toBe(true);
    expect(() => faire(a, { ...demande, euros: 61 })).toThrow('budget');
    expect(() => faire(a, { ...demande, titre: ' ' })).toThrow(Refus);
    expect(m(a).demande).toBe(true);
    faire(a, { ...demande, euros: 60 });
    expect(budgetRestant(etat, t)).toBe(0);
  });
});

describe('niveaux et frise', () => {
  it('monte de niveau et reçoit les habits de ces niveaux', () => {
    expect(niveauDe(39).niveau).toBe(1);
    expect(niveauDe(40).niveau).toBe(2);
    expect(niveauDe(208).niveau).toBe(5);
    m(a).xp = 200;
    const evts = faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(evts).toContainEqual(expect.objectContaining({ type: 'niveau', niveau: 5, habits: ['t-shirt-d-equipe', 'petit-slime', 'short-etoile', 'mini-dragon-turquoise'] }));
    expect(m(a).tenue).toMatchObject({ haut: 't-shirt-d-equipe', compagnon: 'mini-dragon-turquoise' });
    const bulles = m(a).bulles;
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    expect(faire(a, { type: 'tache.faire', id: tache('Coup de balai').id }).some((e) => e.type === 'niveau')).toBe(false);
    expect(m(a).bulles).toBe(bulles);
    expect(m(a).habits).toHaveLength(5);
  });
  it('donne un bon par palier, une seule fois, même après une annulation', () => {
    etat.frise.points[a] = 95;
    expect(faire(a, { type: 'tache.faire', id: tache('Coup de balai').id })).toContainEqual({ type: 'palier', membre: a, seuil: 100, bons: 1 });
    expect(etat.frise.paliers).toEqual({ [a]: 1 });
    expect([m(a).aGratter, m(b).aGratter]).toEqual([2, 1]);
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(etat.journal.filter((e) => e.type === 'palier')).toHaveLength(1);
    expect(m(a).aGratter).toBe(2);
  });
  it('continue sans fin, avec deux bons au septième palier', () => {
    expect([0, 1, 6, 7].map(seuilDe)).toEqual([100, 200, 700, 800]);
    etat.frise = { points: { [a]: 695 }, paliers: { [a]: 6 } };
    expect(faire(a, { type: 'tache.faire', id: tache('Coup de balai').id })).toContainEqual({ type: 'palier', membre: a, seuil: 700, bons: 2 });
    etat.frise.points[a] = 795;
    expect(faire(a, { type: 'tache.faire', id: tache('Coup de balai').id })).toContainEqual({ type: 'palier', membre: a, seuil: 800, bons: 1 });
  });
  it('garde le total et remplit la boîte le mois suivant', () => {
    etat.frise.points = { [a]: 400 };
    faire(a, { type: 'bon.gratter' });
    t = Date.parse('2026-12-01T00:30:00+01:00');
    expect(rafraichir(etat, t)).toBe(true);
    expect(etat.frise.points).toEqual({ [a]: 400 });
    expect(etat.paquet.lots.reduce((s, l) => s + l.nombre, 0)).toBe(42);
  });
});

describe('calendrier', () => {
  it('note qui a fait quoi chaque jour, et s’efface avec une annulation', () => {
    const j = dateDe(t); const { nom, points, id } = tache('Coup de balai');
    etat.frise.points[a] = 95;
    faire(a, { type: 'tache.faire', id });
    faire(b, { type: 'tache.imprevu', nom: 'Vider le grenier', points: 40 });
    expect(etat.calendrier).toEqual({ [j]: { [a]: { points, faits: [nom], bons: 1 }, [b]: { points: 40, faits: ['Vider le grenier'], bons: 0 } } });
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache' && e.membre === a)!.id });
    expect(Object.keys(etat.calendrier[j])).toEqual([b]);
    faire(b, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache' && e.membre === b)!.id });
    expect(etat.calendrier).toEqual({});
  });
  it('garde un an, pas plus', () => {
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    const avant = dateDe(t);
    t += 300 * 86_400_000; rafraichir(etat, t);
    expect(etat.calendrier).toHaveProperty(avant);
    t += 70 * 86_400_000; rafraichir(etat, t);
    expect(etat.calendrier).toEqual({});
  });
});

describe('boutique', () => {
  const prix = (id: string) => prixDuJour(habitDe(id)!, etat.id, dateDe(t));
  it('a un catalogue sans doublon, dont chaque modèle existe', () => {
    expect(new Set(HABITS.map((h) => h.id)).size).toBe(HABITS.length);
    for (const h of HABITS) expect([`pieces/${h.piece.f}`, `objets/${h.piece.f}`].some((f) => existsSync(`public/modeles/${f}.glb`)), h.nom).toBe(true);
    for (const c of COLLECTIONS) expect(piecesDe(c.id).tresor, c.nom).not.toBeNull();
  });
  it('vend un habit, le met sur le dos et l’enlève', () => {
    m(a).bulles = 100;
    faire(a, { type: 'habit.acheter', id: 'beret' });
    expect(m(a).bulles).toBe(100 - prix('beret'));
    expect(m(a).tenue.tete).toBe('beret');
    faire(a, { type: 'habit.porter', place: 'tete', id: null });
    expect(m(a).tenue.tete).toBeUndefined();
    faire(a, { type: 'habit.porter', place: 'tete', id: 'beret' });
    expect(m(a).tenue.tete).toBe('beret');
    expect(() => faire(a, { type: 'habit.acheter', id: 'beret' })).toThrow('déjà');
  });
  it('refuse sans bulles, les cadeaux de niveau, les trésors et l’garde-robe de l’autre', () => {
    expect(() => faire(a, { type: 'habit.acheter', id: 'beret' })).toThrow('manque');
    m(a).bulles = 9999;
    expect(() => faire(a, { type: 'habit.acheter', id: 'couronne' })).toThrow('niveau 20');
    expect(() => faire(a, { type: 'habit.acheter', id: 'tablier-d-or' })).toThrow('trésor');
    expect(() => faire(a, { type: 'habit.acheter', id: 'rien' })).toThrow('existe pas');
    expect(() => faire(a, { type: 'habit.porter', place: 'tete', id: 'beret' })).toThrow('garde-robe');
    expect(m(a).bulles).toBe(9999);
  });
  it('offre le trésor quand la collection est complète, même par cadeau', () => {
    m(a).bulles = 9999;
    const { pieces, tresor } = piecesDe('menage');
    pieces.slice(1).forEach((h) => faire(a, { type: 'habit.acheter', id: h.id }));
    expect(m(a).habits).not.toContain(tresor!.id);
    m(b).bulles = 100;
    const evts = faire(b, { type: 'habit.acheter', id: pieces[0].id, cadeau: true });
    expect(evts.map((e) => e.type)).toEqual(['habitOffert', 'collection', 'medaille']);
    expect(m(a).habits).toContain(tresor!.id);
    expect(m(b).habits).toEqual(['dragon-turquoise']);
  });
  it('fait trois petits prix, les mêmes toute la journée', () => {
    const v = vitrine(etat.id, dateDe(t));
    expect(new Set(v.map((h) => h.id)).size).toBe(3);
    expect(vitrine(etat.id, dateDe(t))).toEqual(v);
    v.forEach((h) => expect(prix(h.id)).toBeLessThan(h.prix));
  });
  it('change d’allure, mais pas n’importe comment', () => {
    faire(a, { type: 'membre.modifier', look: { ...m(a).look, coiffure: 4 } });
    expect(m(a).look.coiffure).toBe(4);
    expect(() => faire(a, { type: 'membre.modifier', look: { ...m(a).look, coiffure: 99 } })).toThrow('allure');
  });
  it('reprend une partie d’avant la boutique', () => {
    Object.assign(m(b), { xp: 210, look: undefined, tenue: undefined, habits: undefined, niveauVu: undefined, chapeau: 'pousse' });
    expect(rafraichir(etat, t)).toBe(true);
    expect(m(b)).toMatchObject({ niveauVu: 5, tenue: {}, habits: ['dragon-turquoise', 't-shirt-d-equipe', 'petit-slime', 'short-etoile', 'mini-dragon-turquoise'] });
    expect(m(b)).not.toHaveProperty('chapeau');
  });
});

describe('boîte à bons', () => {
  it('se gratte avec un bon gagné, jamais avec des bulles', () => {
    m(a).bulles = 999;
    expect(faire(a, { type: 'bon.gratter' })).toMatchObject([{ type: 'carte', membre: a }]);
    expect(etat.cartes[0]).toMatchObject({ titre: 'Resto en amoureux', proprietaire: a, origine: 'palier', statut: 'active' });
    expect(m(a)).toMatchObject({ aGratter: 0, bulles: 999 });
    expect(budgetRestant(etat, t)).toBe(25);
    expect(() => faire(a, { type: 'bon.gratter' })).toThrow('palier');
  });
  it('ne dépasse jamais le budget, et donne toujours un bon', () => {
    etat.reglages.budget = 40;
    m(a).aGratter = 70;
    for (let i = 0; i < 70; i++) { tirage = (i * 0.37) % 1; faire(a, { type: 'bon.gratter' }); }
    expect(m(a).aGratter).toBe(0);
    expect(etat.cartes).toHaveLength(70);
    expect(etat.cartes.reduce((s, c) => s + c.euros, 0)).toBeLessThanOrEqual(40);
  });
  it('se modifie : ajout et retrait', () => {
    faire(a, { type: 'paquet.ajouter', nombre: 2, carte: { titre: 'Bowling', detail: 'Perdant fait la vaisselle', rarete: 'epique', scene: 'cadeau', euros: 20 } });
    expect(etat.paquet.lots.at(-1)).toMatchObject({ titre: 'Bowling', nombre: 2 });
    faire(a, { type: 'paquet.nombre', id: etat.modele.at(-1)!.id, nombre: 0 });
    expect(etat.modele.some((l) => l.titre === 'Bowling')).toBe(false);
  });
});

describe('cartes, réglages, dates', () => {
  it('s’offrent puis s’utilisent, et expirent', () => {
    faire(a, { type: 'bon.gratter' });
    const { id } = etat.cartes[0];
    faire(a, { type: 'carte.offrir', id });
    expect(() => faire(a, { type: 'carte.utiliser', id })).toThrow(Refus);
    t += 31 * 86_400_000;
    expect(() => faire(b, { type: 'carte.utiliser', id })).toThrow('expiré');
  });
  it('un bon s’utilise quand l’autre valide', () => {
    faire(a, { type: 'bon.gratter' });
    const { id } = etat.cartes[0];
    expect(faire(a, { type: 'carte.utiliser', id })).toMatchObject([{ type: 'aValider', membre: a }]);
    expect(etat.cartes[0].statut).toBe('demandee');
    expect(() => faire(a, { type: 'carte.valider', id, oui: true })).toThrow('autre de valider');
    expect(() => faire(a, { type: 'carte.offrir', id })).toThrow(Refus);
    expect(() => faire(b, { type: 'carte.reprendre', id })).toThrow(Refus);
    expect(faire(b, { type: 'carte.valider', id, oui: true })).toMatchObject([{ type: 'validee', membre: b, oui: true }]);
    expect(etat.cartes[0].statut).toBe('utilisee');
    expect(() => faire(b, { type: 'carte.valider', id, oui: true })).toThrow(Refus);
  });
  it('« pas maintenant » ou annuler : le bon n’est jamais perdu', () => {
    faire(a, { type: 'bon.gratter' });
    const c = etat.cartes[0];
    t += 29 * 86_400_000;
    faire(a, { type: 'carte.utiliser', id: c.id });
    t += 5 * 86_400_000;
    faire(b, { type: 'carte.valider', id: c.id, oui: false });
    expect(c.statut).toBe('active');
    expect(c.expire).toBe(t + 7 * 86_400_000);
    faire(a, { type: 'carte.utiliser', id: c.id });
    faire(a, { type: 'carte.reprendre', id: c.id });
    expect(c.statut).toBe('active');
  });
  it('seul à la maison, un bon sert tout de suite', () => {
    faire(a, { type: 'bon.gratter' });
    etat.membres.pop();
    expect(faire(a, { type: 'carte.utiliser', id: etat.cartes[0].id })).toEqual([]);
    expect(etat.cartes[0].statut).toBe('utilisee');
  });
  it('prévient l’autre qu’un bon attend, puis la réponse', () => {
    faire(a, { type: 'bon.gratter' });
    const { id } = etat.cartes[0];
    const demande = annonces(etat, faire(a, { type: 'carte.utiliser', id }));
    expect(demande).toMatchObject([{ a: b, n: { titre: 'Glouton veut utiliser un bon', url: '/#/bons' } }]);
    expect(demande[0].n.tag.length).toBeLessThanOrEqual(20);
    expect(annonces(etat, faire(b, { type: 'carte.valider', id, oui: true }))).toMatchObject([{ a, n: { titre: 'Bon validé !' } }]);
  });
  it('change les mots d’une partie déjà commencée, sans rien perdre', () => {
    const lot = etat.modele.find((l) => l.scene === 'joker')!;
    lot.titre = 'Joker corvée'; etat.paquet.lots.find((l) => l.id === lot.id)!.titre = 'Joker corvée';
    etat.journal[0].texte = 'Glouton gagne le duel du jour'; etat.journal[1].texte = 'Glouton gagne « Joker corvée »';
    expect(rafraichir(etat, t)).toBe(true);
    expect(JSON.stringify(etat)).not.toMatch(/corvée|le duel/);
    expect(etat.modele).toHaveLength(32);
    expect(rafraichir(etat, t)).toBe(false);
  });
  it('refuse les réglages invalides', () => {
    for (const r of [{ budget: -1 }, { budget: 1.5 }, { plafond: '9' }, { nuitTranquille: 'oui' }, { __proto__x: 1 }])
      expect(() => faire(a, { type: 'reglages.modifier', reglages: r as never })).toThrow(Refus);
    faire(a, { type: 'reglages.modifier', reglages: { budget: 80 } });
    expect(etat.reglages.budget).toBe(80);
  });
  it('compte les semaines du lundi, à l’heure de Paris', () => {
    expect(semaineDe(Date.parse('2026-11-08T12:00:00+01:00'))).toBe('2026-11-02');
    expect(['2026-11-02', '2026-11-04', '2026-11-08'].map((j) => joursRestantsDeLaSemaine(Date.parse(`${j}T23:30:00+01:00`)))).toEqual([6, 4, 0]);
  });
});
