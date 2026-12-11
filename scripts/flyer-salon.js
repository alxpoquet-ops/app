#!/usr/bin/env node
// Le flyer des foires et salons (Alex, 11 décembre 2026 : « on arrête toute la prospection, je ferai ma pub par flyers »).
// A6 en hauteur (105 × 148 mm), recto verso : le format le moins cher à faire imprimer. SANS AUCUN PRIX (« pas trop vendeur ») :
// ce qu'un site apporte, comment ça se passe, et le site pour tout le reste. Sobre et vrai : les vraies réalisations
// (captures des sites de Flore et Chenilles et de Dodedo, dans flyers/sources/), pas de dessin de site inventé, pas d'emoji.
// Sorties dans flyers/ :
//   flyer-salon-a6.pdf          → pour l'imprimeur : 2 pages (recto, verso) de 111 × 154 mm (3 mm de fond perdu de chaque côté)
//   flyer-salon-planche-a4.pdf  → pour imprimer chez soi : quatre flyers par face, recto verso, à couper en croix
//   flyer-salon-recto.png, flyer-salon-verso.png → aperçus
// Usage : node scripts/flyer-salon.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { petit } = require('../src/lib/bestiaire');
const { logoMark } = require('../src/lib/monsters');

const RACINE = path.join(__dirname, '..');
const OUT = path.join(RACINE, 'flyers');
const SRC = path.join(OUT, 'sources');
const b64 = (f, type) => `data:${type};base64,` + fs.readFileSync(f).toString('base64');
const police = b64(path.join(RACINE, 'src/assets/fonts/jakarta-var.woff2'), 'font/woff2');
const flore = b64(path.join(SRC, 'site-flore.jpg'), 'image/jpeg');
const dodedo = b64(path.join(SRC, 'site-dodedo.jpg'), 'image/jpeg');
const qr = fs.readFileSync(path.join(SRC, 'qr-site.svg'), 'utf8').replace('<svg ', '<svg class="qr-svg" ');

const W = 111, H = 154; // A6 + 3 mm de fond perdu de chaque côté
const site = 'les-minis-monstres.fr';
const mail = 'contact@les-minis-monstres.fr';

const telephone = (img, alt, cls) => `<figure class="tel ${cls}"><img src="${img}" alt="${alt}"></figure>`;

// Les six choses qu'un site apporte : rien de promis qu'on ne fait pas (pas de place garantie sur Google).
const gains = [
  ['On vous trouve sur Google', 'Votre métier et votre ville, dans des pages écrites pour être trouvé.'],
  ['Ouvert même quand vous êtes fermé', 'Horaires, adresse, photos : tout est là, jour et nuit.'],
  ['On vous fait confiance', 'Un site soigné, à vos couleurs, montre que vous êtes sérieux.'],
  ['On vous appelle en un geste', 'Appeler, écrire, trouver la route : un bouton suffit.'],
  ['Vous pouvez vendre en ligne', 'Une boutique est possible, avec paiement sécurisé.'],
  ['Il est à vous', 'Il vous appartient, et votre espace client a tous les outils pour le gérer.'],
];

const css = `
@font-face { font-family: Jakarta; src: url(${police}) format("woff2"); font-weight: 200 800; }
@page { size: ${W}mm ${H}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Jakarta, Arial, sans-serif; color: #1D1A2B; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden; background: #F6F1E8; page-break-after: always; }
.page:last-child { page-break-after: auto; }
/* zone sûre : 3 mm de fond perdu + 5 mm de marge = 8 mm du bord du fichier */
.z { position: absolute; left: 8mm; right: 8mm; }

.marque { top: 8mm; display: flex; align-items: center; justify-content: space-between; }
.marque .nom { display: flex; align-items: center; gap: 2mm; font-weight: 800; font-size: 9pt; letter-spacing: -.01em; }
.marque .nom svg { width: 8.5mm; height: 8.5mm; }
.marque .quoi { font-size: 6.5pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #6A6580; }

/* RECTO */
.recto h1 { top: 22mm; margin: 0; font-size: 22.5pt; line-height: 1.04; font-weight: 800; letter-spacing: -.03em; }
.recto h1 em { font-style: normal; color: #5B3FC4; }
.recto .sous { top: 51mm; margin: 0; font-size: 9pt; line-height: 1.38; font-weight: 500; color: #3B3750; width: 92mm; }
.recto .sous b { font-weight: 800; color: #1D1A2B; }
.recto .noir { position: absolute; left: 0; right: 0; top: 93mm; bottom: 0; background: #1D1A2B; }
.tel { position: absolute; margin: 0; width: 27mm; border-radius: 4.2mm; background: #0E0C16; padding: 1.1mm; box-shadow: 0 2.5mm 5mm rgba(0,0,0,.28); }
.tel img { display: block; width: 100%; border-radius: 3.2mm; }
.recto .t1 { left: 52mm; top: 70mm; }
.recto .t2 { left: 76mm; top: 80mm; }
.recto .reals { left: 8mm; top: 100mm; width: 40mm; color: #fff; }
.reals .mini { width: 12mm; height: 12mm; display: block; margin: 0 0 2mm -1mm; }
.reals .eti { font-size: 6.3pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #F2B83A; margin: 0 0 1.2mm; }
.reals p { margin: 0; font-size: 8.3pt; line-height: 1.38; font-weight: 500; color: #D9D5E8; }
.reals p b { color: #fff; font-weight: 700; }
.recto .web { left: 8mm; bottom: 8mm; width: 42mm; color: #fff; }
.web .va { font-size: 6.3pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #A9A3C4; margin-bottom: .8mm; }
.web .url { font-size: 9.6pt; font-weight: 800; letter-spacing: -.01em; white-space: nowrap; }

/* VERSO */
.verso .eti { top: 20mm; margin: 0; font-size: 6.5pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #5B3FC4; }
.verso h2 { top: 23.5mm; margin: 0; font-size: 15pt; line-height: 1.08; font-weight: 800; letter-spacing: -.025em; }
.verso ol { top: 33mm; margin: 0; padding: 0; list-style: none; }
.verso li { display: grid; grid-template-columns: 7mm 1fr; padding: 1.35mm 0; border-top: .25mm solid #DDD5C6; }
.verso li:first-child { border-top: 0; }
.verso li .n { font-size: 7.2pt; font-weight: 800; color: #5B3FC4; padding-top: .35mm; font-variant-numeric: tabular-nums; }
.verso li b { display: block; font-size: 8.8pt; font-weight: 800; letter-spacing: -.01em; line-height: 1.2; }
.verso li span.t { display: block; font-size: 7.6pt; line-height: 1.32; font-weight: 500; color: #4A4660; margin-top: .3mm; }
.verso .etapes { top: 96mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2.5mm; }
.etapes div { border-top: .6mm solid #1D1A2B; padding-top: 1.3mm; font-size: 7.3pt; line-height: 1.28; font-weight: 600; color: #3B3750; }
.etapes div i { display: block; font-style: normal; font-size: 6.3pt; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #5B3FC4; margin-bottom: .5mm; }
.verso .noir { position: absolute; left: 0; right: 0; top: 113mm; bottom: 0; background: #1D1A2B; color: #fff; }
.verso .cta { top: 118.5mm; color: #fff; display: flex; gap: 4mm; align-items: center; }
.cta .qr { width: 21mm; height: 21mm; background: #fff; border-radius: 1.6mm; padding: 1.6mm; flex: none; }
.cta .qr-svg { display: block; width: 100%; height: 100%; }
.cta .va { font-size: 6.3pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #F2B83A; margin-bottom: 1mm; }
.cta .url { font-size: 10.4pt; font-weight: 800; letter-spacing: -.01em; white-space: nowrap; }
.cta p { margin: 1mm 0 0; font-size: 7.4pt; line-height: 1.33; font-weight: 500; color: #D9D5E8; }
.cta .mail { margin-top: 1.2mm; font-size: 7.4pt; font-weight: 700; color: #fff; }
.verso .legal { bottom: 6.6mm; font-size: 5.8pt; font-weight: 500; color: #8E88A8; text-align: center; }
`;

const marque = `<div class="z marque"><div class="nom">${logoMark({ id: 'lgf' })}<span>Les Minis Monstres</span></div><div class="quoi">Sites internet</div></div>`;

const recto = `<section class="page recto">
  ${marque}
  <h1 class="z">Vos clients vous cherchent sur internet. <em>Ils vous trouvent&nbsp;?</em></h1>
  <p class="z sous">Nous créons le site de votre activité, <b>à votre image, en moins d’une semaine</b>. Vous nous parlez de votre métier, on s’occupe de tout le reste.</p>
  <div class="noir"></div>
  ${telephone(flore, 'Le site de Flore et Chenilles sur un téléphone', 't1')}
  ${telephone(dodedo, 'Le site de Dodedo sur un téléphone', 't2')}
  <div class="z reals">${petit('mochi', { cls: 'mini', humeur: 'ravi' })}<div class="eti">Nos réalisations</div><p><b>Flore &amp; Chenilles</b>, fleurs éternelles faites main, et <b>Dodedo</b>, magnétiseur : deux sites créés par la bande.</p></div>
  <div class="z web"><div class="va">Tout est sur</div><div class="url">${site}</div></div>
</section>`;

const verso = `<section class="page verso">
  ${marque}
  <p class="z eti">Pourquoi un site&nbsp;?</p>
  <h2 class="z">Ce qu’un site change pour vous</h2>
  <ol class="z">${gains.map(([t, d], i) => `<li><span class="n">0${i + 1}</span><span><b>${t}</b><span class="t">${d}</span></span></li>`).join('')}</ol>
  <div class="z etapes">
    <div><i>1</i>Vous nous parlez de votre activité.</div>
    <div><i>2</i>Nous créons votre site, à vos couleurs.</div>
    <div><i>3</i>Il est en ligne en moins d’une semaine.</div>
  </div>
  <div class="noir"></div>
  <div class="z cta"><div class="qr">${qr}</div><div><div class="va">Scannez ou tapez</div><div class="url">${site}</div><p>Nos réalisations, nos offres, et votre site en quelques questions.</p><div class="mail">${mail}</div></div></div>
  <div class="z legal">Les Minis Monstres, une petite équipe des Ardennes · Ne pas jeter sur la voie publique</div>
</section>`;

const page = (corps, extra = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Flyer des salons, Les Minis Monstres</title><style>${css}${extra}</style></head><body>${corps}</body></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(page(recto + verso), { waitUntil: 'load' });
  await p.pdf({ path: path.join(OUT, 'flyer-salon-a6.pdf'), width: `${W}mm`, height: `${H}mm`, printBackground: true, preferCSSPageSize: true });

  // aperçus : le format fini (fond perdu rogné), comme le flyer en main
  const px = (mm) => mm / 25.4 * 96;
  const v = await b.newPage({ viewport: { width: Math.round(px(W)), height: Math.round(px(H)) }, deviceScaleFactor: 3 });
  for (const [nom, corps] of [['recto', recto], ['verso', verso]]) {
    await v.setContent(page(corps), { waitUntil: 'load' });
    await v.screenshot({ path: path.join(OUT, `flyer-salon-${nom}.png`), clip: { x: px(3), y: px(3), width: px(105), height: px(148) } });
  }

  // la planche A4 pour imprimer chez soi : quatre flyers par face (2 × 2), recto verso (bord long), à couper en croix
  const traits = [['left', 105, 'top'], ['left', 105, 'bottom'], ['top', 148.5, 'left'], ['top', 148.5, 'right']]
    .map(([pos, val, bord]) => `<i class="trait ${pos === 'left' ? 'v' : 'h'}" style="${pos}:${val}mm;${bord}:0"></i>`).join('');
  const feuille = (x) => `<div class="feuille">${`<div class="cadre">${x}</div>`.repeat(4)}${traits}</div>`;
  const planche = page(feuille(recto) + feuille(verso), `
@page { size: 210mm 297mm; margin: 0; }
.feuille { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always; display: flex; flex-wrap: wrap; align-content: flex-start; }
.feuille:last-child { page-break-after: auto; }
.cadre { width: 105mm; height: 148.5mm; position: relative; overflow: hidden; flex: none; }
.cadre > .page { position: absolute; left: -3mm; top: -3mm; }
.trait { position: absolute; z-index: 2; }
.trait.h { width: 3mm; border-top: .2mm solid #9a96b5; }
.trait.v { height: 3mm; border-left: .2mm solid #9a96b5; }`);
  const pp = await b.newPage();
  await pp.setContent(planche, { waitUntil: 'load' });
  await pp.pdf({ path: path.join(OUT, 'flyer-salon-planche-a4.pdf'), width: '210mm', height: '297mm', printBackground: true, preferCSSPageSize: true });
  await b.close();
  console.log('flyers/flyer-salon-a6.pdf, flyer-salon-planche-a4.pdf, flyer-salon-recto.png, flyer-salon-verso.png');
})();
