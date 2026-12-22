using System;
using System.Linq;
using System.Windows;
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
        private readonly Fenetre principale;
        private IntPtr poignee, dAvant;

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
            Deactivated += (_, __) => Hide();
            KeyDown += (_, e) => { if (e.Key == Key.Escape) Rendre(); };
            Closing += (_, e) => { if (!Fermeture) { e.Cancel = true; Hide(); } };
        }

        public bool Fermeture;

        /// <summary>Réserve le raccourci. Rend faux si un autre logiciel l'utilise déjà.</summary>
        public bool Ecouter()
        {
            poignee = new WindowInteropHelper(this).EnsureHandle();
            HwndSource.FromHwnd(poignee).AddHook(Message);
            const uint Alt = 1, Ctrl = 2, SansRepetition = 0x4000;
            if (Natif.RegisterHotKey(poignee, 1, Alt | Ctrl | SansRepetition, 'T')) return true;
            if (!Natif.RegisterHotKey(poignee, 1, Alt | Ctrl | SansRepetition, 0x79)) return false;
            Touches = "Ctrl + Alt + F10";
            return true;
        }

        public void Arreter()
        {
            if (poignee != IntPtr.Zero) Natif.UnregisterHotKey(poignee, 1);
            Fermeture = true;
            Close();
        }

        private IntPtr Message(IntPtr h, int m, IntPtr w, IntPtr l, ref bool traite)
        {
            if (m != 0x0312) return IntPtr.Zero;
            traite = true;
            if (IsVisible) Rendre(); else Montrer();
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
            var e = Height / 768;
            Width = 400 * e;
            var c = Contenu();
            c.LayoutTransform = new ScaleTransform(e, e);
            Content = c;
            Show();
            Activate();
            c.MoveFocus(new TraversalRequest(FocusNavigationDirection.First));
        }

        public FrameworkElement Contenu()
        {
            Ordinateur.Mesurer(out var total, out var utilise);
            var ouverts = Ordinateur.Ouverts();
            var liste = new StackPanel();
            var premier = true;
            foreach (var x in ouverts)
            {
                var o = x;
                var entree = principale.Reglages.Entrees.FirstOrDefault(n => n.Processus.Any(p => Memoire.Famille(p) == o.Processus));
                var encre = premier ? Fond : Blanc;
                var b = Bouton(Colonnes("38 *", Icones.Creer(entree != null && entree.Icone.Length > 0 ? entree.Icone : "grille", 24, encre), Texte(o.Nom, 18, FontWeights.SemiBold, encre)),
                    premier ? Blanc : Panneau, 12, () => { Hide(); Ordinateur.Afficher(o); }, o.Nom);
                b.Height = 58;
                b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                b.Padding = new Thickness(16, 0, 16, 0);
                liste.Children.Add(Place(b, 3, 5, 3, 5));
                premier = false;
            }
            if (ouverts.Count == 0) liste.Children.Add(Paragraphe("Rien d’autre n’est ouvert.", 18));
            var accueil = BoutonTexte("Accueil de Tanière", false, () => { Hide(); principale.Revenir(); }, 58);
            liste.Children.Add(Place(accueil, 3, 14, 3, 5));

            var bas = Colonne(10, Colonnes("* a", Texte("Mémoire", 17, FontWeights.SemiBold), Texte(Memoire.Texte(Memoire.EnGo(utilise)) + " / " + Memoire.Installee(total) + " Go", 17, FontWeights.SemiBold)),
                Jauge((double)utilise / total, 10, Ligne, utilise > total * .88 ? Alerte : Bleu),
                Texte("Échap pour revenir au jeu", 15, FontWeights.Normal, Doux));
            var titre = Texte("Aller vers", 34, FontWeights.ExtraBold);
            titre.Margin = new Thickness(3, 0, 0, 12);
            var g = new DockPanel { Margin = new Thickness(33, 34, 33, 34), Width = 334 };
            DockPanel.SetDock(titre, Dock.Top);
            DockPanel.SetDock(bas, Dock.Bottom);
            bas.Margin = new Thickness(3, 14, 3, 0);
            g.Children.Add(titre);
            g.Children.Add(bas);
            g.Children.Add(new ScrollViewer { Content = liste, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false });
            return g;
        }
    }

    /// <summary>Le petit message « mémoire presque pleine ». Il ne prend jamais la main sur le jeu.</summary>
    internal sealed class Avis : Window
    {
        private static DateTime dernier = DateTime.MinValue;

        public static void VerifierMemoire()
        {
            Ordinateur.Mesurer(out var total, out var utilise);
            if (utilise < total * .92 || DateTime.Now - dernier < TimeSpan.FromMinutes(15)) return;
            dernier = DateTime.Now;
            new Avis(Memoire.Texte(Memoire.EnGo(total - utilise))).Show();
        }

        private Avis(string reste)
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
            Content = Place(Colonne(4, Texte("Mémoire presque pleine", 19, FontWeights.ExtraBold, Alerte),
                Texte("Il reste " + reste + " Go. " + Volet.Touches + " pour voir ce qui est ouvert.", 16, FontWeights.Normal)), 24, 18, 24, 18);
            SourceInitialized += (_, __) =>
            {
                const int StyleEtendu = -20, SansActivation = 0x08000000, FenetreOutil = 0x80, Traversable = 0x20;
                var h = new WindowInteropHelper(this).Handle;
                Natif.SetWindowLong(h, StyleEtendu, Natif.GetWindowLong(h, StyleEtendu) | SansActivation | FenetreOutil | Traversable);
            };
            var t = new DispatcherTimer { Interval = TimeSpan.FromSeconds(8) };
            t.Tick += (_, __) => { t.Stop(); Close(); };
            t.Start();
        }
    }
}
