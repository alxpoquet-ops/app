import { NOM } from '../nom';
import { useState } from 'preact/hooks';
import { HABITS, vitrine } from '../../partage/garderobe';
import { dateDe, defiDe, MEDAILLES, niveauDe, objectifDe, PAR_COFFRE, pointsDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { acteurDe, Portrait, Scene, Vignette } from '../Bonhommes';
import { Couronne, enTete, phraseCourse, resteSemaine } from '../Course';
import { Ic, Bouille, Tuile } from '../dessin';
import { eclater } from '../effets';
import { son } from '../sons';
import { coque } from '../telephone';
import { SERVEUR } from '../wordpress';
import { api, dire } from '../magasin';
import { prochainBon, reste } from './Objectif';
import { Barre, Bourse, humeurDe, useOccupe } from '../outils';
import { SemaineEnTetes } from './Calendrier';
import { compteMedailles, MedailleVue } from './Medailles';

export function Inviter({ vue }: { vue: Vue }) {
  const [occupe, lancer] = useOccupe();
  const code = vue.codeInvitation;
  const partager = () => lancer(async () => {
    if (SERVEUR) {
      const message = `Rejoins-moi dans ${NOM} ! Installe l’appli, touche « J’ai un code » et tape : ${code}`;
      if (coque) coque.partager(message); else { await navigator.clipboard.writeText(message); dire('Invitation copiée'); }
      return;
    }
    const url = `${location.origin}/#/code/${code}`;
    const texte = `Rejoins-moi dans ${NOM} ! Ton code : ${code}`;
    try {
      if (navigator.share) await navigator.share({ title: NOM, text: texte, url });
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

const AMIS = ['dragon-turquoise', 'grand-renard', 'grand-hibou'];
/** Des bulles de savon passent dans le salon. On peut les éclater. */
function Savons() {
  const [tours, setTours] = useState([0, 0, 0, 0, 0, 0]);
  return <div class="savons" aria-hidden="true">{tours.map((n, i) => (
    <i key={`${i}-${n}`} style={{ left: `${6 + i * 16.5}%`, width: `${22 + ((i * 11) % 19)}px`, height: `${22 + ((i * 11) % 19)}px`, animationDuration: `${8 + ((i * 5) % 6)}s`, animationDelay: `${n ? 1.5 : -((i * 3.7) % 8)}s` }}
      onPointerDown={(e) => { eclater({ x: e.clientX, y: e.clientY }, 12, ['bulle', 'poudre'], .6); son('pop'); navigator.vibrate?.(10); setTours(tours.map((x, j) => (j === i ? x + 1 : x))); }} />
  ))}</div>;
}

export function Accueil({ vue }: { vue: Vue }) {
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const { niveau, acquis, requis } = niveauDe(moi.xp);
  const tete = enTete(vue);
  const gagnees = Object.entries(moi.medailles ?? {}).filter(([, r]) => r).sort((a, b) => b[1] - a[1]);
  const dernier = vue.journal.find((e) => e.type === 'tache' && vue.maintenant - e.quand < 20_000);

  return (
    <>
      <section class="salon" aria-label="Le salon">
        <Scene decor="salon" nom="Vos personnages au salon" humeur={dernier ? { n: dernier.id, cle: dernier.membre ?? undefined, geste: 'jump' } : undefined}
          acteurs={autre ? [acteurDe(moi, { x: -.42, ry: .16, cote: -1, dort: humeurDe(vue, moi) === 'dodo' }), acteurDe(autre, { x: .42, ry: -.16, dort: humeurDe(vue, autre) === 'dodo' })] : [acteurDe(moi, { dort: humeurDe(vue, moi) === 'dodo' })]} />
        <Savons />
        <Humeurs vue={vue} />
        <div class="salon-haut">
          <h1>{NOM}</h1>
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
          <a class="porte boutique-porte" href="#/boutique"><b><Ic n="sac" />Boutique</b><small>Petits prix du jour</small><span class="eventail">{vitrine(vue.id, dateDe(vue.maintenant)).map((h) => <Vignette key={h.id} id={h.id} t={54} />)}</span></a>
          <a class="porte robe-porte" href="#/garde-robe"><b><Ic n="cintre" />Garde-robe</b><small>{moi.habits.length ? `${moi.habits.length} habit${moi.habits.length > 1 ? 's' : ''} à\u00a0toi` : 'Habille ton personnage'}</small><Portrait m={moi} cadre="pied" taille={108} /></a>
        </div>
        <a class="bloc rangee persos-porte" href="#/boutique/personnage"><span class="eventail">{AMIS.map((id) => <Vignette key={id} id={id} t={56} />)}</span><span class="grandit"><b>Deviens un dragon</b><small>Ou un renard, un hibou… {HABITS.filter((h) => h.place === 'personnage').length} personnages</small></span><Ic n="droite" t={20} /></a>
        {!autre && <Inviter vue={vue} />}
        <a class="bloc rangee vers-medailles" href="#/medailles"><span class="trois">{(gagnees.length ? gagnees : MEDAILLES.slice(0, 3).map((x) => [x.id, 0] as const)).slice(0, 3).map(([id, r]) => <MedailleVue key={id} id={id} rang={r} t={40} />)}</span><span class="grandit"><b>Médailles</b><small>{compteMedailles(moi)} sur {MEDAILLES.length * 3}</small></span><Ic n="droite" t={20} /></a>
        <a class={`bloc rangee ${moi.coffres ? 'jaune cadeau-attend' : ''}`} href="#/coffre"><Tuile n="coffre" fond={moi.coffres ? '#fff' : '#FFEBB0'} t={50} /><span class="grandit"><b>{moi.coffres ? (moi.coffres > 1 ? `${moi.coffres} coffres à ouvrir` : 'Un coffre à ouvrir') : 'Le coffre'}</b><small>{moi.coffres ? 'Touche pour l’ouvrir' : `Encore ${PAR_COFFRE - ((moi.parfaites?.total ?? 0) % PAR_COFFRE)} journée${PAR_COFFRE - ((moi.parfaites?.total ?? 0) % PAR_COFFRE) > 1 ? 's' : ''} parfaite${PAR_COFFRE - ((moi.parfaites?.total ?? 0) % PAR_COFFRE) > 1 ? 's' : ''}`}</small></span><Ic n="droite" t={20} /></a>
        <a class="bloc rangee vers-objectif" href="#/objectif"><Couronne t={50} /><span class="grandit"><span class="deux-bouts base"><b>Objectif de la semaine</b><b class="titre">{pointsDe(vue, moi.id)}/{objectifDe(vue)}</b></span><Barre part={pointsDe(vue, moi.id) / objectifDe(vue)} /><small>{reste(vue)}. {prochainBon(vue)}</small></span></a>
        <a class="bloc nuit rangee" href="#/duo">
          <Tuile n="duo" fond="#FFC83D" />
          <span class="grandit"><b>{phraseCourse(vue)}</b><small>{autre && !vue.jour.duel ? `Défi du jour : ${defiDe(vue).info.toLowerCase()}` : `Cette semaine, ${resteSemaine(vue)}`}</small></span>
          <Ic n="droite" t={20} />
        </a>
        <SemaineEnTetes vue={vue} />
      </main>
    </>
  );
}
