// node --test tests/plan.test.js
const test = require('node:test'), assert = require('node:assert');
require('../appli/plan.js');
const c = (id, mensuel, jour, plus = {}) => ({ id, nom: id, mensuel, montant: mensuel, jour, periode: 1, statut: 'actif', categorie: 'assurance', moyen: 'prelevement', ...plus });

test('un contrat annuel ne tombe que le bon mois', () => {
  const l = [c('a', 10, 5), c('taxe', 30, 15, { periode: 12, montant: 360, dernier: '2025-10-15' })];
  assert.deepEqual(Plan.duMois(l, 2026, 10).map(p => p.montant), [10, 360]);
  assert.equal(Plan.duMois(l, 2026, 11).length, 1);
});
test('le 31 devient le dernier jour du mois', () => assert.equal(Plan.duMois([c('a', 10, 31)], 2026, 2)[0].jour, 28));
test('les prochains passent la fin d’année, sans les arrêtés', () => {
  const p = Plan.prochains([c('a', 10, 5), c('b', 5, 28), c('x', 9, 1, { statut: 'arrete' })], '2026-12-24', 3);
  assert.deepEqual(p.map(x => x.date), ['2026-12-28', '2027-01-05', '2027-01-28']);
});
test('les périodes vont d’une paie à la suivante', () => {
  const p = Plan.periodes([c('a', 100, 5), c('b', 200, 15), c('d', 50, 28)], [{ nom: 'P', jour: 27, montant: 1500 }, { nom: 'Q', jour: 10, montant: 1500 }, { nom: 'CAF', jour: 5, montant: 100 }]);
  assert.deepEqual(p.map(x => [x.debut, x.fin, x.recu, x.du]), [[10, 26, 1500, 200], [27, 9, 1600, 150]]);
});
test('une seule paie le 1er : tout le mois', () => assert.deepEqual(Plan.periodes([c('a', 100, 5)], [{ nom: 'P', jour: 1, montant: 1500 }]).map(x => [x.debut, x.fin, x.du]), [[1, 31, 100]]));
test('la proposition réduit l’écart en laissant le plus gros à sa place', () => {
  const l = [c('pret', 800, 5, { categorie: 'pret' }), c('a', 300, 5), c('b', 200, 6), c('d', 20, 7)], paies = [{ nom: 'P', jour: 27, montant: 1500 }, { nom: 'Q', jour: 12, montant: 1500 }];
  const r = Plan.proposer(l, paies);
  assert.ok(!r.pret && r.a);
  const ecart = s => { const x = Plan.periodes(l.map(k => ({ ...k, souhait: r[k.id] })), paies, s); return Math.abs(x[0].reste - x[1].reste); };
  assert.ok(ecart(true) < ecart(false));
});
