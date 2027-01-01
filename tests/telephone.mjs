// Les écrans sortis de l'APK, contre un vrai WordPress local.
// Usage : WP_DIR=/chemin/wordpress node tests/telephone.mjs (après outils/telephone.mjs, avec VITE_SERVEUR=http://localhost:8790/...)
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Les deux prénoms de l'essai, au choix : NOMS=Un,Deux
const [LUI, ELLE] = (process.env.NOMS ?? 'Glouton,Praline').split(',');
const { chromium } = createRequire(import.meta.url)('playwright');

const WP = process.env.WP_DIR, PHOTOS = process.env.PHOTOS, SITE = 'http://localhost:8790', JEU = `${SITE}/wp-json/calecon/v1/jeu`;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
const plugin = `${WP}/wp-content/plugins/calecon-balai`;
rmSync(plugin, { recursive: true, force: true });
execFileSync('unzip', ['-q', 'sortie/calecon-balai-extension.zip', '-d', `${WP}/wp-content/plugins`]);
execFileSync('php', [`${WP}/../poser.php`]);
const ecrans = mkdtempSync(join(tmpdir(), 'apk-'));
execFileSync('unzip', ['-q', `sortie/${readdirSync('sortie').filter((f) => f.endsWith('.apk')).sort((x, y) => statSync(`sortie/${y}`).mtimeMs - statSync(`sortie/${x}`).mtimeMs)[0]}`, 'assets/*', '-d', ecrans]);
const cle = /^VITE_CLE=(\S+)/m.exec(readFileSync('.env.telephone', 'utf8'))[1];

const php = spawn('php', ['-S', 'localhost:8790', '-t', WP], { env: { ...process.env, PHP_CLI_SERVER_WORKERS: '4' }, detached: true });
let journal = ''; php.stderr.on('data', (d) => { journal += d; });
// Le vrai site est public ; ici il est sur cette machine, ce que Chrome bloque d'habitude.
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] });
const erreurs = []; let code = 0;
const brut = async (corps) => { const r = await fetch(JEU, { method: 'POST', body: JSON.stringify(corps) }); return { s: r.status, j: await r.json() }; };
const etape = (s) => console.log('ok  ', s);
try {
  for (let i = 0; i < 60; i++) { try { await fetch(SITE); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  const telephone = async (nom, width = 390) => {
    const c = await nav.newContext({ viewport: { width, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    await c.route('https://appassets.androidplatform.net/**', (r) => { const p = new URL(r.request().url()).pathname; return r.fulfill({ path: `${ecrans}/assets/app${p}` }); });
    await c.addInitScript(() => { window.carnet = {}; window.Calecon = {
      partager: (t) => { window.carnet.partage = t; }, relier: (s, j) => { window.carnet.jeton = j; }, notifications: () => !!window.carnet.actif, activer: () => { window.carnet.actif = true; }, couper: () => { window.carnet.actif = false; } }; });
    const p = await c.newPage(); p.setDefaultTimeout(9000);
    p.on('pageerror', (e) => erreurs.push(`${nom} : ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/status of 4/.test(m.text()) && erreurs.push(`${nom} : ${m.text()}`));
    await p.goto('https://appassets.androidplatform.net/index.html#/');
    return p;
  };
  const photo = async (p, n) => { if (PHOTOS) { await p.waitForTimeout(300); await p.screenshot({ path: `${PHOTOS}/${n}.png` }); } };
  /** Referme les fêtes, et vérifie que la 3D y démarre. */
  const feter = async (p) => { await p.waitForTimeout(250); while (await p.locator('.fete').count()) { assert.equal(await p.locator('.panne').count(), 0, 'la 3D ne démarre pas'); await p.getByRole('button', { name: 'Continuer' }).click(); await p.waitForTimeout(80); } };
  const aller = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(80); };

  assert.equal((await brut({ op: 'creer', cle: 'fausse', doc: '{}' })).s, 400);
  assert.equal((await brut({ op: 'etat', jeton: 'x' })).s, 401);
  const A = await telephone('A'), B = await telephone('B', 360);
  // L'ouverture recouvre l'écran au moins cinq secondes, un peu plus sur une machine lente.
  for (const p of [A, B]) await p.locator('#lancement').waitFor({ state: 'detached', timeout: 30_000 });
  await A.getByRole('button', { name: 'Créer notre maison' }).click();
  await A.getByLabel('Comment s’appelle').fill(`${LUI}`); await A.getByRole('button', { name: 'Emménager' }).click();
  const inv = (await A.locator('.code-grand').textContent()).trim(); await photo(A, 't1-invite');
  await A.getByRole('button', { name: 'Envoyer l’invitation' }).click();
  assert.match(await A.evaluate(() => window.carnet.partage), new RegExp(inv));
  await B.getByRole('button', { name: 'J’ai un code' }).click(); await B.getByLabel('Code reçu').fill(inv.toLowerCase()); await B.getByRole('button', { name: 'Continuer' }).click();
  await B.getByLabel('Comment s’appelle').fill(`${ELLE}`); await B.getByRole('button', { name: 'Rejoindre la maison' }).click();
  await aller(A, '#/salon'); await A.locator('.habitant.d .present').waitFor(); await photo(A, 't2-salon'); await aller(A, '#/'); await B.locator('.cahier').waitFor(); await photo(A, 't2-agenda');
  assert.equal((await brut({ op: 'entrer', code: inv, sonde: true })).s, 400);
  assert.equal((await brut({ op: 'creer', cle, doc: JSON.stringify({ membres: [{ id: 'z' }], reglages: {} }) })).s, 400);
  etape('création et arrivée à deux, code à usage unique, maison fermée aux autres');

  // Chacun coche la première tâche de sa colonne, au même instant.
  const mienne = (p) => p.locator('.colonne').first().locator('.billet.afaire').first(); const nomDe = async (p) => (await mienne(p).locator('b').innerText()).trim();
  const [nA, nB] = [await nomDe(A), await nomDe(B)]; assert.notEqual(nA, nB);
  await Promise.all([A, B].map((p) => mienne(p).locator('.billet-coche').click()));
  for (const p of [A, B]) await p.waitForFunction(() => document.querySelectorAll('.billet.attend').length === 2);
  await A.getByRole('button', { name: `Valider : ${nB}` }).first().click(); await B.getByRole('button', { name: `Valider : ${nA}` }).first().click();
  for (const p of [A, B]) await p.waitForFunction(() => document.querySelectorAll('.billet.fait').length === 2 && !document.querySelector('.billet.attend, .bloc.valider'));
  etape('deux tâches cochées au même instant : aucune perdue, et chacun valide l’autre');
  await aller(A, '#/routines'); await A.locator('.tache', { hasText: 'Travaux' }).click(); await A.getByRole('button', { name: 'C’est fait !' }).click(); await B.getByRole('button', { name: 'Valider : Travaux' }).first().click(); await A.locator('.fete').waitFor();
  while (await A.locator('.fete').count()) { await A.getByRole('button', { name: 'Continuer' }).click(); await A.waitForTimeout(80); }
  await aller(B, '#/boutique/collections'); await B.locator('.collection').first().waitFor(); await B.waitForFunction(() => document.querySelector('.cabine canvas.pret'), undefined, { timeout: 25_000 }); await photo(B, 't2-boutique');
  await aller(A, '#/boutique/haut'); await A.locator('.article', { hasText: 'T-shirt corail' }).click(); await A.locator('.caisse').getByRole('button', { name: 'Acheter' }).click(); await A.locator('.caisse').getByRole('button', { name: 'Enlever' }).waitFor();
  await A.waitForFunction(() => document.querySelector('.cabine canvas.pret'), undefined, { timeout: 25_000 }); await photo(A, 't2-achat');
  await B.locator('.message', { hasText: 'T-shirt corail' }).waitFor();
  etape('la 3D sort de l’APK, un habit s’achète et l’autre le voit');
  await aller(B, '#/duo'); await B.locator('.bullojis button').first().click(); await A.locator('.bulloji-geant').waitFor();
  etape('niveau gagné et bulloji reçu en direct');

  // Le direct : l'un tourne son personnage et essaie un habit, l'autre le voit sans rien toucher.
  await aller(B, '#/autre'); await B.locator('.direct', { hasText: 'En direct' }).waitFor(); await B.waitForFunction(() => document.querySelector('.cabine canvas.pret'), undefined, { timeout: 25_000 });
  await aller(A, '#/salon'); await A.waitForFunction(() => document.querySelector('.salon canvas.pret'), undefined, { timeout: 25_000 }); await A.evaluate(() => scrollTo(0, 0)); await A.waitForTimeout(1200);
  const image = () => B.evaluate(() => document.querySelector('.cabine canvas').toDataURL()); const deFace = await image();
  const s = await A.locator('.salon canvas').boundingBox(); await A.mouse.move(s.x + s.width * .3, s.y + s.height * .55); await A.mouse.down(); await A.mouse.move(s.x + s.width * .62, s.y + s.height * .55, { steps: 8 });
  const t0 = Date.now(); while (await image() === deFace) { assert.ok(Date.now() - t0 < 4000, 'le personnage ne tourne pas chez l’autre'); await A.waitForTimeout(40); }
  console.log(`   vu chez l’autre après ${Date.now() - t0} ms`); await A.waitForTimeout(900); await photo(B, 't2b-tourne'); await A.mouse.up();
  await aller(A, '#/boutique/tete'); await A.locator('.article').nth(3).click(); await B.locator('.valider', { hasText: 'essaie des habits' }).waitFor(); await B.locator('.porte-liste .bloc').first().waitFor(); await photo(B, 't2b-essaie');
  await aller(A, '#/taches'); await B.locator('.valider', { hasText: `${LUI} est là` }).waitFor();
  etape('en direct : le personnage qui tourne et l’habit essayé se voient chez l’autre');

  // Une semaine plus tard : on recule le début de semaine dans la partie gardée par le serveur.
  const jetonA = await A.evaluate(() => window.carnet.jeton);
  const lu = (await brut({ op: 'etat', jeton: jetonA, v: -1 })).j; const partie = JSON.parse(lu.doc);
  partie.semaine.debut = new Date(Date.parse(partie.semaine.debut) - 7 * 86_400_000).toISOString().slice(0, 10); partie.reglages.objectif = 70;
  assert.equal((await brut({ op: 'ecrire', jeton: jetonA, v: lu.v, doc: JSON.stringify(partie) })).j.v, lu.v + 1);
  await A.locator('.fete', { hasText: 'Tu gagnes la semaine' }).waitFor(); await A.waitForFunction(() => document.querySelector('.fete canvas.pret'), undefined, { timeout: 25_000 }); await photo(A, 't3-semaine'); await feter(A);
  await B.locator('.fete', { hasText: `${LUI} gagne la semaine` }).waitFor(); await feter(B); await feter(A);
  await aller(A, '#/duo'); await A.getByRole('link', { name: /Ton bon ultime/ }).click(); await A.getByRole('button', { name: 'Petit-déj au lit' }).click(); await photo(A, 't4-demande');
  await A.getByRole('button', { name: `Demander à ${ELLE}` }).click(); await aller(B, '#/bons'); await B.getByRole('button', { name: 'Avec plaisir' }).waitFor(); await photo(B, 't4-reponse'); await B.getByRole('button', { name: 'Avec plaisir' }).click();
  await A.locator('.album .carte', { hasText: 'Petit-déj' }).waitFor(); await A.waitForFunction(() => !document.querySelector('.album')?.textContent.includes('attente'));
  await aller(A, '#/demande'); await A.getByText('Il est pour la personne').waitFor();
  etape('la semaine se termine : un seul bon ultime, pour le meilleur, et l’autre accepte');
  await A.locator('.fete', { hasText: 'En tête' }).waitFor(); await feter(A);
  await aller(B, '#/gratter'); await B.locator('.bon-neuf').click(); await B.getByRole('button', { name: 'Tout découvrir' }).click(); await B.getByText('Gagné :').waitFor();
  await aller(B, '#/bons'); await B.locator('.album button').first().click(); await B.getByRole('button', { name: 'Utiliser maintenant' }).click();
  await A.locator('.bon-attend').getByRole('button', { name: 'Je valide' }).click(); await B.locator('.fete', { hasText: 'Bon validé' }).waitFor(); await B.getByRole('button', { name: 'Continuer' }).click();
  etape('le bon offert se gratte, et l’autre valide avant qu’il serve');
  const tout = (await A.content()) + (await B.content()) + readFileSync(`${ecrans}/assets/app/index.html`, 'utf8') + execFileSync('sh', ['-c', `cat ${ecrans}/assets/app/assets/*.js`], { encoding: 'utf8' });
  // Les mots trop durs ne s'affichent nulle part, même dans une partie commencée avec l'ancienne version.
  const vieux = (await brut({ op: 'etat', jeton: jetonA, v: -1 })).j; const ancienne = JSON.parse(vieux.doc);
  ancienne.modele.find((l) => l.scene === 'joker').titre = 'Joker corvée'; ancienne.journal[0].texte = `${LUI} gagne le duel du jour`;
  assert.equal((await brut({ op: 'ecrire', jeton: jetonA, v: vieux.v, doc: JSON.stringify(ancienne) })).j.v, vieux.v + 1);
  await A.waitForTimeout(3500);
  for (const h of ['', 'taches', 'objectif', 'demande', 'bons', 'gratter', 'boite', 'boutique', 'garde-robe', 'duo', 'calendrier', 'maison', 'moi', 'autre', 'salon', 'routines', 'medailles', 'coffre', 'calendrier']) {
    await aller(A, `#/${h}`); const texte = await A.locator('#app').innerText();
    assert.ok(texte.length > 60 && !/corvée|duel|revanche|perdant/i.test(texte), `mot trop dur dans ${h || 'accueil'}`);
  }
  await aller(A, '#/boite'); await A.getByText('Joker coup de main').first().waitFor();
  etape('aucun mot trop dur à l’écran, même avec une ancienne partie');
  // INTERDITS : d'autres mots que l'appli ne doit jamais contenir, séparés par des |
  assert.ok(!new RegExp(['anthropic', process.env.INTERDITS].filter(Boolean).join('|'), 'i').test(tout));
  etape('aucun mot interdit dans l’appli');

  for (const h of ['#/gratter', '#/bons', '#/']) { assert.equal(await A.evaluate(() => window.retour()), true); assert.equal(await A.evaluate(() => location.hash), h); await A.waitForTimeout(80); } assert.equal(await A.evaluate(() => window.retour()), false);
  const jB = await B.evaluate(() => window.carnet.jeton); const doc = async () => (await brut({ op: 'etat', jeton: await A.evaluate(() => window.carnet.jeton), v: -1 })).j;
  await B.context().close(); await new Promise((r) => setTimeout(r, 20_500));
  await aller(A, '#/maison'); if (/true/.test(await A.getByRole('switch', { name: /Nuit tranquille/ }).getAttribute('aria-checked'))) { await A.getByRole('switch', { name: /Nuit tranquille/ }).click(); await A.locator('[role=switch][aria-checked=false]', { hasText: 'Nuit' }).waitFor(); }
  await aller(A, '#/duo'); await A.locator('.bullojis button').first().click(); await A.getByText('Tu as envoyé').first().waitFor();
  const n1 = await brut({ op: 'notif', jeton: jB }); assert.equal(n1.j.liste.find((x) => x.tag === 'bulloji').corps, `${LUI} t’envoie un câlin`); assert.equal((await brut({ op: 'notif', jeton: jB })).j.liste.length, 0);
  assert.equal((await doc()).presents.length, 1);
  etape('l’absent reçoit sa notification, une seule fois');

  const jA = await A.evaluate(() => window.carnet.jeton); await A.context().close();
  const d0 = (await brut({ op: 'etat', jeton: jA, v: -1 })).j;
  const course = await Promise.all(Array.from({ length: 8 }, () => brut({ op: 'ecrire', jeton: jA, v: d0.v, doc: d0.doc })));
  assert.equal(course.filter((x) => x.j.ok && !x.j.conflit).length, 1); assert.equal(course.filter((x) => x.j.conflit).length, 7);
  assert.equal((await brut({ op: 'inconnue', jeton: jA })).s, 400);
  assert.equal((await brut({ op: 'ecrire', jeton: jA, v: d0.v + 1, doc: '{"membres":[]}' })).s, 400);
  etape('huit écritures simultanées : une seule gagne');
  assert.deepEqual(erreurs, []); console.log('Tout est bon.');
} catch (e) {
  code = 1; console.error(e, erreurs, journal.split('\n').filter((l) => /error|warning|fatal/i.test(l)).slice(-8));
  if (PHOTOS) for (const [i, c] of nav.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${PHOTOS}/t-echec-${i}.png` });
} finally { await nav.close(); process.kill(-php.pid, 'SIGTERM'); rmSync(ecrans, { recursive: true, force: true }); }
process.exit(code);
