import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { render } from 'preact';
import { COLLECTIONS, habitDe } from '../partage/garderobe';
import type { Vue } from '../partage/types';
import { Bulle, Ic, Slime, type NomIcone } from './dessin';
import { acteurDe, nomHabit, Portrait, Scene, Vignette } from './Bonhommes';
import { Accueil } from './ecrans/Accueil';
import { Bienvenue } from './ecrans/Bienvenue';
import { Boutique } from './ecrans/Boutique';
import { Cartes, Paquet, Pioche } from './ecrans/Cartes';
import { Duo } from './ecrans/Duo';
import { Frise } from './ecrans/Frise';
import { Maison } from './ecrans/Maison';
import { Personnage } from './ecrans/Personnage';
import { Taches } from './ecrans/Taches';
import { Verdict, Voeux } from './ecrans/Voeux';
import { SERVEUR } from './wordpress';
import { brancher, fermerMessage, finFete, useMagasin } from './magasin';
import { useRoute } from './outils';

const ONGLETS: [string, string, NomIcone, string[]][] = [
  ['', 'Maison', 'maison', ['', 'frise', 'moi', 'maison', 'boutique']], ['taches', 'Tâches', 'liste', ['taches']],
  ['voeux', 'Vœux', 'voeu', ['voeux', 'voeu']], ['cartes', 'Cartes', 'cartes', ['cartes', 'pioche', 'paquet']], ['duo', 'Duo', 'duo', ['duo']],
];

function Fete({ vue }: { vue: Vue }) {
  const { fetes } = useMagasin();
  const e = fetes[0]?.evt;
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  if (!e || (e.type !== 'niveau' && e.type !== 'palier' && e.type !== 'collection')) return null;
  const habits = e.type === 'niveau' ? e.habits : e.type === 'collection' ? [e.tresor] : [];
  const tenue = { ...moi.tenue, ...(e.type === 'collection' ? { [habitDe(e.tresor)!.place]: e.tresor } : {}) };
  return (
    <div class="fete" role="dialog" aria-modal="true" aria-labelledby="fete-titre">
      <div class="fete-bulles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, width: `${12 + ((i * 7) % 22)}px`, height: `${12 + ((i * 7) % 22)}px`, animationDelay: `${(i % 7) * 0.35}s` }} />)}</div>
      <h1 id="fete-titre">{e.type === 'niveau' ? `Niveau ${e.niveau} !` : e.type === 'collection' ? 'Collection complète !' : e.final ? 'Coffre ouvert !' : `Palier ${e.seuil} !`}</h1>
      <p>{e.type === 'niveau' ? (habits.length ? `Dans ton armoire : ${habits.map(nomHabit).join(', ')}.` : 'De nouvelles bulles pour la boutique.')
        : e.type === 'collection' ? `« ${COLLECTIONS.find((c) => c.id === e.id)?.nom} » : tu gagnes ${nomHabit(e.tresor)}.` : `${e.texte}, gagné à deux.`}</p>
      <Scene key={fetes[0].type + JSON.stringify(e)} classe="fete-scene" decor="podium" nom="La fête" humeur={{ n: 1, geste: 'jump' }}
        acteurs={e.type === 'palier' && vue.membres.length > 1 ? vue.membres.map((m, i) => acteurDe(m, { x: i ? .3 : -.3, ry: i ? -.2 : .2, tenue: { ...m.tenue, compagnon: undefined } })) : [acteurDe(moi, { tenue, ry: .15 })]} />
      {habits.length > 0 && <div class="fete-habits">{habits.map((h) => <Vignette key={h} id={h} t={64} />)}</div>}
      {e.type === 'niveau' && <div class="fete-gain">+20<Bulle t={26} /></div>}
      <button type="button" class="bouton" autoFocus onClick={finFete}>Continuer</button>
    </div>
  );
}

function App() {
  const { jeton, vue, enLigne, message, slimoji } = useMagasin();
  const [page, param = ''] = useRoute();
  if (!jeton) return <Bienvenue codeLien={page === 'code' ? param : ''} />;
  if (!vue) return <div class="attente"><Slime teinte="bleu" taille={120} vivant /><p>{enLigne ? 'On ouvre la maison…' : 'Pas de réseau. On réessaie…'}</p></div>;
  const ecran = {
    taches: <Taches vue={vue} />, voeux: <Voeux vue={vue} />, voeu: <Verdict vue={vue} id={param} />, cartes: <Cartes vue={vue} />,
    pioche: <Pioche vue={vue} />, paquet: <Paquet vue={vue} />, duo: <Duo vue={vue} />, frise: <Frise vue={vue} />,
    moi: <Personnage vue={vue} />, boutique: <Boutique vue={vue} rayon={param} />, maison: <Maison vue={vue} />,
  }[page] ?? <Accueil vue={vue} />;
  const envoyeur = slimoji && vue.membres.find((m) => m.id === slimoji.de);
  const demandes = vue.cartes.some((c) => c.statut === 'attente' && c.proprietaire !== vue.moi);
  return (
    <>
      {!enLigne && <div class="hors-ligne" role="status">Pas de réseau, on réessaie…</div>}
      {ecran}
      <nav class="onglets" aria-label="Navigation">
        {ONGLETS.map(([cle, nom, icone, pages]) => <a key={cle} href={`#/${cle}`} aria-current={pages.includes(page) ? 'page' : undefined}><span><Ic n={icone} />{cle === 'cartes' && demandes && <i class="alerte" />}</span>{nom}</a>)}
      </nav>
      {envoyeur && <div class="slimoji-geant" aria-live="polite"><Portrait m={envoyeur} cadre="pied" taille={290} /><span class="humeur"><Slime teinte={envoyeur.teinte} humeur={slimoji!.humeur} taille={104} /></span></div>}
      <div class="messages" aria-live="polite">
        {message && <div class={message.erreur ? 'message rate' : 'message'}><span>{message.texte}</span>{message.action && <button type="button" onClick={() => { message.action!.faire(); fermerMessage(); }}>{message.action.nom}</button>}</div>}
      </div>
      <Fete vue={vue} />
    </>
  );
}

render(<App />, document.getElementById('app')!);
brancher();
if ('serviceWorker' in navigator && import.meta.env.PROD && !SERVEUR) void navigator.serviceWorker.register('/sw.js');
