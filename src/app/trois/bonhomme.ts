/** Un bonhomme en 3D : un squelette, des pièces interchangeables attachées dessus, et ce qui bouge avec un temps de retard. */
import {
  AnimationMixer, Bone, Box3, BufferAttribute, Group, LoopOnce, LoopRepeat, MathUtils, Mesh, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3,
  type AnimationAction, type AnimationClip, type MeshPhysicalMaterial, type MeshStandardMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Piece } from '../../partage/garderobe';
import { elanNeuf, matiere, ombreSouple, repeindre, repeindreEcailles, type Elan } from './matiere';

export type Case = 'top' | 'bottom' | 'shoes' | 'hat' | 'back' | 'face' | 'pet' | 'perso';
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
  if (!p) cache.set(f, p = chargeur.loadAsync(`${RACINE}${f}.glb`) as Promise<{ scene: Group; animations: AnimationClip[] }>), void p.then(() => { faits++; }, () => { faits++; });
  return p;
}
let faits = 0;
/** Modèles arrivés et modèles demandés, pour la jauge d'ouverture. */
export const avancee = (): [number, number] => [faits, cache.size];

type Point = [number, number, number];
/** Objets entiers (pas découpés pour le squelette) : où les poser sur la tête ou le corps. */
interface Pose { os: string; p: Point; r?: Point; e: number; s?: Point }
export const POSES: Record<string, Pose> = {
  'baseball-cap': { os: 'head', p: [0, .225, .06], r: [-.12, 0, 0], e: 3.15, s: [.95, .78, .76] }, 'bucket-hat': { os: 'head', p: [0, .235, -.015], r: [-.16, 0, 0], e: 2.6, s: [.92, .92, .92] },
  'party-hat': { os: 'head', p: [.03, .385, .02], r: [.05, 0, -.14], e: 1.7 }, 'santa-hat': { os: 'head', p: [.022, .235, -.015], r: [-.16, 0, 0], e: 2.4, s: [1, .8, 1] },
  'top-hat': { os: 'head', p: [.02, .31, -.01], r: [-.1, 0, -.1], e: 2 }, 'straw-hat': { os: 'head', p: [0, .275, -.02], r: [-.14, 0, 0], e: 2.35, s: [.92, .88, .92] },
  'cowboy-hat': { os: 'head', p: [0, .25, -.02], r: [-.12, 0, 0], e: 2.4, s: [.9, .9, .8] }, 'graduation-cap': { os: 'head', p: [0, .27, -.01], r: [-.08, 0, 0], e: 2.5 },
  'hair-bow': { os: 'head', p: [.15, .37, .09], r: [.95, .1, -.45], e: 2.7 }, sunglasses: { os: 'head', p: [0, .115, .055], e: 2.55 },
  'hard-hat': { os: 'head', p: [0, .245, .015], r: [-.08, 0, 0], e: 2.25, s: [1, .88, .88] }, tiara: { os: 'head', p: [0, .36, .05], r: [-.1, 0, 0], e: 3.4 },
};
Object.assign(POSES, {
  fedora: { os: 'head', p: [0, .245, -.015], r: [-.12, 0, 0], e: 2.3 }, headphones: { os: 'head', p: [0, .0, .0], e: 2.35, s: [1.04, .98, .9] }, 'witch-hat': { os: 'head', p: [0, .3, -.02], r: [-.14, 0, 0], e: 1.6, s: [.95, .7, .95] },
  'viking-helmet': { os: 'head', p: [0, .19, -.02], r: [-.08, 0, 0], e: 1.9 }, 'miner-helmet-lamp': { os: 'head', p: [0, .23, .03], r: [-.1, 0, 0], e: 1.75, s: [.95, .84, .8] }, 'diving-helmet': { os: 'head', p: [0, -.245, .0], e: 1.52 },
  'safety-goggles': { os: 'head', p: [0, .105, .03], e: 2.25 },
} satisfies Record<string, Pose>);
/** Compagnons : hauteur à l'écran, et ce qui flotte au lieu de marcher. */
const COMPAGNONS: Record<string, { h: number; vol?: number; ry?: number }> = {
  'robot-vacuum': { h: .11 }, 'cute-snail': { h: .3, ry: -.6 }, 'cute-butterfly': { h: .4 }, 'cute-mouse': { h: .3 }, 'cute-love-heart': { h: .3, vol: .5 }, axolotl: { h: .26 }, 'cute-parrot': { h: .62 }, 'baby-dragon': { h: .5 }, unicorn: { h: .72, ry: .7 },
  dragon: { h: .5 }, 'cute-chicken': { h: .36 }, 'cute-rooster': { h: .44 }, 'cute-goat': { h: .5 }, 'cute-cow': { h: .56 }, 'cute-horse': { h: .6 }, 'cartoon-bat': { h: .46 }, 'cartoon-spider': { h: .26 }, 'gingerbread-man': { h: .42 },
  snowman: { h: .62 }, 'cute-hamster': { h: .27 }, 'cute-turtle': { h: .24, ry: .5 }, 'cute-hedgehog': { h: .28 }, 'cute-owl': { h: .42 }, 'cute-bee': { h: .24, vol: .55 }, 'cute-deer': { h: .55, ry: .6 }, 'cute-bear': { h: .55 }, 'cute-sheep': { h: .42, ry: .6 }, 'cute-pig': { h: .36, ry: .6 }, slime: { h: .3 }, 'teddy-bear': { h: .42 },
};
/** Personnages joués à la place du bonhomme : hauteur, orientation, et où se pose un chapeau (le centre de la tête, et sa taille par rapport à celle du bonhomme). */
const PERSOS: Record<string, { h: number; ry?: number; l?: number; tete?: { p: Point; k: number; r?: Point } }> = {
  'treasure-chest': { h: .85, l: 1.25, ry: -.35 },
  dragon: { h: 1.12, tete: { p: [.03, .57, .1], k: .86 } }, 'gingerbread-man': { h: 1.05, tete: { p: [0, .74, 0], k: .72 } }, slime: { h: .8, tete: { p: [-.02, .22, 0], k: .95 } }, snowman: { h: 1.12 }, 'teddy-bear': { h: 1.08, tete: { p: [0, .66, .02], k: .88 } },
  axolotl: { h: .8, l: 1.3, ry: -.3, tete: { p: [-.12, .2, .36], k: .7 } }, 'cute-penguin': { h: 1.05, tete: { p: [0, .68, 0], k: .85 } }, unicorn: { h: 1.2, ry: .55 },
  'cute-fox': { h: 1.08, tete: { p: [0, .56, .42], k: .7 } }, 'cute-rabbit': { h: 1.18, tete: { p: [0, .58, .05], k: .7 } }, 'cute-frog': { h: .9, tete: { p: [0, .49, .05], k: .85 } }, 'cute-owl': { h: 1, tete: { p: [0, .55, .02], k: .75 } }, 'cute-pig': { h: .98, tete: { p: [0, .6, .32], k: .9 } },
  'cute-dog': { h: 1.08, tete: { p: [0, .72, .34], k: .85 } }, 'cute-cow': { h: 1.1, tete: { p: [0, .65, .45], k: .7 } }, 'cartoon-cat': { h: 1.12, tete: { p: [.04, .68, .14], k: .68 } }, 'cute-kitten': { h: 1.05, tete: { p: [0, .62, .1], k: 1 } },
};
/** Ils cacheraient toute la tête d'un personnage. */
const CASQUES = new Set(['hat_knight', 'hat_space', 'diving-helmet', 'headphones']);
const CHEVEUX_CACHES = new Set(['hat_knight', 'hat_space', 'diving-helmet']);
const CASES_LIBRES = new Set(['hair-bow', 'tiara', 'party-hat', 'headphones']);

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
  /** Les yeux restent fermés. */
  dort = false;
  /** De quel côté marche le compagnon. */
  cote: 1 | -1 = 1;
  private balancier = 0;
  private geste = 9;
  private bond = 0;
  private hauteurTete = .8;
  tenue: Tenue = {};

  static async creer(allure: Allure, tenue: Tenue = {}, cote: 1 | -1 = 1) {
    const b = new Bonhomme(); b.cote = cote;
    const [sq, an] = await Promise.all([charger('pieces/skeleton'), charger('pieces/animations')]);
    const rig = clone(sq.scene);
    b.groupe.add(rig);
    rig.traverse((o) => { if (o.name) b.os.set(nomOs(o.name), o as Bone); });
    rig.updateMatrixWorld(true);
    b.hauteurTete = b.os.get('head')!.getWorldPosition(new Vector3()).y;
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
    this.geste = 0;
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
    if (tenue.perso) {
      // Un personnage remplace tout le bonhomme ; il garde son chapeau et son compagnon.
      voulu.length = 0; voulu.push(['perso', tenue.perso]);
      if (tenue.pet) voulu.push(['pet', tenue.pet]);
      if (tenue.hat && PERSOS[tenue.perso.f]?.tete && !CASQUES.has(tenue.hat.f)) voulu.push(['couvre', tenue.hat]);
    } else for (const [c, p] of Object.entries(tenue)) if (p && !(c === 'bottom' && tenue.top?.f === 'top_robe')) voulu.push([c, p]);
    const faits = await Promise.all(voulu.map(async ([c, p]) => {
      const cle = `${c}|${JSON.stringify(p)}|${c === 'couvre' ? JSON.stringify(tenue.perso) : JSON.stringify(allure)}|${c === 'body' && !!tenue.top}`;
      return [cle, this.portes.get(cle) ?? await this.fabriquer(c, p)] as const;
    }));
    if (n !== this.demande) { for (const [cle, p] of faits) if (this.portes.get(cle) !== p) jeter(p); return; }
    const garde = new Map(faits);
    for (const [cle, p] of this.portes) if (!garde.has(cle)) jeter(p);
    this.portes = garde;
    const premiere = !this.groupe.userData.vetu; this.groupe.userData.vetu = true;
    for (const [, p] of faits) if (!p.groupe.parent) p.age = premiere ? 9 : 0;
    if (!premiere && faits.some(([, p]) => !p.groupe.parent)) this.saut = 0;
    const ancre = faits.find(([, p]) => p.groupe.userData.ancre)?.[1].groupe.userData.ancre as Group | undefined;
    for (const [, p] of faits) if (!p.groupe.parent) (p.groupe.userData.couvre ? ancre! : p.groupe.userData.os ? this.os.get(nomOs(p.groupe.userData.os))! : this.groupe).add(p.groupe);
  }

  private async fabriquer(c: string, p: Piece): Promise<Porte> {
    const a = this.allure;
    if (c === 'pet') return this.compagnon(p);
    if (c === 'perso') return this.personnage(p);
    if (c === 'couvre') return this.couvre(p);
    const pose = POSES[p.f];
    if (pose) {
      const { scene } = await charger(`objets/${p.f}`);
      const o = objet(scene, p); const g = new Group();
      g.add(o); g.userData.os = pose.os;
      g.position.set(...pose.p); g.rotation.set(...(pose.r ?? [0, 0, 0])); g.scale.setScalar(pose.e); if (pose.s) o.scale.multiply(new Vector3(...pose.s));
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
      const couleur = src.name === 'skin' ? a.peau : src.name === 'hair' ? a.cheveux : src.name === 'eyes' ? a.yeux : p.c?.[src.name as keyof NonNullable<Piece['c']>] ?? `#${src.color.getHexString()}`;
      const mat = matiere(src, { couleur: c === 'body' && src.name === 'secondary' ? a.couleurDessous : couleur, motif: p.motif, couleur2: p.couleur2, grain: p.grain, sur: p.sur }, elan);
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

  /** Rend la mémoire de la carte graphique. */
  fermer() { this.demande++; this.portes.forEach(jeter); this.portes.clear(); this.groupe.removeFromParent(); }

  private async compagnon(p: Piece): Promise<Porte> {
    const { scene } = await charger(`objets/${p.f}`);
    const { h = .4, vol = 0, ry = 0 } = COMPAGNONS[p.f] ?? {};
    const o = objet(scene, p); const b = new Box3().setFromObject(o); const t = b.getSize(new Vector3()); const e = Math.min(h / t.y, .62 / Math.max(t.x, t.z * .8));
    const corps = new Group(); const g = new Group();
    o.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    corps.add(o); g.add(corps); corps.rotation.y = -ry * this.cote; corps.scale.setScalar(e);
    g.position.set((.3 + Math.min(.3, t.x * e * .55)) * this.cote, vol, .16);
    g.userData.pas = { corps, vol, e };
    return { groupe: g, mailles: [], elan: null, age: 0, taille: 1 };
  }

  /** Un animal ou un dragon à la taille du bonhomme. */
  private async personnage(p: Piece): Promise<Porte> {
    const { scene } = await charger(`objets/${p.f}`);
    const { h, ry = 0, l = 1, tete } = PERSOS[p.f] ?? { h: 1 };
    const o = objet(scene, p); const pose = new Group(); pose.add(o); pose.rotation.y = ry; pose.updateMatrixWorld(true);
    const b = new Box3().setFromObject(pose); const t = b.getSize(new Vector3()); const e = Math.min(h / t.y, .95 * l / t.x);
    pose.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    const corps = new Group(); const taille = new Group(); const g = new Group(); taille.add(pose); taille.scale.setScalar(e); corps.add(taille); g.add(corps);
    g.userData.perso = { corps };
    if (tete) { const ancre = new Group(); ancre.position.set(...tete.p); ancre.scale.setScalar(tete.k); if (tete.r) ancre.rotation.set(...tete.r); corps.add(ancre); g.userData.ancre = ancre; }
    return { groupe: g, mailles: [], elan: null, age: 0, taille: 1 };
  }
  /** Un chapeau posé sur la tête d'un personnage, comme il le serait sur celle du bonhomme. */
  private async couvre(p: Piece): Promise<Porte> {
    const pose = POSES[p.f]; const o = await etaler(p); const g = new Group(); g.add(o); g.userData.couvre = true;
    if (pose) { g.position.set(...pose.p); g.rotation.set(...(pose.r ?? [0, 0, 0])); g.scale.setScalar(pose.e); if (pose.s) o.scale.multiply(new Vector3(...pose.s)); } else o.position.y = -this.hauteurTete;
    return { groupe: g, mailles: [], elan: null, age: 0, taille: pose?.e ?? 1 };
  }

  avancer(dt: number) {
    this.t += dt; this.geste += dt;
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
    const c = this.dort ? .95 : this.cligne ? Math.sin((this.cligne / .16) * Math.PI) * .92 : 0;
    // Le compagnon respire, sautille de temps en temps, ou flotte.
    this.balancier += dt * (this.dort ? .5 : 1);
    for (const p of this.portes.values()) {
      const x = p.groupe.userData.pas as { corps: Group; vol: number; e: number } | undefined;
      if (!x) continue;
      const cycle = this.balancier % 5.2; const saut = cycle < 1.1 && !this.dort ? Math.abs(Math.sin((cycle / 1.1) * Math.PI * 2)) : 0;
      const souffle = Math.sin(this.balancier * 2.6) * .018;
      x.corps.position.y = x.vol ? Math.sin(this.balancier * 2.2) * .05 : saut * .07;
      x.corps.rotation.z = Math.sin(this.balancier * 1.7) * .035;
      x.corps.scale.set(x.e * (1 - souffle - saut * .03), x.e * (1 + souffle + saut * .05), x.e * (1 - souffle - saut * .03));
    }
    for (const p of this.portes.values()) {
      const x = p.groupe.userData.perso as { corps: Group } | undefined;
      if (!x) continue;
      const nom = this.action?.getClip().name ?? 'idle', k = this.geste, b = this.balancier; const fin = Math.max(0, 1 - k / 1.5);
      const court = nom === 'run' || nom === 'walk'; const pas = Math.abs(Math.sin(k * 9));
      const haut = court ? pas * .1 : nom === 'jump' ? Math.max(0, Math.sin(Math.min(1, k / .7) * Math.PI)) * .3 : nom === 'wave' ? Math.abs(Math.sin(k * 7)) * .09 * fin : 0;
      this.bond += (haut - this.bond) * Math.min(1, dt * 24);
      const souffle = Math.sin(b * (this.dort ? 1.3 : 2.3)) * (this.dort ? .022 : .014), vif = this.bond * .35 - (nom === 'jump' && k < .12 ? .08 : 0);
      x.corps.position.y = this.bond;
      x.corps.rotation.set(court ? .1 : this.dort ? .12 : 0, Math.sin(b * .7) * .07, nom === 'wave' ? Math.sin(k * 11) * .14 * fin : court ? Math.sin(k * 9) * .07 : Math.sin(b * 1.15) * .022);
      x.corps.scale.set(1 - souffle - vif * .5, 1 + souffle + vif, 1 - souffle - vif * .5);
    }
    for (const p of this.portes.values()) for (const m of p.mailles) { const x = m.material as MeshPhysicalMaterial; if (x.userData.oeil) x.userData.u.uCligne.value = c; }
  }
}

function jeter(p: Porte) {
  p.groupe.removeFromParent();
  for (const m of p.mailles) { (m as SkinnedMesh).skeleton?.dispose(); (m.material as MeshPhysicalMaterial).dispose(); m.customDepthMaterial?.dispose(); }
  p.groupe.traverse((o) => { if (o instanceof Mesh && (o.material as MeshStandardMaterial).userData.neuf) (o.material as MeshStandardMaterial).dispose(); });
}
function objet(scene: Group, p: Piece) {
  const o = scene.clone(true);
  o.traverse((m) => {
    if (!(m instanceof Mesh)) return;
    m.castShadow = m.receiveShadow = true;
    if (p.ecailles) m.material = repeindreEcailles(m.material, p.ecailles); else if (p.vire || p.or) m.material = repeindre(m.material, p.vire, p.or);
  });
  return o;
}
/** Une pièce seule, posée comme sur une étagère : pour les vignettes de la boutique. */
export async function etaler(p: Piece): Promise<Object3D> {
  if (POSES[p.f] || !/_/.test(p.f)) return objet((await charger(`objets/${p.f}`)).scene, p);
  const { scene } = await charger(`pieces/${p.f}`); const g = new Group();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const src = o.material as MeshStandardMaterial;
    souplesse(o, p.f);
    const m = new Mesh(o.geometry, matiere(src, { couleur: src.name === 'skin' ? '#EDB894' : p.c?.[src.name as keyof NonNullable<Piece['c']>] ?? `#${src.color.getHexString()}`, motif: p.motif, couleur2: p.couleur2, grain: p.grain, sur: p.sur }, elanNeuf()));
    m.castShadow = m.receiveShadow = true; g.add(m);
  });
  return g;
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
