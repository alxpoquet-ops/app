using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime;
using System.Threading;
using System.Windows;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Interface;
using Taniere.Systeme;

namespace Taniere
{
    internal static class Programme
    {
        private static DateTime debut;

        [STAThread]
        private static int Main(string[] args)
        {
            debut = DateTime.Now;
            AppDomain.CurrentDomain.UnhandledException += (_, e) => Journal.Noter("Arrêt imprévu", e.ExceptionObject as Exception);
#if ESSAI
            if (args.Length == 2 && args[0] == "--captures") return Essais.Captures.Faire(args[1]);
            if (args.Length == 2 && args[0] == "--controler") return Essais.Controles.Faire(args[1]);
            if (args.Length == 2 && args[0] == "--peser") return Essais.Poids.Faire(args[1]);
#endif
            // Les logiciels lancés d'ici partent du dossier de la personne, pas de celui de Tanière.
            Environment.CurrentDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (args.Length == 2 && args[0] == "--garde") return Bureau.Garder(args[1]);
            if (args.Contains("--desinstaller")) return new Application().Run(new Boite());

            using (var seule = new Mutex(false, @"Local\Taniere.Seule"))
            using (var appel = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Taniere.Appel"))
            {
                if (!Premiere(seule, appel, args.Contains("--suite"))) return 0;
                try { return Ouvrir(appel); }
                finally { seule.ReleaseMutex(); }
            }
        }

        /// <summary>Une seule Tanière à la fois : un second lancement ramène la première devant, sauf s'il est plus récent.</summary>
        private static bool Premiere(Mutex seule, EventWaitHandle appel, bool suite)
        {
            if (Prendre(seule, suite ? 10000 : 0)) return true;
            var autre = Installation.Autre(out var version);
            if (autre != IntPtr.Zero && Versions.PlusRecente(Installation.VersionDe(Installation.Moi), version) && Installation.FermerAutre(autre) && Prendre(seule, 10000)) return true;
            if (autre != IntPtr.Zero)
            {
                if (Natif.IsIconic(autre)) Natif.ShowWindowAsync(autre, 9);
                Natif.SetForegroundWindow(autre);
            }
            appel.Set();
            return false;
        }

        private static bool Prendre(Mutex m, int attente)
        {
            try { return m.WaitOne(attente); }
            catch (AbandonedMutexException) { return true; } // la précédente s'est arrêtée sans prévenir : la place est libre
        }

        private static int Ouvrir(EventWaitHandle appel)
        {
            // Windows note ce que l'ouverture utilise, et le prépare sur un autre cœur la fois d'après.
            ProfileOptimization.SetProfileRoot(Journal.Dossier);
            ProfileOptimization.StartProfile("ouverture");
            var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
            app.DispatcherUnhandledException += (_, e) =>
            {
                Journal.Noter("Erreur", e.Exception);
                e.Handled = true;
                (app.MainWindow as Fenetre)?.Annoncer("Un petit souci est survenu. Il est noté dans le journal.");
            };
            // Ce qui commence avant la première image doit aussi se finir dans la fenêtre, pas à côté.
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            Interface.Style.ChargerPolice();
            var fichier = Path.Combine(Journal.Dossier, "reglages.json");
            var lus = LireReglages(fichier);
            var reglages = lus ?? new Reglages { Etape = 1 };
            Catalogue.MettreAJour(reglages);
            Interface.Style.Peindre(reglages.Nuit);
            var f = new Fenetre(fichier, reglages);
            if (Puissance.Rendre(reglages)) f.Enregistrer(); // le PC s'était éteint au milieu d'un jeu
            Registre.Preparer(f.Reglages, f.Enregistrer);
            app.MainWindow = f;
            f.WindowState = WindowState.Maximized;
            var volet = new Volet(f);
            if (!volet.Ecouter()) { Volet.Touches = "le raccourci (déjà pris par un autre logiciel)"; Journal.Noter("Raccourci du volet refusé"); }
            f.Loaded += (_, __) => f.Commencer();
            // De quoi savoir, sur un PC lent, si l'attente vient de Windows et de l'antivirus ou de Tanière.
            f.ContentRendered += (_, __) =>
            {
                var clic = Process.GetCurrentProcess().StartTime;
                Journal.Noter(string.Format("Tanière {0} à l’écran en {1:0.0} s, dont {2:0.0} s avant de commencer", Installation.Version, (DateTime.Now - clic).TotalSeconds, (debut - clic).TotalSeconds));
            };

            var veille = new DispatcherTimer { Interval = TimeSpan.FromSeconds(10) };
            veille.Tick += async (_, __) =>
            {
                if (f.Reglages.PrevenirMemoire && !f.IsActive) Avis.VerifierMemoire();
                await f.Partie.Battre(f.IsActive);
            };
            veille.Start();
            f.Closed += (_, __) =>
            {
                veille.Stop();
                volet.Arreter();
                f.Partie.Quitter();
            };
            var attente = ThreadPool.RegisterWaitForSingleObject(appel, (_, __) => f.Dispatcher.BeginInvoke(new Action(f.Revenir)), null, -1, false);
            var code = app.Run(f);
            attente.Unregister(null);
            return code;
        }

        private static Reglages LireReglages(string fichier)
        {
            try { return Reglages.Lire(fichier); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Journal.Noter("Réglages illisibles", e); return null; }
        }
    }
}
