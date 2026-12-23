// Deux téléphones, un vrai serveur local, et un faux Génie (aucun appel payant). Usage : npm run e2e
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 8799, PORT_GENIE = 8798, URL_APP = `http://localhost:${PORT}`;
const PHOTOS = process.env.PHOTOS;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
execSync('npm run build', { stdio: 'ignore' });

const demandes = [];
const genie = createServer((req, res) => {
  let corps = '';
  req.on('data', (d) => { corps += d; });
  req.on('end', () => {
    const d = JSON.parse(corps); demandes.push({ d, entetes: req.headers });
    const refus = JSON.stringify(d.messages).includes('piège');
    const rep = { decision: 'contre', message: 'Le grand restaurant, c’est un peu lourd pour ce mois-ci. Et si on commençait par une balade ?', titre: 'Balade en forêt', detail: 'Une après-midi, vous deux', prix: 60, euros: 5, rarete: 'rare', scene: 'foret', engage_autre: true };
    setTimeout(() => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: d.model, content: refus ? [] : [{ type: 'text', text: JSON.stringify(rep) }], stop_reason: refus ? 'refusal' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
    }, 900);
  });
}).listen(PORT_GENIE);

const serveur = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--persist-to', mkdtempSync(join(tmpdir(), 'slimenage-')),
  '--var', 'ANTHROPIC_API_KEY:cle-de-test', '--var', `ANTHROPIC_BASE_URL:http://localhost:${PORT_GENIE}`], { env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, detached: true });
let journal = '';
serveur.stdout.on('data', (d) => { journal += d; }); serveur.stderr.on('data', (d) => { journal += d; });
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const erreurs = [];
let code = 0;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL_APP)).ok) break; } catch { /* pas prêt */ } if (i > 80) throw new Error('serveur muet'); await new Promise((r) => setTimeout(r, 250)); }
  const telephone = async (nom, largeur = 390) => {
    const c = await nav.newContext({ viewport: { width: largeur, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const p = await c.newPage(); p.setDefaultTimeout(9000);
    p.on('pageerror', (e) => erreurs.push(`${nom} : ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/status of 4|GPU stall|ERR_INTERNET_DISCONNECTED/.test(m.text()) && erreurs.push(`${nom} : ${m.text()}`));
    return p;
  };
  const photo = async (p, n) => {
    if (!PHOTOS) return;
    await p.waitForTimeout(350);
    // Les scènes 3D arrivent un peu après le reste.
    await p.waitForFunction(() => [...document.querySelectorAll('.scene3d canvas')].every((c) => c.classList.contains('pret')) && [...document.querySelectorAll('.portrait')].every((x) => x.querySelector('img')), undefined, { timeout: 25_000 }).catch(() => erreurs.push(`${n} : la 3D n'arrive pas`));
    await p.waitForTimeout(500);
    const deborde = await p.evaluate(() => document.documentElement.scrollWidth) - p.viewportSize().width;
    if (deborde > 0) erreurs.push(`${n} déborde de ${deborde}px`);
    await p.screenshot({ path: `${PHOTOS}/${n}.png` });
  };
  const aller = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(80); };
  const etape = (s) => console.log('ok  ', s);

  const A = await telephone('A'), B = await telephone('B', 360);
  await A.goto(URL_APP); await photo(A, '01-bienvenue');
  await A.getByRole('button', { name: 'Créer notre maison' }).click();
  await A.getByLabel('Comment s’appelle').fill('Glouton'); await photo(A, '02-creer');
  await A.getByRole('button', { name: 'Emménager' }).click();
  const invitation = (await A.locator('.code-grand').textContent()).trim(); await photo(A, '03-invite');
  etape('la maison est créée');

  await B.goto(`${URL_APP}/#/code/${invitation}`);
  await B.getByLabel('Comment s’appelle').fill('Praline'); await photo(B, '04-rejoindre');
  await B.getByRole('button', { name: 'Rejoindre la maison' }).click();
  await B.getByText('À faire aujourd’hui').waitFor();
  await A.locator('.habitant.d', { hasText: 'Praline' }).waitFor();
  await A.locator('.habitant.d .present').waitFor();
  etape('l’autre rejoint, visible en direct');

  const C = await telephone('C');
  await C.goto(URL_APP); await C.getByRole('button', { name: 'Créer notre maison' }).click();
  await C.getByLabel('Comment s’appelle').fill('Intrus'); await C.getByRole('button', { name: 'Emménager' }).click();
  await C.locator('.erreur', { hasText: /\w/ }).waitFor(); await photo(C, '05-intrus');
  assert.equal((await C.request.post(`${URL_APP}/api/code`, { data: { code: invitation } })).status() >= 400, true);
  assert.equal((await C.request.get(`${URL_APP}/api/etat`)).status(), 401);
  await C.context().close();
  etape('un inconnu ne peut ni créer, ni réutiliser le code, ni lire');

  await photo(B, '06-accueil-360');
  await A.locator('.tache').first().click();
  await A.locator('.tache.faite').waitFor(); await photo(A, '07-accueil-fait');
  await B.locator('.tache.faite', { hasText: 'Fait par Glouton' }).waitFor();
  etape('une tâche faite apparaît chez l’autre');
  await A.getByRole('button', { name: 'Annuler' }).click();
  await B.locator('.tache.faite').waitFor({ state: 'detached' });
  etape('et s’annule');

  await aller(A, '#/taches'); await A.waitForTimeout(600); await photo(A, '08-taches');
  const feter = async (p) => { await p.waitForTimeout(250); while (await p.locator('.fete').count()) { await p.getByRole('button', { name: 'Continuer' }).click(); await p.waitForTimeout(60); } };
  await A.locator('.tache', { hasText: 'Travaux' }).click();
  await A.locator('.fete', { hasText: 'Niveau' }).waitFor(); await photo(A, '09-niveau'); await feter(A);
  await A.locator('.tache', { hasText: 'Comptabilité' }).click();
  await B.locator('.fete', { hasText: 'Palier' }).waitFor(); await photo(B, '10-palier'); await feter(A); await feter(B);
  await A.getByRole('button', { name: 'Autre chose' }).click(); await A.getByLabel('Quoi donc').fill('Réparer l’étagère'); await photo(A, '11-imprevu');
  await A.getByRole('button', { name: 'C’est fait' }).click(); await A.locator('dialog').waitFor({ state: 'detached' });
  await A.getByRole('button', { name: 'Modifier', exact: true }).click(); await A.getByText('Ajouter une tâche').click();
  await A.getByLabel('Nom').fill('Arroser les plantes'); await photo(A, '12-editer'); await A.getByRole('button', { name: 'Enregistrer' }).click();
  await A.locator('.tache', { hasText: 'Arroser les plantes' }).waitFor();
  etape('niveaux, imprévu et nouvelle tâche');

  await aller(B, '#/duo'); await aller(A, '#/duo'); await photo(A, '13-duo');
  await B.locator('.slimojis button').nth(1).click();
  await A.locator('.slimoji-geant').waitFor(); await photo(A, '14-slimoji');
  etape('les slimojis arrivent en direct');

  await aller(A, '#/voeux'); await photo(A, '15-voeux');
  await A.getByLabel('Mon vœu').fill('Un grand resto étoilé'); await A.getByRole('button', { name: 'Envoyer au Génie' }).click();
  await A.getByText('laisse-moi essorer').waitFor(); await photo(A, '16-reflechit');
  await A.getByText('Et si plutôt').waitFor(); await photo(A, '17-verdict');
  const { d, entetes } = demandes[0];
  assert.equal(entetes.authorization, 'Bearer cle-de-test'); assert.equal(d.fallbacks, 'default'); assert.ok(d.output_config.format.schema);
  assert.match(d.messages[0].content, /<voeu>Un grand resto étoilé<\/voeu>/);
  await A.getByRole('button', { name: 'Demander à Praline' }).click();
  await aller(B, '#/cartes'); await B.getByRole('button', { name: 'Avec plaisir' }).waitFor(); await photo(B, '18-accord');
  await B.getByRole('button', { name: 'Avec plaisir' }).click();
  await A.locator('.message', { hasText: 'C’est oui' }).waitFor();
  etape('un vœu passe par le Génie, puis par l’accord de l’autre');
  await aller(B, '#/voeux'); await B.getByLabel('Mon vœu').fill('piège'); await B.getByRole('button', { name: 'Envoyer au Génie' }).click();
  await B.getByText('Pas celui-là').waitFor(); await photo(B, '19-refus');
  etape('un refus de l’IA est bien géré');

  await aller(A, '#/pioche'); await photo(A, '20-pioche');
  await A.locator('.dos').click(); await A.locator('.retourne').waitFor(); await A.waitForTimeout(600); await photo(A, '21-tiree');
  await A.getByText('Composer le paquet').click(); await photo(A, '22-paquet');
  await A.getByRole('button', { name: 'Ajouter une carte' }).click(); await A.getByLabel('Titre').fill('Bowling'); await A.getByLabel('Détail').fill('Le perdant fait la vaisselle'); await photo(A, '23-carte-neuve');
  await A.getByRole('button', { name: 'Ajouter au paquet' }).click(); await A.locator('.ligne-reglage', { hasText: 'Bowling' }).waitFor();
  await aller(A, '#/cartes'); await photo(A, '24-cartes'); await aller(B, '#/cartes'); await photo(B, '25-cartes-360');
  await A.locator('.album button').first().click(); await photo(A, '26-carte'); await A.getByRole('button', { name: 'Utiliser maintenant' }).click();
  await B.locator('.message', { hasText: 'joue' }).waitFor();
  etape('pioche, paquet modifiable et carte jouée');

  await aller(A, '#/frise'); await photo(A, '27-frise'); await aller(B, '#/frise'); await photo(B, '28-frise-360');
  await aller(A, '#/moi'); await photo(A, '29-moi');
  await A.getByRole('button', { name: 'Son allure' }).click(); await A.getByRole('button', { name: 'Cheveux' }).click(); await A.getByRole('button', { name: 'Bouclé' }).click(); await photo(A, '30-allure');
  await A.getByRole('button', { name: 'Garder' }).click(); await A.locator('.message', { hasText: 'allure' }).waitFor();
  etape('on change d’allure');
  const bourse = async () => Number((await A.locator('.cabine .pastille').textContent()).trim());
  await aller(A, '#/boutique'); await photo(A, '31-boutique'); await aller(B, '#/boutique'); await photo(B, '32-boutique-360');
  await aller(A, '#/boutique/haut'); const avant = await bourse();
  await A.locator('.article', { hasText: 'T-shirt à cœurs' }).click(); await photo(A, '33-essayage');
  assert.equal(await bourse(), avant, 'essayer ne coûte rien');
  await A.locator('.caisse').getByRole('button', { name: 'Acheter' }).click(); await A.locator('.caisse').getByRole('button', { name: 'Enlever' }).waitFor();
  assert.equal(await bourse(), avant - 25);
  await B.locator('.message', { hasText: 'T-shirt à cœurs' }).waitFor();
  etape('on essaie, on achète, et l’autre le voit');
  await aller(A, '#/boutique/chaussures'); await A.locator('.article', { hasText: 'Baskets lilas' }).click();
  await A.getByRole('button', { name: 'Offrir à Praline' }).click(); await photo(A, '34-offrir'); await A.getByRole('button', { name: 'Offrir pour' }).click();
  await B.locator('.message', { hasText: 't’offre' }).waitFor(); await B.getByRole('button', { name: 'Voir' }).click();
  await B.locator('.article', { hasText: 'Baskets lilas' }).click(); await B.locator('.caisse').getByRole('button', { name: 'Mettre' }).click(); await B.locator('.caisse').getByRole('button', { name: 'Enlever' }).waitFor(); await photo(B, '35-armoire');
  etape('un habit offert arrive dans l’armoire de l’autre');
  await aller(A, '#/boutique/collections'); await photo(A, '36-collections'); await A.locator('.collection', { hasText: 'Pirates' }).click();
  await A.getByRole('button', { name: 'Essayer toute la collection' }).click(); await photo(A, '37-pirates');
  await A.locator('.article', { hasText: 'Perroquet' }).click(); await A.locator('.verrou', { hasText: 'Complète' }).waitFor();
  etape('les collections s’essaient, le trésor reste fermé');
  await aller(A, '#/'); await photo(A, '38-salon');
  await aller(A, '#/maison'); await photo(A, '31-maison');
  await A.getByRole('button', { name: 'Code pour Praline' }).click();
  const secours = (await A.locator('.code-grand').textContent()).trim(); await photo(A, '32-secours');
  const D = await telephone('D'); await D.goto(URL_APP); await D.getByRole('button', { name: 'J’ai un code' }).click();
  await D.getByLabel('Code reçu').fill(secours); await D.getByRole('button', { name: 'Continuer' }).click();
  await D.locator('.habitant.g', { hasText: 'Praline' }).waitFor();
  etape('un nouveau téléphone retrouve son personnage');

  await D.reload(); await D.locator('.habitant.g', { hasText: 'Praline' }).waitFor();
  await D.evaluate(() => navigator.serviceWorker.ready); await D.reload(); await D.locator('.salon').waitFor();
  await D.context().setOffline(true); await D.reload(); await D.locator('.attente, .salon').waitFor();
  await D.context().setOffline(false); await D.locator('.salon').waitFor({ timeout: 25_000 });
  const manques = await (await D.context().newCDPSession(D)).send('Page.getInstallabilityErrors');
  assert.deepEqual(manques.installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
  etape('s’ouvre sans réseau, se reconnecte, et Chrome la juge installable');
  assert.deepEqual(erreurs, []);
  console.log('Tout est bon.');
} catch (e) {
  code = 1; console.error(e, erreurs, journal.split('\n').filter((l) => !/200 OK|304/.test(l)).join('\n').slice(-1500));
  if (PHOTOS) for (const [i, c] of nav.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${PHOTOS}/echec-${i}.png` });
} finally {
  await nav.close(); genie.close(); process.kill(-serveur.pid, 'SIGTERM');
}
process.exit(code);
