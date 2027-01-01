// Allège les objets entiers : node objets.mjs dossier source.glb…   (FORT=1 : modèles très lourds ; FIN=1 : personnages vus en grand, gardés presque intacts)
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, flatten, join, textureCompress, simplify, quantize, getBounds } from '@gltf-transform/functions'; import sharp from 'sharp'; import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs'; import draco3d from 'draco3dgltf';
const [, , dst, ...src] = process.argv; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() }); await MeshoptSimplifier.ready;
/** Étale les couleurs au-delà des bords de chaque morceau de texture : sans ça, réduite, elle laisse de fines craquelures. */
async function boucher(doc) {
  for (const t of doc.getRoot().listTextures()) {
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => { const m = p.getMaterial(); return m && [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture(), m.getOcclusionTexture()].includes(t); });
    if (!prims.length) continue;
    const { data, info } = await sharp(t.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true }); const L = info.width, H = info.height;
    let n = { l: L, h: H, c: new Float32Array(L * H * 3), p: new Float32Array(L * H) };
    for (const pr of prims) {
      const uv = pr.getAttribute('TEXCOORD_0'), ix = pr.getIndices(); if (!uv) continue; const q = [0, 0];
      for (let k = 0; k < (ix ? ix.getCount() : uv.getCount()); k += 3) {
        const P = [0, 1, 2].map((d) => { uv.getElement(ix ? ix.getScalar(k + d) : k + d, q); return [q[0] * L, q[1] * H]; });
        const [a, b, c] = P, aire = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (!aire) continue;
        const X = P.map((v) => v[0]), Y = P.map((v) => v[1]);
        for (let y = Math.floor(Math.min(...Y)); y <= Math.max(...Y); y++) for (let x = Math.floor(Math.min(...X)); x <= Math.max(...X); x++) {
          const px = x + .5, py = y + .5; const u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / aire, v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / aire;
          if (u >= 0 && v >= 0 && u + v <= 1) n.p[(((y % H) + H) % H) * L + (((x % L) + L) % L)] = 1;
        }
      }
    }
    // Le bord lui-même est déjà mélangé au fond : on le retire d'un pixel.
    const plein = n.p.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < L - 1; x++) { const i = y * L + x; if (plein[i] && !(plein[i - 1] && plein[i + 1] && plein[i - L] && plein[i + L])) n.p[i] = 0; }
    for (let i = 0; i < L * H; i++) for (let k = 0; k < 3; k++) n.c[i * 3 + k] = data[i * 3 + k] * n.p[i];
    const etages = [n];
    while (n.l > 1 && n.h > 1) {
      const m = { l: n.l >> 1, h: n.h >> 1 }; m.c = new Float32Array(m.l * m.h * 3); m.p = new Float32Array(m.l * m.h);
      for (let y = 0; y < m.h; y++) for (let x = 0; x < m.l; x++) for (const d of [0, 1, n.l, n.l + 1]) { const i = y * m.l + x, j = y * 2 * n.l + x * 2 + d; m.p[i] += n.p[j]; for (let k = 0; k < 3; k++) m.c[i * 3 + k] += n.c[j * 3 + k]; }
      for (let i = 0; i < m.p.length; i++) if (m.p[i] > 1) { for (let k = 0; k < 3; k++) m.c[i * 3 + k] /= m.p[i]; m.p[i] = 1; }
      etages.push(n = m);
    }
    for (let e = etages.length - 2; e >= 0; e--) { const a = etages[e], b = etages[e + 1]; for (let y = 0; y < a.h; y++) for (let x = 0; x < a.l; x++) { const i = y * a.l + x; if (a.p[i]) { for (let k = 0; k < 3; k++) a.c[i * 3 + k] /= a.p[i]; continue; } const j = Math.min(b.h - 1, y >> 1) * b.l + Math.min(b.l - 1, x >> 1); for (let k = 0; k < 3; k++) a.c[i * 3 + k] = b.c[j * 3 + k]; a.p[i] = 1; } }
    t.setImage(await sharp(Buffer.from(Uint8ClampedArray.from(etages[0].c)), { raw: { width: L, height: H, channels: 3 } }).png().toBuffer()).setMimeType('image/png');
  }
}
const grands = /sofa|rug|picture|lamp|monstera|washing|tiara/;
for (const f of src) {
  const nom = f.split('/').pop(); const doc = await io.read(f); const g = grands.test(nom);
  doc.getRoot().listExtensionsUsed().filter((e) => /draco/i.test(e.extensionName)).forEach((e) => e.dispose());
  await doc.transform(flatten(), dedup(), join(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: process.env.FORT ? .02 : process.env.FIN ? 1 : g ? .4 : .3, error: process.env.FORT ? .05 : process.env.FIN ? 0 : g ? .002 : .006 }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  await boucher(doc);
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: process.env.FIN && !process.env.FORT ? [1024, 1024] : g || process.env.FIN ? [512, 512] : [256, 256], quality: 80 }), prune());
  await io.write(`${dst}/${nom}`, doc);
  const b = getBounds(doc.getRoot().listScenes()[0]); let tris = 0, prims = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { tris += (p.getIndices()?.getCount() ?? 0) / 3; prims++; }
  console.log(nom.slice(0, -4), Math.round(fs.statSync(`${dst}/${nom}`).size / 1024) + 'K', tris + 't', prims + 'p', b.min.map((x) => x.toFixed(2)).join(','), b.max.map((x) => x.toFixed(2)).join(','));
}
