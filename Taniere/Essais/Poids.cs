using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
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
                texte.AppendLine(string.Format("{0,-34} {1,4} Mo en mémoire, {2,4} Mo réservés, {3,3} Mo d’objets, {4,3} fils, {5,5:0.0} s", quoi, vrai >> 20, moi.PrivateMemorySize64 >> 20, GC.GetTotalMemory(false) >> 20, moi.Threads.Count, (DateTime.Now - moi.StartTime).TotalSeconds));
                File.WriteAllText(fichier, texte.ToString(), Encoding.UTF8);
            }
            void Passer(int n) { for (var i = 0; i < n; i++) { Thread.Sleep(20); Dispatcher.CurrentDispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle); } }
            void Balayer() { for (var i = 0; i < 3; i++) { GC.Collect(); GC.WaitForPendingFinalizers(); } Passer(5); }

            Peser("Départ");
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            var nue = new Window { WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, WindowState = WindowState.Maximized };
            nue.Show();
            Passer(1);
            Peser("Fenêtre vide, tout de suite");
            Passer(20);
            Peser("Fenêtre vide plein écran");
            Interface.Style.ChargerPolice();
            var f = new Fenetre(Path.Combine(Path.GetTempPath(), "poids-essai.json"), new Reglages { Accueilli = true }) { WindowState = WindowState.Maximized };
            void Toucher(string nom) => (Fenetre.Retrouver((DependencyObject)f.Content, nom) ?? throw new InvalidOperationException("Bouton introuvable : " + nom)).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            Peser("Tanière prête à s’afficher");
            f.Show();
            Passer(1);
            Peser("Tanière à l’écran");
            nue.Close();
            Passer(40);
            Peser("Accueil sans bouton");
            f.Commencer();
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
                var vues = new List<WeakReference>();
                foreach (var tour in new[] { "  et 26 autres photos", "  et encore 26" })
                {
                    for (var i = 0; i < 26; i++) { Toucher("Photo suivante"); Passer(8); Retenir(vues, f); }
                    Peser(tour);
                    texte.AppendLine("      dont " + vues.Count(v => v.IsAlive) + " photos encore tenues sur " + vues.Count);
                }
                Toucher("Fermer la photo");
                Passer(20);
                Balayer();
                Peser("  refermée, après un balayage");
                Toucher("Téléphone");
                Passer(50);
                var zone = Tous(f).OfType<ScrollViewer>().OrderByDescending(z => z.ScrollableHeight).First();
                foreach (var tour in new[] { "Un dossier de 300 photos parcouru", "  une seconde fois" })
                {
                    for (double y = 0; y < zone.ScrollableHeight + zone.ViewportHeight; y += zone.ViewportHeight) { zone.ScrollToVerticalOffset(y); Passer(8); }
                    Peser(tour);
                }
            }
            Balayer();
            Peser("  après un balayage");
            f.WindowState = WindowState.Minimized;
            Passer(50);
            Balayer();
            Peser("Réduite, après un balayage");
            // Après la pesée : cent pages dessinées de suite fausseraient le poids.
            f.WindowState = WindowState.Maximized;
            Passer(50);
            Chronometrer(f, texte, () => Passer(60));
            File.WriteAllText(fichier, texte.ToString(), Encoding.UTF8);
            // Une machine ARM traduit le programme au passage : il lui en faut deux fois plus qu'à un PC ordinaire.
            var arm = (Environment.GetEnvironmentVariable("PROCESSOR_IDENTIFIER") ?? "").StartsWith("ARM");
            return vrai >> 20 < (arm ? 150 : 90) ? 0 : 1;
        }

        /// <summary>
        /// Combien de temps la personne attend quand elle change de page ou choisit un jeu : la première fois, puis les suivantes.
        /// Une page qui met plus de 25 ms à revenir, ou plus de 100 la première fois, est détaillée : la construire, la mettre en place, l'afficher.
        /// </summary>
        private static void Chronometrer(Fenetre f, StringBuilder texte, Action laisserFaire)
        {
            var l = new List<string>();
            var details = new List<string>();
            void Temps(string quoi, int n, Action<int> faire, string format = "0")
            {
                var tout = new List<double[]>();
                for (var i = 0; i < n; i++)
                {
                    var t = Stopwatch.StartNew();
                    faire(i);
                    var a = t.Elapsed.TotalMilliseconds;
                    f.UpdateLayout();
                    var b = t.Elapsed.TotalMilliseconds;
                    f.Dispatcher.Invoke(() => { }, DispatcherPriority.Loaded); // une fois l'image prête
                    tout.Add(new[] { t.Elapsed.TotalMilliseconds, a, b - a, t.Elapsed.TotalMilliseconds - b });
                    if (i == 0) laisserFaire(); // les icônes arrivent
                }
                var suite = tout.Skip(1).OrderBy(x => x[0]).ToList();
                var milieu = suite[suite.Count / 2];
                l.Add(quoi + " " + milieu[0].ToString(format) + " ms (la première fois " + tout[0][0].ToString("0") + ")");
                if (milieu[0] > 25 || tout[0][0] > 100) details.Add("  " + quoi + " en détail : " + string.Join(" ; ", tout.Select(x => string.Join(" + ", x.Skip(1).Select(y => y.ToString("0"))))));
            }
            f.Devancer(); // comme dans la seconde qui suit l'ouverture
            laisserFaire();
            foreach (var p in new[] { "Applis", "Ouvert", "Fichiers", "Alléger", "Réglages", "Accueil" }) Temps(p, 12, i => f.Aller(p));
            var jeux = f.Reglages.Entrees.Where(e => e.EstJeu).ToList();
            if (jeux.Count > 1) Temps("choisir un jeu", 24, i => f.Choisir(jeux[i % jeux.Count]));
            Temps("coup d’œil des 3 s", 24, i => f.Actualiser(), "0.0");
            texte.AppendLine("Vitesse : " + string.Join(", ", l));
            foreach (var d in details) texte.AppendLine(d);
        }

        private static void Retenir(List<WeakReference> vues, Fenetre f) =>
            vues.Add(new WeakReference(((Image)typeof(Fenetre).GetField("image", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(f)).Source));

        private static IEnumerable<DependencyObject> Tous(DependencyObject o)
        {
            yield return o;
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
                foreach (var x in Tous(VisualTreeHelper.GetChild(o, i))) yield return x;
        }
    }
}
