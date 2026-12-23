// Fabrique le logo et les icônes à partir des vrais modèles 3D : src/app/marque/ et public/*.png
// node outils/trois/marque.mjs   (il faut Playwright et Chromium)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const D = 'src/app/marque'; mkdirSync(D, { recursive: true });
const v = await createServer({ server: { port: 5198 }, logLevel: 'error' }); await v.listen();
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await nav.newPage({ viewport: { width: 600, height: 600 } });
await p.goto('http://localhost:5198/apercu.html'); await p.waitForFunction('window.pret', undefined, { timeout: 30_000 });
const garder = (nom, url) => writeFileSync(`${D}/${nom}`, Buffer.from(url.split(',')[1], 'base64'));

await p.evaluate(() => { window.s = studio(document.querySelector('#c')); s.camera.fov = 20; s.sol.visible = false; });
/** Un objet seul, bien cadré, sur fond transparent. */
const objet = (piece, tourne, l, h, etire = 1) => p.evaluate(async ([piece, tourne, l, h, etire]) => {
  const g = new T.Group(); const o = await etaler(piece); o.scale.y *= etire; g.add(o); g.rotation.set(...tourne); s.scene.add(g); g.updateMatrixWorld(true);
  const boite = new T.Box3(), q = new T.Vector3();
  g.traverse((m) => { if (!m.isMesh) return; const a = m.geometry.getAttribute('position'); for (let i = 0; i < a.count; i++) boite.expandByPoint(q.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); });
  const c = boite.getCenter(new T.Vector3()), r = boite.getSize(new T.Vector3()); const haut = Math.max(r.y, r.x * h / l) * 1.09; const dist = haut / 2 / Math.tan(Math.PI / 18) + r.z / 2;
  s.rendu.setSize(l * 2, h * 2); s.camera.aspect = l / h; s.camera.near = dist * .1; s.camera.far = dist * 5; s.camera.position.set(c.x, c.y, c.z + dist); s.camera.lookAt(c); s.camera.updateProjectionMatrix();
  s.cle.shadow.normalBias = .02 * haut; s.rendu.render(s.scene, s.camera); g.removeFromParent();
  const t = document.createElement('canvas'); t.width = l; t.height = h; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s.rendu.domElement, 0, 0, l, h); return t.toDataURL('image/webp', .92);
}, [piece, tourne, l, h, etire]);
const calecon = await objet({ f: 'bottom_shorts', c: { primary: '#F2604F', secondary: '#FFFFFF', accent: '#FFFFFF' }, motif: 'coeurs', couleur2: '#FFFFFF' }, [-.2, .16, 0], 480, 430, 1.55);
const balai = await objet({ f: 'broom' }, [.1, .5, 0], 200, 640);
garder('calecon.webp', calecon); garder('balai.webp', balai);

// Les tenues qui défilent à l'ouverture. L'ordre des noms de fichier est l'ordre du défilé.
const TENUES = [
  ['LOOK_DEPART', { couleurDessous: 2 }, ['veste-a-paillettes', 'pantalon-dore', 'haut-de-forme-d-or', 'baskets-dorees']],
  ['LOOK_ELLE', {}, ['pull-bonbon', 'jupe-sucette', 'noeud-bonbon', 'baskets-fraise', 'ours-en-peluche']],
  ['LOOK_DEPART', { coiffure: 1 }, ['tablier-d-or', 'jogging-du-dimanche', 'bonnet-a-pois', 'bottes-en-caoutchouc']],
  ['LOOK_ELLE', { coiffure: 6 }, ['mariniere', 'pantalon-tache-de-peinture', 'beret', 'baskets-bleues']],
  ['LOOK_DEPART', { barbe: 2 }, ['manteau-de-pirate', 'pantalon-bouffant', 'tricorne', 'bottes-de-pirate']],
  ['LOOK_ELLE', {}, ['tablier-de-boulanger', 'pantalon-de-cuisine', 'toque-de-chef', 'sabots-de-cuisine']],
  ['LOOK_DEPART', {}, ['veste-de-pompier', 'jean', 'casque-de-pompier', 'bottes-rouges']],
  ['LOOK_ELLE', {}, ['robe-de-sorcier', 'chapeau-etoile', 'babouches']],
];
for (const [i, [look, plus, ids]] of TENUES.entries()) garder(`tenue-${i + 1}.webp`, await p.evaluate(async ([look, plus, ids]) => {
  const L = 430, H = 520; const CASES = { haut: 'top', bas: 'bottom', chaussures: 'shoes', tete: 'hat', compagnon: 'pet' }; const t = {};
  for (const id of ids) { const h = G.habitDe(id); if (!h) throw new Error(id); t[CASES[h.place]] = h.piece; }
  const b = await Bonhomme.creer(allureDe({ ...G[look], ...plus }), t); s.scene.add(b.groupe);
  s.rendu.setSize(L * 2, H * 2); s.camera.fov = 20; s.camera.aspect = L / H; s.camera.near = .1; s.camera.far = 30; s.camera.position.set(0, .82, 4.6); s.camera.lookAt(0, .745, 0); s.camera.updateProjectionMatrix(); s.cle.shadow.normalBias = .012;
  for (let k = 0; k < 40; k++) b.avancer(.03);
  s.rendu.render(s.scene, s.camera); const c = document.createElement('canvas'); c.width = L; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s.rendu.domElement, 0, 0, L, H);
  b.groupe.removeFromParent(); return c.toDataURL('image/webp', .9);
}, [look, plus, ids]));

// Icônes
const faire = async (nom, t, fond, part, rayon, filtre = '') => {
  await p.setViewportSize({ width: t, height: t });
  await p.setContent(`<style>body{margin:0;background:transparent}.f{position:relative;overflow:hidden;width:${t}px;height:${t}px;background:${fond};border-radius:${rayon}%}
    .d{position:absolute;inset:${(100 - part) / 2}%;${filtre}}img{position:absolute}.b{height:128%;left:50%;top:48%;transform:translate(-50%,-50%) rotate(-142deg)}.c{width:96%;left:2%;top:54%;transform:translateY(-50%) rotate(-7deg)}</style>
    <div class="f"><div class="d"><img class="b" src="${balai}"><img class="c" src="${calecon}"></div></div>`);
  await p.waitForTimeout(150); await p.screenshot({ path: `public/${nom}.png`, omitBackground: true });
};
const ciel = 'radial-gradient(circle at 50% 50%,#A9DDF8 0 62%,#7CC4F2 62.5%)';
await faire('icone-192', 192, ciel, 82, 22); await faire('icone-512', 512, ciel, 82, 22); await faire('icone-masque', 512, ciel, 62, 0);
await faire('badge', 96, 'transparent', 86, 0, 'filter:brightness(0) invert(1);');
await nav.close(); await v.close();
