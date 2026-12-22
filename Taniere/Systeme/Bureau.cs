using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;

namespace Taniere.Systeme
{
    /// <summary>
    /// Le bureau et la barre des tâches de Windows, qu'on peut couper le temps d'un jeu pour gagner de la mémoire.
    /// Une petite garde les remet même si Tanière s'arrête sans prévenir.
    /// </summary>
    internal static class Bureau
    {
        private static IntPtr Barre => Natif.FindWindow("Shell_TrayWnd", null);
        public static bool Present => Barre != IntPtr.Zero;
        public static bool Coupe { get; private set; }
        /// <summary>On a demandé au bureau de partir. Sur un PC lent il peut mettre du temps : il faudra le remettre quand même.</summary>
        private static bool demande;
        /// <summary>Un dossier, une copie en cours, une question de Windows. Ses autres fenêtres (publicités, conseils) peuvent partir avec le bureau.</summary>
        private static readonly string[] Precieuses = { "CabinetWClass", "ExploreWClass", "OperationStatusWindow", "#32770" };
        /// <summary>Le bureau vient d'être coupé ou remis.</summary>
        public static event Action Change;

        /// <summary>Ne fait rien si un dossier est ouvert : une copie de fichiers pourrait être en cours.</summary>
        public static async Task<bool> Couper()
        {
            var barre = Barre;
            if (Coupe || barre == IntPtr.Zero) return Coupe;
            Natif.GetWindowThreadProcessId(barre, out var pid);
            // Windows range parfois un dossier dans un second explorateur, à côté de celui du bureau.
            var explorateurs = new HashSet<int>(Ordinateur.Processus().Where(p => p.Nom.Equals("explorer.exe", StringComparison.OrdinalIgnoreCase)).Select(p => p.Id));
            if (!explorateurs.Contains(pid)) return false;
            if (Ordinateur.Fenetres().Any(f => explorateurs.Contains(f.Processus) && Precieuses.Contains(Ordinateur.Classe(f.Poignee)))) return false;
            var moi = Assembly.GetExecutingAssembly().Location;
            using (Process.Start(new ProcessStartInfo(moi, "--garde " + Process.GetCurrentProcess().Id) { UseShellExecute = false })) { }
            Coupe = demande = true;
            // Le même message que « Quitter l'Explorateur » : il se ferme proprement et Windows ne le relance pas.
            Natif.PostMessage(barre, 0x5B4, IntPtr.Zero, IntPtr.Zero);
            for (var i = 0; i < 60 && Present; i++) await Task.Delay(250);
            Coupe = demande && !Present; // la partie a pu finir entre-temps
            Change?.Invoke();
            return Coupe;
        }

        public static void Remettre()
        {
            if (!demande) return;
            Coupe = demande = false;
            Relancer();
            Change?.Invoke();
        }

        private static void Relancer()
        {
            if (!Present) Logiciels.Demarrer("explorer.exe", null);
        }

        /// <summary>La garde : un programme minuscule qui attend, puis remet le bureau si Tanière a disparu.</summary>
        public static int Garder(string numero)
        {
            if (!int.TryParse(numero, out var pid)) return 1;
            try
            {
                using (var p = Process.GetProcessById(pid))
                {
                    // Une minute pour laisser partir le bureau. Ensuite, s'il est là, c'est qu'il est revenu : la garde a fini.
                    if (!p.WaitForExit(60000))
                        while (!p.WaitForExit(5000)) if (Present) return 0;
                }
            }
            catch (ArgumentException) { } // Tanière a déjà disparu
            Relancer();
            return 0;
        }
    }
}
