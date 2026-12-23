import { useState } from 'preact/hooks';
import type { Vue } from '../../partage/types';
import { Bulle, CarteVue, Genie, Ic } from '../dessin';
import { agir, faireVoeu } from '../magasin';
import { Bourse, Entete, nomDe, useOccupe } from '../outils';

const IDEES: [string, string][] = [
  ['Balade en forêt', 'Une balade en forêt samedi après-midi, juste nous deux.'],
  ['Petit fast-food', 'Un petit fast-food vendredi soir, sans cuisiner.'],
  ['Grasse mat’', 'Une grasse matinée dimanche jusqu’à 11 h.'],
  ['Soirée jeux', 'Une soirée jeux sans regarder l’heure.'],
  ['Massage', 'Un massage de vingt minutes.'],
];

export function Voeux({ vue }: { vue: Vue }) {
  const [texte, setTexte] = useState('');
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const reflechit = occupe || vue.voeux.some((v) => v.membre === vue.moi && v.statut === 'reflexion');
  const anciens = vue.voeux.filter((v) => v.membre === vue.moi && (v.statut === 'accorde' || v.statut === 'contre')).slice(0, 3);
  const envoyer = () => lancer(async () => {
    const id = await faireVoeu(texte);
    if (id) { setTexte(''); location.hash = `#/voeu/${id}`; }
  });
  return (
    <>
      <section class="ciel">
        <Entete titre="Faire un vœu"><Bourse n={moi.bulles} /></Entete>
        <div class="rangee">
          <Genie taille={134} tourne={reflechit} humeur={reflechit ? 'wow' : vue.genieActif ? 'clin' : 'dodo'} />
          <p class="parole" aria-live="polite">{reflechit ? 'Hmm… laisse-moi essorer ton idée.' : vue.genieActif ? 'Je suis le Génie du Lave-linge. Demande-moi ce qui te ferait plaisir, je te dis combien ça coûte.' : 'Zzz… Il me manque ma clé pour me réveiller. En attendant, la Pioche marche !'}</p>
        </div>
      </section>
      <main class="page collee">
        <form class="pile" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
          <label for="voeu">Mon vœu</label>
          <textarea id="voeu" class="champ" rows={3} maxLength={300} value={texte} disabled={reflechit} placeholder="Ce qui te ferait plaisir…" onInput={(e) => setTexte(e.currentTarget.value)} />
          <div class="puces">{IDEES.map(([n, t]) => <button type="button" class="puce" key={n} aria-pressed={texte === t} disabled={reflechit} onClick={() => setTexte(t)}>{n}</button>)}</div>
          <div class="bloc infos">
            <span><Ic n="etoile" t={20} />{vue.voeuxRestants ? `Il te reste ${vue.voeuxRestants} vœu${vue.voeuxRestants > 1 ? 'x' : ''} cette semaine` : 'Ton prochain vœu : lundi'}</span>
            <span><Ic n="euro" t={20} />Il reste {vue.budgetRestant} € de budget plaisir ce mois-ci</span>
          </div>
          <button class="bouton" disabled={reflechit || !vue.genieActif || !vue.voeuxRestants || !texte.trim()}>{reflechit ? 'Le Génie réfléchit…' : 'Envoyer au Génie'}</button>
        </form>
        {anciens.length > 0 && <>
          <h2>Réponses du Génie</h2>
          <div class="liste">{anciens.map((v) => <a key={v.id} class="tache" href={`#/voeu/${v.id}`}><span class="grandit"><b>{v.carte?.titre}</b><small>{v.statut === 'contre' ? 'Il te propose un arrangement' : 'Accordé'}</small></span><span class="points rangee"><Bulle />{v.prix}</span></a>)}</div>
        </>}
      </main>
    </>
  );
}

export function Verdict({ vue, id }: { vue: Vue; id: string }) {
  const [occupe, lancer] = useOccupe();
  const v = vue.voeux.find((x) => x.id === id && x.membre === vue.moi);
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  if (!v) return <main class="page"><Entete titre="Vœu envolé" retour="#/voeux" /><p>Ce vœu n’existe plus.</p></main>;
  const titre = { reflexion: 'Il réfléchit…', accorde: 'Vœu accordé !', contre: 'Et si plutôt…', refuse: 'Pas celui-là', pris: 'Carte créée' }[v.statut];
  const accord = v.engageAutre && vue.reglages.accordAutre && autre;
  const manque = v.prix - moi.bulles;
  return (
    <main class="page fond-ciel">
      <Entete titre={titre} retour="#/voeux"><Bourse n={moi.bulles} /></Entete>
      <div class="rangee"><Genie taille={84} humeur={v.statut === 'refuse' ? 'grr' : v.statut === 'contre' ? 'clin' : 'joie'} /><p class="parole">{v.message}</p></div>
      {v.carte && <div class="centre penche"><CarteVue carte={v.carte} teinte={moi.teinte} chapeau={moi.chapeau} note="Valable 30 jours." grande /></div>}
      {v.carte && (
        <dl class="bloc details">
          <div><dt>Prix</dt><dd><Bulle t={18} />{v.prix} bulles</dd></div>
          <div><dt>Budget</dt><dd>{v.carte.euros} €</dd></div>
          {accord && <div><dt>Accord de {nomDe(vue, autre.id)}</dt><dd>À demander</dd></div>}
        </dl>
      )}
      {(v.statut === 'accorde' || v.statut === 'contre') && (
        <button type="button" class="bouton" disabled={occupe || manque > 0 || !vue.voeuxRestants}
          onClick={() => lancer(async () => { if (await agir({ type: 'voeu.prendre', id: v.id })) location.hash = '#/cartes'; })}>
          {!vue.voeuxRestants ? 'Prochain vœu : lundi' : manque > 0 ? `Encore ${manque} bulles à gagner` : accord ? `Demander à ${autre.nom}` : 'Créer la carte'}
        </button>
      )}
      <a class="lien" href="#/voeux">{v.statut === 'pris' ? 'Retour' : 'Changer mon vœu'}</a>
    </main>
  );
}
