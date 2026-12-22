using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    internal sealed partial class Fenetre
    {
        private Entree choisi;
        private double defilement, hauteurOuvert;

        private static FrameworkElement Dessin(Entree e, double taille, double trait)
        {
            if (!string.IsNullOrEmpty(e.Icone)) return Icones.Creer(e.Icone, taille, Blanc, trait);
            var g = new Grid { Width = taille, Height = taille };
            var defaut = Icones.Creer(e.EstJeu ? "manette" : "grille", taille, Blanc, trait);
            var i = new Image { Width = taille, Height = taille };
            g.Children.Add(defaut);
            g.Children.Add(i);
            Mettre();
            return g;
            async void Mettre()
            {
                var s = await Logiciels.Image(e.Cible, taille > 100 ? 256 : 96);
                if (s == null) return;
                i.Source = s;
                defaut.Visibility = Visibility.Collapsed;
            }
        }

        public void Choisir(Entree e)
        {
            choisi = e;
            DessinerPage();
        }

        // ---------------------------------------------------------------- Accueil

        private UIElement PageAccueil()
        {
            var jeux = Reglages.Entrees.Where(e => e.EstJeu).ToList();
            var outils = Reglages.Entrees.Where(e => !e.EstJeu).ToList();
            if (choisi == null || !jeux.Contains(choisi)) choisi = jeux.FirstOrDefault(j => Memoire.Trouver(j, ouverts) != null) ?? jeux.FirstOrDefault();

            var g = new Grid();
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(300) });
            var affiche = Affiche(choisi);
            g.Children.Add(affiche);

            var tuiles = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var j in jeux)
            {
                var e = j;
                var nom = Texte(j.Nom, 18, Demi);
                nom.TextWrapping = TextWrapping.Wrap;
                nom.MaxHeight = 62;
                var contenu = new DockPanel();
                DockPanel.SetDock(nom, Dock.Bottom);
                contenu.Children.Add(nom);
                var d = Dessin(j, 60, 1.4);
                d.HorizontalAlignment = HorizontalAlignment.Left;
                d.VerticalAlignment = VerticalAlignment.Top;
                contenu.Children.Add(d);
                // Un premier clic choisit, un clic sur le jeu déjà choisi le lance.
                var b = Bouton(contenu, Palette(j.Couleur)[1], 14, () => { if (choisi == e) Ouvrir(e); else Choisir(e); }, j.Nom);
                b.Width = 188;
                b.Height = 172;
                b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                b.VerticalContentAlignment = VerticalAlignment.Stretch;
                b.Padding = new Thickness(18);
                ProposerRetrait(b, j);
                tuiles.Children.Add(new Border { BorderBrush = j == choisi ? Blanc : Rien, BorderThickness = new Thickness(4), CornerRadius = new CornerRadius(21), Padding = new Thickness(5), Child = b, Margin = new Thickness(0, 0, 4, 0) });
            }
            tuiles.Children.Add(new Border { Padding = new Thickness(9), Child = BoutonPlus("Ajouter un jeu", 188, 172, () => Ajouter(true)) });
            var rangeeJeux = Defilant(tuiles);
            rangeeJeux.ScrollToHorizontalOffset(defilement);
            rangeeJeux.ScrollChanged += (_, x) => { if (x.HorizontalChange != 0) defilement = x.HorizontalOffset; };

            var petits = new StackPanel { Orientation = Orientation.Horizontal };
            foreach (var o in outils)
            {
                var e = o;
                var ouvert = Memoire.Trouver(o, ouverts) != null;
                var nom = Texte(o.Nom, 18, Demi);
                nom.MaxWidth = 150;
                var point = new Ellipse { Width = 8, Height = 8, Fill = ouvert ? Parts[2] : Rien, VerticalAlignment = VerticalAlignment.Center };
                var b = Bouton(Rangee(12, Dessin(o, 26, 2), nom, point), Panneau, 12, () => Ouvrir(e), ouvert ? o.Nom + ", ouvert" : o.Nom);
                b.Height = 68;
                b.MinWidth = 172;
                b.Padding = new Thickness(20, 0, 12, 0);
                ProposerRetrait(b, o);
                petits.Children.Add(Place(b, 0, 0, 12));
            }
            var plus = Bouton(Rangee(12, Icones.Creer("plus", 24, Blanc), Texte("Ajouter", 18, Demi)), Panneau, 12, () => Ajouter(false), "Ajouter un outil");
            plus.Height = 68;
            plus.MinWidth = 160;
            petits.Children.Add(plus);

            var bas = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom };
            bas.Children.Add(Place(rangeeJeux, 47, 0, 47));
            bas.Children.Add(Place(Defilant(Place(petits, 3, 3, 3, 3)), 53, 28, 53, 29));
            Grid.SetRowSpan(bas, 2);
            g.Children.Add(bas);
            return g;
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

        private static ScrollViewer Defilant(UIElement e)
        {
            var s = new ScrollViewer { Content = e, HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, Focusable = false };
            s.PreviewMouseWheel += (_, x) => { s.ScrollToHorizontalOffset(s.HorizontalOffset - x.Delta); x.Handled = true; };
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
            var art = e == null ? Icones.Creer("manette", 240, Blanc, .9) : Dessin(e, string.IsNullOrEmpty(e.Icone) ? 190 : 250, .9);
            Canvas.SetLeft(art, -286 - art.Width / 2);
            Canvas.SetTop(art, 10 - art.Height / 2);
            ronds.Children.Add(art);
            g.Children.Add(ronds);

            var ouvert = e == null ? null : Memoire.Trouver(e, ouverts);
            var titre = Texte(e == null ? "Ton premier jeu" : e.Nom, e != null && e.Nom.Length < 13 ? 92 : 60, Gras);
            titre.MaxWidth = 700;
            titre.HorizontalAlignment = HorizontalAlignment.Left;
            var sous = e == null ? "Tanière n’a pas reconnu de jeu" : ouvert != null ? "Ouvert en ce moment" : e.MemoireConseillee > 0 ? "Gourmand en mémoire" : "Prêt à jouer";
            var jouer = Bouton(Rangee(12, Icones.Creer(e == null ? "plus" : "jouer", 28, Fond, 2.2), Texte(e == null ? "Ajouter" : ouvert != null ? "Reprendre" : "Jouer", 23, Gras, Fond)),
                Blanc, 12, () => { if (e == null) Ajouter(true); else Ouvrir(e); }, e == null ? "Ajouter un jeu" : "Jouer à " + e.Nom);
            jouer.Height = 72;
            jouer.Padding = new Thickness(34, 0, 38, 0);
            jouer.HorizontalAlignment = HorizontalAlignment.Left;
            var c2 = Colonne(0, Texte(sous, 19, Demi), titre, jouer);
            jouer.Margin = new Thickness(0, 16, 0, 0);
            c2.VerticalAlignment = VerticalAlignment.Center;
            c2.HorizontalAlignment = HorizontalAlignment.Left;
            g.Children.Add(Place(c2, 56, 40));
            return g;
        }

        // ---------------------------------------------------------------- Ouvert

        private UIElement PageOuvert()
        {
            var libre = Memoire.EnGo(total - utilise);
            var titre = Texte("Il reste " + Memoire.Texte(libre) + " Go", 60, Gras);
            var a = Texte(Memoire.Texte(Memoire.EnGo(utilise)) + " Go utilisés sur " + Memoire.Installee(total), 20, Normal, Doux);
            a.VerticalAlignment = VerticalAlignment.Bottom;

            var barre = new Grid { Height = 44 };
            var reste = Math.Max(0, utilise - ouverts.Sum(o => o.Octets));
            void Part(long octets, Brush b)
            {
                barre.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(Math.Max(0, octets) / (double)total, GridUnitType.Star) });
                var r = new Rectangle { Fill = b };
                Grid.SetColumn(r, barre.ColumnDefinitions.Count - 1);
                barre.Children.Add(r);
            }
            for (var i = 0; i < ouverts.Count; i++) Part(ouverts[i].Octets, Parts[i % Parts.Length]);
            Part(reste, Gris);
            Part(total - utilise, Panneau);

            var lignes = new StackPanel();
            for (var i = 0; i < ouverts.Count; i++)
            {
                var o = ouverts[i];
                var entree = Reglages.Entrees.FirstOrDefault(e => e.Processus.Any(p => Memoire.Famille(p) == o.Processus));
                var voir = BoutonTexte("Afficher", false, () => Ordinateur.Afficher(o), 48);
                System.Windows.Automation.AutomationProperties.SetName(voir, "Afficher " + o.Nom);
                var fermer = Bouton(Icones.Creer("croix", 22, Blanc), Panneau, 10, async () =>
                {
                    Ordinateur.Fermer(o);
                    for (var n = 0; n < 12 && !Ordinateur.EstFerme(o); n++) await Task.Delay(250);
                    // S'il est encore là, il pose sûrement une question du type « Enregistrer ? ».
                    if (!Ordinateur.EstFerme(o)) Ordinateur.Afficher(o); else Actualiser();
                }, "Fermer " + o.Nom);
                fermer.Width = fermer.Height = 48;
                lignes.Children.Add(Ligne(Parts[i % Parts.Length], entree != null && entree.Icone.Length > 0 ? entree.Icone : "grille", o.Nom,
                    o.Fenetres.Count > 1 ? o.Fenetres.Count + " fenêtres" : "", o.Octets, Rangee(12, voir, fermer)));
            }
            if (ouverts.Count == 0) lignes.Children.Add(Place(Paragraphe("Rien d’ouvert, à part Windows. Tout est prêt pour jouer.", 20), 0, 12, 0, 12));
            lignes.Children.Add(Ligne(Gris, "grille", "Windows et l’arrière-plan", "", reste, new Border()));

            var bas = Colonnes("* a", Paragraphe(Presque ? "La mémoire est presque pleine : ferme un ou deux logiciels." : "Ouvre ce que tu veux. Tanière te prévient quand c’est presque plein.", 18, Presque ? Alerte : Doux),
                BoutonTexte("Faire de la place", true, () => { if (ouverts.Count == 0) Annoncer("Rien à fermer"); else FaireDeLaPlace(null, 0); }));

            var g = new DockPanel { Margin = new Thickness(56, 100, 56, 28) };
            var entete = Colonne(20, Colonnes("* a", titre, a), new Border { Child = barre });
            DockPanel.SetDock(entete, Dock.Top);
            DockPanel.SetDock(bas, Dock.Bottom);
            g.Children.Add(entete);
            g.Children.Add(bas);
            var defile = new ScrollViewer { Content = lignes, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false, Margin = new Thickness(0, 14, 0, 14) };
            defile.ScrollToVerticalOffset(hauteurOuvert);
            defile.ScrollChanged += (_, s) => { if (s.VerticalChange != 0) hauteurOuvert = s.VerticalOffset; };
            g.Children.Add(defile);
            return g;
        }

        private static Border Ligne(Brush c, string icone, string nom, string detail, long octets, FrameworkElement actions)
        {
            var i = Icones.Creer(icone, 26, Blanc);
            i.HorizontalAlignment = HorizontalAlignment.Center;
            var carre = new Border { Width = 46, Height = 46, CornerRadius = new CornerRadius(10), Background = c, Child = i, HorizontalAlignment = HorizontalAlignment.Left };
            var taille = Texte(Memoire.Texte(Memoire.EnGo(octets)) + " Go", 20, Demi);
            taille.HorizontalAlignment = HorizontalAlignment.Right;
            taille.Margin = new Thickness(0, 0, 18, 0);
            actions.HorizontalAlignment = HorizontalAlignment.Right;
            actions.Margin = new Thickness(0, 0, 3, 0);
            return new Border { Height = 68, BorderBrush = Interface.Style.Ligne, BorderThickness = new Thickness(0, 0, 0, 1), Child = Colonnes("64 * 140 120 230", carre, Texte(nom, 20, Demi), Texte(detail, 17, Normal, Doux), taille, actions) };
        }

        // ---------------------------------------------------------------- Réglages

        private UIElement PageReglages()
        {
            var son = Essayer(Son.Lire, "son");
            var lumiere = Essayer(Lumiere.Lire, "lumière");
            var tailles = new[] { "Normal", "Grand", "Très grand" };

            Border Carte(string icone, string nom, string valeur, Action moins, Action plus)
            {
                Button Pas(string signe, Action a)
                {
                    var b = Bouton(Texte(signe, 28, Gras), Interface.Style.Ligne, 12, () => { a(); DessinerPage(); }, (signe == "+" ? "Plus, " : "Moins, ") + nom);
                    b.Width = b.Height = 60;
                    b.IsEnabled = a != null;
                    return b;
                }
                var v = Texte(valeur, 22, Gras);
                v.HorizontalAlignment = HorizontalAlignment.Center;
                return new Border { Background = Panneau, CornerRadius = new CornerRadius(14), Padding = new Thickness(24, 20, 24, 22), Child = Colonne(18, Rangee(12, Icones.Creer(icone, 28, Blanc), Texte(nom, 21, Demi)), Colonnes("a * a", Pas("−", moins), v, Pas("+", plus))) };
            }
            Action Pour(int? v, Action<int> regler, int pas, string nom) => v == null ? (Action)null : () =>
            {
                try { regler(v.Value + pas); }
                catch (Exception e) { Journal.Noter("Réglage : " + nom, e); Annoncer("Windows a refusé ce réglage"); }
            };
            Action Taille(int pas) => Reglages.TailleTexte + pas < 0 || Reglages.TailleTexte + pas > 2 ? (Action)null : () =>
            {
                Reglages.TailleTexte += pas;
                AppliquerTaille();
                Enregistrer();
                DessinerHaut();
            };
            var cartes = Egales(20, Carte("son", "Son", son == null ? "Absent" : son + " %", Pour(son, Son.Regler, -10, "son"), Pour(son, Son.Regler, 10, "son")),
                Carte("lumiere", "Lumière", lumiere == null ? "Non réglable" : lumiere + " %", Pour(lumiere, Lumiere.Regler, -10, "lumière"), Pour(lumiere, Lumiere.Regler, 10, "lumière")),
                Carte("texte", "Texte", tailles[Reglages.TailleTexte], Taille(-1), Taille(1)));

            Button Choix(string t, string d, bool actif, Action changer) => Interrupteur(t, d, actif, () => { changer(); DessinerPage(); });
            Button Vers(string t, string d, string adresse) => LargeBouton(t, d, Texte("Ouvrir", 17, Demi, Doux), () => Logiciels.Demarrer(adresse, null), t);
            var choix = Colonne(14,
                Egales(20, Choix("Ouvrir Tanière à l’allumage", "Windows reste derrière", Allumage.Actif, () => Allumage.Actif = !Allumage.Actif),
                    Choix("Vérifier la mémoire avant un jeu", "Propose de fermer, ne ferme rien seule", Reglages.VerifierAvantJeu, () => { Reglages.VerifierAvantJeu = !Reglages.VerifierAvantJeu; Enregistrer(); })),
                Egales(20, Choix("Prévenir quand c’est presque plein", "Un petit message, même pendant un jeu", Reglages.PrevenirMemoire, () => { Reglages.PrevenirMemoire = !Reglages.PrevenirMemoire; Enregistrer(); }),
                    LargeBouton("Alléger Windows", "À faire en premier si le PC rame", Texte("Ouvrir", 17, Demi, Doux), () => Aller("Alléger"), "Alléger Windows")),
                Egales(20, Vers("Notifications pendant les jeux", "Le mode silencieux de Windows", "ms-settings:notifications"),
                    Vers("Wi-Fi et réseau", "Les réglages de Windows", "ms-settings:network")));

            var arret = Egales(20,
                BoutonTexte("Windows normal", false, () => WindowState = WindowState.Minimized, 68),
                BoutonTexte("Quitter Tanière", false, () => Application.Current.Shutdown(), 68),
                BoutonTexte("Redémarrer", false, () => Confirmer("Redémarrer le PC ?", "Enregistre d’abord ton travail : tout ce qui est ouvert va se fermer.", "Redémarrer", Arret.Redemarrer), 68),
                BoutonTexte("Éteindre", true, () => Confirmer("Éteindre le PC ?", "Enregistre d’abord ton travail : tout ce qui est ouvert va se fermer.", "Éteindre", Arret.Eteindre), 68));

            var touche = Texte("Pendant un jeu, " + Volet.Touches + " ouvre le volet.", 17, Normal, Doux);
            touche.VerticalAlignment = VerticalAlignment.Bottom;
            var g = new Grid { Margin = new Thickness(56, 96, 56, 36) };
            var c = Colonne(20, Colonnes("* a", Texte("Réglages", 52, Gras), touche), cartes, choix);
            c.VerticalAlignment = VerticalAlignment.Top;
            arret.VerticalAlignment = VerticalAlignment.Bottom;
            g.Children.Add(c);
            g.Children.Add(arret);
            return g;
        }

        private static int? Essayer(Func<int?> lire, string nom)
        {
            try { return lire(); }
            catch (Exception e) { Journal.Noter("Lecture : " + nom, e); return null; }
        }

        private static Grid Egales(double ecart, params FrameworkElement[] e)
        {
            var g = new Grid { Margin = new Thickness(-ecart / 2, 0, -ecart / 2, 0) };
            for (var i = 0; i < e.Length; i++)
            {
                g.ColumnDefinitions.Add(new ColumnDefinition());
                Grid.SetColumn(e[i], i);
                e[i].Margin = new Thickness(ecart / 2, 0, ecart / 2, 0);
                g.Children.Add(e[i]);
            }
            return g;
        }
    }
}
