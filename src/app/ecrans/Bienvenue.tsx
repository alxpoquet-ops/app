import { useEffect, useState } from 'preact/hooks';
import { LOOK_DEPART, LOOK_ELLE } from '../../partage/garderobe';
import type { Look } from '../../partage/types';
import { Scene } from '../Bonhommes';
import { Logo } from '../Lancement';
import { api, creerMaison, entrer } from '../magasin';
import { Entete, useOccupe } from '../outils';
import { Editeur } from './Personnage';

const ACCUEIL = [
  { cle: 'a', look: LOOK_DEPART, tenue: { haut: 't-shirt-du-samedi', bas: 'jean', chaussures: 'baskets-corail', mainD: 'balai', compagnon: 'chiot' }, x: -.36, ry: .2, cote: -1 as const },
  { cle: 'b', look: LOOK_ELLE, tenue: { haut: 'robe-a-pois', chaussures: 'baskets-blanches', tete: 'chapeau-de-paille', mainG: 'arrosoir', compagnon: 'chaton' }, x: .36, ry: -.2 },
];

export function Bienvenue({ codeLien }: { codeLien: string }) {
  const [mode, setMode] = useState<'choix' | 'creer' | 'code' | 'rejoindre'>(codeLien ? 'code' : 'choix');
  const [code, setCode] = useState(codeLien);
  const [nom, setNom] = useState('');
  const [look, setLook] = useState<Look>(LOOK_DEPART);
  const [erreur, setErreur] = useState('');
  const [occupe, lancer] = useOccupe();

  const verifier = () => lancer(async () => {
    setErreur('');
    const r = await api<{ reconnexion: boolean }>('POST', 'code', { code });
    if (!r.ok) return setErreur(r.refus);
    if (!r.reconnexion) { setLook(LOOK_ELLE); return setMode('rejoindre'); }
    const j = await api<{ jeton: string }>('POST', 'rejoindre', { code });
    if (j.ok) entrer(j.jeton); else setErreur(j.refus);
  });
  useEffect(() => { if (codeLien) void verifier(); }, []);

  const valider = () => lancer(async () => {
    setErreur('');
    const r = mode === 'creer' ? await creerMaison(nom, 'bleu', look) : await api<{ jeton: string }>('POST', 'rejoindre', { code, nom, teinte: 'corail', look });
    if (r.ok) entrer(r.jeton); else setErreur(r.refus);
  });

  if (mode === 'creer' || mode === 'rejoindre') return (
    <>
      <section class="cabine" style={{ background: mode === 'creer' ? '#BFD9FF' : '#FFD6CF' }}>
        <Scene acteurs={[{ cle: 'neuf', look, tenue: {}, ry: .2 }]} decor="podium" zoom={1.12} nom="Ton personnage" />
        <Entete titre="C’est toi !"><button type="button" class="puce" onClick={() => { setErreur(''); setMode('choix'); }}>Retour</button></Entete>
      </section>
      <main class="page collee">
        <form class="pile" onSubmit={(e) => { e.preventDefault(); void valider(); }}>
          <label for="nom">Comment s’appelle ton personnage ?</label>
          <input id="nom" class="champ" value={nom} maxLength={14} autoComplete="off" placeholder="Ton prénom, un surnom…" onInput={(e) => setNom(e.currentTarget.value)} />
          <Editeur look={look} changer={setLook} />
          <p class="aide">Les habits se gagnent en jouant. Tout ça se change quand tu veux.</p>
          {erreur && <p class="erreur" role="alert">{erreur}</p>}
          <button class="bouton" disabled={occupe || !nom.trim()}>{mode === 'creer' ? 'Emménager' : 'Rejoindre la maison'}</button>
        </form>
      </main>
    </>
  );
  return (
    <main class="bienvenue">
      <h1><Logo taille="min(16vw, 66px, 8.5vh)" /></h1>
      <p>Deux joueurs, une maison. Qui en fera le plus ?</p>
      <Scene decor="planete" nom="Deux petits bonshommes sur leur planète" classe="grandit" acteurs={ACCUEIL} />
      {mode === 'choix' && (
        <div class="pile">
          <button type="button" class="bouton" onClick={() => { setLook(LOOK_DEPART); setMode('creer'); }}>Créer notre maison</button>
          <button type="button" class="bouton blanc" onClick={() => setMode('code')}>J’ai un code</button>
        </div>
      )}
      {mode === 'code' && (
        <form class="pile" onSubmit={(e) => { e.preventDefault(); void verifier(); }}>
          <label for="code">Code reçu</label>
          <input id="code" class="champ code" value={code} maxLength={12} autoComplete="off" autoCapitalize="characters" onInput={(e) => setCode(e.currentTarget.value)} />
          <button class="bouton" disabled={occupe || code.trim().length < 6}>{occupe ? 'Un instant…' : 'Continuer'}</button>
        </form>
      )}
      <p class="erreur" role="alert">{erreur}</p>
      {mode !== 'choix' && !occupe && <button type="button" class="lien" onClick={() => { setErreur(''); setMode('choix'); }}>Retour</button>}
    </main>
  );
}
