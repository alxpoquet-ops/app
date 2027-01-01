'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ico = n => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const pluriel = (n, un, des = un + 's') => `${n} ${n > 1 ? des : un}`;

const PIECES = [ // nom proposé, dessin, peinture, mots qui le font reconnaître
  ['Cuisine', 'cuisine', 0, 'cuisin|cellier|arri.re'], ['Salon', 'salon', 1, 'salon|s.jour|salle . manger'], ['Chambre', 'chambre', 3, 'chambre|dressing'],
  ['Salle de bain', 'bain', 4, 'bain|douche|eau'], ['WC', 'wc', 5, '^wc|toilettes'], ['Entrée', 'entree', 6, 'entr.e|hall|porte'], ['Couloir', 'escalier', 7, 'couloir|escalier|palier|d.gagement'],
  ['Chambre enfant', 'enfant', 2, 'enfant|b.b.|jeux'], ['Bureau', 'bureau', 5, 'bureau|atelier'], ['Buanderie', 'buanderie', 4, 'buanderie|lingerie'], ['Garage', 'garage', 7, 'garage|carport'],
  ['Cave', 'cave', 3, 'cave|sous-sol'], ['Jardin', 'jardin', 6, 'jardin|terrasse|cour|ext.rieur'], ['Toiture', 'toit', 1, 'toit|grenier|comble|charpente'], ['Façade', 'mur', 0, 'fa.ade|mur|cl.ture'],
];
const DESSINS = [...new Set(PIECES.map(p => p[1])), 'autre'];
const NOMS_DESSINS = Object.fromEntries([...PIECES.map(p => [p[1], p[0]]), ['autre', 'Autre']]);
const PEINTURES = ['Jaune', 'Pêche', 'Rose', 'Lilas', 'Bleu', 'Lagon', 'Menthe', 'Tilleul'];
const PEINTURES_GENS = [3, 1, 6, 4, 2, 0];
const ICONE = $('link[rel=icon]').getAttribute('href');
const STATUTS = { afaire: 'À faire', encours: 'En cours', fait: 'Fait' };

let E = null;          // l'état reçu du site
let code = null;       // le code de partage, quand on regarde sans compte
let enCours = 0;       // demandes de changement en vol
let frais = new Set(); // ce que l'autre vient de toucher

/* ---- argent et avancement ---- */
const centimes = a => Math.round((a.prix || 0) * a.qte * 100);
const euros = c => `<span class="euros">${esc(eurosTexte(c))}</span>`;
const eurosTexte = c => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(c / 100);
const nombre = n => n == null ? '' : String(n).replace('.', ',');

/** Le budget et l'avancement d'une liste de tâches. Ce qui est dans une tâche finie compte comme déjà acheté. */
function bilan(taches) {
  const b = { nb: taches.length, faites: 0, total: 0, paye: 0, sansPrix: 0, p: 0 };
  let points = 0;
  for (const t of taches) {
    const fait = t.statut === 'fait';
    b.faites += fait;
    points += fait ? 1 : t.statut === 'encours' ? .5 : 0;
    for (const a of t.articles) {
      const c = centimes(a);
      b.total += c;
      if (fait || a.achete) b.paye += c;
      else if (a.prix == null) b.sansPrix++;
    }
  }
  b.reste = b.total - b.paye;
  // 100 % seulement quand tout est fini, 0 % seulement quand rien n'est commencé.
  if (b.nb) b.p = b.faites === b.nb ? 100 : points ? Math.min(99, Math.max(1, Math.round(points / b.nb * 100))) : 0;
  return b;
}
const tout = () => E.pieces.flatMap(p => p.taches);
const piece = id => E.pieces.find(p => p.id === id);
function tache(id) { for (const p of E.pieces) for (const t of p.taches) if (t.id === id) return [t, p]; return []; }
const avecPrix = () => !E.partage || E.partage.prix;

/* ---- parler au site ---- */
const LECTURES = ['etat', 'voir', 'invitation'];
// Refaire ces demandes donnerait un autre résultat : on ne les renvoie que si l'hébergeur les a arrêtées à la porte (429).
const UNE_FOIS = ['entrer', 'piece_supprimer', 'tache_supprimer', 'retablir', 'piece_bouger', 'partage_creer', 'inviter'];
const attendre = ms => new Promise(f => setTimeout(f, ms));
async function appel(op, d = {}) {
  const reseau = quoi => Object.assign(new Error(quoi + (LECTURES.includes(op) ? '.' : ' : ce n’est pas enregistré. Réessaie.')), { reseau: true });
  for (let essai = 0; ; essai++) {
    let r, j;
    try {
      r = await fetch('api', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Travaux': '1' }, body: JSON.stringify({ op, ...d }), signal: AbortSignal.timeout(20000) });
      if (r.headers.get('content-type')?.includes('json')) j = await r.json();
    } catch { throw reseau('Pas de réseau'); }
    if (j?.ok) return j;
    if (j) throw Object.assign(new Error(j.refus), j, { statut: r.status });
    // Ce n'est pas l'appli qui a répondu, c'est l'hébergeur : trop de demandes d'un coup. On patiente et on recommence.
    if (essai > 2 || (r.status !== 429 && UNE_FOIS.includes(op))) throw reseau('Le site est débordé');
    await attendre([800, 2200, 5000][essai] + Math.random() * 500);
  }
}
/** Le numéro de version de la maison, lu dans un petit fichier. null si on ne peut pas s'y fier. */
async function signal() {
  if (!E.signal) return null;
  try {
    const r = await fetch(`${E.signal}?${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }), t = r.ok ? await r.text() : '';
    return /^\d+$/.test(t) && +t >= E.v ? +t : null;
  } catch { return null; }
}
const nouvelId = () => [...crypto.getRandomValues(new Uint8Array(5))].map(x => x.toString(16).padStart(2, '0')).join('');

function recevoir(j) {
  if (j.pareil || (E && j.v < E.v)) return;
  const avant = E;
  E = j;
  E.ecart = j.heure * 1000 - Date.now();
  if (avant && !E.partage) annoncer(avant.v);
  if (avant && j.v > avant.v) agi = Date.now();
  dessiner();
}

/** Ce que l'autre vient de faire : un mot en bas, et un éclat sur la tâche. */
function annoncer(v) {
  const venus = E.journal.filter(e => e.v > v && e.m !== E.moi);
  if (!venus.length) return;
  frais = new Set(venus.map(e => e.i));
  setTimeout(() => { frais = new Set(); }, 3500);
  carillon();
  if (!feuille.open) dire(venus.length > 1 ? `${venus[0].n} a fait ${venus.length} changements` : phrase(venus[0]));
}

async function changer(op, d) {
  enCours++;
  agi = Date.now();
  try { const j = await appel(op, d); recevoir(j); return j; }
  catch (e) { if (e.statut === 401) sortir(); throw e; }
  finally { enCours--; }
}
/** Pour les gestes sans formulaire : l'erreur se dit en bas, et l'écran revient à ce que le site connaît. */
async function geste(op, d, avant) {
  try { return await changer(op, d); }
  catch (e) {
    if (avant && E?.v === avant.v) E = avant;
    if (!E) return null;
    E.relire = true;
    dire(e.message);
    dessiner();
    rafraichir();
    return null;
  }
}
function sortir() { E = null; fermer(true); dessiner(); }

/* En direct : toutes les 3 secondes on regarde le signal, moins souvent quand plus rien ne bouge, jamais écran éteint.
 * On n'appelle WordPress que si le signal a changé, et de toute façon toutes les deux minutes. Sans signal, toutes les 15 secondes. */
let minuteur, tour = 0, agi = Date.now(), complet = 0;
async function rafraichir() {
  clearTimeout(minuteur);
  if (!E || document.hidden) return;
  const moi = ++tour, vu = enCours ? null : await signal();
  if (!E || moi !== tour) return;
  const calme = vu === E.v && !E.relire && Date.now() - complet < 120000;
  if (calme) couper(false);
  else if (!enCours) {
    try {
      const j = await appel(code ? 'voir' : 'etat', { v: E.relire ? null : E.v, code });
      if (!enCours && E && moi === tour) { complet = Date.now(); if (j.pareil) E.relire = false; recevoir(j); }
      couper(false);
    } catch (e) {
      if (e.reseau) couper(true);
      else if (e.statut === 401) return sortir();
      else if (e.statut === 403) { E = null; return porteFermee(e.message); }
    }
  }
  if (moi === tour) minuteur = setTimeout(rafraichir, vu === null && !enCours ? 15000 : Date.now() - agi < 300000 ? 3000 : 12000);
}
function couper(oui) {
  let b = $('.coupure');
  if (!oui) return b?.remove();
  if (!b) { b = document.createElement('div'); b.className = 'coupure'; b.setAttribute('role', 'status'); b.textContent = 'Pas de réseau. Je réessaie tout seul.'; document.body.prepend(b); }
}
document.addEventListener('visibilitychange', rafraichir);
addEventListener('online', rafraichir);

/* ---- l'appli sur l'écran d'accueil, et le son ---- */
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const surIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent));
let aInstaller = null; // l'invite d'installation d'Android/Chrome, mise de côté pour notre propre bouton
addEventListener('beforeinstallprompt', e => { e.preventDefault(); aInstaller = e; majReglages(); });
addEventListener('appinstalled', () => { aInstaller = null; dire('L’appli est installée.'); majReglages(); });
function majReglages() { if (feuille.open && $('#zone-appli', feuille)) feuilleReglages(); }

/* Le son : un petit carillon à la réception d'un changement de l'autre. Éteint au départ.
 * C'est un repère pour toi seul ; rien n'est envoyé à l'autre, et personne n'est prévenu quand tu regardes. */
let audio = null;
const sonVoulu = () => { try { return localStorage.getItem('travaux-son') === '1'; } catch { return false; } };
function amorcerSon() { // un contexte sonore ne s'ouvre qu'après un geste : on profite du premier
  if (audio || !sonVoulu()) return;
  try { audio = new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch {}
}
addEventListener('pointerdown', amorcerSon, true);
addEventListener('keydown', amorcerSon, true);
function reglerSon(oui) {
  try { localStorage.setItem('travaux-son', oui ? '1' : '0'); } catch {}
  if (oui) { amorcerSon(); carillon(); } // un petit essai, qui fait aussi office d'autorisation
}
function carillon() {
  if (!audio || !sonVoulu()) return;
  try {
    const t = audio.currentTime;
    for (const [f, d] of [[784, 0], [1047, .13]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.11, t + d + .03); g.gain.exponentialRampToValueAtTime(.0001, t + d + .35);
      o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + .37);
    }
  } catch {}
}

/* ---- petits morceaux ---- */
const personne = id => E.membres?.find(m => m.id === id);
function bouille(id, nom = '') {
  const m = personne(id);
  const n = m?.nom || nom || '?';
  return `<span class="tete-de k${PEINTURES_GENS[m?.c ?? 5]}" aria-hidden="true">${esc([...n][0].toUpperCase())}</span>`;
}
const qui = id => id === E.moi ? 'toi' : esc(personne(id)?.nom || 'quelqu’un');
function quand(t) {
  const d = new Date(t * 1000), m = Math.floor((Date.now() + E.ecart - d) / 60000);
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  const jour = x => new Date(x).setHours(0, 0, 0, 0), ecart = Math.round((jour(Date.now()) - jour(d)) / 864e5);
  const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (ecart === 0) return `à ${h}`;
  if (ecart === 1) return `hier à ${h}`;
  return 'le ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(ecart > 300 && { year: 'numeric' }) });
}
function phrase(e, html = false) {
  const g = html ? s => `<b>${esc(s)}</b>` : s => s;
  const x = g(html ? e.x : `« ${e.x} »`), c = v => html ? euros(Math.round(v * 100)) : eurosTexte(Math.round(v * 100));
  const ici = piece(e.p), dans = ici ? ` dans ${html ? esc(ici.nom) : ici.nom}` : '';
  const sujet = e.m === E.moi ? g('Tu') + ' as' : g(e.n) + ' a';
  const suite = {
    'arrivee': () => 'rejoint la maison',
    'piece+': () => `ajouté la pièce ${x}`, 'piece~': () => `modifié la pièce ${x}`, 'piece-': () => `supprimé la pièce ${x}${e.a ? ` (${c(e.a)})` : ''}`,
    'tache+': () => `ajouté ${x}${dans}${e.b ? `, ${c(e.b)}` : ''}`,
    'tache~': () => e.a !== e.b ? `changé ${x} : ${c(e.b)} au lieu de ${c(e.a)}` : `modifié ${x}${dans}`,
    'tache-': () => `supprimé ${x}${dans}${e.a ? ` (${c(e.a)})` : ''}`,
    'statut': () => ({ fait: 'terminé ', encours: 'commencé ', afaire: 'remis à faire ' })[e.s] + x + dans,
    'achat': () => e.nb ? `acheté ${e.nb === e.sur ? (e.sur > 1 ? 'tout' : 'ce qu’il fallait') : `${e.nb} élément${e.nb > 1 ? 's' : ''} sur ${e.sur}`} pour ${x}` : `décoché les achats de ${x}`,
    'retabli': () => `rétabli ${x}`,
  }[e.q];
  return `${sujet} ${suite ? suite() : 'fait un changement'}`;
}
let finMot;
const taire = () => { if ($('#mot').matches(':popover-open')) $('#mot').hidePopover(); };
function dire(texte, action) {
  const m = $('#mot');
  m.innerHTML = `<span>${esc(texte)}</span>` + (action ? `<button data-a="${action.a}" data-k="${esc(action.k)}">${esc(action.texte)}</button>` : '');
  taire();
  m.showPopover(); // passe au-dessus d'une feuille ouverte
  clearTimeout(finMot);
  finMot = setTimeout(taire, action ? 8000 : 4500);
}

/* ---- les vues ---- */
function route() {
  const h = location.hash.slice(1);
  for (const r of ['invitation=', 'voir=', 'piece-']) if (h.startsWith(r)) return [r, h.slice(r.length)];
  return ['maison'];
}

const niveaux = new Map(); // la hauteur de peinture déjà montrée, pour qu'elle monte au lieu de sauter
function poser(html) {
  const vue = $('#vue'), cle = document.activeElement?.dataset?.cle;
  vue.innerHTML = html;
  if (cle) $$('[data-cle]', vue).find(x => x.dataset.cle === cle)?.focus({ preventScroll: true });
  const peints = $$('[data-p]', vue);
  for (const x of peints) x.style.setProperty('--p', niveaux.get(x.dataset.n) ?? 0);
  vue.offsetHeight;
  for (const x of peints) { x.style.setProperty('--p', x.dataset.p); niveaux.set(x.dataset.n, x.dataset.p); }
  for (const x of $$('[data-l]', vue)) x.style.setProperty('--l', x.dataset.l);
  for (const x of $$('[data-part]', vue)) x.style.setProperty('--p', x.dataset.part);
}

function dessiner() {
  const [r, id] = route();
  if (!E) return r === 'invitation=' ? vueInvitation(id) : vueConnexion();
  if (E.partage) return vuePartage();
  if (r === 'piece-') { if (piece(id)) return vuePiece(piece(id)); history.replaceState(null, '', './'); }
  vueMaison();
}

function maison(b, dedans) {
  return `<div class="maison"><div class="cheminee"></div>
    <div class="toit" data-n="toit" data-p="${b.p}"><i class="peinture"></i><b>${b.p} %</b><span>des travaux faits</span></div>
    <div class="murs">${dedans}</div></div>`;
}
function casePiece(p, lien) {
  const b = bilan(p.taches);
  const bas = !b.nb ? 'Rien de noté' : b.p === 100 ? 'Terminé' : avecPrix() && b.total ? `Reste ${euros(b.reste)}` : pluriel(b.nb - b.faites, 'tâche') + ' à faire';
  return `<${lien ? `a href="#piece-${p.id}"` : `button data-a="aller" data-vers="p-${p.id}"`} class="piece k${p.c}${frais.has(p.id) ? ' vient' : ''}" data-cle="p-${p.id}" data-n="${p.id}" data-p="${b.p}"><i class="peinture"></i>
    <span class="haut">${ico(DESSINS.includes(p.ico) ? p.ico : 'autre')}<b>${b.nb ? b.p + ' %' : ''}</b></span>
    <span class="bas"><strong>${esc(p.nom)}</strong><span>${bas}</span></span></${lien ? 'a' : 'button'}>`;
}
function resume(b) {
  const reste = b.nb - b.faites;
  if (!b.nb) return `<div class="resume"><strong class="somme mots">${E.pieces.length ? 'Et maintenant ?' : 'On refait quoi ?'}</strong><p>${E.pieces.length ? 'Ouvre une pièce et note ce qu’il y a à y faire, avec les prix. Le budget se calcule tout seul.' : 'Ajoute les pièces à refaire : elles se dessinent dans la maison, et se peignent à mesure que vous avancez.'}</p></div>`;
  if (!avecPrix()) return `<div class="resume"><p>Il reste</p><strong class="somme">${pluriel(reste, 'tâche')}</strong><p>${reste ? `sur ${b.nb} dans la maison.` : 'Tout est terminé.'}</p></div>`;
  return `<div class="resume"><p>Il reste à dépenser</p><strong class="somme${eurosTexte(b.reste).length > 10 ? ' longue' : ''}">${euros(b.reste)}</strong>
    <p>${b.paye ? `sur ${euros(b.total)} au total, dont ${euros(b.paye)} déjà achetés. ` : ''}${reste ? pluriel(reste, 'tâche') + ' à faire.' : 'Tout est terminé.'}</p>
    ${b.sansPrix ? `<p class="manque">${b.sansPrix > 1 ? `${b.sansPrix} éléments n’ont` : 'Un élément n’a'} pas encore de prix.</p>` : ''}${nouveautes()}</div>`;
}
const neufs = () => E.journal?.filter(e => e.v > E.vu && e.m !== E.moi) || [];
function nouveautes() {
  const n = neufs();
  if (!n.length) return '';
  const noms = [...new Set(n.map(e => e.n))];
  return `<button class="bouton" data-a="journal">${noms.length > 1 ? `${n.length} nouveautés à voir` : `${esc(noms[0])} a fait ${pluriel(n.length, 'changement')}`}</button>`;
}

function vueMaison() {
  document.title = E.maison;
  const b = bilan(tout());
  const pris = E.pieces.map(p => p.nom.toLowerCase());
  poser(`<div class="ciel"><div class="large">
    <div class="barre"><h1>${esc(E.maison)}</h1><div class="equipe" role="img" aria-label="${esc(E.membres.map(m => m.nom).join(', '))}">${E.membres.map(m => bouille(m.id)).join('')}</div>
      <button class="rond" data-a="partager" data-cle="partager" aria-label="Partager">${ico('partage')}</button><button class="rond" data-a="reglages" data-cle="reglages" aria-label="Réglages">${ico('reglages')}</button></div>
    <div class="scene">${resume(b)}${maison(b, E.pieces.map(p => casePiece(p, true)).join('') + `<button class="piece vide" data-a="piece" data-cle="plus">${ico('plus')}Ajouter une pièce</button>`)}</div>
  </div></div><div class="sol"></div>
  <main class="large suite">
    ${E.pieces.length < 4 && !b.nb ? `<section class="depart"><h2>Pour aller vite</h2><p>Touche les pièces à refaire, elles s’ajoutent toutes seules.</p><div class="puces">${PIECES.filter(p => !pris.includes(p[0].toLowerCase())).map(p => `<button class="puce k${p[2]}" data-a="vite" data-nom="${esc(p[0])}" data-cle="v-${esc(p[0])}">${ico(p[1])}${esc(p[0])}</button>`).join('')}</div></section>` : ''}
    ${budget()}
    ${E.journal.length ? `<section><h2>Derniers changements</h2>${journal(6)}${E.journal.length > 6 ? '<button class="lien" data-a="journal" data-cle="journal">Voir tout l’historique</button>' : ''}</section>` : ''}
  </main>`);
}

/** Le budget pièce par pièce, de la plus chère à la moins chère. */
function budget() {
  const l = E.pieces.map(p => [p, bilan(p.taches)]).filter(([, b]) => b.total).sort((a, b) => b[1].total - a[1].total);
  if (!l.length || !avecPrix()) return '';
  const max = l[0][1].total, somme = l.reduce((s, [, b]) => s + b.total, 0);
  return `<section class="budget"><h2>Le budget par pièce</h2><ul>${l.map(([p, b]) => `<li><a class="k${p.c}" ${E.partage ? '' : `href="#piece-${p.id}" data-cle="b-${p.id}"`}><b>${esc(p.nom)}</b><span>${euros(b.total)}</span>
    <span class="jauge" data-l="${b.total / max * 100}">${b.paye ? `<i class="paye" data-part="${b.paye}"></i>` : ''}${b.reste ? `<i data-part="${b.reste}"></i>` : ''}</span>
    <span class="petit">${b.reste ? `Reste ${euros(b.reste)}` : 'Tout est acheté'}</span><span class="petit">${Math.round(b.total / somme * 100)} % du budget</span></a></li>`).join('')}</ul>
    <p class="legende petit"><span><i class="paye"></i>Déjà acheté</span><span><i></i>Reste à acheter</span></p></section>`;
}
function journal(max) {
  return `<ul class="journal">${E.journal.slice(0, max).map(e => `<li>${bouille(e.m, e.n)}<div class="quoi">${phrase(e, true)}<div class="petit">${quand(e.t)}${e.v > E.vu && e.m !== E.moi ? '<span class="nouveau">Nouveau</span>' : ''}</div>${e.k ? `<button class="lien" data-a="retablir" data-k="${e.k}">Rétablir</button>` : ''}</div></li>`).join('')}</ul>`;
}

function vuePiece(p) {
  document.title = `${p.nom} · ${E.maison}`;
  const b = bilan(p.taches), ordre = { encours: 0, afaire: 1 };
  const reste = p.taches.filter(t => t.statut !== 'fait').sort((x, y) => ordre[x.statut] - ordre[y.statut]), faites = p.taches.filter(t => t.statut === 'fait');
  poser(`<div class="k${p.c}"><header class="entete" data-n="${p.id}" data-p="${b.p}"><i class="peinture"></i><div class="large">
      <div class="barre"><a class="rond" href="#" data-cle="retour" aria-label="Retour à la maison">${ico('retour')}</a><button class="rond" data-a="piece" data-id="${p.id}" data-cle="crayon" aria-label="Modifier la pièce">${ico('crayon')}</button></div>
      <h1>${ico(DESSINS.includes(p.ico) ? p.ico : 'autre')}${esc(p.nom)}</h1>
      <dl class="chiffres">${b.nb ? `<div><dt>Reste à dépenser</dt><dd>${euros(b.reste)}</dd></div>${b.paye ? `<div><dt>Déjà acheté</dt><dd>${euros(b.paye)}</dd></div>` : ''}<div><dt>${pluriel(b.faites, 'tâche')} sur ${b.nb}</dt><dd>${b.p} %</dd></div>` : ''}</dl>
    </div></header>
    <main class="large liste">
      ${b.nb ? '' : '<div class="rien"><b>Rien de noté ici</b><p>Ajoute une première tâche : ce qu’il y a à faire, et ce qu’il faut acheter pour.</p></div>'}
      ${reste.length ? `<h2>À faire</h2>${reste.map(t => carte(t)).join('')}` : ''}
      ${faites.length ? `<h2>Fait</h2>${faites.map(t => carte(t)).join('')}` : ''}
    </main>
    <div class="flottant"><button class="bouton" data-a="tache" data-piece="${p.id}" data-cle="plus">${ico('plus')}Ajouter une tâche</button></div></div>`);
}
function carte(t, lecture = false) {
  const b = bilan([t]), fait = t.statut === 'fait', prix = avecPrix();
  const n = ({ nom, qte }) => `${esc(nom || 'Sans nom')}${qte !== 1 ? ` <span class="petit">× ${nombre(qte)}</span>` : ''}`;
  const combien = a => !prix ? '' : a.prix == null ? '<span class="manque petit">Prix ?</span>' : euros(centimes(a));
  const corps = `<h3>${esc(t.nom)}</h3><span class="prix">${prix && b.total ? euros(b.total) : ''}</span>${t.desc ? `<span class="desc">${esc(t.desc)}</span>` : ''}${t.statut === 'encours' || (lecture && fait) ? `<span class="etat">${STATUTS[t.statut]}</span>` : ''}`;
  return `<article class="tache${fait ? ' faite' : ''}${t.statut === 'encours' ? ' encours' : ''}${frais.has(t.id) ? ' vient' : ''}">
    ${lecture ? '' : `<button class="cocher" data-a="cocher" data-id="${t.id}" data-cle="c-${t.id}" aria-pressed="${fait}" aria-label="${esc(t.nom)} : ${fait ? 'terminé' : 'marquer comme terminé'}"><i>${ico('ok')}</i></button>`}
    <div class="corps">${lecture ? `<div class="ouvrir">${corps}</div>` : `<button class="ouvrir" data-a="tache" data-id="${t.id}" data-cle="t-${t.id}">${corps}</button>`}
    ${t.articles.length && !fait ? `<div class="achats">${t.articles.map(a => lecture ? `<div class="${a.achete ? 'deja' : ''}">${prix ? `<i>${ico('ok')}</i>` : ''}<span class="nom">${n(a)}</span>${combien(a)}</div>`
      : `<button data-a="achete" data-tache="${t.id}" data-id="${a.id}" data-cle="a-${a.id}" aria-pressed="${a.achete}" title="Acheté ?"><i>${ico('ok')}</i><span class="nom">${n(a)}</span>${combien(a)}</button>`).join('')}</div>` : ''}
    ${lecture ? '' : `<div class="signe petit">${bouille(t.par)}<span>Modifié par ${qui(t.par)}, ${quand(t.le)}</span></div>`}</div></article>`;
}

function vuePartage() {
  document.title = E.maison;
  const b = bilan(tout()), pleines = E.pieces.filter(p => p.taches.length);
  poser(`<div class="ciel"><div class="large"><div class="barre"><h1>${esc(E.maison)}</h1><span class="petit">En lecture seule</span></div>
    <div class="scene">${resume(b)}${maison(b, E.pieces.map(p => casePiece(p, false)).join(''))}</div></div></div><div class="sol"></div>
    <main class="large liste lecture">${pleines.map(p => { const x = bilan(p.taches); return `<section class="chapitre k${p.c}" id="p-${p.id}"><header>${ico(DESSINS.includes(p.ico) ? p.ico : 'autre')}<h2>${esc(p.nom)}</h2><b>${avecPrix() && x.total ? euros(x.total) : x.p + ' %'}</b></header>${[...p.taches].sort((s, t) => (s.statut === 'fait') - (t.statut === 'fait')).map(t => carte(t, true)).join('')}</section>`; }).join('') || '<div class="rien k4"><b>Rien pour le moment</b><p>Les tâches apparaîtront ici dès qu’elles seront notées.</p></div>'}</main>`);
}

const porte = (titre, texte, champs) => poser(`<main class="porte"><form data-f="entrer" novalidate><img src="${ICONE}" alt="" width="92" height="92"><h1>${titre}</h1><p>${texte}</p>${champs}<div class="erreur" role="alert" hidden></div><button class="bouton">Entrer</button></form></main>`);
const champMdp = neuf => `<label class="champ">Mot de passe<input type="password" name="mdp" required autocomplete="${neuf ? 'new' : 'current'}-password"></label>`;
function vueConnexion() {
  document.title = 'Nos travaux';
  if ($('.porte form')) return;
  porte('Nos travaux', 'Cette maison est privée. Entre avec ton prénom et ton mot de passe.', `<label class="champ">Prénom<input name="nom" required autocomplete="username" autocapitalize="words"></label>${champMdp(false)}<p class="petit">Mot de passe oublié ? L’autre personne peut te refaire un lien dans ses réglages.</p>`);
}
async function vueInvitation(c) {
  try {
    const { nom, deja } = await appel('invitation', { code: c });
    porte(`Bonjour ${esc(nom)}`, deja ? 'Choisis ton nouveau mot de passe.' : 'Choisis un mot de passe : il te servira à revenir sur tes autres appareils.', `<input name="nom" value="${esc(nom)}" autocomplete="username" hidden>${champMdp(true)}<p class="petit">Au moins 8 caractères.</p>`);
  } catch (e) { e.reseau ? panne(e.message) : porteFermee(e.message, true); }
}
function panne(texte) { $('#vue').innerHTML = `<p class="attente">${esc(texte)}<br><button class="lien" data-a="recharger">Réessayer</button></p>`; }
function porteFermee(texte, connexion = false) {
  poser(`<main class="porte"><div class="mot"><img src="${ICONE}" alt="" width="92" height="92"><h1>C’est fermé ici</h1><p>${esc(texte)}</p>${connexion ? '<a class="bouton" href="./">Entrer avec mon mot de passe</a>' : ''}</div></main>`);
}

/* ---- les feuilles ---- */
const feuille = $('#feuille');
let sale = false; // un formulaire commencé, pas enregistré
let depuis; // le bouton qui a ouvert la feuille
function ouvrir(titre, html, k = 4) {
  sale = false;
  taire();
  if (!feuille.open) depuis = document.activeElement?.dataset?.cle;
  feuille.innerHTML = `<div class="feuille k${k}"><header><h2 id="titre-feuille">${titre}</h2><button class="rond" data-a="fermer" aria-label="Fermer">${ico('fermer')}</button></header>${html}</div>`;
  if (!feuille.open) feuille.showModal();
  feuille.scrollTop = 0;
}
function fermer(force = false) {
  if (!feuille.open) return;
  if (sale && !force) return erreur('Tu n’as pas enregistré.', '<button type="button" class="bouton" data-a="jeter">Fermer quand même</button><button type="button" class="bouton" data-a="garder">Continuer</button>');
  sale = false;
  feuille.close();
  feuille.innerHTML = '';
  if (depuis) $$('#vue [data-cle]').find(x => x.dataset.cle === depuis)?.focus({ preventScroll: true });
}
feuille.addEventListener('cancel', e => { e.preventDefault(); fermer(); });
feuille.addEventListener('pointerdown', e => { if (e.target === feuille) fermer(); });
feuille.addEventListener('input', () => { sale = !!$('form[data-sale]', feuille); });
feuille.addEventListener('change', e => { if (e.target.id === 'son') reglerSon(e.target.checked); });
/** Une erreur dans le formulaire ouvert, avec au besoin des boutons pour s'en sortir. */
function erreur(texte, boutons = '', r = feuille) {
  const x = $('.erreur', r);
  if (!x) return dire(texte);
  x.hidden = !texte;
  x.innerHTML = esc(texte) + (boutons ? `<div class="deux">${boutons}</div>` : '');
  if (texte) x.scrollIntoView({ block: 'nearest' });
}
const boiteErreur = '<div class="erreur" role="alert" hidden></div>';

function feuillePiece(id) {
  const p = piece(id), pris = E.pieces.map(x => x.nom.toLowerCase());
  const utilisees = E.pieces.map(x => x.c), c = p?.c ?? [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => utilisees.filter(x => x === a).length - utilisees.filter(x => x === b).length)[0];
  const rang = E.pieces.indexOf(p);
  ouvrir(p ? 'Modifier la pièce' : 'Nouvelle pièce', `<form class="pile" data-f="piece" data-sale data-cle-neuve="${nouvelId()}" data-id="${p?.id || ''}" novalidate>
    <label class="champ">Nom<input name="nom" maxlength="60" value="${esc(p?.nom)}" placeholder="Cuisine, chambre du haut…" autocomplete="off"></label>
    ${p ? '' : `<div class="puces">${PIECES.filter(x => !pris.includes(x[0].toLowerCase())).slice(0, 8).map(x => `<button type="button" class="puce k${x[2]}" data-a="proposer" data-nom="${esc(x[0])}">${ico(x[1])}${esc(x[0])}</button>`).join('')}</div>`}
    <fieldset><legend>Couleur</legend><div class="choix couleurs">${PEINTURES.map((n, i) => `<label class="k${i}" title="${n}"><input type="radio" name="c" value="${i}" aria-label="${n}"${i === c ? ' checked' : ''}>${ico('ok')}</label>`).join('')}</div></fieldset>
    <fieldset><legend>Dessin</legend><div class="choix icones">${DESSINS.map(n => `<label title="${NOMS_DESSINS[n]}"><input type="radio" name="ico" value="${n}" aria-label="${NOMS_DESSINS[n]}"${n === (p?.ico || 'autre') ? ' checked' : ''}>${ico(n)}</label>`).join('')}</div></fieldset>
    ${p && E.pieces.length > 1 ? `<fieldset><legend>Place dans la maison</legend><div class="ligne"><button type="button" class="bouton calme" data-a="bouger" data-sens="-1" data-id="${p.id}"${rang ? '' : ' disabled'}>Avancer</button><button type="button" class="bouton calme" data-a="bouger" data-sens="1" data-id="${p.id}"${rang < E.pieces.length - 1 ? '' : ' disabled'}>Reculer</button></div></fieldset>` : ''}
    ${boiteErreur}<div class="pied">${p ? `<button type="button" class="bouton rouge" data-a="supprimer" data-quoi="piece" data-id="${p.id}">Supprimer</button>` : ''}<button class="bouton">${p ? 'Enregistrer' : 'Ajouter la pièce'}</button></div></form>`, c);
  if (!p && matchMedia('(hover:hover)').matches) $('[name=nom]', feuille).focus();
}
/** Le dessin suit le nom tant qu'on n'a rien choisi à la main. */
function deviner(nom, aussiCouleur = false) {
  const x = PIECES.findLast(p => new RegExp(p[3], 'i').test(nom));
  if (!x) return;
  $(`[name=ico][value=${x[1]}]`, feuille).checked = true;
  if (aussiCouleur) choisirCouleur(x[2]);
}
function choisirCouleur(c) { const i = $(`[name=c][value="${c}"]`, feuille); i.checked = true; $('.feuille', feuille).className = `feuille k${c}`; }

const ligneArticle = (a = {}) => `<li class="article" data-id="${a.id || ''}" data-achete="${a.achete ? 1 : ''}">
  <input class="a-nom" maxlength="120" value="${esc(a.nom)}" placeholder="Pot de peinture, parquet…" aria-label="Élément à acheter" autocomplete="off">
  <button type="button" class="oter rond" data-a="oter" aria-label="Retirer cette ligne">${ico('fermer')}</button>
  <span class="unite qte"><span>Qté</span><input class="a-qte" inputmode="decimal" value="${nombre(a.qte ?? 1)}" aria-label="Quantité" autocomplete="off"></span>
  <span class="unite"><input class="a-prix" inputmode="decimal" value="${nombre(a.prix)}" placeholder="Prix" aria-label="Prix à l’unité" autocomplete="off"><span>€</span></span>
  <output class="euros"></output></li>`;

function feuilleTache(id, idPiece) {
  const [t, p = piece(idPiece)] = id ? tache(id) : [];
  if (!p) return;
  const s = t?.statut || 'afaire';
  ouvrir(t ? 'Modifier la tâche' : `À faire : ${esc(p.nom)}`, `<form class="pile" data-f="tache" data-sale data-cle-neuve="${nouvelId()}" data-id="${t?.id || ''}" data-piece="${p.id}" data-base="${t?.r ?? ''}" novalidate>
    <label class="champ">Quoi faire ?<input name="nom" maxlength="120" value="${esc(t?.nom)}" placeholder="Repeindre les murs" autocomplete="off"></label>
    <label class="champ">Petite description<textarea name="desc" maxlength="2000" rows="2" placeholder="Deux couches, blanc cassé, plafond compris">${esc(t?.desc)}</textarea></label>
    <div class="champ" role="group" aria-label="À acheter">À acheter<ul class="articles">${(t?.articles || []).map(ligneArticle).join('')}${ligneArticle()}</ul></div>
    <div class="addition"><span>Total de la tâche</span><b class="euros" id="addition"></b></div>
    <fieldset><legend>Où ça en est</legend><div class="segments">${Object.entries(STATUTS).map(([k, n]) => `<label><input type="radio" name="statut" value="${k}"${k === s ? ' checked' : ''}>${n}</label>`).join('')}</div></fieldset>
    ${boiteErreur}<div class="pied">${t ? `<button type="button" class="bouton rouge" data-a="supprimer" data-quoi="tache" data-id="${t.id}">Supprimer</button>` : ''}<button class="bouton">${t ? 'Enregistrer' : 'Ajouter la tâche'}</button></div></form>`, p.c);
  additionner();
  if (!t && matchMedia('(hover:hover)').matches) $('[name=nom]', feuille).focus();
}
/** « 1 234,50 € » donne 1234.5, une case vide donne null, le reste NaN. */
function lireNombre(s) {
  s = s.replace(/[\s€]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^\d*\.?\d*$/.test(s) && s !== '.' ? Number(s) : NaN;
}
function lireArticles() {
  return $$('.article', feuille).map(l => ({ id: l.dataset.id, achete: !!l.dataset.achete, nom: $('.a-nom', l).value.trim(), qte: lireNombre($('.a-qte', l).value) ?? 1, prix: lireNombre($('.a-prix', l).value), l }));
}
function additionner() {
  let somme = 0;
  const l = lireArticles();
  for (const a of l) {
    $('.a-qte', a.l).setAttribute('aria-invalid', Number.isNaN(a.qte));
    $('.a-prix', a.l).setAttribute('aria-invalid', Number.isNaN(a.prix));
    const bon = a.prix != null && !Number.isNaN(a.prix) && !Number.isNaN(a.qte), c = bon ? centimes(a) : 0;
    somme += c;
    $('output', a.l).textContent = bon && a.qte !== 1 ? eurosTexte(c) : '';
  }
  $('#addition', feuille).textContent = eurosTexte(somme);
  const d = l.at(-1);
  if (!d || d.nom || d.prix != null) $('.articles', feuille).insertAdjacentHTML('beforeend', ligneArticle()); // toujours une ligne prête
  $$('.oter', feuille).forEach((b, i, tous) => { b.hidden = i === tous.length - 1; });
}

function feuillePartage() {
  ouvrir('Partager', `<div class="pile"><p>Donne un lien à quelqu’un : un artisan, tes parents… La personne voit les pièces et les tâches, à jour en direct, sans compte. Elle ne peut rien modifier.</p>
      <form class="pile" data-f="partage" novalidate><label class="champ">Pour qui ?<input name="nom" maxlength="60" placeholder="Le plombier" autocomplete="off"></label>
      <label class="case"><input type="checkbox" name="prix"> Montrer aussi les prix</label>${boiteErreur}<button class="bouton">Créer le lien</button></form></div>
    ${E.partages.length ? `<div class="pile"><h3>Liens en service</h3>${[...E.partages].reverse().map(x => `<div class="fiche"><div><b>${esc(x.nom)}</b><div class="petit">${x.prix ? 'Avec les prix' : 'Sans les prix'}</div></div><button class="bouton calme" data-a="envoyer" data-lien="${esc(x.lien)}">Envoyer</button><button class="bouton calme" data-a="sur" data-op="partage_couper" data-id="${x.id}" data-retour="partager">Couper</button></div>`).join('')}</div>` : ''}<div class="fin"></div>`);
}
function feuilleReglages(invitation) {
  const zoneAppli = installee()
    ? '<p class="petit">L’appli est installée sur cet appareil : ouvre-la depuis l’écran d’accueil, comme n’importe quelle appli.</p>'
    : aInstaller
      ? '<button type="button" class="bouton" data-a="installer">Installer l’appli</button><p class="petit">Elle s’ajoute à l’écran d’accueil et s’ouvre en plein écran, sans barre de navigateur.</p>'
      : surIphone()
        ? '<p class="petit">Pour l’ajouter à l’écran d’accueil : touche le bouton <b>Partager</b> de Safari (le carré avec une flèche vers le haut), puis <b>« Sur l’écran d’accueil »</b>.</p>'
        : '<p class="petit">Pour l’installer, ouvre le menu de ton navigateur et choisis <b>« Installer l’appli »</b> ou <b>« Ajouter à l’écran d’accueil »</b>.</p>';
  ouvrir('Réglages', `<form class="pile" data-f="maison" novalidate><label class="champ">Nom de la maison<span class="ligne"><input name="nom" maxlength="60" value="${esc(E.maison)}" autocomplete="off"><button class="bouton calme">Renommer</button></span></label></form>
    <div class="pile"><h3>Qui peut tout modifier</h3>
      ${invitation ? `<div class="erreur ok"><span>Lien pour <b>${esc(invitation.nom)}</b>, à ouvrir dans les 7 jours. Il ne sert qu’une fois.</span><div class="deux"><button class="bouton" data-a="envoyer" data-lien="${esc(invitation.lien)}">Envoyer</button></div></div>` : ''}
      ${E.membres.map(m => `<div class="fiche">${bouille(m.id)}<div><b>${esc(m.nom)}</b>${m.id === E.moi ? '<div class="petit">C’est toi</div>' : ''}</div>${m.id === E.moi ? '' : `<button class="bouton calme" data-a="inviter" data-nom="${esc(m.nom)}">Nouveau lien</button><button class="bouton calme" data-a="sur" data-op="membre_retirer" data-id="${m.id}" data-retour="reglages">Retirer</button>`}</div>`).join('')}
      <form class="pile" data-f="inviter" novalidate><label class="champ">Inviter quelqu’un<span class="ligne"><input name="nom" maxlength="40" placeholder="Son prénom" autocomplete="off"><button class="bouton calme">Inviter</button></span></label>${boiteErreur}</form></div>
    <div class="pile"><h3>En direct</h3>
      <label class="case"><input type="checkbox" id="son"${sonVoulu() ? ' checked' : ''}> Prévenir par un son quand l’autre modifie</label>
      <p class="petit">Tu vois en direct ce que fait l’autre, sans rien lui envoyer ni le déranger. Personne n’est prévenu quand tu regardes.</p></div>
    <div class="pile" id="zone-appli"><h3>L’appli</h3>${zoneAppli}</div>
    <div class="pile"><button class="bouton calme" data-a="deconnexion">Me déconnecter de cet appareil</button></div><div class="fin"></div>`);
}
function feuilleJournal() {
  ouvrir('Derniers changements', `${journal(80)}<div class="fin"></div>`);
  if (neufs().length) changer('vu', { v: E.v }).catch(() => {});
}

/* ---- les gestes ---- */
const gestes = {
  recharger: () => location.reload(),
  fermer: () => fermer(),
  jeter: () => fermer(true),
  garder: () => erreur(''),
  piece: b => feuillePiece(b.dataset.id),
  tache: b => feuilleTache(b.dataset.id, b.dataset.piece),
  partager: feuillePartage,
  reglages: () => feuilleReglages(),
  journal: feuilleJournal,
  aller: b => document.getElementById(b.dataset.vers)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }),
  vite: b => { const x = PIECES.find(p => p[0] === b.dataset.nom); b.disabled = true; geste('piece', { cle: nouvelId(), nom: x[0], ico: x[1], c: x[2] }); },
  proposer: b => { const x = PIECES.find(p => p[0] === b.dataset.nom), n = $('[name=nom]', feuille); n.value = x[0]; $(`[name=ico][value=${x[1]}]`, feuille).checked = true; choisirCouleur(x[2]); sale = true; },
  bouger: async b => { if (await geste('piece_bouger', { id: b.dataset.id, sens: +b.dataset.sens })) { const r = E.pieces.findIndex(p => p.id === b.dataset.id); $('[data-sens="-1"]', feuille).disabled = r === 0; $('[data-sens="1"]', feuille).disabled = r === E.pieces.length - 1; dire(`Place ${r + 1} sur ${E.pieces.length}`); } },
  oter: b => { b.closest('.article').remove(); sale = true; additionner(); },
  // On coche tout de suite à l'écran, puis on prévient le site.
  cocher: b => { const avant = structuredClone(E), [t] = tache(b.dataset.id); t.statut = t.statut === 'fait' ? 'afaire' : 'fait'; t.par = E.moi; t.le = Math.floor((Date.now() + E.ecart) / 1000); dessiner(); geste('tache_statut', { id: t.id, statut: t.statut }, avant); },
  achete: b => { const avant = structuredClone(E), [t] = tache(b.dataset.tache), a = t.articles.find(x => x.id === b.dataset.id); a.achete = !a.achete; dessiner(); geste('article_achete', { tache: t.id, id: a.id, achete: a.achete }, avant); },
  supprimer: async b => {
    const { quoi, id } = b.dataset;
    b.disabled = true;
    try {
      const j = await changer(`${quoi}_supprimer`, { id });
      fermer(true);
      dire(quoi === 'piece' ? 'Pièce supprimée' : 'Tâche supprimée', { a: 'retablir', k: j.corbeille, texte: 'Annuler' });
    } catch (e) { b.disabled = false; erreur(e.message); }
  },
  retablir: async b => { taire(); if (await geste('retablir', { k: b.dataset.k })) { dire('C’est revenu'); if ($('.journal', feuille) && feuille.open) feuilleJournal(); } },
  envoyer: async b => {
    const url = b.dataset.lien;
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title: E.maison, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); dire('Lien copié, colle-le dans un message'); } catch { prompt('Copie ce lien :', url); }
  },
  sur: async b => { // un deuxième appui pour confirmer
    if (!b.dataset.pret) { const t = b.textContent; b.dataset.pret = 1; b.textContent = 'Vraiment ?'; b.classList.add('rouge'); setTimeout(() => { delete b.dataset.pret; b.textContent = t; b.classList.remove('rouge'); }, 3000); return; }
    if (await geste(b.dataset.op, { id: b.dataset.id })) gestes[b.dataset.retour]();
  },
  inviter: b => inviter(b.dataset.nom),
  installer: async b => {
    if (!aInstaller) return;
    b.disabled = true;
    aInstaller.prompt();
    const { outcome } = await aInstaller.userChoice.catch(() => ({}));
    aInstaller = null;
    if (outcome !== 'accepted') b.disabled = false;
    majReglages();
  },
  deconnexion: async () => { try { await appel('deconnexion'); } catch (e) { return dire(e.message); } history.replaceState(null, '', './'); sortir(); },
};
async function inviter(nom) { try { feuilleReglages((await appel('inviter', { nom })).invitation); } catch (e) { erreur(e.message); } }
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) gestes[b.dataset.a](b); });

feuille.addEventListener('input', e => {
  const f = e.target.form?.dataset.f;
  if (f === 'tache') additionner();
  if (f === 'piece' && e.target.name === 'nom' && !e.target.form.dataset.choisi) deviner(e.target.value);
  if (f === 'piece' && e.target.name === 'ico') e.target.form.dataset.choisi = 1;
  if (f === 'piece' && e.target.name === 'c') choisirCouleur(e.target.value);
});
// Entrée passe à la case suivante dans la liste d'achats, au lieu d'envoyer le formulaire.
feuille.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.closest('.article') || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const l = $$('.article input', feuille);
  const s = l[l.indexOf(e.target) + 1];
  s?.focus(); s?.select();
});

const envois = {
  async entrer(f) {
    const [r, c] = route(), d = Object.fromEntries(new FormData(f));
    const j = await appel(r === 'invitation=' ? 'entrer' : 'connexion', { code: c, nom: d.nom, mdp: d.mdp });
    if (r === 'invitation=') history.replaceState(null, '', './');
    recevoir(j);
    rafraichir();
  },
  async piece(f) {
    const d = new FormData(f), id = f.dataset.id;
    if (!d.get('nom').trim()) { $('[name=nom]', f).focus(); throw new Error('Donne un nom à la pièce.'); }
    const j = await changer('piece', { id, cle: f.dataset.cleNeuve, nom: d.get('nom'), ico: d.get('ico'), c: +d.get('c') });
    fermer(true);
    if (!id) location.hash = 'piece-' + j.id;
  },
  async tache(f, force = false) {
    const d = new FormData(f), articles = lireArticles();
    if (!d.get('nom').trim()) { $('[name=nom]', f).focus(); throw new Error('Dis ce qu’il y a à faire.'); }
    if (articles.some(a => Number.isNaN(a.prix) || Number.isNaN(a.qte))) { $('.article [aria-invalid=true]', f).focus(); throw new Error('Je ne comprends pas un des prix. Écris-le comme 12,50.'); }
    try {
      await changer('tache', { id: f.dataset.id, cle: f.dataset.cleNeuve, piece: f.dataset.piece, base: f.dataset.base ? +f.dataset.base : null, force, nom: d.get('nom'), desc: d.get('desc'), statut: d.get('statut'), articles: articles.map(({ l, ...a }) => a) });
    } catch (e) {
      const garder = t => `<button type="button" class="bouton" data-a="forcer">${t}</button>`;
      if (e.conflit) { await changer('etat').catch(() => {}); erreur(`${personne(e.conflit)?.nom || 'Quelqu’un'} vient de modifier cette tâche.`, `<button type="button" class="bouton" data-a="revoir">Voir sa version</button>${garder('Garder la mienne')}`); return; }
      if (e.disparu === 'tache') { await changer('etat').catch(() => {}); erreur('Cette tâche vient d’être supprimée.', garder('La remettre')); return; }
      throw e;
    }
    fermer(true);
  },
  async partage(f) { const d = new FormData(f); await changer('partage_creer', { nom: d.get('nom'), prix: d.has('prix') }); feuillePartage(); dire('Lien créé, tu peux l’envoyer'); },
  async maison(f) { await changer('maison', { nom: new FormData(f).get('nom') }); dire('C’est renommé'); },
  async inviter(f) { await inviter(new FormData(f).get('nom')); },
};
gestes.forcer = () => envoyer($('form[data-f=tache]', feuille), true);
gestes.revoir = () => feuilleTache($('form[data-f=tache]', feuille).dataset.id);

async function envoyer(f, ...plus) {
  const b = $('button:not([type=button])', f);
  if (b.disabled) return;
  b.disabled = true;
  erreur('', '', f);
  try { await envois[f.dataset.f](f, ...plus); }
  catch (e) { if (f.isConnected) erreur(e.message, '', f); else dire(e.message); }
  finally { b.disabled = false; }
}
document.addEventListener('submit', e => { e.preventDefault(); envoyer(e.target); });

/* ---- en route ---- */
let hauteur = 0, dernier = 'maison';
addEventListener('hashchange', () => {
  const [r] = route();
  if (r === 'voir=' || r === 'invitation=' || code) return location.reload();
  fermer(true);
  if (dernier === 'maison' && r !== 'maison') hauteur = ancienneHauteur;
  dessiner();
  scrollTo(0, r === 'maison' ? hauteur : 0);
  dernier = r === 'maison' ? 'maison' : 'piece';
});
let ancienneHauteur = 0;
addEventListener('scroll', () => { if (route()[0] === 'maison') ancienneHauteur = scrollY; }, { passive: true });

(async () => {
  const [r, c] = route();
  if (r === 'invitation=') return vueInvitation(c);
  if (r === 'voir=') code = c;
  dernier = r === 'maison' ? 'maison' : 'piece';
  try { recevoir(await appel(code ? 'voir' : 'etat', { code })); rafraichir(); }
  catch (e) {
    if (e.reseau || e.statut >= 500) return panne(e.message);
    if (code) return porteFermee(e.message);
    dessiner();
  }
})();

// L'appli garde sa coquille en mémoire : ouverture instantanée, même hors réseau, et moins de demandes au site.
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
