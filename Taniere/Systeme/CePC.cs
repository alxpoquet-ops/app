using System;
using System.Collections.Generic;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.Win32;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>La fiche du PC, pour savoir ce qu'il a dans le ventre et ce qui l'aiderait vraiment.</summary>
    internal sealed class CePC
    {
        public string Modele = "", Processeur = "", Graphique = "", Memoire = "", Disque = "", Windows = "", Conseil = "";

        private static Task<CePC> lecture;
        /// <summary>Lue une seule fois : le matériel ne change pas en cours de route.</summary>
        public static Task<CePC> Lire() => lecture ?? (lecture = Ordinateur.Exemple ? Task.FromResult(Exemple()) : Task.Run(new Func<CePC>(Chercher)));

        public string EnTexte() => string.Join(Environment.NewLine, new[] { "PC : " + Modele, "Processeur : " + Processeur, "Carte graphique : " + Graphique, "Mémoire : " + Memoire, "Disque : " + Disque, "Windows : " + Windows });

        private static CePC Chercher()
        {
            var f = new CePC();
            var pc = Demander(@"root\cimv2", "SELECT Manufacturer, Model FROM Win32_ComputerSystem", m => (m["Manufacturer"] + " " + m["Model"]).Trim());
            f.Modele = pc.FirstOrDefault() ?? "Inconnu";
            f.Processeur = (Registry.GetValue(@"HKEY_LOCAL_MACHINE\HARDWARE\DESCRIPTION\System\CentralProcessor\0", "ProcessorNameString", null) as string)?.Trim() ?? "Inconnu";
            var cartes = Demander(@"root\cimv2", "SELECT Name FROM Win32_VideoController", m => m["Name"] as string).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct().ToList();
            f.Graphique = cartes.Count == 0 ? "Inconnue" : string.Join(" + ", cartes);

            var barrettes = Demander(@"root\cimv2", "SELECT Capacity FROM Win32_PhysicalMemory", m => Convert.ToInt64(m["Capacity"]));
            var places = Demander(@"root\cimv2", "SELECT MemoryDevices FROM Win32_PhysicalMemoryArray", m => Convert.ToInt32(m["MemoryDevices"])).Sum();
            Ordinateur.Mesurer(out var total, out _);
            var go = barrettes.Count > 0 ? (int)Math.Round(Core.Memoire.EnGo(barrettes.Sum())) : Core.Memoire.Installee(total);
            f.Memoire = go + " Go" + (barrettes.Count == 0 ? "" : ", " + barrettes.Count + (barrettes.Count > 1 ? " barrettes" : " barrette") + (places > barrettes.Count ? " sur " + places + " places" : ""));

            Stockage.Lire(out var taille, out var libre);
            var sorte = Demander(@"root\Microsoft\Windows\Storage", "SELECT MediaType FROM MSFT_PhysicalDisk", m => Convert.ToInt32(m["MediaType"]));
            // 3 : disque à plateau. 4 : SSD. Avec les deux, on ne sait pas lequel porte Windows : on ne dit rien.
            var plateau = sorte.Contains(3) && !sorte.Contains(4);
            f.Disque = (sorte.Contains(4) && !sorte.Contains(3) ? "SSD, " : plateau ? "disque dur à plateau, " : "") + Math.Round(Core.Memoire.EnGo(libre)) + " Go libres sur " + Math.Round(Core.Memoire.EnGo(taille));

            const string Version = @"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion";
            var construction = Registry.GetValue(Version, "CurrentBuildNumber", "") as string ?? "";
            f.Windows = (int.TryParse(construction, out var n) && n >= 22000 ? "11" : "10") + " " + Registry.GetValue(Version, "DisplayVersion", "");
            f.Conseil = Conseils.Pour(go, barrettes.Count, places, plateau, Core.Memoire.EnGo(libre));
            return f;
        }

        /// <summary>Les cartes graphiques, telles que Windows les identifie : « PCI\VEN_10DE&amp;DEV_… » pour NVIDIA.</summary>
        public static List<string> Cartes() => Demander(@"root\cimv2", "SELECT PNPDeviceID FROM Win32_VideoController", m => m["PNPDeviceID"] as string);

        private static List<T> Demander<T>(string ou, string quoi, Func<ManagementObject, T> lire)
        {
            var r = new List<T>();
            try
            {
                using (var s = new ManagementObjectSearcher(ou, quoi))
                using (var l = s.Get())
                    foreach (ManagementObject m in l) using (m) r.Add(lire(m));
            }
            catch (Exception e) when (e is ManagementException || e is COMException || e is UnauthorizedAccessException || e is InvalidCastException || e is FormatException) { Journal.Noter("Fiche du PC : " + quoi, e); }
            return r;
        }

        private static CePC Exemple() => new CePC
        {
            Modele = "HP Laptop 15s", Processeur = "AMD Ryzen 5 5500U", Graphique = "AMD Radeon Graphics", Memoire = "8 Go, 1 barrette sur 2 places", Disque = "SSD, 41 Go libres sur 237", Windows = "11 25H2",
            Conseil = Conseils.Pour(8, 1, 2, false, 41)
        };
    }
}
