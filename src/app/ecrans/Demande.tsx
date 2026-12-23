import { useState } from 'preact/hooks';
import { SCENES } from '../../partage/regles';
import type { ModeleCarte, Scene, Vue } from '../../partage/types';
import { CarteVue, Ic } from '../dessin';
import { Couronne } from '../Course';
import { agir, dire } from '../magasin';
import { Entete, Pas, useOccupe } from '../outils';
import { NOMS_SCENE } from './Cartes';

const IDEES: [string, string, Scene][] = [
  ['Massage de 20 minutes', 'Avec de la musique douce', 'bain'],
  ['Petit-déj au lit', 'Dimanche matin', 'lit'],
  ['Soirée de mon choix', 'Film, jeu ou sortie, je décide', 'film'],
  ['Mon plat préféré', 'Cuisiné pour moi', 'resto'],
  ['Grasse matinée', 'Personne ne me réveille', 'lit'],
  ['Balade à deux', 'Une après-midi dehors', 'foret'],
];

/** Visible seulement par la personne qui a gagné la semaine. */
export function BanniereDemande({ vue }: { vue: Vue }) {
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const envoyee = vue.cartes.find((c) => c.origine === 'demande' && c.statut === 'attente' && c.proprietaire === moi.id);
  if (envoyee) return <div class="bloc jaune rangee"><Couronne t={46} /><span class="grandit"><b>{envoyee.titre}</b><small>Ton bon ultime attend une réponse</small></span></div>;
  if (!moi.demande) return null;
  return (
    <a class="bloc jaune rangee" href="#/demande">
      <Couronne t={46} />
      <span class="grandit"><b>Ton bon ultime de la mort qui tue</b><small>Tu as gagné la semaine. Écris-le avant dimanche soir</small></span>
      <Ic n="droite" t={20} />
    </a>
  );
}

export function FaireDemande({ vue }: { vue: Vue }) {
  const [c, setC] = useState<Pick<ModeleCarte, 'titre' | 'detail' | 'scene' | 'euros'>>({ titre: '', detail: '', scene: 'cadeau', euros: 0 });
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const maj = (p: Partial<typeof c>) => setC({ ...c, ...p });
  if (!moi.demande || !autre) return <main class="page"><Entete titre="Le bon ultime" retour="#/objectif" /><p>Il est pour la personne qui atteint l’objectif de la semaine et qui est en tête le dimanche soir. À toi de jouer !</p></main>;
  const envoyer = () => lancer(async () => {
    if (await agir({ type: 'demande.faire', ...c })) { dire(`Bon ultime envoyé à ${autre.nom}`); location.hash = '#/bons'; }
  });
  return (
    <main class="page">
      <Entete titre="Ton bon ultime" retour="#/objectif" />
      <p>C’est le bon de la mort qui tue : demande ce que tu veux à {autre.nom}, une seule chose.</p>
      <div class="centre penche"><CarteVue carte={{ ...c, origine: 'demande' as const, rarete: 'legendaire', titre: c.titre || 'Ton bon ultime', detail: c.detail || '…' }} m={moi} /></div>
      <form class="pile" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
        <label for="dtitre">Ce que tu veux</label>
        <input id="dtitre" class="champ" maxLength={28} value={c.titre} placeholder="Massage de 20 minutes" onInput={(e) => maj({ titre: e.currentTarget.value })} />
        <div class="puces">{IDEES.map(([titre, detail, scene]) => <button type="button" class="puce" key={titre} aria-pressed={c.titre === titre} onClick={() => maj({ titre, detail, scene })}>{titre}</button>)}</div>
        <label for="ddetail">Précision (facultatif)</label>
        <input id="ddetail" class="champ" maxLength={60} value={c.detail} placeholder="Samedi soir" onInput={(e) => maj({ detail: e.currentTarget.value })} />
        <label for="dscene">Image</label>
        <select id="dscene" class="champ" value={c.scene} onChange={(e) => maj({ scene: e.currentTarget.value as Scene })}>{SCENES.map((s) => <option key={s} value={s}>{NOMS_SCENE[s]}</option>)}</select>
        <Pas nom="Coût réel" info={`Il reste ${vue.budgetRestant} € ce mois-ci`} valeur={c.euros} pas={5} min={0} max={vue.budgetRestant} unite=" €" changer={(euros) => maj({ euros })} />
        <button class="bouton" disabled={occupe || !c.titre.trim()}>Demander à {autre.nom}</button>
      </form>
    </main>
  );
}
