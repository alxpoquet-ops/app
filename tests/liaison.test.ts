import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ajouterMembre, nouvelEtat } from '../src/partage/regles';
import type { Etat } from '../src/partage/types';

/** Un faux site : il garde la partie et refuse une écriture faite sur une vieille version. */
let site: { v: number; doc: string }, panne: 'non' | 'coupe' | 'reponse', ecritures: number;
let api: typeof import('../src/app/wordpress'), a = '', n = 0;
const base = () => ({ maintenant: Date.now(), id: () => `i${++n}`, hasard: () => 0 });
const memoire = new Map<string, string>();
const partie = () => JSON.parse(site.doc) as Etat;

beforeEach(async () => {
  vi.resetModules(); memoire.clear(); panne = 'non'; ecritures = 0;
  vi.stubEnv('VITE_SERVEUR', 'https://exemple.test/jeu');
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, x: string) => memoire.set(k, x), removeItem: (k: string) => memoire.delete(k) });
  const e = nouvelEtat('maison', base()); a = ajouterMembre(e, 'Glouton', 'bleu', base()).id; ajouterMembre(e, 'Praline', 'corail', base());
  site = { v: 1, doc: JSON.stringify(e) };
  vi.stubGlobal('fetch', async (_: string, o: RequestInit) => {
    if (panne === 'coupe') throw new TypeError('réseau');
    const d = JSON.parse(o.body as string); const infos = { moi: a, presents: [a], code: null, evts: [] };
    let r: object = { v: site.v, ...infos, ...(d.v === site.v ? {} : { doc: site.doc }) };
    if (d.op === 'ecrire') { ecritures++; if (d.v === site.v) { site = { v: site.v + 1, doc: d.doc }; r = { v: site.v }; } else r = { ...r, conflit: true }; }
    if (panne === 'reponse') { panne = 'non'; throw new TypeError('réponse perdue'); }
    return new Response(JSON.stringify({ ok: true, t: Date.now(), ...r }));
  });
  api = await import('../src/app/wordpress'); api.ouvrir('jeton', 'onglet'); await api.apiWordpress('etat', {});
});
const lit = () => partie().taches.find((t) => t.nom === 'Faire le lit')!;
const cocher = () => { const j = api.jouer({ type: 'tache.faire', id: lit().id }); if (!j || !('tout' in j)) throw new Error('refusé'); return j; };

describe('la liaison avec le site', () => {
  it('montre l’action avant la réponse du site, avec les mêmes identifiants ensuite', async () => {
    const j = cocher();
    expect(ecritures).toBe(0);
    expect(j.tout.vue.aConfirmer).toHaveLength(1);
    const s = await j.suite;
    expect(s).toMatchObject({ ok: true, evts: [] });
    expect(s.vue.aConfirmer).toEqual(j.tout.vue.aConfirmer);
    expect(partie().aConfirmer).toEqual(j.tout.vue.aConfirmer);
  });
  it('enchaîne deux actions rapides, et rejoue par-dessus ce que l’autre a fait', async () => {
    const autre = partie(); autre.reglages.budget = 90; site = { v: 2, doc: JSON.stringify(autre) };
    const j = cocher(); const k = api.jouer({ type: 'geste.annuler', id: j.tout.vue.aConfirmer![0].id });
    expect(k && 'tout' in k && k.tout.vue.aConfirmer).toEqual([]);
    await j.suite; if (k && 'tout' in k) expect((await k.suite).ok).toBe(true);
    expect([partie().reglages.budget, partie().aConfirmer, lit().dernier]).toEqual([90, [], null]);
  });
  it('ne compte pas deux fois une action dont seule la réponse s’est perdue', async () => {
    panne = 'reponse';
    expect((await cocher().suite).ok).toBe(true);
    expect([partie().aConfirmer!.length, site.v]).toEqual([1, 2]);
  });
  it('sans réseau, revient en arrière et le dit', async () => {
    panne = 'coupe';
    const j = cocher(); const s = await j.suite;
    expect(s.ok).toBe(false);
    expect(s.vue.aConfirmer ?? []).toEqual([]);
    expect(partie().aConfirmer ?? []).toEqual([]);
  });
  it('rouvre la dernière partie sans réseau, mais jamais celle d’un autre accès', async () => {
    await cocher().suite; vi.resetModules(); panne = 'coupe';
    api = await import('../src/app/wordpress');
    expect(api.reprendre('jeton', 'onglet')!.aConfirmer).toHaveLength(1);
    expect(api.reprendre('autre jeton', 'onglet')).toBeNull();
    memoire.set('calecon.partie', '{"jeton":"jeton","etat":{}}');
    expect(api.reprendre('jeton2', 'x')).toBeNull(); expect(api.reprendre('jeton', 'x')).toBeNull();
  });
});
