import { useEffect, useRef } from 'preact/hooks';
import { autreDe, bonsDe, ETAPES as N, objectifDe, pointsDe, seuilDe, totalDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Couronne, resteSemaine } from '../Course';
import { Ic, px, Tuile } from '../dessin';
import { Entete, humeurDe } from '../outils';
import { BanniereDemande } from './Demande';

const PX = [150, 240];
const NOEUDS = Array.from({ length: N - 1 }, (_, i) => ({ x: PX[i % 2], y: 608 - i * 62 }));
const DEPART = { x: 195, y: 670 };
const BOUT = { x: 195, y: 215 };

function trace(p: { x: number; y: number }[]) {
  return p.slice(1).reduce((d, b, i) => { const a = p[i]; const m = (a.y + b.y) / 2; return `${d}C${a.x} ${m} ${b.x} ${m} ${b.x} ${b.y}`; }, `M${p[0].x} ${p[0].y}`);
}

const milliers = (n: number) => n.toLocaleString('fr-FR');
const s = (n: number) => (n > 1 ? 's' : '');
/** Paliers déjà atteints avec ce total. */
const atteintsDe = (total: number) => { let n = 0; while (total >= seuilDe(n)) n++; return n; };
export function prochainBon(vue: Vue) {
  const total = totalDe(vue, vue.moi), n = atteintsDe(total);
  return `Encore ${seuilDe(n) - total} point${s(seuilDe(n) - total)} pour ${bonsDe(n) > 1 ? `${bonsDe(n)} bons` : 'un bon'}`;
}
/** Ce qui sépare la personne du bon ultime. */
export function reste(vue: Vue) {
  const n = objectifDe(vue) - pointsDe(vue, vue.moi);
  if (n > 0) return `Encore ${n} point${s(n)} avant le bon ultime`;
  const autre = autreDe(vue, vue.moi);
  return autre && pointsDe(vue, autre.id) > pointsDe(vue, vue.moi) ? `Objectif atteint ! Mais ${autre.nom} est devant` : 'Objectif atteint ! Reste en tête';
}

export function Objectif({ vue }: { vue: Vue }) {
  const marcheurs = useRef<HTMLDivElement>(null);
  useEffect(() => { marcheurs.current?.scrollIntoView({ block: 'center' }); }, []);
  const but = objectifDe(vue);
  const points = pointsDe(vue, vue.moi);
  const autre = autreDe(vue, vue.moi);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const etapes = Array.from({ length: N }, (_, i) => Math.round((but * (i + 1)) / N));
  const rangDe = (id: string) => etapes.filter((e) => pointsDe(vue, id) >= e).length;
  const atteint = rangDe(vue.moi);
  // Les bons au hasard tombent tous les 100 points du total : on les annonce sur l'étape où ils arrivent.
  const avant = totalDe(vue, vue.moi) - points;
  const bonsEntre = (a: number, b: number) => { let n = 0; for (let k = atteintsDe(avant + a); seuilDe(k) <= avant + b; k++) n += bonsDe(k); return n; };
  // Chacun se tient du côté libre de la dernière étape atteinte, toujours dans la même file : personne ne cache l'autre.
  const placeDe = (id: string, file: number) => {
    const n = rangDe(id);
    const [bord, haut] = n === N ? [file ? 194 : 2, 232] : n === 0 ? [0, 596] : [NOEUDS[n - 1].x > 195 ? 0 : 200, NOEUDS[n - 1].y - 62];
    return { left: px(bord + file * 97), top: px(haut) };
  };
  const tous = [DEPART, ...NOEUDS, BOUT];
  return (
    <main class="frise">
      <div class="frise-haut"><Entete titre="Objectif"><span class="pastille">{resteSemaine(vue)}</span></Entete></div>
      <div class="frise-carte">
        <svg aria-hidden="true" class="frise-fond" viewBox="0 0 390 844">
          <path d="M-300 330C120 280 260 380 700 320V900H-300Z" fill="#8FDDA8" /><path d="M-300 560C130 510 270 610 700 550V900H-300Z" fill="#6DD88C" />
          <path d={trace(tous)} fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round" />
          {atteint > 0 && <path d={trace(tous.slice(0, atteint + 1))} fill="none" stroke="#FFC83D" stroke-width="14" stroke-linecap="round" />}
          {autre && rangDe(autre.id) > 0 && <path d={trace(tous.slice(0, rangDe(autre.id) + 1))} fill="none" stroke="#F0705F" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 11" />}
        </svg>
        <div class="ultime"><i class="ultime-rayons" /><div class="ultime-bon"><Couronne t={62} /><b>Le bon ultime<em>de la mort qui tue</em></b><span>Tu demandes ce que tu veux à {autre?.nom ?? 'ta moitié'} !</span><small>Pour le gagner : fais {milliers(but)} points et finis la semaine en tête</small></div></div>
        {NOEUDS.map((n, i) => {
          const ok = points >= etapes[i]; const droite = n.x > 195; const bons = bonsEntre(i ? etapes[i - 1] : 0, etapes[i]);
          return (
            <div key={i}>
              <span class={`noeud ${ok ? 'ok' : i === atteint ? 'suivant' : ''}`} style={{ left: px(n.x - 29), top: px(n.y - 29) }}><Ic n={ok ? 'ok' : bons ? 'ticket' : 'etoile'} t={26} e={ok ? 3 : undefined} /></span>
              <div class="legende" hidden={i === N - 2 && vue.membres.some((m) => rangDe(m.id) === N)} style={droite ? { left: px(n.x + 38), top: px(n.y - 22), width: '106px' } : { right: px(428 - n.x), top: px(n.y - 22), width: '104px', textAlign: 'right' }}><b>{milliers(etapes[i])}</b>{bons > 0 && `+${bons} bon${s(bons)}`}</div>
            </div>
          );
        })}
        {vue.membres.map((m, i) => (
          <div key={m.id} ref={m.id === vue.moi ? marcheurs : undefined} class="marcheur" style={placeDe(m.id, i)}>
            <span class="score">{milliers(pointsDe(vue, m.id))}</span>
            <Portrait m={m} cadre="pied" taille={96} dort={humeurDe(vue, m) === 'dodo'} />
          </div>
        ))}
      </div>
      <div class="frise-bas">
        {moi.demande ? <BanniereDemande vue={vue} /> : moi.aGratter > 0 && <a class="bloc jaune rangee" href="#/gratter"><Tuile n="ticket" fond="#fff" /><span class="grandit"><b>{moi.aGratter > 1 ? `${moi.aGratter} bons à gratter` : 'Un bon à gratter'}</b></span><Ic n="droite" t={20} /></a>}
        <div class="bloc nuit"><h2>{reste(vue)}</h2><p>{prochainBon(vue)}. Total : {milliers(totalDe(vue, vue.moi))}</p></div>
      </div>
    </main>
  );
}
