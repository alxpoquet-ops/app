/** Un bonhomme en 3D : un squelette, des pièces interchangeables attachées dessus, et ce qui bouge avec un temps de retard. */
import {
  AnimationMixer, Bone, Box3, BufferAttribute, Group, LoopOnce, LoopRepeat, MathUtils, Mesh, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3,
  type AnimationAction, type AnimationClip, type MeshPhysicalMaterial, type MeshStandardMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { elanNeuf, matiere, ombreSouple, type Elan, type Motif } from './matiere';

export type Case = 'top' | 'bottom' | 'shoes' | 'hat' | 'back' | 'handR' | 'handL' | 'face';
export interface Piece { f: string; c?: Partial<Record<string, string>>; motif?: Motif; couleur2?: string; grain?: number }
export interface Allure {
  corps: 'classic' | 'chubby' | 'slim'; tete: string; coiffure: string | null; barbe?: string | null;
  peau: string; cheveux: string; yeux: string; dessous: 1 | 2; couleurDessous: string;
}
export type Tenue = Partial<Record<Case, Piece>>;

const chargeur = new GLTFLoader();
const cache = new Map<string, Promise<{ scene: Group; animations: AnimationClip[] }>>();
export let RACINE = './modeles/';
export function charger(f: string) {
  let p = cache.get(f);
  if (!p) cache.set(f, p = chargeur.loadAsync(`${RACINE}${f}.glb`) as Promise<{ scene: Group; animations: AnimationClip[] }>);
  return p;
}

/** Objets entiers (pas découpés pour le squelette) : où les poser sur la tête ou dans la main. */
interface Pose { os: string; p: [number, number, number]; r?: [number, number, number]; e: number; droit?: boolean }
export const POSES: Record<string, Pose> = {
  'baseball-cap': { os: 'head', p: [0, .205, .02], r: [-.06, 0, 0], e: 3.15 }, 'bucket-hat': { os: 'head', p: [0, .235, -.015], r: [-.16, 0, 0], e: 2.6 },
  'party-hat': { os: 'head', p: [.03, .385, .02], r: [.05, 0, -.14], e: 1.7 }, 'santa-hat': { os: 'head', p: [.022, .2, -.02], r: [-.16, 0, 0], e: 2.4 },
  'top-hat': { os: 'head', p: [.02, .31, -.01], r: [-.1, 0, -.1], e: 2 }, 'straw-hat': { os: 'head', p: [0, .24, -.02], r: [-.14, 0, 0], e: 2.35 },
  'cowboy-hat': { os: 'head', p: [0, .25, -.02], r: [-.12, 0, 0], e: 2.4 }, 'graduation-cap': { os: 'head', p: [0, .27, -.01], r: [-.08, 0, 0], e: 2.5 },
  'hair-bow': { os: 'head', p: [.15, .37, .09], r: [.95, .1, -.45], e: 2.7 }, sunglasses: { os: 'head', p: [0, .13, .035], e: 3.15 },
  'hard-hat': { os: 'head', p: [0, .215, -.03], r: [-.08, 0, 0], e: 2.25 }, tiara: { os: 'head', p: [0, .36, .05], r: [-.1, 0, 0], e: 3.4 },
  broom: { os: 'hand.R', p: [0, -.24, .03], e: .56, droit: true }, mop: { os: 'hand.R', p: [0, -.24, .03], e: .54, droit: true },
  balloon: { os: 'hand.L', p: [0, 0, .02], e: .42, droit: true }, umbrella: { os: 'hand.R', p: [0, -.05, .02], e: .8, droit: true }, 'teddy-bear': { os: 'hand.L', p: [.03, -.2, .02], e: .75, droit: true },
};
const CHEVEUX_CACHES = new Set(['hat_knight', 'hat_space']);
const CASES_LIBRES = new Set(['hair-bow', 'tiara', 'party-hat']);

interface Porte { groupe: Object3D; mailles: Mesh[]; elan: Elan | null; age: number; taille: number }
/** Ressort amorti : la pointe d'une mèche ou d'une jupe court après son point d'attache. */
class Ressort {
  p = new Vector3(); v = new Vector3(); a = 0; va = 0; pret = false;
  constructor(readonly os: string, readonly bout: Vector3, readonly k: number, readonly frein: number, readonly max: number) {}
}

export class Bonhomme {
  readonly groupe = new Group();
  private os = new Map<string, Bone>();
  private repos = new Map<string, Quaternion>();
  private portes = new Map<string, Porte>();
  private mixeur!: AnimationMixer;
  private clips = new Map<string, AnimationClip>();
  private action: AnimationAction | null = null;
  private ressorts = {
    tete: new Ressort('head', new Vector3(0, 0, -.2), 130, 9, .13), dos: new Ressort('chest', new Vector3(0, -.1, -.2), 70, 7, .16), hanches: new Ressort('hips', new Vector3(0, -.05, .02), 110, 8, .09),
  };
  private elans = { tete: elanNeuf(), dos: elanNeuf(), hanches: elanNeuf() };
  private prochain = 2;
  private cligne = 0;
  private t = 0;
  private demande = 0;
  private bras = .2;
  private reste = Infinity;
  private saut = 9;
  allure!: Allure;
  tenue: Tenue = {};

  static async creer(allure: Allure, tenue: Tenue = {}) {
    const b = new Bonhomme();
    const [sq, an] = await Promise.all([charger('pieces/skeleton'), charger('pieces/animations')]);
    const rig = clone(sq.scene);
    b.groupe.add(rig);
    rig.traverse((o) => { if (o.name) b.os.set(nomOs(o.name), o as Bone); });
    rig.updateMatrixWorld(true);
    b.os.forEach((o, n) => b.repos.set(n, o.getWorldQuaternion(new Quaternion())));
    b.mixeur = new AnimationMixer(rig);
    an.animations.forEach((c) => b.clips.set(c.name, c));
    b.jouer('idle');
    b.mixeur.update(0);
    await b.habiller(allure, tenue);
    return b;
  }

  jouer(nom: string, fondu = .25) {
    const a = this.mixeur.clipAction(this.clips.get(nom)!);
    if (this.action === a && a.isRunning()) return;
    const unique = nom === 'wave' || nom === 'jump';
    a.reset().setLoop(unique ? LoopOnce : LoopRepeat, Infinity).play();
    a.clampWhenFinished = unique;
    if (this.action && this.action !== a) a.crossFadeFrom(this.action, fondu, false);
    this.action = a;
    this.reste = unique ? this.clips.get(nom)!.duration - .12 : Infinity;
  }

  /** Pose les pièces demandées et retire les autres. Une demande plus récente annule la précédente. */
  async habiller(allure: Allure, tenue: Tenue) {
    const n = ++this.demande;
    this.allure = allure; this.tenue = tenue;
    const chapeau = tenue.hat?.f;
    const voulu: [string, Piece][] = [['body', { f: `body_${allure.corps}` }], ['head', { f: allure.tete }]];
    if (allure.coiffure && !CHEVEUX_CACHES.has(chapeau ?? '')) voulu.push(['hair', { f: chapeau && !CASES_LIBRES.has(chapeau) ? `${allure.coiffure}__short` : allure.coiffure }]);
    if (allure.barbe && !CHEVEUX_CACHES.has(chapeau ?? '')) voulu.push(['barbe', { f: allure.barbe }]);
    for (const [c, p] of Object.entries(tenue)) if (p && !(c === 'bottom' && tenue.top?.f === 'top_robe')) voulu.push([c, p]);
    const faits = await Promise.all(voulu.map(async ([c, p]) => {
      const cle = `${c}|${JSON.stringify(p)}|${JSON.stringify(allure)}|${c === 'body' && !!tenue.top}`;
      return [cle, this.portes.get(cle) ?? await this.fabriquer(c, p)] as const;
    }));
    if (n !== this.demande) return;
    const garde = new Map(faits);
    for (const [cle, p] of this.portes) if (!garde.has(cle)) p.groupe.removeFromParent();
    this.portes = garde;
    const premiere = !this.groupe.userData.vetu; this.groupe.userData.vetu = true;
    for (const [, p] of faits) if (!p.groupe.parent) p.age = premiere ? 9 : 0;
    if (!premiere && faits.some(([, p]) => !p.groupe.parent)) this.saut = 0;
    for (const [, p] of faits) if (!p.groupe.parent) (p.groupe.userData.os ? this.os.get(nomOs(p.groupe.userData.os))! : this.groupe).add(p.groupe);
  }

  private async fabriquer(c: string, p: Piece): Promise<Porte> {
    const a = this.allure;
    const pose = POSES[p.f];
    if (pose) {
      const { scene } = await charger(`objets/${p.f}`);
      const o = scene.clone(true); const g = new Group();
      g.add(o); g.userData.os = pose.os;
      g.position.set(...pose.p); g.rotation.set(...(pose.r ?? [0, 0, 0])); g.scale.setScalar(pose.e);
      if (pose.droit) { // redressé par rapport à la main au repos, puis tenu dans le creux de la paume
        const q = this.repos.get(nomOs(pose.os))!.clone().invert();
        g.quaternion.premultiply(q); g.position.applyQuaternion(q).add(new Vector3(0, .055, 0));
      }
      o.traverse((m) => { if (m instanceof Mesh) { m.castShadow = m.receiveShadow = true; } });
      return { groupe: g, mailles: [], elan: null, age: 0, taille: pose.e };
    }
    const { scene } = await charger(`pieces/${p.f}`);
    const elan = { ...(c === 'hair' || c === 'hat' ? this.elans.tete : c === 'back' ? this.elans.dos : this.elans.hanches), pop: { value: 0 } };
    const g = new Group(); const mailles: Mesh[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      souplesse(o, p.f);
      const src = o.material as MeshStandardMaterial;
      const couleur = src.name === 'skin' ? a.peau : src.name === 'hair' ? a.cheveux : src.name === 'eyes' ? a.yeux : p.c?.[src.name] ?? `#${src.color.getHexString()}`;
      const mat = matiere(src, { couleur: c === 'body' && src.name === 'secondary' ? a.couleurDessous : couleur, motif: p.motif, couleur2: p.couleur2, grain: p.grain }, elan);
      const u = mat.userData.u;
      if (c === 'body' && src.name === 'skin') { u.uDessous.value = this.tenue.top ? 3 : a.dessous; u.uCouleurDessous.value.set(a.couleurDessous); }
      if (c === 'body' && this.tenue.top) u.uRentre.value = .022;
      if (c === 'head' && ['eyes', 'fix_white', 'fix_dark'].includes(src.name) && a.tete !== 'head_cheeky') mat.userData.oeil = true;
      const m = new SkinnedMesh(o.geometry, mat);
      m.morphTargetInfluences = o.morphTargetInfluences?.map(() => 0); m.morphTargetDictionary = o.morphTargetDictionary;
      const forme = m.morphTargetDictionary?.[a.corps];
      if (forme !== undefined) m.morphTargetInfluences![forme] = 1;
      m.bind(new Skeleton(o.skeleton.bones.map((b) => this.os.get(nomOs(b.name))!), o.skeleton.boneInverses), o.bindMatrix);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.customDepthMaterial = ombreSouple(elan);
      g.add(m); mailles.push(m);
    });
    if (c === 'head') {
      const yeux = mailles.filter((m) => (m.material as MeshPhysicalMaterial).userData.oeil);
      const b = new Box3();
      const ref = mailles.find((m) => (m.material as MeshPhysicalMaterial).name === 'eyes');
      if (ref) { ref.geometry.computeBoundingBox(); b.copy(ref.geometry.boundingBox!); }
      yeux.forEach((m) => { (m.material as MeshPhysicalMaterial).userData.u.uOeil.value = (b.min.y + b.max.y) / 2; });
    }
    return { groupe: g, mailles, elan, age: 0, taille: 1 };
  }

  avancer(dt: number) {
    this.t += dt;
    if ((this.reste -= dt) < 0) this.jouer('idle', .3);
    // Un habit enfilé gonfle puis se pose ; le bonhomme rebondit avec.
    this.saut += dt;
    const r = Math.exp(-7 * this.saut) * Math.sin(this.saut * 22) * .09;
    this.groupe.scale.set(1 - r * .6, 1 + r, 1 - r * .6);
    for (const p of this.portes.values()) {
      p.age += dt;
      const g = Math.exp(-8 * p.age) * Math.cos(p.age * 20);
      if (p.elan) p.elan.pop.value = p.age < 1 ? g * .035 : 0; else p.groupe.scale.setScalar(p.taille * (p.age < 1 ? 1 + g * .5 : 1));
    }
    this.mixeur.update(dt);
    // Bras un peu plus près du corps que dans l'animation d'origine.
    const vise = ['wave', 'jump'].includes(this.action?.getClip().name ?? '') ? 0 : .2;
    this.bras += (vise - this.bras) * Math.min(1, dt * 9);
    this.os.get('upperArmL')?.rotateZ(-this.bras); this.os.get('upperArmR')?.rotateZ(this.bras);
    this.groupe.updateMatrixWorld(true);
    const inv = new Quaternion(); const ici = new Vector3(); const q = new Quaternion(); const avant = new Vector3();
    this.groupe.getWorldQuaternion(inv).invert();
    for (const nom of ['tete', 'dos', 'hanches'] as const) {
      const r = this.ressorts[nom]; const e = this.elans[nom]; const os = this.os.get(r.os)!;
      ici.copy(r.bout).applyMatrix4(os.matrixWorld);
      os.getWorldQuaternion(q); avant.set(0, 0, 1).applyQuaternion(q);
      const angle = Math.atan2(avant.x, avant.z);
      if (!r.pret) { r.p.copy(ici); r.a = angle; r.pret = true; }
      for (let i = 0, n = 4, h = Math.min(dt, .05) / n; i < n; i++) {
        r.v.addScaledVector(ici.clone().sub(r.p), r.k * h).multiplyScalar(Math.exp(-r.frein * h)); r.p.addScaledVector(r.v, h);
        const d = Math.atan2(Math.sin(angle - r.a), Math.cos(angle - r.a));
        r.va = (r.va + d * r.k * h) * Math.exp(-r.frein * h); r.a += r.va * h;
      }
      const ecart = r.p.clone().sub(ici).clampLength(0, r.max);
      e.traine.value.copy(ecart).applyQuaternion(inv);
      e.torsion.value = MathUtils.clamp(Math.atan2(Math.sin(r.a - angle), Math.cos(r.a - angle)), -.6, .6);
      e.temps.value = this.t; e.remous.value = .0035 + Math.min(.02, r.v.length() * .012);
    }
    this.prochain -= dt;
    if (this.prochain < 0) { this.cligne = .16; this.prochain = 2 + Math.random() * 3.5; }
    this.cligne = Math.max(0, this.cligne - dt);
    const c = this.cligne ? Math.sin((this.cligne / .16) * Math.PI) * .92 : 0;
    for (const p of this.portes.values()) for (const m of p.mailles) { const x = m.material as MeshPhysicalMaterial; if (x.userData.oeil) x.userData.u.uCligne.value = c; }
  }
}

const nomOs = (n: string) => n.replace(/[.\s]/g, '').replace(/_\d+$/, '');

/** De 0 (collé au corps) à 1 (libre) pour chaque point du tissu. */
function souplesse(m: SkinnedMesh, f: string) {
  const g = m.geometry;
  if (g.getAttribute('souple')) return;
  const p = g.getAttribute('position'); const s = new Float32Array(p.count); const doux = MathUtils.smoothstep;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let w = 0;
    if (f.startsWith('hair_')) {
      w = doux(.84 - y, 0, .26) * .9;
      if (/ponytail/.test(f)) w = Math.max(w, doux(-z, .235, .37)); else if (/braids/.test(f)) w = doux(.8 - y, 0, .3); else if (/spiky|curly|tousled/.test(f)) w = Math.max(w, doux(y, 1.02, 1.17) * .3);
    } else if (/cape/.test(f)) w = doux(.6 - y, 0, .36);
    else if (/wings/.test(f)) w = doux(Math.abs(x), .06, .36) * .8;
    else if (/teddy|backpack|quiver|back_pack/.test(f)) w = doux(-z, .15, .3) * .12;
    else if (/skirt/.test(f)) w = doux(.34 - y, 0, .15);
    else if (/robe/.test(f)) w = doux(.36 - y, 0, .28);
    else if (/top_(coat|fireman|raincoat|pirate|apron|cardigan|tunic)/.test(f)) w = Math.abs(x) < .24 ? doux(.36 - y, 0, .16) * .7 : 0;
    else if (/wizard|beanie/.test(f)) w = doux(y, 1.05, 1.26) * .6;
    s[i] = w;
  }
  g.setAttribute('souple', new BufferAttribute(s, 1));
  if (f.startsWith('body_')) { // part du bras dans chaque point : le débardeur s'arrête à l'épaule
    const os = g.getAttribute('skinIndex'), poids = g.getAttribute('skinWeight'); const b = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 4; k++) if (/Arm|hand/.test(m.skeleton.bones[os.getComponent(i, k)]?.name ?? '')) b[i] += poids.getComponent(i, k);
    g.setAttribute('bras', new BufferAttribute(b, 1));
  }
}
