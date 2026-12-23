export type Teinte = 'bleu' | 'corail' | 'jaune' | 'vert';
export type Humeur = 'joie' | 'love' | 'clin' | 'wow' | 'dodo' | 'grr';
export type Place = 'haut' | 'bas' | 'chaussures' | 'tete' | 'visage' | 'dos' | 'mainD' | 'mainG' | 'compagnon';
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
  piochesGratuites: number;
  serie: { jours: number; record: number; dernierJour: string };
  /** Nombre de fois que chaque tâche a été faite, par identifiant. */
  faites: Record<string, number>;
  dernierGeste: number;
}

export interface Entree {
  id: string;
  quand: number;
  membre: string | null;
  type: 'tache' | 'carte' | 'palier' | 'niveau' | 'defi' | 'arrivee' | 'slimoji' | 'habit';
  texte: string;
  points?: number;
  tacheId?: string;
  /** État de la tâche avant ce geste, pour pouvoir l'annuler. */
  avant?: Tache['dernier'];
  humeur?: Humeur;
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
  /** null = carte de toute la famille. */
  proprietaire: string | null;
  origine: 'pioche' | 'genie' | 'frise';
  statut: 'attente' | 'active' | 'utilisee' | 'refusee';
  cree: number;
  expire: number;
  prix: number;
}

export interface Voeu {
  id: string;
  membre: string;
  texte: string;
  quand: number;
  statut: 'reflexion' | 'accorde' | 'contre' | 'refuse' | 'pris';
  message: string;
  prix: number;
  engageAutre: boolean;
  carte: ModeleCarte | null;
}

export interface Reglages {
  budget: number;
  voeuxParSemaine: number;
  plafond: number;
  prixPioche: number;
  objectif: number;
  accordAutre: boolean;
  nuitTranquille: boolean;
  rappelSoir: boolean;
}

/** Carte du paquet du mois, avec son nombre d'exemplaires. */
export interface Lot extends ModeleCarte {
  id: string;
  nombre: number;
}

export interface Etat {
  version: 1;
  id: string;
  membres: Membre[];
  taches: Tache[];
  journal: Entree[];
  cartes: Carte[];
  voeux: Voeu[];
  /** Le paquet tel que la famille l'a composé. */
  modele: Lot[];
  /** Ce qu'il reste à piocher ce mois-ci. */
  paquet: { mois: string; lots: Lot[] };
  frise: { mois: string; points: number; atteints: number[] };
  /** Points gagnés aujourd'hui et nombre de tâches, par membre. */
  jour: { date: string; points: Record<string, number>; gestes: Record<string, number>; defi: boolean };
  reglages: Reglages;
}

/** Ce que reçoit le téléphone. */
export interface Vue extends Etat {
  moi: string;
  presents: string[];
  maintenant: number;
  genieActif: boolean;
  budgetRestant: number;
  voeuxRestants: number;
  codeInvitation: string | null;
}

export type Action =
  | { type: 'tache.faire'; id: string }
  | { type: 'tache.imprevu'; nom: string; points: number }
  | { type: 'tache.ajouter'; nom: string; icone: Icone; points: number; rythme: number }
  | { type: 'tache.modifier'; id: string; nom: string; icone: Icone; points: number; rythme: number }
  | { type: 'tache.supprimer'; id: string }
  | { type: 'geste.annuler'; id: string }
  | { type: 'pioche.tirer' }
  | { type: 'paquet.ajouter'; carte: ModeleCarte; nombre: number }
  | { type: 'paquet.nombre'; id: string; nombre: number }
  | { type: 'voeu.prendre'; id: string }
  | { type: 'carte.repondre'; id: string; oui: boolean }
  | { type: 'carte.utiliser'; id: string }
  | { type: 'carte.offrir'; id: string }
  | { type: 'slimoji'; humeur: Humeur }
  | { type: 'membre.modifier'; nom?: string; teinte?: Teinte; look?: Look }
  | { type: 'habit.acheter'; id: string; cadeau?: boolean }
  | { type: 'habit.porter'; place: Place; id: string | null }
  | { type: 'reglages.modifier'; reglages: Partial<Reglages> };

/** Ce qui vient de se passer, pour les animations et les notifications. */
export type Evenement =
  | { type: 'gain'; membre: string; points: number; texte: string }
  | { type: 'plafond'; membre: string }
  | { type: 'niveau'; membre: string; niveau: number; habits: string[] }
  | { type: 'habit'; membre: string; id: string }
  | { type: 'habitOffert'; de: string; a: string; id: string }
  | { type: 'collection'; membre: string; id: string; tresor: string }
  | { type: 'palier'; seuil: number; texte: string; final: boolean }
  | { type: 'defi' }
  | { type: 'carte'; membre: string; carte: Carte }
  | { type: 'accord'; membre: string; carte: Carte }
  | { type: 'reponse'; membre: string; carte: Carte; oui: boolean }
  | { type: 'utilisee'; membre: string; carte: Carte }
  | { type: 'offerte'; de: string; a: string; carte: Carte }
  | { type: 'slimoji'; de: string; humeur: Humeur }
  | { type: 'arrivee'; membre: string };
