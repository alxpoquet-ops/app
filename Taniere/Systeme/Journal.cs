using System;
using System.IO;

namespace Taniere.Systeme
{
    /// <summary>Un petit fichier texte local pour comprendre un problème. Rien n'est envoyé sur internet.</summary>
    internal static class Journal
    {
        public static readonly string Dossier = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Taniere");
        public static readonly string Fichier = Path.Combine(Dossier, "journal.txt");

        public static void Noter(string quoi, Exception e = null)
        {
            try
            {
                Directory.CreateDirectory(Dossier);
                if (File.Exists(Fichier) && new FileInfo(Fichier).Length > 500000) File.Delete(Fichier);
                File.AppendAllText(Fichier, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + quoi + (e == null ? "" : Environment.NewLine + e) + Environment.NewLine);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}
