using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>Ce qui se passe sur le PC : mémoire et fenêtres ouvertes.</summary>
    internal static class Ordinateur
    {
        /// <summary>Remplace les vraies données par un exemple, pour les captures d'écran.</summary>
        public static bool Exemple { get; set; }

        /// <summary>Rend à Windows la mémoire que Tanière n'utilise pas en ce moment. Elle revient toute seule quand on la regarde de nouveau.</summary>
        public static void SeFairePetit()
        {
            GC.Collect();
            using (var p = Process.GetCurrentProcess()) Natif.SetProcessWorkingSetSize(p.Handle, new IntPtr(-1), new IntPtr(-1));
        }

        /// <summary>Vrai quand la personne regarde le bureau de Windows, sans aucun logiciel devant.</summary>
        public static bool BureauDevant
        {
            get
            {
                var h = Natif.GetForegroundWindow();
                return h == IntPtr.Zero || new[] { "Progman", "WorkerW", "Shell_TrayWnd" }.Contains(Classe(h));
            }
        }

        /// <summary>Vrai quand la personne regarde une fenêtre de ce programme.</summary>
        public static bool EstDevant(string famille)
        {
            var h = Natif.GetForegroundWindow();
            return famille != null && Ouverts().Any(o => o.Processus == famille && o.Fenetres.Any(f => f.Poignee == h));
        }

        // Lu et complété aussi bien par l'écran que par les recherches faites derrière.
        private static readonly ConcurrentDictionary<string, string> Noms = new ConcurrentDictionary<string, string>(new Dictionary<string, string>
        {
            { "chrome", "Chrome" }, { "msedge", "Edge" }, { "firefox", "Firefox" }, { "discord", "Discord" }, { "claude", "Claude" },
            { "dofus", "Dofus" }, { "ankama launcher", "Ankama Launcher" }, { "steam", "Steam" }, { "leagueclient", "League of Legends" },
            { "league of legends", "League of Legends (partie)" }, { "minecraftlauncher", "Minecraft Launcher" }, { "javaw", "Minecraft (Java)" },
            { "minecraft.windows", "Minecraft" }, { "explorer", "Dossiers" }, { "spotify", "Spotify" }, { "systemsettings", "Paramètres Windows" },
            { "onedrive", "OneDrive" }, { "epicgameslauncher", "Epic Games" }, { "riot client", "Riot Client" }, { "petitplanet", "P’tite Planète" }, { "hyp", "HoYoPlay" },
            { "widgets", "Widgets de Windows" }, { "phoneexperiencehost", "Mobile connecté" }, { "ms-teams", "Teams" }
        });

        /// <summary>Fenêtres de Claude, Mails… ouvertes depuis Tanière : la cible du bouton, puis sa fenêtre.</summary>
        public static readonly Dictionary<string, IntPtr> FenetresWeb = new Dictionary<string, IntPtr>();

        public static void Mesurer(out long total, out long utilise)
        {
            if (Exemple) { total = 8L << 30; utilise = (long)(6.2 * (1L << 30)); return; }
            var m = new Natif.EtatMemoire { Taille = (uint)Marshal.SizeOf(typeof(Natif.EtatMemoire)) };
            if (!Natif.GlobalMemoryStatusEx(ref m)) throw new System.ComponentModel.Win32Exception();
            total = (long)m.TotalPhysique;
            utilise = (long)(m.TotalPhysique - m.LibrePhysique);
        }

        public static double LibreGo()
        {
            Mesurer(out var t, out var u);
            return Memoire.EnGo(t - u);
        }

        /// <summary>Les logiciels qui ont une fenêtre. Avec les boutons, les outils web ont leur propre ligne et les jeux leur nom.</summary>
        public static List<LogicielOuvert> Ouverts(IEnumerable<Entree> boutons = null)
        {
            if (Exemple) return OuvertsExemple();
            var r = Memoire.Regrouper(Processus(), Fenetres());
            foreach (var l in r) l.Nom = NomLisible(l.Processus, l.Fenetres[0].Processus, l.Fenetres[0].Titre);
            foreach (var vieille in FenetresWeb.Where(f => !Natif.IsWindow(f.Value)).ToList()) FenetresWeb.Remove(vieille.Key);
            return boutons == null ? r : Memoire.Nommer(Memoire.SeparerWeb(r, boutons, FenetresWeb), boutons);
        }

        /// <summary>
        /// La liste vient d'un seul appel, celui du Gestionnaire des tâches : Tanière n'ouvre pas
        /// les processus un par un, ce que les anti-triches surveillent.
        /// Décalages de SYSTEM_PROCESS_INFORMATION en 64 bits.
        /// </summary>
        public static List<ProcessusVu> Processus()
        {
            const int ListeProcessus = 5, TropPetit = unchecked((int)0xC0000004);
            var taille = 1 << 20;
            while (true)
            {
                var t = Marshal.AllocHGlobal(taille);
                try
                {
                    var code = Natif.NtQuerySystemInformation(ListeProcessus, t, taille, out var requis);
                    if (code == TropPetit) { taille = Math.Max(taille * 2, requis + (1 << 16)); continue; }
                    if (code != 0) throw new InvalidOperationException("Liste des programmes refusée par Windows : 0x" + code.ToString("X8"));
                    var r = new List<ProcessusVu>();
                    var p = t;
                    while (true)
                    {
                        var longueur = (ushort)Marshal.ReadInt16(p, 56);
                        var texte = Marshal.ReadIntPtr(p, 64);
                        r.Add(new ProcessusVu
                        {
                            Octets = Marshal.ReadInt64(p, 8),
                            Naissance = Marshal.ReadInt64(p, 32),
                            Parent = (int)Marshal.ReadInt64(p, 88),
                            Session = Marshal.ReadInt32(p, 100),
                            Nom = texte == IntPtr.Zero ? "" : Marshal.PtrToStringUni(texte, longueur / 2),
                            Id = (int)Marshal.ReadInt64(p, 80)
                        });
                        var suite = Marshal.ReadInt32(p, 0);
                        if (suite == 0) return r;
                        p = IntPtr.Add(p, suite);
                    }
                }
                finally { Marshal.FreeHGlobal(t); }
            }
        }

        public static List<FenetreVue> Fenetres()
        {
            var moi = Process.GetCurrentProcess().Id;
            var r = new List<FenetreVue>();
            Natif.EnumWindows((h, _) =>
            {
                const int Proprietaire = 4, StyleEtendu = -20, FenetreOutil = 0x80, Masquee = 14;
                if (!Natif.IsWindowVisible(h) || Natif.GetWindow(h, Proprietaire) != IntPtr.Zero) return true;
                if ((Natif.GetWindowLong(h, StyleEtendu) & FenetreOutil) != 0) return true;
                if (Natif.DwmGetWindowAttribute(h, Masquee, out var masquee, 4) == 0 && masquee != 0) return true;
                var titre = new StringBuilder(512);
                Natif.GetWindowText(h, titre, titre.Capacity);
                if (titre.Length == 0) return true;
                var classe = Classe(h);
                if (classe == "Progman" || classe == "WorkerW" || classe == "Shell_TrayWnd") return true;
                Natif.GetWindowThreadProcessId(h, out var pid);
                if (classe == "ApplicationFrameWindow") pid = VraiProcessus(h, pid);
                if (pid != moi) r.Add(new FenetreVue { Poignee = h, Processus = pid, Titre = titre.ToString() });
                return true;
            }, IntPtr.Zero);
            return r;
        }

        public static List<FenetreVue> FenetresDesNavigateurs()
        {
            if (Exemple) return new List<FenetreVue>();
            var n = new HashSet<int>(Processus().Where(p => Memoire.EstNavigateur(Memoire.Famille(p.Nom))).Select(p => p.Id));
            return Fenetres().Where(f => n.Contains(f.Processus)).ToList();
        }

        public static string Classe(IntPtr h)
        {
            var s = new StringBuilder(256);
            Natif.GetClassName(h, s, s.Capacity);
            return s.ToString();
        }

        /// <summary>Les applis du Microsoft Store sont dessinées dans un cadre qui appartient à un autre programme.</summary>
        private static int VraiProcessus(IntPtr cadre, int pid)
        {
            var vrai = pid;
            Natif.EnumChildWindows(cadre, (e, _) =>
            {
                Natif.GetWindowThreadProcessId(e, out var p);
                if (p == pid) return true;
                vrai = p;
                return false;
            }, IntPtr.Zero);
            return vrai;
        }

        /// <summary>
        /// Où se trouve un programme, demandé à Windows sans ouvrir le programme lui-même
        /// (là encore, pour ne pas gêner les anti-triches). Null si Windows ne répond pas.
        /// </summary>
        public static string Chemin(int pid)
        {
            const int CheminDuProcessus = 88, Place = 2048;
            var texte = Marshal.AllocHGlobal(Place);
            var demande = Marshal.AllocHGlobal(24);
            try
            {
                Marshal.WriteInt64(demande, 0, pid);
                Marshal.WriteInt64(demande, 8, (long)Place << 16); // longueur 0, place disponible
                Marshal.WriteIntPtr(demande, 16, texte);
                if (Natif.NtQuerySystemInformation(CheminDuProcessus, demande, 24, out _) != 0) return null;
                var c = Marshal.PtrToStringUni(texte, (ushort)Marshal.ReadInt16(demande, 8) / 2);
                foreach (var d in Disques())
                    if (c.StartsWith(d.Value + "\\", StringComparison.OrdinalIgnoreCase)) return d.Key + c.Substring(d.Value.Length);
                return null;
            }
            finally
            {
                Marshal.FreeHGlobal(texte);
                Marshal.FreeHGlobal(demande);
            }
        }

        private static Dictionary<string, string> disques;

        /// <summary>« C: » et son vrai nom, « \Device\HarddiskVolume3 ».</summary>
        private static Dictionary<string, string> Disques()
        {
            if (disques != null) return disques;
            var r = new Dictionary<string, string>();
            foreach (var l in Environment.GetLogicalDrives())
            {
                var s = new StringBuilder(512);
                if (Natif.QueryDosDevice(l.Substring(0, 2), s, s.Capacity) > 0) r[l.Substring(0, 2)] = s.ToString();
            }
            return disques = r;
        }

        public static string NomLisible(string famille, int pid, string sinon)
        {
            if (Noms.TryGetValue(famille, out var n)) return n;
            var c = Chemin(pid);
            var d = c == null || !File.Exists(c) ? null : FileVersionInfo.GetVersionInfo(c).FileDescription;
            return string.IsNullOrWhiteSpace(d) ? Programmes.SansAdresse(sinon) : Noms[famille] = d.Trim();
        }

        public static void Afficher(LogicielOuvert l)
        {
            var h = l.Fenetres[0].Poignee;
            if (Natif.IsIconic(h)) Natif.ShowWindowAsync(h, 9);
            Natif.SetForegroundWindow(h);
        }

        /// <summary>Demande poliment de fermer, comme la croix : le logiciel peut proposer d'enregistrer.</summary>
        public static void Fermer(LogicielOuvert l)
        {
            foreach (var f in l.Fenetres) Natif.PostMessage(f.Poignee, 0x0010, IntPtr.Zero, IntPtr.Zero);
        }

        public static bool EstFerme(LogicielOuvert l) =>
            l.Fenetres.All(f => !Natif.IsWindow(f.Poignee) || !Natif.IsWindowVisible(f.Poignee));

        /// <summary>Vrai si le logiciel n'a plus de fenêtre mais travaille encore derrière, comme Discord ou Steam.</summary>
        public static bool TourneEncore(LogicielOuvert l, out long octets)
        {
            octets = 0;
            if (l.Cible.Length > 0 || l.Processus == "explorer") return false;
            var p = Processus();
            var f = Memoire.Familles(p);
            octets = p.Where(x => f[x.Id] == l.Processus).Sum(x => x.Octets);
            return octets > 0;
        }

        private static List<LogicielOuvert> OuvertsExemple()
        {
            LogicielOuvert L(string p, string n, double go, int fenetres = 1) => new LogicielOuvert
            {
                Processus = p, Nom = n, Octets = (long)(go * (1L << 30)),
                Fenetres = Enumerable.Range(0, fenetres).Select(_ => new FenetreVue { Titre = n }).ToList()
            };
            var chrome = L("chrome", "Chrome", 1.8, 2);
            chrome.Sert.Add("Claude");
            var claude = L("chrome", "Claude", 0);
            claude.Cible = "web:https://claude.ai";
            claude.Dans = "Chrome";
            return new List<LogicielOuvert> { L("dofus", "Dofus", 2.1), chrome, claude, L("discord", "Discord", .5), L("spotify", "Spotify", .3) };
        }
    }
}
