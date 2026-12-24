using System;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace Taniere.Systeme
{
    internal static class Son
    {
        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] private class Enumerateur { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IEnumerateur
        {
            [PreserveSig] int EnumAudioEndpoints(int flux, int etat, out IntPtr liste);
            [PreserveSig] int GetDefaultAudioEndpoint(int flux, int role, out IAppareil a);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAppareil
        {
            [PreserveSig] int Activate([MarshalAs(UnmanagedType.LPStruct)] Guid iid, int contexte, IntPtr p, [MarshalAs(UnmanagedType.Interface)] out IVolume v);
        }

        // L'ordre des méthodes est celui de Windows : ne rien déplacer.
        [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IVolume
        {
            [PreserveSig] int RegisterControlChangeNotify(IntPtr n);
            [PreserveSig] int UnregisterControlChangeNotify(IntPtr n);
            [PreserveSig] int GetChannelCount(out int n);
            [PreserveSig] int SetMasterVolumeLevel(float db, IntPtr c);
            [PreserveSig] int SetMasterVolumeLevelScalar(float v, IntPtr c);
            [PreserveSig] int GetMasterVolumeLevel(out float db);
            [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
            [PreserveSig] int SetChannelVolumeLevel(uint n, float db, IntPtr c);
            [PreserveSig] int SetChannelVolumeLevelScalar(uint n, float v, IntPtr c);
            [PreserveSig] int GetChannelVolumeLevel(uint n, out float db);
            [PreserveSig] int GetChannelVolumeLevelScalar(uint n, out float v);
            [PreserveSig] int SetMute(int coupe, IntPtr c);
            [PreserveSig] int GetMute(out int coupe);
        }

        private static IVolume Volume()
        {
            var e = (IEnumerateur)new Enumerateur();
            if (e.GetDefaultAudioEndpoint(0, 1, out var a) != 0) return null;
            return a.Activate(typeof(IVolume).GUID, 23, IntPtr.Zero, out var v) == 0 ? v : null;
        }

        /// <summary>De 0 à 100, ou null sans haut-parleur.</summary>
        public static int? Lire()
        {
            if (Ordinateur.Exemple) return 60;
            var v = Volume();
            return v != null && v.GetMasterVolumeLevelScalar(out var n) == 0 ? (int)Math.Round(n * 100) : (int?)null;
        }

        public static void Regler(int n) => Volume()?.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, n)) / 100f, IntPtr.Zero);

        public static bool Coupe { get { var v = Volume(); return v != null && v.GetMute(out var c) == 0 && c != 0; } }
        public static void Couper(bool oui) => Volume()?.SetMute(oui ? 1 : 0, IntPtr.Zero);
    }

    internal static class Lumiere
    {
        /// <summary>De 0 à 100, ou null si l'écran ne se règle pas ainsi (écran externe).</summary>
        public static int? Lire()
        {
            if (Ordinateur.Exemple) return 80;
            try
            {
                using (var r = new ManagementObjectSearcher(@"root\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness"))
                using (var l = r.Get())
                    foreach (ManagementObject m in l) using (m) return Convert.ToInt32(m["CurrentBrightness"]);
            }
            catch (Exception e) when (e is ManagementException || e is COMException || e is UnauthorizedAccessException) { }
            return null;
        }

        public static void Regler(int n)
        {
            using (var r = new ManagementObjectSearcher(@"root\wmi", "SELECT * FROM WmiMonitorBrightnessMethods"))
            using (var l = r.Get())
                foreach (ManagementObject m in l) using (m) m.InvokeMethod("WmiSetBrightness", new object[] { 1u, (byte)Math.Max(5, Math.Min(100, n)) });
        }
    }

    /// <summary>Ouverture à l'allumage : une simple ligne pour cette personne, Windows n'est pas remplacé.</summary>
    internal static class Allumage
    {
        private const string Cle = @"Software\Microsoft\Windows\CurrentVersion\Run", Accord = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", Nom = "Taniere";
        private const string Quoi = "Tanière s’ouvre à l’allumage", SansAttendre = "Windows n’attend plus pour ouvrir ce qui démarre avec lui";
        // Windows retarde de plusieurs secondes tout ce qui s'ouvre à l'allumage, et attend d'abord d'être au repos.
        private const string Attente = @"Software\Microsoft\Windows\CurrentVersion\Explorer\Serialize";
        private static readonly string[] Attentes = { "StartupDelayInMSec", "WaitForIdleState" };
        private static string Attendu => "s:\"" + Installation.Exe + "\"";

        public static bool Actif
        {
            get => Ordinateur.Exemple || (string.Equals(Registre.Lire(Cle, Nom), Attendu, StringComparison.OrdinalIgnoreCase) && Autorise);
            set
            {
                // Une ancienne version a pu laisser son adresse : ce n'est pas un réglage de Windows à remettre un jour.
                if (Registre.Lire(Cle, Nom) != null && !string.Equals(Registre.Lire(Cle, Nom), Attendu, StringComparison.OrdinalIgnoreCase)) Registre.Effacer(Cle, Nom);
                Registre.Ecrire(Quoi, Cle, Nom, value ? Attendu : null);
                foreach (var a in Attentes)
                    if (value) Registre.Ecrire(SansAttendre, Attente, a, "d:0");
                    else Registre.Remettre(Attente, a);
                // Si on l'avait coupée dans le Gestionnaire des tâches, Windows garde un refus à part.
                if (value && !Autorise) Registre.Effacer(Accord, Nom);
            }
        }

        /// <summary>Vrai si une version de Tanière s'ouvre déjà toute seule, même rangée ailleurs.</summary>
        public static bool Demande => Registre.Lire(Cle, Nom) != null && Autorise;

        private static bool Autorise
        {
            get { using (var k = Registry.CurrentUser.OpenSubKey(Accord)) return Core.Demarrage.EstActif(k?.GetValue(Nom) as byte[]); }
        }
    }

    internal static class Arret
    {
        public static void Eteindre() => Commander("/s /t 0");
        public static void Redemarrer() => Commander("/r /t 0");

        /// <summary>Comme Windows + L : tout reste ouvert, il faut le mot de passe pour revenir.</summary>
        public static void Verrouiller()
        {
            if (!Natif.LockWorkStation()) throw new System.ComponentModel.Win32Exception();
        }

        private static void Commander(string options)
        {
            using (Process.Start(new ProcessStartInfo("shutdown.exe", options) { UseShellExecute = false, CreateNoWindow = true })) { }
        }

        public static void Dormir()
        {
            if (Natif.SetSuspendState(0, 0, 0) == 0) throw new InvalidOperationException("Mise en veille refusée : " + Marshal.GetLastWin32Error());
        }
    }

    internal static class Batterie
    {
        /// <summary>Rend faux sur un PC sans batterie.</summary>
        public static bool Lire(out int pourcent, out bool branche)
        {
            pourcent = 76;
            branche = false;
            if (Ordinateur.Exemple) return true;
            if (!Natif.GetSystemPowerStatus(out var e) || e.Drapeaux == 255 || (e.Drapeaux & 128) != 0 || e.Pourcent > 100) return false;
            pourcent = e.Pourcent;
            branche = e.Secteur == 1;
            return true;
        }
    }

    internal static class Reseau
    {
        // L'ordre des méthodes est celui de Windows : ne rien déplacer.
        [ComImport, Guid("DCB00000-570F-4A9B-8D69-199FDBA5723B"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
        private interface IReseaux
        {
            [PreserveSig] int GetNetworks(int options, out IntPtr liste);
            [PreserveSig] int GetNetwork(Guid id, out IntPtr reseau);
            [PreserveSig] int GetNetworkConnections(out IntPtr liste);
            [PreserveSig] int GetNetworkConnection(Guid id, out IntPtr connexion);
            [PreserveSig] int IsConnectedToInternet([MarshalAs(UnmanagedType.VariantBool)] out bool oui);
        }

        [ComImport, Guid("DCB00C01-570F-4A9B-8D69-199FDBA5723B")] private class Gestionnaire { }

        private static int etat = 1;
        private static int occupe;

        /// <summary>Ce que Windows sait déjà : Tanière n'envoie rien pour le vérifier.</summary>
        public static bool Internet => Volatile.Read(ref etat) == 1;

        /// <summary>Relit l'état derrière, sans faire attendre l'écran.</summary>
        public static Task Relire()
        {
            if (Ordinateur.Exemple || Interlocked.Exchange(ref occupe, 1) == 1) return Task.CompletedTask;
            return Task.Run(() =>
            {
                try { if (((IReseaux)new Gestionnaire()).IsConnectedToInternet(out var oui) == 0) Volatile.Write(ref etat, oui ? 1 : 0); }
                catch (Exception e) when (e is COMException || e is InvalidCastException) { Journal.Noter("État du réseau", e); }
                finally { Volatile.Write(ref occupe, 0); }
            });
        }
    }

    internal static class Stockage
    {
        /// <summary>Le disque de Windows.</summary>
        public static void Lire(out long total, out long libre)
        {
            if (Ordinateur.Exemple) { total = 237L << 30; libre = 41L << 30; return; }
            var d = new DriveInfo(Path.GetPathRoot(Environment.SystemDirectory));
            total = d.TotalSize;
            libre = d.AvailableFreeSpace;
        }

        public static string Provisoires => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Temp");
        /// <summary>Un fichier provisoire de moins de deux jours peut encore servir à une installation en cours.</summary>
        public static DateTime AssezVieux => DateTime.Now.AddDays(-2);

        public static long Corbeille()
        {
            if (Ordinateur.Exemple) return 350L << 20;
            var e = new Natif.EtatCorbeille { Taille = Marshal.SizeOf(typeof(Natif.EtatCorbeille)) };
            return Natif.SHQueryRecycleBin(null, ref e) == 0 ? e.Octets : 0;
        }

        /// <summary>Sans question ni fenêtre de Windows : Tanière a déjà demandé.</summary>
        public static bool ViderCorbeille() => Natif.SHEmptyRecycleBin(IntPtr.Zero, null, 7) == 0;
    }
}
