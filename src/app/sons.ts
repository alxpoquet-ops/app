/** De petits sons fabriqués sur place, sans fichier. On les coupe dans La maison, téléphone par téléphone. */
const CLE = 'calecon.sons';
let actifs = localStorage.getItem(CLE) !== 'non';
let ctx: AudioContext | null = null;
export const sonsActifs = () => actifs;
export function reglerSons(oui: boolean) { actifs = oui; localStorage.setItem(CLE, oui ? 'oui' : 'non'); if (oui) son('gain'); }

// [fréquence, départ en s, durée en s, fréquence d'arrivée]
type Note = [number, number, number, number?];
const AIRS = {
  pop: [[520, 0, .07, 980]],
  essai: [[660, 0, .08, 760], [990, .06, .12]],
  gain: [[660, 0, .1], [880, .08, .1], [1320, .16, .18]],
  serie: [[660, 0, .09], [880, .07, .09], [1175, .14, .1], [1568, .21, .1], [2093, .28, .26]],
  tampon: [[170, 0, .16, 60], [90, .01, .2, 50], [1047, .2, .3]],
  achat: [[523, 0, .1], [659, .08, .1], [784, .16, .1], [1047, .24, .3]],
  fete: [[523, 0, .14], [523, .15, .08], [659, .24, .12], [784, .37, .14], [1047, .52, .45], [784, .52, .45]],
  gratte: [[300, 0, .03, 420]],
  coucou: [[784, 0, .1, 880], [1175, .13, .2]],
} satisfies Record<string, Note[]>;

export function son(nom: keyof typeof AIRS) {
  if (!actifs || document.hidden) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const t0 = ctx.currentTime + .01;
    for (const [f, quand, duree, vers] of AIRS[nom] as Note[]) {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t0 + quand);
      if (vers) o.frequency.exponentialRampToValueAtTime(vers, t0 + quand + duree);
      v.gain.setValueAtTime(.0001, t0 + quand); v.gain.exponentialRampToValueAtTime(nom === 'gratte' ? .025 : .11, t0 + quand + .012); v.gain.exponentialRampToValueAtTime(.0001, t0 + quand + duree);
      o.connect(v).connect(ctx.destination); o.start(t0 + quand); o.stop(t0 + quand + duree + .02);
    }
  } catch { /* pas de son sur ce téléphone */ }
}
// Android n'autorise le son qu'après un premier appui.
addEventListener('pointerdown', () => { if (actifs) { try { ctx ??= new AudioContext(); void ctx.resume().catch(() => undefined); } catch { /* sans son */ } } }, { once: true, passive: true });
