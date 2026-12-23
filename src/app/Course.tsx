import { autreDe, joursRestantsDeLaSemaine, objectifDe, pointsDe, totalDe } from '../partage/regles';
import type { Vue } from '../partage/types';
import { Portrait, Vignette } from './Bonhommes';
import { Barre } from './outils';

const dePoints = (n: number) => `${n} point${n > 1 ? 's' : ''}`;

/** La personne seule en tête cette semaine, ou null. */
export function enTete(vue: Vue) {
  const autre = autreDe(vue, vue.moi);
  if (!autre) return null;
  const ecart = pointsDe(vue, vue.moi) - pointsDe(vue, autre.id);
  return ecart ? (ecart > 0 ? vue.moi : autre.id) : null;
}

/** « Tu mènes de 35 points », vu par la personne qui tient le téléphone. */
export function phraseCourse(vue: Vue) {
  const autre = autreDe(vue, vue.moi);
  const mes = pointsDe(vue, vue.moi);
  if (!autre) return `Tu as ${dePoints(mes)}`;
  const ecart = mes - pointsDe(vue, autre.id);
  if (!ecart) return mes ? 'Égalité parfaite !' : 'La semaine commence';
  return ecart > 0 ? `Tu mènes de ${dePoints(ecart)}` : `${autre.nom} mène de ${dePoints(-ecart)}`;
}

/** « encore 3 jours », jusqu'au dimanche soir. */
export function resteSemaine(vue: Vue) {
  const j = joursRestantsDeLaSemaine(vue.maintenant);
  return j ? `encore ${j} jour${j > 1 ? 's' : ''}` : 'dernier jour !';
}
/** « 21 déc. » à partir de 2026-12-21. */
export const jourCourt = (date: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

export const Couronne = ({ t = 26 }: { t?: number }) => <Vignette id="couronne" t={t} />;

export function Classement({ vue }: { vue: Vue }) {
  const tete = enTete(vue);
  const rangs = [...vue.membres].sort((a, b) => pointsDe(vue, b.id) - pointsDe(vue, a.id));
  const max = Math.max(objectifDe(vue), pointsDe(vue, rangs[0].id));
  return (
    <ol class="classement">
      {rangs.map((m) => (
        <li key={m.id}>
          <Portrait m={m} taille={54} />
          <div class="grandit">
            <div class="deux-bouts base"><b>{m.nom}{m.id === tete && <Couronne />}</b><b class="titre">{pointsDe(vue, m.id)}</b></div>
            <Barre part={pointsDe(vue, m.id) / max} />
            <div class="deux-bouts petit"><small>{vue.jour.points[m.id] ? `+${vue.jour.points[m.id]} aujourd’hui` : 'Rien aujourd’hui'}</small><small>Total : {totalDe(vue, m.id).toLocaleString('fr-FR')}</small></div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Palmares({ vue }: { vue: Vue }) {
  if (!vue.palmares.length) return null;
  const nom = (id: string) => vue.membres.find((m) => m.id === id)?.nom ?? '';
  return (
    <>
      <h2>Les semaines passées</h2>
      <ul class="bloc journal">
        {vue.palmares.map((p) => (
          <li key={p.debut}>
            <Couronne t={42} />
            <span class="grandit"><b>{!p.gagnants.length ? 'Objectif manqué' : p.gagnants.length > 1 ? 'Égalité' : nom(p.gagnants[0])}</b><small>{vue.membres.map((m) => `${m.nom} ${p.points[m.id] ?? 0}`).join(', ')}</small></span>
            <time>{jourCourt(p.debut)}</time>
          </li>
        ))}
      </ul>
    </>
  );
}
