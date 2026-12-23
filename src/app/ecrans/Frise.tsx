import { useEffect, useRef } from 'preact/hooks';
import { joursRestantsDuMois, PALIERS, seuilDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Bulle, Ic, px, type NomIcone } from '../dessin';
import { Entete, humeurDe } from '../outils';

const PX = [150, 240];
const NOEUDS = PALIERS.slice(0, -1).map((_, i) => ({ x: PX[i % 2], y: 700 - i * 81 }));
const DEPART = { x: 195, y: 785 };
const COFFRE = { x: 195, y: 206 };
const ICONES: Record<string, NomIcone> = { pioche: 'cartes', film: 'film', joker: 'balai', burger: 'burger' };

function chemin(p: { x: number; y: number }[]) {
  return p.slice(1).reduce((d, b, i) => { const a = p[i]; const m = (a.y + b.y) / 2; return `${d}C${a.x} ${m} ${b.x} ${m} ${b.x} ${b.y}`; }, `M${p[0].x} ${p[0].y}`);
}

export function Frise({ vue }: { vue: Vue }) {
  const marcheurs = useRef<HTMLDivElement>(null);
  useEffect(() => { marcheurs.current?.scrollIntoView({ block: 'center' }); }, []);
  const { points } = vue.frise;
  const { objectif } = vue.reglages;
  const seuils = PALIERS.map((p) => seuilDe(p, objectif));
  const atteint = seuils.filter((s) => points >= s).length;
  const prochain = PALIERS[atteint];
  const jours = joursRestantsDuMois(vue.maintenant);
  const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'Europe/Paris' }).format(vue.maintenant);
  // Les personnages se tiennent du côté libre du dernier palier atteint.
  const ici = atteint === 0 ? DEPART : atteint >= PALIERS.length ? { x: 150, y: 320 } : NOEUDS[atteint - 1];
  const aGauche = ici.x > 195;
  const depart = atteint === 0;
  const fini = atteint >= PALIERS.length;
  const tous = [DEPART, ...NOEUDS, COFFRE];
  return (
    <main class="frise">
      <div class="frise-haut"><Entete titre={`Frise ${/^[ao]/.test(mois) ? 'd’' : 'de '}${mois}`} retour="#/" /></div>
      <div class="frise-carte">
        <svg aria-hidden="true" class="frise-fond" viewBox="0 0 390 844">
          <path d="M-300 330C120 280 260 380 700 320V900H-300Z" fill="#8FDDA8" /><path d="M-300 560C130 510 270 610 700 550V900H-300Z" fill="#6DD88C" />
          <path d={chemin(tous)} fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round" />
          {atteint > 0 && <path d={chemin(tous.slice(0, atteint + 1))} fill="none" stroke="#FFC83D" stroke-width="14" stroke-linecap="round" />}
          <circle cx="195" cy="180" r="66" fill="#FFF3CC" />
        </svg>
        <svg class={`coffre ${fini ? 'ouvert' : ''}`} role="img" aria-label={fini ? 'Grand coffre ouvert' : 'Grand coffre'} viewBox="0 0 104 92">
          <rect x="8" y="40" width="88" height="46" rx="8" fill="#C43D32" /><rect x="22" y="40" width="9" height="46" fill="#FFC83D" /><rect x="73" y="40" width="9" height="46" fill="#FFC83D" />
          <g class="couvercle"><path d="M8 40A26 26 0 0 1 34 12H70A26 26 0 0 1 96 40Z" fill="#E5484D" /><rect x="22" y="12" width="9" height="28" fill="#FFC83D" /><rect x="73" y="12" width="9" height="28" fill="#FFC83D" /><rect x="4" y="36" width="96" height="11" rx="5" fill="#FFC83D" /></g>
          <rect x="42" y="32" width="20" height="24" rx="6" fill="#FFF3CC" stroke="#D6960A" stroke-width="3" /><circle cx="52" cy="43" r="4" fill="#1F2547" />
        </svg>
        <div class="legende" style={{ left: '42px', top: '136px', width: '86px' }}><b>Coffre</b>Se gagne à deux</div>
        <div class="legende" style={{ left: '270px', top: '128px', width: '114px' }}><b>{objectif.toLocaleString('fr-FR')}</b>Journée zéro corvée et 1 pioche</div>
        {NOEUDS.map((n, i) => {
          const p = PALIERS[i]; const ok = points >= seuils[i]; const droite = n.x > 195;
          return (
            <div key={i}>
              <span class={`noeud ${ok ? 'ok' : ''}`} style={{ left: px(n.x - 29), top: px(n.y - 29) }}>{ok ? <Ic n="ok" t={26} e={3} /> : p.icone === 'bulle' ? <Bulle t={26} /> : <Ic n={ICONES[p.icone]} t={26} />}</span>
              <div class="legende" style={droite ? { left: px(n.x + 38), top: px(n.y - 22), width: '106px' } : { right: px(428 - n.x), top: px(n.y - 22), width: '104px', textAlign: 'right' }}><b>{seuils[i]}</b>{p.nom}</div>
            </div>
          );
        })}
        <div ref={marcheurs} class="marcheurs" style={{ left: depart ? '212px' : aGauche ? '0px' : '200px', top: px(depart ? 700 : ici.y - 62) }}>
          {vue.membres.map((m) => <Portrait key={m.id} m={m} cadre="pied" taille={96} dort={humeurDe(vue, m) === 'dodo'} />)}
        </div>
      </div>
      <div class="bloc nuit frise-bas">
        <div class="deux-bouts base"><h2>{points} points ensemble</h2><small>{jours ? `encore ${jours} jour${jours > 1 ? 's' : ''}` : 'dernier jour !'}</small></div>
        <p>{prochain ? `Plus que ${seuils[atteint] - points} pour : ${prochain.nom.toLowerCase()}.` : 'Coffre ouvert ! Rendez-vous le mois prochain.'}</p>
      </div>
    </main>
  );
}
