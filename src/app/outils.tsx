import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { autreDe, dateDe, direJour, ecartJours, enDort, prochaine } from '../partage/regles';
import type { Humeur, Membre, Tache, Teinte, Vue } from '../partage/types';
import { Bulle, Ic, type NomIcone } from './dessin';

export function useRoute() {
  const lire = () => location.hash.replace(/^#\/?/, '').split('/');
  const [r, setR] = useState(lire);
  useEffect(() => {
    const f = () => { setR(lire()); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

const calme = matchMedia('(prefers-reduced-motion: reduce)');
/** Un nombre qui défile jusqu'à sa nouvelle valeur. */
function useCompte(n: number) {
  const [montre, setMontre] = useState(n);
  const de = useRef(n);
  useEffect(() => {
    const debut = de.current; if (debut === n) return;
    if (calme.matches || document.hidden) { de.current = n; setMontre(n); return; }
    const t0 = performance.now() + (n > debut ? 550 : 0); let i = 0;
    const pas = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 600)); de.current = Math.round(debut + (n - debut) * k); setMontre(de.current); if (k < 1) i = requestAnimationFrame(pas); };
    i = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(i);
  }, [n]);
  return montre;
}
export function Bourse({ n }: { n: number }) {
  const montre = useCompte(n);
  return <span class="pastille" data-bourse aria-label={`${n} bulles`}><Bulle />{montre}</span>;
}

export function Entete({ titre, retour, children }: { titre: string; retour?: string; children?: ComponentChildren }) {
  return (
    <header class="entete">
      {retour && <a class="rond" href={retour} aria-label="Retour"><Ic n="gauche" /></a>}
      <h1>{titre}</h1>
      {children}
    </header>
  );
}

export function Barre({ part, sombre }: { part: number; sombre?: boolean }) {
  return <div class={`barre ${sombre ? 'sombre' : ''}`}><div style={{ width: `${Math.min(100, Math.max(0, part * 100))}%` }} /></div>;
}

export function Panneau({ titre, fermer, children }: { titre: string; fermer: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} class="panneau" aria-label={titre} onClose={fermer} onClick={(e) => e.target === ref.current && fermer()}>
      <div class="panneau-dedans">
        <div class="entete"><h2>{titre}</h2><button type="button" class="rond gris" aria-label="Fermer" onClick={fermer}><Ic n="croix" /></button></div>
        {children}
      </div>
    </dialog>
  );
}

export function Pas({ nom, info, valeur, pas, min, max, unite = '', changer }: {
  nom: string; info?: string; valeur: number; pas: number; min: number; max: number; unite?: string; changer: (v: number) => void;
}) {
  return (
    <div class="ligne-reglage">
      <div class="grandit"><b>{nom}</b>{info && <small>{info}</small>}</div>
      <button type="button" class="rond gris titre" aria-label={`${nom} : moins`} disabled={valeur <= min} onClick={() => changer(Math.max(min, valeur - pas))}>−</button>
      <output>{valeur}{unite}</output>
      <button type="button" class="rond gris titre" aria-label={`${nom} : plus`} disabled={valeur >= max} onClick={() => changer(Math.min(max, valeur + pas))}>+</button>
    </div>
  );
}

export function Bascule({ nom, info, actif, changer }: { nom: string; info: string; actif: boolean; changer: (v: boolean) => void }) {
  return (
    <button type="button" class="ligne-reglage bascule" role="switch" aria-checked={actif} onClick={() => changer(!actif)}>
      <span class="grandit"><b>{nom}</b><small>{info}</small></span><i />
    </button>
  );
}

// La réponse est immédiate : un double appui involontaire, au même endroit, ne doit pas faire puis défaire.
let appui = { x: 0, y: 0, quand: -1e9 }, dernier = appui;
addEventListener('pointerdown', (e) => { appui = { x: e.clientX, y: e.clientY, quand: performance.now() }; }, { capture: true, passive: true });
/** Empêche un double appui pendant qu'une action part. */
export function useOccupe() {
  const [occupe, setOccupe] = useState(false);
  const lancer = async (f: () => Promise<unknown>) => {
    const double = appui !== dernier && appui.quand - dernier.quand < 400 && Math.hypot(appui.x - dernier.x, appui.y - dernier.y) < 30;
    if (occupe || double) return;
    dernier = appui; setOccupe(true);
    try { await f(); } finally { setOccupe(false); }
  };
  return [occupe, lancer] as const;
}

export const FONDS = { petit: '#BDF2CC', moyen: '#FFEBB0', gros: '#FFC2B8' };
export const fondDe = (points: number) => (points <= 15 ? FONDS.petit : points < 50 ? FONDS.moyen : FONDS.gros);
export const iconeDe = (t: Tache) => t.icone as NomIcone;
export const nomDe = (v: Vue, id: string | null) => v.membres.find((m) => m.id === id)?.nom ?? 'Vous deux';

export function humeurDe(v: Vue, m: Membre): Humeur {
  const s = v.journal.find((e) => e.type === 'bulloji' && e.membre === m.id);
  if (s?.humeur && v.maintenant - s.quand < 30 * 60_000) return s.humeur;
  return enDort(m, v.maintenant) ? 'dodo' : 'joie';
}

export function quandFaire(v: Vue, t: Tache) {
  const g = v.aConfirmer?.find((x) => x.tacheId === t.id && x.quand === t.dernier?.quand);
  if (g) return g.membre === v.moi ? `Fait ! ${autreDe(v, v.moi)?.nom ?? 'L’autre'} doit valider` : `Fait par ${nomDe(v, g.membre)}. À toi de valider`;
  const auj = dateDe(v.maintenant);
  if (t.dernier && dateDe(t.dernier.quand) === auj) return `Fait aujourd’hui par ${nomDe(v, t.dernier.membre)}`;
  const d = prochaine(t, auj);
  if (d === null) return t.unique ? 'Faite' : 'Quand il y en a besoin';
  return d < auj ? direRetard(ecartJours(d, auj)) : direJour(d, auj);
}
export const direRetard = (n: number) => `En retard de ${n} jour${n > 1 ? 's' : ''}`;

/** La couleur de chacun, en clair : ses billets dans l'agenda, son fond. */
export const PAPIERS: Record<Teinte, string> = { bleu: '#D6E5FF', corail: '#FFDAD3', jaune: '#FFEDB8', vert: '#CFF3DA' };
export const ENCRES: Record<Teinte, string> = { bleu: '#2459BE', corail: '#A93427', jaune: '#7A5600', vert: '#1F6E3C' };
/** Un ton par jour, du lundi au dimanche. */
export const PASTELS = ['#FFD6DE', '#FFE0C7', '#FFF0B8', '#D3F3D2', '#CDEDF6', '#D5DFFC', '#E9DAF8'];
/** Moi d'abord, l'autre ensuite : toujours dans le même ordre. */
export const nous = (v: Vue) => [...v.membres].sort((a) => (a.id === v.moi ? -1 : 1));
