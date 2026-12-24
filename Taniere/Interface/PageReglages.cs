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
        private const string CePc = "Ce PC", DeWindows = "Windows", LaTaniere = "Tanière";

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
            Button Bas(string t, Action clic, bool principal = false)
            {
                var b = BoutonTexte(t, principal, clic, 64);
                b.Padding = new Thickness(8, 0, 8, 0);
                return b;
            }
            var bas = Egales(12,
                Bas("Windows normal", AuBureau),
                Bas("Quitter", () => Application.Current.Shutdown()),
                Bas("Verrouiller", () => Tenter("Verrouillage", Arret.Verrouiller)),
                Bas("Veille", () => Tenter("Mise en veille", Arret.Dormir)),
                Bas("Redémarrer", () => Eteindre(true)),
                Bas("Éteindre", () => Eteindre(false), true));
            var cadre = new Border { Child = bas, Margin = new Thickness(4, 12, Reglages.Assistant ? 88 : 12, 0) };
            return PageASegments("Réglages", Segments(segmentReglages, MontrerReglages, CePc, DeWindows, LaTaniere),
                Defilante(Place(segmentReglages == CePc ? SegmentCePc() : segmentReglages == DeWindows ? SegmentWindows() : SegmentTaniere(), 4, 4, 12, 4), hauteurReglages, x => hauteurReglages = x), cadre);
        }

        private void AuBureau()
        {
            Bureau.Remettre();
            WindowState = WindowState.Minimized;
        }

        private void Eteindre(bool redemarrer)
        {
            const string Travail = "Enregistre d’abord ton travail : tout ce qui est ouvert va se fermer.";
            if (redemarrer) Confirmer("Redémarrer le PC ?", Travail, "Redémarrer", Arret.Redemarrer);
            else Confirmer("Éteindre le PC ?", Travail, "Éteindre", Arret.Eteindre);
        }

        // ---- Ce PC

        private FrameworkElement SegmentCePc()
        {
            if (!lumiereLue) LireLumiere();
            if (fiche == null && !ficheRatee) LireFiche();
            int? son = null;
            Tenter("Lecture du son", () => son = Son.Lire());
            var tailles = new[] { "Normal", "Grand", "Très grand" };

            FrameworkElement Carte(string icone, string nom, string valeur, Action moins, Action plus)
            {
                Button Pas(string signe, Action a)
                {
                    var b = Bouton(Icones.Creer(signe, 26, Encre, 2.6), Leger, 20, () => { a(); DessinerPage(); }, (signe == "plus" ? "Plus, " : "Moins, ") + nom);
                    b.Width = b.Height = 62;
                    b.IsEnabled = a != null;
                    return b;
                }
                var v = Texte(valeur, 22, Gras);
                v.HorizontalAlignment = HorizontalAlignment.Center;
                return new Plaque { Child = Place(Colonne(14, Rangee(12, Icones.Creer(icone, 28, Encre), Texte(nom, 21, Demi)), Colonnes("a * a", Pas("moins", moins), v, Pas("plus", plus))), 22, 16, 22, 18) };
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

            return Colonne(18, cartes, FicheDuPc());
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
            var cadre = new Plaque { Child = Place(contenu, 24, 18, 24, 20) };
            if (fiche == null) { contenu.Children.Add(Paragraphe(ficheRatee ? "Windows n’a pas voulu dire ce que ce PC a dans le ventre." : "Je regarde ce que ce PC a dans le ventre…", 18)); return cadre; }
            var copier = BoutonTexte("Copier la fiche", false, () => { if (Tenter("Copie de la fiche", () => Clipboard.SetText(fiche.EnTexte()))) Annoncer("Fiche copiée"); }, 50, true);
            contenu.Children.Add(Colonnes("* a", Texte(fiche.Modele, 22, Gras), copier));
            FrameworkElement Info(string quoi, string valeur)
            {
                var v = Texte(valeur, 18, Demi);
                v.ToolTip = valeur;
                return Place(Colonne(2, Texte(quoi, 15, Normal, Doux), v), 0, 0, 16);
            }
            contenu.Children.Add(Place(Egales(0, Info("Processeur", fiche.Processeur), Info("Carte graphique", fiche.Graphique), Info("Windows", fiche.Windows)), 0, 10));
            contenu.Children.Add(Place(Egales(0, Info("Mémoire", fiche.Memoire), Info("Disque", fiche.Disque), new Border()), 0, 12));
            contenu.Children.Add(Place(Paragraphe(fiche.Conseil, 18, Encre), 0, 14));
            return cadre;
        }

        // ---- Windows : les réglages qu'on cherche d'habitude dans le menu Démarrer, en grand

        private FrameworkElement SegmentWindows()
        {
            var toutes = new StackPanel();
            void Groupe(string titre, int couleur, params (string icone, string nom, string detail, string quoi)[] liens)
            {
                toutes.Children.Add(Place(Texte(titre, 24, Gras), 4, toutes.Children.Count == 0 ? 0 : 18, 0, 10));
                for (var i = 0; i < liens.Length; i += 3)
                {
                    var rangee = Enumerable.Range(i, 3).Select(n => n >= liens.Length ? new Border() : (FrameworkElement)LienIllustre(liens[n].icone, couleur, liens[n].nom, liens[n].detail, () => Vers(liens[n].quoi))).ToArray();
                    toutes.Children.Add(Place(Egales(16, rangee), -8, 0, -8, 12));
                }
            }
            Groupe("Se connecter", 0, ("wifi", "Wi-Fi", "Choisir le réseau", Logiciels.PageReseau), ("casque", "Bluetooth", "Casque, manette, souris", "ms-settings:bluetooth"), ("imprimante", "Imprimantes", "Et les scanners", "ms-settings:printers"));
            Groupe("Écran et son", 2, ("ecran", "Écran", "Taille, luminosité, télé", "ms-settings:display"), ("son", "Son", "Haut-parleurs et micro", "ms-settings:sound"), ("texte", "Lire plus facilement", "Loupe, contraste, voix", "ms-settings:easeofaccess"));
            Groupe("Jouer", 1, ("manette", "Mode jeu", "Les réglages de Windows pour jouer", "ms-settings:gaming-gamemode"), ("souris", "Souris et pavé tactile", "Vitesse et boutons", "ms-settings:mousetouchpad"), ("reglages", "Manettes", "Essayer les boutons", "control.exe|joy.cpl"));
            Groupe("Mon PC", 3, ("tourner", "Mises à jour", "De Windows", "ms-settings:windowsupdate"), ("batterie", "Batterie et veille", "Quand l’écran s’éteint", "ms-settings:powersleep"), ("horloge", "Date et heure", "", "ms-settings:dateandtime"),
                ("clavier", "Clavier et langue", "", "ms-settings:regionlanguage"), ("personne", "Comptes", "Mot de passe, code, famille", "ms-settings:accounts"), ("cloche", "Notifications", "Les messages qui surgissent", "ms-settings:notifications"));
            Groupe("Protéger et réparer", 5, ("bouclier", "Antivirus", "Sécurité Windows", "windowsdefender:"), ("activite", "Gestionnaire des tâches", "Fermer un programme bloqué", "taskmgr.exe"), ("puce", "Matériel", "Pilotes et périphériques", "devmgmt.msc"));
            Groupe("Tout Windows", 4, ("ecran", "Tous les réglages", "La page complète de Windows", "ms-settings:"), ("grille", "Panneau de configuration", "L’ancien, au complet", "control.exe"), ("dossier", "Explorateur Windows", "Celui d’origine", "explorer.exe"));
            return toutes;
        }

        /// <summary>Un grand bouton avec son dessin sur un carré de couleur, son nom et une petite explication.</summary>
        private static Button LienIllustre(string icone, int couleur, string nom, string detail, Action clic)
        {
            var i = Icones.Creer(icone, 30, Encre, 1.9);
            i.HorizontalAlignment = HorizontalAlignment.Center;
            i.VerticalAlignment = VerticalAlignment.Center;
            var textes = Colonne(2, Texte(nom, 19, Demi));
            if (detail.Length > 0) textes.Children.Add(Texte(detail, 15.5, Normal, Doux));
            textes.VerticalAlignment = VerticalAlignment.Center;
            var b = Bouton(Colonnes("74 *", new Border { Width = 58, Height = 54, CornerRadius = new CornerRadius(17), Background = Palette(couleur)[1], Child = i, HorizontalAlignment = HorizontalAlignment.Left }, textes), Panneau, 22, clic, nom);
            b.Height = 86;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(14, 0, 14, 0);
            return UneFois(b);
        }

        // ---- Tanière

        private FrameworkElement SegmentTaniere()
        {
            Button Choix(string t, string d, bool actif, Action changer) => Interrupteur(t, d, actif, () => { changer(); DessinerPage(); });
            var choix = Colonne(14,
                Egales(20, Choix("Ouvrir Tanière à l’allumage", "Windows reste derrière", Allumage.Actif, ChangerAllumage),
                    Choix("Prévenir quand la mémoire est pleine", "Un petit message, même pendant un jeu", Reglages.PrevenirMemoire, () => { Reglages.PrevenirMemoire = !Reglages.PrevenirMemoire; Enregistrer(); })),
                Egales(20, Choix("Couleurs de nuit", "Sombres, pour jouer le soir", Reglages.Nuit, () => { Reglages.Nuit = !Reglages.Nuit; Enregistrer(); Repeindre(); }),
                    Choix("Pleine puissance pendant un jeu", "Quand le PC est branché, puis tout revient comme avant", Reglages.PleinePuissance, () => { Reglages.PleinePuissance = !Reglages.PleinePuissance; Enregistrer(); })),
                Egales(20, Choix("L’assistant " + Filou.SonNom, "La bulle en bas à droite, ou la touche F1", Reglages.Assistant, () => { Reglages.Assistant = !Reglages.Assistant; Enregistrer(); MontrerAssistant(); }),
                    Choix("Réponses par internet", Filou.SonNom + " demande à l’IA du site de la famille", Reglages.AssistantEnLigne, () => { Reglages.AssistantEnLigne = !Reglages.AssistantEnLigne; Enregistrer(); })),
                Egales(20, Choix("Compter le temps de jeu", "Reste sur ce PC, rien n’est envoyé", Reglages.CompterTemps, () => { Reglages.CompterTemps = !Reglages.CompterTemps; Enregistrer(); }),
                    Installation.Faite
                        ? LargeBouton("Désinstaller Tanière", "Remet aussi les réglages de Windows", Texte("Ouvrir", 17, Demi, Doux), () => { if (Tenter("Désinstallation", () => Logiciels.Demarrer(Installation.Exe, "--desinstaller"))) Application.Current.Shutdown(); }, "Désinstaller Tanière")
                        : LargeBouton("Installer sur ce PC", "Dans le menu Démarrer et sur le bureau", Texte("Installer", 17, Demi, Doux), () => Installer(false), "Installer sur ce PC")));

            var liste = new StackPanel();
            foreach (var c in Reglages.Changements.GroupBy(c => c.Quoi).Select(g => g.First()))
                liste.Children.Add(new Border
                {
                    BorderBrush = Interface.Style.Ligne, BorderThickness = new Thickness(0, 0, 0, 1), Padding = new Thickness(0, 9, 0, 9),
                    Child = Colonnes("* a", Texte(c.Quoi, 18, Normal), Texte(DateTime.TryParse(c.Quand, out var d) ? "le " + d.ToString("d MMMM") : "", 16, Normal, Doux))
                });
            if (Reglages.Changements.Count == 0) liste.Children.Add(Paragraphe("Rien pour le moment. Chaque réglage changé sera écrit ici.", 18));
            var remettre = BoutonTexte("Tout remettre comme avant", false, () => Confirmer("Tout remettre comme avant ?", "Les réglages de Windows changés par Tanière reprennent leur valeur d’origine. Tes boutons ne bougent pas.", "Remettre", ToutRemettre), 50, true);
            remettre.Visibility = Reglages.Changements.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            var changements = new Plaque { Child = Place(Colonne(8, Colonnes("* a", Texte("Ce que Tanière a changé dans Windows", 20, Demi), remettre), liste), 24, 16, 24, 14) };

            var journal = BoutonTexte("Ouvrir le journal", false, () => Tenter("Journal", () => { if (System.IO.File.Exists(Journal.Fichier)) Logiciels.Demarrer(Journal.Fichier, null); else Annoncer("Le journal est vide : aucun souci noté"); }), 50);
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
