import type { JSX } from 'preact';
import { NOMS_RARETE } from '../partage/regles';
import type { Carte, Humeur, Membre, ModeleCarte, Scene, Teinte } from '../partage/types';
import { Portrait } from './Bonhommes';

const TRACES = {
  agenda: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 2.5v4M16 2.5v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
  medaille: '<circle cx="12" cy="15" r="5.5"/><path d="M8.5 10.5L5.5 3h4L12 8l2.5-5h4l-3 7.5"/>',
  coffre: '<path d="M3.5 11V9a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4v2M3.5 11h17v8h-17zM12 10v4"/>',
  courses: '<path d="M3 4h2.5l2 11H18l2-8H6.2"/><circle cx="9" cy="19" r="1.6"/><circle cx="16.5" cy="19" r="1.6"/>',
  plante: '<path d="M7 14h10l-1.5 7h-7zM12 14V8M12 9c0-3-2-5-5.5-5 0 3.500 2 5 5.500 5zM12 11c0-2.500 2-4 5-4 0 3-2 4-5 4z"/>',
  voiture: '<path d="M4 17v-5l2-5.500h12l2 5.500v5zM4 12h16M6 17v2.500M18 17v2.500M7.500 14.500h.01M16.500 14.500h.01"/>',
  patte: '<circle cx="5.800" cy="11.500" r="1.700"/><circle cx="9.700" cy="7" r="1.700"/><circle cx="14.300" cy="7" r="1.700"/><circle cx="18.200" cy="11.500" r="1.700"/><path d="M12 12c-3 0-5 2.500-5 5 0 1.800 1.500 2.500 2.800 2.200 1.500-.4 2.900-.4 4.400 0 1.300.3 2.800-.4 2.800-2.200 0-2.500-2-5-5-5z"/>',
  aspi: '<path d="M8 20h6a4.500 4.500 0 0 0 4.500-4.500v-1A4.500 4.500 0 0 0 14 10H9.500L6 20zM9.500 10L7 3.500H3.500"/><circle cx="13.500" cy="15" r="1.800"/>',
  frigo: '<rect x="6" y="2.500" width="12" height="19" rx="2"/><path d="M6 9.500h12M9 5v2M9 12.500v3"/>',
  machine: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13.500" r="4.300"/><path d="M7.500 6.500h.01M10.500 6.500h.01"/>',
  ampoule: '<path d="M9 17.500h6M10 21h4M9 17.500c0-1.500 0-2.300-.6-2.900a6 6 0 1 1 7.200 0c-.6.600-.6 1.400-.6 2.900"/>',
  maison: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  liste: '<path d="M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M4 20l1.5 1.5L8 19M12 6h8M12 13h8M12 20h8"/>',
  ticket: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.5a2.5 2.5 0 0 0 0 5V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.5a2.5 2.5 0 0 0 0-5zM14.5 6.5v2M14.5 11v2M14.5 15.5v2"/>',
  cible: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  chemin: '<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>',
  cartes: '<rect x="8" y="4" width="12" height="16" rx="2.5"/><path d="M5 7.5L3.5 17A2 2 0 0 0 5 19"/>',
  duo: '<path d="M20 12a8 8 0 0 1-11.5 7.2L4 20l1-4A8 8 0 1 1 20 12z"/><path d="M12 15l-2.8-2.7a1.7 1.7 0 0 1 2.8-1.9 1.7 1.7 0 0 1 2.8 1.9z"/>',
  balai: '<path d="M20 3l-8 9M9 10l5 5-3 5c-3 1-6-1-8-4 3 0 4-3 6-6z"/>',
  assiette: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/>',
  linge: '<path d="M8 3L3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c-1 2-7 2-8 0z"/>',
  bain: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM6 12V6a2.5 2.5 0 0 1 5 0M7 19l-1 2M17 19l1 2"/>',
  outil: '<path d="M14 7l3-3 3 3-3 3zM15.5 8.5L5 19a1.8 1.8 0 0 1-2.5-2.5L13 6"/>',
  fenetre: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v18M4 12h16"/>',
  poubelle: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  casserole: '<circle cx="9" cy="13" r="6"/><path d="M14 9l7-5"/>',
  flamme: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 1-5 1-8z"/>',
  cadeau: '<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-2-5-7-3-5 0M12 7c2-5 7-3 5 0"/>',
  ok: '<path d="M5 13l4.5 4.5L19 7"/>',
  droite: '<path d="M9 5l7 7-7 7"/>',
  gauche: '<path d="M15 5l-7 7 7 7"/>',
  reglage: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  euro: '<path d="M18 6a7 7 0 1 0 0 12M4 10h9M4 14h9"/>',
  burger: '<path d="M4 10a8 6 0 0 1 16 0zM3 13.5h18M4 17h16a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
  lune: '<path d="M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z"/>',
  etoile: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2zM19 17v4M17 19h4"/>',
  lit: '<path d="M3 6v13M3 16h18v3M21 16v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="12" r="1.8"/>',
  papier: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  calcul: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  courrier: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/>',
  canape: '<path d="M6 11V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 17v2M18 17v2"/>',
  coeur: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.5 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  loque: '<path d="M12 3v8M7 11h10l1.5 9h-13zM9.5 15v5M14.5 15v5"/>',
  crayon: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  cloche: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/>',
  telecharger: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  partager: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.2 10.8l6.6-3.6M8.2 13.2l6.6 3.6"/>',
  sablier: '<path d="M7 3.5h10M7 20.5h10M8 3.5c0 4.5 8 4.5 8 8.5s-8 4-8 8.5M16 3.5c0 4.5-8 4.5-8 8.5s8 4 8 8.5"/>',
  sac: '<path d="M5 8h14l1 12.5H4zM8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/>',
  cintre: '<path d="M12 9.5V8a2.2 2.2 0 1 0-2.2-2.2M12 9.5l9 6.2c1 .8.5 2.3-.8 2.3H3.800c-1.300 0-1.800-1.500-.8-2.300z"/>',
  croix: '<path d="M6 6l12 12M18 6L6 18"/>',
};
export type NomIcone = keyof typeof TRACES;

export function Ic({ n, t = 22, e = 2.2 }: { n: NomIcone; t?: number; e?: number }) {
  return (
    <svg aria-hidden="true" width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width={e} stroke-linecap="round" stroke-linejoin="round" class="ic"
      dangerouslySetInnerHTML={{ __html: TRACES[n] }} />
  );
}

export function Bulle({ t = 20 }: { t?: number }) {
  return (
    <svg aria-hidden="true" width={t} height={t} viewBox="0 0 24 24" class="ic">
      <circle cx="12" cy="12" r="10" fill="#8FD3F7" stroke="#2F6BE0" stroke-width="2.2" />
      <path d="M6.5 10.5a6 6 0 0 1 4-4" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" />
    </svg>
  );
}

/** Preact n'ajoute pas l'unité aux nombres. */
export const px = (n: number | string) => (typeof n === 'number' ? `${n}px` : n);

const COULEURS: Record<Teinte | 'lune', [string, string, string, string]> = {
  bleu: ['#5B9BFF', '#2F6BE0', '#A9CCFF', '#F39AB4'],
  corail: ['#FF8A7A', '#DB5547', '#FFC2B8', '#E5484D'],
  jaune: ['#FFD257', '#DB9C12', '#FFEBB0', '#FF9A6B'],
  vert: ['#6DD88C', '#2E9E57', '#BDF2CC', '#F39AB4'],
  lune: ['#C6D3E8', '#8FA1C2', '#E8EFF9', '#E3A9BC'],
};

/** Une bulle à visage, pour les bullojis. */
interface BouilleProps {
  teinte: Teinte | 'lune'; humeur?: Humeur; couronne?: boolean; taille?: number | string; vivant?: boolean; class?: string;
}
export function Bouille({ teinte, humeur = 'joie', couronne, taille = 100, vivant, class: k = '' }: BouilleProps) {
  const c = COULEURS[teinte];
  const si = (b: boolean) => (b ? 1 : 0);
  const o = {
    oEyes: si(['joie', 'clin', 'grr', 'wow'].includes(humeur)), oEyeR: si(['joie', 'grr', 'wow'].includes(humeur)),
    oWink: si(humeur === 'clin'), oLove: si(humeur === 'love'), oSleep: si(humeur === 'dodo'), oGrr: si(humeur === 'grr'),
    oSmile: si(['joie', 'clin', 'love'].includes(humeur)), oWow: si(humeur === 'wow'), oFrown: si(humeur === 'grr'),
    oCouronne: si(!!couronne),
  };
  return (
    <span class={`bouille ${vivant ? 'vivant' : ''} ${k}`} style={{ width: px(taille), height: px(taille) }}>
      <svg aria-hidden="true" viewBox="0 -34 200 200" class="bouille-svg">
      <circle cx="100" cy="100" r="76" fill={c[0]}/>
      <path d="M27 121 A76 76 0 0 0 173 121 A84 84 0 0 1 27 121 Z" fill={c[1]}/>
      <circle cx="100" cy="100" r="71" fill="none" stroke={c[2]} stroke-width="5" opacity=".7"/>
      <ellipse cx="62" cy="60" rx="18" ry="9" transform="rotate(-42 62 60)" fill="#FFFFFF" opacity="0.85"/>
      <circle cx="43" cy="84" r="5" fill="#FFFFFF" opacity="0.85"/>
      <circle cx="150" cy="70" r="6" fill={c[2]}/>
      <ellipse cx="54" cy="117" rx="11" ry="7" fill={c[3]}/><ellipse cx="146" cy="117" rx="11" ry="7" fill={c[3]}/>
      <g opacity={o.oEyes}><ellipse cx="76" cy="98" rx="10" ry="12" fill="#1F2547"/><circle cx="79.5" cy="93" r="4" fill="#FFFFFF"/></g>
      <g opacity={o.oEyeR}><ellipse cx="124" cy="98" rx="10" ry="12" fill="#1F2547"/><circle cx="127.5" cy="93" r="4" fill="#FFFFFF"/></g>
      <path d="M113 99 Q124 90 135 99" fill="none" stroke="#1F2547" stroke-width="6" stroke-linecap="round" opacity={o.oWink}/>
      <g opacity={o.oLove} fill="#D92D55"><path d="M76 110 L62 96 A8 8 0 0 1 76 88 A8 8 0 0 1 90 96 Z"/><path d="M124 110 L110 96 A8 8 0 0 1 124 88 A8 8 0 0 1 138 96 Z"/></g>
      <g opacity={o.oSleep} fill="none" stroke="#1F2547" stroke-width="6" stroke-linecap="round"><path d="M66 98 Q76 106 86 98"/><path d="M114 98 Q124 106 134 98"/></g>
      <g opacity={o.oGrr} fill="none" stroke="#1F2547" stroke-width="6" stroke-linecap="round"><path d="M62 78 L86 87"/><path d="M138 78 L114 87"/></g>
      <path d="M86 114 Q100 130 114 114 Z" fill="#7A1F3D" stroke="#1F2547" stroke-width="5" stroke-linejoin="round" opacity={o.oSmile}/>
      <ellipse cx="100" cy="121" rx="8" ry="10" fill="#7A1F3D" stroke="#1F2547" stroke-width="5" opacity={o.oWow}/>
      <path d="M88 123 Q100 113 112 123" fill="none" stroke="#1F2547" stroke-width="5.5" stroke-linecap="round" opacity={o.oFrown}/>
      <path d="M92 118 Q100 124 108 118" fill="none" stroke="#1F2547" stroke-width="5" stroke-linecap="round" opacity={o.oSleep}/>
      <g opacity={o.oCouronne}><path d="M64 38 L58 -4 L82 14 L100 -14 L118 14 L142 -4 L136 38 Q100 28 64 38 Z" fill="#FFC83D" stroke="#D6960A" stroke-width="4" stroke-linejoin="round"/><circle cx="100" cy="20" r="6" fill="#E5484D"/><circle cx="78" cy="24" r="4" fill="#2F6BE0"/><circle cx="122" cy="24" r="4" fill="#2F6BE0"/></g>
      </svg>
    </span>
  );
}

const DECORS: Record<Scene, [string, string]> = {
  foret: ['#BDE9F7', '<path d="M0 96C50 74 150 74 200 96V130H0Z" fill="#6DD88C"/><path d="M30 24L54 66H44L62 98H-2L16 66H6ZM168 14L196 60H184L206 98H130L152 60H140Z" fill="#2E9E57"/><circle cx="104" cy="28" r="13" fill="#FFD257"/>'],
  burger: ['#FFD98A', '<rect y="100" width="200" height="30" fill="#E5484D"/><path d="M122 62A32 26 0 0 1 186 62Z" fill="#D98A35"/><rect x="118" y="64" width="72" height="8" rx="4" fill="#4CC47A"/><rect x="120" y="73" width="68" height="11" rx="5" fill="#7A3B1E"/><path d="M122 86H186V92A9 9 0 0 1 177 101H131A9 9 0 0 1 122 92Z" fill="#D98A35"/>'],
  resto: ['#28356B', '<rect y="98" width="200" height="32" fill="#FFFFFF"/><path d="M118 94A34 34 0 0 1 186 94Z" fill="#C6D3E8"/><circle cx="152" cy="57" r="5" fill="#FFC83D"/><rect x="110" y="93" width="84" height="7" rx="3" fill="#FFC83D"/><circle cx="24" cy="24" r="3" fill="#FFD257"/><circle cx="92" cy="18" r="3" fill="#FFD257"/><circle cx="178" cy="24" r="3" fill="#FFD257"/>'],
  bain: ['#A9CCFF', '<rect y="100" width="200" height="30" fill="#5B9BFF"/><circle cx="150" cy="40" r="15" fill="#D6F0FF"/><circle cx="174" cy="66" r="10" fill="#D6F0FF"/><circle cx="30" cy="34" r="9" fill="#D6F0FF"/><circle cx="126" cy="72" r="7" fill="#D6F0FF"/>'],
  film: ['#3B2A66', '<rect x="96" y="16" width="90" height="56" rx="6" fill="#D6F0FF"/><path d="M130 30L156 44L130 58Z" fill="#E5484D"/><path d="M0 104H200V130H0Z" fill="#E5484D"/>'],
  lit: ['#C9D7F2', '<path d="M0 100H200V130H0Z" fill="#5B9BFF"/><rect x="112" y="74" width="76" height="28" rx="12" fill="#FFFFFF"/><circle cx="160" cy="34" r="16" fill="#FFD257"/>'],
  cadeau: ['#FFC2B8', '<rect y="100" width="200" height="30" fill="#FF8A7A"/><rect x="118" y="52" width="66" height="50" rx="5" fill="#2F6BE0"/><rect x="112" y="42" width="78" height="16" rx="5" fill="#5B9BFF"/><rect x="145" y="42" width="12" height="60" fill="#FFC83D"/><path d="M151 42C140 18 118 30 151 42C162 18 184 30 151 42Z" fill="none" stroke="#FFC83D" stroke-width="7"/>'],
  joker: ['#BDF2CC', '<rect y="100" width="200" height="30" fill="#4CC47A"/><path d="M168 10L150 66" stroke="#8A5A2B" stroke-width="7" stroke-linecap="round"/><path d="M136 60L166 70L160 102H112Z" fill="#FFC83D"/><path d="M134 72L126 100M146 76L142 100" stroke="#D6960A" stroke-width="4"/>'],
};

export function CarteVue({ carte, m, note, grande }: {
  carte: ModeleCarte & Partial<Pick<Carte, 'origine'>>; m: Membre; note?: string; grande?: boolean;
}) {
  const [fond, art] = DECORS[carte.scene];
  return (
    <span class={`carte ${carte.rarete} ${grande ? 'grande' : ''}`}>
      <span class="carte-dedans">
        <span class="carte-image" style={{ background: fond }}>
          <svg aria-hidden="true" viewBox="0 0 200 130" preserveAspectRatio="xMidYMax slice" dangerouslySetInnerHTML={{ __html: art }} />
          <Portrait m={m} taille="50%" dort={carte.scene === 'lit'} class="carte-perso" />
        </span>
        <span class="carte-texte">
          <strong>{carte.titre}</strong>
          <span>{grande ? `${carte.detail}. ${note ?? ''}` : note ?? carte.detail}</span>
        </span>
      </span>
      <span class="carte-rarete">{carte.origine === 'demande' ? 'Bon ultime' : NOMS_RARETE[carte.rarete]}</span>
    </span>
  );
}


export function Tuile({ n, fond, t = 44 }: { n: NomIcone; fond: string; t?: number }): JSX.Element {
  return <span class="tuile" style={{ width: px(t), height: px(t), background: fond }}><Ic n={n} t={Math.round(t * 0.55)} /></span>;
}
