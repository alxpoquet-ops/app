// Fabrique le logo et les icônes à partir des vrais modèles 3D : src/app/marque/ et public/*.png
// node outils/trois/marque.mjs   (il faut Playwright et Chromium), et le réseau pour le modèle du dragon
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
// Les deux dragons : « Cartoon Dragon » de Grab3D (CC0), une plus grosse tête, un cou plus court, et le second repeint en rose.
const modele = Buffer.from(await (await fetch('https://grab3d.com/dl/cartoon-dragon/cartoon-dragon-light.glb')).arrayBuffer());
await p.route('**/dragon.glb', (r) => r.fulfill({ body: modele, contentType: 'model/gltf-binary' }));
await p.evaluate(async () => {
  const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const source = (await new GLTFLoader().loadAsync('/dragon.glb')).scene.getObjectByProperty('isMesh', true); source.updateWorldMatrix(true, false);
  const g = source.geometry; const q = new T.Vector3(); const n = g.getAttribute('position'); const place = new Float32Array(n.count * 3);
  const cou = new T.Vector3(); let nb = 0; for (let i = 0; i < n.count; i++) { q.fromBufferAttribute(n, i).applyMatrix4(source.matrixWorld); if (q.y > .47 && q.y < .53 && Math.abs(q.x) < .12) { cou.add(q); nb++; } } cou.divideScalar(nb);
  const TETE = 1.5, CORPS = .74, corps = new T.Vector3(), tete = new T.Vector3();
  for (let i = 0; i < n.count; i++) {
    q.fromBufferAttribute(n, i).applyMatrix4(source.matrixWorld); const w = T.MathUtils.smoothstep(q.y, .485, .6);
    corps.set(q.x * 1.06, q.y * CORPS, q.z * 1.06); tete.copy(q).sub(cou).multiplyScalar(TETE).add(cou); tete.y += .5 * CORPS - .5 - .015;
    corps.lerp(tete, w).toArray(place, i * 3);
  }
  const forme = g.clone(); forme.setAttribute('position', new T.BufferAttribute(place, 3));
  const nm = new T.Matrix3().getNormalMatrix(source.matrixWorld); const no = forme.getAttribute('normal'); for (let i = 0; i < no.count; i++) { q.fromBufferAttribute(no, i).applyMatrix3(nm).normalize(); no.setXYZ(i, q.x, q.y, q.z); }
  const NOEUD = [.2, .73, .2], TOURNE = [1.05, .15, -.5];
  window.dragon = async (rose) => {
    const m = source.material.clone(); m.roughness = .62; m.roughnessMap = null; m.metalness = 0; m.metalnessMap = null;
    m.onBeforeCompile = (x) => { x.fragmentShader = x.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 v = pow(max(diffuseColor.rgb, vec3(0.)), vec3(1./2.2)); float l = dot(v, vec3(.299,.587,.114)); float w = smoothstep(.0, .11, max(v.b, v.g) - v.r);
        ${rose ? 'v = mix(v, clamp(vec3(1.0, .56, .70) * (.34 + l * 1.05), 0., 1.), w * smoothstep(.16, .34, l));' : 'v = mix(vec3(l), v, 1.12);'} diffuseColor.rgb = pow(clamp(v, 0., 1.), vec3(2.2)); }`); };
    m.customProgramCacheKey = () => (rose ? 'rose' : 'bleu');
    const o = new T.Group(); const c = new T.Mesh(forme, m); c.castShadow = c.receiveShadow = true; o.add(c);
    if (rose) { const n = await etaler({ f: 'hair-bow', vire: 250 }); const b = new T.Box3().setFromObject(n), t = b.getSize(new T.Vector3()); const e = .3 / t.x; const pose = new T.Group(); n.position.copy(b.getCenter(new T.Vector3())).negate(); pose.add(n); pose.scale.setScalar(e); pose.position.set(...NOEUD); pose.rotation.set(...TOURNE); o.add(pose); }
    return o;
  };
});
const dragon = (rose, tourne, l, h) => p.evaluate(async ([rose, tourne, l, h]) => {
  const g = await dragon(rose); g.rotation.y = tourne; s.scene.add(g); g.updateMatrixWorld(true); const b = new T.Box3().setFromObject(g, true); const c = b.getCenter(new T.Vector3()), r = b.getSize(new T.Vector3());
  const haut = Math.max(r.y, r.x * h / l) * 1.12; const dist = haut / 2 / Math.tan(Math.PI / 18) + r.z / 2;
  s.rendu.setSize(l * 2, h * 2); s.camera.fov = 20; s.camera.aspect = l / h; s.camera.near = dist * .1; s.camera.far = dist * 5; s.camera.position.set(c.x, c.y + dist * .06, c.z + dist); s.camera.lookAt(c); s.camera.updateProjectionMatrix(); s.cle.shadow.normalBias = .012; s.rendu.render(s.scene, s.camera); g.removeFromParent();
  const t = document.createElement('canvas'); t.width = l; t.height = h; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s.rendu.domElement, 0, 0, l, h); return t.toDataURL('image/webp', .92);
}, [rose, tourne, l, h]);
const bleu = await dragon(false, .3, 520, 520), rose = await dragon(true, -.42, 520, 520), coeur = await objet({ f: 'cute-love-heart' }, [0, 0, 0], 160, 160);
garder('dragon-bleu.webp', bleu); garder('dragon-rose.webp', rose); garder('coeur.webp', coeur);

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
const faire = async (nom, t, fond, part, rayon, filtre = '', seul = false) => {
  await p.setViewportSize({ width: t, height: t });
  await p.setContent(`<style>body{margin:0;background:transparent}.f{position:relative;overflow:hidden;width:${t}px;height:${t}px;background:${fond};border-radius:${rayon}%}
    .d{position:absolute;inset:${(100 - part) / 2}%;${filtre}}img{position:absolute}.g{width:100%;left:-32%;bottom:-17%}.r{width:100%;right:-32%;bottom:-17%}.c{width:26%;left:37%;top:-3%}</style>
    <div class="f"><div class="d">${seul ? `<img style="width:112%;left:-6%;top:-6%" src="${bleu}">` : `<img class="r" src="${rose}"><img class="g" src="${bleu}"><img class="c" src="${coeur}">`}</div></div>`);
  await p.waitForTimeout(150); await p.screenshot({ path: `public/${nom}.png`, omitBackground: true });
};
const ciel = 'radial-gradient(circle at 50% 50%,#A9DDF8 0 62%,#7CC4F2 62.5%)';
await faire('icone-192', 192, ciel, 84, 22); await faire('icone-512', 512, ciel, 84, 22); await faire('icone-masque', 512, ciel, 53, 0);
await faire('badge', 96, 'transparent', 86, 0, 'filter:brightness(0) invert(1);', true);
await nav.close(); await v.close();
