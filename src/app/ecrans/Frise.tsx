import { useEffect, useRef } from 'preact/hooks';
import { autreDe, bonsDe, PALIERS_PAR_CHEMIN as N, seuilDe, totalDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic, px, Tuile } from '../dessin';
import { Entete, humeurDe } from '../outils';

const PX = [150, 240];
const NOEUDS = Array.from({ length: N - 1 }, (_, i) => ({ x: PX[i % 2], y: 700 - i * 81 }));
const DEPART = { x: 195, y: 785 };
const COFFRE = { x: 195, y: 206 };

function chemin(p: { x: number; y: number }[]) {
  return p.slice(1).reduce((d, b, i) => { const a = p[i]; const m = (a.y + b.y) / 2; return `${d}C${a.x} ${m} ${b.x} ${m} ${b.x} ${b.y}`; }, `M${p[0].x} ${p[0].y}`);
}

const milliers = (n: number) => n.toLocaleString('fr-FR');
/** Paliers déjà atteints avec ce total, tous chemins confondus. */
const atteintsDe = (vue: Vue, id: string) => { let n = 0; while (totalDe(vue, id) >= seuilDe(n)) n++; return n; };
export function prochainBon(vue: Vue) {
  const n = atteintsDe(vue, vue.moi);
  const reste = seuilDe(n) - totalDe(vue, vue.moi);
  return `Encore ${reste} point${reste > 1 ? 's' : ''} pour ${bonsDe(n) > 1 ? `${bonsDe(n)} bons` : 'un bon'}`;
}
/** Avancée vers le prochain bon, de 0 à 1. */
export function partDuChemin(vue: Vue) {
  const n = atteintsDe(vue, vue.moi);
  const debut = n ? seuilDe(n - 1) : 0;
  return (totalDe(vue, vue.moi) - debut) / (seuilDe(n) - debut);
}

export function Frise({ vue }: { vue: Vue }) {
  const marcheurs = useRef<HTMLDivElement>(null);
  useEffect(() => { marcheurs.current?.scrollIntoView({ block: 'center' }); }, []);
  const points = totalDe(vue, vue.moi);
  const autre = autreDe(vue, vue.moi);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  // Le chemin recommence tous les sept paliers. On voit l'autre quand il est sur le même.
  const tourDe = (id: string) => Math.floor(atteintsDe(vue, id) / N);
  const tour = tourDe(vue.moi);
  const seuils = Array.from({ length: N }, (_, i) => seuilDe(tour * N + i));
  const rangDe = (id: string) => atteintsDe(vue, id) % N;
  const atteint = rangDe(vue.moi);
  const voisin = autre && tourDe(autre.id) === tour ? autre : null;
  // Chacun se tient du côté libre du dernier palier atteint, toujours dans la même file : personne ne cache l'autre.
  const placeDe = (id: string, file: number) => {
    const n = rangDe(id);
    const [bord, haut] = n === 0 ? [0, 706] : [NOEUDS[n - 1].x > 195 ? 0 : 200, NOEUDS[n - 1].y - 62];
    return { left: px(bord + file * 97), top: px(haut) };
  };
  const tous = [DEPART, ...NOEUDS, COFFRE];
  return (
    <main class="frise">
      <div class="frise-haut"><Entete titre={`Chemin n° ${tour + 1}`} /></div>
      <div class="frise-carte">
        <svg aria-hidden="true" class="frise-fond" viewBox="0 0 390 844">
          <path d="M-300 330C120 280 260 380 700 320V900H-300Z" fill="#8FDDA8" /><path d="M-300 560C130 510 270 610 700 550V900H-300Z" fill="#6DD88C" />
          <path d={chemin(tous)} fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round" />
          {atteint > 0 && <path d={chemin(tous.slice(0, atteint + 1))} fill="none" stroke="#FFC83D" stroke-width="14" stroke-linecap="round" />}
          {voisin && rangDe(voisin.id) > 0 && <path d={chemin(tous.slice(0, rangDe(voisin.id) + 1))} fill="none" stroke="#F0705F" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 11" />}
          <circle cx="195" cy="180" r="66" fill="#FFF3CC" />
        </svg>
        <svg class="coffre" role="img" aria-label="Grand coffre" viewBox="0 0 104 92">
          <rect x="8" y="40" width="88" height="46" rx="8" fill="#C43D32" /><rect x="22" y="40" width="9" height="46" fill="#FFC83D" /><rect x="73" y="40" width="9" height="46" fill="#FFC83D" />
          <g><path d="M8 40A26 26 0 0 1 34 12H70A26 26 0 0 1 96 40Z" fill="#E5484D" /><rect x="22" y="12" width="9" height="28" fill="#FFC83D" /><rect x="73" y="12" width="9" height="28" fill="#FFC83D" /><rect x="4" y="36" width="96" height="11" rx="5" fill="#FFC83D" /></g>
          <rect x="42" y="32" width="20" height="24" rx="6" fill="#FFF3CC" stroke="#D6960A" stroke-width="3" /><circle cx="52" cy="43" r="4" fill="#1F2547" />
        </svg>
        <div class="legende" style={{ left: '42px', top: '136px', width: '86px' }}><b>Coffre</b>Chacun le sien</div>
        <div class="legende" style={{ left: '270px', top: '128px', width: '114px' }}><b>{milliers(seuils[N - 1])}</b>{bonsDe(N - 1)} bons d’un coup</div>
        {NOEUDS.map((n, i) => {
          const ok = points >= seuils[i]; const droite = n.x > 195;
          return (
            <div key={i}>
              <span class={`noeud ${ok ? 'ok' : i === atteint ? 'suivant' : ''}`} style={{ left: px(n.x - 29), top: px(n.y - 29) }}>{ok ? <Ic n="ok" t={26} e={3} /> : <Ic n="ticket" t={26} />}</span>
              <div class="legende" style={droite ? { left: px(n.x + 38), top: px(n.y - 22), width: '106px' } : { right: px(428 - n.x), top: px(n.y - 22), width: '104px', textAlign: 'right' }}><b>{milliers(seuils[i])}</b>1 bon</div>
            </div>
          );
        })}
        {vue.membres.map((m, i) => (m.id === vue.moi || m === voisin) && (
          <div key={m.id} ref={m.id === vue.moi ? marcheurs : undefined} class="marcheur" style={placeDe(m.id, i)}>
            <span class="score">{milliers(totalDe(vue, m.id))}</span>
            <Portrait m={m} cadre="pied" taille={96} dort={humeurDe(vue, m) === 'dodo'} />
          </div>
        ))}
      </div>
      <div class="frise-bas">
        {moi.aGratter > 0 && <a class="bloc jaune rangee" href="#/gratter"><Tuile n="ticket" fond="#fff" /><span class="grandit"><b>{moi.aGratter > 1 ? `${moi.aGratter} bons à gratter` : 'Un bon à gratter'}</b></span><Ic n="droite" t={20} /></a>}
        <div class="bloc nuit"><h2>{milliers(points)} points au total</h2><p>{prochainBon(vue)}.{autre && !voisin && ` ${autre.nom} est sur le chemin n° ${tourDe(autre.id) + 1}, avec ${milliers(totalDe(vue, autre.id))} points.`}</p></div>
      </div>
    </main>
  );
}
