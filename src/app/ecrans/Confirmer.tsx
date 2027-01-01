import { attentesDe, autreDe, dateDe, heureDe } from '../../partage/regles';
import type { Vue } from '../../partage/types';
import { Ic, Tuile } from '../dessin';
import { eclater } from '../effets';
import { agir } from '../magasin';
import { iconeDe, useOccupe } from '../outils';
import { son } from '../sons';

/** Les tâches cochées par l'autre, à valider ; et les miennes, qui attendent. */
export function AConfirmer({ vue, seulement }: { vue: Vue; /** Sans le rappel des miennes. */ seulement?: boolean }) {
  const [occupe, lancer] = useOccupe();
  const autre = autreDe(vue, vue.moi);
  if (!autre) return null;
  const siennes = attentesDe(vue, autre.id), miennes = attentesDe(vue, vue.moi);
  const repondre = (ids: string[], oui: boolean) => lancer(async () => { if (await agir({ type: 'geste.valider', ids, oui }) && oui) { son('achat'); eclater(undefined, 24 + ids.length * 6); } });
  const quand = (t: number) => `${dateDe(t) === dateDe(vue.maintenant) ? '' : 'Hier, '}${heureDe(t)}`;
  const icone = (id?: string) => { const t = vue.taches.find((x) => x.id === id); return t ? iconeDe(t) : 'etoile'; };
  return (
    <>
      {siennes.length > 0 && (
        <section class="bloc valider pile" aria-label="À valider">
          <h2>{autre.nom} a fait {siennes.length > 1 ? `${siennes.length} tâches` : 'une tâche'}</h2>
          {siennes.map((g) => (
            <div class="rangee a-confirmer" key={g.id}>
              <Tuile n={icone(g.tacheId)} fond="#fff" />
              <span class="grandit"><b>{g.nom}</b><small>{quand(g.quand)}, +{g.points} points</small></span>
              <button type="button" class="rond" aria-label={`Pas faite : ${g.nom}`} disabled={occupe} onClick={() => repondre([g.id], false)}><Ic n="croix" /></button>
              <button type="button" class="rond oui" aria-label={`Valider : ${g.nom}`} disabled={occupe} onClick={() => repondre([g.id], true)}><Ic n="ok" e={3.4} /></button>
            </div>
          ))}
          {siennes.length > 1 && <button type="button" class="bouton" disabled={occupe} onClick={() => repondre(siennes.map((g) => g.id), true)}><Ic n="ok" e={3} />Tout valider</button>}
        </section>
      )}
      {!seulement && miennes.length > 0 && (
        <section class="bloc rangee en-attente"><Tuile n="sablier" fond="#FFF0B8" /><span class="grandit"><b>+{miennes.reduce((s, g) => s + g.points, 0)} points en attente</b><small>{autre.nom} doit valider : {miennes.map((g) => g.nom).join(', ')}</small></span></section>
      )}
    </>
  );
}
