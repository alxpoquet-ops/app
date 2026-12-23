import { useState } from 'preact/hooks';
import { expiree, JOUR, NOMS_RARETE, RARETES, SCENES } from '../../partage/regles';
import type { Carte, ModeleCarte, Rarete, Scene, Vue } from '../../partage/types';
import { CarteVue, Ic, Tuile } from '../dessin';
import { agir } from '../magasin';
import { prochainBon } from './Frise';
import { Bourse, Entete, nomDe, Panneau, Pas, useOccupe } from '../outils';

export const NOMS_SCENE: Record<Scene, string> = {
  foret: 'Dehors', burger: 'Petit repas', resto: 'Resto', bain: 'Détente', film: 'Écran', lit: 'Repos', cadeau: 'Cadeau', joker: 'Joker',
};
function noteDe(vue: Vue, c: Carte) {
  if (c.statut === 'attente') return 'En attente de réponse';
  if (c.statut === 'utilisee') return 'Utilisé';
  if (c.statut === 'refusee') return 'Pas cette fois';
  if (expiree(c, vue.maintenant)) return 'Expiré';
  const j = Math.ceil((c.expire - vue.maintenant) / JOUR);
  return `Encore ${j} jour${j > 1 ? 's' : ''}`;
}
const porteur = (vue: Vue, c: Carte) => vue.membres.find((m) => m.id === c.proprietaire) ?? vue.membres[0];

/** Ce que l'autre me demande. */
export function DemandeAccord({ vue }: { vue: Vue }) {
  const [occupe, lancer] = useOccupe();
  const demandes = vue.cartes.filter((c) => c.statut === 'attente' && c.proprietaire !== vue.moi);
  return <>{demandes.map((c) => (
    <section class="bloc nuit pile" key={c.id}>
      <div><h2>{nomDe(vue, c.proprietaire)} a gagné la semaine</h2><p>Sa demande personnelle : <b>{c.titre}</b>. {c.detail}{c.euros > 0 && `, environ ${c.euros} €`}. Tu es d’accord ?</p></div>
      <div class="deux-boutons">
        <button type="button" class="bouton" disabled={occupe} onClick={() => lancer(() => agir({ type: 'carte.repondre', id: c.id, oui: true }))}>Avec plaisir</button>
        <button type="button" class="bouton blanc" disabled={occupe} onClick={() => lancer(() => agir({ type: 'carte.repondre', id: c.id, oui: false }))}>Pas cette fois</button>
      </div>
    </section>
  ))}</>;
}

export function Bons({ vue }: { vue: Vue }) {
  const [onglet, setOnglet] = useState<'moi' | 'autre' | 'passees'>('moi');
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const vivante = (c: Carte) => (c.statut === 'active' || c.statut === 'attente') && !expiree(c, vue.maintenant);
  const listes = {
    moi: vue.cartes.filter((c) => vivante(c) && c.proprietaire === vue.moi),
    autre: vue.cartes.filter((c) => vivante(c) && c.proprietaire !== vue.moi),
    passees: vue.cartes.filter((c) => !vivante(c)),
  };
  const c = vue.cartes.find((x) => x.id === ouverte);
  const jouer = (type: 'carte.utiliser' | 'carte.offrir') => lancer(async () => { if (await agir({ type, id: c!.id })) setOuverte(null); });
  return (
    <main class="page">
      <Entete titre="Nos bons"><Bourse n={moi.bulles} /></Entete>
      <DemandeAccord vue={vue} />
      <a class="bloc bleu rangee" href="#/gratter">
        <Tuile n="ticket" fond="#FFC83D" />
        <span class="grandit"><b>{moi.aGratter ? moi.aGratter > 1 ? `${moi.aGratter} bons à gratter` : 'Un bon à gratter' : 'La boîte à bons'}</b><small>{moi.aGratter ? 'Découvre ce que tu as gagné' : prochainBon(vue)}</small></span>
        <Ic n="droite" t={20} />
      </a>
      <div class="puces">
        <button type="button" class="puce" aria-pressed={onglet === 'moi'} onClick={() => setOnglet('moi')}>À utiliser</button>
        {autre && <button type="button" class="puce" aria-pressed={onglet === 'autre'} onClick={() => setOnglet('autre')}>Chez {autre.nom}</button>}
        <button type="button" class="puce" aria-pressed={onglet === 'passees'} onClick={() => setOnglet('passees')}>Passés</button>
      </div>
      <div class="album">
        {listes[onglet].map((x) => {
          const p = porteur(vue, x);
          return <button type="button" key={x.id} class={vivante(x) ? '' : 'passee'} onClick={() => setOuverte(x.id)}><CarteVue carte={x} m={p} note={noteDe(vue, x)} /></button>;
        })}
      </div>
      {!listes[onglet].length && <p class="vide">{onglet === 'moi' ? 'Pas encore de bon. Le prochain palier en donne un !' : 'Rien ici pour l’instant.'}</p>}
      {c && (
        <Panneau titre={c.titre} fermer={() => setOuverte(null)}>
          <div class="centre"><CarteVue carte={c} m={porteur(vue, c)} note={`${noteDe(vue, c)}.`} grande /></div>
          {vivante(c) && c.statut === 'active' && c.proprietaire === vue.moi && (
            <div class="pile">
              <button type="button" class="bouton" disabled={occupe} onClick={() => jouer('carte.utiliser')}>Utiliser maintenant</button>
              {autre && <button type="button" class="bouton clair" disabled={occupe} onClick={() => jouer('carte.offrir')}>Offrir à {autre.nom}</button>}
            </div>
          )}
        </Panneau>
      )}
    </main>
  );
}

function NouveauBon({ vue, fermer }: { vue: Vue; fermer: () => void }) {
  const [c, setC] = useState<ModeleCarte>({ titre: '', detail: '', rarete: 'rare', scene: 'cadeau', euros: 0 });
  const [nombre, setNombre] = useState(1);
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const maj = (p: Partial<ModeleCarte>) => setC({ ...c, ...p });
  return (
    <Panneau titre="Nouveau bon" fermer={fermer}>
      <form class="pile" onSubmit={(e) => { e.preventDefault(); void lancer(async () => { if (await agir({ type: 'paquet.ajouter', carte: c, nombre })) fermer(); }); }}>
        <div class="centre"><CarteVue carte={{ ...c, titre: c.titre || 'Ton bon', detail: c.detail || '…' }} m={moi} /></div>
        <label for="ctitre">Titre</label>
        <input id="ctitre" class="champ" maxLength={28} value={c.titre} placeholder="Bowling" onInput={(e) => maj({ titre: e.currentTarget.value })} />
        <label for="cdetail">Détail</label>
        <input id="cdetail" class="champ" maxLength={60} value={c.detail} placeholder="Le perdant fait la vaisselle" onInput={(e) => maj({ detail: e.currentTarget.value })} />
        <div class="deux-champs">
          <div class="pile"><label for="crar">Rareté</label><select id="crar" class="champ" value={c.rarete} onChange={(e) => maj({ rarete: e.currentTarget.value as Rarete })}>{RARETES.map((r) => <option key={r} value={r}>{NOMS_RARETE[r]}</option>)}</select></div>
          <div class="pile"><label for="csce">Image</label><select id="csce" class="champ" value={c.scene} onChange={(e) => maj({ scene: e.currentTarget.value as Scene })}>{SCENES.map((s) => <option key={s} value={s}>{NOMS_SCENE[s]}</option>)}</select></div>
        </div>
        <Pas nom="Coût réel" valeur={c.euros} pas={5} min={0} max={2000} unite=" €" changer={(euros) => maj({ euros })} />
        <Pas nom="Exemplaires" valeur={nombre} pas={1} min={1} max={20} changer={setNombre} />
        <button class="bouton" disabled={occupe || !c.titre.trim() || !c.detail.trim()}>Mettre dans la boîte</button>
      </form>
    </Panneau>
  );
}

export function Boite({ vue }: { vue: Vue }) {
  const [neuve, setNeuve] = useState(false);
  const total = vue.modele.reduce((s, l) => s + l.nombre, 0);
  const euros = vue.modele.reduce((s, l) => s + l.nombre * l.euros, 0);
  return (
    <main class="page">
      <Entete titre="La boîte à bons" retour="#/gratter" />
      <p>{total} bons par mois, {euros} € si vous les gagnez tous. {euros > vue.reglages.budget ? `Le budget est de ${vue.reglages.budget} € : les bons trop chers attendront.` : 'Ça tient dans le budget.'}</p>
      <button type="button" class="bouton" onClick={() => setNeuve(true)}><Ic n="plus" />Ajouter un bon</button>
      <section class="bloc reglages">
        {vue.modele.map((l) => <Pas key={l.id} nom={l.titre} info={`${NOMS_RARETE[l.rarete]}${l.euros ? `, ${l.euros} €` : ''}`} valeur={l.nombre} pas={1} min={0} max={20} changer={(nombre) => void agir({ type: 'paquet.nombre', id: l.id, nombre })} />)}
      </section>
      <p class="aide">À zéro, le bon disparaît de la boîte.</p>
      {neuve && <NouveauBon vue={vue} fermer={() => setNeuve(false)} />}
    </main>
  );
}
