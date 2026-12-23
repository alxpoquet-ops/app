import { habitDe } from './garderobe';
import { BULLOJIS, GESTES_DUEL, pointsDe } from './regles';
import type { Etat, Evenement } from './types';

export interface Annonce { titre: string; corps: string; tag: string; url: string }

/** Ce que l'autre téléphone doit apprendre par une notification. */
export function annonces(etat: Etat, evts: Evenement[]): { a: string; n: Annonce }[] {
  const nom = (id: string) => etat.membres.find((m) => m.id === id)?.nom ?? 'L’autre';
  const autres = (id: string) => etat.membres.filter((m) => m.id !== id).map((m) => m.id);
  const score = (moi: string, autre: string) => {
    const n = pointsDe(etat, moi) - pointsDe(etat, autre);
    return n > 0 ? `Tu gardes ${n} points d’avance cette semaine` : n < 0 ? `Tu as ${-n} points de retard cette semaine` : 'Égalité !';
  };
  return evts.flatMap((e) => {
    const vers = (ids: string[], titre: string, corps: string, tag: string, url: string) => ids.map((a) => ({ a, n: { titre, corps, tag, url } }));
    switch (e.type) {
      case 'gain': return autres(e.membre).flatMap((id) => vers([id], `${nom(e.membre)} a bossé`, `${e.texte}, +${e.points} points. ${score(id, e.membre)}`, 'gain', '/#/duo'));
      case 'duel': return vers(autres(e.membre), 'Duel du jour perdu', `${nom(e.membre)} a fini ses ${GESTES_DUEL} tâches en premier`, 'duel', '/#/duo');
      case 'bulloji': return vers(autres(e.de), nom(e.de), `${nom(e.de)} ${BULLOJIS.find((s) => s.humeur === e.humeur)?.texte ?? ''}`, 'bulloji', '/#/duo');
      case 'accord': return vers(autres(e.membre), `${nom(e.membre)} a gagné la semaine`, `Sa demande : « ${e.carte.titre} ». Tu es d’accord ?`, 'accord', '/#/bons');
      case 'reponse': return vers(autres(e.membre), e.oui ? 'C’est oui !' : 'Pas celle-là', e.oui ? `« ${e.carte.titre} » est dans tes bons` : 'Propose une autre demande', 'reponse', '/#/bons');
      case 'utilisee': return vers(autres(e.membre), `${nom(e.membre)} utilise un bon`, `« ${e.carte.titre} » : ${e.carte.detail}`, 'carte', '/#/bons');
      case 'habitOffert': return vers([e.a], `Cadeau de ${nom(e.de)}`, `« ${habitDe(e.id)?.nom ?? 'Un habit'} » est dans ton armoire`, 'habit', '/#/boutique');
      case 'offerte': return vers([e.a], `Cadeau de ${nom(e.de)}`, `« ${e.carte.titre} » est à toi`, 'carte', '/#/bons');
      case 'palier': return vers(autres(e.membre), `${nom(e.membre)} arrive à ${e.seuil} points`, e.bons > 1 ? `Et gagne ${e.bons} bons d’un coup` : 'Et gagne un bon au hasard', 'palier', '/#/chemin');
      case 'arrivee': return vers(autres(e.membre), 'Vous voilà deux !', `${nom(e.membre)} vient d’arriver`, 'arrivee', '/');
      default: return [];
    }
  });
}
