import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { COLLECTIONS, habitDe } from '../partage/garderobe';
import { BONUS_MEDAILLE, BONUS_PARFAIT, medailleDe, PAR_COFFRE } from '../partage/regles';
import type { Semaine, Vue } from '../partage/types';
import { CarteVue, Bulle, Ic, Bouille, type NomIcone } from './dessin';
import { acteurDe, nomHabit, Portrait, Scene, Vignette } from './Bonhommes';
import { Accueil } from './ecrans/Accueil';
import { Bienvenue } from './ecrans/Bienvenue';
import { Boutique } from './ecrans/Boutique';
import { BonAValider, Boite, Bons } from './ecrans/Cartes';
import { FaireDemande } from './ecrans/Demande';
import { Agenda } from './ecrans/Agenda';
import { Coffre } from './ecrans/Coffre';
import { Medailles, MedailleVue } from './ecrans/Medailles';
import { Duo } from './ecrans/Duo';
import { Autre } from './ecrans/Autre';
import { Objectif } from './ecrans/Objectif';
import { Gratter } from './ecrans/Gratter';
import { Maison } from './ecrans/Maison';
import { Personnage } from './ecrans/Personnage';
import { Taches } from './ecrans/Taches';
import { pluie, saluer } from './effets';
import { son } from './sons';
import { SERVEUR } from './wordpress';
import { agir, brancher, fermerMessage, finFete, useMagasin } from './magasin';
import { useRoute } from './outils';
import { lancer, Logo } from './Lancement';

const ONGLETS: [string, string, NomIcone, string[]][] = [
  ['', 'Agenda', 'agenda', ['', 'taches', 'calendrier', 'routines', 'coffre']], ['salon', 'Maison', 'maison', ['salon', 'moi', 'maison', 'medailles']], ['boutique', 'Boutique', 'sac', ['boutique', 'garde-robe']],
  ['objectif', 'Objectif', 'cible', ['objectif', 'chemin', 'demande']], ['bons', 'Bons', 'ticket', ['bons', 'gratter', 'boite']], ['duo', 'Nous', 'duo', ['duo', 'autre']],
];

/** Le résultat de la semaine, raconté à la personne qui tient le téléphone. */
function raconter(vue: Vue, p: Semaine) {
  const autre = vue.membres.find((m) => m.id !== vue.moi)!;
  const [mes, ses] = [p.points[vue.moi] ?? 0, p.points[autre.id] ?? 0];
  if (!p.gagnants.length) return { titre: 'Presque !', texte: `Personne n’est arrivé aux ${p.objectif ?? ''} points : ${mes} pour toi, ${ses} pour ${autre.nom}. On remet le bon ultime en jeu !` };
  if (p.gagnants.length > 1) return { titre: 'Égalité cette semaine !', texte: `${mes} points partout. Vous avez chacun votre bon ultime de la mort qui tue !` };
  return p.gagnants[0] === vue.moi
    ? { titre: 'Tu gagnes la semaine !', texte: `${mes} points contre ${ses}. Voilà ton bon ultime de la mort qui tue : demande ce que tu veux !` }
    : { titre: `${autre.nom} gagne la semaine !`, texte: `${ses} points contre ${mes}. Son bon ultime arrive. À toi la semaine prochaine ?` };
}

function Fete({ vue }: { vue: Vue }) {
  const { fetes } = useMagasin();
  const e = fetes[0]?.evt;
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  useEffect(() => { if (e) { son(e.type === 'validee' ? 'tampon' : 'fete'); pluie(e.type === 'champion' || e.type === 'objectif' || e.type === 'collection' ? 200 : 130); if (e.type === 'habitOffert' || e.type === 'offerte') saluer('love', undefined, 24); navigator.vibrate?.([30, 50, 30, 50, 90]); } }, [e]);
  if (!e || (e.type !== 'niveau' && e.type !== 'palier' && e.type !== 'collection' && e.type !== 'champion' && e.type !== 'validee' && e.type !== 'objectif' && e.type !== 'habitOffert' && e.type !== 'offerte' && e.type !== 'parfait' && e.type !== 'medaille')) return null;
  const habits = e.type === 'niveau' ? e.habits : e.type === 'collection' ? [e.tresor] : [];
  const tenue = { ...moi.tenue, ...(e.type === 'collection' ? { [habitDe(e.tresor)!.place]: e.tresor } : e.type === 'habitOffert' && habitDe(e.id) ? { [habitDe(e.id)!.place]: e.id } : {}) };
  const de = e.type === 'habitOffert' || e.type === 'offerte' ? vue.membres.find((m) => m.id === e.de)?.nom ?? 'L’autre' : '';
  const bilan = e.type === 'champion' ? raconter(vue, e) : null;
  const gagnants = e.type === 'champion' ? vue.membres.filter((m) => e.gagnants.includes(m.id)) : [];
  return (
    <div class={`fete ${e.type === 'validee' ? 'secoue' : ''}`} role="dialog" aria-modal="true" aria-labelledby="fete-titre">
      <div class="fete-bulles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, width: `${12 + ((i * 7) % 22)}px`, height: `${12 + ((i * 7) % 22)}px`, animationDelay: `${(i % 7) * 0.35}s` }} />)}</div>
      <h1 id="fete-titre" class={e.type === 'parfait' || e.type === 'medaille' || e.type === 'collection' ? 'long' : ''}>{bilan ? bilan.titre : e.type === 'parfait' ? 'Journée parfaite\u00a0!' : e.type === 'medaille' ? `Médaille ${['', 'de bronze', 'd’argent', 'd’or'][e.rang]}\u00a0!` : de ? 'Un cadeau !' : e.type === 'validee' ? 'Bon validé !' : e.type === 'niveau' ? `Niveau ${e.niveau} !` : e.type === 'collection' ? 'Collection complète !' : e.type === 'palier' ? `${e.seuil} points !` : 'Objectif atteint !'}</h1>
      <p>{bilan ? bilan.texte : e.type === 'parfait' ? (e.coffre ? `Tout ton agenda du jour est fait. ${PAR_COFFRE} journées parfaites : voilà un coffre !` : 'Tout ton agenda du jour est fait. Quel rythme !') : e.type === 'medaille' ? `« ${medailleDe(e.id)?.nom} » : ${medailleDe(e.id)?.info(medailleDe(e.id)!.seuils[e.rang - 1])}.${e.rang === 3 ? ' Et un coffre en plus !' : ''}` : e.type === 'habitOffert' ? `${de} t’offre « ${nomHabit(e.id)} ». C’est dans ta garde-robe.` : e.type === 'offerte' ? `${de} t’offre « ${e.carte.titre} ». C’est dans tes bons.` : e.type === 'validee' ? `${vue.membres.find((m) => m.id === e.membre)?.nom ?? 'L’autre'} dit oui pour « ${e.carte.titre} ». Profite bien !` : e.type === 'niveau' ? (habits.length ? `Dans ta garde-robe : ${habits.map(nomHabit).join(', ')}.` : 'De nouvelles bulles pour la boutique.')
        : e.type === 'collection' ? `« ${COLLECTIONS.find((c) => c.id === e.id)?.nom} » : tu gagnes ${nomHabit(e.tresor)}.` : e.type === 'palier' ? (e.bons > 1 ? `Double palier : ${e.bons} bons au hasard pour toi !` : 'Tu gagnes un bon au hasard. Gratte pour le découvrir !') : `Tes ${e.objectif} points de la semaine sont là. Reste en tête jusqu’à dimanche soir, et le bon ultime de la mort qui tue est à toi !`}</p>
      <Scene key={fetes[0].type + JSON.stringify(e)} classe="fete-scene" decor="podium" nom="La fête" humeur={{ n: 1, geste: 'tour' }}
        acteurs={gagnants.length ? gagnants.map((m, i) => acteurDe(m, { x: gagnants.length > 1 ? (i ? .3 : -.3) : 0, tenue: { ...m.tenue, tete: 'couronne', compagnon: undefined } })) : [acteurDe(moi, { tenue, ry: .15 })]} />
      {e.type === 'offerte' && <div class="bon-tampon"><CarteVue carte={e.carte} m={moi} /></div>}
      {e.type === 'habitOffert' && <div class="fete-habits"><Vignette id={e.id} t={84} /></div>}
      {habits.length > 0 && <div class="fete-habits">{habits.map((h) => <Vignette key={h} id={h} t={64} />)}</div>}
      {e.type === 'validee' && <div class="bon-tampon"><CarteVue carte={e.carte} m={moi} /><b>Validé</b></div>}
      {e.type === 'medaille' && <div class="fete-medaille"><MedailleVue id={e.id} rang={e.rang} t={104} /></div>}
      {(e.type === 'parfait' || e.type === 'medaille') && <div class="fete-gain">+{e.type === 'parfait' ? BONUS_PARFAIT : BONUS_MEDAILLE[e.rang]}<Bulle t={26} /></div>}
      {e.type === 'niveau' && <div class="fete-gain">+20<Bulle t={26} /></div>}
      <div class="fete-boutons">
        {e.type === 'palier' && <button type="button" class="bouton" autoFocus onClick={() => { finFete(); location.hash = '#/gratter'; }}>{e.bons > 1 ? 'Gratter mes bons' : 'Gratter mon bon'}</button>}
        {e.type === 'habitOffert' && !!habitDe(e.id) && <button type="button" class="bouton" onClick={() => { finFete(); void agir({ type: 'habit.porter', place: habitDe(e.id)!.place, id: e.id }); location.hash = '#/garde-robe'; }}>Le mettre tout de suite</button>}
        {e.type === 'champion' && moi.demande && e.gagnants.includes(vue.moi) && <button type="button" class="bouton" onClick={() => { finFete(); location.hash = '#/demande'; }}>Écrire mon bon ultime</button>}
        {(e.type === 'parfait' && e.coffre || e.type === 'medaille' && e.rang === 3) && <button type="button" class="bouton" autoFocus onClick={() => { finFete(); location.hash = '#/coffre'; }}>Ouvrir mon coffre</button>}
        <button type="button" class={`bouton ${e.type === 'palier' || e.type === 'habitOffert' || e.type === 'parfait' && e.coffre || e.type === 'medaille' && e.rang === 3 ? 'blanc' : ''}`} autoFocus={e.type !== 'palier'} onClick={finFete}>Continuer</button>
      </div>
    </div>
  );
}

const ecranDe = (vue: Vue, page: string, param: string) => ({
  // « taches » : l'adresse des notifications d'avant l'agenda.
  taches: <Agenda vue={vue} />, routines: <Taches vue={vue} />, salon: <Accueil vue={vue} />, coffre: <Coffre vue={vue} />, medailles: <Medailles vue={vue} />, gratter: <Gratter vue={vue} />, demande: <FaireDemande vue={vue} />, bons: <Bons vue={vue} />,
  boite: <Boite vue={vue} />, duo: <Duo vue={vue} />, autre: <Autre vue={vue} />, objectif: <Objectif vue={vue} />, chemin: <Objectif vue={vue} />, calendrier: <Agenda vue={vue} depart="mois" />,
  moi: <Personnage vue={vue} />, boutique: <Boutique vue={vue} rayon={param} />, 'garde-robe': <Boutique vue={vue} rayon={param} robe />, maison: <Maison vue={vue} />,
}[page] ?? <Agenda vue={vue} />);

function App() {
  const { jeton, vue, enLigne, message, bulloji, fetes } = useMagasin();
  const [page, param = ''] = useRoute();
  // Les écrans glissent du côté de l'onglet touché.
  const rang = ONGLETS.findIndex(([, , , pages]) => pages.includes(page));
  const avant = useRef(rang);
  useLayoutEffect(() => {
    const sens = Math.sign(rang - avant.current); avant.current = rang;
    if (sens && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelector('main')?.animate([{ translate: `${sens * 56}px 0`, opacity: .2 }, { translate: '0 0', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2, .9, .3, 1)' });
  }, [page]);
  // Un message qui passe en bas ne refait pas tout l'écran.
  const ecran = useMemo(() => vue && ecranDe(vue, page, param), [vue, page, param]);
  if (!jeton) return <Bienvenue codeLien={page === 'code' ? param : ''} />;
  if (!vue) return <div class="attente"><Logo taille={64} /><p>{enLigne ? 'On ouvre la maison…' : 'Pas de réseau. On réessaie…'}</p></div>;
  const envoyeur = bulloji && vue.membres.find((m) => m.id === bulloji.de);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const alertes: Record<string, boolean> = { '': !!vue.aConfirmer?.some((g) => g.membre !== vue.moi), salon: !!moi.coffres, bons: moi.aGratter > 0 || vue.cartes.some((c) => (c.statut === 'attente' || c.statut === 'demandee') && c.proprietaire !== vue.moi), objectif: moi.demande };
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
      {fetes.length ? <Fete vue={vue} /> : <BonAValider vue={vue} />}
    </>
  );
}

lancer();
render(<App />, document.getElementById('app')!);
brancher();
if ('serviceWorker' in navigator && import.meta.env.PROD && !SERVEUR) void navigator.serviceWorker.register('/sw.js');
