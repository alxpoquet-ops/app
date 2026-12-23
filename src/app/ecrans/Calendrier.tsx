import { useState } from 'preact/hooks';
import { dateDe, semaineDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic } from '../dessin';
import { Entete } from '../outils';

/** Un ton par jour, du lundi au dimanche. */
const PASTELS = ['#FFD6DE', '#FFE0C7', '#FFF0B8', '#D3F3D2', '#CDEDF6', '#D5DFFC', '#E9DAF8'];
const LETTRES = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

const plus = (date: string, jours: number) => new Date(Date.parse(date) + jours * 86_400_000).toISOString().slice(0, 10);
const moisPlus = (mois: string, n: number) => { const d = new Date(`${mois}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const ecrire = (date: string, o: Intl.DateTimeFormatOptions) => { const s = new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' }).format(Date.parse(date)); return s[0].toUpperCase() + s.slice(1); };
const rang = (date: string) => (new Date(date).getUTCDay() + 6) % 7;
/** Moi d'abord, l'autre ensuite : toujours dans le même ordre. */
const nous = (vue: Vue) => [...vue.membres].sort((a) => (a.id === vue.moi ? -1 : 1));
const traces = (vue: Vue, date: string) => nous(vue).filter((m) => vue.calendrier[date]?.[m.id]);

function Tetes({ vue, date }: { vue: Vue; date: string }) {
  const l = traces(vue, date);
  return <span class="tetes">{l.map((m) => <Portrait key={m.id} m={m} taille={l.length > 1 ? 30 : 38} />)}</span>;
}
const dire = (vue: Vue, date: string) => traces(vue, date).map((m) => m.nom).join(' et ') || 'personne';

/** Les sept jours de la semaine, pour l'accueil. */
export function SemaineEnTetes({ vue }: { vue: Vue }) {
  const lundi = semaineDe(vue.maintenant), jour = dateDe(vue.maintenant);
  return (
    <a class="bloc semaine-tetes" href="#/calendrier">
      <span class="deux-bouts base"><b class="titre">Notre calendrier</b><Ic n="droite" t={18} /></span>
      <span class="sept">{LETTRES.map((l, i) => {
        const date = plus(lundi, i);
        return <span key={date} class={`case ${date === jour ? 'cejour' : ''} ${vue.calendrier[date] ? '' : 'vide'}`} style={{ background: PASTELS[i] }} role="img" aria-label={`${JOURS[i]} : ${dire(vue, date)}`}><small>{l}</small><Tetes vue={vue} date={date} /></span>;
      })}</span>
    </a>
  );
}

export function Calendrier({ vue }: { vue: Vue }) {
  const jour = dateDe(vue.maintenant);
  const [mois, setMois] = useState(jour.slice(0, 7));
  const [choisi, setChoisi] = useState(jour);
  const premier = `${mois}-01`;
  const nombre = new Date(Date.UTC(+mois.slice(0, 4), +mois.slice(5), 0)).getUTCDate();
  const dates = Array.from({ length: nombre }, (_, i) => plus(premier, i));
  const debut = Object.keys(vue.calendrier).sort()[0]?.slice(0, 7) ?? mois;
  const aller = (n: number) => { const m = moisPlus(mois, n); setMois(m); setChoisi(m === jour.slice(0, 7) ? jour : `${m}-01`); };
  const presents = traces(vue, choisi);
  return (
    <main class="page">
      <Entete titre="Notre calendrier" retour="#/" />
      <section class="bloc calendrier">
        <div class="calendrier-haut">
          <button type="button" class="rond gris" aria-label="Mois précédent" disabled={mois <= debut} onClick={() => aller(-1)}><Ic n="gauche" /></button>
          <h2 aria-live="polite">{ecrire(premier, { month: 'long', year: 'numeric' })}</h2>
          <button type="button" class="rond gris" aria-label="Mois suivant" disabled={mois >= jour.slice(0, 7)} onClick={() => aller(1)}><Ic n="droite" /></button>
        </div>
        <div class="sept" aria-hidden="true">{LETTRES.map((l, i) => <small key={i}>{l}</small>)}</div>
        <div class="sept">
          {dates.map((d, i) => {
            const c = vue.calendrier[d]; const bon = c && Object.values(c).some((x) => x.bons);
            return (
              <button type="button" key={d} class={`case ${d === jour ? 'cejour' : ''} ${c ? '' : 'vide'}`} aria-pressed={d === choisi} disabled={d > jour}
                style={{ background: PASTELS[rang(d)], gridColumnStart: i ? undefined : rang(d) + 1 }} aria-label={`${ecrire(d, { day: 'numeric', month: 'long' })} : ${dire(vue, d)}`} onClick={() => setChoisi(d)}>
                <small>{i + 1}</small><Tetes vue={vue} date={d} />{bon && <i class="bon-gagne"><Ic n="ticket" t={12} /></i>}
              </button>
            );
          })}
        </div>
      </section>
      <section class="bloc jour-choisi" aria-live="polite">
        <h2>{ecrire(choisi, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        {presents.map((m) => {
          const c = vue.calendrier[choisi][m.id];
          return (
            <div class="rangee" key={m.id}>
              <span class="medaillon" style={{ background: PASTELS[rang(choisi)] }}><Portrait m={m} taille={50} /></span>
              <span class="grandit"><b>{m.nom} : +{c.points} points</b><small>{[...new Set(c.faits)].map((f) => { const n = c.faits.filter((x) => x === f).length; return n > 1 ? `${f} × ${n}` : f; }).join(', ')}</small>
                {c.bons > 0 && <small class="gagne"><Ic n="ticket" t={16} />{c.bons > 1 ? `${c.bons} bons gagnés` : 'Un bon gagné'}</small>}</span>
            </div>
          );
        })}
        {!presents.length && <p>{choisi === jour ? 'Rien pour l’instant. Qui commence ?' : 'Repos pour tout le monde ce jour-là.'}</p>}
      </section>
      <section class="bloc rangee jours-actifs">
        {nous(vue).map((m) => { const n = dates.filter((d) => vue.calendrier[d]?.[m.id]).length; return <span key={m.id}><Portrait m={m} taille={44} /><span><b>{n} jour{n > 1 ? 's' : ''}</b><small>{m.nom}, {mois === jour.slice(0, 7) ? 'ce mois-ci' : 'ce mois-là'}</small></span></span>; })}
      </section>
    </main>
  );
}
