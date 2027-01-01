import { useEffect, useRef, useState } from 'preact/hooks';
import { agendaDe, attentesDe, autreDe, avanceeJournee, BONUS_PARFAIT, dateDe, direJour, direRythme, ecrireDate, JOURS, jourSemaine, PAR_COFFRE, planifiee, plusJours } from '../../partage/regles';
import type { Case, Membre, Tache, Vue } from '../../partage/types';
import dragon from '../marque/dragon-bleu.webp';
import { Portrait } from '../Bonhommes';
import { Ic, Tuile } from '../dessin';
import { activerNotifications, agir, notificationsActives, notificationsPossibles, useMagasin } from '../magasin';
import { Bourse, direRetard, ENCRES, iconeDe, nous, PAPIERS, useOccupe } from '../outils';
import { Inviter } from './Accueil';
import { Mois } from './Calendrier';
import { AValider, DemandeAccord } from './Cartes';
import { AConfirmer } from './Confirmer';
import { BanniereDemande } from './Demande';
import { Editeur, Fiche } from './Fiche';
import { Imprevu } from './Taches';

/** Un billet collé dans l'agenda. */
interface Billet { cle: string; nom: string; icone: Tache['icone']; points: number; qui: string | null; etat: 'afaire' | 'attend' | 'fait'; c?: Case; tache?: Tache; geste?: string }
function billetsDe(vue: Vue, date: string): Billet[] {
  const auj = dateDe(vue.maintenant);
  if (date < auj) return [];
  const l: Billet[] = agendaDe(vue, date, date, vue.maintenant).map((c) => ({ cle: `${c.tache.id}-${c.rang}`, nom: c.tache.nom, icone: c.tache.icone, points: c.tache.points, qui: c.qui, etat: 'afaire', c, tache: c.tache }));
  if (date > auj) return l;
  const tache = (id?: string) => vue.taches.find((t) => t.id === id);
  for (const g of vue.aConfirmer ?? []) l.push({ cle: g.id, nom: g.nom, icone: tache(g.tacheId)?.icone ?? 'etoile', points: g.points, qui: g.membre, etat: 'attend', geste: g.id, tache: tache(g.tacheId) });
  for (const e of vue.journal) if (e.type === 'tache' && dateDe(e.quand) === auj) l.push({ cle: e.id, nom: tache(e.tacheId)?.nom ?? e.texte, icone: tache(e.tacheId)?.icone ?? 'etoile', points: e.points ?? 0, qui: e.membre, etat: 'fait', geste: e.id, tache: tache(e.tacheId) });
  return l;
}

function Note({ vue, b, ouvrir, rang, jour }: { vue: Vue; b: Billet; ouvrir: (b: Billet) => void; rang: number; jour: 'passe' | 'auj' | 'avenir' }) {
  const [occupe, lancer] = useOccupe();
  const m = vue.membres.find((x) => x.id === b.qui);
  const aMoi = b.qui === vue.moi;
  // Cocher, reprendre ce qu'on vient de cocher, ou valider ce que l'autre a coché.
  const cocher = () => lancer(() => agir(b.etat === 'afaire' ? { type: 'tache.faire', id: b.tache!.id } : b.etat === 'attend' && !aMoi ? { type: 'geste.valider', ids: [b.geste!], oui: true } : { type: 'geste.annuler', id: b.geste! }));
  const info = b.etat === 'attend' ? (aMoi ? 'À valider' : 'Valide-la') : b.etat === 'fait' ? 'Bravo !' : b.c?.retard ? direRetard(b.c.retard).replace('En retard de', 'Retard :') : b.tache ? direRythme(b.tache) : '';
  return (
    <div class={`billet ${b.etat} ${b.c?.retard ? 'tard' : ''}`} style={{ '--papier': m ? PAPIERS[m.teinte] : '#FFF0B8', animationDelay: `${Math.min(rang, 8) * .035}s` }}>
      <button type="button" class="billet-corps" onClick={() => b.tache && b.etat === 'afaire' && ouvrir(b)} disabled={!b.tache || b.etat !== 'afaire'} aria-label={`${b.nom}, ${info}, ${b.points} points`}>
        <span class="billet-haut"><Ic n={b.icone} t={22} /><span class="points">+{b.points}</span></span>
        <b>{b.nom}</b><small>{info}</small>
      </button>
      {jour === 'auj' && <button type="button" class="billet-coche" disabled={occupe || b.etat === 'fait' && !aMoi} aria-label={b.etat === 'afaire' ? `Cocher : ${b.nom}` : b.etat === 'attend' && !aMoi ? `Valider : ${b.nom}` : `Annuler : ${b.nom}`} onClick={cocher}><Ic n={b.etat === 'attend' && aMoi ? 'sablier' : 'ok'} t={20} e={3.4} /></button>}
    </div>
  );
}

/** Le haut d'une colonne : la tête, et où en est la journée. */
function Colonne({ vue, m, date, n }: { vue: Vue; m: Membre; date: string; n: number }) {
  const auj = dateDe(vue.maintenant); const { prevues, cochees } = avanceeJournee(vue, m.id, date); const parfait = vue.calendrier[date]?.[m.id]?.parfait;
  const mot = date === auj ? (parfait ? 'Journée parfaite !' : prevues ? `${cochees} sur ${prevues}` : 'Journée libre') : date < auj ? `${vue.calendrier[date]?.[m.id]?.points ?? 0} points` : n ? `${n} tâche${n > 1 ? 's' : ''}` : 'Journée libre';
  return (
    <div class={`colonne-tete ${parfait ? 'parfaite' : ''}`} style={{ '--encre-m': ENCRES[m.teinte], '--papier': PAPIERS[m.teinte] }}>
      <Portrait m={m} taille={54} />
      <span class="grandit"><b>{m.nom}</b><small>{mot}</small>{date === auj && prevues > 0 && <span class="mini-barre"><i style={{ width: `${(cochees / prevues) * 100}%` }} /></span>}</span>
      {parfait && <i class="etoile-parfaite"><Ic n="etoile" t={16} e={2.6} /></i>}
    </div>
  );
}

function Jour({ vue, date, ouvrir }: { vue: Vue; date: string; ouvrir: (b: Billet) => void }) {
  const auj = dateDe(vue.maintenant); const quand = date < auj ? 'passe' : date > auj ? 'avenir' : 'auj';
  const l = billetsDe(vue, date); const gens = nous(vue);
  const ordre = { afaire: 0, attend: 1, fait: 2 };
  const de = (id: string | null) => l.filter((b) => b.qui === id).sort((a, b) => ordre[a.etat] - ordre[b.etat]);
  const communs = de(null);
  const rien = quand === 'passe' ? !vue.calendrier[date] : !l.length;
  return (
    <>
      <div class={`colonnes ${gens.length < 2 ? 'seule' : ''}`}>
        {gens.map((m) => {
          const miens = de(m.id); const c = vue.calendrier[date]?.[m.id];
          return (
            <section class="colonne" key={m.id} aria-label={m.nom}>
              <Colonne vue={vue} m={m} date={date} n={miens.length} />
              {quand === 'passe'
                ? [...new Set(c?.faits ?? [])].map((f) => <div class="billet fait ancien" key={f} style={{ '--papier': PAPIERS[m.teinte] }}><span class="billet-corps"><b>{f}{c!.faits.filter((x) => x === f).length > 1 ? ` × ${c!.faits.filter((x) => x === f).length}` : ''}</b></span><i class="billet-coche"><Ic n="ok" t={16} e={3.4} /></i></div>)
                : miens.map((b, i) => <Note key={b.cle} vue={vue} b={b} ouvrir={ouvrir} rang={i} jour={quand} />)}
            </section>
          );
        })}
      </div>
      {communs.length > 0 && <section class="communs"><h3>Pour le premier qui peut</h3><div class="colonnes">{communs.map((b, i) => <Note key={b.cle} vue={vue} b={b} ouvrir={ouvrir} rang={i} jour={quand} />)}</div></section>}
      {rien && <div class="rien"><img src={dragon} alt="" /><p><b>{quand === 'passe' ? 'Repos ce jour-là' : 'Rien de prévu'}</b>{quand !== 'passe' && <small>Profitez-en, ou ajoutez une tâche</small>}</p></div>}
    </>
  );
}

function Semaine({ vue, lundi, ouvrir, aller }: { vue: Vue; lundi: string; ouvrir: (b: Billet) => void; aller: (d: string) => void }) {
  const auj = dateDe(vue.maintenant); const gens = nous(vue);
  return (
    <div class="semaine-page">
      {JOURS.map((j, i) => {
        const d = plusJours(lundi, i), l = billetsDe(vue, d);
        return (
          <section key={d} data-jour={i} class={`semaine-jour ${d === auj ? 'cejour' : ''} ${d < auj ? 'passe' : ''}`}>
            <button type="button" class="semaine-date" onClick={() => aller(d)} aria-label={`Ouvrir ${j} ${+d.slice(8)}`}><small>{j.slice(0, 3)}</small><b>{+d.slice(8)}</b></button>
            <div class={`colonnes ${gens.length < 2 ? 'seule' : ''}`}>{gens.map((m) => (
              <div key={m.id} class="colonne">
                {d < auj ? [...new Set(vue.calendrier[d]?.[m.id]?.faits ?? [])].map((f) => <span key={f} class="mini fait" style={{ '--papier': PAPIERS[m.teinte] }}><Ic n="ok" t={14} e={3.4} /><span>{f}</span></span>)
                  : l.filter((b) => b.qui === m.id || b.qui === null && m === gens[0]).map((b) => (
                    <button type="button" key={b.cle} class={`mini ${b.etat}`} style={{ '--papier': b.qui ? PAPIERS[m.teinte] : '#FFF0B8' }} onClick={() => (b.etat === 'afaire' ? ouvrir(b) : aller(d))}><Ic n={b.etat === 'afaire' ? b.icone : b.etat === 'attend' ? 'sablier' : 'ok'} t={15} /><span>{b.nom}</span></button>
                  ))}
              </div>
            ))}</div>
          </section>
        );
      })}
    </div>
  );
}

export type VueAgenda = 'jour' | 'semaine' | 'mois';
export function Agenda({ vue, depart = 'jour' }: { vue: Vue; depart?: VueAgenda }) {
  const { installer } = useMagasin();
  const auj = dateDe(vue.maintenant);
  const [mode, setMode] = useState<VueAgenda>(depart);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [billet, setBillet] = useState<Billet | null>(null);
  const [neuve, setNeuve] = useState<'tache' | 'imprevu' | null>(null);
  const [notif, setNotif] = useState(true);
  useEffect(() => { void notificationsActives().then(setNotif); }, []);
  useEffect(() => { setMode(depart); }, [depart]);
  const date = choisi ?? auj; const lundi = plusJours(date, -jourSemaine(date));
  const feuille = useRef<HTMLDivElement>(null);
  const aller = (d: string, m: VueAgenda = mode) => {
    const sens = Math.sign(Date.parse(d) - Date.parse(date));
    setChoisi(d === auj ? null : d); setMode(m);
    if (sens && !matchMedia('(prefers-reduced-motion: reduce)').matches) feuille.current?.animate([{ transform: `perspective(900px) translateX(${sens * 46}px) rotateY(${sens * 14}deg)`, opacity: .25 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2, .9, .3, 1)' });
  };
  const doigt = useRef<{ x: number; y: number } | null>(null);
  const moi = vue.membres.find((m) => m.id === vue.moi)!; const autre = autreDe(vue, vue.moi);
  const { prevues, cochees, validees } = avanceeJournee(vue, moi.id, auj); const reste = prevues - cochees;
  const parfait = vue.calendrier[auj]?.[moi.id]?.parfait;
  const total = moi.parfaites?.total ?? 0; const avantCoffre = PAR_COFFRE - (total % PAR_COFFRE);
  const besoin = vue.taches.filter((t) => !planifiee(t) && !attentesDe(vue, vue.moi).some((g) => g.tacheId === t.id) && !agendaDe({ ...vue, taches: [t] }, auj, plusJours(auj, 60), vue.maintenant).length);
  const points = (d: string) => (d < auj ? nous(vue).filter((m) => vue.calendrier[d]?.[m.id]).map((m) => m.teinte) : nous(vue).filter((m) => billetsDe(vue, d).some((b) => b.qui === m.id && b.etat === 'afaire')).map((m) => m.teinte));
  return (
    <main class="page agenda" data-jour={jourSemaine(date)}>
      <header class={`entete agenda-titre ${mode === 'jour' ? '' : 'court'}`}>
        <h1>{mode === 'semaine' ? `${ecrireDate(lundi, { day: 'numeric', month: 'short' })} au ${ecrireDate(plusJours(lundi, 6), { day: 'numeric', month: 'short' })}` : mode === 'mois' ? 'Notre calendrier' : direJour(date, auj)}{mode === 'jour' && <small>{ecrireDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</small>}</h1>
        <Bourse n={moi.bulles} />
        <button type="button" class="rond ajouter" aria-label="Ajouter une tâche" onClick={() => setNeuve('tache')}><Ic n="plus" e={3} /></button>
      </header>
      <div class="segments" role="group" aria-label="Affichage">{(['jour', 'semaine', 'mois'] as const).map((m) => <button type="button" key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>{{ jour: 'Jour', semaine: 'Semaine', mois: 'Mois' }[m]}</button>)}</div>
      {mode === 'jour' && date === auj && <AConfirmer vue={vue} seulement />}
      {mode === 'mois' ? <Mois vue={vue} ouvrir={(d) => aller(d, 'jour')} /> : (
        <div class="cahier" onPointerDown={(e) => { doigt.current = { x: e.clientX, y: e.clientY }; }} onPointerCancel={() => { doigt.current = null; }}
          onTouchEnd={(e) => { const d = doigt.current, f = e.changedTouches[0]; doigt.current = null; if (!d || !f) return; const x = f.clientX - d.x; if (Math.abs(x) > 70 && Math.abs(x) > 2.2 * Math.abs(f.clientY - d.y)) aller(plusJours(date, (x < 0 ? 1 : -1) * (mode === 'semaine' ? 7 : 1))); }}>
          <div class="marque-pages">
            <button type="button" aria-label="Semaine d’avant" onClick={() => aller(plusJours(date, -7))}><Ic n="gauche" t={18} e={3} /></button>
            {JOURS.map((j, i) => {
              const d = plusJours(lundi, i);
              return <button type="button" key={j} data-jour={i} class={d === auj ? 'cejour' : ''} aria-current={mode === 'jour' && d === date ? 'date' : undefined} aria-label={`${j} ${+d.slice(8)}`} onClick={() => aller(d, 'jour')}><small>{j[0].toUpperCase()}</small><b>{+d.slice(8)}</b><span>{points(d).map((t) => <i key={t} style={{ background: ENCRES[t] }} />)}</span></button>;
            })}
            <button type="button" aria-label="Semaine d’après" onClick={() => aller(plusJours(date, 7))}><Ic n="droite" t={18} e={3} /></button>
          </div>
          <div class="feuille" ref={feuille}>
            <span class="anneaux" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>
            {mode === 'jour' ? <Jour key={date} vue={vue} date={date} ouvrir={setBillet} /> : <Semaine vue={vue} lundi={lundi} ouvrir={setBillet} aller={(d) => aller(d, 'jour')} />}
          </div>
        </div>
      )}
      {mode === 'jour' && date !== auj && <button type="button" class="bouton petit retour-auj" onClick={() => aller(auj)}>Revenir à aujourd’hui</button>}
      {mode === 'jour' && date === auj && <>
        {(moi.coffres ?? 0) > 0 && <a class="bloc jaune rangee cadeau-attend" href="#/coffre"><Tuile n="coffre" fond="#fff" /><span class="grandit"><b>{moi.coffres! > 1 ? `${moi.coffres} coffres à ouvrir` : 'Un coffre à ouvrir'}</b><small>Gagné avec tes journées parfaites</small></span><Ic n="droite" t={20} /></a>}
        {moi.aGratter > 0 && <a class="bloc jaune rangee cadeau-attend" href="#/gratter"><Tuile n="ticket" fond="#fff" /><span class="grandit"><b>{moi.aGratter > 1 ? `${moi.aGratter} bons à gratter` : 'Un bon à gratter'}</b><small>Découvre ce que tu as gagné</small></span><Ic n="droite" t={20} /></a>}
        <AValider vue={vue} />
        <DemandeAccord vue={vue} />
        <BanniereDemande vue={vue} />
        {!autre && <Inviter vue={vue} />}
        {(prevues > 0 || parfait) && (
          <section class="bloc nuit rangee parfaite-bloc">
            <span class="coffres-pas" aria-hidden="true">{Array.from({ length: PAR_COFFRE }, (_, i) => <i key={i} class={i < (parfait && avantCoffre === PAR_COFFRE ? PAR_COFFRE : total % PAR_COFFRE) ? 'ok' : ''}><Ic n="etoile" t={16} e={2.6} /></i>)}</span>
            <span class="grandit"><b>{parfait ? 'Ta journée est parfaite !' : reste > 0 ? `Encore ${reste} tâche${reste > 1 ? 's' : ''} pour une journée parfaite` : validees < prevues ? `${autre?.nom ?? 'L’autre'} valide, et ta journée est parfaite` : 'Tout est fait !'}</b>
              <small>{parfait ? (avantCoffre === PAR_COFFRE ? 'Et un coffre gagné !' : `Encore ${avantCoffre} et tu gagnes un coffre`) : `+${BONUS_PARFAIT} bulles. ${avantCoffre > 1 ? `Un coffre dans ${avantCoffre} journées parfaites` : 'Et un coffre avec !'}`}</small></span>
          </section>
        )}
        {installer && <button type="button" class="bloc jaune rangee" onClick={installer}><Tuile n="telecharger" fond="#fff" /><span class="grandit"><b>Installer l’appli</b><small>Sur l’écran d’accueil du téléphone</small></span></button>}
        {!notif && notificationsPossibles() && <button type="button" class="bloc jaune rangee" onClick={async () => setNotif(await activerNotifications())}><Tuile n="cloche" fond="#fff" /><span class="grandit"><b>Activer les notifications</b><small>Pour valider, et ne rien rater</small></span></button>}
        <section class="besoin">
          <h2>Au besoin</h2>
          <div class="puces">{besoin.map((t) => <button type="button" class="puce blanche" key={t.id} onClick={() => setBillet({ cle: t.id, nom: t.nom, icone: t.icone, points: t.points, qui: null, etat: 'afaire', tache: t })}><Ic n={iconeDe(t)} t={18} />{t.nom}</button>)}<button type="button" class="puce blanche" onClick={() => setNeuve('imprevu')}><Ic n="plus" t={18} />Autre chose</button></div>
        </section>
      </>}
      {mode !== 'mois' && <a class="bloc rangee" href="#/routines"><Tuile n="liste" fond="#FFC83D" /><span class="grandit"><b>Régler nos tâches</b><small>Tous les combien de jours, et qui s’en charge</small></span><Ic n="droite" t={20} /></a>}
      {billet?.tache && <Fiche vue={vue} tache={billet.tache} c={billet.c} fermer={() => setBillet(null)} />}
      {neuve === 'tache' && <Editeur vue={vue} tache={null} le={mode === 'jour' && date >= auj ? date : undefined} fermer={() => setNeuve(null)} />}
      {neuve === 'imprevu' && <Imprevu fermer={() => setNeuve(null)} />}
    </main>
  );
}
