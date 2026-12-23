import { useEffect, useState } from 'preact/hooks';
import { dateDe, echeance, niveauDe } from '../../partage/regles';
import type { Membre, Tache, Vue } from '../../partage/types';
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
      <h2>Invite l’autre slime</h2>
      <p>{SERVEUR ? 'Envoie-lui l’appli et ce code. Il est' : 'Envoie-lui ce lien. Il est'} valable 7 jours et ne sert qu’une fois.</p>
      {code
        ? <><div class="code-grand">{code}</div><button type="button" class="bouton bleu" disabled={occupe} onClick={partager}><Ic n="partager" />Envoyer l’invitation</button></>
        : <button type="button" class="bouton bleu" disabled={occupe} onClick={nouveau}>Créer un nouveau code</button>}
    </section>
  );
}

function Habitant({ vue, m, classe }: { vue: Vue; m: Membre; classe: string }) {
  const moi = m.id === vue.moi;
  const corps = (
    <>
      <span class="plaque">{vue.presents.includes(m.id) && <i class="present" title="En ligne" />}{m.nom} <em style={{ color: moi ? '#2F6BE0' : '#B83A2D' }}>niv. {niveauDe(m.xp).niveau}</em></span>
      <Slime teinte={m.teinte} chapeau={m.chapeau} humeur={humeurDe(vue, m)} taille={138} vivant />
    </>
  );
  return <a class={`habitant ${classe}`} href={moi ? '#/slime' : '#/duo'}>{corps}</a>;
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
  const montre = [...afaire.slice(0, 5), ...faites];

  return (
    <>
      <section class="salon" aria-label="Le salon">
        <svg aria-hidden="true" viewBox="0 0 390 352" preserveAspectRatio="xMidYMax slice">
          <rect x="-300" y="246" width="1000" height="106" fill="#F2B878" />
          <path d="M-300 282H700M-300 318H700M70 246V282M230 246V282M330 282V318M140 282V318M60 318V352M260 318V352" stroke="#DD9C58" stroke-width="3" />
          <rect x="-300" y="238" width="1000" height="10" fill="#fff" />
          <rect x="246" y="84" width="104" height="104" rx="10" fill="#fff" /><rect x="255" y="93" width="86" height="86" rx="4" fill="#7CC5EE" />
          <circle cx="318" cy="116" r="12" fill="#FFE08A" /><path d="M255 179V160C272 146 288 150 300 162C314 150 330 152 341 160V179Z" fill="#6DD88C" /><path d="M298 93V179M255 136H341" stroke="#fff" stroke-width="6" />
          <rect x="26" y="150" width="96" height="92" rx="12" fill="#fff" /><rect x="26" y="150" width="96" height="20" rx="8" fill="#D9E4F2" /><circle cx="74" cy="206" r="27" fill="#D9E4F2" /><circle cx="74" cy="206" r="20" fill="#5B9BFF" /><path d="M56 208Q65 200 74 208T92 208V214A20 20 0 0 1 56 214Z" fill="#A9CCFF" /><circle cx="108" cy="160" r="4" fill="#E5484D" />
          <ellipse cx="195" cy="318" rx="176" ry="26" fill="#FF8A7A" /><ellipse cx="195" cy="316" rx="150" ry="19" fill="#FFC2B8" />
        </svg>
        <div class="salon-haut">
          <h1>Sliménage</h1>
          {moi.serie.jours > 1 && <span class="pastille flamme" aria-label={`${moi.serie.jours} jours de suite`}><Ic n="flamme" t={20} />{moi.serie.jours} j</span>}
          <span class="pastille" aria-label={`${moi.bulles} bulles`}><Bulle />{moi.bulles}</span>
          <a class="rond" href="#/maison" aria-label="La maison et les réglages"><Ic n="reglage" /></a>
        </div>
        <Habitant vue={vue} m={moi} classe={autre ? 'g' : 'seul'} />
        {autre && <Habitant vue={vue} m={autre} classe="d" />}
      </section>
      <main class="page collee">
        <div>
          <div class="deux-bouts petit"><span>{moi.nom}, niveau {niveau}</span><span>{acquis} / {requis} XP</span></div>
          <Barre part={acquis / requis} />
        </div>
        {!autre && <Inviter vue={vue} />}
        <DemandeAccord vue={vue} />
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
