import { useMemo, useState } from 'preact/hooks';
import { agendaDe, dateDe, ecrireDate as ecrire, JOURS, jourSemaine as rang, plusJours as plus, semaineDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic } from '../dessin';
import { ENCRES, nomDe, nous, PASTELS } from '../outils';

const LETTRES = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const moisPlus = (mois: string, n: number) => { const d = new Date(`${mois}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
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

/** Le mois : nos têtes les jours faits, des points de couleur les jours à venir. */
export function Mois({ vue, ouvrir }: { vue: Vue; ouvrir: (date: string) => void }) {
  const jour = dateDe(vue.maintenant), ceMois = jour.slice(0, 7);
  const [mois, setMois] = useState(ceMois);
  const [choisi, setChoisi] = useState(jour);
  const premier = `${mois}-01`;
  const nombre = new Date(Date.UTC(+mois.slice(0, 4), +mois.slice(5), 0)).getUTCDate();
  const dates = Array.from({ length: nombre }, (_, i) => plus(premier, i));
  const debut = Object.keys(vue.calendrier).sort()[0]?.slice(0, 7) ?? ceMois;
  const aller = (n: number) => { const m = moisPlus(mois, n); setMois(m); setChoisi(m === ceMois ? jour : `${m}-01`); };
  const presents = traces(vue, choisi);
  const prevu = useMemo(() => agendaDe(vue, jour, plus(premier, nombre - 1), vue.maintenant), [vue, mois]);
  const aFaire = prevu.filter((c) => c.date === choisi);
  return (
    <>
      <section class="bloc calendrier">
        <div class="calendrier-haut">
          <button type="button" class="rond gris" aria-label="Mois précédent" disabled={mois <= debut} onClick={() => aller(-1)}><Ic n="gauche" /></button>
          <h2 aria-live="polite">{ecrire(premier, { month: 'long', year: 'numeric' })}</h2>
          <button type="button" class="rond gris" aria-label="Mois suivant" disabled={mois >= moisPlus(ceMois, 6)} onClick={() => aller(1)}><Ic n="droite" /></button>
        </div>
        <div class="sept" aria-hidden="true">{LETTRES.map((l, i) => <small key={i}>{l}</small>)}</div>
        <div class="sept">
          {dates.map((d, i) => {
            const c = vue.calendrier[d]; const bon = c && Object.values(c).some((x) => x.bons), parfait = c && Object.values(c).some((x) => x.parfait);
            const avenir = d > jour ? nous(vue).map((m) => ({ m, n: prevu.filter((x) => x.date === d && x.qui === m.id).length })).filter((x) => x.n) : [];
            return (
              <button type="button" key={d} class={`case ${d === jour ? 'cejour' : ''} ${c || avenir.length ? '' : 'vide'}`} aria-pressed={d === choisi}
                style={{ background: PASTELS[rang(d)], gridColumnStart: i ? undefined : rang(d) + 1 }} aria-label={`${ecrire(d, { day: 'numeric', month: 'long' })} : ${d > jour ? avenir.map((x) => `${x.n} pour ${x.m.nom}`).join(', ') || 'rien' : dire(vue, d)}`} onClick={() => setChoisi(d)}>
                <small>{i + 1}</small>{d > jour ? <span class="avenir">{avenir.map(({ m, n }) => <i key={m.id} style={{ background: ENCRES[m.teinte] }}>{n}</i>)}</span> : <Tetes vue={vue} date={d} />}{bon ? <i class="bon-gagne"><Ic n="ticket" t={12} /></i> : parfait && <i class="bon-gagne etoile"><Ic n="etoile" t={12} /></i>}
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
                {c.parfait && <small class="gagne"><Ic n="etoile" t={16} />Journée parfaite</small>}
                {c.bons > 0 && <small class="gagne"><Ic n="ticket" t={16} />{c.bons > 1 ? `${c.bons} bons gagnés` : 'Un bon gagné'}</small>}</span>
            </div>
          );
        })}
        {aFaire.length > 0 && nous(vue).map((m) => { const l = aFaire.filter((c) => c.qui === m.id || c.qui === null && m.id === vue.moi); return l.length > 0 && <div class="rangee" key={`p-${m.id}`}><span class="medaillon" style={{ background: PASTELS[rang(choisi)] }}><Portrait m={m} taille={50} /></span><span class="grandit"><b>{nomDe(vue, m.id)} : à faire</b><small>{l.map((c) => c.tache.nom).join(', ')}</small></span></div>; })}
        {!presents.length && !aFaire.length && <p>{choisi >= jour ? 'Rien de prévu.' : 'Repos pour tout le monde ce jour-là.'}</p>}
        {choisi >= jour && <button type="button" class="bouton clair" onClick={() => ouvrir(choisi)}><Ic n="agenda" />Ouvrir ce jour</button>}
      </section>
      <section class="bloc rangee jours-actifs">
        {nous(vue).map((m) => { const n = dates.filter((d) => vue.calendrier[d]?.[m.id]).length; return <span key={m.id}><Portrait m={m} taille={44} /><span><b>{n} jour{n > 1 ? 's' : ''}</b><small>{m.nom}, {mois === ceMois ? 'ce mois-ci' : 'ce mois-là'}</small></span></span>; })}
      </section>
    </>
  );
}
