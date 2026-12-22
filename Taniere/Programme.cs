using System;
using System.IO;
using System.Linq;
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
        [STAThread]
        private static int Main(string[] args)
        {
            AppDomain.CurrentDomain.UnhandledException += (_, e) => Journal.Noter("Arrêt imprévu", e.ExceptionObject as Exception);
            if (args.Length == 2 && args[0] == "--captures") return Verification.Captures(args[1]);
            if (args.Length == 2 && args[0] == "--verifier") return Verification.Controler(args[1]);

            // Une seule Tanière à la fois : un second lancement ramène la première devant.
            using (var seule = new Mutex(true, @"Local\Taniere.Seule", out var premiere))
            using (var appel = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Taniere.Appel"))
            {
                if (!premiere) { appel.Set(); return 0; }
                var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
                app.DispatcherUnhandledException += (_, e) =>
                {
                    Journal.Noter("Erreur", e.Exception);
                    e.Handled = true;
                    (app.MainWindow as Fenetre)?.Annoncer("Un petit souci est survenu. Il est noté dans le journal.");
                };
                Interface.Style.ChargerPolice();
                var fichier = Path.Combine(Journal.Dossier, "reglages.json");
                var reglages = LireReglages(fichier);
                var nouveau = reglages == null;
                var f = new Fenetre(fichier, reglages ?? new Reglages());
                app.MainWindow = f;
                f.WindowState = WindowState.Maximized;
                var volet = new Volet(f);
                if (!volet.Ecouter()) { Volet.Touches = "le raccourci (déjà pris par un autre logiciel)"; Journal.Noter("Raccourci du volet refusé"); }
                f.Closed += (_, __) => volet.Arreter();
                if (nouveau) f.Loaded += (_, __) => f.Composer();

                var veille = new DispatcherTimer { Interval = TimeSpan.FromSeconds(10) };
                veille.Tick += (_, __) => { if (f.Reglages.PrevenirMemoire && !f.IsActive) Avis.VerifierMemoire(); };
                veille.Start();
                var attente = ThreadPool.RegisterWaitForSingleObject(appel, (_, __) => f.Dispatcher.BeginInvoke(new Action(f.Revenir)), null, -1, false);
                var code = app.Run(f);
                attente.Unregister(null);
                return code;
            }
        }

        private static Reglages LireReglages(string fichier)
        {
            try { return Reglages.Lire(fichier); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Journal.Noter("Réglages illisibles", e); return null; }
        }
    }
}
