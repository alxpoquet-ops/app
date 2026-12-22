using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security;
using Microsoft.Win32;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Le seul endroit qui change un réglage de Windows, toujours pour cette personne et jamais pour tout le PC.
    /// L'ancienne valeur est notée avant d'écrire, pour pouvoir tout remettre.
    /// </summary>
    internal static class Registre
    {
        /// <summary>Clé spéciale : ce réglage passe par une fonction de Windows, pas par le registre.</summary>
        public const string Animations = "animations";

        private static Reglages reglages;
        private static Action enregistrer;

        public static void Preparer(Reglages r, Action enregistre) { reglages = r; enregistrer = enregistre; }

        /// <summary>« d:1 » pour un nombre, « s:texte », « b:0203 » pour des octets, null si la valeur n'existe pas.</summary>
        public static string Lire(string cle, string valeur)
        {
            if (cle == Animations) return Natif.SystemParametersInfo(0x1042, 0, out var oui, 0) ? "d:" + oui : null;
            using (var k = Registry.CurrentUser.OpenSubKey(cle))
                switch (k?.GetValue(valeur, null, RegistryValueOptions.DoNotExpandEnvironmentNames))
                {
                    case int n: return "d:" + n;
                    case string s: return "s:" + s;
                    case byte[] b: return "b:" + BitConverter.ToString(b).Replace("-", "");
                    default: return null;
                }
        }

        public static void Ecrire(string quoi, string cle, string valeur, string contenu)
        {
            var avant = Lire(cle, valeur);
            if (avant == contenu) return;
            Poser(cle, valeur, contenu);
            if (reglages == null) return;
            reglages.Noter(quoi, cle, valeur, avant, contenu, DateTime.Now);
            enregistrer();
        }

        /// <summary>Efface une valeur qui appartient à Tanière, sans la noter comme un réglage de Windows.</summary>
        public static void Effacer(string cle, string valeur) => Poser(cle, valeur, null);

        /// <summary>Remet ce réglage comme avant Tanière. Rend faux si Tanière ne l'avait pas changé.</summary>
        public static bool Remettre(string cle, string valeur)
        {
            var c = reglages?.Changements.FirstOrDefault(x => x.Cle == cle && x.Valeur == valeur);
            if (c == null) return false;
            Poser(cle, valeur, c.Avant);
            reglages.Changements.Remove(c);
            enregistrer();
            return true;
        }

        private static void Poser(string cle, string valeur, string contenu)
        {
            if (cle == Animations)
            {
                // Écrit le réglage et prévient les logiciels ouverts.
                if (!Natif.SystemParametersInfo(0x1043, 0, (IntPtr)(contenu == "d:0" ? 0 : 1), 3)) throw new IOException("Windows a refusé de changer les animations");
                return;
            }
            using (var k = Registry.CurrentUser.CreateSubKey(cle))
            {
                if (contenu == null) k.DeleteValue(valeur, false);
                else if (contenu.StartsWith("d:")) k.SetValue(valeur, int.Parse(contenu.Substring(2)), RegistryValueKind.DWord);
                else if (contenu.StartsWith("b:")) k.SetValue(valeur, Octets(contenu.Substring(2)), RegistryValueKind.Binary);
                else k.SetValue(valeur, contenu.Substring(2), RegistryValueKind.String);
            }
        }

        public static string EnTexte(byte[] b) => "b:" + BitConverter.ToString(b).Replace("-", "");

        private static byte[] Octets(string hexa) => Enumerable.Range(0, hexa.Length / 2).Select(i => Convert.ToByte(hexa.Substring(2 * i, 2), 16)).ToArray();

        /// <summary>Remet chaque réglage comme avant Tanière. Rend ce que Windows a refusé de remettre.</summary>
        public static List<Changement> ToutRemettre(Reglages r)
        {
            var refuses = new List<Changement>();
            foreach (var c in r.Changements.ToList())
                try
                {
                    Poser(c.Cle, c.Valeur, c.Avant);
                    r.Changements.Remove(c);
                }
                catch (Exception e) when (EstRefus(e))
                {
                    Journal.Noter("Impossible de remettre : " + c.Quoi, e);
                    refuses.Add(c);
                }
            return refuses;
        }

        public static bool EstRefus(Exception e) =>
            e is IOException || e is UnauthorizedAccessException || e is SecurityException || e is InvalidOperationException || e is FormatException;
    }
}
