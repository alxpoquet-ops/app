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
            /// <summary>Reconnu et proposé quand on le cherche, mais jamais posé d'office sur l'accueil.</summary>
            public bool Discret;
            /// <summary>Son anti-triche ou son lanceur s'entend mieux avec le bureau habituel de Windows.</summary>
            public bool ParWindows;
            public int Couleur;
            public double Memoire;
        }

        /// <summary>Combien de jeux trouvés dans les boutiques on pose d'office sur l'accueil.</summary>
        public const int JeuxAuto = 12;

        // Dans « Cherche », le premier nom trouvé gagne : Dofus lui-même avant son lanceur.
        public static readonly Connu[] Connus =
        {
            new Connu { Nom = "Dofus", Icone = "oeuf", Jeu = true, Couleur = 0, Cherche = new[] { "dofus", "ankama launcher", "ankama" }, Processus = new[] { "dofus", "ankama launcher" }, Site = "https://www.dofus.com/fr/telecharger" },
            new Connu { Nom = "Minecraft", Icone = "cube", Jeu = true, Couleur = 1, Cherche = new[] { "minecraft launcher", "minecraft", "minecraft for windows" }, Processus = new[] { "minecraftlauncher", "minecraft.windows", "javaw" }, Site = "https://www.minecraft.net/fr-fr/download" },
            // Vendu en France sous le nom « P'tite Planète ». Son programme reste à confirmer : on le reconnaît à son fichier ou à son nom.
            new Connu { Nom = "P’tite Planète", Icone = "planete", Jeu = true, Couleur = 2, Memoire = 4, Cherche = new[] { "p'tite planete", "petit planet", "petite planete" }, Processus = new string[0], Site = "https://planet.hoyoverse.com/" },
            new Connu { Nom = "League of Legends", Icone = "bouclier", Jeu = true, ParWindows = true, Couleur = 3, Cherche = new[] { "league of legends" }, Processus = new[] { "league of legends", "leagueclient" }, Site = "https://www.leagueoflegends.com/fr-fr/" },
            new Connu { Nom = "Valorant", Icone = "bouclier", Jeu = true, ParWindows = true, Couleur = 5, Cherche = new[] { "valorant" }, Processus = new[] { "valorant" }, Site = "https://playvalorant.com/fr-fr/" },
            new Connu { Nom = "HoYoPlay", Icone = "manette", Jeu = true, Couleur = 5, Cherche = new[] { "hoyoplay" }, Processus = new[] { "hyp" }, Site = "https://hoyoplay.hoyoverse.com/" },
            new Connu { Nom = "Steam", Icone = "manette", Jeu = true, Couleur = 4, Cherche = new[] { "steam" }, Processus = new[] { "steam" }, Site = "https://store.steampowered.com/about/" },
            new Connu { Nom = "Epic Games", Icone = "manette", Jeu = true, Couleur = 4, Cherche = new[] { "epic games launcher" }, Processus = new[] { "epicgameslauncher" }, Site = "https://store.epicgames.com/fr/download" },
            new Connu { Nom = "Roblox", Icone = "cube", Jeu = true, Couleur = 5, Cherche = new[] { "roblox player", "roblox" }, Processus = new[] { "robloxplayerbeta" }, Site = "https://www.roblox.com/fr/download" },
            new Connu { Nom = "Fortnite", Icone = "manette", Jeu = true, Discret = true, Couleur = 2, Cherche = new[] { "fortnite" }, Processus = new[] { "fortniteclient" }, Site = "https://www.fortnite.com/download" },
            new Connu { Nom = "Riot Client", Icone = "manette", Jeu = true, Discret = true, ParWindows = true, Couleur = 5, Cherche = new[] { "riot client" }, Processus = new[] { "riot client" }, Site = "https://www.riotgames.com/fr" },
            new Connu { Nom = "Ubisoft Connect", Icone = "manette", Jeu = true, Discret = true, Couleur = 0, Cherche = new[] { "ubisoft connect" }, Processus = new[] { "upc" }, Site = "https://www.ubisoft.com/fr-fr/ubisoft-connect" },
            new Connu { Nom = "EA", Icone = "manette", Jeu = true, Discret = true, Couleur = 5, Cherche = new[] { "ea", "ea app" }, Processus = new[] { "eadesktop" }, Site = "https://www.ea.com/fr-fr/ea-app" },
            new Connu { Nom = "Battle.net", Icone = "manette", Jeu = true, Discret = true, Couleur = 0, Cherche = new[] { "battle.net" }, Processus = new[] { "battle.net" }, Site = "https://www.blizzard.com/fr-fr/apps/battle.net/desktop" },
            new Connu { Nom = "GOG Galaxy", Icone = "manette", Jeu = true, Discret = true, Couleur = 2, Cherche = new[] { "gog galaxy" }, Processus = new[] { "galaxyclient" }, Site = "https://www.gog.com/galaxy" },
            new Connu { Nom = "Amazon Games", Icone = "manette", Jeu = true, Discret = true, Couleur = 3, Cherche = new[] { "amazon games" }, Processus = new[] { "amazon games ui" }, Site = "https://gaming.amazon.com/" },
            new Connu { Nom = "Rockstar Games", Icone = "manette", Jeu = true, Discret = true, Couleur = 3, Cherche = new[] { "rockstar games launcher" }, Processus = new string[0], Site = "https://www.rockstargames.com/fr/" },
            new Connu { Nom = "Xbox", Icone = "manette", Jeu = true, Discret = true, Couleur = 1, Cherche = new[] { "xbox" }, Processus = new[] { "xboxpcapp" }, Site = "https://www.xbox.com/fr-FR/apps/xbox-app-for-pc" },
            // Le jeu tourne sur un ordinateur de Nvidia : utile pour les jeux trop lourds pour un vieux portable.
            new Connu { Nom = "GeForce NOW", Icone = "globe", Jeu = true, Discret = true, Couleur = 1, Cherche = new[] { "geforce now", "nvidia geforce now" }, Processus = new[] { "geforcenow" }, Site = "https://www.nvidia.com/fr-fr/geforce-now/download/" },
            new Connu { Nom = "Internet", Icone = "globe", Couleur = 0, Cherche = new[] { "google chrome" }, Processus = new[] { "chrome" }, Site = "https://www.google.com/intl/fr_fr/chrome/" },
            new Connu { Nom = "Claude", Icone = "bulle", Couleur = 3, Cherche = new[] { "claude" }, Processus = new[] { "claude" }, Site = "https://claude.com/download" },
            new Connu { Nom = "Discord", Icone = "casque", Couleur = 2, Cherche = new[] { "discord" }, Processus = new[] { "discord" }, Site = "https://discord.com/download" },
            new Connu { Nom = "Musique", Icone = "note", Couleur = 5, Cherche = new[] { "spotify", "deezer" }, Processus = new[] { "spotify", "deezer" }, Site = "https://www.spotify.com/fr/download/windows/" },
            new Connu { Nom = "WhatsApp", Icone = "bulle", Discret = true, Couleur = 1, Cherche = new[] { "whatsapp" }, Processus = new[] { "whatsapp" }, Site = "https://www.whatsapp.com/download" },
            new Connu { Nom = "VLC", Icone = "video", Discret = true, Couleur = 3, Cherche = new[] { "vlc media player", "vlc" }, Processus = new[] { "vlc" }, Site = "https://www.videolan.org/vlc/" },
            new Connu { Nom = "LibreOffice", Icone = "papier", Discret = true, Couleur = 1, Cherche = new[] { "libreoffice" }, Processus = new[] { "soffice" }, Site = "https://fr.libreoffice.org/download/telecharger-libreoffice/" },
            new Connu { Nom = "Firefox", Icone = "globe", Discret = true, Couleur = 3, Cherche = new[] { "firefox", "mozilla firefox" }, Processus = new[] { "firefox" }, Site = "https://www.mozilla.org/fr/firefox/new/" },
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
                if (app != null && !c.Discret) r.Add(Creer(c, app.Cible, apps.Where(a => c.Cherche.Contains(Simplifier(a.Nom))).Select(a => a.Programme).FirstOrDefault(p => p.Length > 0) ?? ""));
                else if (c.Nom == "Internet") r.Add(Creer(c, "web:https://www.google.com"));
                else if (c.Nom == "Claude") r.Add(Creer(c, "web:https://claude.ai"));
            }
            var rang = r.FindLastIndex(e => e.EstJeu) + 1;
            foreach (var a in apps.Where(a => a.EstJeu && !(Reconnaitre(a.Nom)?.Discret == true && a.Programme.Length == 0) && Deja(r, a.Nom, a.Cible) == null).OrderByDescending(a => a.Boutique).ThenByDescending(a => a.DernierLancement).ThenBy(a => a.Nom).Take(JeuxAuto).ToList())
            {
                r.Insert(rang, Depuis(a, true, rang));
                rang++;
            }
            r.Add(new Entree { Nom = "Mails", Icone = "lettre", Couleur = 5, Cible = "web:https://mail.google.com" });
            r.Add(new Entree { Nom = "Fichiers", Icone = "dossier", Couleur = 1, Cible = "dossier:" });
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

        private static Dictionary<string, Connu> parNom;

        private static Connu Reconnaitre(string nom)
        {
            // Préparé une fois : la page Applis pose la question pour chaque tuile.
            if (parNom == null)
            {
                var d = new Dictionary<string, Connu>();
                foreach (var c in Connus)
                    foreach (var n in c.Cherche.Concat(new[] { Simplifier(c.Nom) }))
                        if (!d.ContainsKey(n)) d[n] = c;
                parNom = d;
            }
            return parNom.TryGetValue(Simplifier(nom), out var r) ? r : null;
        }

        public static bool EstJeuConnu(string nom) => Reconnaitre(nom)?.Jeu == true;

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
            MemoireConseillee = c.Memoire, ParWindows = c.ParWindows,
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

        /// <summary>
        /// Une seule fois en venant d'une version d'avant la 0.3 : les jeux qui ont besoin du bureau habituel passent par Windows,
        /// et les outils prennent leur couleur, qui ne se voyait pas jusque-là.
        /// </summary>
        public static void MettreAJour(Reglages r)
        {
            if (r.Etape >= 1) return;
            foreach (var e in r.Entrees)
            {
                var c = Reconnaitre(e.Nom);
                if (c != null && c.Jeu && c.ParWindows) e.ParWindows = true;
                if (e.EstJeu) continue;
                e.Couleur = c != null ? c.Couleur : e.Icone == "lettre" ? 5 : e.Cible.StartsWith("dossier:") ? 1 : r.Entrees.IndexOf(e) % 6;
            }
            // Les nouvelles boutiques (Riot, EA, Battle.net, Amazon, Xbox) n'ont encore jamais été fouillées.
            if (r.Entrees.Count > 0) r.JeuxCherches = false;
            r.Etape = 1;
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
