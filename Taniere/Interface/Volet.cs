using System;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>
    /// Le volet de gauche, appelé au clavier pendant un jeu. C'est une fenêtre ordinaire placée
    /// au-dessus des autres : rien n'est ajouté dans le jeu lui-même.
    /// </summary>
    internal sealed class Volet : Window
    {
        public static string Touches = "Ctrl + Alt + T";
        private const int Appel = 1, PlusFort = 2, MoinsFort = 3, Muet = 4;
        private readonly Fenetre principale;
        private IntPtr poignee, dAvant;
        private int? lumiere;
        private string aConfirmer;
        private double defilement;
        private Filou filou;
        private bool discute;
        private Button premier;

        public Volet(Fenetre f)
        {
            principale = f;
            Title = "Volet de Tanière";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            ShowInTaskbar = false;
            Topmost = true;
            FontFamily = Police;
            UseLayoutRounding = true;
            Colorer();
            UnCoupALaFois(this);
            SetValue(AuxTouches, true);
            Deactivated += (_, __) => Cacher();
            KeyDown += (_, e) =>
            {
                if (e.Key == Key.Escape && discute) Discuter(false);
                else if (e.Key == Key.Escape) Rendre();
                else if (e.Key == Key.F1) Discuter(!discute);
            };
            Closing += (_, e) => { if (!Fermeture) { e.Cancel = true; Cacher(); } };
            Bureau.Change += TouchesDuSon;
        }

        public bool Fermeture;

        /// <summary>Réserve le raccourci. Rend faux si un autre logiciel l'utilise déjà.</summary>
        public bool Ecouter()
        {
            poignee = new WindowInteropHelper(this).EnsureHandle();
            HwndSource.FromHwnd(poignee).AddHook(Message);
            const uint Alt = 1, Ctrl = 2, SansRepetition = 0x4000;
            if (Natif.RegisterHotKey(poignee, Appel, Alt | Ctrl | SansRepetition, 'T')) return true;
            if (!Natif.RegisterHotKey(poignee, Appel, Alt | Ctrl | SansRepetition, 0x79)) return false;
            Touches = "Ctrl + Alt + F10";
            return true;
        }

        /// <summary>Les touches du volume sont lues par le bureau de Windows : quand il est coupé pour un jeu, Tanière prend le relais.</summary>
        private void TouchesDuSon()
        {
            if (poignee == IntPtr.Zero) return;
            foreach (var t in new[] { new { Numero = PlusFort, Touche = 0xAFu }, new { Numero = MoinsFort, Touche = 0xAEu }, new { Numero = Muet, Touche = 0xADu } })
                if (Bureau.Coupe) Natif.RegisterHotKey(poignee, t.Numero, 0, t.Touche);
                else Natif.UnregisterHotKey(poignee, t.Numero);
        }

        public void Arreter()
        {
            Bureau.Change -= TouchesDuSon;
            if (poignee != IntPtr.Zero) foreach (var n in new[] { Appel, PlusFort, MoinsFort, Muet }) Natif.UnregisterHotKey(poignee, n);
            Fermeture = true;
            Close();
        }

        private IntPtr Message(IntPtr h, int m, IntPtr w, IntPtr l, ref bool traite)
        {
            if (m != 0x0312) return IntPtr.Zero;
            traite = true;
            var numero = w.ToInt32();
            if (numero == Appel) { if (IsVisible) Rendre(); else Montrer(); }
            else if (Son.Lire() is int son)
            {
                if (numero == Muet) Son.Couper(!Son.Coupe);
                else { Son.Regler(son + (numero == PlusFort ? 4 : -4)); Son.Couper(false); }
                Avis.Montrer(Son.Coupe ? "Son coupé" : "Son : " + Son.Lire() + " %", "", 1.6);
            }
            return IntPtr.Zero;
        }

        private void Colorer()
        {
            Background = Fond;
            Habiller(Resources);
            filou = new Filou(76);
        }

        /// <summary>Caché, le volet ne garde rien : ni liste, ni image, ni minuterie.</summary>
        private void Cacher()
        {
            Hide();
            filou.Endormir();
            discute = false;
            Content = null;
        }

        /// <summary>Referme le volet et rend la main au jeu.</summary>
        private void Rendre()
        {
            Cacher();
            if (Natif.IsWindow(dAvant)) Natif.SetForegroundWindow(dAvant);
        }

        public void Montrer()
        {
            dAvant = Natif.GetForegroundWindow();
            Left = Top = 0;
            Height = SystemParameters.PrimaryScreenHeight;
            Width = 400 * Height / 768;
            aConfirmer = null;
            Colorer(); // les couleurs du jour ou de la nuit ont pu changer depuis
            Dessiner();
            Show();
            Activate();
            premier.Focus();
            LireLumiere();
        }

        private async void LireLumiere()
        {
            var lue = await Task.Run(new Func<int?>(Lumiere.Lire));
            if (lue == lumiere) return;
            lumiere = lue;
            if (IsVisible) Dessiner();
        }

        /// <summary>Redessine sans perdre le bouton sous les doigts.</summary>
        private void Dessiner()
        {
            var repere = Keyboard.FocusedElement is DependencyObject d && IsAncestorOf(d) ? AutomationProperties.GetName(d) : "";
            var c = Contenu();
            var e = Height / 768;
            c.LayoutTransform = new ScaleTransform(e, e);
            Content = c;
            UpdateLayout();
            if (repere.Length > 0) Fenetre.Retrouver(c, repere)?.Focus();
        }

        /// <summary>Passe de la liste à la discussion avec Filou, et retour.</summary>
        public void Discuter(bool oui)
        {
            discute = oui;
            Dessiner();
            if (oui) ((Discussion)((DockPanel)Content).Children[1]).Ecrire();
            else premier.Focus();
        }

        public FrameworkElement Contenu()
        {
            (filou.Parent as ContentControl)?.SetValue(ContentProperty, null); // il change de bouton à chaque dessin
            var bulle = new Touche { Content = filou, Background = Rien, Rayon = 38, Width = 76, Height = 76 };
            AutomationProperties.SetName(bulle, discute ? "Revenir à la liste" : "Demander à " + Filou.SonNom);
            bulle.Click += (_, __) => Discuter(!discute);
            var g = new DockPanel { Margin = new Thickness(26, 28, 24, 24), Width = 350 };
            FrameworkElement titre = Texte(discute ? Filou.SonNom : "Aller vers", 32, FontWeights.ExtraBold);
            if (discute)
            {
                var retour = Bouton(Icones.Creer("retour", 26, Encre), Panneau, 18, () => Discuter(false), "Retour");
                retour.Width = retour.Height = 54;
                titre = Rangee(14, retour, titre);
            }
            var tete = Place(Colonnes("* a", titre, bulle), 4, 0, 2, 14);
            DockPanel.SetDock(tete, Dock.Top);
            g.Children.Add(tete);
            if (discute)
            {
                g.Children.Add(new Discussion(principale, filou, "Jeu", (geste, m) => { Cacher(); principale.FaireDevant(geste, m); }));
                return g;
            }

            Ordinateur.Mesurer(out var total, out var utilise);
            var ouverts = Ordinateur.Ouverts(principale.Reglages.Entrees).Where(o => o.Fenetres.Count > 0).ToList();
            var liste = new StackPanel();
            premier = null;
            // Celui qu'on vient de quitter, en grand et en premier.
            var devant = ouverts.FirstOrDefault(o => o.Fenetres.Any(f => f.Poignee == dAvant)) ?? ouverts.FirstOrDefault(o => principale.EntreeDe(o).EstJeu);
            foreach (var o in ouverts.OrderBy(o => o == devant ? 0 : 1))
            {
                var entree = principale.EntreeDe(o);
                var encre = o == devant ? SurPrincipal : Encre;
                var dessin = Fenetre.Dessin(entree, 24, 2);
                dessin.HorizontalAlignment = HorizontalAlignment.Center;
                var carre = new Border { Width = 42, Height = 42, CornerRadius = new CornerRadius(13), Background = Palette(entree.Couleur)[1], Child = dessin, HorizontalAlignment = HorizontalAlignment.Left };
                var nom = Texte(o.Nom, 18, FontWeights.SemiBold, encre);
                var voir = Bouton(Colonnes("54 *", carre, o == devant ? Colonne(0, Texte("Reprendre", 14.5, FontWeights.Normal, encre), nom) : (UIElement)nom), o == devant ? Principal : Panneau, 18,
                    () => { if (o == devant && o.Fenetres.Any(f => f.Poignee == dAvant)) Rendre(); else { Cacher(); principale.Reprendre(o, entree); } }, (o == devant ? "Reprendre " : "") + o.Nom);
                voir.Height = o == devant ? 72 : 62;
                voir.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                voir.Padding = new Thickness(10, 0, 10, 0);
                premier = premier ?? voir;
                // Fermer un jeu par erreur ferait perdre une partie : il faut appuyer deux fois.
                var cle = o.Processus + o.Cible;
                var sur = aConfirmer == cle;
                var fermer = UneFois(Bouton(sur ? (object)Texte("Fermer ?", 16, FontWeights.Bold, SurAlerte) : Icones.Creer("croix", 20, Doux), sur ? Alerte : Rien, 16, () =>
                {
                    if (entree.EstJeu && !sur) { aConfirmer = cle; Dessiner(); }
                    else Fermer(o);
                }, "Fermer " + o.Nom));
                fermer.Height = 54;
                fermer.Width = sur ? 96 : 48;
                liste.Children.Add(Place(Colonnes("* a", voir, Place(fermer, 6)), 4, 4, 4, 6));
            }
            if (ouverts.Count == 0) liste.Children.Add(Place(Paragraphe("Rien d’autre n’est ouvert.", 18), 4, 0, 0, 8));
            var accueil = BoutonTexte("Accueil de Tanière", false, () => { Cacher(); principale.Revenir(); }, 60);
            premier = premier ?? accueil;
            liste.Children.Add(Place(accueil, 4, 10, 4, 6));

            var bas = new StackPanel();
            var son = Son.Lire();
            if (son != null) bas.Children.Add(Reglette("son", "Son", son.Value, n => Son.Regler(n)));
            if (lumiere != null) bas.Children.Add(Reglette("lumiere", "Lumière", lumiere.Value, n => { lumiere = Math.Max(5, Math.Min(100, n)); Lumiere.Regler(n); }));
            bas.Children.Add(Place(Colonne(9, Colonnes("* a", Texte("Mémoire", 17, FontWeights.SemiBold), Texte(Memoire.Texte(Memoire.EnGo(utilise)) + " / " + Memoire.Installee(total) + " Go", 17, FontWeights.SemiBold)),
                Jauge((double)utilise / total, 10, Ligne, utilise > total * .88 ? Alerte : Bleu),
                Texte("Échap pour revenir au jeu", 15, FontWeights.Normal, Doux)), 0, 8));
            DockPanel.SetDock(bas, Dock.Bottom);
            bas.Margin = new Thickness(4, 12, 4, 0);
            g.Children.Add(bas);
            g.Children.Add(Defilante(liste, defilement, x => defilement = x));
            return g;
        }

        private FrameworkElement Reglette(string icone, string nom, int valeur, Action<int> regler)
        {
            Button Pas(string signe, int pas)
            {
                var b = Bouton(Icones.Creer(signe, 20, Encre, 2.6), Panneau, 16, () =>
                {
                    try { regler(valeur + pas); }
                    catch (Exception e) when (e is System.Management.ManagementException || e is System.Runtime.InteropServices.COMException || Registre.EstRefus(e)) { Journal.Noter("Réglage : " + nom, e); }
                    Dessiner();
                }, (pas > 0 ? "Plus, " : "Moins, ") + nom);
                b.Width = b.Height = 48;
                return b;
            }
            var jauge = Jauge(valeur / 100.0, 10, Ligne, Bleu);
            jauge.Margin = new Thickness(14, 0, 14, 0);
            return Place(Colonnes("40 a * a", Icones.Creer(icone, 26, Encre), Pas("moins", -10), jauge, Pas("plus", 10)), 0, 0, 0, 8);
        }

        private async void Fermer(LogicielOuvert o)
        {
            aConfirmer = null;
            Ordinateur.Fermer(o);
            for (var i = 0; i < 12 && !Ordinateur.EstFerme(o); i++) await Task.Delay(250);
            if (!IsVisible) return;
            if (Ordinateur.EstFerme(o)) Dessiner();
            // Toujours là : il pose sûrement une question du type « Enregistrer ? ».
            else { Cacher(); Ordinateur.Afficher(o); }
        }
    }

    /// <summary>Un petit message en haut de l'écran. Il ne prend jamais la main sur le jeu.</summary>
    internal sealed class Avis : Window
    {
        private static DateTime dernier = DateTime.MinValue;
        private static Avis courant;

        public static void VerifierMemoire()
        {
            Ordinateur.Mesurer(out var total, out var utilise);
            if (utilise < total * .92 || DateTime.Now - dernier < TimeSpan.FromMinutes(15)) return;
            dernier = DateTime.Now;
            Montrer("Mémoire presque pleine", "Il reste " + Memoire.Texte(Memoire.EnGo(total - utilise)) + " Go. " + Volet.Touches + " pour voir ce qui est ouvert.", 8);
        }

        public static void Montrer(string titre, string detail, double secondes)
        {
            courant?.Close();
            courant = new Avis(titre, detail, secondes);
            courant.Closed += (s, _) => { if (courant == s) courant = null; };
            courant.Show();
        }

        private Avis(string titre, string detail, double secondes)
        {
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            ShowInTaskbar = false;
            ShowActivated = false;
            Topmost = true;
            IsHitTestVisible = false;
            Background = Fond;
            FontFamily = Police;
            SizeToContent = SizeToContent.WidthAndHeight;
            Left = Top = 24;
            var c = Colonne(3, Texte(titre, 19, FontWeights.ExtraBold, detail.Length > 0 ? Alerte : Encre));
            if (detail.Length > 0) c.Children.Add(Place(Texte(detail, 16, FontWeights.Normal), 0, 3));
            c.VerticalAlignment = VerticalAlignment.Center;
            var tete = new Image { Source = Filou.Image("parle"), Width = 58, Height = 58, HorizontalAlignment = HorizontalAlignment.Left };
            RenderOptions.SetBitmapScalingMode(tete, BitmapScalingMode.HighQuality);
            Content = Place(Colonnes("74 *", tete, c), 18, 14, 26, 14);
            SourceInitialized += (_, __) =>
            {
                const int StyleEtendu = -20, SansActivation = 0x08000000, FenetreOutil = 0x80, Traversable = 0x20;
                var h = new WindowInteropHelper(this).Handle;
                Natif.SetWindowLong(h, StyleEtendu, Natif.GetWindowLong(h, StyleEtendu) | SansActivation | FenetreOutil | Traversable);
                Natif.Arrondir(h);
            };
            var t = new DispatcherTimer { Interval = TimeSpan.FromSeconds(secondes) };
            t.Tick += (_, __) => { t.Stop(); Close(); };
            t.Start();
        }
    }
}
