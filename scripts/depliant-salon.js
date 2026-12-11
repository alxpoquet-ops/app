#!/usr/bin/env node
// Le dépliant des foires et salons (Alex, 11 décembre 2026) : une feuille A4 pliée en deux, soit 4 pages A5.
// Un seul prix : « votre site internet pour 500 € seulement » (Site Starter, creation.prix). Pas de délai, pas de réalisations,
// pas d'autre prix : l'hébergement, la boutique et le nom de domaine sont proposés « tarifs sur le site ».
// Tous nos avantages, seulement du vrai (src/config.js : INCLUS_ESSENTIEL, forfait Mini, INCLUS_ECOMMERCE).
//   page 1 : la couverture (envie d'être vu ? 500 €, la bande)
// Le fond est vivant (Alex, 11 décembre 2026 : « plus de vivant sur le fond, de reliefs ») : formes pastel en papier découpé,
// étincelles, trames de points, cartes avec ombre douce, bandeau sombre en vague. Tout en vectoriel, sauf les ombres.
//   page 2 : ce qu'un site change pour vous
//   page 3 : tout ce qui est compris (le site, l'espace client pour le modifier à l'infini, on s'occupe de tout)
//   page 4 : la boutique, pourquoi si peu cher et nos atouts (Alex, 11 décembre 2026), rejoignez-nous
// Sorties dans flyers/ :
//   depliant-a5-pages.pdf  → 4 pages A5 dans l'ordre 1, 2, 3, 4 (154 × 216 mm : 3 mm de fond perdu de chaque côté)
//   depliant-a4-ouvert.pdf → 2 planches A4 ouvertes (303 × 216 mm, 3 mm de fond perdu) : extérieur 4 | 1, intérieur 2 | 3
//   depliant-a4-ouvert-onlineprinters.pdf → les mêmes avec 2 mm de fond perdu (301 × 214 mm), ce que demande Onlineprinters
//   depliant-a4-maison.pdf → les mêmes planches au format A4 exact, pour imprimer chez soi en recto verso et plier
//   depliant-page-1.png … page-4.png, depliant-exterieur.png, depliant-interieur.png → aperçus
// Usage : node scripts/depliant-salon.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { petit } = require('../src/lib/bestiaire');
const { icon } = require('../src/lib/icons');
const { logoMark } = require('../src/lib/monsters');
const cfg = require('../src/config');

const RACINE = path.join(__dirname, '..');
const OUT = path.join(RACINE, 'flyers');
const SRC = path.join(OUT, 'sources');
const b64 = (f, type) => `data:${type};base64,` + fs.readFileSync(f).toString('base64');
const police = b64(path.join(RACINE, 'src/assets/fonts/jakarta-var.woff2'), 'font/woff2');
const modifier = b64(path.join(SRC, 'modifier.jpg'), 'image/jpeg');
const qr = fs.readFileSync(path.join(SRC, 'qr-site.svg'), 'utf8').replace('<svg ', '<svg class="qr-svg" ');

const prix = cfg.creation.prix; // 500 € : le Site Starter, le seul prix du dépliant
const pagesG = cfg.creation.pagesStarter; // 5 pages pour Google comprises
const moisOff = cfg.creation.moisOfferts; // 6 mois d'hébergement offerts
const site = 'les-minis-monstres.fr';
const mail = 'contact@les-minis-monstres.fr';
const W = 154, H = 216; // A5 + 3 mm de fond perdu de chaque côté

// ---------- le décor : formes en papier découpé, étincelles, points ----------
const hasard = (graine) => { let x = graine; return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; };
const TEINTES = { lilas: ['#ECE4FF', '#C9B8FF'], menthe: ['#DDF8EC', '#A9EFD4'], peche: ['#FFE6D6', '#FFC2A0'], jaune: ['#FFF2C4', '#FFD45E'], rose: ['#FFE3EE', '#FFB3CF'], ciel: ['#E0EDFF', '#AECFFF'] };
const defs = `<defs>${Object.entries(TEINTES).map(([k, [a, b]]) => `<linearGradient id="g-${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}<pattern id="pts" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><circle cx="1.6" cy="1.6" r=".42" fill="#5B3FC4"/></pattern><pattern id="pts-c" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><circle cx="1.6" cy="1.6" r=".42" fill="#fff"/></pattern></defs>`;
const forme = (cx, cy, r, graine) => {
  const R = hasard(graine), n = 7, p = [];
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI + R() * .4, rr = r * (.8 + .32 * R()); p.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
  const q = (i) => p[(i + n) % n], f = (v) => v.toFixed(2);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return d + 'Z';
};
// une forme en papier découpé : son ombre décalée, puis la forme en dégradé
const papier = (cx, cy, r, graine, teinte, op = 1) => { const d = forme(cx, cy, r, graine); return `<g opacity="${op}"><path d="${d}" transform="translate(1.1 1.5)" fill="#3A2A86" opacity=".07"/><path d="${d}" fill="url(#g-${teinte})"/></g>`; };
const trame = (cx, cy, r, graine, clair) => `<path d="${forme(cx, cy, r, graine)}" fill="url(#${clair ? 'pts-c' : 'pts'})" opacity="${clair ? .16 : .2}"/>`;
const etincelle = (x, y, t, c) => `<path d="M${x} ${y - t}Q${x} ${y} ${x + t} ${y}Q${x} ${y} ${x} ${y + t}Q${x} ${y} ${x - t} ${y}Q${x} ${y} ${x} ${y - t}Z" fill="${c}"/>`;
const rond = (x, y, r, c, plein = true) => plein ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>` : `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width=".55"/>`;
const vrille = (d, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width=".8" stroke-linecap="round"/>`;
const decor = (contenu) => `<svg class="deco" viewBox="0 0 ${W} ${H}" aria-hidden="true">${defs}${contenu}</svg>`;
// le bandeau sombre : une vague sur le dessus, une lueur violette, quelques confettis
const noir = (haut, confettis = '') => `<div class="noir" style="top:${haut}mm"><svg class="vague" viewBox="0 0 154 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12V7C18 1 34 1 52 5.5S88 11 108 6 140 0 154 4V12Z" fill="#1D1A2B"/></svg><svg class="conf" viewBox="0 0 ${W} ${H - haut}" aria-hidden="true">${defs}${confettis}</svg></div>`;

const coche = '<svg class="ck" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor"/><path d="M5.6 10.4l2.9 2.9 5.9-6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const liste = (items) => `<ul class="ck-l">${items.map((t) => `<li>${coche}<span>${t}</span></li>`).join('')}</ul>`;
const m = (n, h) => petit(n, { humeur: h || 'ravi' });

const css = `
@font-face { font-family: Jakarta; src: url(${police}) format("woff2"); font-weight: 200 800; }
@page { size: ${W}mm ${H}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Jakarta, Arial, sans-serif; color: #1D1A2B; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden; background: #F7F2E9; page-break-after: always; }
.deco { position: absolute; left: 0; top: 0; width: ${W}mm; height: ${H}mm; z-index: 0; }
.carte { background: #fff; border-radius: 3mm; box-shadow: 0 .5mm 1mm rgba(58,42,134,.06), 0 2mm 5mm rgba(58,42,134,.09); }
.page:last-child { page-break-after: auto; }
/* zone sûre : 3 mm de fond perdu + 6 mm de marge = 9 mm du bord du fichier */
.z { position: absolute; left: 9mm; right: 9mm; z-index: 2; }
.noir { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1; background: radial-gradient(70mm 50mm at 88% 30%, rgba(108,76,230,.55), transparent 70%), radial-gradient(60mm 40mm at 5% 95%, rgba(255,158,196,.18), transparent 70%), #1D1A2B; }
.noir .vague { position: absolute; left: 0; top: -11.5mm; width: 100%; height: 12mm; display: block; }
.noir .conf { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.eti { font-size: 7pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #5B3FC4; margin: 0; }
h2 { margin: 0; font-size: 21pt; line-height: 1.05; font-weight: 800; letter-spacing: -.025em; }
.marque { top: 9mm; display: flex; align-items: center; justify-content: space-between; }
.marque .nom { display: flex; align-items: center; gap: 2.2mm; font-weight: 800; font-size: 11pt; letter-spacing: -.01em; }
.marque .nom svg { width: 10.5mm; height: 10.5mm; }
.marque .quoi { font-size: 7pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #6A6580; }
.num { position: absolute; bottom: 6.5mm; font-size: 6.5pt; font-weight: 700; color: #9A94AE; }
.ck-l { list-style: none; margin: 0; padding: 0; }
.ck-l li { display: grid; grid-template-columns: 4.6mm 1fr; gap: 1.8mm; font-size: 9.2pt; line-height: 1.32; font-weight: 500; color: #2F2B42; margin-bottom: 1.5mm; }
.ck-l li b { font-weight: 800; color: #1D1A2B; }
.ck { width: 4.2mm; height: 4.2mm; color: #2E9E6F; margin-top: .25mm; }

/* PAGE 1 : la couverture */
.p1 .pour { top: 33mm; }
.p1 h1 { top: 39mm; margin: 0; font-weight: 800; letter-spacing: -.03em; }
.p1 h1 .envie { display: block; font-size: 22pt; line-height: 1.1; color: #5B3FC4; }
.p1 h1 .site { display: block; font-size: 31pt; line-height: 1.02; margin-top: 2mm; }
.p1 .prix { top: 74mm; display: flex; align-items: baseline; gap: 3mm; }
.p1 .prix b { font-size: 70pt; line-height: .9; font-weight: 800; letter-spacing: -.045em; }
.p1 .prix b small { font-size: .55em; letter-spacing: -.02em; margin-left: 1mm; }
.p1 .prix span { font-size: 17pt; font-weight: 800; letter-spacing: -.02em; color: #1D1A2B; background: #F2B83A; padding: .6mm 2.6mm 1mm; border-radius: 1.6mm; transform: rotate(-2.5deg); display: inline-block; }
.p1 .sous { top: 105mm; margin: 0; font-size: 10.5pt; line-height: 1.42; font-weight: 500; color: #3B3750; width: 124mm; }
.p1 .sous b { font-weight: 800; color: #1D1A2B; }
.p1 .atouts { top: 129mm; display: flex; flex-wrap: wrap; gap: 2mm; }
.p1 .atouts span { font-size: 8.6pt; font-weight: 700; padding: 1.3mm 3mm; border-radius: 99mm; background: #fff; border: .3mm solid #E6DECF; white-space: nowrap; box-shadow: 0 .6mm 1.6mm rgba(58,42,134,.08); }
.p1 .bande { position: absolute; z-index: 2; left: 9mm; right: 9mm; top: 152mm; display: flex; justify-content: space-between; align-items: flex-end; }
.p1 .bande svg { width: 25mm; height: 25mm; display: block; }
.p1 .bas { bottom: 10mm; color: #fff; display: flex; justify-content: space-between; align-items: flex-end; gap: 4mm; }
.p1 .bas p { margin: 0; font-size: 9pt; line-height: 1.4; color: #D9D5E8; font-weight: 500; max-width: 70mm; }
.p1 .bas p b { color: #fff; font-weight: 800; }
.p1 .bas .url { font-size: 11.5pt; font-weight: 800; white-space: nowrap; }

/* PAGE 2 : ce qu'un site change */
.p2 .eti { top: 12mm; }
.p2 h2 { top: 17mm; }
.p2 .lead { top: 31mm; margin: 0; font-size: 9.8pt; line-height: 1.45; font-weight: 500; color: #3B3750; }
.p2 .gains { top: 45mm; margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; }
.p2 .gains li { padding: 3.2mm 3.4mm 3.4mm; }
.p2 .gains .ic { display: flex; align-items: center; justify-content: center; width: 8.4mm; height: 8.4mm; border-radius: 2.6mm; margin-bottom: 2mm; }
.p2 .gains .ic svg { width: 4.6mm; height: 4.6mm; }
.p2 .gains b { display: block; font-size: 10.6pt; font-weight: 800; letter-spacing: -.015em; line-height: 1.15; }
.p2 .gains span.t { display: block; font-size: 8.5pt; line-height: 1.36; font-weight: 500; color: #4A4660; margin-top: 1mm; }
.p2 .jeu { bottom: 12mm; margin: 0; padding: 3.6mm 32mm 3.8mm 5mm; background: linear-gradient(135deg, #FFF6D8, #FFE59A); border-radius: 3.5mm; box-shadow: 0 .5mm 1mm rgba(154,106,0,.10), 0 2.5mm 6mm rgba(154,106,0,.16); overflow: hidden; }
.p2 .jeu .confettis { position: absolute; right: 0; top: 0; width: 40mm; height: 100%; }
.p2 .jeu .eti { position: static; color: #9A6A00; }
.p2 .jeu h3 { margin: .8mm 0 1.2mm; font-size: 14pt; line-height: 1.1; font-weight: 800; letter-spacing: -.02em; color: #1D1A2B; }
.p2 .jeu p.t { margin: 0; font-size: 9.2pt; line-height: 1.4; font-weight: 500; color: #3B3750; }
.p2 .jeu p.d { margin: 1.8mm 0 0; font-size: 9pt; line-height: 1.35; font-weight: 800; color: #1D1A2B; }
.p2 .jeu svg.rm { position: absolute; right: 4mm; bottom: 3mm; width: 25mm; height: 25mm; }
.p1 .atouts span.jeu { background: #F2B83A; border-color: #F2B83A; }
.p1 .atouts span.jeu svg { width: 3.4mm; height: 3.4mm; vertical-align: -.6mm; margin-right: 1mm; }

/* PAGE 3 : tout est compris */
.p3 .eti { top: 12mm; }
.p3 h2 { top: 17mm; }
.p3 .ecran-fond { position: absolute; z-index: 1; left: 11mm; top: 31.5mm; width: 117mm; height: 73mm; border-radius: 3mm; background: linear-gradient(135deg, #C9B8FF, #A9EFD4); transform: rotate(-3deg); }
.p3 .ecran { top: 31mm; right: auto; width: 117mm; margin: 0; border-radius: 2.4mm; overflow: hidden; box-shadow: 0 1mm 2mm rgba(29,26,43,.10), 0 3mm 8mm rgba(29,26,43,.16); background: #fff; }
.p3 .ecran img { display: block; width: 100%; }
.p3 .curieux { position: absolute; z-index: 3; right: 6mm; top: 76mm; width: 22mm; height: 22mm; }
.p3 .legende { top: 106.5mm; margin: 0; font-size: 7.6pt; line-height: 1.35; color: #6A6580; font-weight: 500; }
.p3 .blocs { top: 115mm; display: grid; grid-template-columns: 1fr 1fr; gap: 2.6mm; }
.p3 .blocs > div { padding: 3mm 3.2mm 1.8mm; }
.p3 .blocs h3 { display: flex; align-items: center; gap: 1.6mm; margin: 0 0 2mm; font-size: 10.2pt; font-weight: 800; letter-spacing: -.01em; }
.p3 .blocs h3 i { display: flex; align-items: center; justify-content: center; width: 6mm; height: 6mm; border-radius: 1.8mm; }
.p3 .blocs h3 i svg { width: 3.6mm; height: 3.6mm; }
.p3 .ck-l li { font-size: 8.3pt; margin-bottom: 1.1mm; grid-template-columns: 4.2mm 1fr; gap: 1.5mm; }
.p3 .ck { width: 3.9mm; height: 3.9mm; }
.p3 .plein { grid-column: 1 / -1; background: linear-gradient(135deg, #E6FAF1, #C4F2DF) !important; }
.p3 .plein .ck-l { columns: 2; column-gap: 5mm; }
.p3 .plein .ck-l li { break-inside: avoid; }

/* PAGE 4 : la boutique et rejoignez-nous */
.p4 .boutique { top: 11mm; padding: 5mm 6mm 3.4mm; background: linear-gradient(160deg, #fff 55%, #F1EBFF); }
.p4 .boutique h2 { font-size: 19pt; }
.p4 .boutique p { margin: 1.6mm 0 3mm; font-size: 9.6pt; line-height: 1.42; font-weight: 500; color: #3B3750; }
.p4 .boutique .ck-l { columns: 2; column-gap: 5mm; }
.p4 .boutique .ck-l li { break-inside: avoid; font-size: 8.6pt; margin-bottom: 1.1mm; }
.p4 .boutique .ck { color: #5B3FC4; }
.p4 .boutique p.eti { margin: 0 0 1.5mm; color: #5B3FC4; }
.p4 .boutique .bm { position: absolute; right: 4mm; top: -6mm; width: 20mm; height: 20mm; }
.p4 .pourquoi { top: 78.5mm; padding-right: 2mm; }
.p4 .pourquoi .eti { margin-bottom: 1.2mm; }
.p4 .pourquoi h3 { margin: 0 0 1.6mm; font-size: 13pt; line-height: 1.12; font-weight: 800; letter-spacing: -.02em; }
.p4 .pourquoi p.t { margin: 0; font-size: 9pt; line-height: 1.42; font-weight: 500; color: #3B3750; }
.p4 .pourquoi p.t b { font-weight: 800; color: #1D1A2B; }
.p4 .atouts { top: 108mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2.6mm; }
.p4 .atouts > div { padding: 2.8mm 2.8mm 3mm; }
.p4 .atouts i { display: flex; align-items: center; justify-content: center; width: 7mm; height: 7mm; border-radius: 2.2mm; margin-bottom: 1.6mm; }
.p4 .atouts i svg { width: 4mm; height: 4mm; }
.p4 .atouts b { display: block; font-size: 9.2pt; line-height: 1.15; font-weight: 800; letter-spacing: -.01em; }
.p4 .atouts span { display: block; margin-top: .6mm; font-size: 7.8pt; line-height: 1.3; font-weight: 500; color: #4A4660; }
.p4 .chat { position: absolute; z-index: 2; right: 12mm; top: 131.5mm; width: 17mm; height: 17mm; }
.p4 .rej { top: 153mm; color: #fff; }
.p4 .rej h2 { font-size: 22pt; color: #fff; }
.p4 .rej h2 em { font-style: normal; color: #F2B83A; }
.p4 .cta { top: 166mm; display: flex; gap: 5mm; align-items: center; color: #fff; }
.p4 .qr { width: 23mm; height: 23mm; background: #fff; border-radius: 2.4mm; padding: 2mm; flex: none; box-shadow: 0 0 0 1.2mm rgba(242,184,58,.9); }
.p4 .qr-svg { display: block; width: 100%; height: 100%; }
.p4 .cta .va { font-size: 7pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #A9A3C4; margin-bottom: 1mm; }
.p4 .cta .url { font-size: 14pt; font-weight: 800; letter-spacing: -.01em; white-space: nowrap; }
.p4 .cta .mail { margin-top: 1.6mm; font-size: 9.5pt; font-weight: 700; }
.p4 .cta p { margin: 1.2mm 0 0; font-size: 8.6pt; line-height: 1.35; color: #D9D5E8; font-weight: 500; }
.p4 .legal { bottom: 7mm; margin: 0; font-size: 6.4pt; line-height: 1.4; color: #9E98B8; font-weight: 500; }
`;

const marque = `<div class="z marque"><div class="nom">${logoMark({ id: 'lgd' })}<span>Les Minis Monstres</span></div><div class="quoi">Sites internet</div></div>`;

const deco1 = decor(
  papier(132, 50, 40, 7, 'lilas') + trame(132, 44, 17, 3) + papier(-4, 120, 24, 11, 'peche') + papier(150, 132, 17, 5, 'menthe') +
  papier(84, 22, 5, 2, 'jaune') + rond(64, 30, 1.4, '#FFB3CF') + rond(141, 104, 1.1, '#5B3FC4') + rond(146, 116, 3.2, '#5B3FC4', false) +
  etincelle(118, 74, 3.2, '#F2B83A') + etincelle(125, 82, 1.7, '#FF9EC4') + etincelle(146, 22, 2.2, '#5B3FC4') + etincelle(22, 140, 1.8, '#F2B83A'));
// pas de trait sous le prix : il passerait sur les chiffres et ferait penser à un prix barré
const p1 = `<section class="page p1">
  ${deco1}
  ${marque}
  <p class="z eti pour">Artisans, commerçants, indépendants, associations</p>
  <h1 class="z"><span class="envie">Envie d’être vu&nbsp;?</span><span class="site">Votre site internet professionnel</span></h1>
  <div class="z prix"><b>${prix}<small>€</small></b><span>seulement</span></div>
  <p class="z sous">Créé pour vous par notre équipe, <b>avec vos photos et à vos couleurs</b>. Ensuite, vous le modifiez vous-même, <b>à l’infini</b>, depuis votre espace client.</p>
  <div class="z atouts"><span>${pagesG} pages Google comprises</span><span>Modifiable à l’infini</span><span>${moisOff} mois d’hébergement offerts</span><span>Boutique possible</span><span class="jeu">${icon('gift')}Un site à gagner, deux fois par an</span></div>
  <div class="bande">${m('mochi')}${m('chaton')}${m('dino')}${m('gelee')}${m('fantome')}</div>
  ${noir(176, etincelle(20, 14, 2, '#F2B83A') + etincelle(140, 8, 1.6, '#FF9EC4') + rond(70, 9, .9, '#A9EFD4') + rond(112, 12, .7, '#FFD45E') + trame(150, 30, 14, 9, true))}
  <div class="z bas"><p><b>Une petite équipe des Ardennes</b>, à votre service pour vous rendre visible sur internet.</p><div class="url">${site}</div></div>
</section>`;

// Le jeu des Rubans : deux tirages par an, le 1er juin et le 1er décembre à 18 h (heure de Paris), includes/concours.php
const tirage = (() => { const n = new Date(), min = n.getTime() + 7 * 864e5; for (let y = n.getFullYear(); ; y++) for (const [m, nom] of [[5, 'juin'], [11, 'décembre']]) if (Date.UTC(y, m, 1, 16) >= min) return `1er ${nom} ${y}`; })();
// icône, fond et couleur de chaque carte
const GI = [['search', '#ECE4FF', '#5B3FC4'], ['clock', '#FFF2C4', '#B07A00'], ['badge-check', '#DDF8EC', '#1F8A5C'], ['phone-call', '#FFE3EE', '#C2346E'], ['shopping-bag', '#E0EDFF', '#2D6BC4'], ['key-round', '#FFE6D6', '#C2551F']];
const gains = [
  ['On vous trouve sur Google', `Votre métier, votre ville, vos services : ${pagesG} pages écrites pour qu’on tombe sur vous sont comprises.`],
  ['Une présence non-stop', 'Horaires, adresse, photos, services : vos clients vous trouvent jour et nuit, 7 jours sur 7.'],
  ['On vous fait confiance', 'Un site soigné, à vos couleurs, montre que vous êtes sérieux avant même le premier appel.'],
  ['On vous contacte en un geste', 'Appeler, écrire, trouver la route : un bouton suffit, depuis le téléphone.'],
  ['Vous pouvez vendre en ligne', 'Une boutique, avec paiement sécurisé, livraison ou retrait.'],
  ['Il est à vous', 'Votre site vous appartient. Vous pouvez même le télécharger quand vous voulez.'],
];
const deco2 = decor(
  papier(146, 18, 26, 21, 'menthe') + trame(150, 122, 12, 4) + papier(4, 206, 28, 13, 'lilas') + papier(150, 168, 12, 8, 'rose') +
  etincelle(120, 14, 2.4, '#F2B83A') + etincelle(131, 8, 1.4, '#5B3FC4') + rond(98, 12, 1.2, '#FFB3CF') + rond(140, 60, 2.6, '#5B3FC4', false));
const p2 = `<section class="page p2">
  ${deco2}
  <p class="z eti">Pourquoi un site&nbsp;?</p>
  <h2 class="z">Ce qu’un site change pour vous</h2>
  <p class="z lead">Avant de pousser une porte ou de passer un appel, on cherche presque toujours sur son téléphone. Un site, c’est votre vitrine ouverte en permanence.</p>
  <ul class="z gains">${gains.map(([t, d], i) => `<li class="carte"><span class="ic" style="background:${GI[i][1]};color:${GI[i][2]}">${icon(GI[i][0])}</span><b>${t}</b><span class="t">${d}</span></li>`).join('')}</ul>
  <div class="z jeu"><svg class="confettis" viewBox="0 0 40 40" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${rond(6, 6, 1, '#FF9EC4') + rond(30, 4, .8, '#5B3FC4') + rond(37, 15, 1.2, '#A9EFD4') + rond(4, 30, .8, '#AECFFF') + etincelle(18, 7, 2, '#fff') + etincelle(35, 34, 1.5, '#fff')}</svg>${petit('ruban', { cls: 'rm', humeur: 'ravi' })}
    <p class="eti">Le jeu des Rubans</p>
    <h3>Un site internet à gagner&nbsp;!</h3>
    <p class="t">Dix Rubans, de petits monstres cadeaux, se cachent sur notre site. Créez votre espace client (c’est gratuit), trouvez-les tous et participez au tirage au sort.</p>
    <p class="d">Deux tirages par an, le 1er juin et le 1er décembre. Prochain tirage le ${tirage}. Règlement sur le site.</p>
  </div>
  <div class="num" style="left:9mm">2</div>
</section>`;

const deco3 = decor(
  papier(150, 60, 22, 31, 'peche') + trame(140, 22, 14, 6) + papier(-2, 150, 18, 17, 'ciel') + papier(140, 212, 24, 19, 'jaune', .9) +
  etincelle(124, 14, 2.6, '#5B3FC4') + etincelle(133, 26, 1.5, '#F2B83A') + rond(112, 12, 1.1, '#FF9EC4') + rond(144, 104, 2.4, '#5B3FC4', false) +
  vrille('M96 21c3-4 6 4 9 0s6 4 9 0', '#FFB3CF'));
const bi = (n, bg, c) => `<i style="background:${bg};color:${c}">${icon(n)}</i>`;
const p3 = `<section class="page p3">
  ${deco3}
  <p class="z eti">Tout est compris</p>
  <h2 class="z">Vous gardez la main</h2>
  <div class="ecran-fond"></div>
  ${petit('mochi', { cls: 'curieux', humeur: 'ravi' })}
  <figure class="z ecran"><img src="${modifier}" alt="Le mode modification de l’espace client, sur un site d’exemple"></figure>
  <p class="z legende">Votre espace client, en mode modification (site d’exemple) : vous touchez un texte ou une photo, vous la changez, c’est en ligne tout de suite.</p>
  <div class="z blocs">
    <div class="carte"><h3>${bi('monitor', '#ECE4FF', '#5B3FC4')}Votre site</h3>${liste(['Créé par notre équipe, pour vous', 'Vos informations, vos photos, vos couleurs', 'Parfait sur téléphone et ordinateur', `<b>${pagesG} pages pour Google</b> comprises`, 'Formulaire de contact', 'Mise en ligne complète'])}</div>
    <div class="carte"><h3>${bi('pencil', '#FFE3EE', '#C2346E')}Votre espace client</h3>${liste(['<b>Modifiez votre site à l’infini</b>, vous-même', 'Une modification à faire faire ? Demandez-la à l’équipe, c’est compris', 'Tout depuis votre téléphone', 'Des mini-tutos pour tout comprendre'])}</div>
    <div class="carte plein"><h3>${bi('heart-handshake', '#fff', '#1F8A5C')}Et on s’occupe de tout</h3>${liste(['<b>Hébergement</b> : votre site en ligne 24&nbsp;h/24', 'Nom de domaine : l’adresse de votre site, à votre nom', 'Sauvegardes automatiques', 'Sécurité : le petit cadenas', 'Maintenance technique', `<b>${moisOff} mois d’hébergement offerts</b>`, 'Une vraie équipe qui vous répond', 'Votre site vous appartient'])}</div>
  </div>
  <div class="num" style="right:9mm">3</div>
</section>`;

const deco4 = decor(
  papier(-9, 60, 16, 41, 'peche') + papier(156, 84, 16, 43, 'menthe') + trame(16, 12, 12, 7) +
  etincelle(140, 77, 2.2, '#F2B83A') + etincelle(146, 71, 1.3, '#5B3FC4') + rond(60, 136, 1, '#FFB3CF') + rond(30, 135, 1.1, '#A9EFD4'));
const p4 = `<section class="page p4">
  ${deco4}
  <div class="z boutique carte">${petit('etoile', { cls: 'bm', humeur: 'ravi' })}
    <p class="eti">Envie d’une boutique&nbsp;?</p>
    <h2>Vendez aussi en ligne</h2>
    <p>Votre site peut avoir sa boutique, et vous la gérez vous-même, même depuis votre téléphone.</p>
    ${liste(['Produits et services en nombre illimité', 'Carte bancaire, Apple Pay, Google Pay', 'PayPal, virement, chèque, au choix', 'Livraison ou retrait, réglés par vous', 'Codes promo et soldes', 'E-mails de commande automatiques'])}
  </div>
  <div class="z pourquoi">
    <p class="eti">Pourquoi si peu cher&nbsp;?</p>
    <h3>Nos outils s’occupent de la technique, nous de votre site</h3>
    <p class="t">Le nom de domaine, les réglages, la sécurité, les sauvegardes et les soucis techniques sont <b>gérés automatiquement</b> par nos outils. Tout ce temps gagné, nous le passons sur l’essentiel&nbsp;: <b>créer le site de vos rêves</b>.</p>
  </div>
  <div class="z atouts">
    <div class="carte">${bi('download', '#ECE4FF', '#5B3FC4')}<b>Téléchargeable</b><span>Votre site, à vous, quand vous le voulez</span></div>
    <div class="carte">${bi('pencil', '#FFE3EE', '#C2346E')}<b>Les outils en main</b><span>Pour modifier votre site vous-même</span></div>
    <div class="carte">${bi('badge-euro', '#DDF8EC', '#1F8A5C')}<b>Pas de frais cachés</b><span>Tous nos prix sont sur le site</span></div>
  </div>
  ${petit('chaton', { cls: 'chat', humeur: 'ravi' })}
  ${noir(145, etincelle(146, 10, 2.2, '#F2B83A') + etincelle(96, 3, 1.3, '#FF9EC4') + rond(118, 2.5, .9, '#A9EFD4') + rond(8, 50, .8, '#FFD45E') + trame(151, 36, 10, 12, true))}
  <div class="z rej"><h2>Envie d’être vu&nbsp;? <em>Rejoignez-nous.</em></h2></div>
  <div class="z cta"><div class="qr">${qr}</div><div><div class="va">Scannez ou tapez</div><div class="url">${site}</div><p>Vous commandez, vous répondez à quelques questions, et notre équipe crée votre site.</p><div class="mail">${mail}</div></div></div>
  <p class="z legal">${prix} € : création du site (Site Starter). Hébergement et suivi par abonnement sans engagement, ${moisOff} premiers mois offerts. Boutique, nom de domaine et abonnement : tarifs sur le site. Les Minis Monstres, une petite équipe des Ardennes. Ne pas jeter sur la voie publique.</p>
</section>`;

const P = [p1, p2, p3, p4];
const doc = (corps, extra = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Dépliant des salons, Les Minis Monstres</title><style>${css}${extra}</style></head><body>${corps}</body></html>`;

// une planche ouverte : deux pages côte à côte. bleed true : fond perdu de 3 mm sur le tour (302 × 216 mm) ;
// false : format A4 exact (297 × 210 mm), pour imprimer chez soi.
// une planche ouverte : deux volets de 148,5 mm côte à côte (A4 = 297 mm), fp mm de fond perdu sur le tour :
// 3 (303 × 216 mm, la plupart des imprimeurs), 2 (301 × 214 mm, Onlineprinters), 0 (A4 exact, pour imprimer chez soi).
// Les pages sont dessinées en 148 mm de large : le demi-millimètre de plus, côté pli, vient de leur fond perdu.
const planche = (g, d, fp) => {
  const cw = 148.5 + fp, ch = 210 + 2 * fp;
  const pose = (x, gauche) => x.replace('class="page', `style="position:absolute;left:${gauche}mm;top:${fp - 3}mm" class="page`);
  return `<div class="planche"><div class="cadre" style="width:${cw}mm;height:${ch}mm">${pose(g, fp - 3)}</div><div class="cadre" style="width:${cw}mm;height:${ch}mm">${pose(d, -2.5)}</div></div>`;
};
const planches = (fp) => {
  const w = 297 + 2 * fp, h = 210 + 2 * fp;
  return [w, h, doc(planche(p4, p1, fp) + planche(p2, p3, fp), `
@page { size: ${w}mm ${h}mm; margin: 0; }
.planche { width: ${w}mm; height: ${h}mm; display: flex; overflow: hidden; page-break-after: always; }
.planche:last-child { page-break-after: auto; }
.cadre { position: relative; overflow: hidden; flex: none; }`)];
};

(async () => {
  const b = await chromium.launch();
  const pdf = async (html, nom, w, h) => {
    const p = await b.newPage();
    await p.setContent(html, { waitUntil: 'load' });
    await p.pdf({ path: path.join(OUT, nom), width: `${w}mm`, height: `${h}mm`, printBackground: true, preferCSSPageSize: true });
    await p.close();
  };
  await pdf(doc(P.join('')), 'depliant-a5-pages.pdf', W, H);
  for (const [fp, nom] of [[3, 'depliant-a4-ouvert.pdf'], [2, 'depliant-a4-ouvert-onlineprinters.pdf'], [0, 'depliant-a4-maison.pdf']]) {
    const [w, h, html] = planches(fp);
    await pdf(html, nom, w, h);
  }

  // aperçus au format fini (fond perdu rogné)
  const px = (mm) => mm / 25.4 * 96;
  const v = await b.newPage({ viewport: { width: Math.round(px(302)), height: Math.round(px(216)) }, deviceScaleFactor: 2.5 });
  for (const [i, corps] of P.entries()) {
    await v.setContent(doc(corps), { waitUntil: 'load' });
    await v.screenshot({ path: path.join(OUT, `depliant-page-${i + 1}.png`), clip: { x: px(3), y: px(3), width: px(148), height: px(210) } });
  }
  for (const [nom, g, d] of [['exterieur', p4, p1], ['interieur', p2, p3]]) {
    await v.setContent(doc(planche(g, d, 0), '.planche{display:flex}.cadre{position:relative;overflow:hidden;flex:none}'), { waitUntil: 'load' });
    await v.screenshot({ path: path.join(OUT, `depliant-${nom}.png`), clip: { x: 0, y: 0, width: px(297), height: px(210) } });
  }
  await b.close();
  console.log('flyers/depliant-a5-pages.pdf, depliant-a4-ouvert.pdf, depliant-a4-maison.pdf, depliant-page-1..4.png, depliant-exterieur.png, depliant-interieur.png');
})();
