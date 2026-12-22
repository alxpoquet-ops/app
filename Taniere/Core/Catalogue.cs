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
        private sealed class Regle
        {
            public string Nom, Icone;
            public string[] Cherche, Processus;
            public bool Jeu;
            public int Couleur;
            public double Memoire;
        }

        // Dans « Cherche », le premier nom trouvé gagne : Dofus lui-même avant son lanceur.
        private static readonly Regle[] Regles =
        {
            new Regle { Nom = "Dofus", Icone = "oeuf", Jeu = true, Couleur = 0, Cherche = new[] { "dofus", "ankama launcher", "ankama" }, Processus = new[] { "dofus", "ankama launcher" } },
            new Regle { Nom = "Minecraft", Icone = "cube", Jeu = true, Couleur = 1, Cherche = new[] { "minecraft launcher", "minecraft", "minecraft for windows" }, Processus = new[] { "minecraftlauncher", "minecraft.windows", "javaw" } },
            new Regle { Nom = "Petit Planet", Icone = "planete", Jeu = true, Couleur = 2, Memoire = 4, Cherche = new[] { "petit planet" }, Processus = new[] { "petitplanet" } },
            new Regle { Nom = "League of Legends", Icone = "bouclier", Jeu = true, Couleur = 3, Cherche = new[] { "league of legends" }, Processus = new[] { "leagueclientux", "leagueclient", "league of legends" } },
            new Regle { Nom = "HoYoPlay", Icone = "manette", Jeu = true, Couleur = 5, Cherche = new[] { "hoyoplay" }, Processus = new[] { "hyp" } },
            new Regle { Nom = "Steam", Icone = "manette", Jeu = true, Couleur = 4, Cherche = new[] { "steam" }, Processus = new[] { "steam" } },
            new Regle { Nom = "Internet", Icone = "globe", Cherche = new[] { "google chrome" }, Processus = new[] { "chrome" } },
            new Regle { Nom = "Claude", Icone = "bulle", Cherche = new[] { "claude" }, Processus = new[] { "claude" } },
            new Regle { Nom = "Discord", Icone = "casque", Cherche = new[] { "discord" }, Processus = new[] { "discord" } },
            new Regle { Nom = "Musique", Icone = "note", Cherche = new[] { "spotify", "deezer" }, Processus = new[] { "spotify", "deezer" } },
        };

        /// <summary>Compose l'accueil de départ. Les outils web servent quand le logiciel n'est pas installé.</summary>
        public static List<Entree> Composer(IEnumerable<AppInstallee> installees)
        {
            var apps = installees.Where(a => !EstDesinstalleur(a.Nom)).ToList();
            var r = new List<Entree>();
            foreach (var regle in Regles)
            {
                var app = Trouver(apps, regle.Cherche);
                if (app != null) r.Add(Creer(regle, app.Cible));
                else if (regle.Nom == "Internet") r.Add(Creer(regle, "web:https://www.google.com"));
                else if (regle.Nom == "Claude") r.Add(Creer(regle, "web:https://claude.ai"));
            }
            r.Add(new Entree { Nom = "Mails", Icone = "lettre", Cible = "web:https://mail.google.com" });
            r.Add(new Entree { Nom = "Fichiers", Icone = "dossier", Cible = "dossier:" });
            return r;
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

        private static Entree Creer(Regle r, string cible) => new Entree
        {
            Nom = r.Nom, Icone = r.Icone, EstJeu = r.Jeu, Couleur = r.Couleur, Cible = cible,
            MemoireConseillee = r.Memoire,
            // Un outil web vit dans Chrome : son processus ne permet pas de le reconnaître.
            Processus = cible.StartsWith("web:") && r.Nom != "Internet" ? new List<string>() : r.Processus.ToList()
        };

        /// <summary>Crée un bouton pour un logiciel choisi à la main, avec le bon dessin s'il est connu.</summary>
        public static Entree Depuis(AppInstallee app, bool jeu, int rang)
        {
            var n = Simplifier(app.Nom);
            var regle = Regles.FirstOrDefault(r => r.Cherche.Contains(n));
            if (regle != null)
            {
                var e = Creer(regle, app.Cible);
                e.EstJeu = jeu;
                return e;
            }
            return new Entree { Nom = app.Nom, Cible = app.Cible, EstJeu = jeu, Couleur = rang % 6 };
        }

        public static bool EstDesinstalleur(string nom)
        {
            var n = Simplifier(nom);
            return n.Contains("uninstall") || n.Contains("desinstall");
        }

        /// <summary>Minuscules, sans accents ni symboles de marque.</summary>
        public static string Simplifier(string s)
        {
            var b = new StringBuilder();
            foreach (var c in (s ?? "").Normalize(NormalizationForm.FormD))
            {
                if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
                if (c == '\u2122' || c == '\u00AE' || c == '\u00A9') continue;
                b.Append(char.ToLowerInvariant(c));
            }
            return b.ToString().Trim();
        }
    }
}
