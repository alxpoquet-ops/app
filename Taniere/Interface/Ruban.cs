using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media.Animation;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>
    /// Une rangée plus large que l'écran. La molette, le pavé tactile, le doigt et deux flèches la font glisser.
    /// Une flèche ne se montre que s'il reste quelque chose de son côté.
    /// </summary>
    internal sealed class Ruban : Grid
    {
        private const double Marge = 70; // la place d'une flèche

        private static readonly DependencyProperty OuProperty = DependencyProperty.Register("Ou", typeof(double), typeof(Ruban), new PropertyMetadata(0.0, (d, e) =>
        {
            var r = (Ruban)d;
            if (r.glisse) r.zone.ScrollToHorizontalOffset((double)e.NewValue);
        }));

        private readonly ScrollViewer zone;
        private readonly double pas;
        private double but;
        private bool glisse;
        private int tour;
        private HwndSource source;

        /// <summary>« quoi » : ce que les flèches annoncent. « pas » : la largeur d'un bouton de la rangée, avec son écart.</summary>
        public Ruban(FrameworkElement contenu, string quoi, double pas, double place, Action<double> retenir)
        {
            this.pas = pas;
            but = place;
            Background = Rien; // la molette marche aussi entre deux boutons
            zone = new ScrollViewer
            {
                Content = contenu, Focusable = false, PanningMode = PanningMode.HorizontalOnly,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled
            };
            zone.ScrollToHorizontalOffset(place);
            Children.Add(zone);
            var avant = Fleche("versgauche", quoi + " d’avant", HorizontalAlignment.Left, -1);
            var apres = Fleche("versdroite", quoi + " suivants", HorizontalAlignment.Right, 1);
            zone.ScrollChanged += (_, x) =>
            {
                if (!glisse) but = x.HorizontalOffset;
                if (x.HorizontalChange != 0) retenir(but);
                avant.Visibility = x.HorizontalOffset > 2 ? Visibility.Visible : Visibility.Collapsed;
                apres.Visibility = x.HorizontalOffset < x.ExtentWidth - x.ViewportWidth - 2 ? Visibility.Visible : Visibility.Collapsed;
            };
            zone.PreviewMouseWheel += (_, x) => { x.Handled = true; Rouler(-x.Delta); };
            // Le bouton choisi au clavier ou à la manette vient se montrer en entier, à côté des flèches et non dessous.
            contenu.RequestBringIntoView += (_, x) =>
            {
                if (!IsLoaded || !(x.TargetObject is FrameworkElement f)) return;
                x.Handled = true;
                if (Mouse.LeftButton == MouseButtonState.Pressed) return; // il ne doit pas filer sous le clic
                var r = f.TransformToAncestor(contenu).TransformBounds(new Rect(f.RenderSize));
                if (r.Left < but + Marge) Glisser(r.Left - Marge);
                else if (r.Right > but + zone.ViewportWidth - Marge) Glisser(r.Right + Marge - zone.ViewportWidth);
            };
            Loaded += (_, __) => { if (source == null) (source = PresentationSource.FromVisual(this) as HwndSource)?.AddHook(Ecouter); };
            Unloaded += (_, __) => { source?.RemoveHook(Ecouter); source = null; };
        }

        private Button Fleche(string dessin, string nom, HorizontalAlignment cote, int sens)
        {
            var b = Bouton(Icones.Creer(dessin, 28, Encre, 2.6), Leger, 29, null, nom, Bord);
            b.Width = 58;
            b.Height = 62;
            b.Focusable = false; // au clavier et à la manette, la rangée suit le bouton choisi
            b.HorizontalAlignment = cote;
            b.VerticalAlignment = VerticalAlignment.Center;
            b.Visibility = Visibility.Collapsed;
            // Autant de boutons que l'écran en montre, en commençant par celui qui était coupé.
            b.Click += (_, __) => Glisser(Math.Round((but + sens * Math.Max(pas, zone.ViewportWidth - Marge - pas / 2)) / pas) * pas);
            Children.Add(b);
            return b;
        }

        /// <summary>Le pavé tactile d'un portable, deux doigts vers le côté : WPF ne le dit pas aux boutons.</summary>
        private IntPtr Ecouter(IntPtr h, int message, IntPtr quoi, IntPtr details, ref bool traite)
        {
            const int RouleDeCote = 0x020E;
            if (message != RouleDeCote || !IsMouseOver) return IntPtr.Zero;
            Rouler((short)(quoi.ToInt64() >> 16));
            traite = true;
            return IntPtr.Zero;
        }

        /// <summary>Un cran de molette avance d'un bouton. Le pavé tactile, lui, suit les doigts.</summary>
        private void Rouler(double combien)
        {
            if (Math.Abs(combien) >= 120) Glisser(but + combien / 120 * pas);
            else Poser(but + combien);
        }

        private void Poser(double ou)
        {
            glisse = false;
            tour++;
            but = Math.Max(0, Math.Min(zone.ScrollableWidth, ou));
            zone.ScrollToHorizontalOffset(but);
        }

        private void Glisser(double ou)
        {
            var depuis = zone.HorizontalOffset;
            Poser(ou);
            if (!SystemParameters.ClientAreaAnimation) return; // la personne a éteint les animations de Windows
            zone.ScrollToHorizontalOffset(depuis);
            glisse = true;
            var celui = tour;
            var a = new DoubleAnimation(depuis, but, TimeSpan.FromMilliseconds(220)) { EasingFunction = new CubicEase() };
            a.Completed += (_, __) => { if (celui == tour) Poser(but); };
            BeginAnimation(OuProperty, a);
        }
    }
}
