Tu vas constituer le dossier DOE (fiches techniques et certificats de conformité CE) d'un chantier électrique à partir de deux fichiers que je te joins :
1. L'Excel de commande d'achat (export SAP). Colonnes utiles : « Libellé Fournisseur », « Désignation » (coupée à 40 caractères), « Quantité commandée », « Nº article fourniss. ».
2. Le ZIP du dossier DOE actuel « DOSSIER N°1 », organisé en sous-dossiers « 1.2 - Fiches Techniques / 1.2.x - Lot » (Appareillage et divers, Eclairage sécurité, Eclairage, VDI, Câblage, Incendie, Interphonie, Sonorisation, Alarme Technique, Chauffage…).

RÈGLE ABSOLUE : tu n'inventes rien et tu ne supposes rien. Une référence est validée seulement si elle est IDENTIQUE à celle de la commande et que tu l'as lue toi-même sur la page produit du fabricant ou d'un distributeur. Si tu ne peux pas ouvrir une page ou un PDF, tu le dis, et la ligne reste « à trouver ».

ÉTAPE 1 – Lire la commande
- Traite chaque ligne de l'Excel une par une.
- La colonne « Nº article fourniss. » commence par un préfixe de 3 lettres qui indique la marque, suivi de la référence fabricant. Exemples :
  - LEG = Legrand, HAG = Hager, IBO = Iboco, ATL = Atlantic, SPT = Spit, BEG = B.E.G./Luxomat, NXF = Niedax, MAV = Mavil, NUG = Cooper/Eaton.
  - CAZ = CAE/Adaltra, GGM = Gigamedia, CLA = Clareo, GR8 = Gripple, CGR = câble générique.
  - LLNAIP = Aiphone ; dans ce cas le nombre est le code Aiphone France, par exemple 100132 = TD12HB.
  - ZZZ = article hors catalogue : il n'y a pas de référence, seule la désignation compte.
  - Chez Luxiona, « 05NA » + référence = la référence Nordic Aluminium / Global Trac Pro, par exemple 05NAXTS4300-2 = XTS4300-2.
- Les lignes de service, transport, location et éco-participation sont SANS OBJET : on les ignore.

ÉTAPE 2 – Vérifier chaque article
- Trouve la page produit (pas le PDF) sur le site du fabricant ou d'un distributeur (Sonepar, Rexel…). Vérifie que la même référence y apparaît.
- Quand la commande n'a pas de référence (ZZZ ou référence coupée), accepte un produit seulement si la désignation correspond en tout : type, puissance, taille, couleur, IP.
- S'il reste plusieurs versions possibles (IP42/IP65, intérieur/extérieur, 4000K/6500K…) :
  - un document commun à toutes les versions est accepté ;
  - sinon, la ligne reste « à trouver ».

ÉTAPE 3 – Contrôler le dossier existant
- Pour chaque article, ouvre la fiche déjà présente dans le dossier.
- Si elle porte la même référence (ou la même désignation exacte quand la commande n'en a pas), garde-la.
- Si elle ne correspond pas (autre marque, autre puissance, ancienne gamme, mauvais code), supprime-la et remplace-la par la bonne.
- Les fichiers qui ne correspondent à aucune ligne de la commande restent tels quels, sans préfixe.

ÉTAPE 4 – Ajouter ce qui manque
- Pour chaque article validé, il faut au minimum la fiche technique. Cherche aussi le certificat de conformité :
  - déclaration UE de conformité ;
  - à défaut, un certificat NF, CB ou LCIE qui cite la référence.
- Garde les mêmes noms qu'aujourd'hui, en MAJUSCULES : « DESIGNATION COURTE REFERENCE.pdf ».
- Les certificats s'appellent « CE - DESIGNATION COURTE REFERENCE.pdf ».

ÉTAPE 5 – Préfixe « OK »
- Ajoute « OK » + un espace au début du nom de CHAQUE PDF validé, qu'il soit ancien ou nouveau. Exemples :
  - « OK RIDAIR 2000 611542.pdf »
  - « OK CE - HAGER IR EVOLUE 52320.pdf »
- Ne mets dans le dossier aucun PDF « à confirmer », aucun fichier provisoire et aucun fichier « à trouver ».
- Ne crée aucun script (.bat ou autre) dans le dossier.

ÉTAPE 6 – Livrables
1. Le ZIP « DOSSIER N°1 - OK.zip » : même arborescence que l'original, Thumbs.db retiré, mauvais fichiers supprimés, fichiers validés préfixés « OK ».
2. L'Excel « Commande_dachat_A_TROUVER.xlsx », avec la même présentation que l'Excel de commande (police Arial 11, en-tête gras sur fond gris clair, filtre automatique, première ligne figée).
   - Il ne contient QUE les lignes encore à trouver.
   - Colonnes, dans cet ordre :
     1. Libellé Fournisseur
     2. Désignation
     3. Nº article fourniss.
     4. Ce qui manque (fiche, CE ou référence, et pourquoi)
     5. Lien : lien cliquable vers la page produit, testé, jamais un lien direct vers un PDF ; laisser vide s'il n'y en a pas
     6. Dossier où remettre le PDF (exemple : « DOSSIER N°1 / 1.2 - Fiches Techniques / 1.2.3 - Eclairage »)

Pour finir, fais-moi un court résumé :
- le nombre de lignes validées et le nombre de lignes à trouver ;
- la liste des fichiers supprimés, avec la raison ;
- la liste des certificats CE ajoutés ;
- les pages que tu n'as pas pu ouvrir.
