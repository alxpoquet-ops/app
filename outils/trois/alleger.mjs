import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, textureCompress, simplify } from '@gltf-transform/functions'; import sharp from 'sharp'; import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';
const src='/home/user/app/public/modeles', dst=process.argv[2]; const io=new NodeIO().registerExtensions(ALL_EXTENSIONS); await MeshoptSimplifier.ready;
for (const d of ['pieces','objets']) { fs.mkdirSync(`${dst}/${d}`,{recursive:true});
  for (const f of fs.readdirSync(`${src}/${d}`)) { const doc=await io.read(`${src}/${d}/${f}`);
    if (d==='pieces') { for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) if (/TEXCOORD|TANGENT|COLOR|JOINTS_1|WEIGHTS_1/.test(s)) p.setAttribute(s,null);
      if(!/skeleton|animations/.test(f)) await doc.transform(weld(), dedup(), prune({keepLeaves:true})); }
    else await doc.transform(weld(), simplify({simplifier:MeshoptSimplifier,ratio:.6,error:.0012}), textureCompress({encoder:sharp,targetFormat:'webp',resize:[512,512],quality:82}), dedup(), prune());
    await io.write(`${dst}/${d}/${f}`,doc); } }
