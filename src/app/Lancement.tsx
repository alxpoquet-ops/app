import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import coeur from './marque/coeur.webp';
import bleu from './marque/dragon-bleu.webp';
import rose from './marque/dragon-rose.webp';
import { NOM } from './nom';
import tenue1 from './marque/tenue-1.webp';
import tenue2 from './marque/tenue-2.webp';
import tenue3 from './marque/tenue-3.webp';
import tenue4 from './marque/tenue-4.webp';
import tenue5 from './marque/tenue-5.webp';
import tenue6 from './marque/tenue-6.webp';
import tenue7 from './marque/tenue-7.webp';
import tenue8 from './marque/tenue-8.webp';
import dragon from './marque/tenue-9.webp';
import renard from './marque/tenue-10.webp';
import hibou from './marque/tenue-11.webp';

// Largeur de chaque lettre de Lilita One, pour 100 de haut.
const LARGEURS: Record<string, number> = { A: 65, B: 59, C: 56, D: 62, E: 49, F: 47, G: 62, H: 64, I: 43, J: 46, K: 62, L: 43, M: 91, N: 65, O: 70, P: 57, Q: 71, R: 59, S: 53, T: 50, U: 63, V: 66, W: 95, X: 68, Y: 61, Z: 56, É: 49, È: 49, Ê: 49, Ç: 55, À: 65, '&': 67, '-': 52, "'": 30, ' ': 19 };
/** Le premier mot en haut, le reste dessous. */
const MOTS = [NOM.split(' ')[0], NOM.split(' ').slice(1).join(' ')].filter(Boolean).map((m) => m.toLocaleUpperCase('fr'));

/** Un mot en lettres séparées : le contour dessous, la couleur dessus, pour que les lettres puissent sauter une à une. */
function Mot({ mot, rang }: { mot: string; rang: number }) {
  return (
    <span class={`logo-mot m${rang}`}>
      {['contour', 'plein'].map((couche) => (
        <span key={couche} class={couche}>
          {[...mot].map((l, i) => {
            const w = (LARGEURS[l] ?? 60) + 6; const milieu = i - (mot.length - 1) / 2;
            return (
              <span key={i} style={{ width: `${w / 100}em`, transform: `translateY(${(milieu * milieu * (rang ? -.004 : .007)).toFixed(3)}em) rotate(${(milieu * (rang ? -.7 : 1.5)).toFixed(1)}deg)` }}>
                <svg viewBox={`-20 -20 ${w + 40} 150`} style={{ width: `${(w + 40) / 100}em`, animationDelay: `${(.3 + rang * .25 + i * .055).toFixed(3)}s` }}><text x={w / 2} y="86" text-anchor="middle">{l}</text></svg>
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
/** Le logo. `anime` : les dragons sautent en place, le cœur apparaît, les lettres suivent. */
export function Logo({ taille, anime }: { taille: number | string; anime?: boolean }) {
  return (
    <span class={`logo ${anime ? 'anime' : ''}`} style={{ fontSize: typeof taille === 'number' ? `${taille}px` : taille }} role="img" aria-label={NOM}>
      <span class="logo-embleme" aria-hidden="true"><span class="logo-rose"><img src={rose} alt="" /></span><span class="logo-bleu"><img src={bleu} alt="" /></span><span class="logo-coeur"><img src={coeur} alt="" /></span></span>
      <span class="logo-texte" aria-hidden="true">{MOTS.map((m, i) => <Mot key={m} mot={m} rang={i} />)}</span>
    </span>
  );
}

const PHRASES: [number, string][] = [[0, 'On réveille les dragons…'], [22, 'On brosse les écailles…'], [46, 'On secoue le tapis…'], [70, 'On fait mousser…'], [97, 'C’est tout propre !']];
/** Quelques tenues et personnages de la boutique, qui défilent pendant que ça charge. */
const TENUES = [tenue1, dragon, tenue2, tenue3, renard, tenue4, tenue5, hibou, tenue6, tenue7, tenue8];
/** Durée d'une tenue au centre, en secondes. */
const POSE = .95;
/** Le temps de voir passer quelques tenues, même quand tout est déjà prêt. */
const DUREE_MINI = 5_000;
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
    let image = 0, d = 0, arret = false, avant = performance.now(); const debut = performance.now();
    void suivre().then((ou) => {
      const pas = () => {
        if (arret) return;
        const ici = performance.now(); const dt = Math.min(250, ici - avant); avant = ici; const t = ici - debut; const vise = Math.min(t > PATIENCE ? 100 : ou(), 100 * t / DUREE_MINI);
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
      <Logo taille="min(17vw, 80px, 8.4vh)" anime />
      <div class="defile" aria-hidden="true">{TENUES.map((src, i) => <span key={src} style={{ animationDuration: `${TENUES.length * POSE}s`, animationDelay: `${((i - 1.55 - TENUES.length) * POSE).toFixed(3)}s` }}><img src={src} alt="" /></span>)}</div>
      <div class="jauge-zone">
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
