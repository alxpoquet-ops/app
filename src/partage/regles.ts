import { collectionDe, habitDe, LOOK_DEPART, LOOK_ELLE, lookValide, HABITS, piecesDe, prixDuJour } from './garderobe';
import type {
  Action, Carte, Entree, Etat, Evenement, Humeur, Icone, Look, Lot, Membre, ModeleCarte,
  Rarete, Reglages, Scene, Tache, Teinte, Voeu,
} from './types';

export const JOUR = 86_400_000;
export const TEINTES: Teinte[] = ['bleu', 'corail', 'jaune', 'vert'];
export const RARETES: Rarete[] = ['commune', 'rare', 'epique', 'legendaire'];
export const SCENES: Scene[] = ['foret', 'burger', 'resto', 'bain', 'film', 'lit', 'cadeau', 'joker'];
export const ICONES: Icone[] = [
  'balai', 'loque', 'assiette', 'casserole', 'linge', 'lit', 'canape', 'bain', 'coeur', 'poubelle',
  'fenetre', 'outil', 'papier', 'calcul', 'courrier', 'etoile',
];
export const SLIMOJIS: { humeur: Humeur; nom: string; texte: string }[] = [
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
export const GESTES_DEFI = 2;

/** Erreur à montrer telle quelle à la personne. */
export class Refus extends Error {}

export interface Contexte {
  moi: string;
  maintenant: number;
  id: () => string;
  /** Nombre dans [0, 1[. */
  hasard: () => number;
}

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
export function joursRestantsDuMois(t: number) {
  const [a, m, j] = dateDe(t).split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate() - j;
}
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

// ---- Frise du mois
export interface Palier {
  part: number;
  nom: string;
  icone: 'bulle' | 'pioche' | 'film' | 'joker' | 'burger' | 'coffre';
}
export const PALIERS: Palier[] = [
  { part: 0.1, nom: '15 bulles chacun', icone: 'bulle' },
  { part: 0.2, nom: '1 pioche gratuite chacun', icone: 'pioche' },
  { part: 0.35, nom: 'Soirée film', icone: 'film' },
  { part: 0.5, nom: 'Joker corvée chacun', icone: 'joker' },
  { part: 0.65, nom: 'Fast-food', icone: 'burger' },
  { part: 0.8, nom: '40 bulles chacun', icone: 'bulle' },
  { part: 1, nom: 'Journée zéro corvée', icone: 'coffre' },
];
export const seuilDe = (p: Palier, objectif: number) => Math.round(p.part * objectif);

const JOKER: ModeleCarte = {
  titre: 'Joker corvée', detail: 'L’autre fait une tâche à ta place', rarete: 'rare', scene: 'joker', euros: 0,
};
const FAST_FOOD: ModeleCarte = {
  titre: 'Soirée fast-food', detail: 'Personne ne cuisine', rarete: 'epique', scene: 'burger', euros: 10,
};
const FILM: ModeleCarte = {
  titre: 'Soirée film', detail: 'Plaid et téléphones rangés', rarete: 'commune', scene: 'film', euros: 0,
};

const PAQUET_DEPART: [ModeleCarte, number][] = [
  [{ titre: 'Resto en amoureux', detail: 'On se fait servir', rarete: 'legendaire', scene: 'resto', euros: 35 }, 1],
  [FAST_FOOD, 2],
  [FILM, 2],
  [{ titre: 'Grasse matinée', detail: 'Personne ne te réveille', rarete: 'rare', scene: 'lit', euros: 0 }, 2],
  [{ titre: 'Bain tranquille', detail: 'Une heure rien qu’à toi', rarete: 'rare', scene: 'bain', euros: 0 }, 1],
  [{ titre: 'Massage', detail: 'Vingt minutes, sans négocier', rarete: 'epique', scene: 'bain', euros: 0 }, 1],
  [JOKER, 3],
  [{ titre: 'Café au lit', detail: 'Servi avec le sourire', rarete: 'commune', scene: 'lit', euros: 0 }, 2],
  [{ titre: 'Dessert au choix', detail: 'Tu choisis, l’autre prépare', rarete: 'commune', scene: 'cadeau', euros: 0 }, 2],
  [{ titre: 'Balade à deux', detail: 'Où tu veux', rarete: 'commune', scene: 'foret', euros: 0 }, 2],
  [{ titre: 'Maître du programme', detail: 'La télécommande est à toi', rarete: 'commune', scene: 'film', euros: 0 }, 2],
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
  budget: 60, voeuxParSemaine: 1, plafond: 120, prixPioche: 80, objectif: 1000,
  accordAutre: true, nuitTranquille: true, rappelSoir: true,
};
const BORNES: Partial<Record<keyof Reglages, [number, number]>> = {
  budget: [0, 2000], voeuxParSemaine: [0, 14], plafond: [30, 1000], prixPioche: [10, 1000], objectif: [250, 10000],
};

export function nouvelEtat(id: string, ctx: Omit<Contexte, 'moi'>): Etat {
  const modele: Lot[] = PAQUET_DEPART.map(([c, nombre]) => ({ ...c, nombre, id: ctx.id() }));
  return {
    version: 1, id, membres: [], journal: [], cartes: [], voeux: [],
    taches: TACHES_DEPART.map(([nom, icone, points, rythme]) => ({ id: ctx.id(), nom, icone, points, rythme, dernier: null })),
    modele, paquet: { mois: moisDe(ctx.maintenant), lots: structuredClone(modele) },
    frise: { mois: moisDe(ctx.maintenant), points: 0, atteints: [] },
    jour: { date: dateDe(ctx.maintenant), points: {}, gestes: {}, defi: false },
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
    xp: 0, bulles: 0, piochesGratuites: 1,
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

function noter(etat: Etat, ctx: Omit<Contexte, 'moi'>, e: Omit<Entree, 'id' | 'quand'>) {
  etat.journal.unshift({ id: ctx.id(), quand: ctx.maintenant, ...e });
  etat.journal.length = Math.min(etat.journal.length, 150);
}

// ---- Lecture
export const autreDe = (etat: Etat, moi: string) => etat.membres.find((m) => m.id !== moi) ?? null;

/** Argent engagé ce mois-ci. Une carte refusée ne compte pas. */
export function budgetRestant(etat: Etat, t: number) {
  const engage = etat.cartes
    .filter((c) => c.statut !== 'refusee' && moisDe(c.cree) === moisDe(t))
    .reduce((s, c) => s + c.euros, 0);
  return Math.max(0, etat.reglages.budget - engage);
}
export function voeuxRestants(etat: Etat, moi: string, t: number) {
  const pris = etat.cartes.filter(
    (c) => c.origine === 'genie' && c.proprietaire === moi && c.statut !== 'refusee' && semaineDe(c.cree) === semaineDe(t),
  ).length;
  return Math.max(0, etat.reglages.voeuxParSemaine - pris);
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
  if (etat.jour.date !== dateDe(t)) {
    etat.jour = { date: dateDe(t), points: {}, gestes: {}, defi: false };
    change = true;
  }
  const mois = moisDe(t);
  if (etat.frise.mois !== mois) { etat.frise = { mois, points: 0, atteints: [] }; change = true; }
  if (etat.paquet.mois !== mois) { etat.paquet = { mois, lots: structuredClone(etat.modele) }; change = true; }
  for (const v of etat.voeux) {
    if (v.statut === 'reflexion' && t - v.quand > 120_000) {
      v.statut = 'refuse'; v.message = 'Je me suis endormi pendant l’essorage. Redemande-moi !'; change = true;
    }
  }
  // On garde les cartes actives, et les anciennes pendant deux mois (le budget du mois en dépend).
  const garde = etat.cartes.filter((c) => (c.statut === 'active' || c.statut === 'attente' ? c.expire : c.cree) > t - 62 * JOUR);
  if (garde.length !== etat.cartes.length) { etat.cartes = garde; change = true; }
  return change;
}

// ---- Gains
function donnerBulles(m: Membre, n: number) { m.bulles += n; }

function creerCarte(etat: Etat, ctx: Contexte, modele: ModeleCarte, plus: Partial<Carte> & Pick<Carte, 'origine' | 'proprietaire'>): Carte {
  const { titre, detail, rarete, scene, euros } = modele;
  const carte: Carte = {
    titre, detail, rarete, scene, euros, id: ctx.id(), statut: 'active', prix: 0,
    cree: ctx.maintenant, expire: ctx.maintenant + 30 * JOUR, ...plus,
  };
  etat.cartes.unshift(carte);
  return carte;
}

function verifierPaliers(etat: Etat, ctx: Contexte, evts: Evenement[]) {
  PALIERS.forEach((p, i) => {
    const seuil = seuilDe(p, etat.reglages.objectif);
    if (etat.frise.points < seuil || etat.frise.atteints.includes(i)) return;
    etat.frise.atteints.push(i);
    let nom = p.nom;
    if (i === 0) etat.membres.forEach((m) => donnerBulles(m, 15));
    if (i === 1) etat.membres.forEach((m) => { m.piochesGratuites++; });
    if (i === 2) creerCarte(etat, ctx, FILM, { origine: 'frise', proprietaire: null });
    if (i === 3) etat.membres.forEach((m) => creerCarte(etat, ctx, JOKER, { origine: 'frise', proprietaire: m.id }));
    if (i === 4) {
      if (budgetRestant(etat, ctx.maintenant) >= FAST_FOOD.euros) {
        creerCarte(etat, ctx, FAST_FOOD, { origine: 'frise', proprietaire: null });
      } else {
        nom = '2 pioches gratuites chacun';
        etat.membres.forEach((m) => { m.piochesGratuites += 2; });
      }
    }
    if (i === 5) etat.membres.forEach((m) => donnerBulles(m, 40));
    if (i === 6) {
      creerCarte(etat, ctx, {
        titre: 'Journée zéro corvée', detail: 'Toute la famille se repose', rarete: 'legendaire', scene: 'cadeau', euros: 0,
      }, { origine: 'frise', proprietaire: null });
      etat.membres.forEach((m) => { m.piochesGratuites++; });
    }
    noter(etat, ctx, { membre: null, type: 'palier', texte: `Palier ${seuil} atteint : ${nom}` });
    evts.push({ type: 'palier', seuil, texte: nom, final: i === PALIERS.length - 1 });
  });
}

function gagner(etat: Etat, ctx: Contexte, m: Membre, geste: { nom: string; points: number; tache?: Tache }, evts: Evenement[]) {
  const deja = etat.jour.points[m.id] ?? 0;
  const points = Math.max(0, Math.min(geste.points, etat.reglages.plafond - deja));
  const aujourdhui = dateDe(ctx.maintenant);

  etat.jour.points[m.id] = deja + points;
  etat.jour.gestes[m.id] = (etat.jour.gestes[m.id] ?? 0) + 1;
  m.xp += points;
  donnerBulles(m, points);
  m.dernierGeste = ctx.maintenant;
  if (m.serie.dernierJour !== aujourdhui) {
    const hier = new Date(Date.parse(aujourdhui) - JOUR).toISOString().slice(0, 10);
    m.serie.jours = m.serie.dernierJour === hier ? m.serie.jours + 1 : 1;
    m.serie.record = Math.max(m.serie.record, m.serie.jours);
    m.serie.dernierJour = aujourdhui;
  }
  const entree: Omit<Entree, 'id' | 'quand'> = { membre: m.id, type: 'tache', texte: geste.nom, points };
  if (geste.tache) {
    entree.tacheId = geste.tache.id;
    entree.avant = geste.tache.dernier;
    m.faites[geste.tache.id] = (m.faites[geste.tache.id] ?? 0) + 1;
    geste.tache.dernier = { quand: ctx.maintenant, membre: m.id };
  }
  noter(etat, ctx, entree);
  evts.push({ type: 'gain', membre: m.id, points, texte: geste.nom });
  if (points < geste.points) evts.push({ type: 'plafond', membre: m.id });

  etat.frise.points += points;
  verifierPaliers(etat, ctx, evts);

  if (!etat.jour.defi && etat.membres.length === 2 && etat.membres.every((x) => (etat.jour.gestes[x.id] ?? 0) >= GESTES_DEFI)) {
    etat.jour.defi = true;
    etat.membres.forEach((x) => donnerBulles(x, BONUS_DEFI));
    noter(etat, ctx, { membre: null, type: 'defi', texte: `Défi à deux réussi : ${BONUS_DEFI} bulles chacun` });
    evts.push({ type: 'defi' });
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

/** Range un habit dans l'armoire et ouvre le trésor si la collection est complète. */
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
      const points = e.points ?? 0;
      if (moi.bulles < points) throw new Refus('Tu as déjà dépensé ces bulles.');
      moi.bulles -= points;
      moi.xp = Math.max(0, moi.xp - points);
      etat.jour.points[moi.id] = Math.max(0, (etat.jour.points[moi.id] ?? 0) - points);
      etat.jour.gestes[moi.id] = Math.max(0, (etat.jour.gestes[moi.id] ?? 0) - 1);
      etat.frise.points = Math.max(0, etat.frise.points - points);
      const tache = etat.taches.find((t) => t.id === e.tacheId);
      if (tache) {
        moi.faites[tache.id] = Math.max(0, (moi.faites[tache.id] ?? 0) - 1);
        if (tache.dernier?.quand === e.quand) tache.dernier = e.avant ?? null;
      }
      etat.journal = etat.journal.filter((x) => x.id !== e.id);
      break;
    }
    case 'pioche.tirer': {
      const reste = budgetRestant(etat, ctx.maintenant);
      const jouables = etat.paquet.lots.filter((l) => l.nombre > 0 && l.euros <= reste);
      const total = jouables.reduce((s, l) => s + l.nombre, 0);
      if (!total) throw new Refus('Le paquet est vide. Il se remplit le 1er du mois.');
      if (moi.piochesGratuites > 0) moi.piochesGratuites--;
      else payer(moi, etat.reglages.prixPioche);
      let n = Math.floor(ctx.hasard() * total);
      const lot = jouables.find((l) => (n -= l.nombre) < 0)!;
      lot.nombre--;
      const carte = creerCarte(etat, ctx, lot, { origine: 'pioche', proprietaire: moi.id });
      noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} pioche « ${carte.titre} »` });
      evts.push({ type: 'carte', membre: moi.id, carte });
      break;
    }
    case 'paquet.ajouter': {
      if (etat.modele.length >= 40) throw new Refus('Le paquet a déjà quarante cartes différentes.');
      const lot: Lot = { ...modeleValide(action.carte), nombre: entier(action.nombre, 1, 20, 'Le nombre'), id: ctx.id() };
      etat.modele.push(lot);
      etat.paquet.lots.push({ ...lot });
      break;
    }
    case 'paquet.nombre': {
      const lot = trouver(etat.modele, action.id, 'Cette carte');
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
    case 'voeu.prendre': {
      const v = trouver(etat.voeux, action.id, 'Ce vœu');
      if (v.membre !== moi.id) throw new Refus('Ce vœu n’est pas le tien.');
      if (!v.carte || (v.statut !== 'accorde' && v.statut !== 'contre')) throw new Refus('Ce vœu ne peut plus devenir une carte.');
      if (!voeuxRestants(etat, moi.id, ctx.maintenant)) throw new Refus('Tu as déjà eu ton vœu de la semaine.');
      if (v.carte.euros > budgetRestant(etat, ctx.maintenant)) throw new Refus('Le budget du mois ne suffit plus.');
      payer(moi, v.prix);
      v.statut = 'pris';
      const attente = v.engageAutre && etat.reglages.accordAutre && !!autre;
      const carte = creerCarte(etat, ctx, v.carte, {
        origine: 'genie', proprietaire: moi.id, prix: v.prix, statut: attente ? 'attente' : 'active',
      });
      if (attente) {
        noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} demande « ${carte.titre} » à ${autre!.nom}` });
        evts.push({ type: 'accord', membre: moi.id, carte });
      } else {
        noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} obtient « ${carte.titre} »` });
        evts.push({ type: 'carte', membre: moi.id, carte });
      }
      break;
    }
    case 'carte.repondre': {
      const c = trouver(etat.cartes, action.id, 'Cette carte');
      if (c.statut !== 'attente') throw new Refus('La réponse est déjà donnée.');
      if (c.proprietaire === moi.id) throw new Refus('C’est à l’autre de répondre.');
      const demandeur = etat.membres.find((m) => m.id === c.proprietaire);
      c.statut = action.oui ? 'active' : 'refusee';
      if (!action.oui && demandeur) donnerBulles(demandeur, c.prix);
      noter(etat, ctx, {
        membre: moi.id, type: 'carte',
        texte: action.oui ? `${moi.nom} dit oui à « ${c.titre} »` : `${moi.nom} passe son tour pour « ${c.titre} », bulles rendues`,
      });
      evts.push({ type: 'reponse', membre: moi.id, carte: c, oui: !!action.oui });
      break;
    }
    case 'carte.utiliser':
    case 'carte.offrir': {
      const c = trouver(etat.cartes, action.id, 'Cette carte');
      if (c.proprietaire && c.proprietaire !== moi.id) throw new Refus('Cette carte n’est pas à toi.');
      if (c.statut !== 'active') throw new Refus('Cette carte n’est pas utilisable.');
      if (expiree(c, ctx.maintenant)) throw new Refus('Cette carte a expiré.');
      if (action.type === 'carte.utiliser') {
        c.statut = 'utilisee';
        noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} utilise « ${c.titre} »` });
        evts.push({ type: 'utilisee', membre: moi.id, carte: c });
      } else {
        if (!autre) throw new Refus('Il n’y a encore personne à qui l’offrir.');
        if (!c.proprietaire) throw new Refus('Cette carte est déjà à vous deux.');
        c.proprietaire = autre.id;
        noter(etat, ctx, { membre: moi.id, type: 'carte', texte: `${moi.nom} offre « ${c.titre} » à ${autre.nom}` });
        evts.push({ type: 'offerte', de: moi.id, a: autre.id, carte: c });
      }
      break;
    }
    case 'slimoji': {
      const s = SLIMOJIS.find((x) => x.humeur === action.humeur);
      if (!s) throw new Refus('Slimoji inconnu.');
      if (!autre) throw new Refus('Invite d’abord l’autre.');
      const dernier = etat.journal.find((e) => e.type === 'slimoji' && e.membre === moi.id);
      if (dernier && ctx.maintenant - dernier.quand < 3000) throw new Refus('Doucement, il est déjà parti.');
      noter(etat, ctx, { membre: moi.id, type: 'slimoji', texte: `${moi.nom} ${s.texte}`, humeur: s.humeur });
      evts.push({ type: 'slimoji', de: moi.id, humeur: s.humeur });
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
      if (!h || !moi.habits.includes(h.id)) throw new Refus('Cet habit n’est pas dans ton armoire.');
      moi.tenue[h.place] = h.id;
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
      verifierPaliers(etat, ctx, evts);
      break;
    }
    default:
      throw new Refus('Action inconnue.');
  }
  return evts;
}

// ---- Vœux
export const VOEUX_PAR_JOUR = 6;

/** Enregistre la demande avant d'appeler le Génie. */
export function demanderVoeu(etat: Etat, texteVoeu: unknown, ctx: Contexte): Voeu {
  rafraichir(etat, ctx.maintenant);
  const propre = texte(texteVoeu, 300, 'Le vœu');
  if (!voeuxRestants(etat, ctx.moi, ctx.maintenant)) throw new Refus('Tu as déjà eu ton vœu de la semaine.');
  const miens = etat.voeux.filter((v) => v.membre === ctx.moi);
  if (miens.some((v) => v.statut === 'reflexion')) throw new Refus('Le Génie réfléchit déjà à ton vœu.');
  if (miens.filter((v) => dateDe(v.quand) === dateDe(ctx.maintenant)).length >= VOEUX_PAR_JOUR)
    throw new Refus('Le Génie est fatigué. Reviens demain.');
  const voeu: Voeu = {
    id: ctx.id(), membre: ctx.moi, texte: propre, quand: ctx.maintenant, statut: 'reflexion',
    message: '', prix: 0, engageAutre: false, carte: null,
  };
  etat.voeux.unshift(voeu);
  etat.voeux.length = Math.min(etat.voeux.length, 40);
  return voeu;
}

export interface ReponseGenie {
  decision: 'accorde' | 'contre' | 'refuse';
  message: string;
  titre: string;
  detail: string;
  prix: number;
  euros: number;
  rarete: Rarete;
  scene: Scene;
  engage_autre: boolean;
}

/** L'IA propose, les règles de la maison tranchent. */
export function rendreVerdict(etat: Etat, id: string, r: ReponseGenie, t: number) {
  const v = etat.voeux.find((x) => x.id === id);
  if (!v || v.statut !== 'reflexion') return;
  const couper = (s: string, n: number) => {
    const p = s.replace(/\s+/g, ' ').trim();
    return p.length <= n ? p : p.slice(0, n - 1).trimEnd() + '…';
  };
  v.message = couper(r.message, 240) || 'Voilà mon verdict.';
  v.statut = r.decision;
  if (r.decision === 'refuse') return;
  const euros = Math.max(0, Math.ceil(r.euros));
  const reste = budgetRestant(etat, t);
  if (euros > reste) {
    v.statut = 'refuse';
    v.message = `J’adore l’idée, mais il faudrait environ ${euros} € et il en reste ${reste} ce mois-ci.`;
    return;
  }
  v.prix = Math.max(20, Math.min(600, Math.round(r.prix / 5) * 5));
  v.engageAutre = r.engage_autre;
  v.carte = {
    titre: couper(r.titre, 28) || 'Vœu exaucé', detail: couper(r.detail, 60) || 'Offert par le Génie',
    rarete: r.rarete, scene: r.scene, euros,
  };
}
