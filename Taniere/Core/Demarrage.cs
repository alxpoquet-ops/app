using System;
using System.IO;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>Un programme que Windows lance tout seul à l'allumage.</summary>
    public sealed class ProgrammeAuDemarrage
    {
        public string Cle = "";
        public string Nom = "";
        /// <summary>Nom du .exe sans extension, pour retrouver sa mémoire.</summary>
        public string Processus = "";
        public bool Actif;
        /// <summary>Faux quand il est installé pour tout le PC : Windows demande alors un administrateur.</summary>
        public bool Modifiable;
        public string Approbation = "";
    }

    /// <summary>Le même interrupteur que l'onglet « Démarrage » du Gestionnaire des tâches.</summary>
    public static class Demarrage
    {
        /// <summary>Premier octet pair : autorisé. Impair : coupé. Absent : autorisé.</summary>
        public static bool EstActif(byte[] v) => v == null || v.Length == 0 || (v[0] & 1) == 0;

        public static byte[] Valeur(bool actif, DateTime maintenant)
        {
            var r = new byte[12];
            r[0] = (byte)(actif ? 2 : 3);
            if (!actif) BitConverter.GetBytes(maintenant.ToFileTimeUtc()).CopyTo(r, 4);
            return r;
        }

        /// <summary>Sépare le programme de ses options : « "C:\a b\x.exe" /fond » donne « C:\a b\x.exe » et « /fond ».</summary>
        public static bool Separer(string commande, out string programme, out string options)
        {
            var c = (commande ?? "").Trim();
            programme = options = "";
            int fin;
            if (c.StartsWith("\""))
            {
                fin = c.IndexOf('"', 1);
                if (fin < 0) return false;
                programme = c.Substring(1, fin - 1);
                fin++;
            }
            else
            {
                fin = c.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
                if (fin < 0) return false;
                fin += 4;
                programme = c.Substring(0, fin);
            }
            options = c.Substring(fin).Trim();
            return programme.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Extrait le programme d'une commande, avec ou sans guillemets.</summary>
        public static string Programme(string commande)
        {
            var c = (commande ?? "").Trim();
            if (c.StartsWith("\""))
            {
                var f = c.IndexOf('"', 1);
                c = f > 0 ? c.Substring(1, f - 1) : c.Substring(1);
            }
            else
            {
                var i = c.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
                if (i >= 0) c = c.Substring(0, i + 4);
            }
            c = c.Split('\\', '/').Last();
            return c.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? c.Substring(0, c.Length - 4) : c;
        }

        /// <summary>Discord, Teams et d'autres démarrent par « Update.exe --processStart Discord.exe ».</summary>
        public static string ProcessusReel(string commande)
        {
            const string Option = "--processStart";
            var i = (commande ?? "").IndexOf(Option, StringComparison.OrdinalIgnoreCase);
            return Programme(i < 0 ? commande : commande.Substring(i + Option.Length).TrimStart(' ', '='));
        }
    }
}
