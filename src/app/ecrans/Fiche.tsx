import { useMemo, useState } from 'preact/hooks';
import { agendaDe, appliquer, attentesDe, autreDe, dateDe, direJour, direRythme, ecrireDate, ICONES, JOURS, jourSemaine, LIBRE, plusJours, prochaine, quiFait, TOUR } from '../../partage/regles';
import type { Action, Case, Icone, Planning, Tache, Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic, Tuile } from '../dessin';
import { agir, dire } from '../magasin';
import { direRetard, fondDe, iconeDe, nomDe, nous, Panneau, PAPIERS, Pas, quandFaire, useOccupe } from '../outils';
import { son } from '../sons';

/** Des idées toutes prêtes : nom, icône, points, et tous les combien de jours. */
const IDEES: [string, Icone, number, number][] = [
  ['Arroser les plantes', 'plante', 5, 4], ['Vider le lave-vaisselle', 'assiette', 10, 1], ['Lancer une machine', 'machine', 10, 3], ['Repasser', 'linge', 25, 7],
  ['Sortir les poubelles', 'poubelle', 10, 3], ['Laver la salle de bain', 'bain', 25, 7], ['Nettoyer les toilettes', 'loque', 15, 4], ['Laver les vitres', 'fenetre', 40, 60],
  ['Laver la voiture', 'voiture', 40, 30], ['Préparer les repas de la semaine', 'casserole', 50, 7], ['Nettoyer le four', 'frigo', 30, 60], ['Trier un placard', 'outil', 30, 30],
  ['S’occuper des animaux', 'patte', 10, 1], ['Payer les factures', 'calcul', 20, 30], ['Le tri sélectif', 'poubelle', 10, 7], ['Changer une ampoule', 'ampoule', 10, 0],
];
type Genre = 'regulier' | 'jours' | 'unique' | 'libre';
const GENRES: [Genre, string][] = [['regulier', 'Tous les…'], ['jours', 'Jours fixes'], ['unique', 'Une fois'], ['libre', 'Au besoin']];
const UNITES: [number, string, string][] = [[1, 'jour', 'jours'], [7, 'semaine', 'semaines'], [30, 'mois', 'mois']];

/** Les quatorze jours qui viennent, avec ce que chacun a déjà de prévu. */
function ChoixJour({ vue, valeur, changer, qui }: { vue: Vue; valeur: string | null; changer: (d: string) => void; qui?: string | null }) {
  const auj = dateDe(vue.maintenant);
  const plan = useMemo(() => agendaDe(vue, auj, plusJours(auj, 13), vue.maintenant), [vue]);
  return (
    <>
      <div class="choix-jours" role="group" aria-label="Quel jour ?">
        {Array.from({ length: 14 }, (_, i) => plusJours(auj, i)).map((d, i) => {
          const n = plan.filter((c) => c.date === d && (!qui || c.qui === qui)).length;
          return (
            <button type="button" key={d} data-jour={jourSemaine(d)} aria-pressed={d === valeur} aria-label={`${ecrireDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${n} prévue${n > 1 ? 's' : ''}`} onClick={() => changer(d)}>
              <small>{i === 0 ? 'Auj.' : i === 1 ? 'Dem.' : ecrireDate(d, { weekday: 'short' })}</small><b>{+d.slice(8)}</b><i aria-hidden="true">{n || '·'}</i>
            </button>
          );
        })}
      </div>
      <label class="autre-jour">Plus tard<input type="date" class="champ" min={auj} max={plusJours(auj, 365)} value={valeur ?? ''} onChange={(e) => e.currentTarget.value && changer(e.currentTarget.value)} /></label>
    </>
  );
}

const decouper = (r: number): [number, number] => { const u = r && r % 30 === 0 ? 30 : r && r % 7 === 0 ? 7 : 1; return [Math.max(1, r / u), u]; };
/** Créer ou changer une tâche : quoi, tous les combien, qui, et à partir de quand. */
export function Editeur({ vue, tache, fermer, le }: { vue: Vue; tache: Tache | null; fermer: () => void; le?: string }) {
  const auj = dateDe(vue.maintenant);
  const depart = tache ? prochaine(tache, auj) : null;
  const [nom, setNom] = useState(tache?.nom ?? '');
  const [icone, setIcone] = useState<Icone>(tache?.icone ?? 'etoile');
  const [points, setPoints] = useState(tache?.points ?? 15);
  const [genre, setGenre] = useState<Genre>(tache ? (tache.unique ? 'unique' : tache.jours?.length ? 'jours' : tache.rythme ? 'regulier' : 'libre') : 'regulier');
  const [[n, unite], setRythme] = useState(decouper(tache?.rythme || (tache ? 7 : 7)));
  const [jours, setJours] = useState<number[]>(tache?.jours ?? [jourSemaine(le ?? auj)]);
  const [qui, setQui] = useState(tache?.qui ?? TOUR);
  const [date, setDate] = useState<string | null>(depart && depart > auj ? depart : depart ? auj : le ?? auj);
  const [touche, setTouche] = useState(!tache);
  const [idees, setIdees] = useState(!tache);
  const [occupe, lancer] = useOccupe();
  const change = <T,>(f: (v: T) => void) => (v: T) => { setTouche(true); f(v); };
  // Un jour fixe choisi le mardi commence un mardi.
  let premiere = date ?? auj;
  if (genre === 'jours') for (let i = 0; i < 7 && jours.length && !jours.includes(jourSemaine(premiere)); i++) premiere = plusJours(premiere, 1);
  const rythme = genre === 'regulier' ? Math.min(365, n * unite) : genre === 'jours' ? 7 : 0;
  const planning: Planning = touche ? { qui, jours: genre === 'jours' ? jours : null, unique: genre === 'unique', ...(genre === 'libre' ? {} : { premiere }) } : {};
  const action: Action = { nom: nom.trim() || 'Tâche', icone, points, rythme, ...planning, ...(tache ? { type: 'tache.modifier', id: tache.id } : { type: 'tache.ajouter' }) };
  const pret = !!nom.trim() && (genre !== 'jours' || jours.length > 0);
  // Les vraies règles, sur une copie : ce qu'on lit est ce qu'on aura.
  const apercu = useMemo(() => {
    if (genre === 'libre' || genre === 'jours' && !jours.length) return [];
    try {
      const copie = structuredClone(vue); appliquer(copie, action, { maintenant: Math.max(vue.maintenant, Date.now()), id: () => 'apercu', hasard: () => 0, moi: vue.moi });
      const x = copie.taches.find((y) => y.id === (tache?.id ?? 'apercu'))!;
      return agendaDe({ ...copie, taches: [x] }, auj, plusJours(auj, 400), vue.maintenant).slice(0, 4);
    } catch { return []; }
  }, [JSON.stringify(action), vue]);
  const garder = () => lancer(async () => {
    if (!await agir({ ...action, nom } as Action)) return;
    son('pop'); if (!tache) dire(`« ${nom.trim()} » est dans l’agenda`); fermer();
  });
  const unites = UNITES.map(([j, un, plusieurs]) => <button type="button" class="puce" key={j} aria-pressed={unite === j} onClick={() => change(setRythme)([Math.min(n, j === 30 ? 12 : j === 7 ? 52 : 90), j])}>{n > 1 ? plusieurs : un}</button>);
  return (
    <Panneau titre={tache ? 'Modifier la tâche' : 'Nouvelle tâche'} fermer={fermer}>
      <form class="pile editeur-tache" onSubmit={(e) => { e.preventDefault(); if (pret) void garder(); }}>
        {!tache && idees && (
          <div class="idees" role="group" aria-label="Des idées">{IDEES.filter(([i]) => !vue.taches.some((t) => t.nom === i)).map(([i, ic, p, r]) => (
            <button type="button" key={i} onClick={() => { setNom(i); setIcone(ic); setPoints(p); setGenre(r ? 'regulier' : 'libre'); if (r) setRythme(decouper(r)); setIdees(false); son('pop'); }}><Ic n={ic} t={18} />{i}</button>
          ))}</div>
        )}
        <div class="nom-icone">
          <Tuile n={icone} fond={fondDe(points)} t={54} />
          <input id="tnom" class="champ" aria-label="Nom de la tâche" placeholder="Nom de la tâche" maxLength={40} value={nom} onInput={(e) => setNom(e.currentTarget.value)} />
        </div>
        <div class="grille-icones" role="group" aria-label="Icône">
          {ICONES.map((i) => <button type="button" key={i} aria-label={i} aria-pressed={i === icone} onClick={() => setIcone(i)}><Ic n={i} /></button>)}
        </div>
        <section class="bloc pile">
          <h3>Elle revient</h3>
          <div class="segments quatre" role="group" aria-label="Elle revient">{GENRES.map(([g, t]) => <button type="button" key={g} aria-pressed={g === genre} onClick={() => change(setGenre)(g)}>{t}</button>)}</div>
          {genre === 'regulier' && <>
            <div class="tous-les">
              <span>{n === 1 ? (unite === 7 ? 'Chaque' : 'Chaque') : unite === 7 ? 'Toutes les' : 'Tous les'}</span>
              <button type="button" class="rond gris titre" aria-label="Moins souvent : moins" disabled={n <= 1} onClick={() => change(setRythme)([n - 1, unite])}>−</button>
              <output aria-live="polite">{n}</output>
              <button type="button" class="rond gris titre" aria-label="Plus espacé : plus" disabled={n >= (unite === 30 ? 12 : unite === 7 ? 52 : 90)} onClick={() => change(setRythme)([n + 1, unite])}>+</button>
            </div>
            <div class="puces unites" role="group" aria-label="Unité">{unites}</div>
          </>}
          {genre === 'jours' && <div class="sept choix-semaine" role="group" aria-label="Quels jours ?">{JOURS.map((j, i) => <button type="button" key={j} data-jour={i} aria-label={j} aria-pressed={jours.includes(i)} onClick={() => change(setJours)(jours.includes(i) ? jours.filter((x) => x !== i) : [...jours, i].sort())}>{j[0].toUpperCase()}</button>)}</div>}
          {genre === 'libre' && <p class="aide">Pas de date : elle attend dans « Au besoin », en bas de l’agenda.</p>}
        </section>
        {vue.membres.length > 1 && (
          <section class="bloc pile">
            <h3>Qui s’en charge ?</h3>
            <div class="choix-qui" role="group" aria-label="Qui s’en charge ?">
              <button type="button" aria-pressed={qui === TOUR} onClick={() => change(setQui)(TOUR)}><span class="duo-tetes">{nous(vue).map((m) => <Portrait key={m.id} m={m} taille={34} />)}</span>Chacun son tour</button>
              {nous(vue).map((m) => <button type="button" key={m.id} aria-pressed={qui === m.id} onClick={() => change(setQui)(m.id)}><Portrait m={m} taille={34} />{m.nom}</button>)}
              <button type="button" aria-pressed={qui === LIBRE} onClick={() => change(setQui)(LIBRE)}><Ic n="flamme" t={26} />Le premier qui peut</button>
            </div>
          </section>
        )}
        {genre !== 'libre' && (
          <section class="bloc pile">
            <h3>{genre === 'unique' ? 'Quel jour ?' : tache ? 'La prochaine fois' : 'La première fois'}</h3>
            <ChoixJour vue={vue} valeur={premiere} changer={change(setDate)} />
            {apercu.length > 1 && <p class="apercu" aria-live="polite"><b>Ce que ça donne :</b> {apercu.map((c) => `${ecrireDate(c.date, { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase()}${vue.membres.length > 1 && c.qui && qui === TOUR ? ` (${nomDe(vue, c.qui)})` : ''}`).join(', ')}…</p>}
          </section>
        )}
        <section class="bloc"><Pas nom="Points" info="Plus c’est long, plus ça rapporte" valeur={points} pas={5} min={5} max={200} changer={setPoints} /></section>
        <button class="bouton" disabled={occupe || !pret}>{tache ? 'Enregistrer' : 'Mettre dans l’agenda'}</button>
        {tache && <button type="button" class="lien rouge" disabled={occupe} onClick={() => lancer(async () => { if (await agir({ type: 'tache.supprimer', id: tache.id })) { dire(`« ${tache.nom} » est supprimée`); fermer(); } })}>Supprimer cette tâche</button>}
      </form>
    </Panneau>
  );
}

/** Une tâche touchée dans l'agenda : la faire, la déplacer, la confier, ou changer son rythme. */
export function Fiche({ vue, tache: depart, c, fermer }: { vue: Vue; tache: Tache; c?: Case; fermer: () => void }) {
  const [modifie, setModifie] = useState(false);
  const [deplace, setDeplace] = useState(false);
  const [occupe, lancer] = useOccupe();
  const tache = vue.taches.find((x) => x.id === depart.id) ?? depart;
  const auj = dateDe(vue.maintenant); const autre = autreDe(vue, vue.moi);
  const suivante = (c?.rang ?? 0) > 0;
  const date = c?.date ?? prochaine(tache, auj); const qui = c ? c.qui : quiFait(vue, tache);
  const attend = [...attentesDe(vue, vue.moi), ...(autre ? attentesDe(vue, autre.id) : [])].some((g) => g.tacheId === tache.id);
  const fini = (p: Promise<unknown>, mot: string) => lancer(async () => { if (await p) { son('pop'); dire(mot); fermer(); } });
  if (modifie) return <Editeur vue={vue} tache={tache} fermer={fermer} />;
  const auDela = tache.qui && tache.qui !== TOUR ? (tache.qui === LIBRE ? 'le premier qui peut' : `toujours ${nomDe(vue, tache.qui)}`) : vue.membres.length > 1 ? 'chacun son tour' : '';
  return (
    <Panneau titre={tache.nom} fermer={fermer}>
      <div class="fiche-tete" style={{ background: qui ? PAPIERS[vue.membres.find((m) => m.id === qui)?.teinte ?? 'bleu'] : '#FFF0B8' }}>
        <Tuile n={iconeDe(tache)} fond="#fff" t={56} />
        <span class="grandit"><b>{date ? `${direJour(date < auj ? auj : date, auj)}${vue.membres.length > 1 ? `, ${qui ? `pour ${nomDe(vue, qui)}` : 'pour le premier qui peut'}` : ''}` : quandFaire(vue, tache)}</b>
          <small>{direRythme(tache)}{auDela && (tache.rythme || tache.jours?.length) ? `, ${auDela}` : ''}</small>{!!c?.retard && <small class="retard">{direRetard(c.retard)}</small>}</span>
        <span class="points">+{tache.points}</span>
      </div>
      {suivante ? <p class="aide">Cette fois-là se place toute seule, après la précédente. Change le rythme pour la déplacer.</p> : <>
        {!attend && <button type="button" class="bouton" disabled={occupe} onClick={() => lancer(async () => { if (await agir({ type: 'tache.faire', id: tache.id })) fermer(); })}><Ic n="ok" e={3} />C’est fait !</button>}
        {attend && <p class="aide">Elle est cochée et attend d’être validée.</p>}
        {!attend && (deplace
          ? <section class="bloc pile"><h3>On la met quel jour ?</h3><ChoixJour vue={vue} valeur={date && date >= auj ? date : auj} qui={qui} changer={(d) => void fini(agir({ type: 'tache.reporter', id: tache.id, date: d }), `« ${tache.nom} » : ${direJour(d, auj).toLowerCase()}`)} /></section>
          : <div class="deux-boutons">
            <button type="button" class="bouton blanc" disabled={occupe} onClick={() => fini(agir({ type: 'tache.reporter', id: tache.id, date: plusJours(date && date > auj ? date : auj, 1) }), `« ${tache.nom} » : ${direJour(plusJours(date && date > auj ? date : auj, 1), auj).toLowerCase()}`)}><Ic n="droite" t={18} />{!date || date <= auj ? 'Demain' : 'Un jour après'}</button>
            <button type="button" class="bouton blanc" onClick={() => setDeplace(true)}><Ic n="agenda" t={18} />Autre jour</button>
          </div>)}
        {autre && !attend && (qui === vue.moi
          ? <button type="button" class="bloc rangee" disabled={occupe} onClick={() => fini(agir({ type: 'tache.confier', id: tache.id, a: autre.id }), `${autre.nom} s’en charge. On le lui dit !`)}><Portrait m={autre} taille={46} /><span class="grandit"><b>Confier à {autre.nom}</b><small>Juste pour cette fois</small></span><Ic n="droite" t={20} /></button>
          : <button type="button" class="bloc rangee" disabled={occupe} onClick={() => fini(agir({ type: 'tache.confier', id: tache.id, a: vue.moi }), 'C’est pour toi !')}><Portrait m={vue.membres.find((m) => m.id === vue.moi)!} taille={46} /><span class="grandit"><b>Je m’en occupe</b><small>Juste pour cette fois</small></span><Ic n="droite" t={20} /></button>)}
      </>}
      <button type="button" class="bloc rangee" onClick={() => setModifie(true)}><Tuile n="crayon" fond="#FFC83D" /><span class="grandit"><b>Changer le rythme ou la personne</b><small>Nom, points, tous les combien, qui</small></span><Ic n="droite" t={20} /></button>
    </Panneau>
  );
}
