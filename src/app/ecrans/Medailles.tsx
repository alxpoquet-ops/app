import { useState } from 'preact/hooks';
import { BONUS_MEDAILLE, MEDAILLES, medailleDe, PAR_COFFRE, RANGS, rangDe } from '../../partage/regles';
import type { Membre, Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Bulle, Ic, px, type NomIcone } from '../dessin';
import { Barre, Entete, nous } from '../outils';

const METAUX = [['#E3EBF6', '#B9C7DC', '#8493B0'], ['#F0B48A', '#B96E3C', '#5E2F10'], ['#E4EAF5', '#93A3BF', '#3D4A68'], ['#FFD65C', '#D6960A', '#5F4100']];
/** Une médaille et son ruban. Sans rang, elle attend d'être gagnée. */
export function MedailleVue({ id, rang, t = 72 }: { id: string; rang: number; t?: number }) {
  const [clair, bord, trait] = METAUX[rang];
  return (
    <span class={`medaille r${rang}`} style={{ width: px(t), height: px(t * 1.16) }}>
      <svg aria-hidden="true" viewBox="0 0 100 116">
        <path d="M24 0H46L58 38H36Z" fill={rang ? '#2F6BE0' : '#D3DEED'} /><path d="M76 0H54L42 38H64Z" fill={rang ? '#FF8A7A' : '#C8D4E6'} />
        <circle cx="50" cy="70" r="42" fill={bord} /><circle cx="50" cy="68" r="38" fill={clair} /><circle cx="50" cy="68" r="31" fill="none" stroke={bord} stroke-width="2.5" stroke-dasharray="2 5" stroke-linecap="round" />
        {rang > 0 && <path d="M22 56A31 31 0 0 1 44 38" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8" />}
      </svg>
      <i style={{ color: trait }}><Ic n={(medailleDe(id)?.icone ?? 'etoile') as NomIcone} t={Math.round(t * .4)} e={2.4} /></i>
    </span>
  );
}
export const compteMedailles = (m: Membre) => Object.values(m.medailles ?? {}).reduce((a, b) => a + b, 0);

export function Medailles({ vue }: { vue: Vue }) {
  const gens = nous(vue);
  const [de, setDe] = useState(vue.moi);
  const m = gens.find((x) => x.id === de) ?? gens[0];
  const l = MEDAILLES.map((x) => ({ x, rang: m.medailles?.[x.id] ?? rangDe(vue, m, x), valeur: x.valeur(vue, m) }));
  // Les plus proches d'abord : on voit ce qui vient.
  const part = (o: (typeof l)[number]) => (o.rang === 3 ? -1 : o.valeur / o.x.seuils[o.rang]);
  const { total = 0 } = m.parfaites ?? {};
  return (
    <main class="page">
      <Entete titre="Médailles" retour="#/salon"><span class="pastille"><Ic n="medaille" t={20} />{compteMedailles(m)}/{MEDAILLES.length * 3}</span></Entete>
      {gens.length > 1 && <div class="segments" role="group" aria-label="De qui ?">{gens.map((x) => <button type="button" key={x.id} aria-pressed={x.id === m.id} onClick={() => setDe(x.id)}>{x.nom}</button>)}</div>}
      <section class="bloc nuit rangee"><Portrait m={m} taille={64} /><span class="grandit"><b>{total} journée{total > 1 ? 's' : ''} parfaite{total > 1 ? 's' : ''}</b><small>Une journée parfaite, c’est tout son agenda du jour fait. {PAR_COFFRE} journées, un coffre.</small></span></section>
      <div class="medailles">
        {[...l].sort((a, b) => part(b) - part(a)).map((o) => {
          const but = o.x.seuils[Math.min(2, o.rang)];
          return (
            <section class="bloc" key={o.x.id} aria-label={`${o.x.nom}, ${o.rang ? RANGS[o.rang] : 'pas encore gagnée'}`}>
              <MedailleVue id={o.x.id} rang={o.rang} />
              <b>{o.x.nom}</b>
              <small>{o.rang === 3 ? 'En or, bravo !' : o.x.info(but)}</small>
              {o.rang < 3 && <><Barre part={o.valeur / but} /><small class="gain-medaille">{Math.min(o.valeur, but).toLocaleString('fr-FR')}/{but.toLocaleString('fr-FR')}<span>+{BONUS_MEDAILLE[o.rang + 1]}<Bulle t={14} /></span></small></>}
            </section>
          );
        })}
      </div>
      <p class="aide">Chaque médaille se gagne en bronze, puis en argent, puis en or. L’or donne aussi un coffre.</p>
    </main>
  );
}
