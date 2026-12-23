import { dateDe, GESTES_DEFI, heureDe, SLIMOJIS } from '../../partage/regles';
import type { Entree, Vue } from '../../partage/types';
import { acteurDe, Portrait, Scene } from '../Bonhommes';
import { Ic, Slime, type NomIcone } from '../dessin';
import { agir } from '../magasin';
import { Barre, Entete, humeurDe, useOccupe } from '../outils';
import { Humeurs, Inviter } from './Accueil';

const ICONES: Partial<Record<Entree['type'], NomIcone>> = { palier: 'cadeau', defi: 'flamme', habit: 'linge' };

function Ligne({ vue, e }: { vue: Vue; e: Entree }) {
  const m = vue.membres.find((x) => x.id === e.membre);
  // Écrit pour celui qui reçoit : l'expéditeur lit une autre phrase.
  const envoye = e.type === 'slimoji' && e.membre === vue.moi;
  const titre = e.type === 'tache' ? `${m?.nom ?? 'Quelqu’un'} : ${e.texte}` : envoye ? `Tu as envoyé « ${SLIMOJIS.find((s) => s.humeur === e.humeur)?.nom ?? 'un slimoji'} »` : e.texte;
  const cejour = dateDe(e.quand) === dateDe(vue.maintenant);
  const quand = cejour ? heureDe(e.quand) : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(e.quand);
  return (
    <li>
      {m ? e.humeur ? <Slime teinte={m.teinte} humeur={e.humeur} taille={42} /> : <Portrait m={m} taille={46} /> : <span class="tuile" style={{ width: '42px', height: '42px', background: '#FFC83D' }}><Ic n={ICONES[e.type] ?? 'etoile'} /></span>}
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
  const dernier = vue.journal.find((e) => e.type === 'slimoji');
  const fait = gestes(moi.id) + gestes(autre.id);
  const reste = GESTES_DEFI - gestes(moi.id);
  return (
    <>
      <section class="scene-duo">
        <Scene decor="planete" nom="Votre petite planète" humeur={dernier ? { n: dernier.id, cle: dernier.membre ?? undefined, geste: 'wave' } : undefined}
          acteurs={[acteurDe(moi, { x: -.36, ry: .2, cote: -1, dort: humeurDe(vue, moi) === 'dodo' }), acteurDe(autre, { x: .36, ry: -.2, dort: humeurDe(vue, autre) === 'dodo' })]} />
        <Humeurs vue={vue} />
        <Entete titre={la ? `${autre.nom} est là` : `${autre.nom} et toi`}>{la && <span class="direct"><i class="present" />En direct</span>}</Entete>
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
