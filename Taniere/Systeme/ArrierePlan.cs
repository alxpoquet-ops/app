using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>Ce qui tourne sans fenêtre, et comment l'arrêter proprement.</summary>
    internal static class ArrierePlan
    {
        public sealed class Programme
        {
            public string Famille = "", Nom = "", Chemin = "";
            public long Octets;
            public Sorte Sorte;
            public List<ProcessusVu> Membres = new List<ProcessusVu>();
        }

        public enum Resultat { Arrete, Refuse, Rate }

        /// <summary>Les programmes de cette personne qui n'ont aucune fenêtre, du plus gros au plus petit.</summary>
        public static List<Programme> Lister(IEnumerable<string> avecFenetre)
        {
            if (Ordinateur.Exemple) return Exemple();
            var fenetres = new HashSet<string>(avecFenetre);
            return Grouper().Where(p => !fenetres.Contains(p.Famille)).ToList();
        }

        public static Programme Trouver(string famille) => Grouper(famille).FirstOrDefault();

        private static List<Programme> Grouper(string seulement = null)
        {
            var tous = Ordinateur.Processus();
            var familles = Memoire.Familles(tous);
            var session = tous.Single(p => p.Id == Process.GetCurrentProcess().Id).Session;
            var windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
            var r = new List<Programme>();
            foreach (var g in tous.Where(p => p.Session == session && p.Nom.Length > 0 && (seulement == null || familles[p.Id] == seulement)).GroupBy(p => familles[p.Id]))
            {
                var membres = g.OrderBy(p => p.Naissance).ToList();
                // Le programme principal porte le nom de la famille ; les autres sont ses aides.
                var chef = membres.FirstOrDefault(p => Memoire.Famille(p.Nom) == g.Key && p.Nom.StartsWith(g.Key, StringComparison.OrdinalIgnoreCase)) ?? membres[0];
                var chemin = Ordinateur.Chemin(chef.Id);
                var societe = "";
                if (chemin != null && File.Exists(chemin)) societe = FileVersionInfo.GetVersionInfo(chemin).CompanyName ?? "";
                r.Add(new Programme
                {
                    Famille = g.Key, Chemin = chemin ?? "", Membres = membres, Octets = membres.Sum(p => p.Octets),
                    Sorte = Programmes.Classer(g.Key, chemin, societe, windows),
                    Nom = Ordinateur.NomLisible(g.Key, chef.Id, Path.GetFileNameWithoutExtension(chef.Nom))
                });
            }
            return r.OrderByDescending(p => p.Octets).ToList();
        }

        /// <summary>
        /// Demande au programme de s'arrêter, comme quand on éteint le PC : il a le temps de ranger ses affaires.
        /// S'il refuse (un travail non enregistré), on le laisse. S'il ne répond pas, on l'arrête d'office.
        /// </summary>
        public static Task<Resultat> Arreter(Programme p)
        {
            if (p.Sorte != Sorte.Libre) throw new InvalidOperationException("Programme protégé : " + p.Nom);
            return Task.Run(() =>
            {
                if (Demander(p.Membres) == Refus) return Resultat.Refuse;
                for (var i = 0; i < 8 && Vivants(p.Membres).Count > 0; i++) Thread.Sleep(250);
                foreach (var m in Vivants(p.Membres))
                    try { using (var x = Process.GetProcessById(m.Id)) x.Kill(); }
                    catch (ArgumentException) { }          // déjà parti
                    catch (InvalidOperationException) { }  // il s'arrête à l'instant
                    catch (Win32Exception e) { Journal.Noter("Arrêt refusé : " + m.Nom, e); }
                for (var i = 0; i < 12 && Vivants(p.Membres).Count > 0; i++) Thread.Sleep(250);
                return Vivants(p.Membres).Count == 0 ? Resultat.Arrete : Resultat.Rate;
            });
        }

        /// <summary>Un numéro peut être redonné à un autre programme : on compare aussi le moment du démarrage.</summary>
        private static List<ProcessusVu> Vivants(List<ProcessusVu> membres) =>
            Ordinateur.Processus().Where(p => membres.Any(m => m.Id == p.Id && m.Naissance == p.Naissance)).ToList();

        private const int Refus = 351;

        /// <summary>Six secondes au plus. Ne concerne que les programmes qui ont une fenêtre, même cachée : les autres n'entendent pas la demande.</summary>
        private static int Demander(List<ProcessusVu> membres)
        {
            var entendent = new HashSet<int>();
            Natif.EnumWindows((h, _) => { Natif.GetWindowThreadProcessId(h, out var pid); entendent.Add(pid); return true; }, IntPtr.Zero);
            var liste = membres.Where(m => entendent.Contains(m.Id)).Select(m => new Natif.ProcessusUnique
            {
                Id = m.Id, Naissance = new FILETIME { dwLowDateTime = (int)m.Naissance, dwHighDateTime = (int)(m.Naissance >> 32) }
            }).ToArray();
            if (liste.Length == 0) return 0;
            if (Natif.RmStartSession(out var session, 0, new StringBuilder(33)) != 0) return -1;
            try
            {
                if (Natif.RmRegisterResources(session, 0, null, (uint)liste.Length, liste, 0, null) != 0) return -1;
                using (new Timer(_ => Natif.RmCancelCurrentTask(session), null, 6000, Timeout.Infinite))
                    return Natif.RmShutdown(session, 0, IntPtr.Zero);
            }
            finally { Natif.RmEndSession(session); }
        }

        private static List<Programme> Exemple()
        {
            Programme P(string f, string n, int mo, Sorte s) => new Programme { Famille = f, Nom = n, Octets = (long)mo << 20, Sorte = s, Chemin = "C:\\" };
            return new List<Programme>
            {
                P("steam", "Steam", 412, Sorte.Libre), P("onedrive", "OneDrive", 185, Sorte.Libre), P("widgets", "Widgets de Windows", 131, Sorte.Libre), P("phoneexperiencehost", "Mobile connecté", 96, Sorte.Libre),
                P("msedge", "Edge", 88, Sorte.Libre), P("nvcontainer", "NVIDIA Container", 60, Sorte.Materiel), P("antivirus", "Antivirus", 140, Sorte.Protection), P(Programmes.Taniere, "Tanière", 38, Sorte.Protection), P("searchhost", "Recherche", 210, Sorte.Windows)
            };
        }
    }
}
