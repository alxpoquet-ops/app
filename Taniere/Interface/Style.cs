using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Taniere.Systeme;

namespace Taniere.Interface
{
    /// <summary>Couleurs, police et briques de base.</summary>
    internal static class Style
    {
        public static readonly Brush Fond = B("#0C0E14"), Panneau = B("#1B1F2B"), Ligne = B("#2A3040"), Gris = B("#5A647E"),
            Doux = B("#C3C9DA"), Blanc = B("#FFFFFF"), Bleu = B("#4468FF"), Alerte = B("#FFC857"), Voile = B("#E60C0E14"), Rien = Brushes.Transparent;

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
            if (nomLu != null) System.Windows.Automation.AutomationProperties.SetName(b, nomLu);
            if (clic != null) b.Click += (_, __) => clic();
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
            var clavier = new Trigger { Property = UIElement.IsKeyboardFocusedProperty, Value = true };
            clavier.Setters.Add(new Setter(Border.BorderBrushProperty, Alerte, "contour"));
            t.Triggers.Add(clavier);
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
            foreach (var p in new[] { UIElement.IsMouseOverProperty, UIElement.IsKeyboardFocusedProperty })
            {
                var x = new Trigger { Property = p, Value = true };
                x.Setters.Add(new Setter(Border.BackgroundProperty, Panneau, "ligne"));
                x.Setters.Add(new Setter(Border.BorderBrushProperty, Alerte, "case"));
                t.Triggers.Add(x);
            }
            t.Seal();
            return t;
        }

        private static Trigger Quand(DependencyProperty p, object v, DependencyProperty cible, object valeur)
        {
            var t = new Trigger { Property = p, Value = v };
            t.Setters.Add(new Setter(cible, valeur));
            return t;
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
