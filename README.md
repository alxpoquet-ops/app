# Tanière

Un accueil simple et léger posé sur Windows 11, pour redonner vie à un vieux PC portable : de gros boutons pour les jeux et les outils, la mémoire toujours visible, et de quoi couper ce que Windows lance tout seul. Projet familial, sans compte, sans pub et sans vente.

## Ce qu'elle fait

- **Accueil** : jeux de Steam, Epic, GOG, Ubisoft et HoYoPlay reconnus, outils, recherche en tapant, manette, temps de jeu.
- **Ouvert** : ce qui est ouvert et la mémoire que ça prend, avec un bouton pour faire de la place.
- **Fichiers** : photos, documents, clés USB et dossiers partagés du réseau, comme ceux d'un NAS.
- **Alléger** : ce qui démarre avec Windows, ce qui tourne derrière, ce qui se ferme avant un jeu, le ménage du disque.
- **Volet** : Ctrl + Alt + T pendant un jeu.

## Ce qu'elle s'interdit

- Rien n'est envoyé sur internet, et aucun mot de passe ne passe par elle : pour un dossier partagé, c'est Windows qui le demande.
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

Les réglages et le journal sont dans `%APPDATA%\Taniere`.

Police : Sora, licence SIL Open Font (`Taniere/Polices/OFL.txt`).
