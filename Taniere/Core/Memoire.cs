using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

namespace Taniere.Core
{
    public sealed class ProcessusVu
    {
        public int Id, Parent, Session;
        public string Nom = "";
        public long Octets;
        /// <summary>Moment du démarrage : deux programmes peuvent avoir le même numéro l'un après l'autre.</summary>
        public long Naissance;
    }

    public sealed class FenetreVue { public IntPtr Poignee; public int Processus; public string Titre = ""; }

    /// <summary>Un logiciel ouvert : toutes ses fenêtres et tous ses processus réunis.</summary>
    public sealed class LogicielOuvert
    {
        public string Processus = "";
        public string Nom = "";
        public long Octets;
        public List<FenetreVue> Fenetres = new List<FenetreVue>();
        /// <summary>Pour un outil web : la cible de son bouton, et le navigateur qui l'affiche.</summary>
        public string Cible = "", Dans = "";
        /// <summary>Pour un navigateur : les outils web qu'il fait marcher.</summary>
        public List<string> Sert = new List<string>();
    }

    public static class Memoire
    {
        private const double Go = 1024.0 * 1024 * 1024;
        private static readonly CultureInfo Fr = CultureInfo.GetCultureInfo("fr-FR");

        public static double EnGo(long octets) => octets / Go;

        /// <summary>« 6,2 » : une décimale, virgule française.</summary>
        public static string Texte(double go) => Math.Max(0, go).ToString("0.0", Fr);

        /// <summary>« 540 Mo » ou « 1,2 Go ».</summary>
        public static string Taille(long octets)
        {
            if (octets <= 0) return "0 Mo";
            var mo = octets / (1024.0 * 1024);
            return mo < 1000 ? Math.Max(1, Math.Round(mo)).ToString("0", Fr) + " Mo" : Texte(EnGo(octets)) + " Go";
        }

        /// <summary>La mémoire installée est un peu plus grande que celle que Windows peut utiliser : 7,8 devient 8.</summary>
        public static int Installee(long octets)
        {
            var go = (int)Math.Ceiling(EnGo(octets) - 0.05);
            return go > 2 && go % 2 == 1 ? go + 1 : go;
        }

        /// <summary>Certains logiciels affichent leur fenêtre depuis un programme annexe.</summary>
        public static string Famille(string processus)
        {
            var p = (processus ?? "").ToLowerInvariant();
            if (p.EndsWith(".exe")) p = p.Substring(0, p.Length - 4);
            switch (p)
            {
                case "steamwebhelper": return "steam";
                case "leagueclientux": case "leagueclientuxrender": return "leagueclient";
                case "epicwebhelper": return "epicgameslauncher";
                case "riotclientservices": case "riotclientux": case "riotclientuxrender": case "riotclientcrashhandler": return "riot client";
                case "ubisoftconnect": case "uplaywebcore": case "ubisoftgamelauncher": return "upc";
                case "ealauncher": return "eadesktop";
                case "battle.net helper": return "battle.net";
                case "galaxyclient helper": return "galaxyclient";
                case "amazon games": case "amazon games services": return "amazon games ui";
                case "widgetboard": case "widgetservice": return "widgets";
                case "filecoauth": case "microsoft.sharepoint": case "onedrive.sync.service": return "onedrive";
                // Beaucoup de jeux passent par un petit programme qui ouvre le vrai : « jeu » puis « jeu-win64-shipping ».
                default: return p.EndsWith("-win64-shipping", StringComparison.Ordinal) ? p.Substring(0, p.Length - 15) : p.EndsWith("-wingdk-shipping", StringComparison.Ordinal) ? p.Substring(0, p.Length - 16) : p;
            }
        }

        private static readonly HashSet<string> Aides = new HashSet<string> { "msedgewebview2", "crashpad_handler", "conhost", "qtwebengineprocess", "cefsharp.browsersubprocess" };

        /// <summary>
        /// Associe chaque processus à sa famille. Certains programmes ne font que travailler pour un autre
        /// (le moteur web de Windows, par exemple) : on compte leur mémoire chez celui qui les a lancés.
        /// </summary>
        public static Dictionary<int, string> Familles(IEnumerable<ProcessusVu> processus)
        {
            var parId = new Dictionary<int, ProcessusVu>();
            foreach (var p in processus) parId[p.Id] = p;
            var r = new Dictionary<int, string>();
            foreach (var p in parId.Values)
            {
                var q = p;
                for (var i = 0; i < 6 && Aides.Contains(Famille(q.Nom)) && parId.TryGetValue(q.Parent, out var parent) && parent.Naissance <= q.Naissance; i++) q = parent;
                r[p.Id] = Famille(q.Nom);
            }
            return r;
        }

        public static List<LogicielOuvert> Regrouper(IEnumerable<ProcessusVu> processus, IEnumerable<FenetreVue> fenetres)
        {
            var liste = processus.ToList();
            var famille = Familles(liste);
            var total = new Dictionary<string, long>();
            foreach (var p in liste)
            {
                total.TryGetValue(famille[p.Id], out var t);
                total[famille[p.Id]] = t + p.Octets;
            }
            var r = new Dictionary<string, LogicielOuvert>();
            foreach (var f in fenetres)
            {
                if (!famille.TryGetValue(f.Processus, out var nom)) continue;
                if (!r.TryGetValue(nom, out var l))
                    r[nom] = l = new LogicielOuvert { Processus = nom, Nom = nom, Octets = total[nom] };
                l.Fenetres.Add(f);
            }
            return r.Values.OrderByDescending(l => l.Octets).ToList();
        }

        /// <summary>
        /// Sort les outils web (Claude, Mails…) de la ligne du navigateur, pour pouvoir les afficher et les fermer un par un.
        /// Leur mémoire reste comptée chez le navigateur, qui la partage entre eux.
        /// </summary>
        public static List<LogicielOuvert> SeparerWeb(List<LogicielOuvert> ouverts, IEnumerable<Entree> entrees, IDictionary<string, IntPtr> connues)
        {
            var web = entrees.Where(e => e.EstWeb && e.Processus.Count == 0).ToList();
            var r = new List<LogicielOuvert>();
            foreach (var o in ouverts)
            {
                r.Add(o);
                if (!EstNavigateur(o.Processus)) continue;
                foreach (var f in o.Fenetres.ToList())
                {
                    var e = web.FirstOrDefault(x => connues.TryGetValue(x.Cible, out var h) && h == f.Poignee) ??
                        (EstNavigation(f.Titre) ? null : web.FirstOrDefault(x => TitreDe(x, f.Titre)));
                    if (e == null) continue;
                    var l = r.FirstOrDefault(x => x.Cible == e.Cible);
                    if (l == null)
                    {
                        r.Add(l = new LogicielOuvert { Processus = o.Processus, Nom = e.Nom, Cible = e.Cible, Dans = o.Nom });
                        o.Sert.Add(e.Nom);
                    }
                    l.Fenetres.Add(f);
                    o.Fenetres.Remove(f);
                }
            }
            return r;
        }

        /// <summary>Vrai pour une fenêtre normale du navigateur, avec ses onglets.</summary>
        public static bool EstNavigation(string titre)
        {
            var t = Catalogue.Simplifier(titre);
            return t.EndsWith("google chrome") || t.EndsWith("microsoft edge") || t.EndsWith("mozilla firefox") || t.EndsWith("- brave") || t.EndsWith("- opera");
        }

        private static bool TitreDe(Entree e, string titre)
        {
            var site = Recherche.NomDuSite(e.Cible.Substring(4));
            return site.Length > 2 && Catalogue.Simplifier(titre).Contains(site);
        }

        /// <summary>Les programmes connus d'un bouton : ceux du catalogue ou déjà vus, et le fichier donné par la boutique.</summary>
        public static IEnumerable<string> ProgrammesDe(Entree e)
        {
            var fichier = e.Cible.StartsWith("fichier:") ? e.Cible.Substring(8) : e.Programme;
            var exe = fichier.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? new[] { fichier.Split('\\', '/').Last() } : new string[0];
            return e.Processus.Concat(exe).Select(Famille);
        }

        /// <summary>Le logiciel ouvert qui correspond à un bouton, ou null.</summary>
        public static LogicielOuvert Trouver(Entree e, IEnumerable<LogicielOuvert> ouverts)
        {
            var liste = ouverts.Where(x => x.Fenetres.Count > 0).ToList();
            if (e.EstWeb && e.Processus.Count == 0) return liste.FirstOrDefault(x => x.Cible == e.Cible);
            liste.RemoveAll(x => x.Cible.Length > 0);
            // « Internet » sans Chrome : c'est le navigateur habituel de la personne.
            if (e.EstWeb) return liste.FirstOrDefault(x => EstNavigateur(x.Processus));
            // Le jeu passe avant son lanceur, qui reste souvent ouvert derrière.
            foreach (var f in ProgrammesDe(e).OrderBy(p => Lanceurs.Contains(p) ? 1 : 0))
            {
                var l = liste.FirstOrDefault(x => x.Processus == f);
                if (l != null) return l;
            }
            if (e.Processus.Count > 0 || e.Cible.StartsWith("dossier:")) return null;
            var noms = Catalogue.Noms(e.Nom).Select(Catalogue.Simplifier).ToList();
            if (noms[0].Length == 0) return null;
            return liste.FirstOrDefault(x => !EstNavigateur(x.Processus) && !(e.EstJeu && Lanceurs.Contains(x.Processus)) &&
                (noms.Contains(Catalogue.Simplifier(x.Nom)) || x.Processus != "explorer" && x.Fenetres.Any(f => EstTitre(Catalogue.Simplifier(f.Titre), noms))));
        }

        /// <summary>« Terraria: la suite » est bien Terraria. « Terraria.txt » ou « Terraria - Bloc-notes » n'est qu'un document.</summary>
        private static bool EstTitre(string titre, List<string> noms) =>
            noms.Contains(titre) || titre.StartsWith(noms[0], StringComparison.Ordinal) && !Regex.IsMatch(titre.Substring(noms[0].Length), @"^(\w|\.|\s*[-–—])");

        /// <summary>Le bouton qui correspond à un logiciel ouvert, ou null.</summary>
        public static Entree BoutonDe(LogicielOuvert o, IEnumerable<Entree> boutons) => boutons.FirstOrDefault(e => Trouver(e, new[] { o }) != null);

        private static readonly HashSet<string> Lanceurs = new HashSet<string> { "steam", "epicgameslauncher", "ankama launcher", "minecraftlauncher", "hyp", "riot client", "upc", "eadesktop", "ealauncher", "battle.net", "galaxyclient", "amazon games ui", "xboxpcapp", "geforcenow" };

        public static bool EstUnLanceur(string famille) => Lanceurs.Contains(famille);

        /// <summary>
        /// Un jeu ouvert porte le nom de son bouton : Windows ne connaît parfois que celui de son moteur.
        /// Son lanceur garde le sien, et deux lignes n'ont jamais le même.
        /// </summary>
        public static List<LogicielOuvert> Nommer(List<LogicielOuvert> ouverts, IEnumerable<Entree> boutons)
        {
            foreach (var o in ouverts.Where(o => !Lanceurs.Contains(o.Processus)))
            {
                var e = BoutonDe(o, boutons);
                if (e != null && e.EstJeu && ouverts.All(x => x.Nom != e.Nom)) o.Nom = e.Nom;
            }
            return ouverts;
        }

        /// <summary>Vrai quand le jeu lui-même est ouvert, pas seulement son lanceur.</summary>
        public static bool EnJeu(Entree e, IEnumerable<LogicielOuvert> ouverts)
        {
            var o = Trouver(e, ouverts);
            return o != null && !Lanceurs.Contains(o.Processus);
        }

        /// <summary>Comme Trouver, sans se tromper de partie : si seul le lanceur d'un jeu est resté ouvert, le jeu est encore à lancer.</summary>
        public static LogicielOuvert EnCours(Entree e, IEnumerable<LogicielOuvert> ouverts)
        {
            var o = Trouver(e, ouverts);
            return o != null && EstLanceur(o) && !EstLanceur(e) ? null : o;
        }

        /// <summary>Vrai pour un bouton comme Steam : il ouvre un lanceur, pas un jeu.</summary>
        public static bool EstLanceur(Entree e) => ProgrammesDe(e).Any() && ProgrammesDe(e).All(Lanceurs.Contains);

        public static bool EstLanceur(LogicielOuvert o) => Lanceurs.Contains(o.Processus);

        /// <summary>Le lanceur dont ce jeu a besoin pour marcher, ou null.</summary>
        public static string LanceurDe(Entree e) =>
            e.Cible.StartsWith("steam:") ? "steam" : e.Cible.StartsWith("epic:") ? "epicgameslauncher" : e.Cible.StartsWith("ubisoft:") ? "upc" : e.Cible.StartsWith("riot:") ? "riot client" : e.Cible.StartsWith("amazon:") ? "amazon games ui" :
            e.Processus.Select(Famille).Any(p => p == "leagueclient") ? "riot client" : null;

        /// <summary>
        /// Pour un jeu dont on ne connaît pas le programme : le plus gros logiciel apparu depuis qu'on l'a lancé.
        /// Rend null s'il n'y a pas de candidat sérieux.
        /// </summary>
        public static string Deviner(IEnumerable<LogicielOuvert> avant, IEnumerable<LogicielOuvert> maintenant, IEnumerable<Entree> entrees)
        {
            var exclus = new HashSet<string>(avant.Select(o => o.Processus));
            exclus.UnionWith(entrees.SelectMany(ProgrammesDe));
            var c = maintenant.Where(o => o.Cible.Length == 0 && o.Fenetres.Count > 0 && !exclus.Contains(o.Processus) && !EstNavigateur(o.Processus) &&
                !Lanceurs.Contains(o.Processus) && o.Processus != "explorer" && o.Octets > 300L << 20).OrderByDescending(o => o.Octets).FirstOrDefault();
            return c?.Processus;
        }

        public static readonly string[] Navigateurs = { "chrome", "msedge", "firefox", "brave", "opera" };

        public static bool EstNavigateur(string p) => Array.IndexOf(Navigateurs, p) >= 0;
    }
}
