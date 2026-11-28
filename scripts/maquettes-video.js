#!/usr/bin/env node
// Les vidéos des maquettes de nouvelle génération du dépôt (maquettes/metiers/), pour les mails de prospection.
// Le travail est fait par src/wordpress/aled08-espace/maquette-video.js (le même outil que le Monteur utilise pour les
// maquettes faites par le Facteur). Un mail ne part jamais sans la vidéo de son métier (Alex, 28 novembre 2026).
// Usage : node scripts/maquettes-video.js [groupe…]   →   maquettes/video/<groupe>.gif et .mp4 (pas dans git)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { filmer, preparer } = require('../src/wordpress/aled08-espace/maquette-video.js');

const ROOT = path.join(__dirname, '..');
const MET = path.join(ROOT, 'maquettes/metiers');
const IMG = path.join(ROOT, 'maquettes/img');
const OUT = path.join(ROOT, 'maquettes/video');
fs.mkdirSync(OUT, { recursive: true });

const voulus = process.argv.slice(2);
const groupes = fs.readdirSync(MET).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(MET, f), 'utf8')))
  .filter(j => (j.generation || 1) >= 2 && (!voulus.length || voulus.includes(j.groupe)));

(async () => {
  const nav = await chromium.launch();
  for (const j of groupes) {
    const h = preparer(fs.readFileSync(path.join(MET, j.groupe + '.html'), 'utf8'), r => 'file://' + path.join(IMG, j.groupe + '-' + r + '.jpg'));
    const tmp = path.join(OUT, '.' + j.groupe + '.html');
    fs.writeFileSync(tmp, h);
    const r = await filmer(nav, tmp, OUT, j.groupe);
    fs.rmSync(tmp, { force: true });
    console.log(j.groupe, 'gif ' + r.gifKo + ' Ko', 'mp4 ' + r.mp4Ko + ' Ko');
  }
  await nav.close();
})();
