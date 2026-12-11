#!/usr/bin/env node
// Le dépliant des foires et salons (Alex, 11 décembre 2026) : une feuille A4 pliée en deux, soit 4 pages A5.
// Un seul prix : « votre site internet pour 400 € seulement » (Site Starter). Pas de délai, pas de réalisations,
// pas d'autre prix : l'hébergement, la boutique et le nom de domaine sont proposés « tarifs sur le site ».
// Tous nos avantages, seulement du vrai (src/config.js : INCLUS_ESSENTIEL, forfait Mini, INCLUS_ECOMMERCE).
//   page 1 : la couverture (envie d'être vu ? 400 €, la bande)
//   page 2 : ce qu'un site change pour vous
//   page 3 : tout ce qui est compris (le site, l'espace client pour le modifier à l'infini, on s'occupe de tout)
//   page 4 : la boutique, comment ça se passe, rejoignez-nous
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
const { logoMark } = require('../src/lib/monsters');
const cfg = require('../src/config');

const RACINE = path.join(__dirname, '..');
const OUT = path.join(RACINE, 'flyers');
const SRC = path.join(OUT, 'sources');
const b64 = (f, type) => `data:${type};base64,` + fs.readFileSync(f).toString('base64');
const police = b64(path.join(RACINE, 'src/assets/fonts/jakarta-var.woff2'), 'font/woff2');
const modifier = b64(path.join(SRC, 'modifier.jpg'), 'image/jpeg');
const qr = fs.readFileSync(path.join(SRC, 'qr-site.svg'), 'utf8').replace('<svg ', '<svg class="qr-svg" ');

const prix = cfg.creation.prix; // 400 € : le Site Starter, le seul prix du dépliant
const pagesG = cfg.creation.pagesStarter; // 5 pages pour Google comprises
const moisOff = cfg.creation.moisOfferts; // 6 mois d'hébergement offerts
const site = 'les-minis-monstres.fr';
const mail = 'contact@les-minis-monstres.fr';
const W = 154, H = 216; // A5 + 3 mm de fond perdu de chaque côté

const coche = '<svg class="ck" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor"/><path d="M5.6 10.4l2.9 2.9 5.9-6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const liste = (items) => `<ul class="ck-l">${items.map((t) => `<li>${coche}<span>${t}</span></li>`).join('')}</ul>`;
const m = (n, h) => petit(n, { humeur: h || 'ravi' });

const css = `
@font-face { font-family: Jakarta; src: url(${police}) format("woff2"); font-weight: 200 800; }
@page { size: ${W}mm ${H}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Jakarta, Arial, sans-serif; color: #1D1A2B; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden; background: #F6F1E8; page-break-after: always; }
.page:last-child { page-break-after: auto; }
/* zone sûre : 3 mm de fond perdu + 6 mm de marge = 9 mm du bord du fichier */
.z { position: absolute; left: 9mm; right: 9mm; }
.noir { position: absolute; left: 0; right: 0; bottom: 0; background: #1D1A2B; }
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
.p1 .prix { top: 75mm; display: flex; align-items: baseline; gap: 3mm; }
.p1 .prix b { font-size: 70pt; line-height: .9; font-weight: 800; letter-spacing: -.045em; }
.p1 .prix b small { font-size: .55em; letter-spacing: -.02em; margin-left: 1mm; }
.p1 .prix span { font-size: 17pt; font-weight: 800; letter-spacing: -.02em; color: #1D1A2B; background: #F2B83A; padding: .6mm 2.6mm 1mm; border-radius: 1.6mm; transform: rotate(-2.5deg); display: inline-block; }
.p1 .sous { top: 105mm; margin: 0; font-size: 10.5pt; line-height: 1.42; font-weight: 500; color: #3B3750; width: 124mm; }
.p1 .sous b { font-weight: 800; color: #1D1A2B; }
.p1 .noir { top: 178mm; }
.p1 .atouts { top: 129mm; display: flex; flex-wrap: wrap; gap: 2mm; }
.p1 .atouts span { font-size: 8.6pt; font-weight: 700; padding: 1.3mm 3mm; border-radius: 99mm; background: #fff; border: .3mm solid #DDD5C6; white-space: nowrap; }
.p1 .bande { position: absolute; left: 9mm; right: 9mm; top: 155.5mm; display: flex; justify-content: space-between; align-items: flex-end; }
.p1 .bande svg { width: 25mm; height: 25mm; display: block; }
.p1 .bas { bottom: 10mm; color: #fff; display: flex; justify-content: space-between; align-items: flex-end; gap: 4mm; }
.p1 .bas p { margin: 0; font-size: 9pt; line-height: 1.4; color: #D9D5E8; font-weight: 500; max-width: 70mm; }
.p1 .bas p b { color: #fff; font-weight: 800; }
.p1 .bas .url { font-size: 11.5pt; font-weight: 800; white-space: nowrap; }

/* PAGE 2 : ce qu'un site change */
.p2 .eti { top: 12mm; }
.p2 h2 { top: 17mm; }
.p2 .lead { top: 33mm; margin: 0; font-size: 10pt; line-height: 1.45; font-weight: 500; color: #3B3750; }
.p2 ol { top: 47mm; margin: 0; padding: 0; list-style: none; }
.p2 li { display: grid; grid-template-columns: 10mm 1fr; padding: 2.3mm 0; border-top: .25mm solid #DDD5C6; }
.p2 li:first-child { border-top: 0; padding-top: 0; }
.p2 li .n { font-size: 9pt; font-weight: 800; color: #5B3FC4; padding-top: .5mm; font-variant-numeric: tabular-nums; }
.p2 li b { display: block; font-size: 11.5pt; font-weight: 800; letter-spacing: -.015em; line-height: 1.2; }
.p2 li span.t { display: block; font-size: 9.2pt; line-height: 1.38; font-weight: 500; color: #4A4660; margin-top: .6mm; }
.p2 .jeu { bottom: 13mm; margin: 0; padding: 3.6mm 32mm 3.6mm 5mm; background: #FFF1C9; border: .35mm solid #F2B83A; border-radius: 3mm; }
.p2 .jeu .eti { position: static; color: #9A6A00; }
.p2 .jeu h3 { margin: .8mm 0 1.2mm; font-size: 14pt; line-height: 1.1; font-weight: 800; letter-spacing: -.02em; color: #1D1A2B; }
.p2 .jeu p.t { margin: 0; font-size: 9.2pt; line-height: 1.4; font-weight: 500; color: #3B3750; }
.p2 .jeu p.d { margin: 1.8mm 0 0; font-size: 9pt; line-height: 1.35; font-weight: 800; color: #1D1A2B; }
.p2 .jeu svg.rm { position: absolute; right: 3.5mm; bottom: 3.5mm; width: 25mm; height: 25mm; }
.p1 .atouts span.jeu { background: #F2B83A; border-color: #F2B83A; }

/* PAGE 3 : tout est compris */
.p3 .eti { top: 12mm; }
.p3 h2 { top: 17mm; }
.p3 .ecran { top: 30mm; margin: 0; border-radius: 2.4mm; overflow: hidden; box-shadow: 0 2mm 5mm rgba(29,26,43,.18); border: .3mm solid #DDD5C6; background: #fff; }
.p3 .ecran img { display: block; width: 100%; }
.p3 .legende { top: 115.5mm; margin: 0; font-size: 7.6pt; line-height: 1.35; color: #6A6580; font-weight: 500; }
.p3 .blocs { top: 124mm; display: grid; grid-template-columns: 1fr 1fr; gap: 0 6mm; }
.p3 .blocs h3 { margin: 0 0 2mm; font-size: 10.5pt; font-weight: 800; letter-spacing: -.01em; padding-top: 1.6mm; border-top: .6mm solid #1D1A2B; }
.p3 .ck-l li { font-size: 8.6pt; margin-bottom: 1.2mm; }
.p3 .plein { grid-column: 1 / -1; }
.p3 .plein .ck-l { columns: 2; column-gap: 6mm; }
.p3 .plein .ck-l li { break-inside: avoid; }

/* PAGE 4 : la boutique et rejoignez-nous */
.p4 .boutique { top: 12mm; background: #fff; border: .3mm solid #DDD5C6; border-radius: 3.5mm; padding: 6mm 6mm 4.5mm; }
.p4 .boutique h2 { font-size: 19pt; }
.p4 .boutique p { margin: 2mm 0 4mm; font-size: 10pt; line-height: 1.42; font-weight: 500; color: #3B3750; }
.p4 .boutique .ck-l { columns: 2; column-gap: 5mm; }
.p4 .boutique .ck-l li { break-inside: avoid; font-size: 8.8pt; }
.p4 .boutique .ck { color: #5B3FC4; }
.p4 .boutique p.eti { margin: 0 0 1.5mm; color: #5B3FC4; }
.p4 .boutique .bm { position: absolute; right: 4mm; top: -6mm; width: 20mm; height: 20mm; }
.p4 .etapes-t { top: 86mm; }
.p4 .etapes { top: 92mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; }
.p4 .etapes div { border-top: .6mm solid #1D1A2B; padding-top: 2mm; font-size: 9pt; line-height: 1.36; font-weight: 600; color: #3B3750; }
.p4 .etapes div i { display: block; font-style: normal; font-size: 15pt; font-weight: 800; color: #5B3FC4; line-height: 1; margin-bottom: 1.4mm; }
.p4 .noir { top: 128mm; }
.p4 .rej { top: 138mm; color: #fff; }
.p4 .rej h2 { font-size: 24pt; color: #fff; }
.p4 .rej h2 em { font-style: normal; color: #F2B83A; }
.p4 .cta { top: 154mm; display: flex; gap: 5mm; align-items: center; color: #fff; }
.p4 .qr { width: 25mm; height: 25mm; background: #fff; border-radius: 2mm; padding: 2mm; flex: none; }
.p4 .qr-svg { display: block; width: 100%; height: 100%; }
.p4 .cta .va { font-size: 7pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #A9A3C4; margin-bottom: 1mm; }
.p4 .cta .url { font-size: 14pt; font-weight: 800; letter-spacing: -.01em; white-space: nowrap; }
.p4 .cta .mail { margin-top: 1.6mm; font-size: 9.5pt; font-weight: 700; }
.p4 .cta p { margin: 1.2mm 0 0; font-size: 8.6pt; line-height: 1.35; color: #D9D5E8; font-weight: 500; }
.p4 .legal { bottom: 7mm; margin: 0; font-size: 6.4pt; line-height: 1.4; color: #9E98B8; font-weight: 500; }
`;

const marque = `<div class="z marque"><div class="nom">${logoMark({ id: 'lgd' })}<span>Les Minis Monstres</span></div><div class="quoi">Sites internet</div></div>`;

const p1 = `<section class="page p1">
  ${marque}
  <p class="z eti pour">Artisans, commerçants, indépendants, associations</p>
  <h1 class="z"><span class="envie">Envie d’être vu&nbsp;?</span><span class="site">Votre site internet professionnel</span></h1>
  <div class="z prix"><b>${prix}<small>€</small></b><span>seulement</span></div>
  <p class="z sous">Créé pour vous par notre équipe, <b>avec vos photos et à vos couleurs</b>. Ensuite, vous le modifiez vous-même, <b>à l’infini</b>, depuis votre espace client.</p>
  <div class="z atouts"><span>${pagesG} pages Google comprises</span><span>Modifiable à l’infini</span><span>${moisOff} mois d’hébergement offerts</span><span>Boutique possible</span><span class="jeu">Un site à gagner, deux fois par an</span></div>
  <div class="bande">${m('mochi')}${m('chaton')}${m('dino')}${m('gelee')}${m('fantome')}</div>
  <div class="noir"></div>
  <div class="z bas"><p><b>Une petite équipe des Ardennes</b>, à votre service pour vous rendre visible sur internet.</p><div class="url">${site}</div></div>
</section>`;

// Le jeu des Rubans : deux tirages par an, le 1er juin et le 1er décembre à 18 h (heure de Paris), includes/concours.php
const tirage = (() => { const n = new Date(), min = n.getTime() + 7 * 864e5; for (let y = n.getFullYear(); ; y++) for (const [m, nom] of [[5, 'juin'], [11, 'décembre']]) if (Date.UTC(y, m, 1, 16) >= min) return `1er ${nom} ${y}`; })();
const gains = [
  ['On vous trouve sur Google', `Votre métier, votre ville, vos services : ${pagesG} pages écrites pour qu’on tombe sur vous sont comprises.`],
  ['Ouvert même quand vous êtes fermé', 'Horaires, adresse, photos, services : tout est là, jour et nuit, sur le téléphone de vos clients.'],
  ['On vous fait confiance', 'Un site soigné, à vos couleurs, montre que vous êtes sérieux avant même le premier appel.'],
  ['On vous contacte en un geste', 'Appeler, écrire, trouver la route : un bouton suffit, depuis le téléphone.'],
  ['Vous pouvez vendre en ligne', 'Une boutique, avec paiement sécurisé, livraison ou retrait.'],
  ['Il est à vous', 'Votre site vous appartient. Vous pouvez même le télécharger quand vous voulez.'],
];
const p2 = `<section class="page p2">
  <p class="z eti">Pourquoi un site&nbsp;?</p>
  <h2 class="z">Ce qu’un site change pour vous</h2>
  <p class="z lead">Avant de pousser une porte ou de passer un appel, on cherche presque toujours sur son téléphone. Un site, c’est votre vitrine ouverte en permanence.</p>
  <ol class="z">${gains.map(([t, d], i) => `<li><span class="n">0${i + 1}</span><span><b>${t}</b><span class="t">${d}</span></span></li>`).join('')}</ol>
  <div class="z jeu">${petit('ruban', { cls: 'rm', humeur: 'ravi' })}
    <p class="eti">Le jeu des Rubans</p>
    <h3>Un site internet à gagner&nbsp;!</h3>
    <p class="t">Dix Rubans, de petits monstres cadeaux, se cachent sur notre site. Créez votre espace client (c’est gratuit), trouvez-les tous et participez au tirage au sort.</p>
    <p class="d">Deux tirages par an, le 1er juin et le 1er décembre. Prochain tirage le ${tirage}. Règlement sur le site.</p>
  </div>
  <div class="num" style="left:9mm">2</div>
</section>`;

const p3 = `<section class="page p3">
  <p class="z eti">Tout est compris</p>
  <h2 class="z">Vous gardez la main</h2>
  <figure class="z ecran"><img src="${modifier}" alt="Le mode modification de l’espace client, sur un site d’exemple"></figure>
  <p class="z legende">Votre espace client, en mode modification (site d’exemple) : vous touchez un texte ou une photo, vous la changez, c’est en ligne tout de suite.</p>
  <div class="z blocs">
    <div><h3>Votre site</h3>${liste(['Créé par notre équipe, pour vous', 'Vos informations, vos photos, vos couleurs', 'Parfait sur téléphone et ordinateur', `<b>${pagesG} pages pour Google</b> comprises`, 'Formulaire de contact', 'Mise en ligne complète'])}</div>
    <div><h3>Votre espace client</h3>${liste(['<b>Modifiez votre site à l’infini</b>, vous-même', 'Une modification à faire faire ? Demandez-la à l’équipe, c’est compris', 'Tout depuis votre téléphone', 'Des mini-tutos pour tout comprendre'])}</div>
    <div class="plein"><h3>Et on s’occupe de tout</h3>${liste(['<b>Hébergement</b> : votre site en ligne 24&nbsp;h/24', 'Nom de domaine : l’adresse de votre site, à votre nom', 'Sauvegardes automatiques', 'Sécurité : le petit cadenas', 'Maintenance technique', `<b>${moisOff} mois d’hébergement offerts</b>`, 'Une vraie équipe qui vous répond', 'Votre site vous appartient'])}</div>
  </div>
  <div class="num" style="right:9mm">3</div>
</section>`;

const p4 = `<section class="page p4">
  <div class="z boutique">${petit('etoile', { cls: 'bm', humeur: 'ravi' })}
    <p class="eti">Envie d’une boutique&nbsp;?</p>
    <h2>Vendez aussi en ligne</h2>
    <p>Votre site peut avoir sa boutique, et vous la gérez vous-même, même depuis votre téléphone.</p>
    ${liste(['Produits et services en nombre illimité', 'Carte bancaire, Apple Pay, Google Pay', 'PayPal, virement, chèque, au choix', 'Livraison ou retrait, réglés par vous', 'Codes promo et soldes', 'E-mails de commande automatiques'])}
  </div>
  <p class="z eti etapes-t">Comment ça se passe</p>
  <div class="z etapes">
    <div><i>1</i>Vous commandez sur le site et répondez à quelques questions.</div>
    <div><i>2</i>Notre équipe crée votre site avec vos informations et vos photos.</div>
    <div><i>3</i>Il est en ligne, et vous le gérez depuis votre espace client.</div>
  </div>
  <div class="noir"></div>
  <div class="z rej"><h2>Envie d’être vu&nbsp;? <em>Rejoignez-nous.</em></h2></div>
  <div class="z cta"><div class="qr">${qr}</div><div><div class="va">Scannez ou tapez</div><div class="url">${site}</div><p>Votre site en quelques questions, et toutes les réponses aux vôtres.</p><div class="mail">${mail}</div></div></div>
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
