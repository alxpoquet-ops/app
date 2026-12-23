import { useEffect, useState } from 'preact/hooks';
import { TEINTES } from '../../partage/regles';
import type { Teinte } from '../../partage/types';
import { couleurDe, Slime } from '../dessin';
import { api, creerMaison, entrer } from '../magasin';
import { useOccupe } from '../outils';

const NOMS_TEINTE: Record<Teinte, string> = { bleu: 'Bleu', corail: 'Corail', jaune: 'Jaune', vert: 'Vert' };

export function ChoixTeinte({ teinte, changer }: { teinte: Teinte; changer: (t: Teinte) => void }) {
  return (
    <div class="teintes" role="group" aria-label="Couleur du slime">
      {TEINTES.map((t) => (
        <button type="button" key={t} aria-label={NOMS_TEINTE[t]} aria-pressed={t === teinte} style={{ background: couleurDe(t) }} onClick={() => changer(t)} />
      ))}
    </div>
  );
}

export function Bienvenue({ codeLien }: { codeLien: string }) {
  const [mode, setMode] = useState<'choix' | 'creer' | 'code' | 'rejoindre'>(codeLien ? 'code' : 'choix');
  const [code, setCode] = useState(codeLien);
  const [nom, setNom] = useState('');
  const [teinte, setTeinte] = useState<Teinte>(codeLien ? 'corail' : 'bleu');
  const [erreur, setErreur] = useState('');
  const [occupe, lancer] = useOccupe();

  const verifier = () => lancer(async () => {
    setErreur('');
    const r = await api<{ reconnexion: boolean }>('POST', 'code', { code });
    if (!r.ok) return setErreur(r.refus);
    if (!r.reconnexion) { setTeinte('corail'); return setMode('rejoindre'); }
    const j = await api<{ jeton: string }>('POST', 'rejoindre', { code });
    if (j.ok) entrer(j.jeton); else setErreur(j.refus);
  });
  useEffect(() => { if (codeLien) void verifier(); }, []);

  const valider = () => lancer(async () => {
    setErreur('');
    const r = mode === 'creer' ? await creerMaison(nom, teinte) : await api<{ jeton: string }>('POST', 'rejoindre', { code, nom, teinte });
    if (r.ok) entrer(r.jeton); else setErreur(r.refus);
  });

  return (
    <main class="bienvenue">
      <h1>Sliménage</h1>
      <p>Le ménage à deux, avec des slimes.</p>
      <div class="duo-accueil">
        {mode === 'creer' || mode === 'rejoindre'
          ? <Slime teinte={teinte} taille={190} vivant humeur={nom ? 'joie' : 'wow'} />
          : <><Slime teinte="bleu" chapeau="pousse" taille={150} vivant /><Slime teinte="corail" chapeau="couronne" humeur="clin" taille={150} vivant /></>}
      </div>
      {mode === 'choix' && (
        <div class="pile">
          <button type="button" class="bouton" onClick={() => setMode('creer')}>Créer notre maison</button>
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
      {(mode === 'creer' || mode === 'rejoindre') && (
        <form class="pile" onSubmit={(e) => { e.preventDefault(); void valider(); }}>
          <label for="nom">Comment s’appelle ton slime ?</label>
          <input id="nom" class="champ" value={nom} maxLength={14} autoComplete="off" placeholder="Glouton, Praline…" onInput={(e) => setNom(e.currentTarget.value)} />
          <ChoixTeinte teinte={teinte} changer={setTeinte} />
          <button class="bouton" disabled={occupe || !nom.trim()}>{mode === 'creer' ? 'Emménager' : 'Rejoindre la maison'}</button>
        </form>
      )}
      <p class="erreur" role="alert">{erreur}</p>
      {mode !== 'choix' && !occupe && <button type="button" class="lien" onClick={() => { setErreur(''); setMode('choix'); }}>Retour</button>}
    </main>
  );
}
