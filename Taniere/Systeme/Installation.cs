using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Threading;
using Microsoft.Win32;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Range Tanière dans le dossier de la personne, sans mot de passe administrateur, avec ses raccourcis et une
    /// vraie ligne dans « Applications installées ». La désinstallation remet aussi les réglages de Windows.
    /// </summary>
    internal static class Installation
    {
        private const string Fiche = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Taniere";
        public static readonly string Dossier = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Taniere");
        public static readonly string Exe = Path.Combine(Dossier, "Taniere.exe");
        public static readonly string Moi = Assembly.GetExecutingAssembly().Location;
        public static string Version => Assembly.GetExecutingAssembly().GetName().Version.ToString(3);

        private static readonly string[] Raccourcis =
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Tanière.lnk"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Tanière.lnk")
        };

        public static bool Faite => !Ordinateur.Exemple && File.Exists(Exe);
        /// <summary>Vrai si cette Tanière est bien celle qui est installée.</summary>
        public static bool Ici => string.Equals(Moi, Exe, StringComparison.OrdinalIgnoreCase);
        /// <summary>Vrai si la version installée est plus ancienne que celle-ci.</summary>
        public static bool EnRetard => Faite && !Ici && Versions.PlusRecente(VersionDe(Moi), VersionDe(Exe));

        public static string VersionDe(string exe) => File.Exists(exe) ? FileVersionInfo.GetVersionInfo(exe).FileVersion : null;

        public static void Installer()
        {
            if (!Ici)
            {
                Directory.CreateDirectory(Dossier);
                var neuf = Exe + ".neuf";
                File.WriteAllBytes(neuf, File.ReadAllBytes(Moi));
                if (File.Exists(Exe)) File.Replace(neuf, Exe, null);
                else File.Move(neuf, Exe);
            }
            foreach (var r in Raccourcis) Raccourci(r);
            using (var k = Registry.CurrentUser.CreateSubKey(Fiche))
            {
                k.SetValue("DisplayName", "Tanière");
                k.SetValue("DisplayVersion", Version);
                k.SetValue("Publisher", "Tanière");
                k.SetValue("DisplayIcon", Exe);
                k.SetValue("InstallLocation", Dossier);
                k.SetValue("UninstallString", "\"" + Exe + "\" --desinstaller");
                k.SetValue("EstimatedSize", (int)(new FileInfo(Exe).Length / 1024), RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            // Une ancienne version s'ouvrait à l'allumage : la nouvelle prend sa place.
            if (Allumage.Demande) Allumage.Actif = true;
        }

        private static void Raccourci(string ou)
        {
            var r = (Natif.IRaccourci)new Natif.Raccourci();
            try
            {
                r.SetPath(Exe);
                r.SetWorkingDirectory(Dossier);
                r.SetDescription("Tes jeux et tes outils, en grand");
                ((IPersistFile)r).Save(ou, true);
            }
            finally { Marshal.ReleaseComObject(r); }
        }

        /// <summary>Rend la liste de ce qui n'a pas pu être remis ou effacé.</summary>
        public static List<string> Desinstaller(bool garderBoutons)
        {
            var restes = new List<string>();
            void Essayer(string quoi, Action faire)
            {
                try { faire(); }
                catch (Exception e) when (Registre.EstRefus(e)) { Journal.Noter("Désinstallation : " + quoi, e); restes.Add(quoi); }
            }
            var fichier = Path.Combine(Journal.Dossier, "reglages.json");
            Reglages reglages = null;
            Essayer("les réglages de Tanière", () => reglages = Reglages.Lire(fichier));
            if (reglages != null)
            {
                restes.AddRange(Registre.ToutRemettre(reglages).Select(c => c.Quoi));
                if (garderBoutons) Essayer("les réglages de Tanière", () => reglages.Ecrire(fichier));
            }
            Essayer("l’ouverture à l’allumage", () => Allumage.Actif = false);
            foreach (var r in Raccourcis) Essayer(Path.GetFileName(r), () => File.Delete(r));
            Essayer("la fiche dans Windows", () => Registry.CurrentUser.DeleteSubKeyTree(Fiche, false));
            // Windows interdit d'effacer un programme qui tourne, mais pas de le déplacer : il part avec les fichiers provisoires.
            if (Ici) Essayer(Exe, () => File.Move(Exe, Path.Combine(Path.GetTempPath(), "Taniere-" + Guid.NewGuid().ToString("N") + ".exe")));
            else Essayer(Exe, () => File.Delete(Exe));
            Essayer(Dossier, () => { if (Directory.Exists(Dossier) && !Directory.EnumerateFileSystemEntries(Dossier).Any()) Directory.Delete(Dossier); });
            if (!garderBoutons) EffacerDonnees(Essayer);
            return restes;
        }

        /// <summary>Seulement les fichiers que Tanière a écrits elle-même.</summary>
        private static void EffacerDonnees(Action<string, Action> essayer)
        {
            var d = Journal.Dossier;
            System.Runtime.ProfileOptimization.StartProfile(null); // sinon Windows réécrirait ses notes d'ouverture à la fermeture
            foreach (var n in new[] { "polices", "images" }.Select(n => Path.Combine(d, n)).Where(Directory.Exists))
            {
                foreach (var f in Directory.GetFiles(n).Where(f => f.EndsWith(".ttf") || f.EndsWith(".jpg"))) essayer(f, () => File.Delete(f));
                essayer(n, () => { if (!Directory.EnumerateFileSystemEntries(n).Any()) Directory.Delete(n); });
            }
            foreach (var f in new[] { "reglages.json", "reglages.json.abime", "reglages.json.tmp", "journal.txt", "applis.json", "ouverture" }) essayer(f, () => File.Delete(Path.Combine(d, f)));
            essayer(d, () => { if (Directory.Exists(d) && !Directory.EnumerateFileSystemEntries(d).Any()) Directory.Delete(d); });
        }

        /// <summary>L'autre Tanière qui tourne déjà, s'il y en a une : sa fenêtre et sa version.</summary>
        public static IntPtr Autre(out string version)
        {
            version = null;
            var h = Natif.FindWindow(null, "Tanière");
            if (h == IntPtr.Zero) return IntPtr.Zero;
            Natif.GetWindowThreadProcessId(h, out var pid);
            var chemin = Ordinateur.Chemin(pid);
            if (pid == Process.GetCurrentProcess().Id || chemin == null || !Path.GetFileName(chemin).StartsWith("Taniere", StringComparison.OrdinalIgnoreCase)) return IntPtr.Zero;
            version = VersionDe(chemin);
            return h;
        }

        /// <summary>Demande à l'autre Tanière de se fermer, comme la croix, et attend dix secondes au plus.</summary>
        public static bool FermerAutre(IntPtr h)
        {
            Natif.PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
            for (var i = 0; i < 40 && Natif.IsWindow(h); i++) Thread.Sleep(250);
            return !Natif.IsWindow(h);
        }
    }
}
