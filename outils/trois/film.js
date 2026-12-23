// Chargé dans la page : prépare les plans, puis image(i) dessine l'image i.
window.monter=async(W,H,FPS)=>{
const s=studio(document.querySelector('#c'),'#BFE4F7');s.rendu.setPixelRatio(1);s.rendu.setSize(W,H);s.camera.aspect=W/H;
const P={charger:async(n,x,y,z,e=1,ry=0)=>{const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');const g=(await new GLTFLoader().loadAsync('/modeles/objets/'+n+'.glb')).scene;const o=new T.Group();o.add(g);o.position.set(x,y,z);o.rotation.y=ry;o.scale.setScalar(e);g.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true});return o}};
const H1={corps:'classic',tete:'head_sunny',coiffure:'hair_tousled',peau:'#F8CFB2',cheveux:'#6B4431',yeux:'#3B2A24',dessous:1,couleurDessous:'#5B9BFF'};
const F1={corps:'slim',tete:'head_dreamy',coiffure:'hair_long',peau:'#FFE3D0',cheveux:'#A8683F',yeux:'#3F6B3A',dessous:2,couleurDessous:'#F4A6C1'};
// salon
const salon=new T.Group();const mat=(c)=>new T.MeshStandardMaterial({color:c,roughness:.9});
const sol=new T.Mesh(new T.PlaneGeometry(6,7),mat('#E9B98A'));sol.rotation.x=-Math.PI/2;sol.receiveShadow=true;sol.position.y=-.002;const mur=new T.Mesh(new T.PlaneGeometry(6,3.4),mat('#BFE3EA'));mur.position.set(0,1.7,-1.25);mur.receiveShadow=true;const pl=new T.Mesh(new T.BoxGeometry(6,.12,.03),mat('#fff'));pl.position.set(0,.06,-1.23);salon.add(sol,mur,pl);
const boite=async(n)=>{const o=await P.charger(n,0,0,0);const b=new T.Box3().setFromObject(o);return b.getSize(new T.Vector3())};
const met=async(n,h,x,z,ry=0,y=0)=>{const t=await boite(n);const o=await P.charger(n,x,y,z,h/t.y,ry);salon.add(o);return o};
const rugT=await boite('rug');const rug=await P.charger('rug',0,.002,.05,2.5/Math.max(rugT.x,rugT.z),rugT.z>rugT.x?Math.PI/2:0);salon.add(rug);
await met('sofa',.78,0,-.85);await met('floor-lamp',1.55,-1.12,-.95);await met('monstera-plant',.95,1.18,-.85);await met('picture-frame',.5,0,-1.2,0,1.25);
const chat=await met('cute-kitten',.36,-.72,.62,.5),chien=await met('cute-puppy',.42,.74,.6,-.45);
const podium=new T.Mesh(new T.CylinderGeometry(.62,.68,.08,64),mat('#fff'));podium.position.y=-.046;podium.receiveShadow=true;
const T1=(c,m,c2)=>({f:'top_tshirt',c:{primary:c},motif:m,couleur2:c2});const S={f:'shoes_sneakers'};
const cam=(y,z,vy,x=0)=>{s.camera.position.set(x,y,z);s.camera.lookAt(0,vy,0);s.camera.updateProjectionMatrix()};
const lisse=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const plan=(qui,faits,tourne,z=3.7)=>async()=>{s.scene.background=new T.Color(qui===H1?'#BFE4F7':'#FFE0DA');s.scene.add(podium);const b=await Bonhomme.creer(qui,{});s.scene.add(b.groupe);let k=0;cam(.95,z,.56);return{fin(){b.groupe.removeFromParent();podium.removeFromParent()},async pas(t,dt){while(k<faits.length&&t>=faits[k][0]){const f=faits[k++][1];if(typeof f==='string')b.jouer(f);else await b.habiller({...b.allure,...f.a},{...b.tenue,...f.t})}b.groupe.rotation.y=tourne(t);b.avancer(dt)}}};
const PLANS=[
 [8,plan(H1,[[1.8,{t:{top:T1('#7DB9E8')}}],[2.6,{t:{bottom:{f:'bottom_pants',c:{primary:'#4E6FA8',secondary:'#D39B5F'}}}}],[3.4,{t:{shoes:S}}],[4.2,{t:{hat:{f:'baseball-cap'}}}],[5,'wave'],[6.6,{t:{top:{f:'top_overalls'},hat:{f:'straw-hat'},shoes:{f:'shoes_boots'}}}]],t=>.45*Math.sin(t*.9)+0)],
 [8,plan(F1,[[1.8,{t:{top:T1('#FFFFFF','coeurs','#E5484D')}}],[2.5,{t:{bottom:{f:'bottom_skirt'}}}],[3.2,{t:{shoes:S}}],[3.8,{t:{hat:{f:'hair-bow'}}}],[4.2,'jump'],[7.2,'wave']],t=>.4*Math.sin(t*.9)*(1-lisse(t,4.6,5.2))+lisse(t,5.4,6.9)*Math.PI*4)],
 [6,plan(F1,[[0,{a:{coiffure:'hair_ponytail',tete:'head_sunny',cheveux:'#C9563F'},t:{top:{f:'top_sweater',c:{primary:'#FFFFFF'},motif:'raies',couleur2:'#28356B'},bottom:{f:'bottom_shorts',c:{primary:'#E5484D'}},shoes:S,back:{f:'back_cape'}}}],[.1,'run'],[3.2,{a:{coiffure:'hair_long',cheveux:'#F4A6C1',tete:'head_dreamy'},t:{top:{f:'top_robe'},bottom:null,shoes:{f:'shoes_curly'},hat:{f:'hat_wizard'},back:{f:'back_wings'},handR:{f:'handR_wand'}}}],[3.3,'jump']],t=>t<3.2?.75+t*.35:1.87+lisse(t,3.4,5.3)*(Math.PI*2+.2-1.87))],
 [10,async()=>{s.scene.background=new T.Color('#BFE3EA');s.scene.add(salon);const a=await Bonhomme.creer(H1,{}),b=await Bonhomme.creer(F1,{});a.groupe.position.set(-.31,0,.2);b.groupe.position.set(.31,0,.2);s.scene.add(a.groupe,b.groupe);
  const F=[[.6,[{top:T1('#FFC83D','etoiles','#FFFFFF'),bottom:{f:'bottom_pants',c:{primary:'#4E6FA8',secondary:'#D39B5F'}},shoes:S},{top:{f:'top_cardigan'},bottom:{f:'bottom_skirt'},shoes:S}]],[2.4,[{top:{f:'top_chef'},bottom:{f:'bottom_pants'},hat:{f:'hat_chef'},shoes:S,handR:{f:'handR_pan'}},{top:{f:'top_apron'},bottom:{f:'bottom_pants'},shoes:S,handL:{f:'handL_cupcake'}}]],[4.2,[{top:{f:'top_raincoat'},bottom:{f:'bottom_pants'},hat:{f:'hat_souwester'},shoes:{f:'shoes_boots'}},{top:{f:'top_overalls',c:{primary:'#FFFFFF'}},bottom:{f:'bottom_pants'},hat:{f:'straw-hat'},shoes:{f:'shoes_boots'},handR:{f:'handR_can'}}]],[6,[{top:{f:'top_armor'},bottom:{f:'bottom_armor'},hat:{f:'hat_knight'},shoes:{f:'shoes_sabatons'},handR:{f:'broom'},back:{f:'back_cape'}},{top:{f:'top_robe',c:{primary:'#F4A6C1',secondary:'#B8577A'}},hat:{f:'tiara'},shoes:{f:'shoes_curly'},handR:{f:'handR_wand'}}]],[7.8,[{top:T1('#7DB9E8'),bottom:{f:'bottom_pants',c:{primary:'#4E6FA8',secondary:'#D39B5F'}},shoes:S,hat:{f:'party-hat'}},{top:{f:'top_sweater',c:{primary:'#F4A6C1'},motif:'pois',couleur2:'#fff'},bottom:{f:'bottom_skirt',c:{primary:'#4B5A8C'}},shoes:S,hat:{f:'party-hat'},handL:{f:'balloon'}}]]];
  let k=0,j=0;const J=[[1.2,()=>a.jouer('wave')],[3.2,()=>b.jouer('jump')],[5,()=>b.jouer('wave')],[6.9,()=>a.jouer('jump')],[8.3,()=>{a.jouer('jump');b.jouer('jump')}]];
  return{fin(){},async pas(t,dt){while(k<F.length&&t>=F[k][0]){const[x,y]=F[k++][1];await a.habiller(H1,x);await b.habiller(F1,y)}while(j<J.length&&t>=J[j][0])J[j++][1]();a.groupe.rotation.y=.22+.12*Math.sin(t);b.groupe.rotation.y=-.22+.12*Math.sin(t+1);
   chat.rotation.z=.04*Math.sin(t*3);chien.position.y=Math.abs(Math.sin(t*5))*.05*(t%2.4<1.2?1:0);cam(1.12,5.35-.35*lisse(t,0,10),.74,.25*Math.sin(t*.35));a.avancer(dt);b.avancer(dt)}}}]];
window.PLANS=PLANS;let cour=-1,p=null;
window.plan=async(n)=>{p?.fin();p=await PLANS[n][1]();cour=0};
window.image=async(voir=true)=>{await p.pas(cour/FPS,1/FPS);cour++;if(voir)s.rendu.render(s.scene,s.camera)};
window.jpg=()=>document.querySelector('#c').toDataURL('image/jpeg',.93)};
