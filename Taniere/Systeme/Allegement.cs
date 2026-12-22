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
            DansRegistre(r, Registry.CurrentUser, Run, "Run", true);
            DansRegistre(r, Registry.LocalMachine, Run, "Run", false);
            DansRegistre(r, Registry.LocalMachine, Run32, "Run32", false);
            DansDossier(r, Environment.SpecialFolder.Startup, Registry.CurrentUser, true);
            DansDossier(r, Environment.SpecialFolder.CommonStartup, Registry.LocalMachine, false);
            return r.Where(p => p.Cle != "Taniere" && p.Cle != "SecurityHealth")
                .OrderByDescending(p => p.Modifiable).ThenBy(p => p.Nom, StringComparer.CurrentCultureIgnoreCase).ToList();
        }

        private static void DansRegistre(List<ProgrammeAuDemarrage> r, RegistryKey racine, string cle, string approbation, bool modifiable)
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

        private static void DansDossier(List<ProgrammeAuDemarrage> r, Environment.SpecialFolder d, RegistryKey racine, bool modifiable)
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
            var cle = Approuves + p.Approbation;
            if (actif && Registre.Remettre(cle, p.Cle) && Demarrage.EstActif(Lire(Registry.CurrentUser, p.Approbation, p.Cle))) return;
            Registre.Ecrire(p.Nom + (actif ? " démarre avec Windows" : " ne démarre plus avec Windows"), cle, p.Cle, Registre.EnTexte(Demarrage.Valeur(actif, DateTime.Now)));
        }

        /// <summary>La commande que Windows utilise pour lancer ce programme derrière, sans l'ouvrir en grand. Null s'il n'y en a pas.</summary>
        public static string Commande(string famille)
        {
            using (var k = Registry.CurrentUser.OpenSubKey(Run))
                return k?.GetValueNames().Select(n => k.GetValue(n) as string).FirstOrDefault(c => Memoire.Famille(Demarrage.ProcessusReel(c)) == famille);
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
                    return Valeurs.Any(v => Registre.Lire(v[0], v[1]) != "d:0");
                }
                set
                {
                    foreach (var v in Valeurs)
                    {
                        if (value && Registre.Remettre(v[0], v[1]) && Registre.Lire(v[0], v[1]) != "d:0") continue;
                        Registre.Ecrire(Nom + (value ? " : remis" : " : coupé"), v[0], v[1], value ? "d:1" : "d:0");
                    }
                }
            }
        }

        private const string Contenus = @"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager", Profil = @"Software\Microsoft\Windows\CurrentVersion\UserProfileEngagement";

        public static readonly Extra[] Extras =
        {
            new Extra { Nom = "Enregistrement des jeux", Detail = "Les vidéos de la Game Bar", Valeurs = new[]
                { new[] { @"System\GameConfigStore", "GameDVR_Enabled" }, new[] { @"Software\Microsoft\Windows\CurrentVersion\GameDVR", "AppCaptureEnabled" } } },
            new Extra { Nom = "Animations", Detail = "Les fenêtres qui glissent : sans elles, tout paraît plus vif", Valeurs = new[] { new[] { Registre.Animations, "" } } },
            new Extra { Nom = "Transparence", Detail = "Les effets de verre de Windows", Valeurs = new[]
                { new[] { @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "EnableTransparency" } } },
            // Les cases « Me proposer des suggestions », « Terminer la configuration » et « Écran d'accueil » des réglages de Windows.
            new Extra { Nom = "Astuces et suggestions", Detail = "Les conseils, les pubs et les écrans surprise de Windows", Valeurs = new[]
                { new[] { Contenus, "SoftLandingEnabled" }, new[] { Contenus, "SubscribedContent-338389Enabled" }, new[] { Contenus, "SubscribedContent-310093Enabled" }, new[] { Contenus, "SystemPaneSuggestionsEnabled" }, new[] { Profil, "ScoobeSystemSettingEnabled" } } }
        };
    }
}
