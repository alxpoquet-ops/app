/**
 * Un seul moteur 3D pour toute l'appli : il dessine chaque scène visible, puis la recopie dans l'écran qui la demande.
 * (Un téléphone supporte mal plusieurs moteurs à la fois.)
 */
import { BoxGeometry, Box3, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector3, type Object3D } from 'three';
import type { Look, Tenue } from '../../partage/types';
import { Bonhomme, charger } from './bonhomme';
import { allureDe, tenueDe } from './passer';
import { studio } from './scene';

export interface Acteur { cle: string; look: Look; tenue: Tenue; x?: number; ry?: number; cote?: 1 | -1; dort?: boolean }
export type Decor = 'salon' | 'planete' | 'podium' | null;
export type Geste = 'wave' | 'jump' | 'run' | 'walk' | 'idle' | 'tour';
export interface Scene3D { acteurs: Acteur[]; decor: Decor; zoom?: number }
interface Joueur { a: Acteur; b: Bonhomme; signature: string; tour: number; vitesse: number; repos: number; pirouette: number }
export interface Vue3D {
  regler(s: Scene3D): Promise<void>;
  jouer(cle: string, g: Geste): void;
  /** Qui est sous le doigt (x de 0 à 1) ? */
  sous(x: number): string | null;
  /** Le doigt se pose : c'est ce personnage-là qui tournera. */
  prendre(x: number): void;
  glisser(dx: number): void;
  lacher(): void;
  fermer(): void;
}

// ---- Le direct : mon personnage tourne aussi chez l'autre, et le sien chez moi
const T2 = Math.PI * 2;
const entier = (a: number) => Math.round(a / T2) * T2;
const distants = new Map<string, number>();
let moi = '', dit = 0, raconter: (angle: number) => void = () => undefined;
export function ecouter(cle: string, f: (angle: number) => void) { moi = cle; raconter = f; }
/** L'angle du personnage de l'autre, donné par son téléphone. null : il n'est plus là. */
export function orienter(cle: string, angle: number | null) {
  const neuf = !distants.has(cle);
  if (angle === null) distants.delete(cle); else distants.set(cle, angle);
  for (const v of vues) { const j = v.joueurs.get(cle); if (!j) continue; if (neuf && angle !== null) j.tour += entier(angle - j.tour); v.sale = 3; vif = performance.now() + 1500; demarrer(); }
}
export function animer(cle: string, g: Geste) { for (const v of vues) if (v.visible && v.joueurs.has(cle)) v.jouer(cle, g); }

const calme = matchMedia('(prefers-reduced-motion: reduce)');
const toile = document.createElement('canvas');
const st = studio(toile);
const { rendu, scene, camera, cle } = st;
rendu.setPixelRatio(1);
let finesse = Math.min(2, devicePixelRatio || 1);
let lent = 0;

// ---- Décors
const mat = (c: string) => new MeshStandardMaterial({ color: c, roughness: .92 });
const ombre = (o: Object3D) => { o.traverse((m) => { if (m instanceof Mesh) m.castShadow = m.receiveShadow = true; }); return o; };
/** Un meuble à la bonne hauteur, posé par son centre. */
async function meuble(f: string, h: number, x: number, z: number, ry = 0, y = 0) {
  const o = ombre((await charger(`decor/${f}`)).scene.clone(true)); const t = new Box3().setFromObject(o).getSize(new Vector3());
  const g = new Group(); g.add(o); g.scale.setScalar(h / t.y); g.position.set(x, y, z); g.rotation.y = ry;
  return g;
}
async function salon() {
  const g = new Group();
  const sol = new Mesh(new PlaneGeometry(9, 7), mat('#EDBE8C')); sol.rotation.x = -Math.PI / 2; sol.position.y = -.004;
  const mur = new Mesh(new PlaneGeometry(9, 5), mat('#C4E6EE')); mur.position.set(0, 2.4, -1.3);
  const plinthe = new Mesh(new BoxGeometry(9, .12, .03), mat('#ffffff')); plinthe.position.set(0, .06, -1.28);
  [sol, mur, plinthe].forEach((m) => { m.receiveShadow = true; g.add(m); });
  const tapis = ombre((await charger('decor/rug')).scene.clone(true)); tapis.scale.setScalar(1.15); tapis.position.set(0, .002, .12); g.add(tapis);
  g.add(...await Promise.all([meuble('sofa', .74, .1, -.86), meuble('floor-lamp', 1.5, 1.12, -.95), meuble('monstera-plant', .85, 1.5, -.55), meuble('washing-machine', .8, -1.32, -.9, .3), meuble('picture-frame', .42, -1.02, -1.22, 0, .98)]));
  return g;
}
const R = 2.6;
/** Pose un objet sur la planète : `a` fait le tour (en degrés), `z` va vers le fond. */
async function planter(monde: Group, f: string, h: number, a: number, z: number, ry = 0) {
  const o = await meuble(f, h, 0, 0, ry); const p = new Group(); p.add(o);
  const lat = Math.asin(MathUtils.clamp(z / R, -1, 1)); const pivot = new Group();
  pivot.rotation.z = -MathUtils.degToRad(a); const bascule = new Group(); bascule.rotation.x = lat; p.position.y = R - .012; bascule.add(p); pivot.add(bascule); monde.add(pivot);
}
async function planete() {
  const g = new Group(); g.position.y = -R; g.name = 'planete';
  const terre = new Mesh(new SphereGeometry(R, 72, 48), mat('#86D69A')); terre.receiveShadow = true; g.add(terre);
  const chemin = new Mesh(new CylinderGeometry(R + .006, R + .006, .5, 96, 1, true), mat('#F6E3B4')); chemin.rotation.x = Math.PI / 2; chemin.position.z = .12; chemin.scale.set(.995, 1, .995); chemin.receiveShadow = true; g.add(chemin);
  await Promise.all(([
    ['mushroom-fairy-house', 1.25, -27, -1.15, .5], ['apple-tree', 1.35, 26, -1.2], ['clothesline', .72, 0, -1.25, 0], ['bush', .36, 12, -.95], ['daisy-patch', .1, -9, -.6], ['tulip', .26, 16, .62, 0], ['tulip', .22, -19, .66, 1],
    ['small-rock-set', .09, 34, .5], ['sunflower', .8, 55, -.8], ['sunflower', .65, 62, -.9], ['oak-tree', 1.5, 78, -1.2], ['forest-mushroom', .22, 68, .55], ['acorn-cottage', 1.25, 110, -1.1, -.3], ['bush', .4, 132, -.9], ['daisy-patch', .1, 96, .6], ['apple-tree', 1.2, 155, -1.2],
    ['tulip', .26, 140, .6], ['small-rock-set', .1, 172, -.7], ['oak-tree', 1.35, 195, -1.15], ['daisy-patch', .12, 210, .6], ['bush', .42, 222, -.9], ['forest-mushroom', .3, 240, -.8], ['apple-tree', 1.3, 262, -1.2], ['sunflower', .75, 285, -.85], ['tulip', .25, 290, .6], ['bush', .4, 305, -1], ['daisy-patch', .1, 318, .6],
  ] as [string, number, number, number, number?][]).map(([f, h, a, z, ry]) => planter(g, f, h, a, z, ry)));
  return g;
}
async function podium() {
  const g = new Group();
  const bas = new Mesh(new CylinderGeometry(.66, .72, .09, 72), mat('#ffffff')); bas.position.y = -.05; bas.receiveShadow = true; g.add(bas);
  return g;
}
const decors = new Map<Decor, Promise<Group>>();
const FAIRE = { salon, planete, podium };
const decorDe = (d: Decor) => { if (!d) return Promise.resolve(null); let p = decors.get(d); if (!p) decors.set(d, p = FAIRE[d]()); return p; };

// ---- Cadrages
function cadrer(s: Scene3D, aspect: number) {
  const z = s.zoom ?? 1; camera.aspect = aspect; camera.fov = 26;
  if (s.decor === 'salon') { const d = Math.max(4.9, 5.4 / aspect); camera.position.set(0, 1.12, d); camera.lookAt(0, .6, 0); }
  else if (s.decor === 'planete') { const d = Math.max(4.5, 5 / aspect); camera.position.set(0, 1.35, d); camera.lookAt(0, .72, 0); }
  else if (s.decor === 'podium') { const d = Math.max(3.85, 3.2 / aspect) / z; camera.position.set(0, 1.02, d); camera.lookAt(0, .68, 0); }
  else { camera.position.set(0, 1, 3.75 / z); camera.lookAt(0, .62, 0); }
  camera.updateProjectionMatrix();
}

// ---- Scènes ouvertes
class Vue implements Vue3D {
  racine = new Group(); joueurs = new Map<string, Joueur>(); visible = true; sale = 3;
  private s: Scene3D = { acteurs: [], decor: null }; private decor: Group | null = null; private demande = 0; private prochain = 3 + Math.random() * 4;
  private vitesse = 0; private tenu = false; private pris: Joueur | null = null; private monde = 0; private marche = false; private oeil: IntersectionObserver;
  constructor(readonly ecran: HTMLCanvasElement) {
    this.racine.visible = false; scene.add(this.racine);
    this.oeil = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) { this.sale = 3; demarrer(); } }); this.oeil.observe(ecran);
  }
  async regler(s: Scene3D) {
    const n = ++this.demande; this.s = s;
    const [decor] = await Promise.all([decorDe(s.decor), ...s.acteurs.map(async (a) => {
      const signature = JSON.stringify([a.look, a.tenue]); let j = this.joueurs.get(a.cle);
      if (!j) {
        const b = await Bonhomme.creer(allureDe(a.look), tenueDe(a.tenue), a.cote);
        if (n !== this.demande || this.joueurs.has(a.cle)) { b.fermer(); return; }
        this.joueurs.set(a.cle, j = { a, b, signature, tour: a.cle === moi ? entier(dit) : distants.get(a.cle) ?? 0, vitesse: 0, repos: 0, pirouette: 0 }); this.racine.add(b.groupe);
      } else if (j.signature !== signature) { j.signature = signature; await j.b.habiller(allureDe(a.look), tenueDe(a.tenue)); }
      j.a = a; j.b.dort = !!a.dort;
    })]);
    if (n !== this.demande) return;
    for (const [c, j] of this.joueurs) if (!s.acteurs.some((a) => a.cle === c)) { j.b.fermer(); this.joueurs.delete(c); }
    this.decor = decor; this.sale = 3; vif = performance.now() + 2500; demarrer();
  }
  jouer(c: string, g: Geste) {
    // Un tour complet, vite fait, qui finit toujours de face.
    const qui = this.joueurs.get(c);
    if (g === 'tour' && !calme.matches) { if (qui) { qui.vitesse = 0; qui.tour = entier(qui.tour); qui.pirouette = 1; } g = 'jump'; }
    if (!calme.matches) qui?.b.jouer(g as Exclude<Geste, 'tour'>); vif = performance.now() + 2500; this.sale = 3; demarrer(); }
  sous(x: number) {
    let mieux: string | null = null, d = .24; cadrer(this.s, this.ecran.width / this.ecran.height); camera.updateMatrixWorld();
    for (const [c, j] of this.joueurs) { const e = Math.abs((new Vector3(j.b.groupe.position.x, .6, j.b.groupe.position.z).project(camera).x + 1) / 2 - x); if (e < d) { d = e; mieux = c; } }
    return mieux;
  }
  prendre(x: number) {
    const l = [...this.joueurs.values()];
    const cote = (j: Joueur) => Math.abs((j.a.x ?? 0) - (x - .5));
    this.pris = this.s.decor === 'planete' ? null : this.joueurs.get(this.sous(x) ?? '') ?? l.sort((p, q) => cote(p) - cote(q))[0] ?? null;
  }
  glisser(dx: number) {
    this.tenu = true; vif = performance.now() + 3000; this.sale = 3; demarrer();
    if (this.s.decor === 'planete') { this.vitesse = dx * 60; this.monde -= dx * .35; } else if (this.pris) { this.pris.vitesse = dx * 60; this.pris.tour += dx * 5; }
  }
  lacher() { this.tenu = false; if (this.pris) this.pris.repos = 0; this.pris = null; this.sale = 3; demarrer(); }
  fermer() {
    if (this.joueurs.has(moi) && dit !== entier(dit)) raconter(dit = entier(dit));
    this.demande++; this.oeil.disconnect(); this.joueurs.forEach((j) => j.b.fermer()); this.racine.removeFromParent(); vues.delete(this); }
  pas(dt: number) {
    const planete = this.s.decor === 'planete';
    if (!this.tenu) {
      this.vitesse *= Math.exp(-3.2 * dt);
      if (planete) this.monde -= this.vitesse * .35 * dt;
    }
    for (const j of this.joueurs.values()) {
      const loin = distants.get(j.a.cle);
      if (j !== this.pris) {
        if (loin !== undefined) { j.vitesse = 0; j.tour += (loin - j.tour) * (calme.matches ? 1 : Math.min(1, dt * 7)); }
        else { j.vitesse *= Math.exp(-3.2 * dt); j.tour += j.vitesse * 5 * dt; if ((j.repos += dt) > 2.5) j.tour += (entier(j.tour) - j.tour) * Math.min(1, dt * 3); }
      }
      if (!planete && j.a.cle === moi && Math.abs(j.tour - dit) > .015) raconter(dit = j.tour);
      if (j.pirouette > 0) j.pirouette = Math.max(0, j.pirouette - dt / .75);
    }
    const court = planete && Math.abs(this.vitesse) > .12;
    if (court !== this.marche) { this.marche = court; for (const j of this.joueurs.values()) j.b.jouer(court ? 'run' : 'idle'); }
    if ((this.prochain -= dt) < 0 && !court) { this.prochain = 6 + Math.random() * 7; const l = [...this.joueurs.values()].filter((j) => !j.a.dort); l[Math.floor(Math.random() * l.length)]?.b.jouer('wave'); }
    for (const j of this.joueurs.values()) {
      const vise = court ? -Math.sign(this.vitesse) * 1.25 : (j.a.ry ?? 0) + j.tour + j.pirouette ** 3 * -T2;
      const g = j.b.groupe; g.position.x = j.a.x ?? 0; g.position.z = this.s.decor === 'salon' ? .3 : planete ? .12 : 0;
      if (planete) g.position.y = Math.sqrt(R * R - g.position.x ** 2) - R; else g.position.y = 0;
      g.rotation.y += (vise - g.rotation.y) * (court || planete ? Math.min(1, dt * 9) : 1);
      j.b.avancer(calme.matches ? (this.sale > 0 ? .4 : 0) : dt);
    }
  }
  dessiner() {
    const l = Math.round(this.ecran.clientWidth * finesse), h = Math.round(this.ecran.clientHeight * finesse);
    if (!l || !h) return;
    preparer(l, h);
    this.racine.visible = true; if (this.decor) { scene.add(this.decor); if (this.decor.name) this.decor.rotation.z = this.monde; }
    st.sol.visible = this.s.decor !== 'salon' && this.s.decor !== 'planete';
    cadrer(this.s, l / h); rendu.render(scene, camera);
    this.racine.visible = false; this.decor?.removeFromParent();
    if (this.ecran.width !== l || this.ecran.height !== h) { this.ecran.width = l; this.ecran.height = h; }
    const x = this.ecran.getContext('2d')!; x.clearRect(0, 0, l, h); x.drawImage(toile, 0, toile.height - h, l, h, 0, 0, l, h);
    if (this.joueurs.size >= this.s.acteurs.length) this.ecran.classList.add('pret');
  }
}
function preparer(l: number, h: number) {
  // La toile ne fait que grandir : la redimensionner à chaque scène coûterait cher.
  if (toile.width < l || toile.height < h) rendu.setSize(Math.max(l, toile.width), Math.max(h, toile.height), false);
  rendu.setViewport(0, 0, l, h); rendu.setScissor(0, 0, l, h); rendu.setScissorTest(true);
}

const vues = new Set<Vue>();
/** Jusqu'à quand on dessine à pleine cadence ; au repos, 30 images par seconde suffisent et la batterie dure. */
let vif = 0;
export function ouvrir(ecran: HTMLCanvasElement): Vue3D { const v = new Vue(ecran); vues.add(v); return v; }

let image = 0, avant = 0;
function boucle(t: number) {
  image = 0;
  const presse = t < vif;
  if (!presse && t - avant < 30) { demarrer(); return; }
  const dt = Math.min(.05, (t - avant) / 1000 || .016); const ecart = t - avant; avant = t;
  if (document.hidden) return;
  let actif = false;
  // Une fête ou l'ouverture cache tout le reste : inutile de dessiner dessous.
  const devant = document.querySelector('.lancement:not(.sort)') ?? document.querySelector('.fete');
  for (const v of vues) {
    if (!v.visible) continue;
    if (devant && v.sale <= 0 && !devant.contains(v.ecran) && v.ecran.classList.contains('pret')) { actif = true; continue; }
    if (calme.matches && v.sale <= 0) continue;
    v.pas(dt); v.dessiner(); v.sale--; actif = true;
  }
  // Téléphone un peu juste : on baisse la finesse avant de saccader.
  if (actif && presse && ecart < 400) { lent = ecart > 30 ? lent + 1 : Math.max(0, lent - .5); if (lent > 40) { lent = 0; if (finesse > 1) finesse = Math.max(1, finesse - .35); else if (cle.shadow.mapSize.x > 1024) { cle.shadow.mapSize.set(1024, 1024); cle.shadow.map?.dispose(); cle.shadow.map = null; } } }
  if (actif) demarrer();
}
function demarrer() { if (!image) image = requestAnimationFrame(boucle); }
const redessiner = () => { for (const v of vues) v.sale = 3; demarrer(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) redessiner(); });
toile.addEventListener('webglcontextrestored', redessiner);

// ---- Portraits : une photo gardée pour les listes et les cartes
const photos = new Map<string, Promise<string>>();
let modele: Promise<Bonhomme> | null = null;
let file: Promise<unknown> = Promise.resolve();
export function portrait(look: Look, tenue: Tenue, cadre: 'buste' | 'pied', dort = false): Promise<string> {
  const cle = JSON.stringify([look, tenue, cadre, dort]);
  let p = photos.get(cle);
  if (!p) {
    if (photos.size > 80) photos.delete(photos.keys().next().value!);
    p = file.then(() => photographier(look, tenue, cadre, dort)); photos.set(cle, p);
    file = p.catch(() => photos.delete(cle));
  }
  return p;
}
async function photographier(look: Look, tenue: Tenue, cadre: 'buste' | 'pied', dort: boolean) {
  const { compagnon: _c, ...porte } = tenue;
  const b = await (modele ??= Bonhomme.creer(allureDe(look), {}));
  await b.habiller(allureDe(look), tenueDe(porte)); b.dort = dort;
  const T = cadre === 'buste' ? 176 : 256; const grand = T * 1.5;
  preparer(grand, grand); scene.add(b.groupe); b.groupe.rotation.y = .28; b.jouer('idle', 0); for (let i = 0; i < 4; i++) b.avancer(.4);
  st.sol.visible = false; camera.aspect = 1; camera.fov = 20;
  if (cadre === 'buste') { camera.position.set(0, 1, 2.75); camera.lookAt(0, .95, 0); } else { camera.position.set(0, .9, 3.75); camera.lookAt(0, .63, 0); }
  if (porte.personnage) {
    // Chaque personnage a ses proportions : on cadre sur lui.
    b.groupe.updateMatrixWorld(true); const c = new Box3().setFromObject(b.groupe.children.find((o) => o.userData.perso)!), t = c.getSize(new Vector3());
    const cote = cadre === 'buste' ? Math.max(t.y * .66, t.x * .8) : Math.max(t.x, t.y) * 1.06, y = cadre === 'buste' ? c.max.y - cote * .47 : (c.min.y + c.max.y) / 2, x = (c.min.x + c.max.x) / 2;
    camera.position.set(x, y + .05, cote / 2 / Math.tan(Math.PI / 18) + t.z * .3); camera.lookAt(x, y, 0);
  }
  camera.updateProjectionMatrix(); rendu.render(scene, camera); b.groupe.removeFromParent();
  const c = document.createElement('canvas'); c.width = c.height = T; const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  x.drawImage(toile, 0, toile.height - grand, grand, grand, 0, 0, T, T);
  return c.toDataURL('image/webp', .9);
}
