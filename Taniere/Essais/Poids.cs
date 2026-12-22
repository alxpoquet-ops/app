using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Controls.Primitives;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Interface;
using Taniere.Systeme;

namespace Taniere.Essais
{
    /// <summary>Pèse Tanière étape par étape, pour savoir ce qui prend de la mémoire.</summary>
    internal static class Poids
    {
        public static int Faire(string fichier)
        {
            var texte = new StringBuilder();
            var moi = Process.GetCurrentProcess();
            long vrai = 0;
            void Peser(string quoi)
            {
                moi.Refresh();
                vrai = Ordinateur.Processus().First(p => p.Id == moi.Id).Octets;
                texte.AppendLine(string.Format("{0,-34} {1,4} Mo en mémoire, {2,4} Mo réservés, {3,3} Mo d’objets, {4,3} fils", quoi, vrai >> 20, moi.PrivateMemorySize64 >> 20, GC.GetTotalMemory(false) >> 20, moi.Threads.Count));
                File.WriteAllText(fichier, texte.ToString(), Encoding.UTF8);
            }
            void Passer(int n) { for (var i = 0; i < n; i++) { Thread.Sleep(20); Dispatcher.CurrentDispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle); } }
            void Balayer() { for (var i = 0; i < 3; i++) { GC.Collect(); GC.WaitForPendingFinalizers(); } Passer(5); }

            Peser("Départ");
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            var nue = new Window { WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, WindowState = WindowState.Maximized };
            nue.Show();
            Passer(20);
            Peser("Fenêtre vide plein écran");
            Interface.Style.ChargerPolice();
            var f = new Fenetre(Path.Combine(Path.GetTempPath(), "poids-essai.json"), new Reglages { Accueilli = true }) { WindowState = WindowState.Maximized };
            void Toucher(string nom) => (Fenetre.Retrouver((DependencyObject)f.Content, nom) ?? throw new InvalidOperationException("Bouton introuvable : " + nom)).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            f.Show();
            nue.Close();
            Passer(40);
            Peser("Accueil sans bouton");
            f.Commencer(true);
            Passer(500);
            Peser("Accueil avec les boutons");
            Balayer();
            Peser("  après un balayage");
            foreach (var p in new[] { "Ouvert", "Fichiers", "Alléger", "Réglages", "Accueil" })
            {
                f.Aller(p);
                Passer(p == "Réglages" ? 200 : 100);
                Peser(p);
                if (p != "Fichiers") continue;
                Toucher("Debout.jpg");
                Passer(100);
                Peser("Une photo en grand");
                foreach (var tour in new[] { "  et 26 autres photos", "  et encore 26" })
                {
                    for (var i = 0; i < 26; i++) { Toucher("Photo suivante"); Passer(8); }
                    Peser(tour);
                }
                Toucher("Fermer la photo");
                Balayer();
                Peser("  refermée, après un balayage");
            }
            Balayer();
            Peser("  après un balayage");
            f.WindowState = WindowState.Minimized;
            Passer(50);
            Balayer();
            Peser("Réduite, après un balayage");
            // Une machine ARM traduit le programme au passage : il lui en faut deux fois plus qu'à un PC ordinaire.
            var arm = (Environment.GetEnvironmentVariable("PROCESSOR_IDENTIFIER") ?? "").StartsWith("ARM");
            return vrai >> 20 < (arm ? 150 : 90) ? 0 : 1;
        }
    }
}
