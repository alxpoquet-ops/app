# Famille Dragon

Le ménage à deux, sur une petite planète. Chaque tâche rapporte des points et des bulles : tous les 100 points, on gratte un bon tiré au hasard dans la boîte ; les bulles habillent un petit personnage en 3D. Les deux téléphones restent reliés en direct.

- **L'agenda** : l'écran principal. Les tâches sont déjà posées, jour par jour, pour chaque personne : tous les X jours, semaines ou mois, à jours fixes, une seule fois, ou au besoin. Une tâche est à quelqu'un, ou chacun son tour, et la charge reste équilibrée. Vues jour, semaine et mois.
- **Les récompenses** : journée parfaite, coffre toutes les trois journées parfaites, et 16 médailles en bronze, argent et or.
- **Les personnages** : 27 à incarner (dragons, renard, hibou…) et 46 compagnons.
- **La boutique** : 243 habits, accessoires et compagnons, à essayer avant d'acheter ou à offrir à l'autre.
- **La garde-robe** : tout ce qu'on possède, une touche pour mettre ou enlever, et une tenue surprise.
- **24 collections** : quand elle est complète, le trésor est offert.
- **La boîte à bons** : McDo, grasse mat', massage… Un bon à gratter à chaque palier, dans la limite d'un budget. On la remplit ensemble. Un bon ne sert que quand l'autre l'a validé.
- **La semaine** : le total ne redescend jamais, le compteur de la semaine repart de zéro le lundi. Il y a un objectif à atteindre, en sept étapes. La personne qui l'atteint et qui est en tête le dimanche soir écrit elle-même son « bon ultime ».
- **La confiance** : une tâche cochée ne compte que quand l'autre l'a validée. Sans réponse, elle est validée au bout d'un jour, ou quand la semaine se termine.
- **En direct** : l'écran de l'autre montre son personnage en grand. Les tours, les essais et les changements de tenue s'y voient pendant qu'ils se font.
- **Le mois** : la tête de chacun sur les jours où une tâche a été faite, le nombre de tâches qui viennent, et le détail en touchant le jour.
- **Le défi du jour, les bullojis**, et des limites réglables.

Il y a deux façons de la faire vivre : une vraie appli Android reliée à un site WordPress, ou un site installable chez Cloudflare.

## Appli Android et site WordPress

1. Créer `.env.telephone` avec `VITE_SERVEUR=https://votre-site/wp-json/calecon/v1/jeu`.
2. `npm run telephone`, avec `ANDROID_OUTILS` (dossier des build-tools) et `ANDROID_JAR` (android.jar).
3. Installer `sortie/calecon-balai-extension.zip` sur le site, et l'APK de `sortie/` sur les deux téléphones.

`.env.telephone` et `sortie/calecon.keystore` ne vont jamais dans le dépôt. Sans la même clé de signature, une nouvelle version ne peut pas remplacer l'ancienne sur les téléphones.

## Autre voie : Cloudflare

Il faut un compte [Cloudflare](https://dash.cloudflare.com/sign-up). L'offre gratuite suffit largement pour deux personnes.

1. Le code doit être sur la branche `main` de ce dépôt.
2. Dans Cloudflare : **Workers & Pages**, puis **Create application**, puis **GitHub**. Choisis ce dépôt.
3. Remplis :
   - nom du projet : `calecon` (exactement ce nom, sinon la mise en ligne échoue)
   - Build command : `npm run build`
   - Deploy command : `npx wrangler deploy`
4. **Save and Deploy**. Cloudflare donne une adresse qui finit par `workers.dev`.
5. **Crée votre maison tout de suite.** Une seule maison est autorisée : la première créée prend la place.

Ensuite, chaque changement sur `main` se met en ligne tout seul.

## Installer sur les téléphones

1. Ouvre l'adresse dans Chrome et crée la maison.
2. Touche **Envoyer l'invitation** : l'autre ouvre le lien et crée son personnage.
3. Sur chaque téléphone : **Installer l'appli** (ou menu ⋮ de Chrome, puis « Ajouter à l'écran d'accueil »), puis **Activer les notifications**.

Avant de changer de téléphone : **La maison**, puis **Nouveau téléphone ?**. Si les deux téléphones sont perdus sans code, la maison ne peut plus être rouverte. Il faut alors mettre `MAISONS_MAX` à `2` dans `wrangler.jsonc` pour en créer une nouvelle.

## Pour les développeurs

| Commande | Effet |
| --- | --- |
| `npm run dev` | Appli complète en local. |
| `npm test` | Règles du jeu et chiffrement des notifications |
| `npm run e2e` | Deux téléphones simulés. Demande Playwright. |
| `node tests/telephone.mjs` | L'appli Android contre un WordPress local |
| `npm run types` | Vérification TypeScript |
| `node outils/trois/marque.mjs` | Refait le logo et les icônes |

- `src/partage/regles.ts` : toutes les règles du jeu, sans dépendance. `agenda.ts` : les prochaines dates et le partage des tâches, à garder identique dans l'extension (`calecon_prochaine`).
- `src/serveur/` : Cloudflare Worker. Une maison = un Durable Object.
- `src/partage/garderobe.ts` : le catalogue des habits et des collections.
- `src/app/` : l'interface, en Preact. `src/app/trois/` : les personnages en 3D.
- `wordpress/`, `android/` : l'extension et l'appli Android.
- `outils/trois/` : préparation des modèles et des vignettes.

Les modèles 3D viennent de [Grab3D](https://grab3d.com), licence CC0 1.0. Liste dans `public/modeles/CREDITS.md`.
