import { useEffect, useState } from 'preact/hooks';
import { vitrine } from '../../partage/garderobe';
import { dateDe, defiDe, echeance, niveauDe, objectifDe, pointsDe } from '../../partage/regles';
import type { Tache, Vue } from '../../partage/types';
import { acteurDe, Portrait, Scene, Vignette } from '../Bonhommes';
import { Couronne, enTete, phraseCourse, resteSemaine } from '../Course';
import { Ic, Bouille, Tuile } from '../dessin';
import { eclater } from '../effets';
import { son } from '../sons';
import { coque } from '../telephone';
import { SERVEUR } from '../wordpress';
import { activerNotifications, agir, api, dire, notificationsActives, notificationsPossibles, useMagasin } from '../magasin';
import { prochainBon, reste } from './Objectif';
import { Barre, Bourse, humeurDe, nomDe, quandFaire, useOccupe } from '../outils';
import { SemaineEnTetes } from './Calendrier';
import { AConfirmer } from './Confirmer';
import { AValider, DemandeAccord } from './Cartes';
import { BanniereDemande } from './Demande';

export function Inviter({ vue }: { vue: Vue }) {
  const [occupe, lancer] = useOccupe();
  const code = vue.codeInvitation;
  const partager = () => lancer(async () => {
    if (SERVEUR) {
      const message = `Viens dans notre maison Caleçon & Balai ! Installe l’appli, touche « J’ai un code » et tape : ${code}`;
      if (coque) coque.partager(message); else { await navigator.clipboard.writeText(message); dire('Invitation copiée'); }
      return;
    }
    const url = `${location.origin}/#/code/${code}`;
    const texte = `Viens dans notre maison Caleçon & Balai ! Ton code : ${code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Caleçon & Balai', text: texte, url });
      else { await navigator.clipboard.writeText(`${texte}\n${url}`); dire('Invitation copiée'); }
    } catch { /* partage annulé */ }
  });
  const nouveau = () => lancer(async () => {
    const r = await api('POST', 'invitation', {});
    if (!r.ok) dire(r.refus, { erreur: true });
  });
  return (
    <section class="bloc jaune pile">
      <h2>Invite ta moitié</h2>
      <p>{SERVEUR ? 'Envoie-lui l’appli et ce code. Il est' : 'Envoie-lui ce lien. Il est'} valable 7 jours et ne sert qu’une fois.</p>
      {code
        ? <><div class="code-grand">{code}</div><button type="button" class="bouton bleu" disabled={occupe} onClick={partager}><Ic n="partager" />Envoyer l’invitation</button></>
        : <button type="button" class="bouton bleu" disabled={occupe} onClick={nouveau}>Créer un nouveau code</button>}
    </section>
  );
}

/** L'humeur envoyée récemment, dans une bulle au-dessus de la tête. */
export function Humeurs({ vue }: { vue: Vue }) {
  const l = [...vue.membres].sort((a) => (a.id === vue.moi ? -1 : 1));
  return <>{l.map((m, i) => { const h = humeurDe(vue, m); return h !== 'joie' && <span key={m.id} class={`humeur ${l.length < 2 ? '' : i ? 'd' : 'g'}`}><Bouille teinte={m.teinte} humeur={h} taille={34} /></span>; })}</>;
}

export function LigneTache({ vue, tache }: { vue: Vue; tache: Tache }) {
  const [occupe, lancer] = useOccupe();
  const fait = tache.dernier && dateDe(tache.dernier.quand) === dateDe(vue.maintenant) ? tache.dernier : null;
  const geste = fait && vue.journal.find((e) => e.type === 'tache' && e.tacheId === tache.id && e.quand === fait.quand);
  const attend = fait && vue.aConfirmer?.find((g) => g.tacheId === tache.id && g.quand === fait.quand);
  const cliquer = () => lancer(async () => {
    if (attend) return agir(attend.membre === vue.moi ? { type: 'geste.annuler', id: attend.id } : { type: 'geste.valider', ids: [attend.id], oui: true });
    if (!fait) return agir({ type: 'tache.faire', id: tache.id });
    if (geste && geste.membre === vue.moi) return agir({ type: 'geste.annuler', id: geste.id });
  });
  return (
    <button type="button" class={`tache ${fait ? 'faite' : ''} ${attend ? 'attend' : ''}`} aria-pressed={!!fait} disabled={occupe || (!!fait && !attend && fait.membre !== vue.moi)} onClick={cliquer}>
      <span class="coche"><Ic n={attend ? 'sablier' : 'ok'} t={18} e={attend ? 2.6 : 3.5} /></span>
      <span class="grandit"><b>{tache.nom}</b><small>{attend && attend.membre !== vue.moi ? `Fait par ${nomDe(vue, attend.membre)}. Touche pour valider` : fait && !attend ? `Fait par ${nomDe(vue, fait.membre)}` : quandFaire(vue, tache)}</small></span>
      <span class="points">+{tache.points}</span>
    </button>
  );
}

/** Des bulles de savon passent dans le salon. On peut les éclater. */
function Savons() {
  const [tours, setTours] = useState([0, 0, 0, 0, 0, 0]);
  return <div class="savons" aria-hidden="true">{tours.map((n, i) => (
    <i key={`${i}-${n}`} style={{ left: `${6 + i * 16.5}%`, width: `${22 + ((i * 11) % 19)}px`, height: `${22 + ((i * 11) % 19)}px`, animationDuration: `${8 + ((i * 5) % 6)}s`, animationDelay: `${n ? 1.5 : -((i * 3.7) % 8)}s` }}
      onPointerDown={(e) => { eclater({ x: e.clientX, y: e.clientY }, 12, ['bulle', 'poudre'], .6); son('pop'); navigator.vibrate?.(10); setTours(tours.map((x, j) => (j === i ? x + 1 : x))); }} />
  ))}</div>;
}

export function Accueil({ vue }: { vue: Vue }) {
  const { installer } = useMagasin();
  const [notif, setNotif] = useState(true);
  useEffect(() => { void notificationsActives().then(setNotif); }, []);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const { niveau, acquis, requis } = niveauDe(moi.xp);
  const tete = enTete(vue);
  const t = vue.maintenant;
  const cejour = (x: Tache) => !!x.dernier && dateDe(x.dernier.quand) === dateDe(t);
  const duJour = vue.taches.filter((x) => { const e = echeance(x, t); return cejour(x) || (e !== null && e <= 0); });
  // D'abord ce qui reste, les plus en retard puis les plus rapides ; ensuite ce qui est fait.
  const afaire = duJour.filter((x) => !cejour(x)).sort((a, b) => Math.min(0, echeance(a, t)!) - Math.min(0, echeance(b, t)!) || a.points - b.points);
  const faites = duJour.filter(cejour).sort((a, b) => b.dernier!.quand - a.dernier!.quand);
  const dernier = vue.journal.find((e) => e.type === 'tache' && vue.maintenant - e.quand < 20_000);
  const montre = [...afaire.slice(0, 5), ...faites];

  return (
    <>
      <section class="salon" aria-label="Le salon">
        <Scene decor="salon" nom="Vos personnages au salon" humeur={dernier ? { n: dernier.id, cle: dernier.membre ?? undefined, geste: 'jump' } : undefined}
          acteurs={autre ? [acteurDe(moi, { x: -.42, ry: .16, cote: -1, dort: humeurDe(vue, moi) === 'dodo' }), acteurDe(autre, { x: .42, ry: -.16, dort: humeurDe(vue, autre) === 'dodo' })] : [acteurDe(moi, { dort: humeurDe(vue, moi) === 'dodo' })]} />
        <Savons />
        <Humeurs vue={vue} />
        <div class="salon-haut">
          <h1>Caleçon &amp; Balai</h1>
          {moi.serie.jours > 1 && <span class="pastille flamme" aria-label={`${moi.serie.jours} jours de suite`}><Ic n="flamme" t={20} />{moi.serie.jours} j</span>}
          <Bourse n={moi.bulles} />
          <a class="rond" href="#/maison" aria-label="La maison et les réglages"><Ic n="reglage" /></a>
        </div>
        <div class="plaques">
          <a class="plaque habitant g" href="#/moi">{moi.nom}{tete === moi.id && <Couronne t={24} />} <em style={{ color: '#2F6BE0' }}>niv. {niveau}</em></a>
          {autre && <a class="plaque habitant d" href="#/autre">{vue.presents.includes(autre.id) && <i class="present" title="En ligne" />}{autre.nom}{tete === autre.id && <Couronne t={24} />} <em style={{ color: '#B83A2D' }}>niv. {niveauDe(autre.xp).niveau}</em></a>}
        </div>
      </section>
      <main class="page collee">
        <div>
          <div class="deux-bouts petit"><span>{moi.nom}, niveau {niveau}</span><span>{acquis} / {requis} XP</span></div>
          <Barre part={acquis / requis} />
        </div>
        <div class="deux-portes">
          <a class="porte boutique-porte" href="#/boutique"><b><Ic n="sac" />Boutique</b><small>Petits prix du jour</small><span class="eventail">{vitrine(vue.id, dateDe(t)).map((h) => <Vignette key={h.id} id={h.id} t={54} />)}</span></a>
          <a class="porte robe-porte" href="#/garde-robe"><b><Ic n="cintre" />Garde-robe</b><small>{moi.habits.length ? `${moi.habits.length} habit${moi.habits.length > 1 ? 's' : ''} à\u00a0toi` : 'Habille ton personnage'}</small><Portrait m={moi} cadre="pied" taille={108} /></a>
        </div>
        {!autre && <Inviter vue={vue} />}
        <AConfirmer vue={vue} />
        <AValider vue={vue} />
        <DemandeAccord vue={vue} />
        <BanniereDemande vue={vue} />
        {moi.aGratter > 0 && (
          <a class="bloc jaune rangee cadeau-attend" href="#/gratter">
            <Tuile n="ticket" fond="#fff" />
            <span class="grandit"><b>{moi.aGratter > 1 ? `${moi.aGratter} bons à gratter` : 'Un bon à gratter'}</b><small>Découvre ce que tu as gagné</small></span>
            <Ic n="droite" t={20} />
          </a>
        )}
        <a class="bloc rangee vers-objectif" href="#/objectif"><Couronne t={50} /><span class="grandit"><span class="deux-bouts base"><b>Objectif de la semaine</b><b class="titre">{pointsDe(vue, moi.id)}/{objectifDe(vue)}</b></span><Barre part={pointsDe(vue, moi.id) / objectifDe(vue)} /><small>{reste(vue)}. {prochainBon(vue)}</small></span></a>
        <a class="bloc nuit rangee" href="#/duo">
          <Tuile n="duo" fond="#FFC83D" />
          <span class="grandit"><b>{phraseCourse(vue)}</b><small>{autre && !vue.jour.duel ? `Défi du jour : ${defiDe(vue).info.toLowerCase()}` : `Cette semaine, ${resteSemaine(vue)}`}</small></span>
          <Ic n="droite" t={20} />
        </a>
        <SemaineEnTetes vue={vue} />
        {installer && <button type="button" class="bloc jaune rangee" onClick={installer}><Tuile n="telecharger" fond="#fff" /><span class="grandit"><b>Installer l’appli</b><small>Sur l’écran d’accueil du téléphone</small></span></button>}
        {!notif && notificationsPossibles() && <button type="button" class="bloc jaune rangee" onClick={async () => setNotif(await activerNotifications())}><Tuile n="cloche" fond="#fff" /><span class="grandit"><b>Activer les notifications</b><small>Pour valider, et ne rien rater</small></span></button>}
        <h2>À faire aujourd’hui</h2>
        <div class="liste">
          {montre.map((x) => <LigneTache key={x.id} vue={vue} tache={x} />)}
          {!montre.length && <p class="vide">Rien d’urgent. La maison brille, ou presque.</p>}
        </div>
        <a class="lien" href="#/taches">{afaire.length > 5 ? `Voir les ${afaire.length - 5} autres` : 'Toutes les tâches'}</a>
      </main>
    </>
  );
}
