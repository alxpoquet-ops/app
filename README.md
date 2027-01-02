# Tirelire

Appli privée pour suivre les abonnements d'une famille : prêts, assurances, énergie, internet, téléphone, streaming.
C'est une extension WordPress, sans dépendance. Elle s'ouvre sur `/tirelire/`, hors du thème du site.

- **Banque** : lecture seule par [Enable Banking](https://enablebanking.com/docs/api/reference/). La clé privée est fabriquée sur le serveur et n'en sort pas. On lit le **solde** de chaque compte suivi (l'argent disponible) et les opérations.
- **Accueil** : le solde d'aujourd'hui en grand, puis une **projection** sur 30 jours — ce qui va partir, le point le plus bas, ce qu'il resterait avant la prochaine paie.
- **Compteur Linky** : consommation et puissance maximale par [Conso API](https://conso.boris.sh/).
- **Conseils** : écrits par Claude, une fois par semaine ou sur demande, par les routes `/wp-json/tirelire/v1/claude/…` réservées aux administrateurs.

Ce dépôt est public : aucune donnée personnelle ici. Elles sont chiffrées dans la base du site.

| Fichier | Rôle |
|---|---|
| `inc/coffre.php` | rangement chiffré |
| `inc/acces.php` | invitations, connexion, sessions |
| `inc/contrats.php` | reconnaître les abonnements dans les opérations |
| `inc/banque.php`, `inc/linky.php` | les deux sources |
| `inc/alertes.php` | hausses, fins de promo, doublons |
| `inc/api.php`, `inc/page.php` | les portes et la page |
| `appli/` | l'interface, sans étape de construction |
| `android/` | l’appli Android : la page dans son propre écran, sans bibliothèque |

## Tests

    node --test tests/plan.test.js
    wp eval-file tests/detection.php
