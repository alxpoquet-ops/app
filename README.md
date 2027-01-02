# Applis

Une appli Android qui réunit toutes les autres : une case par appli, en plein écran.

- `appli/` : l'accueil, servi par le site. Ajouter une appli = ajouter une case ici, sans réinstaller quoi que ce soit.
- `outils/site.mjs` : fabrique les deux extensions du site. `applis` porte l’accueil et les écrans du ménage (pris dans la branche du ménage), `applis-modeles` ses modèles 3D en paquets. Peu de gros fichiers, car l’hébergeur bloque au-delà d’une quarantaine de demandes d’un coup. Les données du ménage restent dans son extension à lui, à laquelle on ne touche pas.
- `applis.php` : l’adresse `/applis/`.
- `android/` : l'appli. Chaque case s'ouvre sur place et garde sa page ; le ménage y a ses notifications ; le poêle, vraie appli à part, est installé et mis à jour à l'ouverture si sa signature est la bonne.
- `outils/apk.mjs` : fabrique l'APK. `prive/` (config, clé de signature, APK) n'est jamais publié : sans cette clé, plus de mise à jour possible de l'APK.

Mettre en ligne :

    node outils/apk.mjs                     # seulement si android/ a changé, après avoir augmenté "moi" dans appli/telephone.json
    node outils/site.mjs <dossier du ménage>  # telechargement/applis.zip, et applis-modeles.zip si les modèles ont changé

puis installer le ZIP sur le site par-dessus le précédent. Les téléphones prennent la nouvelle version à l’ouverture.
