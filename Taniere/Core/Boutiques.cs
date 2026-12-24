using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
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
            long quand = 0;
            foreach (Match m in Paire.Matches(appmanifest))
            {
                var v = m.Groups[2].Value;
                switch (m.Groups[1].Value.ToLowerInvariant())
                {
                    case "appid": id = id ?? v; break;
                    case "name": nom = nom ?? v.Replace("\\\"", "\""); break;
                    case "lastplayed": if (quand == 0) long.TryParse(v, out quand); break;
                }
            }
            if (id == null || nom == null || !Regex.IsMatch(id, "^[0-9]+$")) return null;
            if (nom.StartsWith("Steamworks") || nom.StartsWith("Steam Linux") || nom.StartsWith("Proton")) return null;
            return new AppInstallee { Nom = nom, Cible = "steam:" + id, DernierLancement = quand, Boutique = true };
        }

        /// <summary>
        /// Les images que Steam garde déjà sur le PC : « library_hero.jpg » (grande) ou « library_600x900.jpg » (jaquette).
        /// Leur rangement a changé plusieurs fois, on regarde les trois.
        /// </summary>
        public static string Image(string dossierSteam, string id, params string[] noms)
        {
            if (string.IsNullOrEmpty(dossierSteam) || !Regex.IsMatch(id ?? "", "^[0-9]+$")) return null;
            var cache = Path.Combine(dossierSteam, "appcache", "librarycache");
            var propre = Path.Combine(cache, id);
            foreach (var n in noms)
            {
                var ancien = Path.Combine(cache, id + "_" + n);
                if (File.Exists(ancien)) return ancien;
                if (!Directory.Exists(propre)) continue;
                var direct = Path.Combine(propre, n);
                if (File.Exists(direct)) return direct;
                var plusBas = Directory.GetDirectories(propre).Select(d => Path.Combine(d, n)).FirstOrDefault(File.Exists);
                if (plusBas != null) return plusBas;
            }
            return null;
        }
    }

    /// <summary>HoYoPlay ne note que le dossier de chaque jeu : son programme et son nom se lisent dedans.</summary>
    public static class Hoyo
    {
        private static readonly Dictionary<string, string> Connus = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "PetitPlanet", "Petit Planet" }, { "GenshinImpact", "Genshin Impact" }, { "StarRail", "Honkai: Star Rail" }, { "ZenlessZoneZero", "Zenless Zone Zero" }
        };
        private static readonly Regex Annexe = new Regex("crash|unins|install|setup|update|launcher|helper|report", RegexOptions.IgnoreCase);

        /// <summary>Reçoit le dossier du jeu, ses programmes sans « .exe » et ses sous-dossiers. Rend null si rien n'y ressemble à un jeu.</summary>
        public static AppInstallee Jeu(string dossier, IEnumerable<string> programmes, IEnumerable<string> sousDossiers)
        {
            dossier = dossier.TrimEnd('\\', '/');
            var range = dossier.Split('\\', '/').Last();
            var donnees = new HashSet<string>(sousDossiers, StringComparer.OrdinalIgnoreCase);
            // À côté d'un jeu, son dossier de données porte souvent le même nom. Les programmes annexes n'en ont pas.
            var exe = programmes.Where(p => !Annexe.IsMatch(p)).OrderByDescending(Connus.ContainsKey).ThenByDescending(p => donnees.Contains(p + "_Data") || donnees.Contains(p)).FirstOrDefault();
            if (exe == null) return null;
            var colle = Regex.Replace(exe + range, "\\W", "");
            var nom = Connus.Where(c => colle.IndexOf(c.Key, StringComparison.OrdinalIgnoreCase) >= 0).Select(c => c.Value).FirstOrDefault() ?? Regex.Replace(range, "\\s*games?$", "", RegexOptions.IgnoreCase);
            var chemin = dossier + "\\" + exe + ".exe";
            return new AppInstallee { Nom = nom.Length > 0 ? nom : exe, Cible = "fichier:" + chemin, Programme = chemin, Boutique = true };
        }
    }

    /// <summary>Lit les fiches de jeux d'Epic Games.</summary>
    public static class Epic
    {
        [DataContract]
        private sealed class Fiche
        {
            [DataMember] public string DisplayName { get; set; }
            [DataMember] public string AppName { get; set; }
            [DataMember] public string MainGameAppName { get; set; }
            [DataMember] public string InstallLocation { get; set; }
            [DataMember] public string LaunchExecutable { get; set; }
            [DataMember] public string CatalogNamespace { get; set; }
            [DataMember] public string CatalogItemId { get; set; }
            [DataMember(Name = "bIsIncompleteInstall")] public bool Incomplet { get; set; }
            [DataMember] public string[] AppCategories { get; set; }
        }

        private static readonly Regex Propre = new Regex("^[A-Za-z0-9_.\\-]+$");

        /// <summary>Rend null si la fiche est abîmée, incomplète, ou décrit un ajout plutôt qu'un jeu.</summary>
        public static AppInstallee Jeu(string json)
        {
            Fiche f;
            try
            {
                using (var m = new MemoryStream(Encoding.UTF8.GetBytes(json)))
                    f = (Fiche)new DataContractJsonSerializer(typeof(Fiche)).ReadObject(m);
            }
            catch (Exception e) when (e is SerializationException || e is FormatException || e is InvalidCastException) { return null; }
            if (f == null || f.Incomplet || string.IsNullOrWhiteSpace(f.DisplayName)) return null;
            // Ces trois morceaux finissent dans une adresse : on refuse tout caractère inattendu.
            if (!Propre.IsMatch(f.AppName ?? "") || !Propre.IsMatch(f.CatalogNamespace ?? "") || !Propre.IsMatch(f.CatalogItemId ?? "")) return null;
            if (!string.IsNullOrEmpty(f.MainGameAppName) && f.MainGameAppName != f.AppName) return null;
            if (f.AppCategories != null && !f.AppCategories.Contains("games")) return null;
            return new AppInstallee { Nom = f.DisplayName.Trim(), Cible = "epic:" + f.CatalogNamespace + ":" + f.CatalogItemId + ":" + f.AppName, Boutique = true, Programme = Exe(f) };
        }

        private static string Exe(Fiche f)
        {
            var exe = (f.LaunchExecutable ?? "").Replace('/', '\\').TrimStart('\\');
            return string.IsNullOrEmpty(f.InstallLocation) || !exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? ""
                : f.InstallLocation.Replace('/', '\\').TrimEnd('\\') + "\\" + exe;
        }

        public static string Adresse(string cible) =>
            "com.epicgames.launcher://apps/" + cible.Replace(":", "%3A") + "?action=launch&silent=true";
    }

    /// <summary>
    /// Riot, EA, Blizzard, Rockstar, Amazon… ne tiennent pas de liste lisible de leurs jeux.
    /// Windows, lui, les connaît tous : ils sont dans ses « Applications installées », avec le nom de leur éditeur.
    /// </summary>
    public static class Editeurs
    {
        private static readonly Regex DeJeux = new Regex(@"^(riot games|electronic arts|ea swiss|blizzard|activision|rockstar|ankama|mojang|bethesda|zenimax|2k\b|take-two|square enix|bandai namco|cd projekt|ubisoft|capcom|sega\b|konami|warner bros|thq|focus (home|entertainment)|paradox|gaijin|wargaming|krafton|nexon|ncsoft|pearl abyss|smilegate|kakao games|gameforge|grinding gear|digital extremes|hi-rez|psyonix|facepunch|innersloth|supercell|cognosphere|mihoyo|hoyoverse|kuro games|hypergryph|level infinite|garena|roblox|microsoft studios|xbox game studios|devolver|annapurna|larian|re-logic|concernedape|hello games|studio wildcard|bohemia|tinybuild|motion twin|dontnod|asobo|nacon|amplitude studios|quantic dream|arkane)", RegexOptions.IgnoreCase);
        private static readonly Regex Annexe = new Regex(@"launcher|vanguard|riot client|redistribut|prerequisite|social club|online services|game center|anti-?cheat|desinstall|uninstall|updat|overlay|\bsdk\b|\bagent\b|^ea( app| desktop)?$|^battle\.net$|^origin$|connect$|galaxy$|crash(?! ?(bandicoot|team))|report|editor|dedicated server|soundtrack|setup|installer|helper", RegexOptions.IgnoreCase);
        private static readonly Regex Amazon = new Regex(@"Amazon Game Remover.*\s-p\s+""?([A-Za-z0-9.\-]+)", RegexOptions.IgnoreCase);
        private static readonly Regex Riot = new Regex(@"^Riot Game ([a-z0-9_]+)\.([a-z0-9_]+)$", RegexOptions.IgnoreCase);

        /// <summary>
        /// Une ligne de la liste de Windows. Rend null si ce n'est pas un jeu.
        /// La cible reste vide quand seul le menu Démarrer saura l'ouvrir.
        /// </summary>
        public static AppInstallee Jeu(string cle, string nom, string editeur, string desinstalle, string dessin)
        {
            nom = Regex.Replace(nom ?? "", @"[\u2122\u00AE\u00A9]", "").Trim();
            if (nom.Length == 0 || EstAnnexe(nom)) return null;
            var amazon = Amazon.Match(desinstalle ?? "");
            if (amazon.Success) return new AppInstallee { Nom = nom, Cible = "amazon:" + amazon.Groups[1].Value, Boutique = true };
            var riot = Riot.Match(cle ?? "");
            if (riot.Success) return new AppInstallee { Nom = nom, Cible = "riot:" + riot.Groups[1].Value.ToLowerInvariant() + ":" + riot.Groups[2].Value.ToLowerInvariant(), Boutique = true };
            // Ceux de Steam sont déjà lus dans Steam, avec leurs images.
            if ((cle ?? "").StartsWith("Steam App ", StringComparison.OrdinalIgnoreCase) || !DeJeux.IsMatch(editeur ?? "")) return null;
            var exe = Regex.Replace((dessin ?? "").Trim(), @",\s*-?\d+$", "").Trim('"').Replace('/', '\\');
            var bon = exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && !Annexe.IsMatch(exe.Split('\\').Last());
            return new AppInstallee { Nom = nom, Cible = bon ? "fichier:" + exe : "", Programme = bon ? exe : "", Boutique = true };
        }

        /// <summary>Un lanceur, un correctif, un outil : pas un jeu.</summary>
        public static bool EstAnnexe(string nom) => Annexe.IsMatch(Catalogue.Simplifier(nom));
    }

    /// <summary>Les jeux du Game Pass : chacun a une fiche « MicrosoftGame.config » à côté de lui.</summary>
    public static class Xbox
    {
        /// <summary>Le nom et le programme du jeu, ou null. Le nom est parfois un renvoi : celui du dossier le remplace.</summary>
        public static AppInstallee Jeu(string config, string dossier)
        {
            System.Xml.Linq.XDocument x;
            try { x = System.Xml.Linq.XDocument.Parse(config); }
            catch (System.Xml.XmlException) { return null; }
            System.Xml.Linq.XElement Un(string balise) => x.Descendants().FirstOrDefault(e => e.Name.LocalName == balise);
            var exe = ((string)Un("Executable")?.Attribute("Name") ?? "").Replace('/', '\\').TrimStart('\\');
            var nom = ((string)Un("ShellVisuals")?.Attribute("DefaultDisplayName") ?? "").Trim();
            dossier = dossier.TrimEnd('\\', '/');
            if (nom.Length == 0 || nom.StartsWith("ms-resource", StringComparison.OrdinalIgnoreCase))
            {
                var morceaux = dossier.Split('\\', '/');
                nom = morceaux.Last().Equals("Content", StringComparison.OrdinalIgnoreCase) && morceaux.Length > 1 ? morceaux[morceaux.Length - 2] : morceaux.Last();
            }
            return nom.Length == 0 ? null : new AppInstallee { Nom = nom, Cible = "", Programme = exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? dossier + "\\" + exe : "", Boutique = true };
        }
    }

    /// <summary>Windows retient chaque jeu qu'il a reconnu en marche, d'où qu'il vienne : jeu sans boutique, vieux CD, jeu copié.</summary>
    public static class DejaJoues
    {
        private static readonly HashSet<string> Autres = new HashSet<string> { "javaw", "java", "chrome", "msedge", "firefox", "opera", "brave", "discord", "explorer", "applicationframehost", "taniere", "obs64", "vlc", "spotify" };

        /// <summary>« produit » et « description » viennent du programme lui-même. Rend null si ce n'est pas un jeu à montrer.</summary>
        public static AppInstallee Jeu(string exe, string produit, string description)
        {
            exe = (exe ?? "").Trim().Replace('/', '\\');
            if (!exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) return null;
            var fichier = exe.Split('\\').Last();
            fichier = fichier.Substring(0, fichier.Length - 4);
            if (Autres.Contains(fichier.ToLowerInvariant()) || Editeurs.EstAnnexe(fichier) || Memoire.EstUnLanceur(Memoire.Famille(fichier))) return null;
            // Un jeu dit souvent son vrai nom. Sinon, son fichier : « HollowKnight » devient « Hollow Knight ».
            var nom = new[] { produit, description }.Select(n => (n ?? "").Trim()).FirstOrDefault(n => n.Length > 1 && n.Length < 60 && !Regex.IsMatch(n, "unity|unreal|bootstrap|game ?maker|electron|application|^game$", RegexOptions.IgnoreCase) && !Editeurs.EstAnnexe(n))
                ?? Regex.Replace(Regex.Replace(fichier, @"[-_ ]*(win(32|64|gdk)?|x64|x86|dx1[12]|shipping|final|release|vulkan)\b", "", RegexOptions.IgnoreCase), "(?<=[a-z])(?=[A-Z])", " ").Replace('_', ' ').Trim(' ', '-');
            return nom.Length < 2 ? null : new AppInstallee { Nom = nom, Cible = "fichier:" + exe, Programme = exe, DejaJoue = true };
        }
    }
}
