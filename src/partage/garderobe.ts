import type { Look, Place, Rarete } from './types';

/** Le catalogue de la boutique. Chaque habit renvoie à un modèle de public/modeles et dit comment le teindre. */
export type Motif = 'uni' | 'raies' | 'larges' | 'pois' | 'carreaux' | 'coeurs' | 'etoiles' | 'fleurs';
type Zone = 'primary' | 'secondary' | 'accent' | 'metal';
export interface Piece {
  f: string;
  c?: Partial<Record<Zone, string>>;
  motif?: Motif; couleur2?: string; grain?: number;
  /** La partie de l'habit qui porte le motif. */
  sur?: Zone;
  /** Pour les objets peints : décale les couleurs, en degrés. */
  vire?: number;
  or?: boolean;
}
export interface Habit {
  id: string; nom: string; place: Place; piece: Piece; rarete: Rarete; prix: number; collection: string | null;
  /** Offert à ce niveau, jamais vendu. */
  niveau?: number;
  /** Offert quand le reste de la collection est complet, jamais vendu. */
  tresor?: boolean;
}

// ---- Allure : toujours gratuite
export const PEAUX = ['#FFE3D0', '#F8CFB2', '#EDB894', '#DDA07A', '#C4865F', '#A56B48', '#855034', '#643C27'];
export const CHEVEUX = ['#26222A', '#3B2A24', '#6B4431', '#A8683F', '#E2B566', '#F3DDA0', '#C9563F', '#E6E1DA', '#F4A6C1', '#7DB9E8', '#B6A4E0', '#8FD3B6'];
export const YEUX = ['#3B2A24', '#7A5230', '#3F6B3A', '#2F4F86', '#6A4C93', '#26222A'];
export const COIFFURES: { nom: string; f: string | null }[] = [
  { nom: 'Court', f: 'hair_tousled' }, { nom: 'En pétard', f: 'hair_spiky' }, { nom: 'Bouclé', f: 'hair_curly' }, { nom: 'Carré', f: 'hair_bob' },
  { nom: 'Long', f: 'hair_long' }, { nom: 'Queue de cheval', f: 'hair_ponytail' }, { nom: 'Tresses', f: 'hair_braids' }, { nom: 'Macarons', f: 'hair_buns' }, { nom: 'Chauve', f: null },
];
export const TETES = [{ nom: 'Souriant', f: 'head_sunny' }, { nom: 'Rêveur', f: 'head_dreamy' }, { nom: 'Rieur', f: 'head_cheeky' }, { nom: 'Coquin', f: 'head_scamp' }];
export const BARBES: { nom: string; f: string | null }[] = [{ nom: 'Sans', f: null }, { nom: 'Moustache', f: 'face_mustache' }, { nom: 'Barbe', f: 'face_beard' }];
export const SILHOUETTES = [{ nom: 'Moyenne', f: 'classic' }, { nom: 'Fine', f: 'slim' }, { nom: 'Ronde', f: 'chubby' }] as const;
export const DESSOUS = ['Caleçon', 'Débardeur et culotte'];
export const COULEURS_DESSOUS = ['#5B9BFF', '#F4A6C1', '#E5484D', '#4CC47A', '#8E6BD1', '#3C3F4A', '#FBF8F3', '#F6D272'];
const TAILLES: Record<keyof Look, number> = {
  silhouette: SILHOUETTES.length, tete: TETES.length, peau: PEAUX.length, coiffure: COIFFURES.length, cheveux: CHEVEUX.length,
  yeux: YEUX.length, barbe: BARBES.length, dessous: DESSOUS.length, couleurDessous: COULEURS_DESSOUS.length,
};
export const LOOK_DEPART: Look = { silhouette: 0, tete: 0, peau: 1, coiffure: 0, cheveux: 2, yeux: 0, barbe: 0, dessous: 0, couleurDessous: 0 };
export const LOOK_ELLE: Look = { silhouette: 1, tete: 1, peau: 0, coiffure: 4, cheveux: 3, yeux: 2, barbe: 0, dessous: 1, couleurDessous: 1 };
export function lookValide(l: unknown): Look | null {
  if (!l || typeof l !== 'object') return null;
  const propre = {} as Look;
  for (const cle of Object.keys(TAILLES) as (keyof Look)[]) {
    const v = (l as Look)[cle];
    if (!Number.isInteger(v) || v < 0 || v >= TAILLES[cle]) return null;
    propre[cle] = v;
  }
  return propre;
}

// ---- Rayons
export const RAYONS: { id: string; nom: string; places: Place[] }[] = [
  { id: 'haut', nom: 'Hauts', places: ['haut'] }, { id: 'bas', nom: 'Bas', places: ['bas'] }, { id: 'chaussures', nom: 'Chaussures', places: ['chaussures'] },
  { id: 'tete', nom: 'Chapeaux', places: ['tete'] }, { id: 'visage', nom: 'Lunettes', places: ['visage'] }, { id: 'dos', nom: 'Dos', places: ['dos'] },
  { id: 'main', nom: 'Dans les mains', places: ['mainD', 'mainG'] }, { id: 'compagnon', nom: 'Compagnons', places: ['compagnon'] },
];

// ---- Catalogue
const PRIX: Record<Rarete, number> = { commune: 25, rare: 55, epique: 110, legendaire: 220 };
const R: Record<string, Rarete> = { c: 'commune', r: 'rare', e: 'epique', l: 'legendaire' };
interface Options { p?: string; s?: string; a?: string; m?: Motif; k?: string; g?: number; sur?: Zone; vire?: number; or?: boolean }
type Ligne = [nom: string, place: Place, f: string, rarete?: string, o?: Options];

const BLANC = '#FBF8F3', NUIT = '#2B3050', MARINE = '#28356B', ROUGE = '#E5484D', CORAIL = '#EE7B6C', ROSE = '#F4A6C1', SOLEIL = '#FFC83D',
  CREME = '#F6EDDF', CIEL = '#7DB9E8', BLEU = '#3F7BE0', JEAN = '#4E6FA8', MENTHE = '#8FD3B6', SAPIN = '#3F7D58', LILAS = '#B6A4E0', CHOCO = '#6B4431', CARAMEL = '#D39B5F', ANTHRACITE = '#3C3F4A';

const BASIQUES: Ligne[] = [
  ['T-shirt blanc', 'haut', 'top_tshirt', 'c', { p: BLANC, s: '#D9E4F2', a: SOLEIL }],
  ['T-shirt corail', 'haut', 'top_tshirt', 'c', { p: CORAIL }],
  ['T-shirt nuit', 'haut', 'top_tshirt', 'c', { p: NUIT }],
  ['T-shirt à cœurs', 'haut', 'top_tshirt', 'c', { p: BLANC, m: 'coeurs', k: ROUGE }],
  ['T-shirt à fleurs', 'haut', 'top_tshirt', 'c', { p: '#FFF3C4', m: 'fleurs', k: '#EE86A8' }],
  ['T-shirt à pois', 'haut', 'top_tshirt', 'c', { p: MENTHE, m: 'pois', k: BLANC }],
  ['T-shirt rayé', 'haut', 'top_tshirt', 'c', { p: BLANC, m: 'larges', k: SAPIN }],
  ['Chemisette vichy', 'haut', 'top_tshirt', 'c', { p: ROUGE, m: 'carreaux', k: BLANC }],
  ['Pull moutarde', 'haut', 'top_sweater', 'c', { p: '#E0A02B', s: '#C4831A' }],
  ['Pull tout doux', 'haut', 'top_sweater', 'c', { p: ROSE, m: 'pois', k: BLANC }],
  ['Pull arc-en-ciel', 'haut', 'top_sweater', 'r', { p: SOLEIL, m: 'larges', k: CORAIL, s: CIEL }],
  ['Pull de grand-père', 'haut', 'top_sweater', 'c', { p: SAPIN, m: 'carreaux', k: '#E6D3B0' }],
  ['Gilet lilas', 'haut', 'top_cardigan', 'r', { p: LILAS }],
  ['Gilet rouge', 'haut', 'top_cardigan', 'r', { p: '#C43D32', s: BLANC }],
  ['Gilet fleuri', 'haut', 'top_cardigan', 'r', { p: CIEL, m: 'fleurs', k: BLANC, s: '#FFF3C4' }],
  ['Salopette en jean', 'haut', 'top_overalls', 'r', { p: BLANC, s: JEAN }],
  ['Salopette rose', 'haut', 'top_overalls', 'r', { p: BLANC, m: 'raies', k: ROSE, s: '#EE86A8' }],
  ['Imperméable jaune', 'haut', 'top_raincoat', 'r'],
  ['Imperméable à pois', 'haut', 'top_raincoat', 'r', { p: '#E5484D', a: '#B8303A', m: 'pois', k: BLANC }],
  ['Robe longue lilas', 'haut', 'top_robe', 'e', { p: '#CDBDF0', s: BLANC }],
  ['Robe à pois', 'haut', 'top_robe', 'e', { p: ROUGE, s: BLANC, m: 'pois', k: BLANC }],
  ['Robe fleurie', 'haut', 'top_robe', 'e', { p: '#FFE3EC', s: '#EE86A8', m: 'fleurs', k: '#EE86A8' }],
  ['Jean', 'bas', 'bottom_pants', 'c', { p: JEAN, s: CARAMEL }],
  ['Jean noir', 'bas', 'bottom_jeans', 'c'],
  ['Pantalon beige', 'bas', 'bottom_pants', 'c', { p: '#D8BE94', s: CHOCO }],
  ['Pantalon à carreaux', 'bas', 'bottom_pants', 'c', { p: '#B8577A', m: 'carreaux', k: '#E8A9C0' }],
  ['Bas de pyjama', 'bas', 'bottom_puffy', 'c', { p: '#A9C4F2', s: BLANC, m: 'etoiles', k: BLANC }],
  ['Sarouel', 'bas', 'bottom_puffy', 'c', { p: SAPIN, s: SOLEIL }],
  ['Short beige', 'bas', 'bottom_shorts', 'c'],
  ['Short rouge', 'bas', 'bottom_shorts', 'c', { p: ROUGE, s: BLANC }],
  ['Short de plage', 'bas', 'bottom_shorts', 'c', { p: '#3FB6C9', s: BLANC, m: 'fleurs', k: BLANC }],
  ['Jupe rose', 'bas', 'bottom_skirt', 'c'],
  ['Jupe marine', 'bas', 'bottom_skirt', 'c', { p: MARINE, s: BLANC }],
  ['Jupe à pois', 'bas', 'bottom_skirt', 'c', { p: SOLEIL, s: BLANC, m: 'pois', k: BLANC }],
  ['Jupe écossaise', 'bas', 'bottom_skirt', 'r', { p: '#C43D32', s: NUIT, m: 'carreaux', k: NUIT }],
  ['Baskets corail', 'chaussures', 'shoes_sneakers', 'c'],
  ['Baskets blanches', 'chaussures', 'shoes_sneakers', 'c', { p: BLANC, s: '#D9E4F2', a: BLEU }],
  ['Baskets bleues', 'chaussures', 'shoes_sneakers', 'c', { p: BLEU }],
  ['Baskets citron', 'chaussures', 'shoes_sneakers', 'c', { p: '#E9E35A' }],
  ['Baskets lilas', 'chaussures', 'shoes_sneakers', 'c', { p: LILAS }],
  ['Baskets noires', 'chaussures', 'shoes_sneakers', 'c', { p: ANTHRACITE }],
  ['Bottes marron', 'chaussures', 'shoes_boots', 'c'],
  ['Bottes rouges', 'chaussures', 'shoes_boots', 'r', { p: '#C43D32', a: BLANC }],
  ['Casquette verte', 'tete', 'baseball-cap', 'c'],
  ['Casquette bleue', 'tete', 'baseball-cap', 'c', { vire: 110 }],
  ['Casquette rose', 'tete', 'baseball-cap', 'c', { vire: 235 }],
  ['Bob bleu', 'tete', 'bucket-hat', 'c'],
  ['Bob corail', 'tete', 'bucket-hat', 'c', { vire: 160 }],
  ['Bonnet corail', 'tete', 'hat_beanie', 'c'],
  ['Bonnet rayé', 'tete', 'hat_beanie', 'c', { p: BLEU, m: 'larges', k: BLANC, s: BLANC, a: SOLEIL }],
  ['Nœud rose', 'tete', 'hair-bow', 'c'],
  ['Nœud bleu', 'tete', 'hair-bow', 'c', { vire: 230 }],
  ['Chapeau de paille', 'tete', 'straw-hat', 'c'],
  ['Fédora', 'tete', 'fedora', 'r'],
  ['Chapeau de cow-boy', 'tete', 'cowboy-hat', 'r'],
  ['Casque audio', 'tete', 'headphones', 'r'],
  ['Lunettes de soleil', 'visage', 'sunglasses', 'c'],
  ['Lunettes de star', 'visage', 'sunglasses', 'r', { vire: 210 }],
  ['Lunettes rondes', 'visage', 'face_glasses', 'c'],
  ['Lunettes noires', 'visage', 'face_glasses', 'c', { p: ANTHRACITE }],
  ['Sac à dos', 'dos', 'back_backpack', 'c'],
  ['Sac à dos menthe', 'dos', 'back_backpack', 'c', { p: MENTHE, s: SAPIN, a: BLANC }],
  ['Parapluie', 'mainD', 'umbrella', 'r'],
  ['Ours en peluche', 'mainG', 'teddy-bear', 'r'],
  ['Manette de jeu', 'mainG', 'game-controller', 'r'],
  ['Raquette', 'mainD', 'tennis-racket', 'r'],
];

export interface Collection { id: string; nom: string; fond: string }
/** Dans chaque collection, la dernière ligne est le trésor. */
const RANGEES: [Collection, Ligne[]][] = [
  [{ id: 'menage', nom: 'Grand ménage', fond: '#A9CCFF' }, [
    ['T-shirt du samedi', 'haut', 'top_tshirt', 'c', { p: CIEL, m: 'etoiles', k: BLANC }], ['Tablier à pois', 'haut', 'top_apron', 'r', { p: BLANC, s: '#5B9BFF', m: 'pois', k: BLANC, sur: 'secondary', a: SOLEIL }],
    ['Bottes en caoutchouc', 'chaussures', 'shoes_boots', 'c', { p: SOLEIL, s: '#C98A14', a: '#FFE08A' }], ['Balai', 'mainD', 'broom', 'c'], ['Serpillière', 'mainD', 'mop', 'c'],
    ['Pschitt magique', 'mainG', 'spray-bottle', 'c'], ['Ventouse', 'mainG', 'plunger', 'c'], ['Robot aspirateur', 'compagnon', 'robot-vacuum', 'e'],
    ['Balai d’or', 'mainD', 'broom', 'l', { or: true }],
  ]],
  [{ id: 'cuisine', nom: 'Petits plats', fond: '#FFD98A' }, [
    ['Toque de chef', 'tete', 'hat_chef', 'c'], ['Veste de chef', 'haut', 'top_chef', 'r'], ['Tablier de boulanger', 'haut', 'top_apron', 'r'],
    ['Pantalon de cuisine', 'bas', 'bottom_pants', 'c', { p: BLANC, s: ANTHRACITE, m: 'carreaux', k: '#8E95A8' }], ['Poêle et œuf', 'mainD', 'handR_pan', 'r'], ['Rouleau à pâtisserie', 'mainD', 'rolling-pin', 'c'],
    ['Cupcake', 'mainG', 'handL_cupcake', 'c'], ['Gâteau cœur', 'mainG', 'heart-shaped-cake', 'l'],
  ]],
  [{ id: 'jardin', nom: 'Au jardin', fond: '#CFF5DA' }, [
    ['Capeline fleurie', 'tete', 'straw-hat', 'c', { vire: -25 }], ['Salopette de jardinier', 'haut', 'top_overalls', 'r', { p: '#C9563F', s: SAPIN }], ['Bottes vertes', 'chaussures', 'shoes_boots', 'c', { p: SAPIN, a: '#7FBF8A', s: '#2A4A38' }],
    ['Arrosoir', 'mainD', 'handR_can', 'c'], ['Bouquet', 'mainG', 'handL_bouquet', 'r'], ['Panier du marché', 'mainG', 'handL_basket', 'c'], ['Escargot', 'compagnon', 'cute-snail', 'e'],
    ['Papillon en pot', 'compagnon', 'cute-butterfly', 'l'],
  ]],
  [{ id: 'chantier', nom: 'Chantier', fond: '#FFE08A' }, [
    ['Casque de chantier', 'tete', 'hard-hat', 'c'], ['Casque à lampe', 'tete', 'miner-helmet-lamp', 'r'], ['T-shirt fluo', 'haut', 'top_tshirt', 'c', { p: '#FF9B3D', s: '#E9F25A', m: 'larges', k: '#E9F25A' }], ['Pantalon à poches', 'bas', 'bottom_cargo', 'c', { p: '#8C8670', s: CHOCO }],
    ['Chaussures de sécurité', 'chaussures', 'shoes_work', 'c'], ['Lunettes de protection', 'visage', 'safety-goggles', 'c'], ['Clé à molette', 'mainD', 'handR_wrench', 'c'], ['Marteau', 'mainG', 'handL_hammer', 'c'],
    ['Casque d’or', 'tete', 'hard-hat', 'l', { or: true }],
  ]],
  [{ id: 'metiers', nom: 'Héros du quotidien', fond: '#FFC2B8' }, [
    ['Veste de pompier', 'haut', 'top_fireman', 'r'], ['Casque de pompier', 'tete', 'hat_fireman', 'r'], ['Blouse de docteur', 'haut', 'top_coat', 'r'], ['Mallette', 'mainG', 'handL_case', 'c'],
    ['Uniforme de police', 'haut', 'top_police', 'r'], ['Képi de police', 'tete', 'hat_police', 'r'], ['Chemise de facteur', 'haut', 'top_strap', 'c'], ['Casquette de facteur', 'tete', 'hat_postman', 'c'], ['Colis', 'mainG', 'handL_parcel', 'c'],
    ['Cape de super-héros', 'dos', 'back_cape', 'l', { p: '#2F6BE0', s: SOLEIL }],
  ]],
  [{ id: 'artiste', nom: 'Vie d’artiste', fond: '#E9E1F8' }, [
    ['Béret', 'tete', 'hat_beret', 'c'], ['Marinière', 'haut', 'top_sweater', 'c', { p: BLANC, m: 'raies', k: MARINE, s: BLANC }], ['Gilet de musicien', 'haut', 'top_vest', 'r'], ['Haut-de-forme', 'tete', 'top-hat', 'r'],
    ['Palette', 'mainG', 'handL_palette', 'c'], ['Pinceau géant', 'mainD', 'handR_brush', 'c'], ['Trompette', 'mainD', 'trumpet', 'r'], ['Canne chic', 'mainG', 'handL_cane', 'c'],
    ['Guitare', 'mainG', 'acoustic-guitar', 'l'],
  ]],
  [{ id: 'gourmand', nom: 'Fête foraine', fond: '#FFE0EC' }, [
    ['Sucette', 'mainD', 'lollipop', 'c'], ['Barbe à papa', 'mainG', 'cotton-candy', 'c'], ['Popcorn', 'mainG', 'popcorn', 'c'], ['Donut', 'mainG', 'donut', 'c'], ['Bubble tea', 'mainG', 'bubble-tea', 'c'], ['Cornet de glace', 'mainG', 'handL_icecream', 'c'],
    ['Pull bonbon', 'haut', 'top_sweater', 'r', { p: '#FFD9E6', m: 'larges', k: '#EE86A8', s: MENTHE }], ['Souris gourmande', 'compagnon', 'cute-mouse', 'e'],
    ['Cœur qui flotte', 'compagnon', 'cute-love-heart', 'l'],
  ]],
  [{ id: 'aventure', nom: 'Grande aventure', fond: '#DDF3E4' }, [
    ['Chapeau d’explorateur', 'tete', 'hat_explorer', 'r'], ['Tunique', 'haut', 'top_tunic', 'r'], ['Pantalon d’aventure', 'bas', 'bottom_cargo', 'c'], ['Sac de randonnée', 'dos', 'back_pack', 'r'],
    ['Lanterne', 'mainD', 'handR_lantern', 'c'], ['Bâton de marche', 'mainG', 'handL_stick', 'c'], ['Canne à pêche', 'mainD', 'handR_rod', 'c'], ['Carquois', 'dos', 'back_quiver', 'c'], ['Carte au trésor', 'mainG', 'handL_map', 'c'],
    ['Axolotl', 'compagnon', 'axolotl', 'l'],
  ]],
  [{ id: 'pirate', nom: 'Pirates', fond: '#BFD9FF' }, [
    ['Tricorne', 'tete', 'hat_pirate', 'r'], ['Manteau de pirate', 'haut', 'top_pirate', 'e'], ['Pantalon bouffant', 'bas', 'bottom_puffy', 'c', { p: CREME, s: CORAIL }], ['Bottes de pirate', 'chaussures', 'shoes_boots', 'c', { p: ANTHRACITE, s: '#26222A', a: CHOCO }],
    ['Cache-œil', 'visage', 'face_eyepatch', 'c'], ['Longue-vue', 'mainD', 'handR_spyglass', 'c'], ['Casque de scaphandrier', 'tete', 'diving-helmet', 'e'],
    ['Perroquet', 'compagnon', 'cute-parrot', 'l'],
  ]],
  [{ id: 'chevalier', nom: 'Chevaliers', fond: '#D9E4F2' }, [
    ['Heaume', 'tete', 'hat_knight', 'e'], ['Plastron', 'haut', 'top_armor', 'e'], ['Jambières', 'bas', 'bottom_armor', 'r'], ['Solerets', 'chaussures', 'shoes_sabatons', 'r'], ['Épée', 'mainD', 'handR_sword', 'r'],
    ['Bouclier', 'mainG', 'handL_shield', 'r'], ['Casque viking', 'tete', 'viking-helmet', 'r'], ['Cape rouge', 'dos', 'back_cape', 'r', { p: '#C43D32', s: SOLEIL }],
    ['Bébé dragon', 'compagnon', 'baby-dragon', 'l'],
  ]],
  [{ id: 'magie', nom: 'École de magie', fond: '#D9CCF8' }, [
    ['Robe de sorcier', 'haut', 'top_robe', 'e'], ['Chapeau étoilé', 'tete', 'hat_wizard', 'r'], ['Chapeau de sorcière', 'tete', 'witch-hat', 'r'], ['Babouches', 'chaussures', 'shoes_curly', 'c'], ['Baguette magique', 'mainD', 'handR_wand', 'r'],
    ['Grimoire', 'mainG', 'handL_book', 'c'], ['Potion', 'mainG', 'handL_potion', 'c'], ['Balai volant', 'mainD', 'witch-broom', 'r'],
    ['Licorne', 'compagnon', 'unicorn', 'l'],
  ]],
  [{ id: 'espace', nom: 'Dans l’espace', fond: '#C9D3F5' }, [
    ['Combinaison spatiale', 'haut', 'top_spacesuit', 'e'], ['Pantalon spatial', 'bas', 'bottom_pants', 'c', { p: BLANC, s: CIEL }], ['Bottes lunaires', 'chaussures', 'shoes_space', 'r'], ['Casque spatial', 'tete', 'hat_space', 'e'],
    ['Pistolet à bulles', 'mainD', 'handR_raygun', 'r'], ['Jetpack', 'dos', 'back_jetpack', 'e'],
    ['Combinaison d’or', 'haut', 'top_spacesuit', 'l', { p: '#F2B92E', s: '#FFF0C2', a: BLANC }],
  ]],
  [{ id: 'noel', nom: 'Hiver douillet', fond: '#DCEBFA' }, [
    ['Bonnet de Noël', 'tete', 'santa-hat', 'c'], ['Pull de Noël', 'haut', 'top_sweater', 'r', { p: ROUGE, m: 'etoiles', k: BLANC, s: BLANC, a: SOLEIL }], ['Jupe sapin', 'bas', 'bottom_skirt', 'c', { p: SAPIN, s: BLANC }], ['Pantalon chaud', 'bas', 'bottom_puffy', 'c', { p: '#C43D32', s: BLANC, m: 'carreaux', k: SAPIN }],
    ['Bottes fourrées', 'chaussures', 'shoes_boots', 'c', { p: '#B5483E', a: BLANC, s: CHOCO }], ['Sucre d’orge', 'mainD', 'candy-cane', 'c'], ['Chocolat chaud', 'mainG', 'hot-cocoa-mug', 'c'], ['Paquet cadeau', 'mainG', 'gift-box', 'r'],
    ['Bonhomme de neige', 'compagnon', 'snowman', 'l'],
  ]],
  [{ id: 'fete', nom: 'Jour de fête', fond: '#FFEBB0' }, [
    ['Chapeau pointu', 'tete', 'party-hat', 'c'], ['Chapeau de diplômé', 'tete', 'graduation-cap', 'r'], ['T-shirt confettis', 'haut', 'top_tshirt', 'c', { p: LILAS, m: 'pois', k: SOLEIL, g: 30 }], ['Pantalon doré', 'bas', 'bottom_pants', 'r', { p: '#F2C14A', s: BLANC, m: 'etoiles', k: '#FFF3C4' }],
    ['Baskets dorées', 'chaussures', 'shoes_sneakers', 'r', { p: '#F2B92E' }], ['Ballons', 'mainG', 'balloon', 'r'], ['Coupe des champions', 'mainD', 'trophy', 'e'],
    ['Ballons cœur', 'mainG', 'heart-balloon-bunch', 'l'],
  ]],
  [{ id: 'maison', nom: 'Copains de la maison', fond: '#FFE0DA' }, [
    ['Chaton', 'compagnon', 'cute-kitten', 'e'], ['Chat gris', 'compagnon', 'cute-cat', 'e'], ['Chiot', 'compagnon', 'cute-puppy', 'e'], ['Lapin', 'compagnon', 'cute-rabbit', 'e'], ['Hamster', 'compagnon', 'cute-hamster', 'r'], ['Tortue', 'compagnon', 'cute-turtle', 'r'],
    ['Ailes de fée', 'dos', 'back_wings', 'l'],
  ]],
  [{ id: 'foret', nom: 'Copains de la forêt', fond: '#CDEFD6' }, [
    ['Renard', 'compagnon', 'cute-fox', 'e'], ['Hérisson', 'compagnon', 'cute-hedgehog', 'r'], ['Écureuil', 'compagnon', 'cute-squirrel', 'r'], ['Hibou', 'compagnon', 'cute-owl', 'e'], ['Raton laveur', 'compagnon', 'cute-raccoon', 'e'], ['Faon', 'compagnon', 'cute-deer', 'e'], ['Grenouille', 'compagnon', 'cute-frog', 'r'],
    ['Gros nounours', 'compagnon', 'cute-bear', 'l'],
  ]],
  [{ id: 'ferme', nom: 'Copains de la ferme', fond: '#F4E8C8' }, [
    ['Canard', 'compagnon', 'cute-duck', 'e'], ['Cochon', 'compagnon', 'cute-pig', 'e'], ['Mouton', 'compagnon', 'cute-sheep', 'e'], ['Abeille', 'compagnon', 'cute-bee', 'r'],
    ['Manchot en vadrouille', 'compagnon', 'cute-penguin', 'l'],
  ]],
];
/** Un cadeau à ces niveaux. */
const CADEAUX: [number, Ligne][] = [
  [2, ['T-shirt Sliménage', 'haut', 'top_tshirt', 'r', { p: '#5B9BFF', s: SOLEIL, a: SOLEIL }]],
  [3, ['Petit slime', 'compagnon', 'slime', 'e']],
  [4, ['Short étoilé', 'bas', 'bottom_shorts', 'r', { p: MARINE, s: SOLEIL, m: 'etoiles', k: SOLEIL }]],
  [6, ['Baskets arc-en-ciel', 'chaussures', 'shoes_sneakers', 'r', { p: '#8E6BD1', s: SOLEIL, a: MENTHE }]],
  [8, ['Doudou sac à dos', 'dos', 'back_teddy', 'e']],
  [10, ['Cape du ménage', 'dos', 'back_cape', 'e', { p: '#4CC47A', s: BLANC }]],
  [13, ['Diadème', 'tete', 'tiara', 'e']],
  [16, ['Robe de gala', 'haut', 'top_robe', 'e', { p: MARINE, s: SOLEIL, m: 'etoiles', k: SOLEIL }]],
  [20, ['Couronne', 'tete', 'hat_crown', 'l']],
  [25, ['Ailes dorées', 'dos', 'back_wings', 'l', { p: '#FFE08A', s: '#F2B92E', a: BLANC }]],
  [30, ['Armure d’or', 'haut', 'top_armor', 'l', { p: BLANC, s: BLANC, a: ROUGE }]],
  [40, ['Cape royale', 'dos', 'back_cape', 'l', { p: '#7B2FA0', s: SOLEIL, m: 'etoiles', k: SOLEIL }]],
];

const idDe = (nom: string) => nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').toLowerCase().replace(/[^a-z0-9]+/g, '-');
function lire([nom, place, f, r = 'c', o = {}]: Ligne, plus: Partial<Habit> = {}): Habit {
  const c: Piece['c'] = {};
  if (o.p) c.primary = o.p;
  if (o.s) c.secondary = o.s;
  if (o.a) c.accent = o.a;
  if (f === 'face_glasses' && o.p) c.metal = o.p;
  if (nom === 'Armure d’or') c.metal = '#F2B92E';
  const piece: Piece = { f, c, motif: o.m, couleur2: o.k, grain: o.g, sur: o.sur, vire: o.vire, or: o.or };
  return { id: idDe(nom), nom, place, piece, rarete: R[r], prix: PRIX[R[r]], collection: null, ...plus };
}
export const COLLECTIONS: Collection[] = RANGEES.map(([c]) => c);
export const HABITS: Habit[] = [
  ...BASIQUES.map((l) => lire(l)),
  ...RANGEES.flatMap(([c, l]) => l.map((x, i) => lire(x, { collection: c.id, tresor: i === l.length - 1 || undefined }))),
  ...CADEAUX.map(([niveau, l]) => lire(l, { niveau })),
];
const PAR_ID = new Map(HABITS.map((h) => [h.id, h]));
export const habitDe = (id: string | undefined | null) => (id ? PAR_ID.get(id) ?? null : null);
export const collectionDe = (id: string | null) => COLLECTIONS.find((c) => c.id === id) ?? null;
export function piecesDe(collection: string) {
  const l = HABITS.filter((h) => h.collection === collection);
  return { pieces: l.filter((h) => !h.tresor), tresor: l.find((h) => h.tresor) ?? null };
}

// ---- Vitrine : trois habits à prix doux, différents chaque jour, les mêmes pour vous deux
export function vitrine(maison: string, date: string): Habit[] {
  const l = HABITS.filter((h) => !h.niveau && !h.tresor && h.rarete !== 'commune');
  let g = 2166136261;
  for (const x of `${maison}/${date}`) g = Math.imul(g ^ x.codePointAt(0)!, 16777619) >>> 0;
  return Array.from({ length: 3 }, () => {
    g = (Math.imul(g ^ (g >>> 15), 2246822519) + 12345) >>> 0;
    return l.splice(g % l.length, 1)[0];
  });
}
export const prixDuJour = (h: Habit, maison: string, date: string) =>
  vitrine(maison, date).some((x) => x.id === h.id) ? Math.round((h.prix * 0.7) / 5) * 5 : h.prix;
