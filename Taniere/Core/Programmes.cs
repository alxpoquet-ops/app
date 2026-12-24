using System;
using System.Collections.Generic;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>Ce qu'on peut faire d'un programme qui tourne derrière, sans fenêtre.</summary>
    public enum Sorte
    {
        /// <summary>Peut être arrêté sans gêner le PC.</summary>
        Libre,
        /// <summary>Sert au son, à l'écran, au pavé tactile… : laissé tranquille.</summary>
        Materiel,
        /// <summary>Antivirus, anti-triche ou programme protégé : laissé tranquille.</summary>
        Protection,
        /// <summary>Windows lui-même.</summary>
        Windows
    }

    public static class Programmes
    {
        public const string Taniere = "taniere";

        // Comparés au début d'un mot du nom de la société, sans accents ni majuscules.
        private static readonly string[] Materiel =
        {
            "realtek", "synaptics", "elan", "elantech", "intel", "nvidia", "advanced micro devices", "amd", "dolby", "conexant", "waves", "dts", "xperi",
            "qualcomm", "mediatek", "goodix", "alps", "alpsalpine", "cirrus", "maxxaudio"
        };
        private static readonly string[] Securite =
        {
            "avast", "avg", "gen digital", "norton", "nortonlifelock", "symantec", "mcafee", "kaspersky", "bitdefender", "eset", "malwarebytes", "trend micro",
            "f-secure", "withsecure", "sophos", "avira", "panda security", "watchguard", "g data", "comodo", "webroot", "crowdstrike", "sentinelone",
            "easyanticheat", "easy anti-cheat", "battleye"
        };
        // Anti-triche de Riot, sécurité de Windows, et lecteurs d'écran dont une personne aveugle dépend.
        private static readonly string[] JamaisArreter = { "vgtray", "vgc", "vgm", "securityhealthsystray", "msmpeng", "nvda", "jfw", Taniere };
        private static readonly string[] Morceaux = { "explorer", "ctfmon", "msedgewebview2" };

        public static Sorte Classer(string famille, string chemin, string societe, string dossierWindows)
        {
            if (Morceaux.Contains(famille)) return Sorte.Windows;
            if (JamaisArreter.Contains(famille)) return Sorte.Protection;
            // Windows refuse de dire où il se trouve : il est protégé, on n'y touche pas.
            if (string.IsNullOrEmpty(chemin)) return Sorte.Protection;
            var c = chemin.Replace('/', '\\');
            if (c.StartsWith(dossierWindows.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) return Sorte.Windows;
            var s = " " + Catalogue.Simplifier(societe);
            if (Securite.Any(m => s.Contains(" " + m))) return Sorte.Protection;
            if (Materiel.Any(m => MotEntier(s, m))) return Sorte.Materiel;
            return Sorte.Libre;
        }

        /// <summary>Une fenêtre de commandes porte l'adresse entière de son programme : on n'en montre que le nom.</summary>
        public static string SansAdresse(string titre) =>
            titre.Length > 3 && titre[1] == ':' && titre[2] == '\\' && !titre.EndsWith("\\") ? titre.Substring(titre.LastIndexOf('\\') + 1) : titre;

        /// <summary>Le nom précédé de « de », ou de « d’ » devant une voyelle : « de Dofus », « d’Internet ».</summary>
        public static string De(string nom) => (Catalogue.Simplifier(nom) is var s && s.Length > 0 && "aeiou".IndexOf(s[0]) >= 0 ? "d’" : "de ") + nom;

        private static bool MotEntier(string s, string m)
        {
            var i = s.IndexOf(" " + m, StringComparison.Ordinal);
            if (i < 0) return false;
            var fin = i + 1 + m.Length;
            return fin == s.Length || !char.IsLetter(s[fin]);
        }
    }

    public static class Versions
    {
        /// <summary>Vrai si « a » est plus récente que « b ». Une version illisible ne gagne jamais.</summary>
        public static bool PlusRecente(string a, string b)
        {
            if (!Version.TryParse(a ?? "", out var x)) return false;
            return !Version.TryParse(b ?? "", out var y) || x > y;
        }
    }
}
