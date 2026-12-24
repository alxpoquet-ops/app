using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security;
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
        private static List<AppInstallee> dernieres;
        private static DateTime lues;

        /// <summary>Tout ce que montre le menu Démarrer, plus les jeux des boutiques. La liste est gardée deux minutes.</summary>
        public static Task<List<AppInstallee>> Installes()
        {
            if (Ordinateur.Exemple) return Task.FromResult(Exemple());
            if (dernieres != null && DateTime.Now - lues < TimeSpan.FromMinutes(2)) return Task.FromResult(dernieres);
            var fin = new TaskCompletionSource<List<AppInstallee>>();
            var t = new Thread(() =>
            {
                try
                {
                    var menu = MenuDemarrer();
                    var r = JeuxDesBoutiques();
                    // Certains éditeurs ne disent pas comment ouvrir leur jeu : le menu Démarrer, lui, le sait.
                    foreach (var j in r.Where(j => j.Cible.Length == 0)) j.Cible = menu.FirstOrDefault(m => Catalogue.Simplifier(m.Nom) == Catalogue.Simplifier(j.Nom))?.Cible ?? "";
                    r.RemoveAll(j => j.Cible.Length == 0);
                    r.AddRange(JeuxDejaJoues(r));
                    var connus = new HashSet<string>(r.Select(a => Catalogue.Simplifier(a.Nom)));
                    r.AddRange(menu.Where(a => connus.Add(Catalogue.Simplifier(a.Nom))));
                    dernieres = r.Where(a => !Catalogue.EstDesinstalleur(a.Nom)).OrderBy(a => a.Nom, StringComparer.CurrentCultureIgnoreCase).ToList();
                    lues = DateTime.Now;
                    Retenir(dernieres);
                    fin.SetResult(dernieres);
                }
                catch (Exception e) { fin.SetException(e); }
            }) { IsBackground = true };
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            return fin.Task;
        }

        private static string Liste => Path.Combine(Journal.Dossier, "applis.json");
        private static DataContractJsonSerializer Format => new DataContractJsonSerializer(typeof(List<AppInstallee>));

        /// <summary>La liste de la dernière fois, pour montrer la page Applis sans attendre pendant qu'on la relit. Null au tout début.</summary>
        public static List<AppInstallee> DejaLues()
        {
            if (dernieres != null || Ordinateur.Exemple || !File.Exists(Liste)) return dernieres;
            try { using (var f = File.OpenRead(Liste)) return Format.ReadObject(f) as List<AppInstallee>; }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is SerializationException) { return null; }
        }

        private static void Retenir(List<AppInstallee> l)
        {
            using (var m = new MemoryStream())
            {
                Format.WriteObject(m, l);
                var o = m.ToArray();
                try
                {
                    if (File.Exists(Liste) && File.ReadAllBytes(Liste).SequenceEqual(o)) return;
                    Directory.CreateDirectory(Journal.Dossier);
                    File.WriteAllBytes(Liste, o);
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Journal.Noter("Liste des applis non gardée", e); }
            }
        }

        private static List<AppInstallee> MenuDemarrer()
        {
            const uint NomAffiche = 0, NomUnique = 0x80018001;
            var r = new List<AppInstallee>();
            var dossier = Natif.ElementDe("shell:AppsFolder", IntPtr.Zero, typeof(Natif.IElement).GUID);
            Marshal.ThrowExceptionForHR(dossier.BindToHandler(IntPtr.Zero, new Guid("94f60519-2850-4924-aa5a-d15e84868039"), typeof(Natif.IListeElements).GUID, out var o));
            var liste = (Natif.IListeElements)o;
            while (liste.Next(1, out var e, out var lus) == 0 && lus == 1)
            {
                if (e.GetDisplayName(NomAffiche, out var nom) == 0 && e.GetDisplayName(NomUnique, out var id) == 0 && !string.IsNullOrWhiteSpace(nom) && !string.IsNullOrWhiteSpace(id))
                    r.Add(new AppInstallee { Nom = nom.Trim(), Cible = "app:" + id });
                Marshal.ReleaseComObject(e);
            }
            Marshal.ReleaseComObject(liste);
            Marshal.ReleaseComObject(dossier);
            return r;
        }

        // ---- Les boutiques de jeux : chacune range la liste de ses jeux à sa façon

        private static List<AppInstallee> JeuxDesBoutiques()
        {
            var r = new List<AppInstallee>();
            foreach (var lire in new Func<IEnumerable<AppInstallee>>[] { JeuxSteam, JeuxEpic, JeuxGog, JeuxUbisoft, JeuxHoyo, JeuxEditeurs, JeuxXbox })
                try { r.AddRange(lire()); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is SecurityException) { Journal.Noter("Boutique illisible : " + lire.Method.Name, e); }
            return r.GroupBy(j => Catalogue.Simplifier(j.Nom)).Select(g => g.First()).ToList();
        }

        private static string DossierSteam => (Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string)?.Replace('/', '\\');

        /// <summary>Le numéro du jeu Steam en cours, ou 0.</summary>
        public static int JeuSteamEnCours => Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "RunningAppID", 0) as int? ?? 0;

        private static IEnumerable<AppInstallee> JeuxSteam()
        {
            var racine = DossierSteam;
            if (string.IsNullOrEmpty(racine)) return new AppInstallee[0];
            var index = Path.Combine(racine, "steamapps", "libraryfolders.vdf");
            var libs = File.Exists(index) ? Steam.Bibliotheques(File.ReadAllText(index)) : new List<string> { racine };
            return libs.Select(l => Path.Combine(l, "steamapps")).Where(Directory.Exists)
                .SelectMany(d => Directory.GetFiles(d, "appmanifest_*.acf")).Select(f => Steam.Jeu(File.ReadAllText(f))).Where(j => j != null).ToList();
        }

        private static IEnumerable<AppInstallee> JeuxEpic()
        {
            var d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Epic", "EpicGamesLauncher", "Data", "Manifests");
            return !Directory.Exists(d) ? new List<AppInstallee>() : Directory.GetFiles(d, "*.item").Select(f => Epic.Jeu(File.ReadAllText(f))).Where(j => j != null).ToList();
        }

        private static IEnumerable<AppInstallee> JeuxGog()
        {
            var r = new List<AppInstallee>();
            foreach (var k in SousCles(Registry.LocalMachine, @"SOFTWARE\WOW6432Node\GOG.com\Games"))
                using (k)
                    if (k.GetValue("gameName") is string nom && k.GetValue("exe") is string exe && string.IsNullOrEmpty(k.GetValue("dependsOn") as string) && File.Exists(exe))
                        r.Add(new AppInstallee { Nom = nom, Cible = "fichier:" + exe, Programme = exe, Boutique = true });
            return r;
        }

        private static IEnumerable<AppInstallee> JeuxUbisoft()
        {
            var r = new List<AppInstallee>();
            foreach (var k in SousCles(Registry.LocalMachine, @"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs"))
                using (k)
                {
                    var id = k.Name.Split('\\').Last();
                    if (!id.All(char.IsDigit) || !(k.GetValue("InstallDir") is string d)) continue;
                    var nom = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Uplay Install " + id, "DisplayName", null) as string;
                    r.Add(new AppInstallee { Nom = nom ?? d.TrimEnd('/', '\\').Split('/', '\\').Last(), Cible = "ubisoft:" + id, Boutique = true });
                }
            return r;
        }

        private static IEnumerable<AppInstallee> JeuxHoyo()
        {
            var dossiers = new List<string>();
            foreach (var version in SousCles(Registry.CurrentUser, @"Software\Cognosphere\HYP"))
                using (version)
                    foreach (var jeu in SousCles(version, null))
                        using (jeu) if (jeu.GetValue("GameInstallPath") is string d) dossiers.Add(d);
            var habituel = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "HoYoPlay", "games");
            if (Directory.Exists(habituel)) dossiers.AddRange(Directory.GetDirectories(habituel));
            return dossiers.Where(Directory.Exists)
                .Select(d => Hoyo.Jeu(d, Directory.GetFiles(d, "*.exe").Select(Path.GetFileNameWithoutExtension), Directory.GetDirectories(d).Select(Path.GetFileName))).Where(j => j != null).ToList();
        }

        /// <summary>Riot, EA, Blizzard, Rockstar, Amazon… : dans les « Applications installées » de Windows.</summary>
        private static IEnumerable<AppInstallee> JeuxEditeurs()
        {
            const string Liste = @"Microsoft\Windows\CurrentVersion\Uninstall";
            var r = new List<AppInstallee>();
            foreach (var (racine, chemin) in new[] { (Registry.CurrentUser, @"Software\" + Liste), (Registry.LocalMachine, @"SOFTWARE\" + Liste), (Registry.LocalMachine, @"SOFTWARE\WOW6432Node\" + Liste) })
                foreach (var k in SousCles(racine, chemin))
                    using (k)
                    {
                        string V(string nom) => k.GetValue(nom) as string;
                        if (V("DisplayName") == null || k.GetValue("SystemComponent") as int? == 1) continue;
                        var j = Editeurs.Jeu(k.Name.Split('\\').Last(), V("DisplayName"), V("Publisher"), V("UninstallString"), V("DisplayIcon"));
                        if (j == null) continue;
                        if (j.Programme.Length > 0 && !File.Exists(j.Programme)) { j.Programme = ""; j.Cible = ""; }
                        r.Add(j);
                    }
            return r;
        }

        private static IEnumerable<AppInstallee> JeuxXbox() =>
            DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady).Select(d => Path.Combine(d.Name, "XboxGames")).Where(Directory.Exists).SelectMany(Directory.GetDirectories)
                .Select(d => Path.Combine(d, "Content")).Where(d => File.Exists(Path.Combine(d, "MicrosoftGame.config")))
                .Select(d => Xbox.Jeu(File.ReadAllText(Path.Combine(d, "MicrosoftGame.config")), d)).Where(j => j != null).ToList();

        /// <summary>Les jeux que Windows a déjà vus tourner sur ce PC, sauf ceux qu'une boutique vient de donner.</summary>
        private static List<AppInstallee> JeuxDejaJoues(List<AppInstallee> connus)
        {
            var r = new List<AppInstallee>();
            var chez = connus.Where(j => j.Programme.Length > 0).Select(j => Path.GetDirectoryName(j.Programme) + "\\").ToList();
            var ailleurs = new[] { "\\steamapps\\", "\\windowsapps\\", "\\xboxgames\\", "\\riot games\\", "\\windows\\" };
            try
            {
                foreach (var k in SousCles(Registry.CurrentUser, @"System\GameConfigStore\Children"))
                    using (k)
                    {
                        if (!(k.GetValue("MatchedExeFullPath") is string exe) || !File.Exists(exe)) continue;
                        if (chez.Any(d => exe.StartsWith(d, StringComparison.OrdinalIgnoreCase)) || ailleurs.Any(a => exe.IndexOf(a, StringComparison.OrdinalIgnoreCase) >= 0)) continue;
                        var v = FileVersionInfo.GetVersionInfo(exe);
                        var j = DejaJoues.Jeu(exe, v.ProductName, v.FileDescription);
                        if (j != null) r.Add(j);
                    }
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is SecurityException) { Journal.Noter("Jeux déjà joués", e); }
            var noms = new HashSet<string>(connus.Select(j => Catalogue.Simplifier(j.Nom)));
            return r.Where(j => noms.Add(Catalogue.Simplifier(j.Nom))).ToList();
        }

        /// <summary>Le programme de Riot qui ouvre League of Legends et Valorant. Riot note lui-même où il est.</summary>
        private static string ClientRiot()
        {
            var note = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Riot Games", "RiotClientInstalls.json");
            var lu = File.Exists(note) ? System.Text.RegularExpressions.Regex.Match(File.ReadAllText(note), "\"rc_(?:default|live)\"\\s*:\\s*\"([^\"]+)\"").Groups[1].Value.Replace("\\\\", "\\").Replace('/', '\\') : "";
            return File.Exists(lu) ? lu : @"C:\Riot Games\Riot Client\RiotClientServices.exe";
        }

        private static IEnumerable<RegistryKey> SousCles(RegistryKey racine, string chemin)
        {
            using (var k = chemin == null ? null : racine.OpenSubKey(chemin))
            {
                var mere = chemin == null ? racine : k;
                if (mere == null) yield break;
                foreach (var n in mere.GetSubKeyNames())
                {
                    var s = mere.OpenSubKey(n);
                    if (s != null) yield return s;
                }
            }
        }

        // ---- Lancer

        public static void Lancer(Entree e)
        {
            var i = e.Cible.IndexOf(':');
            var genre = i < 0 ? "" : e.Cible.Substring(0, i);
            var quoi = e.Cible.Substring(i + 1);
            // Les applis du Store et les dossiers sont montrés par le bureau Windows : on le remet s'il a été coupé pour un jeu.
            if (e.EstDuStore || e.ParWindows || genre == "dossier") Bureau.Remettre();
            switch (genre)
            {
                case "app": Demarrer("shell:AppsFolder\\" + quoi, null); break;
                case "steam": Demarrer("steam://rungameid/" + quoi, null); break;
                case "epic": Demarrer(Epic.Adresse(quoi), null); break;
                case "ubisoft": Demarrer("uplay://launch/" + quoi + "/0", null); break;
                case "amazon": Demarrer("amazon-games://play/" + quoi, null); break;
                case "riot":
                    var riot = quoi.Split(':');
                    var client = ClientRiot();
                    Demarrer(client, "--launch-product=" + riot[0] + " --launch-patchline=" + (riot.Length > 1 ? riot[1] : "live"), Path.GetDirectoryName(client));
                    break;
                case "fichier": Demarrer(quoi, null, Path.GetDirectoryName(quoi)); break;
                case "dossier": Demarrer("explorer.exe", quoi.Length == 0 ? "shell:Personal" : "\"" + quoi + "\""); break;
                case "web": Site(quoi, e.Processus.Count == 0); break;
                default: throw new InvalidOperationException("Bouton mal enregistré : " + e.Nom);
            }
        }

        /// <summary>Ouvre un site, dans une fenêtre à part (sans onglets, avec le compte habituel du navigateur) ou dans le navigateur.</summary>
        public static void Site(string adresse, bool aPart)
        {
            // L'adresse devient une option du navigateur : on n'accepte qu'une vraie adresse, réécrite sans espace ni guillemet.
            if (!Uri.TryCreate(adresse, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http")) throw new InvalidOperationException("Adresse refusée : " + adresse);
            var chrome = Navigateur("chrome");
            var n = chrome ?? (aPart ? Navigateur("msedge") : null);
            if (n != null) Demarrer(n, (aPart ? "--app=" : "") + u.AbsoluteUri);
            else Demarrer(u.AbsoluteUri, null);
        }

        public static void Demarrer(string quoi, string options, string dossier = null)
        {
            using (Process.Start(new ProcessStartInfo(quoi, options ?? "") { UseShellExecute = true, WorkingDirectory = dossier ?? "" })) { }
        }

        /// <summary>Windows pose lui-même sa question de confirmation.</summary>
        public static void EnAdministrateur(AppInstallee a) =>
            EnAdministrateur(a.Programme.Length > 0 ? a.Programme : a.Cible.StartsWith("app:") ? "shell:AppsFolder\\" + a.Cible.Substring(4) : a.Cible.Substring(a.Cible.IndexOf(':') + 1));

        public static void EnAdministrateur(string programme) => Demander(programme, "runas");
        public static void Imprimer(string fichier) => Demander(fichier, "print");

        private static void Demander(string quoi, string verbe)
        {
            using (Process.Start(new ProcessStartInfo(quoi) { UseShellExecute = true, Verb = verbe })) { }
        }

        private static string Navigateur(string nom)
        {
            foreach (var racine in new[] { "HKEY_CURRENT_USER", "HKEY_LOCAL_MACHINE" })
                if (Registry.GetValue(racine + @"\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + nom + ".exe", null, null) is string c && File.Exists(c.Trim('"'))) return c.Trim('"');
            return null;
        }

        public static string PageReseau =>
            NetworkInterface.GetAllNetworkInterfaces().Any(n => n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211) ? "ms-settings:network-wifi" : "ms-settings:network";

        // ---- Images

        private static readonly ConcurrentDictionary<string, object> verrous = new ConcurrentDictionary<string, object>();

        /// <summary>
        /// L'icône d'origine du logiciel, ou null. Demandée deux fois en même temps, pour une tuile et pour l'affiche,
        /// Windows en rate une et rend une page blanche : pour un même fichier, c'est chacun son tour.
        /// </summary>
        public static Task<ImageSource> Icone(string cible, string programme, int taille)
        {
            var nom = cible.StartsWith("app:") ? "shell:AppsFolder\\" + cible.Substring(4) : cible.StartsWith("fichier:") ? cible.Substring(8) : programme;
            const int IconeSeule = 4;
            return string.IsNullOrEmpty(nom) || Ordinateur.Exemple ? Task.FromResult<ImageSource>(null) : Task.Run(() =>
            {
                lock (verrous.GetOrAdd(nom, _ => new object())) return ImageDeWindows(nom, taille, IconeSeule);
            });
        }

        private static readonly SemaphoreSlim troisALaFois = new SemaphoreSlim(3);

        /// <summary>L'aperçu d'un fichier, celui de l'Explorateur. « encore » dit s'il est toujours à l'écran : sinon, inutile de le calculer.</summary>
        public static async Task<ImageSource> Miniature(string chemin, int taille, Genre genre, Func<bool> encore)
        {
            await troisALaFois.WaitAsync();
            try { return encore() ? await Task.Run(() => Apercu(chemin, taille, genre)) : null; }
            finally { troisALaFois.Release(); }
        }

        private static ImageSource Apercu(string chemin, int taille, Genre genre)
        {
            const int SansIcone = 8;
            if (genre != Genre.Photo && genre != Genre.Video) return ImageDeWindows(chemin, taille, 0);
            var s = ImageDeWindows(chemin, taille, SansIcone);
            if (s != null || genre == Genre.Video) return s;
            // Un Windows réglé « pour les performances » ne prépare plus les vignettes : on lit la photo nous-mêmes,
            // sauf si elle est restée dans OneDrive, car il faudrait la télécharger en entier.
            const FileAttributes DansLeNuage = (FileAttributes)0x400000;
            try { return (File.GetAttributes(chemin) & DansLeNuage) != 0 ? null : Decoder(chemin, taille); }
            catch (Exception e) when (EstIllisible(e)) { return null; }
        }

        private static ImageSource ImageDeWindows(string nom, int taille, int options)
        {
            try
            {
                var f = Natif.SHCreateItemFromParsingName(nom, IntPtr.Zero, typeof(Natif.IFabriqueImage).GUID);
                if (f.GetImage(new Natif.Dimensions { L = taille, H = taille }, options, out var b) != 0) return null;
                try
                {
                    var s = Imaging.CreateBitmapSourceFromHBitmap(b, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                    s.Freeze();
                    return s;
                }
                finally { Natif.DeleteObject(b); }
            }
            catch (Exception e) when (e is COMException || e is IOException || e is ArgumentException || e is UnauthorizedAccessException) { return null; }
        }

        /// <summary>L'image choisie par la personne, sinon celle que Steam garde déjà sur le PC. Null s'il n'y en a pas.</summary>
        public static string Visuel(Entree e, bool grand)
        {
            try
            {
                if (e.Image.Length > 0) return File.Exists(e.Image) ? e.Image : null;
                return !e.Cible.StartsWith("steam:") ? null
                    : Steam.Image(DossierSteam, e.Cible.Substring(6), grand ? new[] { "library_hero.jpg" } : new[] { "header.jpg", "library_header.jpg", "library_600x900.jpg", "library_capsule.jpg" });
            }
            catch (Exception x) when (x is IOException || x is UnauthorizedAccessException) { return null; }
        }

        /// <summary>Lit une image à la taille utile seulement, pour ménager la mémoire. Rend null si le fichier n'est pas une image.</summary>
        public static Task<ImageSource> Photo(string chemin, int largeur) => Task.Run<ImageSource>(() =>
        {
            try { return Decoder(chemin, largeur); }
            catch (Exception e) when (EstIllisible(e)) { return null; }
        });

        private static BitmapImage Decoder(string chemin, int largeur)
        {
            using (var f = new FileStream(chemin, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                var cadre = BitmapFrame.Create(f, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None);
                var b = new BitmapImage();
                b.BeginInit();
                b.CacheOption = BitmapCacheOption.OnLoad;
                b.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
                b.DecodePixelWidth = Math.Min(cadre.PixelWidth, largeur);
                b.Rotation = Sens(cadre);
                f.Position = 0;
                b.StreamSource = f;
                b.EndInit();
                b.Freeze();
                return b;
            }
        }

        /// <summary>Un téléphone enregistre la photo couchée et note dans quel sens la tourner.</summary>
        private static Rotation Sens(BitmapFrame cadre)
        {
            const string Orientation = "System.Photo.Orientation";
            try
            {
                if (!(cadre.Metadata is BitmapMetadata m) || !m.ContainsQuery(Orientation)) return Rotation.Rotate0;
                switch (Convert.ToInt32(m.GetQuery(Orientation)))
                {
                    case 3: return Rotation.Rotate180;
                    case 6: return Rotation.Rotate90;
                    case 8: return Rotation.Rotate270;
                    default: return Rotation.Rotate0;
                }
            }
            catch (Exception e) when (EstIllisible(e)) { return Rotation.Rotate0; }
        }

        private static bool EstIllisible(Exception e) =>
            e is IOException || e is FormatException || e is NotSupportedException || e is ArgumentException || e is COMException || e is UnauthorizedAccessException || e is InvalidOperationException || e is OverflowException || e is OutOfMemoryException;

        private static readonly string DossierImages = Path.Combine(Journal.Dossier, "images");

        /// <summary>Garde une copie légère de l'image choisie : le bouton reste beau même si l'original est déplacé. Null si ce n'est pas une image.</summary>
        public static string GarderImage(string source)
        {
            try
            {
                Directory.CreateDirectory(DossierImages);
                var j = new JpegBitmapEncoder { QualityLevel = 88 };
                j.Frames.Add(BitmapFrame.Create(Decoder(source, 1920)));
                var chemin = Path.Combine(DossierImages, Guid.NewGuid().ToString("N") + ".jpg");
                using (var f = File.Create(chemin)) j.Save(f);
                return chemin;
            }
            catch (Exception e) when (EstIllisible(e)) { Journal.Noter("Image refusée : " + source, e); return null; }
        }

        /// <summary>Efface une copie faite par Tanière, jamais un fichier de la personne.</summary>
        public static void OublierImage(string chemin)
        {
            if (string.IsNullOrEmpty(chemin) || !string.Equals(Path.GetDirectoryName(chemin), DossierImages, StringComparison.OrdinalIgnoreCase)) return;
            try { File.Delete(chemin); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Journal.Noter("Image non effacée", e); }
        }

        private static List<AppInstallee> Exemple() =>
            new[] { "Ankama Launcher", "Bloc-notes", "Calculatrice", "Capture d’écran", "Discord", "Google Chrome", "Minecraft Launcher", "Paint", "Spotify", "Steam", "VLC media player" }
                .Select(n => new AppInstallee { Nom = n, Cible = "app:" + n })
                .Concat(new[] { "League of Legends", "Petit Planet", "Rocket League", "Stardew Valley", "Terraria" }.Select(n => new AppInstallee { Nom = n, Cible = "app:" + n, Boutique = true }))
                .OrderBy(a => a.Nom, StringComparer.CurrentCultureIgnoreCase).ToList();
    }
}
