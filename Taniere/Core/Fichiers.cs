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
        /// <summary>Le dossier où il se trouve (résultat d'une recherche) ou d'où il vient (corbeille). Vide dans un dossier ordinaire.</summary>
        public string Ou = "";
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

        public static List<Element> Ranger(IEnumerable<Element> tout, bool parDate) => Ranger(tout, parDate ? Tri.Date : Tri.Nom);

        /// <summary>Les dossiers d'abord, par nom ; puis les fichiers : par nom, du plus récent au plus ancien, du plus gros au plus petit, ou par genre.</summary>
        public static List<Element> Ranger(IEnumerable<Element> tout, Tri tri)
        {
            var noms = Comparer<string>.Create(ComparerNoms);
            var e = tout.OrderBy(x => x.EstDossier ? 0 : 1);
            if (tri == Tri.Date) e = e.ThenByDescending(x => x.EstDossier ? DateTime.MaxValue : x.Date);
            else if (tri == Tri.Taille) e = e.ThenByDescending(x => x.Octets);
            else if (tri == Tri.Genre) e = e.ThenBy(x => (int)x.Genre).ThenBy(x => Path.GetExtension(x.Nom), StringComparer.OrdinalIgnoreCase);
            return e.ThenBy(x => x.Nom, noms).ToList();
        }

        /// <summary>« Photo », « Document PDF », « Fichier XYZ » : ce que c'est, en un mot.</summary>
        public static string Sorte(Element e)
        {
            var fin = Path.GetExtension(e.Nom).TrimStart('.').ToUpperInvariant();
            switch (e.Genre)
            {
                case Genre.Dossier: return "Dossier";
                case Genre.Photo: return "Photo";
                case Genre.Video: return "Vidéo";
                case Genre.Musique: return "Musique";
                case Genre.Programme: return fin == "LNK" || fin == "URL" ? "Raccourci" : "Programme";
                case Genre.Document: return "Document " + fin;
                case Genre.Archive: return "Archive " + fin;
                default: return fin.Length > 0 && fin.Length < 6 ? "Fichier " + fin : "Fichier";
            }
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
            // Une chose trouvée ailleurs : c'est où elle est qui compte.
            if (e.Ou.Length > 0) return Path.GetFileName(e.Ou.TrimEnd('\\')) is string ou && ou.Length > 0 ? "Dans " + ou : e.Ou;
            return e.EstDossier ? "Dossier" : e.Genre == Genre.Programme ? "Programme" : Poids(e.Octets) + " · " + Quand(e.Date, maintenant);
        }

        public static string Poids(long octets) => octets < 1000 << 10 ? (octets + 1023) / 1024 + " Ko" : Memoire.Taille(octets);

        public static string Quand(DateTime d, DateTime maintenant) => d.Date == maintenant.Date ? "aujourd’hui" : d.Date == maintenant.Date.AddDays(-1) ? "hier"
            : (d.Day == 1 ? "1er" : d.Day.ToString()) + d.ToString(d.Year == maintenant.Year ? " MMM" : " MMM yyyy", Fr);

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

        /// <summary>« photo.jpg » est déjà pris : « photo (2).jpg », puis « photo (3).jpg »…</summary>
        public static string NomLibre(string nom, Func<string, bool> pris)
        {
            if (!pris(nom)) return nom;
            var fin = Path.GetExtension(nom);
            var debut = nom.Substring(0, nom.Length - fin.Length);
            for (var i = 2; ; i++) if (!pris(debut + " (" + i + ")" + fin)) return debut + " (" + i + ")" + fin;
        }

        /// <summary>Le chemin parcouru depuis l'endroit choisi, sans le dossier affiché : Documents, puis Factures…</summary>
        public static List<KeyValuePair<string, string>> Miettes(string nomEndroit, string endroit, string ici)
        {
            var l = new List<KeyValuePair<string, string>>();
            for (var p = ici; !Contient(p, endroit) && Contient(endroit, p);)
            {
                p = Path.GetDirectoryName(p.TrimEnd('\\')) ?? endroit;
                l.Insert(0, new KeyValuePair<string, string>(Contient(p, endroit) ? nomEndroit : Path.GetFileName(p.TrimEnd('\\')), p));
            }
            return l;
        }

        /// <summary>L'endroit de la colonne de gauche qui contient ce dossier, le plus précis d'abord. Null s'il n'y en a pas.</summary>
        public static Endroit LePlusProche(IEnumerable<Endroit> endroits, string chemin) =>
            endroits.Where(e => !Endroit.EstSpecial(e.Chemin) && Contient(e.Chemin, chemin)).OrderByDescending(e => e.Chemin.TrimEnd('\\').Length).FirstOrDefault();

        /// <summary>Vrai si « dedans » est ce dossier ou se trouve à l'intérieur : on ne copie pas un dossier dans lui-même.</summary>
        public static bool Contient(string dossier, string dedans)
        {
            var d = dossier.TrimEnd('\\', '/');
            var x = dedans.TrimEnd('\\', '/');
            return x.Equals(d, StringComparison.OrdinalIgnoreCase) || x.StartsWith(d + "\\", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Le dossier qui contient ce fichier. « C: » pour ce qui est à la racine d'un disque.</summary>
        public static string Parent(string chemin)
        {
            var c = chemin.TrimEnd('\\');
            var i = c.LastIndexOf('\\');
            return i < 0 ? "" : c.Substring(0, i);
        }

        /// <summary>La lettre du disque. Sur le réseau, l'appareil et son dossier partagé.</summary>
        private static string Disque(string chemin) => EstReseau(chemin) ? string.Join("\\", chemin.TrimStart('\\').Split('\\').Take(2)) : chemin.Substring(0, Math.Min(2, chemin.Length));

        /// <summary>
        /// Ce que devient un fichier lâché sur un dossier, comme dans l'Explorateur : sur le même disque il change de place, ailleurs il est copié.
        /// Ctrl copie toujours, Maj déplace toujours.
        /// </summary>
        public static Lacher AuLacher(ICollection<string> quoi, string vers, bool ctrl, bool maj)
        {
            if (quoi.Count == 0 || quoi.Any(q => Contient(q, vers))) return Lacher.Rien; // jamais un dossier dans lui-même
            if (ctrl && !maj) return Lacher.Copier;
            if (quoi.All(q => Parent(q).Equals(vers.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))) return Lacher.Rien; // il y est déjà
            return maj || quoi.All(q => Disque(q).Equals(Disque(vers), StringComparison.OrdinalIgnoreCase)) ? Lacher.Deplacer : Lacher.Copier;
        }

        /// <summary>
        /// Remet d'aplomb une adresse tapée à la main : « grenier/photos » devient « \\grenier\photos ».
        /// Rend null si ce n'est ni un dossier de ce PC, ni un dossier partagé du réseau.
        /// </summary>
        public static string Adresse(string texte)
        {
            // « %appdata% » marche aussi, comme dans l'Explorateur.
            var t = Environment.ExpandEnvironmentVariables((texte ?? "").Trim().Trim('"')).Replace('/', '\\');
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

    public enum Tri { Nom, Date, Taille, Genre }
    public enum Lacher { Rien, Copier, Deplacer }

    /// <summary>
    /// Ce que Windows note pour chaque chose jetée : un petit fichier « $I… » avec sa taille, sa date et d'où elle vient.
    /// Le contenu est juste à côté, sous le même nom avec « $R… ».
    /// </summary>
    public static class Corbeille
    {
        /// <summary>Rend null si le fichier n'est pas une de ces notes.</summary>
        public static Element Lire(string note, byte[] contenu, bool dossier)
        {
            const int Entete = 24;
            if (contenu == null || contenu.Length < Entete + 4) return null;
            var version = BitConverter.ToInt64(contenu, 0);
            if (version != 1 && version != 2) return null;
            // Depuis Windows 10, la longueur du chemin est écrite devant lui. Avant, il occupait toujours 260 lettres.
            var debut = version == 2 ? Entete + 4 : Entete;
            var lettres = version == 2 ? BitConverter.ToInt32(contenu, Entete) : 260;
            if (lettres < 1 || lettres > 32768) return null;
            var origine = System.Text.Encoding.Unicode.GetString(contenu, debut, Math.Min(lettres * 2, (contenu.Length - debut) / 2 * 2)).Split('\0')[0];
            var nom = origine.Split('\\').Last();
            if (nom.Length == 0 || origine.Length <= nom.Length) return null;
            DateTime quand;
            try { quand = DateTime.FromFileTime(BitConverter.ToInt64(contenu, 16)); }
            catch (ArgumentOutOfRangeException) { return null; }
            return new Element { Nom = nom, Ou = origine.Substring(0, origine.Length - nom.Length - 1), Chemin = Contenu(note), Octets = BitConverter.ToInt64(contenu, 8), Date = quand, Genre = dossier ? Genre.Dossier : Fichiers.GenreDe(nom) };
        }

        /// <summary>« C:\$Recycle.Bin\S-1\$IABC.txt » est la note de « …\$RABC.txt », et l'inverse.</summary>
        public static string Contenu(string note) => Changer(note, "$I", "$R");
        public static string Note(string contenu) => Changer(contenu, "$R", "$I");

        private static string Changer(string chemin, string avant, string apres)
        {
            var i = chemin.LastIndexOf('\\') + 1;
            return chemin.Substring(i).StartsWith(avant, StringComparison.OrdinalIgnoreCase) ? chemin.Substring(0, i) + apres + chemin.Substring(i + 2) : chemin;
        }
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
        /// <summary>La place d'un disque, 0 si on ne la connaît pas.</summary>
        public long Total { get; set; }
        public long Libre { get; set; }
        /// <summary>Une clé qu'il vaut mieux « retirer » avant de la débrancher.</summary>
        public bool Amovible { get; set; }
        /// <summary>Le disque où Windows est installé.</summary>
        public bool Principal { get; set; }

        /// <summary>Les endroits qui ne sont pas des dossiers.</summary>
        public const string CePc = "pc:", LaCorbeille = "corbeille:", Recents = "recents:";
        public static bool EstSpecial(string chemin) => chemin == CePc || chemin == LaCorbeille || chemin == Recents;
    }
}
