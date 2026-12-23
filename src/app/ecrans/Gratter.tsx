import { useEffect, useRef, useState } from 'preact/hooks';
import { PAS, RARETES } from '../../partage/regles';
import type { Carte, Vue } from '../../partage/types';
import { CarteVue, Ic, Tuile } from '../dessin';
import { eclater, milieu, pluie, poudre } from '../effets';
import { agir } from '../magasin';
import { son } from '../sons';
import balai from '../marque/balai.webp';
import calecon from '../marque/calecon.webp';
import { prochainBon } from './Objectif';
import { Entete, useOccupe } from '../outils';

const image = (src: string) => new Promise<HTMLImageElement>((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = non; i.src = src; });

/** La couche à gratter : on efface au doigt, et tout se découvre une fois la moitié grattée. */
function AGratter({ fini, onFini }: { fini: boolean; onFini: () => void }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const avant = useRef<{ x: number; y: number } | null>(null);
  const cases = useRef(new Set<number>());
  useEffect(() => {
    const c = toile.current!;
    const { width: l, height: h } = c.getBoundingClientRect();
    const d = Math.min(3, devicePixelRatio || 1);
    c.width = l * d; c.height = h * d;
    const x = c.getContext('2d')!;
    x.scale(d, d);
    const fond = x.createLinearGradient(0, 0, l, h);
    fond.addColorStop(0, '#2F6BE0'); fond.addColorStop(1, '#5B9BFF');
    x.fillStyle = fond; x.fillRect(0, 0, l, h);
    let parti = false;
    void Promise.all([image(calecon), image(balai)]).then((motifs) => {
      if (parti || cases.current.size) return;
      x.globalAlpha = .9;
      const pas = l / 3;
      for (let j = 0; j * pas < h + pas; j++) for (let i = -1; i < 4; i++) {
        const m = motifs[(i + j + 2) % 2]; const t = pas * .74; const e = t / Math.max(m.width, m.height);
        x.drawImage(m, i * pas + (j % 2 ? pas / 2 : 0) + (pas - m.width * e) / 2, j * pas * .86 + (pas - m.height * e) / 2 - 10, m.width * e, m.height * e);
      }
      x.globalAlpha = 1;
    }).catch(() => undefined);
    return () => { parti = true; };
  }, []);
  const gratter = (e: PointerEvent) => {
    if (fini || (e.type === 'pointermove' && !avant.current)) return;
    const c = toile.current!; const r = c.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (e.type === 'pointerdown') { try { c.setPointerCapture(e.pointerId); } catch { /* doigt déjà levé */ } }
    const a = avant.current ?? p;
    const x = c.getContext('2d')!;
    x.globalCompositeOperation = 'destination-out'; x.lineCap = 'round'; x.lineWidth = 46;
    x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(p.x + .1, p.y); x.stroke();
    // Une grille de 8 × 10 cases suffit pour savoir où on en est.
    const n = Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / 10) + 1;
    for (let k = 0; k <= n; k++) for (const [ox, oy] of [[0, 0], [-14, 0], [14, 0], [0, -14], [0, 14]]) {
      const i = Math.floor(((a.x + ((p.x - a.x) * k) / n + ox) / r.width) * 8), j = Math.floor(((a.y + ((p.y - a.y) * k) / n + oy) / r.height) * 10);
      if (i >= 0 && i < 8 && j >= 0 && j < 10) cases.current.add(j * 8 + i);
    }
    if (n > 1 || e.type === 'pointerdown') { poudre(e.clientX, e.clientY); son('gratte'); }
    avant.current = p;
    if (cases.current.size >= 36) { avant.current = null; navigator.vibrate?.([20, 40, 60]); onFini(); }
  };
  const lever = () => { avant.current = null; };
  return <canvas ref={toile} class={`couche ${fini ? 'finie' : ''}`} aria-hidden="true" onPointerDown={gratter} onPointerMove={gratter} onPointerUp={lever} onPointerCancel={lever} />;
}

export function Gratter({ vue }: { vue: Vue }) {
  const [tiree, setTiree] = useState<Carte | null>(null);
  const [fini, setFini] = useState(false);
  const [occupe, lancer] = useOccupe();
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const lots = [...vue.paquet.lots].filter((l) => l.nombre > 0).sort((a, b) => RARETES.indexOf(b.rarete) - RARETES.indexOf(a.rarete));
  const n = moi.aGratter;
  const prendre = () => lancer(async () => {
    const e = (await agir({ type: 'bon.gratter' }))?.find((x) => x.type === 'carte');
    if (e?.type === 'carte') { setFini(false); setTiree(e.carte); }
  });
  const zone = useRef<HTMLDivElement>(null);
  // Plus le bon est rare, plus la fête est grande.
  const decouvrir = () => {
    setFini(true); const rang = RARETES.indexOf(tiree!.rarete);
    son(rang > 1 ? 'fete' : 'achat'); if (zone.current) eclater(milieu(zone.current), 24 + rang * 14, undefined, 1.2 + rang * .15);
    if (rang > 1) pluie(rang * 45);
  };
  return (
    <main class="page">
      <Entete titre="La boîte à bons" retour="#/bons" />
      <p aria-live="polite">{tiree ? (fini ? `Gagné : ${tiree.titre} ! Il est rangé dans tes bons.` : 'Gratte avec ton doigt.') : n ? 'Un bon tiré au hasard dans la boîte. Qu’est-ce que ce sera ?' : `Tous les ${PAS} points, tu gagnes un bon au hasard.`}</p>
      <div class={`bon-zone ${tiree && fini ? `brille ${tiree.rarete}` : ''}`} ref={zone}>
        {tiree ? (
          <div class={`bon ${fini ? 'gagne' : ''}`} key={tiree.id}>
            <CarteVue carte={tiree} m={moi} />
            <AGratter fini={fini} onFini={decouvrir} />
          </div>
        ) : (
          <button type="button" class={`bon-neuf ${occupe ? 'secoue' : ''}`} disabled={occupe || !n} onClick={prendre}>
            <span class="bon-images"><img src={calecon} alt="" /><img src={balai} alt="" /></span>
            <b>Bon mystère</b>
            <small>{n ? 'Touche pour gratter' : prochainBon(vue)}</small>
          </button>
        )}
      </div>
      {tiree && !fini ? <button type="button" class="bouton clair" onClick={decouvrir}>Tout découvrir</button>
        : n > 0 ? <button type="button" class="bouton" disabled={occupe} onClick={prendre}>{tiree ? `Encore un (${n})` : n > 1 ? `Gratter un bon (${n})` : 'Gratter mon bon'}</button>
          : <a class="bouton clair" href="#/objectif">{prochainBon(vue)}</a>}
      {tiree && fini && <a class="lien" href="#/bons">Voir mes bons</a>}
      <section class="bloc">
        <div class="deux-bouts base"><h2>Dans la boîte</h2><small>{lots.reduce((s, l) => s + l.nombre, 0)} bons</small></div>
        {lots.map((l) => <div class="lot" key={l.id}><i class={l.rarete} /><span class="grandit">{l.titre}</span>{l.euros > vue.budgetRestant && <small>hors budget</small>}<b class="titre">{l.nombre}</b></div>)}
      </section>
      <a class="bloc rangee" href="#/boite"><Tuile n="crayon" fond="#FFC83D" /><span class="grandit"><b>Remplir la boîte</b><small>Choisissez ensemble ce qu’on peut gagner</small></span><Ic n="droite" t={20} /></a>
    </main>
  );
}
