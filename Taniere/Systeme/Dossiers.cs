using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>Les fichiers de la personne, sur ce PC, une clé USB ou le NAS. Un NAS éteint ne bloque jamais l'écran.</summary>
    internal static partial class Dossiers
    {
        /// <summary>Dossier d'essai des captures d'écran.</summary>
        public static readonly string Exemple = Path.Combine(Path.GetTempPath(), "taniere-exemple");

        public static List<Endroit> Habituels(Reglages r)
        {
            string C(string exemple, Environment.SpecialFolder d) => Ordinateur.Exemple ? Path.Combine(Exemple, exemple) : Environment.GetFolderPath(d);
            var l = new List<Endroit>
            {
                new Endroit { Nom = "Photos", Icone = "photo", Chemin = C("Photos", Environment.SpecialFolder.MyPictures), ParDate = true },
                new Endroit { Nom = "Vidéos", Icone = "video", Chemin = C("Vidéos", Environment.SpecialFolder.MyVideos), ParDate = true },
                new Endroit { Nom = "Musique", Icone = "note", Chemin = C("Musique", Environment.SpecialFolder.MyMusic) },
                new Endroit { Nom = "Documents", Icone = "papier", Chemin = C("Documents", Environment.SpecialFolder.MyDocuments) },
                new Endroit { Nom = "Téléchargements", Icone = "telecharger", Chemin = Telechargements(), ParDate = true },
                new Endroit { Nom = "Bureau", Icone = "ecran", Chemin = C("Bureau", Environment.SpecialFolder.DesktopDirectory) }
            };
            var nuage = Ordinateur.Exemple ? null : Environment.GetEnvironmentVariable("OneDrive");
            if (!string.IsNullOrEmpty(nuage) && Directory.Exists(nuage)) l.Add(new Endroit { Nom = "OneDrive", Icone = "nuage", Chemin = nuage });
            l.RemoveAll(e => string.IsNullOrEmpty(e.Chemin));
            l.AddRange(r.Endroits.Select(e => new Endroit { Nom = e.Nom, Chemin = e.Chemin, Icone = "grenier", Ajoute = true }));
            return l;
        }

        private static string Telechargements()
        {
            if (Ordinateur.Exemple) return Path.Combine(Exemple, "Téléchargements");
            return Natif.SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out var c) == 0 ? c : null;
        }

        /// <summary>Tous les disques, comme dans « Ce PC » : celui de Windows, les clés USB, les DVD et les lecteurs du réseau.</summary>
        public static async Task<List<Endroit>> Disques()
        {
            if (Ordinateur.Exemple)
                return new List<Endroit>
                {
                    new Endroit { Nom = "Disque de Windows (C:)", Icone = "disque", Chemin = Exemple, Principal = true, Total = 237L << 30, Libre = 96L << 30 },
                    new Endroit { Nom = "Clé USB (E:)", Icone = "cle", Chemin = Path.Combine(Exemple, "Clé"), Amovible = true, Total = 29L << 30, Libre = 21L << 30 }
                };
            var systeme = Path.GetPathRoot(Environment.SystemDirectory);
            var lectures = DriveInfo.GetDrives().Where(d => d.DriveType != DriveType.NoRootDirectory).Select(d => Task.Run(() =>
            {
                try
                {
                    if (!d.IsReady) return null;
                    var nom = d.VolumeLabel.Trim();
                    var usb = d.DriveType == DriveType.Removable;
                    var principal = d.Name.Equals(systeme, StringComparison.OrdinalIgnoreCase);
                    return new Endroit
                    {
                        Nom = (nom.Length > 0 ? nom : principal ? "Disque de Windows" : usb ? "Clé USB" : d.DriveType == DriveType.CDRom ? "DVD" : "Disque") + " (" + d.Name.TrimEnd('\\') + ")", Chemin = d.Name,
                        Icone = usb ? "cle" : d.DriveType == DriveType.Network ? "grenier" : "disque", Amovible = usb, Principal = principal, Total = d.TotalSize, Libre = d.AvailableFreeSpace
                    };
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return null; }
            })).ToList();
            // Un lecteur du réseau éteint peut faire attendre très longtemps : on affiche ceux qui ont répondu.
            await Task.WhenAny(Task.WhenAll(lectures), Task.Delay(4000));
            return lectures.Where(t => t.Status == TaskStatus.RanToCompletion && t.Result != null).Select(t => t.Result).ToList();
        }

        /// <summary>Un dossier partagé, tapé en entier ou branché sur une lettre comme Z:.</summary>
        public static bool EstReseau(string chemin) =>
            Fichiers.EstReseau(chemin) || (chemin.Length > 1 && chemin[1] == ':' && new DriveInfo(chemin.Substring(0, 2)).DriveType == DriveType.Network);

        /// <summary>Lève TimeoutException si l'endroit ne répond pas en dix secondes.</summary>
        public static async Task<List<Element>> Lire(string chemin, Tri tri, bool caches = false)
        {
            var lecture = chemin == Endroit.LaCorbeille ? Task.Run(() => Jetes()) : chemin == Endroit.Recents ? SurSonFil(DerniersOuverts)
                : Task.Run(() => Fichiers.Ranger(new DirectoryInfo(chemin).EnumerateFileSystemInfos().Where(f => caches || !Fichiers.ACacher(f.Name, f.Attributes)).Select(f => Decrire(f)), tri));
            if (await Task.WhenAny(lecture, Task.Delay(10000)) == lecture) return await lecture;
            _ = lecture.ContinueWith(t => t.Exception, TaskContinuationOptions.OnlyOnFaulted);
            throw new TimeoutException();
        }

        /// <summary>
        /// Demande l'accès à un dossier du réseau. Windows affiche sa propre fenêtre de mot de passe s'il en faut un.
        /// Rend 0 si c'est ouvert, sinon le numéro du refus (1223 : la personne a annulé).
        /// </summary>
        public static Task<int> Connecter(IntPtr fenetre, string chemin) => Task.Run(() =>
        {
            const int Disque = 1, AvecQuestion = 8;
            // Le mot de passe vaut pour le partage entier : \\grenier\photos, pas \\grenier\photos\2024.
            var r = new Natif.RessourceReseau { Genre = Disque, Distant = "\\\\" + string.Join("\\", chemin.TrimStart('\\').Split('\\').Take(2)) };
            return Natif.WNetUseConnection(fenetre, ref r, null, null, AvecQuestion, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        });

        /// <summary>La fenêtre de Windows pour choisir un dossier. Rend null si la personne annule.</summary>
        public static string Choisir(IntPtr parent, string titre)
        {
            const uint Dossiers = 0x20, VraisFichiers = 0x40, Existe = 0x800, CheminComplet = 0x80058000;
            var d = (Natif.IChoixFichier)new Natif.ChoixFichier();
            try
            {
                d.SetOptions(Dossiers | VraisFichiers | Existe);
                d.SetTitle(titre);
                if (d.Show(parent) != 0) return null;
                d.GetResult(out var e);
                return e.GetDisplayName(CheminComplet, out var chemin) == 0 ? chemin : null;
            }
            finally { Marshal.ReleaseComObject(d); }
        }

        // ---- Copier, renommer, supprimer : Windows fait le travail, avec sa barre de progression et ses questions

        private const uint SansQuestionDossier = 0x200, Annulable = 0x40, SansQuestion = 0x10, NouveauNom = 0x8, PrevenirSiDefinitif = 0x4000, VersCorbeille = 0x80000;

        /// <summary>Dans le même dossier, Windows donne un nouveau nom à la copie.</summary>
        public static Task<bool> Copier(IntPtr fenetre, IEnumerable<string> quoi, string vers) => Operer(fenetre, Annulable | SansQuestionDossier | (quoi.Any(q => Fichiers.Contient(Path.GetDirectoryName(q.TrimEnd('\\')) ?? "", vers) && Fichiers.Contient(vers, Path.GetDirectoryName(q.TrimEnd('\\')) ?? "")) ? NouveauNom : 0), o =>
        {
            var la = Element(vers);
            foreach (var q in quoi) o.CopyItem(Element(q), la, null, IntPtr.Zero);
        });

        /// <summary>À la corbeille quand elle existe. Sinon (réseau, certaines clés), Windows prévient que c'est définitif.</summary>
        public static Task<bool> Supprimer(IntPtr fenetre, IEnumerable<string> quoi) => Operer(fenetre, Annulable | SansQuestion | PrevenirSiDefinitif | VersCorbeille, o =>
        {
            foreach (var q in quoi) o.DeleteItem(Element(q), IntPtr.Zero);
        });

        public static Task<bool> Renommer(IntPtr fenetre, string quoi, string nom) => Operer(fenetre, Annulable, o => o.RenameItem(Element(quoi), nom, IntPtr.Zero));

        private static Natif.IElement Element(string chemin) => Natif.ElementDe(chemin, IntPtr.Zero, typeof(Natif.IElement).GUID);

        /// <summary>Rend faux si la personne a annulé ou si quelque chose n'a pas pu être fait (Windows l'a déjà expliqué).</summary>
        private static Task<bool> Operer(IntPtr fenetre, uint options, Action<Natif.IOperation> preparer)
        {
            var fin = new TaskCompletionSource<bool>();
            var t = new Thread(() =>
            {
                try
                {
                    var o = (Natif.IOperation)new Natif.Operation();
                    o.SetOwnerWindow(fenetre);
                    o.SetOperationFlags(options);
                    preparer(o);
                    var code = o.PerformOperations();
                    o.GetAnyOperationsAborted(out var annule);
                    fin.SetResult(code == 0 && !annule);
                }
                catch (Exception e) when (e is COMException || e is IOException || e is UnauthorizedAccessException || e is ArgumentException)
                {
                    Journal.Noter("Opération sur des fichiers", e);
                    fin.SetResult(false);
                }
                catch (Exception e) { fin.SetException(e); }
            }) { IsBackground = false }; // une copie en cours finit même si on quitte Tanière
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            return fin.Task;
        }
    }
}
