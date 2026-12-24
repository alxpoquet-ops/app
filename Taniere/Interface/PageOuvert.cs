using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Ce qui est ouvert, et la mémoire que ça prend.</summary>
    internal sealed partial class Fenetre
    {
        private double hauteurOuvert;

        /// <summary>Le bouton de l'accueil qui correspond à un logiciel ouvert, ou de quoi montrer son icône d'origine.</summary>
        public Entree EntreeDe(LogicielOuvert o) =>
            Memoire.BoutonDe(o, Reglages.Entrees) ?? Catalogue.Depuis(new AppInstallee { Nom = o.Nom, Programme = Ordinateur.Exemple || o.Fenetres.Count == 0 ? "" : Ordinateur.Chemin(o.Fenetres[0].Processus) ?? "" }, Catalogue.EstJeuConnu(o.Nom), 0);

        private UIElement PageOuvert()
        {
            var titre = Texte("Il reste " + Memoire.Texte(Memoire.EnGo(total - utilise)) + " Go", 52, Gras);
            var a = Texte(Memoire.Texte(Memoire.EnGo(utilise)) + " Go utilisés sur " + Memoire.Installee(total), 20, Normal, Doux);
            a.VerticalAlignment = VerticalAlignment.Bottom;

            var barre = new Grid { Height = 36 };
            var reste = Math.Max(0, utilise - ouverts.Sum(o => o.Octets));
            void Part(long octets, Brush b)
            {
                barre.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(Math.Max(0, octets) / (double)total, GridUnitType.Star) });
                var r = new Rectangle { Fill = b };
                Grid.SetColumn(r, barre.ColumnDefinitions.Count - 1);
                barre.Children.Add(r);
            }

            var lignes = new StackPanel();
            if (Partie.NomsDeCote.Length > 0)
                lignes.Children.Add(Ligne(Gris, Icones.Creer("pause", 26, Encre), "Mis de côté : " + Partie.NomsDeCote, "", "", 0, BoutonTexte("Rouvrir", false, () => { Partie.Rouvrir(); Actualiser(); }, 50, true)));
            var n = 0;
            Brush couleur = Gris;
            foreach (var o in ouverts)
            {
                var web = o.Cible.Length > 0;
                if (!web) { couleur = Parts[n++ % Parts.Length]; Part(o.Octets, couleur); }
                var detail = web ? "dans " + o.Dans : o.Fenetres.Count == 0 ? "fait marcher " + string.Join(", ", o.Sert) : o.Fenetres.Count > 1 ? o.Fenetres.Count + " fenêtres" : "";
                lignes.Children.Add(Ligne(couleur, Dessin(EntreeDe(o), 26, 2), o.Nom, detail, web ? "" : Memoire.Taille(o.Octets), web ? 30 : 0, o.Fenetres.Count == 0 ? new Border() : Actions(o)));
            }
            Part(reste, Gris);
            Part(total - utilise, Panneau);
            if (ouverts.Count == 0) lignes.Children.Add(Place(Paragraphe("Rien d’ouvert, à part Windows. Tout est prêt pour jouer.", 20), 4, 12, 0, 18));
            lignes.Children.Add(Ligne(Gris, Icones.Creer("plume", 26, Encre), "Windows et l’arrière-plan", "", Memoire.Taille(reste), 0,
                BoutonTexte("Voir", false, () => { segmentAlleger = EnCeMoment; Aller("Alléger"); }, 50, true)));

            var bas = PiedDePage(Presque ? "La mémoire est presque pleine : ferme un ou deux logiciels." : "Ouvre ce que tu veux. Tanière te prévient quand c’est presque plein.", Presque ? Alerte : Doux);
            var place = BoutonTexte("Faire de la place", true, () => { if (ouverts.Count == 0) Annoncer("Rien à fermer"); else FaireDeLaPlace(null, 0); });
            a.Margin = new Thickness(0, 0, 26, 12);

            var g = new DockPanel { Margin = new Thickness(56, 100, 44, 24) };
            var entete = Place(Colonne(12, Colonnes("* a a", titre, a, place), new Border { Child = barre, CornerRadius = new CornerRadius(14) }), 4, 0, 12);
            DockPanel.SetDock(entete, Dock.Top);
            DockPanel.SetDock(bas, Dock.Bottom);
            g.Children.Add(entete);
            g.Children.Add(bas);
            g.Children.Add(Place(Defilante(Place(lignes, 4, 0, 12), hauteurOuvert, x => hauteurOuvert = x), 0, 16));
            return g;
        }

        private FrameworkElement Actions(LogicielOuvert o)
        {
            var voir = BoutonTexte("Afficher", false, () => Ordinateur.Afficher(o), 50, true);
            AutomationProperties.SetName(voir, "Afficher " + o.Nom);
            var fermer = UneFois(Bouton(Icones.Creer("croix", 22, Encre), Leger, 18, () =>
            {
                if (EntreeDe(o).EstJeu) Confirmer("Fermer " + o.Nom + " ?", "Vérifie d’abord que ta partie est enregistrée.", "Fermer", () => Fermer(o));
                else Fermer(o);
            }, "Fermer " + o.Nom));
            fermer.Width = fermer.Height = 50;
            return Rangee(12, voir, fermer);
        }

        private static FrameworkElement Ligne(Brush c, FrameworkElement icone, string nom, string detail, string taille, double retrait, FrameworkElement actions)
        {
            icone.HorizontalAlignment = HorizontalAlignment.Center;
            icone.VerticalAlignment = VerticalAlignment.Center;
            var carre = new Border { Width = 46, Height = 46, CornerRadius = new CornerRadius(14), Background = c, Child = icone, HorizontalAlignment = HorizontalAlignment.Left };
            var textes = Colonne(2, Texte(nom, 20, Demi));
            if (detail.Length > 0) textes.Children.Add(Texte(detail, 16, Normal, Doux));
            textes.VerticalAlignment = VerticalAlignment.Center;
            var t = Texte(taille, 20, Demi);
            t.HorizontalAlignment = HorizontalAlignment.Right;
            actions.HorizontalAlignment = HorizontalAlignment.Right;
            return new Plaque { Rayon = 20, Height = 70, Margin = new Thickness(retrait, 0, 0, 8), Child = Place(Colonnes("64 * 130 24 220", carre, textes, t, new Border(), actions), 14, 0, 12) };
        }
    }
}
