using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;

namespace Taniere.Core
{
    /// <summary>Reconnaît les jeux et outils courants parmi les logiciels installés.</summary>
    public static class Catalogue
    {
        /// <summary>Un logiciel connu, avec sa page officielle pour l'installer sans risque.</summary>
        public sealed class Connu
        {
            public string Nom, Icone, Site;
            public string[] Cherche, Processus;
            public bool Jeu;
            public int Couleur;
            public double Memoire;
        }

        /// <summary>Combien de jeux trouvés dans les boutiques on pose d'office sur l'accueil.</summary>
        public const int JeuxAuto = 8;

        // Dans « Cherche », le premier nom trouvé gagne : Dofus lui-même avant son lanceur.
        public static readonly Connu[] Connus =
        {
            new Connu { Nom = "Dofus", Icone = "oeuf", Jeu = true, Couleur = 0, Cherche = new[] { "dofus", "ankama launcher", "ankama" }, Processus = new[] { "dofus", "ankama launcher" }, Site = "https://www.dofus.com/fr/telecharger" },
            new Connu { Nom = "Minecraft", Icone = "cube", Jeu = true, Couleur = 1, Cherche = new[] { "minecraft launcher", "minecraft", "minecraft for windows" }, Processus = new[] { "minecraftlauncher", "minecraft.windows", "javaw" }, Site = "https://www.minecraft.net/fr-fr/download" },
            // Vendu en France sous le nom « P'tite Planète ». Son programme reste à confirmer : on le reconnaît à son fichier ou à son nom.
            new Connu { Nom = "P’tite Planète", Icone = "planete", Jeu = true, Couleur = 2, Memoire = 4, Cherche = new[] { "p'tite planete", "petit planet", "petite planete" }, Processus = new string[0], Site = "https://planet.hoyoverse.com/" },
            new Connu { Nom = "League of Legends", Icone = "bouclier", Jeu = true, Couleur = 3, Cherche = new[] { "league of legends" }, Processus = new[] { "league of legends", "leagueclient" }, Site = "https://www.leagueoflegends.com/fr-fr/" },
            new Connu { Nom = "HoYoPlay", Icone = "manette", Jeu = true, Couleur = 5, Cherche = new[] { "hoyoplay" }, Processus = new[] { "hyp" }, Site = "https://hoyoplay.hoyoverse.com/" },
            new Connu { Nom = "Steam", Icone = "manette", Jeu = true, Couleur = 4, Cherche = new[] { "steam" }, Processus = new[] { "steam" }, Site = "https://store.steampowered.com/about/" },
            new Connu { Nom = "Epic Games", Icone = "manette", Jeu = true, Couleur = 4, Cherche = new[] { "epic games launcher" }, Processus = new[] { "epicgameslauncher" }, Site = "https://store.epicgames.com/fr/download" },
            new Connu { Nom = "Roblox", Icone = "cube", Jeu = true, Couleur = 5, Cherche = new[] { "roblox player", "roblox" }, Processus = new[] { "robloxplayerbeta" }, Site = "https://www.roblox.com/fr/download" },
            new Connu { Nom = "Internet", Icone = "globe", Cherche = new[] { "google chrome" }, Processus = new[] { "chrome" }, Site = "https://www.google.com/intl/fr_fr/chrome/" },
            new Connu { Nom = "Claude", Icone = "bulle", Cherche = new[] { "claude" }, Processus = new[] { "claude" }, Site = "https://claude.com/download" },
            new Connu { Nom = "Discord", Icone = "casque", Cherche = new[] { "discord" }, Processus = new[] { "discord" }, Site = "https://discord.com/download" },
            new Connu { Nom = "Musique", Icone = "note", Cherche = new[] { "spotify", "deezer" }, Processus = new[] { "spotify", "deezer" }, Site = "https://www.spotify.com/fr/download/windows/" },
        };

        /// <summary>
        /// Compose l'accueil de départ. Les outils web servent quand le logiciel n'est pas installé.
        /// Les jeux des boutiques viennent ensuite, les plus récemment lancés d'abord.
        /// </summary>
        public static List<Entree> Composer(IEnumerable<AppInstallee> installees)
        {
            var apps = installees.Where(a => !EstDesinstalleur(a.Nom)).ToList();
            var r = new List<Entree>();
            foreach (var c in Connus)
            {
                var app = Trouver(apps, c.Cherche);
                // Le menu Démarrer dit parfois « P'tite Planète » quand la boutique dit « Petit Planet » : c'est le même jeu.
                if (app != null) r.Add(Creer(c, app.Cible, apps.Where(a => c.Cherche.Contains(Simplifier(a.Nom))).Select(a => a.Programme).FirstOrDefault(p => p.Length > 0) ?? ""));
                else if (c.Nom == "Internet") r.Add(Creer(c, "web:https://www.google.com"));
                else if (c.Nom == "Claude") r.Add(Creer(c, "web:https://claude.ai"));
            }
            var rang = r.FindLastIndex(e => e.EstJeu) + 1;
            foreach (var a in apps.Where(a => a.Boutique && Deja(r, a.Nom, a.Cible) == null).OrderByDescending(a => a.DernierLancement).ThenBy(a => a.Nom).Take(JeuxAuto).ToList())
            {
                r.Insert(rang, Depuis(a, true, rang));
                rang++;
            }
            r.Add(new Entree { Nom = "Mails", Icone = "lettre", Cible = "web:https://mail.google.com" });
            r.Add(new Entree { Nom = "Fichiers", Icone = "dossier", Cible = "dossier:" });
            return r;
        }

        /// <summary>Le bouton qui ouvre déjà ce logiciel, même sous un autre nom ou par un autre chemin, ou null.</summary>
        private static Entree Deja(List<Entree> boutons, string nom, string cible)
        {
            var c = Reconnaitre(nom);
            return boutons.FirstOrDefault(d => d.Cible == cible || Simplifier(d.Nom) == Simplifier(nom) || c != null && Reconnaitre(d.Nom) == c);
        }

        /// <summary>Ajoute à un accueil déjà rempli ce qu'il ne montre pas encore, sans rien déplacer ni retirer.</summary>
        public static List<Entree> Completer(IEnumerable<Entree> deja, IEnumerable<Entree> trouves, bool outils)
        {
            var r = deja.ToList();
            foreach (var t in trouves.Where(t => t.EstJeu || outils))
            {
                var la = Deja(r, t.Nom, t.Cible);
                if (la == null) r.Add(t);
                else if (la.Programme.Length == 0) la.Programme = t.Programme;
            }
            return r;
        }

        /// <summary>Ce nom, puis les autres noms du même logiciel : « P’tite Planète » est aussi « petit planet ».</summary>
        public static IEnumerable<string> Noms(string nom) => new[] { nom }.Concat(Reconnaitre(nom)?.Cherche ?? new string[0]);

        private static Connu Reconnaitre(string nom)
        {
            var s = Simplifier(nom);
            return Connus.FirstOrDefault(c => Simplifier(c.Nom) == s || c.Cherche.Contains(s));
        }

        private static AppInstallee Trouver(List<AppInstallee> apps, string[] noms)
        {
            foreach (var n in noms)
            {
                var a = apps.FirstOrDefault(x => Simplifier(x.Nom) == n);
                if (a != null) return a;
            }
            return null;
        }

        private static Entree Creer(Connu c, string cible, string programme = "") => new Entree
        {
            Nom = c.Nom, Icone = c.Icone, EstJeu = c.Jeu, Couleur = c.Couleur, Cible = cible, Programme = programme,
            MemoireConseillee = c.Memoire,
            // Un outil web vit dans le navigateur : son processus ne permet pas de le reconnaître.
            Processus = cible.StartsWith("web:") && c.Nom != "Internet" ? new List<string>() : c.Processus.ToList()
        };

        /// <summary>Crée un bouton pour un logiciel choisi à la main, avec le bon dessin s'il est connu.</summary>
        public static Entree Depuis(AppInstallee app, bool jeu, int rang)
        {
            var n = Simplifier(app.Nom);
            var c = Connus.FirstOrDefault(r => r.Cherche.Contains(n));
            if (c != null)
            {
                var e = Creer(c, app.Cible, app.Programme);
                e.EstJeu = jeu;
                return e;
            }
            return new Entree { Nom = app.Nom, Cible = app.Cible, EstJeu = jeu, Couleur = rang % 6, Programme = app.Programme };
        }

        /// <summary>Logiciels connus qui répondent à la recherche mais ne sont pas installés.</summary>
        public static List<Connu> AInstaller(string recherche, IEnumerable<AppInstallee> installees, bool? jeu)
        {
            var noms = new HashSet<string>(installees.Select(a => Simplifier(a.Nom)));
            return Connus.Where(c => (jeu == null || c.Jeu == jeu) && !c.Cherche.Any(noms.Contains) && Note(c.Nom, recherche) >= 0).ToList();
        }

        /// <summary>Comme Recherche.Note, en acceptant aussi les autres noms du logiciel.</summary>
        public static int Note(string nom, string texte)
        {
            var notes = Noms(nom).Select(n => Recherche.Note(n, texte)).Where(n => n >= 0).ToList();
            return notes.Count == 0 ? -1 : notes.Min();
        }

        public static bool EstDesinstalleur(string nom)
        {
            var n = Simplifier(nom);
            return n.Contains("uninstall") || n.Contains("desinstall");
        }

        /// <summary>Minuscules, sans accents ni symboles de marque, avec une apostrophe simple.</summary>
        public static string Simplifier(string s)
        {
            var b = new StringBuilder();
            foreach (var c in (s ?? "").Normalize(NormalizationForm.FormD))
            {
                if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
                if (c == '\u2122' || c == '\u00AE' || c == '\u00A9' || c == '\u200B') continue;
                b.Append(c == '\u2019' ? '\'' : c == '\u00A0' ? ' ' : char.ToLowerInvariant(c));
            }
            return b.ToString().Trim();
        }
    }
}
