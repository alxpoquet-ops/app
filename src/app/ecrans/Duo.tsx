import { dateDe, GESTES_DEFI, heureDe, SLIMOJIS } from '../../partage/regles';
import type { Entree, Vue } from '../../partage/types';
import { Ic, Slime, type NomIcone } from '../dessin';
import { agir } from '../magasin';
import { Barre, Entete, humeurDe, useOccupe } from '../outils';
import { Inviter } from './Accueil';

const ICONES: Partial<Record<Entree['type'], NomIcone>> = { palier: 'cadeau', defi: 'flamme' };

function Ligne({ vue, e }: { vue: Vue; e: Entree }) {
  const m = vue.membres.find((x) => x.id === e.membre);
  // Écrit pour celui qui reçoit : l'expéditeur lit une autre phrase.
  const envoye = e.type === 'slimoji' && e.membre === vue.moi;
  const titre = e.type === 'tache' ? `${m?.nom ?? 'Un slime'} : ${e.texte}` : envoye ? `Tu as envoyé « ${SLIMOJIS.find((s) => s.humeur === e.humeur)?.nom ?? 'un slimoji'} »` : e.texte;
  const cejour = dateDe(e.quand) === dateDe(vue.maintenant);
  const quand = cejour ? heureDe(e.quand) : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(e.quand);
  return (
    <li>
      {m ? <Slime teinte={m.teinte} chapeau={m.chapeau} humeur={e.humeur ?? 'joie'} taille={42} /> : <span class="tuile" style={{ width: '42px', height: '42px', background: '#FFC83D' }}><Ic n={ICONES[e.type] ?? 'etoile'} /></span>}
      <span class="grandit"><b>{titre}</b>{e.type === 'tache' && <small>{e.points ? `+${e.points} points` : 'Pour la gloire, plafond atteint'}</small>}</span>
      <time>{quand}</time>
    </li>
  );
}

export function Duo({ vue }: { vue: Vue }) {
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  if (!autre) return <main class="page"><Entete titre="Duo" /><Inviter vue={vue} /></main>;
  const la = vue.presents.includes(autre.id);
  const gestes = (id: string) => Math.min(GESTES_DEFI, vue.jour.gestes[id] ?? 0);
  const fait = gestes(moi.id) + gestes(autre.id);
  const reste = GESTES_DEFI - gestes(moi.id);
  return (
    <>
      <section class="scene-duo">
        <svg aria-hidden="true" viewBox="0 0 390 262" preserveAspectRatio="xMidYMax slice"><path d="M-300 206C110 184 280 184 700 206V262H-300Z" fill="#FF8A7A" /></svg>
        <Entete titre={la ? `${autre.nom} est là` : `${autre.nom} et toi`}>{la && <span class="direct"><i class="present" />En direct</span>}</Entete>
        <div class="scene-slimes">
          <Slime teinte={moi.teinte} chapeau={moi.chapeau} humeur={humeurDe(vue, moi)} taille={128} vivant />
          <Slime teinte={autre.teinte} chapeau={autre.chapeau} humeur={humeurDe(vue, autre)} taille={128} vivant />
        </div>
      </section>
      <main class="page collee">
        <div class="deux-bouts base"><h2>Envoyer un slimoji</h2></div>
        <div class="slimojis">
          {SLIMOJIS.map((s) => (
            <button type="button" key={s.humeur} disabled={occupe} onClick={() => lancer(() => agir({ type: 'slimoji', humeur: s.humeur }))}>
              <Slime teinte={moi.teinte} humeur={s.humeur} taille={46} />{s.nom}
            </button>
          ))}
        </div>
        <section class="bloc nuit">
          <div class="deux-bouts base"><h2>Défi du jour, à deux</h2><b class="titre or">+15</b></div>
          <p>{vue.jour.defi ? 'Réussi ! Les bulles sont dans vos poches.' : reste > 0 ? `Deux tâches chacun. Il t’en reste ${reste}.` : `Ta part est faite. On attend ${autre.nom}.`}</p>
          <Barre part={fait / (GESTES_DEFI * 2)} sombre />
        </section>
        <h2>Ce qui s’est passé</h2>
        <ul class="bloc journal">{vue.journal.slice(0, 40).map((e) => <Ligne key={e.id} vue={vue} e={e} />)}</ul>
      </main>
    </>
  );
}
