import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { habitDe } from '../partage/garderobe';
import type { Look, Membre, Tenue } from '../partage/types';
import { px } from './dessin';
import { montrerGeste } from './direct';
import type { Acteur, Decor, Geste, Vue3D } from './trois/plateau';

// Le moteur 3D arrive après le premier affichage : l'appli s'ouvre sans l'attendre.
const moteur = () => import('./trois/plateau');
const GESTES: Geste[] = ['wave', 'jump'];

/** Une scène 3D vivante. Toucher un personnage le fait réagir, glisser le fait tourner. */
export function Scene({ acteurs, decor = null, zoom, classe = '', nom, humeur, children }: {
  acteurs: Acteur[]; decor?: Decor; zoom?: number; classe?: string; nom: string;
  /** Change de valeur pour déclencher un geste : { n, cle, geste }. */
  humeur?: { n: number | string; cle?: string; geste: Geste }; children?: ComponentChildren;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const vue = useRef<Vue3D | null>(null);
  const [panne, setPanne] = useState(false);
  const tour = useRef(0);
  const doigt = useRef<{ x: number; y: number; dernier: number; bouge: boolean } | null>(null);
  const derniers = useRef(acteurs); derniers.current = acteurs;
  const regler = () => vue.current?.regler({ acteurs: derniers.current, decor, zoom }).catch(() => setPanne(true));
  useEffect(() => {
    let parti = false;
    moteur().then((m) => { if (parti || !ref.current) return; vue.current = m.ouvrir(ref.current); return regler(); }).catch(() => setPanne(true));
    return () => { parti = true; vue.current?.fermer(); vue.current = null; };
  }, []);
  const signature = JSON.stringify([acteurs, decor, zoom]);
  useEffect(() => { void regler(); }, [signature]);
  useEffect(() => {
    if (!humeur) return;
    const f = () => { for (const a of derniers.current) if (!humeur.cle || a.cle === humeur.cle) vue.current?.jouer(a.cle, humeur.geste); };
    const t = setTimeout(f, vue.current ? 60 : 900);
    return () => clearTimeout(t);
  }, [humeur?.n]);
  const large = () => ref.current?.clientWidth || 1;
  return (
    <div class={`scene3d ${classe}`}>
      <canvas ref={ref} role="img" aria-label={nom}
        onPointerDown={(e) => { doigt.current = { x: e.clientX, y: e.clientY, dernier: e.clientX, bouge: false }; }}
        onPointerMove={(e) => {
          const d = doigt.current; if (!d) return;
          if (!d.bouge && Math.abs(e.clientX - d.x) < 8) return;
          if (!d.bouge) { d.bouge = true; const r = e.currentTarget.getBoundingClientRect(); vue.current?.prendre((d.x - r.left) / r.width); e.currentTarget.setPointerCapture(e.pointerId); }
          vue.current?.glisser((e.clientX - d.dernier) / large()); d.dernier = e.clientX;
        }}
        onPointerUp={(e) => {
          const d = doigt.current; doigt.current = null; if (!d) return;
          if (d.bouge) return vue.current?.lacher();
          const r = e.currentTarget.getBoundingClientRect(); const qui = vue.current?.sous((e.clientX - r.left) / r.width);
          if (qui) { const g = GESTES[tour.current++ % 2]; vue.current!.jouer(qui, g); montrerGeste(qui, g); navigator.vibrate?.(12); }
        }}
        onPointerCancel={() => { doigt.current = null; vue.current?.lacher(); }} />
      {panne && <p class="panne">La 3D ne démarre pas sur ce téléphone, mais tout le reste marche.</p>}
      {children}
    </div>
  );
}

/** Une photo du personnage, pour les listes et les cartes. */
export function Portrait({ m, cadre = 'buste', taille, dort, class: k = '' }: { m: { look: Look; tenue: Tenue; nom?: string }; cadre?: 'buste' | 'pied'; taille: number | string; dort?: boolean; class?: string }) {
  const [src, setSrc] = useState('');
  const signature = JSON.stringify([m.look, m.tenue, cadre, dort]);
  useEffect(() => {
    let parti = false;
    moteur().then((x) => x.portrait(m.look, m.tenue, cadre, dort)).then((u) => { if (!parti) setSrc(u); }).catch(() => undefined);
    return () => { parti = true; };
  }, [signature]);
  return <span class={`portrait ${cadre} ${k}`} style={{ width: px(taille), height: px(taille) }}>{src && <img src={src} alt="" />}</span>;
}

export const Vignette = ({ id, t = 72 }: { id: string; t?: number | string }) =>
  <img class="vignette" src={`./modeles/vignettes/${id}.webp`} alt="" loading="lazy" decoding="async" style={{ width: px(t), height: px(t) }} />;

export const acteurDe = (m: Membre, plus: Partial<Acteur> = {}): Acteur => ({ cle: m.id, look: m.look, tenue: m.tenue, ...plus });
export const nomHabit = (id: string) => habitDe(id)?.nom ?? 'Un habit';
