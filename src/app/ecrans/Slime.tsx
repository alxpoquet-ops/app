import { useState } from 'preact/hooks';
import { CHAPEAUX, chapeauDispo, niveauDe } from '../../partage/regles';
import type { Teinte, Vue } from '../../partage/types';
import { Ic, Slime, Tuile } from '../dessin';
import { agir } from '../magasin';
import { Barre, Entete, fondDe, humeurDe, iconeDe, Panneau, useOccupe } from '../outils';
import { ChoixTeinte } from './Bienvenue';

const FONDS: Record<Teinte, string> = { bleu: '#BFD9FF', corail: '#FFD6CF', jaune: '#FFF0C2', vert: '#CFF5DA' };

export function MonSlime({ vue }: { vue: Vue }) {
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const [renomme, setRenomme] = useState(false);
  const [nom, setNom] = useState(moi.nom);
  const [occupe, lancer] = useOccupe();
  const { niveau, acquis, requis } = niveauDe(moi.xp);
  const total = Object.values(moi.faites).reduce((s, n) => s + n, 0);
  const favorites = vue.taches.filter((t) => moi.faites[t.id]).sort((a, b) => moi.faites[b.id] - moi.faites[a.id]).slice(0, 2);
  return (
    <>
      <section class="podium" style={{ background: FONDS[moi.teinte] }}>
        <svg aria-hidden="true" viewBox="0 0 390 380" preserveAspectRatio="xMidYMax slice"><path d="M60 330H330L350 380H40Z" fill="#fff" /><ellipse cx="195" cy="330" rx="135" ry="20" fill="#D9E4F2" /></svg>
        <Entete titre={moi.nom} retour="#/"><button type="button" class="rond" aria-label="Changer son nom" onClick={() => { setNom(moi.nom); setRenomme(true); }}><Ic n="crayon" /></button><span class="pastille">Niveau {niveau}</span></Entete>
        <Slime teinte={moi.teinte} chapeau={moi.chapeau} humeur={humeurDe(vue, moi)} taille={210} vivant class="vedette" />
        <ChoixTeinte teinte={moi.teinte} changer={(teinte) => void agir({ type: 'membre.modifier', teinte })} />
      </section>
      <main class="page collee">
        <div><div class="deux-bouts petit"><span>Prochain niveau</span><span>{acquis} / {requis} XP</span></div><Barre part={acquis / requis} /></div>
        <h2>Ses tenues</h2>
        <div class="tenues">
          {CHAPEAUX.map((c) => {
            const ok = chapeauDispo(c.id, moi.xp);
            return (
              <button type="button" key={c.id} disabled={!ok || occupe} aria-pressed={c.id === moi.chapeau} onClick={() => lancer(() => agir({ type: 'membre.modifier', chapeau: c.id }))}>
                <Slime teinte={ok ? moi.teinte : 'lune'} humeur={ok ? 'joie' : 'dodo'} chapeau={c.id} taille={54} /><b>{c.nom}</b><small>niv. {c.niveau}</small>
              </button>
            );
          })}
        </div>
        <h2>Ses exploits</h2>
        <div class="exploits">
          <div><Tuile n="ok" fond="#A9CCFF" t={40} /><span><b>{total}</b><small>tâche{total > 1 ? 's' : ''} faite{total > 1 ? 's' : ''}</small></span></div>
          <div><Tuile n="flamme" fond="#FFC2B8" t={40} /><span><b>{moi.serie.jours} jour{moi.serie.jours > 1 ? 's' : ''}</b><small>Record : {moi.serie.record}</small></span></div>
          {favorites.map((t) => <div key={t.id}><Tuile n={iconeDe(t)} fond={fondDe(t.points)} t={40} /><span><b>{moi.faites[t.id]} fois</b><small>{t.nom}</small></span></div>)}
        </div>
        <div class="bloc jaune rangee"><Ic n="lune" t={24} /><span class="grandit">Une semaine sans rien faire ? Il s’endort. Il ne perd jamais de niveau.</span></div>
      </main>
      {renomme && (
        <Panneau titre="Son nom" fermer={() => setRenomme(false)}>
          <form class="pile" onSubmit={(e) => { e.preventDefault(); void lancer(async () => { if (await agir({ type: 'membre.modifier', nom })) setRenomme(false); }); }}>
            <label for="snom">Nom du slime</label>
            <input id="snom" class="champ" maxLength={14} value={nom} onInput={(e) => setNom(e.currentTarget.value)} />
            <button class="bouton" disabled={occupe || !nom.trim()}>Enregistrer</button>
          </form>
        </Panneau>
      )}
    </>
  );
}
