using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Tout ce qui est installé, comme dans le menu Démarrer, mais en grandes tuiles.</summary>
    internal sealed partial class Fenetre
    {
        private const string Toutes = "Tout", SesJeux = "Jeux", SesOutils = "Outils";
        private const int ApplisParRangee = 6;

        private List<AppInstallee> applis;
        private bool lectureApplis;
        private double hauteurApplis;
        private string segmentApplis = Toutes, filtreApplis = "";

        /// <summary>L'accueil est là : la liste de la dernière fois se lit derrière. La page Applis et la recherche s'ouvriront d'un coup.</summary>
        public async void Devancer()
        {
            await Task.Delay(1000);
            if (applis != null) return;
            var lues = await Task.Run(() => Logiciels.DejaLues());
            applis = applis ?? lues;
        }

        private async void LireApplis()
        {
            if (lectureApplis) return;
            lectureApplis = true;
            var avant = applis;
            try { applis = await LireInstallees() ?? applis ?? new List<AppInstallee>(); }
            finally { lectureApplis = false; }
            // Seulement si la liste a changé : redessiner relit la liste, qui redessinerait sans fin.
            if (PageActuelle == "Applis" && (avant == null || !avant.Select(a => a.Cible).SequenceEqual(applis.Select(a => a.Cible)))) DessinerPage();
        }

        public void MontrerApplis(string segment)
        {
            segmentApplis = segment;
            hauteurApplis = 0;
            DessinerPage();
        }

        private UIElement PageApplis()
        {
            // Celle de la dernière fois s'affiche tout de suite, puis elle est relue : une appli tout juste installée apparaît sans rien demander.
            applis = applis ?? Logiciels.DejaLues();
            LireApplis();
            var cadre = Champ("Chercher dans mes applis", out var champ);
            champ.Text = filtreApplis;
            var installer = BoutonTexte("Installer", true, ProposerInstallation, 58);
            AutomationProperties.SetName(installer, "Installer une appli");
            var enlever = BoutonTexte("Désinstaller", false, () => Vers("ms-settings:appsfeatures"), 58);
            AutomationProperties.SetName(enlever, "Désinstaller une appli");
            var tete = Place(Colonnes("a 28 * 20 a 14 a", Segments(segmentApplis, MontrerApplis, Toutes, SesJeux, SesOutils), new Border(), cadre, new Border(), installer, new Border(), enlever), 4, 0, 12, 14);

            var zone = new Border();
            void Montrer()
            {
                if (applis == null) { zone.Child = Place(Paragraphe("Je regarde ce qui est installé…", 20), 4, 8); return; }
                var dedans = applis.Where(a => segmentApplis == Toutes || EstUnJeu(a) == (segmentApplis == SesJeux));
                var l = (filtreApplis.Trim().Length == 0 ? (IEnumerable<AppInstallee>)dedans.OrderBy(a => a.Nom, StringComparer.CurrentCultureIgnoreCase) : Recherche.Classer(dedans, a => a.Nom, filtreApplis.Trim())).ToList();
                if (l.Count == 0)
                {
                    zone.Child = Place(Paragraphe(filtreApplis.Trim().Length > 0 ? "Rien à ce nom. Le bouton « Installer » montre où le trouver." : segmentApplis == SesJeux ? "Aucun jeu trouvé sur ce PC. Le bouton « Installer » t’aide à en ajouter." : "Windows n’a rien donné. Reviens dans un instant.", 20), 4, 8);
                    return;
                }
                var rangees = new List<Func<FrameworkElement>>();
                for (var i = 0; i < l.Count; i += ApplisParRangee)
                {
                    var morceau = l.Skip(i).Take(ApplisParRangee).ToList();
                    rangees.Add(() => Egales(14, Enumerable.Range(0, ApplisParRangee).Select(n => n < morceau.Count ? Carreau(morceau[n]) : (FrameworkElement)new Border()).ToArray()));
                }
                // Une dernière rangée vide : la bulle de l'assistant ne cache alors aucune appli.
                if (Reglages.Assistant) rangees.Add(() => new Border { Height = 74 });
                zone.Child = Virtuelle(rangees, hauteurApplis, x => hauteurApplis = x);
            }
            champ.TextChanged += (_, __) => { filtreApplis = champ.Text; hauteurApplis = 0; Montrer(); };
            champ.PreviewKeyDown += (_, e) =>
            {
                if (e.Key != Key.Enter && e.Key != Key.Down) return;
                var premiere = PremierBouton(zone);
                if (premiere == null) return;
                e.Handled = true;
                if (e.Key == Key.Down) premiere.Focus();
                else premiere.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent, premiere));
            };
            Montrer();
            var g = new DockPanel { Margin = new Thickness(56, 104, 44, 0) };
            DockPanel.SetDock(tete, Dock.Top);
            g.Children.Add(tete);
            g.Children.Add(zone);
            return g;
        }

        private bool EstUnJeu(AppInstallee a) => a.EstJeu || Catalogue.EstJeuConnu(a.Nom) || Reglages.Entrees.Any(e => e.EstJeu && e.Cible == a.Cible);

        private static Button PremierBouton(DependencyObject o)
        {
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
            {
                var e = VisualTreeHelper.GetChild(o, i);
                var b = e as Button ?? PremierBouton(e);
                if (b != null) return b;
            }
            return null;
        }

        private FrameworkElement Carreau(AppInstallee a)
        {
            var b = new TuileAppli(a, EntreeDe(a)) { ToolTip = a.Nom };
            AutomationProperties.SetName(b, a.Nom);
            // Sur un petit écran, une petite icône suffit : quatre fois moins à garder en mémoire.
            var pixels = ActualHeight > 1000 ? 96 : 48;
            Remplir(pixels + a.Cible + a.Programme, () => Logiciels.Icone(a.Cible, a.Programme, pixels), b.Montrer);
            b.Click += (_, __) => OuvrirAppli(a);
            b.MouseRightButtonUp += (_, x) => { x.Handled = true; ActionsAppli(a); };
            return Place(b, 0, 6, 0, 8);
        }

        /// <summary>Le bouton de l'accueil s'il existe, sinon de quoi l'ouvrir pareil.</summary>
        private Entree EntreeDe(AppInstallee a) => Reglages.Entrees.FirstOrDefault(e => e.Cible == a.Cible) ?? Catalogue.Depuis(a, EstUnJeu(a), 0);

        private void OuvrirAppli(AppInstallee a) => Ouvrir(EntreeDe(a));

        private void ActionsAppli(AppInstallee a)
        {
            var liste = new StackPanel();
            void Action(string icone, string nom, string detail, Action faire) => liste.Children.Add(Resultat(Icones.Creer(icone, 28, Encre), nom, detail, () => { FermerQuestion(); faire(); }));
            Action("jouer", "Ouvrir", "", () => OuvrirAppli(a));
            if (Reglages.Entrees.All(e => e.Cible != a.Cible))
            {
                Action("manette", "Mettre sur l’accueil, avec les jeux", "", () => MettreSurLAccueil(a, true));
                Action("grille", "Mettre sur l’accueil, avec les outils", "", () => MettreSurLAccueil(a, false));
            }
            else Action("crayon", "Modifier son bouton de l’accueil", "", () => Modifier(EntreeDe(a)));
            if (a.Programme.Length > 0) Action("dossier", "Voir où elle est rangée", "", () => OuvrirDevant("Dossier de " + a.Nom, () => Logiciels.Demarrer("explorer.exe", "/select,\"" + a.Programme + "\"")));
            Action("bouclier", "Ouvrir en administrateur", "Windows demande confirmation", () => OuvrirDevant("Ouverture en administrateur de " + a.Nom, () => Logiciels.EnAdministrateur(a)));
            Action("corbeille", "Désinstaller", "Dans la liste de Windows", () => Vers("ms-settings:appsfeatures"));
            Demander(a.Nom, Place(liste, 0, 0, 0, 0), 720, BoutonTexte("Fermer", false, FermerQuestion));
        }

        private void MettreSurLAccueil(AppInstallee a, bool jeu)
        {
            var e = Catalogue.Depuis(a, jeu, Reglages.Entrees.Count(x => x.EstJeu == jeu));
            Reglages.Entrees.Add(e);
            if (jeu) choisi = e;
            Enregistrer();
            Annoncer(a.Nom + " est sur l’accueil");
        }

        /// <summary>Les sites officiels, puis le Microsoft Store : jamais un site de téléchargement inconnu.</summary>
        private void ProposerInstallation()
        {
            var liste = new StackPanel();
            liste.Children.Add(Resultat(Icones.Creer("grille", 28, Encre), "Microsoft Store", "Le magasin de Windows", () => { FermerQuestion(); Vers("ms-windows-store://home"); }));
            foreach (var c in Catalogue.AInstaller("", applis ?? new List<AppInstallee>(), null).OrderBy(c => c.Jeu ? 1 : 0))
                liste.Children.Add(Resultat(Icones.Creer(c.Icone, 28, Encre), c.Nom, c.Jeu ? "Jeux, site officiel" : "Site officiel", () => { FermerQuestion(); OuvrirDevant("Site de " + c.Nom, () => Logiciels.Site(c.Site, false)); }));
            var corps = new DockPanel { Height = 440 };
            var intro = Paragraphe("Choisis : le site officiel s’ouvre. Télécharge, puis ouvre le fichier depuis Fichiers, Téléchargements.", 18);
            DockPanel.SetDock(intro, Dock.Top);
            corps.Children.Add(intro);
            corps.Children.Add(Defilante(Place(liste, 0, 10)));
            Demander("Installer une appli", corps, 820, BoutonTexte("Fermer", false, FermerQuestion));
        }
    }
}
