/* Les calculs du calendrier, sans rien d'affiché : testés dans tests/plan.test.js. */
globalThis.Plan = (() => {
  const DEPLACABLES = ['pret', 'assurance', 'energie', 'internet', 'telephone', 'loisirs'];
  const actifs = l => l.filter(c => c.statut === 'actif' || c.statut === 'nouveau');
  const jourDe = (c, simule) => (simule && c.souhait) || c.jour;
  const somme = l => l.reduce((t, x) => t + x, 0);
  const nbJours = (an, mois) => new Date(an, mois, 0).getDate(); // mois de 1 à 12

  /** Le contrat est-il prélevé ce mois-là ? Un paiement tous les 3 mois se compte depuis le dernier vu. */
  function tombe(c, an, mois) {
    if (c.periode === 1 || !c.dernier) return c.periode === 1;
    const [a, m] = c.dernier.split('-').map(Number);
    return (((an - a) * 12 + mois - m) % c.periode + c.periode) % c.periode === 0;
  }
  const montantDe = c => c.variable ? c.mensuel : c.montant;

  function duMois(contrats, an, mois, simule = false) {
    return actifs(contrats).filter(c => tombe(c, an, mois))
      .map(c => ({ c, jour: Math.min(jourDe(c, simule), nbJours(an, mois)), montant: montantDe(c) }))
      .sort((a, b) => a.jour - b.jour || b.montant - a.montant);
  }

  /** Les n prochains prélèvements à partir du jour donné (AAAA-MM-JJ), ce jour compris. */
  function prochains(contrats, jour, n) {
    let [an, mois, j] = jour.split('-').map(Number);
    const l = [];
    for (let i = 0; i < 14 && l.length < n; i++) {
      for (const p of duMois(contrats, an, mois)) if (i || p.jour >= j) l.push({ ...p, date: `${an}-${String(mois).padStart(2, '0')}-${String(p.jour).padStart(2, '0')}` });
      if (++mois > 12) { mois = 1; an++; }
    }
    return l.slice(0, n);
  }

  /** Découpe le mois d'une paie à la suivante. Une petite rentrée (moins de 20 %) s'ajoute à la période où elle tombe. */
  function periodes(contrats, paies, simule = false) {
    const total = somme(paies.map(p => p.montant));
    const grandes = paies.filter(p => p.montant >= total * .2 && p.montant > 0).sort((a, b) => a.jour - b.jour);
    if (!grandes.length) return [];
    const debuts = [...new Set(grandes.map(p => p.jour))];
    const ou = j => { let k = debuts.length - 1; debuts.forEach((d, i) => { if (j >= d) k = i; }); return j < debuts[0] ? debuts.length - 1 : k; };
    const l = debuts.map((d, i) => ({ debut: d, fin: (debuts[(i + 1) % debuts.length] + 29) % 31 + 1, recu: 0, noms: [], contrats: [], du: 0 }));
    for (const p of paies) { const x = l[ou(p.jour)]; x.recu += p.montant; x.noms.push(p.nom); }
    for (const c of actifs(contrats)) { const x = l[ou(jourDe(c, simule))]; x.contrats.push(c); x.du += c.mensuel; }
    return l.map(x => ({ ...x, reste: x.recu - x.du }));
  }

  /** Répartit ce qui peut bouger pour que chaque période garde à peu près le même reste. Renvoie { id: jour }. */
  function proposer(contrats, paies) {
    const p = periodes(contrats, paies);
    if (p.length < 2) return {};
    const reste = p.map(x => x.recu);
    const bouge = [];
    p.forEach((x, i) => x.contrats.forEach(c => DEPLACABLES.includes(c.categorie) && c.moyen !== 'carte' && c.mensuel >= 15 ? bouge.push([c, i]) : reste[i] -= c.mensuel));
    const r = {};
    for (const [c, i] of bouge.sort((a, b) => b[0].mensuel - a[0].mensuel)) {
      let k = i;
      reste.forEach((v, n) => { if (v > reste[k] + c.mensuel) k = n; }); // on ne déplace que si ça équilibre vraiment
      reste[k] -= c.mensuel;
      if (k !== i) { const j = p[k].debut + 2; r[c.id] = j > 28 ? (p[k].debut < 28 ? 28 : 2) : j; }
    }
    return r;
  }
  /** À partir du solde d'aujourd'hui, ce qui part et ce qui rentre sur les prochains jours.
   * On ne compte que ce qui tombe APRÈS aujourd'hui : ce qui était prévu aujourd'hui est déjà dans le solde.
   * Renvoie la courbe du solde prévu, le point le plus bas, et la prochaine rentrée. */
  function projection(contrats, paies, solde, jour, horizon = 30) {
    if (solde == null || !jour) return null;
    const [A, M, J] = jour.split('-').map(Number);
    const base = Date.UTC(A, M - 1, J);
    const ecart = d => { const [a, m, x] = d.split('-').map(Number); return Math.round((Date.UTC(a, m - 1, x) - base) / 86400000); };
    const ev = [];
    let an = A, mois = M;
    for (let i = 0; i < 4; i++) { // assez de mois pour couvrir l'horizon
      for (const p of duMois(contrats, an, mois)) {
        const d = `${an}-${String(mois).padStart(2, '0')}-${String(p.jour).padStart(2, '0')}`, o = ecart(d);
        if (o > 0 && o <= horizon) ev.push({ date: d, o, m: -p.montant, nom: p.c.nom, c: p.c, type: 'sortie' });
      }
      for (const p of paies) if (p.montant > 0) {
        const j = Math.min(p.jour, nbJours(an, mois)), d = `${an}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`, o = ecart(d);
        if (o > 0 && o <= horizon) ev.push({ date: d, o, m: p.montant, nom: p.nom, type: 'entree' });
      }
      if (++mois > 12) { mois = 1; an++; }
    }
    ev.sort((a, b) => a.o - b.o || a.m - b.m);
    const r2 = v => Math.round(v * 100) / 100;
    // « La prochaine paie » = la prochaine grosse rentrée (au moins 20 % du total), pas une petite aide ponctuelle.
    const totalRentrees = paies.reduce((t, p) => t + (p.montant > 0 ? p.montant : 0), 0);
    const grosse = m => m > 0 && m >= totalRentrees * 0.2;
    let cur = solde, sortant = 0, entrant = 0, prochaine = null;
    const bas = { o: 0, date: jour, montant: solde }, serie = [{ o: 0, solde }];
    for (const e of ev) {
      if (e.type === 'entree') { entrant += e.m; if (!prochaine && grosse(e.m)) prochaine = { date: e.date, montant: e.m, nom: e.nom, o: e.o }; }
      else sortant += -e.m;
      cur = r2(cur + e.m);
      serie.push({ o: e.o, solde: cur, ev: e });
      if (cur < bas.montant) { bas.o = e.o; bas.date = e.date; bas.montant = cur; }
    }
    if (serie[serie.length - 1].o < horizon) serie.push({ o: horizon, solde: cur });
    let avant = null;
    if (prochaine) { const s = ev.filter(e => e.type === 'sortie' && e.o < prochaine.o).reduce((t, e) => t - e.m, 0); avant = { sortant: r2(s), restera: r2(solde - s), date: prochaine.date }; }
    return { solde, horizon, sortant: r2(sortant), entrant: r2(entrant), fin: cur, bas, prochaine, avant, serie, events: ev };
  }

  return { actifs, duMois, prochains, periodes, proposer, projection, somme };
})();
