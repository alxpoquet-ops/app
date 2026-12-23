import { useRef } from 'preact/hooks';
import { habitDe } from '../../partage/garderobe';
import { niveauDe, NOMS_RARETE } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { acteurDe, Scene, Vignette } from '../Bonhommes';
import { Ic, Tuile } from '../dessin';
import { useDirect } from '../direct';
import { Entete, humeurDe } from '../outils';
import { Inviter } from './Accueil';
import { FONDS } from './Personnage';

/** Le personnage de l'autre, en grand et en direct : sa tenue, ses essais, ses tours sur lui-même. */
export function Autre({ vue }: { vue: Vue }) {
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const direct = useDirect();
  const la = !!autre && vue.presents.includes(autre.id);
  const tenue = (la && direct.tenue) || autre?.tenue || {};
  const look = (la && direct.look) || autre?.look;
  // Il tourne sur lui-même à chaque changement de tenue, pas à l'ouverture de l'écran.
  const signature = JSON.stringify([tenue, look]);
  const vu = useRef(signature), n = useRef(0);
  if (vu.current !== signature) { vu.current = signature; n.current++; }
  if (!autre || !look) return <main class="page"><Entete titre="Nous deux" retour="#/duo" /><Inviter vue={vue} /></main>;
  const essaie = la && !!direct.tenue && JSON.stringify(Object.entries(direct.tenue).sort()) !== JSON.stringify(Object.entries(autre.tenue).sort());
  const porte = Object.values(tenue).map(habitDe).filter((h) => !!h);
  return (
    <>
      <section class="cabine rayonne haute" style={{ background: FONDS[autre.teinte] }}>
        <Scene acteurs={[acteurDe(autre, { tenue, look, ry: .15, dort: humeurDe(vue, autre) === 'dodo' && !direct.tenue })]} decor="podium" nom={autre.nom} humeur={n.current ? { n: n.current, geste: 'tour' } : undefined} />
        <Entete titre={autre.nom} retour="#/duo">{la && <span class="direct"><i class="present" />En direct</span>}<span class="pastille">Niveau {niveauDe(autre.xp).niveau}</span></Entete>
      </section>
      <main class="page collee">
        <div class={`bloc rangee ${la ? 'valider' : ''}`} aria-live="polite">
          <Tuile n={la ? 'cintre' : 'lune'} fond="#fff" />
          <span class="grandit"><b>{!la ? `${autre.nom} n’est pas là` : direct.look ? `${autre.nom} change d’allure !` : essaie ? `${autre.nom} essaie des habits !` : `${autre.nom} est là`}</b>
            <small>{la ? 'Tu vois tout en direct, même quand son personnage tourne' : 'Voici sa dernière tenue. En direct dès son retour'}</small></span>
        </div>
        <h2>{essaie ? 'Dans la cabine' : 'Sa tenue'}</h2>
        {porte.length ? <div class="porte-liste">{porte.map((h) => <div class="bloc" key={h!.id}><Vignette id={h!.id} t={64} /><b>{h!.nom}</b><small>{NOMS_RARETE[h!.rarete]}</small></div>)}</div> : <p class="vide">Rien que des sous-vêtements !</p>}
        <div class="deux-boutons"><a class="bouton" href="#/boutique"><Ic n="cadeau" />Offrir un habit</a><a class="bouton blanc" href="#/garde-robe"><Ic n="cintre" />M’habiller</a></div>
      </main>
    </>
  );
}
