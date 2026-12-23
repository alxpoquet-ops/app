import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune, dedup, weld } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
// [sortie, villageois, préfixe, (matériau, os dominant) => garder]
const P = [
 ['top_apron','baker','top'],['top_coat','doctor','top'],['top_overalls','farmer','top'],['top_fireman','firefighter','top'],['top_cardigan','grandma','top'],['top_vest','shopkeeper','top'],['top_police','police-officer','top'],
 ['top_raincoat','fisherman','top',(m,b)=>m==='hat_primary'&&b!=='head'],['top_pinafore','toddler','top'],['top_strap','mail-carrier','top'],['top_hoodie','kid','top',(m,b)=>m==='body_secondary'&&/chest|Arm|hand/.test(b)],
 ['bottom_jeans','teen','bottom'],['bottom_bloomer','toddler','bottom'],['shoes_work','firefighter','shoes'],
 ['hat_fireman','firefighter','hat'],['hat_souwester','fisherman','hat',null,(b)=>b==='head'],['hat_postman','mail-carrier','hat'],['hat_beret','painter','hat'],['hat_police','police-officer','hat'],
 ['handL_icecream','baker','handL'],['handL_hammer','blacksmith','handL'],['handL_case','doctor','handL'],['handL_fishing','fisherman','handL'],['handL_bouquet','grandma','handL'],['handL_cane','grandpa','handL'],['handL_stick','hiker','handL'],
 ['handL_parcel','mail-carrier','handL'],['handL_basket','market-vendor','handL'],['handL_palette','painter','handL'],['handL_scroll','teacher','handL'],['handR_can','gardener','handR'],['handR_brush','painter','handR'],
 ['back_satchel','kid','back'],['back_pack','hiker','back']
];
for (const [nom, v, pre, plus, filtre] of P) {
  const d = await io.read(`../vil/${v}.glb`); const r = d.getRoot(); r.listAnimations().forEach(a=>a.dispose());
  const os = r.listSkins()[0].listJoints().map(j=>j.getName()); let tris=0;
  const ib=r.listSkins()[0].getInverseBindMatrices(); const k=0.3/-ib.getElement(os.indexOf('hips'),[])[13];
  if(!P[v]){P[v]=1;console.log(v,'échelle',k.toFixed(3),['head','hand.L','foot.L'].map(o=>ib.getElement(os.indexOf(o),[]).slice(12,15).map(x=>(x*k).toFixed(3)).join(' ')).join(' | '))}
  const ibn=ib.clone(); for(let q=0;q<os.length;q++){const e=ib.getElement(q,[]);e[12]*=k;e[13]*=k;e[14]*=k;ibn.setElement(q,e)} r.listSkins().forEach(s=>s.setInverseBindMatrices(ibn));
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) {
    const mat=p.getMaterial().getName(); const J=p.getAttribute('JOINTS_0'),W=p.getAttribute('WEIGHTS_0'),I=p.getIndices();
    const dom=(i)=>{const j=J.getElement(i,[]),w=W.getElement(i,[]);return os[j[w.indexOf(Math.max(...w))]]};
    const permis={top:/hips|spine|chest|neck|shoulder|Arm|hand|upperLeg/,hat:/head/,bottom:/hips|spine|Leg/,shoes:/foot|lowerLeg/,back:/chest|spine|hips|shoulder|neck/,handL:/hand|lowerArm/,handR:/hand|lowerArm/}[pre];const garde=[]; const base=mat.startsWith(pre+'_');
    for(let t=0;t<I.getCount();t+=3){const a=[0,1,2].map(k=>I.getScalar(t+k));const b=dom(a[0]);if(permis.test(b)&&((base&&(!filtre||filtre(b)))||(plus&&plus(mat,b))))garde.push(...a)}
    if(!garde.length){p.dispose();continue} tris+=garde.length/3;
    const pos=p.getAttribute('POSITION').clone(); for(let q=0;q<pos.getCount();q++)pos.setElement(q,pos.getElement(q,[]).map(x=>x*k)); p.setAttribute('POSITION',pos);
    p.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(garde)).setBuffer(r.listBuffers()[0]));
    const nm=d.createMaterial(base?mat.slice(pre.length+1):mat==='hat_primary'?'primary':'secondary'); const o=p.getMaterial(); nm.setBaseColorFactor(o.getBaseColorFactor()).setRoughnessFactor(o.getRoughnessFactor()).setMetallicFactor(o.getMetallicFactor()); p.setMaterial(nm);
  }
  await d.transform(prune({keepLeaves:true}), dedup()); await io.write(`../pieces/${nom}.glb`, d); if(!tris)console.log('VIDE',nom);
}
