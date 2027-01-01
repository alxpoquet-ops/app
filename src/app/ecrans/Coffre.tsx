import { useRef, useState } from 'preact/hooks';
import { habitDe, LOOK_DEPART } from '../../partage/garderobe';
import { NOMS_RARETE, PAR_COFFRE, RARETES } from '../../partage/regles';
import type { Evenement, Vue } from '../../partage/types';
import { Scene, Vignette } from '../Bonhommes';
import { Bulle, Ic } from '../dessin';
import { eclater, milieu, pluie } from '../effets';
import { agir } from '../magasin';
import { Bourse, Entete, useOccupe } from '../outils';
import { son } from '../sons';

type Lot = Extract<Evenement, { type: 'coffre' }>;
const attendre = (ms: number) => new Promise((f) => setTimeout(f, ms));
export function Coffre({ vue }: { vue: Vue }) {
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const [lot, setLot] = useState<Lot | null>(null);
  const [secoue, setSecoue] = useState(0);
  const [occupe, lancer] = useOccupe();
  const scene = useRef<HTMLDivElement>(null);
  const n = moi.coffres ?? 0; const h = habitDe(lot?.habit ?? null);
  const total = moi.parfaites?.total ?? 0; const reste = PAR_COFFRE - (total % PAR_COFFRE);
  const ouvrir = () => lancer(async () => {
    setLot(null);
    const reponse = agir({ type: 'coffre.ouvrir' });
    for (let i = 0; i < 3; i++) { setSecoue((x) => x + 1); son('pop'); navigator.vibrate?.(25); await attendre(430); }
    const e = (await reponse)?.find((x): x is Lot => x.type === 'coffre');
    if (!e) return;
    const rang = e.habit ? RARETES.indexOf(habitDe(e.habit)?.rarete ?? 'commune') : 1;
    if (scene.current) eclater(milieu(scene.current), 40 + rang * 12, undefined, 1.4);
    son('fete'); pluie(90 + rang * 45); navigator.vibrate?.([30, 50, 30, 50, 90]);
    setLot(e);
  });
  return (
    <main class="page ecran-coffre">
      <Entete titre="Le coffre" retour="#/"><Bourse n={moi.bulles} /></Entete>
      <p aria-live="polite">{lot ? 'Regarde ce qu’il y avait dedans !' : n ? 'Dedans : un habit, un personnage, des bulles ou un bon…' : `Un coffre toutes les ${PAR_COFFRE} journées parfaites. Encore ${reste} !`}</p>
      <div class={`coffre-scene ${lot ? `ouvert ${h?.rarete ?? 'rare'}` : ''}`} ref={scene}>
        {lot ? (
          <div class="lot-coffre" key={secoue}>
            {h ? <><Vignette id={h.id} t={190} /><b>{h.nom}</b><small>{NOMS_RARETE[h.rarete]}</small></> : lot.bon ? <><span class="gros-lot"><Ic n="ticket" t={96} /></span><b>Un bon à gratter</b><small>Mystère !</small></> : <><span class="gros-lot"><Bulle t={104} /></span><b>+{lot.bulles} bulles</b><small>Direct dans ta bourse</small></>}
          </div>
        ) : <div key={secoue} class={secoue && occupe ? 'remue' : n ? 'respire' : 'dort'}><Scene acteurs={[{ cle: 'coffre', look: LOOK_DEPART, tenue: { personnage: 'objet:treasure-chest' } }]} zoom={.62} nom="Le coffre" classe="coffre-3d" /></div>}
      </div>
      {h && <button type="button" class="bouton" disabled={occupe} onClick={() => lancer(async () => { if (await agir({ type: 'habit.porter', place: h.place, id: h.id })) location.hash = '#/garde-robe'; })}>{h.place === 'personnage' ? 'Devenir ce personnage' : h.place === 'compagnon' ? 'L’emmener avec moi' : 'Le mettre tout de suite'}</button>}
      {lot?.bon && <a class="bouton" href="#/gratter">Gratter mon bon</a>}
      {n > 0 ? <button type="button" class={`bouton ${h || lot?.bon ? 'blanc' : ''}`} disabled={occupe} onClick={ouvrir}><Ic n="coffre" />{lot ? `Encore un (${n})` : n > 1 ? `Ouvrir un coffre (${n})` : 'Ouvrir le coffre'}</button> : <a class={`bouton ${h || lot?.bon ? 'blanc' : 'clair'}`} href="#/">Retour à l’agenda</a>}
    </main>
  );
}
