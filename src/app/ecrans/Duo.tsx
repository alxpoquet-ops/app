import { avanceeDefi, avanceeMission, BONUS_DEFI, BONUS_MISSION, BULLOJIS, dateDe, defiDe, heureDe, missionFaite, missionsDe, objectifDe } from '../../partage/regles';
import type { Entree, Vue } from '../../partage/types';
import { acteurDe, Portrait, Scene } from '../Bonhommes';
import { Ic, Bouille, Tuile, type NomIcone } from '../dessin';
import { Classement, Couronne, Palmares, phraseCourse, resteSemaine } from '../Course';
import { saluer } from '../effets';
import { agir } from '../magasin';
import { son } from '../sons';
import { Barre, Entete, humeurDe, useOccupe } from '../outils';
import { Humeurs, Inviter } from './Accueil';
import { AConfirmer } from './Confirmer';
import { BanniereDemande } from './Demande';

const ICONES: Partial<Record<Entree['type'], NomIcone>> = { palier: 'cadeau', duel: 'flamme', mission: 'flamme', habit: 'linge', parfait: 'etoile', coffre: 'coffre', medaille: 'medaille' };

function Ligne({ vue, e }: { vue: Vue; e: Entree }) {
  const m = vue.membres.find((x) => x.id === e.membre);
  // Écrit pour celui qui reçoit : l'expéditeur lit une autre phrase.
  const envoye = e.type === 'bulloji' && e.membre === vue.moi;
  const titre = e.type === 'tache' ? `${m?.nom ?? 'Quelqu’un'} : ${e.texte}` : envoye ? `Tu as envoyé « ${BULLOJIS.find((s) => s.humeur === e.humeur)?.nom ?? 'un bulloji'} »` : e.texte;
  const cejour = dateDe(e.quand) === dateDe(vue.maintenant);
  const quand = cejour ? heureDe(e.quand) : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(e.quand);
  return (
    <li>
      {m ? e.humeur ? <Bouille teinte={m.teinte} humeur={e.humeur} taille={42} /> : <Portrait m={m} taille={46} /> : <span class="tuile" style={{ width: '42px', height: '42px', background: '#FFC83D' }}><Ic n={ICONES[e.type] ?? 'etoile'} /></span>}
      <span class="grandit"><b>{titre}</b>{e.type === 'tache' && <small>{`+${e.points} points${(e.bulles ?? 0) < (e.points ?? 0) ? ', plafond de bulles atteint' : ''}`}</small>}</span>
      <time>{quand}</time>
    </li>
  );
}

export function Duo({ vue }: { vue: Vue }) {
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  if (!autre) return <main class="page"><Entete titre="Nous deux" /><Inviter vue={vue} /></main>;
  const la = vue.presents.includes(autre.id);
  const defi = defiDe(vue);
  const { duel } = vue.jour;
  const dernier = vue.journal.find((e) => e.type === 'bulloji');
  return (
    <>
      <section class="scene-duo">
        <Scene decor="planete" nom="Votre petite planète" humeur={dernier ? { n: dernier.id, cle: dernier.membre ?? undefined, geste: 'wave' } : undefined}
          acteurs={[acteurDe(moi, { x: -.36, ry: .2, cote: -1, dort: humeurDe(vue, moi) === 'dodo' }), acteurDe(autre, { x: .36, ry: -.2, dort: humeurDe(vue, autre) === 'dodo' })]} />
        <Humeurs vue={vue} />
        <Entete titre={la ? `${autre.nom} est là` : `${autre.nom} et toi`}>{la && <span class="direct"><i class="present" />En direct</span>}</Entete>
      </section>
      <main class="page collee">
        <AConfirmer vue={vue} />
        <BanniereDemande vue={vue} />
        <section class="bloc">
          <div class="deux-bouts base"><h2>{phraseCourse(vue)}</h2><small>{resteSemaine(vue)}</small></div>
          <Classement vue={vue} />
          <div class="recompense"><Couronne t={44} /><span class="grandit"><b>À gagner : le bon ultime</b><small>Fais {objectifDe(vue)} points et finis la semaine en tête. Tu demandes alors ce que tu veux à {autre.nom}</small></span></div>
        </section>
        <section class="bloc nuit">
          <div class="deux-bouts base"><h2>Défi du jour : {defi.nom}</h2><b class="titre or">+{BONUS_DEFI}</b></div>
          <p>{duel ? (duel === moi.id ? 'Bravo ! Les bulles sont à toi.' : `${autre.nom} a fini en premier. On remet ça demain !`) : `${defi.info} gagne.`}</p>
          {[moi, autre].map((m) => <div key={m.id} class="defi-ligne"><span>{m.nom}</span><Barre part={avanceeDefi(vue, m.id) / defi.cible} sombre /><b>{avanceeDefi(vue, m.id)}/{defi.cible}</b></div>)}
        </section>
        <section class="bloc pile missions">
          <div class="deux-bouts base"><h2>Tes défis de la semaine</h2><small>+{BONUS_MISSION} bulles chacun</small></div>
          {missionsDe(vue).map((x) => {
            const fait = missionFaite(vue, moi.id, x.id), n = fait ? x.cible : avanceeMission(vue, moi.id, x);
            return (
              <div class="rangee" key={x.id}>
                <Tuile n={fait ? 'ok' : 'flamme'} fond={fait ? '#BDF2CC' : '#FFEBB0'} t={40} />
                <span class="grandit"><span class="deux-bouts base"><b>{x.nom}</b><b class="titre">{fait ? 'Réussi' : `${n}/${x.cible}`}</b></span><Barre part={n / x.cible} /><small>{x.info}{missionFaite(vue, autre.id, x.id) && `. Déjà réussi par ${autre.nom}`}</small></span>
              </div>
            );
          })}
        </section>
        <a class="bloc rangee voir-autre" href="#/autre"><Portrait m={autre} taille={58} /><span class="grandit"><b>Voir la tenue de {autre.nom}</b><small>{la ? 'En direct, en ce moment' : 'En grand, sous toutes les coutures'}</small></span><Ic n="droite" t={20} /></a>
        <div class="deux-bouts base"><h2>Envoyer un bulloji</h2></div>
        <div class="bullojis">
          {BULLOJIS.map((s) => (
            <button type="button" key={s.humeur} disabled={occupe} onClick={() => lancer(async () => { if (await agir({ type: 'bulloji', humeur: s.humeur })) { saluer(s.humeur); son('pop'); } })}>
              <Bouille teinte={moi.teinte} humeur={s.humeur} taille={46} />{s.nom}
            </button>
          ))}
        </div>
        <h2>Ce qui s’est passé</h2>
        <ul class="bloc journal">{vue.journal.slice(0, 40).map((e) => <Ligne key={e.id} vue={vue} e={e} />)}</ul>
        <Palmares vue={vue} />
      </main>
    </>
  );
}
