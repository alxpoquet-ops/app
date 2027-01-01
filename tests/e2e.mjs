// Deux téléphones et un vrai serveur local. Usage : npm run e2e
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Les deux prénoms de l'essai, au choix : NOMS=Un,Deux
const [LUI, ELLE] = (process.env.NOMS ?? 'Glouton,Praline').split(',');
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 8799, URL_APP = `http://localhost:${PORT}`;
const PHOTOS = process.env.PHOTOS;
if (PHOTOS) mkdirSync(PHOTOS, { recursive: true });
execSync('npm run build', { stdio: 'ignore' });

const serveur = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--persist-to', mkdtempSync(join(tmpdir(), 'calecon-'))], { env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, detached: true });
let journal = '';
serveur.stdout.on('data', (d) => { journal += d; }); serveur.stderr.on('data', (d) => { journal += d; });
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const erreurs = [];
let code = 0;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL_APP)).ok) break; } catch { /* pas prêt */ } if (i > 80) throw new Error('serveur muet'); await new Promise((r) => setTimeout(r, 250)); }
  const telephone = async (nom, largeur = 390) => {
    const c = await nav.newContext({ viewport: { width: largeur, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', hasTouch: true, isMobile: true, deviceScaleFactor: Number(process.env.FINESSE || 1), reducedMotion: 'reduce' });
    const p = await c.newPage(); p.setDefaultTimeout(9000);
    p.on('pageerror', (e) => erreurs.push(`${nom} : ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/status of 4|GPU stall|ERR_INTERNET_DISCONNECTED/.test(m.text()) && erreurs.push(`${nom} : ${m.text()}`));
    return p;
  };
  const photo = async (p, n) => {
    if (!PHOTOS) return;
    await p.locator('#lancement').waitFor({ state: 'detached', timeout: 25_000 });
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
  await A.getByLabel('Comment s’appelle').fill(`${LUI}`); await photo(A, '02-creer');
  await A.getByRole('button', { name: 'Emménager' }).click();
  const invitation = (await A.locator('.code-grand').textContent()).trim(); await photo(A, '03-invite');
  etape('la maison est créée');

  await B.goto(`${URL_APP}/#/code/${invitation}`);
  await B.getByLabel('Comment s’appelle').fill(`${ELLE}`); await photo(B, '04-rejoindre');
  await B.getByRole('button', { name: 'Rejoindre la maison' }).click();
  await B.locator('.cahier').waitFor(); await aller(A, '#/salon');
  await A.locator('.habitant.d', { hasText: `${ELLE}` }).waitFor();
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

  // L'agenda est déjà rempli, pour chacun, aujourd'hui et toute la semaine.
  await aller(A, '#/'); await photo(A, '06-agenda'); await photo(B, '06b-agenda-360');
  assert.deepEqual(await A.locator('.colonne-tete b').allInnerTexts(), [LUI, ELLE]);
  for (const k of [0, 1]) assert.ok(await A.locator('.colonne').nth(k).locator('.billet.afaire').count() > 0, 'une colonne est vide');
  await A.getByRole('button', { name: 'Semaine', exact: true }).click(); assert.ok(await A.locator('.semaine-jour .mini').count() > 3); await photo(A, '06c-semaine');
  await A.getByRole('button', { name: 'Mois', exact: true }).click(); await photo(A, '06d-mois'); await A.getByRole('button', { name: 'Jour', exact: true }).click();
  etape('l’agenda est déjà rempli pour les deux');
  const mienne = A.locator('.colonne').first().locator('.billet.afaire'); const premiere = (await mienne.first().locator('b').innerText()).trim();
  await mienne.first().locator('.billet-coche').click();
  await A.locator('.billet.attend', { hasText: 'À valider' }).waitFor(); await photo(A, '07-fait');
  await B.locator('.billet.attend', { hasText: 'Valide-la' }).waitFor(); await B.locator('.bloc.valider', { hasText: `${LUI} a fait une tâche` }).waitFor(); await photo(B, '07b-a-valider');
  etape('une tâche cochée apparaît chez l’autre, et ne compte pas encore');
  await B.getByRole('button', { name: /^Pas faite : / }).click(); await A.locator('.message', { hasText: 'n’a pas validé' }).waitFor(); await A.locator('.billet.attend').waitFor({ state: 'detached' });
  await A.locator('.billet.afaire', { hasText: premiere }).locator('.billet-coche').click(); await B.locator('.billet.attend').waitFor();
  etape('pas validée, elle redevient à faire');
  await A.locator('.message').getByRole('button', { name: 'Annuler' }).click();
  await B.locator('.billet.attend').waitFor({ state: 'detached' });
  etape('et s’annule');
  // Déplacer, confier : l'autre agenda bouge tout de suite.
  await A.locator('.colonne').first().locator('.billet', { hasText: premiere }).locator('.billet-corps').click(); await photo(A, '07c-fiche');
  await A.getByRole('button', { name: `Confier à ${ELLE}` }).click(); await B.locator('.message', { hasText: 'te confie' }).waitFor(); await B.locator('.colonne').first().locator('.billet', { hasText: premiere }).waitFor();
  await B.locator('.colonne').first().locator('.billet', { hasText: premiere }).locator('.billet-corps').click(); await B.getByRole('button', { name: 'Autre jour' }).click(); await photo(B, '07d-deplacer-360'); await B.locator('.choix-jours button').nth(4).click();
  await A.locator('.billet', { hasText: premiere }).waitFor({ state: 'detached' }); await A.locator('.marque-pages').waitFor();
  etape('on confie une tâche, et on la change de jour');

  await aller(A, '#/routines'); await A.waitForTimeout(600); await photo(A, '08-taches');
  const faire = async (p, nom) => { await aller(p, '#/routines'); await p.locator('.tache', { hasText: nom }).click(); await p.getByRole('button', { name: 'C’est fait !' }).click(); await p.locator('dialog').waitFor({ state: 'detached' }); };
  /** L'un coche, l'autre valide. */
  const valider = (p, nom) => p.getByRole('button', { name: `Valider : ${nom}` }).first().click();
  const feter = async (p) => { await p.waitForTimeout(250); while (await p.locator('.fete').count()) { assert.equal(await p.locator('.panne').count(), 0, 'la 3D ne démarre pas'); await p.getByRole('button', { name: 'Continuer' }).click(); await p.waitForTimeout(60); } };
  await faire(A, 'Travaux'); await valider(B, 'Travaux');
  await A.locator('.fete', { hasText: 'Niveau' }).waitFor(); await photo(A, '09-niveau'); await feter(A);
  await faire(A, 'Comptabilité'); await valider(B, 'Comptabilité');
  await A.locator('.fete', { hasText: '100 points' }).waitFor(); await photo(A, '10-palier'); await feter(A);
  await aller(B, '#/salon'); await B.getByText(`${LUI} mène de 120 points`).waitFor(); await aller(B, '#/'); assert.equal(await B.locator('.fete').count(), 0, 'le cadeau de l’un ne va pas à l’autre');
  await aller(A, '#/'); await A.getByRole('button', { name: 'Autre chose' }).click(); await A.getByLabel('Quoi donc').fill('Réparer l’étagère'); await photo(A, '11-imprevu');
  await A.getByRole('button', { name: 'C’est fait' }).click(); await A.locator('dialog').waitFor({ state: 'detached' }); await valider(B, 'Réparer l’étagère');
  // Une nouvelle tâche, tous les 5 jours, toujours pour la même personne.
  await A.getByRole('button', { name: 'Ajouter une tâche' }).click(); await A.getByLabel('Nom de la tâche').fill('Ranger la cave'); await A.getByRole('button', { name: 'jour', exact: true }).click();
  for (let k = 0; k < 4; k++) await A.getByRole('button', { name: 'Plus espacé : plus' }).click();
  await A.locator('.choix-qui button', { hasText: ELLE }).click(); await A.locator('.apercu').waitFor(); await photo(A, '12-editer'); await A.getByRole('button', { name: 'Mettre dans l’agenda' }).click();
  await B.locator('.colonne').first().locator('.billet', { hasText: 'Ranger la cave' }).getByText('Tous les 5 jours').waitFor();
  await aller(A, '#/routines'); await A.locator('.tache', { hasText: 'Ranger la cave' }).getByText(`toujours ${ELLE}`).waitFor();
  await A.locator('.tache', { hasText: 'Ranger la cave' }).click(); await A.getByText('Changer le rythme').click(); await A.getByRole('button', { name: 'Jours fixes' }).click(); await photo(A, '12b-jours'); await A.getByRole('button', { name: 'Enregistrer' }).click(); await A.locator('dialog').waitFor({ state: 'detached' });
  await A.locator('.tache', { hasText: 'Ranger la cave' }).getByText(/^Tous les \S+dis|^Tous les dimanches/).waitFor();
  await A.getByRole('button', { name: 'Tout répartir' }).click(); await A.getByRole('button', { name: 'Répartir', exact: true }).click(); await A.locator('.message', { hasText: 'parts égales' }).waitFor();
  etape('niveaux, imprévu et nouvelle tâche');

  await aller(B, '#/duo'); await aller(A, '#/duo'); await photo(A, '13-duo');
  await B.locator('.bullojis button').nth(1).click();
  await A.locator('.bulloji-geant').waitFor(); await photo(A, '14-bulloji');
  etape('les bullojis arrivent en direct');

  await aller(A, '#/gratter'); await photo(A, '15-gratter');
  await A.locator('.bon-neuf').click(); await A.locator('.couche').waitFor(); await A.waitForTimeout(500);
  const gratter = async (p, part) => {
    const b = await p.locator('.couche').boundingBox();
    await p.mouse.move(b.x + 15, b.y + 20); await p.mouse.down();
    for (let k = 0, n = 6; k < n * part; k++) await p.mouse.move(b.x + (k % 2 ? 15 : b.width - 15), b.y + 20 + (k * (b.height - 40)) / (n - 1), { steps: 12 });
    await p.mouse.up();
  };
  await gratter(A, .4); assert.equal(await A.locator('.couche.finie').count(), 0); await photo(A, '16-gratte');
  await gratter(A, 1); await A.locator('.couche.finie').waitFor(); await A.getByText('Gagné :').waitFor(); await A.waitForTimeout(500); await photo(A, '17-gagne');
  await aller(B, '#/gratter'); await photo(B, '18-gratter-360'); await B.getByRole('button', { name: 'Gratter mon bon' }).click(); await B.getByRole('button', { name: 'Tout découvrir' }).click(); await B.getByText('Gagné :').waitFor();
  etape('le bon offert et celui du palier se grattent au doigt');
  await A.getByRole('button', { name: 'Encore un' }).click(); await A.getByRole('button', { name: 'Tout découvrir' }).click(); await A.getByText('Gagné :').waitFor(); await A.getByText('Encore 70 points').waitFor();
  await A.getByText('Remplir la boîte').click(); await photo(A, '22-boite');
  await A.getByRole('button', { name: 'Ajouter un bon' }).click(); await A.getByLabel('Titre').fill('Bowling'); await A.getByLabel('Détail').fill('Samedi, tous les deux'); await photo(A, '23-bon-neuf');
  await A.getByRole('button', { name: 'Mettre dans la boîte' }).click(); await A.locator('.ligne-reglage', { hasText: 'Bowling' }).waitFor();
  await aller(A, '#/bons'); await photo(A, '24-bons'); await aller(B, '#/bons'); await photo(B, '25-bons-360');
  await A.locator('.album button').first().click(); await photo(A, '26-bon'); await A.getByRole('button', { name: 'Utiliser maintenant' }).click();
  // L'autre peut dire non, puis oui : le bon ne se perd jamais.
  await B.locator('.bon-attend', { hasText: `${LUI} veut utiliser un bon` }).waitFor(); await photo(B, '26a-valider-360'); await A.locator('.album .carte', { hasText: `${ELLE} doit valider` }).waitFor();
  await B.locator('.bon-attend').getByRole('button', { name: 'Pas maintenant' }).click(); await A.locator('.message', { hasText: 'Ton bon reste à toi' }).waitFor();
  await A.locator('.album button').first().click(); await A.getByRole('button', { name: 'Utiliser maintenant' }).click();
  await B.locator('.bon-attend').getByRole('button', { name: 'Plus tard' }).click(); await B.locator('.valider').getByRole('button', { name: 'Je valide' }).click();
  await A.locator('.fete', { hasText: 'Bon validé' }).waitFor(); await photo(A, '26a-valide'); await A.getByRole('button', { name: 'Continuer' }).click();
  etape('boîte modifiable, et un bon ne sert que si l’autre le valide');

  // Tout l'agenda du jour de la première personne : une journée parfaite.
  await aller(A, '#/'); await aller(B, '#/'); const reste = A.locator('.colonne').first().locator('.billet.afaire');
  for (let k = 0; k < 12 && await reste.count(); k++) { const nom = (await reste.first().locator('b').innerText()).trim(); await reste.first().locator('.billet-coche').click(); await valider(B, nom); await A.waitForTimeout(450); if (await A.locator('.fete', { hasText: 'Journée parfaite' }).count()) await photo(A, '26f-parfaite'); await feter(A); }
  console.log('   ', (await A.locator('.colonne-tete').first().innerText()).replace(/\n/g, ' '));
  await aller(A, '#/calendrier'); await A.locator('.calendrier .cejour .portrait img').waitFor(); 
  await faire(B, 'Courrier'); await A.locator('.message').getByRole('button', { name: 'Valider' }).click(); await A.locator('.calendrier .cejour .portrait img').nth(1).waitFor(); await photo(A, '26b-calendrier');
  await A.locator('.jour-choisi', { hasText: 'Comptabilité' }).getByText(`${LUI} : +`).waitFor(); await A.locator('.jour-choisi', { hasText: 'bon gagné' }).waitFor();
  await aller(B, '#/calendrier'); await photo(B, '26c-calendrier-360');
  etape('le calendrier montre qui a fait quoi, et la tête de l’autre arrive en direct');
  // Le direct : l'un tourne son personnage et essaie un habit, l'autre le voit sans rien toucher.
  await aller(B, '#/autre'); await B.locator('.direct', { hasText: 'En direct' }).waitFor(); await B.waitForFunction(() => document.querySelector('.cabine canvas.pret'), undefined, { timeout: 25_000 });
  await aller(A, '#/salon'); await A.waitForFunction(() => document.querySelector('.salon canvas.pret'), undefined, { timeout: 25_000 }); await A.evaluate(() => scrollTo(0, 0)); await A.waitForTimeout(1200);
  const image = () => B.evaluate(() => document.querySelector('.cabine canvas').toDataURL()); const deFace = await image();
  const s = await A.locator('.salon canvas').boundingBox(); await A.mouse.move(s.x + s.width * .3, s.y + s.height * .55); await A.mouse.down(); await A.mouse.move(s.x + s.width * .62, s.y + s.height * .55, { steps: 8 });
  const t0 = Date.now(); while (await image() === deFace) { assert.ok(Date.now() - t0 < 4000, 'le personnage ne tourne pas chez l’autre'); await A.waitForTimeout(40); }
  console.log(`   vu chez l’autre après ${Date.now() - t0} ms`); await A.waitForTimeout(900); await photo(B, '26d-tourne'); await A.mouse.up();
  await aller(A, '#/boutique/tete'); await A.locator('.article').nth(3).click(); await B.locator('.valider', { hasText: 'essaie des habits' }).waitFor(); await B.locator('.porte-liste .bloc').first().waitFor(); await photo(B, '26d-essaie');
  await aller(A, '#/taches'); await B.locator('.valider', { hasText: `${LUI} est là` }).waitFor();
  etape('en direct : le personnage qui tourne et l’habit essayé se voient chez l’autre');
  await aller(A, '#/demande'); await A.getByText('Il est pour la personne').waitFor();
  await aller(B, '#/duo'); await B.locator('.recompense').waitFor(); await photo(B, '40-nous-360');
  etape('le bon ultime reste fermé tant qu’on n’a pas gagné la semaine');
  await aller(A, '#/objectif'); await photo(A, '27-objectif'); await aller(B, '#/objectif'); await photo(B, '28-objectif-360');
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
  await A.getByRole('button', { name: `Offrir à ${ELLE}` }).click(); await photo(A, '34-offrir'); await A.getByRole('button', { name: 'Offrir pour' }).click();
  await B.locator('.fete', { hasText: 't’offre' }).waitFor(); await photo(B, '34b-cadeau'); await B.getByRole('button', { name: 'Le mettre tout de suite' }).click();
  await B.locator('.article', { hasText: 'Baskets lilas' }).getByText('Porté').waitFor(); await photo(B, '35-garde-robe-360');
  await B.getByRole('button', { name: 'Tout enlever' }).click(); await B.getByText('Porté').waitFor({ state: 'detached' }); await B.getByRole('button', { name: 'Tenue surprise' }).click(); await B.getByText('Porté').first().waitFor();
  await A.locator('.fete', { hasText: 'Médaille' }).waitFor(); await photo(A, '35b-medaille'); await feter(A);
  await aller(A, '#/salon'); await A.locator('.robe-porte').click(); await A.locator('.article', { hasText: 'T-shirt à cœurs' }).getByText('Porté').waitFor(); await A.getByRole('link', { name: 'Boutique' }).first().click(); await A.getByText('Petits prix du jour').waitFor();
  etape('un habit offert arrive dans la garde-robe de l’autre, qui s’habille d’un doigt');
  await aller(A, '#/boutique/collections'); await photo(A, '36-collections'); await A.locator('.collection', { hasText: 'Pirates' }).click();
  await A.getByRole('button', { name: 'Essayer toute la collection' }).click(); await photo(A, '37-pirates');
  await A.locator('.article', { hasText: 'Perroquet' }).click(); await A.locator('.verrou', { hasText: 'Complète' }).waitFor();
  etape('les collections s’essaient, le trésor reste fermé');
  await aller(A, '#/salon'); await photo(A, '38-salon'); await aller(A, '#/medailles'); assert.equal(await A.locator('.medailles .bloc').count(), 16); await photo(A, '38b-medailles');
  await aller(A, '#/coffre'); await A.getByText('journées parfaites').first().waitFor(); await photo(A, '38c-coffre');
  await aller(A, '#/boutique/personnage'); await A.locator('.article').nth(1).click(); await photo(A, '38d-personnage');
  etape('le salon, les médailles, le coffre et les personnages s’ouvrent');
  await aller(A, '#/maison'); await photo(A, '31-maison');
  await A.getByRole('button', { name: `Code pour ${ELLE}` }).click();
  const secours = (await A.locator('.code-grand').textContent()).trim(); await photo(A, '32-secours');
  const D = await telephone('D'); await D.goto(URL_APP); await D.getByRole('button', { name: 'J’ai un code' }).click();
  await D.getByLabel('Code reçu').fill(secours); await D.getByRole('button', { name: 'Continuer' }).click();
  await D.locator('.cahier').waitFor(); await aller(D, '#/salon'); await D.locator('.habitant.g', { hasText: `${ELLE}` }).waitFor();
  etape('un nouveau téléphone retrouve son personnage');

  await D.reload(); await D.locator('.habitant.g', { hasText: `${ELLE}` }).waitFor();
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
  await nav.close(); process.kill(-serveur.pid, 'SIGTERM');
}
process.exit(code);
