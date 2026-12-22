# Tanière

Un accueil simple et léger posé sur Windows 11 : de gros boutons pour les jeux et les outils, la mémoire toujours visible, et de quoi couper ce que Windows lance tout seul.

- `Taniere/` : le logiciel (C#, .NET Framework 4.8, déjà présent dans Windows 11). Un seul fichier `Taniere.exe`, rien à installer.
- `Taniere.Tests/` : les tests de la partie logique, lançables aussi sous Linux.

```
dotnet build Taniere -c Release
dotnet test Taniere.Tests
```

`Taniere.exe --verifier rapport.txt` essaie les fonctions Windows, `Taniere.exe --captures dossier` photographie les écrans avec des données d'exemple. Les réglages et le journal sont dans `%APPDATA%\Taniere`. Rien n'est envoyé sur internet.

Police : Sora, licence SIL Open Font (`Taniere/Polices/OFL.txt`).
