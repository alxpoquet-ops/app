# REGLES_DOE – Référentiel de l'agent DOE Électricité

## 1. Décodage de « Nº article fourniss. »
Format : PRÉFIXE distributeur (3 lettres) + RÉFÉRENCE fabricant.
| Préfixe | Marque |
|---|---|
| LEG | Legrand (souvent suffixe L : 069544L) |
| HAG | Hager |
| IBO | Iboco (groupe Hager, Bocchiotti) |
| ATL | Atlantic |
| SPT | Spit |
| BEG | B.E.G. / Luxomat |
| NXF | Niedax |
| MAV | Mavil (Gewiss) |
| NUG | Cooper Sécurité / Eaton (Nugelec) |
| CAZ | CAE / Adaltra |
| GGM | Gigamedia (la référence garde « GGM » : GGMELMON47U) |
| CLA | Clareo |
| GR8 | Gripple |
| CGR | câble générique (vérifier la section et le type) |
| LLNAIP | Aiphone : le nombre est le code Aiphone France (100132 = TD12HB), retrouver la référence sur aiphone.fr |
| ZZZ | hors catalogue : pas de référence, seule la désignation compte (tronquée à 40 caractères) |
Luxiona : « 05NA » + référence Nordic Aluminium / Global Trac Pro (05NAXTS4300-2 = XTS4300-2).
Préfixe inconnu : demander à l'utilisateur, ne jamais deviner.

## 2. Sources fiables, par ordre de préférence
1. Le site du fabricant (page produit, onglet Documents ou Téléchargements).
2. Les distributeurs : Sonepar, Rexel, Yesss, CGED.
3. Le catalogue PDF du fabricant : extraire les pages qui citent la référence.
Lien rendu à l'utilisateur : toujours la page produit, testée.

## 3. Documents à fournir par article validé
- La fiche technique, qui cite la référence. Obligatoire.
- Le certificat de conformité, nommé « CE » :
  - priorité à la déclaration UE de conformité ;
  - sinon un certificat NF, CB ou LCIE, ou une DoP pour les câbles (RPC) ;
  - une déclaration générale « tous produits » n'est acceptée qu'en dernier recours, et doit être signalée.
- La notice d'installation, si elle existe.
- Un document commun à plusieurs versions est accepté seulement s'il les cite toutes.

## 4. Nommage des fichiers
Principe : reprendre EXACTEMENT le style des noms existants du dossier.
- Fichier existant validé : nom inchangé, seulement « OK » + un espace devant.
  « COMB.INTERPHONE TD12HB.pdf » devient « OK COMB.INTERPHONE TD12HB.pdf ».
- Nouveau fichier : « OK » + [MARQUE - ] + [CE - ] + DÉSIGNATION COURTE + RÉFÉRENCE(S) + [ NOTICE] + « .pdf ».
  - Désignation courte en MAJUSCULES, sans accents : type, puis caractéristique (dimension, puissance, couleur).
  - La RÉFÉRENCE est TOUJOURS EN FIN de nom (avant « NOTICE »), écrite exactement comme chez le fabricant (points, tirets, suffixes), SANS préfixe distributeur.
  - Plusieurs références couvertes : toutes en fin de nom, séparées par un espace, dans l'ordre de la commande.
  - « MARQUE - » seulement si les fichiers du même lot l'utilisent déjà (exemple : CHLORIDE -, LEDVANCE -).
  - Un certificat prend « CE - » après « OK ». Une notice prend « NOTICE » après la référence.
- Exemples :
  - OK POUSSOIR NO-NF LUMINEUX PLEXO 069544L.pdf
  - OK RAIL 3 ALLUMAGES 3M NOIR XTS4300-2.pdf
  - OK CONVECTEUR F617 500W 1000W 2000W 561728 561731 561734.pdf
  - OK CHLORIDE - LUNA 1000+ IP ST+ 8221000.pdf
  - OK CE - MOULURE OPTIMA TM B08802 B08818 B08834.pdf
  - OK PROJECTEUR DE SON 20W - 165TRC NOTICE.pdf
- Interdits : / \ : * ? " < > |, les doubles espaces, l'extension en majuscules.
- Un seul PDF par document : fusionner les pièces d'un même certificat (par exemple CB + NF).

## 5. Arborescence standard (si aucun dossier n'est fourni)
<NOM DU DOSSIER>/
  1.2 - Fiches Techniques/
    1.2.1 - Appareillage et divers
    1.2.2 - Eclairage sécurité
    1.2.3 - Eclairage
    1.2.4 - VDI
    1.2.5 - Câblage
    1.2.6 - Incendie
    1.2.8 - Interphonie
    1.2.9 - Sonorisation
    1.2.10 - Alarme Technique
    1.2.12 - Chauffage
    1.2.13 - Antenne 5G
    1.2.14 - Onduleur
Ne créer que les lots utilisés. Si un article n'entre dans aucun lot, demander lequel créer, sans renuméroter.

Lot par défaut selon le type d'article :
- 1.2.1 Appareillage et divers : prises, interrupteurs, boîtes, moulures, conduits, fixations, chemins de câbles, suspensions, détecteurs.
- 1.2.2 Eclairage sécurité : BAES, BAEH, LSC.
- 1.2.3 Eclairage : luminaires, rails, accessoires d'éclairage.
- 1.2.4 VDI : baies, panneaux, RJ45, alimentations 19".
- 1.2.5 Câblage : câbles et conducteurs.
- 1.2.6 Incendie : alarmes type 2b, 3 ou 4, BAAS, DM.
- 1.2.8 Interphonie.
- 1.2.9 Sonorisation.
- 1.2.10 Alarme Technique.
- 1.2.12 Chauffage.

## 6. Interdits dans le livrable
- Les PDF « à confirmer », « à trouver », provisoires ou vides.
- Les scripts (.bat, .ps1).
- Thumbs.db et les fichiers temporaires.
- Les doublons contradictoires pour un même article.
