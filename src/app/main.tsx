import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { render } from 'preact';
import { CHAPEAUX } from '../partage/regles';
import type { Vue } from '../partage/types';
import { Bulle, Ic, Slime, type NomIcone } from './dessin';
import { Accueil } from './ecrans/Accueil';
import { Bienvenue } from './ecrans/Bienvenue';
import { Cartes, Paquet, Pioche } from './ecrans/Cartes';
import { Duo } from './ecrans/Duo';
import { Frise } from './ecrans/Frise';
import { Maison } from './ecrans/Maison';
import { MonSlime } from './ecrans/Slime';
import { Taches } from './ecrans/Taches';
import { Verdict, Voeux } from './ecrans/Voeux';
import { SERVEUR } from './wordpress';
import { brancher, fermerMessage, finFete, useMagasin } from './magasin';
import { useRoute } from './outils';

const ONGLETS: [string, string, NomIcone, string[]][] = [
  ['', 'Maison', 'maison', ['', 'frise', 'slime', 'maison']], ['taches', 'Tâches', 'liste', ['taches']],
  ['voeux', 'Vœux', 'voeu', ['voeux', 'voeu']], ['cartes', 'Cartes', 'cartes', ['cartes', 'pioche', 'paquet']], ['duo', 'Duo', 'duo', ['duo']],
];

function Fete({ vue }: { vue: Vue }) {
  const { fetes } = useMagasin();
  const e = fetes[0]?.evt;
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  if (!e || (e.type !== 'niveau' && e.type !== 'palier')) return null;
  const tenue = e.type === 'niveau' && CHAPEAUX.find((c) => c.id === e.chapeau);
  return (
    <div class="fete" role="dialog" aria-modal="true" aria-labelledby="fete-titre">
      <div class="fete-bulles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, width: `${12 + ((i * 7) % 22)}px`, height: `${12 + ((i * 7) % 22)}px`, animationDelay: `${(i % 7) * 0.35}s` }} />)}</div>
      <h1 id="fete-titre">{e.type === 'niveau' ? `Niveau ${e.niveau} !` : e.final ? 'Coffre ouvert !' : `Palier ${e.seuil} !`}</h1>
      <p>{e.type === 'niveau' ? (tenue ? `${moi.nom} gagne la tenue ${tenue.nom}.` : `${moi.nom} grandit encore.`) : `${e.texte}, gagné à deux.`}</p>
      <div class="fete-slimes">
        {e.type === 'niveau'
          ? <Slime teinte={moi.teinte} chapeau={moi.chapeau} taille={240} vivant />
          : vue.membres.map((m) => <Slime key={m.id} teinte={m.teinte} chapeau={m.chapeau} humeur="love" taille={150} vivant />)}
      </div>
      {e.type === 'niveau' && <div class="fete-gain">+20<Bulle t={26} /></div>}
      <button type="button" class="bouton" autoFocus onClick={finFete}>Continuer</button>
    </div>
  );
}

function App() {
  const { jeton, vue, enLigne, message, slimoji } = useMagasin();
  const [page, param = ''] = useRoute();
  if (!jeton) return <Bienvenue codeLien={page === 'code' ? param : ''} />;
  if (!vue) return <div class="attente"><Slime teinte="bleu" chapeau="pousse" taille={140} vivant /><p>{enLigne ? 'On ouvre la maison…' : 'Pas de réseau. On réessaie…'}</p></div>;
  const ecran = {
    taches: <Taches vue={vue} />, voeux: <Voeux vue={vue} />, voeu: <Verdict vue={vue} id={param} />, cartes: <Cartes vue={vue} />,
    pioche: <Pioche vue={vue} />, paquet: <Paquet vue={vue} />, duo: <Duo vue={vue} />, frise: <Frise vue={vue} />,
    slime: <MonSlime vue={vue} />, maison: <Maison vue={vue} />,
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
      {envoyeur && <div class="slimoji-geant" aria-live="polite"><Slime teinte={envoyeur.teinte} chapeau={envoyeur.chapeau} humeur={slimoji!.humeur} taille={220} /></div>}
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
