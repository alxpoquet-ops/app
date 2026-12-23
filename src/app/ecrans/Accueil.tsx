import { useEffect, useState } from 'preact/hooks';
import { vitrine } from '../../partage/garderobe';
import { dateDe, echeance, niveauDe } from '../../partage/regles';
import type { Tache, Vue } from '../../partage/types';
import { acteurDe, Scene, Vignette } from '../Bonhommes';
import { Bulle, Ic, Slime, Tuile } from '../dessin';
import { coque } from '../telephone';
import { SERVEUR } from '../wordpress';
import { activerNotifications, agir, api, dire, notificationsActives, notificationsPossibles, useMagasin } from '../magasin';
import { Barre, humeurDe, nomDe, quandFaire, useOccupe } from '../outils';
import { DemandeAccord } from './Cartes';

export function Inviter({ vue }: { vue: Vue }) {
  const [occupe, lancer] = useOccupe();
  const code = vue.codeInvitation;
  const partager = () => lancer(async () => {
    if (SERVEUR) {
      const message = `Viens dans notre maison Sliménage ! Installe l’appli, touche « J’ai un code » et tape : ${code}`;
      if (coque) coque.partager(message); else { await navigator.clipboard.writeText(message); dire('Invitation copiée'); }
      return;
    }
    const url = `${location.origin}/#/code/${code}`;
    const texte = `Viens dans notre maison Sliménage ! Ton code : ${code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Sliménage', text: texte, url });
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
  return <>{l.map((m, i) => { const h = humeurDe(vue, m); return h !== 'joie' && <span key={m.id} class={`humeur ${l.length < 2 ? '' : i ? 'd' : 'g'}`}><Slime teinte={m.teinte} humeur={h} taille={34} /></span>; })}</>;
}

export function LigneTache({ vue, tache }: { vue: Vue; tache: Tache }) {
  const [occupe, lancer] = useOccupe();
  const fait = tache.dernier && dateDe(tache.dernier.quand) === dateDe(vue.maintenant) ? tache.dernier : null;
  const geste = fait && vue.journal.find((e) => e.type === 'tache' && e.tacheId === tache.id && e.quand === fait.quand);
  const cliquer = () => lancer(async () => {
    if (!fait) return agir({ type: 'tache.faire', id: tache.id });
    if (geste && geste.membre === vue.moi) return agir({ type: 'geste.annuler', id: geste.id });
  });
  return (
    <button type="button" class={`tache ${fait ? 'faite' : ''}`} aria-pressed={!!fait} disabled={occupe || (!!fait && fait.membre !== vue.moi)} onClick={cliquer}>
      <span class="coche"><Ic n="ok" t={18} e={3.5} /></span>
      <span class="grandit"><b>{tache.nom}</b><small>{fait ? `Fait par ${nomDe(vue, fait.membre)}` : quandFaire(vue, tache)}</small></span>
      <span class="points">+{tache.points}</span>
    </button>
  );
}

export function Accueil({ vue }: { vue: Vue }) {
  const { installer } = useMagasin();
  const [notif, setNotif] = useState(true);
  useEffect(() => { void notificationsActives().then(setNotif); }, []);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const { niveau, acquis, requis } = niveauDe(moi.xp);
  const reste = vue.reglages.objectif - vue.frise.points;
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
        <Humeurs vue={vue} />
        <div class="salon-haut">
          <h1>Sliménage</h1>
          {moi.serie.jours > 1 && <span class="pastille flamme" aria-label={`${moi.serie.jours} jours de suite`}><Ic n="flamme" t={20} />{moi.serie.jours} j</span>}
          <span class="pastille" aria-label={`${moi.bulles} bulles`}><Bulle />{moi.bulles}</span>
          <a class="rond" href="#/maison" aria-label="La maison et les réglages"><Ic n="reglage" /></a>
        </div>
        <div class="plaques">
          <a class="plaque habitant g" href="#/moi">{moi.nom} <em style={{ color: '#2F6BE0' }}>niv. {niveau}</em></a>
          {autre && <a class="plaque habitant d" href="#/duo">{vue.presents.includes(autre.id) && <i class="present" title="En ligne" />}{autre.nom} <em style={{ color: '#B83A2D' }}>niv. {niveauDe(autre.xp).niveau}</em></a>}
        </div>
      </section>
      <main class="page collee">
        <div>
          <div class="deux-bouts petit"><span>{moi.nom}, niveau {niveau}</span><span>{acquis} / {requis} XP</span></div>
          <Barre part={acquis / requis} />
        </div>
        {!autre && <Inviter vue={vue} />}
        <DemandeAccord vue={vue} />
        <a class="bloc rangee porte-boutique" href="#/boutique">
          <Tuile n="linge" fond="#FFC2B8" />
          <span class="grandit"><b>La boutique</b><small>Trois petits prix aujourd’hui</small></span>
          <span class="eventail">{vitrine(vue.id, dateDe(t)).map((h) => <Vignette key={h.id} id={h.id} t={42} />)}</span>
        </a>
        <a class="bloc nuit rangee" href="#/frise">
          <Tuile n="cadeau" fond="#FFC83D" />
          <span class="grandit"><b>Coffre du mois</b><small>{reste > 0 ? `Encore ${reste} points à deux` : 'Ouvert ! Bravo à vous deux'}</small></span>
          <Ic n="droite" t={20} />
        </a>
        {installer && <button type="button" class="bloc jaune rangee" onClick={installer}><Tuile n="telecharger" fond="#fff" /><span class="grandit"><b>Installer l’appli</b><small>Sur l’écran d’accueil du téléphone</small></span></button>}
        {!notif && notificationsPossibles() && <button type="button" class="bloc jaune rangee" onClick={async () => setNotif(await activerNotifications())}><Tuile n="cloche" fond="#fff" /><span class="grandit"><b>Activer les notifications</b><small>Pour les slimojis et les demandes</small></span></button>}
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
