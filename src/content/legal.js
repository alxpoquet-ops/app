// Mentions légales, politique de confidentialité, conditions générales de vente
// ⚠️ Les éléments entre accolades proviennent de src/config.js et doivent y être complétés.
// ⚠️ Modèle à faire relire : il ne remplace pas l'avis d'un professionnel du droit.
// Règles : aucun tiret long, aucun point-virgule, phrases courtes, rien d'invérifiable. Chaque terme technique est
// expliqué la première fois qu'il apparaît dans un article. Le nom de marque vient de site.name.
const cfg = require('../config');
const { site, paiement, fidelite, forfaits, fractionne, bande, limites, aLaDemande, creationSeule, creation } = cfg;
const L = site.legal;
const contact = site.email ? `e-mail à ${site.email} ou le formulaire de contact (${site.url}/contact/)` : `le formulaire de contact (${site.url}/contact/)`;
const addr = `${(site.legal || {}).adresse ? site.legal.adresse + ', ' : site.address.street ? site.address.street + ', ' : ''}${site.address.postalCode} ${site.address.city}`;
const UPDATED = '2026-11-26'; // mentions légales : 26 novembre 2026, soir : le médiateur CM2C, et l'activité inscrite au SIRET. 26 novembre 2026 : le SIRET du siège et son adresse (24 novembre : le SIREN)
const UPDATED_CONF = '2026-11-25'; // 25 novembre 2026 : le jeu-concours de Ruban (l'adresse e-mail des participants). 24 novembre : politique de confidentialité : 24 novembre 2026, les outils au mois (comptes sans site, réseaux reliés, photos, avis et devis confiés aux outils). Avant : offre du 19 novembre 2026 (abonnement facultatif, paiement des extras par carte).
const UPDATED_CGV = '2026-12-06'; // 6 décembre 2026, 2e décision : le Site Maxi devient le Site Ultra ; 6 mois de forfait Mini offerts avec les deux sites (article 3) ; le nom de domaine acheté et mis en place par nous, DOM € à la commande, offert avec l'Ultra si le nom est libre, renouvellement compris dans le forfait Mini, plus de mois offert à qui garde le sien (articles 2, 3, 5, 6, 10) ; article 7 : les commandes d'avant gardent leurs avantages. Plus tôt le 6 décembre 2026 : deux offres, le Site Starter (pages de visibilité Google comprises) et le Site Maxi (boutique, plus de pages, 12 mois de forfait Mini offerts si le client le prend, rien en échange avec Autonome) aux articles 2, 3, 5, 11, 16. Forfait Mini à 9 €, nom de domaine compris, un mois offert à qui garde le sien (articles 3, 5, 6, 10). Article 7 : les commandes passées avant gardent leurs conditions. Jeu-concours : le Site Starter offert, le Maxi en payant la différence. 26 novembre 2026, nuit : article 17, parrainage ramené à 3 mois chacun (6 avant). Article 14, le site du client sur la page « Nos réalisations » (refus possible). 26 novembre 2026, soir : article 19, le médiateur CM2C. 26 novembre 2026, soir : article 11, « Ce qui n’est pas remboursé » (pas de satisfait ou remboursé, pas de résultat garanti, frais déjà engagés, contestation abusive). article 9, le nom de domaine d'un client qui attend ses 14 jours n'est réservé qu'après (il peut être pris entre-temps). 26 novembre 2026 : l'identité du prestataire en tête (SIRET et adresse du siège). 25 novembre 2026, nuit : le parrainage revient (article 17, 6 mois offerts chacun). 25 novembre 2026, soir : la copie du site se télécharge depuis l'espace client (article 3, export). 25 novembre 2026 : plus d'appel avant la création (article 11), chaque site relu par un autre outil avant la livraison (article 15). 24 novembre 2026, tard : vérification par Alex (retirée le 25). Au soir : les outils mis de côté (article 20 gardé pour les abonnements en cours, avec une phrase en tête). Plus tôt le 24 novembre : article 20, les outils au mois (essai de 14 jours sans carte, abonnement outil par outil, limites, rétractation). 23 novembre 2026 : la bande fait et relit le travail (Alex pour les cas délicats), bouton de résiliation, rétractation des extras, formulaire type, garantie de conformité ; conditions générales : l'ancienne offre unique du 21 novembre 2026 (un site, avec ou sans boutique)
// La petite bande (config.bande) : six Minis Monstres, présentés par leur prénom et leur rôle. Le parrainage est retiré (19 novembre 2026).
// Une seule mention du système automatisé qui les fait fonctionner : l'article 15 des conditions générales
// (règlement européen sur ces systèmes, obligation de transparence). La politique de confidentialité nomme le fournisseur.

// L'offre du 6 décembre 2026 : deux sites payés une fois (config.offreSite), le Site Starter (type 'une-page', avec des pages de
// visibilité Google comprises) et le Site Ultra, ex-Maxi (type 'boutique' : la boutique en ligne, plus de pages Google, le nom de
// domaine offert), 6 mois de forfait Mini offerts avec l'un ou l'autre s'il le prend. D'autres pages pour Google se prennent avec l'extra « page de visibilité Google ». Puis deux façons de faire vivre le site : Autonomie (config.creationSeule, sans abonnement, export du site remis au client)
// ou Mini (config.forfaits[0], au mois, sans engagement). L'abonnement est facultatif. Trois extras (config.aLaDemande non retirés) :
// la page de visibilité Google, payée une fois par carte depuis l'espace client, la traduction anglaise et la fonctionnalité
// spécifique, sur devis. Les délais des modifications sont des délais habituels, jamais garantis.
// Tous les nombres viennent de src/config.js, pour que les CGV suivent les prix.
const eur = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
const minus = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const liste = (l, mot = 'et') => (l.length > 1 ? `${l.slice(0, -1).join(', ')} ${mot} ${l[l.length - 1]}` : l.join(''));
const EN_FOIS = `en ${fractionne.fois} fois avec ${fractionne.organismes}`; // par un organisme externe, sur la page de paiement
const EN_FOIS_MAJ = EN_FOIS.charAt(0).toUpperCase() + EN_FOIS.slice(1);
const TRF = cfg.types.find((t) => t.id === 'transfert') || { price: 49 }; // le transfert d'un site WordPress (30 novembre 2026)
// ESS = le Site Starter, BOU = le Site Ultra (ex-Maxi), ECO = ce que l'Ultra ajoute (la boutique en ligne, sa liste « inclus »)
const ESS = cfg.offreSite.starter, BOU = cfg.offreSite.maxi, ECO = cfg.offreSite.option;
const mini = forfaits.find((f) => f.id === 'base') || forfaits[0]; // abonnement Mini, facultatif, renouvellement du nom de domaine compris
const MOIS = creation.moisOfferts; // mois de forfait Mini offerts avec les deux sites (6 décembre 2026)
const DOM = eur(creation.domaineCreation); // le nom de domaine acheté et mis en place par nous, à la commande (offert avec l'Ultra)
const AUTO = creationSeule.name; // sans abonnement : Autonomie
const DATE_OFFRE = '19 novembre 2026'; // nouvelle offre : clause de transition (article 7)
const delaiModif = `jusqu’à ${mini.delai.replace(/ heures?$/, ' h')}`; // une modification peut prendre jusqu'à 48 h
const listeDelais = `${ESS.delai}, pour le ${ESS.name} comme pour le ${BOU.name}`;
const DATE_OFFRE_SITE = '6 décembre 2026'; // le Starter et l'Ultra : clause de transition pour les sites commandés avant (article 7)
const tvaMention = L.tva || 'non applicable, art. 293 B du CGI';
// Ce que comprend chaque site : la liste vient de config.types (inclus), la première version et les modifications sont à l'article 11 et 12.
const inclusDe = (t) => t.inclus.map((x) => `- ${x.replace(/\*$/, '').replace('à votre activité', 'à l’activité du client').replace('vos informations et vos photos', 'les informations et les photos du client').replace('par vous-même', 'par le client lui-même').replace('pour vous', 'pour le client')}`).join('\n');
// Les extras encore proposés (config.aLaDemande, non retirés) : un prix à la page, ou un devis.
const extras = aLaDemande.filter((x) => !x.retire);
const pageGoogle = extras.find((x) => x.id === 'packseo') || { name: 'Page de visibilité Google', prix: 0 };
const listeExtras = extras
  .map((x) => (x.devis
    ? `- **${x.name}** : sur devis, gratuit et sans engagement.`
    : `- **${x.name}, ${eur(x.prix)} € la ${x.unite || 'page'}**, sans abonnement : ${(x.inclus || []).map(minus).join(', ')}.`))
  .join('\n');
// La petite bande, par prénom et par rôle. Ce que fait chacun est écrit ici pour les CGV.
const ROLE_CGV = {
  support: 'répond aux questions dans la bulle d’aide',
  constructeur: 'aide le client à formuler ses demandes de modification et les réalise',
  ecrivain: 'prépare les contenus, aide à rédiger les textes et améliore leur lisibilité',
  observateur: 'prépare les pages de visibilité Google et soigne le référencement local',
  organisateur: 'classe les contenus, organise les pages et range la boutique et ses commandes',
  extras: 'présente les extras et prépare les devis',
};
const presente = (b) => `- **${b.nom}, ${minus(b.role)}** : ${ROLE_CGV[b.id] || minus(b.court.replace(/\.$/, ''))}.`;
const laBande = bande.map(presente).join('\n');
const monstre = (id) => bande.find((b) => b.id === id) || { nom: '', role: '' };
const cerise = monstre('support').nom;
const mirette = monstre('observateur').nom;

// Les outils au mois (config.outilsOffre, décision d'Alex du 24 novembre 2026) : article 20 des conditions générales et point 7
// de la politique de confidentialité. Vendus à tous, avec ou sans site. Essai gratuit sans carte, un par outil et par compte.
// Les réseaux et la photo à publier : ce que fait vraiment src/wordpress/aled08-espace/includes/reseaux.php (jetons dans la fiche
// du client, jamais affichés, effacés quand il délie le réseau ; photo gardée environ une heure, puis effacée par une tâche planifiée).
const OO = cfg.outilsOffre || { actif: false, outils: [], bande: {}, essaiJours: 14 };
const outilsPrets = (OO.outils || []).filter((o) => o.statut === 'pret');
const outilsBientot = (OO.outils || []).filter((o) => o.statut === 'bientot');
const AVEC_OUTILS = !!OO.actif && outilsPrets.length > 0;
// Outils mis de côté (actif: false, 24 novembre 2026 au soir) : l'article 20 reste, avec une phrase en tête, pour les abonnements
// déjà pris (son ancre #20-les-outils-au-mois reste valable). Le reste des conditions ne parle plus des outils.
const ARTICLE_OUTILS = outilsPrets.length > 0;
const outilOffert = outilsPrets.find((o) => o.inclusSite);
const listeOutils = outilsPrets
  .map((o) => `- **${o.nom}, ${eur(o.prix)} € par mois**${o.inclusSite ? `, compris sans supplément tant que le client a le forfait ${mini.name}` : ''} : jusqu’à ${o.limite} ${o.unite} par mois.`)
  .join('\n');
const nomsBientot = liste(outilsBientot.map((o) => `« ${o.nom} »`));
// Mentions légales : le SIRET s'affiche dès qu'il est dans config.js (14 chiffres). D'ici là, le SIREN de l'entreprise individuelle.
// L'application (config.appli, 26 novembre 2026) : ce qu'elle utilise, dit dans la politique de confidentialité.
const APPLI = (cfg.appli || {}).actif ? `
**L’application Les Minis Monstres.** Elle ouvre votre espace client sur votre téléphone. Elle demande l’appareil photo pour la photo que vous choisissez de publier, et le micro seulement quand vous touchez « Dicter » : la reconnaissance vocale de votre téléphone transforme votre voix en texte, et seul ce texte nous arrive (nous ne recevons et ne gardons aucun enregistrement). Quand vous reliez votre page Facebook ou votre compte Instagram, la liaison et la publication passent par notre prestataire Upload-Post : il reçoit la photo et le texte à publier, et un numéro de compte, sans votre nom ni votre e-mail. Vous pouvez délier vos comptes à tout moment depuis « Mes réseaux ». Le point du soir est un message par jour au plus, que vous allumez ou éteignez dans l’application.
` : '';
const SIRET_PRET = /^\d{14}$/.test(String(L.siret || '').replace(/\s/g, ''));
const ligneSiren = SIRET_PRET
  ? `- **SIREN** : ${L.siren}\n- **SIRET** : ${L.siret}${L.activite ? ` (${L.activite})` : ''}`
  : `- **SIREN** : ${L.siren || 'en cours d’attribution'} (le numéro SIRET de l’activité de création de sites est ${L.siret || 'en cours d’attribution'})`;
const exploitant = /individuel/i.test(L.status || '') ? `${site.owner} EI` : site.owner; // l'entrepreneur individuel signe « EI »

module.exports = [
  {
    path: '/mentions-legales/',
    name: 'Mentions légales',
    title: `Mentions légales | Les Minis Monstres`,
    description: `Mentions légales du site des Minis Monstres : éditeur, hébergeur, prestataire de paiement, propriété intellectuelle, responsabilité et médiation.`,
    lead: 'Informations sur l’éditeur et l’hébergeur du site, conformément à la loi pour la confiance dans l’économie numérique.',
    updated: UPDATED,
    body: `## Éditeur du site

- **Nom commercial** : Les Minis Monstres
- **Exploitant** : ${exploitant}
- **Forme juridique** : ${L.status}
- **Adresse** : ${addr}, France
- **Contact** : ${contact}
${ligneSiren}
- **TVA** : ${tvaMention}

## Directeur de la publication

${L.publicationDirector}.

## Hébergeur

${L.host}.

## Paiement en ligne

Les paiements sur ce site sont traités par Stripe (Stripe Payments Europe Ltd, Dublin, Irlande). Les données bancaires sont saisies sur les pages sécurisées de Stripe et ne transitent pas par ce site.

## Propriété intellectuelle

Les textes, la mise en page, le logo, les personnages et les éléments graphiques de ce site appartiennent aux Minis Monstres, sauf mention contraire. Toute reproduction sans accord écrit est interdite.

## Responsabilité

Les informations du site sont données à titre indicatif et peuvent évoluer. Seul le récapitulatif de commande accepté engage les deux parties. Le comparatif avec les autres solutions décrit des façons de travailler. Quand le site cite un prix du marché, c’est une fourchette courante, donnée comme ordre de grandeur : elle ne vise aucun concurrent en particulier.

## Médiation

Conformément au Code de la consommation, après nous avoir sollicités et à défaut de réponse satisfaisante, le client consommateur peut recourir gratuitement au médiateur de la consommation CM2C, en ligne sur [cm2c.net](${L.mediatorUrl}). Son adresse, son téléphone et son e-mail sont dans les [conditions générales de vente](/conditions-generales/#19-mediation-et-litiges).`,
  },
  {
    path: '/politique-de-confidentialite/',
    name: 'Politique de confidentialité',
    title: `Politique de confidentialité | Les Minis Monstres`,
    description: `Comment les Minis Monstres traitent vos données : devis, commande, paiement, nom de domaine, espace client, outils et réseaux reliés. Aucun traceur publicitaire.`,
    lead: 'Ce que deviennent les informations que vous m’envoyez, combien de temps je les garde, et vos droits.',
    updated: UPDATED_CONF,
    body: `## 1. Responsable du traitement

${site.owner}, Les Minis Monstres, ${addr}. Contact : ${contact}.

## 2. Les données que je collecte

- **Demande de contact ou de devis** : votre nom, votre e-mail, votre téléphone si vous le donnez, vos choix (site, abonnement, nom de domaine) et votre message.
- **Commande en ligne** : prénom, nom, e-mail, téléphone, adresse postale, nom de votre activité, vos choix, le nom de domaine souhaité, votre message et un éventuel code promo. L’adresse postale sert à la facture et à la réservation du nom de domaine.
- **Espace client** : vos identifiants, vos demandes de modification (texte et photos), vos messages dans la bulle d’aide et la date de votre dernière connexion.${AVEC_OUTILS ? `
- **Outils au mois** : ce que vous confiez à un outil (une photo, un texte, le texte d’un avis Google avec le prénom de son auteur s’il y figure, des devis de fournisseurs collés pour les comparer), la courte description de votre activité si vous l’écrivez, le dernier résultat obtenu et le nombre d’utilisations du mois. Un compte peut servir aux outils seuls, sans site.
- **Réseaux sociaux reliés** : le nom de vos comptes ou de vos pages, les clés qui permettent d’y publier et la liste de vos dernières publications (voir le point 7).` : ''}
- **Jeu-concours** : quand vous jouez à trouver les Rubans, les petits monstres cadeaux : les Rubans trouvés, puis l’adresse e-mail et le numéro de portable donnés pour participer, avec une empreinte de l’appareil et de l’adresse internet pour repérer la triche. Le numéro sert seulement à vérifier qu’une personne ne participe qu’une fois, l’adresse à prévenir le gagnant. Ces données sont effacées 3 mois après le tirage de la manche (voir le [règlement du jeu](/jeu-concours/)).
- **Paiement** : je ne reçois jamais votre numéro de carte ni votre IBAN (voir le point 4).

## 3. Pourquoi je les utilise

Pour vous répondre et préparer votre récapitulatif. Pour exécuter votre commande : créer le site, réserver le nom de domaine, gérer votre abonnement si vous en avez un, vos demandes de modification et vos extras.${AVEC_OUTILS ? ' Pour faire marcher les outils que vous essayez ou que vous payez au mois, et suivre leur limite.' : ''} Pour établir les factures et les garder le temps prévu par la loi. Rien d’autre : pas de publicité, pas de revente, pas de profilage.

Ces traitements sont nécessaires au contrat que vous passez avec moi, ou à sa préparation quand vous demandez un devis. La conservation des factures répond à une obligation légale.

## 4. Paiement par Stripe

Les paiements sont confiés à Stripe, prestataire de paiement. Au moment de payer, vous saisissez vos données bancaires sur une page sécurisée de Stripe. Elles ne passent pas par mon site et les Minis Monstres ne les stockent jamais. Je reçois seulement l’état du paiement (réussi, en attente, refusé) et la facture correspondante. Stripe traite ces données selon sa propre politique de confidentialité, consultable sur [stripe.com/fr/privacy](https://stripe.com/fr/privacy).

## 5. Nom de domaine

Votre nom de domaine est l’adresse de votre site, par exemple votre-activite.fr. Quand vous vérifiez s’il est libre, le nom saisi est envoyé au registre officiel de l’extension, l’organisme qui gère ces adresses : l’AFNIC pour les .fr, Verisign pour les .com et les .net, PIR pour les .org. L’envoi passe par RDAP, le service public qui indique si un nom est déjà pris. Cette vérification part de votre navigateur pendant que vous tapez, puis de mon serveur au moment de la commande, pour confirmer la disponibilité. Seul le nom recherché est transmis.

Pour réserver le nom de domaine, je transmets vos coordonnées de titulaire (prénom, nom, adresse, e-mail, téléphone) au bureau d’enregistrement, l’entreprise qui enregistre le nom pour vous, et au registre de l’extension. Sans cela, le nom de domaine ne peut pas être enregistré à votre nom. En règle générale, les coordonnées d’un particulier ne sont pas publiées dans l’annuaire public du registre.

## 6. Espace client et comptes

Votre compte est créé à la commande${AVEC_OUTILS ? ', ou sans rien commander, par exemple pour essayer un outil' : ''}, avec votre adresse e-mail et le mot de passe que vous choisissez. Les demandes envoyées depuis l’espace client (texte et photos) servent uniquement à réaliser la modification demandée.

Certains petits monstres fonctionnent avec Claude, un service de la société Anthropic. C’est le cas de ${cerise}, qui vous répond dans la bulle d’aide, et de ${monstre('constructeur').nom}, qui vous aide à formuler vos demandes de modification. Quand vous écrivez dans la bulle ou que vous demandez une modification, le texte, la photo ou l’adresse de page que vous donnez sont envoyés à Claude pour préparer la réponse ou le résumé de votre demande. L’envoi passe par une liaison chiffrée, c’est-à-dire protégée contre les regards extérieurs. Ces éléments ne servent à rien d’autre. D’après les conditions d’Anthropic pour les professionnels, ces données ne servent pas à entraîner ses modèles. Évitez d’y mettre des informations sensibles : santé, coordonnées bancaires, nom complet d’un de vos clients.

Un compte sans aucune connexion depuis 12 mois et sans abonnement actif est supprimé automatiquement, avec les demandes et les photos qu’il contient. Un e-mail vous prévient 30 jours avant. Il suffit de vous connecter pour le conserver.

${AVEC_OUTILS ? `## 7. Les outils et vos réseaux sociaux

Les outils au mois (article 20 des conditions générales) préparent des publications, des réponses aux avis, des fiches produits ou la comparaison de vos devis. Ce que vous leur confiez sert seulement à préparer le résultat demandé.

- **Ce qui part chez Claude** : comme pour la bulle d’aide (point 6), le texte, la photo, l’avis ou le devis donné à un outil est envoyé à Claude pour préparer le résultat. La photo est d’abord réduite, et la copie faite pour l’envoi est effacée aussitôt. Certains outils travaillent directement dans votre navigateur, par exemple pour recadrer une photo ou créer un QR code : rien ne m’est alors envoyé. Un devis contient souvent les coordonnées d’un fournisseur : collez seulement ce qui sert à comparer.
- **Ce qui reste dans votre compte** : le dernier résultat obtenu, pour le retrouver si la connexion coupe, remplacé par le suivant. Le nombre d’utilisations de chaque outil dans le mois, pour suivre sa limite. La courte description de votre activité, si vous l’écrivez, pour préremplir les outils.
- **Vos comptes de réseaux sociaux** : pour publier sans quitter votre espace, vous reliez un compte une fois. Pour Facebook, Instagram et LinkedIn, vous donnez votre accord sur le site du réseau, qui me remet un jeton d’accès, une clé qui permet de publier pour vous. Pour Bluesky, vous créez un mot de passe d’application, différent de votre mot de passe habituel. Pour Mastodon, vous créez un code d’accès sur votre serveur. Ces clés restent dans votre compte, sur le serveur du site, et ne sont jamais affichées. Elles servent quand vous publiez. Elles sont effacées dès que vous déliez le réseau, ou avec votre compte. Vous pouvez aussi retirer votre accord depuis le réseau lui-même. Le jeton de LinkedIn expire de lui-même au bout de deux mois environ.
- **La photo à publier** : elle est réduite, puis déposée sur le serveur du site à une adresse impossible à deviner, le temps que les réseaux viennent la chercher. Elle est effacée automatiquement après une heure environ.
- **Vos publications** : une fois publiés, votre texte et votre photo sont chez le réseau, sous votre nom, et suivent ses propres règles de confidentialité. Je garde la liste de vos 30 dernières publications (le réseau, le lien et le début du texte), que vous retrouvez dans l’outil. Si vous partagez avec le bouton Partager de votre téléphone, le texte va directement de votre téléphone à l’application choisie.
- **Essai et abonnement** : l’essai gratuit ne demande aucune donnée bancaire. L’abonnement qui suit est payé par Stripe (point 4).

` : ''}## ${AVEC_OUTILS ? 8 : 7}. Durée de conservation

- Demandes sans suite : 3 ans après le dernier échange.
- Commandes et comptes clients : toute la durée de la relation, puis 5 ans pour les pièces du contrat et 10 ans pour les factures, comme la loi l’impose.
- Comptes inactifs : supprimés après 12 mois sans connexion ni abonnement actif (point 6).${AVEC_OUTILS ? `
- Clés d’accès à vos réseaux sociaux : jusqu’à ce que vous déliiez le réseau, ou jusqu’à la suppression de votre compte.
- Photo à publier : une heure environ.
- Liste de vos publications : les 30 dernières.
- Photo, texte, avis ou devis confiés à un outil : rien n’est gardé après le travail. Seul le dernier résultat reste, remplacé par le suivant.` : ''}

## ${AVEC_OUTILS ? 9 : 8}. Destinataires

Vos données sont destinées aux Minis Monstres uniquement. Elles transitent par l’hébergeur du site, ${L.host}, par la messagerie qui reçoit les demandes, par Stripe pour le paiement et par le bureau d’enregistrement pour le nom de domaine. Ce que vous écrivez dans la bulle d’aide ou dans une demande de modification${AVEC_OUTILS ? ', et ce que vous confiez à un outil,' : ''} passe par Anthropic (Claude), société américaine : ce traitement peut avoir lieu hors de l’Union européenne, dans le cadre prévu par ses conditions de traitement des données.${AVEC_OUTILS ? ' Quand vous publiez, votre publication et la clé du réseau sont envoyées au réseau que vous avez choisi parmi ceux que vous avez reliés : Meta (Facebook et Instagram), LinkedIn, Bluesky ou votre serveur Mastodon. Ces réseaux la traitent ensuite selon leurs propres règles, parfois hors de l’Union européenne.' : ''} Vos données ne sont jamais vendues ni cédées.
${APPLI}

## ${AVEC_OUTILS ? 10 : 9}. Cookies et stockage local

Ce site n’utilise aucun traceur publicitaire ni outil de mesure d’audience. Il ne pose aucun cookie, ce petit fichier qu’un site range dans votre navigateur, tant que vous n’êtes pas connecté à votre espace client.

- Quand vous vous connectez à l’espace client, un cookie de connexion est posé. Il est nécessaire au service et sert uniquement à vous garder connecté.

## ${AVEC_OUTILS ? 11 : 10}. Vos droits

Vous pouvez demander l’accès à vos données, leur correction, leur suppression ou une copie, et vous opposer à un traitement, en écrivant par ${contact}. Je réponds sous un mois. Vous pouvez aussi saisir la CNIL (www.cnil.fr).

## ${AVEC_OUTILS ? 12 : 11}. Si je vous ai écrit pour vous proposer un site

Pour faire connaître mes services, j’écris à des professionnels dont l’activité peut avoir besoin d’un site internet : artisans, commerçants, indépendants, associations. Jamais à des particuliers.

- **Ce que j’utilise** : le nom de l’entreprise, son métier, sa ville et son numéro SIREN, tirés de l’annuaire public des entreprises, et une adresse e-mail professionnelle que l’entreprise publie elle-même (sa fiche Google, sa page Facebook, un annuaire qu’elle a rempli). La page où l’adresse a été vue est rappelée au bas de chaque message. Je regarde aussi où l’entreprise apparaît dans une recherche Google publique (par exemple « coiffeur » et sa ville), avec un service de mesure qui interroge Google pour moi : seuls la recherche et le résultat sont gardés.
- **Comment** : des outils automatiques m’aident à repérer ces entreprises, à préparer mes messages et à trier les réponses.
- **Combien de messages** : un message, et une seule relance. Ensuite, plus rien.
- **Pour ne plus rien recevoir** : le lien « se désinscrire » de chaque message est pris en compte tout de suite. Répondre « stop » suffit aussi.
- **Combien de temps** : sans suite, ces informations sont effacées trois ans après le dernier message, et au bout de six mois pour une entreprise que je n’ai finalement pas contactée. Après un refus, je garde seulement une trace chiffrée de l’adresse, pour ne plus jamais vous écrire.

Cette prospection repose sur mon intérêt légitime à faire connaître mes services à des professionnels. Vous pouvez vous y opposer à tout moment, par le lien du message ou par ${contact}.`,
  },
  {
    path: '/conditions-generales/',
    name: 'Conditions générales',
    title: `Conditions générales de vente | Les Minis Monstres`,
    description: `Conditions générales de vente des Minis Monstres : commande en ligne, ${ESS.name} et ${BOU.name} à prix fixe, abonnement facultatif, extras, outils.`,
    lead: 'Les règles du jeu, écrites simplement. Elles s’appliquent à toutes les prestations, avec le récapitulatif de commande.',
    updated: UPDATED_CGV,
    body: `## 1. Objet

Ces conditions s’appliquent à toute commande passée auprès des Minis Monstres (${exploitant}, ${minus(L.status)}, ${SIRET_PRET ? `SIRET ${L.siret}` : `SIREN ${L.siren}`}, ${addr}) : création d’un site internet, abonnement au mois, extras et services liés${AVEC_OUTILS ? ', ainsi que les outils au mois, ouverts à tous, avec ou sans site (article 20)' : ''}. Elles complètent le récapitulatif de commande, qui précise le site choisi, la formule retenue pour la suite (le forfait ${AUTO} ou le forfait ${mini.name}) et les prix.

## 2. Commande en ligne

La commande se passe sur le site, en trois étapes : le choix du site, les coordonnées avec la création de l’espace client, puis le paiement sécurisé. Le client commande d’abord son site : le ${ESS.name} ou le ${BOU.name} (article 3). Il choisit ensuite la façon de le faire vivre : le forfait ${AUTO}, sans abonnement, ou le forfait ${mini.name}, au mois. Avec le forfait ${mini.name}, il indique son nom de domaine s’il en a un, ou en choisit un, que les Minis Monstres achètent et mettent en place pour lui (article 10). Le total s’affiche en dernier. Le prix du site, avec s’il y a lieu celui du nom de domaine, se règle le jour même, en une fois ou en plusieurs fois (article 5). Avant de payer, le client voit un récapitulatif complet, avec le montant réglé le jour même et le prix du forfait qui suivra. S’il a un code promo (article 4), il le saisit dans la case « Code promo » avant de commander.

En cliquant sur « Commander et payer », le client accepte ces conditions et passe une commande ferme. Une fois le paiement fait, il reçoit un e-mail de confirmation avec le récapitulatif et la référence de commande, à rappeler dans les échanges.

Une commande peut aussi être passée par e-mail ou par message. Elle est alors ferme quand le client accepte le récapitulatif par écrit et règle le prix de création.

## 3. Prix

Les prix sont en euros. La TVA n’est pas applicable (article 293 B du Code général des impôts) tant que l’entreprise bénéficie de la franchise de TVA. Si cette situation change, les prix affichés sont mis à jour. Les commandes déjà passées gardent leur prix.

L’offre est la même pour tous les clients. Elle tient en deux parties : la création du site, réglée à la commande, puis la façon de le faire vivre. Le client choisit entre le forfait ${AUTO}, sans abonnement, et le forfait ${mini.name}. L’abonnement est facultatif.

**Le site.** Deux sites sont proposés, le ${ESS.name} et le ${BOU.name} : leur création se règle à la commande, sans abonnement. Chacun comprend notamment l’accueil, la présentation, les services et tarifs, la galerie, les questions fréquentes et le contact, et il est créé avec les informations et les photos fournies par le client.

**${ESS.name}, ${eur(ESS.price)} €.** Il comprend :

${inclusDe(ESS)}

**${BOU.name}, ${eur(BOU.price)} €.** Il reprend tout le contenu du ${ESS.name}. Il comprend ${BOU.pagesGoogle} pages de visibilité Google, et il ajoute la boutique en ligne :

${ECO.inclus.map((x) => `- ${x.replace(/par vous$/, 'par le client')}`).join('\n')}

**${MOIS} mois de forfait ${mini.name} offerts.** Avec le ${ESS.name} comme avec le ${BOU.name}, si le client prend le forfait ${mini.name}, ses ${MOIS} premiers mois de forfait sont offerts. Ils sont crédités à la commande et comptent à partir de la mise en ligne du site : l’hébergement, le renouvellement du nom de domaine et tout ce que comprend le forfait (article 6), sans prélèvement. L’abonnement continue ensuite à son prix, sans engagement (article 8). S’il choisit le forfait ${AUTO}, ces mois offerts ne s’appliquent pas, et ne donnent lieu à aucune contrepartie : ni remise, ni remboursement, ni avoir.

**Le nom de domaine à la commande.** Avec le forfait ${mini.name}, le client qui n’a pas encore de nom de domaine le confie aux Minis Monstres pour ${DOM} €, réglés à la commande en plus du prix du site, une seule fois : l’achat du nom de domaine à son nom, son paramétrage, sa liaison avec le serveur des Minis Monstres et le HTTPS, le petit cadenas. Avec le ${BOU.name}, ce service est offert, si le nom choisi est libre. Le client qui a déjà son nom de domaine le garde et ne paie rien de plus. Le détail est à l’article 10.

**Les pages de visibilité Google comprises.** Les pages comprises dans le site (${ESS.pagesGoogle} avec le ${ESS.name}, ${BOU.pagesGoogle} avec le ${BOU.name}) sont écrites par l’équipe avec le site, sur des sujets choisis pour l’activité du client. Chacune vise une recherche que ses clients font sur Google.

**Première version et modifications.** Le site est livré en ligne dans une première version, faite avec les réponses et les photos du client. Avec le forfait ${mini.name}, le client modifie lui-même, sans limite, les textes et les photos de ses pages depuis son espace client, et demande les autres changements (article 12). Les modifications portent sur le site commandé : elles ne permettent pas de changer de site ni d’ajouter ce qui n’a pas été commandé.

**Export du site.** Le site appartient au client. Dès qu’il est en ligne, le client en télécharge lui-même une copie complète, quand il veut, depuis son espace client (Mon site, « Télécharger »), quel que soit le site commandé. Il choisit le format : les pages HTML et CSS avec leurs images, prêtes à poser chez n’importe quel hébergeur, ou le site WordPress complet avec sa base de données, pour le réinstaller tel quel. Le fichier zip se télécharge aussitôt. Il contient un mode d’emploi. Il ne contient aucun mot de passe du serveur. Le client reçoit aussi cette copie avec le forfait ${AUTO}, et à la fin de son abonnement s’il en a un (article 8).

**Visibilité Google.** La visibilité Google, aussi appelée référencement, désigne ce qui aide un site à être trouvé plus facilement sur Google. Le site en pose les bases, avec ses pages de visibilité Google comprises. Pour être trouvé sur plus de recherches, le client ajoute d’autres pages de visibilité Google, une fois son site en ligne, avec l’extra prévu (voir ci-dessous). Aucune page en plus n’est ajoutée sans sa demande.

**Gestion de la boutique en ligne.** La boutique fait partie du ${BOU.name} seulement. Avec ce site, les Minis Monstres configurent la boutique. Le client gère ensuite son catalogue lui-même, depuis l’onglet « Ma boutique » de son espace client : ses produits et ses services, ses prix, ses promotions, la livraison et le suivi de ses commandes. Le nombre d’articles n’est pas limité. Le client installe lui-même ses moyens de paiement (Stripe, PayPal) depuis cet espace. Ses clés de paiement sont enregistrées sur son propre site, jamais chez les Minis Monstres. Les Minis Monstres ne promettent ni un volume de ventes ni un résultat.

**Les extras.** Les extras sont des services à la carte. Aucun n’est imposé, et aucun n’est renouvelé sans que le client l’ait demandé. Il y en a trois :

${listeExtras}

La ${minus(pageGoogle.name)} se commande depuis l’espace client. Elle est payée par carte bancaire au moment de la commande, en un seul paiement. Elle n’est jamais facturée au mois. En la commandant, le client demande qu’elle soit faite tout de suite : il perd son droit de rétractation une fois la page entièrement livrée (article 9). Les extras sur devis sont réalisés après l’accord écrit du client sur le prix.

**Le forfait ${AUTO}, ${eur(creationSeule.month)} € par mois.** Le client paie seulement son site, sans abonnement. Il gère lui-même son hébergement, son nom de domaine, ses sauvegardes et ses mises à jour. Les Minis Monstres ne fournissent ni hébergement ni nom de domaine. Une fois le site validé, le client reçoit l’export de son site, avec une courte notice d’installation. Il fait l’installation lui-même, ou avec l’aide de son hébergeur. La maintenance, la sécurité et les modifications ne sont pas comprises. Le client peut prendre le forfait ${mini.name} plus tard.

**Le forfait ${mini.name}, ${eur(mini.month)} € par mois.** Les Minis Monstres installent le site, le mettent en ligne et le font vivre (article 6). Le renouvellement du nom de domaine, chaque année, est compris dans ce prix (article 10).

**Devis.** Une refonte complète du site, une traduction ou une fonction nouvelle, comme une prise de rendez-vous, fait l’objet d’un devis. Le client l’accepte avant le début du travail.

## 4. Codes promo

Les Minis Monstres peuvent proposer des codes promo, par exemple lors d’une opération ponctuelle. Un code promo donne une remise sur la création du site, quel que soit le site choisi. Il ne s’applique pas à l’abonnement, ni aux extras commandés plus tard.

Le client saisit le code au moment de commander. Le code est vérifié, et le récapitulatif montre le prix après remise avant le paiement. Le prix de création payé à la commande est calculé sur ce prix remisé (article 5).

## 5. Paiement de la création

**Le prix payé à la commande.** Le prix de création du site se paie en entier à la commande, sur la page de paiement sécurisée. Les options, s’il y en a, se règlent en même temps, tout comme l’achat et la mise en place du nom de domaine (article 10). Aucune autre somme n’est due pour la création, ni pendant le travail ni à la livraison du site.

Sur la page de paiement, le client choisit sa façon de payer :

- **En une fois** : par carte bancaire, Apple Pay, Google Pay ou PayPal, selon les moyens proposés sur cette page.
- **${EN_FOIS_MAJ}** : ce paiement fractionné est proposé par ces organismes, selon leurs propres conditions et après leur accord. L’organisme verse aussitôt le prix entier aux Minis Monstres. Le client le rembourse ensuite à l’organisme, en ${fractionne.fois} fois. Le contrat de paiement fractionné est conclu entre le client et l’organisme. Les Minis Monstres n’y sont pas partie.

Ce choix est ouvert avec le forfait ${mini.name} comme avec le forfait ${AUTO} (article 3). Le forfait ${mini.name}, lui, se paie à part, chaque mois, à partir de la mise en ligne du site (article 6).

**En cas de rétractation.** Si le client se rétracte dans les 14 jours, le prix payé lui est remboursé en entier (article 9). S’il a demandé que la création démarre tout de suite, les Minis Monstres retiennent le montant qui correspond au travail déjà fait à la date de la rétractation, au prorata du prix de création. Le reste lui est remboursé. Une fois le site entièrement livré à sa demande, il ne peut plus se rétracter. Le remboursement se fait par le moyen de paiement utilisé à la commande.

Exemple pour un ${BOU.name}, soit ${eur(BOU.price)} €, sans code promo : le client paie ${eur(BOU.price)} € à la commande, en une fois, ou choisit de les régler ${EN_FOIS}. Son nom de domaine est offert. S’il prend le forfait ${mini.name}, ses ${MOIS} premiers mois sont offerts à partir de la mise en ligne, puis il paie ${eur(mini.month)} € par mois, renouvellement du nom de domaine compris. Pour un ${ESS.name} avec un nom de domaine acheté par les Minis Monstres, le client paie ${eur(ESS.price + creation.domaineCreation)} € à la commande (${eur(ESS.price)} € pour le site et ${DOM} € pour le nom de domaine), ou ${eur(ESS.price)} € s’il garde le sien. S’il prend le forfait ${mini.name}, ses ${MOIS} premiers mois sont aussi offerts, puis il paie ${eur(mini.month)} € par mois.

Les extras commandés plus tard ne suivent pas cette règle : la ${minus(pageGoogle.name)} est payée en entier, par carte, quand le client la commande (article 3).

## 6. L’abonnement

Le forfait ${mini.name} est facultatif. Le client peut le prendre au moment de la commande, avec son nom de domaine, ou plus tard. C’est le seul abonnement proposé pour le site${AVEC_OUTILS ? ' (les outils ont leur propre abonnement, article 20)' : ''}. Il démarre à la mise en ligne du site : le client enregistre alors sa carte pour le forfait. Il est sans engagement (article 8).

**Le forfait ${mini.name}, ${eur(mini.month)} € par mois.** Il comprend :

- **L’hébergement** : le site reste accessible 24 h/24, avec le HTTPS, le petit cadenas qui protège les échanges avec les visiteurs.
- **Les sauvegardes automatiques** : des copies de sécurité du site, faites régulièrement.
- **La sécurité** : le site est protégé contre les attaques.
- **La maintenance technique** : des contrôles et des mises à jour faits régulièrement, pour que le site reste en état de marche.
- **Le renouvellement du nom de domaine** : chaque année, pour le nom enregistré au nom du client (article 10).
- **L’espace client**, avec la bulle d’aide (article 13).
- **Les Minis Monstres au service du client** : une question posée reçoit une réponse.
- **Les modifications**, incluses et demandées directement depuis l’espace client. Le client a une demande en cours à la fois (article 12).

Le délai de traitement des modifications est un délai habituel, donné à titre indicatif. Il ne constitue pas une garantie.

**Paiement.** L’abonnement est prélevé d’avance, chaque mois : ${eur(mini.month)} € par mois pour le forfait ${mini.name}, renouvellement du nom de domaine compris (article 10). Rien n’est prélevé pendant les mois offerts : les ${MOIS} premiers mois avec le ${ESS.name} ou le ${BOU.name} (article 3) et les mois du parrainage (article 17).

Les paiements sont confiés à Stripe, le prestataire de paiement en ligne, par carte bancaire ou par prélèvement SEPA, c’est-à-dire directement sur le compte bancaire. Les Minis Monstres ne voient pas et ne conservent pas les données bancaires. Chaque facture est envoyée par e-mail et reste disponible dans l’espace client.

En cas d’échec de paiement, le client est prévenu par e-mail. Si rien n’est régularisé sous 30 jours, le site peut être mis en pause jusqu’au règlement.

## 7. Clients inscrits avant le ${DATE_OFFRE}

Un client inscrit avant le ${DATE_OFFRE} garde l’abonnement, les options et les extras qu’il a déjà, aux mêmes conditions, tant qu’il ne les retire pas. Un abonnement déjà en cours continue à son prix actuel. Les anciens extras ne sont plus proposés à la vente.

Un site commandé avant le ${DATE_OFFRE_SITE}, sous une offre précédente, est réalisé et livré comme prévu dans sa commande, à son prix. Une commande passée sous une offre précédente garde aussi les avantages qui y étaient prévus, par exemple des mois de forfait offerts, aux conditions de cette commande.

## 8. Engagement, résiliation et fin de l’abonnement

L’abonnement est sans engagement. Le client peut l’arrêter à tout moment, par e-mail, par message ou avec le bouton « Résilier mon forfait » de son espace client. L’arrêt prend effet à la fin de la période déjà payée.

Quand le client paie la création en plusieurs fois par un organisme externe, ses échéances sont dues à cet organisme, selon le contrat passé avec lui. Cela ne crée aucun engagement de durée sur le forfait.

La fin de l’abonnement met fin à l’hébergement du site par les Minis Monstres, à son entretien et aux modifications. Le client reçoit l’export de son site (textes, images, pages), pour le faire héberger où il veut. Le nom de domaine lui appartient : il peut le transférer vers le prestataire de son choix. L’hébergement par les Minis Monstres s’arrête 30 jours après la fin de l’abonnement.

## 9. Droit de rétractation

Le client qui commande à distance dispose de 14 jours pour se rétracter, sans avoir à se justifier. Un message par ${contact} suffit.

En commandant, le client choisit lui-même quand la création commence.

- **Démarrer maintenant** : le client demande expressément que la création commence avant la fin de ces 14 jours. Il reconnaît qu’il perd son droit de rétractation dès que le site est entièrement livré. S’il se rétracte avant cette livraison, le travail déjà réalisé est retenu, au prorata du prix de création, et le reste lui est remboursé (article 5).
- **Attendre 14 jours** : la création commence à la fin du délai. Le client garde son droit de rétractation jusque-là, avec un remboursement intégral, et les délais de création (article 11) courent à partir de ce moment. Le nom de domaine choisi n’est réservé qu’à la fin de ces 14 jours : il peut avoir été enregistré par quelqu’un d’autre entre-temps. Les Minis Monstres ne sont pas responsables de cette indisponibilité. Ils réservent alors la forme la plus proche encore libre, fidèle au nom de l’entreprise, et le client en est informé par e-mail ; ce changement ne donne lieu à aucun remboursement ni dédommagement. À tout moment pendant ces 14 jours, le client peut lancer la création depuis son espace client : il signe alors, en cochant la demande expresse ci-dessus et en écrivant son nom, et en reçoit la copie par e-mail. C’est alors la règle « Démarrer maintenant » qui s’applique.

Aucun de ces deux choix n’est coché d’avance. Si le client a choisi de démarrer tout de suite, le nom de domaine déjà réservé, l’adresse du site, reste à sa charge en cas de rétractation, car il est enregistré à son nom et pour un an. S’il a choisi d’attendre, aucun nom de domaine n’est réservé avant la fin des 14 jours.

Pour se rétracter, le client peut, s’il le souhaite, utiliser ce modèle, envoyé par ${contact} :

> À l’attention des Minis Monstres (Alexandre Poquet EI, ${addr}) : je vous notifie par la présente ma rétractation du contrat portant sur la prestation ci-dessous. Commandée le : … Référence de commande : … Nom du client : … Adresse du client : … Date : …
${AVEC_OUTILS ? `
Pour un outil au mois, les règles de rétractation sont précisées à l’article 20.
` : ''}
## 10. Nom de domaine

Le nom de domaine est l’adresse du site sur internet. Le client en est le titulaire. Avec le forfait ${mini.name}, les Minis Monstres y figurent comme contact technique, pour pouvoir le gérer. Le nom est réservé après le premier paiement, s’il est encore disponible à ce moment-là.

**S’il n’a pas de nom de domaine.** Avec le forfait ${mini.name}, les Minis Monstres fournissent au client un nom de domaine standard en .fr, .com, .net ou .org, enregistré à son nom. Ce service coûte ${DOM} €, réglés à la commande, une seule fois. Il comprend l’achat du nom de domaine, son paramétrage, sa liaison avec le serveur des Minis Monstres et le HTTPS, le cadenas qui sécurise les échanges avec les visiteurs. Avec le ${BOU.name}, il est offert, si le nom choisi est libre.

**Le renouvellement.** Tant que le forfait ${mini.name} est actif, les Minis Monstres renouvellent le nom de domaine chaque année, sans supplément : le renouvellement est compris dans le prix du forfait. Les autres extensions et les noms dits « premium », vendus plus cher par les registres (les organismes qui gèrent chaque extension), font l’objet d’un devis.

**S’il a déjà un nom de domaine.** Le client le garde, sans rien payer de plus. Il peut le transférer vers les Minis Monstres ou le garder chez son prestataire et le faire pointer vers le site. Les Minis Monstres lui envoient les réglages à faire. Avec le forfait ${AUTO}, le client gère son nom de domaine sans les Minis Monstres (article 3).

**Le transfert d’un site WordPress existant.** Le client qui a déjà un site WordPress chez un autre hébergeur peut le transférer chez les Minis Monstres pour ${eur(TRF.price)} € (une fois), avec le forfait ${mini.name} ensuite. Le client installe le connecteur des Minis Monstres sur son site actuel et le relie à son espace client ; le site est alors copié tel quel (fichiers et base de données) sur l’hébergement des Minis Monstres, puis le client fait pointer son nom de domaine vers ce nouvel hébergement. Rien n’est effacé chez l’ancien hébergeur : c’est au client de résilier son ancien contrat s’il le souhaite. Seuls les sites WordPress se transfèrent ; un site trop lourd ou qui ne se copie pas correctement est signalé au client, et le prix du transfert lui est remboursé si le transfert n’a pas pu se faire.

## 11. Création du site, première version et délais

La création commence par le questionnaire de création, rempli par le client dans son espace client. Le client y fournit ses textes, photos et informations, ou les prépare avec les Minis Monstres à partir de ses explications. La création démarre dès l’envoi de ce questionnaire. Les délais annoncés (${listeDelais}) sont indicatifs. Ils courent à partir de cet envoi, une fois les éléments reçus.

Le site est mis en ligne dans une première version, présentée au client par e-mail (article 3), ou remis sous forme d’export avec le forfait ${AUTO}. Le client l’ajuste ensuite à son goût, comme le prévoit l’article 12.

**Ce qui n’est pas remboursé.** Un site fait sur mesure, d’après les réponses du client, ne peut pas être revendu à quelqu’un d’autre. C’est pourquoi, en dehors du droit de rétractation (article 9) et des garanties légales (article 18) :

- **Pas de « satisfait ou remboursé ».** Un site livré conforme à la commande et au questionnaire n’est pas remboursé parce qu’il ne plaît pas ou plus, parce que le client change d’avis ou de projet, arrête ou vend son activité, ou ne se sert pas de son site. Les retouches de goût (textes, couleurs, photos, ordre des parties) se font par les modifications de l’article 12.
- **Pas de résultat garanti.** Le nombre de visites, d’appels, de demandes ou de ventes, et la position sur Google (article 16), dépendent de nombreux facteurs extérieurs aux Minis Monstres : ils ne donnent lieu à aucun remboursement.
- **Ce qui est déjà fait ou déjà payé à d’autres reste dû** : le nom de domaine enregistré au nom du client (article 10), les extras déjà livrés (pages de visibilité Google publiées, par exemple), les mois d’abonnement commencés (article 8), les mois offerts et les avantages d’une offre ou d’un code promo, qui ne sont jamais convertis en argent.
- **Les informations du client.** Un retard ou une erreur qui vient d’une information fausse, incomplète ou donnée tard par le client (article 14) ne donne lieu à aucun remboursement ni dédommagement.
- **Un paiement contesté sans raison.** Si le client fait opposition à son paiement ou le conteste auprès de sa banque ou de l’organisme de paiement fractionné après avoir reçu son site, sans motif légitime, les Minis Monstres peuvent suspendre l’hébergement, les modifications et les outils jusqu’au règlement, et réclamer les sommes dues ainsi que les frais de contestation facturés par la banque ou l’organisme.

Ces règles ne retirent rien au droit de rétractation tel que prévu à l’article 9, ni à la garantie légale de conformité (article 18) : un site qui ne correspond pas à ce qui a été commandé est d’abord mis en conformité, sans frais.

## 12. Modifications

**Ce qui est inclus.** Les modifications sont incluses dans le forfait ${mini.name}. Une modification est un changement demandé sur le site déjà en ligne : ajouter ou changer un texte ou des photos, mettre à jour une information. Ajouter une ${minus(pageGoogle.name)} n’en est pas une : c’est un extra (article 3). Une refonte complète fait l’objet d’un devis. Sans abonnement, le client fait lui-même ses modifications.

**Modification par le client.** Avec le forfait ${mini.name}, le client peut aussi changer lui-même les textes et les photos de son site, depuis son espace client (bouton « Modifier mon site moi-même »). Ces changements sont publiés tout de suite, sous sa responsabilité. Le reste passe par une demande de modification.

**Déroulé.** Chaque modification suit les mêmes étapes :

1. Le client fait sa demande dans son espace client.
2. ${monstre('constructeur').nom}, un petit monstre de la bande (article 15), l’aide à la formuler clairement et lui pose les questions utiles.
3. Le client confirme la demande résumée par ${monstre('constructeur').nom}.
4. Les Minis Monstres réalisent la modification. Elle est relue par un second outil avant que le client soit prévenu, et le prestataire traite lui-même les demandes délicates.
5. Le client reçoit un e-mail dès qu’elle est en ligne.

Le client peut annuler une demande tant qu’elle n’est pas commencée.

**Demandes en cours.** Le client a une demande en cours à la fois. La suivante peut être envoyée dès qu’une demande est terminée.

**Délai.** Aucun délai fixe n’est garanti pour une modification. Chaque demande est traitée dans un délai raisonnable, qui dépend de sa complexité et des éléments fournis par le client. Le client suit l’avancement dans son espace client.

Une demande sur devis suit le délai indiqué dans le devis.

## 13. Espace client et compte

Pour commander, le client crée son espace client, avec son adresse e-mail et un mot de passe qu’il choisit (ou se connecte à celui qu’il a déjà). C’est sa page personnelle, protégée par un mot de passe. Il y suit sa commande et ses factures. Avec le forfait ${mini.name}, il y fait ses demandes de modification et y gère son abonnement. C’est aussi là qu’il commande une ${minus(pageGoogle.name)} (article 3), et, avec le ${BOU.name}, qu’il gère son catalogue dans l’onglet « Ma boutique ». La bulle d’aide de ${cerise} y répond à ses questions, dans la limite de ${limites.bulleJour} messages par jour.${AVEC_OUTILS ? ' Pour utiliser les outils au mois (article 20), un espace client suffit : il se crée gratuitement, sans commander de site.' : ''} Il garde ses identifiants pour lui et prévient les Minis Monstres en cas de doute sur leur usage.

Un compte sans connexion depuis 12 mois et sans abonnement actif est supprimé automatiquement, avec ses demandes et ses photos. Le client est prévenu par e-mail 30 jours avant. Une connexion suffit pour annuler la suppression. Les factures sont conservées en dehors du compte, le temps prévu par la loi.

## 14. Contenus fournis par le client

Le client garantit qu’il a le droit d’utiliser les textes, images, logos et produits qu’il fournit. Il reste responsable des informations légales propres à son activité : mentions exigées par la loi, conditions de vente de sa boutique, prix affichés.

**Le site dans nos réalisations.** Une fois en ligne, le site du client peut être montré sur la page « Nos réalisations » des Minis Monstres : son nom, son adresse, sa ville et sa phrase d’accroche, avec un lien vers le site. Le client peut refuser à tout moment, par un message depuis son espace client : le site est alors retiré de la page.

## 15. Versions et outils automatisés

Avec le forfait ${mini.name}, chaque version du site est conservée et peut être restaurée sur demande.

Le prestataire a conçu la méthode de création et en reste responsable. Le travail est fait par des outils qu’il a mis au point, présentés sur le site comme une petite bande de six Minis Monstres :

${laBande}

Dans cet article, « les petits monstres » désigne l’ensemble de ces outils, bulle d’aide comprise${AVEC_OUTILS ? ', ainsi que les outils au mois de l’article 20' : ''}.

Les petits monstres sont des outils automatisés, dont certains reposent sur un système d’intelligence artificielle, qui peuvent se tromper. Chaque site est relu par un autre outil avant d’être livré au client. Les modifications et les pages de visibilité Google sont relues par un autre outil avant d’être mises en ligne, selon les règles écrites par le prestataire, qui traite lui-même les cas délicats (réclamation, remboursement, demande hors forfait). Le site est livré en première version, que le client fait ensuite ajuster (articles 11 et 12). Les textes et les conseils que donnent les outils sont des propositions : le client les relit et reste responsable de ce qu’il publie. Ces outils ne donnent pas de conseil juridique, médical ou comptable.

## 16. Visibilité Google (référencement)

La visibilité Google, ou référencement, c’est le travail qui aide un site à être trouvé sur Google. Chaque site est construit pour cela : pages rapides, titres et descriptions écrits pour Google. Il arrive avec ses pages de visibilité Google comprises (${ESS.pagesGoogle} pour le ${ESS.name}, ${BOU.pagesGoogle} pour le ${BOU.name}), écrites par l’équipe en même temps que le site, sur des sujets propres à l’activité du client. Les pages de visibilité Google commandées en plus comme extras (article 3), sans abonnement, ouvrent le site à d’autres recherches. ${mirette}, la spécialiste visibilité de la petite bande, les prépare.

Dans tous les cas, la visibilité Google est une obligation de moyens : les Minis Monstres font de leur mieux et appliquent les bonnes pratiques, sans garantir une position donnée sur Google.

## 17. Fidélité et parrainage

Un deuxième site commandé par le même client bénéficie de ${fidelite.remiseSecondSite} % de remise sur la création. Cet avantage n’est pas convertible en argent.

**Parrainage.** Chaque client a un code de parrainage, dans son espace client. Un nouveau client, le filleul, peut taper ce code dans la case « Code promo ou parrainage » en commandant son site. Un mois après la mise en ligne du site du filleul, si sa commande n’a été ni annulée ni remboursée :

- le filleul reçoit ${fidelite.parrainageMois} mois de forfait ${mini.name} offerts, s’il a choisi ce forfait ;
- le parrain reçoit ${fidelite.parrainageMois} mois de forfait ${mini.name} offerts, pour chaque filleul, sans limite de nombre. Les mois s’ajoutent les uns aux autres.

Les mois offerts portent sur l’abonnement du client. Si l’abonnement est en cours, ses factures sont suspendues pendant la durée offerte, puis reprennent d’elles-mêmes. S’il n’a pas encore démarré, il démarre avec la durée offerte, sans prélèvement. Un parrain qui n’a pas encore de forfait ${mini.name} garde ses mois pour le jour où il le prend.

Un client ne peut ni utiliser son propre code, ni être parrainé deux fois. Le code de parrainage ne se cumule pas avec un autre code dans la même commande. Les mois offerts ne sont ni remboursables, ni convertibles en argent, ni cessibles. Une commande annulée ou remboursée n’ouvre droit à aucun mois offert. Un parrainage obtenu par des comptes fictifs ou de fausses informations est annulé.

## 18. Responsabilité

Les Minis Monstres mettent tout en œuvre pour que le site reste disponible et sauvegardé tant qu’ils l’hébergent. Les Minis Monstres ne peuvent pas être tenus responsables d’une panne de l’hébergeur (l’entreprise qui garde le site en ligne), d’un registre de noms de domaine ou du service de paiement, ni des contenus fournis par le client${AVEC_OUTILS ? ', ni d’une panne ou d’un changement de règles d’un réseau social ou de Google' : ''}. Avec le forfait ${AUTO}, le client est seul responsable de l’hébergement, des sauvegardes et des mises à jour de son site après la remise de l’export. Un éventuel dédommagement ne peut pas dépasser les sommes versées au titre de l’abonnement${AVEC_OUTILS ? ' (forfait du site ou outils au mois)' : ''} au cours des 12 derniers mois, ou le prix du site en l’absence d’abonnement, sauf si la loi en dispose autrement.

Garantie légale de conformité. Le client consommateur bénéficie de la garantie légale de conformité des contenus et services numériques (articles L224-25-12 et suivants du Code de la consommation). Si le site ne correspond pas à ce qui a été commandé, il obtient sa mise en conformité, sans frais ; à défaut, une réduction du prix ou la résolution du contrat. Cette garantie s’ajoute aux modifications prévues à l’article 12.

## 19. Médiation et litiges

En cas de désaccord, le client écrit d’abord par ${contact} : la plupart des questions se règlent en quelques échanges. Si la réponse ne lui convient pas, le client consommateur peut saisir gratuitement un médiateur de la consommation : ${L.mediator}. Le droit français s’applique.${ARTICLE_OUTILS ? `

## 20. Les outils au mois
${AVEC_OUTILS ? '' : `
**Les outils ne sont pas proposés pour l’instant.** Aucun essai ni abonnement ne peut être pris. Un abonnement déjà en cours s’arrête depuis l’espace client, dans Mon compte, et plus rien n’est prélevé ensuite. Cet article reste valable pour ces abonnements, jusqu’à leur arrêt.
`}
**Objet.** Les Minis Monstres ${AVEC_OUTILS ? 'proposent aussi' : 'ont proposé'} de petits outils en ligne, utilisés depuis l’espace client : préparer des publications pour les réseaux sociaux, demander des avis Google et y répondre, préparer des fiches produits, comparer des devis de fournisseurs. ${AVEC_OUTILS ? 'Ils sont ouverts' : 'Ils étaient ouverts'} à tous, professionnels et particuliers, avec ou sans site chez les Minis Monstres. Ce sont des petits monstres au sens de l’article 15.

**Compte.** Un espace client est nécessaire (article 13). Il se crée gratuitement, sans commander de site.

**Les outils et leur prix.** Chaque outil se prend seul, par abonnement au mois. L’usage est compris dans le prix, sans jeton ni supplément, dans une limite raisonnable par mois, affichée dans chaque outil :

${listeOutils}

**${OO.bande.nom}, ${eur(OO.bande.prix)} € par mois** : tous les outils en vente, avec les mêmes limites, et ceux qui seront mis en vente ensuite, dès leur sortie.${outilsBientot.length ? ` ${nomsBientot} ${outilsBientot.length > 1 ? 'sont annoncés' : 'est annoncé'}, mais pas encore en vente : rien n’est facturé pour ${outilsBientot.length > 1 ? 'eux' : 'lui'}, et aucune date de sortie n’est promise.` : ''}

**Essai gratuit.** Chaque outil s’essaie gratuitement pendant ${OO.essaiJours} jours, sans carte bancaire. Il y a un essai par outil et par compte. À la fin de l’essai, l’outil s’arrête tout seul, sans rien coûter. Pour continuer, le client s’abonne lui-même depuis son espace client : aucun paiement ne démarre sans cette démarche.

**Paiement et facture.** L’abonnement à un outil se paie d’avance, chaque mois, par Stripe (article 6). Si le client a déjà le forfait ${mini.name}, ses outils s’ajoutent à la même facture mensuelle. Sinon, ils ont leur propre facture chaque mois. Chaque facture est envoyée par e-mail et reste dans l’espace client. En cas d’échec de paiement, le client est prévenu par e-mail, et l’outil peut être mis en pause jusqu’au règlement.

**Limite du mois.** Une fois la limite d’un outil atteinte, il reprend le mois suivant. Rien n’est facturé en plus. Le client qui a besoin de davantage écrit aux Minis Monstres.

**Sans engagement.** Chaque outil s’arrête séparément, à tout moment, depuis l’espace client. L’arrêt prend effet à la fin de la période déjà payée : l’outil reste utilisable jusque-là. Les autres outils et le forfait du site continuent.${outilOffert ? ` ${outilOffert.nom}, compris avec le forfait ${mini.name}, s’arrête avec ce forfait, sauf si le client choisit de s’y abonner à part.` : ''}

**Changement de prix.** Si le prix d’un outil change, le client abonné est prévenu par e-mail au moins 30 jours avant. Il peut arrêter l’outil avant que le nouveau prix s’applique.

**Disponibilité et résultats.** Les Minis Monstres font de leur mieux pour que les outils restent disponibles, sans garantir qu’ils fonctionnent sans interruption : maintenance, panne d’un prestataire, panne ou changement de règles d’un réseau social ou de Google. Si un réseau ferme la publication directe, le client peut encore partager avec le bouton Partager de son téléphone. Les outils ne garantissent aucun résultat : ni nombre de vues, d’abonnés, d’avis ou de ventes, ni note sur Google.

**Ce que le client publie.** Les textes, réponses et fiches préparés par un outil sont des propositions (article 15). Le client les relit et peut les modifier. C’est lui qui décide de les publier, avec le bouton « Tout publier » ou en les partageant lui-même : les Minis Monstres ne publient rien à sa place. Le client reste seul responsable de ce qu’il publie, des photos qu’il envoie et des prix qu’il affiche (article 14).

**Comptes reliés.** Pour publier sans quitter son espace, le client relie ses comptes (Facebook, Instagram, LinkedIn, Bluesky, Mastodon) en donnant son autorisation sur le réseau. Il peut les délier à tout moment depuis l’outil, ou retirer son autorisation depuis le réseau. La politique de confidentialité explique ce que deviennent ces autorisations.

**Règles des réseaux et de Google.** Le client respecte les conditions d’utilisation de chaque réseau social et de Google. Pour les avis, il ne donne rien en échange d’un avis (remise, cadeau, participation à un jeu), il ne demande pas d’avis seulement aux clients satisfaits, il n’écrit pas d’avis sur sa propre activité et ne publie pas de faux avis, que la loi interdit aussi.

**Suspension en cas d’abus.** Les Minis Monstres peuvent suspendre un outil en cas d’usage contraire à ces conditions, à la loi ou aux règles d’un réseau : envois en masse non sollicités, contenu illicite, faux avis, usage par un robot ou pour contourner les limites. Le client est prévenu, avec le motif, avant la suspension, sauf urgence, et peut s’expliquer. Si l’abus est grave ou continue, l’abonnement à cet outil peut être résilié.

**Droit de rétractation.** Le client consommateur dispose de 14 jours pour se rétracter à partir du jour où il s’abonne à un outil, avec un simple message ou le modèle de l’article 9. L’essai gratuit, lui, ne coûte rien et s’arrête quand le client veut. En s’abonnant, le client demande expressément que l’outil fonctionne tout de suite, avant la fin de ce délai. S’il se rétracte ensuite, il paie seulement la part du mois déjà écoulée, au prorata, et le reste lui est remboursé.

**Données.** Les photos, textes, avis et devis confiés à un outil servent seulement à préparer le résultat demandé. La politique de confidentialité précise ce qui est gardé, combien de temps, et qui le reçoit.` : ''}`,
  },
  // Le jeu-concours des Rubans, les petits monstres cadeaux (25 novembre 2026). Le code : src/wordpress/aled08-espace/includes/concours.php.
  // Les 5 catégories ci-dessous sont celles de aled08e_concours_cachettes_defaut() : les garder identiques.
  {
    path: '/jeu-concours/',
    name: 'Règlement du jeu-concours',
    title: `Règlement du jeu-concours des Rubans | Les Minis Monstres`,
    description: `Chaque année, un site internet à gagner : trouvez les 10 Rubans cachés sur le site et participez au tirage au sort du 25 novembre. Gratuit, sans achat.`,
    lead: 'Dix petits monstres cadeaux se cachent sur le site. Trouvez-les tous et tentez de gagner un site internet offert, au tirage du 25 novembre.',
    updated: '2026-12-06', // 6 décembre 2026 : le lot est le Site Starter (le Site Ultra, ex-Maxi, en payant la différence). 26 novembre 2026 : une manche par an, tirage le 25 novembre (anniversaire des Minis Monstres), plus de compte à rebours
    body: `## 1. Organisateur

Le jeu est organisé par Les Minis Monstres, ${exploitant}, ${addr}, ${SIRET_PRET ? `SIRET ${L.siret}` : `SIREN ${L.siren}`}.

## 2. Le principe

Le jeu se joue en **une manche par an**, avec **un tirage au sort chaque 25 novembre**, le jour anniversaire des Minis Monstres. Pendant une manche, **dix Rubans**, les petits monstres cadeaux, se cachent sur le site des Minis Monstres, deux dans chacune de ces catégories :

1. la page d’accueil du site ;
2. l’espace client ;
3. les mini-tutos ;
4. la page Tarifs ;
5. les questions fréquentes.

**Pour jouer, il faut être connecté à son espace client** : les Rubans ne se montrent qu’aux joueurs connectés. Quand vous en trouvez un, touchez-le : il est compté. Dans votre espace client, un compteur montre combien vous en avez trouvé, donne un indice d’un ou deux mots pour chacun et rappelle la date du tirage.

Quand vous avez trouvé les dix, vous donnez votre adresse e-mail et votre numéro de portable, et vous acceptez ce règlement : vous participez au tirage au sort de la manche.

Le 25 novembre, le tirage a lieu automatiquement, puis une nouvelle manche commence pour l’année suivante : les Rubans changent de cachette, et il faut les retrouver tous les dix pour participer de nouveau.

## 3. Qui peut participer

Toute personne majeure qui réside en France, qu’elle ait déjà un site chez les Minis Monstres ou non. Ne peuvent pas participer :

- l’organisateur et les membres de sa famille ;
- les personnes qui ont déjà gagné le jeu.

**Une seule participation par personne et par manche** : un seul compte, une seule adresse e-mail et **un seul numéro de portable**. Le même numéro ne peut servir qu’une fois. Une participation faite avec plusieurs comptes, le numéro de quelqu’un d’autre ou de fausses informations n’est pas retenue, et le lot gagné avec elle est annulé.

## 4. Gratuit, sans achat

Participer ne coûte rien et n’oblige à rien acheter. L’espace client se crée gratuitement sur le site, en quelques secondes, sans commander de site.

## 5. Dates

Chaque manche dure un an : le tirage a lieu le 25 novembre à 18 h, heure de Paris. La date du prochain tirage est affichée dans l’espace client et sur la page d’accueil du site. Le jeu peut être suspendu ou arrêté par l’organisateur ; il l’annonce alors sur le site.

## 6. Le lot

Le gagnant de chaque manche qui n’a pas encore de site chez les Minis Monstres reçoit :

- **un ${ESS.name}, offert** (valeur : ${eur(ESS.prixNormal || ESS.price)} €), créé avec ses informations et ses photos, comme pour un client qui l’achète, avec ses ${ESS.pagesGoogle} pages de visibilité Google ;
- **6 mois de forfait ${mini.name}, offerts** (valeur : ${eur(mini.month * 6)} €) : l’hébergement, le nom de domaine, les sauvegardes, la sécurité, les mises à jour et les modifications comprises dans le forfait.

**Le site est à lui : il le garde.** Au bout des 6 mois offerts, il choisit librement : continuer avec le forfait ${mini.name} à ${eur(mini.month)} € par mois, sans engagement, passer au forfait ${creationSeule ? creationSeule.name : 'Autonome'} à 0 € par mois, ou télécharger son site depuis son espace client pour l’héberger ailleurs.

Le gagnant peut aussi choisir le ${BOU.name}, avec la boutique en ligne : il paie alors seulement la différence entre les deux sites, affichée à la commande.

**Le gagnant qui a déjà un site ou une commande chez les Minis Monstres** reçoit **un an de forfait ${mini.name} offert** (12 mois, valeur : ${eur(mini.month * 12)} €). Il est ajouté automatiquement à son compte, sans démarche : si son abonnement est en cours, ses factures sont suspendues pendant 12 mois ; sinon, les 12 mois l’attendent pour le démarrage de son forfait. Ils s’affichent dans son espace client, avec ses autres mois offerts.

Aucun lot ne peut être échangé contre de l’argent, ni cédé à une autre personne.

## 7. Le tirage au sort et le gagnant

Chaque 25 novembre, un tirage au sort désigne un gagnant parmi les participations valables. Il est fait par ordinateur, entièrement au hasard.

**Le gagnant est prévenu par e-mail**, à l’adresse qu’il a donnée. S’il est déjà client, son année offerte est ajoutée le jour même. Sinon, cet e-mail contient un **code personnel, valable 30 jours**, utilisable seulement depuis son compte. Le gagnant commande son site sur la page « Créer mon site » en tapant ce code : il fait les mêmes démarches qu’un client (nom de domaine, coordonnées, puis le questionnaire de création), sans rien payer pour le ${ESS.name}, et son forfait ${mini.name} est offert pendant 6 mois. Sans commande dans les 30 jours, le lot est perdu.

Le nom de l’activité du gagnant, sa ville et l’adresse de son site, une fois en ligne, quel que soit son lot, sont présentés sur la page d’accueil des Minis Monstres, dans « Les derniers gagnants ». Le gagnant peut demander à tout moment qu’ils soient retirés, depuis la [page contact](/contact/).

## 8. Vos données

Pour le jeu, nous gardons les Rubans que vous trouvez, votre adresse e-mail, votre numéro de portable et, pour repérer la triche, une empreinte de votre appareil et de votre adresse internet. Le numéro sert seulement à vérifier qu’une personne ne participe qu’une fois : nous ne vous appelons pas. L’adresse e-mail sert à prévenir le gagnant. Ces données ne sont ni vendues, ni prêtées, ni utilisées pour vous envoyer de la publicité. Elles sont effacées **3 mois après le tirage** de la manche, sauf le nom et l’adresse e-mail des gagnants, gardés pour la remise du lot et pour qu’une même personne ne gagne pas deux fois.

Vous pouvez à tout moment demander à voir, corriger ou effacer vos données, ou retirer votre participation, depuis la [page contact](/contact/). La [politique de confidentialité](/politique-de-confidentialite/) détaille vos droits.

## 9. Le règlement

Ce règlement est consultable gratuitement sur cette page. Participer au jeu, c’est l’accepter. Le jeu est soumis au droit français. Pour toute question, écrivez-nous depuis la [page contact](/contact/).`,
  },
];
