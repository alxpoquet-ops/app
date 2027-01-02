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
test('la projection additionne ce qui part, et trouve le point bas', () => {
  const l = [c('a', 100, 5), c('b', 50, 12), c('d', 30, 28)], paies = [{ nom: 'Paie', jour: 27, montant: 1500 }];
  const p = Plan.projection(l, paies, 1000, '2026-01-01', 30);
  assert.equal(p.sortant, 180);              // 100 + 50 + 30 sur 30 jours
  assert.equal(p.entrant, 1500);
  assert.equal(p.prochaine.date, '2026-01-27');
  assert.equal(p.avant.sortant, 150);        // a(5) + b(12) avant la paie du 27 ; d(28) après
  assert.equal(p.avant.restera, 850);
  assert.equal(p.bas.montant, 850);          // au plus bas juste avant la paie
  assert.equal(p.fin, 2320);                 // 1000 - 180 + 1500
});
test('la prochaine paie est la grosse rentrée, pas une petite aide', () => {
  const p = Plan.projection([c('a', 100, 10)], [{ nom: 'CAF', jour: 5, montant: 200 }, { nom: 'Salaire', jour: 27, montant: 2000 }], 800, '2026-01-01', 30);
  assert.equal(p.prochaine.date, '2026-01-27'); // pas le 5 (CAF, trop petite)
  assert.equal(p.entrant, 2200);                // mais la CAF compte dans les rentrées
});
test('un prélèvement prévu aujourd’hui est déjà dans le solde', () => {
  assert.equal(Plan.projection([c('a', 100, 1)], [], 500, '2026-01-01', 30).sortant, 0);
});
test('sans solde connu, pas de projection', () => assert.equal(Plan.projection([], [], null, '2026-01-01'), null));
test('le point bas passe sous zéro quand il le faut', () => {
  const p = Plan.projection([c('gros', 600, 10)], [], 400, '2026-01-01', 30);
  assert.equal(p.bas.montant, -200);
  assert.equal(p.bas.date, '2026-01-10');
});
test('la proposition réduit l’écart en laissant le plus gros à sa place', () => {
  const l = [c('pret', 800, 5, { categorie: 'pret' }), c('a', 300, 5), c('b', 200, 6), c('d', 20, 7)], paies = [{ nom: 'P', jour: 27, montant: 1500 }, { nom: 'Q', jour: 12, montant: 1500 }];
  const r = Plan.proposer(l, paies);
  assert.ok(!r.pret && r.a);
  const ecart = s => { const x = Plan.periodes(l.map(k => ({ ...k, souhait: r[k.id] })), paies, s); return Math.abs(x[0].reste - x[1].reste); };
  assert.ok(ecart(true) < ecart(false));
});
