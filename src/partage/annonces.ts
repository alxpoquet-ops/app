import { habitDe } from './garderobe';
import { SLIMOJIS } from './regles';
import type { Etat, Evenement } from './types';

export interface Annonce { titre: string; corps: string; tag: string; url: string }

/** Ce que l'autre téléphone doit apprendre par une notification. */
export function annonces(etat: Etat, evts: Evenement[]): { a: string; n: Annonce }[] {
  const nom = (id: string) => etat.membres.find((m) => m.id === id)?.nom ?? 'L’autre';
  const autres = (id: string) => etat.membres.filter((m) => m.id !== id).map((m) => m.id);
  return evts.flatMap((e) => {
    const vers = (ids: string[], titre: string, corps: string, tag: string, url: string) => ids.map((a) => ({ a, n: { titre, corps, tag, url } }));
    switch (e.type) {
      case 'gain': return vers(autres(e.membre), `${nom(e.membre)} a bossé`, `${e.texte}, +${e.points} points pour la maison`, 'gain', '/#/duo');
      case 'slimoji': return vers(autres(e.de), nom(e.de), `${nom(e.de)} ${SLIMOJIS.find((s) => s.humeur === e.humeur)?.texte ?? ''}`, 'slimoji', '/#/duo');
      case 'accord': return vers(autres(e.membre), `${nom(e.membre)} a fait un vœu`, `« ${e.carte.titre} » : tu es d’accord ?`, 'accord', '/#/cartes');
      case 'reponse': return vers(autres(e.membre), e.oui ? 'C’est oui !' : 'Ce sera pour une autre fois', e.oui ? `« ${e.carte.titre} » est dans tes cartes` : 'Tes bulles sont rendues', 'reponse', '/#/cartes');
      case 'utilisee': return vers(autres(e.membre), `${nom(e.membre)} joue une carte`, `« ${e.carte.titre} » : ${e.carte.detail}`, 'carte', '/#/cartes');
      case 'habitOffert': return vers([e.a], `Cadeau de ${nom(e.de)}`, `« ${habitDe(e.id)?.nom ?? 'Un habit'} » est dans ton armoire`, 'habit', '/#/boutique');
      case 'offerte': return vers([e.a], `Cadeau de ${nom(e.de)}`, `« ${e.carte.titre} » est à toi`, 'carte', '/#/cartes');
      case 'palier': return vers(etat.membres.map((m) => m.id), e.final ? 'Le grand coffre est ouvert !' : `Palier ${e.seuil} atteint`, e.texte, 'palier', '/#/frise');
      case 'arrivee': return vers(autres(e.membre), 'Vous voilà deux !', `${nom(e.membre)} vient d’arriver`, 'arrivee', '/');
      default: return [];
    }
  });
}
