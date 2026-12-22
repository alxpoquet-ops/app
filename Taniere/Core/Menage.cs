using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>
    /// Vide les vieux fichiers provisoires. Ne suit jamais un raccourci de dossier : un lien posé là
    /// pourrait mener aux documents de la personne.
    /// </summary>
    public static class Menage
    {
        public sealed class Bilan { public long Octets; public int Fichiers; }

        /// <summary>Ce qui pourrait partir : les fichiers pas touchés depuis « avant ».</summary>
        public static Bilan Analyser(string dossier, DateTime avant)
        {
            var b = new Bilan();
            foreach (var f in Vieux(Verifier(dossier), avant))
            {
                b.Octets += f.Length;
                b.Fichiers++;
            }
            return b;
        }

        /// <summary>Efface ces fichiers et rend ce qui a vraiment été libéré. Un fichier utilisé est laissé en place.</summary>
        public static Bilan Vider(string dossier, DateTime avant)
        {
            var racine = Verifier(dossier);
            var b = new Bilan();
            foreach (var f in Vieux(racine, avant).ToList())
            {
                try
                {
                    var taille = f.Length;
                    f.Delete();
                    b.Octets += taille;
                    b.Fichiers++;
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
            }
            foreach (var d in SousDossiers(racine).OrderByDescending(d => d.FullName.Length).ToList())
            {
                try
                {
                    // Supprimer un fichier change la date du dossier : c'est sa naissance qui compte.
                    if (d.CreationTime < avant && !d.EnumerateFileSystemInfos().Any()) d.Delete();
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
            }
            return b;
        }

        private static DirectoryInfo Verifier(string dossier)
        {
            var d = new DirectoryInfo(Path.GetFullPath(dossier));
            if (!d.Name.Equals("Temp", StringComparison.OrdinalIgnoreCase) || d.Parent == null || d.Parent.Parent == null)
                throw new InvalidOperationException("Ce n’est pas un dossier de fichiers provisoires : " + dossier);
            return d;
        }

        private static IEnumerable<FileInfo> Vieux(DirectoryInfo racine, DateTime avant)
        {
            foreach (var d in new[] { racine }.Concat(SousDossiers(racine)))
            {
                FileInfo[] fichiers;
                try { fichiers = d.GetFiles(); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { continue; }
                foreach (var f in fichiers)
                    if ((f.Attributes & FileAttributes.ReparsePoint) == 0 && f.LastWriteTime < avant && f.CreationTime < avant) yield return f;
            }
        }

        private static IEnumerable<DirectoryInfo> SousDossiers(DirectoryInfo racine)
        {
            if ((racine.Attributes & FileAttributes.ReparsePoint) != 0) yield break;
            var pile = new Stack<DirectoryInfo>();
            pile.Push(racine);
            while (pile.Count > 0)
            {
                DirectoryInfo[] enfants;
                try { enfants = pile.Pop().GetDirectories(); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { continue; }
                foreach (var e in enfants)
                {
                    if ((e.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    pile.Push(e);
                    yield return e;
                }
            }
        }
    }
}
