using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using Taniere.Systeme;

namespace Taniere.Interface
{
    /// <summary>Couleurs, police et briques de base.</summary>
    internal static class Style
    {
        // Refaites par Peindre : le reste du programme les relit à chaque dessin, jamais une fois pour toutes.
        public static Brush Fond, Panneau, Bord, Leger, Ligne, Gris, Doux, Encre, Bleu, BordBleu, Principal, SurPrincipal, BordPrincipal, Alerte, SurAlerte, Vert, Voile, Survol, Repere, Curseur;
        /// <summary>Blanc et ombre ne changent jamais : ils servent par-dessus les images.</summary>
        public static readonly Brush Blanc = B("#FFFFFF"), Ombre = B("#B0201A3D"), Rien = Brushes.Transparent;
        public static bool Nuit { get; private set; }

        private static Brush[][] palettes;
        public static Brush[] Parts { get; private set; }

        static Style() => Peindre(false);

        /// <summary>Les couleurs du jour, pastel, ou celles de la nuit.</summary>
        public static void Peindre(bool nuit)
        {
            Nuit = nuit;
            gabaritCase = gabaritChamp = null;
            if (nuit)
            {
                Fond = B("#0C0E14"); Panneau = B("#1B1F2B"); Bord = B("#12151E"); Leger = Ligne = B("#2A3040"); Gris = B("#5A647E"); Doux = B("#C3C9DA"); Encre = Blanc;
                Bleu = B("#4468FF"); BordBleu = B("#2F49C4"); Principal = Blanc; SurPrincipal = Fond; BordPrincipal = B("#AEB6CC");
                Alerte = B("#FFC857"); SurAlerte = Fond; Vert = B("#4CC38A"); Voile = B("#E60C0E14"); Survol = B("#1FFFFFFF"); Repere = Alerte; Curseur = B("#3A4258");
                palettes = new[]
                {
                    P("#1D3BC9", "#2B4DE6", "#4468FF", "#1A33AE"), P("#1F6B3A", "#28844A", "#349E5B", "#1A5C32"), P("#6A2FB5", "#7E3FCF", "#9455E6", "#5B279E"),
                    P("#7A4B0A", "#935C10", "#AB6E1B", "#6A4008"), P("#2C3A5C", "#394A73", "#475B8B", "#26324F"), P("#8A2A57", "#A8366B", "#C2497A", "#76224A")
                };
                Parts = P("#4468FF", "#8C5BE8", "#2FA36B", "#C97A20", "#C2497A", "#1F93A8", "#7D8B2E");
                return;
            }
            Fond = B("#F6F3FA"); Panneau = Blanc; Bord = B("#DCD5EC"); Leger = B("#ECE7F7"); Ligne = B("#E6E1F1"); Gris = B("#8F88AE"); Doux = B("#5F5A7A"); Encre = B("#2B2550");
            Bleu = B("#5565E6"); BordBleu = B("#3F4CC2"); Principal = Bleu; SurPrincipal = Blanc; BordPrincipal = BordBleu;
            Alerte = B("#B84B08"); SurAlerte = Blanc; Vert = B("#1F8557"); Voile = B("#8C3A3366"); Survol = B("#122B2550"); Repere = Encre; Curseur = B("#CBC4E0");
            // Fond, tuile, rond, tranche.
            palettes = new[]
            {
                P("#DCEBFF", "#BBD7FB", "#A2C9F8", "#8DB4EA"), P("#DBF3E5", "#B5E4CA", "#99D8B6", "#8CCBA8"), P("#E9E1FB", "#D2C3F5", "#C0ADEF", "#B4A0E4"),
                P("#FFEFCB", "#FBDB94", "#F6CC71", "#E6BC62"), P("#E3E8F2", "#C6D0E3", "#B1BFD8", "#A6B3CC"), P("#FDE0EA", "#F8BDD1", "#F3A6C0", "#E796B2")
            };
            Parts = P("#7C8CF0", "#B08BEB", "#5FC495", "#F0B04F", "#EE85A9", "#5CBACB", "#A9B85A");
        }

        public static FontFamily Police = new FontFamily("Segoe UI");
        /// <summary>Agrandit les textes, pas les grands titres.</summary>
        public static double Echelle = 1;

        /// <summary>Vrai quand on se déplace au clavier ou à la manette : le contour ne se montre qu'à ce moment-là.</summary>
        public static readonly DependencyProperty AuxTouches = DependencyProperty.RegisterAttached("AuxTouches", typeof(bool), typeof(Style), new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.Inherits));

        private static Brush B(string c)
        {
            var b = (SolidColorBrush)new BrushConverter().ConvertFromInvariantString(c);
            b.Freeze();
            return b;
        }

        /// <summary>Entre deux couleurs : 0 donne la première, 1 la seconde.</summary>
        public static Brush Melange(Brush a, Brush b, double part)
        {
            Color x = ((SolidColorBrush)a).Color, y = ((SolidColorBrush)b).Color;
            byte M(byte u, byte v) => (byte)Math.Round(u + (v - u) * part);
            var m = new SolidColorBrush(Color.FromRgb(M(x.R, y.R), M(x.G, y.G), M(x.B, y.B)));
            m.Freeze();
            return m;
        }

        private static Brush[] P(params string[] c) => c.Select(B).ToArray();
        public static int Couleurs => palettes.Length;

        /// <summary>Quatre teintes d'une même couleur : fond, tuile, rond, tranche.</summary>
        public static Brush[] Palette(int i) => palettes[((i % palettes.Length) + palettes.Length) % palettes.Length];

        /// <summary>La police est dans le .exe : on la pose dans le dossier de Tanière pour que Windows puisse la lire.</summary>
        public static void ChargerPolice()
        {
            try
            {
                var d = System.IO.Path.Combine(Journal.Dossier, "polices");
                Directory.CreateDirectory(d);
                var a = Assembly.GetExecutingAssembly();
                foreach (var n in a.GetManifestResourceNames().Where(n => n.EndsWith(".ttf")))
                    using (var s = a.GetManifestResourceStream(n))
                    {
                        var f = System.IO.Path.Combine(d, n);
                        if (File.Exists(f) && new FileInfo(f).Length == s.Length) continue;
                        using (var o = File.Create(f)) s.CopyTo(o);
                    }
                Police = new FontFamily(new Uri(d + "\\"), "./#Sora, Segoe UI");
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Journal.Noter("Police non chargée", e); }
        }

        public static TextBlock Texte(string t, double taille, FontWeight poids, Brush couleur = null) => new TextBlock
        {
            Text = t, FontSize = taille * (taille < 30 ? Echelle : 1), FontWeight = poids, Foreground = couleur ?? Encre,
            VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis
        };

        /// <summary>Un nom sur deux lignes au plus. Les hauteurs de ligne sont entières, sinon l'arrondi de l'écran coupe dès la première.</summary>
        public static TextBlock SurDeuxLignes(TextBlock t)
        {
            t.TextWrapping = TextWrapping.Wrap;
            t.LineStackingStrategy = LineStackingStrategy.BlockLineHeight;
            t.LineHeight = Math.Round(t.FontSize * 1.25);
            t.MaxHeight = t.LineHeight * 2 + 1;
            return t;
        }

        public static TextBlock Paragraphe(string t, double taille, Brush couleur = null)
        {
            // Un guillemet ou un point d'interrogation ne passe jamais seul à la ligne.
            var x = Texte(Regex.Replace(t, "(?<=«) | (?=[»?!:;])", "\u00A0"), taille, FontWeights.Normal, couleur ?? Doux);
            x.TextWrapping = TextWrapping.Wrap;
            x.LineHeight = x.FontSize * 1.45;
            return x;
        }

        /// <summary>
        /// Un bouton arrondi. Sur un panneau, ou en couleur principale, il a une tranche en bas : il s'enfonce quand on appuie.
        /// </summary>
        public static Button Bouton(object contenu, Brush fond, double rayon, Action clic, string nomLu = null, Brush tranche = null, bool plat = false)
        {
            if (!plat) tranche = tranche ?? (fond == Principal ? BordPrincipal : fond == Bleu ? BordBleu : fond == Panneau || fond == Leger ? Bord : null);
            var b = new Touche { Content = contenu, Background = fond, Foreground = Encre, Rayon = rayon, Tranche = tranche, Relief = tranche == null ? 0 : 4 };
            if (nomLu != null) AutomationProperties.SetName(b, nomLu);
            if (clic != null) b.Click += (_, __) => clic();
            return b;
        }

        /// <summary>
        /// Double-cliquer comme dans Windows, ou garder une touche enfoncée : la suite visait ce qui était là avant.
        /// Sinon, un double-clic sur un dossier ouvrirait aussi le fichier qui vient de prendre sa place.
        /// </summary>
        public static void UnCoupALaFois(Window f)
        {
            var premier = "";
            f.PreviewMouseLeftButtonDown += (_, e) =>
            {
                var d = e.OriginalSource as DependencyObject;
                while (d is Visual && !(d is ButtonBase)) d = VisualTreeHelper.GetParent(d);
                var nom = d is ButtonBase ? AutomationProperties.GetName(d) : "";
                if (e.ClickCount == 1) premier = nom;
                else if (nom != premier) e.Handled = true;
            };
            f.PreviewKeyDown += (_, e) => { if (e.IsRepeat && (e.Key == Key.Enter || e.Key == Key.Space) && !(Keyboard.FocusedElement is TextBox)) e.Handled = true; };
        }

        /// <summary>Ici un double-clic compte pour un seul : le deuxième déferait ce que le premier vient de faire, ou le referait.</summary>
        public static T UneFois<T>(T b) where T : ButtonBase
        {
            b.PreviewMouseLeftButtonDown += (_, e) => { if (e.ClickCount > 1) e.Handled = true; };
            return b;
        }

        /// <summary>« Léger » est pour un bouton posé sur un panneau blanc, où le blanc ne se verrait pas.</summary>
        public static Button BoutonTexte(string t, bool principal, Action clic, double hauteur = 60, bool leger = false)
        {
            var b = Bouton(Texte(t, 18, principal ? FontWeights.ExtraBold : FontWeights.SemiBold, principal ? SurPrincipal : Encre), principal ? Principal : leger ? Leger : Panneau, 18, clic, t);
            b.Height = hauteur;
            b.Padding = new Thickness(26, 0, 26, 0);
            return b;
        }

        /// <summary>Une case à cocher assez grande pour tous les doigts.</summary>
        public static ControlTemplate GabaritCase() => gabaritCase ?? (gabaritCase = NouvelleCase());
        private static ControlTemplate gabaritCase, gabaritChamp;

        private static ControlTemplate NouvelleCase()
        {
            var ligne = new FrameworkElementFactory(typeof(Border), "ligne");
            ligne.SetValue(Border.BackgroundProperty, Rien);
            ligne.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
            ligne.SetValue(Border.PaddingProperty, new Thickness(10, 0, 14, 0));
            var d = new FrameworkElementFactory(typeof(DockPanel));
            var c = new FrameworkElementFactory(typeof(Border), "case");
            c.SetValue(FrameworkElement.WidthProperty, 30.0);
            c.SetValue(FrameworkElement.HeightProperty, 30.0);
            c.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 16, 0));
            c.SetValue(Border.CornerRadiusProperty, new CornerRadius(9));
            c.SetValue(Border.BorderThicknessProperty, new Thickness(2));
            c.SetValue(Border.BorderBrushProperty, Gris);
            c.SetValue(Border.BackgroundProperty, Panneau);
            var v = new FrameworkElementFactory(typeof(System.Windows.Shapes.Path), "coche");
            v.SetValue(System.Windows.Shapes.Path.DataProperty, Geometry.Parse("M6 13l5 5 9-11"));
            v.SetValue(System.Windows.Shapes.Shape.StrokeProperty, Blanc);
            v.SetValue(System.Windows.Shapes.Shape.StrokeThicknessProperty, 3.0);
            v.SetValue(UIElement.VisibilityProperty, Visibility.Hidden);
            c.AppendChild(v);
            d.AppendChild(c);
            d.AppendChild(new FrameworkElementFactory(typeof(ContentPresenter)));
            ligne.AppendChild(d);
            var t = new ControlTemplate(typeof(CheckBox)) { VisualTree = ligne };
            var coche = new Trigger { Property = System.Windows.Controls.Primitives.ToggleButton.IsCheckedProperty, Value = true };
            coche.Setters.Add(new Setter(UIElement.VisibilityProperty, Visibility.Visible, "coche"));
            coche.Setters.Add(new Setter(Border.BackgroundProperty, Bleu, "case"));
            coche.Setters.Add(new Setter(Border.BorderBrushProperty, Bleu, "case"));
            t.Triggers.Add(coche);
            var survol = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            survol.Setters.Add(new Setter(Border.BackgroundProperty, Panneau, "ligne"));
            t.Triggers.Add(survol);
            t.Triggers.Add(AuClavier(new Setter(Border.BackgroundProperty, Panneau, "ligne"), new Setter(Border.BorderBrushProperty, Repere, "case")));
            t.Seal();
            return t;
        }

        private static MultiTrigger AuClavier(params Setter[] effets)
        {
            var t = new MultiTrigger();
            t.Conditions.Add(new Condition(UIElement.IsKeyboardFocusedProperty, true));
            t.Conditions.Add(new Condition(AuxTouches, true));
            foreach (var s in effets) t.Setters.Add(s);
            return t;
        }

        private static ControlTemplate NouveauChamp()
        {
            var bord = new FrameworkElementFactory(typeof(Border), "bord");
            bord.SetValue(Border.CornerRadiusProperty, new CornerRadius(18));
            bord.SetValue(Border.BackgroundProperty, Panneau);
            bord.SetValue(Border.BorderThicknessProperty, new Thickness(2));
            bord.SetValue(Border.BorderBrushProperty, Gris);
            var hote = new FrameworkElementFactory(typeof(ScrollViewer), "PART_ContentHost");
            hote.SetValue(FrameworkElement.MarginProperty, new Thickness(16, 0, 16, 0));
            hote.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            bord.AppendChild(hote);
            var g = new ControlTemplate(typeof(TextBox)) { VisualTree = bord };
            var t = new Trigger { Property = UIElement.IsKeyboardFocusedProperty, Value = true };
            t.Setters.Add(new Setter(Border.BorderBrushProperty, Bleu, "bord"));
            g.Triggers.Add(t);
            g.Seal();
            return g;
        }

        /// <summary>Un champ de texte avec son indication, qui s'efface dès qu'on écrit.</summary>
        public static Grid Champ(string indice, out TextBox champ, double hauteur = 58)
        {
            var c = champ = new TextBox { FontSize = 20 * Echelle, Height = hauteur, Foreground = Encre, CaretBrush = Encre, SelectionBrush = Bleu, FontFamily = Police, Template = gabaritChamp ?? (gabaritChamp = NouveauChamp()) };
            System.Windows.Automation.AutomationProperties.SetName(c, indice);
            var aide = Texte(indice, 20, FontWeights.Normal, Doux);
            aide.Margin = new Thickness(20, 0, 20, 0);
            aide.IsHitTestVisible = false;
            c.TextChanged += (_, __) => aide.Visibility = c.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
            var r = new Grid();
            r.Children.Add(c);
            r.Children.Add(aide);
            return r;
        }

        /// <summary>Plusieurs choix côte à côte, un seul actif : les onglets à l'intérieur d'une page.</summary>
        public static FrameworkElement Segments(string actif, Action<string> choisir, params string[] choix)
        {
            var r = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var c in choix)
            {
                var b = Bouton(Texte(c, 18, FontWeights.SemiBold, c == actif ? Blanc : Encre), c == actif ? Bleu : Rien, 24, () => choisir(c), c, plat: true);
                b.Height = 50;
                b.Padding = new Thickness(22, 0, 22, 0);
                System.Windows.Automation.AutomationProperties.SetItemStatus(b, c == actif ? "choisi" : "");
                r.Children.Add(b);
            }
            return new Plaque { Rayon = 25, Child = Place(r, 6, 6, 6, 6), HorizontalAlignment = HorizontalAlignment.Left };
        }

        /// <summary>Met aux couleurs de Tanière ce que Windows dessine d'habitude : les bulles d'aide et la barre de défilement.</summary>
        public static void Habiller(ResourceDictionary r)
        {
            var bulle = new System.Windows.Style(typeof(ToolTip));
            foreach (var s in new[] { new Setter(Control.BackgroundProperty, Encre == Blanc ? Panneau : Encre), new Setter(Control.ForegroundProperty, Blanc), new Setter(Control.BorderBrushProperty, Gris),
                new Setter(Control.PaddingProperty, new Thickness(12, 7, 12, 8)), new Setter(Control.FontFamilyProperty, Police), new Setter(Control.FontSizeProperty, 16.0) }) bulle.Setters.Add(s);
            r[typeof(ToolTip)] = bulle;
            // En XAML : les morceaux de cette barre ne se posent pas autrement.
            r[typeof(ScrollBar)] = System.Windows.Markup.XamlReader.Parse(@"
<Style xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='ScrollBar'>
  <Setter Property='Width' Value='16'/>
  <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='ScrollBar'>
    <Grid Background='Transparent'><Track x:Name='PART_Track' IsDirectionReversed='True'>
      <Track.DecreaseRepeatButton><RepeatButton Command='ScrollBar.PageUpCommand' Opacity='0' Focusable='False'/></Track.DecreaseRepeatButton>
      <Track.IncreaseRepeatButton><RepeatButton Command='ScrollBar.PageDownCommand' Opacity='0' Focusable='False'/></Track.IncreaseRepeatButton>
      <Track.Thumb><Thumb MinHeight='44'><Thumb.Template><ControlTemplate TargetType='Thumb'>
        <Border Background='Transparent'><Border x:Name='b' Width='10' CornerRadius='5' Background='COULEUR' HorizontalAlignment='Right'/></Border>
        <ControlTemplate.Triggers><Trigger Property='IsMouseOver' Value='True'><Setter TargetName='b' Property='Background' Value='SURVOL'/></Trigger></ControlTemplate.Triggers>
      </ControlTemplate></Thumb.Template></Thumb></Track.Thumb>
    </Track></Grid>
  </ControlTemplate></Setter.Value></Setter>
</Style>".Replace("COULEUR", Curseur.ToString()).Replace("SURVOL", Gris.ToString()));
        }

        /// <summary>Une zone qui défile de haut en bas et retrouve sa place quand la page est redessinée.</summary>
        public static ScrollViewer Defilante(UIElement e, double place = 0, Action<double> retenir = null)
        {
            var s = new ScrollViewer { Content = e, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false };
            s.ScrollToVerticalOffset(place);
            if (retenir != null) s.ScrollChanged += (_, x) => { if (x.VerticalChange != 0) retenir(x.VerticalOffset); };
            return s;
        }

        /// <summary>Une rangée de la liste ci-dessous, dessinée seulement quand elle arrive à l'écran.</summary>
        private sealed class RangeeVirtuelle : ContentControl
        {
            public RangeeVirtuelle()
            {
                Focusable = false;
                DataContextChanged += (_, e) => Content = (e.NewValue as Func<FrameworkElement>)?.Invoke();
            }
        }

        /// <summary>Une longue liste dont seules les rangées visibles existent : mille photos ne pèsent pas plus que vingt.</summary>
        public static ItemsControl Virtuelle(List<Func<FrameworkElement>> rangees, double place, Action<double> retenir)
        {
            var zone = new FrameworkElementFactory(typeof(ScrollViewer));
            zone.SetValue(ScrollViewer.CanContentScrollProperty, true);
            zone.SetValue(ScrollViewer.VerticalScrollBarVisibilityProperty, ScrollBarVisibility.Auto);
            zone.SetValue(UIElement.FocusableProperty, false);
            zone.AppendChild(new FrameworkElementFactory(typeof(ItemsPresenter)));
            var l = new ItemsControl
            {
                Focusable = false, ItemsSource = rangees, Template = new ControlTemplate(typeof(ItemsControl)) { VisualTree = zone },
                ItemsPanel = new ItemsPanelTemplate(new FrameworkElementFactory(typeof(VirtualizingStackPanel))),
                ItemTemplate = new DataTemplate { VisualTree = new FrameworkElementFactory(typeof(RangeeVirtuelle)) }
            };
            VirtualizingPanel.SetIsVirtualizing(l, true);
            VirtualizingPanel.SetVirtualizationMode(l, VirtualizationMode.Recycling);
            VirtualizingPanel.SetScrollUnit(l, ScrollUnit.Pixel);
            l.Loaded += (_, __) => { if (VisualTreeHelper.GetChildrenCount(l) > 0 && VisualTreeHelper.GetChild(l, 0) is ScrollViewer s) s.ScrollToVerticalOffset(place); };
            l.AddHandler(ScrollViewer.ScrollChangedEvent, new ScrollChangedEventHandler((_, x) => { if (x.VerticalChange != 0) retenir(x.VerticalOffset); }));
            return l;
        }

        /// <summary>La pile de la batterie, remplie selon ce qu'il reste.</summary>
        public static FrameworkElement Pile(int pourcent, bool branche)
        {
            var c = new Canvas { Width = 30, Height = 16, IsHitTestVisible = false };
            c.Children.Add(new Border { Width = 27, Height = 16, BorderBrush = Encre, BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(4) });
            var bout = new Border { Width = 2.5, Height = 6, Background = Encre, CornerRadius = new CornerRadius(0, 1.5, 1.5, 0) };
            Canvas.SetLeft(bout, 27.5);
            Canvas.SetTop(bout, 5);
            c.Children.Add(bout);
            var plein = new Border { Width = Math.Max(2, 19 * pourcent / 100.0), Height = 8, Background = branche ? Vert : pourcent <= 20 ? Alerte : Encre, CornerRadius = new CornerRadius(1.5) };
            Canvas.SetLeft(plein, 4);
            Canvas.SetTop(plein, 4);
            c.Children.Add(plein);
            return c;
        }

        public static StackPanel Rangee(double ecart, params UIElement[] e) => Pile(Orientation.Horizontal, ecart, e);
        public static StackPanel Colonne(double ecart, params UIElement[] e) => Pile(Orientation.Vertical, ecart, e);

        private static StackPanel Pile(Orientation o, double ecart, UIElement[] e)
        {
            var p = new StackPanel { Orientation = o };
            for (var i = 0; i < e.Length; i++)
            {
                if (i > 0 && e[i] is FrameworkElement f)
                    f.Margin = o == Orientation.Horizontal ? new Thickness(ecart, f.Margin.Top, f.Margin.Right, f.Margin.Bottom) : new Thickness(f.Margin.Left, ecart, f.Margin.Right, f.Margin.Bottom);
                p.Children.Add(e[i]);
            }
            return p;
        }

        /// <summary>Une grille d'une seule rangée. Largeurs : « * » étirée, « a » automatique, ou un nombre.</summary>
        public static Grid Colonnes(string largeurs, params UIElement[] e)
        {
            var g = new Grid();
            foreach (var l in largeurs.Split(' '))
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = l == "*" ? new GridLength(1, GridUnitType.Star) : l == "a" ? GridLength.Auto : new GridLength(int.Parse(l)) });
            for (var i = 0; i < e.Length; i++)
            {
                Grid.SetColumn(e[i], i);
                g.Children.Add(e[i]);
            }
            return g;
        }

        public static Grid Jauge(double part, double hauteur, Brush fond, Brush plein)
        {
            part = Math.Max(0, Math.Min(1, part));
            var g = new Grid { Height = hauteur, VerticalAlignment = VerticalAlignment.Center };
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(part, GridUnitType.Star) });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1 - part, GridUnitType.Star) });
            var f = new Border { Background = fond, CornerRadius = new CornerRadius(hauteur / 2) };
            Grid.SetColumnSpan(f, 2);
            g.Children.Add(f);
            g.Children.Add(new Border { Background = plein, CornerRadius = new CornerRadius(hauteur / 2) });
            return g;
        }

        public static T Place<T>(T e, double g = 0, double h = 0, double d = 0, double b = 0) where T : FrameworkElement
        {
            e.Margin = new Thickness(g, h, d, b);
            return e;
        }
    }
}
