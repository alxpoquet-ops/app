// Photographie chaque habit pour la boutique : public/modeles/vignettes/<id>.webp
// node outils/trois/vignettes.mjs [id,id…]   (il faut Playwright et Chromium)
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const DOSSIER = 'public/modeles/vignettes', T = 176;
mkdirSync(DOSSIER, { recursive: true });
const v = await createServer({ server: { port: 5198 }, logLevel: 'error' }); await v.listen();
const nav = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const choix = process.argv[2]?.split(',');
const travail = async (part, parts) => {
  const p = await nav.newPage({ viewport: { width: T, height: T } });
  await p.goto('http://localhost:5198/apercu.html'); await p.waitForFunction('window.pret', undefined, { timeout: 30_000 });
  const ids = (choix ?? await p.evaluate(() => G.HABITS.map((h) => h.id))).filter((_, i) => i % parts === part);
  await p.evaluate((t) => {
    window.s = studio(document.querySelector('#c')); s.rendu.setSize(t * 2, t * 2); s.camera.fov = 20; s.camera.aspect = 1;
    s.scene.children.filter((o) => o.isMesh).forEach((o) => { o.visible = false; });
  }, T);
  for (const id of ids) {
    const url = await p.evaluate(async ([id, t]) => {
      const h = G.habitDe(id); const o = await etaler(h.piece); const g = new T.Group(); g.add(o);
      g.rotation.set(h.piece.f === 'rug' ? 0 : .12, h.place === 'dos' ? Math.PI - .45 : h.place === 'compagnon' ? .35 : /shoes/.test(h.piece.f) ? .7 : .42, 0);
      const b0 = new T.Box3().setFromObject(o); const d = b0.getSize(new T.Vector3());
      if (d.y < d.x * .35 && d.y < d.z * .8 && (h.place === 'mainD' || h.place === 'mainG' || /straw/.test(h.piece.f))) g.rotation.x = 1;                 // les objets couchés se montrent de dessus
      if (['lollipop', 'candy-cane', 'tennis-racket', 'witch-broom', 'rolling-pin', 'trumpet'].includes(h.piece.f)) g.rotation.set(1.2, .1, .75);
      const angle = { handL_shield: [.1, -1.1, 0], handL_book: [.3, -.9, 0], face_glasses: [.1, .3, 0], sunglasses: [.12, .35, 0], face_eyepatch: [.05, .5, 0], handR_sword: [0, 1.2, 0], handR_wrench: [0, 1.2, 0], handR_spyglass: [0, 1.1, 0], handR_raygun: [0, 1.3, 0], handR_wand: [0, .9, 0] }[h.piece.f];
      if (h.piece.f === 'hat_crown') { g.rotation.set(.42, .3, 0); o.scale.y *= 2.1; }   // aplatie dans le fichier, elle se redresse sur la tête
      if (angle) g.rotation.set(...angle);
      s.scene.add(g); g.updateMatrixWorld(true);
      // Cadre au plus juste, d'après les points projetés.
      const cadre = new T.Box3(); const v = new T.Vector3();
      g.traverse((m) => { if (!m.isMesh) return; const a = m.geometry.getAttribute('position'); for (let i = 0; i < a.count; i += 3) cadre.expandByPoint(v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); });
      const c = cadre.getCenter(new T.Vector3()), r = cadre.getSize(new T.Vector3()); const cote = Math.max(r.x, r.y, .05) * 1.12;
      const dist = cote / 2 / Math.tan(T.MathUtils.degToRad(10)) + r.z / 2;
      s.camera.near = dist * .1; s.camera.far = dist * 5; s.camera.position.set(c.x, c.y, c.z + dist); s.camera.lookAt(c); s.camera.updateProjectionMatrix();
      s.cle.shadow.normalBias = .02 * cote; s.rendu.render(s.scene, s.camera); g.removeFromParent();
      const petit = document.createElement('canvas'); petit.width = petit.height = t; const x = petit.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s.rendu.domElement, 0, 0, t, t);
      return petit.toDataURL('image/webp', .86);
    }, [id, T]);
    writeFileSync(`${DOSSIER}/${id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  }
  if (!choix && part === 0) { const tous = new Set(await p.evaluate(() => G.HABITS.map((h) => h.id))); for (const f of readdirSync(DOSSIER)) if (!tous.has(f.slice(0, -5))) rmSync(`${DOSSIER}/${f}`); }
};
await Promise.all([0, 1, 2, 3].map((i) => travail(i, 4)));
await nav.close(); await v.close();
