using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>Trouve, dessine et lance les logiciels installés.</summary>
    internal static class Logiciels
    {
        /// <summary>Tout ce que montre le menu Démarrer, plus les jeux Steam.</summary>
        public static Task<List<AppInstallee>> Installes()
        {
            var fin = new TaskCompletionSource<List<AppInstallee>>();
            var t = new Thread(() =>
            {
                try
                {
                    var r = MenuDemarrer();
                    var connus = new HashSet<string>(r.Select(a => Catalogue.Simplifier(a.Nom)));
                    r.AddRange(JeuxSteam().Where(j => connus.Add(Catalogue.Simplifier(j.Nom))));
                    fin.SetResult(r.Where(a => !Catalogue.EstDesinstalleur(a.Nom))
                        .OrderBy(a => a.Nom, StringComparer.CurrentCultureIgnoreCase).ToList());
                }
                catch (Exception e) { fin.SetException(e); }
            }) { IsBackground = true };
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            return fin.Task;
        }

        private static List<AppInstallee> MenuDemarrer()
        {
            var r = new List<AppInstallee>();
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application", true));
            dynamic dossier = shell.NameSpace((object)"shell:AppsFolder");
            if (dossier == null) return r;
            foreach (dynamic i in dossier.Items())
            {
                string nom = i.Name, id = i.Path;
                if (!string.IsNullOrWhiteSpace(nom) && !string.IsNullOrWhiteSpace(id))
                    r.Add(new AppInstallee { Nom = nom.Trim(), Cible = "app:" + id });
            }
            return r;
        }

        private static List<AppInstallee> JeuxSteam()
        {
            var r = new List<AppInstallee>();
            var racine = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string;
            if (string.IsNullOrEmpty(racine)) return r;
            try
            {
                var index = Path.Combine(racine, "steamapps", "libraryfolders.vdf");
                var libs = File.Exists(index) ? Steam.Bibliotheques(File.ReadAllText(index)) : new List<string> { racine };
                foreach (var d in libs.Select(l => Path.Combine(l, "steamapps")).Where(Directory.Exists))
                    foreach (var f in Directory.GetFiles(d, "appmanifest_*.acf"))
                    {
                        var j = Steam.Jeu(File.ReadAllText(f));
                        if (j != null) r.Add(j);
                    }
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Journal.Noter("Bibliothèque Steam illisible", e); }
            return r;
        }

        public static void Lancer(Entree e)
        {
            var i = e.Cible.IndexOf(':');
            var genre = i < 0 ? "" : e.Cible.Substring(0, i);
            var quoi = e.Cible.Substring(i + 1);
            switch (genre)
            {
                case "app": Demarrer("explorer.exe", "\"shell:AppsFolder\\" + quoi + "\""); break;
                case "steam": Demarrer("steam://rungameid/" + quoi, null); break;
                case "fichier": Demarrer(quoi, null, Path.GetDirectoryName(quoi)); break;
                case "dossier": Demarrer("explorer.exe", quoi.Length == 0 ? "shell:Personal" : "\"" + quoi + "\""); break;
                case "web":
                    var chrome = Chrome();
                    // Une fenêtre à part, sans onglets ni barre d'adresse, avec le compte Chrome habituel.
                    if (chrome != null && e.Nom != "Internet") Demarrer(chrome, "--app=" + quoi);
                    else Demarrer(quoi, null);
                    break;
                default: throw new InvalidOperationException("Bouton mal enregistré : " + e.Nom);
            }
        }

        public static void Demarrer(string quoi, string options, string dossier = null)
        {
            using (Process.Start(new ProcessStartInfo(quoi, options ?? "") { UseShellExecute = true, WorkingDirectory = dossier ?? "" })) { }
        }

        private static string Chrome()
        {
            const string Cle = @"\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe";
            foreach (var racine in new[] { "HKEY_CURRENT_USER", "HKEY_LOCAL_MACHINE" })
                if (Registry.GetValue(racine + Cle, null, null) is string c && File.Exists(c)) return c;
            return null;
        }

        /// <summary>L'icône d'origine du logiciel, ou null.</summary>
        public static Task<ImageSource> Image(string cible, int taille)
        {
            var nom = cible.StartsWith("app:") ? "shell:AppsFolder\\" + cible.Substring(4)
                : cible.StartsWith("fichier:") ? cible.Substring(8) : null;
            if (nom == null || Ordinateur.Exemple) return Task.FromResult<ImageSource>(null);
            return Task.Run<ImageSource>(() =>
            {
                try
                {
                    var f = Natif.SHCreateItemFromParsingName(nom, IntPtr.Zero, typeof(Natif.IFabriqueImage).GUID);
                    if (f.GetImage(new Natif.Dimensions { L = taille, H = taille }, 4, out var b) != 0) return null;
                    try
                    {
                        var s = Imaging.CreateBitmapSourceFromHBitmap(b, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                        s.Freeze();
                        return s;
                    }
                    finally { Natif.DeleteObject(b); }
                }
                catch (Exception e) when (e is COMException || e is FileNotFoundException || e is ArgumentException) { return null; }
            });
        }
    }
}
