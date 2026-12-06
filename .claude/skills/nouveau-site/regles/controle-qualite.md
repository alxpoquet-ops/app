# Le contrôle avant de livrer

À passer en entier, sur le site en ligne, avant `livrer`. Un point qui ne passe pas se corrige ; s'il ne peut pas l'être, il est dit dans la note pour Alex et, si cela concerne le client, dans son résumé.

## 1. Le contenu

- [ ] Le site n'est pas le jumeau d'un site récent : règle « Jamais deux sites pareils » de `visuel.md`, empreinte notée dans la mémoire.
- [ ] Chaque phrase de chaque page vient du client (sauf le savoir général des pages de conseils). Relis phrase par phrase.
- [ ] Aucun service, prix, horaire, délai, zone, avis, chiffre ou promesse qu'il n'a pas donné.
- [ ] Plus aucun texte [entre crochets], aucun texte de remplissage.
- [ ] Les parties sans matière sont retirées ou marquées « bientôt ».
- [ ] Le site est cohérent avec les réglages de son espace (boutique en pause = aucun prix ni paiement nulle part).
- [ ] Le texte et les photos sont dans le contenu des pages : le client peut les changer lui-même.
- [ ] L'organisation suit l'exemple d'une marque connue du même métier, et rien n'en est copié (ni texte, ni photo, ni avis, ni prix).
- [ ] Les images d'attente (client sans photo) ne servent qu'à l'ambiance, jamais comme ses produits, et le résumé lui dit de les remplacer.

## 2. Le téléphone

- [ ] Chaque page à 320, 360, 390 et 430 px : rien ne dépasse, aucun défilement de côté.
- [ ] L'en-tête tient sur une ligne.
- [ ] À 390 px, après avoir descendu la page, l'en-tête est toujours affiché ; un clic sur chaque lien du menu (et sur « Contact ») amène le titre de la partie juste sous l'en-tête, sans vide au-dessus.
- [ ] Le menu s'ouvre, se ferme, et chaque lien mène au bon endroit.
- [ ] Les boutons importants se touchent facilement.

## 3. Clair et sombre

- [ ] Le site s'ouvre en clair.
- [ ] Le bouton soleil / lune bascule, et le choix est gardé d'une page à l'autre.
- [ ] En sombre : tout se lit, cartes et boutons visibles, effets flottants adoucis.

## 4. Ce qui fait venir des demandes (`conversion.md`)

- [ ] Le test des dix secondes : on comprend quoi, où, et quoi faire, sans défiler.
- [ ] Le titre du haut est concret (activité, et ville si utile).
- [ ] Le bouton principal apparaît en haut, au milieu et en bas, avec le même libellé.
- [ ] Le téléphone est cliquable si le client prend les appels.
- [ ] Le formulaire est court, et un message d'essai arrive bien.

## 5. Google (`google.md`)

- [ ] Titre et description pour Google sur chaque page.
- [ ] Un seul grand titre par page.
- [ ] Nom, adresse et téléphone identiques partout.
- [ ] Les données de l'entreprise sont présentes, exactes, sans avis inventé.
- [ ] Le site n'est pas fermé aux moteurs de recherche, et le plan du site est à jour.
- [ ] Pages de visibilité : le bon nombre (au moins `pages_google_comprises` du chantier : 5 pour le Site Starter, 20 pour le Site Ultra, plus celles achetées), aucune page jumelle, aucune ville non donnée par le client.

## 6. Vitesse et accessibilité (`vitesse-accessibilite.md`)

- [ ] L'image du haut est légère, prioritaire, et pas en chargement différé.
- [ ] Les autres images sont en chargement différé, avec leurs dimensions.
- [ ] Rien ne saute pendant le chargement.
- [ ] Les contrastes sont suffisants, en clair et en sombre.
- [ ] Chaque image utile a son texte de remplacement, chaque champ son intitulé.
- [ ] Le site s'utilise au clavier, et les animations s'arrêtent si le visiteur le demande.

## 7. Les pages légales (`legal.md`)

- [ ] Mentions légales et politique de confidentialité complètes, ou signalées « à compléter » dans le résumé.
- [ ] Aucun outil extérieur qui poserait un traceur.

## 8. Avec la boutique (Site Ultra, ou ancienne option e-commerce)

- [ ] Chaque produit a sa photo, son prix, sa fiche.
- [ ] Le panier et la page de commande marchent sur téléphone.
- [ ] Conditions de vente, rétractation, médiateur et moyen de paiement en place. Sinon la boutique est en vitrine, sans panier ni paiement.

## 9. L'offre de la commande (`offre.md`, champ `offre` du chantier)

- [ ] Le site correspond à l'offre payée : Site Starter (`offre.boutique` faux) sans boutique ; Site Ultra (`offre.boutique` vrai) avec la boutique complète (partie 8 et les parties « Avec la boutique » des règles).
- [ ] Les pages de visibilité Google comprises sont toutes là : au moins `pages_google_comprises` (5 ou 20).
- [ ] **Le nom de domaine répond en https.** L'adresse `domaine` du chantier s'ouvre en `https://`, avec le cadenas (certificat valable, pas d'avertissement), sans redirection vers un autre nom de domaine, et c'est bien le site du client qui s'affiche (pas une page de l'hébergeur ou du registrar). Vrai pour tous les sites, et surtout quand `offre.domaine_a_acheter` est vrai (nom acheté et mis en place par nous : 50 € payés avec le Starter, offert avec l'Ultra). Par exemple : `curl -sI https://DOMAINE/` répond 200, et `curl -s "https://dns.google/resolve?name=DOMAINE&type=A"` donne l'adresse de notre serveur. Sinon, pas de livraison : une note (`faire: "note"`) et on attend le passage suivant ; le même blocage au passage d'après, c'est pour Alex (`escalade.md`).
- [ ] Le résumé pour le client ne promet rien que l'offre ne donne (pas de boutique avec le Starter, pas d'autre prix que ceux de `offre.md`).

## 10. La livraison (`livraison.md`)

- [ ] Le résumé pour le client est écrit : une ligne par partie, ce qui manque, les conseils pour Google.
- [ ] La note pour Alex dit ce qui a été décidé seul et ce qui reste.
- [ ] Le lien du site est en https.
