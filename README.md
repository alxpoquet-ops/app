# Applis

Une appli Android qui réunit toutes les autres : une case par appli, en plein écran.

- `appli/` : l'accueil, servi par le site. Ajouter une appli = ajouter une case ici, sans réinstaller quoi que ce soit.
- `menage/` et `modeles/` : les écrans du ménage en ligne, fabriqués par `outils/menage.mjs` depuis la branche du ménage (pas dans le dépôt). Les données restent dans l’extension du ménage, à laquelle on ne touche pas.
- `applis.php` : l’extension WordPress qui porte `appli/` et `menage/`, et l’adresse `/applis/`. Les modèles 3D ont la leur (`applis-modeles`).
- `android/` : l'appli. Chaque case s'ouvre sur place et garde sa page ; le ménage y a ses notifications ; le poêle, vraie appli à part, est installé et mis à jour à l'ouverture si sa signature est la bonne.
- `outils/apk.mjs` : fabrique l'APK. `prive/` (config, clé de signature, APK) n'est jamais publié : sans cette clé, plus de mise à jour possible de l'APK.

Mettre en ligne :

    node outils/menage.mjs <dossier de la branche du ménage>   # si le ménage a changé
    node outils/apk.mjs                                        # si android/ a changé, après avoir augmenté "moi" dans appli/telephone.json
    sh outils/zip.sh                                           # telechargement/applis.zip, à installer sur le site par-dessus le précédent
