#!/usr/bin/env node
// La vidéo d'une maquette de métier, pour les mails de prospection (Alex, 28 novembre 2026 : « un mail ne part jamais sans
// vidéo : on fait la vidéo, puis ensuite on envoie »). Deux fichiers :
//  - <nom>.gif : l'image animée montrée dans le mail (460 px de large, moins de 1 Mo environ) ;
//  - <nom>.mp4 : la vidéo ouverte au clic, environ 10 secondes, défilement doux de toute la page d'accueil.
// Sert à scripts/maquettes-video.js (les maquettes du dépôt) et au Monteur (les maquettes faites par le Facteur, qu'il
// télécharge depuis le site : GET /aled08/v1/atelier/maquettes?sans_video=1).
// Usage : node maquette-video.js <page.html> <dossier de sortie> <nom>
// Il faut Playwright (Chromium) et ffmpeg. La page doit être prête : nom « Votre entreprise », ville « votre ville »,
// photos en adresses complètes.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

async function filmer(nav, fichier, sortie, nom) {
  fs.mkdirSync(sortie, { recursive: true });
  const url = 'file://' + path.resolve(fichier);
  // 1. l'image animée : 6 images sur l'accueil, 38 pas jusqu'aux quatre cinquièmes de la page, 5 images à l'arrivée
  const dir = fs.mkdtempSync(path.join(sortie, '.images-'));
  const p = await nav.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await p.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(2200);
  const H = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  let n = 0;
  const photo = async () => { await p.screenshot({ path: path.join(dir, String(n++).padStart(4, '0') + '.png') }); };
  for (let i = 0; i < 6; i++) { await photo(); await p.waitForTimeout(120); }
  const pas = 38, jusqua = 0.8;
  for (let i = 1; i <= pas; i++) { await p.evaluate(y => scrollTo(0, y), Math.round(H * jusqua * i / pas)); await p.waitForTimeout(60); await photo(); }
  for (let i = 0; i < 5; i++) { await photo(); await p.waitForTimeout(120); }
  await p.close();
  const gif = path.join(sortie, nom + '.gif');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '8', '-i', path.join(dir, '%04d.png'), '-vf',
    'scale=460:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', '-loop', '0', gif]);
  // 2. la vidéo : le défilement est piloté pas à pas d'ici (l'animation de la page n'est pas filmée de façon fiable),
  // en 8 s avec départ et arrivée en douceur, puis ramené à environ 10 secondes au montage
  const vdir = fs.mkdtempSync(path.join(sortie, '.film-'));
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: vdir, size: { width: 1280, height: 800 } } });
  const v = await ctx.newPage();
  await v.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await v.waitForTimeout(2100);
  const Hv = await v.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const doux = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const etapes = 200, t0 = Date.now(), duree = 8000;
  for (let i = 1; i <= etapes; i++) {
    await v.evaluate(y => window.scrollTo(0, y), Math.round(Hv * doux(i / etapes)));
    const reste = t0 + duree * i / etapes - Date.now();
    if (reste > 0) await v.waitForTimeout(reste);
  }
  await v.waitForTimeout(700);
  const brut = await v.video().path();
  await ctx.close();
  const duree0 = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', brut]).toString()) - 1.2;
  const vitesse = Math.max(0.2, Math.min(1, 10.5 / duree0));
  const mp4 = path.join(sortie, nom + '.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '1.2', '-i', brut, '-vf', 'setpts=' + vitesse.toFixed(4) + '*PTS,fps=30,scale=960:-2:flags=lanczos', '-c:v', 'libx264', '-crf', '24', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4]);
  fs.rmSync(vdir, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
  return { gif, mp4, gifKo: Math.round(fs.statSync(gif).size / 1024), mp4Ko: Math.round(fs.statSync(mp4).size / 1024) };
}

/* La page prête à filmer : nom et ville d'exemple, sans le bandeau « maquette » */
function preparer(html, photo) {
  let h = String(html).replace(/\{\{ENTREPRISE\}\}/g, 'Votre entreprise').replace(/\{\{VILLE\}\}/g, 'votre ville').replace(/\{\{INITIALE\}\}/g, 'V');
  h = h.replace(/<p class="bandeau">[\s\S]*?<\/p>/, '');
  if (photo) h = h.replace(/\{\{PHOTO:([a-z0-9_-]+)\}\}/g, (m, r) => photo(r));
  return h;
}

module.exports = { filmer, preparer };

if (require.main === module) {
  const [fichier, sortie, nom] = process.argv.slice(2);
  if (!fichier || !sortie || !nom) { console.error('Usage : node maquette-video.js <page.html> <dossier de sortie> <nom>'); process.exit(2); }
  (async () => {
    const { chromium } = require('playwright');
    const tmp = path.join(path.dirname(path.resolve(fichier)), '.' + nom + '-pret.html');
    fs.writeFileSync(tmp, preparer(fs.readFileSync(fichier, 'utf8')));
    const nav = await chromium.launch();
    try {
      const r = await filmer(nav, tmp, sortie, nom);
      console.log(JSON.stringify(r));
    } finally { await nav.close(); fs.rmSync(tmp, { force: true }); }
  })().catch(e => { console.error(e.message || e); process.exit(1); });
}
