using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    internal sealed partial class Fenetre
    {
        private const string CePc = "Ce PC", LaTaniere = "Tanière";

        private string segmentReglages = CePc;
        private double hauteurReglages;
        private int? lumiere;
        private bool lumiereLue;
        private CePC fiche;
        private bool ficheRatee;

        public void MontrerReglages(string segment)
        {
            segmentReglages = segment;
            hauteurReglages = 0;
            DessinerPage();
        }

        private UIElement PageReglages()
        {
            const string Travail = "Enregistre d’abord ton travail : tout ce qui est ouvert va se fermer.";
            var bas = Egales(14,
                BoutonTexte("Windows normal", false, () => { Bureau.Remettre(); WindowState = WindowState.Minimized; }, 64),
                BoutonTexte("Quitter", false, () => Application.Current.Shutdown(), 64),
                BoutonTexte("Veille", false, () => Tenter("Mise en veille", Arret.Dormir), 64),
                BoutonTexte("Redémarrer", false, () => Confirmer("Redémarrer le PC ?", Travail, "Redémarrer", Arret.Redemarrer), 64),
                BoutonTexte("Éteindre", true, () => Confirmer("Éteindre le PC ?", Travail, "Éteindre", Arret.Eteindre), 64));
            var cadre = new Border { Child = bas };
            return PageASegments("Réglages", Segments(segmentReglages, MontrerReglages, CePc, LaTaniere),
                Defilante(Place(segmentReglages == CePc ? SegmentCePc() : SegmentTaniere(), 4, 4, 12, 4), hauteurReglages, x => hauteurReglages = x), cadre);
        }

        // ---- Ce PC

        private FrameworkElement SegmentCePc()
        {
            if (!lumiereLue) LireLumiere();
            if (fiche == null && !ficheRatee) LireFiche();
            int? son = null;
            Tenter("Lecture du son", () => son = Son.Lire());
            var tailles = new[] { "Normal", "Grand", "Très grand" };

            Border Carte(string icone, string nom, string valeur, Action moins, Action plus)
            {
                Button Pas(string signe, Action a)
                {
                    var b = Bouton(Icones.Creer(signe, 24, Blanc, 2.6), Interface.Style.Ligne, 12, () => { a(); DessinerPage(); }, (signe == "plus" ? "Plus, " : "Moins, ") + nom);
                    b.Width = b.Height = 58;
                    b.IsEnabled = a != null;
                    return b;
                }
                var v = Texte(valeur, 22, Gras);
                v.HorizontalAlignment = HorizontalAlignment.Center;
                return new Border { Background = Panneau, CornerRadius = new CornerRadius(14), Padding = new Thickness(22, 16, 22, 18), Child = Colonne(14, Rangee(12, Icones.Creer(icone, 28, Blanc), Texte(nom, 21, Demi)), Colonnes("a * a", Pas("moins", moins), v, Pas("plus", plus))) };
            }
            Action PourSon(int pas) => son == null ? (Action)null : () => Tenter("Réglage du son", () => Son.Regler(son.Value + pas));
            Action PourLumiere(int pas) => lumiere == null ? (Action)null : () =>
            {
                lumiere = Math.Max(5, Math.Min(100, lumiere.Value + pas));
                Tenter("Réglage de la lumière", () => Lumiere.Regler(lumiere.Value));
            };
            Action Taille(int pas) => Reglages.TailleTexte + pas < 0 || Reglages.TailleTexte + pas > 2 ? (Action)null : () =>
            {
                Reglages.TailleTexte += pas;
                AppliquerTaille();
                Enregistrer();
                DessinerHaut();
            };
            var cartes = Egales(20, Carte("son", "Son", son == null ? "Absent" : son + " %", PourSon(-10), PourSon(10)),
                Carte("lumiere", "Lumière", lumiere != null ? lumiere + " %" : lumiereLue ? "Non réglable" : "…", PourLumiere(-10), PourLumiere(10)),
                Carte("texte", "Texte", tailles[Reglages.TailleTexte], Taille(-1), Taille(1)));

            Button Lien(string t, string adresse)
            {
                var b = Bouton(Texte(t, 18, Demi), Panneau, 14, () => Vers(adresse), t);
                b.Height = 60;
                return b;
            }
            var liens = Egales(14, Lien("Wi-Fi", Logiciels.PageReseau), Lien("Bluetooth", "ms-settings:bluetooth"), Lien("Imprimantes", "ms-settings:printers"), Lien("Notifications", "ms-settings:notifications"), Lien("Mises à jour", "ms-settings:windowsupdate"));
            return Colonne(18, cartes, liens, FicheDuPc());
        }

        private async void LireLumiere()
        {
            lumiereLue = true;
            lumiere = await Task.Run(new Func<int?>(Lumiere.Lire));
            if (PageActuelle == "Réglages" && segmentReglages == CePc) DessinerPage();
        }

        private async void LireFiche()
        {
            try { fiche = await CePC.Lire(); }
            catch (Exception e) when (Registre.EstRefus(e)) { Journal.Noter("Fiche du PC", e); ficheRatee = true; }
            if (PageActuelle == "Réglages" && segmentReglages == CePc) DessinerPage();
        }

        private FrameworkElement FicheDuPc()
        {
            var contenu = new StackPanel();
            var cadre = new Border { Background = Panneau, CornerRadius = new CornerRadius(14), Padding = new Thickness(24, 18, 24, 20), Child = contenu };
            if (fiche == null) { contenu.Children.Add(Paragraphe(ficheRatee ? "Windows n’a pas voulu dire ce que ce PC a dans le ventre." : "Je regarde ce que ce PC a dans le ventre…", 18)); return cadre; }
            var copier = BoutonTexte("Copier la fiche", false, () => { if (Tenter("Copie de la fiche", () => Clipboard.SetText(fiche.EnTexte()))) Annoncer("Fiche copiée"); }, 46);
            copier.Background = Interface.Style.Ligne;
            contenu.Children.Add(Colonnes("* a", Texte(fiche.Modele, 22, Gras), copier));
            FrameworkElement Info(string quoi, string valeur)
            {
                var v = Texte(valeur, 18, Demi);
                v.ToolTip = valeur;
                return Place(Colonne(2, Texte(quoi, 15, Normal, Doux), v), 0, 0, 16);
            }
            contenu.Children.Add(Place(Egales(0, Info("Processeur", fiche.Processeur), Info("Carte graphique", fiche.Graphique), Info("Windows", fiche.Windows)), 0, 10));
            contenu.Children.Add(Place(Egales(0, Info("Mémoire", fiche.Memoire), Info("Disque", fiche.Disque), new Border()), 0, 12));
            contenu.Children.Add(Place(Paragraphe(fiche.Conseil, 18, Blanc), 0, 14));
            return cadre;
        }

        // ---- Tanière

        private FrameworkElement SegmentTaniere()
        {
            Button Choix(string t, string d, bool actif, Action changer) => Interrupteur(t, d, actif, () => { changer(); DessinerPage(); });
            var choix = Colonne(14,
                Egales(20, Choix("Ouvrir Tanière à l’allumage", "Windows reste derrière", Allumage.Actif, ChangerAllumage),
                    Choix("Prévenir quand la mémoire est pleine", "Un petit message, même pendant un jeu", Reglages.PrevenirMemoire, () => { Reglages.PrevenirMemoire = !Reglages.PrevenirMemoire; Enregistrer(); })),
                Egales(20, Choix("Compter le temps de jeu", "Reste sur ce PC, rien n’est envoyé", Reglages.CompterTemps, () => { Reglages.CompterTemps = !Reglages.CompterTemps; Enregistrer(); }),
                    Installation.Faite
                        ? LargeBouton("Désinstaller Tanière", "Remet aussi les réglages de Windows", Texte("Ouvrir", 17, Demi, Doux), () => { if (Tenter("Désinstallation", () => Logiciels.Demarrer(Installation.Exe, "--desinstaller"))) Application.Current.Shutdown(); }, "Désinstaller Tanière")
                        : LargeBouton("Installer sur ce PC", "Dans le menu Démarrer et sur le bureau", Texte("Installer", 17, Demi, Doux), () => Installer(false), "Installer sur ce PC")));

            var liste = new StackPanel();
            foreach (var c in Reglages.Changements)
                liste.Children.Add(new Border
                {
                    BorderBrush = Interface.Style.Ligne, BorderThickness = new Thickness(0, 0, 0, 1), Padding = new Thickness(0, 9, 0, 9),
                    Child = Colonnes("* a", Texte(c.Quoi, 18, Normal), Texte(DateTime.TryParse(c.Quand, out var d) ? "le " + d.ToString("d MMMM") : "", 16, Normal, Doux))
                });
            if (Reglages.Changements.Count == 0) liste.Children.Add(Paragraphe("Rien pour le moment. Chaque réglage changé sera écrit ici.", 18));
            var remettre = BoutonTexte("Tout remettre comme avant", false, () => Confirmer("Tout remettre comme avant ?", "Les réglages de Windows changés par Tanière reprennent leur valeur d’origine. Tes boutons ne bougent pas.", "Remettre", ToutRemettre), 46);
            remettre.Background = Interface.Style.Ligne;
            remettre.Visibility = Reglages.Changements.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            var changements = new Border
            {
                Background = Panneau, CornerRadius = new CornerRadius(14), Padding = new Thickness(24, 16, 24, 14),
                Child = Colonne(8, Colonnes("* a", Texte("Ce que Tanière a changé dans Windows", 20, Demi), remettre), liste)
            };

            var journal = BoutonTexte("Ouvrir le journal", false, () => Tenter("Journal", () => { if (System.IO.File.Exists(Journal.Fichier)) Logiciels.Demarrer(Journal.Fichier, null); else Annoncer("Le journal est vide : aucun souci noté"); }), 46);
            var pied = Colonnes("* a", Texte("Tanière " + Installation.Version + ". Pendant un jeu, " + Volet.Touches + " ouvre le volet.", 17, Normal, Doux), journal);
            return Colonne(16, choix, changements, pied);
        }

        private void ChangerAllumage()
        {
            if (Ordinateur.Exemple) return;
            if (Allumage.Actif) Tenter("Ouverture à l’allumage", () => Allumage.Actif = false);
            else if (Installation.Faite) Tenter("Ouverture à l’allumage", () => Allumage.Actif = true);
            else Confirmer("Installer Tanière ?", "Pour s’ouvrir à l’allumage, elle se range d’abord sur ce PC. C’est immédiat, sans mot de passe, et ça s’enlève quand tu veux.", "Installer", () => Installer(true));
        }

        private void ToutRemettre()
        {
            var refuses = Registre.ToutRemettre(Reglages);
            Enregistrer();
            if (refuses.Count == 0) Annoncer("Windows est comme avant");
            else Signaler("Presque tout est remis", "Windows a refusé : " + string.Join(", ", refuses.Select(c => c.Quoi)) + ".");
            DessinerPage();
        }

        private static Grid Egales(double ecart, params FrameworkElement[] e)
        {
            var g = new Grid { Margin = new Thickness(-ecart / 2, 0, -ecart / 2, 0) };
            for (var i = 0; i < e.Length; i++)
            {
                g.ColumnDefinitions.Add(new ColumnDefinition());
                Grid.SetColumn(e[i], i);
                e[i].Margin = new Thickness(ecart / 2 + e[i].Margin.Left, 0, ecart / 2 + e[i].Margin.Right, 0);
                g.Children.Add(e[i]);
            }
            // La marge négative doit survivre à Colonne(), qui ne change que le haut.
            return g;
        }
    }
}
