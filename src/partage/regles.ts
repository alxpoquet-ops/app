import { collectionDe, habitDe, LOOK_DEPART, LOOK_ELLE, lookValide, HABITS, piecesDe, prixDuJour } from './garderobe';
import type {
  Action, Carte, Entree, Etat, Evenement, Geste, Humeur, Icone, Look, Lot, Membre, ModeleCarte,
  Journee, Rarete, Reglages, Scene, Tache, Teinte, Tenue,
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
export const BONUS_MISSION = 20;

// ---- Les défis. Un seul par jour, au premier arrivé ; et trois par semaine, que chacun réussit de son côté.
export interface Defi { nom: string; info: string; cible: number; compte: (faites: Entree[]) => number }
const DEFIS: Defi[] = [
  { nom: 'Le petit chantier', info: 'Le premier à finir une tâche de 25 points ou plus', cible: 1, compte: (l) => l.filter((e) => e.points! >= 25).length },
  { nom: 'Trois à la suite', info: 'Le premier à 3 tâches validées', cible: 3, compte: (l) => l.length },
  { nom: 'Cinquante !', info: 'Le premier à 50 points dans la journée', cible: 50, compte: (l) => l.reduce((s, e) => s + e.points!, 0) },
  { nom: 'Un peu de tout', info: 'Le premier à 3 tâches différentes', cible: 3, compte: (l) => new Set(l.map((e) => e.texte)).size },
  { nom: 'Les petites mains', info: 'Le premier à 3 tâches de 15 points ou moins', cible: 3, compte: (l) => l.filter((e) => e.points! <= 15).length },
];
export interface Mission { id: string; nom: string; info: string; cible: number; compte: (jours: { date: string; j: Journee }[]) => number }
const MISSIONS: Mission[] = [
  { id: 'jours', nom: 'Toujours là', info: 'Faire quelque chose 5 jours différents', cible: 5, compte: (l) => l.length },
  { id: 'varie', nom: 'Touche-à-tout', info: 'Faire 6 tâches différentes', cible: 6, compte: (l) => new Set(l.flatMap((x) => x.j.faits)).size },
  { id: 'journee', nom: 'Grande journée', info: 'Gagner 80 points en un seul jour', cible: 80, compte: (l) => Math.max(0, ...l.map((x) => x.j.points)) },
  { id: 'nombre', nom: 'Quinze tâches', info: 'Finir 15 tâches dans la semaine', cible: 15, compte: (l) => l.reduce((s, x) => s + x.j.faits.length, 0) },
  { id: 'weekend', nom: 'Week-end actif', info: 'Faire quelque chose samedi et dimanche', cible: 2, compte: (l) => l.filter((x) => [0, 6].includes(new Date(x.date).getUTCDay())).length },
  { id: 'trois', nom: 'Bon rythme', info: 'Trois jours à 40 points ou plus', cible: 3, compte: (l) => l.filter((x) => x.j.points >= 40).length },
];
export const missionDe = (id: string) => MISSIONS.find((x) => x.id === id);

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

// ---- L'objectif de la semaine : sept étapes, et au bout le bon ultime
export const ETAPES = 7;
/** 40 points par jour : un peu moins de la moitié des tâches de départ. */
const OBJECTIF_DEPART = 280;
export const objectifDe = (etat: Etat) => etat.reglages.objectif ?? OBJECTIF_DEPART;

// ---- Les paliers : tous les 100 points du total, un bon au hasard dans la boîte
export const PAS = 100;
/** Total de points du n-ième palier, à partir de 0. */
export const seuilDe = (n: number) => PAS * (n + 1);
/** Un palier sur sept donne deux bons. */
export const bonsDe = (n: number) => (n % 7 === 6 ? 2 : 1);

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
  budget: 60, plafond: 120, nuitTranquille: true, rappelSoir: true, objectif: OBJECTIF_DEPART,
};
const BORNES: Partial<Record<keyof Reglages, [number, number]>> = {
  budget: [0, 2000], plafond: [30, 1000], objectif: [70, 1400],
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
/** Tâches cochées qui attendent la validation de l'autre. */
export const attentesDe = (etat: Etat, id: string) => (etat.aConfirmer ?? []).filter((g) => g.membre === id);
/** Le défi change chaque jour, et les deux téléphones tombent sur le même. */
export const defiDe = (etat: Etat) => DEFIS[Math.floor(Date.parse(etat.jour.date) / JOUR) % DEFIS.length];
/** Seules les tâches du jour déjà validées comptent. `sauf` : une tâche qu'on s'apprête à annuler. */
export function avanceeDefi(etat: Etat, id: string, sauf = '') {
  const d = defiDe(etat);
  return Math.min(d.cible, d.compte(etat.journal.filter((e) => e.type === 'tache' && e.membre === id && e.id !== sauf && dateDe(e.quand) === etat.jour.date)));
}
/** Les trois défis de la semaine. */
export function missionsDe(etat: Etat) {
  const n = Math.floor(Date.parse(etat.semaine.debut) / (7 * JOUR));
  return [0, 1, 3].map((k) => MISSIONS[(n + k) % MISSIONS.length]);
}
export const missionFaite = (etat: Etat, id: string, mission: string) => !!etat.semaine.missions?.[id]?.includes(mission);
export function avanceeMission(etat: Etat, id: string, mission: Mission) {
  const jours = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(etat.semaine.debut) + i * JOUR).toISOString().slice(0, 10));
  return Math.min(mission.cible, mission.compte(jours.flatMap((date) => { const j = etat.calendrier[date]?.[id]; return j ? [{ date, j }] : []; })));
}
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
  // Sans réponse au bout d'un jour, ou quand la semaine se termine, une tâche est validée toute seule.
  for (const g of [...(etat.aConfirmer ?? [])]) {
    if (t - g.quand < JOUR && semaineDe(g.quand) === semaineDe(t) && etat.membres.length > 1) continue;
    let n = 0;
    retirer(etat, g);
    const m = etat.membres.find((x) => x.id === g.membre);
    // Les deux téléphones font ce calcul chacun de leur côté : mêmes identifiants, même heure.
    if (m) gagner(etat, { maintenant: g.quand, id: () => `${g.id}-${n++}` }, m, g, []);
    change = true;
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

function donnerBons(etat: Etat, ctx: Carnet, date: string, m: Membre, evts: Evenement[]) {
  for (;;) {
    const n = etat.frise.paliers[m.id] ?? 0;
    const seuil = seuilDe(n);
    if (totalDe(etat, m.id) < seuil) return;
    etat.frise.paliers[m.id] = n + 1;
    const bons = bonsDe(n);
    m.aGratter += bons;
    etat.calendrier[date][m.id].bons += bons;
    noter(etat, ctx, { membre: m.id, type: 'palier', texte: `${m.nom} atteint ${seuil.toLocaleString('fr-FR')} points et gagne ${bons > 1 ? `${bons} bons` : 'un bon'}` });
    evts.push({ type: 'palier', membre: m.id, seuil, bons });
  }
}

/** Le lundi : la personne en tête, si elle a atteint l'objectif, gagne le bon ultime de la semaine passée. */
function cloreLaSemaine(etat: Etat, t: number) {
  const { debut, points } = etat.semaine;
  const tete = Math.max(0, ...etat.membres.map((m) => pointsDe(etat, m.id)));
  const objectif = objectifDe(etat);
  const gagnants = etat.membres.length > 1 && tete >= objectif ? etat.membres.filter((m) => pointsDe(etat, m.id) === tete) : [];
  for (const m of etat.membres) m.demande = gagnants.includes(m);
  if (!tete || etat.membres.length < 2) return;
  let n = 0;
  // Les deux téléphones font ce calcul chacun de leur côté : mêmes identifiants partout.
  const ctx: Carnet = { maintenant: t, id: () => `semaine-${debut}-${n++}` };
  for (const m of gagnants) noter(etat, ctx, { membre: m.id, type: 'champion', texte: `${m.nom} gagne la semaine avec ${tete} points` });
  etat.palmares.unshift({ debut, points, gagnants: gagnants.map((m) => m.id), objectif });
  etat.palmares.length = Math.min(etat.palmares.length, 26);
}

/** Au-delà, le calendrier compte les points sans noter le nom des tâches. */
const FAITS_MAX = 40;

/** La tâche sort de la liste d'attente ; celles cochées ensuite se rattachent à ce qui précédait. */
function retirer(etat: Etat, g: Geste) { etat.aConfirmer = (etat.aConfirmer ?? []).filter((x) => x.id !== g.id); }
/** Pas validée, ou annulée par la personne : tout redevient comme avant. */
function oublier(etat: Etat, g: Geste) {
  retirer(etat, g);
  if (dateDe(g.quand) === etat.jour.date) etat.jour.gestes[g.membre] = Math.max(0, (etat.jour.gestes[g.membre] ?? 0) - 1);
  for (const x of etat.aConfirmer!) if (x.tacheId === g.tacheId && x.avant?.quand === g.quand) x.avant = g.avant;
  const tache = g.tacheId && etat.taches.find((x) => x.id === g.tacheId);
  if (tache && tache.dernier?.quand === g.quand) tache.dernier = g.avant ?? null;
}

/** Une tâche vient d'être cochée. À deux, elle attend l'autre ; seul, elle compte tout de suite. */
function cocher(etat: Etat, ctx: Contexte, m: Membre, nom: string, points: number, tache: Tache | null, evts: Evenement[]) {
  const g: Geste = { id: ctx.id(), quand: ctx.maintenant, membre: m.id, nom, points, ...(tache ? { tacheId: tache.id, avant: tache.dernier } : {}) };
  etat.jour.gestes[m.id] = (etat.jour.gestes[m.id] ?? 0) + 1;
  m.dernierGeste = ctx.maintenant;
  if (tache) tache.dernier = { quand: ctx.maintenant, membre: m.id };
  if (etat.membres.length < 2) return void gagner(etat, ctx, m, g, evts);
  (etat.aConfirmer ??= []).push(g);
  evts.push({ type: 'fait', membre: m.id, texte: nom, points });
}

/** Verse les points d'une tâche, au jour où elle a été faite. */
function gagner(etat: Etat, ctx: Carnet, m: Membre, geste: Geste, evts: Evenement[]) {
  const { points } = geste;
  // Le plafond limite les bulles et l'XP. La semaine et le total, eux, comptent tout le travail.
  const aujourdhui = dateDe(geste.quand);
  const duJour = aujourdhui === etat.jour.date;
  const deja = (duJour ? etat.jour.bulles[m.id] : etat.calendrier[aujourdhui]?.[m.id]?.points) ?? 0;
  const bulles = Math.max(0, Math.min(points, etat.reglages.plafond - deja));

  if (duJour) {
    etat.jour.bulles[m.id] = deja + bulles;
    etat.jour.points[m.id] = (etat.jour.points[m.id] ?? 0) + points;
  }
  if (semaineDe(geste.quand) === etat.semaine.debut) {
    const avant = pointsDe(etat, m.id), but = objectifDe(etat);
    etat.semaine.points[m.id] = avant + points;
    if (avant < but && avant + points >= but && etat.membres.length > 1) {
      noter(etat, ctx, { membre: m.id, type: 'champion', texte: `${m.nom} atteint l’objectif de la semaine` });
      evts.push({ type: 'objectif', membre: m.id, objectif: but });
    }
  }
  etat.frise.points[m.id] = totalDe(etat, m.id) + points;
  const journee = (etat.calendrier[aujourdhui] ??= {})[m.id] ??= { points: 0, faits: [], bons: 0 };
  journee.points += points;
  if (journee.faits.length < FAITS_MAX) journee.faits.push(geste.nom);
  m.xp += bulles;
  donnerBulles(m, bulles);
  if (aujourdhui > m.serie.dernierJour) {
    const hier = new Date(Date.parse(aujourdhui) - JOUR).toISOString().slice(0, 10);
    m.serie.jours = m.serie.dernierJour === hier ? m.serie.jours + 1 : 1;
    m.serie.record = Math.max(m.serie.record, m.serie.jours);
    m.serie.dernierJour = aujourdhui;
  } else if (aujourdhui < m.serie.dernierJour) {
    // Validée après une tâche plus récente : elle peut combler un trou dans la série.
    let n = 0;
    while (etat.calendrier[new Date(Date.parse(m.serie.dernierJour) - n * JOUR).toISOString().slice(0, 10)]?.[m.id]) n++;
    m.serie.jours = Math.max(m.serie.jours, n);
    m.serie.record = Math.max(m.serie.record, n);
  }
  const entree: Omit<Entree, 'id' | 'quand'> = { membre: m.id, type: 'tache', texte: geste.nom, points, bulles };
  if (geste.tacheId) {
    entree.tacheId = geste.tacheId;
    entree.avant = geste.avant;
    m.faites[geste.tacheId] = (m.faites[geste.tacheId] ?? 0) + 1;
  }
  // Le journal reste dans l'ordre où les choses ont été faites.
  const rang = etat.journal.findIndex((x) => x.quand <= geste.quand);
  etat.journal.splice(rang < 0 ? etat.journal.length : rang, 0, { id: ctx.id(), quand: geste.quand, ...entree });
  etat.journal.length = Math.min(etat.journal.length, 150);
  evts.push({ type: 'gain', membre: m.id, points, bulles, texte: geste.nom });

  donnerBons(etat, ctx, aujourdhui, m, evts);

  if (duJour && !etat.jour.duel && etat.membres.length === 2 && avanceeDefi(etat, m.id) >= defiDe(etat).cible) {
    etat.jour.duel = m.id;
    donnerBulles(m, BONUS_DEFI);
    noter(etat, ctx, { membre: m.id, type: 'duel', texte: `${m.nom} gagne le défi du jour` });
    evts.push({ type: 'duel', membre: m.id });
  }
  // Un défi de la semaine rapporte des bulles, jamais de points : la course reste juste.
  if (etat.membres.length === 2 && semaineDe(geste.quand) === etat.semaine.debut) for (const x of missionsDe(etat)) {
    if (missionFaite(etat, m.id, x.id) || avanceeMission(etat, m.id, x) < x.cible) continue;
    ((etat.semaine.missions ??= {})[m.id] ??= []).push(x.id);
    donnerBulles(m, BONUS_MISSION);
    noter(etat, ctx, { membre: m.id, type: 'mission', texte: `${m.nom} réussit le défi « ${x.nom} »` });
    evts.push({ type: 'mission', membre: m.id, id: x.id });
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
      cocher(etat, ctx, moi, tache.nom, tache.points, tache, evts);
      break;
    }
    case 'tache.imprevu': {
      const nom = texte(action.nom, 40, 'Le nom');
      cocher(etat, ctx, moi, nom, entier(action.points, 5, 80, 'Les points'), null, evts);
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
    case 'geste.valider': {
      const l = (etat.aConfirmer ?? []).filter((g) => Array.isArray(action.ids) && action.ids.includes(g.id));
      if (!l.length) throw new Refus('C’est déjà réglé.');
      if (l.some((g) => g.membre === moi.id)) throw new Refus('C’est à l’autre de valider.');
      const suite: Evenement[] = [];
      for (const g of l) { if (action.oui) { retirer(etat, g); gagner(etat, ctx, autre!, g, suite); } else oublier(etat, g); }
      const total = (f: 'points' | 'bulles') => suite.reduce((s, e) => s + (e.type === 'gain' ? e[f] : 0), 0);
      evts.push({ type: 'confirme', membre: moi.id, a: autre!.id, noms: l.map((g) => g.nom), points: total('points'), bulles: total('bulles'), oui: !!action.oui }, ...suite);
      break;
    }
    case 'geste.annuler': {
      const attend = etat.aConfirmer?.find((g) => g.id === action.id);
      if (attend) {
        if (attend.membre !== moi.id) throw new Refus('Tu ne peux annuler que tes propres tâches.');
        oublier(etat, attend);
        break;
      }
      const e = trouver(etat.journal, action.id, 'Ce geste');
      if (e.type !== 'tache' || e.membre !== moi.id) throw new Refus('Tu ne peux annuler que tes propres tâches.');
      if (dateDe(e.quand) !== dateDe(ctx.maintenant)) throw new Refus('Trop tard : on n’annule que le jour même.');
      const { points = 0, bulles = 0 } = e;
      const moins = (compte: Record<string, number>, n: number) => Math.max(0, (compte[moi.id] ?? 0) - n);
      const gestes = moins(etat.jour.gestes, 1);
      // Un défi gagné avec une tâche annulée ne l'est plus.
      const defiPerdu = etat.jour.duel === moi.id && avanceeDefi(etat, moi.id, e.id) < defiDe(etat).cible;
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
      if (!moi.demande) throw new Refus('Le bon ultime est pour la personne qui gagne la semaine.');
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
