// Pages V2 : réassurance, guides de fond et page locale (novembre 2026).
// Règles (scripts/check.js) : title de 65 caractères au plus, description de 120 à 160, aucun tiret long
// ni demi-cadratin, aucun point-virgule, aucun prix écrit en dur (tout vient de src/config.js),
// aucun chiffre sans source, et pas de phrase de 9 mots ou plus reprise d'une autre page.
// Offre du 6 décembre 2026 : deux sites payés une fois (config.offreSite), assemblés à partir de nos modules (les « minis monstres »
// créés et optimisés par l'équipe) : le Site Starter (avec des pages de visibilité Google comprises) et le Site Ultra (le Starter, la
// boutique en ligne, plus de pages Google, et le nom de domaine offert), 6 mois de forfait Mini offerts avec l'un ou l'autre. D'autres pages pour Google se prennent en
// extra (« page de visibilité Google »). Puis Autonomie (config.creationSeule, sans abonnement, export du site remis au client) ou Mini (config.forfaits[0], au mois,
// sans engagement, modifications incluses, une demande à la fois). L'abonnement est facultatif. Trois extras : la page de
// visibilité Google (payée une fois, par carte, depuis l'espace client), la traduction anglaise et la fonctionnalité spécifique
// (sur devis). Chaque mot technique est expliqué la première fois qu'il apparaît sur une page.
// Ton (tour global du 19 novembre 2026) : « nous / on » pour les Minis Monstres, Alex nommé quand c'est utile (jamais « je »),
// vouvoiement, « site internet », « visibilité sur Google » plutôt que « référencement », « modification » plutôt que « retouche ».
// Ordre de l'offre, toujours le même : le site (payé une fois), puis Autonomie ou Mini, enfin les extras.
// Fil rouge : un site internet rend visible, et notre métier est d'apporter cette visibilité. Pages courtes, pensées pour le téléphone.
const { site, creation, types, forfaits, fractionne, paiement, marche, fidelite, clients, bande, creationSeule, aLaDemande } = require('../config');

// helpers
const eur = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
const mille = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' '); // 1500 → 1 500
const minus = (t) => t.charAt(0).toLowerCase() + t.slice(1);
// Les deux sites (config.offreSite) : ESS = le Site Starter, BOU = le Site Ultra (le Starter avec la boutique en ligne).
const { offreSite } = require('../config');
const ESS = offreSite.starter, BOU = offreSite.maxi;

const mini = forfaits.find((f) => f.id === 'base') || forfaits[0]; // Mini, le seul abonnement, facultatif
// 6 décembre 2026 : MOIS mois de forfait Mini offerts avec les deux sites. Le nom de domaine acheté et mis en place par nous : DOM €
// à la commande (offert avec le Site Ultra si le nom est libre), rien si le client garde le sien ; son renouvellement est dans le forfait Mini.
const MOIS = creation.moisOfferts;
const DOM = eur(creation.domaineCreation);
const AUTO = creationSeule.name; // sans abonnement
const { sourcesMd, INDEPENDANT_DES } = require('../lib/components');
const pageGoogle = aLaDemande.find((x) => x.id === 'packseo' && !x.retire) || { name: 'Page de visibilité Google', prix: 0 };
const prixPage = eur(pageGoogle.prix); // la page de visibilité Google, payée une fois
const delaiModif = `jusqu’à ${mini.delai.replace(/ heures?$/, ' h')}`; // une modification peut prendre jusqu'à 48 h
const EN_FOIS = `en ${fractionne.fois} fois avec ${fractionne.organismes}`; // par un organisme externe, sur la page de paiement

// La petite bande : six Minis Monstres (Pépite, la spécialiste des extras, depuis le 19 novembre 2026). Prénom et métier : « Cerise, la secrétaire ».
const B = (id) => bande.find((b) => b.id === id);
const nomRole = (b) => `${b.nom}, ${minus(b.role)}`;
// Ce que fait chaque petit monstre, écrit pour ces pages (différent des textes de config.bande), après « Prénom, rôle, ».
// DIT : présentation de la bande (page Pourquoi les Minis Monstres). APRES : leur travail une fois le site en ligne (Accompagnement).
const DIT = {
  support: 'vous répond dans la petite bulle, vous aide à formuler chaque demande et la transmet.',
  constructeur: 'monte vos pages et s’assure que tout fonctionne, sur téléphone comme sur ordinateur.',
  ecrivain: 'propose une première version de vos textes, que nous reprenons avec vous.',
  observateur: 'prépare les pages qui vous feront trouver sur Google, près de chez vous.',
  organisateur: 'classe vos pages et vos contenus, pour que vos visiteurs trouvent vite leur chemin.',
  extras: 'vous présente les trois extras et prépare votre devis quand il en faut un.',
};
const APRES = {
  support: 'reçoit votre demande dans votre espace client, vous pose les questions utiles et s’assure qu’il ne manque rien avant de la transmettre.',
  constructeur: 'fait la modification demandée et vérifie que rien d’autre n’a bougé.',
  ecrivain: 'vous aide à tourner un nouveau texte quand les mots ne viennent pas.',
  observateur: 'prépare chaque page de visibilité Google que vous commandez en plus.',
  organisateur: 'place chaque nouveauté au bon endroit, et garde votre boutique en ordre si vous en avez une.',
  extras: 'vous guide dans l’onglet Extras de votre espace client, et chiffre une traduction ou une fonctionnalité spécifique.',
};

const ville = site.address.city.replace(/'/g, '’');
const dept = site.address.department;
const num = site.address.postalCode.slice(0, 2);
const flore = clients.find((c) => c.nom === 'Flore et Chenilles');

// Sources des chiffres cités (page « Pourquoi avoir un site internet ? »)
const SRC_BARO = 'https://www.arcep.fr/cartes-et-donnees/nos-publications-chiffrees/barometre-du-numerique/le-barometre-du-numerique-edition-2026.html';
const SRC_BARO_INFO = 'https://www.arcep.fr/uploads/tx_gspublication/barometre-du-numerique-edition-2026_INFOGRAPHIE.pdf';

const PUBLIE = '2026-11-16';

const pages = [
  // ------------------------------------------------------------------ pourquoi moins cher
  {
    path: '/pourquoi-moins-cher/',
    nom: 'Pourquoi moins cher',
    icon: 'piggy-bank',
    color: 'lilac',
    title: 'Pourquoi un site moins cher, sans rien sacrifier | Les Minis Monstres',
    description: `Un site internet soigné, ${marche.foisTexte} fois moins cher qu’un indépendant : des charges réduites au maximum, et tout vérifié.`,
    h1: 'Pourquoi sommes-nous moins chers ?',
    lead: `Un site professionnel ${marche.foisTexte} fois moins cher qu’un indépendant, pour une raison simple : nous avons réduit nos charges au maximum, et ces économies sont pour vous. Le soin, lui, reste entier.`,
    resume: 'Des charges au plus bas, et tout le soin.',
    points: [
      { icon: 'piggy-bank', t: 'Des charges réduites au maximum', d: 'Nous dépensons le moins possible pour faire tourner la maison, et c’est votre facture qui en profite.' },
      { icon: 'user-check', t: 'Tout vérifié, page par page', d: 'Chaque site est relu et testé sur téléphone avant sa mise en ligne.' },
      { icon: 'key-round', t: 'L’accès à tout', d: 'Votre espace client montre toutes vos pages. Vous modifiez vous-même, ou vous nous demandez.' },
      { icon: 'badge-euro', t: 'Un prix affiché', d: `${eur(ESS.price)} € le ${ESS.name}, ${eur(BOU.price)} € le ${BOU.name} avec sa boutique, les mêmes pour tous, sans devis à attendre.` },
      { icon: 'shield-check', t: 'Rien de sacrifié', d: 'Qualité, sécurité, visibilité sur Google et une vraie personne qui vous répond.' },
    ],
    body: `## Être visible ne devrait pas être un luxe

Une activité que personne ne trouve sur internet perd des clients sans le savoir. Beaucoup de petites structures renoncent pourtant au site internet à cause du prix.

Notre métier, c’est de leur apporter cette visibilité, avec un site soigné, à un tarif qu’elles peuvent se permettre.

## Des charges réduites au maximum

Toute entreprise a des charges, et elles se retrouvent dans le prix de chaque site qu’elle vend.

Nous avons fait le choix de **réduire les nôtres au maximum**. Ce que nous n’avons pas à payer, vous ne le payez pas non plus.

C’est la vraie raison de notre prix. Pas une étape sautée, pas un site fait à la va-vite : seulement des charges tenues au plus bas.

## Un prix juste, des deux côtés

Un prix doux ne veut pas dire un prix au rabais. Il doit rester assez juste pour que nous puissions prendre le temps de chaque site, répondre à chaque message, et vivre de notre travail sur la durée.

C’est l’équilibre que nous avons cherché : bien moins cher pour vous, et tenable pour nous. Un prestataire qui dure, c’est aussi un site qui reste suivi.

## Ce que vous payez vraiment dans un site

Un site internet, c’est surtout du temps : la maquette, la mise en page de chaque écran, les textes, les réglages, les tests. Fait entièrement à la main, cela prend des jours, parfois des semaines.

D’après des repères publics relevés en France, un site vitrine de ${marche.pagesCompare} pages fait par un indépendant coûte en général entre ${mille(marche.vitrineMin)} et ${mille(marche.vitrineMax)} €. Son entretien revient souvent entre ${mille(marche.entretienMin)} et ${mille(marche.entretienMax)} € par mois. Ces prix ne sont pas exagérés : ils correspondent au travail fourni, et aux frais de chacun.

## Nous créons votre site avec vos réponses

Un site est fait de parties qui reviennent presque toujours : l’accueil, la présentation, les services et les tarifs, la galerie, les questions fréquentes, le contact, et parfois la boutique. Ce qui change d’une activité à l’autre, c’est ce qu’on y met.

Votre questionnaire nous donne tout ce qu’il nous faut : vos textes, vos photos, vos couleurs. Nous créons chaque partie avec, soignée, rapide et lisible sur téléphone, et vous pourrez ensuite la modifier à part.

## Une base commune, des sites tous différents

Ce qui ne se voit pas est le même pour tous : le code qui fait tourner le site en coulisses, sous vos textes et vos images. C’est lui qui rend chaque page rapide, sécurisée, agréable sur téléphone et lisible par Google.

Ce qui se voit, en revanche, est fait pour vous : l’ambiance, les couleurs, les polices, la mise en avant de vos photos, le ton de vos textes. Votre site est en ligne en moins d’une semaine, puis nous l’ajustons à votre goût, avec des modifications à volonté. Le résultat ressemble à votre activité, pas à celle du voisin.

## Moins de charges, un prix plus doux

Moins de charges pour nous, un prix plus doux pour vous : c’est la première raison de nos tarifs.

## Le travail répétitif, automatisé

D’un site à l’autre, beaucoup de tâches reviennent : préparer les pages, alléger les photos, vérifier les liens, régler l’affichage sur téléphone. Nous avons automatisé une grande partie de ce travail. Ce qui demandait des heures se fait en quelques minutes, et c’est la deuxième raison de nos prix.${ESS.delai ? ` Votre site est prêt en ${ESS.delai}, ${ESS.court} comme ${BOU.court}.` : ''}

## Ce qui est fait pour chaque site

Nous créons votre site à partir de vos réponses, puis nous restons là pour vos messages et pour les cas délicats. Les Minis Monstres prennent le relais ensuite : ils sauvegardent votre site, le tiennent à jour et relèvent ses chiffres de visite pour votre espace client.

- **Un questionnaire qui lance tout** : une fois vos réponses envoyées, la création de votre site commence, sans rendez-vous à prendre.
- **Une dernière relecture, complète** : chaque page, chaque texte, chaque horaire, chaque prix affiché.
- **Les tests sur téléphone**, comme le feront vos clients.
- **La vérification** : les liens, le formulaire, la vitesse d’affichage, les informations destinées à Google.
- **Vos modifications** : à volonté ensuite, par vous-même ou sur demande, avec le forfait ${mini.name}.

Aucun site ne part en ligne sans ce contrôle.

## Un prix affiché, le même pour tous

Pas de devis à attendre. Tout se lit dans le même ordre.

1. **D’abord la création du site** : ${eur(ESS.price)} € le ${ESS.name}, avec ${ESS.pagesGoogle} pages de visibilité Google. Pour vendre sur internet, le ${BOU.name} à ${eur(BOU.price)} € ajoute la boutique, ${BOU.pagesGoogle} pages Google et votre nom de domaine offert.
2. **Ensuite, Forfait ${AUTO} ou Forfait ${mini.name}** : vous gérez le site vous-même sans rien payer chaque mois, ou nous nous en occupons pour ${eur(mini.month)} € par mois, sans engagement, avec ${MOIS} mois offerts pour commencer.
3. **Enfin, les extras, si besoin** : une ${minus(pageGoogle.name)} à ${prixPage} €, une traduction anglaise ou une fonctionnalité spécifique sur devis.

Le site se règle à la commande, d’un coup ou ${EN_FOIS}, au choix sur la page de paiement. Le détail est sur la page [tarifs](/tarifs/).

## Les prix du marché

Face à un site vitrine de ${marche.pagesCompare} pages fait par un indépendant, notre ${ESS.name} à ${eur(ESS.price)} €, qui en reprend les mêmes parties, coûte ${marche.foisTexte} fois moins, d’après les fourchettes publiées.

Côté entretien, les prestataires consultés demandent ${eur(marche.entretienMin)} à ${eur(marche.entretienMax)} € par mois, l’hébergement étant souvent en plus. Le forfait ${mini.name} coûte ${eur(mini.month)} € par mois, avec l’hébergement, le renouvellement du nom de domaine et les modifications : bien moins cher.

> Ces fourchettes viennent de prestataires, et chacun fixe ses prix. Des indépendants proposent aussi un site dès ${eur(INDEPENDANT_DES)} €, et l’écart devient alors presque nul.

**Sources**, consultées en novembre 2026 :

${sourcesMd()}

## Ce qui nous rend uniques

Votre espace client vous donne la main sur votre site, du premier jour au dernier.

- **La liste de toutes vos pages** : dans votre espace client, chaque page de votre site, dont vos pages de visibilité Google, avec un lien pour la voir ou la modifier.
- **Modifier vous-même** : avec le forfait ${mini.name}, le bouton « Modifier mon site moi-même » change un texte ou une photo en direct.
- **Vos demandes suivies** : dans « Mes modifications », chaque demande avance étape par étape, et vous êtes prévenu quand elle est en ligne.
- **Votre commande et vos factures**, au même endroit, à tout moment.

## Ce qui n’est pas sacrifié

- **La qualité** : un site moderne, clair et rapide, lisible sur téléphone comme sur ordinateur.
- **La sécurité** : avec le forfait ${mini.name}, le cadenas dans la barre d’adresse, la maintenance technique et les sauvegardes automatiques.
- **La visibilité** : chaque page est écrite et réglée pour que Google comprenne votre activité.
- **Une vraie équipe** : quand vous écrivez, nous vous répondons, en général dans la journée.
- **Votre liberté** : le nom de domaine (l’adresse de votre site) est à votre nom, et l’abonnement n’est pas imposé.

Votre projet dépasse ce que nous savons bien faire, comme une application sur mesure ou un catalogue de milliers de produits ? Nous vous le disons dès le premier échange.`,
    faq: [
      { q: 'Moins cher, ça veut dire moins bien ?', a: 'Non. Le prix baisse parce que nous avons réduit nos charges au maximum, pas parce que nous sautons des étapes. Chaque site est relu, testé sur téléphone et vérifié avant d’être publié.' },
      { q: 'Mon site est-il fait à la chaîne ?', a: 'Non. Nous concevons votre site à partir de vos choix : l’ambiance, les couleurs, les mots. Rien n’est publié sans vérification, et vous l’ajustez ensuite à votre goût.' },
      { q: 'Y a-t-il des frais en plus du prix affiché ?', a: `Non. Vous payez le site choisi, puis ${eur(mini.month)} € par mois seulement si vous prenez le forfait ${mini.name}. Les extras sont facultatifs, et leur prix est affiché.` },
      { q: 'Pourquoi n’y a-t-il pas de devis ?', a: 'Parce que la plupart des sites d’artisans, de commerces ou d’associations se construisent de la même façon. Un prix fixe est plus simple pour tout le monde.' },
    ],
    voir: ['/tarifs/', '/pourquoi-les-minis-monstres/', '/comparatif/'],
    cta: { titre: 'Un site soigné, à prix clair', texte: 'Choisissez votre site, puis qui s’en occupe : le total apparaît tout de suite.' },
  },

  // ------------------------------------------------------------------ pourquoi un site internet
  {
    path: '/pourquoi-un-site-internet/',
    nom: 'Pourquoi un site',
    icon: 'globe',
    color: 'sky',
    title: 'Pourquoi avoir un site internet ? Pour être visible | Les Minis Monstres',
    description: 'Un site internet rend votre activité visible : être trouvé, rassurer, recevoir des demandes. Ce qu’il apporte de plus qu’une page Facebook ou une fiche Google.',
    h1: 'Pourquoi avoir un site internet ?',
    lead: 'Pour être vu. Un site internet, c’est l’endroit où vos futurs clients vous découvrent, comprennent ce que vous faites et vous contactent. Et vous rendre visible, c’est notre métier.',
    resume: 'Un site rend visible : voici comment.',
    points: [
      { icon: 'search', t: 'Être trouvé', d: 'Une page par service, et Google sait quoi montrer quand on vous cherche.' },
      { icon: 'badge-check', t: 'Rassurer', d: 'Vos prestations, vos photos, vos horaires : on sait à qui on a affaire.' },
      { icon: 'house', t: 'Être chez vous', d: 'Votre adresse, vos règles, sans dépendre d’une plateforme.' },
      { icon: 'send', t: 'Recevoir des demandes', d: 'Un formulaire et un bouton d’appel, les messages arrivent chez vous.' },
    ],
    body: `## Une vitrine que l’on voit enfin

Sans site internet, votre activité ressemble à une belle vitrine installée dans une rue déserte. Vos futurs clients ne peuvent pas choisir ce qu’ils ne voient pas.

Un site vous installe dans la rue la plus fréquentée du moment : celle où l’on cherche, téléphone en main. Aux Minis Monstres, notre travail consiste à vous y faire une place.

## Vos clients vous cherchent sur leur téléphone

Avant d’appeler un artisan ou de pousser la porte d’un commerce, beaucoup de gens regardent d’abord sur internet.

- 91 % des personnes de 12 ans et plus ont un smartphone, selon le Baromètre du numérique 2026 du Crédoc pour l’Arcep ([source](${SRC_BARO})).
- 74 % ont fait au moins un achat en ligne au cours des 12 derniers mois, d’après la même enquête ([source](${SRC_BARO_INFO})).

Si la personne ne trouve rien, ou une page oubliée depuis deux ans, elle passe au suivant.

## Facebook, fiche Google, site : trois rôles

Ces trois outils se complètent.

- **La page Facebook ou Instagram** garde le lien avec ceux qui vous suivent déjà. Mais vos publications descendent vite dans le fil.
- **La fiche Google** montre votre adresse, vos horaires et vos avis. Elle laisse peu de place pour expliquer ce que vous faites. Le guide [fiche Google entreprise](/guides/fiche-google-entreprise/) explique comment la remplir.
- **Le site internet** rassemble tout : vos services, vos photos, votre histoire, vos coordonnées. C’est le seul des trois qui vous appartient vraiment.

## Ce qu’un site internet change

- **On vous trouve** : même les personnes qui ne connaissent pas encore votre nom.
- **On vous fait confiance** : une adresse à votre nom et des photos de votre vrai travail montrent une activité sérieuse.
- **Vous êtes chez vous** : aucune plateforme ne décide de ce qui s’affiche, ni de qui le voit.
- **Les demandes arrivent, même le soir** : le visiteur de dix heures du soir vous laisse un message, et vous le lisez le lendemain matin.

## Selon votre activité

- **Artisan ou indépendant** : une page par prestation, vos chantiers en photos, des demandes de devis. Voyez le [site internet pour artisan](/site-internet-artisan/).
- **Commerce** : vos horaires, vos produits, et pourquoi pas une boutique en ligne. Voyez le [site pour commerçant](/site-internet-commercant/).
- **Association** : vos activités, vos dates, la façon d’adhérer. Voyez le [site pour association](/site-internet-association/).

Les autres métiers sont réunis sur la page [votre métier](/metiers/).

## Par où commencer

Chez nous, c’est simple : deux sites au choix, puis ce dont vous avez besoin.

- **${ESS.name}, ${eur(ESS.price)} €** : exister sur internet, être joignable, avec ${ESS.pagesGoogle} pages de visibilité Google.
- **${BOU.name}, ${eur(BOU.price)} €** : vendre sur internet, avec ${BOU.pagesGoogle} pages de visibilité Google et le nom de domaine offert.
- **D’autres pages de visibilité Google, ${prixPage} € la page** : être trouvé sur plus de recherches, quand vous voulez.

Ensuite, vous gérez votre site vous-même avec le forfait ${AUTO}, ou nous nous en occupons avec le forfait ${mini.name}, à ${eur(mini.month)} € par mois, ses ${MOIS} premiers mois offerts avec les deux sites. Les prix sont détaillés sur la page [tarifs](/tarifs/).

> Vous hésitez entre une page et plusieurs ? Le guide [site une page ou site vitrine](/guides/site-une-page-ou-site-vitrine/) vous aide à choisir.`,
    faq: [
      { q: 'Ma page Facebook ne suffit pas ?', a: 'Elle suffit pour garder le contact avec vos abonnés. Pour être trouvé par quelqu’un qui ne vous connaît pas encore, un site internet fait mieux. Les deux vont très bien ensemble.' },
      { q: 'J’ai déjà une fiche Google, à quoi bon un site ?', a: 'La fiche indique votre adresse, vos horaires et vos avis. Le site raconte ce que vous faites, et pourquoi vous choisir. Une fiche reliée à un vrai site inspire aussi davantage confiance.' },
      { q: 'Un site, c’est compliqué à tenir à jour ?', a: `Pas si quelqu’un s’en charge pour vous. Avec le forfait ${mini.name}, vous envoyez vos changements depuis votre espace client, et ils sont faits pour vous.` },
      { q: 'Par quoi commencer ?', a: `Par le ${ESS.name}. Vous vendez en ligne ? Prenez plutôt le ${BOU.name}. Vous comptez beaucoup sur Google pour trouver des clients ? Ajoutez des pages de visibilité Google à celles déjà comprises, une fois le site en ligne.` },
    ],
    voir: ['/etre-visible-sur-google/', '/guides/site-une-page-ou-site-vitrine/', '/metiers/'],
    cta: { titre: 'Devenez visible, sans prise de tête', texte: 'Dites-nous ce que vous faites, on s’occupe du reste.' },
  },

  // ------------------------------------------------------------------ être visible sur Google
  {
    path: '/etre-visible-sur-google/',
    nom: 'Être visible sur Google',
    icon: 'search-check',
    color: 'butter',
    title: 'Comment être visible sur Google : le guide simple | Les Minis Monstres',
    description: 'Fiche Google, avis, une page par service, les mots de vos clients, un site rapide sur téléphone et de la patience : les gestes simples pour être trouvé.',
    h1: 'Comment être visible sur Google ?',
    lead: 'Pas de formule magique, mais six gestes simples, faits avec soin et dans la durée. Nous les appliquons sur chaque site que nous créons.',
    resume: 'Six gestes simples pour être trouvé.',
    points: [
      { icon: 'map-pin', t: 'La fiche Google', d: 'Gratuite, elle vous place sur la carte près de vos clients.' },
      { icon: 'star', t: 'De vrais avis', d: 'Demandez-les après un travail réussi, et répondez à chacun.' },
      { icon: 'layers', t: 'Une page par service', d: 'Chaque page répond à une recherche précise.' },
      { icon: 'clock', t: 'De la patience', d: 'Votre place sur Google se construit en semaines, souvent en mois.' },
    ],
    body: `## Ce que Google cherche à montrer

Google veut donner à chacun la réponse la plus utile. Il ne récompense ni le plus beau site, ni le plus cher. Il cherche celui qui répond clairement et qui s’affiche bien sur l’écran utilisé.

Personne ne commande le classement, ni nous, ni une agence, ni vous. On peut seulement mettre toutes les chances de son côté, avec les six gestes qui suivent.

## 1. Votre fiche Google

Pour une recherche près de chez soi, Google affiche souvent une carte avec quelques établissements. La fiche d’établissement, gratuite, vous permet d’y figurer.

Choisissez bien votre catégorie, remplissez vos horaires, ajoutez des photos et le lien vers votre site. Le pas à pas est dans le guide [fiche Google entreprise](/guides/fiche-google-entreprise/).

## 2. Les avis de vos clients

Les avis rassurent ceux qui hésitent, et Google en tient compte. Demandez-les à vos clients satisfaits, en leur envoyant le lien direct vers votre fiche.

Répondez à chaque avis, même court, même critique.

!> Ne publiez jamais de faux avis et n’en achetez pas. C’est interdit, et cela finit toujours par se voir.

## 3. Une page par service

Imaginez un paysagiste qui crée des jardins, les entretient et taille les haies. Une seule page qui dit tout en vrac aura du mal à sortir sur chacune de ces recherches. Avec une page par service, chacune a sa chance.

Sur chaque page, Google doit comprendre ce que vous faites, où, et pour qui. Un titre net, quelques paragraphes, vos photos et un moyen de vous contacter suffisent.

C’est le rôle de nos pages de visibilité Google : ${prixPage} € la page, ajoutées à votre site quand vous voulez, depuis votre espace client.

## 4. Les mots de vos clients

Vos clients ne tapent pas « réfection de couverture en ardoise naturelle ». Ils tapent « refaire toit ardoise », suivi du nom de leur ville. Écrivez avec leurs mots.

- Notez les questions qu’on vous pose souvent : chacune peut devenir un paragraphe, parfois une page.
- Citez votre ville et les communes où vous travaillez.

## 5. Un site rapide sur téléphone

Un site qui tarde à s’afficher fait fuir le visiteur avant qu’il vous lise. Des photos allégées, un texte lisible sans zoomer, un bouton d’appel bien visible : sur nos sites, ces réglages sont faits dès le départ.

## 6. De la patience, et un peu de régularité

Google doit découvrir le site, le lire, puis le comparer aux autres. Sur votre propre nom, on vous trouve en général assez vite. Sur des recherches plus disputées, il faut des semaines, souvent des mois.

Ce qui aide ensuite : garder vos informations à jour, ajouter de temps en temps une réalisation ou une page utile, et continuer à demander des avis.

Méfiez-vous des raccourcis : pages copiées, mots répétés à l’excès, liens achetés. Ils font souvent plus de mal que de bien.

> Vous préférez que quelqu’un s’en occupe ? ${nomRole(B('observateur'))} de notre petite bande, prépare vos pages de visibilité Google. Chaque page de plus se commande depuis votre espace client, à ${prixPage} € la page, sans abonnement. Pour aller plus loin, voyez la page [visibilité sur Google](/referencement-seo/).`,
    faq: [
      { q: 'Combien de temps pour apparaître sur Google ?', a: 'Sur le nom de votre entreprise, c’est en général rapide. Sur des recherches où beaucoup d’entreprises sont présentes, comptez plutôt plusieurs mois.' },
      { q: 'Faut-il payer Google pour être bien placé ?', a: 'Non. Les résultats naturels ne s’achètent pas. Les annonces payantes existent, elles sont signalées comme sponsorisées, et elles disparaissent dès que vous arrêtez de payer.' },
      { q: 'Un concurrent sort avant moi, que faire ?', a: 'Regardez ce qu’il fait mieux : plus d’avis, des pages plus précises, une fiche mieux remplie. Puis avancez sur ces points un par un.' },
      { q: 'Pouvez-vous me promettre un résultat ?', a: 'Non, et méfiez-vous de ceux qui le font. Nous posons des bases solides sur chaque site, et nous vous expliquons ce qui dépend de vous.' },
    ],
    voir: ['/guides/fiche-google-entreprise/', '/referencement-seo/', '/creation-site-internet-ardennes/'],
    cta: { titre: 'Partir sur de bonnes bases', texte: 'Chaque site que nous créons est prêt pour Google dès sa mise en ligne.' },
  },

  // ------------------------------------------------------------------ pourquoi les Minis Monstres
  {
    path: '/pourquoi-les-minis-monstres/',
    nom: 'Pourquoi les Minis Monstres',
    icon: 'heart-handshake',
    color: 'pink',
    title: 'Pourquoi choisir les Minis Monstres : nos engagements | Les Minis Monstres',
    description: 'Notre métier : rendre votre activité visible sur internet. Nous concevons votre site, six Minis Monstres nous aident, les prix sont affichés et rien ne vous retient.',
    h1: 'Pourquoi choisir les Minis Monstres ?',
    lead: 'Parce que notre métier tient en une phrase : rendre votre activité visible sur internet, simplement. Derrière ce site, il y a une vraie équipe, qui conçoit votre site et vous répond, et une petite bande de six monstres qui l’aide.',
    resume: 'Une vraie équipe, des engagements écrits.',
    points: [
      { icon: 'user', t: 'Une vraie équipe', d: 'Nous lisons vos messages et nous vous répondons.' },
      { icon: 'tag', t: 'Un prix affiché', d: 'Le même pour tous, sans devis et sans surprise.' },
      { icon: 'lock', t: 'Rien ne vous retient', d: 'Aucun abonnement imposé, et l’adresse de votre site reste à votre nom.' },
      { icon: 'piggy-bank', t: 'Des charges au plus bas', d: 'Nous dépensons peu pour faire tourner la maison, et vos tarifs restent doux.' },
    ],
    body: `## Notre métier : vous rendre visible

Vous avez un savoir-faire, des clients contents, une belle activité. Il manque souvent une seule chose : que l’on vous trouve sur internet.

C’est ce que nous apportons. Un site internet clair, à votre nom, prêt pour Google, à un prix que les petites structures peuvent se permettre.

## L’équipe derrière les Minis Monstres

Nous créons des sites internet pour des indépendants, des artisans, des commerces et des associations. Nous sommes installés à ${ville}, dans les ${dept}, et nous travaillons à distance pour toute la France.

Quand vous écrivez, c’est nous qui lisons. Quand votre site est en ligne, c’est nous qui en répondons. Vous n’avez pas un standard en face de vous, mais une équipe qui connaît votre site.

Vos questions avant la commande ne vous engagent à rien. Si notre offre ne correspond pas à votre besoin, nous vous le disons franchement.

## Notre méthode, en quatre temps

1. **Vous nous racontez votre activité** : dans le questionnaire de votre espace client, précis, pour que l’on comprenne bien ce que vous attendez du site.
2. **Nous concevons votre site** : la structure, les pages, le style, avec le même soin pour chaque client.
3. **Tout est vérifié** : chaque page est relue et testée sur plusieurs appareils, puis votre première version part en ligne.
4. **Vous le peaufinez** : avec le forfait ${mini.name}, nous l’hébergeons et vous le modifiez à volonté, vous-même ou avec nous. Avec le forfait ${AUTO}, vous recevez l’export du site, une copie complète prête à installer.

## Nos engagements

- **Un prix affiché** : ${eur(ESS.price)} € le ${ESS.court}, ${eur(BOU.price)} € l’${BOU.court} avec la boutique en ligne, le même pour tout le monde.
- **Aucun abonnement imposé** : le forfait ${mini.name} est facultatif et sans engagement.
- **Le nom de domaine à votre nom** : l’adresse de votre site vous appartient.
- **Vous repartez avec votre site** : l’export reste possible à tout moment.
- **Rien en ligne sans vérification** : chaque page est contrôlée avant sa publication.
- **Une réponse en général dans la journée.**

## La petite bande

D’un site à l’autre, beaucoup de choses se ressemblent. Pour ces tâches répétitives, nous nous appuyons sur six compagnons, dessinés en petits monstres. Nous gardons le reste : l’écoute, le design, les mots justes et les règles du contrôle.

${bande.map((b) => `- **${nomRole(b)}**, ${DIT[b.id] || `${minus(b.court)}`}`).join('\n')}

Ils ne décident pas à votre place, et ils ne remplacent pas l’équipe : nous leur avons écrit des règles précises, et les cas délicats nous reviennent. Faites leur connaissance sur la page [notre équipe](/notre-equipe/).

## Ce que nous faisons bien, et le reste

Nous créons des sites vitrines à votre image, des boutiques en ligne, et des pages pour être trouvé sur Google. Quelques exemples sont sur la page [réalisations](/realisations/).

Pour une application sur mesure, un logiciel métier ou un catalogue de milliers de produits, il faut un développeur expérimenté. Dans ce cas, nous vous orientons vers les bonnes personnes.

Nos charges restent au strict minimum, et nos tarifs suivent. Pour comprendre d’où viennent nos prix, lisez [pourquoi moins cher](/pourquoi-moins-cher/).`,
    faq: [
      { q: 'Est-ce que je parle à une vraie personne ?', a: `Oui. Les messages du formulaire de contact arrivent chez nous, et c’est l’équipe qui répond. Dans votre espace client, ${B('constructeur').nom} prépare vos demandes de modification avec vous, et c’est encore l’équipe qui les fait.` },
      { q: 'Et si un petit monstre se trompe ?', a: `Cela peut arriver, comme avec tout outil. C’est pour cela qu’un second petit monstre relit le travail du premier avant toute livraison. ${B('constructeur').nom} vous relit aussi votre demande avant de nous l’envoyer, et vous la confirmez.` },
      { q: 'Et si je veux partir un jour ?', a: 'Vous partez librement. Le nom de domaine est déjà à votre nom, et vous recevez l’export de votre site pour le faire héberger ailleurs.' },
      { q: 'Faut-il habiter près de chez vous ?', a: `Non. Tout peut se faire à distance, par e-mail, au téléphone ou en visio, partout en France. Si vous êtes dans les ${dept}, on peut aussi se rencontrer.` },
    ],
    voir: ['/pourquoi-moins-cher/', '/realisations/', '/accompagnement/'],
    cta: { titre: 'Parlons de votre projet', texte: 'Écrivez-nous : nous vous répondons personnellement.' },
  },

  // ------------------------------------------------------------------ accompagnement
  {
    path: '/accompagnement/',
    nom: 'Accompagnement',
    icon: 'life-buoy',
    color: 'mint',
    title: 'Accompagnement après la mise en ligne du site | Les Minis Monstres',
    description: `Le forfait ${mini.name}, facultatif et sans engagement, ${eur(mini.month)} € par mois : votre site reste visible, hébergé et entretenu, modifications incluses.`,
    h1: 'Accompagnement : ce qui se passe après la mise en ligne',
    lead: 'Un site ne reste visible que s’il reste en ligne et à jour. Vous pouvez le gérer seul, ou nous le confier : nous nous occupons alors de ce qui le fait tourner, et vous demandez vos changements quand vous en avez besoin.',
    resume: 'Chaque mois, votre site entretenu et suivi.',
    points: [
      { icon: 'shield-check', t: 'Votre site entretenu', d: 'Hébergement, sauvegardes automatiques, sécurité et maintenance technique : tout est fait pour vous.' },
      { icon: 'pencil', t: 'Des modifications incluses', d: `Vous demandez, ${B('constructeur').nom} clarifie avec vous, et l’équipe fait la modification.` },
      { icon: 'search-check', t: 'Trois extras, pas plus', d: 'Une page de visibilité Google, une traduction anglaise, une fonctionnalité spécifique : seulement si vous en avez besoin.' },
      { icon: 'handshake', t: 'Sans engagement', d: 'Vous arrêtez quand vous voulez et vous gardez votre adresse.' },
    ],
    body: `## Après le site : le forfait ${AUTO} ou le forfait ${mini.name}

Une fois le site créé, vous choisissez qui le fait vivre.

- **Forfait ${AUTO}, ${eur(creationSeule.month)} € par mois** : vous recevez votre site prêt à installer. L’hébergement, le nom de domaine, les sauvegardes et les mises à jour sont à votre charge.
- **Forfait ${mini.name}, ${eur(mini.month)} € par mois** : nous nous occupons de tout. L’abonnement démarre à la mise en ligne du site, sans engagement.

## Ce que comprend le forfait ${mini.name}

Votre site reste en ligne, protégé et à jour, donc visible, sans que vous ayez à y penser.

- **L’hébergement** : l’endroit où votre site reste accessible 24 h/24.
- **Les sauvegardes automatiques** : une copie de sécurité, faite régulièrement.
- **La sécurité** : des protections tenues à jour.
- **La maintenance technique** : des vérifications régulières, pour que tout reste en état de marche.
- **Vos modifications**, incluses, une demande à la fois.
- **Votre espace client**, où vous faites vos demandes et commandez vos extras.

Et le nom de domaine, l’adresse de votre site ? Vous en avez déjà un ? Il reste le vôtre, sans rien de plus à payer. Sinon, nous l’achetons à votre nom et le mettons en place (réglages, liaison avec notre serveur, cadenas https) pour ${DOM} € à la commande, une seule fois. Le ${BOU.name} vous l’offre, pourvu que le nom soit libre. Chaque année, son renouvellement est compris dans le forfait.

Avec le ${ESS.name} comme avec le ${BOU.name}, le forfait ${mini.name} est offert pendant ${MOIS} mois, à partir de la mise en ligne.

## Demander une modification

Un horaire qui change, une nouvelle photo, un texte à ajouter : tout part de votre espace client, une page privée que vous ouvrez aussi sur téléphone.

1. **Vous faites votre demande** en quelques mots, avec une photo si besoin.
2. **${B('constructeur').nom} la clarifie avec vous**, puis vous la résume.
3. **Vous confirmez**, et il nous l’envoie.
4. **Nous faisons la modification**, et vous êtes prévenu.

Tant que le travail n’a pas commencé, vous pouvez annuler votre demande. Seule une refonte complète, ou l’ajout d’une fonction nouvelle, passe par un devis.

> Envie de voir à quoi cela ressemble ? La [démo de l’espace client](/mon-espace/demo/) se visite librement, sans créer de compte.

## Trois extras, à la carte

Vous prenez un extra quand vous en avez besoin. Rien ne se renouvelle tout seul.

- **Une ${minus(pageGoogle.name)}, ${prixPage} € la page** : une porte d’entrée de plus vers votre site, écrite pour une recherche précise. Vous la commandez dans votre espace client et la réglez par carte, sans abonnement.
- **Une traduction anglaise**, sur devis.
- **Une fonctionnalité spécifique**, sur devis : dites-nous votre besoin, nous répondons avec un prix.

Les extras sont détaillés sur la page [tarifs](/tarifs/#extras).

## La petite bande, après la mise en ligne

Avec le forfait ${mini.name}, les six petits monstres continuent de travailler pour vous :

${bande.map((b) => `- **${nomRole(b)}**, ${APRES[b.id] || minus(b.court)}`).join('\n')}

## Si vous arrêtez

Vous arrêtez quand vous voulez, et l’abonnement prend fin à la fin de la période déjà payée.

Votre nom de domaine reste à vous, et nous vous remettons l’export de votre site, pour le faire héberger où vous voulez. Vous ne perdez ni votre adresse, ni le travail déjà fait.

Vous revenez pour un deuxième site ? Il profite de ${fidelite.remiseSecondSite} % de remise sur sa création.`,
    faq: [
      { q: 'Puis-je avoir un site sans abonnement ?', a: `Oui, avec le forfait ${AUTO}, à choisir en commandant. Vous recevez l’export de votre site et vous l’installez chez votre hébergeur. Tant que le site est hébergé chez nous, le forfait ${mini.name} est nécessaire.` },
      { q: 'Combien de modifications puis-je demander ?', a: `Autant qu’il vous en faut, une demande à la fois : elles sont incluses dans le forfait ${mini.name}.` },
      { q: 'Comment savoir où en est ma demande ?', a: `Vous la suivez dans votre espace client, étape par étape. Vous êtes prévenu par e-mail dès qu’elle est en ligne.` },
    ],
    voir: ['/tarifs/', '/mon-espace/demo/', '/pourquoi-les-minis-monstres/'],
    cta: { titre: 'Entre de bonnes mains', texte: 'Visitez la démo de l’espace client, ou choisissez votre site.' },
  },

  // ------------------------------------------------------------------ page locale : Ardennes
  {
    path: '/creation-site-internet-ardennes/',
    nom: 'Site internet dans les Ardennes',
    icon: 'map-pin',
    color: 'peach',
    title: `Création de site internet dans les ${dept} (${num}) | Les Minis Monstres`,
    description: `Les Minis Monstres créent votre site internet depuis ${ville}, pour vous rendre visible près de chez vous. Rencontre possible, ou tout à distance. Dès ${eur(ESS.price)} €.`,
    h1: `Création de site internet dans les ${dept}`,
    lead: `Les Minis Monstres sont installés à ${ville}, dans les ${dept}. Notre métier : rendre visibles les entreprises d’ici. Si vous êtes dans le coin, on peut se rencontrer. Sinon, tout se fait très bien à distance.`,
    resume: `Des sites internet créés dans les ${dept}.`,
    points: [
      { icon: 'map-pin', t: `Basés à ${ville}`, d: 'Au cœur des Ardennes, entre Charleville-Mézières et Rethel.' },
      { icon: 'handshake', t: 'Une rencontre possible', d: 'Pour les clients des Ardennes, si vous le souhaitez.' },
      { icon: 'phone', t: 'Ou tout à distance', d: 'Téléphone, e-mail ou visio : le résultat est le même.' },
      { icon: 'search', t: 'Pensé pour être trouvé ici', d: 'Votre ville et les communes autour, écrites dans vos pages.' },
    ],
    body: `## Des sites internet créés dans les Ardennes

Nous créons des sites internet depuis ${ville} (${site.address.postalCode}), avec notre petite bande de Minis Monstres. Nous travaillons pour toute la France, et les ${dept}, c’est chez nous.

Artisans, commerçants, gîtes, associations : beaucoup d’activités d’ici font du très bon travail sans que personne ne les trouve sur internet. C’est ce que nous changeons : un site soigné, une équipe à l’écoute, à un prix affiché et le même pour tous.

## Se rencontrer, ou tout faire à distance

- **En rendez-vous**, à Charleville-Mézières, Sedan, Rethel, ${ville} ou dans un village autour : on regarde ensemble ce que vous faites, vos photos et vos idées.
- **À distance** : vous nous écrivez ou on s’appelle, puis vous suivez tout depuis votre espace client.

Dans les deux cas, le tarif ne change pas : le ${ESS.name} coûte ${eur(ESS.price)} €, et le ${BOU.name}, avec sa boutique en ligne, ${eur(BOU.price)} €. Ensuite, c’est le forfait ${AUTO}, sans abonnement, ou le forfait ${mini.name}, à ${eur(mini.month)} € par mois. Le détail est sur la page [tarifs](/tarifs/).

## Être trouvé près de chez vous

Pour une entreprise locale, tout se joue sur les recherches des gens du coin : « couvreur Rethel », « fleuriste Sedan », « gîte près de Charleville ». Trois choses comptent.

1. **Votre fiche Google**, bien remplie. C’est elle qui vous place sur la carte. Le [guide de la fiche Google](/guides/fiche-google-entreprise/) explique comment faire.
2. **Le nom de votre ville et des communes autour**, écrit dans vos pages. Google ne devine pas votre zone.
3. **De vrais avis**, laissés par vos clients d’ici.

Pensez aussi aux mots que les gens emploient vraiment. Beaucoup disent « Charleville » plutôt que « Charleville-Mézières ». Pour un gîte, la vallée de la Meuse ou la forêt des Ardennes parlent souvent plus qu’un nom de commune.

Les pages de visibilité Google sont faites pour cela. Pour un couvreur de Rethel, une page peut parler de la réparation d’ardoises, une autre du démoussage : chacune répond à une vraie recherche d’ici.

> Pas de pages en série pour chaque village. Une page vraie et utile vaut mieux que vingt copies où seul le nom de la commune change.

Pour aller plus loin, lisez [comment être visible sur Google](/etre-visible-sur-google/).

## Un exemple ardennais : ${flore.nom}

[${flore.nom}](${flore.url}) crée des fleurs éternelles en fil chenille, faites main à ${ville}. Nous avons créé son site, une boutique en ligne qui ouvre très bientôt.

Elle se fera connaître des Ardennais qui cherchent une idée de cadeau, et vendra aussi plus loin que le département. Les autres sites sont sur la page [réalisations](/realisations/).

## Comment ça se passe

1. **Vous nous contactez** par le [formulaire](/contact/), en précisant si vous aimeriez une rencontre. Vous savez déjà ce qu’il vous faut ? Commandez sur la page [créer mon site](/creer-mon-site/).
2. **Vous remplissez le questionnaire** de création, dans votre espace client : son envoi lance la création.
3. **Nous créons votre site**${ESS.delai ? ` : comptez ${ESS.delai} une fois vos éléments reçus` : ', et vous voyez chaque étape'}.
4. **Votre site part en ligne**, et vous le modifiez ensuite à votre goût.

Côté paiement, vous réglez le site en commandant. Vous préférez étaler ? Choisissez ${EN_FOIS} sur la page de paiement.`,
    faq: [
      { q: 'Faut-il être dans les Ardennes pour travailler avec vous ?', a: 'Non. Nous créons des sites pour toute la France, à distance. Être dans les Ardennes permet seulement de se rencontrer plus facilement.' },
      { q: 'Vous déplacez-vous pour un rendez-vous ?', a: `Oui, dans les ${dept}, par exemple à Charleville-Mézières, Sedan, Rethel ou ${ville}. Dites-nous où vous êtes dans votre message, et on trouve un moment.` },
      { q: 'Le prix change-t-il pour une entreprise ardennaise ?', a: `Non. Qu’on se rencontre ou pas, c’est le même prix pour tous : à partir de ${eur(ESS.price)} € pour le site, puis l’abonnement au mois si vous le souhaitez.` },
      { q: 'Faites-vous une page pour chaque ville ?', a: 'Non, pas en série. Nous préférons une page vraie, qui cite votre ville et les communes où vous travaillez, plutôt que des copies qui ne servent à personne.' },
    ],
    voir: ['/etre-visible-sur-google/', '/realisations/', '/contact/'],
    cta: { titre: 'Un projet dans les Ardennes ?', texte: 'Écrivez-nous : on se voit, ou on avance à distance.' },
  },
];

module.exports = { pages, PUBLIE };
