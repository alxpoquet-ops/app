(() => {
'use strict';
const CATS = {
  pret: 'Prêts et crédits', assurance: 'Assurances', energie: 'Énergie', internet: 'Internet et TV', telephone: 'Téléphone',
  loisirs: 'Streaming et applis', famille: 'École et famille', banque: 'Banque', impots: 'Impôts', autre: 'Autres',
};
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const PERIODES = { 1: 'chaque mois', 2: 'tous les 2 mois', 3: 'tous les 3 mois', 6: 'tous les 6 mois', 12: 'chaque an' };
const ici = document.getElementById('appli');
let E = null;            // l'état donné par le serveur
let vue = 'accueil';
const memo = { ouverts: new Set(), mois: null, simule: false, jour: null, relever: false };

/* ---- petits outils : tout passe par textContent, jamais par du HTML ---- */
function h(nom, props, ...enfants) {
  const [balise, ...classes] = nom.split('.');
  const el = document.createElement(balise || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...enfants.flat(3).filter(x => x != null && x !== false).map(x => x instanceof Node ? x : String(x)));
  return el;
}
function ico(id, classe = 'ico') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', classe); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + id); s.append(u);
  if (id === 'cochon') s.setAttribute('viewBox', '0 0 240 200');
  return s;
}
const eur = (v, sec = false) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: sec || Number.isInteger(+v.toFixed(2)) ? 0 : 2, maximumFractionDigits: sec ? 0 : 2 }).format(v);
const nb = v => new Intl.NumberFormat('fr-FR').format(v);
const dateFr = (d, an = false) => { const [a, m, j] = d.split('-').map(Number); return `${j === 1 ? '1er' : j} ${MOIS[m - 1]}${an ? ' ' + a : ''}`; };
const leJour = j => j === 1 ? 'le 1er' : `le ${j}`;
const pl = (n, mot, p = mot + 's') => `${n} ${n > 1 ? p : mot}`;
const k = c => 'k-' + (CATS[c] ? c : 'autre');
const actifs = () => Plan.actifs(E.contrats);
const quand = t => new Date(t * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

let finToast;
function toast(t) {
  document.querySelector('.toast')?.remove();
  const el = h('.toast', { role: 'status', popover: 'manual' }, t);
  document.body.append(el);
  el.showPopover?.();
  clearTimeout(finToast); finToast = setTimeout(() => el.remove(), 4200);
}

async function demander(op, corps = {}) {
  let r;
  try {
    const rep = await fetch('/wp-json/tirelire/v1/appli', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Tirelire': '1' }, body: JSON.stringify({ op, ...corps }) });
    r = await rep.json().catch(() => null);
    // L'hébergeur demande parfois au navigateur de prouver qu'il n'est pas un robot : cela se règle en rechargeant la page.
    if (!r && rep.headers.get('content-type')?.includes('text/html') && Date.now() - (sessionStorage.getItem('recharge') || 0) > 60000) { sessionStorage.setItem('recharge', Date.now()); location.reload(); return new Promise(() => {}); }
    if (rep.status === 401) { E = null; fermer(); pageConnexion(); throw new Error(''); }
  } catch (e) { throw e.message === '' ? e : new Error('Pas de réseau. Réessaie.'); }
  if (!r?.ok) throw new Error(r?.refus || 'Quelque chose n’a pas marché. Réessaie.');
  if (r.etat) E = r.etat;
  return r;
}
/** Lance une demande depuis un bouton : il se met en attente, puis l'écran se redessine. */
async function agir(bouton, op, corps, apres) {
  const texte = bouton?.textContent;
  if (bouton) { bouton.disabled = true; if (bouton.classList.contains('bouton')) bouton.textContent = 'Un instant…'; }
  try {
    const r = await demander(op, corps);
    if (apres) apres(r); else dessiner();
    return r;
  } catch (e) {
    if (bouton?.isConnected) { bouton.disabled = false; if (bouton.classList.contains('bouton')) bouton.textContent = texte; }
    if (e.message) { if (op.startsWith('banque') || op.startsWith('linky')) demander('etat').then(() => { if (!document.querySelector('dialog')) dessiner(); }, () => {}); toast(e.message); }
  }
}

/* ---- feuilles ---- */
function fermer() { document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); }); }
function feuille(titre, contenu, categorie) {
  fermer();
  const d = h('dialog', { 'aria-label': titre }, h('.feuille' + (categorie ? '.' + k(categorie) : ''), null,
    h('header', null, categorie && h('span.puce', null, ico(categorie)), h('h2', null, titre), h('button.rond', { 'aria-label': 'Fermer', onclick: () => fermer() }, ico('fermer'))), contenu));
  d.addEventListener('click', e => { if (e.target === d) fermer(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

/* ---- entrer ---- */
function pageSeule(...contenu) { document.body.className = 'seul'; ici.replaceChildren(h('main.message', null, ico('cochon', 'cochon'), contenu)); }
function formulaire(champs, bouton, envoyer) {
  const erreur = h('p.erreur', { hidden: true, role: 'alert' });
  const b = h('button.bouton', { type: 'submit' }, bouton);
  return h('form', { onsubmit: async e => {
    e.preventDefault(); erreur.hidden = true; b.disabled = true;
    try { await envoyer(Object.fromEntries(new FormData(e.target))); }
    catch (x) { if (x.message) { erreur.textContent = x.message; erreur.hidden = false; } }
    b.disabled = false;
  } }, champs, erreur, b);
}
function pageConnexion() {
  pageSeule(h('h1', null, 'Tirelire'), h('p', null, 'Les abonnements de la maison, au même endroit.'), formulaire([
    h('label', null, 'Prénom', h('input', { name: 'nom', id: 'nom', autocomplete: 'username', required: true, autocapitalize: 'words' })),
    h('label', null, 'Mot de passe', h('input', { name: 'mdp', id: 'mdp', type: 'password', autocomplete: 'current-password', required: true })),
  ], 'Entrer', async d => { await demander('connexion', d); await demarrer(); }), h('p.petit', null, 'Mot de passe perdu ? Demande une nouvelle invitation.'));
}
async function pageInvitation(code) {
  try {
    const { nom } = await demander('invitation', { code });
    pageSeule(h('h1', null, `Bienvenue ${nom}`), h('p', null, 'Choisis ton mot de passe. Il te servira aussi pour entrer depuis l’icône de l’écran d’accueil.'), formulaire([
      h('input', { hidden: true, name: 'nom', autocomplete: 'username', value: nom }),
      h('label', null, 'Mot de passe, 10 caractères au moins', h('input', { name: 'mdp', id: 'mdp', type: 'password', autocomplete: 'new-password', minlength: 10, maxlength: 72, required: true })),
    ], 'Entrer dans Tirelire', async d => { await demander('entrer', { code, mdp: d.mdp }); history.replaceState(null, '', './#accueil'); await demarrer(); }));
  } catch (e) { pageConnexion(); if (e.message) toast(e.message); }
}

/* ---- cadre ---- */
const VUES = { accueil: ['Accueil', accueil], calendrier: ['Calendrier', calendrier], conseils: ['Conseils', conseils], energie: ['Énergie', energie], reglages: ['Réglages', reglages] };
function aller(v) { if (location.hash !== '#' + v) location.hash = v; else dessiner(); }
function dessiner(haut = false) {
  if (!E) return;
  document.body.className = '';
  const y = scrollY;
  const aFaire = E.conseils.some(c => c.statut === 'a_faire');
  ici.replaceChildren(h('main.vue', null, VUES[vue][1]()), h('nav.nav', { 'aria-label': 'Navigation' }, h('div', null, ['accueil', 'calendrier', 'conseils', 'energie'].map(v =>
    h('button', { 'aria-current': vue === v && 'page', onclick: () => aller(v) }, h('span' + (v === 'conseils' && aFaire ? '.pastille' : ''), null, ico(v)), VUES[v][0])))));
  scrollTo(0, haut ? 0 : y);
}
const tete = (titre, ...sous) => h('header.tete', null, h('.large', null, h('.barre', null, h('h1', null, titre), h('button.rond', { 'aria-label': 'Réglages', onclick: () => aller('reglages') }, ico('reglages'))), sous));
const potentiel = () => Plan.somme(E.conseils.filter(c => c.statut === 'a_faire').map(c => c.gain));

/* ---- petite courbe du solde prévu : aire + trait en escalier, dessinée sans dépendance ---- */
function svgEl(nom, attrs) { const e = document.createElementNS('http://www.w3.org/2000/svg', nom); for (const [a, v] of Object.entries(attrs)) if (v != null) e.setAttribute(a, v); return e; }
function courbe(serie, bas, horizon) {
  const W = 320, H = 96, px = 5, py = 11;
  const ys = serie.map(p => p.solde), negatif = Math.min(...ys) < 0;
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (negatif) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi === lo) hi = lo + 1;
  const marge = (hi - lo) * 0.16; lo -= marge; hi += marge;
  const x1 = Math.max(horizon, 1);
  const X = o => px + o / x1 * (W - 2 * px), Y = v => H - py - (v - lo) / (hi - lo) * (H - 2 * py);
  let trace = `M ${X(serie[0].o)} ${Y(serie[0].solde)}`; // le solde tient jusqu'au prélèvement suivant, puis saute
  for (let i = 1; i < serie.length; i++) trace += ` L ${X(serie[i].o)} ${Y(serie[i - 1].solde)} L ${X(serie[i].o)} ${Y(serie[i].solde)}`;
  const aire = `${trace} L ${X(serie[serie.length - 1].o)} ${Y(lo)} L ${X(serie[0].o)} ${Y(lo)} Z`;
  const svg = svgEl('svg', { class: 'courbe', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' });
  svg.append(svgEl('path', { class: 'aire', d: aire }));
  if (negatif) svg.append(svgEl('line', { class: 'zero', x1: X(0), y1: Y(0), x2: X(x1), y2: Y(0), 'vector-effect': 'non-scaling-stroke' }));
  svg.append(svgEl('path', { class: 'trace', d: trace, 'vector-effect': 'non-scaling-stroke' }));
  svg.append(svgEl('circle', { class: 'pt fin', cx: X(serie[serie.length - 1].o), cy: Y(serie[serie.length - 1].solde), r: 3.6, 'vector-effect': 'non-scaling-stroke' }));
  svg.append(svgEl('circle', { class: 'pt' + (bas.montant < 0 ? ' mal' : ''), cx: X(bas.o), cy: Y(bas.montant), r: 4.2, 'vector-effect': 'non-scaling-stroke' }));
  return svg;
}

/* ---- accueil ---- */
function accueil() {
  const l = actifs(), total = Plan.somme(l.map(c => c.mensuel));
  const groupes = Object.keys(CATS).map(c => ({ c, l: l.filter(x => (CATS[x.categorie] ? x.categorie : 'autre') === c) })).filter(g => g.l.length)
    .map(g => ({ ...g, t: Plan.somme(g.l.map(x => x.mensuel)) })).sort((a, b) => b.t - a.t);
  const ouvrir = c => { memo.ouverts.has(c) ? memo.ouverts.delete(c) : memo.ouverts.add(c); dessiner(); };
  const gain = potentiel();
  const b = E.banque;
  const proj = b.solde != null ? Plan.projection(E.contrats, E.paies, b.solde, E.jour, 30) : null;
  const hero = b.solde != null
    ? h('.heros', null, ico('cochon', 'cochon'), h('p', null, 'Sur tes comptes aujourd’hui'),
        h('button.somme.num.soldebtn', { 'aria-label': `${eur(b.solde)} sur tes comptes, voir le détail`, onclick: () => detailSolde() }, eur(b.solde)),
        h('p', null, proj && proj.sortant > 0 ? `≈ ${eur(proj.sortant, true)} à venir d’ici ${proj.horizon} jours` : b.dernier ? `À jour, lu ${quand(b.dernier)}` : 'Comptes reliés'))
    : h('.heros', null, ico('cochon', 'cochon'), h('p', null, 'Chaque mois, la maison paie'), h('p.somme.num', null, eur(total, true)),
        h('p', null, l.length ? `${pl(l.length, 'prélèvement')}, soit ${eur(total * 12, true)} par an` : 'Relie ta banque pour voir tes abonnements.'));
  return [tete(`Bonjour ${E.moi.nom}`, hero), h('.large', null,
    groupes.length > 0 && h('.parts', { role: 'group', 'aria-label': 'Répartition par catégorie' }, groupes.map(g => h('button.' + k(g.c), { '--p': Math.max(1, g.t), title: `${CATS[g.c]} : ${eur(g.t)}`, 'aria-label': `${CATS[g.c]}, ${eur(g.t)} par mois`, onclick: () => ouvrir(g.c) }))),
    proj && sectionProjection(proj),
    !E.banque.liee && h('section', null, bandeauBanque()),
    h('.grille.deuxcol', null,
      h('section', null, h('.titre', null, h('div', null, h('h2', null, 'Par catégorie'), total > 0 && h('p.petit', null, `${eur(total, true)} par mois, ${eur(total * 12, true)} par an`)), h('button.lien', { onclick: () => modifier() }, 'Ajouter')),
        groupes.length ? h('.cats', null, groupes.map(g => h('.cat.' + k(g.c), { 'data-ouvert': memo.ouverts.has(g.c) },
          h('button', { 'aria-expanded': String(memo.ouverts.has(g.c)), onclick: () => ouvrir(g.c) }, h('span.puce', null, ico(g.c)), h('span.nom', null, h('b', null, CATS[g.c]), h('span.petit', null, pl(g.l.length, 'contrat'))), h('span.prix.num', null, eur(g.t)), ico('chevron', 'ico chev')),
          memo.ouverts.has(g.c) && h('.lignes', null, g.l.sort((a, b) => b.mensuel - a.mensuel).map(c => h('button.ligne', { onclick: () => fiche(c) }, h('span.nom', null, h('b', null, c.nom), h('span.petit', null, rythme(c))), h('span.prix.num', null, eur(c.mensuel)))))))) : h('.vide', null, h('p', null, 'Aucun abonnement pour l’instant.'))),
      h('div', null,
        gain > 0 && h('section', null, h('button.gain', { onclick: () => aller('conseils') }, ico('conseils'), h('span', null, h('b', null, `Jusqu’à ${eur(gain, true)} par mois à gagner`), pl(E.conseils.filter(c => c.statut === 'a_faire').length, 'conseil') + ' à regarder'), ico('chevron'))),
        E.alertes.length > 0 && h('section', null, h('h2', null, 'À surveiller'), E.alertes.map(a => h('button.alerte' + (a.ton === 'fort' ? '.fort' : ''), { onclick: () => versAlerte(a) }, ico('alerte'), h('span', null, a.texte)))),
        l.length > 0 && h('section', null, h('h2', null, 'Prochains prélèvements'), h('.feuillet', null, Plan.prochains(E.contrats, E.jour, 6).map(lignePrelevement))))))];
}
function sectionProjection(proj) {
  const neg = proj.bas.montant < 0, chef = E.moi.role === 'titulaire';
  const labelCourbe = `Solde prévu sur ${proj.horizon} jours : de ${eur(proj.solde)} aujourd’hui à ${eur(proj.fin)}. Au plus bas ${eur(proj.bas.montant)}${proj.bas.o ? ' le ' + dateFr(proj.bas.date) : ''}.`;
  return h('section.projection', null,
    h('.titre', null, h('h2', null, `Les ${proj.horizon} jours à venir`), chef && E.banque.liee && h('button.lien', { onclick: e => relever(e) }, 'Actualiser')),
    h('.grille.deuxcol', null,
      h('button.proj', { 'aria-label': labelCourbe + ' Voir le détail.', onclick: () => detailProjection(proj) },
        courbe(proj.serie, proj.bas, proj.horizon),
        h('.entre.petit', null, h('span', null, 'aujourd’hui'), h('span', null, proj.prochaine ? 'paie le ' + dateFr(proj.prochaine.date) : `dans ${proj.horizon} j`))),
      h('div', null,
        h('.stats', null,
          h('.stat', null, h('b.num', null, '− ' + eur(proj.sortant, true)), h('span.petit', null, `prélevés d’ici ${proj.horizon} j`)),
          proj.entrant > 0 && h('.stat', null, h('b.num', null, '+ ' + eur(proj.entrant, true)), h('span.petit', null, 'qui rentrent')),
          h('.stat' + (neg ? '.fort' : ''), null, h('b.num', null, eur(proj.bas.montant, true)), h('span.petit', null, proj.bas.o ? `au plus bas, le ${dateFr(proj.bas.date)}` : 'au plus bas'))),
        neg ? h('.alerte.fort', null, ico('alerte'), h('span', null, `Le solde passerait sous zéro vers le ${dateFr(proj.bas.date, true)} (${eur(proj.bas.montant)}). Regarde ce qui peut attendre.`))
          : proj.avant && h('p.petit.apres', null, `Avant la paie du ${dateFr(proj.avant.date)}, il resterait environ ${eur(proj.avant.restera, true)}.`))));
}
function detailProjection(proj) {
  let cur = proj.solde;
  const lignes = proj.events.map(e => { cur = Math.round((cur + e.m) * 100) / 100; return { e, solde: cur }; });
  feuille(`Les ${proj.horizon} jours à venir`, [
    h('div', null, h('p.gros.num', null, eur(proj.solde)), h('p.petit', null, `sur tes comptes aujourd’hui${E.banque.solde_le ? ', lu ' + quand(E.banque.solde_le) : ''}`)),
    h('p', null, proj.sortant > 0 ? `D’ici ${proj.horizon} jours, ≈ ${eur(proj.sortant)} de prélèvements${proj.entrant > 0 ? ` et ${eur(proj.entrant)} de rentrées` : ''}. Il resterait environ ${eur(proj.fin)}.` : 'Rien de prévu sur la période.'),
    proj.bas.montant < proj.solde && h('p.petit', null, `Au plus bas : ${eur(proj.bas.montant)}${proj.bas.o ? ` le ${dateFr(proj.bas.date, true)}` : ''}.`),
    lignes.length > 0 && h('.feuillet', null, lignes.map(({ e, solde }) => h('.ligne.' + (e.type === 'entree' ? 'entree' : k(e.c.categorie)), null,
      h('span.date', null, +e.date.split('-')[2], h('small', null, COURTS[+e.date.split('-')[1] - 1])),
      h('span.nom', null, h('b', null, e.nom), h('span.petit', null, `${e.type === 'entree' ? 'rentrée' : CATS[e.c.categorie]} · reste ${eur(solde, true)}`)),
      h('span.prix.num' + (e.m > 0 ? '.plus' : ''), null, (e.m > 0 ? '+ ' : '− ') + eur(Math.abs(e.m)))))),
  ], 'banque');
}
function detailSolde() {
  const b = E.banque, chef = E.moi.role === 'titulaire';
  feuille('Sur tes comptes', [
    h('div', null, h('p.gros.num', null, eur(b.solde)), b.solde_le && h('p.petit', null, `Lu ${quand(b.solde_le)}.`)),
    b.soldes && b.soldes.length > 0 && h('.feuillet', null, b.soldes.map(c => h('.ligne.k-banque', null, h('span.puce', null, ico('banque')), h('span.nom', null, h('b', null, c.nom), c.fin && h('span.petit', null, '···' + c.fin)), h('span.prix.num', null, eur(c.m))))),
    h('p.petit', null, 'Ce solde vient de ta banque, en lecture seule. Il date de la dernière lecture : une banque ne se lit pas seconde par seconde.'),
    chef && h('.boutons', null, h('button.bouton', { onclick: relever }, 'Lire maintenant')),
  ], 'banque');
}
const rythme = c => (c.moyen === 'carte' ? 'par carte, ' : '') + (c.periode > 1 ? `${eur(c.montant)} ${PERIODES[c.periode]}` : `${leJour(c.jour)} du mois${c.variable ? ', en moyenne' : ''}`);
function lignePrelevement(p) {
  const [, m, j] = p.date.split('-').map(Number);
  return h('button.ligne.' + k(p.c.categorie), { onclick: () => fiche(p.c) }, h('span.date', null, j, h('small', null, COURTS[m - 1])), h('span.nom', null, h('b', null, p.c.nom), h('span.petit', null, CATS[p.c.categorie])), h('span.prix.num', null, (p.c.variable ? 'env. ' : '') + eur(p.montant)));
}
function versAlerte(a) {
  if (a.contrat) return fiche(E.contrats.find(c => c.id === a.contrat));
  if (a.vers === 'nouveaux') return fiche(E.contrats.find(c => c.statut === 'nouveau'));
  aller(a.vers);
}
const bandeauBanque = () => h('button.gain', { onclick: () => aller('reglages') }, ico('banque'), h('span', null, h('b', null, E.banque.expiree ? 'Renouvelle l’accord de ta banque' : 'Relie ta banque'), E.contrats.length ? 'Les montants viennent encore de tes anciens relevés.' : 'En lecture seule, chez ta banque.'), ico('chevron'));

/* ---- fiche d'un contrat ---- */
function fiche(c) {
  if (!c) return;
  const gros = Math.max(...(c.histo || []).map(x => x[1]), 1);
  const statut = (s, t) => e => agir(e.target, 'contrat', { id: c.id, statut: s }, () => { fermer(); dessiner(); toast(t); });
  feuille(c.nom, [
    h('div', null, h('p.gros.num', null, eur(c.mensuel)), h('p.petit', null, `par mois${c.variable ? ' en moyenne' : ''}, soit ${eur(c.mensuel * 12, true)} par an. Prélevé ${c.periode > 1 ? PERIODES[c.periode] + ' (' + eur(c.montant) + ')' : leJour(c.jour) + ' du mois'}.`)),
    c.statut === 'nouveau' && h('.pile', null, h('p', null, 'Je viens de repérer ce paiement régulier. C’est bien un abonnement ?'), h('.boutons', null, h('button.bouton', { onclick: statut('actif', 'C’est noté') }, 'Oui, le garder'), h('button.bouton.doux', { onclick: statut('ignore', 'Je ne le compte plus') }, 'Non, l’ignorer'))),
    c.absent && h('.pile', null, h('p', null, 'Je ne vois pas ce paiement sur les comptes reliés.'), h('.boutons', null, h('button.bouton.doux', { onclick: statut('actif', 'C’est noté') }, 'Il est toujours actif'), h('button.bouton.doux', { onclick: statut('arrete', 'Rangé dans les arrêtés') }, 'Il est arrêté'))),
    c.change && h('.alerte' + (c.change.apres > c.change.avant ? '.fort' : ''), null, ico('alerte'), h('span', null, `${eur(c.change.avant)} avant, ${eur(c.change.apres)} depuis le ${dateFr(c.change.date, true)}.`)),
    c.histo?.length > 2 && h('div', null, h('.histo', { role: 'img', 'aria-label': 'Derniers paiements : ' + c.histo.map(x => `${dateFr(x[0])} ${eur(x[1])}`).join(', ') }, c.histo.map(x => h('div', { '--h': x[1] / gros * 100, title: `${dateFr(x[0], true)} : ${eur(x[1])}` }))), h('.entre.petit', null, h('span', null, dateFr(c.histo[0][0], true)), h('span', null, dateFr(c.histo.at(-1)[0], true)))),
    c.engagement && h('p', null, 'Fin d’engagement ou de promo : ', h('b', null, dateFr(c.engagement, true)), '.'),
    c.note && h('p', null, c.note),
    h('.boutons', null, h('button.bouton', { onclick: () => modifier(c) }, 'Modifier'), !['pret', 'impots', 'famille'].includes(c.categorie) && h('button.bouton.doux', { onclick: () => lettre(c) }, 'Préparer la résiliation'),
      ['actif'].includes(c.statut) && !c.absent && h('button.bouton.doux', { onclick: statut('arrete', 'Rangé dans les arrêtés') }, 'Il est arrêté'), ['arrete', 'ignore'].includes(c.statut) && h('button.bouton.doux', { onclick: statut('actif', 'De retour dans la liste') }, 'Le remettre')),
  ], c.categorie);
}
const options = (l, v) => Object.entries(l).map(([a, b]) => { const o = h('option', { value: a }, b); o.selected = a === String(v); return o; });
function modifier(c) {
  const banque = c?.source === 'banque';
  feuille(c ? 'Modifier' : 'Ajouter un abonnement', formulaire([
    h('label', null, 'Nom', h('input', { name: 'nom', id: 'c-nom', required: true, maxlength: 60, value: c?.nom || '' })),
    h('label', null, 'Catégorie', h('select', { name: 'categorie', id: 'c-cat' }, options(CATS, c?.categorie || 'loisirs'))),
    banque ? h('p.petit', null, 'Le montant et le jour viennent de ta banque.') : h('.deux', null,
      h('label', null, 'Montant prélevé', h('input', { name: 'montant', id: 'c-mt', inputmode: 'decimal', required: true, pattern: '[0-9]+([.,][0-9]{1,2})?', value: c ? String(c.montant).replace('.', ',') : '' })),
      h('label', null, 'Rythme', h('select', { name: 'periode', id: 'c-per' }, options(PERIODES, c?.periode || 1))),
      h('label', null, 'Jour du mois', h('input', { name: 'jour', id: 'c-jour', type: 'number', min: 1, max: 31, required: true, value: c?.jour || 5 }))),
    h('label', null, 'Fin d’engagement ou de promo', h('input', { name: 'engagement', id: 'c-eng', type: 'date', value: c?.engagement || '' })),
    h('label', null, 'Note', h('textarea', { name: 'note', id: 'c-note', maxlength: 400 }, c?.note || '')),
  ], 'Enregistrer', async d => { if (d.montant) d.montant = parseFloat(d.montant.replace(',', '.')); await demander('contrat', { id: c?.id || '', ...d }); fermer(); dessiner(); toast('C’est enregistré'); }));
}
function lettre(c) {
  const t = c.categorie, fin = '\n\nJe vous remercie de me confirmer par écrit la date de fin du contrat.\n\nCordialement,\n[Prénom et nom]';
  const debut = `[Prénom et nom]\n[Adresse]\n\nObjet : résiliation du contrat ${c.nom} n° [numéro de contrat]\n\nMadame, Monsieur,\n\n`;
  const corps = t === 'assurance' ? 'Mon contrat a plus d’un an. Conformément à l’article L.113-15-2 du Code des assurances, je vous demande de le résilier. La résiliation prend effet un mois après la réception de cette demande. Je vous prie de me rembourser la part de cotisation déjà payée pour la période suivante.'
    : t === 'internet' || t === 'telephone' ? 'Conformément à l’article L.224-39 du Code de la consommation, je vous demande de résilier ce contrat. La résiliation prend effet dix jours après la réception de cette demande. Je vous prie de m’indiquer comment rendre le matériel, s’il y en a.'
    : 'Je vous demande de résilier ce contrat dès que possible, et d’arrêter les prélèvements à la date de fin.';
  const astuce = { assurance: 'Pour l’auto, et l’habitation si tu es locataire, le nouvel assureur s’occupe de résilier l’ancien. N’envoie rien toi-même : tu ne dois pas rester sans assurance. Pour une mutuelle, demande aussi au nouvel organisme de s’en charger.', telephone: 'Pour garder ton numéro, n’envoie pas cette lettre : appelle le 3179 pour avoir ton code RIO et donne-le au nouvel opérateur. L’ancien contrat s’arrête tout seul.', internet: 'Commande d’abord la nouvelle box, et résilie quand elle marche. Rends l’ancienne box avec une preuve de dépôt.', energie: 'Ne résilie pas toi-même : le nouveau fournisseur s’en occupe, sans coupure.' }[t];
  const zone = h('textarea.lettre', { id: 'lettre', 'aria-label': 'Lettre de résiliation' }, debut + corps + fin);
  feuille('Résilier ' + c.nom, [astuce && h('.alerte.fort', null, ico('conseils'), h('span', null, astuce)), t !== 'energie' && [zone, h('p.petit', null, 'Complète les crochets. Garde une preuve d’envoi : lettre recommandée ou espace client.'), h('.boutons', null, h('button.bouton', { onclick: () => copier(zone.value) }, 'Copier la lettre'))]], t);
}
async function copier(t) { try { if (window.TirelireAndroid) { TirelireAndroid.copier(t); return toast('Copié'); } await navigator.clipboard.writeText(t); toast('Copié'); } catch { toast('Copie impossible ici. Sélectionne le texte.'); } }

/* ---- calendrier ---- */
function calendrier() {
  const [a0, m0] = E.jour.split('-').map(Number);
  const [an, mois] = memo.mois || [a0, m0];
  const l = Plan.duMois(E.contrats, an, mois, memo.simule);
  const parJour = Array.from({ length: 31 }, (_, i) => l.filter(p => p.jour === i + 1));
  const haut = Math.max(...parJour.map(x => Plan.somme(x.map(p => p.montant))), 1);
  const bouger = d => { const t = an * 12 + mois - 1 + d; memo.mois = [Math.floor(t / 12), t % 12 + 1]; memo.jour = null; dessiner(); };
  const info = memo.jour ? parJour[memo.jour - 1] : null;
  const changes = actifs().filter(c => c.souhait && c.souhait !== c.jour);
  const vus = memo.jour ? info : l;
  const total = Plan.somme(l.map(p => p.montant));
  const sauver = (jours, texte) => e => agir(e.target, 'souhaits', { jours }, () => { dessiner(); toast(texte); });
  const proposition = Plan.proposer(E.contrats, E.paies);
  const restes = s => Plan.periodes(E.contrats.map(c => ({ ...c, souhait: proposition[c.id] })), E.paies, s).map(p => eur(p.reste, true)).join(' et ');
  return [tete('Calendrier', h('.mois', null, h('button.rond', { 'aria-label': 'Mois précédent', onclick: () => bouger(-1) }, h('span', null, '‹')), h('div', null, h('h2', null, `${MOIS[mois - 1]} ${an}`), h('p.petit', null, `${eur(total)} en ${pl(l.length, 'prélèvement')}`)), h('button.rond', { 'aria-label': 'Mois suivant', onclick: () => bouger(1) }, h('span', null, '›'))), h('p.info')),
    h('.large.grille.deuxcol', null,
      h('section', null, h('h2', null, 'Ce qui part, jour par jour'),
        h('.jours', null, parJour.map((x, i) => h('button', { 'aria-pressed': String(memo.jour === i + 1), 'aria-label': `${leJour(i + 1)} : ${x.length ? eur(Plan.somme(x.map(p => p.montant))) : 'rien'}`, title: x.length ? `${leJour(i + 1)} : ${x.map(p => p.c.nom + ' ' + eur(p.montant)).join(', ')}` : null, onclick: () => { memo.jour = memo.jour === i + 1 ? null : i + 1; dessiner(); } }, x.map(p => h('i.' + k(p.c.categorie), { '--h': p.montant / haut * 94 }))))),
        h('.reperes', { 'aria-hidden': 'true' }, parJour.map((_, i) => h('span', null, [1, 5, 10, 15, 20, 25, 30].includes(i + 1) ? i + 1 : ''))),
        h('.titre', null, h('h3', null, memo.jour ? `${leJour(memo.jour)} ${MOIS[mois - 1]}`.replace(/^l/, 'L') : 'Tout le mois'), memo.jour && h('button.lien', { onclick: () => { memo.jour = null; dessiner(); } }, 'Voir tout')),
        vus.length ? h('.feuillet', null, vus.map(p => lignePrelevement({ ...p, date: `${an}-${mois}-${p.jour}` }))) : h('p', null, 'Rien ce jour-là.')),
      h('div', null, h('section', null, h('.titre', null, h('h2', null, 'Entre deux paies'), h('button.lien', { onclick: reglerPaies }, E.paies.length ? 'Modifier' : 'Ajouter')),
        !E.paies.length ? h('.vide', null, h('p', null, 'Indique quand l’argent arrive. Je te dirai si les prélèvements sont bien répartis.'), h('button.bouton', { onclick: reglerPaies }, 'Ajouter les rentrées'))
          : [h('.feuillet', null, Plan.periodes(E.contrats, E.paies, memo.simule).map(p => h('.periode', null, h('.entre', null, h('b', null, `Du ${p.debut === 1 ? '1er' : p.debut} au ${p.fin === 1 ? '1er' : p.fin}`), h('b.num', null, p.reste >= 0 ? `reste ${eur(p.reste, true)}` : `manque ${eur(-p.reste, true)}`)), h('.jauge', { role: 'img', 'aria-label': `${Math.round(p.du / Math.max(p.recu, 1) * 100)} % de la rentrée part en prélèvements` }, h('i', { '--h': Math.min(100, p.du / Math.max(p.recu, 1) * 100) })), h('p.petit', null, `${eur(p.recu, true)} reçus (${p.noms.join(', ')}), ${eur(p.du, true)} prélevés`)))),
            changes.length > 0 && h('label.case', null, h('input', { type: 'checkbox', id: 'simuler', checked: memo.simule, onchange: e => { memo.simule = e.target.checked; dessiner(); } }), 'Voir avec les nouvelles dates'),
            changes.length > 0 ? h('.pile', null, h('h3', null, 'À demander'), h('.feuillet', null, changes.map(c => h('button.ligne.' + k(c.categorie), { onclick: () => fiche(c) }, h('span.puce', null, ico(c.categorie)), h('span.nom', null, h('b', null, c.nom), h('span.petit', null, `${leJour(c.jour)}, à passer ${c.souhait === 1 ? 'au 1er' : 'au ' + c.souhait}`))))), h('p.petit', null, 'La demande se fait dans l’espace client ou par téléphone. Chaque organisme est libre d’accepter ou non.'), h('.boutons', null, h('button.bouton.doux', { onclick: e => { memo.simule = false; sauver(Object.fromEntries(changes.map(c => [c.id, null])), 'Dates d’origine')(e); } }, 'Annuler ces dates')))
              : Object.keys(proposition).length ? h('.vide', null, h('p', null, `En déplaçant ${pl(Object.keys(proposition).length, 'prélèvement')}, il resterait ${restes(true)} au lieu de ${restes(false)}.`), h('button.bouton', { onclick: e => { memo.simule = true; sauver(proposition, 'Voilà une meilleure répartition')(e); } }, 'Voir la proposition'))
              : h('p.info', null, 'Les prélèvements qui peuvent bouger sont déjà bien répartis.')])))];
}
function reglerPaies() {
  const l = [...E.paies, {}, {}].slice(0, 6);
  feuille('Les rentrées du mois', [h('p', null, 'Ce qui arrive sur le compte où partent les prélèvements.'), formulaire(l.map((p, i) => h('.deux', null, h('label', null, 'Nom', h('input', { name: 'n' + i, id: 'p-n' + i, value: p.nom || '', maxlength: 40 })), h('label', null, 'Jour', h('input', { name: 'j' + i, id: 'p-j' + i, type: 'number', min: 1, max: 31, value: p.jour || '' })), h('label', null, 'Montant', h('input', { name: 'm' + i, id: 'p-m' + i, inputmode: 'decimal', value: p.montant || '' })))),
    'Enregistrer', async d => { await demander('paies', { paies: l.map((_, i) => ({ nom: d['n' + i], jour: +d['j' + i] || 1, montant: parseFloat(String(d['m' + i]).replace(',', '.')) || 0 })) }); fermer(); dessiner(); })]);
}

/* ---- conseils ---- */
function conseils() {
  const f = E.conseils.filter(c => c.statut === 'a_faire').sort((a, b) => b.gain - a.gain), finis = E.conseils.filter(c => c.statut !== 'a_faire');
  const q = E.questions.filter(x => !x.reponse), dites = E.questions.filter(x => x.reponse);
  const gagne = Plan.somme(finis.filter(c => c.statut === 'fait').map(c => c.gain));
  return [tete('Conseils', h('.heros', null, ico('cochon', 'cochon'), h('p', null, 'Tu peux gagner jusqu’à'), h('p.somme.num', null, eur(potentiel(), true)), h('p', null, `par mois, soit ${eur(potentiel() * 12, true)} par an`))),
    h('.large', null,
      q.length > 0 && h('section', null, h('h2', null, 'Une question pour toi'), question(q[0]), q.length > 1 && h('p.petit', null, `Encore ${pl(q.length - 1, 'question')} après celle-ci. Plus tu réponds, plus les conseils sont précis.`)),
      h('section', null, h('h2', null, f.length ? 'À faire, du plus rentable au moins rentable' : 'Rien à faire pour l’instant'), f.length ? h('.conseils', null, f.map(carteConseil)) : h('p', null, 'Claude repasse chaque semaine comparer les prix.'), E.conseils_le && h('p.petit', null, `Prix comparés par Claude le ${dateFr(E.conseils_le, true)}. Vérifie toujours le prix sur le site de l’offre avant de signer.`)),
      finis.length > 0 && h('section', null, h('details', null, h('summary', null, gagne > 0 ? `Déjà réglé : ${eur(gagne)} par mois gagnés` : 'Déjà regardé'), h('.feuillet', null, finis.map(c => h('.ligne', null, h('span.nom', null, h('b', null, c.titre), h('span.petit', null, c.statut === 'fait' ? 'Fait' : 'Pas pour nous')), h('button.lien', { onclick: e => agir(e.target, 'conseil', { id: c.id, statut: 'a_faire' }) }, 'Remettre')))))),
      dites.length > 0 && h('section', null, h('details', null, h('summary', null, 'Tes réponses'), h('.feuillet', null, dites.map(x => h('.ligne', null, h('span.nom', null, h('span.petit', null, x.texte), h('b', null, x.reponse)), h('button.lien', { onclick: e => agir(e.target, 'repondre', { id: x.id, reponse: '' }) }, 'Changer')))))))];
}
function question(q) {
  const champ = h('input', { id: 'reponse', placeholder: 'Autre réponse', maxlength: 500, 'aria-label': 'Autre réponse' });
  const envoyer = (b, reponse) => reponse.trim() && agir(b, 'repondre', { id: q.id, reponse }, () => { dessiner(); toast('Merci, Claude en tiendra compte'); });
  return h('.question', null, h('h3', null, q.texte), q.pourquoi && h('p.petit', null, q.pourquoi), h('.puces', null, q.choix.map(c => h('button', { onclick: e => envoyer(e.target, c) }, c))), h('form', { onsubmit: e => { e.preventDefault(); envoyer(e.target.querySelector('button'), champ.value); } }, champ, h('button.bouton', { type: 'submit' }, 'Répondre')));
}
const carteConseil = c => h('article.conseil.' + k(c.categorie), null,
  h('header', null, h('span.puce', null, ico(c.categorie)), h('h3', null, c.titre), c.gain > 0 && h('span.badge.num', null, eur(c.gain, true), h('small', null, 'par mois'))),
  c.avant && c.apres && h('.avap', null, h('div', null, h('small', null, 'Aujourd’hui'), c.avant), h('div', null, h('small', null, 'À la place'), c.apres)),
  h('p', null, c.texte),
  c.etapes.length > 0 && h('details', null, h('summary', null, 'Comment faire'), h('ol', null, c.etapes.map(x => h('li', null, x)))),
  c.attention && h('.alerte.fort', null, ico('alerte'), h('span', null, c.attention)),
  c.url && h('p.petit', null, 'Source : ', h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.source || 'voir l’offre'), `, vue le ${dateFr(c.vu, true)}`),
  h('.boutons', null, h('button.bouton', { onclick: e => agir(e.target, 'conseil', { id: c.id, statut: 'fait' }, () => { dessiner(); toast('Bravo !'); }) }, 'C’est fait'), h('button.bouton.doux', { onclick: e => agir(e.target, 'conseil', { id: c.id, statut: 'non' }) }, 'Pas pour nous')));

/* ---- énergie ---- */
function energie() {
  const e = E.elec, c = actifs().filter(x => x.categorie === 'energie');
  const haut = Math.max(...e.mois.map(m => m[1]), 1), cher = Math.max(...e.comparaison.map(o => o.an), 1);
  const mieux = e.conseil_kva && e.kva && e.conseil_kva < e.kva;
  return [tete('Énergie', h('.heros', null, h('p', null, 'L’électricité coûte en moyenne'), h('p.somme.num', null, c.length ? eur(Plan.somme(c.map(x => x.mensuel)), true) : '–'), h('p', null, c.length ? `par mois (${c.map(x => x.nom).join(' et ')})` : 'Ton fournisseur apparaîtra ici.'))),
    h('.large.grille.deuxcol.k-energie', null,
      h('div', null,
        e.erreur && h('section', null, h('.alerte.fort', null, ico('alerte'), h('span', null, e.erreur))),
        e.mois.length > 0 && h('section', null, h('h2', null, 'Consommation par mois'), h('.histo.haut', { role: 'img', 'aria-label': e.mois.map(m => `${MOIS[+m[0].slice(5) - 1]} : ${m[1]} kilowattheures`).join(', ') }, e.mois.slice(-13).map(m => h('div', { '--h': m[1] / haut * 100, title: `${MOIS[+m[0].slice(5) - 1]} ${m[0].slice(0, 4)} : ${nb(m[1])} kWh` }))), h('.axe', { 'aria-hidden': 'true' }, e.mois.slice(-13).map(m => h('span', null, MOIS[+m[0].slice(5) - 1][0].toUpperCase()))), h('p.petit', null, `${nb(Math.round(Plan.somme(e.mois.map(m => m[1]))))} kWh sur ${pl(e.jours, 'jour')}, relevés par Enedis.`)),
        h('section', null, h('h2', null, 'La puissance du compteur'), e.max ? h('.vide', null, h('p', null, 'Votre plus gros pic : ', h('b', null, `${nb(e.max)} kVA`), e.max_le ? ` le ${dateFr(e.max_le, true)}` : '', e.kva ? [', pour un abonnement de ', h('b', null, `${e.kva} kVA`), '.'] : '.'),
          e.kva ? h('p', null, mieux ? `Un abonnement de ${e.conseil_kva} kVA devrait suffire, avec 10 % de marge.` : e.conseil_kva > e.kva ? 'Vous êtes tout près de la limite : garde cette puissance, ou prends celle du dessus si ça disjoncte.' : 'La puissance est bien choisie.') : h('p', null, 'Indique la puissance de ton abonnement pour savoir si elle est bien choisie.'), mieux && !e.hiver && h('p.petit', null, 'Attends d’avoir des mesures d’hiver avant de baisser.'), h('button.bouton.doux', { onclick: saisieElec }, 'Modifier'))
          : h('.vide', null, h('p', null, 'Relie ton compteur, ou recopie les chiffres de ton espace Enedis : je te dirai si ta puissance en kVA est trop forte.'), h('button.bouton.doux', { onclick: saisieElec }, 'Saisir à la main'))),
        e.comparaison.length > 0 && h('section', null, h('h2', null, `Ce que coûteraient ${nb(e.kwh_an)} kWh par an`), h('.feuillet', null, e.comparaison.map(o => h('.offre', null, h('.entre', null, h('b', null, `${o.fournisseur}, ${o.nom}`), h('b.num', null, eur(o.an, true))), h('.rail', { '--h': o.an / cher * 100 }), h('p.petit', null, `${o.type}. ${String(o.kwh).replace('.', ',')} € le kWh, vu le ${dateFr(o.vu)}. `, o.url && h('a', { href: o.url, target: '_blank', rel: 'noopener noreferrer' }, 'Source'))))), h('p.petit', null, 'Abonnement compris, option Base, taxes comprises.'))),
      h('section', null, h('.titre', null, h('h2', null, 'Compteur Linky'), e.lie && h('button.lien', { onclick: x => agir(x.target, 'linky_relever', {}, () => { dessiner(); toast('Compteur à jour'); }) }, 'Actualiser')),
        e.lie ? h('.vide', null, h('p', null, h('b', null, `PDL ${e.pdl}`), e.dernier ? `, lu le ${quand(e.dernier)}` : ''), h('p.petit', null, 'Je relis le compteur chaque matin.'), h('.boutons', null, h('button.bouton.doux', { onclick: () => relierLinky() }, 'Changer le code'), h('button.bouton.danger', { onclick: x => confirm('Oublier le compteur et ses mesures ?') && agir(x.target, 'linky_couper') }, 'Oublier le compteur')))
          : h('.vide', null, h('p', null, 'Avec ton PDL et ton accord chez Enedis, je vois ta consommation et ton plus gros pic.'), h('button.bouton', { onclick: () => relierLinky() }, 'Relier mon compteur'))))];
}
function relierLinky() {
  feuille('Relier mon compteur', formulaire([
    h('ol', null, h('li', null, 'Sur ton compte Enedis, active «\u00a0Enregistrement\u00a0» et «\u00a0Collecte\u00a0» de la consommation. ', h('a', { href: 'https://mon-compte-particulier.enedis.fr/enregistrement-collecte-donnees', target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir Enedis')), h('li', null, 'Donne ton accord sur Conso API, un service gratuit et indépendant. Un long code s’affiche à la fin. ', h('a', { href: 'https://conso.boris.sh/', target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir Conso API')), h('li', null, 'Colle ce code ici.')),
    h('label', null, 'PDL, 14 chiffres (sur la facture)', h('input', { name: 'pdl', id: 'pdl', inputmode: 'numeric', maxlength: 14, pattern: '[0-9]{14}', value: E.elec.pdl || '' })),
    h('label', null, 'Code Conso API', h('textarea', { name: 'jeton', id: 'jeton', autocomplete: 'off', spellcheck: 'false' })),
    h('label', null, 'Puissance de l’abonnement', choixKva()),
  ], 'Relier', async d => { if (!d.pdl) delete d.pdl; if (!d.jeton) delete d.jeton; await demander('linky', d); fermer(); dessiner(); toast(d.jeton ? 'Compteur relié' : 'PDL enregistré'); }));
}
const choixKva = () => h('select', { name: 'kva', id: 'kva' }, options({ '': 'Je ne sais pas', 3: '3 kVA', 6: '6 kVA', 9: '9 kVA', 12: '12 kVA', 15: '15 kVA', 18: '18 kVA' }, E.elec.kva || ''));
function saisieElec() {
  const s = E.elec.saisie;
  feuille('Mon électricité', formulaire([h('label', null, 'Puissance de l’abonnement (sur la facture)', choixKva()), h('label', null, 'Consommation sur un an, en kWh', h('input', { name: 'kwh_an', id: 'kwh', type: 'number', min: 0, max: 99999, value: s.kwh_an || '' })), h('label', null, 'Plus gros pic, en kVA (espace Enedis)', h('input', { name: 'max_kva', id: 'maxkva', type: 'number', step: '0.1', min: 0, max: 36, value: s.max_kva || '' })), E.elec.lie && h('p.petit', null, 'Les mesures du compteur passent avant ces chiffres.')], 'Enregistrer', async d => { await demander('linky', d); fermer(); dessiner(); }));
}

/* ---- réglages ---- */
function reglages() {
  const chef = E.moi.role === 'titulaire', caches = E.contrats.filter(c => ['arrete', 'ignore'].includes(c.statut));
  return [tete('Réglages', h('p.info')), h('.large.grille.deuxcol', null,
    h('section', null, h('h2', null, 'Ma banque'), chef ? banque() : h('.vide', null, h('p', null, E.banque.liee ? `Reliée à ${E.banque.nom}${E.banque.dernier ? ', lue le ' + quand(E.banque.dernier) : ''}.` : 'Pas encore reliée. C’est le titulaire de l’appli qui s’en occupe.'))),
    h('div', null,
      h('section', null, h('h2', null, 'Qui a accès'), h('.feuillet', null, E.membres.map(m => h('.ligne', null, h('span.nom', null, h('b', null, m.nom), h('span.petit', null, m.role === 'titulaire' ? 'Titulaire' : 'Voit tout, sans toucher à la banque')), chef && m.id !== E.moi.id && h('button.lien', { onclick: e => confirm(`Retirer l’accès de ${m.nom} ?`) && agir(e.target, 'membre_retirer', { id: m.id }) }, 'Retirer')))), chef && h('button.bouton.doux', { onclick: inviter }, 'Inviter quelqu’un')),
      caches.length > 0 && h('section', null, h('details', null, h('summary', null, `Arrêtés ou ignorés (${caches.length})`), h('.feuillet', null, caches.map(c => h('button.ligne', { onclick: () => fiche(c) }, h('span.nom', null, h('b', null, c.nom), h('span.petit', null, c.statut === 'ignore' ? 'Ignoré' : 'Arrêté')), h('span.prix.num', null, eur(c.mensuel))))))),
      !window.TirelireAndroid && h('section', null, h('h2', null, 'L’appli sur le téléphone'), !/iPhone|iPad/.test(navigator.userAgent) && h('a.bouton.doux', { href: `tirelire.apk?v=${E.version}` }, 'Télécharger l’appli Android'), /iPhone|iPad/.test(navigator.userAgent) ? h('p', null, 'Bouton Partager, puis «\u00a0Sur l’écran d’accueil\u00a0».') : h('p.petit', null, 'Ouvre le fichier reçu et autorise l’installation. Sur iPhone : bouton Partager, puis «\u00a0Sur l’écran d’accueil\u00a0».')),
      h('section', null, h('h2', null, 'Mes données'), h('.boutons', null, h('button.bouton.doux', { onclick: exporter }, 'Télécharger'), h('button.bouton.doux', { onclick: e => agir(e.target, 'deconnexion', {}, () => { E = null; pageConnexion(); }) }, 'Me déconnecter'), chef && h('button.bouton.danger', { onclick: effacer }, 'Tout effacer')), h('p.petit', null, `Tirelire ${E.version}`))))];
}
const copie = (nom, v) => h('.copie', null, h('span', null, h('small', null, nom), v), h('button', { onclick: () => copier(v) }, 'Copier'));
function banque() {
  const b = E.banque;
  if (b.liee) return [b.erreur && h('.alerte.fort', null, ico('alerte'), h('span', null, b.erreur)), h('.vide', null, h('h3', null, b.nom), h('p', null, b.dernier ? `Lue le ${quand(b.dernier)}. ` : 'Première lecture en cours. ', b.fin && `Accord valable jusqu’au ${dateFr(b.fin, true)}.`),
    b.comptes.map(c => h('label.case', null, h('input', { type: 'checkbox', id: 's-' + c.h, checked: c.suivi, onchange: e => agir(e.target, 'banque_suivre', { h: c.h, suivi: e.target.checked }) }), `${c.nom}${c.fin ? ' ···' + c.fin : ''}`)),
    h('.boutons', null, h('button.bouton', { onclick: relever }, 'Lire maintenant'), h('button.bouton.doux', { onclick: choisirBanque }, 'Renouveler'), h('button.bouton.danger', { onclick: e => confirm('Couper l’accès à la banque ? Les abonnements déjà repérés restent.') && agir(e.target, 'banque_couper') }, 'Couper l’accès')))];
  const n = !b.cert ? 1 : !b.app ? 2 : !b.active ? 3 : 4;
  const etape = (i, titre, contenu) => h('li', { 'data-fait': n > i, 'data-apres': n < i }, h('h3', null, titre), n === i && contenu);
  return [h('p', null, 'L’appli peut lire, jamais payer. Tu donnes ton accord chez ta banque : ton identifiant et ton code ne passent jamais par ici. Le relais est Enable Banking, un établissement agréé, gratuit pour ses propres comptes.'), b.erreur && h('p.erreur', null, b.erreur), h('ol.etapes', null,
    etape(1, 'Fabriquer la clé', [h('p', null, 'Elle reste enfermée sur ton site. Seule sa partie publique sort.'), h('button.bouton', { onclick: e => agir(e.target, 'banque_preparer') }, 'Commencer')]),
    etape(2, 'Inscrire Tirelire chez Enable Banking', [
      h('p', null, h('a', { href: 'https://enablebanking.com/cp/applications', target: '_blank', rel: 'noopener noreferrer' }, 'Ouvre leur site'), ', entre ton e-mail, puis crée une application. C’est plus facile sur un ordinateur.'),
      h('p', null, 'Choisis ', h('b', null, 'Production'), ', puis la deuxième option, «\u00a0Generate outside the browser\u00a0». Colle ce certificat dans la dernière case, «\u00a0Public certificate in PEM format\u00a0» :'), h('.boutons', null, h('button.bouton', { onclick: () => copier(b.cert) }, 'Copier le certificat'), h('button.bouton.doux', { onclick: () => fichier('tirelire-certificat.pem', b.cert, 'application/x-pem-file') }, 'Télécharger le certificat')),
      copie('Nom', 'Tirelire'), copie('Adresse de retour (redirect URL)', b.retour), copie('Description', 'Suivi privé des abonnements de ma famille'), copie('Confidentialité et conditions (les deux liens)', b.confidentialite), h('p.petit', null, 'Pour l’e-mail de contact, mets le tien.'),
      formulaire([h('label', null, 'Identifiant de l’application (Application ID)', h('input', { name: 'app', id: 'app', autocomplete: 'off', spellcheck: 'false', required: true }))], 'Vérifier', async d => { await demander('banque_application', d); dessiner(); })]),
    etape(3, 'Activer l’application', [h('p', null, 'Chez Enable Banking, sur ton application, clique «\u00a0Activate by linking accounts\u00a0». Choisis la France, ta caisse régionale, et valide dans Banxo. Relie tous les comptes que tu veux suivre.'), h('.boutons', null, h('button.bouton', { onclick: e => agir(e.target, 'banque_verifier') }, 'C’est fait'), h('a.bouton.doux', { href: 'https://enablebanking.com/cp/applications', target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir leur site'))]),
    etape(4, b.expiree ? 'Renouveler l’accord' : 'Donner l’accord à Tirelire', [h('p', null, 'Dernière étape, une fois tous les six mois au plus.'), h('button.bouton', { onclick: choisirBanque }, 'Choisir ma banque')])),
    n > 2 && h('button.lien', { onclick: e => confirm('Recommencer la liaison depuis l’inscription ?') && agir(e.target, 'banque_couper', {}, () => { E.banque.app = null; E.banque.active = false; E.banque.expiree = false; dessiner(); }) }, 'Changer d’application')];
}
async function choisirBanque(e) {
  const r = await agir(e.target, 'banque_liste', {}, () => dessiner());
  if (!r) return;
  const simple = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const liste = h('.feuillet'), champ = h('input', { id: 'cherche', type: 'search', value: 'Caisse d’Épargne', 'aria-label': 'Chercher ma banque', oninput: () => voir() });
  const voir = () => { const m = simple(champ.value).split(' ').filter(x => x.length > 1); const l = r.banques.filter(b => m.every(x => simple(b).includes(x))); liste.replaceChildren(...(l.length ? l.slice(0, 40).map(b => h('button.ligne', { onclick: x => agir(x.currentTarget, 'banque_autoriser', { banque: b }, y => { location.href = y.url; }) }, h('span.nom', null, h('b', null, b)), ico('chevron'))) : [h('p.ligne', null, 'Aucune banque à ce nom.')])); };
  voir();
  feuille('Choisis ta banque', [h('p', null, 'Prends bien ta caisse régionale. Tu vas passer sur le site de ta banque.'), champ, liste]);
}
function relever(e) { toast('Je lis tes comptes, ça peut prendre une minute.'); return agir(e?.target, 'banque_relever', {}, () => { dessiner(); toast('Comptes à jour'); }); }
function inviter() {
  feuille('Inviter quelqu’un', formulaire([h('p', null, 'Cette personne verra tout, pourra répondre et corriger un abonnement. Elle ne pourra pas toucher à la banque.'), h('label', null, 'Prénom', h('input', { name: 'nom', id: 'i-nom', required: true, maxlength: 40 }))], 'Créer le lien', async d => {
    const r = await demander('inviter', d);
    feuille(`Le lien de ${r.nom}`, [h('p', null, 'Il marche une seule fois, pendant 7 jours. Envoie-le seulement à cette personne.'), copie('Lien', r.lien), (navigator.share || window.TirelireAndroid) && h('button.bouton', { onclick: () => window.TirelireAndroid ? TirelireAndroid.partager(r.lien) : navigator.share({ title: 'Tirelire', url: r.lien }).catch(() => {}) }, 'Envoyer')]);
  }));
}
function fichier(nom, contenu, type) {
  if (window.TirelireAndroid) { if (TirelireAndroid.enregistrer(nom, type, contenu)) toast('Enregistré dans Téléchargements'); return; }
  const u = URL.createObjectURL(new Blob([contenu], { type })); h('a', { href: u, download: nom }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
function exporter() { fichier(`tirelire-${E.jour}.json`, JSON.stringify({ contrats: E.contrats, conseils: E.conseils, questions: E.questions, paies: E.paies, electricite: E.elec }, null, 2), 'application/json'); }
function effacer() {
  feuille('Tout effacer', formulaire([h('p', null, 'L’accès à la banque est coupé, puis les abonnements, les conseils et le compteur sont effacés. C’est définitif.'), h('label', null, 'Écris EFFACER', h('input', { name: 'confirmation', id: 'conf', autocomplete: 'off', required: true }))], 'Tout effacer', async d => { await demander('tout_effacer', d); fermer(); aller('accueil'); toast('Tout est effacé'); }));
}

/* ---- démarrage ---- */
async function demarrer() {
  await demander('etat');
  memo.vu = Date.now();
  route();
}
function route() {
  const a = decodeURIComponent(location.hash.slice(1));
  if (a.startsWith('invitation=')) return pageInvitation(a.slice(11));
  if (!E) return demarrer().catch(e => { if (e.message) pageSeule(h('h1', null, 'Tirelire'), h('p', null, e.message), h('button.bouton', { onclick: () => location.reload() }, 'Réessayer')); });
  if (a === 'banque-reliee') { history.replaceState(null, '', '#reglages'); memo.relever = true; }
  const v = location.hash.slice(1);
  vue = VUES[v] ? v : 'accueil';
  fermer();
  dessiner(true);
  if (memo.relever && E.banque.liee) { memo.relever = false; if (E.moi.role === 'titulaire') relever(); }
}
if (window.tropVieux) return;
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !E || Date.now() - memo.vu < 60000 || document.querySelector('dialog')) return;
  memo.vu = Date.now();
  demander('etat').then(() => dessiner(), () => {});
});
route();
})();
