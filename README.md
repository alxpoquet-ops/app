# Tanière

Un accueil simple et léger posé sur Windows 11, pour redonner vie à un vieux PC portable : de gros boutons pour les jeux et les outils, la mémoire toujours visible, et de quoi couper ce que Windows lance tout seul. Projet familial, sans compte, sans pub et sans vente.

## Ce qu'elle fait

- **Accueil** : jeux de Steam, Epic, GOG, Ubisoft, HoYoPlay, Riot, EA, Battle.net, Rockstar, Amazon et Xbox reconnus, ainsi que ceux que Windows a déjà vus tourner ; outils, recherche en tapant, manette, temps de jeu. Ce qu'on ouvre arrive toujours devant, même sur un PC lent. Un jeu qui veut le bureau habituel « passe par Windows » : Tanière s'efface, puis revient à la fin. L'heure ouvre le calendrier et les notifications.
- **Applis** : tout ce qui est installé, comme dans le menu Démarrer, en grandes tuiles.
- **Ouvert** : ce qui est ouvert et la mémoire que ça prend, avec un bouton pour faire de la place.
- **Fichiers** : ce que fait l'Explorateur, en plus grand : disques, récents, corbeille, copier, couper, coller, glisser-déposer, annuler, renommer, zip, clés USB, et dossiers partagés du réseau, comme ceux d'un NAS.
- **Alléger** : ce qui démarre avec Windows, ce qui tourne derrière, ce qui se ferme avant un jeu, le ménage du disque.
- **Volet** : Ctrl + Alt + T pendant un jeu.
- **Filou** : un petit renard dans une bulle, qui se cache d'un clic. Il répond seul aux questions courantes et montre le bouton à utiliser. Le reste est demandé à l'IA du site de la famille.

## Ce qu'elle s'interdit

- Rien n'est envoyé sur internet, sauf une question posée à Filou quand il ne sait pas y répondre seul. Partent alors la question, les deux derniers échanges, le nom de la page et un numéro tiré au hasard. Ça se coupe dans les réglages.
- Filou ne peut rien exécuter : il propose des boutons, tirés d'une liste fermée. La personne clique, ou pas.
- Aucun mot de passe ne passe par elle : pour un dossier partagé, c'est Windows qui le demande.
- Elle ne touche ni à l'antivirus, ni aux mises à jour, ni aux services de Windows, et n'ouvre jamais un jeu en mémoire.
- Chaque réglage de Windows changé est noté, pour cette personne seulement, et se remet comme avant.

## Le code

- `Taniere/` : le logiciel (C#, .NET Framework 4.8, déjà présent dans Windows 11). Un seul fichier `Taniere.exe`.
  - `Core/` : la logique, sans Windows. `Systeme/` : ce qui parle à Windows. `Interface/` : les écrans.
  - `Essais/` : contrôles et photos d'écran automatiques, absents du programme livré.
- `Taniere.Tests/` : les tests de `Core/`, lançables aussi sous Linux.
- `essais/` : prépare une machine d'essai, se sert de Tanière comme une personne, puis passe d'une ancienne version à la nouvelle.

```
dotnet test Taniere.Tests
dotnet build Taniere -c Release
```

Les réglages, la liste des applis et le journal sont dans `%APPDATA%\Taniere`.

Le lien vers l'IA du site n'est pas dans ce code. Il s'ajoute à la fin du programme une fois compilé : `TANIERE-FILOU:`, puis `adresse|clé` en base64, puis `:FIN`. Sans lui, Filou répond avec ce qu'il sait, et propose Claude pour le reste.

Police : Sora, licence SIL Open Font (`Taniere/Polices/OFL.txt`).
