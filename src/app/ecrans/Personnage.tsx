import { useEffect, useState } from 'preact/hooks';
import { BARBES, CHEVEUX, COIFFURES, COLLECTIONS, COULEURS_DESSOUS, DESSOUS, PEAUX, piecesDe, SILHOUETTES, TETES, YEUX } from '../../partage/garderobe';
import { niveauDe } from '../../partage/regles';
import type { Look, Teinte, Vue } from '../../partage/types';
import { acteurDe, Scene, Vignette } from '../Bonhommes';
import { montrerTenue } from '../direct';
import { Couronne } from '../Course';
import { Ic, Tuile } from '../dessin';
import { agir, dire } from '../magasin';
import { Barre, Entete, fondDe, humeurDe, iconeDe, Panneau, useOccupe } from '../outils';

export const FONDS: Record<Teinte, string> = { bleu: '#BFD9FF', corail: '#FFD6CF', jaune: '#FFF0C2', vert: '#CFF5DA' };

function Couleurs({ nom, liste, valeur, changer }: { nom: string; liste: string[]; valeur: number; changer: (i: number) => void }) {
  return <div class="couleurs" role="group" aria-label={nom}>{liste.map((c, i) => <button type="button" key={c} aria-label={`${nom} ${i + 1}`} aria-pressed={i === valeur} style={{ background: c }} onClick={() => changer(i)} />)}</div>;
}
function Choix({ nom, liste, valeur, changer }: { nom: string; liste: readonly { nom: string }[]; valeur: number; changer: (i: number) => void }) {
  return <div class="puces" role="group" aria-label={nom}>{liste.map((c, i) => <button type="button" class="puce" key={c.nom} aria-pressed={i === valeur} onClick={() => changer(i)}>{c.nom}</button>)}</div>;
}
/** L'allure se choisit librement, tout est gratuit. */
export function Editeur({ look, changer }: { look: Look; changer: (l: Look) => void }) {
  const [onglet, setOnglet] = useState<'corps' | 'cheveux' | 'visage'>('corps');
  const mettre = (cle: keyof Look) => (v: number) => changer({ ...look, [cle]: v });
  return (
    <section class="bloc editeur">
      <div class="segments" role="group" aria-label="Que changer ?">
        {(['corps', 'cheveux', 'visage'] as const).map((o) => <button type="button" key={o} aria-pressed={o === onglet} onClick={() => setOnglet(o)}>{{ corps: 'Corps', cheveux: 'Cheveux', visage: 'Visage' }[o]}</button>)}
      </div>
      {onglet === 'corps' && <>
        <h3>Sous-vêtements</h3><Choix nom="Sous-vêtements" liste={DESSOUS.map((nom) => ({ nom }))} valeur={look.dessous} changer={mettre('dessous')} />
        <Couleurs nom="Couleur des sous-vêtements" liste={COULEURS_DESSOUS} valeur={look.couleurDessous} changer={mettre('couleurDessous')} />
        <h3>Peau</h3><Couleurs nom="Peau" liste={PEAUX} valeur={look.peau} changer={mettre('peau')} />
        <h3>Silhouette</h3><Choix nom="Silhouette" liste={SILHOUETTES} valeur={look.silhouette} changer={mettre('silhouette')} />
      </>}
      {onglet === 'cheveux' && <>
        <h3>Coupe</h3><Choix nom="Coupe" liste={COIFFURES} valeur={look.coiffure} changer={mettre('coiffure')} />
        <h3>Couleur</h3><Couleurs nom="Cheveux" liste={CHEVEUX} valeur={look.cheveux} changer={mettre('cheveux')} />
        <h3>Barbe</h3><Choix nom="Barbe" liste={BARBES} valeur={look.barbe} changer={mettre('barbe')} />
      </>}
      {onglet === 'visage' && <>
        <h3>Air</h3><Choix nom="Air" liste={TETES} valeur={look.tete} changer={mettre('tete')} />
        <h3>Yeux</h3><Couleurs nom="Yeux" liste={YEUX} valeur={look.yeux} changer={mettre('yeux')} />
      </>}
    </section>
  );
}

export function Personnage({ vue }: { vue: Vue }) {
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const [renomme, setRenomme] = useState(false);
  const [nom, setNom] = useState(moi.nom);
  const [brouillon, setBrouillon] = useState<Look | null>(null);
  const [occupe, lancer] = useOccupe();
  const { niveau, acquis, requis } = niveauDe(moi.xp);
  const total = Object.values(moi.faites).reduce((s, n) => s + n, 0);
  const favorites = vue.taches.filter((t) => moi.faites[t.id]).sort((a, b) => moi.faites[b.id] - moi.faites[a.id]).slice(0, 1);
  const tresors = COLLECTIONS.map((c) => piecesDe(c.id).tresor!).filter((h) => moi.habits.includes(h.id));
  const couronnes = vue.palmares.filter((p) => p.gagnants.includes(moi.id)).length;
  const dort = humeurDe(vue, moi) === 'dodo';
  useEffect(() => { montrerTenue(brouillon ? {} : null, brouillon); }, [brouillon]);
  useEffect(() => () => montrerTenue(null), []);
  const garder = () => lancer(async () => { if (await agir({ type: 'membre.modifier', look: brouillon! })) { setBrouillon(null); dire('Nouvelle allure enregistrée'); } });
  return (
    <>
      <section class={`cabine rayonne ${brouillon ? '' : 'haute'}`} style={{ background: FONDS[moi.teinte] }}>
        <Scene acteurs={[acteurDe(moi, { ry: .2, dort: dort && !brouillon, ...(brouillon ? { look: brouillon, tenue: {} } : {}) })]} decor="podium" nom={moi.nom} zoom={brouillon ? 1.12 : 1} />
        <Entete titre={moi.nom} retour="#/salon">{!brouillon && <button type="button" class="rond" aria-label="Changer son nom" onClick={() => { setNom(moi.nom); setRenomme(true); }}><Ic n="crayon" /></button>}<span class="pastille">Niveau {niveau}</span></Entete>
      </section>
      <main class="page collee">
        {brouillon ? <>
          <Editeur look={brouillon} changer={setBrouillon} />
          <div class="deux-boutons"><button type="button" class="bouton blanc" onClick={() => setBrouillon(null)}>Annuler</button><button type="button" class="bouton" disabled={occupe} onClick={garder}>Garder</button></div>
        </> : <>
          <div><div class="deux-bouts petit"><span>Prochain niveau</span><span>{acquis} / {requis} XP</span></div><Barre part={acquis / requis} /></div>
          <div class="deux-boutons"><a class="bouton" href="#/garde-robe"><Ic n="linge" />S’habiller</a><button type="button" class="bouton blanc" onClick={() => setBrouillon(moi.look)}><Ic n="crayon" />Son allure</button></div>
          <h2>Ses exploits</h2>
          <div class="exploits">
            <div><Tuile n="ok" fond="#A9CCFF" t={40} /><span><b>{total}</b><small>tâche{total > 1 ? 's' : ''} faite{total > 1 ? 's' : ''}</small></span></div>
            <div><Tuile n="flamme" fond="#FFC2B8" t={40} /><span><b>{moi.serie.jours} jour{moi.serie.jours > 1 ? 's' : ''}</b><small>Record : {moi.serie.record}</small></span></div>
            <div><Tuile n="linge" fond="#E9E1F8" t={40} /><span><b>{moi.habits.length}</b><small>habit{moi.habits.length > 1 ? 's' : ''}</small></span></div>
            <div><Tuile n="etoile" fond="#FFEBB0" t={40} /><span><b>{tresors.length} / {COLLECTIONS.length}</b><small>collections</small></span></div>
            <div><Couronne t={40} /><span><b>{couronnes}</b><small>semaine{couronnes > 1 ? 's' : ''} gagnée{couronnes > 1 ? 's' : ''}</small></span></div>
            {favorites.map((t) => <div key={t.id}><Tuile n={iconeDe(t)} fond={fondDe(t.points)} t={40} /><span><b>{moi.faites[t.id]} fois</b><small>{t.nom}</small></span></div>)}
          </div>
          {tresors.length > 0 && <><h2>Ses trésors</h2><div class="tresors">{tresors.map((h) => <Vignette key={h.id} id={h.id} t={72} />)}</div></>}
          <div class="bloc jaune rangee"><Ic n="lune" t={24} /><span class="grandit">Une semaine sans rien faire ? Il s’endort. Il ne perd jamais de niveau.</span></div>
        </>}
      </main>
      {renomme && (
        <Panneau titre="Son nom" fermer={() => setRenomme(false)}>
          <form class="pile" onSubmit={(e) => { e.preventDefault(); void lancer(async () => { if (await agir({ type: 'membre.modifier', nom })) setRenomme(false); }); }}>
            <label for="snom">Nom du personnage</label>
            <input id="snom" class="champ" maxLength={14} value={nom} onInput={(e) => setNom(e.currentTarget.value)} />
            <button class="bouton" disabled={occupe || !nom.trim()}>Enregistrer</button>
          </form>
        </Panneau>
      )}
    </>
  );
}
