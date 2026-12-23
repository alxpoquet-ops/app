import { useState } from 'preact/hooks';
import { dateDe, echeance, ICONES } from '../../partage/regles';
import type { Icone, Tache, Vue } from '../../partage/types';
import { Ic, Tuile } from '../dessin';
import { agir } from '../magasin';
import { AConfirmer } from './Confirmer';
import { Bourse, Entete, fondDe, iconeDe, Panneau, Pas, quandFaire, useOccupe } from '../outils';

const RYTHMES: [number, string][] = [
  [0, 'Quand il faut'], [1, 'Chaque jour'], [2, 'Tous les 2 jours'], [3, 'Tous les 3 jours'],
  [7, 'Chaque semaine'], [14, 'Toutes les 2 semaines'], [30, 'Chaque mois'], [90, 'Chaque trimestre'],
];
const EFFORTS: [number, string, string][] = [
  [10, 'Petit geste', '10 minutes ou moins'], [25, 'Bon coup de main', 'Une demi-heure'], [50, 'Gros morceau', 'Une heure'], [80, 'Chantier', 'La demi-journée'],
];

function Editeur({ tache, fermer }: { tache: Tache | null; fermer: () => void }) {
  const [nom, setNom] = useState(tache?.nom ?? '');
  const [icone, setIcone] = useState<Icone>(tache?.icone ?? 'etoile');
  const [points, setPoints] = useState(tache?.points ?? 15);
  const [rythme, setRythme] = useState(tache?.rythme ?? 7);
  const [occupe, lancer] = useOccupe();
  const garder = () => lancer(async () => {
    const v = { nom, icone, points, rythme };
    if (await agir(tache ? { type: 'tache.modifier', id: tache.id, ...v } : { type: 'tache.ajouter', ...v })) fermer();
  });
  return (
    <Panneau titre={tache ? 'Modifier la tâche' : 'Nouvelle tâche'} fermer={fermer}>
      <form class="pile" onSubmit={(e) => { e.preventDefault(); void garder(); }}>
        <label for="tnom">Nom</label>
        <input id="tnom" class="champ" maxLength={40} value={nom} onInput={(e) => setNom(e.currentTarget.value)} />
        <div class="grille-icones" role="group" aria-label="Icône">
          {ICONES.map((i) => <button type="button" key={i} aria-label={i} aria-pressed={i === icone} onClick={() => setIcone(i)}><Ic n={i} /></button>)}
        </div>
        <Pas nom="Points" info="Plus c’est long, plus ça rapporte" valeur={points} pas={5} min={5} max={200} changer={setPoints} />
        <label for="tryt">Elle revient</label>
        <select id="tryt" class="champ" value={String(rythme)} onChange={(e) => setRythme(Number(e.currentTarget.value))}>
          {RYTHMES.map(([j, n]) => <option key={j} value={String(j)}>{n}</option>)}
          {!RYTHMES.some(([j]) => j === rythme) && <option value={String(rythme)}>Tous les {rythme} jours</option>}
        </select>
        <button class="bouton" disabled={occupe || !nom.trim()}>Enregistrer</button>
        {tache && <button type="button" class="lien rouge" disabled={occupe} onClick={() => lancer(async () => { if (await agir({ type: 'tache.supprimer', id: tache.id })) fermer(); })}>Supprimer cette tâche</button>}
      </form>
    </Panneau>
  );
}

function Imprevu({ fermer }: { fermer: () => void }) {
  const [nom, setNom] = useState('');
  const [points, setPoints] = useState(10);
  const [occupe, lancer] = useOccupe();
  return (
    <Panneau titre="J’ai fait autre chose" fermer={fermer}>
      <form class="pile" onSubmit={(e) => { e.preventDefault(); void lancer(async () => { if (await agir({ type: 'tache.imprevu', nom, points })) fermer(); }); }}>
        <label for="inom">Quoi donc ?</label>
        <input id="inom" class="champ" maxLength={40} value={nom} placeholder="Réparer l’étagère" onInput={(e) => setNom(e.currentTarget.value)} />
        <div class="efforts" role="group" aria-label="Effort">
          {EFFORTS.map(([p, n, d]) => (
            <button type="button" key={p} aria-pressed={p === points} onClick={() => setPoints(p)}><b>{n}</b><small>{d}</small><span class="points">+{p}</span></button>
          ))}
        </div>
        <button class="bouton" disabled={occupe || !nom.trim()}>C’est fait</button>
      </form>
    </Panneau>
  );
}

export function Taches({ vue }: { vue: Vue }) {
  const [edite, setEdite] = useState(false);
  const [ouverte, setOuverte] = useState<Tache | 'neuve' | 'imprevu' | null>(null);
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const tri = (a: Tache, b: Tache) => (echeance(a, vue.maintenant) ?? 99) - (echeance(b, vue.maintenant) ?? 99) || a.points - b.points;
  const groupes = [
    ['Petit coup vite fait', 'jusqu’à 15 min', vue.taches.filter((t) => t.points <= 15)],
    ['Bon coup de main', '15 à 45 min', vue.taches.filter((t) => t.points > 15 && t.points < 50)],
    ['Mission du week-end', '1 h et plus', vue.taches.filter((t) => t.points >= 50)],
  ] as const;
  const duJour = vue.jour.bulles[vue.moi] ?? 0;
  return (
    <main class="page">
      <Entete titre="Tâches"><Bourse n={moi.bulles} /></Entete>
      <div class="deux-bouts">
        <button type="button" class="bouton petit" onClick={() => setOuverte('imprevu')}><Ic n="plus" />Autre chose</button>
        <button type="button" class="puce" aria-pressed={edite} onClick={() => setEdite(!edite)}><Ic n="crayon" t={18} />{edite ? 'Terminé' : 'Modifier'}</button>
      </div>
      {!edite && <AConfirmer vue={vue} />}
      {!edite && <p class="aide">Touche une tâche quand elle est faite{vue.membres.length > 1 ? ', l’autre la valide' : ''}. Aujourd’hui : {duJour} bulles sur {vue.reglages.plafond}. Tous tes points comptent pour la course.</p>}
      {edite && <button type="button" class="bloc rangee" onClick={() => setOuverte('neuve')}><Tuile n="plus" fond="#FFC83D" /><b>Ajouter une tâche à la liste</b></button>}
      {groupes.filter(([, , l]) => l.length).map(([titre, duree, l]) => (
        <section class="liste" key={titre}>
          <div class="deux-bouts base"><h2>{titre}</h2><small>{duree}</small></div>
          {[...l].sort(tri).map((t) => {
            const e = echeance(t, vue.maintenant);
            const attend = !edite && vue.aConfirmer?.some((g) => g.tacheId === t.id), fait = !edite && !attend && !!t.dernier && dateDe(t.dernier.quand) === dateDe(vue.maintenant);
            return (
              <button type="button" key={t.id} class={`tache ${attend ? 'en-cours' : fait ? 'du-jour' : ''}`} disabled={occupe} aria-label={edite ? `Modifier ${t.nom}` : `${t.nom}, plus ${t.points} points`}
                onClick={() => (edite ? setOuverte(t) : void lancer(() => agir({ type: 'tache.faire', id: t.id })))}>
                <span class="etat"><Tuile n={iconeDe(t)} fond={fondDe(t.points)} />{(attend || fait) && <i><Ic n={attend ? 'sablier' : 'ok'} t={14} e={3} /></i>}</span>
                <span class="grandit"><b>{t.nom}</b><small class={e !== null && e < 0 ? 'retard' : ''}>{quandFaire(vue, t)}</small></span>
                {edite ? <Ic n="crayon" /> : <span class="points">+{t.points}</span>}
              </button>
            );
          })}
        </section>
      ))}
      {ouverte === 'imprevu' && <Imprevu fermer={() => setOuverte(null)} />}
      {ouverte && ouverte !== 'imprevu' && <Editeur tache={ouverte === 'neuve' ? null : ouverte} fermer={() => setOuverte(null)} />}
    </main>
  );
}
