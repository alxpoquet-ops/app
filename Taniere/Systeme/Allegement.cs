using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Microsoft.Win32;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Ce qui tourne derrière sans qu'on l'ait demandé. Tout se remet d'un clic. Tanière ne touche
    /// ni à l'antivirus, ni aux mises à jour, ni aux services de Windows.
    /// </summary>
    internal static class Allegement
    {
        private const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string Run32 = @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
        private const string Approuves = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\";

        public static List<ProgrammeAuDemarrage> AuDemarrage()
        {
            if (Ordinateur.Exemple)
                return new List<ProgrammeAuDemarrage>
                {
                    new ProgrammeAuDemarrage { Nom = "Discord", Processus = "discord", Actif = true, Modifiable = true },
                    new ProgrammeAuDemarrage { Nom = "OneDrive", Processus = "onedrive", Actif = true, Modifiable = true },
                    new ProgrammeAuDemarrage { Nom = "Steam", Processus = "steam", Actif = false, Modifiable = true },
                    new ProgrammeAuDemarrage { Nom = "Logiciel du constructeur", Processus = "constructeur", Actif = true }
                };
            var r = new List<ProgrammeAuDemarrage>();
            Registre(r, Registry.CurrentUser, Run, "Run", true);
            Registre(r, Registry.LocalMachine, Run, "Run", false);
            Registre(r, Registry.LocalMachine, Run32, "Run32", false);
            Dossier(r, Environment.SpecialFolder.Startup, Registry.CurrentUser, true);
            Dossier(r, Environment.SpecialFolder.CommonStartup, Registry.LocalMachine, false);
            return r.Where(p => p.Cle != "Taniere" && p.Cle != "SecurityHealth")
                .OrderByDescending(p => p.Modifiable).ThenBy(p => p.Nom, StringComparer.CurrentCultureIgnoreCase).ToList();
        }

        private static void Registre(List<ProgrammeAuDemarrage> r, RegistryKey racine, string cle, string approbation, bool modifiable)
        {
            using (var k = racine.OpenSubKey(cle))
            {
                if (k == null) return;
                foreach (var n in k.GetValueNames().Where(n => n.Length > 0))
                {
                    var commande = k.GetValue(n) as string;
                    r.Add(new ProgrammeAuDemarrage
                    {
                        Cle = n, Nom = NomLisible(n), Processus = Demarrage.ProcessusReel(commande), Modifiable = modifiable,
                        Approbation = approbation, Actif = Demarrage.EstActif(Lire(racine, approbation, n))
                    });
                }
            }
        }

        private static void Dossier(List<ProgrammeAuDemarrage> r, Environment.SpecialFolder d, RegistryKey racine, bool modifiable)
        {
            var chemin = Environment.GetFolderPath(d);
            if (chemin.Length == 0 || !Directory.Exists(chemin)) return;
            foreach (var f in Directory.GetFiles(chemin).Where(f => !f.EndsWith("desktop.ini", StringComparison.OrdinalIgnoreCase)))
            {
                var n = Path.GetFileName(f);
                r.Add(new ProgrammeAuDemarrage
                {
                    Cle = n, Nom = Path.GetFileNameWithoutExtension(f), Processus = Path.GetFileNameWithoutExtension(f), Modifiable = modifiable,
                    Approbation = "StartupFolder", Actif = Demarrage.EstActif(Lire(racine, "StartupFolder", n))
                });
            }
        }

        private static byte[] Lire(RegistryKey racine, string approbation, string nom)
        {
            using (var k = racine.OpenSubKey(Approuves + approbation)) return k?.GetValue(nom) as byte[];
        }

        /// <summary>« MicrosoftEdgeAutoLaunch_5F2A… » devient lisible.</summary>
        private static string NomLisible(string n)
        {
            if (n.StartsWith("MicrosoftEdgeAutoLaunch")) return "Microsoft Edge";
            if (n.StartsWith("GoogleChromeAutoLaunch")) return "Google Chrome";
            return n;
        }

        public static void Changer(ProgrammeAuDemarrage p, bool actif)
        {
            if (!p.Modifiable) throw new InvalidOperationException("Réservé à un administrateur : " + p.Nom);
            using (var k = Registry.CurrentUser.CreateSubKey(Approuves + p.Approbation))
                k.SetValue(p.Cle, Demarrage.Valeur(actif, DateTime.Now), RegistryValueKind.Binary);
        }

        // ---- Extras de Windows, pour cet utilisateur seulement

        public sealed class Extra
        {
            public string Nom, Detail;
            public string[][] Valeurs; // clé, valeur

            public bool Actif
            {
                get
                {
                    if (Ordinateur.Exemple) return Nom.StartsWith("Tr");
                    foreach (var v in Valeurs)
                        using (var k = Registry.CurrentUser.OpenSubKey(v[0]))
                            if (!(k?.GetValue(v[1]) is int n) || n != 0) return true;
                    return false;
                }
                set
                {
                    foreach (var v in Valeurs)
                        using (var k = Registry.CurrentUser.CreateSubKey(v[0]))
                            k.SetValue(v[1], value ? 1 : 0, RegistryValueKind.DWord);
                }
            }
        }

        private const string Contenus = @"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager";

        public static readonly Extra[] Extras =
        {
            new Extra { Nom = "Enregistrement des jeux", Detail = "Les vidéos de la Game Bar", Valeurs = new[]
                { new[] { @"System\GameConfigStore", "GameDVR_Enabled" }, new[] { @"Software\Microsoft\Windows\CurrentVersion\GameDVR", "AppCaptureEnabled" } } },
            new Extra { Nom = "Transparence", Detail = "Les effets de verre de Windows", Valeurs = new[]
                { new[] { @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "EnableTransparency" } } },
            new Extra { Nom = "Astuces et suggestions", Detail = "Les conseils et pubs de Windows", Valeurs = new[]
                { new[] { Contenus, "SoftLandingEnabled" }, new[] { Contenus, "SubscribedContent-338389Enabled" }, new[] { Contenus, "SystemPaneSuggestionsEnabled" } } }
        };
    }
}
