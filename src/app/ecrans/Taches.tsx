import { useMemo, useState } from 'preact/hooks';
import { dateDe, direJour, direRythme, LIBRE, planifiee, prochaine, quiFait, TOUR, agendaDe, plusJours } from '../../partage/regles';
import type { Tache, Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic, Tuile } from '../dessin';
import { eclater } from '../effets';
import { agir, dire } from '../magasin';
import { son } from '../sons';
import { ENCRES, Entete, fondDe, iconeDe, nomDe, nous, Panneau, useOccupe } from '../outils';
import { Editeur, Fiche } from './Fiche';

const EFFORTS: [number, string, string][] = [
  [10, 'Petit geste', '10 minutes ou moins'], [25, 'Bon coup de main', 'Une demi-heure'], [50, 'Gros morceau', 'Une heure'], [80, 'Chantier', 'La demi-journée'],
];
export function Imprevu({ fermer }: { fermer: () => void }) {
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

/** Toutes les tâches de la maison, rangées par rythme. C'est ici qu'on décide : tous les combien, et qui. */
export function Taches({ vue }: { vue: Vue }) {
  const [ouverte, setOuverte] = useState<Tache | null>(null);
  const [neuve, setNeuve] = useState(false);
  const [partage, setPartage] = useState(false);
  const [occupe, lancer] = useOccupe();
  const auj = dateDe(vue.maintenant);
  const parSemaine = (t: Tache) => (t.jours?.length ? 7 / t.jours.length : t.rythme);
  const quand = (t: Tache) => prochaine(t, auj) ?? '9';
  const groupes = ([
    ['Presque tous les jours', vue.taches.filter((t) => !t.unique && planifiee(t) && parSemaine(t) <= 2)],
    ['Dans la semaine', vue.taches.filter((t) => !t.unique && planifiee(t) && parSemaine(t) > 2 && parSemaine(t) <= 7)],
    ['De temps en temps', vue.taches.filter((t) => !t.unique && planifiee(t) && parSemaine(t) > 7)],
    ['Une seule fois', vue.taches.filter((t) => t.unique)],
    ['Au besoin', vue.taches.filter((t) => !planifiee(t))],
  ] as [string, Tache[]][]).filter(([, l]) => l.length);
  // Le partage des deux semaines qui viennent, en points.
  const parts = useMemo(() => {
    const l = agendaDe(vue, auj, plusJours(auj, 13), vue.maintenant);
    return nous(vue).map((m) => ({ m, n: l.reduce((s, c) => s + (c.qui === m.id ? c.tache.points : c.qui === null ? c.tache.points / vue.membres.length : 0), 0) }));
  }, [vue]);
  const total = parts.reduce((s, p) => s + p.n, 0) || 1;
  const repartir = () => lancer(async () => { if (!await agir({ type: 'agenda.repartir' })) return; setPartage(false); son('achat'); eclater(undefined, 30); dire('C’est réparti, à parts égales'); });
  return (
    <main class="page">
      <Entete titre="Nos tâches" retour="#/"><button type="button" class="rond ajouter" aria-label="Ajouter une tâche" onClick={() => setNeuve(true)}><Ic n="plus" e={3} /></button></Entete>
      {parts.length > 1 && (
        <section class="bloc pile balance">
          <div class="deux-bouts base"><h2>Qui fait quoi ?</h2><small>Les 2 semaines qui viennent</small></div>
          <div class="balance-barre">{parts.map(({ m, n }) => <span key={m.id} style={{ flexGrow: n / total, background: ENCRES[m.teinte] }}>{Math.round((n / total) * 100)} %</span>)}</div>
          <div class="deux-bouts">{parts.map(({ m, n }) => <span key={m.id} class="rangee"><Portrait m={m} taille={38} /><span><b>{m.nom}</b><small class="ligne">{Math.round(n)} points</small></span></span>)}</div>
          <button type="button" class="bouton clair" disabled={occupe} onClick={() => setPartage(true)}><Ic n="etoile" />Tout répartir à parts égales</button>
        </section>
      )}
      <p class="aide">Touche une tâche pour dire tous les combien elle revient, et qui s’en charge.</p>
      {groupes.map(([titre, l]) => (
        <section class="liste" key={titre}>
          <div class="deux-bouts base"><h2>{titre}</h2><small>{l.length}</small></div>
          {[...l].sort((a, b) => (quand(a) < quand(b) ? -1 : 1)).map((t) => {
            const d = prochaine(t, auj), qui = quiFait(vue, t), m = vue.membres.find((x) => x.id === qui);
            return (
              <button type="button" key={t.id} class="tache" aria-label={`Régler ${t.nom}`} onClick={() => setOuverte(t)}>
                <Tuile n={iconeDe(t)} fond={fondDe(t.points)} />
                <span class="grandit"><b>{t.nom}</b><small>{direRythme(t)}{vue.membres.length > 1 && planifiee(t) ? (t.qui === LIBRE ? ', le premier qui peut' : t.qui && t.qui !== TOUR ? `, toujours ${nomDe(vue, t.qui)}` : ', chacun son tour') : ''}</small></span>
                {d && <span class="prochaine">{m && vue.membres.length > 1 && <Portrait m={m} taille={30} />}<small class={d < auj ? 'retard' : ''}>{d < auj ? 'En retard' : direJour(d, auj).replace('Aujourd’hui', 'Auj.')}</small></span>}
              </button>
            );
          })}
        </section>
      ))}
      <button type="button" class="bouton" onClick={() => setNeuve(true)}><Ic n="plus" />Ajouter une tâche</button>
      {ouverte && <Fiche vue={vue} tache={ouverte} fermer={() => setOuverte(null)} />}
      {neuve && <Editeur vue={vue} tache={null} fermer={() => setNeuve(false)} />}
      {partage && <Panneau titre="Tout répartir ?" fermer={() => setPartage(false)}><p>L’agenda est refait à partir d’aujourd’hui, à parts égales. Les rythmes ne changent pas, et les tâches réservées à quelqu’un le restent.</p><div class="deux-boutons"><button type="button" class="bouton blanc" onClick={() => setPartage(false)}>Annuler</button><button type="button" class="bouton" disabled={occupe} onClick={repartir}>Répartir</button></div></Panneau>}
    </main>
  );
}
