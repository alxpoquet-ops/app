import { existsSync } from 'node:fs';
import { COLLECTIONS, HABITS, habitDe, piecesDe, prixDuJour, vitrine } from '../src/partage/garderobe';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ajouterMembre, appliquer, budgetRestant, dateDe, demanderVoeu, echeance, joursRestantsDuMois, moisDe,
  niveauDe, nouvelEtat, rafraichir, Refus, rendreVerdict, semaineDe, voeuxRestants, type ReponseGenie,
} from '../src/partage/regles';
import type { Action, Etat, Tache } from '../src/partage/types';

let n = 0;
let t = 0;
let tirage = 0;
let etat: Etat;
let a = '';
let b = '';
const base = () => ({ maintenant: t, id: () => `i${++n}`, hasard: () => tirage });
const faire = (moi: string, action: Action) => { t += 61_000; return appliquer(etat, action, { ...base(), moi }); };
const tache = (nom: string): Tache => etat.taches.find((x) => x.nom === nom)!;
const m = (id: string) => etat.membres.find((x) => x.id === id)!;
const verdict = (plus: Partial<ReponseGenie> = {}): ReponseGenie => ({
  decision: 'accorde', message: 'Oui', titre: 'Balade', detail: 'En forêt', prix: 100, euros: 0, rarete: 'rare', scene: 'foret', engage_autre: true, ...plus,
});
const voeu = (moi: string, plus?: Partial<ReponseGenie>) => {
  const v = demanderVoeu(etat, 'une balade', { ...base(), moi });
  rendreVerdict(etat, v.id, verdict(plus), t);
  return etat.voeux.find((x) => x.id === v.id)!;
};

beforeEach(() => {
  t = Date.parse('2026-11-04T10:00:00+01:00');
  tirage = 0;
  etat = nouvelEtat('maison', base());
  a = ajouterMembre(etat, 'Glouton', 'bleu', base()).id;
  b = ajouterMembre(etat, 'Praline', 'corail', base()).id;
});

describe('maison', () => {
  it('part avec un paquet de 20 cartes qui tient dans le budget', () => {
    expect(etat.modele.reduce((s, l) => s + l.nombre, 0)).toBe(20);
    expect(etat.modele.reduce((s, l) => s + l.nombre * l.euros, 0)).toBeLessThanOrEqual(etat.reglages.budget);
  });
  it('refuse une troisième personne', () => expect(() => ajouterMembre(etat, 'Zed', 'vert', base())).toThrow(Refus));
});

describe('tâches', () => {
  it('donne XP, bulles et points de frise', () => {
    faire(a, { type: 'tache.faire', id: tache('Faire à manger').id });
    expect(m(a)).toMatchObject({ xp: 20, bulles: 20, serie: { jours: 1 } });
    expect(etat.frise.points).toBe(20);
    expect(echeance(tache('Faire à manger'), t)).toBe(1);
  });
  it('s’annule et remet tout comme avant', () => {
    faire(a, { type: 'tache.faire', id: tache('Le linge, de A à Z').id });
    faire(a, { type: 'geste.annuler', id: etat.journal[0].id });
    expect(m(a)).toMatchObject({ xp: 0, bulles: 0 });
    expect(etat.frise.points).toBe(0);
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
  it('respecte le plafond du jour, remis à zéro le lendemain', () => {
    faire(a, { type: 'tache.faire', id: tache('Travaux').id });
    const evts = faire(a, { type: 'tache.faire', id: tache('Travaux').id });
    expect(m(a).xp).toBe(120);
    expect(evts.some((e) => e.type === 'plafond')).toBe(true);
    t += 86_400_000;
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(m(a).xp).toBe(130);
    expect(m(a).serie.jours).toBe(2);
  });
  it('récompense le défi à deux une seule fois par jour', () => {
    for (const nom of ['Faire le lit', 'Coup de balai']) faire(a, { type: 'tache.faire', id: tache(nom).id });
    faire(b, { type: 'tache.faire', id: tache('Courrier').id });
    expect(etat.jour.defi).toBe(false);
    const avant = m(b).bulles;
    faire(b, { type: 'tache.faire', id: tache('Papiers').id });
    expect(etat.jour.defi).toBe(true);
    expect(m(b).bulles).toBe(avant + 25 + 15);
    faire(b, { type: 'tache.faire', id: tache('La vaisselle').id });
    expect(etat.journal.filter((e) => e.type === 'defi')).toHaveLength(1);
  });
});

describe('niveaux et frise', () => {
  it('monte de niveau et reçoit les habits de ces niveaux', () => {
    expect(niveauDe(39).niveau).toBe(1);
    expect(niveauDe(40).niveau).toBe(2);
    expect(niveauDe(208).niveau).toBe(5);
    m(a).xp = 200;
    const evts = faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(evts).toContainEqual(expect.objectContaining({ type: 'niveau', niveau: 5, habits: ['t-shirt-slimenage', 'petit-slime', 'short-etoile'] }));
    expect(m(a).tenue).toMatchObject({ haut: 't-shirt-slimenage', compagnon: 'petit-slime' });
    const bulles = m(a).bulles;
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    expect(faire(a, { type: 'tache.faire', id: tache('Coup de balai').id }).some((e) => e.type === 'niveau')).toBe(false);
    expect(m(a).bulles).toBe(bulles);
    expect(m(a).habits).toHaveLength(3);
  });
  it('donne chaque palier une seule fois, même après une annulation', () => {
    etat.frise.points = 95;
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(etat.frise.atteints).toEqual([0]);
    faire(a, { type: 'geste.annuler', id: etat.journal.find((e) => e.type === 'tache')!.id });
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(etat.journal.filter((e) => e.type === 'palier')).toHaveLength(1);
  });
  it('remplace le fast-food si le budget est épuisé', () => {
    etat.reglages.budget = 0;
    etat.frise = { mois: moisDe(t), points: 645, atteints: [0, 1, 2, 3] };
    faire(a, { type: 'tache.faire', id: tache('Coup de balai').id });
    expect(etat.cartes).toHaveLength(0);
    expect(m(b).piochesGratuites).toBe(3);
  });
  it('repart à zéro le mois suivant, avec un paquet plein', () => {
    etat.frise.points = 400;
    faire(a, { type: 'pioche.tirer' });
    t = Date.parse('2026-12-01T00:30:00+01:00');
    expect(rafraichir(etat, t)).toBe(true);
    expect(etat.frise.points).toBe(0);
    expect(etat.paquet.lots.reduce((s, l) => s + l.nombre, 0)).toBe(20);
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
    faire(a, { type: 'habit.acheter', id: 'balai' });
    expect(m(a).bulles).toBe(100 - prix('balai'));
    expect(m(a).tenue.mainD).toBe('balai');
    faire(a, { type: 'habit.porter', place: 'mainD', id: null });
    expect(m(a).tenue.mainD).toBeUndefined();
    faire(a, { type: 'habit.porter', place: 'mainD', id: 'balai' });
    expect(m(a).tenue.mainD).toBe('balai');
    expect(() => faire(a, { type: 'habit.acheter', id: 'balai' })).toThrow('déjà');
  });
  it('refuse sans bulles, les cadeaux de niveau, les trésors et l’armoire de l’autre', () => {
    expect(() => faire(a, { type: 'habit.acheter', id: 'balai' })).toThrow('manque');
    m(a).bulles = 9999;
    expect(() => faire(a, { type: 'habit.acheter', id: 'couronne' })).toThrow('niveau 20');
    expect(() => faire(a, { type: 'habit.acheter', id: 'balai-d-or' })).toThrow('trésor');
    expect(() => faire(a, { type: 'habit.acheter', id: 'rien' })).toThrow('existe pas');
    expect(() => faire(a, { type: 'habit.porter', place: 'mainD', id: 'balai' })).toThrow('armoire');
    expect(m(a).bulles).toBe(9999);
  });
  it('offre le trésor quand la collection est complète, même par cadeau', () => {
    m(a).bulles = 9999;
    const { pieces, tresor } = piecesDe('menage');
    pieces.slice(1).forEach((h) => faire(a, { type: 'habit.acheter', id: h.id }));
    expect(m(a).habits).not.toContain(tresor!.id);
    m(b).bulles = 100;
    const evts = faire(b, { type: 'habit.acheter', id: pieces[0].id, cadeau: true });
    expect(evts.map((e) => e.type)).toEqual(['habitOffert', 'collection']);
    expect(m(a).habits).toContain(tresor!.id);
    expect(m(b).habits).toHaveLength(0);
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
    expect(m(b)).toMatchObject({ niveauVu: 5, tenue: {}, habits: ['t-shirt-slimenage', 'petit-slime', 'short-etoile'] });
    expect(m(b)).not.toHaveProperty('chapeau');
  });
});

describe('pioche', () => {
  it('utilise la pioche gratuite, puis des bulles', () => {
    faire(a, { type: 'pioche.tirer' });
    expect(etat.cartes[0]).toMatchObject({ titre: 'Resto en amoureux', proprietaire: a });
    expect(() => faire(a, { type: 'pioche.tirer' })).toThrow('80 bulles');
    m(a).bulles = 100;
    faire(a, { type: 'pioche.tirer' });
    expect(m(a).bulles).toBe(20);
    expect(budgetRestant(etat, t)).toBe(15);
  });
  it('ne dépasse jamais le budget, même en vidant tout le paquet', () => {
    etat.reglages.budget = 40;
    m(a).piochesGratuites = 50;
    let tires = 0;
    for (;;) { tirage = (tires * 0.37) % 1; try { faire(a, { type: 'pioche.tirer' }); tires++; } catch { break; } }
    expect(tires).toBeGreaterThanOrEqual(17);
    expect(etat.cartes.reduce((s, c) => s + c.euros, 0)).toBeLessThanOrEqual(40);
  });
  it('se modifie : ajout et retrait', () => {
    faire(a, { type: 'paquet.ajouter', nombre: 2, carte: { titre: 'Bowling', detail: 'Perdant fait la vaisselle', rarete: 'epique', scene: 'cadeau', euros: 20 } });
    expect(etat.paquet.lots.at(-1)).toMatchObject({ titre: 'Bowling', nombre: 2 });
    faire(a, { type: 'paquet.nombre', id: etat.modele.at(-1)!.id, nombre: 0 });
    expect(etat.modele.some((l) => l.titre === 'Bowling')).toBe(false);
  });
});

describe('vœux', () => {
  it('attend l’accord de l’autre, et rend les bulles s’il refuse', () => {
    m(a).bulles = 150;
    const v = voeu(a);
    faire(a, { type: 'voeu.prendre', id: v.id });
    expect(m(a).bulles).toBe(50);
    expect(etat.cartes[0].statut).toBe('attente');
    expect(() => faire(a, { type: 'carte.repondre', id: etat.cartes[0].id, oui: true })).toThrow(Refus);
    expect(() => faire(a, { type: 'carte.utiliser', id: etat.cartes[0].id })).toThrow(Refus);
    faire(b, { type: 'carte.repondre', id: etat.cartes[0].id, oui: false });
    expect(m(a).bulles).toBe(150);
    expect(voeuxRestants(etat, a, t)).toBe(1);
  });
  it('limite à un vœu par semaine', () => {
    m(a).bulles = 500;
    const v = voeu(a, { engage_autre: false });
    faire(a, { type: 'voeu.prendre', id: v.id });
    expect(() => voeu(a)).toThrow('semaine');
    t += 7 * 86_400_000;
    expect(voeuxRestants(etat, a, t)).toBe(1);
  });
  it('corrige l’IA : budget dépassé, prix absurde, texte trop long', () => {
    expect(voeu(a, { euros: 61 }).statut).toBe('refuse');
    expect(voeu(a, { prix: -5 }).prix).toBe(20);
    expect(voeu(a, { prix: 99999 }).prix).toBe(600);
    expect(voeu(a, { titre: 'x'.repeat(90) }).carte!.titre.length).toBe(28);
  });
  it('n’est pas prenable deux fois ni par l’autre', () => {
    m(a).bulles = 500; m(b).bulles = 500; etat.reglages.voeuxParSemaine = 5;
    const v = voeu(a, { engage_autre: false });
    expect(() => faire(b, { type: 'voeu.prendre', id: v.id })).toThrow(Refus);
    faire(a, { type: 'voeu.prendre', id: v.id });
    expect(() => faire(a, { type: 'voeu.prendre', id: v.id })).toThrow(Refus);
  });
  it('limite le nombre de demandes à l’IA par jour', () => {
    for (let i = 0; i < 6; i++) voeu(a, { decision: 'refuse' });
    expect(() => voeu(a)).toThrow('demain');
  });
});

describe('cartes, réglages, dates', () => {
  it('s’offrent puis s’utilisent, et expirent', () => {
    faire(a, { type: 'pioche.tirer' });
    const { id } = etat.cartes[0];
    faire(a, { type: 'carte.offrir', id });
    expect(() => faire(a, { type: 'carte.utiliser', id })).toThrow(Refus);
    t += 31 * 86_400_000;
    expect(() => faire(b, { type: 'carte.utiliser', id })).toThrow('expiré');
  });
  it('refuse les réglages invalides', () => {
    for (const r of [{ budget: -1 }, { budget: 1.5 }, { plafond: '9' }, { nuitTranquille: 'oui' }, { __proto__x: 1 }])
      expect(() => faire(a, { type: 'reglages.modifier', reglages: r as never })).toThrow(Refus);
    faire(a, { type: 'reglages.modifier', reglages: { budget: 80 } });
    expect(etat.reglages.budget).toBe(80);
  });
  it('compte les semaines du lundi et les mois à l’heure de Paris', () => {
    expect(semaineDe(Date.parse('2026-11-08T12:00:00+01:00'))).toBe('2026-11-02');
    expect(moisDe(Date.parse('2026-11-30T23:30:00Z'))).toBe('2026-12');
    expect(joursRestantsDuMois(Date.parse('2026-11-04T10:00:00Z'))).toBe(26);
  });
});
