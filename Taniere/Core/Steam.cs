using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace Taniere.Core
{
    /// <summary>Lit les petits fichiers texte de Steam, au format "clé" "valeur".</summary>
    public static class Steam
    {
        private static readonly Regex Paire = new Regex("^\\s*\"([^\"]+)\"\\s+\"((?:[^\"\\\\]|\\\\.)*)\"", RegexOptions.Multiline);

        public static List<string> Bibliotheques(string libraryfolders)
        {
            var r = new List<string>();
            foreach (Match m in Paire.Matches(libraryfolders))
                if (m.Groups[1].Value == "path") r.Add(m.Groups[2].Value.Replace("\\\\", "\\"));
            return r;
        }

        /// <summary>Rend null si le fichier ne décrit pas un vrai jeu.</summary>
        public static AppInstallee Jeu(string appmanifest)
        {
            string id = null, nom = null;
            foreach (Match m in Paire.Matches(appmanifest))
            {
                if (m.Groups[1].Value == "appid" && id == null) id = m.Groups[2].Value;
                if (m.Groups[1].Value == "name" && nom == null) nom = m.Groups[2].Value.Replace("\\\"", "\"");
            }
            if (id == null || nom == null || !Regex.IsMatch(id, "^[0-9]+$")) return null;
            if (nom.StartsWith("Steamworks") || nom.StartsWith("Steam Linux") || nom.StartsWith("Proton")) return null;
            return new AppInstallee { Nom = nom, Cible = "steam:" + id };
        }
    }
}
