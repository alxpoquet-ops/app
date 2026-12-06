#!/usr/bin/env node
// Le flyer recto verso des Minis Monstres (Alex, 1er décembre 2026).
// Version 4 (6 décembre 2026) : Site Starter et Site Ultra (ex-Maxi), 6 mois d'hébergement offerts avec les deux, nom de domaine
// 50 € (achat et mise en place) offert avec l'Ultra, forfait Mini 9 € par mois. Version 3 : -20 % avec le code LANCEMENT20.
// Version 2 : -15 % de lancement avec le code LANCEMENT15 et le prix payé, l'hébergement « 10 € » (le « par mois » en petit,
// avec renvoi au site), plus de visuel (un ordinateur et un téléphone qui montrent un site, une pastille, des petits monstres).
// Sorties dans flyers/ : PDF pour l'imprimeur (format + 3 mm de fond perdu de chaque côté) et aperçus PNG de chaque face.
// Usage : node scripts/flyer-a5.js        → A5 (148 × 210 mm)
//         node scripts/flyer-a5.js a6     → A6 (105 × 148 mm, en hauteur), verso allégé, plus une planche A4 de quatre flyers
//                                           par face (2 × 2), à couper en croix (Alex, 6 décembre 2026)
//         node scripts/flyer-a5.js demi   → un A5 coupé en deux sur la hauteur (148 × 105 mm, à l'horizontale), recto verso
//                                           (Alex, 6 décembre 2026), plus une planche A5 avec deux flyers par face, à couper au milieu
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { petit } = require('../src/lib/bestiaire');
const { logoMark } = require('../src/lib/monsters');
const cfg = require('../src/config');

const OUT = path.join(__dirname, '..', 'flyers');
fs.mkdirSync(OUT, { recursive: true });
const A6 = process.argv[2] === 'a6';
const DEMI = process.argv[2] === 'demi';
// on dessine au format A5, puis l'A6 est le même dessin réduit (ECH) avec un verso allégé
const ECH = Number(process.env.ECH || 0.9);
const F = A6 ? { w: 111, h: 154, nom: 'a6' } : DEMI ? { w: 154, h: 111, nom: 'a5-demi' } : { w: 154, h: 216, nom: 'a5' };
const font = 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, '..', 'src/assets/fonts/nunito-var.woff2')).toString('base64');

const code = cfg.evenement.code || (cfg.evenement.codes || ['LANCEMENT20'])[0]; // 6 décembre 2026 : LANCEMENT20, -20 %
const remise = cfg.evenement.remise;
const prixSite = cfg.creation.prix; // Site Starter, 400 €
const prixMaxi = cfg.creation.prix + cfg.creation.ecommerce; // Site Ultra, 800 €
const moisOff = cfg.creation.moisOfferts || 6; // mois de forfait Mini offerts avec les deux offres
const domCrea = cfg.creation.domaineCreation || 50; // nom de domaine acheté et mis en place par nous (offert avec l'Ultra)
const prixMaxiCode = Math.round(prixMaxi * (100 - remise)) / 100; // 640 €
const pagesS = cfg.creation.pagesStarter, pagesM = cfg.creation.pagesMaxi;
const prixCode = Math.round(prixSite * (100 - remise)) / 100; // 320 €
const eur = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')) + ' €';
const mini = cfg.forfaits[0].month; // 9, renouvellement du nom de domaine compris
const fin = '31 janvier 2027';
const site = 'les-minis-monstres.fr';
const mail = 'contact@les-minis-monstres.fr';
const m = (n, h) => petit(n, { humeur: h || 'ravi' });
const coche = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#34B27F"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const li = (t, cls = '') => `<li${cls ? ` class="${cls}"` : ''}>${coche}<span>${t}</span></li>`;

// Un ordinateur et un téléphone qui montrent un petit site (dessin simple, aux couleurs des Minis Monstres)
const ecrans = `<svg class="ecrans" viewBox="0 0 300 190" aria-hidden="true">
  <defs><linearGradient id="hero" x1="0" x2="1"><stop offset="0" stop-color="#8C6CF2"/><stop offset="1" stop-color="#F27BA8"/></linearGradient></defs>
  <rect x="18" y="8" width="230" height="150" rx="12" fill="#2E2A47"/>
  <rect x="26" y="16" width="214" height="134" rx="6" fill="#fff"/>
  <rect x="26" y="16" width="214" height="12" rx="6" fill="#EEE8FF"/><circle cx="35" cy="22" r="2.4" fill="#F27BA8"/><circle cx="43" cy="22" r="2.4" fill="#F2B83A"/><circle cx="51" cy="22" r="2.4" fill="#34B27F"/>
  <rect x="34" y="34" width="198" height="48" rx="6" fill="url(#hero)"/>
  <rect x="44" y="44" width="92" height="8" rx="4" fill="#fff"/><rect x="44" y="57" width="66" height="5" rx="2.5" fill="#fff" opacity=".8"/>
  <rect x="44" y="67" width="40" height="9" rx="4.5" fill="#FFF1C2"/>
  <circle cx="200" cy="58" r="16" fill="#fff" opacity=".35"/>
  <rect x="34" y="90" width="62" height="50" rx="6" fill="#D5F5E8"/><rect x="102" y="90" width="62" height="50" rx="6" fill="#FFE4D6"/><rect x="170" y="90" width="62" height="50" rx="6" fill="#DDEEFF"/>
  <rect x="42" y="124" width="40" height="5" rx="2.5" fill="#34B27F"/><rect x="110" y="124" width="40" height="5" rx="2.5" fill="#FF8F5E"/><rect x="178" y="124" width="40" height="5" rx="2.5" fill="#5AA2F0"/>
  <path d="M4 160h262a6 6 0 0 1-6 8H10a6 6 0 0 1-6-8z" fill="#C9C2E8"/>
  <rect x="226" y="62" width="62" height="118" rx="10" fill="#2E2A47"/>
  <rect x="231" y="70" width="52" height="102" rx="6" fill="#fff"/>
  <rect x="235" y="76" width="44" height="30" rx="5" fill="url(#hero)"/><rect x="240" y="83" width="28" height="5" rx="2.5" fill="#fff"/><rect x="240" y="92" width="18" height="6" rx="3" fill="#FFF1C2"/>
  <rect x="235" y="111" width="44" height="16" rx="4" fill="#D5F5E8"/><rect x="235" y="131" width="44" height="16" rx="4" fill="#FFE4D6"/><rect x="235" y="151" width="44" height="16" rx="4" fill="#DDEEFF"/>
</svg>`;
// de petites étoiles et confettis pour le fond
const deco = `<svg class="deco" viewBox="0 0 154 216" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <circle cx="146" cy="16" r="16" fill="#FFD9E7" opacity=".7"/><circle cx="2" cy="128" r="18" fill="#D5F5E8" opacity=".8"/><circle cx="154" cy="168" r="22" fill="#FFF1C2" opacity=".7"/>
  <path d="M148 58l1.4 3.2 3.2 1.4-3.2 1.4-1.4 3.2-1.4-3.2-3.2-1.4 3.2-1.4z" fill="#F2B83A"/><path d="M5 96l1.1 2.5 2.5 1.1-2.5 1.1-1.1 2.5-1.1-2.5-2.5-1.1 2.5-1.1z" fill="#8C6CF2"/>
  <circle cx="5" cy="200" r="1.6" fill="#F27BA8"/><circle cx="150" cy="112" r="1.3" fill="#34B27F"/>
</svg>`;

const css = `
@font-face { font-family: Nunito; src: url(${font}) format("woff2"); font-weight: 200 1000; }
@page { size: ${F.w}mm ${F.h}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Nunito, Arial, sans-serif; color: #2E2A47; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${F.w}mm; height: ${F.h}mm; position: relative; overflow: hidden; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.deco { position: absolute; inset: 0; width: 100%; height: 100%; }
/* zone sûre : 3 mm de fond perdu + 6 mm de marge (A5) */
.in { position: absolute; left: 9mm; top: 9mm; width: 136mm; height: 198mm; display: flex; flex-direction: column; }
${A6 ? `.in > * { flex-shrink: 0; } .recto h1 { font-size: 22pt !important; margin: 4mm 0 2mm !important; } .scene { height: 36mm !important; margin: 2mm 0 3mm !important; } .offre .code span { font-size: 9pt !important; } .scene .ecrans { left: 16mm !important; width: 62mm !important; height: 39mm !important; } .scene .m1 { width: 19mm !important; height: 19mm !important; left: -1mm !important; } .scene .m2 { width: 17mm !important; height: 17mm !important; } .pastille { width: 25mm !important; height: 25mm !important; right: 0 !important; } .pastille b { font-size: 17pt !important; } .offre .heb svg { width: 9mm !important; height: 9mm !important; } .in { left: 7mm; top: 7mm; width: calc(97mm / ${ECH}); height: calc(140mm / ${ECH}); transform: scale(${ECH}); transform-origin: 0 0; } .a6non { display: none !important; }` : ''}
.marque { display: flex; align-items: center; gap: 3mm; font-weight: 900; font-size: 13pt; }
.marque svg { width: 12mm; height: 12mm; }
/* RECTO */
.recto { background: linear-gradient(165deg, #E8E0FF 0%, #F7F2FF 42%, #FFF6E8 70%, #D5F5E8 100%); }
.recto h1 { font-size: 25pt; line-height: 1.06; font-weight: 1000; margin: 6mm 0 2.5mm; letter-spacing: -.01em; }
.recto h1 mark { background: none; color: #5B3FC4; }
.recto .sous { font-size: 13pt; line-height: 1.3; font-weight: 800; margin: 0; }
.recto .sous b { color: #A3305F; white-space: nowrap; }
.scene { position: relative; height: 60mm; margin: 4mm 0 3mm; }
.scene .ecrans { position: absolute; left: 10mm; top: 0; width: 100mm; height: 63mm; }
.scene .m1 { position: absolute; left: -2mm; bottom: -3mm; width: 26mm; height: 26mm; }
.scene .m2 { position: absolute; right: 0; bottom: -4mm; width: 24mm; height: 24mm; }
.pastille { position: absolute; right: 2mm; top: -3mm; width: 31mm; height: 31mm; border-radius: 50%; background: #F2B83A; color: #2E2A47; display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotate(10deg); box-shadow: 0 1.2mm 0 #D9971F; border: 1mm dashed #fff; }
.pastille b { font-size: 21pt; font-weight: 1000; line-height: 1; }
.pastille span { font-size: 8.5pt; font-weight: 1000; text-transform: uppercase; letter-spacing: .06em; }
.offre { background: #fff; border-radius: 6mm; padding: 4.5mm 5mm; box-shadow: 0 1.6mm 0 #E8E0FF; border: .6mm solid #E8E0FF; }
.offre .ligne { display: flex; align-items: flex-end; justify-content: space-between; gap: 3mm; }
.offre .quoi { font-size: 11pt; font-weight: 900; line-height: 1.2; }
.offre .quoi small { display: block; font-size: 9pt; font-weight: 800; color: #6B6789; }
.offre .prix { font-size: 27pt; font-weight: 1000; color: #5B3FC4; line-height: 1; white-space: nowrap; }
.offre .code { margin-top: 3mm; display: flex; align-items: center; justify-content: space-between; gap: 3mm; background: #FFF1C2; border-radius: 99mm; padding: 1.8mm 2mm 1.8mm 4mm; }
.offre .code span { font-size: 9.5pt; font-weight: 900; color: #7A5600; }
.offre .code b { background: #5B3FC4; color: #fff; border-radius: 99mm; padding: 1.4mm 4mm; font-size: 13pt; letter-spacing: .05em; font-weight: 1000; }
.offre .heb { margin-top: 3mm; display: flex; align-items: center; gap: 2.5mm; font-size: 11pt; font-weight: 900; }
.offre .heb svg { width: 11mm; height: 11mm; flex: none; }
.offre .heb em { font-style: normal; color: #176A4C; font-size: 15pt; font-weight: 1000; }
.pied { margin-top: auto; text-align: center; font-weight: 900; line-height: 1.4; }
.pied .web { font-size: 15pt; color: #5B3FC4; }
.pied .mail { font-size: 11pt; }
.astuce { text-align: center; font-size: 7pt; font-weight: 700; color: #6B6789; margin-top: 1.2mm; }
/* VERSO */
.verso { background: #FFFDF8; }
.verso h2 { font-size: 20pt; font-weight: 1000; line-height: 1.1; margin: 5mm 0 1.5mm; }
.verso h2 mark { background: none; color: #176A4C; }
.verso .lead { font-size: 10.5pt; font-weight: 700; margin: 0 0 4mm; color: #4B4668; }
.carte { position: relative; border-radius: 5mm; padding: 4mm 4.5mm; margin-bottom: 3.5mm; }
.carte h3 { margin: 0 0 2mm; font-size: 13pt; font-weight: 1000; display: flex; align-items: center; gap: 2mm; }
.carte h3 svg { width: 11mm; height: 11mm; }
.carte h3 .px { margin-left: auto; font-size: 10pt; font-weight: 1000; background: #fff; border-radius: 99mm; padding: 1mm 3mm; color: #5B3FC4; }
.carte ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 1.4mm; }
.carte li { display: flex; gap: 2mm; align-items: flex-start; font-size: 10.5pt; font-weight: 700; line-height: 1.3; }
.carte li svg { flex: none; margin-top: .4mm; }
.c1 { background: #E8E0FF; } .c2 { background: #D5F5E8; }
.c2 h3 .px { color: #176A4C; }
.bande { display: flex; justify-content: center; align-items: flex-end; gap: 2mm; margin: 1mm 0 2mm; }
.bande svg { width: 13mm; height: 13mm; }
.verso .pied .web { font-size: 14pt; }
.legal { text-align: center; font-size: 6.8pt; font-weight: 700; color: #7a7795; margin-top: 1.2mm; line-height: 1.35; }
${DEMI ? `
/* DEMI-A5 à l'horizontale : 148 × 105 mm (+ 3 mm de fond perdu), marge de 5 mm dans le format */
.in { left: 8mm; top: 7.5mm; width: 138mm; height: 96mm; }
.in > * { flex-shrink: 0; }
.marque { font-size: 10.5pt; gap: 2mm; } .marque svg { width: 9mm; height: 9mm; }
.demi-r { flex-direction: row; gap: 6mm; }
.demi-r .g { width: 66mm; display: flex; flex-direction: column; }
.demi-r .d { flex: 1; display: flex; flex-direction: column; padding-top: 2mm; }
.recto h1 { font-size: 18.5pt; margin: 3mm 0 1.5mm; }
.recto .sous { font-size: 9.5pt; }
.scene { height: 42mm; margin: auto 0 0; }
.scene .ecrans { left: 4mm; top: 1mm; width: 62mm; height: 39.5mm; }
.scene .m1 { left: -3mm; bottom: -2mm; width: 17mm; height: 17mm; }
.scene .m2 { right: -3mm; bottom: -2mm; width: 14mm; height: 14mm; }
.pastille { width: 21mm; height: 21mm; right: -4mm; top: -5mm; border-width: .8mm; box-shadow: 0 .9mm 0 #D9971F; }
.pastille b { font-size: 14pt; } .pastille span { font-size: 6.5pt; }
.offre { border-radius: 5mm; padding: 4mm; }
.offre .ligne { flex-direction: column; align-items: flex-start; gap: 1.5mm; }
.offre .quoi { font-size: 11pt; } .offre .quoi small { font-size: 8.3pt; }
.offre .prix { font-size: 28pt; }
.offre .code { flex-direction: column; align-items: stretch; gap: 1.2mm; border-radius: 4mm; padding: 2mm; text-align: center; }
.offre .code span { font-size: 8.5pt; } .offre .code b { font-size: 13pt; padding: 1.4mm 3mm; }
.offre .heb { font-size: 9.5pt; gap: 2mm; } .offre .heb svg { width: 9mm; height: 9mm; } .offre .heb em { font-size: 13pt; }
.pied .web { font-size: 13pt; } .pied .mail { font-size: 9.5pt; }
.astuce { font-size: 6.3pt; white-space: nowrap; }
.demi-r .offre { margin-top: 1mm; }
.demi-v .tete { display: flex; align-items: center; justify-content: space-between; gap: 4mm; }
.verso h2 { font-size: 17pt; margin: 0; }
.verso .lead { font-size: 8.6pt; margin: 1mm 0 2.8mm; }
.cartes { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; }
.carte { border-radius: 4mm; padding: 3mm 3.2mm; margin: 0; }
.carte h3 { font-size: 10.2pt; gap: 1.5mm; margin-bottom: 2mm; white-space: nowrap; } .carte h3 svg { width: 8mm; height: 8mm; flex: none; }
.carte h3 .px { font-size: 9pt; padding: .7mm 2.4mm; white-space: nowrap; }
.carte ul { gap: 1.3mm; } .carte li { font-size: 8.8pt; gap: 1.5mm; line-height: 1.25; } .carte li svg { width: 3.4mm; height: 3.4mm; margin-top: .2mm; }
.ultra { margin-top: 3mm; background: #FFF1C2; border-radius: 99mm; padding: 1.6mm 4mm; font-size: 8.6pt; font-weight: 800; color: #5A4200; text-align: center; }
.ultra b { font-weight: 1000; color: #2E2A47; }
.demi-v .bande { margin: auto 0 1mm; } .demi-v .bande svg { width: 9mm; height: 9mm; }
.demi-v .pied { margin-top: 0; display: flex; justify-content: center; align-items: baseline; gap: 5mm; }
.demi-v .pied .web { font-size: 12pt; } .demi-v .pied .mail { font-size: 9.5pt; }
.demi-v .legal { font-size: 5.9pt; margin-top: .8mm; }
` : ''}
`;

const recto = `<section class="page recto">${deco}<div class="in">
  <div class="marque">${logoMark()}<span>Les Minis Monstres</span></div>
  <h1>La même chance d’être <mark>visible</mark>, pour tous.</h1>
  <p class="sous">Un site qui vous fait connaître… <b>et qui ne vous ruine pas.</b></p>
  <div class="scene">${ecrans}<span class="m1">${m('bricou')}</span><span class="m2">${m('etoile')}</span><div class="pastille"><b>-${remise} %</b><span>lancement</span></div></div>
  <div class="offre">
    <div class="ligne"><div class="quoi">Votre site professionnel<small>avec ${pagesS} pages pour Google, en moins d’une semaine</small></div><div class="prix">${eur(prixCode)}</div></div>
    <div class="code"><span>avec le code (jusqu’au 31/01/2027)</span><b>${code}</b></div>
    <div class="heb">${m('mochi')}<span>${moisOff} mois d’hébergement offerts, puis <em>${eur(mini)}*</em></span></div>
  </div>
  <div class="pied"><div class="web">${site}</div><div class="mail">${mail}</div></div>
  <div class="astuce">* par mois, sans engagement. Tous les détails sur ${site}</div>
</div></section>`;

const verso = `<section class="page verso">${deco}<div class="in">
  <div class="marque">${logoMark()}<span>Les Minis Monstres</span></div>
  <h2>Votre site, <mark>on s’en occupe.</mark></h2>
  <p class="lead">Une petite équipe des Ardennes, pour les artisans, les commerçants et les associations.</p>
  <div class="carte c1"><h3>${m('bricou')}Site Starter<span class="px">${eur(prixCode)}</span></h3><ul>
    ${li('Créé par l’équipe, à votre image')}
    ${li('Rempli avec vos informations et vos photos', 'a6non')}
    ${li('Parfait sur téléphone et ordinateur')}
    ${li(`${pagesS} pages pour être trouvé sur Google`)}
    ${li('En ligne en moins d’une semaine')}
    ${li(`Site Ultra : la boutique en ligne, ${pagesM} pages et le nom de domaine offert, ${eur(prixMaxiCode)}`, 'a6non')}
  </ul></div>
  <div class="carte c2"><h3>${m('mochi')}Hébergement et suivi<span class="px">${eur(mini)}*</span></h3><ul>
    ${li(`Les ${moisOff} premiers mois offerts`)}
    ${li('Hébergement, nom de domaine, sauvegardes et sécurité', 'a6non')}
    ${li('Vos modifications faites par l’équipe')}
    ${li('Un espace client sur votre téléphone', 'a6non')}
    ${li('Une vraie équipe qui vous répond')}
    ${li('Sans engagement')}
  </ul></div>
  <div class="bande a6non">${m('fantome')}${m('chaton')}${m('gelee')}${m('dino')}</div>
  <div class="pied"><div class="web">${site}</div><div class="mail">${mail}</div></div>
  <div class="legal">${eur(prixCode)} : prix de la création du Site Starter avec le code ${code} (-${remise} %), ${eur(prixMaxiCode)} pour le Site Ultra avec la boutique, valable jusqu’au ${fin}. Nom de domaine : ${eur(domCrea)} de plus avec le Starter si vous n’en avez pas (achat et mise en place), offert avec l’Ultra. * ${eur(mini)} par mois, sans engagement, ${moisOff} mois offerts. Ne pas jeter sur la voie publique.</div>
</div></section>`;

// le demi-A5 à l'horizontale : deux colonnes au recto, deux cartes côte à côte au verso
const rectoDemi = `<section class="page recto">${deco}<div class="in demi-r">
  <div class="g">
    <div class="marque">${logoMark()}<span>Les Minis Monstres</span></div>
    <h1>La même chance d’être <mark>visible</mark>, pour tous.</h1>
    <p class="sous">Un site qui vous fait connaître… <b>et qui ne vous ruine pas.</b></p>
    <div class="scene">${ecrans}<span class="m1">${m('bricou')}</span><span class="m2">${m('etoile')}</span><div class="pastille"><b>-${remise} %</b><span>lancement</span></div></div>
  </div>
  <div class="d">
    <div class="offre">
      <div class="ligne"><div class="quoi">Votre site professionnel<small>avec ${pagesS} pages pour Google, en moins d’une semaine</small></div><div class="prix">${eur(prixCode)}</div></div>
      <div class="code"><span>avec le code (jusqu’au 31/01/2027)</span><b>${code}</b></div>
      <div class="heb">${m('mochi')}<span>${moisOff} mois d’hébergement offerts, puis <em>${eur(mini)}*</em></span></div>
    </div>
    <div class="pied"><div class="web">${site}</div><div class="mail">${mail}</div></div>
    <div class="astuce">* par mois, sans engagement. Tous les détails sur le site.</div>
  </div>
</div></section>`;
const versoDemi = `<section class="page verso">${deco}<div class="in demi-v">
  <div class="tete"><h2>Votre site, <mark>on s’en occupe.</mark></h2><div class="marque">${logoMark()}<span>Les Minis Monstres</span></div></div>
  <p class="lead">Une petite équipe des Ardennes, pour les artisans, les commerçants et les associations.</p>
  <div class="cartes">
    <div class="carte c1"><h3>${m('bricou')}Site Starter<span class="px">${eur(prixCode)}</span></h3><ul>
      ${li('Créé par l’équipe, à votre image')}
      ${li('Rempli avec vos informations et vos photos')}
      ${li('Parfait sur téléphone et ordinateur')}
      ${li(`${pagesS} pages pour être trouvé sur Google`)}
      ${li('En ligne en moins d’une semaine')}
    </ul></div>
    <div class="carte c2"><h3>${m('mochi')}Hébergement et suivi<span class="px">${eur(mini)}*</span></h3><ul>
      ${li(`Les ${moisOff} premiers mois offerts`)}
      ${li('Hébergement, nom de domaine, sauvegardes et sécurité')}
      ${li('Vos modifications faites par l’équipe')}
      ${li('Une vraie équipe qui vous répond')}
      ${li('Sans engagement')}
    </ul></div>
  </div>
  <div class="ultra"><b>Site Ultra ${eur(prixMaxiCode)}</b> : la boutique en ligne, ${pagesM} pages pour Google et le nom de domaine offert</div>
  <div class="bande">${m('fantome')}${m('chaton')}${m('gelee')}${m('dino')}</div>
  <div class="pied"><div class="web">${site}</div><div class="mail">${mail}</div></div>
  <div class="legal">Prix de la création avec le code ${code} (-${remise} %), valable jusqu’au ${fin}. Nom de domaine : ${eur(domCrea)} de plus avec le Starter si vous n’en avez pas (achat et mise en place), offert avec l’Ultra. * ${eur(mini)} par mois, sans engagement, ${moisOff} mois offerts. Ne pas jeter sur la voie publique.</div>
</div></section>`;
const R = DEMI ? rectoDemi : recto, V = DEMI ? versoDemi : verso;

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Flyer Les Minis Monstres</title><style>${css}</style></head><body>${R}${V}</body></html>`;
fs.writeFileSync(path.join(OUT, `flyer-${F.nom}-lancement.html`), html);

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({ path: path.join(OUT, `flyer-${F.nom}-lancement.pdf`), width: `${F.w}mm`, height: `${F.h}mm`, printBackground: true, preferCSSPageSize: true });
  const pxw = Math.round(F.w / 25.4 * 96), pxh = Math.round(F.h / 25.4 * 96);
  const v = await b.newPage({ viewport: { width: pxw, height: pxh }, deviceScaleFactor: 2 });
  for (const [i, nom] of [[0, 'recto'], [1, 'verso']]) {
    await v.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css} body{width:${F.w}mm}</style></head><body>${i ? V : R}</body></html>`, { waitUntil: 'load' });
    await v.screenshot({ path: path.join(OUT, `flyer-${F.nom}-${nom}.png`), clip: { x: 0, y: 0, width: pxw, height: pxh } });
  }
  if (DEMI || A6) {
    // la planche, imprimée recto verso (retournement bord long) puis coupée sur les traits des bords :
    //  - demi : une feuille A5 (148 × 210 mm), deux flyers l'un sous l'autre, coupe à 105 mm ;
    //  - a6 : une feuille A4 (210 × 297 mm), quatre flyers en hauteur (2 × 2), coupe en croix à 105 mm et à 148,5 mm.
    // Chaque flyer est montré au format fini (le fond perdu est rogné) ; comme ils sont tous pareils, le verso tombe juste.
    const P = A6 ? { w: 210, h: 297, cw: 105, ch: 148.5, n: 4, nom: 'planche-a4' } : { w: 148, h: 210, cw: 148, ch: 105, n: 2, nom: 'planche-a5' };
    const cadre = (x) => `<div class="cadre">${x}</div>`;
    const traits = (A6 ? [['left', 105, 'top'], ['left', 105, 'bottom']] : []).concat([['top', P.ch, 'left'], ['top', P.ch, 'right']])
      .map(([pos, v, bord]) => `<i class="trait ${pos === 'left' ? 'v' : 'h'}" style="${pos}:${v}mm;${bord}:0"></i>`).join('');
    const pl = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Planche</title><style>${css}
@page { size: ${P.w}mm ${P.h}mm; margin: 0; }
.feuille { width: ${P.w}mm; height: ${P.h}mm; position: relative; overflow: hidden; page-break-after: always; display: flex; flex-wrap: wrap; align-content: flex-start; }
.feuille:last-child { page-break-after: auto; }
.cadre { width: ${P.cw}mm; height: ${P.ch}mm; position: relative; overflow: hidden; flex: none; }
.cadre > .page { position: absolute; left: -3mm; top: -3mm; }
.trait { position: absolute; z-index: 2; }
.trait.h { width: 3mm; border-top: .2mm solid #9a96b5; }
.trait.v { height: 3mm; border-left: .2mm solid #9a96b5; }
</style></head><body>${[R, V].map((x) => `<div class="feuille">${cadre(x).repeat(P.n)}${traits}</div>`).join('')}</body></html>`;
    const pp = await b.newPage();
    await pp.setContent(pl, { waitUntil: 'load' });
    await pp.pdf({ path: path.join(OUT, `flyer-${F.nom}-${P.nom}.pdf`), width: `${P.w}mm`, height: `${P.h}mm`, printBackground: true, preferCSSPageSize: true });
  }
  await b.close();
  console.log(`flyers/flyer-${F.nom}-lancement.pdf, flyer-${F.nom}-recto.png, flyer-${F.nom}-verso.png${DEMI ? `, flyer-${F.nom}-planche-a5.pdf` : A6 ? `, flyer-${F.nom}-planche-a4.pdf` : ''}`);
})();
