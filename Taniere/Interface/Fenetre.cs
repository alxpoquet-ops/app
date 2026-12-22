using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>La fenêtre plein écran : barre du haut, page, puis les questions par-dessus.</summary>
    internal sealed partial class Fenetre : Window
    {
        private const double LargeurMin = 1366, HauteurMin = 768;
        private static readonly FontWeight Normal = FontWeights.Normal, Demi = FontWeights.SemiBold, Gras = FontWeights.ExtraBold;

        private readonly string fichier;
        private readonly Grid racine = new Grid { Background = Fond };
        private readonly Grid page = new Grid(), haut = new Grid(), questions = new Grid();
        private readonly TextBlock annonce = Texte("", 18, FontWeights.SemiBold);
        private readonly Border cadreAnnonce;
        private readonly DispatcherTimer horloge = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        private readonly DispatcherTimer finAnnonce = new DispatcherTimer { Interval = TimeSpan.FromSeconds(6) };

        public Reglages Reglages { get; private set; }
        public string PageActuelle { get; private set; } = "Accueil";
        private List<LogicielOuvert> ouverts = new List<LogicielOuvert>();
        private long total = 1, utilise;
        private string empreinte = "", pageAccueil;

        public Fenetre(string fichier, Reglages reglages)
        {
            this.fichier = fichier;
            Reglages = reglages;
            Title = "Tanière";
            FontFamily = Police;
            Background = Fond;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            UseLayoutRounding = true;
            TextOptions.SetTextFormattingMode(this, TextFormattingMode.Ideal);

            cadreAnnonce = new Border
            {
                Background = Blanc, CornerRadius = new CornerRadius(12), Padding = new Thickness(24, 14, 24, 14), Child = annonce, IsHitTestVisible = false,
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, 120), Visibility = Visibility.Collapsed
            };
            annonce.Foreground = Fond;
            racine.Children.Add(page);
            racine.Children.Add(haut);
            racine.Children.Add(cadreAnnonce);
            racine.Children.Add(questions);
            Content = racine;

            SizeChanged += (_, __) => Agrandir();
            // Tanière ne travaille que lorsqu'on la regarde.
            Activated += (_, __) => { Actualiser(); horloge.Start(); };
            Deactivated += (_, __) => horloge.Stop();
            horloge.Tick += (_, __) => Actualiser();
            finAnnonce.Tick += (_, __) => { finAnnonce.Stop(); cadreAnnonce.Visibility = Visibility.Collapsed; };
            KeyDown += (_, e) =>
            {
                if (e.Key != Key.Escape) return;
                if (questions.Children.Count > 0) FermerQuestion(); else Aller("Accueil");
            };
            AppliquerTaille();
        }

        private void Agrandir()
        {
            var e = Math.Min(ActualWidth / LargeurMin, ActualHeight / HauteurMin);
            if (e > 0) racine.LayoutTransform = new ScaleTransform(e, e);
        }

        private void AppliquerTaille() => Echelle = new[] { .92, 1, 1.12 }[Reglages.TailleTexte];

        public void Enregistrer()
        {
            if (Ordinateur.Exemple) return;
            try { Reglages.Ecrire(fichier); }
            catch (Exception e) when (e is System.IO.IOException || e is UnauthorizedAccessException)
            {
                Journal.Noter("Réglages non enregistrés", e);
                Annoncer("Le changement n’a pas pu être enregistré");
            }
        }

        /// <summary>Relit la mémoire et les logiciels ouverts, et ne redessine que si quelque chose a changé.</summary>
        public void Actualiser()
        {
            // Ne rien redessiner entre l'appui et le relâchement : le clic serait perdu.
            if (Mouse.LeftButton == MouseButtonState.Pressed && IsActive && empreinte.Length > 0) return;
            try
            {
                Ordinateur.Mesurer(out total, out utilise);
                var lus = Ordinateur.Ouverts();
                // Sur la page Ouvert, l'ordre ne bouge pas : une ligne ne doit pas changer sous la souris.
                if (PageActuelle == "Ouvert" && empreinte.Length > 0)
                {
                    var ordre = ouverts.Select(o => o.Processus).ToList();
                    lus = lus.OrderBy(o => ordre.Contains(o.Processus) ? ordre.IndexOf(o.Processus) : int.MaxValue).ToList();
                }
                ouverts = lus;
            }
            catch (Exception e) when (e is InvalidOperationException || e is System.ComponentModel.Win32Exception)
            {
                Journal.Noter("Lecture de l’état du PC", e);
                return;
            }
            var detail = PageActuelle == "Ouvert" ? string.Join("|", ouverts.Select(o => o.Processus + o.Fenetres.Count + Memoire.Texte(Memoire.EnGo(o.Octets)))) : string.Join("|", ouverts.Select(o => o.Processus));
            var nouvelle = PageActuelle + detail + Memoire.Texte(Memoire.EnGo(utilise)) + DateTime.Now.ToString("HHmm");
            if (nouvelle == empreinte) return;
            empreinte = nouvelle;
            DessinerHaut();
            // L'accueil ne dépend que des logiciels ouverts, pas du chiffre de la mémoire.
            if (PageActuelle == "Accueil" && pageAccueil == detail && page.Children.Count > 0) return;
            pageAccueil = PageActuelle == "Accueil" ? detail : null;
            // Redessiner sous les doigts ferait perdre la place au clavier et le défilement.
            if (PageActuelle == "Ouvert" || PageActuelle == "Accueil") DessinerPage();
        }

        public void Aller(string nom)
        {
            PageActuelle = nom;
            empreinte = "";
            pageAccueil = null;
            if (nom == "Réglages" || nom == "Alléger") DessinerPage();
            Actualiser();
        }

        private void DessinerPage()
        {
            var auClavier = Keyboard.FocusedElement as FrameworkElement;
            var repere = auClavier == null ? null : System.Windows.Automation.AutomationProperties.GetName(auClavier);
            page.Children.Clear();
            page.Children.Add(PageActuelle == "Ouvert" ? PageOuvert() : PageActuelle == "Alléger" ? PageAlleger() : PageActuelle == "Réglages" ? PageReglages() : PageAccueil());
            if (string.IsNullOrEmpty(repere) || questions.Children.Count > 0) return;
            page.UpdateLayout();
            Retrouver(page, repere)?.Focus();
        }

        private static Button Retrouver(DependencyObject o, string nom)
        {
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
            {
                var e = VisualTreeHelper.GetChild(o, i);
                if (e is Button b && System.Windows.Automation.AutomationProperties.GetName(b) == nom) return b;
                var r = Retrouver(e, nom);
                if (r != null) return r;
            }
            return null;
        }

        private void DessinerHaut()
        {
            Button Onglet(string t, string cible)
            {
                var choisi = PageActuelle == cible;
                var b = Bouton(Texte(t, 18, Demi, choisi ? Fond : Blanc), choisi ? Blanc : Rien, 10, () => Aller(cible), t);
                b.Height = 48;
                b.Padding = new Thickness(20, 0, 20, 0);
                return b;
            }
            var jauge = Jauge((double)utilise / total, 8, new SolidColorBrush(Color.FromArgb(72, 255, 255, 255)), Presque ? Alerte : Blanc);
            jauge.Width = 120;
            var memoire = Bouton(Rangee(12, jauge, Texte(TexteMemoire(), 17, Demi)), Rien, 10, () => Aller("Ouvert"), "Mémoire utilisée : " + TexteMemoire());
            memoire.Height = 48;
            memoire.Padding = new Thickness(14, 0, 14, 0);
            var n = ouverts.Count;
            haut.Children.Clear();
            haut.Children.Add(Place(Colonnes("a * a",
                Rangee(4, Onglet("Accueil", "Accueil"), Onglet(n == 0 ? "Ouvert" : "Ouvert (" + n + ")", "Ouvert"), Onglet("Alléger", "Alléger"), Onglet("Réglages", "Réglages")),
                new Border(), Rangee(16, memoire, Texte(DateTime.Now.ToString("HH:mm"), 19, Demi))), 36, 24, 56));
            haut.VerticalAlignment = VerticalAlignment.Top;
        }

        private string TexteMemoire() => Memoire.Texte(Memoire.EnGo(utilise)) + " / " + Memoire.Installee(total) + " Go";
        private bool Presque => utilise > total * .88;

        public void Annoncer(string t)
        {
            annonce.Text = t;
            cadreAnnonce.Visibility = Visibility.Visible;
            finAnnonce.Stop();
            finAnnonce.Start();
        }

        // ---- Questions par-dessus la page

        private void Demander(string titre, UIElement corps, double largeur, params Button[] boutons)
        {
            var bas = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
            foreach (var b in boutons) bas.Children.Add(Place(b, 12));
            var t = Texte(titre, 34, Gras);
            t.TextWrapping = TextWrapping.Wrap;
            var g = new DockPanel();
            DockPanel.SetDock(t, Dock.Top);
            bas.Margin = new Thickness(0, 28, 0, 0);
            DockPanel.SetDock(bas, Dock.Bottom);
            g.Children.Add(t);
            g.Children.Add(bas);
            if (corps is FrameworkElement f) f.Margin = new Thickness(0, 18, 0, 0);
            g.Children.Add(corps);
            questions.Children.Clear();
            questions.Background = Voile;
            page.IsEnabled = haut.IsEnabled = false;
            questions.Children.Add(new Border
            {
                Width = largeur, MaxHeight = 660, Background = Fond, BorderBrush = Gris, BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(18),
                Padding = new Thickness(36), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Child = g
            });
            Dispatcher.BeginInvoke(new Action(() => boutons.LastOrDefault()?.Focus()), DispatcherPriority.Input);
        }

        private void FermerQuestion()
        {
            questions.Children.Clear();
            questions.Background = null;
            page.IsEnabled = haut.IsEnabled = true;
        }

        private void Confirmer(string titre, string detail, string oui, Action faire) =>
            Demander(titre, Paragraphe(detail, 19), 640,
                BoutonTexte("Annuler", false, FermerQuestion),
                BoutonTexte(oui, true, () => { FermerQuestion(); faire(); }));

        private void Signaler(string titre, string detail) =>
            Demander(titre, Paragraphe(detail, 19), 640, BoutonTexte("D’accord", true, FermerQuestion));

        // ---- Lancer et passer d'un logiciel à l'autre

        public void Ouvrir(Entree e)
        {
            Actualiser();
            var deja = Memoire.Trouver(e, ouverts);
            if (deja != null) { Ordinateur.Afficher(deja); return; }
            var conseil = e.MemoireConseillee > 0 ? e.MemoireConseillee : 1.5;
            var libre = Memoire.EnGo(total - utilise);
            if (e.EstJeu && Reglages.VerifierAvantJeu && libre < conseil && ouverts.Count > 0) FaireDeLaPlace(e, libre);
            else Lancer(e);
        }

        private void Lancer(Entree e)
        {
            try
            {
                Logiciels.Lancer(e);
                Annoncer("Ouverture de " + e.Nom);
            }
            catch (Exception x) when (x is System.ComponentModel.Win32Exception || x is System.IO.IOException || x is InvalidOperationException)
            {
                Journal.Noter("Lancement de " + e.Nom + " (" + e.Cible + ")", x);
                Signaler(e.Nom + " ne s’ouvre pas", "Le logiciel a peut-être été déplacé ou désinstallé. Retire son bouton avec un clic droit, puis ajoute-le de nouveau.");
            }
        }

        /// <summary>Propose de fermer des logiciels. Rien n'est coché d'avance : c'est la personne qui choisit.</summary>
        private void FaireDeLaPlace(Entree puis, double libre)
        {
            var choix = new List<KeyValuePair<CheckBox, LogicielOuvert>>();
            var liste = new StackPanel();
            foreach (var o in ouverts)
            {
                var c = new CheckBox
                {
                    Content = Colonnes("* a", Texte(o.Nom, 20, Demi), Texte(Memoire.Texte(Memoire.EnGo(o.Octets)) + " Go", 18, Normal, Doux)),
                    Height = 52, VerticalContentAlignment = VerticalAlignment.Center, HorizontalContentAlignment = HorizontalAlignment.Stretch, Foreground = Blanc,
                    Cursor = Cursors.Hand, FocusVisualStyle = null, Template = GabaritCase()
                };
                choix.Add(new KeyValuePair<CheckBox, LogicielOuvert>(c, o));
                liste.Children.Add(c);
            }
            var corps = new DockPanel();
            var intro = Paragraphe(puis == null ? "Coche ce que tu veux fermer. Enregistre d’abord ton travail en cours."
                : "Il reste " + Memoire.Texte(libre) + " Go de mémoire. " + puis.Nom + " risque de ramer. Tu peux fermer un ou deux logiciels avant de jouer.", 19);
            DockPanel.SetDock(intro, Dock.Top);
            corps.Children.Add(intro);
            corps.Children.Add(new ScrollViewer { Content = Place(liste, 0, 12), VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false });
            async void Fermer()
            {
                var a = choix.Where(k => k.Key.IsChecked == true).Select(k => k.Value).ToList();
                FermerQuestion();
                foreach (var o in a) Ordinateur.Fermer(o);
                if (a.Count > 0) Annoncer("Fermeture en cours");
                for (var i = 0; i < 20 && !a.All(Ordinateur.EstFerme); i++) await Task.Delay(250);
                var restent = a.Where(o => !Ordinateur.EstFerme(o)).ToList();
                Actualiser();
                if (restent.Count > 0)
                {
                    Annoncer(restent[0].Nom + " attend ta réponse");
                    Ordinateur.Afficher(restent[0]);
                }
                else if (puis != null) Lancer(puis);
            }
            var boutons = new List<Button> { BoutonTexte("Annuler", false, FermerQuestion) };
            if (puis != null) boutons.Add(BoutonTexte("Jouer quand même", false, () => { FermerQuestion(); Lancer(puis); }));
            boutons.Add(BoutonTexte(puis == null ? "Fermer la sélection" : "Fermer et jouer", true, Fermer));
            Demander(puis == null ? "Faire de la place" : "La mémoire est presque pleine", corps, 760, boutons.ToArray());
        }

        // ---- Ajouter et retirer des boutons

        public async void Ajouter(bool jeu)
        {
            var titre = jeu ? "Ajouter un jeu" : "Ajouter un outil";
            var cherche = new TextBox { FontSize = 20 * Echelle, Height = 56, Padding = new Thickness(16, 0, 16, 0), VerticalContentAlignment = VerticalAlignment.Center, Background = Panneau, Foreground = Blanc, CaretBrush = Blanc, BorderBrush = Gris, FontFamily = Police };
            System.Windows.Automation.AutomationProperties.SetName(cherche, "Chercher un logiciel");
            var liste = new StackPanel();
            liste.Children.Add(Paragraphe("Je regarde ce qui est installé…", 18));
            var corps = new DockPanel { Height = 400 };
            var aide = Texte("Tape le début du nom :", 17, Normal, Doux);
            DockPanel.SetDock(aide, Dock.Top);
            DockPanel.SetDock(cherche, Dock.Top);
            corps.Children.Add(aide);
            corps.Children.Add(Place(cherche, 0, 8, 0, 12));
            corps.Children.Add(new ScrollViewer { Content = liste, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false });

            void Choisir(AppInstallee a)
            {
                FermerQuestion();
                if (Reglages.Entrees.Any(x => x.Cible == a.Cible && x.EstJeu == jeu)) { Annoncer(a.Nom + " est déjà là"); return; }
                Reglages.Entrees.Add(Catalogue.Depuis(a, jeu, Reglages.Entrees.Count(x => x.EstJeu)));
                Enregistrer();
                Redessiner();
            }
            void Parcourir()
            {
                var d = new Microsoft.Win32.OpenFileDialog { Title = titre, Filter = "Programmes et raccourcis|*.exe;*.lnk;*.url", DereferenceLinks = false };
                if (d.ShowDialog(this) == true) Choisir(new AppInstallee { Nom = System.IO.Path.GetFileNameWithoutExtension(d.FileName), Cible = "fichier:" + d.FileName });
            }
            Demander(titre, corps, 760, BoutonTexte("Choisir un fichier", false, Parcourir), BoutonTexte("Annuler", false, FermerQuestion));
            _ = Dispatcher.BeginInvoke(new Action(() => cherche.Focus()), DispatcherPriority.ContextIdle);

            List<AppInstallee> apps;
            try { apps = await Logiciels.Installes(); }
            catch (Exception e)
            {
                Journal.Noter("Liste des logiciels", e);
                liste.Children.Clear();
                liste.Children.Add(Paragraphe("Windows n’a pas donné la liste. Utilise « Choisir un fichier ».", 18));
                return;
            }
            void Montrer()
            {
                var m = Catalogue.Simplifier(cherche.Text);
                var trouves = apps.Where(a => Catalogue.Simplifier(a.Nom).Contains(m)).ToList();
                liste.Children.Clear();
                if (trouves.Count == 0) liste.Children.Add(Paragraphe("Rien à ce nom. Tu peux aussi choisir un fichier.", 18));
                foreach (var a in trouves.Take(40))
                {
                    var image = new Image { Width = 32, Height = 32 };
                    Remplir(image, a.Cible, 32);
                    var b = Bouton(Colonnes("52 *", image, Texte(a.Nom, 19, Demi)), Panneau, 10, () => Choisir(a), a.Nom);
                    b.Height = 54;
                    b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                    b.Padding = new Thickness(10, 0, 14, 0);
                    liste.Children.Add(Place(b, 4, 4, 10, 4));
                }
                if (trouves.Count > 40) liste.Children.Add(Place(Paragraphe("Il y en a " + (trouves.Count - 40) + " autres : tape quelques lettres.", 17), 4, 10));
            }
            cherche.TextChanged += (_, __) => Montrer();
            Montrer();
        }

        private static async void Remplir(Image i, string cible, int taille) => i.Source = await Logiciels.Image(cible, taille);

        private void Redessiner()
        {
            empreinte = "";
            DessinerPage();
            Actualiser();
        }

        /// <summary>Clic droit : retirer le bouton. Le logiciel reste installé.</summary>
        private void ProposerRetrait(Button b, Entree e) => b.MouseRightButtonUp += (_, __) =>
            Confirmer("Retirer " + e.Nom + " ?", "Le bouton disparaît de Tanière. Le logiciel reste installé et tu peux le remettre quand tu veux.", "Retirer", () =>
            {
                Reglages.Entrees.Remove(e);
                Enregistrer();
                Redessiner();
            });
    }
}
