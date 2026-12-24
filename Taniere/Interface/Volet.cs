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

        public Volet(Fenetre f)
        {
            principale = f;
            Title = "Volet de Tanière";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            ShowInTaskbar = false;
            Topmost = true;
            Background = Fond;
            FontFamily = Police;
            UseLayoutRounding = true;
            Habiller(Resources);
            UnCoupALaFois(this);
            SetValue(AuxTouches, true);
            Deactivated += (_, __) => Hide();
            KeyDown += (_, e) => { if (e.Key == Key.Escape) Rendre(); };
            Closing += (_, e) => { if (!Fermeture) { e.Cancel = true; Hide(); } };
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

        /// <summary>Referme le volet et rend la main au jeu.</summary>
        private void Rendre()
        {
            Hide();
            if (Natif.IsWindow(dAvant)) Natif.SetForegroundWindow(dAvant);
        }

        public void Montrer()
        {
            dAvant = Natif.GetForegroundWindow();
            Left = Top = 0;
            Height = SystemParameters.PrimaryScreenHeight;
            Width = 400 * Height / 768;
            aConfirmer = null;
            Dessiner();
            Show();
            Activate();
            ((UIElement)Content).MoveFocus(new TraversalRequest(FocusNavigationDirection.First));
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

        public FrameworkElement Contenu()
        {
            Ordinateur.Mesurer(out var total, out var utilise);
            var ouverts = Ordinateur.Ouverts(principale.Reglages.Entrees).Where(o => o.Fenetres.Count > 0).ToList();
            var liste = new StackPanel();
            foreach (var o in ouverts)
            {
                var entree = principale.EntreeDe(o);
                var voir = Bouton(Colonnes("40 *", Fenetre.Dessin(entree, 24, 2), Texte(o.Nom, 18, FontWeights.SemiBold)), Panneau, 12, () => { Hide(); Ordinateur.Afficher(o); }, o.Nom);
                voir.Height = 56;
                voir.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                voir.Padding = new Thickness(16, 0, 10, 0);
                // Fermer un jeu par erreur ferait perdre une partie : il faut appuyer deux fois.
                var cle = o.Processus + o.Cible;
                var sur = aConfirmer == cle;
                var fermer = UneFois(Bouton(sur ? (object)Texte("Fermer ?", 16, FontWeights.Bold, SurAlerte) : Icones.Creer("croix", 20, Doux), sur ? Alerte : Rien, 12, () =>
                {
                    if (entree.EstJeu && !sur) { aConfirmer = cle; Dessiner(); }
                    else Fermer(o);
                }, "Fermer " + o.Nom));
                fermer.Height = 56;
                fermer.Width = sur ? 96 : 50;
                liste.Children.Add(Place(Colonnes("* a", voir, Place(fermer, 6)), 3, 4, 3, 4));
            }
            if (ouverts.Count == 0) liste.Children.Add(Place(Paragraphe("Rien d’autre n’est ouvert.", 18), 3, 0, 0, 8));
            liste.Children.Add(Place(BoutonTexte("Accueil de Tanière", false, () => { Hide(); principale.Revenir(); }, 56), 3, 12, 3, 5));

            var bas = new StackPanel();
            var son = Son.Lire();
            if (son != null) bas.Children.Add(Reglette("son", "Son", son.Value, n => Son.Regler(n)));
            if (lumiere != null) bas.Children.Add(Reglette("lumiere", "Lumière", lumiere.Value, n => { lumiere = Math.Max(5, Math.Min(100, n)); Lumiere.Regler(n); }));
            bas.Children.Add(Place(Colonne(10, Colonnes("* a", Texte("Mémoire", 17, FontWeights.SemiBold), Texte(Memoire.Texte(Memoire.EnGo(utilise)) + " / " + Memoire.Installee(total) + " Go", 17, FontWeights.SemiBold)),
                Jauge((double)utilise / total, 10, Ligne, utilise > total * .88 ? Alerte : Bleu),
                Texte("Échap pour revenir au jeu", 15, FontWeights.Normal, Doux)), 0, 12));
            var titre = Texte("Aller vers", 34, FontWeights.ExtraBold);
            titre.Margin = new Thickness(3, 0, 0, 12);
            var g = new DockPanel { Margin = new Thickness(30, 34, 30, 30), Width = 340 };
            DockPanel.SetDock(titre, Dock.Top);
            DockPanel.SetDock(bas, Dock.Bottom);
            bas.Margin = new Thickness(3, 12, 3, 0);
            g.Children.Add(titre);
            g.Children.Add(bas);
            g.Children.Add(Defilante(liste, defilement, x => defilement = x));
            return g;
        }

        private FrameworkElement Reglette(string icone, string nom, int valeur, Action<int> regler)
        {
            Button Pas(string signe, int pas)
            {
                var b = Bouton(Icones.Creer(signe, 20, Encre, 2.6), Panneau, 10, () =>
                {
                    try { regler(valeur + pas); }
                    catch (Exception e) when (e is System.Management.ManagementException || e is System.Runtime.InteropServices.COMException || Registre.EstRefus(e)) { Journal.Noter("Réglage : " + nom, e); }
                    Dessiner();
                }, (pas > 0 ? "Plus, " : "Moins, ") + nom);
                b.Width = b.Height = 46;
                return b;
            }
            var jauge = Jauge(valeur / 100.0, 10, Ligne, Encre);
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
            else { Hide(); Ordinateur.Afficher(o); }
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
            var c = Colonne(4, Texte(titre, 19, FontWeights.ExtraBold, detail.Length > 0 ? Alerte : Encre));
            if (detail.Length > 0) c.Children.Add(Place(Texte(detail, 16, FontWeights.Normal), 0, 4));
            Content = Place(c, 24, 18, 24, 18);
            SourceInitialized += (_, __) =>
            {
                const int StyleEtendu = -20, SansActivation = 0x08000000, FenetreOutil = 0x80, Traversable = 0x20;
                var h = new WindowInteropHelper(this).Handle;
                Natif.SetWindowLong(h, StyleEtendu, Natif.GetWindowLong(h, StyleEtendu) | SansActivation | FenetreOutil | Traversable);
            };
            var t = new DispatcherTimer { Interval = TimeSpan.FromSeconds(secondes) };
            t.Tick += (_, __) => { t.Stop(); Close(); };
            t.Start();
        }
    }
}
