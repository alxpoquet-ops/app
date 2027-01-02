'use strict';
/* L'accueil : une case par appli. Dans l'appli Android (window.Applis), elles s'ouvrent sur place et restent ouvertes ;
 * dans un navigateur, ce sont de simples liens. Ajouter une appli ici suffit : rien à réinstaller. */
const coque = window.Applis;
const COULEURS = { tirelire: '#FFE3EC', maison: '#DDEDFB', menage: '#8CCBF4' };
if (coque) document.getElementById('poele').hidden = false;
document.getElementById('applis').addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || !coque) return;
  e.preventDefault();
  if (a.id === 'poele') coque.poele(); else coque.ouvrir(a.id, a.href, COULEURS[a.id] || '#FFFFFF');
});
/* Appelée par l'appli Android pendant qu'elle installe le poêle (0 à 100, puis 0 quand c'est fini). */
window.avancement = p => document.getElementById('poele').style.setProperty('--p', p + '%');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'neuf') location.reload(); });
  navigator.serviceWorker.startMessages();
  navigator.serviceWorker.controller?.postMessage('neuf ?');
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
