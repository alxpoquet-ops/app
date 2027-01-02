# 🔥 Mon Poêle — application pour poêle à granulés Free Point (Easy Connect Plus)

Une application simple, avec de **gros boutons**, pour piloter votre poêle Free Point
depuis le téléphone, et faire ce que l'application Easy Connect Plus ne sait pas faire :

| | Easy Connect Plus | Mon Poêle |
|---|:---:|:---:|
| Allumer / éteindre | ✅ | ✅ gros bouton |
| Changer la température | ✅ | ✅ boutons − / + |
| Puissance 1 à 5 | ✅ | ✅ |
| **Programmation « de telle heure à telle heure, telle température »** | ❌ | ✅ |
| **Thermomètre externe (Bluetooth ou wifi)** | ❌ | ✅ |
| Courbe des températures sur 24 h | ❌ | ✅ |
| S'installe comme une appli sur le téléphone | ✅ | ✅ |

<p>
<img src="docs/accueil.png" width="230"> <img src="docs/maison.png" width="230"> <img src="docs/programme.png" width="230"> <img src="docs/thermometre.png" width="230">
</p>

L'application utilise **le même cloud que l'appli officielle** (Micronova), avec votre e-mail
et votre mot de passe Easy Connect Plus. Rien à brancher sur le poêle.

---

## 📱 Application Android (le plus simple)

Il y a **deux applis** :

| | [**Poêle Maison**](telechargement/1-Poele-Maison.apk) | [**Mon Poêle**](telechargement/2-Mon-Poele.apk) |
|---|---|---|
| Rôle | pilote le poêle : programme, thermomètre, économies | télécommande : température, marche/arrêt, infos, alarmes |
| Où | **un seul** téléphone, qui reste branché à la maison | autant de téléphones que vous voulez |
| Compte Easy Connect Plus | oui | non : elle se relie avec un code à 6 chiffres |

*Poêle Maison* suffit seule si vous n'avez qu'un téléphone (le thermomètre Bluetooth n'est alors
suivi que lorsque vous êtes chez vous).

**Installer** : ouvrez le fichier téléchargé et acceptez l'installation depuis cette source. Si Play
Protect affiche « appli inconnue » : « Plus de détails → Installer quand même ».

1. **Téléphone de la maison** : ouvrez *Poêle Maison*, entrez le compte **Easy Connect Plus**, ou touchez
   **« Tout reprendre d'un autre téléphone »** s'il pilotait déjà le poêle ailleurs (compte, programme et
   apprentissage sont transférés, chiffrés). Autorisez les notifications, le Bluetooth et
   « Rester actif en arrière-plan ». Laissez-le branché, en Wi-Fi, à moins de 10 m du thermomètre et loin
   de la chaleur du poêle.
2. **Vos téléphones** : dans *Poêle Maison* → Réglages → **Relier un téléphone**, un code s'affiche ;
   tapez-le dans *Mon Poêle* (même Wi-Fi). S'il ne trouve pas le téléphone de la maison, tapez aussi
   l'adresse affichée sous le code.
3. **Hors de chez vous** (facultatif) : installez [Tailscale](https://tailscale.com) (gratuit) sur tous ces
   téléphones avec le même compte, puis ouvrez *Mon Poêle* une fois à la maison.

Bon à savoir :
- **Un seul pilote.** *Poêle Maison* ne doit tourner que sur un téléphone ; pour en changer : Réglages →
  **Déménager sur un autre téléphone**. L'ancien s'arrête avant que le nouveau démarre.
- Les échanges entre téléphones sont chiffrés (AES-GCM). Une télécommande ne peut changer ni le
  programme, ni le compte, ni les réglages.
- Si le téléphone de la maison s'éteint, plus rien ne pilote le poêle : il garde son dernier réglage.
- Android 8 ou plus récent ; Android 12+ conseillé pour le Bluetooth.

---

## Comment ça marche ?

Pour que la programmation et le thermomètre fonctionnent **même quand le téléphone est éteint**,
l'application tourne sur un petit ordinateur **toujours allumé à la maison** :
un **Raspberry Pi** (idéal, ~50 €, et il a le Bluetooth), un NAS (Synology…) ou un vieux PC.

```
 Téléphone  ──wifi──▶  Raspberry Pi (Mon Poêle)  ──internet──▶  cloud Micronova  ──▶  🔥 Poêle
                            ▲
           Thermomètre Bluetooth (ou wifi)
```

Vous ouvrez ensuite l'application sur le téléphone à l'adresse `http://ADRESSE-DU-PI:8000`
et vous l'**ajoutez à l'écran d'accueil** : elle s'ouvre alors comme une vraie appli.

---

## Autre possibilité : Raspberry Pi ou PC Linux, avec Docker

1. Installez Docker (une seule fois) :
   ```sh
   curl -fsSL https://get.docker.com | sh
   ```
2. Récupérez l'application et créez le fichier de réglages :
   ```sh
   git clone <adresse-de-ce-dépôt> mon-poele
   cd mon-poele
   cp .env.example .env
   nano .env        # mettez votre e-mail et mot de passe Easy Connect Plus
   ```
3. Démarrez :
   ```sh
   docker compose up -d --build
   ```
4. Sur le téléphone (même wifi), ouvrez `http://ADRESSE-DU-PI:8000`
   (l'adresse s'obtient avec `hostname -I` sur le Pi).
5. **Ajoutez à l'écran d'accueil** :
   - Android (Chrome) : menu ⋮ → « Ajouter à l'écran d'accueil » / « Installer l'application ».
   - iPhone (Safari) : bouton Partager → « Sur l'écran d'accueil ».

L'application redémarre toute seule après une coupure de courant.

### Sans Docker (Windows, macOS, Linux)

Il faut Python 3.10 ou plus récent :
```sh
cp .env.example .env      # puis remplissez-le
./run.sh                  # Windows : voir ci-dessous
```
Sous Windows :
```bat
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
set STOVE_EMAIL=mon@email.fr
set STOVE_PASSWORD=monmotdepasse
.venv\Scripts\uvicorn poele.main:create_app --factory --host 0.0.0.0 --port 8000
```

### Essayer d'abord en démo

Sans e-mail dans `.env`, l'application démarre en **mode démo** avec un poêle simulé :
pratique pour découvrir l'interface sans risque.

---

## 📅 La programmation

Onglet **Programme** :

1. Activez **« Programmation automatique »**.
2. Pour chaque créneau : touchez les **jours**, choisissez **De** / **À**, réglez la
   **température** avec − / +. Ex. : *Lun → Ven, de 06:30 à 08:30, 20 °C*.
   Un créneau peut passer minuit (ex. de 22:00 à 02:00).
3. Choisissez ce qui se passe **en dehors des créneaux** : poêle **éteint**,
   ou **température réduite** (ex. 17 °C la nuit).
4. Appuyez sur **Enregistrer**. Le dessin « Ma semaine » montre tout d'un coup d'œil.

Si vous changez la température ou appuyez sur Allumer / Éteindre pendant que le programme
tourne, votre choix est gardé **jusqu'au prochain créneau**, puis le programme reprend
(ou appuyez sur « ↺ Reprendre le programme »).

---

## 📡 Poêle déconnecté du Wi-Fi ?

L'appli le détecte toute seule : un bandeau rouge **« Poêle déconnecté du Wi-Fi »** apparaît, avec l'heure
du dernier contact, et les boutons de commande sont bloqués tant que le poêle ne répond pas.
Le bouton **« Reconnecter le poêle »** (aussi dans Réglages → Wi-Fi du poêle) ouvre un assistant pas à pas,
qui suit la notice officielle du kit Wi-Fi Freepoint / Easy Connect Plus :

1. vérifier le poêle sous tension, le sélecteur du module sur **WIFI** et une box qui émet en **2,4 GHz** ;
2. dans **Easy Connect Plus** : ⋮ à côté du poêle → « Configurer le Wi-Fi » → « Configurer via Wi-Fi » ;
3. connecter le téléphone au réseau **NAVEL_xxxxxx** (le module du poêle) ;
4. « Se connecter et continuer » → « Continuer sans Internet » ;
5. choisir sa box et taper son mot de passe ;
6. remettre le téléphone sur la box ;
7. « X » en haut à droite → « Configuration terminée » ;
8. « Vérifier la connexion » dans Mon Poêle.

Sur Android, l'assistant ouvre directement Easy Connect Plus (ou le Play Store si elle n'est pas installée)
et les réglages Wi-Fi du téléphone. Seule l'appli officielle sait configurer le module Wi-Fi : Mon Poêle
reprend la main dès que le poêle est reconnecté. Le mot de passe de votre box n'est jamais demandé par Mon Poêle.

## 💶 Économies automatiques (rien à régler)

Vous indiquez seulement **de telle heure à telle heure, tant de degrés**. L'appli fait le reste
pour brûler le moins de granulés possible :

| Automatisme | Ce qu'il fait |
|---|---|
| ⚡ **Puissance automatique** | Régulation douce (PI) : la puissance qui compense juste les pertes, corrigée selon l'écart (voir « Au degré près »). À petite puissance les fumées sortent moins chaudes : moins de chaleur perdue dans le conduit. Au plus un changement toutes les 20 minutes. |
| ⏰ **Préchauffage** | Le poêle s'allume **1 h 30 avant le début** d'un créneau (durée réglable), sauf si la pièce est déjà à température. |
| 🕚 **Arrêt à l'heure pile** | Jusqu'à la dernière minute du créneau, la pièce est tenue à la bonne température. À l'heure de fin, le poêle s'éteint tout de suite ; il souffle ensuite les braises pendant son extinction. |
| 💤 **Pas de rallumage inutile** | Si deux créneaux sont séparés de moins d'une heure, le poêle reste au ralenti (2 °C de moins) au lieu de s'éteindre et se rallumer. Un allumage consomme (résistance d'environ 300 W, granulés brûlés à faible rendement) et use la bougie. |
| 🧹 **Surveillance de l'encrassement** | La température des fumées est mémorisée à chaque puissance. Si elle monte de 15 °C par rapport à la référence, l'appli conseille un nettoyage. Après nettoyage, appuyez sur « J'ai nettoyé le poêle ». |

### 🧠 Le modèle de votre maison (l'« IA » de l'appli)

L'appli apprend toute seule comment votre maison se comporte, sans Internet ni abonnement :

- **les pertes** : à quelle vitesse la maison refroidit poêle éteint, selon l'écart avec dehors ;
- **le gain de chaque puissance** : combien de °C par heure chaque puissance apporte réellement, mesuré
  pendant la chauffe stable, en tenant compte des pertes du moment.

Elle s'en sert pour :

- choisir **la puissance la plus basse** qui couvre les pertes et rattrape l'écart en une heure environ ;
- tenir compte de la **météo prévue** (prévisions horaires Open-Meteo, si une ville est indiquée) ;
- afficher **l'heure où la pièce sera chaude** (« 21 °C prévus vers 19:14 ») ;
- repérer l'**intersaison**, quand même la puissance 1 apporte plus que les pertes.

Tant que rien n'est mesuré, elle part d'estimations prudentes, puis le modèle s'affine à chaque
chauffe. Ce qu'elle a appris et la précision du modèle sont visibles dans Économies → Avancé.

L'onglet **Économies** montre les granulés brûlés (kg et €) aujourd'hui, sur 7 jours et sur 30 jours,
le nombre d'allumages, le rendement estimé et des conseils. Il ne demande aucun réglage. Dans
« Avancé » (facultatif), vous pouvez indiquer le prix du sac, la consommation de votre poêle (voir sa notice)
et votre ville pour connaître la température extérieure (service météo gratuit Open-Meteo).

Les kilos sont **estimés** à partir de la puissance réelle du poêle et du temps passé à chaque puissance.
Le rendement est **indicatif** : il est calculé à partir de la température des fumées, sans mesure d'oxygène.

## ⏰ À la bonne température, pile à l'heure

Vous dites « de 7 h à 9 h, 20 °C » : le poêle s'allume **1 h 30 avant**, à 5 h 30, pour que la pièce
soit chaude à 7 h. Si la pièce est déjà à 20 °C, il ne s'allume pas. Le programme affiche « Allumage
prévu vers 5:30 pour 20 °C à 7:00 ». À 7 h, le journal note la température atteinte. Si c'est trop
juste ou trop tôt pour votre maison, changez la durée dans Économies → Avancé
(« Préchauffage : allumer avant le début »).

À l'heure de fin (9 h), le poêle s'éteint pile à l'heure. Et il ne s'allume pas si le chauffage
doit s'arrêter dans moins de 30 min : l'allumage seul prend 15 à 20 min, ce serait des granulés
brûlés pour rien.

## 📈 La courbe

Sur l'écran Poêle, choisissez **1 h, 6 h, 24 h ou 7 jours**. La courbe montre la sonde du poêle, le
thermomètre, l'objectif, la température dehors, et en bas la puissance réelle du poêle. Les
périodes de marche sont teintées. Touchez la courbe pour lire les valeurs à une heure précise.
L'appli garde un point par minute sur les 6 dernières heures et un toutes les 5 min sur 7 jours.

Avant d'éteindre le poêle à la main (ou de supprimer un créneau, réarmer une alarme…),
l'appli demande confirmation.

## 🔁 Ordres vérifiés

- Un ordre qui n'arrive pas au poêle (réseau, cloud) est **renvoyé jusqu'à 3 fois**.
- Après un allumage, si le poêle n'a **même pas commencé** son cycle 4 minutes plus tard, l'ordre
  s'est perdu : l'appli le renvoie, 3 essais au plus. Si le poêle a commencé mais que le feu n'a pas
  pris, elle **ne relance pas toute seule** : des granulés non brûlés sont restés dans le brasier, et
  en remettre par-dessus peut provoquer un départ de feu brutal. Elle vous prévient. Vous pouvez
  rallumer à distance après avoir confirmé que le brasier est vide.
- Après une extinction, l'appli vérifie que le poêle a bien fait son **nettoyage final** (soufflage
  qui réduit les braises en cendres) et renvoie l'ordre d'arrêt s'il ne l'a pas pris. La carte
  « Cendres » affiche « ✅ Nettoyage final effectué ».
- **Soufflage renforcé** : si votre poêle permet de régler l'air de combustion à distance, l'appli
  ajoute un cran d'air pendant la fin de chauffe, puis remet le réglage d'origine. Le réglage
  d'air est aussi dans Économies → Avancé, limité aux bornes du fabricant.

## 🚨 Alarmes à distance

Quand le poêle se met en alarme, le téléphone **sonne** (notification « Alarme du poêle »). Sur l'accueil,
une carte rouge explique l'alarme en clair : allumage raté, flamme éteinte, coupure de courant,
porte ouverte, surchauffe, défaut de tirage, panne d'un composant…

- **Réarmer et rallumer** : l'appli acquitte l'alarme à distance, puis rallume le poêle dès qu'il est
  prêt. Elle utilise le réarmement du poêle s'il en a un, sinon l'ordre d'arrêt, comme l'appui long sur
  le bouton. Elle vous demande d'abord de confirmer : granulés dans le réservoir, brasier vide, porte
  et cendrier fermés. Si le feu ne reprend pas, elle vous prévient.
- **Sécurité** : les alarmes de **surchauffe**, de **tirage** ou de **panne** ne se réarment pas à distance.
  Il faut aller voir le poêle. Et au-delà de **deux réarmements à distance en 12 h**, l'appli refuse :
  quelque chose cloche, il faut vérifier sur place. Rallumer sur un brasier plein de granulés non
  brûlés peut provoquer un départ de feu brutal.
- L'historique des alarmes est dans Réglages.

## 🔥 Allumage, intersaison, fin de chauffe

**Le poêle ne veut pas s'allumer ?** Le poêle n'accepte l'ordre d'allumage que s'il est **complètement
arrêté**. Pendant le nettoyage final qui suit une extinction (souvent 10 à 20 min), en veille ECO ou en
alarme, il ignore l'ordre sans rien dire. L'appli explique maintenant pourquoi (encadré jaune). Si le
poêle termine son extinction, elle **retient la demande et l'allume toute seule** dès qu'il est prêt.
Si l'allumage ne prend pas dans les 4 minutes, elle vous le signale. En cas d'alarme, corrigez la cause
(granulés, brasier encrassé, porte ou cendrier ouvert), puis réarmez-la sur le poêle, ou avec le bouton
« Réarmer » quand le poêle le permet à distance.
Vérifiez aussi que l'appli n'est pas en **mode démo** (bandeau bleu) : dans ce cas, elle pilote un poêle simulé.

**🚪 Absence.** Sous le bouton marche/arrêt : un appui baisse la température de 2 °C, un second remet la
température habituelle. Le programme continue (mêmes heures, 2 °C de moins) et ses réglages ne changent pas.
L'absence dure jusqu'à ce qu'on rappuie ; choisir une température avec − ou + l'arrête aussi.

**⏸️ Pause quand il fait trop chaud.** Même la puissance 1 peut chauffer trop. Dès que la pièce dépasse
l'objectif de 0,5 °C au thermomètre, l'appli passe à la puissance mini. Si elle y reste **30 minutes**, le poêle
s'éteint, puis se rallume tout seul quand la pièce revient à l'objectif (l'allumage dure environ 15 minutes, elle perd
encore un peu entre-temps). Il chauffe au moins 45 min et reste éteint au moins 30 min, pour ménager la bougie.
Sans thermomètre, il faut 1 °C de trop à puissance mini, car la sonde du poêle est dans l'air chaud. Les deux
valeurs se règlent dans Économies → Avancé.

**Dosage des granulés.** Le minimum de vis sans fin (souvent environ 30 %) est fixé par la carte du
poêle pour que la flamme ne s'éteigne pas. Aucune appli ne peut descendre en dessous, et c'est voulu :
c'est une sécurité. Si votre poêle publie un réglage de dosage (« recette », « correction granulés »),
il apparaît dans Économies → Avancé, et on ne peut le régler qu'entre les limites du fabricant. Sinon,
réglez-le dans le menu du poêle d'un cran à la fois, ou demandez à votre installateur.

**🌬️ Fin de chauffe propre (activée par défaut).** Quand vous éteignez avec le bouton « Éteindre », l'appli passe d'abord le poêle à la
puissance mini pendant 15 min pour finir de brûler ce qui reste. Ensuite elle l'éteint : le poêle coupe
la vis et souffle fort pendant son nettoyage final, ce qui réduit le brasier en cendres. Une carte vous
dit quand le poêle a refroidi. Elle attend au moins 45 min et des fumées sous 45 °C. Le bouton
« Éteindre tout de suite » saute la fin de chauffe. À la fin d'un créneau du programme, il n'y a pas de
fin de chauffe : le poêle s'arrête à l'heure pile.
⚠️ Des cendres sans flamme peuvent rester brûlantes des heures : videz-les dans un seau métallique
avec couvercle, posé dehors, loin de tout ce qui brûle. Jamais d'aspirateur ménager sur des cendres tièdes.

## 🌪️ Combustion : décrassage, air et granulés

**Décrassage automatique.** Des heures à la puissance mini, c'est une flamme faible qui encrasse : vitre
noire, imbrûlés, brasier qui se bouche. Après **2 h cumulées au minimum**, l'appli fait chauffer le poêle
fort pendant **15 min** (puissance 4 sur 5), avec un cran d'air en plus, pour tout brûler. Puis elle remet
le réglage économique. Le bouton **« Décrasser maintenant »** (onglet Économies) le lance à la demande.
Garde-fous : au plus 2 décrassages automatiques par jour, jamais si la pièce a déjà 1,5 °C de trop,
jamais pendant une fin de chauffe ou si vous avez choisi la puissance à la main. La consigne du poêle
est montée le temps du décrassage, sinon il redescendrait seul au minimum, puis elle est remise.
Durée et fréquence se règlent dans Économies → Avancé.

**Air (extracteur) et granulés.** Si votre poêle publie ces réglages, l'appli les ajuste selon la situation,
toujours dans les limites du fabricant :

| Situation | Air | Granulés |
|---|---|---|
| Chauffe normale | votre réglage | votre réglage |
| Au minimum depuis 30 min | +1 cran | votre réglage |
| Intersaison (trop chaud même au minimum) | +1 cran | −1 cran |
| Décrassage | +2 crans | votre réglage |

Si le feu s'éteint dans les 3 h qui suivent une baisse des granulés, l'appli les remet et ne les baisse
plus pendant 7 jours. Un réglage changé sur l'écran du poêle devient la nouvelle référence. Les
changements sont limités (8 par jour, mémoire du poêle préservée).

**« Comment est la flamme ? »** Trois boutons dans Économies : 🖤 *Vitre noire, imbrûlés* (plus d'air,
moins de granulés), ✅ *Belle flamme* (on garde), 💧 *Flamme faible* (plus de granulés, moins d'air).
Si le poêle ne permet pas ces réglages à distance, l'appli dit quoi régler sur son écran.

## 🎯 Au degré près

- **Régulation PI, sans à-coups** : un poêle à fond qui atteint sa consigne retombe au minimum, la pièce
  redescend, il repart à fond… d'où des dents de scie de plusieurs degrés. L'appli règle plutôt la
  puissance qui **compense juste les pertes** de la maison (d'après la météo et les gains appris), plus
  une correction **proportionnelle à l'écart** (1,2 cran par °C) et une correction de **l'écart qui dure**
  (intégrale, bornée). Elle monte d'un cran à la fois (sauf pièce vraiment froide), au plus un changement
  toutes les 20 min, et ne touche à rien si l'écart est faible. La température est lissée sur 40 min (un cycle complet du thermostat du poêle),
  car la sonde du poêle bouge vite.
- **Sonde du poêle recalée** : l'appli apprend l'écart entre la sonde du poêle et votre thermomètre. Si le
  thermomètre se tait (pile, téléphone hors de portée), elle continue avec la sonde corrigée.
- **Précision mesurée** : la carte « Au degré près » affiche l'écart moyen réel à l'objectif sur 24 h
  (hors montées en température).
- **Limites honnêtes** : la sonde du poêle lit au demi-degré, il n'y a que 5 puissances, le cloud est lu
  une fois par minute, et quand il fait doux même la puissance 1 chauffe trop (le poêle s'arrête alors
  et repart). Avec un thermomètre externe, on tient en général ±0,3 à ±0,5 °C.

**Réglages du poêle modifiables à distance** (onglet Réglages) : la liste de tout ce que votre poêle laisse
modifier, avec ce que l'appli en fait (« Auto ») et ce qui reste à votre goût (ventilation…). Le bouton
« Copier la liste » prépare un diagnostic à envoyer pour adapter l'appli à votre modèle.

## 🌡️ Le thermomètre externe

La sonde du poêle est juste à côté du feu : elle chauffe vite, et le poêle se met au ralenti
alors que le reste de la pièce est encore froid. Avec un thermomètre posé **au bon endroit**
(salon, loin du poêle), l'application pilote le poêle d'après la **vraie** température.

Onglet **Réglages** → « Utiliser mon thermomètre », puis choisissez comment le relier.
L'encadré en haut dit toujours si la mesure arrive et, sinon, **pourquoi**.

### 🏠 Par une passerelle Shelly (conseillé)

Le thermomètre (Shelly BLU H&T, avec ou sans écran) parle en Bluetooth à une petite passerelle
branchée à la maison ; l'appli lit la mesure sur votre compte Shelly. Le téléphone peut donc
être n'importe où.

1. **Une passerelle** près du thermomètre : *Shelly BLU Gateway Gen3* (≈ 15-18 €, prise USB), ou
   un appareil Shelly Plus, Pro, Gen3 ou Gen4 branché en permanence (une prise connectée par exemple).
2. **Dans l'appli Shelly**, ajoutez la passerelle, puis le thermomètre. Modèle à écran : 1 appui sur
   son bouton (« SEt »), puis 4 appuis rapides (« BLe »).
3. **Dans l'appli Shelly** : réglages de l'utilisateur → « Clé d'autorisation cloud »
   (*Authorization cloud key*). Recopiez l'adresse du serveur et la clé dans Mon Poêle → **Connecter**.

La clé donne accès à vos appareils Shelly : elle reste dans l'appli, n'est envoyée qu'à
`*.shelly.cloud`, n'est jamais réaffichée, ni copiée dans l'analyse, ni sauvegardée chez Google. Elle
change si vous changez le mot de passe Shelly.

### 📶 Directement en Bluetooth

Sans rien acheter, mais le téléphone (ou le Raspberry Pi) doit rester à portée (≈ 10 m, moins à
travers les murs). **La recherche dure jusqu'à 70 s** : le modèle à écran ne parle qu'une fois par minute.

- **Shelly BLU H&T** et **Shelly BLU H&T Display** : rien à modifier. S'il reste introuvable, son
  Bluetooth est peut-être coupé : 1 appui (« SEt »), puis appui de 5 s. S'il est « protégé par un code »
  (chiffré par l'appli Shelly), utilisez la passerelle ou réinitialisez-le (1 appui, puis 30 s).
- **Xiaomi LYWSD03MMC** (~5 €) ou MHO-C401, après installation du firmware gratuit
  **pvvx** depuis le téléphone : <https://pvvx.github.io/ATC_MiThermometer/TelinkMiFlasher.html>
  (format « BTHome » ou « pvvx »).
- **Govee** H5075, H5072, H5101, H5102, H5174, H5177.

### Comment l'appli s'en sert

- **🚀 Chauffe rapide** (à activer, **conduit ramoné**) : à plus de 1 °C de l'objectif, pleine puissance et consigne
  du poêle relevée de 5 °C pour qu'il ne se bride pas sur sa propre sonde ; juste avant l'objectif, retour à la
  régulation douce. Si le thermomètre se tait, le poêle reprend aussitôt la consigne exacte ou l'écart appris.
- **Chauffe régulière** : la sonde du poêle, dans l'air chaud, le faisait repasser à puissance 1 alors que la pièce
  était encore froide. Sa consigne est donc relevée de 3 °C et c'est l'appli qui dose la puissance au thermomètre.
  Cette réserve est retirée si le thermomètre se tait ou si la pièce dépasse l'objectif de 1 °C.
- **Alarme de tirage, d'extracteur ou de surchauffe** : la chauffe rapide se coupe jusqu'à ce que vous la réactiviez.
- **Fréquence** : l'appli prend chaque émission du thermomètre. Le Shelly à écran parle **une fois par minute** ;
  c'est fixé dans l'appareil.
- **🎯 Chauffe continue (conseillé)** : le poêle reste allumé. L'appli règle sa puissance d'après le
  thermomètre, et sa consigne d'après l'**écart moyen sur 1 h** entre la sonde du poêle et le
  thermomètre (la sonde fait des dents de scie à chaque cycle ; la suivre userait la mémoire du poêle).
  Correction au plus une fois par heure, ou après 20 min s'il fait trop chaud.
- **🔁 Marche / arrêt** : l'appli allume le poêle quand il fait trop froid et l'éteint quand la
  température est atteinte, avec une **durée minimale de marche (45 min)** et **d'arrêt (30 min)**
  pour ne pas user la bougie d'allumage.

Sans nouvelles pendant 30 minutes (60 par la passerelle, qui n'envoie que les changements), l'appli
revient automatiquement à la sonde du poêle, corrigée de l'écart appris.

### 🌐 Autre thermomètre : envoyer la température par le réseau

Tout appareil capable d'appeler une adresse web peut envoyer la température.
L'adresse (avec sa clé secrète) est affichée dans Réglages, par exemple :
```
http://ADRESSE-DU-PI:8000/api/thermometre/push?token=VOTRE_CLE&temperature=20.5
```
Paramètres acceptés : `temperature` (ou `temp`), `humidity` (ou `hum`), `battery`.

- **Home Assistant** (n'importe quel capteur) :
  ```yaml
  rest_command:
    poele_temperature:
      url: "http://ADRESSE-DU-PI:8000/api/thermometre/push?token=VOTRE_CLE&temperature={{ states('sensor.salon_temperature') }}"
  automation:
    - alias: Température salon vers le poêle
      trigger: [{ platform: state, entity_id: sensor.salon_temperature }]
      action: [{ service: rest_command.poele_temperature }]
  ```
- **Shelly H&T wifi** : dans ses réglages « Actions / Sensors URL », mettez
  `http://ADRESSE-DU-PI:8000/api/thermometre/push?token=VOTRE_CLE` (le Shelly ajoute `temp` et `hum`).
- **Ligne de commande** : `curl "http://…/api/thermometre/push?token=VOTRE_CLE&temperature=20.5"`.

---

## Utiliser l'application hors de la maison

Le plus simple et le plus sûr : **Tailscale** (gratuit) sur le Raspberry Pi et sur le téléphone ;
vous ouvrez alors l'appli de partout, sans rien ouvrir sur la box.
Si vous exposez quand même l'application sur Internet, mettez **obligatoirement**
`APP_PASSWORD` dans `.env` (et idéalement un HTTPS).

## Protection du poêle

- Chaque changement de température ou de puissance est écrit dans la mémoire (EEPROM) de la
  carte du poêle, qui supporte un nombre limité d'écritures. L'application limite donc ces
  changements à **30 par jour** (réglable : `EEPROM_DAILY_LIMIT`). Allumer / éteindre ne compte pas.
- Aucune commande automatique n'est envoyée quand le poêle est en **alarme**.
- Pour éteindre, l'application demande une confirmation.

## Réglages (`.env`)

| Variable | Rôle | Défaut |
|---|---|---|
| `STOVE_EMAIL` / `STOVE_PASSWORD` | identifiants Easy Connect Plus (vides = démo) | — |
| `STOVE_BRAND` | `easyconnectplus`, `easyconnect` ou `easyconnectpoele` | `easyconnectplus` |
| `STOVE_DEVICE` | nom du poêle s'il y en a plusieurs | le premier |
| `APP_PASSWORD` | mot de passe pour ouvrir l'application | aucun |
| `POLL_INTERVAL` | lecture du poêle toutes les N secondes | `60` |
| `EEPROM_DAILY_LIMIT` | changements de consigne/puissance max par jour | `30` |
| `TZ` | fuseau horaire de la programmation | `Europe/Paris` |
| `BLUETOOTH` | `0` pour désactiver le Bluetooth | `1` |

Les réglages faits dans l'application (programme, thermomètre) sont gardés dans le dossier `data/`.

## Dépannage

- **« Connexion refusée »** : vérifiez l'e-mail / mot de passe en vous connectant à
  l'appli Easy Connect Plus. Si votre appli officielle s'appelle « Easy Connect » ou
  « Easy Connect Poêle », changez `STOVE_BRAND`.
- **« Le poêle ne répond pas »** : le poêle doit apparaître « en ligne » dans Easy Connect Plus.
- **Le Bluetooth ne trouve rien** : thermomètre Xiaomi non flashé (firmware d'origine chiffré),
  thermomètre trop loin, son Bluetooth coupé, ou Docker lancé sans `network_mode: host` et `/var/run/dbus`.
- Journal : `docker compose logs -f`.

## 📤 Faire analyser son poêle par Claude

**Réglages → 📤 Copier mes données pour analyse** copie un texte : les 24 dernières heures
(sonde, thermomètre, objectif, puissance, fumées, extérieur), le journal des actions (celles
de l'appli et les vôtres), ce que l'appli a appris, le programme, les réglages et les
registres du poêle. Ni e-mail, ni mot de passe, ni ville, ni adresse du thermomètre.
Collez-le dans une conversation avec Claude pour savoir quoi améliorer.

## Pour les curieux

- `poele/agua.py` : dialogue avec le cloud Micronova (même protocole que l'appli officielle).
- `poele/stove.py` : état du poêle et commandes.
- `poele/automation.py` : programmation horaire et régulation au thermomètre.
- `poele/thermometer.py` : réception des mesures (réseau et Bluetooth).
- `poele/shelly.py` : thermomètre lu sur le compte Shelly (passerelle).
- `poele/static/` : l'interface (HTML/CSS/JS, installable sur le téléphone).
- `android/` : l'appli Android (Java). Elle reprend la même interface (`poele/static`, copiée à la
  construction) et la même logique, avec un petit serveur local et un service en arrière-plan.
  Construire : installer le SDK Android, puis `cd android && gradle assembleRelease`
  (l'APK sort dans `android/app/build/outputs/apk/release/`). La clé de signature n'est pas dans le
  dépôt : elle est décrite dans `android/keystore.properties` (à créer, ignoré par git) ; sans elle,
  l'APK est signé avec la clé de débogage.
- Tests : `pip install -r requirements-dev.txt && pytest` ; Android : `cd android && gradle testMaisonReleaseUnitTest`.

Application non officielle, sans lien avec Free Point, MCZ ou Micronova. Le protocole du cloud
est documenté grâce au projet libre
[home_assistant_micronova_agua_iot](https://github.com/vincentwolsink/home_assistant_micronova_agua_iot).
Utilisation à vos risques ; gardez la surveillance habituelle de votre poêle.
