using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Le premier jour, l'installation, et le retour à l'écran.</summary>
    internal sealed partial class Fenetre
    {
        /// <summary>Ramène Tanière devant, sans perdre une question en cours.</summary>
        public void Revenir()
        {
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Maximized;
            Activate();
            if (questions.Children.Count == 0 && photo == null) Aller("Accueil");
        }

        public async void Commencer()
        {
            if (!Reglages.JeuxCherches) await Composer();
            Devancer();
            var retard = Installation.EnRetard;
            if (!retard && Reglages.Accueilli) { Conseiller(); return; }
            // Sur un PC lent, la personne a peut-être déjà commencé autre chose : la question attend son tour.
            while (questions.Children.Count > 0 || photo != null) await Task.Delay(300);
            if (retard) Accueillir("Une version plus récente", "Plus tard", "Mettre à jour");
            else Accueillir("Bienvenue dans Tanière", "Juste essayer", "Installer sur ce PC");
        }

        /// <summary>Au tout premier lancement, ou une fois en venant d'une ancienne version : cherche les jeux et les outils déjà installés.</summary>
        private async Task Composer()
        {
            Annoncer("Je cherche tes jeux et tes outils…");
            finAnnonce.Stop(); // reste affiché jusqu'au bout, même sur un PC lent
            // Sur un accueil déjà rempli, seuls des jeux s'ajoutent : un outil absent a sûrement été retiré exprès.
            var vide = Reglages.Entrees.Count == 0;
            var lus = await LireInstallees();
            Reglages.Entrees = Catalogue.Completer(Reglages.Entrees, Catalogue.Composer(lus ?? new List<AppInstallee>()), vide);
            Reglages.JeuxCherches = lus != null;
            Enregistrer();
            Taire();
            Redessiner();
        }

        public void Accueillir(string titre, string non, string oui)
        {
            UIElement Point(FrameworkElement dessin, int couleur, string nom, string detail)
            {
                dessin.HorizontalAlignment = HorizontalAlignment.Center;
                dessin.VerticalAlignment = VerticalAlignment.Center;
                var carre = new Border { Width = 60, Height = 58, CornerRadius = new CornerRadius(18), Background = Palette(couleur)[1], Child = dessin, VerticalAlignment = VerticalAlignment.Top, HorizontalAlignment = HorizontalAlignment.Left };
                return Colonnes("80 *", carre, Colonne(2, Texte(nom, 20, Demi), Paragraphe(detail, 16.5)));
            }
            var renard = new Image { Source = Filou.Image("content"), Width = 58, Height = 58 };
            System.Windows.Media.RenderOptions.SetBitmapScalingMode(renard, System.Windows.Media.BitmapScalingMode.HighQuality);
            var installee = Installation.Ici;
            var allumage = CaseACocher("L’ouvrir dès l’allumage du PC", "Windows reste derrière", !Installation.Faite || Allumage.Demande);
            allumage.Visibility = installee ? Visibility.Collapsed : Visibility.Visible;
            var corps = Colonne(16,
                Point(Icones.Creer("manette", 32, Encre, 1.9), 1, "Tes jeux et tes outils, en grand", "Un clic pour ouvrir. Un clic droit pour changer un bouton."),
                Point(Icones.Creer("plume", 32, Encre, 1.9), 3, "Peu de choses derrière", "La page Alléger montre ce qui tourne et ce que ça coûte. C’est toi qui choisis quoi arrêter."),
                Point(renard, 2, Filou.SonNom + " est là pour t’aider", "Le petit renard, en bas à droite. Pose-lui tes questions, il montre où cliquer."),
                Point(Icones.Creer("confiance", 32, Encre, 1.9), 0, "Rien de caché", "Pas de compte, pas de pub. Chaque réglage changé se remet comme avant."),
                allumage);
            void Fini() { Reglages.Accueilli = true; Enregistrer(); FermerQuestion(); Conseiller(); }
            if (installee) Proposer(titre, corps, 820, BoutonTexte("C’est parti", true, Fini));
            else Proposer(titre, corps, 820, BoutonTexte(non, false, Fini), BoutonTexte(oui, true, () => { Fini(); Installer(allumage.IsChecked == true); }));
        }

        /// <summary>Range Tanière sur le PC, puis passe la main à la version installée.</summary>
        private void Installer(bool aLAllumage)
        {
            if (Ordinateur.Exemple || !Tenter("Installation", Installation.Installer)) return;
            if (aLAllumage) Tenter("Ouverture à l’allumage", () => Allumage.Actif = true);
            Reglages.Accueilli = true;
            Enregistrer();
            if (Installation.Ici) { Annoncer("Tanière est installée"); DessinerPage(); return; }
            if (Tenter("Ouverture de Tanière", () => Logiciels.Demarrer(Installation.Exe, "--suite"))) Application.Current.Shutdown();
        }
    }
}
