import { collectionDe, habitDe, LOOK_DEPART, LOOK_ELLE, lookValide, HABITS, piecesDe, prixDuJour } from './garderobe';
import type {
  Action, Carte, Entree, Etat, Evenement, Humeur, Icone, Look, Lot, Membre, ModeleCarte,
  Rarete, Reglages, Scene, Tache, Teinte, Tenue,
} from './types';

export const JOUR = 86_400_000;
export const TEINTES: Teinte[] = ['bleu', 'corail', 'jaune', 'vert'];
export const RARETES: Rarete[] = ['commune', 'rare', 'epique', 'legendaire'];
export const SCENES: Scene[] = ['foret', 'burger', 'resto', 'bain', 'film', 'lit', 'cadeau', 'joker'];
export const ICONES: Icone[] = [
  'balai', 'loque', 'assiette', 'casserole', 'linge', 'lit', 'canape', 'bain', 'coeur', 'poubelle',
  'fenetre', 'outil', 'papier', 'calcul', 'courrier', 'etoile',
];
export const BULLOJIS: { humeur: Humeur; nom: string; texte: string }[] = [
  { humeur: 'love', nom: 'Câlin', texte: 't’envoie un câlin' },
  { humeur: 'clin', nom: 'Merci', texte: 'te dit merci' },
  { humeur: 'wow', nom: 'Waouh', texte: 'n’en revient pas' },
  { humeur: 'dodo', nom: 'Dodo', texte: 'est à plat' },
  { humeur: 'grr', nom: 'Ton tour', texte: 'te rappelle que c’est ton tour' },
];
export const NOMS_RARETE: Record<Rarete, string> = {
  commune: 'Commune', rare: 'Rare', epique: 'Épique', legendaire: 'Légendaire',
};
export const BONUS_NIVEAU = 20;
export const BONUS_DEFI = 15;
/** Le premier à ce nombre de tâches dans la journée gagne le défi du jour. */
export const GESTES_DEFI = 3;

/** Erreur à montrer telle quelle à la personne. */
export class Refus extends Error {}

export interface Contexte {
  moi: string;
  maintenant: number;
  id: () => string;
  /** Nombre dans [0, 1[. */
  hasard: () => number;
}
type Carnet = Pick<Contexte, 'maintenant' | 'id'>;

// ---- Dates, toujours à l'heure de Paris
const formatJour = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
});
const formatHeure = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export const dateDe = (t: number) => formatJour.format(t);
export const moisDe = (t: number) => dateDe(t).slice(0, 7);
export const heureDe = (t: number) => formatHeure.format(t);
/** Nombre de jours calendaires entre deux instants. */
export function joursEntre(a: number, b: number) {
  return Math.round((Date.parse(dateDe(b)) - Date.parse(dateDe(a))) / JOUR);
}
export const joursRestantsDeLaSemaine = (t: number) => 6 - ((new Date(dateDe(t) + 'T00:00:00Z').getUTCDay() + 6) % 7);
/** Lundi de la semaine en cours, au format AAAA-MM-JJ. */
export function semaineDe(t: number) {
  const d = new Date(dateDe(t) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// ---- Niveaux
export const xpPourMonter = (niveau: number) => 40 + 8 * (niveau - 1);
export function niveauDe(xp: number) {
  let niveau = 1;
  let reste = xp;
  while (reste >= xpPourMonter(niveau)) reste -= xpPourMonter(niveau++);
  return { niveau, acquis: reste, requis: xpPourMonter(niveau) };
}

// ---- Le chemin : tous les 100 points, un bon au hasard dans la boîte
export const PAS = 100;
/** Le septième palier ouvre le coffre (deux bons), puis un nouveau chemin commence. */
export const PALIERS_PAR_CHEMIN = 7;
/** Total de points du n-ième palier, à partir de 0, tous chemins confondus. */
export const seuilDe = (n: number) => PAS * (n + 1);
export const bonsDe = (n: number) => (n % PALIERS_PAR_CHEMIN === PALIERS_PAR_CHEMIN - 1 ? 2 : 1);

const PAQUET_DEPART: [ModeleCarte, number][] = [
  [{ titre: 'Resto en amoureux', detail: 'On se fait servir', rarete: 'legendaire', scene: 'resto', euros: 35 }, 1],
  [{ titre: 'Un McDo', detail: 'Et personne ne cuisine', rarete: 'epique', scene: 'burger', euros: 15 }, 1],
  [{ titre: 'Un chinois', detail: 'À emporter ou sur place', rarete: 'epique', scene: 'resto', euros: 20 }, 1],
  [{ titre: 'Soirée pizza', detail: 'Tu choisis la garniture', rarete: 'epique', scene: 'cadeau', euros: 15 }, 1],
  [{ titre: 'Massage', detail: 'Vingt minutes, sans négocier', rarete: 'epique', scene: 'bain', euros: 0 }, 1],
  [{ titre: 'Ton plat préféré', detail: 'L’autre se met aux fourneaux', rarete: 'epique', scene: 'resto', euros: 0 }, 1],
  [{ titre: 'Petit-déj au lit', detail: 'Servi avec le sourire', rarete: 'rare', scene: 'lit', euros: 0 }, 2],
  [{ titre: 'Grasse mat’', detail: 'Personne ne te réveille', rarete: 'rare', scene: 'lit', euros: 0 }, 2],
  [{ titre: 'Bain tranquille', detail: 'Une heure rien qu’à toi', rarete: 'rare', scene: 'bain', euros: 0 }, 1],
  [{ titre: 'Joker coup de main', detail: 'L’autre fait une tâche à ta place', rarete: 'rare', scene: 'joker', euros: 0 }, 2],
  [{ titre: 'Un bouquet de fleurs', detail: 'Sans attendre la Saint-Valentin', rarete: 'rare', scene: 'foret', euros: 10 }, 1],
  [{ titre: 'Croissants du matin', detail: 'L’autre va à la boulangerie', rarete: 'rare', scene: 'cadeau', euros: 5 }, 1],
  [{ titre: 'Massage des pieds', detail: 'Dix minutes sur le canapé', rarete: 'rare', scene: 'bain', euros: 0 }, 1],
  [{ titre: 'Sieste sans bruit', detail: 'L’autre veille au calme', rarete: 'commune', scene: 'lit', euros: 0 }, 1],
  [{ titre: 'Un mot doux', detail: 'Écrit à la main, à trouver', rarete: 'commune', scene: 'cadeau', euros: 0 }, 2],
  [{ titre: 'Câlin sur demande', detail: 'Quand tu veux, où tu veux', rarete: 'commune', scene: 'lit', euros: 0 }, 2],
  [{ titre: 'Soirée film', detail: 'Plaid et téléphones rangés', rarete: 'commune', scene: 'film', euros: 0 }, 2],
  [{ titre: 'Maître du programme', detail: 'La télécommande est à toi', rarete: 'commune', scene: 'film', euros: 0 }, 1],
  [{ titre: 'Dessert au choix', detail: 'Tu choisis, l’autre prépare', rarete: 'commune', scene: 'cadeau', euros: 0 }, 2],
  [{ titre: 'Balade à deux', detail: 'Où tu veux', rarete: 'commune', scene: 'foret', euros: 0 }, 2],
];

const TACHES_DEPART: [string, Icone, number, number][] = [
  ['Faire à manger', 'casserole', 20, 1],
  ['La vaisselle', 'assiette', 15, 1],
  ['Faire le lit', 'lit', 5, 1],
  ['Ranger le salon', 'canape', 10, 1],
  ['Laver Alice', 'coeur', 20, 2],
  ['Coup de balai', 'balai', 10, 2],
  ['Nettoyer la cuisine', 'assiette', 20, 2],
  ['Le linge, de A à Z', 'linge', 30, 3],
  ['Sortir les poubelles', 'poubelle', 10, 3],
  ['Courrier', 'courrier', 10, 3],
  ['Passer la loque', 'loque', 25, 7],
  ['Salle de bain et WC', 'bain', 35, 7],
  ['Papiers', 'papier', 25, 7],
  ['Comptabilité', 'calcul', 40, 14],
  ['Les vitres', 'fenetre', 50, 30],
  ['Travaux', 'outil', 80, 0],
];

export const REGLAGES_DEPART: Reglages = {
  budget: 60, plafond: 120, nuitTranquille: true, rappelSoir: true,
};
const BORNES: Partial<Record<keyof Reglages, [number, number]>> = {
  budget: [0, 2000], plafond: [30, 1000],
};

export function nouvelEtat(id: string, ctx: Omit<Contexte, 'moi'>): Etat {
  const modele: Lot[] = PAQUET_DEPART.map(([c, nombre]) => ({ ...c, nombre, id: ctx.id() }));
  return {
    version: 1, id, membres: [], journal: [], cartes: [],
    taches: TACHES_DEPART.map(([nom, icone, points, rythme]) => ({ id: ctx.id(), nom, icone, points, rythme, dernier: null })),
    modele, paquet: { mois: moisDe(ctx.maintenant), lots: structuredClone(modele) },
    frise: { points: {}, paliers: {} }, semaine: { debut: semaineDe(ctx.maintenant), points: {} }, palmares: [], calendrier: {},
    jour: { date: dateDe(ctx.maintenant), points: {}, bulles: {}, gestes: {}, duel: null },
    reglages: { ...REGLAGES_DEPART },
  };
}

export function ajouterMembre(etat: Etat, nom: string, teinte: Teinte, ctx: Omit<Contexte, 'moi'>, look: Look = LOOK_DEPART): Membre {
  if (etat.membres.length >= 2) throw new Refus('Vous êtes déjà deux dans cette maison.');
  if (etat.membres.some((m) => m.nom.toLowerCase() === texte(nom, 14, 'Le nom').toLowerCase()))
    throw new Refus('Ce nom est déjà pris.');
  const membre: Membre = {
    id: ctx.id(), nom: texte(nom, 14, 'Le nom'), teinte: parmi(teinte, TEINTES),
    look: unLook(look), tenue: {}, habits: [], niveauVu: 1,
    xp: 0, bulles: 0, aGratter: 1, demande: false,
    serie: { jours: 0, record: 0, dernierJour: '' }, faites: {}, dernierGeste: ctx.maintenant,
  };
  etat.membres.push(membre);
  noter(etat, ctx, { membre: membre.id, type: 'arrivee', texte: `${membre.nom} rejoint la maison` });
  return membre;
}

// ---- Vérifications
function texte(v: unknown, max: number, quoi: string) {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!t) throw new Refus(`${quoi} est vide.`);
  if (t.length > max) throw new Refus(`${quoi} est trop long (${max} caractères au plus).`);
  return t;
}
function entier(v: unknown, min: number, max: number, quoi: string) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw new Refus(`${quoi} doit être entre ${min} et ${max}.`);
  return v;
}
function parmi<T>(v: T, liste: readonly T[]): T {
  if (!liste.includes(v)) throw new Refus('Choix inconnu.');
  return v;
}
function unLook(l: unknown): Look {
  const look = lookValide(l);
  if (!look) throw new Refus('Cette allure n’existe pas.');
  return look;
}
function modeleValide(c: ModeleCarte): ModeleCarte {
  return {
    titre: texte(c?.titre, 28, 'Le titre'), detail: texte(c?.detail, 60, 'Le détail'),
    rarete: parmi(c.rarete, RARETES), scene: parmi(c.scene, SCENES), euros: entier(c.euros, 0, 2000, 'Le montant'),
  };
}

function noter(etat: Etat, ctx: Carnet, e: Omit<Entree, 'id' | 'quand'>) {
  etat.journal.unshift({ id: ctx.id(), quand: ctx.maintenant, ...e });
  etat.journal.length = Math.min(etat.journal.length, 150);
}

// ---- Lecture
/** Points de la semaine en cours. */
export const pointsDe = (etat: Etat, id: string) => etat.semaine.points[id] ?? 0;
/** Points depuis le début. */
export const totalDe = (etat: Etat, id: string) => etat.frise.points[id] ?? 0;
export const autreDe = (etat: Etat, moi: string) => etat.membres.find((m) => m.id !== moi) ?? null;

/** Argent engagé ce mois-ci. Une carte refusée ne compte pas. */
export function budgetRestant(etat: Etat, t: number) {
  const engage = etat.cartes
    .filter((c) => c.statut !== 'refusee' && moisDe(c.cree) === moisDe(t))
    .reduce((s, c) => s + c.euros, 0);
  return Math.max(0, etat.reglages.budget - engage);
}
/** 0 ou moins = à faire aujourd'hui. null = à la demande. */
export function echeance(tache: Tache, t: number): number | null {
  if (!tache.rythme) return null;
  return tache.dernier ? tache.rythme - joursEntre(tache.dernier.quand, t) : 0;
}
export const expiree = (c: Carte, t: number) => c.statut === 'active' && c.expire < t;
export const enDort = (m: Membre, t: number) => joursEntre(m.dernierGeste, t) >= 7;

// ---- Passage du temps
/** Remet à zéro ce qui dépend du jour et du mois. Renvoie true si quelque chose a changé. */
export function rafraichir(etat: Etat, t: number): boolean {
  let change = false;
  // Les parties commencées avant la boutique reçoivent une allure et les cadeaux des niveaux déjà passés.
  etat.membres.forEach((m, i) => {
    if (m.look) return;
    const { niveau } = niveauDe(m.xp);
    const habits = HABITS.filter((h) => h.niveau && h.niveau <= niveau).map((h) => h.id);
    Object.assign(m, { look: { ...(i ? LOOK_ELLE : LOOK_DEPART) }, tenue: {}, habits, niveauVu: niveau });
    delete (m as { chapeau?: unknown }).chapeau;
    change = true;
  });
  // Les premières parties parlaient de « corvée » et de « duel » : on garde la partie, on change les mots.
  for (const l of [etat.modele, etat.paquet.lots, etat.cartes]) for (const c of l) if (c.titre === 'Joker corvée') { c.titre = 'Joker coup de main'; change = true; }
  for (const e of etat.journal) {
    const neuf = e.texte.replace('Joker corvée', 'Joker coup de main').replace(/ le duel du jour$/, ' le défi du jour');
    if (neuf !== e.texte) { e.texte = neuf; change = true; }
  }
  if (etat.jour.date !== dateDe(t)) {
    etat.jour = { date: dateDe(t), points: {}, bulles: {}, gestes: {}, duel: null };
    const limite = dateDe(t - 366 * JOUR);
    for (const d of Object.keys(etat.calendrier)) if (d < limite) delete etat.calendrier[d];
    change = true;
  }
  const mois = moisDe(t);
  const debut = semaineDe(t);
  if (etat.semaine.debut !== debut) { cloreLaSemaine(etat, t); etat.semaine = { debut, points: {} }; change = true; }
  if (etat.paquet.mois !== mois) { etat.paquet = { mois, lots: structuredClone(etat.modele) }; change = true; }
  // On garde les cartes actives, et les anciennes pendant deux mois (le budget du mois en dépend).
  const garde = etat.cartes.filter((c) => (['active', 'attente', 'demandee'].includes(c.statut) ? c.expire : c.cree) > t - 62 * JOUR);
  if (garde.length !== etat.cartes.length) { etat.cartes = garde; change = true; }
  return change;
}

// ---- Gains
function donnerBulles(m: Membre, n: number) { m.bulles += n; }

function creerCarte(etat: Etat, ctx: Carnet, modele: ModeleCarte, plus: Partial<Carte> & Pick<Carte, 'origine' | 'proprietaire'>): Carte {
  const { titre, detail, rarete, scene, euros } = modele;
  const carte: Carte = {
    titre, detail, rarete, scene, euros, id: ctx.id(), statut: 'active',
    cree: ctx.maintenant, expire: ctx.maintenant + 30 * JOUR, ...plus,
  };
  etat.cartes.unshift(carte);
  return carte;
}

function donnerBons(etat: Etat, ctx: Contexte, m: Membre, evts: Evenement[]) {
  for (;;) {
    const n = etat.frise.paliers[m.id] ?? 0;
    const seuil = seuilDe(n);
    if (totalDe(etat, m.id) < seuil) return;
    etat.frise.paliers[m.id] = n + 1;
    const bons = bonsDe(n);
    m.aGratter += bons;
    etat.calendrier[dateDe(ctx.maintenant)][m.id].bons += bons;
    noter(etat, ctx, { membre: m.id, type: 'palier', texte: `${m.nom} atteint ${seuil.toLocaleString('fr-FR')} points et gagne ${bons > 1 ? `${bons} bons` : 'un bon'}` });
    evts.push({ type: 'palier', membre: m.id, seuil, bons });
  }
}

/** Le lundi : la personne en tête de la semaine passée gagne une demande personnelle. */
function cloreLaSemaine(etat: Etat, t: number) {
  const { debut, points } = etat.semaine;
  const tete = Math.max(0, ...etat.membres.map((m) => pointsDe(etat, m.id)));
  const gagnants = etat.membres.length > 1 && tete ? etat.membres.filter((m) => pointsDe(etat, m.id) === tete) : [];
  for (const m of etat.membres) m.demande = gagnants.includes(m);
  if (!gagnants.length) return;
  let n = 0;
  // Les deux téléphones font ce calcul chacun de leur côté : mêmes identifiants partout.
  const ctx: Carnet = { maintenant: t, id: () => `semaine-${debut}-${n++}` };
  for (const m of gagnants) noter(etat, ctx, { membre: m.id, type: 'champion', texte: `${m.nom} gagne la semaine avec ${tete} points` });
  etat.palmares.unshift({ debut, points, gagnants: gagnants.map((m) => m.id) });
  etat.palmares.length = Math.min(etat.palmares.length, 26);
}

/** Au-delà, le calendrier compte les points sans noter le nom des tâches. */
const FAITS_MAX = 40;

function gagner(etat: Etat, ctx: Contexte, m: Membre, geste: { nom: string; points: number; tache?: Tache }, evts: Evenement[]) {
  const { points } = geste;
  // Le plafond limite les bulles et l'XP. La semaine et le total, eux, comptent tout le travail.
  const deja = etat.jour.bulles[m.id] ?? 0;
  const bulles = Math.max(0, Math.min(points, etat.reglages.plafond - deja));
  const aujourdhui = dateDe(ctx.maintenant);

  etat.jour.bulles[m.id] = deja + bulles;
  etat.jour.points[m.id] = (etat.jour.points[m.id] ?? 0) + points;
  etat.jour.gestes[m.id] = (etat.jour.gestes[m.id] ?? 0) + 1;
  etat.semaine.points[m.id] = pointsDe(etat, m.id) + points;
  etat.frise.points[m.id] = totalDe(etat, m.id) + points;
  const journee = (etat.calendrier[aujourdhui] ??= {})[m.id] ??= { points: 0, faits: [], bons: 0 };
  journee.points += points;
  if (journee.faits.length < FAITS_MAX) journee.faits.push(geste.nom);
  m.xp += bulles;
  donnerBulles(m, bulles);
  m.dernierGeste = ctx.maintenant;
  if (m.serie.dernierJour !== aujourdhui) {
    const hier = new Date(Date.parse(aujourdhui) - JOUR).toISOString().slice(0, 10);
    m.serie.jours = m.serie.dernierJour === hier ? m.serie.jours + 1 : 1;
    m.serie.record = Math.max(m.serie.record, m.serie.jours);
    m.serie.dernierJour = aujourdhui;
  }
  const entree: Omit<Entree, 'id' | 'quand'> = { membre: m.id, type: 'tache', texte: geste.nom, points, bulles };
  if (geste.tache) {
    entree.tacheId = geste.tache.id;
    entree.avant = geste.tache.dernier;
    m.faites[geste.tache.id] = (m.faites[geste.tache.id] ?? 0) + 1;
    geste.tache.dernier = { quand: ctx.maintenant, membre: m.id };
  }
  noter(etat, ctx, entree);
  evts.push({ type: 'gain', membre: m.id, points, bulles, texte: geste.nom });

  donnerBons(etat, ctx, m, evts);

  if (!etat.jour.duel && etat.membres.length === 2 && etat.jour.gestes[m.id] >= GESTES_DEFI) {
    etat.jour.duel = m.id;
    donnerBulles(m, BONUS_DEFI);
    noter(etat, ctx, { membre: m.id, type: 'duel', texte: `${m.nom} gagne le défi du jour` });
    evts.push({ type: 'duel', membre: m.id });
  }
  const { niveau } = niveauDe(m.xp);
  if (niveau > m.niveauVu) {
    donnerBulles(m, BONUS_NIVEAU * (niveau - m.niveauVu));
    const gagnes = HABITS.filter((h) => h.niveau && h.niveau > m.niveauVu && h.niveau <= niveau && !m.habits.includes(h.id));
    m.niveauVu = niveau;
    for (const h of gagnes) { m.habits.push(h.id); m.tenue[h.place] = h.id; }
    noter(etat, ctx, { membre: m.id, type: 'niveau', texte: `${m.nom} passe niveau ${niveau}` });
    evts.push({ type: 'niveau', membre: m.id, niveau, habits: gagnes.map((h) => h.id) });
  }
}

/** Range un habit dans la garde-robe et ouvre le trésor si la collection est complète. */
function ranger(etat: Etat, ctx: Contexte, m: Membre, id: string, evts: Evenement[]) {
  m.habits.push(id);
  const c = collectionDe(habitDe(id)!.collection);
  if (!c) return;
  const { pieces, tresor } = piecesDe(c.id);
  if (!tresor || m.habits.includes(tresor.id) || !pieces.every((p) => m.habits.includes(p.id))) return;
  m.habits.push(tresor.id);
  noter(etat, ctx, { membre: m.id, type: 'habit', texte: `${m.nom} complète la collection « ${c.nom} »` });
  evts.push({ type: 'collection', membre: m.id, id: c.id, tresor: tresor.id });
}

function payer(m: Membre, prix: number) {
  if (m.bulles < prix) throw new Refus(`Il te manque ${prix - m.bulles} bulles.`);
  m.bulles -= prix;
}

/** Un bon non validé revient à son propriétaire, avec au moins une semaine pour le reproposer. */
function rendreBon(c: Carte, t: number) { c.statut = 'active'; c.expire = Math.max(c.expire, t + 7 * JOUR); }

// ---- Actions
/** Applique une action sur l'état. Lève Refus, sans rien modifier, si elle n'est pas permise. */
export function appliquer(etat: Etat, action: Action, ctx: Contexte): Evenement[] {
  const evts: Evenement[] = [];
  rafraichir(etat, ctx.maintenant);
  const moi = etat.membres.find((m) => m.id === ctx.moi);
  if (!moi) throw new Refus('Tu ne fais pas partie de cette maison.');
  const autre = autreDe(etat, moi.id);
  const trouver = <T extends { id: string }>(l: T[], id: string, quoi: string): T => {
    const x = l.find((e) => e.id === id);
    if (!x) throw new Refus(`${quoi} n’existe plus.`);
    return x;
  };

  switch (action.type) {
    case 'tache.faire': {
      const tache = trouver(etat.taches, action.id, 'Cette tâche');
      if (tache.dernier && ctx.maintenant - tache.dernier.quand < 60_000) throw new Refus('C’est déjà noté.');
      gagner(etat, ctx, moi, { nom: tache.nom, points: tache.points, tache }, evts);
      break;
    }
    case 'tache.imprevu': {
      const nom = texte(action.nom, 40, 'Le nom');
      gagner(etat, ctx, moi, { nom, points: entier(action.points, 5, 80, 'Les points') }, evts);
      break;
    }
    case 'tache.ajouter':
    case 'tache.modifier': {
      const valeurs = {
        nom: texte(action.nom, 40, 'Le nom'), icone: parmi(action.icone, ICONES),
        points: entier(action.points, 5, 200, 'Les points'), rythme: entier(action.rythme, 0, 365, 'Le rythme'),
      };
      if (action.type === 'tache.modifier') {
        Object.assign(trouver(etat.taches, action.id, 'Cette tâche'), valeurs);
      } else {
        if (etat.taches.length >= 60) throw new Refus('Soixante tâches, c’est déjà beaucoup.');
        etat.taches.push({ id: ctx.id(), dernier: null, ...valeurs });
      }
      break;
    }
    case 'tache.supprimer':
      trouver(etat.taches, action.id, 'Cette tâche');
      etat.taches = etat.taches.filter((t) => t.id !== action.id);
      break;
    case 'geste.annuler': {
      const e = trouver(etat.journal, action.id, 'Ce geste');
      if (e.type !== 'tache' || e.membre !== moi.id) throw new Refus('Tu ne peux annuler que tes propres tâches.');
      if (dateDe(e.quand) !== dateDe(ctx.maintenant)) throw new Refus('Trop tard : on n’annule que le jour même.');
      const { points = 0, bulles = 0 } = e;
      const moins = (compte: Record<string, number>, n: number) => Math.max(0, (compte[moi.id] ?? 0) - n);
      const gestes = moins(etat.jour.gestes, 1);
      // Un défi gagné avec une tâche annulée ne l'est plus.
      const defiPerdu = etat.jour.duel === moi.id && gestes < GESTES_DEFI;
      const rendre = bulles + (defiPerdu ? BONUS_DEFI : 0);
      if (moi.bulles < rendre) throw new Refus('Tu as déjà dépensé ces bulles.');
      moi.bulles -= rendre;
      moi.xp = Math.max(0, moi.xp - bulles);
      etat.jour.bulles[moi.id] = moins(etat.jour.bulles, bulles);
      etat.jour.points[moi.id] = moins(etat.jour.points, points);
      etat.jour.gestes[moi.id] = gestes;
      etat.frise.points[moi.id] = moins(etat.frise.points, points);
      etat.semaine.points[moi.id] = moins(etat.semaine.points, points);
      const date = dateDe(e.quand); const journee = etat.calendrier[date]?.[moi.id];
      if (journee) {
        journee.points = Math.max(0, journee.points - points);
        const i = journee.faits.lastIndexOf(e.texte);
        if (i >= 0) journee.faits.splice(i, 1);
        if (!journee.faits.length) delete etat.calendrier[date][moi.id];
        if (!Object.keys(etat.calendrier[date]).length) delete etat.calendrier[date];
      }
      if (defiPerdu) {
        etat.jour.duel = null;
        etat.journal = etat.journal.filter((x) => x.type !== 'duel' || dateDe(x.quand) !== dateDe(ctx.maintenant));
      }
      const tache = etat.taches.find((t) => t.id === e.tacheId);
      if (tache) {
        moi.faites[tache.id] = Math.max(0, (moi.faites[tache.id] ?? 0) - 1);
        if (tache.dernier?.quand === e.quand) tache.dernier = e.avant ?? null;
      }
      etat.journal = etat.journal.filter((x) => x.id !== e.id);
      break;
    }
    case 'bon.gratter': {
      if (!moi.aGratter) throw new Refus(`Il te faut un nouveau palier : tous les ${PAS} points.`);
      const jouables = () => etat.paquet.lots.filter((l) => l.nombre > 0 && l.euros <= budgetRestant(etat, ctx.maintenant));
      // Une boîte vide se remplit aussitôt : un palier donne toujours un bon.
      if (!jouables().length) etat.paquet.lots = structuredClone(etat.modele);
      const lots = jouables();
      const total = lots.reduce((s, l) => s + l.nombre, 0);
      if (!total) throw new Refus('La boîte est vide. Ajoutez un bon dedans.');
      moi.aGratter--;
      let n = Math.floor(ctx.hasard() * total);
      const lot = lots.find((l) => (n -= l.nombre) < 0)!;
      lot.nombre--;
      const carte = creerCarte(etat, ctx, lot, { origine: 'palier', proprietaire: moi.id });
      noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} gagne « ${carte.titre} »` });
      evts.push({ type: 'carte', membre: moi.id, carte });
      break;
    }
    case 'paquet.ajouter': {
      if (etat.modele.length >= 40) throw new Refus('La boîte a déjà quarante bons différents.');
      const lot: Lot = { ...modeleValide(action.carte), nombre: entier(action.nombre, 1, 20, 'Le nombre'), id: ctx.id() };
      etat.modele.push(lot);
      etat.paquet.lots.push({ ...lot });
      break;
    }
    case 'paquet.nombre': {
      const lot = trouver(etat.modele, action.id, 'Ce bon');
      const nombre = entier(action.nombre, 0, 20, 'Le nombre');
      const ecart = nombre - lot.nombre;
      lot.nombre = nombre;
      const restant = etat.paquet.lots.find((l) => l.id === lot.id);
      if (restant) restant.nombre = Math.max(0, Math.min(nombre, restant.nombre + ecart));
      else etat.paquet.lots.push({ ...lot });
      if (!nombre) {
        etat.modele = etat.modele.filter((l) => l.id !== lot.id);
        etat.paquet.lots = etat.paquet.lots.filter((l) => l.id !== lot.id);
      }
      break;
    }
    case 'demande.faire': {
      if (!autre) throw new Refus('Il n’y a encore personne à qui demander.');
      if (!moi.demande) throw new Refus('La demande est pour la personne qui gagne la semaine.');
      const carte = modeleValide({
        titre: action.titre, detail: String(action.detail ?? '').trim() || 'Gagnée en finissant en tête', rarete: 'legendaire', scene: action.scene, euros: action.euros,
      });
      if (carte.euros > budgetRestant(etat, ctx.maintenant)) throw new Refus('Le budget du mois ne suffit plus.');
      moi.demande = false;
      const c = creerCarte(etat, ctx, carte, { origine: 'demande', proprietaire: moi.id, statut: 'attente' });
      noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} demande « ${c.titre} »` });
      evts.push({ type: 'accord', membre: moi.id, carte: c });
      break;
    }
    case 'carte.repondre': {
      const c = trouver(etat.cartes, action.id, 'Ce bon');
      if (c.statut !== 'attente') throw new Refus('La réponse est déjà donnée.');
      if (c.proprietaire === moi.id) throw new Refus('C’est à l’autre de répondre.');
      const demandeur = etat.membres.find((m) => m.id === c.proprietaire);
      c.statut = action.oui ? 'active' : 'refusee';
      // Refusée : la demande n'est pas perdue, on en propose une autre.
      if (!action.oui && demandeur) demandeur.demande = true;
      noter(etat, ctx, {
        membre: moi.id, type: 'carte',
        texte: action.oui ? `${moi.nom} dit oui à « ${c.titre} »` : `${moi.nom} ne veut pas de « ${c.titre} »`,
      });
      evts.push({ type: 'reponse', membre: moi.id, carte: c, oui: !!action.oui });
      break;
    }
    case 'carte.reprendre': {
      const c = trouver(etat.cartes, action.id, 'Ce bon');
      if (c.proprietaire !== moi.id) throw new Refus('Ce bon n’est pas à toi.');
      if (c.statut !== 'demandee') throw new Refus('La réponse est déjà donnée.');
      rendreBon(c, ctx.maintenant);
      break;
    }
    case 'carte.valider': {
      const c = trouver(etat.cartes, action.id, 'Ce bon');
      if (c.proprietaire === moi.id) throw new Refus('C’est à l’autre de valider.');
      if (c.statut !== 'demandee') throw new Refus('Ce bon n’attend plus ta réponse.');
      if (action.oui) c.statut = 'utilisee'; else rendreBon(c, ctx.maintenant);
      noter(etat, ctx, { membre: moi.id, type: 'carte', texte: action.oui ? `${moi.nom} valide « ${c.titre} »` : `${moi.nom} dit « pas maintenant » pour « ${c.titre} »` });
      evts.push({ type: 'validee', membre: moi.id, carte: c, oui: !!action.oui });
      break;
    }
    case 'carte.utiliser':
    case 'carte.offrir': {
      const c = trouver(etat.cartes, action.id, 'Ce bon');
      if (c.proprietaire !== moi.id) throw new Refus('Ce bon n’est pas à toi.');
      if (c.statut !== 'active') throw new Refus('Ce bon n’est pas utilisable.');
      if (expiree(c, ctx.maintenant)) throw new Refus('Ce bon a expiré.');
      if (action.type === 'carte.utiliser') {
        // Seul à la maison, personne ne peut valider : le bon sert tout de suite.
        c.statut = autre ? 'demandee' : 'utilisee';
        noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} ${autre ? 'veut utiliser' : 'utilise'} « ${c.titre} »` });
        if (autre) evts.push({ type: 'aValider', membre: moi.id, carte: c });
      } else {
        if (!autre) throw new Refus('Il n’y a encore personne à qui l’offrir.');
        c.proprietaire = autre.id;
        noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} offre « ${c.titre} » à ${autre.nom}` });
        evts.push({ type: 'offerte', de: moi.id, a: autre.id, carte: c });
      }
      break;
    }
    case 'bulloji': {
      const s = BULLOJIS.find((x) => x.humeur === action.humeur);
      if (!s) throw new Refus('Bulloji inconnu.');
      if (!autre) throw new Refus('Invite d’abord l’autre.');
      const dernier = etat.journal.find((e) => e.type === 'bulloji' && e.membre === moi.id);
      if (dernier && ctx.maintenant - dernier.quand < 3000) throw new Refus('Doucement, il est déjà parti.');
      noter(etat, ctx, { membre: moi.id, type: 'bulloji', texte: `${moi.nom} ${s.texte}`, humeur: s.humeur });
      evts.push({ type: 'bulloji', de: moi.id, humeur: s.humeur });
      break;
    }
    case 'membre.modifier': {
      const nom = action.nom === undefined ? moi.nom : texte(action.nom, 14, 'Le nom');
      const teinte = action.teinte === undefined ? moi.teinte : parmi(action.teinte, TEINTES);
      const look = action.look === undefined ? moi.look : unLook(action.look);
      if (autre && autre.nom.toLowerCase() === nom.toLowerCase()) throw new Refus('Ce nom est déjà pris.');
      Object.assign(moi, { nom, teinte, look });
      break;
    }
    case 'habit.acheter': {
      const h = habitDe(action.id);
      if (!h) throw new Refus('Cet habit n’existe pas.');
      if (h.niveau) throw new Refus(`Cet habit s’offre au niveau ${h.niveau}.`);
      if (h.tresor) throw new Refus('C’est un trésor : complète la collection pour le gagner.');
      if (action.cadeau && !autre) throw new Refus('Il n’y a encore personne à qui l’offrir.');
      const pour = action.cadeau ? autre! : moi;
      if (pour.habits.includes(h.id)) throw new Refus(action.cadeau ? `${pour.nom} l’a déjà.` : 'Tu l’as déjà.');
      payer(moi, prixDuJour(h, etat.id, dateDe(ctx.maintenant)));
      if (action.cadeau) {
        noter(etat, ctx, { membre: moi.id, type: 'habit', texte: `${moi.nom} offre « ${h.nom} » à ${pour.nom}` });
        evts.push({ type: 'habitOffert', de: moi.id, a: pour.id, id: h.id });
      } else {
        moi.tenue[h.place] = h.id;
        evts.push({ type: 'habit', membre: moi.id, id: h.id });
      }
      ranger(etat, ctx, pour, h.id, evts);
      break;
    }
    case 'habit.porter': {
      if (action.id === null) { delete moi.tenue[action.place]; break; }
      const h = habitDe(action.id);
      if (!h || !moi.habits.includes(h.id)) throw new Refus('Cet habit n’est pas dans ta garde-robe.');
      moi.tenue[h.place] = h.id;
      break;
    }
    case 'tenue.mettre': {
      const tenue: Tenue = {};
      for (const id of Object.values(action.tenue ?? {})) {
        const h = habitDe(id);
        if (!h || !moi.habits.includes(h.id)) throw new Refus('Cet habit n’est pas dans ta garde-robe.');
        tenue[h.place] = h.id;
      }
      moi.tenue = tenue;
      break;
    }
    case 'reglages.modifier': {
      const neuf = { ...etat.reglages };
      for (const [cle, valeur] of Object.entries(action.reglages ?? {})) {
        if (!Object.hasOwn(REGLAGES_DEPART, cle)) throw new Refus('Réglage inconnu.');
        const bornes = BORNES[cle as keyof Reglages];
        if (bornes) entier(valeur, bornes[0], bornes[1], 'Cette valeur');
        else if (typeof valeur !== 'boolean') throw new Refus('Réglage invalide.');
        (neuf as Record<string, unknown>)[cle] = valeur;
      }
      etat.reglages = neuf;
      break;
    }
    default:
      throw new Refus('Action inconnue.');
  }
  return evts;
}
