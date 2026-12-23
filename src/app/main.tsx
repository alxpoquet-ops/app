import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { render } from 'preact';
import { COLLECTIONS, habitDe } from '../partage/garderobe';
import type { Semaine, Vue } from '../partage/types';
import { Bulle, Ic, Bouille, type NomIcone } from './dessin';
import { acteurDe, nomHabit, Portrait, Scene, Vignette } from './Bonhommes';
import { Accueil } from './ecrans/Accueil';
import { Bienvenue } from './ecrans/Bienvenue';
import { Boutique } from './ecrans/Boutique';
import { Boite, Bons } from './ecrans/Cartes';
import { FaireDemande } from './ecrans/Demande';
import { Calendrier } from './ecrans/Calendrier';
import { Duo } from './ecrans/Duo';
import { Frise } from './ecrans/Frise';
import { Gratter } from './ecrans/Gratter';
import { Maison } from './ecrans/Maison';
import { Personnage } from './ecrans/Personnage';
import { Taches } from './ecrans/Taches';
import { SERVEUR } from './wordpress';
import { brancher, fermerMessage, finFete, useMagasin } from './magasin';
import { useRoute } from './outils';
import { lancer, Logo } from './Lancement';

const ONGLETS: [string, string, NomIcone, string[]][] = [
  ['', 'Maison', 'maison', ['', 'moi', 'maison', 'boutique', 'calendrier']], ['taches', 'Tâches', 'liste', ['taches']],
  ['chemin', 'Chemin', 'chemin', ['chemin']], ['bons', 'Bons', 'ticket', ['bons', 'gratter', 'boite']], ['duo', 'Duel', 'duo', ['duo', 'demande']],
];

/** Le résultat de la semaine, raconté à la personne qui tient le téléphone. */
function raconter(vue: Vue, p: Semaine) {
  const autre = vue.membres.find((m) => m.id !== vue.moi)!;
  const [mes, ses] = [p.points[vue.moi] ?? 0, p.points[autre.id] ?? 0];
  if (p.gagnants.length > 1) return { titre: 'Égalité cette semaine !', texte: `${mes} points partout. Vous avez chacun droit à une demande personnelle.` };
  return p.gagnants[0] === vue.moi
    ? { titre: 'Tu gagnes la semaine !', texte: `${mes} points contre ${ses}. Tu as droit à une demande personnelle.` }
    : { titre: `${autre.nom} gagne la semaine !`, texte: `${ses} points contre ${mes}. Sa demande personnelle arrive. Prends ta revanche !` };
}

function Fete({ vue }: { vue: Vue }) {
  const { fetes } = useMagasin();
  const e = fetes[0]?.evt;
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  if (!e || (e.type !== 'niveau' && e.type !== 'palier' && e.type !== 'collection' && e.type !== 'champion')) return null;
  const habits = e.type === 'niveau' ? e.habits : e.type === 'collection' ? [e.tresor] : [];
  const tenue = { ...moi.tenue, ...(e.type === 'collection' ? { [habitDe(e.tresor)!.place]: e.tresor } : {}) };
  const bilan = e.type === 'champion' ? raconter(vue, e) : null;
  const gagnants = e.type === 'champion' ? vue.membres.filter((m) => e.gagnants.includes(m.id)) : [];
  return (
    <div class="fete" role="dialog" aria-modal="true" aria-labelledby="fete-titre">
      <div class="fete-bulles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, width: `${12 + ((i * 7) % 22)}px`, height: `${12 + ((i * 7) % 22)}px`, animationDelay: `${(i % 7) * 0.35}s` }} />)}</div>
      <h1 id="fete-titre">{bilan ? bilan.titre : e.type === 'niveau' ? `Niveau ${e.niveau} !` : e.type === 'collection' ? 'Collection complète !' : e.type === 'palier' ? `${e.seuil} points !` : ''}</h1>
      <p>{bilan ? bilan.texte : e.type === 'niveau' ? (habits.length ? `Dans ton armoire : ${habits.map(nomHabit).join(', ')}.` : 'De nouvelles bulles pour la boutique.')
        : e.type === 'collection' ? `« ${COLLECTIONS.find((c) => c.id === e.id)?.nom} » : tu gagnes ${nomHabit(e.tresor)}.` : e.type === 'palier' ? (e.bons > 1 ? `Le coffre est ouvert : ${e.bons} bons au hasard pour toi !` : 'Tu gagnes un bon au hasard. Gratte pour le découvrir !') : ''}</p>
      <Scene key={fetes[0].type + JSON.stringify(e)} classe="fete-scene" decor="podium" nom="La fête" humeur={{ n: 1, geste: 'jump' }}
        acteurs={gagnants.length ? gagnants.map((m, i) => acteurDe(m, { x: gagnants.length > 1 ? (i ? .3 : -.3) : 0, tenue: { ...m.tenue, tete: 'couronne', compagnon: undefined } })) : [acteurDe(moi, { tenue, ry: .15 })]} />
      {habits.length > 0 && <div class="fete-habits">{habits.map((h) => <Vignette key={h} id={h} t={64} />)}</div>}
      {e.type === 'niveau' && <div class="fete-gain">+20<Bulle t={26} /></div>}
      <div class="fete-boutons">
        {e.type === 'palier' && <button type="button" class="bouton" autoFocus onClick={() => { finFete(); location.hash = '#/gratter'; }}>{e.bons > 1 ? 'Gratter mes bons' : 'Gratter mon bon'}</button>}
        <button type="button" class={`bouton ${e.type === 'palier' ? 'blanc' : ''}`} autoFocus={e.type !== 'palier'} onClick={finFete}>Continuer</button>
      </div>
    </div>
  );
}

function App() {
  const { jeton, vue, enLigne, message, bulloji } = useMagasin();
  const [page, param = ''] = useRoute();
  if (!jeton) return <Bienvenue codeLien={page === 'code' ? param : ''} />;
  if (!vue) return <div class="attente"><Logo taille={64} /><p>{enLigne ? 'On ouvre la maison…' : 'Pas de réseau. On réessaie…'}</p></div>;
  const ecran = {
    taches: <Taches vue={vue} />, gratter: <Gratter vue={vue} />, demande: <FaireDemande vue={vue} />, bons: <Bons vue={vue} />,
    boite: <Boite vue={vue} />, duo: <Duo vue={vue} />, chemin: <Frise vue={vue} />, calendrier: <Calendrier vue={vue} />,
    moi: <Personnage vue={vue} />, boutique: <Boutique vue={vue} rayon={param} />, maison: <Maison vue={vue} />,
  }[page] ?? <Accueil vue={vue} />;
  const envoyeur = bulloji && vue.membres.find((m) => m.id === bulloji.de);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const alertes: Record<string, boolean> = { bons: moi.aGratter > 0 || vue.cartes.some((c) => c.statut === 'attente' && c.proprietaire !== vue.moi), duo: moi.demande };
  return (
    <>
      {!enLigne && <div class="hors-ligne" role="status">Pas de réseau, on réessaie…</div>}
      {ecran}
      <nav class="onglets" aria-label="Navigation">
        {ONGLETS.map(([cle, nom, icone, pages]) => <a key={cle} href={`#/${cle}`} aria-current={pages.includes(page) ? 'page' : undefined}><span><Ic n={icone} />{alertes[cle] && <i class="alerte" />}</span>{nom}</a>)}
      </nav>
      {envoyeur && <div class="bulloji-geant" aria-live="polite"><Portrait m={envoyeur} cadre="pied" taille={290} /><span class="humeur"><Bouille teinte={envoyeur.teinte} humeur={bulloji!.humeur} taille={104} /></span></div>}
      <div class="messages" aria-live="polite">
        {message && <div class={message.erreur ? 'message rate' : 'message'}><span>{message.texte}</span>{message.action && <button type="button" onClick={() => { message.action!.faire(); fermerMessage(); }}>{message.action.nom}</button>}</div>}
      </div>
      <Fete vue={vue} />
    </>
  );
}

lancer();
render(<App />, document.getElementById('app')!);
brancher();
if ('serviceWorker' in navigator && import.meta.env.PROD && !SERVEUR) void navigator.serviceWorker.register('/sw.js');
