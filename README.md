# Nos travaux

Extension WordPress : une appli privée, servie sur `/travaux/`, pour suivre les travaux d'une maison à plusieurs.

- Les **pièces** sont dessinées dans une maison en coupe. Chacune se peint à mesure que ses tâches avancent, le toit montre l'avancement de l'ensemble.
- Chaque **tâche** a une petite description et la liste de ce qu'il faut acheter (quantité, prix). Le budget, ce qui est déjà acheté et ce qui reste se calculent tout seuls.
- Tout se met à jour **en direct** chez les autres, et un journal dit qui a changé quoi. Une suppression se rattrape.
- Un **lien de partage** montre tout à quelqu'un sans compte, en lecture seule, avec ou sans les prix.

Elle n'ajoute rien aux pages du site. Il faut WordPress 6.2 et PHP 8.1 au moins.

## Comment se calcule l'avancement

Une tâche faite compte pour 1, une tâche en cours pour moitié. Le pourcentage d'une pièce est la moyenne de ses tâches, celui de la maison la moyenne de toutes les tâches : une pièce bien remplie pèse donc plus lourd. Ce qui est dans une tâche faite compte comme déjà acheté.

## Installer

Installer le dépôt comme une extension, dans un dossier `travaux`, puis l'activer. Le premier lien d'entrée se demande avec un compte administrateur du site :

    POST /wp-json/travaux/v1/invitation   { "nom": "Prénom" }

Le lien reçu sert une fois, pendant 7 jours : on y choisit son mot de passe. Ensuite, tout se fait dans les réglages de l'appli. `POST /wp-json/travaux/v1/retirer { "nom" }` retire quelqu'un, `GET /wp-json/travaux/v1/etat` donne l'état de la maison.

## Le code

| Fichier | Rôle |
|---|---|
| `inc/donnees.php` | lire et écrire les deux options du site, avec un verrou ; écrire le signal |
| `inc/acces.php` | personnes, mots de passe, appareils, invitations |
| `inc/chantier.php` | pièces, tâches, journal, corbeille, partages |
| `inc/api.php` | `POST /travaux/api` pour l'appli, `/wp-json/travaux/v1/` pour l'administrateur |
| `inc/page.php` | sert l'appli sur `/travaux/` |
| `appli/` | l'appli : HTML, CSS, JavaScript et service worker, sans étape de construction |

À chaque changement dans `appli/`, augmenter la version dans `travaux.php` (en-tête et constante) : elle fait recharger les fichiers sur les téléphones et remplace le cache du service worker.

## Une vraie appli

La page est installable sur l'écran d'accueil (manifeste + service worker) et s'ouvre en plein écran. Le service worker (`appli/sw.js`) garde la coquille en mémoire : ouverture instantanée, même hors réseau, sans redemander les fichiers au site. Les réglages proposent de l'installer.

## En direct, sans déranger

Chaque téléphone suit en direct ce que fait l'autre : un mot en bas et un éclat sur la tâche touchée, plus un petit son facultatif (éteint au départ, réglable). Tout est local : aucune notification n'est envoyée, et personne n'est prévenu quand on regarde. Le son utilise l'API Web Audio (aucun fichier, compatible avec la CSP stricte).

## Peu d'appels à PHP

Certains hébergeurs freinent vite (erreur 429) les appels à PHP venus d'une même adresse, et toute une maison partage la même. Alors seuls la page, le manifeste, le service worker et `/travaux/api` passent par WordPress, et le service worker sert le reste depuis sa mémoire. Pour le direct, les téléphones regardent un petit fichier, `uploads/travaux/….txt`, qui ne contient que le numéro de version de la maison, et n'appellent l'API que s'il a changé.

Désactiver l'extension garde les données. La supprimer les efface.

Police : Bricolage Grotesque, licence OFL (`appli/police-licence.txt`).
