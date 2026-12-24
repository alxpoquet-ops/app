using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace Taniere.Interface
{
    /// <summary>
    /// Un bouton qui se dessine lui-même, d'un seul trait : le fond, la tranche du bas, le survol et le contour du clavier.
    /// Une page en contient des dizaines ; chacun ne pèse que deux morceaux au lieu de cinq.
    /// </summary>
    internal class Touche : Button
    {
        private static readonly ControlTemplate Gabarit = Creer();

        public double Rayon = 16, Relief;
        public Brush Tranche;
        private bool vise;

        /// <summary>Un fichier tenu à la souris est juste au-dessus : lâché, il ira ici.</summary>
        public bool Vise
        {
            get => vise;
            set
            {
                if (vise == value) return;
                vise = value;
                InvalidateVisual();
            }
        }

        public Touche()
        {
            Template = Gabarit;
            BorderThickness = Padding = new Thickness(0); // Windows met une marge de 1 à tous les boutons : elle rognait ce qui les remplit
            FocusVisualStyle = null;
            Cursor = Cursors.Hand;
            HorizontalContentAlignment = HorizontalAlignment.Center;
            VerticalContentAlignment = VerticalAlignment.Center;
        }

        private static ControlTemplate Creer()
        {
            var c = new FrameworkElementFactory(typeof(ContentPresenter));
            c.SetValue(MarginProperty, new TemplateBindingExtension(PaddingProperty));
            c.SetValue(HorizontalAlignmentProperty, new TemplateBindingExtension(HorizontalContentAlignmentProperty));
            c.SetValue(VerticalAlignmentProperty, new TemplateBindingExtension(VerticalContentAlignmentProperty));
            var t = new ControlTemplate(typeof(Button)) { VisualTree = c };
            var eteint = new Trigger { Property = IsEnabledProperty, Value = false };
            eteint.Setters.Add(new Setter(OpacityProperty, .45));
            t.Triggers.Add(eteint);
            t.Seal();
            return t;
        }

        /// <summary>De combien le bouton est enfoncé en ce moment.</summary>
        private double Creux => IsPressed && Relief > 0 ? Relief - 1 : 0;

        protected override Size MeasureOverride(Size place)
        {
            var t = base.MeasureOverride(new Size(place.Width, Math.Max(0, place.Height - Relief)));
            return new Size(t.Width, t.Height + Relief);
        }

        protected override Size ArrangeOverride(Size place)
        {
            if (VisualChildrenCount > 0 && GetVisualChild(0) is UIElement e) e.Arrange(new Rect(0, Creux, place.Width, Math.Max(0, place.Height - Relief)));
            return place;
        }

        protected override void OnPropertyChanged(DependencyPropertyChangedEventArgs e)
        {
            base.OnPropertyChanged(e);
            if (e.Property == IsPressedProperty) { if (Relief > 0) InvalidateArrange(); InvalidateVisual(); }
            else if (e.Property == IsMouseOverProperty || e.Property == IsKeyboardFocusedProperty || (e.Property == Interface.Style.AuxTouches && IsKeyboardFocused)) InvalidateVisual();
        }

        /// <summary>Ce que le bouton porte, pour ceux qui se dessinent en entier.</summary>
        protected virtual void Dessiner(DrawingContext d, Rect face) { }

        /// <summary>Un texte prêt à dessiner, coupé par « … » s'il ne tient pas.</summary>
        protected FormattedText Ecrire(string t, double corps, FontWeight poids, Brush couleur, double largeur, int lignes = 1) => EcrirePour(this, t, corps, poids, couleur, largeur, lignes);

        internal static FormattedText EcrirePour(Visual qui, string t, double corps, FontWeight poids, Brush couleur, double largeur, int lignes = 1)
        {
            var f = new FormattedText(t, CultureInfo.CurrentCulture, FlowDirection.LeftToRight, new Typeface(Interface.Style.Police, FontStyles.Normal, poids, FontStretches.Normal), corps * Interface.Style.Echelle, couleur, null, TextFormattingMode.Ideal, VisualTreeHelper.GetDpi(qui).PixelsPerDip);
            // Le plus souvent, tout tient sur une ligne : sans coupure ni hauteur imposée, Windows la compose bien plus vite.
            if (f.Width <= largeur) return f;
            f.MaxTextWidth = Math.Max(1, largeur);
            f.MaxLineCount = lignes;
            f.Trimming = TextTrimming.CharacterEllipsis;
            if (lignes > 1) f.LineHeight = Math.Round(corps * Interface.Style.Echelle * 1.25);
            return f;
        }

        protected override void OnRender(DrawingContext d)
        {
            double l = ActualWidth, h = ActualHeight - Relief;
            if (l <= 0 || h <= 0) return;
            var r = Math.Min(Rayon, Math.Min(l, h) / 2);
            if (Relief > 0 && Tranche != null) d.DrawRoundedRectangle(Tranche, null, new Rect(0, Relief, l, h), r, r);
            var face = new Rect(0, Creux, l, h);
            d.DrawRoundedRectangle(Background ?? Interface.Style.Rien, null, face, r, r);
            Dessiner(d, face);
            if ((IsMouseOver || IsPressed) && IsEnabled) d.DrawRoundedRectangle(Interface.Style.Survol, null, face, r, r);
            if (!vise && (!IsKeyboardFocused || !(bool)GetValue(Interface.Style.AuxTouches))) return;
            var contour = new Pen(Interface.Style.Repere, 4);
            contour.Freeze();
            d.DrawRoundedRectangle(null, contour, new Rect(-3, -3, l + 6, ActualHeight + 6), r + 3, r + 3);
        }
    }

    /// <summary>Un panneau posé sur la page, avec la même tranche que les boutons. Un seul morceau, sans ombre floue : rien à recalculer.</summary>
    internal sealed class Plaque : Decorator
    {
        public double Rayon = 22, Relief = 4, Epaisseur = 4;
        public Brush Fond = Interface.Style.Panneau, Tranche = Interface.Style.Bord, Contour;

        protected override Size MeasureOverride(Size place)
        {
            if (Child == null) return new Size(0, Relief);
            Child.Measure(new Size(place.Width, Math.Max(0, place.Height - Relief)));
            return new Size(Child.DesiredSize.Width, Child.DesiredSize.Height + Relief);
        }

        protected override Size ArrangeOverride(Size place)
        {
            Child?.Arrange(new Rect(0, 0, place.Width, Math.Max(0, place.Height - Relief)));
            return place;
        }

        protected override void OnRender(DrawingContext d)
        {
            double l = ActualWidth, h = ActualHeight - Relief;
            if (l <= 0 || h <= 0) return;
            var r = Math.Min(Rayon, Math.Min(l, h) / 2);
            if (Relief > 0 && Tranche != null) d.DrawRoundedRectangle(Tranche, null, new Rect(0, Relief, l, h), r, r);
            d.DrawRoundedRectangle(Fond, null, new Rect(0, 0, l, h), r, r);
            if (Contour == null) return;
            var p = new Pen(Contour, Epaisseur);
            p.Freeze();
            var m = Epaisseur / 2;
            d.DrawRoundedRectangle(null, p, new Rect(m, m, l - Epaisseur, h - Epaisseur), r - m, r - m);
        }
    }

    /// <summary>Un dessin au trait, en un seul morceau.</summary>
    internal sealed class Trait : FrameworkElement
    {
        private readonly Geometry dessin;
        private readonly Pen plume;

        public Trait(Geometry dessin, Pen plume, double taille)
        {
            this.dessin = dessin;
            this.plume = plume;
            Width = Height = taille;
            IsHitTestVisible = false;
        }

        protected override void OnRender(DrawingContext d)
        {
            var e = new ScaleTransform(Width / 24, Height / 24);
            e.Freeze();
            d.PushTransform(e);
            d.DrawGeometry(null, plume, dessin);
            d.Pop();
        }
    }
}
