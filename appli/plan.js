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
  return { actifs, duMois, prochains, periodes, proposer, somme };
})();
