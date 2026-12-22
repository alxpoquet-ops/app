using System;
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
        public static bool Exemple;

        private static readonly Dictionary<string, string> Noms = new Dictionary<string, string>
        {
            { "chrome", "Chrome" }, { "msedge", "Edge" }, { "firefox", "Firefox" }, { "discord", "Discord" }, { "claude", "Claude" },
            { "dofus", "Dofus" }, { "ankama launcher", "Ankama Launcher" }, { "steam", "Steam" }, { "leagueclient", "League of Legends" },
            { "league of legends", "League of Legends (partie)" }, { "minecraftlauncher", "Minecraft Launcher" }, { "javaw", "Minecraft (Java)" },
            { "minecraft.windows", "Minecraft" }, { "explorer", "Dossiers" }, { "spotify", "Spotify" }, { "systemsettings", "Paramètres Windows" }
        };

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

        public static List<LogicielOuvert> Ouverts()
        {
            if (Exemple) return OuvertsExemple();
            var r = Memoire.Regrouper(Processus(), Fenetres());
            foreach (var l in r) l.Nom = NomLisible(l);
            return r;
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

        private static string Classe(IntPtr h)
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

        private static string NomLisible(LogicielOuvert l)
        {
            if (Noms.TryGetValue(l.Processus, out var n)) return n;
            try
            {
                var h = Natif.OpenProcess(0x1000, false, l.Fenetres[0].Processus);
                if (h != IntPtr.Zero)
                {
                    try
                    {
                        var s = new StringBuilder(1024);
                        var t = s.Capacity;
                        if (Natif.QueryFullProcessImageName(h, 0, s, ref t))
                        {
                            var d = FileVersionInfo.GetVersionInfo(s.ToString()).FileDescription;
                            if (!string.IsNullOrWhiteSpace(d)) return Noms[l.Processus] = d.Trim();
                        }
                    }
                    finally { Natif.CloseHandle(h); }
                }
            }
            catch (FileNotFoundException) { }
            return l.Fenetres[0].Titre;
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

        private static List<LogicielOuvert> OuvertsExemple()
        {
            LogicielOuvert L(string p, string n, double go, int fenetres = 1) => new LogicielOuvert
            {
                Processus = p, Nom = n, Octets = (long)(go * (1L << 30)),
                Fenetres = Enumerable.Range(0, fenetres).Select(_ => new FenetreVue { Titre = n }).ToList()
            };
            return new List<LogicielOuvert> { L("dofus", "Dofus", 2.1), L("chrome", "Chrome", 1.4, 2), L("discord", "Discord", .5), L("claude", "Claude", .4), L("spotify", "Spotify", .3) };
        }
    }
}
