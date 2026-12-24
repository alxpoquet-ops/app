using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls.Primitives;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Interface;
using Taniere.Systeme;

namespace Taniere.Essais
{
    /// <summary>Photographie chaque écran avec des données d'exemple, à deux tailles.</summary>
    internal static class Captures
    {
        private static string dossier;
        private static Size taille;
        private static Fenetre f;

        public static int Faire(string ou)
        {
            Thread.CurrentThread.CurrentCulture = CultureInfo.GetCultureInfo("fr-FR");
            Ordinateur.Exemple = true;
            dossier = ou;
            Directory.CreateDirectory(ou);
            new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            Interface.Style.ChargerPolice();
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            PreparerFichiers();
            foreach (var t in new[] { new Size(1366, 768), new Size(1920, 1200) })
            {
                taille = t;
                Pages(Exemple());
                var grand = Exemple();
                grand.TailleTexte = 2;
                TresGrand(grand);
                var nuit = Exemple();
                nuit.Nuit = true;
                Ouvrir(nuit);
                foreach (var p in new[] { "Accueil", "Applis", "Ouvert", "Fichiers", "Alléger", "Réglages" }) { f.Aller(p); Photo("nuit-" + p.ToLowerInvariant().Replace("é", "e")); }
                Cliquer("Demander à Filou"); Cliquer("Je n’ai plus de son"); Photo("nuit-filou");
                Ouvrir(new Reglages());
                f.Aller("Accueil"); Photo("accueil-vide");
                f.Accueillir("Bienvenue dans Tanière", "Juste essayer", "Installer sur ce PC"); Photo("bienvenue");
            }
            f.Close();
            return 0;
        }

        private static Reglages Exemple()
        {
            var noms = new[] { "Dofus", "Minecraft Launcher", "Petit Planet", "League of Legends", "Steam", "Google Chrome", "Discord" };
            var r = new Reglages { Entrees = Catalogue.Composer(noms.Select(n => new AppInstallee { Nom = n, Cible = "app:" + n })) };
            r.Entrees[0].TempsSecondes = 45200;
            r.Entrees[0].DernierJeu = Temps.Jour(DateTime.Now.AddDays(-1));
            r.ArreterAvantJeu.Add("onedrive");
            r.Endroits.Add(new Endroit { Nom = "Le Grenier", Chemin = Path.Combine(Dossiers.Exemple, "Le Grenier") });
            r.Endroits.Add(new Endroit { Nom = "Chez Mamie", Chemin = @"\\localhost\absent" });
            r.Noter("Transparence : coupé", "a", "b", "d:1", "d:0", DateTime.Now);
            r.Noter("OneDrive ne démarre plus avec Windows", "a", "c", null, "b:03", DateTime.Now);
            return r;
        }

        private static void Pages(Reglages r)
        {
            Ouvrir(r);
            f.Aller("Accueil"); Photo("accueil");
            foreach (var p in new[] { "Applis", "Fichiers", "Alléger", "Réglages", "Accueil" })
            {
                Cliquer(p);
                if (f.PageActuelle != p) throw new InvalidOperationException("Le clic ne mène pas à " + p);
            }
            Cliquer("Date et calendrier"); Photo("calendrier"); Cliquer("Mois d’après"); Cliquer("Fermer");
            Cliquer("Minecraft");
            if (Chercher("Jouer à Minecraft") == null) throw new InvalidOperationException("Le clic ne choisit pas Minecraft");
            Cliquer("Ajouter un jeu"); Photo("ajouter-jeu"); Cliquer("Annuler");
            Cliquer("Ajouter un outil"); Photo("ajouter-outil"); Cliquer("Annuler");
            f.Rechercher("mine"); Photo("recherche"); Cliquer("Fermer");
            Cliquer("Modifier Minecraft"); Photo("modifier"); Cliquer("Annuler");
            var lol = r.Entrees.First(e => e.Nom == "League of Legends");
            lol.Image = Path.Combine(Dossiers.Exemple, "Photos", "Coucher de soleil.jpg");
            f.Choisir(lol); Photo("accueil-image");
            // Beaucoup de jeux et d'outils : les rangées dépassent de l'écran, et leurs flèches font venir la suite.
            var enPlus = new[] { "Le Château", "Course des bois", "Petite ferme", "Cartes et dés", "Navigateur 2", "Dessin", "Radio", "Calculs" }
                .Select((n, i) => new Entree { Nom = n, EstJeu = i < 4, Icone = i < 4 ? "" : new[] { "globe", "crayon", "note", "grille" }[i - 4], Couleur = i % 6, Cible = "fichier:" + n }).ToList();
            r.Entrees.AddRange(enPlus);
            f.Aller("Accueil"); Photo("accueil-beaucoup");
            Cliquer("Jeux suivants"); Cliquer("Outils suivants"); Photo("accueil-suite");
            r.Entrees.RemoveAll(enPlus.Contains);
            lol.Image = "";
            f.Ouvrir(r.Entrees.First(e => e.EstJeu && e.MemoireConseillee > 2)); Photo("place"); Cliquer("Annuler");

            f.Aller("Ouvert"); Photo("ouvert");

            f.Aller("Applis"); Photo("applis");
            Cliquer("Installer une appli"); Photo("applis-installer"); Cliquer("Fermer");

            f.Aller("Fichiers"); Photo("fichiers");
            Cliquer("Vacances"); Photo("fichiers-dossier");
            Cliquer("Revenir au dossier d’avant"); Passer(20);
            f.MontrerTenu("Forêt.jpg", "Vacances"); Photo("fichiers-glisser"); f.LacherTout();
            f.MontrerAnnuler(); Photo("fichiers-annuler"); Cliquer("Annuler ce geste");
            Cliquer("Choisir"); Cliquer("Coucher de soleil.jpg"); Cliquer("Forêt.jpg"); Photo("fichiers-choix");
            Cliquer("Copier vers…"); Photo("fichiers-copier"); Cliquer("Annuler");
            Cliquer("Terminé");
            Cliquer("Autres actions"); Photo("fichiers-actions"); Cliquer("Nouveau dossier"); Photo("fichiers-nouveau"); Cliquer("Annuler");
            Cliquer("Ajouter un endroit"); Photo("fichiers-ajouter"); Cliquer("Annuler");
            Cliquer("Coucher de soleil.jpg"); Photo("photo"); Cliquer("Photo suivante"); Passer(20); Cliquer("Fermer la photo");
            Cliquer("Documents"); Photo("fichiers-documents");
            f.ActionsSurLePremier(); Photo("fichiers-clic-droit"); Cliquer("Propriétés"); Passer(20); Photo("fichiers-proprietes"); Cliquer("Fermer");
            f.ActionsSurLePremier(); Cliquer("Couper"); Photo("fichiers-coller"); Cliquer("Annuler");
            r.FichiersEnListe = true; Cliquer("Documents"); Photo("fichiers-liste"); r.FichiersEnListe = false;
            Cliquer("Ce PC"); Photo("fichiers-ce-pc");
            Cliquer("Récents"); Passer(40); Photo("fichiers-recents");
            Cliquer("Corbeille"); Passer(40); Photo("fichiers-corbeille");
            Cliquer("Le Grenier"); Photo("grenier");
            Cliquer("Chez Mamie"); Passer(60); Photo("grenier-absent");

            f.Aller("Alléger"); Photo("alleger-allumage");
            f.MontrerAlleger("En ce moment"); Photo("alleger-moment");
            f.MontrerAlleger("Avant un jeu"); Photo("alleger-jeu");
            f.MontrerAlleger("Ménage"); Photo("alleger-menage");
            f.Aller("Réglages"); Photo("reglages-pc");
            f.MontrerReglages("Windows"); Photo("reglages-windows");
            f.MontrerReglages("Tanière"); Photo("reglages-taniere");

            f.Aller("Accueil");
            f.Dire("Je suis Filou. Clique sur moi si tu cherches quelque chose !"); Photo("filou-conseil");
            Cliquer("Demander à Filou"); Photo("filou");
            Cliquer("Comment ajouter un jeu ?"); Photo("filou-reponse");
            Cliquer("Recommencer");
            f.Poser("mon jeu rame"); f.Poser("la clé usb"); f.Poser("quelle est la capitale du Pérou ?"); Photo("filou-suite");
            Cliquer("Recommencer");
            f.Poser("je n'entends plus rien, y'a pas de son"); Cliquer("Son, lumière, texte"); Photo("filou-montre");
            f.Aller("Accueil");
            Cliquer("Demander à Filou"); Cliquer("Cacher Filou"); Photo("filou-cache");
            r.Assistant = true;

            var v = new Volet(f) { Left = 0, Top = 0, Width = 400, Height = 768, ShowActivated = false };
            v.Content = v.Contenu();
            v.Show();
            Photo("volet", (FrameworkElement)v.Content);
            v.Discuter(true);
            Photo("volet-filou", (FrameworkElement)v.Content);
            v.Arreter();
            Avis.Montrer("Mémoire presque pleine", "Il reste 0,6 Go. " + Volet.Touches + " pour voir ce qui est ouvert.", 30);
            var avis = Application.Current.Windows.OfType<Avis>().Single();
            Photo("avis", (FrameworkElement)avis.Content);
            avis.Close();
            var b = new Boite { ShowActivated = false };
            b.Show();
            Photo("desinstaller", (FrameworkElement)b.Content);
            b.Close();
        }

        private static void TresGrand(Reglages r)
        {
            Ouvrir(r);
            f.Aller("Accueil"); Photo("grand-accueil");
            f.Aller("Ouvert"); Photo("grand-ouvert");
            f.Aller("Fichiers"); Photo("grand-fichiers");
            Cliquer("Choisir"); Cliquer("Coucher de soleil.jpg"); Photo("grand-fichiers-choix");
            Cliquer("Terminé");
            f.Aller("Alléger"); Photo("grand-alleger-allumage");
            f.MontrerAlleger("En ce moment"); Photo("grand-alleger-moment");
            f.Aller("Réglages"); Photo("grand-reglages-pc");
            f.MontrerReglages("Tanière"); Photo("grand-reglages-taniere");
            f.Accueillir("Bienvenue dans Tanière", "Juste essayer", "Installer sur ce PC"); Photo("grand-bienvenue");
        }

        private static void Ouvrir(Reglages r)
        {
            f?.Close();
            Interface.Style.Peindre(r.Nuit);
            f = new Fenetre(null, r) { Left = 0, Top = 0, ShowActivated = false };
            f.SourceInitialized += (_, __) => HwndSource.FromHwnd(new WindowInteropHelper(f).Handle).AddHook(PlusGrandQueLEcran);
            f.Show();
            const uint SansBouger = 0x2, SansPasserDevant = 0x4 | 0x10;
            SetWindowPos(new WindowInteropHelper(f).Handle, IntPtr.Zero, 0, 0, (int)taille.Width, (int)taille.Height, SansBouger | SansPasserDevant);
            SetCursorPos(0, 700); // dans la marge de gauche, où elle ne survole aucun bouton
            f.UpdateLayout();
            if (f.ActualWidth != taille.Width || f.ActualHeight != taille.Height) throw new InvalidOperationException("Fenêtre de " + f.ActualWidth + " sur " + f.ActualHeight);
        }

        [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr h, IntPtr apres, int x, int y, int l, int c, uint options);

        /// <summary>Windows limite une fenêtre à la taille de l'écran, souvent petit sur une machine d'essai. WPF lit ensuite cette limite et la garde.</summary>
        private static IntPtr PlusGrandQueLEcran(IntPtr h, int m, IntPtr w, IntPtr l, ref bool traite)
        {
            const int Limites = 0x24, LargeurMax = 32, HauteurMax = 36;
            if (m != Limites) return IntPtr.Zero;
            Marshal.WriteInt32(l, LargeurMax, 4000);
            Marshal.WriteInt32(l, HauteurMax, 3000);
            return IntPtr.Zero;
        }

        /// <summary>Laisse le temps aux lectures faites derrière d'arriver à l'écran.</summary>
        private static void Passer(int n)
        {
            for (var i = 0; i < n; i++) { Thread.Sleep(20); f.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle); }
        }

        private static void Photo(string nom, FrameworkElement e = null)
        {
            Passer(45);
            // Le volet et les petits messages sont des fenêtres à part : leur fond n'est pas dans leur contenu.
            var place = e == null ? taille : new Size(((FrameworkElement)e.Parent).ActualWidth, ((FrameworkElement)e.Parent).ActualHeight);
            var fond = new DrawingVisual();
            using (var d = fond.RenderOpen()) d.DrawRectangle(Interface.Style.Fond, null, new Rect(place));
            var image = new RenderTargetBitmap((int)place.Width, (int)place.Height, 96, 96, PixelFormats.Pbgra32);
            image.Render(fond);
            image.Render(e ?? (FrameworkElement)f.Content);
            var png = new PngBitmapEncoder();
            png.Frames.Add(BitmapFrame.Create(image));
            using (var s = File.Create(Path.Combine(dossier, taille.Width + "-" + nom + ".png"))) png.Save(s);
        }

        private static ButtonBase Chercher(string nom) { f.UpdateLayout(); return Fenetre.Retrouver((DependencyObject)f.Content, nom); }

        private static void Cliquer(string nom)
        {
            var b = Chercher(nom) ?? throw new InvalidOperationException("Bouton introuvable : " + nom + " (page " + f.PageActuelle + ")");
            b.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent, b));
            Passer(3);
        }

        /// <summary>De faux dossiers dans les fichiers provisoires, avec des images dessinées sur place.</summary>
        private static void PreparerFichiers()
        {
            void Image(string chemin, string haut, string bas, int l, int h, int jours)
            {
                var c = Path.Combine(Dossiers.Exemple, chemin);
                Directory.CreateDirectory(Path.GetDirectoryName(c));
                var d = new DrawingVisual();
                using (var x = d.RenderOpen())
                {
                    x.DrawRectangle(new LinearGradientBrush((Color)ColorConverter.ConvertFromString(haut), (Color)ColorConverter.ConvertFromString(bas), 90), null, new Rect(0, 0, l, h));
                    x.DrawEllipse(new SolidColorBrush(Color.FromArgb(200, 255, 240, 200)), null, new Point(l * .68, h * .36), h * .11, h * .11);
                    x.DrawEllipse(new SolidColorBrush(Color.FromArgb(150, 10, 20, 30)), null, new Point(l * .3, h * 1.2), l * .7, h * .5);
                }
                var image = new RenderTargetBitmap(l, h, 96, 96, PixelFormats.Pbgra32);
                image.Render(d);
                var j = new JpegBitmapEncoder();
                j.Frames.Add(BitmapFrame.Create(image));
                using (var s = File.Create(c)) j.Save(s);
                File.SetLastWriteTime(c, DateTime.Now.AddDays(-jours));
            }
            void Fichier(string chemin, int octets, int jours)
            {
                var c = Path.Combine(Dossiers.Exemple, chemin);
                Directory.CreateDirectory(Path.GetDirectoryName(c));
                File.WriteAllBytes(c, new byte[octets]);
                File.SetLastWriteTime(c, DateTime.Now.AddDays(-jours));
            }
            Image(@"Photos\Coucher de soleil.jpg", "#2B1B4D", "#FF8A5B", 1600, 1000, 0);
            Image(@"Photos\Forêt.jpg", "#BFE3C0", "#1F6B3A", 1600, 1000, 1);
            Image(@"Photos\Portrait de Mamie au jardin en été.jpg", "#9CD3FF", "#F2C9A0", 900, 1400, 4);
            for (var i = 1; i <= 24; i++) Image(@"Photos\IMG_" + (4200 + i) + ".jpg", i % 3 == 0 ? "#1D3BC9" : i % 3 == 1 ? "#C2497A" : "#0E7C86", i % 2 == 0 ? "#FFD9A0" : "#E8F0FF", 1200, 800, 10 + i * 9);
            Image(@"Photos\Vacances\Plage.jpg", "#7FD0FF", "#FFE6B0", 1600, 1000, 200);
            Fichier(@"Photos\Vacances\Bateau.mp4", 9 << 20, 201);
            Directory.CreateDirectory(Path.Combine(Dossiers.Exemple, @"Photos\Noël"));
            Directory.CreateDirectory(Path.Combine(Dossiers.Exemple, @"Documents\Impôts"));
            Fichier(@"Documents\Facture électricité.pdf", 240000, 3);
            Fichier(@"Documents\Liste de courses.txt", 900, 0);
            Fichier(@"Documents\Recette des crêpes de tante Suzanne pour douze personnes.docx", 40000, 60);
            Fichier(@"Documents\setup-imprimante.exe", 5 << 20, 90);
            Fichier(@"Documents\Musique de fête.mp3", 4 << 20, 400);
            Fichier(@"Documents\Sauvegarde.zip", 60 << 20, 30);
            foreach (var d in new[] { "Devoirs", "Films", "Musique", "Photos de famille" }) Directory.CreateDirectory(Path.Combine(Dossiers.Exemple, "Le Grenier", d));
            Image(@"Le Grenier\Anniversaire.jpg", "#C2497A", "#FFD9A0", 1600, 1000, 12);
            Image(@"Le Grenier\Le jardin.jpg", "#BFE3C0", "#1F6B3A", 1600, 1000, 40);
            Fichier(@"Le Grenier\Assurance maison.pdf", 180000, 70);
        }
    }
}
