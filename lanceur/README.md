# Le lanceur

Une seule appli installable qui rassemble toutes les autres. On l'installe une fois
sur l'écran d'accueil ; ensuite elle s'ouvre comme une vraie appli et **se met à jour
toute seule** à chaque ouverture (service worker, réseau d'abord).

Le titre affiché (« Mes applications » par défaut) se règle sur le site, jamais dans ce
dépôt public. Aucune donnée personnelle ici.

## Les tuiles

Chaque appli est une tuile de `APPS` dans `index.html` :

- `lien` — une page web servie en direct (ex. `/tirelire/`, `/travaux/`). Toujours à jour,
  aucune réinstallation. Marquée « À jour toute seule ».
- `paquet` — une appli déjà installée sur le téléphone (ex. `fr.calecon`, `fr.monpoele`),
  ouverte par Android. Marquée « Appli du téléphone ».

Pour faire passer une appli de `paquet` à `lien`, il suffit de lui donner une adresse web
servie en direct (voir le cas Ménage plus bas).

## Mettre à jour

À chaque changement des fichiers, monter `VERSION` dans `sw.js` : les téléphones qui ont
le lanceur installé se rafraîchissent à l'ouverture suivante.

## Mettre en ligne

Les fichiers sont autonomes (aucune étape de construction). Deux façons :

1. **Sur le site** (recommandé) : les servir sous un chemin, par ex. `/`, et utiliser des
   adresses relatives (`/tirelire/`, `/travaux/`) pour que tout reste sur le même site.
2. **N'importe quel hébergement statique**, en mettant alors les adresses complètes des applis.

| Fichier | Rôle |
|---|---|
| `index.html` | la page et la liste des applis |
| `sw.js` | la mise à jour automatique et l'ouverture hors ligne |
| `manifeste.webmanifest`, `icone*` | pour l'installer sur l'écran d'accueil |
