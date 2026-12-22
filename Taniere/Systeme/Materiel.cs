using System;
using System.Diagnostics;
using System.Linq;
using System.Management;
using System.Reflection;
using System.Runtime.InteropServices;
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

    /// <summary>Ouverture à l'allumage : une simple ligne pour l'utilisateur, Windows n'est pas remplacé.</summary>
    internal static class Allumage
    {
        private const string Cle = @"Software\Microsoft\Windows\CurrentVersion\Run", Nom = "Taniere";
        private static string Commande => "\"" + Assembly.GetExecutingAssembly().Location + "\"";

        public static bool Actif
        {
            get
            {
                if (Ordinateur.Exemple) return false;
                using (var k = Registry.CurrentUser.OpenSubKey(Cle))
                    return string.Equals(k?.GetValue(Nom) as string, Commande, StringComparison.OrdinalIgnoreCase);
            }
            set
            {
                using (var k = Registry.CurrentUser.CreateSubKey(Cle))
                    if (value) k.SetValue(Nom, Commande); else k.DeleteValue(Nom, false);
            }
        }
    }

    internal static class Arret
    {
        public static void Eteindre() => Commander("/s /t 0");
        public static void Redemarrer() => Commander("/r /t 0");

        private static void Commander(string options)
        {
            using (Process.Start(new ProcessStartInfo("shutdown.exe", options) { UseShellExecute = false, CreateNoWindow = true })) { }
        }
    }
}
