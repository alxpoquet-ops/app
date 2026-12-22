using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Interface;
using Taniere.Systeme;

namespace Taniere
{
    /// <summary>Contrôles lancés à chaque modification du code, sur un vrai Windows.</summary>
    internal static class Verification
    {
        /// <summary>Photographie chaque écran avec des données d'exemple.</summary>
        public static int Captures(string dossier)
        {
            Thread.CurrentThread.CurrentCulture = CultureInfo.GetCultureInfo("fr-FR");
            Ordinateur.Exemple = true;
            Directory.CreateDirectory(dossier);
            new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            Interface.Style.ChargerPolice();
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            var noms = new[] { "Dofus", "Minecraft Launcher", "Petit Planet", "League of Legends", "Steam", "Google Chrome", "Discord" };
            var r = new Reglages { Entrees = Catalogue.Composer(noms.Select(n => new AppInstallee { Nom = n, Cible = "app:" + n })) };
            foreach (var taille in new[] { new Size(1366, 768), new Size(1920, 1200) })
            {
                var f = new Fenetre(null, r) { Width = taille.Width, Height = taille.Height, Left = 0, Top = 0, ShowActivated = false };
                f.Show();
                void Photo(string nom, FrameworkElement e = null)
                {
                    f.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle);
                    var v = e ?? (FrameworkElement)f.Content;
                    var image = new RenderTargetBitmap((int)taille.Width, (int)taille.Height, 96, 96, PixelFormats.Pbgra32);
                    image.Render(v);
                    var png = new PngBitmapEncoder();
                    png.Frames.Add(BitmapFrame.Create(image));
                    using (var s = File.Create(Path.Combine(dossier, taille.Width + "-" + nom + ".png"))) png.Save(s);
                }
                f.Aller("Accueil"); Photo("accueil");
                foreach (var p in new[] { "Alléger", "Réglages", "Accueil" })
                {
                    Cliquer(f, p);
                    if (f.PageActuelle != p) throw new InvalidOperationException("Le clic ne mène pas à " + p);
                }
                Cliquer(f, "Minecraft");
                if (Chercher((DependencyObject)f.Content, "Jouer à Minecraft") == null) throw new InvalidOperationException("Le clic ne choisit pas Minecraft");
                Cliquer(f, "Ajouter un jeu");
                for (var i = 0; i < 80; i++) { Thread.Sleep(50); f.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle); }
                Photo("ajouter");
                Cliquer(f, "Annuler");
                f.Choisir(r.Entrees.First(e => e.Nom == "League of Legends")); Photo("accueil-lol");
                f.Ouvrir(r.Entrees.First(e => e.Nom == "Petit Planet")); Photo("place");
                f.Close();
                f = new Fenetre(null, r) { Width = taille.Width, Height = taille.Height, Left = 0, Top = 0, ShowActivated = false };
                f.Show();
                f.Aller("Ouvert"); Photo("ouvert");
                f.Aller("Alléger"); Photo("alleger");
                f.Aller("Réglages"); Photo("reglages");
                r.TailleTexte = 2;
                f.Close();
                f = new Fenetre(null, r) { Width = taille.Width, Height = taille.Height, Left = 0, Top = 0, ShowActivated = false };
                f.Show();
                f.Aller("Réglages"); Photo("reglages-tres-grand");
                f.Aller("Accueil"); Photo("accueil-tres-grand");
                r.TailleTexte = 1;
                f.Close();
                f = new Fenetre(null, new Reglages()) { Width = taille.Width, Height = taille.Height, Left = 0, Top = 0, ShowActivated = false };
                f.Show();
                f.Aller("Accueil"); Photo("accueil-vide");
                var volet = new Volet(f) { Left = 0, Top = 0, Width = 400, Height = 768, ShowActivated = false };
                volet.Content = volet.Contenu();
                volet.Show();
                Photo("volet", (FrameworkElement)volet.Content);
                volet.Fermeture = true;
                volet.Close();
                f.Close();
            }
            return 0;
        }

        private static void Cliquer(Fenetre f, string nom)
        {
            f.UpdateLayout();
            var b = Chercher((DependencyObject)f.Content, nom) ?? throw new InvalidOperationException("Bouton introuvable : " + nom);
            b.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent, b));
            f.UpdateLayout();
        }

        private static System.Windows.Controls.Button Chercher(DependencyObject o, string nom)
        {
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
            {
                var e = VisualTreeHelper.GetChild(o, i);
                if (e is System.Windows.Controls.Button b && System.Windows.Automation.AutomationProperties.GetName(b) == nom) return b;
                var r = Chercher(e, nom);
                if (r != null) return r;
            }
            return null;
        }

        /// <summary>Essaie pour de vrai ce qui touche à Windows, et écrit le résultat.</summary>
        public static int Controler(string fichier)
        {
            Thread.CurrentThread.CurrentCulture = CultureInfo.GetCultureInfo("fr-FR");
            var texte = new StringBuilder();
            var rates = 0;
            void Essai(string nom, Func<string> f)
            {
                try { texte.AppendLine("OK    " + nom + " : " + f()); }
                catch (Exception e) { rates++; texte.AppendLine("RATÉ  " + nom + " : " + e); }
            }
            void Exiger(bool vrai, string quoi) { if (!vrai) throw new InvalidOperationException(quoi); }

            Essai("Mémoire", () =>
            {
                Ordinateur.Mesurer(out var t, out var u);
                Exiger(t > 1L << 30 && u > 0 && u < t, t + " / " + u);
                return Memoire.Texte(Memoire.EnGo(u)) + " / " + Memoire.Installee(t) + " Go";
            });
            Essai("Programmes", () =>
            {
                var moi = System.Diagnostics.Process.GetCurrentProcess();
                var p = Ordinateur.Processus();
                var m = p.Single(x => x.Id == moi.Id);
                Exiger(m.Nom.Equals("Taniere.exe", StringComparison.OrdinalIgnoreCase), m.Nom);
                Exiger(m.Octets > 1 << 20 && m.Octets < 1 << 30, "octets : " + m.Octets);
                return p.Count + " programmes, Tanière utilise " + m.Octets / (1 << 20) + " Mo";
            });
            List<AppInstallee> apps = null;
            Essai("Logiciels installés", () =>
            {
                apps = Logiciels.Installes().Result;
                Exiger(apps.Count > 3, "seulement " + apps.Count);
                return apps.Count + ", dont " + string.Join(", ", apps.Take(5).Select(a => a.Nom));
            });
            Essai("Icônes", () =>
            {
                var n = apps.Take(20).Count(a => Logiciels.Image(a.Cible, 96).Result != null);
                Exiger(n > 0, "aucune");
                return n + " sur " + Math.Min(20, apps.Count);
            });
            Essai("Lancer, retrouver, afficher et fermer", () =>
            {
                var exe = Path.Combine(Environment.SystemDirectory, "charmap.exe");
                Logiciels.Lancer(new Entree { Nom = "Essai", Cible = "fichier:" + exe });
                LogicielOuvert o = null;
                for (var i = 0; i < 60 && o == null; i++) { Thread.Sleep(250); o = Ordinateur.Ouverts().FirstOrDefault(x => x.Processus == "charmap"); }
                Exiger(o != null, "fenêtre introuvable");
                Ordinateur.Afficher(o);
                Ordinateur.Fermer(o);
                for (var i = 0; i < 40 && !Ordinateur.EstFerme(o); i++) Thread.Sleep(250);
                Exiger(Ordinateur.EstFerme(o), "toujours ouverte");
                return o.Nom;
            });
            Essai("Ouverture à l’allumage", () =>
            {
                var avant = Allumage.Actif;
                Allumage.Actif = true;
                Exiger(Allumage.Actif, "non activée");
                Allumage.Actif = false;
                Exiger(!Allumage.Actif, "non désactivée");
                Allumage.Actif = avant;
                return "activée puis désactivée";
            });
            Essai("Couper un programme au démarrage", () =>
            {
                const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run", Nom = "TaniereEssai";
                using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(Run)) k.SetValue(Nom, "\"C:\\Essai\\essai.exe\" /x");
                ProgrammeAuDemarrage Lui() => Allegement.AuDemarrage().Single(p => p.Cle == Nom);
                try
                {
                    Exiger(Lui().Actif && Lui().Modifiable && Lui().Processus == "essai", "mal lu");
                    Allegement.Changer(Lui(), false);
                    Exiger(!Lui().Actif, "toujours actif");
                    Allegement.Changer(Lui(), true);
                    Exiger(Lui().Actif, "non remis");
                }
                finally
                {
                    using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(Run)) k.DeleteValue(Nom, false);
                    using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run")) k.DeleteValue(Nom, false);
                }
                return "coupé puis remis";
            });
            Essai("Extras de Windows", () =>
            {
                foreach (var x in Allegement.Extras)
                {
                    var avant = x.Actif;
                    x.Actif = false; Exiger(!x.Actif, x.Nom);
                    x.Actif = true; Exiger(x.Actif, x.Nom);
                    x.Actif = avant;
                }
                return "coupés puis remis";
            });
            Essai("Son", () => Son.Lire()?.ToString() ?? "pas de haut-parleur ici");
            Essai("Lumière", () => Lumiere.Lire()?.ToString() ?? "écran non réglable ici");
            Essai("Raccourci du volet", () =>
            {
                new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                var v = new Volet(new Fenetre(null, new Reglages()));
                Exiger(v.Ecouter(), "refusé");
                v.Montrer();
                Exiger(v.IsVisible, "volet invisible");
                v.Arreter();
                return Volet.Touches;
            });
            File.WriteAllText(fichier, texte.ToString(), Encoding.UTF8);
            return rates == 0 ? 0 : 1;
        }
    }
}
