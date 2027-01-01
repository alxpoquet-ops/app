// Le dragon à collectionner : « Cartoon Dragon » de Grab3D (CC0), grosse tête et petit corps. L'appli change la couleur des écailles.
// node dragon.mjs cartoon-dragon.glb dossier   (à lancer là où @gltf-transform, sharp, meshoptimizer et draco3dgltf sont installés)
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup, weld, flatten, join, clearNodeTransform, simplify, quantize } from '@gltf-transform/functions'; import sharp from 'sharp'; import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs'; import draco3d from 'draco3dgltf';
const [, , src, dst] = process.argv; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doux = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TETE = 1.5, CORPS = .74;
const doc = await io.read(src); doc.getRoot().listExtensionsUsed().filter((e) => /draco/i.test(e.extensionName)).forEach((e) => e.dispose());
await doc.transform(flatten(), dedup(), join()); doc.getRoot().listNodes().forEach((n) => n.getMesh() && clearNodeTransform(n));
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: .045, error: .03 }));
const pr = doc.getRoot().listMeshes()[0].listPrimitives()[0], p = pr.getAttribute('POSITION').clone(); pr.setAttribute('POSITION', p);
const q = [0, 0, 0], cou = [0, 0, 0]; let nb = 0;
for (let i = 0; i < p.getCount(); i++) { p.getElement(i, q); if (q[1] > .47 && q[1] < .53 && Math.abs(q[0]) < .12) { cou[0] += q[0]; cou[1] += q[1]; cou[2] += q[2]; nb++; } }
cou.forEach((_, k) => { cou[k] /= nb; });
for (let i = 0; i < p.getCount(); i++) {
  p.getElement(i, q); const w = doux(q[1], .485, .6);
  const corps = [q[0] * 1.06, q[1] * CORPS, q[2] * 1.06], tete = q.map((v, k) => (v - cou[k]) * TETE + cou[k]); tete[1] += .5 * CORPS - .5 - .015;
  p.setElement(i, corps.map((v, k) => v + (tete[k] - v) * w));
}
const m = pr.getMaterial(); m.setMetallicRoughnessTexture(null).setNormalTexture(null).setOcclusionTexture(null).setRoughnessFactor(.62).setMetallicFactor(0);
const t = m.getBaseColorTexture(); const { data, info } = await sharp(t.getImage()).resize(512, 512).removeAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 3) {
  const r = data[i] / 255, v = data[i + 1] / 255, b = data[i + 2] / 255, l = .299 * r + .587 * v + .114 * b;
  [r, v, b].forEach((c, k) => { data[i + k] = Math.round(Math.min(1, Math.max(0, l + (c - l) * 1.12)) * 255); });
}
t.setImage(await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality: 82 }).toBuffer()).setMimeType('image/webp');
doc.createExtension(EXTTextureWebP).setRequired(true);
await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }), prune());
await io.write(`${dst}/dragon.glb`, doc); console.log(Math.round(fs.statSync(`${dst}/dragon.glb`).size / 1024) + 'K', pr.getIndices().getCount() / 3, nb);
