/** Ce que la coque Android sait faire. Absent dans un navigateur ordinaire. */
interface Coque {
  partager(texte: string): void;
  relier(serveur: string, jeton: string): void;
  notifications(): boolean;
  activer(): void;
  couper(): void;
}
export const coque = (window as unknown as { Calecon?: Coque }).Calecon ?? null;

/** Bouton Retour du téléphone. Renvoie false s'il faut quitter l'appli. */
(window as unknown as { retour: () => boolean }).retour = () => {
  const panneau = document.querySelector<HTMLDialogElement>('dialog[open]');
  if (panneau) { panneau.close(); return true; }
  const fete = document.querySelector('.fete');
  if (fete) { [...fete.querySelectorAll('button')].at(-1)?.click(); return true; }
  if (location.hash.replace(/^#\/?/, '') === '') return false;
  location.hash = document.querySelector('.entete a.rond')?.getAttribute('href') ?? '#/';
  return true;
};
