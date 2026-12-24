/* Écrit à l'ancienne exprès : prévient quand le navigateur du téléphone est trop vieux pour l'appli. */
if (!window.CSS || !CSS.supports || !CSS.supports('color', 'light-dark(red, blue)')) {
  window.tropVieux = true;
  document.body.style.cssText = 'margin:0;padding:48px 24px;background:#FFE3EC;color:#2E2A47;font:18px/1.5 sans-serif';
  var ici = document.getElementById('appli');
  ici.textContent = window.TirelireAndroid ? 'Il faut mettre à jour ton téléphone : ouvre le Play Store, cherche « Android System WebView », puis « Chrome », et touche « Mettre à jour ». Relance ensuite Tirelire.' : 'Ce navigateur est trop ancien pour Tirelire. Mets-le à jour, puis reviens ici.';
}
