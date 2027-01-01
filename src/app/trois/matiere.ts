/** Matières des habits : couleur, motif dessiné à même le tissu, et souplesse (le tissu traîne un peu derrière le mouvement). */
import { Color, DoubleSide, MeshDepthMaterial, MeshPhysicalMaterial, type MeshStandardMaterial, RGBADepthPacking, Vector3, type Material, type WebGLProgramParametersWithUniforms } from 'three';

import type { Motif } from '../../partage/garderobe';

const MOTIFS: Motif[] = ['uni', 'raies', 'larges', 'pois', 'carreaux', 'coeurs', 'etoiles', 'fleurs'];
/** Le retard du tissu, partagé par toute une pièce : décalage, torsion, et temps pour l'ondulation. */
export interface Elan { traine: { value: Vector3 }; torsion: { value: number }; temps: { value: number }; remous: { value: number }; pop: { value: number } }
export const elanNeuf = (): Elan => ({ traine: { value: new Vector3() }, torsion: { value: 0 }, temps: { value: 0 }, remous: { value: 0 }, pop: { value: 0 } });

const SOUPLE_DECL = `
attribute float souple; attribute float bras; varying float vBras; uniform vec3 uTraine; uniform float uTorsion, uTemps, uRemous, uCligne, uOeil, uRentre, uPop; varying vec3 vRepos; varying vec3 vNRepos;`;
const SOUPLE = `
#include <skinning_vertex>
{ float w = souple;
  transformed += uTraine * w + vec3(transformed.z, 0.0, -transformed.x) * uTorsion * w;
  transformed += vec3(sin(uTemps*2.1 + position.y*16.0 + position.x*5.0), 0.0, cos(uTemps*1.7 + position.y*13.0 + position.x*9.0)) * uRemous * w; }`;
const MOTIF = `
varying vec3 vRepos; varying vec3 vNRepos; varying float vBras; uniform int uMotif; uniform vec3 uCouleur2; uniform float uGrain; uniform int uDessous; uniform vec3 uCouleurDessous;
float aa(float d){ float f = fwidth(d) + 1e-5; return 1.0 - smoothstep(-f, f, d); }
float coeur(vec2 p){ p.y += .32; p.x = abs(p.x); if (p.y + p.x > 1.0) return length(p - vec2(.25,.75)) - .3535; vec2 a = p - vec2(0.,1.), b = p - .5*max(p.x+p.y, 0.); return sqrt(min(dot(a,a), dot(b,b))) * sign(p.x - p.y); }
float etoile(vec2 p){ float a = atan(p.x, p.y), r = length(p); float k = 6.2831853/5.0; a = abs(mod(a + k*.5, k) - k*.5); return r*cos(a*.55+.0) - mix(.62, .27, a/(k*.5)); }
float motif(vec2 p){
  if (uMotif == 1) return aa(abs(fract(p.y) - .5) - .2);
  if (uMotif == 2) return aa(abs(fract(p.y*.5) - .5) - .25);
  vec2 q = p; float rang = floor(q.y); q.x += .5*mod(rang, 2.0); vec2 c = (fract(q) - .5)*2.0;
  if (uMotif == 3) return aa(length(c) - .42);
  if (uMotif == 4) { float x = aa(abs(fract(p.x*.5)-.5)-.25), y = aa(abs(fract(p.y*.5)-.5)-.25); return (x + y)*.5; }
  if (uMotif == 5) return aa(coeur(c*1.45));
  if (uMotif == 6) return aa(etoile(c*1.05));
  if (uMotif == 7) { float a = atan(c.y, c.x); float r = length(c); return aa(r - .4 - .14*cos(a*5.0)) * (1.0 - aa(r - .17)); }
  return 0.0; }`;
const PEINDRE = `
#include <color_fragment>
{ vec3 n = abs(vNRepos); vec2 p = (n.x > n.z*1.15 && n.x > n.y) ? vRepos.zy : vRepos.xy;
  if (uMotif > 0) diffuseColor.rgb = mix(diffuseColor.rgb, uCouleur2, motif(p * uGrain));
  if (uDessous > 0) {
    float y = vRepos.y, x = abs(vRepos.x), z = vRepos.z;
    float d = max(max((uDessous == 1 ? .196 : .236) - y, y - .345), x - .19);
    if (uDessous == 2) {
      float haut = .565 - .055*smoothstep(.075, .0, x) * step(0.0, z);
      float corps = max(max(.33 - y, y - haut), x - mix(.2, .112, smoothstep(.46, .53, y)));
      float bretelle = max(max(abs(x - .068) - .013, y - .66), .5 - y);
      d = min(d, max(min(corps, bretelle), (vBras - .5) * .06));
    }
    float k = aa(d); float bord = k * max(1.0 - aa(d + .0075), aa(abs(y - .342) - .0035));
    diffuseColor.rgb = mix(diffuseColor.rgb, uCouleurDessous, k);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), bord * .75);
  } }`;

export interface Teinture { couleur: string; motif?: Motif; couleur2?: string; grain?: number; sur?: string }
type Uniformes = Record<string, { value: unknown }>;

export function matiere(source: Material, t: Teinture, elan: Elan): MeshPhysicalMaterial {
  const o = source as MeshPhysicalMaterial;
  const nom = o.name;
  const m = new MeshPhysicalMaterial({
    name: nom, color: t.couleur, roughness: o.roughness, metalness: o.metalness, side: DoubleSide,
    emissive: o.emissive?.clone() ?? new Color(0), emissiveIntensity: o.emissiveIntensity ?? 1,
  });
  if (nom === 'primary' || nom === 'secondary') { m.sheen = 0.22; m.sheenRoughness = 0.6; m.sheenColor = new Color(t.couleur).lerp(new Color('#ffffff'), 0.5); }
  if (nom === 'skin') { m.sheen = 0.18; m.sheenRoughness = 0.5; m.sheenColor = new Color('#ff8a66'); m.roughness = 0.62; }
  if (nom === 'hair') { m.roughness = 0.42; m.clearcoat = 0.25; m.clearcoatRoughness = 0.45; }
  if (nom === 'eyes' || nom === 'fix_dark') { m.clearcoat = 1; m.clearcoatRoughness = 0.05; }
  const u: Uniformes = {
    uMotif: { value: nom === (t.sur ?? 'primary') ? MOTIFS.indexOf(t.motif ?? 'uni') : 0 }, uCouleur2: { value: new Color(t.couleur2 ?? '#ffffff') }, uGrain: { value: t.grain ?? 22 },
    uDessous: { value: 0 }, uCouleurDessous: { value: new Color('#ffffff') }, uCligne: { value: 0 }, uOeil: { value: 0 }, uRentre: { value: 0 },
  };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    assouplir(s, elan, u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${MOTIF}`).replace('#include <color_fragment>', PEINDRE);
  };
  m.customProgramCacheKey = () => 'calecon-tissu';
  return m;
}
function assouplir(s: WebGLProgramParametersWithUniforms, e: Elan, u: Uniformes) {
  Object.assign(s.uniforms, u, { uTraine: e.traine, uTorsion: e.torsion, uTemps: e.temps, uRemous: e.remous, uPop: e.pop });
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${SOUPLE_DECL}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += normal * uPop;
      vBras = bras;
      vRepos = position; vNRepos = normal;
      transformed.y = mix(transformed.y, uOeil, uCligne);
      transformed -= normal * uRentre * smoothstep(.33, .38, position.y) * (1.0 - smoothstep(.54, .6, position.y)) * step(abs(position.x), .17);`)
    .replace('#include <skinning_vertex>', SOUPLE);
}
/** Objet peint : on tourne toute la palette, ou on le coule dans l'or. */
export function repeindre(source: Material, vire = 0, or = false) {
  const m = (source as MeshStandardMaterial).clone(); m.userData.neuf = true;
  if (or) { m.color.set('#FFC23A'); m.metalness = 1; m.roughness = .28; m.metalnessMap = m.roughnessMap = null; m.map = null; m.envMapIntensity = 2.6; return m; }
  const a = (vire * Math.PI) / 180;
  m.onBeforeCompile = (s) => {
    s.uniforms.uVire = { value: a };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uVire;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 k = vec3(.57735); vec3 v = pow(max(diffuseColor.rgb, vec3(0.)), vec3(1./2.2)); float l = dot(v, vec3(.299,.587,.114));
          v = v*cos(uVire) + cross(k, v)*sin(uVire) + k*dot(k, v)*(1.-cos(uVire)); v += l - dot(v, vec3(.299,.587,.114)); diffuseColor.rgb = pow(clamp(v, 0., 1.), vec3(2.2)); }`);
  };
  m.customProgramCacheKey = () => 'calecon-vire';
  return m;
}
/** Un dragon d'une autre couleur : seules les écailles turquoise changent, le ventre et les cornes restent. */
export function repeindreEcailles(source: Material, couleur: string) {
  const m = (source as MeshStandardMaterial).clone(); m.userData.neuf = true;
  const n = parseInt(couleur.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => x / 255);
  m.onBeforeCompile = (s) => {
    s.uniforms.uEcailles = { value: c };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uEcailles;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 v = pow(max(diffuseColor.rgb, vec3(0.)), vec3(1./2.2)); float l = dot(v, vec3(.299,.587,.114)); float w = smoothstep(.0, .11, max(v.b, v.g) - v.r) * smoothstep(.16, .34, l);
          v = mix(v, clamp(uEcailles * (.34 + l * 1.05), 0., 1.), w); diffuseColor.rgb = pow(clamp(v, 0., 1.), vec3(2.2)); }`);
  };
  m.customProgramCacheKey = () => 'famille-ecailles';
  return m;
}
/** L'ombre suit le tissu. */
export function ombreSouple(elan: Elan) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = (s) => assouplir(s, elan, { uCligne: { value: 0 }, uOeil: { value: 0 }, uRentre: { value: 0 } });
  m.customProgramCacheKey = () => 'calecon-ombre';
  return m;
}
