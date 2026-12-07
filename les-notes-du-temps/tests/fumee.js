#!/usr/bin/env node
/*
 * Test de fumée — Les Notes du Temps
 *
 *   node tests/fumee.js [chemin/vers/fichier.html] [--images]
 *
 * Par défaut : index.html à la racine du projet. Le fichier est ouvert en file:// dans Chromium
 * (Playwright déjà installé). Une ligne par vérification : « OK » ou « ÉCHEC » + détail.
 * Code de sortie 1 si une vérification échoue.
 *
 * --images : exige en plus que toutes les images existent (rendus et plateau tournant compris).
 *            Sans cette option, les images absentes de assets/rendus/ sont tolérées.
 *
 * Aucune requête ne sort de la machine : tout ce qui n'est pas file:// est coupé (les polices
 * Google ne sont donc pas chargées ; la page est mesurée avec ses polices de repli).
 *
 * Le test s'appuie sur les identifiants et attributs data- du socle, et sur window.NDT
 * (PRIX, BOITES, MELODIES, AIRS, airHeros(), tour.sources()).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const AVEC_IMAGES = args.includes('--images');
const cible = args.find(a => !a.startsWith('--'));
const RACINE = path.join(__dirname, '..');
let FICHIER = cible ? path.resolve(process.cwd(), cible) : path.join(RACINE, 'index.html');
if (cible && !fs.existsSync(FICHIER) && fs.existsSync(path.resolve(RACINE, cible))) FICHIER = path.resolve(RACINE, cible);
const ADRESSE = pathToFileURL(FICHIER).href;

const BUREAU = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };
const PRIX_TEST = { acrylique: 19.9, erable: 17.9, bijoux: 24.9 };
const INTERDITS = ['chine', 'chinois', 'fabriqué en france', 'fait main', 'artisanal', 'atelier', 'petite étoile',
  'joyeux anniversaire', 'merci maîtresse', 'super nounou', "mamie d'amour", 'lac des cygnes', 'amazing grace'];
/* mêmes idées sous d'autres formes (accords, pluriels, anglais) : contrôle ajouté à la liste imposée */
const VARIANTES = ['faites? main', 'faits main', 'fabriqu[ée]e?s? en france', 'made in \\p{L}+', 'artisan\\p{L}*', 'ateliers', 'chinoises?'];
const POLICES = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

let total = 0, echecs = 0;
function verif(nom, ok, detail) {
  total++;
  if (!ok) echecs++;
  console.log((ok ? 'OK     ' : 'ÉCHEC  ') + nom + (detail ? ' — ' + detail : ''));
}
/* une vérification qui lève une exception (délai dépassé, élément introuvable) compte comme un échec */
async function etape(nom, fn) {
  try { await fn(); } catch (e) { verif(nom, false, 'exception : ' + String(e && e.message || e).split('\n')[0]); }
}
/* espaces insécables et fines → espace simple, apostrophes typographiques → droites */
const norm = s => String(s == null ? '' : s).replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const minus = s => norm(s).toLowerCase();
const prixFr = n => n.toFixed(2).replace('.', ',') + ' €';
const pause = ms => new Promise(r => setTimeout(r, ms));

async function ouvrir(navigateur, options) {
  const o = options || {};
  const contexte = await navigateur.newContext({ viewport: o.viewport || BUREAU, reducedMotion: o.reducedMotion || 'no-preference', locale: 'fr-FR' });
  const externes = [];
  await contexte.route(u => !/^(file|data|blob|about):/.test(u.protocol), route => { externes.push(route.request().url()); return route.abort(); });
  if (o.prix) await contexte.addInitScript(p => { window.__PRIX_TEST = p; }, o.prix);
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = (m.location() || {}).url || '';
    if (POLICES.test(url)) return;                                           // erreurs réseau des polices : ignorées
    if (!AVEC_IMAGES && /\/assets\/rendus\//.test(url)) return;              // rendus pas encore livrés : tolérés sans --images
    erreurs.push(m.text() + (url ? ' [' + url.replace(/^.*\/assets\//, 'assets/') + ']' : ''));
  });
  page.on('pageerror', e => erreurs.push('exception : ' + e.message));
  await page.goto(ADRESSE, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  return { contexte, page, erreurs, externes };
}

async function debordement(page) {
  return page.evaluate(() => {
    const sw = document.documentElement.scrollWidth, iw = window.innerWidth, fautifs = [];
    if (sw > iw + 1) {
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#scene') || el.closest('dialog:not([open])')) continue;          // la scène 3D est rognée par le héros
        const r = el.getBoundingClientRect();
        if (r.width && r.right > iw + 1) fautifs.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''));
        if (fautifs.length >= 4) break;
      }
    }
    return { ok: sw <= iw + 1, detail: 'scrollWidth ' + sw + ' / innerWidth ' + iw + (fautifs.length ? ' ; dépasse : ' + fautifs.join(', ') : '') };
  });
}

/* sélectionne une option du configurateur comme le ferait un visiteur (radio dans un label, ou bouton aria-pressed) */
async function choisir(page, attribut, id) {
  const el = page.locator('#composer [' + attribut + '="' + id + '"]').first();
  if (!(await el.count())) throw new Error('option introuvable : [' + attribut + '="' + id + '"]');
  const champ = await el.evaluate(e => e.tagName === 'INPUT');
  if (!champ) return el.click();
  const poignee = await el.evaluateHandle(e => e.closest('label') || (e.id && document.querySelector('label[for="' + e.id + '"]')) || e);
  await poignee.asElement().click();
}
const estChoisi = (page, attribut, id) => page.locator('#composer [' + attribut + '="' + id + '"]').first()
  .evaluate(e => e.tagName === 'INPUT' ? e.checked : e.getAttribute('aria-pressed') === 'true');
const texte = async (page, selecteur) => norm(await page.locator(selecteur).first().evaluate(e => e.textContent));
const melodiesVisibles = page => page.$$eval('#composer [data-melodie]', els => els
  .filter(e => { const boite = e.closest('li,label,button') || e; return !e.closest('[hidden]') && boite.getClientRects().length > 0; })
  .map(e => (e.closest('label') || e).textContent.trim()));
async function filtrer(page, saisie) { await page.fill('#filtre-melodies', saisie); await page.waitForTimeout(150); }
const sansAlt = page => page.$$eval('img', is => is.filter(i => !i.hasAttribute('alt')).map(i => i.getAttribute('src') || '(sans src)'));
async function fermerFenetre(page, selecteur) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(s => !document.querySelector(s).open, selecteur);
}

(async () => {
  console.log('Fichier : ' + FICHIER + (AVEC_IMAGES ? '   (--images)' : ''));
  if (!fs.existsSync(FICHIER)) { console.log('ÉCHEC  fichier introuvable'); process.exit(1); }
  const source = fs.readFileSync(FICHIER, 'utf8');
  const navigateur = await chromium.launch();

  /* ---------- a + b : chargement et débordement, bureau et mobile ---------- */
  const bureau = await ouvrir(navigateur, { viewport: BUREAU });
  const mobile = await ouvrir(navigateur, { viewport: MOBILE });

  await etape('a. chargement', async () => {
    for (const [nom, s] of [['1280 × 800', bureau], ['390 × 844', mobile]]) {
      await s.page.evaluate(async () => {                                    // on parcourt la page : images différées, plateau tournant
        for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 80)); }
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      await s.page.waitForFunction(() => Array.from(document.images).every(i => i.complete), null, { timeout: 5000 }).catch(() => {});
      await s.page.waitForTimeout(300);
      const photos = await s.page.$$eval('img[src*="assets/photos/"]', is => ({ n: is.length, vides: is.filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.getAttribute('src')) }));
      verif('a. ' + nom + ' : les ' + photos.n + ' photos réelles de assets/photos/ sont chargées', photos.n >= 5 && photos.vides.length === 0, photos.vides.join(', '));
      verif('a. chargement ' + nom + ' sans erreur console ni exception', s.erreurs.length === 0, s.erreurs.slice(0, 3).join(' | '));
    }
    const hors = bureau.externes.concat(mobile.externes).filter(u => !POLICES.test(u));
    verif('a. aucune ressource externe hors polices Google', hors.length === 0, hors.slice(0, 3).join(' | '));
    const api = await bureau.page.evaluate(() => !!(window.NDT && window.NDT.PRIX && window.NDT.BOITES && window.NDT.MELODIES && window.NDT.AIRS));
    verif('a. window.NDT expose PRIX, BOITES, MELODIES, AIRS', api);
  });

  await etape('b. débordement horizontal', async () => {
    let d = await debordement(bureau.page);
    verif('b. pas de débordement horizontal à 1280 px', d.ok, d.detail);
    d = await debordement(mobile.page);
    verif('b. pas de débordement horizontal à 390 px', d.ok, d.detail);
    await mobile.page.setViewportSize({ width: 360, height: 740 });
    await mobile.page.waitForTimeout(250);
    d = await debordement(mobile.page);
    verif('b. pas de débordement horizontal à 360 px', d.ok, d.detail);
    await mobile.page.setViewportSize(MOBILE);
  });

  /* ---------- c : expressions interdites ---------- */
  await etape('c. expressions interdites', async () => {
    let rendu = await bureau.page.evaluate(() => {
      const copie = document.body.cloneNode(true);
      copie.querySelectorAll('script,style,template').forEach(e => e.remove());
      const attributs = Array.from(document.querySelectorAll('[alt],[aria-label],[title],[placeholder]'))
        .map(e => ['alt', 'aria-label', 'title', 'placeholder'].map(a => e.getAttribute(a) || '').join(' '));
      return document.title + ' ' + copie.textContent + ' ' + attributs.join(' ');
    });
    for (const id of await bureau.page.$$eval('[data-fiche]', els => Array.from(new Set(els.map(e => e.getAttribute('data-fiche')))))) {
      await bureau.page.locator('[data-fiche="' + id + '"]').first().click();
      await bureau.page.waitForFunction(() => document.querySelector('dialog#fiche').open);
      rendu += ' ' + await bureau.page.evaluate(() => document.querySelector('dialog#fiche').textContent);
      await fermerFenetre(bureau.page, 'dialog#fiche');
    }
    const motif = (m, brut) => new RegExp('(?<![\\p{L}\\p{N}])' + (brut ? m : m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).replace(/ /g, '\\s+') + '(?![\\p{L}\\p{N}])', 'iu');
    const cherche = (botte, liste, brut) => liste.map(m => (motif(m, brut).exec(norm(botte)) || [])[0]).filter(Boolean);
    const dansSource = cherche(source, INTERDITS), dansRendu = cherche(rendu, INTERDITS);
    verif('c. aucune expression interdite dans le HTML source', dansSource.length === 0, dansSource.join(', '));
    verif('c. aucune expression interdite dans le texte rendu (fiches comprises)', dansRendu.length === 0, dansRendu.join(', '));
    const variantes = cherche(source, VARIANTES, true).concat(cherche(rendu, VARIANTES, true));
    verif('c. aucune variante de ces expressions (accords, pluriels, « made in »)', variantes.length === 0, variantes.join(', '));
  });

  /* ---------- d : la boîte 3D du héros ---------- */
  await etape('d. héros', async () => {
    const p = bureau.page;
    await p.evaluate(() => window.scrollTo(0, 0));
    const picots = await p.evaluate(() => {
      const N = window.NDT, air = N.AIRS[N.airHeros()];
      return { picots: document.querySelectorAll('#boite3d .picot').length, notes: air.notes.filter(n => n[0] !== null).length, air: N.airHeros() };
    });
    verif('d. un picot par note de l’air (hors silences)', picots.picots === picots.notes && picots.notes > 0, picots.picots + ' picots / ' + picots.notes + ' notes (' + picots.air + ')');
    const unique = await p.evaluate(() => ['#scene', '#monde', '#boite3d', '#jouer-heros', '#airs', '#legende'].filter(s => document.querySelectorAll(s).length !== 1));
    verif('d. la boîte 3D existe une seule fois', unique.length === 0, unique.join(', '));
    const avant = await p.evaluate(() => document.querySelector('#boite3d .tourne').style.transform);
    const depart = Date.now();
    await p.click('#jouer-heros');
    const remontage = await texte(p, '#jouer-heros');
    await p.waitForFunction(() => document.querySelector('#boite3d .lame.sonne'), null, { timeout: 8000 });
    await p.waitForFunction(a => document.querySelector('#boite3d .tourne').style.transform !== a, avant, { timeout: Math.max(500, 8000 - (Date.now() - depart)) });
    const duree = Date.now() - depart;
    verif('d. après le clic : une lame sonne et le cylindre tourne en moins de 8 s', duree < 8000, duree + ' ms');
    const lecture = await texte(p, '#jouer-heros');
    verif('d. libellés du bouton : « Remontage… » puis « Arrêter »', /^Remontage/.test(remontage) && lecture === 'Arrêter', '« ' + remontage + ' » puis « ' + lecture + ' »');
    await p.click('#jouer-heros');
    await p.waitForTimeout(700);
    const t1 = await p.evaluate(() => document.querySelector('#boite3d .tourne').style.transform);
    await p.waitForTimeout(700);
    const fin = await p.evaluate(() => ({
      t: document.querySelector('#boite3d .tourne').style.transform,
      lame: !!document.querySelector('#boite3d .lame.sonne'),
      presse: document.querySelector('#jouer-heros').getAttribute('aria-pressed'),
      joue: document.querySelector('#scene').classList.contains('joue')
    }));
    verif('d. un second clic arrête', fin.t === t1 && !fin.lame && fin.presse === 'false' && !fin.joue, JSON.stringify(fin));
  });

  /* ---------- e : mélodies, écoutes, filtre ---------- */
  await etape('e. mélodies', async () => {
    const p = bureau.page;
    const n = await p.locator('#composer [data-melodie]').count();
    const attendues = await p.evaluate(() => window.NDT.MELODIES.map(m => m.id).join(','));
    const presentes = (await p.$$eval('#composer [data-melodie]', els => els.map(e => e.getAttribute('data-melodie')))).join(',');
    verif('e. exactement 21 [data-melodie] dans #composer, dans l’ordre de MELODIES', n === 21 && attendues === presentes, n + ' trouvées');
    const ecoutes = await p.$$eval('[data-ecoute-air]', els => els.map(e => e.tagName + ':' + e.getAttribute('data-ecoute-air')));
    const distinctes = Array.from(new Set(ecoutes.map(e => e.split(':')[1]))).sort();
    verif('e. écoutes possibles : exactement elise et canon, sur des boutons', distinctes.join(',') === 'canon,elise' && ecoutes.every(e => e.startsWith('BUTTON:')), ecoutes.join(' '));
    verif('e. un seul bouton d’écoute par air', ecoutes.length === distinctes.length, ecoutes.length + ' boutons');
    await filtrer(p, 'chat');
    let vis = await melodiesVisibles(p);
    verif('e. filtre « chat » : seuls les deux « Château » restent visibles', vis.length === 2 && vis.every(t => /château/i.test(t)), vis.join(' | '));
    await filtrer(p, 'ELISE');
    vis = await melodiesVisibles(p);
    verif('e. filtre insensible aux accents et à la casse (« ELISE »)', vis.length === 1 && /Élise/.test(vis[0]), vis.join(' | '));
    await filtrer(p, 'zzz');
    vis = await melodiesVisibles(p);
    const message = await p.evaluate(() => { const m = document.querySelector('#aucune-melodie'); return !!m && !m.hidden && m.getClientRects().length > 0 ? m.textContent : ''; });
    verif('e. filtre « zzz » : aucun résultat et message affiché', vis.length === 0 && /aucune/i.test(message), vis.length + ' visibles ; message : « ' + norm(message) + ' »');
    await filtrer(p, '');
    vis = await melodiesVisibles(p);
    verif('e. filtre vidé : les 21 mélodies reviennent', vis.length === 21, vis.length + ' visibles');
  });

  /* ---------- h : alt, ancres, h1 ---------- */
  await etape('h. structure', async () => {
    const p = bureau.page;
    const s = await sansAlt(p);
    verif('h. chaque <img> a un attribut alt', s.length === 0, s.slice(0, 4).join(', '));
    const liens = await p.$$eval('a[href]', as => as.map(a => a.getAttribute('href'))
      .filter(h => !(h.length > 1 && h[0] === '#' && document.getElementById(decodeURIComponent(h.slice(1))))));
    verif('h. chaque lien vise un #identifiant existant', liens.length === 0, liens.slice(0, 4).join(', '));
    const h1 = await p.locator('h1').count();
    verif('h. une seule h1', h1 === 1, h1 + ' trouvée(s)');
    const sections = await p.evaluate(() => ['heros', 'reassurance', 'boites', 'composer', 'mecanisme', 'photos', 'souvenir', 'questions', 'panier', 'fiche',
      'ouvrir-panier', 'compte', 'jouer-heros', 'airs', 'legende', 'recap', 'ajouter-composition', 'filtre-melodies', 'tour', 'lignes', 'totaux', 'commander']
      .filter(id => !document.getElementById(id)));
    verif('h. identifiants imposés présents', sections.length === 0, sections.length ? 'manquants : ' + sections.join(', ') : '');
    const cartes = await p.$$eval('#boites article[data-boite]', els => els.map(e => e.getAttribute('data-boite')).join(','));
    verif('h. quatre cartes article[data-boite] dans #boites', cartes === 'acrylique,erable,bijoux,manivelle', cartes);
  });

  /* ---------- i : choisir depuis une carte, fiche ---------- */
  await etape('i. cartes', async () => {
    const p = bureau.page;
    await p.locator('[data-choisir="erable"]').first().click();
    verif('i. [data-choisir="erable"] sélectionne l’érable dans le configurateur', await estChoisi(p, 'data-ecrin', 'erable'));
    const nom = await p.evaluate(() => window.NDT.BOITES.find(b => b.id === 'erable').nom);
    verif('i. … et #recap affiche cette boîte', minus(await texte(p, '#recap')).includes(minus(nom)));
    await p.waitForFunction(() => { const r = document.querySelector('#composer').getBoundingClientRect(); return r.top < window.innerHeight * 0.5 && r.bottom > 0; });
    verif('i. … et la page défile jusqu’à #composer', true);
    await p.locator('[data-fiche="acrylique"]').first().click();
    await p.waitForFunction(() => document.querySelector('dialog#fiche').open);
    const contenu = await p.evaluate(() => {
      const d = document.querySelector('dialog#fiche'), N = window.NDT.BOITES.find(b => b.id === 'acrylique');
      return { nom: d.textContent.includes(N.nom), images: d.querySelectorAll('img').length, prix: !!d.querySelector('[data-prix="acrylique"]'), choisir: !!d.querySelector('[data-choisir="acrylique"]') };
    });
    verif('i. [data-fiche="acrylique"] ouvre dialog#fiche (nom, galerie, prix, bouton choisir)', contenu.nom && contenu.images >= 2 && contenu.prix && contenu.choisir, JSON.stringify(contenu));
    const s = await sansAlt(p);
    verif('i. fiche ouverte : chaque <img> a un attribut alt', s.length === 0, s.slice(0, 4).join(', '));
    await fermerFenetre(p, 'dialog#fiche');
    verif('i. Échap ferme la fiche', !(await p.evaluate(() => document.querySelector('dialog#fiche').open)));
    const manivelle = await p.evaluate(() => ({ achat: document.querySelectorAll('[data-boite="manivelle"] [data-choisir]').length, texte: document.querySelector('[data-boite="manivelle"]').textContent }));
    verif('i. manivelle : « Modèles bientôt en ligne », pas de bouton d’achat', manivelle.achat === 0 && /Modèles bientôt en ligne/.test(manivelle.texte));
    verif('i. aucune erreur console pendant les interactions (héros, filtre, cartes, fiche)', bureau.erreurs.length === 0, bureau.erreurs.slice(0, 3).join(' | '));
  });
  await bureau.contexte.close();
  await mobile.contexte.close();

  /* ---------- f : parcours d'achat avec des prix d'essai ---------- */
  await etape('f. parcours d’achat', async () => {
    const s = await ouvrir(navigateur, { viewport: BUREAU, prix: PRIX_TEST });
    const p = s.page;
    const noms = await p.evaluate(() => {
      const N = window.NDT, b = id => N.BOITES.find(x => x.id === id).nom, m = id => N.MELODIES.find(x => x.id === id).titre;
      return { bijoux: b('bijoux'), acrylique: b('acrylique'), canon: m('canon'), elise: m('elise') };
    });
    verif('f. au départ : bouton d’ajout désactivé et récapitulatif qui dit quoi choisir', await p.locator('#ajouter-composition').isDisabled() && /choisi/i.test(await texte(p, '#recap')));
    await choisir(p, 'data-ecrin', 'bijoux');
    await choisir(p, 'data-melodie', 'canon');
    const recap = minus(await texte(p, '#recap'));
    verif('f. bijoux + canon : #recap contient le nom, la mélodie et « 24,90 € »', recap.includes(minus(noms.bijoux)) && recap.includes(minus(noms.canon)) && recap.includes('24,90 €'), recap);
    await p.click('#ajouter-composition');
    verif('f. ajout : #compte vaut 1', (await texte(p, '#compte')) === '1', await texte(p, '#compte'));
    await choisir(p, 'data-ecrin', 'acrylique');
    await choisir(p, 'data-melodie', 'elise');
    await p.click('#ajouter-composition');
    await p.click('#ajouter-composition');
    await p.click('#ouvrir-panier');
    await p.waitForFunction(() => document.querySelector('dialog#panier').open);
    let tot = await texte(p, '#totaux');
    verif('f. acrylique + elise ajoutée deux fois : total affiché « 64,70 € », #compte vaut 3', tot.includes('64,70 €') && (await texte(p, '#compte')) === '3' && await p.locator('#totaux').isVisible(), tot);
    await p.click('#commander');
    const msg = await texte(p, 'dialog#panier');
    verif('f. #commander affiche « La commande en ligne n’est pas encore active. » dans la fenêtre', msg.includes("La commande en ligne n'est pas encore active."));
    await fermerFenetre(p, 'dialog#panier');
    await p.evaluate(() => { try { localStorage.setItem('ndt-panier', '{"ancien":2}'); } catch (e) {} });
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(300);
    const apres = await p.evaluate(() => ({ compte: document.querySelector('#compte').textContent.trim(), lignes: document.querySelectorAll('#lignes [data-ligne]').length,
      ancien: localStorage.getItem('ndt-panier'), v2: !!localStorage.getItem('ndt-panier-v2') }));
    tot = await texte(p, '#totaux');
    verif('f. rechargement : le panier est conservé (clé ndt-panier-v2)', apres.compte === '3' && apres.lignes === 2 && apres.v2 && tot.includes('64,70 €'), JSON.stringify(apres) + ' ' + tot);
    verif('f. rechargement : les anciennes données « ndt-panier » sont purgées', apres.ancien === null, String(apres.ancien));
    await p.click('#ouvrir-panier');
    await p.waitForFunction(() => document.querySelector('dialog#panier').open);
    await p.locator('#lignes [data-supprimer="bijoux|canon"]').click();
    tot = await texte(p, '#totaux');
    verif('f. suppression d’une ligne : total « 39,80 € », #compte vaut 2', tot.includes('39,80 €') && (await texte(p, '#compte')) === '2', tot);
    await p.locator('#lignes [data-plus="acrylique|elise"]').click();
    const plus = await texte(p, '#totaux');
    await p.locator('#lignes [data-moins="acrylique|elise"]').click();
    const moins = await texte(p, '#totaux');
    verif('f. boutons + et − : « 59,70 € » puis « 39,80 € »', plus.includes('59,70 €') && moins.includes('39,80 €'), plus + ' / ' + moins);
    await p.locator('#lignes [data-supprimer]').first().click();
    const vide = await p.evaluate(() => ({ lignes: document.querySelectorAll('#lignes [data-ligne]').length, texte: document.querySelector('#lignes').textContent, commander: document.querySelector('#commander').getClientRects().length }));
    verif('f. panier vidé : état vide affiché, plus de bouton Commander', vide.lignes === 0 && /vide/i.test(vide.texte) && vide.commander === 0 && (await texte(p, '#compte')) === '0');
    verif('f. parcours d’achat sans erreur console', s.erreurs.length === 0, s.erreurs.slice(0, 3).join(' | '));
    await s.contexte.close();
  });

  /* ---------- g : prix réels de la page (le test lit PRIX, il ne suppose rien) ---------- */
  await etape('g. prix', async () => {
    const s = await ouvrir(navigateur, { viewport: BUREAU });
    const p = s.page;
    const donnees = await p.evaluate(() => ({ prix: window.NDT.PRIX, configurables: Array.from(document.querySelectorAll('#composer [data-ecrin]')).map(e => e.getAttribute('data-ecrin')),
      melodie: window.NDT.MELODIES[0].id }));
    for (const id of Object.keys(donnees.prix)) {
      const valeur = donnees.prix[id];
      const affiches = (await p.$$eval('[data-prix="' + id + '"]', els => els.map(e => e.textContent))).map(norm);
      const attendu = valeur === null ? 'Prix à venir' : prixFr(valeur);
      verif('g. ' + id + ' : prix affiché « ' + attendu + ' »', affiches.length > 0 && affiches.every(a => valeur === null ? a === attendu : a.includes(attendu)), affiches.join(' | '));
      if (!donnees.configurables.includes(id)) continue;                     // boîte non proposée au configurateur (non achetable)
      await choisir(p, 'data-ecrin', id);
      await choisir(p, 'data-melodie', donnees.melodie);
      const inactif = await p.locator('#ajouter-composition').isDisabled();
      const libelle = await texte(p, '#ajouter-composition');
      if (valeur === null) verif('g. ' + id + ' (prix non fixé) : #ajouter-composition désactivé, « Bientôt disponible »', inactif && libelle === 'Bientôt disponible', libelle);
      else verif('g. ' + id + ' (prix fixé) : #ajouter-composition actif', !inactif && libelle === 'Ajouter au panier', libelle);
    }
    await s.contexte.close();

    /* les deux branches à la fois : un seul prix fixé */
    const mixte = await ouvrir(navigateur, { viewport: BUREAU, prix: { erable: 17.9, acrylique: null } });
    const melodie = await mixte.page.evaluate(() => window.NDT.MELODIES[0].id);
    await choisir(mixte.page, 'data-melodie', melodie);
    await choisir(mixte.page, 'data-ecrin', 'erable');
    const actif = !(await mixte.page.locator('#ajouter-composition').isDisabled());
    await choisir(mixte.page, 'data-ecrin', 'acrylique');
    const inactif = await mixte.page.locator('#ajouter-composition').isDisabled();
    verif('g. __PRIX_TEST { erable: 17.9, acrylique: null } : érable achetable, acrylique « Bientôt disponible »', actif && inactif && (await texte(mixte.page, '#ajouter-composition')) === 'Bientôt disponible');
    verif('g. prix : aucune erreur console', s.erreurs.length + mixte.erreurs.length === 0, s.erreurs.concat(mixte.erreurs).slice(0, 3).join(' | '));
    await mixte.contexte.close();
  });

  /* ---------- j : mouvement réduit ---------- */
  await etape('j. prefers-reduced-motion', async () => {
    const s = await ouvrir(navigateur, { viewport: BUREAU, prix: PRIX_TEST, reducedMotion: 'reduce' });
    const p = s.page;
    await p.locator('[data-choisir="erable"]').first().click();
    await choisir(p, 'data-melodie', 'elise');
    const noms = await p.evaluate(() => ({ b: window.NDT.BOITES.find(x => x.id === 'erable').nom, m: window.NDT.MELODIES.find(x => x.id === 'elise').titre }));
    const recap = minus(await texte(p, '#recap'));
    await p.click('#ajouter-composition');
    verif('j. mouvement réduit : configurateur utilisable (choix, récapitulatif, ajout)', recap.includes(minus(noms.b)) && recap.includes(minus(noms.m)) && recap.includes('17,90 €') && (await texte(p, '#compte')) === '1', recap);
    await p.click('#jouer-heros');
    await p.waitForFunction(() => document.querySelector('#boite3d .lame.sonne'), null, { timeout: 8000 });
    await p.click('#jouer-heros');
    verif('j. mouvement réduit : le mécanisme du héros joue et s’arrête', (await p.getAttribute('#jouer-heros', 'aria-pressed')) === 'false');
    verif('j. mouvement réduit : chargement sans erreur console ni exception', s.erreurs.length === 0, s.erreurs.slice(0, 3).join(' | '));
    await s.contexte.close();
  });

  /* ---------- l (ajoutée) : plateau tournant, avec ou sans images ---------- */
  await etape('l. plateau tournant', async () => {
    const s = await ouvrir(navigateur, { viewport: BUREAU });
    const p = s.page;
    await p.locator('#tour').scrollIntoViewIfNeeded();
    const sources = await p.evaluate(() => window.NDT.tour.sources());
    const serie = await p.getAttribute('#tour', 'data-ambiance');
    verif('l. #tour : 24 images de la série data-ambiance="' + serie + '"', sources.length === 24 && sources.every(u => u.includes('acrylique-' + serie + '-')), sources[0]);
    await p.waitForFunction(() => ['pret', 'indisponible'].includes(document.querySelector('#tour').getAttribute('data-etat')), null, { timeout: 8000 });
    const etat = await p.getAttribute('#tour', 'data-etat');
    if (etat === 'pret') {
      const src = () => p.getAttribute('#tour img', 'src');
      const s0 = await src();
      await p.focus('#tour');
      await p.keyboard.press('ArrowRight');
      const s1 = await src();
      const b = await p.locator('#tour').boundingBox();
      await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width * 0.5 + 120, b.y + b.height * 0.5, { steps: 6 });
      await p.mouse.up();
      const s2 = await src();
      verif('l. images présentes : flèche du clavier et glissement changent l’image', s0 !== s1 && s1 !== s2, [s0, s1, s2].map(u => u.slice(-7)).join(' → '));
    } else {
      const repli = await p.evaluate(() => { const t = document.querySelector('#tour'); return { role: t.getAttribute('role'), tab: t.getAttribute('tabindex'), commandes: Array.from(document.querySelectorAll('[data-tour]')).filter(b => b.getClientRects().length).length }; });
      verif('l. images absentes : repli propre (plus de curseur ni de flèches, pas d’erreur)', repli.role === null && repli.tab === null && repli.commandes === 0 && s.erreurs.length === 0, JSON.stringify(repli) + ' ' + s.erreurs.slice(0, 2).join(' | '));
    }
    await s.contexte.close();
  });

  /* ---------- k : avec --images, toutes les images existent ---------- */
  if (!AVEC_IMAGES) console.log('--     k. images sur le disque : non vérifié (relancer avec --images)');
  else await etape('k. images', async () => {
    const s = await ouvrir(navigateur, { viewport: BUREAU });
    const p = s.page;
    const collecter = () => p.$$eval('img', is => is.map(i => i.src).filter(Boolean));
    const urls = new Set(await collecter());
    for (const id of await p.$$eval('[data-fiche]', els => Array.from(new Set(els.map(e => e.getAttribute('data-fiche')))))) {
      await p.locator('[data-fiche="' + id + '"]').first().click();
      await p.waitForFunction(() => document.querySelector('dialog#fiche').open);
      (await collecter()).forEach(u => urls.add(u));
      await fermerFenetre(p, 'dialog#fiche');
    }
    const tour = await p.evaluate(() => window.NDT.tour.sources().map(u => new URL(u, document.baseURI).href));
    tour.forEach(u => urls.add(u));
    const liste = Array.from(urls);
    const absentes = liste.filter(u => !u.startsWith('file:') || !fs.existsSync(fileURLToPath(u)));
    verif('k. les ' + liste.length + ' images de la page existent sur le disque (dont ' + tour.length + ' du plateau tournant)', absentes.length === 0,
      absentes.length ? absentes.length + ' absente(s) : ' + absentes.slice(0, 6).map(u => u.replace(/^.*\/assets\//, 'assets/')).join(', ') : '');
    const vides = await p.evaluate(us => Promise.all(us.map(u => new Promise(r => { const im = new Image(); im.onload = () => r(im.naturalWidth > 0 ? null : u); im.onerror = () => r(u); im.src = u; }))).then(x => x.filter(Boolean)), liste);
    verif('k. chaque image a une largeur naturelle > 0', vides.length === 0, vides.length ? vides.length + ' illisible(s) : ' + vides.slice(0, 6).map(u => u.replace(/^.*\/assets\//, 'assets/')).join(', ') : '');
    await s.contexte.close();
  });

  await navigateur.close();
  console.log('\n' + total + ' vérifications, ' + echecs + ' échec' + (echecs > 1 ? 's' : '') + '.');
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.log('ÉCHEC  erreur inattendue du test — ' + (e && e.stack || e)); process.exit(1); });
