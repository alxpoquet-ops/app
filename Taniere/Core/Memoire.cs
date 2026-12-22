using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace Taniere.Core
{
    public sealed class ProcessusVu { public int Id; public string Nom = ""; public long Octets; }
    public sealed class FenetreVue { public IntPtr Poignee; public int Processus; public string Titre = ""; }

    /// <summary>Un logiciel ouvert : toutes ses fenêtres et tous ses processus réunis.</summary>
    public sealed class LogicielOuvert
    {
        public string Processus = "";
        public string Nom = "";
        public long Octets;
        public List<FenetreVue> Fenetres = new List<FenetreVue>();
    }

    public static class Memoire
    {
        private const double Go = 1024.0 * 1024 * 1024;
        private static readonly CultureInfo Fr = CultureInfo.GetCultureInfo("fr-FR");

        public static double EnGo(long octets) => octets / Go;

        /// <summary>« 6,2 » : une décimale, virgule française.</summary>
        public static string Texte(double go) => Math.Max(0, go).ToString("0.0", Fr);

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
                default: return p;
            }
        }

        public static List<LogicielOuvert> Regrouper(IEnumerable<ProcessusVu> processus, IEnumerable<FenetreVue> fenetres)
        {
            var liste = processus.ToList();
            var nomParId = new Dictionary<int, string>();
            var total = new Dictionary<string, long>();
            foreach (var p in liste)
            {
                var f = Famille(p.Nom);
                nomParId[p.Id] = f;
                total.TryGetValue(f, out var t);
                total[f] = t + p.Octets;
            }
            var r = new Dictionary<string, LogicielOuvert>();
            foreach (var f in fenetres)
            {
                if (!nomParId.TryGetValue(f.Processus, out var nom)) continue;
                if (!r.TryGetValue(nom, out var l))
                    r[nom] = l = new LogicielOuvert { Processus = nom, Nom = nom, Octets = total[nom] };
                l.Fenetres.Add(f);
            }
            return r.Values.OrderByDescending(l => l.Octets).ToList();
        }

        /// <summary>Le logiciel ouvert qui correspond à un bouton, ou null.</summary>
        public static LogicielOuvert Trouver(Entree e, IEnumerable<LogicielOuvert> ouverts)
        {
            var liste = ouverts.ToList();
            foreach (var p in e.Processus)
            {
                var f = Famille(p);
                var l = liste.FirstOrDefault(x => x.Processus == f);
                if (l != null) return l;
            }
            // Les outils web et les dossiers partagent un programme commun : on ne devine pas.
            if (e.Processus.Count > 0 || e.Cible.StartsWith("web:") || e.Cible.StartsWith("dossier:")) return null;
            var nom = Catalogue.Simplifier(e.Nom);
            if (nom.Length == 0) return null;
            return liste.FirstOrDefault(x => !EstNavigateur(x.Processus) &&
                (Catalogue.Simplifier(x.Nom) == nom || x.Fenetres.Any(f => Catalogue.Simplifier(f.Titre).StartsWith(nom))));
        }

        public static bool EstNavigateur(string p) =>
            p == "chrome" || p == "msedge" || p == "firefox" || p == "brave" || p == "opera";
    }
}
