using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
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
        public static readonly Brush Fond = B("#0C0E14"), Panneau = B("#1B1F2B"), Ligne = B("#2A3040"), Gris = B("#5A647E"),
            Doux = B("#C3C9DA"), Blanc = B("#FFFFFF"), Bleu = B("#4468FF"), Alerte = B("#FFC857"), Vert = B("#4CC38A"), Voile = B("#E60C0E14"), Rien = Brushes.Transparent;

        /// <summary>Fond, grand rond, petit rond, tuile.</summary>
        public static readonly Brush[][] Palettes =
        {
            P("#1D3BC9", "#2B4DE6", "#4468FF"), P("#1F6B3A", "#28844A", "#349E5B"), P("#6A2FB5", "#7E3FCF", "#9455E6"),
            P("#7A4B0A", "#935C10", "#AB6E1B"), P("#2C3A5C", "#394A73", "#475B8B"), P("#8A2A57", "#A8366B", "#C2497A")
        };
        public static readonly Brush[] Parts = { B("#4468FF"), B("#8C5BE8"), B("#2FA36B"), B("#C97A20"), B("#C2497A"), B("#1F93A8"), B("#7D8B2E") };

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

        private static Brush[] P(params string[] c) => c.Select(B).ToArray();
        public static Brush[] Palette(int i) => Palettes[((i % Palettes.Length) + Palettes.Length) % Palettes.Length];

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
            Text = t, FontSize = taille * (taille < 30 ? Echelle : 1), FontWeight = poids, Foreground = couleur ?? Blanc,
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
            var x = Texte(t, taille, FontWeights.Normal, couleur ?? Doux);
            x.TextWrapping = TextWrapping.Wrap;
            x.LineHeight = x.FontSize * 1.45;
            return x;
        }

        /// <summary>Un bouton arrondi, avec un contour blanc quand on se déplace au clavier.</summary>
        public static Button Bouton(object contenu, Brush fond, double rayon, Action clic, string nomLu = null)
        {
            var b = new Button
            {
                Content = contenu, Background = fond, Foreground = Blanc, BorderThickness = new Thickness(0), FocusVisualStyle = null, Cursor = Cursors.Hand,
                HorizontalContentAlignment = HorizontalAlignment.Center, VerticalContentAlignment = VerticalAlignment.Center, Template = Gabarit(rayon)
            };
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

        public static Button BoutonTexte(string t, bool principal, Action clic, double hauteur = 60)
        {
            var b = Bouton(Texte(t, 18, principal ? FontWeights.ExtraBold : FontWeights.SemiBold, principal ? Fond : Blanc), principal ? Blanc : Panneau, 12, clic, t);
            b.Height = hauteur;
            b.Padding = new Thickness(26, 0, 26, 0);
            return b;
        }

        private static ControlTemplate Gabarit(double rayon)
        {
            var g = new FrameworkElementFactory(typeof(Grid));
            var f = new FrameworkElementFactory(typeof(Border));
            f.SetValue(Border.CornerRadiusProperty, new CornerRadius(rayon));
            f.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            var c = new FrameworkElementFactory(typeof(ContentPresenter));
            c.SetValue(FrameworkElement.MarginProperty, new TemplateBindingExtension(Control.PaddingProperty));
            c.SetValue(FrameworkElement.HorizontalAlignmentProperty, new TemplateBindingExtension(Control.HorizontalContentAlignmentProperty));
            c.SetValue(FrameworkElement.VerticalAlignmentProperty, new TemplateBindingExtension(Control.VerticalContentAlignmentProperty));
            var o = new FrameworkElementFactory(typeof(Border), "contour");
            o.SetValue(Border.CornerRadiusProperty, new CornerRadius(rayon + 3));
            o.SetValue(Border.BorderThicknessProperty, new Thickness(3));
            o.SetValue(FrameworkElement.MarginProperty, new Thickness(-3));
            o.SetValue(UIElement.IsHitTestVisibleProperty, false);
            g.AppendChild(f);
            g.AppendChild(c);
            g.AppendChild(o);
            var t = new ControlTemplate(typeof(Button)) { VisualTree = g };
            t.Triggers.Add(Quand(UIElement.IsMouseOverProperty, true, UIElement.OpacityProperty, .86));
            t.Triggers.Add(Quand(UIElement.IsEnabledProperty, false, UIElement.OpacityProperty, .4));
            t.Triggers.Add(AuClavier(new Setter(Border.BorderBrushProperty, Alerte, "contour")));
            t.Seal();
            return t;
        }

        /// <summary>Une case à cocher assez grande pour tous les doigts.</summary>
        public static ControlTemplate GabaritCase()
        {
            var ligne = new FrameworkElementFactory(typeof(Border), "ligne");
            ligne.SetValue(Border.BackgroundProperty, Rien);
            ligne.SetValue(Border.CornerRadiusProperty, new CornerRadius(10));
            ligne.SetValue(Border.PaddingProperty, new Thickness(10, 0, 14, 0));
            var d = new FrameworkElementFactory(typeof(DockPanel));
            var c = new FrameworkElementFactory(typeof(Border), "case");
            c.SetValue(FrameworkElement.WidthProperty, 30.0);
            c.SetValue(FrameworkElement.HeightProperty, 30.0);
            c.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 16, 0));
            c.SetValue(Border.CornerRadiusProperty, new CornerRadius(7));
            c.SetValue(Border.BorderThicknessProperty, new Thickness(2));
            c.SetValue(Border.BorderBrushProperty, Doux);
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
            t.Triggers.Add(AuClavier(new Setter(Border.BackgroundProperty, Panneau, "ligne"), new Setter(Border.BorderBrushProperty, Alerte, "case")));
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

        private static Trigger Quand(DependencyProperty p, object v, DependencyProperty cible, object valeur)
        {
            var t = new Trigger { Property = p, Value = v };
            t.Setters.Add(new Setter(cible, valeur));
            return t;
        }

        /// <summary>Un champ de texte avec son indication, qui s'efface dès qu'on écrit.</summary>
        public static Grid Champ(string indice, out TextBox champ, double hauteur = 58)
        {
            var bord = new FrameworkElementFactory(typeof(Border), "bord");
            bord.SetValue(Border.CornerRadiusProperty, new CornerRadius(12));
            bord.SetValue(Border.BackgroundProperty, Panneau);
            bord.SetValue(Border.BorderThicknessProperty, new Thickness(2));
            bord.SetValue(Border.BorderBrushProperty, Gris);
            var hote = new FrameworkElementFactory(typeof(ScrollViewer), "PART_ContentHost");
            hote.SetValue(FrameworkElement.MarginProperty, new Thickness(16, 0, 16, 0));
            hote.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            bord.AppendChild(hote);
            var g = new ControlTemplate(typeof(TextBox)) { VisualTree = bord };
            var t = new Trigger { Property = UIElement.IsKeyboardFocusedProperty, Value = true };
            t.Setters.Add(new Setter(Border.BorderBrushProperty, Blanc, "bord"));
            g.Triggers.Add(t);
            g.Seal();
            var c = champ = new TextBox { FontSize = 20 * Echelle, Height = hauteur, Foreground = Blanc, CaretBrush = Blanc, SelectionBrush = Bleu, FontFamily = Police, Template = g };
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
        public static Border Segments(string actif, Action<string> choisir, params string[] choix)
        {
            var r = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var c in choix)
            {
                var b = Bouton(Texte(c, 18, FontWeights.SemiBold, c == actif ? Fond : Blanc), c == actif ? Blanc : Rien, 10, () => choisir(c), c);
                b.Height = 50;
                b.Padding = new Thickness(22, 0, 22, 0);
                System.Windows.Automation.AutomationProperties.SetItemStatus(b, c == actif ? "choisi" : "");
                r.Children.Add(b);
            }
            return new Border { Background = Panneau, CornerRadius = new CornerRadius(14), Padding = new Thickness(5), Child = r, HorizontalAlignment = HorizontalAlignment.Left };
        }

        /// <summary>Met aux couleurs de Tanière ce que Windows dessine d'habitude : les bulles d'aide et la barre de défilement.</summary>
        public static void Habiller(ResourceDictionary r)
        {
            var bulle = new System.Windows.Style(typeof(ToolTip));
            foreach (var s in new[] { new Setter(Control.BackgroundProperty, Panneau), new Setter(Control.ForegroundProperty, Blanc), new Setter(Control.BorderBrushProperty, Gris),
                new Setter(Control.PaddingProperty, new Thickness(12, 7, 12, 8)), new Setter(Control.FontFamilyProperty, Police), new Setter(Control.FontSizeProperty, 16.0) }) bulle.Setters.Add(s);
            r.Add(typeof(ToolTip), bulle);
            // En XAML : les morceaux de cette barre ne se posent pas autrement.
            r.Add(typeof(System.Windows.Controls.Primitives.ScrollBar), System.Windows.Markup.XamlReader.Parse(@"
<Style xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='ScrollBar'>
  <Setter Property='Width' Value='16'/>
  <Setter Property='Template'><Setter.Value><ControlTemplate TargetType='ScrollBar'>
    <Grid Background='Transparent'><Track x:Name='PART_Track' IsDirectionReversed='True'>
      <Track.DecreaseRepeatButton><RepeatButton Command='ScrollBar.PageUpCommand' Opacity='0' Focusable='False'/></Track.DecreaseRepeatButton>
      <Track.IncreaseRepeatButton><RepeatButton Command='ScrollBar.PageDownCommand' Opacity='0' Focusable='False'/></Track.IncreaseRepeatButton>
      <Track.Thumb><Thumb MinHeight='44'><Thumb.Template><ControlTemplate TargetType='Thumb'>
        <Border Background='Transparent'><Border x:Name='b' Width='8' CornerRadius='4' Background='#5A647E' HorizontalAlignment='Right'/></Border>
        <ControlTemplate.Triggers><Trigger Property='IsMouseOver' Value='True'><Setter TargetName='b' Property='Background' Value='#C3C9DA'/></Trigger></ControlTemplate.Triggers>
      </ControlTemplate></Thumb.Template></Thumb></Track.Thumb>
    </Track></Grid>
  </ControlTemplate></Setter.Value></Setter>
</Style>"));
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
            c.Children.Add(new Border { Width = 27, Height = 16, BorderBrush = Blanc, BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(4) });
            var bout = new Border { Width = 2.5, Height = 6, Background = Blanc, CornerRadius = new CornerRadius(0, 1.5, 1.5, 0) };
            Canvas.SetLeft(bout, 27.5);
            Canvas.SetTop(bout, 5);
            c.Children.Add(bout);
            var plein = new Border { Width = Math.Max(2, 19 * pourcent / 100.0), Height = 8, Background = branche ? Vert : pourcent <= 20 ? Alerte : Blanc, CornerRadius = new CornerRadius(1.5) };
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
