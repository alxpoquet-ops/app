using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Le jeu choisi en grand, les autres jeux dessous, puis les outils.</summary>
    internal sealed partial class Fenetre
    {
        private Entree choisi;
        private double defilement, defilementOutils;

        public static FrameworkElement Dessin(Entree e, double taille, double trait)
        {
            if (e.Icone.Length > 0) return Icones.Creer(e.Icone, taille, Blanc, trait);
            var g = new Grid { Width = taille, Height = taille };
            var defaut = Icones.Creer(e.EstJeu ? "manette" : e.EstWeb ? "globe" : "grille", taille, Blanc, trait);
            var i = new Image { Width = taille, Height = taille };
            g.Children.Add(defaut);
            g.Children.Add(i);
            var pixels = taille > 100 ? 256 : 96;
            Remplir(pixels + e.Cible + e.Programme, () => Logiciels.Icone(e.Cible, e.Programme, pixels), s => { i.Source = s; defaut.Visibility = Visibility.Collapsed; });
            return g;
        }

        public void Choisir(Entree e)
        {
            choisi = e;
            DessinerPage();
        }

        private UIElement PageAccueil()
        {
            var jeux = Reglages.Entrees.Where(e => e.EstJeu).ToList();
            var outils = Reglages.Entrees.Where(e => !e.EstJeu).ToList();
            if (choisi == null || !jeux.Contains(choisi))
                choisi = jeux.FirstOrDefault(j => Memoire.Trouver(j, ouverts) != null) ?? jeux.OrderByDescending(j => j.DernierJeu, StringComparer.Ordinal).FirstOrDefault();

            var g = new Grid();
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(300) });
            g.Children.Add(Affiche(choisi));

            var tuiles = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var j in jeux) tuiles.Children.Add(Tuile(j));
            tuiles.Children.Add(new Border { Padding = new Thickness(9), Child = BoutonPlus("Ajouter un jeu", 188, 172, () => Ajouter(true)) });

            var petits = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var o in outils)
            {
                var e = o;
                var ouvert = Memoire.Trouver(o, ouverts) != null;
                var nom = Texte(o.Nom, 18, Demi);
                nom.MaxWidth = 150;
                var point = new Ellipse { Width = 8, Height = 8, Fill = ouvert ? Vert : Rien, VerticalAlignment = VerticalAlignment.Center };
                var b = Bouton(Rangee(12, Dessin(o, 26, 2), nom, point), Panneau, 12, () => Ouvrir(e), o.Nom);
                AutomationProperties.SetItemStatus(b, ouvert ? "ouvert" : "");
                b.Height = 68;
                b.MinWidth = 160;
                b.Padding = new Thickness(20, 0, 12, 0);
                b.MouseRightButtonUp += (_, x) => { x.Handled = true; Modifier(e); };
                petits.Children.Add(Place(b, 0, 0, 12));
            }
            var plus = Bouton(Rangee(12, Icones.Creer("plus", 24, Blanc), Texte("Ajouter", 18, Demi)), Panneau, 12, () => Ajouter(false), "Ajouter un outil");
            plus.Height = 68;
            plus.MinWidth = 150;
            petits.Children.Add(plus);

            var bas = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom };
            bas.Children.Add(Place(Defilant(tuiles, defilement, x => defilement = x), 47, 0, 47));
            bas.Children.Add(Place(Defilant(Place(petits, 3, 3, 3, 3), defilementOutils, x => defilementOutils = x), 53, 28, 53, 29));
            Grid.SetRowSpan(bas, 2);
            g.Children.Add(bas);
            return g;
        }

        private UIElement Tuile(Entree e)
        {
            var nom = Texte(e.Nom, 18, Demi);
            nom.TextWrapping = TextWrapping.Wrap;
            nom.MaxHeight = 62;
            nom.VerticalAlignment = VerticalAlignment.Bottom;
            nom.HorizontalAlignment = HorizontalAlignment.Left;
            var contenu = new Grid();
            var d = Dessin(e, 60, 1.4);
            d.HorizontalAlignment = HorizontalAlignment.Left;
            d.VerticalAlignment = VerticalAlignment.Top;
            contenu.Children.Add(Place(d, 18, 18));
            var visuel = Logiciels.Visuel(e, false);
            if (visuel != null)
            {
                var image = new Border { CornerRadius = new CornerRadius(14) };
                var ombre = new Border { CornerRadius = new CornerRadius(14), Background = new LinearGradientBrush(Color.FromArgb(0, 12, 14, 20), Color.FromArgb(235, 12, 14, 20), 90), Visibility = Visibility.Collapsed };
                contenu.Children.Add(image);
                contenu.Children.Add(ombre);
                Remplir("t" + visuel, () => Logiciels.Photo(visuel, 380), s =>
                {
                    image.Background = new ImageBrush(s) { Stretch = Stretch.UniformToFill };
                    ombre.Visibility = Visibility.Visible;
                    d.Visibility = Visibility.Collapsed;
                });
            }
            contenu.Children.Add(Place(nom, 18, 0, 14, 16));
            // Un premier clic choisit, un clic sur le jeu déjà choisi le lance.
            var b = Bouton(contenu, Palette(e.Couleur)[1], 14, () => { if (choisi == e) Ouvrir(e); else Choisir(e); }, e.Nom);
            b.Width = 188;
            b.Height = 172;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.VerticalContentAlignment = VerticalAlignment.Stretch;
            b.MouseRightButtonUp += (_, x) => { x.Handled = true; Modifier(e); };
            // À la manette ou au clavier, l'affiche suit le jeu sous les doigts, comme sur une console.
            b.GotKeyboardFocus += (_, __) => { if ((bool)GetValue(AuxTouches) && choisi != e && questions.Children.Count == 0) Dispatcher.BeginInvoke(new Action(() => { if (choisi != e && PageActuelle == "Accueil") Choisir(e); })); };
            return new Border { BorderBrush = e == choisi ? Blanc : Rien, BorderThickness = new Thickness(4), CornerRadius = new CornerRadius(21), Padding = new Thickness(5), Child = b, Margin = new Thickness(0, 0, 4, 0) };
        }

        private static Button BoutonPlus(string t, double l, double h, Action clic)
        {
            var texte = Texte(t, 17, Demi);
            var icone = Icones.Creer("plus", 40, Blanc);
            icone.HorizontalAlignment = texte.HorizontalAlignment = HorizontalAlignment.Center;
            var g = new Grid { Width = l, Height = h };
            g.Children.Add(new Rectangle { Stroke = Gris, StrokeThickness = 2, StrokeDashArray = new DoubleCollection { 4, 3 }, RadiusX = 14, RadiusY = 14 });
            var c = Colonne(10, icone, texte);
            c.VerticalAlignment = VerticalAlignment.Center;
            g.Children.Add(c);
            return Bouton(g, Fond, 14, clic, t);
        }

        private static ScrollViewer Defilant(UIElement e, double place, Action<double> retenir)
        {
            var s = new ScrollViewer { Content = e, HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, Focusable = false };
            s.PreviewMouseWheel += (_, x) => { s.ScrollToHorizontalOffset(s.HorizontalOffset - x.Delta); x.Handled = true; };
            s.ScrollToHorizontalOffset(place);
            s.ScrollChanged += (_, x) => { if (x.HorizontalChange != 0) retenir(x.HorizontalOffset); };
            return s;
        }

        private Grid Affiche(Entree e)
        {
            var p = Palette(e?.Couleur ?? 0);
            var g = new Grid { Background = p[0], ClipToBounds = true };
            var ronds = new Canvas { HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center, Width = 1, Height = 1 };
            void Rond(double r, Brush b)
            {
                var c = new Ellipse { Width = 2 * r, Height = 2 * r, Fill = b };
                Canvas.SetLeft(c, -286 - r);
                Canvas.SetTop(c, 10 - r);
                ronds.Children.Add(c);
            }
            Rond(340, p[1]);
            Rond(225, p[2]);
            var art = e == null ? Icones.Creer("manette", 240, Blanc, .9) : Dessin(e, e.Icone.Length == 0 ? 190 : 250, .9);
            Canvas.SetLeft(art, -286 - art.Width / 2);
            Canvas.SetTop(art, 10 - art.Height / 2);
            ronds.Children.Add(art);
            g.Children.Add(ronds);
            var visuel = e == null ? null : Logiciels.Visuel(e, true);
            if (visuel != null)
            {
                var image = new Image { Stretch = Stretch.UniformToFill, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center };
                g.Children.Add(image);
                // Deux voiles : à gauche pour le titre, en haut pour les onglets.
                var cote = new Border { Background = new LinearGradientBrush(Color.FromArgb(240, 12, 14, 20), Color.FromArgb(0, 12, 14, 20), 0), Visibility = Visibility.Collapsed };
                var dessus = new Border { Background = new LinearGradientBrush(Color.FromArgb(190, 12, 14, 20), Color.FromArgb(0, 12, 14, 20), 90), Height = 150, VerticalAlignment = VerticalAlignment.Top, Visibility = Visibility.Collapsed };
                g.Children.Add(cote);
                g.Children.Add(dessus);
                Remplir("a" + visuel, () => Logiciels.Photo(visuel, 1920), s =>
                {
                    image.Source = s;
                    cote.Visibility = dessus.Visibility = Visibility.Visible;
                    ronds.Visibility = Visibility.Collapsed;
                });
            }

            var ouvert = e == null ? null : Memoire.Trouver(e, ouverts);
            var titre = Texte(e == null ? "Ton premier jeu" : e.Nom, e != null && e.Nom.Length < 13 ? 88 : 58, Gras);
            titre.MaxWidth = 720;
            titre.HorizontalAlignment = HorizontalAlignment.Left;
            var temps = e == null || !Reglages.CompterTemps ? "" : Temps.Resume(e, DateTime.Now);
            var sous = e == null ? "Tanière n’a pas reconnu de jeu" : ouvert != null ? "Ouvert en ce moment" : temps.Length > 0 ? temps : e.MemoireConseillee > 0 ? "Gourmand en mémoire" : "Prêt à jouer";
            var jouer = Bouton(Rangee(12, Icones.Creer(e == null ? "plus" : "jouer", 28, Fond, 2.2), Texte(e == null ? "Ajouter" : ouvert != null ? "Reprendre" : "Jouer", 23, Gras, Fond)),
                Blanc, 12, () => { if (e == null) Ajouter(true); else Ouvrir(e); }, e == null ? "Ajouter un jeu" : "Jouer à " + e.Nom);
            jouer.Height = 72;
            jouer.Padding = new Thickness(34, 0, 38, 0);
            var boutons = Rangee(14, jouer);
            if (e != null)
            {
                var plus = Bouton(Icones.Creer("points", 30, Blanc, 3.4), new SolidColorBrush(Color.FromArgb(90, 12, 14, 20)), 12, () => Modifier(e), "Modifier " + e.Nom);
                plus.Width = plus.Height = 72;
                boutons.Children.Add(Place(plus, 14));
            }
            boutons.Margin = new Thickness(0, 16, 0, 0);
            var c2 = Colonne(0, Texte(sous, 19, Demi), titre, boutons);
            boutons.Margin = new Thickness(0, 16, 0, 0);
            c2.VerticalAlignment = VerticalAlignment.Center;
            c2.HorizontalAlignment = HorizontalAlignment.Left;
            g.Children.Add(Place(c2, 56, 40));
            return g;
        }
    }
}
