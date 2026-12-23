# Sliménage

Le ménage à deux, avec des slimes. Une appli qui s'installe sur Android sans passer par le Play Store. Les deux téléphones restent synchronisés en direct.

## Mettre en ligne (une seule fois, environ 15 minutes)

Il faut un compte [Cloudflare](https://dash.cloudflare.com/sign-up). L'offre gratuite suffit largement pour deux personnes.

1. Le code doit être sur la branche `main` de ce dépôt.
2. Dans Cloudflare : **Workers & Pages**, puis **Create application**, puis **GitHub**. Choisis ce dépôt.
3. Remplis :
   - nom du projet : `slimenage` (exactement ce nom, sinon la mise en ligne échoue)
   - Build command : `npm run build`
   - Deploy command : `npx wrangler deploy`
4. **Save and Deploy**. Cloudflare donne une adresse qui finit par `workers.dev`.
5. **Crée votre maison tout de suite.** Une seule maison est autorisée : la première créée prend la place.

Ensuite, chaque changement sur `main` se met en ligne tout seul.

## Réveiller le Génie (facultatif)

Tout marche sans lui, sauf les vœux écrits.

1. Sur [platform.claude.com](https://platform.claude.com), crée une clé API réservée à Sliménage et fixe une limite de dépense mensuelle. Un abonnement Claude ne comprend pas de clé API : c'est facturé à part.
2. Dans Cloudflare : ouvre `slimenage`, **Settings**, **Variables and Secrets**, **Add**. Type **Secret**, nom `ANTHROPIC_API_KEY`, colle la clé, puis **Deploy**.

Ne mets jamais la clé dans le code ni dans un message. Le modèle utilisé conserve les données 30 jours chez Anthropic. Si ce modèle décline un vœu, un autre modèle Claude peut prendre le relais.

## Installer sur les téléphones

1. Ouvre l'adresse dans Chrome et crée la maison.
2. Touche **Envoyer l'invitation** : l'autre ouvre le lien et choisit son slime.
3. Sur chaque téléphone : **Installer l'appli** (ou menu ⋮ de Chrome, puis « Ajouter à l'écran d'accueil »), puis **Activer les notifications**.

Avant de changer de téléphone : **La maison**, puis **Nouveau téléphone ?**. Si les deux téléphones sont perdus sans code, la maison ne peut plus être rouverte. Il faut alors mettre `MAISONS_MAX` à `2` dans `wrangler.jsonc` pour en créer une nouvelle.

## Pour les développeurs

| Commande | Effet |
| --- | --- |
| `npm run dev` | Appli complète en local. Mettre la clé dans `.dev.vars` pour le Génie. |
| `npm test` | Règles du jeu et chiffrement des notifications |
| `npm run e2e` | Deux téléphones simulés, avec un faux Génie. Demande Playwright. |
| `npm run types` | Vérification TypeScript |
| `node outils/icones.mjs` | Refait les icônes |

- `src/partage/regles.ts` : toutes les règles du jeu, sans dépendance.
- `src/serveur/` : Cloudflare Worker. Une maison = un Durable Object.
- `src/app/` : l'interface, en Preact.
