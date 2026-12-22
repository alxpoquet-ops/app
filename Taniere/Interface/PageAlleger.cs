using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    internal sealed partial class Fenetre
    {
        private double hauteurAlleger;

        private UIElement PageAlleger()
        {
            List<ProgrammeAuDemarrage> programmes;
            var memoire = new Dictionary<string, long>();
            try
            {
                programmes = Allegement.AuDemarrage();
                if (!Ordinateur.Exemple)
                    foreach (var p in Ordinateur.Processus())
                    {
                        var f = Memoire.Famille(p.Nom);
                        memoire.TryGetValue(f, out var t);
                        memoire[f] = t + p.Octets;
                    }
                else memoire["discord"] = 540L << 20;
            }
            catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException || e is System.Security.SecurityException || e is InvalidOperationException)
            {
                Journal.Noter("Programmes au démarrage", e);
                programmes = new List<ProgrammeAuDemarrage>();
            }

            void Essai(string quoi, Action faire)
            {
                try { faire(); }
                catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException || e is System.Security.SecurityException)
                {
                    Journal.Noter("Allègement : " + quoi, e);
                    Annoncer("Windows a refusé ce réglage");
                }
                DessinerPage();
            }

            var liste = new StackPanel();
            foreach (var x in programmes)
            {
                var p = x;
                memoire.TryGetValue(Memoire.Famille(p.Processus), out var octets);
                var detail = octets > 0 ? "Utilise " + Math.Max(1, octets / (1 << 20)) + " Mo en ce moment" : "Ne tourne pas en ce moment";
                var b = p.Modifiable
                    ? Interrupteur(p.Nom, detail, p.Actif, () => Essai(p.Nom, () => Allegement.Changer(p, !p.Actif)))
                    : LargeBouton(p.Nom, "Installé pour tout le PC. " + (p.Actif ? "Démarre avec Windows" : "Déjà coupé"), Texte("Ouvrir", 17, Demi, Doux),
                        () => Logiciels.Demarrer("ms-settings:startupapps", null), p.Nom);
                liste.Children.Add(Place(b, 4, 4, 12, 8));
            }
            if (programmes.Count == 0) liste.Children.Add(Place(Paragraphe("Aucun programme trouvé ici. Regarde aussi dans les réglages de Windows.", 18), 4, 8));

            var defile = new ScrollViewer { Content = liste, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false };
            defile.ScrollToVerticalOffset(hauteurAlleger);
            defile.ScrollChanged += (_, s) => { if (s.VerticalChange != 0) hauteurAlleger = s.VerticalOffset; };

            var gauche = new DockPanel();
            var t1 = Texte("Démarre avec Windows", 24, Gras);
            DockPanel.SetDock(t1, Dock.Top);
            t1.Margin = new Thickness(4, 0, 0, 10);
            gauche.Children.Add(t1);
            gauche.Children.Add(defile);

            var droite = Colonne(12, Texte("Extras de Windows", 24, Gras));
            foreach (var x in Allegement.Extras)
            {
                var e = x;
                droite.Children.Add(Place(Interrupteur(e.Nom, e.Detail, e.Actif, () => Essai(e.Nom, () => e.Actif = !e.Actif)), 0, 12));
            }
            droite.Children.Add(Place(LargeBouton("Tout voir dans Windows", "Y compris les applis du Store", Texte("Ouvrir", 17, Demi, Doux),
                () => Logiciels.Demarrer("ms-settings:startupapps", null), "Tout voir dans Windows"), 0, 12));

            var g = new DockPanel { Margin = new Thickness(56, 96, 56, 28) };
            var haut = Texte("Alléger", 52, Gras);
            var bas = Paragraphe("Coupe ce dont tu n’as pas besoin : l’effet se voit au prochain allumage, et tu peux tout remettre. OneDrive coupé ne sauvegarde plus tes fichiers. L’antivirus et les mises à jour restent toujours actifs.", 17);
            DockPanel.SetDock(haut, Dock.Top);
            DockPanel.SetDock(bas, Dock.Bottom);
            bas.Margin = new Thickness(4, 14, 0, 0);
            g.Children.Add(haut);
            g.Children.Add(bas);
            var corps = Colonnes("* 32 520", gauche, new Border(), droite);
            corps.Margin = new Thickness(0, 14, 0, 0);
            g.Children.Add(corps);
            return g;
        }

        private static Button Interrupteur(string t, string d, bool actif, Action changer)
        {
            var rond = new Border { Width = 32, Height = 32, CornerRadius = new CornerRadius(16), Background = Blanc, HorizontalAlignment = actif ? HorizontalAlignment.Right : HorizontalAlignment.Left };
            var inter = new Border { Width = 72, Height = 42, CornerRadius = new CornerRadius(21), Padding = new Thickness(5), Background = actif ? Bleu : Gris, Child = rond };
            // Le nom lu ne change pas avec l'état : le clavier retrouve ainsi le bouton après le clic.
            var b = LargeBouton(t, d, inter, changer, t);
            System.Windows.Automation.AutomationProperties.SetItemStatus(b, actif ? "activé" : "désactivé");
            return b;
        }

        private static Button LargeBouton(string t, string d, UIElement droite, Action clic, string lu)
        {
            var textes = Colonne(3, Texte(t, 20, Demi), Texte(d, 16, Normal, Doux));
            textes.VerticalAlignment = VerticalAlignment.Center;
            var b = Bouton(Colonnes("* a", textes, droite), Panneau, 14, clic, lu);
            b.Height = 88;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(24, 0, 24, 0);
            return b;
        }
    }
}
