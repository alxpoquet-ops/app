using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;

namespace Taniere.Core
{
    public enum Genre { Dossier, Photo, Video, Musique, Document, Archive, Programme, Autre }

    /// <summary>Un fichier ou un dossier, tel qu'on le montre.</summary>
    public sealed class Element
    {
        public string Chemin = "", Nom = "";
        public Genre Genre;
        public long Octets;
        public DateTime Date;
        public bool EstDossier => Genre == Genre.Dossier;
        /// <summary>Sans l'extension, sauf pour un programme : « facture.pdf.exe » doit se voir.</summary>
        public string NomCourt => EstDossier || Genre == Genre.Programme || Genre == Genre.Autre ? Nom : Path.GetFileNameWithoutExtension(Nom);
    }

    public static class Fichiers
    {
        private static readonly CultureInfo Fr = CultureInfo.GetCultureInfo("fr-FR");
        private static readonly Dictionary<string, Genre> Genres = Table(
            (Genre.Photo, ".jpg .jpeg .png .gif .bmp .webp .tif .tiff .heic .heif .avif .jfif .ico"),
            (Genre.Video, ".mp4 .mkv .avi .mov .wmv .m4v .webm .mpg .mpeg .3gp .ts .vob .flv"),
            (Genre.Musique, ".mp3 .flac .wav .m4a .aac .ogg .wma .opus"),
            (Genre.Document, ".pdf .doc .docx .odt .rtf .txt .xls .xlsx .ods .csv .ppt .pptx .odp .epub .md"),
            (Genre.Archive, ".zip .rar .7z .tar .gz .iso"),
            (Genre.Programme, ".exe .msi .bat .cmd .com .ps1 .vbs .js .scr .lnk .url .reg .jar .hta .msix .appx"));

        private static readonly HashSet<string> Caches = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "desktop.ini", "thumbs.db", "$recycle.bin", "system volume information", "@eadir", "#recycle", "lost+found" };

        private static Dictionary<string, Genre> Table(params (Genre g, string e)[] t) =>
            t.SelectMany(x => x.e.Split(' ').Select(e => new { e, x.g })).ToDictionary(x => x.e, x => x.g, StringComparer.OrdinalIgnoreCase);

        public static Genre GenreDe(string nom) => Genres.TryGetValue(Path.GetExtension(nom ?? ""), out var g) ? g : Genre.Autre;

        /// <summary>Les petits fichiers de rangement de Windows, des Mac et des NAS ne regardent personne.</summary>
        public static bool ACacher(string nom, FileAttributes a) =>
            (a & (FileAttributes.Hidden | FileAttributes.System)) != 0 || nom.StartsWith(".") || nom.StartsWith("~$") || Caches.Contains(nom);

        /// <summary>Les dossiers d'abord, par nom ; puis les fichiers, du plus récent au plus ancien ou par nom.</summary>
        public static List<Element> Ranger(IEnumerable<Element> tout, bool parDate)
        {
            var noms = Comparer<string>.Create(ComparerNoms);
            var e = tout.OrderBy(x => x.EstDossier ? 0 : 1);
            return (parDate ? e.ThenByDescending(x => x.EstDossier ? DateTime.MaxValue : x.Date).ThenBy(x => x.Nom, noms) : e.ThenBy(x => x.Nom, noms)).ToList();
        }

        /// <summary>« photo 2 » avant « photo 10 », sans tenir compte des accents ni des majuscules.</summary>
        public static int ComparerNoms(string a, string b)
        {
            int i = 0, j = 0;
            while (i < a.Length && j < b.Length)
            {
                var x = Morceau(a, ref i);
                var y = Morceau(b, ref j);
                int c;
                if (char.IsDigit(x[0]) && char.IsDigit(y[0]))
                {
                    x = x.TrimStart('0');
                    y = y.TrimStart('0');
                    c = x.Length != y.Length ? x.Length.CompareTo(y.Length) : string.CompareOrdinal(x, y);
                }
                else c = Fr.CompareInfo.Compare(x, y, CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace);
                if (c != 0) return c;
            }
            return (a.Length - i).CompareTo(b.Length - j);
        }

        private static string Morceau(string s, ref int i)
        {
            var debut = i;
            var chiffre = char.IsDigit(s[i]);
            while (i < s.Length && char.IsDigit(s[i]) == chiffre) i++;
            return s.Substring(debut, i - debut);
        }

        /// <summary>« 3 Mo · 12 mai », la date sans l'année quand c'est cette année.</summary>
        public static string Detail(Element e, DateTime maintenant)
        {
            if (e.EstDossier) return "Dossier";
            var d = e.Date.Date == maintenant.Date ? "aujourd’hui" : e.Date.Date == maintenant.Date.AddDays(-1) ? "hier"
                : (e.Date.Day == 1 ? "1er" : e.Date.Day.ToString()) + e.Date.ToString(e.Date.Year == maintenant.Year ? " MMM" : " MMM yyyy", Fr);
            var quoi = e.Genre == Genre.Programme ? "Programme" : e.Octets < 1000 << 10 ? (e.Octets + 1023) / 1024 + " Ko" : Memoire.Taille(e.Octets);
            return quoi + " · " + d;
        }

        /// <summary>Rend ce qui ne va pas dans un nom choisi à la main, ou null s'il est bon.</summary>
        public static string Refus(string nom)
        {
            var n = (nom ?? "").Trim();
            if (n.Length == 0) return "Il faut un nom";
            if (n.Length > 120) return "Ce nom est trop long";
            if (n.IndexOfAny("\\/:*?\"<>|".ToCharArray()) >= 0 || n.Any(char.IsControl)) return "Les signes \\ / : * ? \" < > | sont interdits";
            if (n.EndsWith(".")) return "Un nom ne finit pas par un point";
            var base0 = n.Split('.')[0].TrimEnd().ToUpperInvariant();
            if (base0 == "CON" || base0 == "PRN" || base0 == "AUX" || base0 == "NUL" || (base0.Length == 4 && (base0.StartsWith("COM") || base0.StartsWith("LPT")) && char.IsDigit(base0[3]))) return "Windows garde ce nom pour lui";
            return null;
        }

        /// <summary>Vrai si « dedans » est ce dossier ou se trouve à l'intérieur : on ne copie pas un dossier dans lui-même.</summary>
        public static bool Contient(string dossier, string dedans)
        {
            var d = dossier.TrimEnd('\\', '/');
            var x = dedans.TrimEnd('\\', '/');
            return x.Equals(d, StringComparison.OrdinalIgnoreCase) || x.StartsWith(d + "\\", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Remet d'aplomb une adresse tapée à la main : « grenier/photos » devient « \\grenier\photos ».
        /// Rend null si ce n'est ni un dossier de ce PC, ni un dossier partagé du réseau.
        /// </summary>
        public static string Adresse(string texte)
        {
            var t = (texte ?? "").Trim().Trim('"').Replace('/', '\\');
            if (t.StartsWith("smb:", StringComparison.OrdinalIgnoreCase)) t = t.Substring(4);
            if (t.Length == 0 || t.IndexOfAny("*?\"<>|".ToCharArray()) >= 0 || t.Any(char.IsControl)) return null;
            if (t.Length >= 2 && char.IsLetter(t[0]) && t[1] == ':')
                return t.IndexOf(':', 2) >= 0 || (t.Length > 2 && t[2] != '\\') ? null : t.Length == 2 ? t + "\\" : t;
            // Un dossier du réseau a toujours deux noms : la machine, puis le dossier partagé.
            var noms = t.Split('\\').Select(n => n.Trim()).Where(n => n.Length > 0).ToList();
            return t.IndexOf(':') >= 0 || noms.Count < 2 || noms.Any(n => n == "." || n == "..") ? null : "\\\\" + string.Join("\\", noms);
        }

        public static bool EstReseau(string chemin) => chemin.StartsWith("\\\\") && !chemin.StartsWith("\\\\?\\");
    }

    /// <summary>Un gros bouton de la page Fichiers : Photos, une clé USB, ou un dossier du NAS.</summary>
    [System.Runtime.Serialization.DataContract]
    public sealed class Endroit
    {
        [System.Runtime.Serialization.DataMember] public string Nom { get; set; }
        [System.Runtime.Serialization.DataMember] public string Chemin { get; set; }
        public string Icone { get; set; }
        /// <summary>Les photos se rangent par date, les papiers par nom.</summary>
        public bool ParDate { get; set; }
        public bool Ajoute { get; set; }
    }
}
