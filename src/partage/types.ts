export type Teinte = 'bleu' | 'corail' | 'jaune' | 'vert';
export type Humeur = 'joie' | 'love' | 'clin' | 'wow' | 'dodo' | 'grr';
export type Place = 'haut' | 'bas' | 'chaussures' | 'tete' | 'visage' | 'dos' | 'compagnon';
/** Ce que la personne porte, par emplacement (identifiants de src/partage/garderobe.ts). */
export type Tenue = Partial<Record<Place, string>>;
/** L'allure, toujours gratuite. Chaque nombre est une position dans les listes de garderobe.ts. */
export interface Look {
  silhouette: number; tete: number; peau: number; coiffure: number; cheveux: number; yeux: number; barbe: number;
  dessous: number; couleurDessous: number;
}
export type Rarete = 'commune' | 'rare' | 'epique' | 'legendaire';
export type Scene = 'foret' | 'burger' | 'resto' | 'bain' | 'film' | 'lit' | 'cadeau' | 'joker';
export type Icone =
  | 'balai' | 'assiette' | 'linge' | 'bain' | 'outil' | 'fenetre' | 'poubelle' | 'casserole'
  | 'lit' | 'papier' | 'calcul' | 'courrier' | 'canape' | 'coeur' | 'loque' | 'etoile';

export interface Tache {
  id: string;
  nom: string;
  icone: Icone;
  points: number;
  /** Tous les combien de jours elle revient. 0 = à la demande. */
  rythme: number;
  dernier: { quand: number; membre: string } | null;
}

export interface Membre {
  id: string;
  nom: string;
  teinte: Teinte;
  look: Look;
  tenue: Tenue;
  /** Les habits possédés. */
  habits: string[];
  /** Plus haut niveau déjà récompensé : annuler puis refaire une tâche ne donne pas deux fois le cadeau. */
  niveauVu: number;
  xp: number;
  bulles: number;
  /** Bons gagnés aux paliers, encore à gratter. Le premier est offert. */
  aGratter: number;
  /** Vrai après une semaine gagnée : le bon ultime, une demande personnelle à faire avant dimanche soir. */
  demande: boolean;
  serie: { jours: number; record: number; dernierJour: string };
  /** Nombre de fois que chaque tâche a été faite, par identifiant. */
  faites: Record<string, number>;
  dernierGeste: number;
}

export interface Entree {
  id: string;
  quand: number;
  membre: string | null;
  type: 'tache' | 'carte' | 'palier' | 'niveau' | 'duel' | 'champion' | 'arrivee' | 'bulloji' | 'habit' | 'mission';
  texte: string;
  /** Le travail fait : il compte toujours pour le classement. */
  points?: number;
  /** Ce qui a été versé en bulles et en XP, dans la limite du plafond du jour. */
  bulles?: number;
  tacheId?: string;
  /** État de la tâche avant ce geste, pour pouvoir l'annuler. */
  avant?: Tache['dernier'];
  humeur?: Humeur;
}

/** Une tâche cochée, tant que l'autre ne l'a pas validée. Les points n'arrivent qu'après. */
export interface Geste {
  id: string;
  quand: number;
  membre: string;
  nom: string;
  points: number;
  tacheId?: string;
  /** État de la tâche avant ce geste, pour pouvoir revenir en arrière. */
  avant?: Tache['dernier'];
}

export interface ModeleCarte {
  titre: string;
  detail: string;
  rarete: Rarete;
  scene: Scene;
  euros: number;
}

export interface Carte extends ModeleCarte {
  id: string;
  proprietaire: string;
  origine: 'palier' | 'demande';
  /** attente : demande personnelle sans réponse. demandee : la personne veut l'utiliser, l'autre doit valider. */
  statut: 'attente' | 'active' | 'demandee' | 'utilisee' | 'refusee';
  cree: number;
  expire: number;
}

export interface Reglages {
  budget: number;
  /** Bulles par personne et par jour. */
  plafond: number;
  nuitTranquille: boolean;
  rappelSoir: boolean;
  /** Points à atteindre dans la semaine. Absent des parties commencées avant l'objectif. */
  objectif?: number;
}

/** Carte du paquet du mois, avec son nombre d'exemplaires. */
export interface Lot extends ModeleCarte {
  id: string;
  nombre: number;
}

/** Une semaine terminée, désignée par son lundi. Deux gagnants en cas d'égalité, aucun si personne n'a atteint l'objectif. */
export interface Semaine { debut: string; points: Record<string, number>; gagnants: string[]; objectif?: number }

/** La journée d'une personne dans le calendrier : tâches faites, points et bons gagnés. */
export interface Journee { points: number; faits: string[]; bons: number }

export interface Etat {
  version: 1;
  id: string;
  membres: Membre[];
  taches: Tache[];
  journal: Entree[];
  /** Absent des parties commencées avant la validation des tâches. */
  aConfirmer?: Geste[];
  cartes: Carte[];
  /** Le paquet tel que la famille l'a composé. */
  modele: Lot[];
  /** Ce qu'il reste dans la boîte ce mois-ci. */
  paquet: { mois: string; lots: Lot[] };
  /** Le total des points, jamais remis à zéro, et le nombre de paliers atteints. */
  frise: { points: Record<string, number>; paliers: Record<string, number> };
  /** Le compteur de la semaine, remis à zéro le lundi. */
  semaine: { debut: string; points: Record<string, number>; /** Défis de la semaine déjà réussis, par personne. */ missions?: Record<string, string[]> };
  /** Les semaines terminées, la plus récente d'abord. */
  palmares: Semaine[];
  /** Qui a fait quoi, jour par jour, pendant un an : date, puis membre. */
  calendrier: Record<string, Record<string, Journee>>;
  /** Ce que chaque membre a fait aujourd'hui, et qui a gagné le défi (« duel », son premier nom, reste dans les parties gardées). */
  jour: { date: string; points: Record<string, number>; bulles: Record<string, number>; gestes: Record<string, number>; duel: string | null };
  reglages: Reglages;
}

/** Ce que reçoit le téléphone. */
export interface Vue extends Etat {
  moi: string;
  presents: string[];
  maintenant: number;
  budgetRestant: number;
  codeInvitation: string | null;
}

export type Action =
  | { type: 'tache.faire'; id: string }
  | { type: 'tache.imprevu'; nom: string; points: number }
  | { type: 'tache.ajouter'; nom: string; icone: Icone; points: number; rythme: number }
  | { type: 'tache.modifier'; id: string; nom: string; icone: Icone; points: number; rythme: number }
  | { type: 'tache.supprimer'; id: string }
  | { type: 'geste.annuler'; id: string }
  | { type: 'geste.valider'; ids: string[]; oui: boolean }
  | { type: 'bon.gratter' }
  | { type: 'paquet.ajouter'; carte: ModeleCarte; nombre: number }
  | { type: 'paquet.nombre'; id: string; nombre: number }
  | { type: 'demande.faire'; titre: string; detail: string; scene: Scene; euros: number }
  | { type: 'carte.repondre'; id: string; oui: boolean }
  | { type: 'carte.utiliser'; id: string }
  | { type: 'carte.reprendre'; id: string }
  | { type: 'carte.valider'; id: string; oui: boolean }
  | { type: 'carte.offrir'; id: string }
  | { type: 'bulloji'; humeur: Humeur }
  | { type: 'membre.modifier'; nom?: string; teinte?: Teinte; look?: Look }
  | { type: 'habit.acheter'; id: string; cadeau?: boolean }
  | { type: 'habit.porter'; place: Place; id: string | null }
  | { type: 'tenue.mettre'; tenue: Tenue }
  | { type: 'reglages.modifier'; reglages: Partial<Reglages> };

/** Ce qui vient de se passer, pour les animations et les notifications. */
export type Evenement =
  | { type: 'gain'; membre: string; points: number; bulles: number; texte: string }
  | { type: 'fait'; membre: string; texte: string; points: number }
  | { type: 'confirme'; membre: string; a: string; noms: string[]; points: number; bulles: number; oui: boolean }
  | { type: 'niveau'; membre: string; niveau: number; habits: string[] }
  | { type: 'habit'; membre: string; id: string }
  | { type: 'habitOffert'; de: string; a: string; id: string }
  | { type: 'collection'; membre: string; id: string; tresor: string }
  | { type: 'palier'; membre: string; seuil: number; bons: number }
  | { type: 'objectif'; membre: string; objectif: number }
  | { type: 'duel'; membre: string }
  | { type: 'mission'; membre: string; id: string }
  | { type: 'carte'; membre: string; carte: Carte }
  | { type: 'accord'; membre: string; carte: Carte }
  | { type: 'reponse'; membre: string; carte: Carte; oui: boolean }
  | { type: 'aValider'; membre: string; carte: Carte }
  | { type: 'validee'; membre: string; carte: Carte; oui: boolean }
  | { type: 'offerte'; de: string; a: string; carte: Carte }
  | { type: 'bulloji'; de: string; humeur: Humeur }
  | { type: 'arrivee'; membre: string };
