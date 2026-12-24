using System;
using System.Collections.Generic;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>Recherche tolérante : accents, majuscules, début de mot ou initiales (« lol »).</summary>
    public static class Recherche
    {
        private static readonly char[] Separateurs = { ' ', '-', ':', '.', '_', '\'', '(', ')' };

        /// <summary>Plus la note est petite, mieux c'est. -1 : ne correspond pas.</summary>
        public static int Note(string nom, string texte)
        {
            var n = Catalogue.Simplifier(nom);
            var t = Catalogue.Simplifier(texte);
            if (t.Length == 0) return 5;
            if (n == t) return 0;
            if (n.StartsWith(t, StringComparison.Ordinal)) return 1;
            var mots = n.Split(Separateurs, StringSplitOptions.RemoveEmptyEntries);
            if (mots.Any(m => m.StartsWith(t, StringComparison.Ordinal))) return 2;
            if (t.Length > 1 && string.Concat(mots.Select(m => m[0])) == t) return 2;
            if (n.Contains(t)) return 3;
            return t.Split(Separateurs, StringSplitOptions.RemoveEmptyEntries).All(n.Contains) && t.IndexOf(' ') > 0 ? 4 : -1;
        }

        /// <summary>Tous les mots tapés sont dans le nom du fichier, dans n'importe quel ordre. « *.pdf » marche comme dans l'Explorateur.</summary>
        public static bool DansLeNom(string nom, string texte)
        {
            var n = Catalogue.Simplifier(nom);
            var mots = Catalogue.Simplifier((texte ?? "").Replace('*', ' ')).Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            return mots.Length > 0 && mots.All(n.Contains);
        }

        public static List<T> Classer<T>(IEnumerable<T> choses, Func<T, string> nom, string texte) =>
            choses.Select(c => new { c, note = Catalogue.Note(nom(c), texte) }).Where(x => x.note >= 0)
                .OrderBy(x => x.note).Select(x => x.c).ToList();

        /// <summary>Rend une adresse complète si le texte ressemble à un site (« netflix.com »), sinon null.</summary>
        public static string Adresse(string texte)
        {
            var t = (texte ?? "").Trim();
            if (t.Length < 4 || t.IndexOf(' ') >= 0 || t.IndexOf('\\') >= 0 || t.IndexOf('@') >= 0 || t.IndexOf('"') >= 0) return null;
            if (t.IndexOf("://", StringComparison.Ordinal) < 0) t = "https://" + t;
            if (!Uri.TryCreate(t, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http")) return null;
            var points = u.Host.Split('.');
            // Une vraie terminaison de site n'a que des lettres : « 3.5 » ou « jeu.exe » ne sont pas des adresses.
            var fin = points[points.Length - 1];
            if (points.Length < 2 || fin.Length < 2 || fin == "exe" || fin == "lnk" || !fin.All(char.IsLetter) || points.Any(p => p.Length == 0)) return null;
            return u.AbsoluteUri;
        }

        /// <summary>Le nom parlant d'un site : « netflix » pour www.netflix.com, « gmail » pour mail.google.com.</summary>
        public static string NomDuSite(string adresse)
        {
            if (!Uri.TryCreate(adresse, UriKind.Absolute, out var u)) return "";
            var h = u.Host.ToLowerInvariant();
            switch (h)
            {
                case "mail.google.com": return "gmail";
                case "calendar.google.com": return "agenda";
                case "drive.google.com": return "drive";
                case "docs.google.com": return "docs";
                case "outlook.live.com": case "outlook.office.com": return "outlook";
            }
            var p = h.Split('.');
            if (p.Length < 2) return h;
            var i = p.Length - 2;
            // bbc.co.uk, gov.fr… : la partie parlante est une case plus tôt.
            if (i > 0 && (p[i] == "co" || p[i] == "com" || p[i] == "gouv" || p[i] == "org")) i--;
            return p[i];
        }
    }
}
