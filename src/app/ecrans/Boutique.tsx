import { useEffect, useRef, useState } from 'preact/hooks';
import { COLLECTIONS, HABITS, habitDe, piecesDe, prixDuJour, RAYONS, vitrine, type Collection, type Habit } from '../../partage/garderobe';
import { dateDe, NOMS_RARETE } from '../../partage/regles';
import type { Membre, Tenue, Vue } from '../../partage/types';
import { Scene, Vignette } from '../Bonhommes';
import { montrerTenue } from '../direct';
import { Bulle, Ic } from '../dessin';
import { eclater, envoler, milieu, pluie } from '../effets';
import { agir, dire } from '../magasin';
import { son } from '../sons';
import { Bourse, Entete, Panneau, useOccupe } from '../outils';

const BOUTONS = [{ id: 'vitrine', nom: 'Vitrine' }, { id: 'collections', nom: 'Collections' }, ...RAYONS];

function Article({ h, vue, moi, choisi, toucher }: { h: Habit; vue: Vue; moi: Membre; choisi: boolean; toucher: () => void }) {
  const a = moi.habits.includes(h.id); const prix = prixDuJour(h, vue.id, dateDe(vue.maintenant));
  return (
    <button type="button" class={`article ${h.rarete} ${a ? 'aquis' : ''}`} aria-pressed={choisi} onClick={toucher}>
      <Vignette id={h.id} t="100%" />
      <b>{h.nom}</b>
      <small>{moi.tenue[h.place] === h.id ? 'Porté' : a ? 'À toi' : h.niveau ? `Niveau ${h.niveau}` : h.tresor ? 'Trésor' : <>{prix < h.prix && <s>{h.prix}</s>}{prix}<Bulle t={14} /></>}</small>
    </button>
  );
}

function CarteCollection({ c, moi }: { c: Collection; moi: Membre }) {
  const { pieces, tresor } = piecesDe(c.id); const n = pieces.filter((h) => moi.habits.includes(h.id)).length; const fini = moi.habits.includes(tresor!.id);
  return (
    <a class="collection" href={`#/boutique/${c.id}`} style={{ background: c.fond }}>
      <span class="grandit"><b class="titre">{c.nom}</b><small>{fini ? 'Complète !' : `${n} sur ${pieces.length}`}</small><span class="mini-barre"><i style={{ width: `${(n / pieces.length) * 100}%` }} /></span></span>
      <span class="eventail">{pieces.slice(0, 3).map((h) => <Vignette key={h.id} id={h.id} t={46} />)}</span>
      <span class={`tresor ${fini ? 'gagne' : ''}`}><Vignette id={tresor!.id} t={54} /></span>
    </a>
  );
}

/** La boutique et la garde-robe partagent la cabine : dans l'une on essaie et on achète, dans l'autre on s'habille d'un doigt. */
export function Boutique({ vue, rayon, robe = false }: { vue: Vue; rayon: string; robe?: boolean }) {
  const moi = vue.membres.find((m) => m.id === vue.moi)!;
  const autre = vue.membres.find((m) => m.id !== vue.moi);
  const [essai, setEssai] = useState<Tenue>({});
  const [choisi, setChoisi] = useState<string | null>(null);
  const [cadeau, setCadeau] = useState(false);
  const [saut, setSaut] = useState(0);
  const [occupe, lancer] = useOccupe();
  const collection = robe ? undefined : COLLECTIONS.find((c) => c.id === rayon);
  const mienne = HABITS.filter((x) => moi.habits.includes(x.id));
  const boutons = robe ? [{ id: '', nom: 'Tout' }, ...RAYONS.filter((r) => mienne.some((x) => r.places.includes(x.place)))] : BOUTONS;
  const actif = collection ? 'collections' : boutons.some((b) => b.id === rayon) ? rayon : boutons[0].id;
  const jour = dateDe(vue.maintenant);
  const h = habitDe(choisi);
  const puces = useRef<HTMLDivElement>(null);
  useEffect(() => { puces.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [actif]);
  useEffect(() => { setChoisi(null); }, [rayon, robe]);
  useEffect(() => { setEssai({}); }, [robe]);
  const scene = useRef<HTMLDivElement>(null);
  const briller = (n = 14) => { if (scene.current) eclater(milieu(scene.current), n, ['etoile', 'bulle'], .7, 105); };

  const cabine: Tenue = { ...moi.tenue, ...essai };
  for (const [p, id] of Object.entries(cabine)) if (!id) delete cabine[p as keyof Tenue];
  // Une robe couvre le bas : essayer un pantalon montre donc le pantalon.
  if (h?.place === 'bas' && habitDe(cabine.haut)?.piece.f === 'top_robe') delete cabine.haut;
  const montre = JSON.stringify(cabine);
  useEffect(() => { montrerTenue(cabine); }, [montre]);
  useEffect(() => () => montrerTenue(null), []);
  const enEssai = Object.entries(essai).some(([p, id]) => id !== moi.tenue[p as keyof Tenue]);

  const toucher = (x: Habit) => {
    if (robe && moi.habits.includes(x.id)) return void porter(x, moi.tenue[x.place] !== x.id);
    son('essai'); briller(); setSaut(saut + 1);
    setChoisi(x.id);
    setEssai({ ...essai, [x.place]: x.id });
  };
  const acheter = (x: Habit, pourAutre = false) => lancer(async () => {
    const evts = await agir({ type: 'habit.acheter', id: x.id, ...(pourAutre ? { cadeau: true } : {}) });
    if (!evts) return;
    setCadeau(false);
    if (pourAutre) { son('achat'); pluie(60); dire(`${autre!.nom} a reçu « ${x.nom} »`); return; }
    const { [x.place]: _, ...reste } = essai; setEssai(reste);
    navigator.vibrate?.([20, 40, 30]); setSaut(saut + 1); son('achat'); briller(34); envoler(document.querySelector('.caisse'), document.querySelector('.deux-coins a:last-child')); if (x.rarete === 'epique' || x.rarete === 'legendaire') pluie(80);
  });
  const porter = (x: Habit, oui: boolean) => lancer(async () => {
    if (!await agir({ type: 'habit.porter', place: x.place, id: oui ? x.id : null })) return;
    son(oui ? 'essai' : 'pop'); if (oui) { briller(); setSaut(saut + 1); }
    const { [x.place]: _, ...reste } = essai; setEssai(reste);
  });
  /** Une tenue entière d'un coup : au hasard dans la garde-robe, ou plus rien. */
  const changer = (tenue: Tenue) => lancer(async () => { if (await agir({ type: 'tenue.mettre', tenue })) { son('essai'); briller(24); setSaut(saut + 1); } });
  const surprise = () => {
    const t: Tenue = {};
    // Un personnage de temps en temps, sinon des vêtements : l'un cache les autres.
    const persos = mienne.some((x) => x.place === 'personnage') && (Math.random() < .25 || !mienne.some((x) => ['haut', 'bas', 'chaussures'].includes(x.place)));
    for (const p of new Set(mienne.filter((x) => (persos ? !['haut', 'bas', 'chaussures', 'visage', 'dos'].includes(x.place) : x.place !== 'personnage')).map((x) => x.place))) { const l = mienne.filter((x) => x.place === p); t[p] = l[Math.floor(Math.random() * l.length)].id; }
    return changer(t);
  };
  const toutEssayer = (c: Collection) => {
    son('achat'); briller(30);
    const { pieces, tresor } = piecesDe(c.id); const t: Tenue = {};
    for (const x of [...pieces, tresor!]) t[x.place] ??= x.id;
    setEssai({ ...Object.fromEntries(Object.keys(moi.tenue).map((p) => [p, undefined])), ...t }); setChoisi(null); setSaut(saut + 1);
  };

  const liste = collection ? [...piecesDe(collection.id).pieces, piecesDe(collection.id).tresor!]
    : !robe && actif === 'vitrine' ? vitrine(vue.id, jour) : robe ? mienne.filter((x) => !actif || RAYONS.find((r) => r.id === actif)!.places.includes(x.place))
      : RAYONS.find((r) => r.id === actif) ? HABITS.filter((x) => RAYONS.find((r) => r.id === actif)!.places.includes(x.place)).sort((a, b) => +!!(a.niveau || a.tresor) - +!!(b.niveau || b.tresor) || a.prix - b.prix) : [];
  const grille = (l: Habit[]) => <div class="articles">{l.map((x) => <Article key={x.id} h={x} vue={vue} moi={moi} choisi={x.id === choisi} toucher={() => toucher(x)} />)}</div>;
  const aVenir = HABITS.filter((x) => x.niveau && !moi.habits.includes(x.id)).sort((x, y) => x.niveau! - y.niveau!).slice(0, 3);
  const aMoi = !!h && moi.habits.includes(h.id); const porte = !!h && moi.tenue[h.place] === h.id;
  const prix = h ? prixDuJour(h, vue.id, jour) : 0; const manque = prix - moi.bulles;
  const verrou = h && !aMoi && (h.niveau ? `Offert au niveau ${h.niveau}` : h.tresor ? `Complète « ${COLLECTIONS.find((c) => c.id === h.collection)!.nom} »` : '');
  const offrable = h && autre && !h.niveau && !h.tresor && !autre.habits.includes(h.id);

  return (
    <div class="boutique">
      <div class={`cabine rayonne ${h?.rarete ?? ''}`} ref={scene} style={collection ? { background: collection.fond } : robe ? { background: '#FFD9E3' } : undefined}>
        <Scene acteurs={[{ cle: moi.id, look: moi.look, tenue: cabine, ry: .22 }]} decor="podium" nom={`${moi.nom} dans la cabine d’essayage`} humeur={{ n: saut, geste: 'tour' }} />
        <Entete titre={collection ? collection.nom : robe ? 'Garde-robe' : 'Boutique'} retour={collection ? '#/boutique/collections' : undefined}><Bourse n={moi.bulles} /></Entete>
        {enEssai && <button type="button" class="puce retirer" onClick={() => { setEssai({}); setChoisi(null); }}><Ic n="croix" t={16} />Fin de l’essayage</button>}
      </div>
      {!collection && <div class="haut-boutique">
        <div class="deux-coins"><a href="#/boutique" aria-current={robe ? undefined : 'page'}><Ic n="sac" />Boutique</a><a href="#/garde-robe" aria-current={robe ? 'page' : undefined}><Ic n="cintre" />Garde-robe{mienne.length > 0 && <b>{mienne.length}</b>}</a></div>
        {boutons.length > 1 && <div class="rayons" ref={puces}>{boutons.map((b) => <a key={b.id} class="puce" aria-current={b.id === actif ? 'true' : undefined} href={`#/${robe ? 'garde-robe' : 'boutique'}/${b.id}`}>{b.nom}</a>)}</div>}
      </div>}
      <main class="page collee">
        {robe && mienne.length > 0 && <div class="deux-boutons"><button type="button" class="bouton" disabled={occupe} onClick={surprise}><Ic n="etoile" />Tenue surprise</button><button type="button" class="bouton blanc" disabled={occupe || !Object.keys(moi.tenue).length} onClick={() => void changer({})}>Tout enlever</button></div>}
        {robe && mienne.length > 0 && <p class="aide">Touche un habit pour le mettre, touche encore pour l’enlever.</p>}
        {actif === 'vitrine' && <div class="deux-bouts base"><h2>Petits prix du jour</h2><small>Demain, ça change</small></div>}
        {collection && <button type="button" class="bouton clair" onClick={() => toutEssayer(collection)}>Essayer toute la collection</button>}
        {actif === 'collections' && !collection ? <div class="liste">{COLLECTIONS.map((c) => <CarteCollection key={c.id} c={c} moi={moi} />)}</div> : grille(liste)}
        {actif === 'vitrine' && <>
          {(['personnage', 'compagnon'] as const).map((p) => { const l = HABITS.filter((x) => x.place === p); return (
            <section class="file" key={p}>
              <a class="deux-bouts base" href={`#/boutique/${p}`}><h2>{p === 'personnage' ? 'Deviens un personnage' : 'Adopte un compagnon'}</h2><small>Voir les {l.length}</small></a>
              <div class="glisse">{l.filter((x) => !x.niveau && !x.tresor && !moi.habits.includes(x.id)).slice(0, 10).map((x) => <Article key={x.id} h={x} vue={vue} moi={moi} choisi={x.id === choisi} toucher={() => toucher(x)} />)}</div>
            </section>); })}
          <h2>Offerts en montant de niveau</h2>{grille(HABITS.filter((x) => x.niveau))}
          <h2>À compléter</h2><div class="liste">{[...COLLECTIONS].sort((a, b) => avancee(b, moi) - avancee(a, moi)).slice(0, 3).map((c) => <CarteCollection key={c.id} c={c} moi={moi} />)}</div>
        </>}
        {robe && !mienne.length && <section class="bloc jaune pile"><h2>Ta garde-robe est vide</h2><p>Fais des tâches, gagne des bulles et choisis ton premier habit.</p><a class="bouton" href="#/boutique"><Ic n="sac" />Voir la boutique</a></section>}
        {robe && !actif && aVenir.length > 0 && <><div class="deux-bouts base"><h2>Bientôt à toi</h2><small>En montant de niveau</small></div>{grille(aVenir)}</>}
        {collection && <p class="aide">Réunis tous les habits de la collection : le trésor est offert.</p>}
      </main>
      {h && (
        <div class={`caisse ${h.rarete}`}>
          <Vignette id={h.id} t={58} />
          <span class="grandit"><b>{h.nom}</b><small>{NOMS_RARETE[h.rarete]}</small></span>
          {offrable && <button type="button" class="rond gris" aria-label={`Offrir à ${autre!.nom}`} disabled={occupe} onClick={() => setCadeau(true)}><Ic n="cadeau" /></button>}
          {aMoi ? <button type="button" class={`bouton petit ${porte ? 'clair' : ''}`} disabled={occupe} onClick={() => porter(h, !porte)}>{porte ? 'Enlever' : 'Mettre'}</button>
            : verrou ? <span class="verrou">{verrou}</span>
              : <button type="button" class="bouton petit" disabled={occupe || manque > 0} onClick={() => acheter(h)}>{manque > 0 ? <>Encore {manque}<Bulle t={18} /></> : <>Acheter {prix}<Bulle t={18} /></>}</button>}
        </div>
      )}
      {cadeau && h && autre && (
        <Panneau titre={`Offrir à ${autre.nom} ?`} fermer={() => setCadeau(false)}>
          <div class="rangee"><Vignette id={h.id} t={96} /><p><b>{h.nom}</b><br />Le cadeau arrive tout de suite dans sa garde-robe.</p></div>
          <button type="button" class="bouton" disabled={occupe || manque > 0} onClick={() => acheter(h, true)}>{manque > 0 ? <>Encore {manque}<Bulle t={20} /></> : <>Offrir pour {prix}<Bulle t={20} /></>}</button>
        </Panneau>
      )}
    </div>
  );
}
const avancee = (c: Collection, m: Membre) => { const { pieces, tresor } = piecesDe(c.id); return m.habits.includes(tresor!.id) ? -1 : pieces.filter((h) => m.habits.includes(h.id)).length / pieces.length; };
