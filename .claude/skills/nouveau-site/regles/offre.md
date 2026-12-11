# L'offre (depuis le 6 décembre 2026)

`src/config.js` fait foi. Si un prix diffère entre ce fichier et la configuration, c'est la configuration qui a raison : corrige ce fichier.

## Deux sites, « votre site dès 500 € »

Le Site Maxi s'appelle **Site Ultra** depuis le 6 décembre 2026 (Alex). « Maxi » ne désigne plus que l'ancien abonnement (aujourd'hui « Évolution ») et un monstre : on ne dit plus « Site Maxi ».

- **Site Starter : 500 € la création** (depuis le 11 décembre 2026, Alex : « un site à 500 euros et 250 l'option boutique » ; avant : 400 €). Le site comme avant : les parties essentielles (accueil, présentation, services et tarifs, galerie, questions fréquentes, contact), rempli avec les informations et les photos du client, **plus 5 pages de visibilité Google comprises**. Pas de boutique. Type de commande : `une-page`.
- **Site Ultra : 750 € la création** (le Starter et la boutique à 250 € de plus ; avant : 800 €). Tout le Starter, **la boutique en ligne complète** (produits et services en nombre illimité, panier, paiement sécurisé par carte bancaire, Apple Pay et Google Pay avec Stripe, aussi PayPal, virement, chèque ou paiement à la livraison au choix, achat sans compte obligatoire, e-mails de commande, livraison et retrait réglés par le client, catalogue, prix et promotions gérés par lui depuis « Ma boutique »), **20 pages de visibilité Google comprises**, et **le nom de domaine offert** s'il est libre. Type de commande : `boutique`.
- **Avec les deux : 6 mois de forfait Mini offerts.** Ils sont crédités tout seuls au paiement de la commande (seulement si le client prend le forfait Mini) ; le forfait démarre à la mise en ligne du site et ne coûte rien pendant ces 6 mois. Aucun agent n'a rien à faire pour ça : on le dit juste au client, sans se tromper. Plus de « première année offerte » ni de « 12 mois offerts ».
- **Le nom de domaine.** Le client qui n'en a pas : **50 € de plus à la commande, une seule fois**, pour l'achat du nom de domaine à son nom, les réglages, la liaison avec le serveur des Minis Monstres et le https. **Offert avec le Site Ultra** si le nom est libre. Le client qui garde son nom de domaine ne paie rien de plus (et n'a plus de mois offert pour ça). Le renouvellement chaque année du nom de domaine acheté par nous est compris dans le forfait Mini.
- **Offre de lancement : -20 %** sur la création avec le code **LANCEMENT20** (case « Code promo » en commandant), jusqu'au 31 janvier 2027 : Site Starter 400 €, Site Ultra 600 €. Un seul code par commande ; le nom de domaine (50 €) n'est pas remisé. Les prix affichés restent « dès 500 € » ; jamais de prix barré ni de « au lieu de ».
- **Les pages de visibilité Google comprises** (5 ou 20) sont faites par le constructeur **avec le site** et partent avec lui : le chantier les donne dans `pages_google_comprises` (0 pour une commande d'avant le 6 décembre 2026). Sujets choisis pour l'activité et la ville du client (règles de `google`, partie 2).
- **Page de visibilité Google en plus : 10 € la page**, à l'unité ou en pack de 5 ou 10. Commandée depuis l'espace client, écrite et mise en ligne automatiquement par l'atelier, puis annoncée au client par e-mail.
- Les anciennes commandes (Site Essentiel à 749 €, option e-commerce à + 200 €, ancien Site Visibilité, commandes d'avant le 6 décembre 2026) se font comme prévu à leur commande, avec les mois offerts qui leur ont été crédités.

## Ce que le chantier dit de l'offre (création automatique)

Pour chaque commande, `GET /aled08/v1/atelier/chantiers` donne `type`, `pages_google_comprises` et `offre` :

| Champ de `offre` | Ce que ça veut dire |
|---|---|
| `nom` | « Site Starter » ou « Site Ultra » (le nom à écrire au client) |
| `boutique` | vrai : Site Ultra, la boutique est à faire avec le site (règles « Avec la boutique » de `visuel`, `legal`, `vitesse-accessibilite`, `controle-qualite`) ; faux : pas de boutique |
| `pages_google` | les pages de visibilité Google de l'offre (5 ou 20) ; c'est `pages_google_comprises` qui compte pour la commande |
| `domaine` | l'adresse du site |
| `domaine_a_acheter` | vrai : nous achetons le nom de domaine au nom du client et le mettons en place (fait par la mise en ligne automatique, `installation`) ; faux : il garde le sien, ou il n'y a pas d'hébergement chez nous |
| `domaine_paye` | ce que le client a payé pour le nom de domaine (50 € avec le Starter, 0 sinon) |
| `domaine_offert` | vrai : le nom de domaine est offert (Site Ultra) |
| `mois_offerts` | les mois de forfait Mini crédités au paiement (6) ; rien à faire, seulement à dire juste |

## Ensuite, au choix

- **Forfait Autonome : 0 € par mois.** Le client gère tout lui-même et repart avec l'export de son site.
- **Forfait Mini : 9 € par mois, sans engagement**, après les 6 mois offerts. Hébergement, renouvellement du nom de domaine, sauvegardes, sécurité, maintenance, modifications incluses, espace client. Les clients d'avant le 6 décembre 2026 gardent leur prix.

## Ce qu'on dit d'un prix

Cerise, le Répondeur, Jarvis et tous les agents disent les mêmes prix, ceux-ci, et seulement ceux-ci : **Site Starter 500 €, Site Ultra 750 €, -20 % avec LANCEMENT20 jusqu'au 31 janvier 2027, nom de domaine 50 € (offert avec le Site Ultra), 6 mois de forfait Mini offerts, puis 9 € par mois sans engagement.** Le Répondeur ne dit que ce qui est dans ses `faits` (tirés de la même configuration). Un devis, un prix négocié, un cas particulier : c'est pour Alex (`escalade`).

## Ce qu'on promet

- **Prêt en moins d’une semaine**, une fois le questionnaire reçu. La base est préconfigurée.
- **Pas de rendez-vous téléphonique.** Tout passe par le questionnaire de l'espace client et par les messages.
- **Une première version (V1) en ligne**, que le client met à son goût : il modifie lui-même ses textes et ses photos, à volonté, et demande le reste.
- **Préconfiguré ne veut pas dire identique** : ce qui est prêt d'avance, c'est le code invisible. Chaque site garde sa personnalité.

## Les mots à employer

| On dit | On ne dit plus |
|---|---|
| « votre site dès 500 € », « le Site Starter », « le Site Ultra » | « Site Essentiel », « Site Maxi », « option e-commerce », « au lieu de », « première année offerte » |
| « Mes modifications » (l'onglet) | « Mes demandes » |
| « Modifier mon site moi-même » (le bouton) | |
| « la boutique du Site Ultra » | « Site Boutique », « option e-commerce » |
| « pages de visibilité Google » | « Site Visibilité », « pack SEO » |
| « prêt en moins d’une semaine » | « quelques jours », « révisions illimitées », « rendez-vous de découverte » |
| « votre application » ou « votre espace client » | « back-office », « tableau de bord WordPress » |

## Les questions de départ (parcours avec Alex)

À poser avec AskUserQuestion, dans cet ordre, puis résumer en trois lignes :

1. **Le nom de domaine** (texte libre), et s'il est déjà acheté.
2. **Le site** : Site Starter (5 pages Google comprises) ou Site Ultra (boutique, 20 pages Google, nom de domaine offert). Des pages de visibilité Google achetées en plus ? Combien ?
3. **Le forfait** : Autonome, ou Mini (6 mois offerts avec les deux sites ; nom de domaine acheté par nous : 50 € avec le Starter, offert avec l'Ultra ; rien de plus s'il garde le sien).
4. **Le client** : prénom, nom de l'activité, métier, ville, e-mail, téléphone.
5. **Le contenu** : textes prêts ou à écrire, photos, logo, couleurs ou ambiance voulue.
