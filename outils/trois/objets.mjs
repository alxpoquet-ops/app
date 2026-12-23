// Allège les objets entiers : node objets.mjs source destination nom…
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, flatten, join, textureCompress, simplify, quantize, getBounds } from '@gltf-transform/functions'; import sharp from 'sharp'; import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs'; import draco3d from 'draco3dgltf';
const [, , dst, ...src] = process.argv; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() }); await MeshoptSimplifier.ready;
const grands = /sofa|rug|picture|lamp|monstera|washing|tiara/;
for (const f of src) {
  const nom = f.split('/').pop(); const doc = await io.read(f); const g = grands.test(nom);
  doc.getRoot().listExtensionsUsed().filter((e) => /draco/i.test(e.extensionName)).forEach((e) => e.dispose());
  await doc.transform(flatten(), dedup(), join(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: process.env.FORT ? .02 : g ? .4 : .3, error: process.env.FORT ? .05 : g ? .002 : .006 }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: g ? [512, 512] : [256, 256], quality: 80 }), prune());
  await io.write(`${dst}/${nom}`, doc);
  const b = getBounds(doc.getRoot().listScenes()[0]); let tris = 0, prims = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { tris += (p.getIndices()?.getCount() ?? 0) / 3; prims++; }
  console.log(nom.slice(0, -4), Math.round(fs.statSync(`${dst}/${nom}`).size / 1024) + 'K', tris + 't', prims + 'p', b.min.map((x) => x.toFixed(2)).join(','), b.max.map((x) => x.toFixed(2)).join(','));
}
