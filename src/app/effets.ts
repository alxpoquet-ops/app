/** Les effets par-dessus l'appli : bulles, confettis, étoiles, et les bulles gagnées qui volent jusqu'à la bourse. */
import type { Humeur } from '../partage/types';
import { son } from './sons';

const calme = matchMedia('(prefers-reduced-motion: reduce)');
const COULEURS = ['#FFC83D', '#FF8A7A', '#5B9BFF', '#6DD88C', '#C9A7F5', '#FFFFFF'];
type Genre = 'anneau' | 'bulle' | 'confetti' | 'etoile' | 'coeur' | 'poudre' | 'texte';
interface Grain {
  g: Genre; x: number; y: number; vx: number; vy: number; r: number; a: number; va: number; age: number; vie: number; c: string; poids: number;
  texte?: string; vol?: { x: number; y: number; dx: number; dy: number; attente: number; fini?: () => void };
}
const MAX = 220;
let grains: Grain[] = [];
let toile: HTMLCanvasElement | null = null;
let image = 0;
let avant = 0;
const au = (min: number, max: number) => min + Math.random() * (max - min);

/** Le dernier endroit touché : les effets partent de là. */
let doigt = { x: innerWidth / 2, y: innerHeight * .6, quand: 0 };
addEventListener('pointerdown', (e) => {
  doigt = { x: e.clientX, y: e.clientY, quand: performance.now() };
  if (!(e.target as Element | null)?.closest?.('a, button')) return;
  semer([grain({ g: 'anneau', x: e.clientX, y: e.clientY, r: 40, vie: .4, poids: 0, c: '#FFC83D' }), ...Array.from({ length: 5 }, () => grain({ g: 'poudre', x: e.clientX, y: e.clientY, vx: au(-150, 150), vy: au(-190, 40), r: au(2, 4), vie: au(.3, .5) }))]);
}, { capture: true, passive: true });
const depart = () => (performance.now() - doigt.quand < 6000 ? doigt : { x: innerWidth / 2, y: innerHeight * .55 });
export const milieu = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

function semer(l: Grain[]) {
  if (calme.matches || document.hidden) return;
  grains = [...grains, ...l].slice(-MAX);
  if (!toile) { toile = document.createElement('canvas'); toile.className = 'effets'; toile.setAttribute('aria-hidden', 'true'); document.body.appendChild(toile); }
  const d = Math.min(2, devicePixelRatio || 1);
  if (toile.width !== Math.round(innerWidth * d) || toile.height !== Math.round(innerHeight * d)) { toile.width = Math.round(innerWidth * d); toile.height = Math.round(innerHeight * d); }
  if (!image) { avant = performance.now(); image = requestAnimationFrame(boucle); }
}
const grain = (p: Partial<Grain> & Pick<Grain, 'g' | 'x' | 'y'>): Grain => ({ vx: 0, vy: 0, r: 8, a: au(0, 6.3), va: au(-7, 7), age: 0, vie: 1, c: COULEURS[Math.floor(Math.random() * COULEURS.length)], poids: 900, ...p });

/** Une petite explosion à l'endroit touché. */
export function eclater({ x, y }: { x: number; y: number } = depart(), n = 18, genres: Genre[] = ['bulle', 'etoile', 'confetti'], force = 1, rayon = 0) {
  semer(Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + au(-.2, .2), v = au(140, 380) * force; const g = genres[i % genres.length];
    return grain({ g, x: x + Math.cos(a) * rayon, y: y + Math.sin(a) * rayon, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 130, r: g === 'bulle' ? au(5, 13) : au(5, 9), vie: g === 'coeur' ? au(1, 1.7) : au(.6, 1.15), poids: g === 'bulle' ? 60 : g === 'coeur' ? -90 : 900 });
  }));
}
/** Des confettis qui tombent sur tout l'écran, pour les grands moments. */
export function pluie(n = 110) {
  semer(Array.from({ length: n }, (_, i) => grain({ g: i % 6 ? 'confetti' : 'etoile', x: au(0, innerWidth), y: au(-innerHeight * .7, -10), vx: au(-40, 40), vy: au(130, 330), r: au(5, 10), vie: au(2.6, 4), poids: 130 })));
}
/** Un bulloji part ou arrive : des cœurs pour un câlin, des étoiles pour un waouh… */
const SALUTS: Partial<Record<Humeur, Genre[]>> = { love: ['coeur', 'coeur', 'bulle'], clin: ['coeur', 'etoile'], wow: ['etoile', 'confetti'], dodo: ['bulle'], grr: ['etoile', 'poudre'] };
export const saluer = (h: Humeur, ou?: { x: number; y: number }, n = 14) => eclater(ou, n, SALUTS[h] ?? ['bulle', 'etoile'], n > 20 ? 1.3 : .8);
export const poudre = (x: number, y: number) => semer(Array.from({ length: 3 }, () => grain({ g: 'poudre', x: x + au(-14, 14), y: y + au(-10, 10), vx: au(-90, 90), vy: au(-150, 10), r: au(2, 5), vie: au(.35, .7), c: Math.random() < .5 ? '#2F6BE0' : '#8FB8FF' })));

/** Les tâches cochées à la suite font une série, et la fête grandit. */
let serie = 0;
let derniere = 0;
/** Une tâche cochée : la fête est là, les points attendent la validation. */
export function cocher() {
  serie = performance.now() - derniere < 60_000 ? serie + 1 : 1; derniere = performance.now();
  son(serie > 1 ? 'serie' : 'gain');
  const de = { ...depart() };
  eclater(de, Math.min(48, 14 + serie * 8), undefined, Math.min(1.7, .95 + serie * .12));
  grains = grains.filter((g) => g.g !== 'texte');
  if (serie > 1) semer([grain({ g: 'texte', x: innerWidth / 2, y: de.y > 190 ? de.y - 88 : de.y + 96, vy: -95, poids: 0, vie: 1.5, r: 54, texte: `Série x${serie} !`, c: '#C4371F' })]);
  else semer([grain({ g: 'texte', x: Math.max(70, Math.min(innerWidth - 70, de.x)), y: Math.max(70, de.y - 26), vy: -95, poids: 0, vie: 1.25, texte: 'Bravo !', c: '#1F2547' })]);
  if (serie > 2) pluie(Math.min(120, serie * 22));
}
/** Les points arrivent : ils sautent, et les bulles volent jusqu'à la bourse. */
export function gagner(points: number, bulles: number) {
  son('gain');
  const de = { ...depart() };
  eclater(de, 26);
  grains = grains.filter((g) => g.g !== 'texte');
  semer([grain({ g: 'texte', x: Math.max(48, Math.min(innerWidth - 48, de.x)), y: Math.max(70, de.y - 26), vy: -95, poids: 0, vie: 1.25, r: 54, texte: `+${points}`, c: '#1F2547' })]);
  const bourse = document.querySelector('[data-bourse]');
  if (!bulles || !bourse) return;
  const n = Math.min(12, 3 + Math.round(bulles / 6)); const but = milieu(bourse);
  semer(Array.from({ length: n }, (_, i) => grain({ g: 'bulle', ...de, r: au(7, 11), vie: 9, poids: 0,
    vol: { x: de.x, y: de.y, dx: au(-120, 120), dy: au(-90, 60), attente: .15 + i * .055, fini: i === n - 1 ? () => { bourse.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320 }); } : undefined }, vx: but.x, vy: but.y })));
}

/** L'habit acheté s'envole vers la garde-robe. */
export function envoler(de: Element | null, vers: Element | null) {
  const image = de?.querySelector('img');
  if (!image || !vers || calme.matches) return;
  const a = image.getBoundingClientRect(), b = milieu(vers); const x = b.x - a.left - a.width / 2, y = b.y - a.top - a.height / 2;
  const copie = image.cloneNode() as HTMLImageElement;
  Object.assign(copie.style, { position: 'fixed', zIndex: '41', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, pointerEvents: 'none' });
  document.body.appendChild(copie);
  copie.animate([{ transform: 'none' }, { transform: `translate(${x * .4}px, ${y * .5 - 70}px) scale(1.9) rotate(-14deg)`, offset: .45 }, { transform: `translate(${x}px, ${y}px) scale(.25) rotate(20deg)` }], { duration: 850, easing: 'ease-in-out' })
    .finished.catch(() => undefined).then(() => { copie.remove(); eclater(b, 16, ['etoile', 'bulle'], .7); vers.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 340 }); });
}

function dessiner(x: CanvasRenderingContext2D, p: Grain, fin: number) {
  x.globalAlpha = fin; x.translate(p.x, p.y);
  if (p.g === 'texte') {
    const e = p.age < .16 ? .4 + (p.age / .16) * .85 : Math.max(1, 1.25 - (p.age - .16) * 2);
    x.scale(e, e); x.font = `400 ${p.r > 40 ? 52 : 36}px 'Lilita One', sans-serif`; x.textAlign = 'center'; x.lineJoin = 'round'; x.lineWidth = 9; x.strokeStyle = '#fff'; x.strokeText(p.texte!, 0, 0); x.fillStyle = p.c; x.fillText(p.texte!, 0, 0);
  } else if (p.g === 'anneau') {
    const k = p.age / p.vie; x.beginPath(); x.arc(0, 0, 8 + p.r * k, 0, 7); x.lineWidth = 6 * (1 - k); x.strokeStyle = p.c; x.stroke();
  } else if (p.g === 'bulle') {
    x.beginPath(); x.arc(0, 0, p.r, 0, 7); x.fillStyle = 'rgba(143,211,247,.75)'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#2F6BE0'; x.stroke();
    x.beginPath(); x.arc(-p.r * .32, -p.r * .34, p.r * .24, 0, 7); x.fillStyle = '#fff'; x.fill();
  } else {
    x.rotate(p.a); x.fillStyle = p.c;
    if (p.g === 'confetti') { x.scale(1, Math.cos(p.age * 9 + p.r)); x.fillRect(-p.r * .75, -p.r * .45, p.r * 1.5, p.r * .9); }
    else if (p.g === 'coeur') { const r = p.r * 1.25; x.rotate(-p.a + Math.sin(p.age * 5 + p.a) * .35); x.fillStyle = '#FF6B7F'; x.beginPath(); x.moveTo(0, r); x.bezierCurveTo(-r * 1.5, -r * .1, -r * .8, -r * 1.15, 0, -r * .4); x.bezierCurveTo(r * .8, -r * 1.15, r * 1.5, -r * .1, 0, r); x.fill(); }
    else if (p.g === 'etoile') { x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? p.r * .45 : p.r; const a = (i / 10) * Math.PI * 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill(); }
    else { x.beginPath(); x.arc(0, 0, p.r, 0, 7); x.fill(); }
  }
}
function boucle(t: number) {
  const dt = Math.min(.05, (t - avant) / 1000); avant = t;
  const x = toile!.getContext('2d')!; const d = toile!.width / innerWidth;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, toile!.width, toile!.height);
  grains = grains.filter((p) => {
    p.age += dt; p.a += p.va * dt;
    if (p.vol) {
      const k = (p.age - p.vol.attente) / .62; const u = Math.max(0, k);
      if (u >= 1) { p.vol.fini?.(); return false; }
      const e = u * u * (3 - 2 * u); const c = Math.sin(u * Math.PI);
      p.x = p.vol.x + (p.vx - p.vol.x) * e + p.vol.dx * c; p.y = p.vol.y + (p.vy - p.vol.y) * e + p.vol.dy * c;
      if (k < 0) return true;
    } else {
      if (p.age > p.vie) return false;
      const frein = Math.exp(-(p.g === 'bulle' ? 2.6 : 1.1) * dt);
      p.vx *= frein; p.vy = p.vy * frein + p.poids * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.g === 'texte') p.vy = -95 * Math.max(0, 1 - p.age);
      if (p.y > innerHeight + 30) return false;
    }
    x.setTransform(d, 0, 0, d, 0, 0);
    dessiner(x, p, p.vol ? 1 : Math.min(1, (p.vie - p.age) / (p.vie * .35)));
    return true;
  });
  image = grains.length ? requestAnimationFrame(boucle) : 0;
  if (!image) { toile!.remove(); toile = null; }
}
