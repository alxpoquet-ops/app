using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Security;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>Ce que l'Explorateur sait faire en plus : corbeille, récents, recherche, copier-coller, zip, propriétés, clé à retirer.</summary>
    internal static partial class Dossiers
    {
        public static bool Refuse(Exception e) =>
            e is IOException || e is UnauthorizedAccessException || e is SecurityException || e is ArgumentException || e is NotSupportedException || e is InvalidDataException;

        public static bool Existe(string chemin) => File.Exists(chemin) || Directory.Exists(chemin);

        // ---- Corbeille

        private static List<Element> Jetes()
        {
            if (Ordinateur.Exemple)
                return new List<Element>
                {
                    new Element { Nom = "Ancien CV.docx", Ou = @"C:\Users\Moi\Documents", Octets = 48000, Date = DateTime.Now.AddHours(-3), Genre = Genre.Document },
                    new Element { Nom = "Captures 2025", Ou = @"C:\Users\Moi\Pictures", Date = DateTime.Now.AddDays(-2), Genre = Genre.Dossier },
                    new Element { Nom = "Photo floue.jpg", Ou = @"C:\Users\Moi\Pictures", Octets = 2400000, Date = DateTime.Now.AddDays(-6), Genre = Genre.Photo }
                };
            string moi;
            using (var i = WindowsIdentity.GetCurrent()) moi = i.User.Value;
            var l = new List<Element>();
            foreach (var d in DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed || d.DriveType == DriveType.Removable))
                try
                {
                    var ou = Path.Combine(d.Name, "$Recycle.Bin", moi);
                    if (!d.IsReady || !Directory.Exists(ou)) continue;
                    foreach (var note in Directory.EnumerateFiles(ou, "$I*"))
                    {
                        var dossier = Directory.Exists(Corbeille.Contenu(note));
                        var e = dossier || File.Exists(Corbeille.Contenu(note)) ? Corbeille.Lire(note, File.ReadAllBytes(note), dossier) : null;
                        if (e != null) l.Add(e);
                    }
                }
                catch (Exception e) when (Refuse(e)) { Journal.Noter("Corbeille de " + d.Name, e); }
            return l.OrderByDescending(e => e.Date).ToList();
        }

        /// <summary>Remet une chose jetée là où elle était. Si son nom a été repris entre-temps, elle en reçoit un nouveau. Rend faux si Windows refuse.</summary>
        public static Task<bool> Restaurer(Element e) => Task.Run(() =>
        {
            try
            {
                Directory.CreateDirectory(e.Ou);
                var vers = Path.Combine(e.Ou, Fichiers.NomLibre(e.Nom, n => Existe(Path.Combine(e.Ou, n))));
                if (e.EstDossier) Directory.Move(e.Chemin, vers); else File.Move(e.Chemin, vers);
                File.Delete(Corbeille.Note(e.Chemin));
                return true;
            }
            catch (Exception x) when (Refuse(x)) { Journal.Noter("Remise en place de " + e.Nom, x); return false; }
        });

        /// <summary>Ressort de la corbeille ce qu'on vient d'y mettre. Rend faux s'il en manque.</summary>
        public static async Task<bool> Rattraper(IEnumerable<string> chemins)
        {
            var jetes = await Task.Run(() => Jetes()); // du plus récent au plus ancien : c'est bien le dernier jeté qui revient
            var tout = true;
            foreach (var c in chemins)
            {
                var e = jetes.FirstOrDefault(x => Path.Combine(x.Ou, x.Nom).Equals(c.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase));
                tout &= e != null && await Restaurer(e);
            }
            return tout;
        }

        // ---- Récents : la liste que Windows tient déjà

        private static List<Element> DerniersOuverts()
        {
            if (Ordinateur.Exemple) return Fichiers.Ranger(new[] { "Documents", "Photos" }.SelectMany(d => new DirectoryInfo(Path.Combine(Exemple, d)).EnumerateFiles().Take(5)).Select(f => Decrire(f, f.DirectoryName)), Tri.Date);
            const int Assez = 200, TailleInfos = 592, AttributDossier = 0x10;
            var l = new List<Element>();
            var vus = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var infos = Marshal.AllocHGlobal(TailleInfos);
            try
            {
                foreach (var f in new DirectoryInfo(Environment.GetFolderPath(Environment.SpecialFolder.Recent)).EnumerateFiles("*.lnk").OrderByDescending(f => f.LastWriteTime).Take(Assez))
                    try
                    {
                        var r = (Natif.IRaccourci)new Natif.Raccourci();
                        ((IPersistFile)r).Load(f.FullName, 0);
                        var s = new StringBuilder(1024);
                        Marshal.WriteInt32(infos, 0);
                        r.GetPath(s, s.Capacity, infos, 0);
                        var vers = s.ToString();
                        if (vers.Length < 4 || !vus.Add(vers)) continue;
                        // Un appareil du réseau éteint ferait attendre : on croit ce que dit le raccourci.
                        if (EstReseau(vers)) l.Add(new Element { Nom = Path.GetFileName(vers), Chemin = vers, Ou = Path.GetDirectoryName(vers), Date = f.LastWriteTime, Genre = (Marshal.ReadInt32(infos) & AttributDossier) != 0 ? Genre.Dossier : Fichiers.GenreDe(vers) });
                        else if (File.Exists(vers)) l.Add(Decrire(new FileInfo(vers), Path.GetDirectoryName(vers)));
                        else if (Directory.Exists(vers) && Path.GetDirectoryName(vers) != null) l.Add(Decrire(new DirectoryInfo(vers), Path.GetDirectoryName(vers)));
                    }
                    catch (Exception e) when (e is COMException || Refuse(e)) { }
            }
            finally { Marshal.FreeHGlobal(infos); }
            return l;
        }

        private static Element Decrire(FileSystemInfo f, string ou = "") => new Element
        {
            Chemin = f.FullName, Nom = f.Name, Date = f.LastWriteTime, Octets = f is FileInfo x ? x.Length : 0, Ou = ou,
            Genre = f is DirectoryInfo ? Genre.Dossier : Fichiers.GenreDe(f.Name)
        };

        /// <summary>Certains morceaux de Windows n'acceptent de travailler que sur un fil à eux.</summary>
        private static Task<T> SurSonFil<T>(Func<T> faire)
        {
            var fin = new TaskCompletionSource<T>();
            var t = new Thread(() => { try { fin.SetResult(faire()); } catch (Exception e) { fin.SetException(e); } }) { IsBackground = true };
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            return fin.Task;
        }

        // ---- Chercher

        public const int AssezTrouves = 400;

        /// <summary>
        /// Cherche dans ces dossiers et tous ceux qu'ils contiennent, du plus proche au plus profond.
        /// « vu » reçoit ce qui est déjà trouvé, deux ou trois fois par seconde.
        /// </summary>
        public static Task<List<Element>> Chercher(IEnumerable<string> departs, string texte, bool caches, CancellationToken arret, Action<List<Element>> vu) => Task.Run(() =>
        {
            var trouves = new List<Element>();
            var aVoir = new Queue<string>(departs);
            var vus = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var depuis = Stopwatch.StartNew();
            var dits = 0;
            while (aVoir.Count > 0 && trouves.Count < AssezTrouves && !arret.IsCancellationRequested)
            {
                var d = aVoir.Dequeue();
                if (!vus.Add(d.TrimEnd('\\'))) continue;
                try
                {
                    foreach (var f in new DirectoryInfo(d).EnumerateFileSystemInfos())
                    {
                        if (arret.IsCancellationRequested) break;
                        if (!caches && Fichiers.ACacher(f.Name, f.Attributes)) continue;
                        if (Recherche.DansLeNom(f.Name, texte)) trouves.Add(Decrire(f, d));
                        // Un dossier « renvoi » ferait tourner en rond.
                        if (f is DirectoryInfo && (f.Attributes & FileAttributes.ReparsePoint) == 0) aVoir.Enqueue(f.FullName);
                    }
                }
                catch (Exception e) when (Refuse(e)) { }
                if (trouves.Count == dits || depuis.ElapsedMilliseconds < 400) continue;
                dits = trouves.Count;
                vu(trouves.ToList());
                depuis.Restart();
            }
            return trouves;
        });

        /// <summary>La taille de tout ce qu'un dossier contient, et le nombre de fichiers.</summary>
        public static Task<KeyValuePair<long, int>> Peser(string dossier, CancellationToken arret) => Task.Run(() =>
        {
            long octets = 0;
            var nombre = 0;
            var aVoir = new Stack<string>(new[] { dossier });
            while (aVoir.Count > 0 && !arret.IsCancellationRequested)
                try
                {
                    foreach (var f in new DirectoryInfo(aVoir.Pop()).EnumerateFileSystemInfos())
                        if (f is FileInfo x) { octets += x.Length; nombre++; }
                        else if ((f.Attributes & FileAttributes.ReparsePoint) == 0) aVoir.Push(f.FullName);
                }
                catch (Exception e) when (Refuse(e)) { }
            return new KeyValuePair<long, int>(octets, nombre);
        });

        // ---- Copier-coller : le même presse-papiers que tout Windows

        private const string Intention = "Preferred DropEffect";

        public static bool Retenir(IEnumerable<string> chemins, bool couper)
        {
            const int Deplacer = 2, CopierOuLier = 5;
            var l = new StringCollection();
            l.AddRange(chemins.ToArray());
            var d = new DataObject();
            d.SetFileDropList(l);
            d.SetData(Intention, new MemoryStream(BitConverter.GetBytes(couper ? Deplacer : CopierOuLier)));
            return EssayerPressePapiers(() => Clipboard.SetDataObject(d, true));
        }

        /// <summary>Les fichiers copiés ou coupés, ici ou dans un autre logiciel. Vide s'il n'y en a pas.</summary>
        public static List<string> Retenus(out bool couper)
        {
            const int Deplacer = 2;
            var l = new List<string>();
            var coupe = false;
            EssayerPressePapiers(() =>
            {
                var d = Clipboard.GetDataObject();
                if (d == null || !d.GetDataPresent(DataFormats.FileDrop)) return;
                l.AddRange((string[])d.GetData(DataFormats.FileDrop) ?? new string[0]);
                if (d.GetData(Intention) is MemoryStream m) coupe = (m.ReadByte() & Deplacer) != 0;
            });
            couper = coupe;
            return l;
        }

        public static bool RetenirTexte(string t) => EssayerPressePapiers(() => Clipboard.SetDataObject(t, true));
        public static void Oublier() => EssayerPressePapiers(Clipboard.Clear);

        /// <summary>Un autre logiciel peut tenir le presse-papiers un court instant.</summary>
        private static bool EssayerPressePapiers(Action a)
        {
            try { a(); return true; }
            catch (Exception e) when (e is ExternalException || e is OutOfMemoryException) { Journal.Noter("Presse-papiers occupé", e); return false; }
        }

        public static Task<bool> Deplacer(IntPtr fenetre, IEnumerable<string> quoi, string vers) => Operer(fenetre, Annulable | SansQuestionDossier, o =>
        {
            var la = Element(vers);
            foreach (var q in quoi) o.MoveItem(Element(q), la, null, IntPtr.Zero);
        });

        // ---- Zip

        /// <summary>Rend le nom du fichier créé, ou null.</summary>
        public static Task<string> Compresser(List<string> quoi, string ou) => Task.Run(() =>
        {
            var nom = Fichiers.NomLibre((quoi.Count == 1 ? Directory.Exists(quoi[0]) ? Path.GetFileName(quoi[0]) : Path.GetFileNameWithoutExtension(quoi[0]) : "Archive") + ".zip", n => Existe(Path.Combine(ou, n)));
            var zip = Path.Combine(ou, nom);
            try
            {
                using (var z = ZipFile.Open(zip, ZipArchiveMode.Create)) foreach (var q in quoi) Ranger(z, q, Path.GetFileName(q));
                return nom;
            }
            catch (Exception e) when (Refuse(e))
            {
                Journal.Noter("Zip de " + string.Join(", ", quoi), e);
                try { File.Delete(zip); } catch (Exception x) when (Refuse(x)) { }
                return null;
            }
        });

        private static void Ranger(ZipArchive z, string chemin, string nom)
        {
            if (!Directory.Exists(chemin)) { z.CreateEntryFromFile(chemin, nom, CompressionLevel.Optimal); return; }
            if ((File.GetAttributes(chemin) & FileAttributes.ReparsePoint) != 0) return;
            z.CreateEntry(nom + "/"); // un dossier vide doit y être aussi
            foreach (var f in Directory.EnumerateFileSystemEntries(chemin)) Ranger(z, f, nom + "/" + Path.GetFileName(f));
        }

        /// <summary>Sort tout d'un zip dans un nouveau dossier du même nom. Rend ce nom, ou null.</summary>
        public static Task<string> Extraire(string zip) => Task.Run(() =>
        {
            var ou = Path.GetDirectoryName(zip);
            var nom = Fichiers.NomLibre(Path.GetFileNameWithoutExtension(zip), n => Existe(Path.Combine(ou, n)));
            try
            {
                ZipFile.ExtractToDirectory(zip, Path.Combine(ou, nom));
                return nom;
            }
            catch (Exception e) when (Refuse(e)) { Journal.Noter("Extraction de " + zip, e); return null; }
        });

        // ---- Les fenêtres de Windows

        public static void Proprietes(IntPtr fenetre, string chemin)
        {
            const uint UnFichier = 2;
            Natif.SHObjectProperties(fenetre, UnFichier, chemin, null);
        }

        public static void OuvrirAvec(IntPtr fenetre, string chemin)
        {
            const int Retenir = 1 | 2, PuisOuvrir = 4;
            var o = new Natif.OuvrirAvec { Fichier = chemin, Options = Retenir | PuisOuvrir };
            Natif.SHOpenWithDialog(fenetre, ref o);
        }

        public static bool SImprime(string chemin)
        {
            try { return new ProcessStartInfo(chemin).Verbs.Any(v => v.Equals("print", StringComparison.OrdinalIgnoreCase)); }
            catch (Exception e) when (Refuse(e)) { return false; }
        }

        // ---- Retirer une clé

        /// <summary>Finit d'écrire, puis lâche la clé : on peut alors la débrancher. Faux si un fichier est encore ouvert dessus.</summary>
        public static Task<bool> Retirer(string lettre) => Task.Run(() =>
        {
            const uint LireEcrire = 0xC0000000, Verrouiller = 0x90018, Demonter = 0x90020, Liberer = 0x2D4804, Ejecter = 0x2D4808;
            using (var h = Natif.CreateFile(@"\\.\" + lettre.TrimEnd('\\'), LireEcrire, 3, IntPtr.Zero, 3, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) { Journal.Noter("Clé " + lettre + " : refus " + Marshal.GetLastWin32Error()); return false; }
                bool Dire(uint quoi) => Natif.DeviceIoControl(h, quoi, IntPtr.Zero, 0, IntPtr.Zero, 0, out _, IntPtr.Zero);
                for (var i = 0; !Dire(Verrouiller); i++)
                {
                    if (i == 12) return false;
                    Thread.Sleep(250);
                }
                Dire(Demonter);
                var rien = Marshal.AllocHGlobal(1);
                try { Marshal.WriteByte(rien, 0); Natif.DeviceIoControl(h, Liberer, rien, 1, IntPtr.Zero, 0, out _, IntPtr.Zero); }
                finally { Marshal.FreeHGlobal(rien); }
                Dire(Ejecter);
                return true;
            }
        });
    }
}
