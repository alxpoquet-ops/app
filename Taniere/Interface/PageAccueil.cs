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
        private readonly Dictionary<Entree, Plaque> cadres = new Dictionary<Entree, Plaque>();
        private Grid zoneAffiche;

        /// <summary>L'icône dessinée, ou celle du logiciel dès que Windows l'a donnée.</summary>
        public static FrameworkElement Dessin(Entree e, double taille, double trait, Brush couleur = null)
        {
            if (e.Icone.Length > 0) return Icones.Creer(e.Icone, taille, couleur ?? Encre, trait);
            var g = new Grid { Width = taille, Height = taille };
            var defaut = Icones.Creer(e.EstJeu ? "manette" : e.EstWeb ? "globe" : "grille", taille, couleur ?? Encre, trait);
            var i = new Image { Width = taille, Height = taille };
            g.Children.Add(defaut);
            g.Children.Add(i);
            var pixels = taille > 100 ? 256 : 96;
            Remplir(pixels + e.Cible + e.Programme, () => Logiciels.Icone(e.Cible, e.Programme, pixels), s => { i.Source = s; defaut.Visibility = Visibility.Collapsed; });
            return g;
        }

        /// <summary>Change le jeu montré en grand. Seule l'affiche est refaite : les tuiles ne bougent pas.</summary>
        public void Choisir(Entree e)
        {
            choisi = e;
            if (PageActuelle != "Accueil" || zoneAffiche == null || !cadres.ContainsKey(e)) { DessinerPage(); return; }
            foreach (var c in cadres)
            {
                c.Value.Contour = c.Key == e ? Bleu : null;
                c.Value.InvalidateVisual();
            }
            zoneAffiche.Children.Clear();
            zoneAffiche.Children.Add(Affiche(e));
        }

        private UIElement PageAccueil()
        {
            var jeux = Reglages.Entrees.Where(e => e.EstJeu).ToList();
            var outils = Reglages.Entrees.Where(e => !e.EstJeu).ToList();
            if (choisi == null || !jeux.Contains(choisi))
                choisi = jeux.FirstOrDefault(j => Memoire.Trouver(j, ouverts) != null) ?? jeux.OrderByDescending(j => j.DernierJeu, StringComparer.Ordinal).FirstOrDefault();

            var g = new Grid();
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(314) });
            zoneAffiche = new Grid();
            zoneAffiche.Children.Add(Affiche(choisi));
            g.Children.Add(zoneAffiche);

            cadres.Clear();
            var tuiles = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var j in jeux) tuiles.Children.Add(Tuile(j));
            tuiles.Children.Add(Place(BoutonPlus("Ajouter un jeu", 40, 180, 186, () => Ajouter(true)), 9, 9, 9, 9));

            var petits = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var o in outils) petits.Children.Add(Place(Outil(o), 0, 0, 14));
            petits.Children.Add(Place(GrosBouton(Icones.Creer("grille", 32, Encre, 1.9), Palette(4)[1], "Applis", false, () => Aller("Applis"), "Toutes les applis"), 0, 0, 14));
            petits.Children.Add(BoutonPlus("Ajouter", 28, 120, 106, () => Ajouter(false), "Ajouter un outil"));

            var bas = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom };
            bas.Children.Add(Place(Defilant(tuiles, defilement, x => defilement = x), 47, 0, 40));
            // À droite, la place de l'assistant.
            bas.Children.Add(Place(Defilant(Place(petits, 6, 6, 6, 6), defilementOutils, x => defilementOutils = x), 50, 8, Reglages.Assistant ? 136 : 40, 14));
            Grid.SetRowSpan(bas, 2);
            g.Children.Add(bas);
            return g;
        }

        private Button Outil(Entree e)
        {
            var ouvert = Memoire.Trouver(e, ouverts) != null;
            var b = GrosBouton(Dessin(e, e.Icone.Length > 0 ? 32 : 36, 1.9), Palette(e.Couleur)[1], e.Nom, ouvert, () => Ouvrir(e));
            b.MouseRightButtonUp += (_, x) => { x.Handled = true; Modifier(e); };
            return b;
        }

        /// <summary>Un grand carré blanc : l'icône sur sa couleur, le nom dessous, et un point vert si c'est ouvert.</summary>
        private static Button GrosBouton(FrameworkElement dessin, Brush couleur, string nom, bool ouvert, Action clic, string nomLu = null)
        {
            var t = Texte(nom, 17, Demi);
            t.HorizontalAlignment = HorizontalAlignment.Center;
            t.VerticalAlignment = VerticalAlignment.Bottom;
            dessin.HorizontalAlignment = HorizontalAlignment.Center;
            dessin.VerticalAlignment = VerticalAlignment.Center;
            var g = new Grid { Width = 148, Height = 106 };
            g.Children.Add(new Border { Width = 58, Height = 52, CornerRadius = new CornerRadius(17), Background = couleur, Child = dessin, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 11, 0, 0) });
            g.Children.Add(Place(t, 9, 0, 9, 10));
            if (ouvert) g.Children.Add(new Ellipse { Width = 12, Height = 12, Fill = Vert, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 13, 14, 0) });
            var b = Bouton(g, Panneau, 22, clic, nomLu ?? nom);
            AutomationProperties.SetItemStatus(b, ouvert ? "ouvert" : "");
            return b;
        }

        private UIElement Tuile(Entree e)
        {
            var p = Palette(e.Couleur);
            var nom = SurDeuxLignes(Texte(e.Nom, 18, Demi));
            nom.VerticalAlignment = VerticalAlignment.Bottom;
            nom.HorizontalAlignment = HorizontalAlignment.Left;
            var contenu = new Grid();
            var d = Dessin(e, 66, 1.5);
            d.HorizontalAlignment = HorizontalAlignment.Left;
            d.VerticalAlignment = VerticalAlignment.Top;
            contenu.Children.Add(Place(d, 18, 18));
            var visuel = Logiciels.Visuel(e, false);
            if (visuel != null)
            {
                // L'image en haut, le nom dessous sur sa couleur : toujours lisible, quelle que soit l'image.
                var image = new Border { CornerRadius = new CornerRadius(24, 24, 0, 0), Margin = new Thickness(0, 0, 0, 58) };
                contenu.Children.Add(image);
                Remplir("t" + visuel, () => Logiciels.Photo(visuel, 380), s =>
                {
                    image.Background = new ImageBrush(s) { Stretch = Stretch.UniformToFill };
                    d.Visibility = Visibility.Collapsed;
                    nom.VerticalAlignment = VerticalAlignment.Center;
                    nom.Margin = new Thickness(16, 126, 12, 0);
                });
            }
            contenu.Children.Add(Place(nom, 18, 0, 12, 15));
            // Un premier clic choisit, un clic sur le jeu déjà choisi le lance.
            var b = Bouton(contenu, p[1], 24, () => { if (choisi == e) Ouvrir(e); else Choisir(e); }, e.Nom, p[3]);
            ((Touche)b).Relief = 6;
            b.Width = 196;
            b.Height = 190;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.VerticalContentAlignment = VerticalAlignment.Stretch;
            b.MouseRightButtonUp += (_, x) => { x.Handled = true; Modifier(e); };
            // À la manette ou au clavier, l'affiche suit le jeu sous les doigts, comme sur une console.
            b.GotKeyboardFocus += (_, __) => { if ((bool)GetValue(AuxTouches) && choisi != e && questions.Children.Count == 0) Dispatcher.BeginInvoke(new Action(() => { if (choisi != e && PageActuelle == "Accueil") Choisir(e); })); };
            return cadres[e] = new Plaque { Fond = Rien, Relief = 0, Rayon = 32, Contour = e == choisi ? Bleu : null, Child = Place(b, 9, 9, 9, 9) };
        }

        private static Button BoutonPlus(string t, double icone, double l, double h, Action clic, string nomLu = null)
        {
            var texte = Texte(t, 17, Demi);
            var i = Icones.Creer("plus", icone, Encre);
            i.HorizontalAlignment = texte.HorizontalAlignment = HorizontalAlignment.Center;
            var g = new Grid { Width = l, Height = h };
            g.Children.Add(new Rectangle { Stroke = Gris, StrokeThickness = 2, StrokeDashArray = new DoubleCollection { 4, 3 }, RadiusX = 22, RadiusY = 22 });
            var c = Colonne(6, i, texte);
            c.VerticalAlignment = VerticalAlignment.Center;
            g.Children.Add(c);
            return Bouton(g, Rien, 22, clic, nomLu ?? t);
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
                Canvas.SetTop(c, 14 - r);
                ronds.Children.Add(c);
            }
            Rond(340, Nuit ? p[1] : Melange(p[0], p[1], .6));
            Rond(225, p[2]);
            var art = e == null ? Icones.Creer("manette", 240, Blanc, .95) : Dessin(e, e.Icone.Length == 0 ? 190 : 250, .95, Blanc);
            Canvas.SetLeft(art, -286 - art.Width / 2);
            Canvas.SetTop(art, 14 - art.Height / 2);
            ronds.Children.Add(art);
            g.Children.Add(ronds);
            var visuel = e == null ? null : Logiciels.Visuel(e, true);
            if (visuel != null)
            {
                var image = new Image { Stretch = Stretch.UniformToFill, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center };
                g.Children.Add(image);
                // L'image se fond dans la couleur du jeu, à gauche, là où se trouve le texte.
                var c0 = ((SolidColorBrush)p[0]).Color;
                var fondu = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 0) };
                foreach (var (ou, voile) in new[] { (0.0, 248), (.42, 236), (.60, 130), (.82, 0) }) fondu.GradientStops.Add(new GradientStop(Color.FromArgb((byte)voile, c0.R, c0.G, c0.B), ou));
                fondu.Freeze();
                var cote = new Border { Background = fondu, Visibility = Visibility.Collapsed };
                g.Children.Add(cote);
                // Pas plus fine que l'écran : sur un portable, elle pèse deux fois moins.
                var large = Math.Max(1000, Math.Min(1920, (int)((ActualWidth > 0 ? ActualWidth : SystemParameters.PrimaryScreenWidth) * VisualTreeHelper.GetDpi(this).DpiScaleX)));
                Remplir("a" + large + visuel, () => Logiciels.Photo(visuel, large), s =>
                {
                    image.Source = s;
                    cote.Visibility = Visibility.Visible;
                    ronds.Visibility = Visibility.Collapsed;
                });
            }

            var ouvert = e == null ? null : Memoire.Trouver(e, ouverts);
            var titre = Texte(e == null ? "Ton premier jeu" : e.Nom, e != null && e.Nom.Length < 13 ? 88 : 56, Gras);
            titre.MaxWidth = 660;
            titre.HorizontalAlignment = HorizontalAlignment.Left;
            var temps = e == null || !Reglages.CompterTemps ? "" : Temps.Resume(e, DateTime.Now);
            var sous = e == null ? "Tanière n’a pas reconnu de jeu" : ouvert != null ? "Ouvert en ce moment" : temps.Length > 0 ? temps : e.MemoireConseillee > 0 ? "Gourmand en mémoire" : "Prêt à jouer";
            var jouer = Bouton(Rangee(12, Icones.Creer(e == null ? "plus" : "jouer", 30, SurPrincipal, 2.4), Texte(e == null ? "Ajouter" : ouvert != null ? "Reprendre" : "Jouer", 25, Gras, SurPrincipal)),
                Principal, 24, () => { if (e == null) Ajouter(true); else Ouvrir(e); }, e == null ? "Ajouter un jeu" : "Jouer à " + e.Nom);
            jouer.Height = 84;
            jouer.Padding = new Thickness(40, 0, 46, 0);
            var boutons = Rangee(16, jouer);
            if (e != null)
            {
                var plus = Bouton(Icones.Creer("points", 32, Encre, 3.4), Panneau, 24, () => Modifier(e), "Modifier " + e.Nom);
                plus.Width = plus.Height = 84;
                boutons.Children.Add(Place(plus, 16));
            }
            if (e != null && e.ParWindows)
            {
                var par = Rangee(10, Icones.Creer("ecran", 24, Encre), Texte("Passe par Windows", 17, Demi));
                boutons.Children.Add(Place(par, 22));
            }
            var c2 = Colonne(0, Texte(sous, 19, Demi), titre, boutons);
            boutons.Margin = new Thickness(0, 16, 0, 0);
            c2.VerticalAlignment = VerticalAlignment.Center;
            c2.HorizontalAlignment = HorizontalAlignment.Left;
            g.Children.Add(Place(c2, 56, 62));
            return g;
        }
    }
}
