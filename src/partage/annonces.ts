import { habitDe } from './garderobe';
import { attentesDe, BONUS_DEFI, BONUS_MEDAILLE, BONUS_MISSION, BONUS_PARFAIT, BULLOJIS, dateDe, defiDe, direJour, medailleDe, missionDe, pointsDe, RANGS } from './regles';
import type { Etat, Evenement } from './types';

export interface Annonce { titre: string; corps: string; tag: string; url: string }

/** Ce que l'autre téléphone doit apprendre par une notification. */
export function annonces(etat: Etat, evts: Evenement[], maintenant = Date.now()): { a: string; n: Annonce }[] {
  const nom = (id: string) => etat.membres.find((m) => m.id === id)?.nom ?? 'L’autre';
  const autres = (id: string) => etat.membres.filter((m) => m.id !== id).map((m) => m.id);
  const score = (moi: string, autre: string) => {
    const n = pointsDe(etat, moi) - pointsDe(etat, autre);
    return n > 0 ? `Tu gardes ${n} points d’avance cette semaine` : n < 0 ? `Tu as ${-n} points de retard cette semaine` : 'Égalité !';
  };
  return evts.flatMap((e) => {
    const vers = (ids: string[], titre: string, corps: string, tag: string, url: string) => ids.map((a) => ({ a, n: { titre, corps, tag, url } }));
    switch (e.type) {
      case 'fait': {
        // Une seule notification, même après plusieurs tâches.
        const l = attentesDe(etat, e.membre);
        return vers(autres(e.membre), l.length > 1 ? `${nom(e.membre)} a fait ${l.length} tâches` : `${nom(e.membre)} a fait une tâche`, `${l.map((g) => g.nom).join(', ')}. Touche ici pour valider`, 'a-valider', '/');
      }
      case 'confirme': return vers([e.a], e.oui ? `${nom(e.membre)} a validé : +${e.points} points` : 'À revoir ensemble', e.oui ? `${e.noms.join(', ')}. ${score(e.a, e.membre)}` : `${nom(e.membre)} n’a pas validé : ${e.noms.join(', ')}`, 'confirme', '/#/duo');
      case 'duel': return vers([e.membre], 'Défi du jour gagné !', `« ${defiDe(etat).nom} » : +${BONUS_DEFI} bulles`, 'duel', '/#/duo');
      case 'mission': return vers([e.membre], 'Défi de la semaine réussi !', `« ${missionDe(e.id)?.nom ?? 'Défi'} » : +${BONUS_MISSION} bulles`, 'mission', '/#/duo');
      case 'bulloji': return vers(autres(e.de), nom(e.de), `${nom(e.de)} ${BULLOJIS.find((s) => s.humeur === e.humeur)?.texte ?? ''}`, 'bulloji', '/#/duo');
      case 'accord': return vers(autres(e.membre), `${nom(e.membre)} a gagné la semaine`, `Son bon ultime : « ${e.carte.titre} ». Tu es d’accord ?`, 'accord', '/#/bons');
      case 'reponse': return vers(autres(e.membre), e.oui ? 'C’est oui !' : 'Pas celle-là', e.oui ? `« ${e.carte.titre} » est dans tes bons` : 'Propose autre chose pour ton bon ultime', 'reponse', '/#/bons');
      case 'aValider': return vers(autres(e.membre), `${nom(e.membre)} veut utiliser un bon`, `« ${e.carte.titre} ». Touche ici pour valider`, `bon-${e.carte.id.slice(-12)}`, '/#/bons');
      case 'validee': return vers(autres(e.membre), e.oui ? 'Bon validé !' : 'Pas maintenant', e.oui ? `${nom(e.membre)} dit oui pour « ${e.carte.titre} »` : `« ${e.carte.titre} » reste dans tes bons`, `bon-${e.carte.id.slice(-12)}`, '/#/bons');
      case 'habitOffert': return vers([e.a], `Cadeau de ${nom(e.de)}`, `« ${habitDe(e.id)?.nom ?? 'Un habit'} » est dans ta garde-robe`, 'habit', '/#/garde-robe');
      case 'offerte': return vers([e.a], `Cadeau de ${nom(e.de)}`, `« ${e.carte.titre} » est à toi`, 'carte', '/#/bons');
      case 'objectif': return vers([e.membre], 'Objectif atteint !', `Tu as tes ${e.objectif} points. Reste en tête jusqu’à dimanche soir pour le bon ultime`, 'objectif', '/#/objectif');
      case 'palier': return vers([e.membre], `Tu arrives à ${e.seuil} points !`, e.bons > 1 ? `Tu gagnes ${e.bons} bons d’un coup` : 'Tu gagnes un bon. Viens le gratter', 'palier', '/#/gratter');
      case 'confie': return vers([e.a], `${nom(e.de)} te confie une tâche`, `« ${e.texte} », ${direJour(e.date, dateDe(maintenant)).toLowerCase()}. Un coup de main ?`, 'confie', '/');
      case 'parfait': return vers([e.membre], 'Journée parfaite !', e.coffre ? 'Tu gagnes un coffre. Viens l’ouvrir' : `Tout l’agenda du jour est fait : +${BONUS_PARFAIT} bulles`, 'parfait', e.coffre ? '/#/coffre' : '/');
      case 'medaille': return vers([e.membre], `Médaille ${RANGS[e.rang] === 'or' ? 'd’or' : RANGS[e.rang] === 'argent' ? 'd’argent' : 'de bronze'} !`, `« ${medailleDe(e.id)?.nom ?? 'Bravo'} » : +${BONUS_MEDAILLE[e.rang]} bulles`, 'medaille', '/#/medailles');
      case 'arrivee': return vers(autres(e.membre), 'Vous voilà deux !', `${nom(e.membre)} vient d’arriver`, 'arrivee', '/');
      default: return [];
    }
  });
}
