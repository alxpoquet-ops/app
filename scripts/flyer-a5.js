#!/usr/bin/env node
// Le flyer A5 recto verso des Minis Monstres (Alex, 1er décembre 2026) : le strict minimum, l'offre de lancement -50 % avec le
// code LANCEMENT50 jusqu'au 31 janvier 2027, et au verso ce que comprennent le site et le forfait Mini, sans prix.
// Sortie : flyers/flyer-a5-lancement50.pdf (A5 + 3 mm de fond perdu de chaque côté, 154 × 216 mm, pour l'imprimeur),
// et deux aperçus PNG. Usage : node scripts/flyer-a5.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { petit } = require('../src/lib/bestiaire');
const { logoMark } = require('../src/lib/monsters');
const cfg = require('../src/config');

const OUT = path.join(__dirname, '..', 'flyers');
// A6 = un A5 coupé en deux sur la hauteur (105 × 148 mm) : node scripts/flyer-a5.js a6
const A6 = process.argv[2] === 'a6';
// A6 optimisé (Alex, 1er décembre 2026) : verso allégé (4 lignes par encadré, sans les étapes) pour garder le texte vers 9 points
const ECH = Number(process.env.ECH || 0.9);
const F = A6 ? { w: 111, h: 154, nom: 'a6', echelle: 0.7 } : { w: 154, h: 216, nom: 'a5', echelle: 1 };
fs.mkdirSync(OUT, { recursive: true });
const font = 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, '..', 'src/assets/fonts/nunito-var.woff2')).toString('base64');
const code = (cfg.evenement.codes || ['LANCEMENT50'])[0];
const fin = '31 janvier 2027';
const site = 'les-minis-monstres.fr';
const mail = 'contact@les-minis-monstres.fr';
const m = (n, h) => petit(n, { humeur: h || 'ravi' });
const coche = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#34B27F"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const li = (t) => `<li>${coche}<span>${t}</span></li>`;

const css = `
@font-face { font-family: Nunito; src: url(${font}) format("woff2"); font-weight: 200 1000; }
@page { size: ${F.w}mm ${F.h}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Nunito, Arial, sans-serif; color: #2E2A47; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${F.w}mm; height: ${F.h}mm; position: relative; overflow: hidden; page-break-after: always; }
.page:last-child { page-break-after: auto; }
/* zone sûre : 3 mm de fond perdu + 6 mm de marge */
.in { position: absolute; inset: 9mm; display: flex; flex-direction: column; }
${A6 ? `.a6non { display: none !important; } .recto h1 { margin: 5mm 0 3mm !important; } .bande { margin: 3mm 0 3mm !important; } .bande svg { width: 21mm !important; height: 21mm !important; } .bande svg:nth-child(2) { width: 26mm !important; height: 26mm !important; } .in { inset: 7mm; width: calc((${F.w}mm - 14mm) / ${ECH}); height: calc((${F.h}mm - 14mm) / ${ECH}); right: auto; bottom: auto; transform: scale(${ECH}); transform-origin: 0 0; } .legal { font-size: 8.5pt; }` : ''}
.marque { display: flex; align-items: center; gap: 3mm; font-weight: 900; font-size: 13pt; letter-spacing: .01em; }
.marque svg { width: 12mm; height: 12mm; }
.recto { background: linear-gradient(160deg, #E8E0FF 0%, #F7F2FF 45%, #D5F5E8 100%); }
.recto h1 { font-size: 27pt; line-height: 1.08; font-weight: 1000; margin: 9mm 0 4mm; letter-spacing: -.01em; }
.recto h1 mark { background: none; color: #5B3FC4; }
.recto .sous { font-size: 14pt; line-height: 1.3; font-weight: 800; margin: 0; color: #2E2A47; }
.recto .sous b { color: #A3305F; white-space: nowrap; }
.bande { display: flex; justify-content: center; align-items: flex-end; gap: 1mm; margin: 7mm 0 5mm; }
.bande svg { width: 27mm; height: 27mm; }
.bande svg:nth-child(2) { width: 34mm; height: 34mm; }
.promo { background: #fff; border: 1mm dashed #F2B83A; border-radius: 6mm; padding: 5mm 5mm 4.5mm; text-align: center; box-shadow: 0 2mm 0 #FFF1C2; }
.promo .titre { font-size: 11pt; font-weight: 900; text-transform: uppercase; letter-spacing: .08em; color: #7A5600; }
.promo .gros { font-size: 30pt; font-weight: 1000; line-height: 1.05; color: #2E2A47; margin: 1mm 0; }
.promo .gros small { font-size: 13pt; font-weight: 900; display: block; }
.promo .code { display: inline-block; margin-top: 2mm; padding: 1.6mm 5mm; border-radius: 99mm; background: #5B3FC4; color: #fff; font-size: 15pt; font-weight: 1000; letter-spacing: .06em; }
.promo .quand { font-size: 9.5pt; font-weight: 800; margin-top: 2.2mm; color: #6b5a1f; }
.pied { margin-top: auto; text-align: center; font-size: 11.5pt; font-weight: 900; line-height: 1.45; }
.pied .web { font-size: 15pt; color: #5B3FC4; }
.verso { background: #FFFDF8; }
.verso h2 { font-size: 19pt; font-weight: 1000; line-height: 1.1; margin: 6mm 0 1.5mm; }
.verso .lead { font-size: 10.5pt; font-weight: 700; margin: 0 0 4mm; color: #4B4668; }
.carte { border-radius: 5mm; padding: 4mm 4.5mm; margin-bottom: 3.5mm; }
.carte h3 { margin: 0 0 2mm; font-size: 12.5pt; font-weight: 1000; display: flex; align-items: center; gap: 2mm; }
.carte h3 svg { width: 10mm; height: 10mm; }
.carte ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 1.3mm; }
.carte li { display: flex; gap: 2mm; align-items: flex-start; font-size: 10pt; font-weight: 700; line-height: 1.3; }
.carte li svg { flex: none; margin-top: .4mm; }
.c1 { background: #E8E0FF; } .c2 { background: #D5F5E8; }
.etapes { display: flex; gap: 2.5mm; margin: 1mm 0 3mm; }
.etapes div { flex: 1; background: #FFF1C2; border-radius: 4mm; padding: 2.5mm 2.5mm; font-size: 9pt; font-weight: 800; line-height: 1.25; text-align: center; }
.etapes b { display: block; font-size: 13pt; color: #7A5600; }
.verso .pied { font-size: 10.5pt; }
.legal { text-align: center; font-size: 6.5pt; font-weight: 700; color: #7a7795; margin-top: 1.5mm; }
`;

const recto = `<section class="page recto"><div class="in">
  <div class="marque">${logoMark ? logoMark() : ''}<span>Les Minis Monstres</span></div>
  <h1>La même chance d’être <mark>visible</mark>, pour tous.</h1>
  <p class="sous">Un site qui vous fait connaître… <b>et qui ne vous ruine pas.</b></p>
  <div class="bande">${m('mochi')}${m('bricou')}${m('etoile')}</div>
  <div class="promo">
    <div class="titre">Offre de lancement</div>
    <div class="gros">-50 %<small>sur la création de votre site</small></div>
    <div class="code">Code : ${code}</div>
    <div class="quand">Jusqu’au ${fin}, sur ${site}</div>
  </div>
  <div class="pied"><div class="web">${site}</div><div>${mail}</div></div>
</div></section>`;

const verso = `<section class="page verso"><div class="in">
  <div class="marque">${logoMark ? logoMark() : ''}<span>Les Minis Monstres</span></div>
  <h2>Votre site, on s’en occupe.</h2>
  <p class="lead">Une petite équipe des Ardennes, pour les artisans, les commerçants et les associations.</p>
  <div class="carte c1"><h3>${m('bricou')}Votre site</h3><ul>
    ${li('Créé par l’équipe, à votre image')}
    <span class="a6non">${li('Rempli avec vos informations et vos photos')}</span>
    ${li('Parfait sur téléphone et ordinateur')}
    ${li('Les bases pour être trouvé sur Google')}
    ${li('En ligne en moins d’une semaine')}
    <span class="a6non">${li('Boutique en ligne en option')}</span>
  </ul></div>
  <div class="carte c2"><h3>${m('mochi')}Le forfait Mini</h3><ul>
    ${li('Hébergement, sauvegardes et sécurité')}
    ${li('Vos modifications faites par l’équipe')}
    <span class="a6non">${li('Un espace client sur votre téléphone')}</span>
    ${li('Une vraie équipe qui vous répond')}
    ${li('Sans engagement, et votre site vous appartient')}
  </ul></div>
  <div class="etapes a6non"><div><b>1</b>Vous commandez avec le code ${code}</div><div><b>2</b>Un petit questionnaire de 10 minutes</div><div><b>3</b>Votre site en ligne en moins d’une semaine</div></div>
  <div class="pied"><div class="web">${site}</div><div>${mail}</div></div>
  <div class="legal">Code valable jusqu’au ${fin} sur la création du site. Ne pas jeter sur la voie publique.</div>
</div></section>`;

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Flyer A5 Les Minis Monstres</title><style>${css}</style></head><body>${recto}${verso}</body></html>`;
fs.writeFileSync(path.join(OUT, `flyer-${F.nom}-lancement50.html`), html);

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({ path: path.join(OUT, `flyer-${F.nom}-lancement50.pdf`), width: `${F.w}mm`, height: `${F.h}mm`, printBackground: true, preferCSSPageSize: true });
  // les aperçus : chaque face seule
  const pxw = Math.round(F.w / 25.4 * 96), pxh = Math.round(F.h / 25.4 * 96);
  const v = await b.newPage({ viewport: { width: pxw, height: pxh }, deviceScaleFactor: 2 });
  for (const [i, nom] of [[0, 'recto'], [1, 'verso']]) {
    await v.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css} body{width:${F.w}mm}</style></head><body>${i ? verso : recto}</body></html>`, { waitUntil: 'load' });
    await v.screenshot({ path: path.join(OUT, `flyer-${F.nom}-${nom}.png`), clip: { x: 0, y: 0, width: pxw, height: pxh } });
  }
  await b.close();
  console.log(`flyers/flyer-${F.nom}-lancement50.pdf, flyer-${F.nom}-recto.png, flyer-${F.nom}-verso.png`);
})();
