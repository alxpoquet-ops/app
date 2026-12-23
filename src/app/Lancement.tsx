import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import balai from './marque/balai.webp';
import calecon from './marque/calecon.webp';
import elle from './marque/elle.webp';
import lui from './marque/lui.webp';

// Largeur de chaque lettre de Lilita One, pour 100 de haut.
const LARGEURS: Record<string, number> = { C: 56, A: 65, L: 43, E: 49, Ç: 55, O: 70, N: 65, B: 59, I: 43, '&': 67 };
const MOTS = ['CALEÇON', '&BALAI'];

/** Un mot en lettres séparées : le contour dessous, la couleur dessus, pour que les lettres puissent sauter une à une. */
function Mot({ mot, rang }: { mot: string; rang: number }) {
  return (
    <span class={`logo-mot m${rang}`}>
      {['contour', 'plein'].map((couche) => (
        <span key={couche} class={couche}>
          {[...mot].map((l, i) => {
            const w = LARGEURS[l] + 6; const milieu = i - (mot.length - 1) / 2;
            return (
              <span key={i} class={l === '&' ? 'et' : ''} style={{ width: `${w / 100}em`, transform: `translateY(${(milieu * milieu * (rang ? -.004 : .007)).toFixed(3)}em) rotate(${(milieu * (rang ? -.7 : 1.5)).toFixed(1)}deg)` }}>
                <svg viewBox={`-20 -20 ${w + 40} 150`} style={{ width: `${(w + 40) / 100}em`, animationDelay: `${(.3 + rang * .25 + i * .055).toFixed(3)}s` }}><text x={w / 2} y="86" text-anchor="middle">{l}</text></svg>
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
/** Le logo. `anime` : le balai passe, les lettres sautent, le caleçon tombe. */
export function Logo({ taille, anime }: { taille: number | string; anime?: boolean }) {
  return (
    <span class={`logo ${anime ? 'anime' : ''}`} style={{ fontSize: typeof taille === 'number' ? `${taille}px` : taille }} role="img" aria-label="Caleçon & Balai">
      <span class="logo-embleme" aria-hidden="true"><span class="logo-balai"><img src={balai} alt="" /></span><span class="logo-calecon"><img src={calecon} alt="" /></span></span>
      <span class="logo-texte" aria-hidden="true">{MOTS.map((m, i) => <Mot key={m} mot={m} rang={i} />)}</span>
    </span>
  );
}

const PHRASES: [number, string][] = [[0, 'On cherche le balai…'], [22, 'On repasse le caleçon…'], [46, 'On secoue le tapis…'], [70, 'On fait mousser…'], [97, 'C’est tout propre !']];
/** Au-delà, on ouvre quand même : l'appli sait dire elle-même ce qui manque. */
const PATIENCE = 8_000;

/** Où en est vraiment l'ouverture, de 0 à 100 : l'écran, le moteur 3D, chaque modèle, puis la première image. */
async function suivre(): Promise<() => number> {
  let police = 0, moteur = 0; let avancee: (() => [number, number]) | null = null;
  void document.fonts.ready.then(() => { police = 8; });
  void import('./trois/bonhomme').then((m) => { moteur = 17; avancee = m.avancee; }).catch(() => undefined);
  return () => {
    const attend = document.querySelector('.attente') || [...document.querySelectorAll('.scene3d')].some((s) => !s.querySelector('canvas.pret, .panne'));
    if (!attend && document.querySelector('#app')?.childElementCount) return 100;
    const [faits, demandes] = avancee?.() ?? [0, 0];
    return 8 + police + moteur + 62 * faits / Math.max(demandes, 22);
  };
}

function Lancement({ fini }: { fini: () => void }) {
  const [n, setN] = useState(0); const [sort, setSort] = useState(false);
  const calme = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches).current;
  useEffect(() => {
    let image = 0, d = 0, arret = false, avant = performance.now(); const debut = performance.now(); const mini = calme ? 500 : 2600;
    void suivre().then((ou) => {
      const pas = () => {
        if (arret) return;
        const ici = performance.now(); const dt = Math.min(250, ici - avant); avant = ici; const t = ici - debut; const vise = Math.min(t > PATIENCE ? 100 : ou(), 100 * t / mini);
        if (vise > d) d = Math.min(vise, d + Math.max(dt * .03, (vise - d) * (1 - Math.exp(-dt / 110))));
        setN(Math.floor(d + .01));
        if (d >= 99.9) { setTimeout(() => setSort(true), calme ? 60 : 480); setTimeout(fini, calme ? 260 : 1250); return; }
        image = requestAnimationFrame(pas);
      };
      pas();
    });
    return () => { arret = true; cancelAnimationFrame(image); };
  }, []);
  return (
    <div class={`lancement ${sort ? 'sort' : ''}`}>
      <span class="colline" />
      {Array.from({ length: 11 }, (_, i) => <i key={i} class="savon" style={{ left: `${(i * 41 + 6) % 98}%`, width: `${14 + (i * 13) % 30}px`, height: `${14 + (i * 13) % 30}px`, animationDelay: `${-(i * 1.7) % 8}s`, animationDuration: `${6 + (i % 4) * 1.3}s` }} />)}
      <Logo taille="min(19.5vw, 90px, 11vh)" anime />
      <div class="jauge-zone">
        <div class="piste" style={{ transform: `translateX(${n}%)` }}><span class="coureur elle"><img src={elle} alt="" /></span><span class="coureur"><img src={lui} alt="" /></span></div>
        <div class="jauge" role="progressbar" aria-label="Ouverture de l’appli" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}><span class="mousse" style={{ transform: `translateX(${n - 100}%)` }}><i /></span></div>
        <p><span>{PHRASES.filter(([s]) => n >= s).at(-1)![1]}</span><b>{n} %</b></p>
      </div>
      <span class="ecume" />
    </div>
  );
}

export function lancer() {
  const ou = document.getElementById('lancement'); if (!ou) return;
  render(<Lancement fini={() => { render(null, ou); ou.remove(); }} />, ou);
}
