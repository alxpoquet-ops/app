using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Interop;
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
        private static readonly string[] Pages = { "Accueil", "Ouvert", "Fichiers", "Alléger", "Réglages" };
        private static readonly FontWeight Normal = FontWeights.Normal, Demi = FontWeights.SemiBold, Gras = FontWeights.ExtraBold;

        private readonly string fichier;
        private readonly Grid racine = new Grid { Background = Fond };
        private readonly Grid page = new Grid(), haut = new Grid(), questions = new Grid();
        private readonly TextBlock annonce = Texte("", 18, FontWeights.SemiBold);
        private readonly Border cadreAnnonce;
        private readonly DispatcherTimer horloge = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        private readonly DispatcherTimer finAnnonce = new DispatcherTimer { Interval = TimeSpan.FromSeconds(6) };
        private readonly DispatcherTimer repos = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
        private readonly Manette manette;

        public Reglages Reglages { get; private set; }
        public Partie Partie { get; }
        public string PageActuelle { get; private set; } = "Accueil";
        private List<LogicielOuvert> ouverts = new List<LogicielOuvert>();
        private long total = 1, utilise;
        private string empreinte = "", pageAccueil;
        private IInputElement avantQuestion;
        /// <summary>Ce que fait Échap dans la question affichée, si ce n'est pas seulement la fermer.</summary>
        private Action renoncer;

        public Fenetre(string fichier, Reglages reglages)
        {
            this.fichier = fichier;
            Reglages = reglages;
            Partie = new Partie(reglages, Enregistrer, Annoncer);
            manette = new Manette(Toucher);
            Title = "Tanière";
            FontFamily = Police;
            Background = Fond;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            UseLayoutRounding = true;
            FocusVisualStyle = null;
            TextOptions.SetTextFormattingMode(this, TextFormattingMode.Ideal);
            Habiller(Resources);
            UnCoupALaFois(this);

            cadreAnnonce = new Border
            {
                Background = Blanc, CornerRadius = new CornerRadius(12), Padding = new Thickness(24, 14, 24, 14), Child = annonce, IsHitTestVisible = false,
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 82, 0, 0), Visibility = Visibility.Collapsed
            };
            annonce.Foreground = Fond;
            racine.Children.Add(page);
            racine.Children.Add(haut);
            racine.Children.Add(questions);
            racine.Children.Add(cadreAnnonce);
            Content = racine;

            SizeChanged += (_, __) => Agrandir();
            // Tanière ne travaille que lorsqu'on la regarde.
            Activated += (_, __) => { repos.Stop(); Actualiser(); horloge.Start(); manette.Chercher(); if (PageActuelle == "Fichiers") Relire(); };
            Deactivated += (_, __) => { horloge.Stop(); manette.Reposer(); repos.Start(); };
            repos.Tick += (_, __) => { repos.Stop(); RendreLaMemoire(); };
            horloge.Tick += (_, __) => { Actualiser(); manette.Chercher(); };
            finAnnonce.Tick += (_, __) => Taire();
            PreviewMouseDown += (_, __) => SetValue(AuxTouches, false);
            PreviewKeyDown += (_, e) =>
            {
                if (e.Key == Key.Tab || e.Key == Key.Enter || e.Key == Key.Space || (e.Key >= Key.Left && e.Key <= Key.Down)) SetValue(AuxTouches, true);
                if (photo != null && (e.Key == Key.Left || e.Key == Key.Right)) { TournerPage(e.Key == Key.Left ? -1 : 1); e.Handled = true; }
            };
            KeyDown += (_, e) => { if (e.Key == Key.Escape) Retour(); };
            // Taper une lettre suffit pour chercher, comme dans le menu Démarrer.
            PreviewTextInput += (_, e) =>
            {
                if (questions.Children.Count > 0 || photo != null || Keyboard.FocusedElement is TextBox || e.Text.Length != 1 || !char.IsLetterOrDigit(e.Text[0])) return;
                e.Handled = true;
                Rechercher(e.Text);
            };
            AppliquerTaille();
        }

        /// <summary>Rend tout de suite la mémoire des photos et des pages déjà vues, au lieu d'attendre : quelques millièmes de seconde.</summary>
        private static void RendreLaMemoire()
        {
            GC.Collect();
            GC.WaitForPendingFinalizers(); // les images ne sont vraiment lâchées qu'ici
            GC.Collect();
        }

        private void Agrandir()
        {
            var e = Math.Min(ActualWidth / LargeurMin, ActualHeight / HauteurMin);
            if (e > 0) racine.LayoutTransform = new ScaleTransform(e, e);
        }

        private void AppliquerTaille() => Echelle = new[] { .92, 1, 1.12 }[Reglages.TailleTexte];

        private IntPtr Poignee => new WindowInteropHelper(this).Handle;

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
                var lus = Ordinateur.Ouverts(Reglages.Entrees);
                // Sur la page Ouvert, l'ordre ne bouge pas : une ligne ne doit pas changer sous la souris.
                if (PageActuelle == "Ouvert" && empreinte.Length > 0)
                {
                    var ordre = ouverts.Select(o => o.Processus + o.Cible).ToList();
                    lus = lus.OrderBy(o => ordre.Contains(o.Processus + o.Cible) ? ordre.IndexOf(o.Processus + o.Cible) : int.MaxValue).ToList();
                }
                ouverts = lus;
            }
            catch (Exception e) when (e is InvalidOperationException || e is System.ComponentModel.Win32Exception)
            {
                Journal.Noter("Lecture de l’état du PC", e);
                return;
            }
            _ = Reseau.Relire();
            Batterie.Lire(out var pile, out var branche);
            var detail = string.Join("|", ouverts.Select(o => o.Processus + o.Cible + (PageActuelle == "Ouvert" ? o.Fenetres.Count + Memoire.Texte(Memoire.EnGo(o.Octets)) : ""))) + Partie.NomsDeCote;
            var nouvelle = PageActuelle + detail + Memoire.Texte(Memoire.EnGo(utilise)) + DateTime.Now.ToString("HHmm") + pile + branche + Reseau.Internet;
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
            if (nom != PageActuelle && finAnnonce.IsEnabled) Taire(); // le petit message parlait de la page d'avant
            PageActuelle = nom;
            empreinte = "";
            pageAccueil = null;
            if (nom == "Fichiers") Relire();
            if (nom != "Ouvert" && nom != "Accueil") DessinerPage();
            Actualiser();
        }

        private bool enDessin, aRefaire;

        private void DessinerPage()
        {
            // Une lecture très rapide peut finir pendant le dessin : la page est alors refaite après, jamais deux pages l'une sur l'autre.
            if (enDessin) { aRefaire = true; return; }
            enDessin = true;
            try
            {
                do { aRefaire = false; Dessiner(); } while (aRefaire);
            }
            finally { enDessin = false; }
        }

        private void Dessiner()
        {
            var repere = Keyboard.FocusedElement is FrameworkElement f ? AutomationProperties.GetName(f) : null;
            page.Children.Clear();
            page.Children.Add(PageActuelle == "Ouvert" ? PageOuvert() : PageActuelle == "Fichiers" ? PageFichiers() : PageActuelle == "Alléger" ? PageAlleger() : PageActuelle == "Réglages" ? PageReglages() : PageAccueil());
            if (questions.Children.Count > 0) return;
            page.UpdateLayout();
            // Sans rien de choisi au clavier, la fenêtre garde la main pour entendre les touches.
            if (string.IsNullOrEmpty(repere) || !(Retrouver(page, repere)?.Focus() ?? false)) Focus();
        }

        public static ButtonBase Retrouver(DependencyObject o, string nom)
        {
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
            {
                var e = VisualTreeHelper.GetChild(o, i);
                if (e is ButtonBase b && AutomationProperties.GetName(b) == nom) return b;
                var r = Retrouver(e, nom);
                if (r != null) return r;
            }
            return null;
        }

        private void Redessiner()
        {
            empreinte = "";
            DessinerPage();
            Actualiser();
        }

        // ---- Barre du haut

        private void DessinerHaut()
        {
            Button Onglet(string cible)
            {
                var ici = PageActuelle == cible;
                var t = cible == "Ouvert" && ouverts.Count > 0 ? "Ouvert (" + ouverts.Count + ")" : cible;
                var b = Bouton(Texte(t, 18, Demi, ici ? Fond : Blanc), ici ? Blanc : Rien, 10, () => Aller(cible), t);
                b.Height = 48;
                b.Padding = new Thickness(18, 0, 18, 0);
                return b;
            }
            Button Petit(string icone, string nom, Action clic, Brush couleur = null)
            {
                var b = Bouton(Icones.Creer(icone, 25, couleur ?? Blanc), Rien, 10, clic, nom);
                b.Width = b.Height = 48;
                return b;
            }
            var jauge = Jauge((double)utilise / total, 8, new SolidColorBrush(Color.FromArgb(72, 255, 255, 255)), Presque ? Alerte : Blanc);
            jauge.Width = 96;
            var memoire = Bouton(Rangee(12, jauge, Texte(TexteMemoire(), 17, Demi)), Rien, 10, () => Aller("Ouvert"), "Mémoire utilisée : " + TexteMemoire());
            memoire.Height = 48;
            memoire.Padding = new Thickness(12, 0, 12, 0);
            var droite = Rangee(4, Petit("loupe", "Chercher", () => Rechercher("")),
                Petit(Reseau.Internet ? "wifi" : "sanswifi", Reseau.Internet ? "Internet : connecté" : "Internet : coupé", () => Vers(Logiciels.PageReseau), Reseau.Internet ? null : Alerte));
            if (Batterie.Lire(out var pile, out var branche))
            {
                var b = Rangee(9, Pile(pile, branche), Texte(pile + " %", 17, Demi));
                AutomationProperties.SetName(b, "Batterie : " + pile + " %" + (branche ? ", branché" : ""));
                droite.Children.Add(Place(b, 10, 0, 6));
            }
            droite.Children.Add(memoire);
            droite.Children.Add(Place(Texte(DateTime.Now.ToString("HH:mm"), 19, Demi), 8));
            haut.Children.Clear();
            haut.Children.Add(Place(Colonnes("a * a", Rangee(2, Pages.Select(Onglet).ToArray<UIElement>()), new Border(), droite), 38, 24, 56));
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

        private void Taire()
        {
            finAnnonce.Stop();
            cadreAnnonce.Visibility = Visibility.Collapsed;
        }

        /// <summary>Ouvre une page des réglages de Windows.</summary>
        private void Vers(string adresse) => Tenter("Ouverture de " + adresse, () => { Bureau.Remettre(); Logiciels.Demarrer(adresse, null); });

        /// <summary>Fait quelque chose que Windows peut refuser, et le dit simplement si c'est le cas.</summary>
        private bool Tenter(string quoi, Action faire)
        {
            try { faire(); return true; }
            catch (Exception e) when (Registre.EstRefus(e) || e is System.ComponentModel.Win32Exception || e is System.Runtime.InteropServices.COMException || e is System.Management.ManagementException)
            {
                Journal.Noter(quoi, e);
                Annoncer("Windows a refusé");
                return false;
            }
        }

        // ---- Clavier et manette

        /// <summary>Échap, ou B sur la manette : ferme ce qui est devant, sinon revient en arrière.</summary>
        private void Retour()
        {
            if (photo != null) FermerPhoto();
            else if (questions.Children.Count > 0) (renoncer ?? FermerQuestion)();
            else if (PageActuelle == "Fichiers" && Remonter()) { }
            else if (PageActuelle != "Accueil") Aller("Accueil");
        }

        private void Toucher(Manette.Touche t)
        {
            bool Est(Manette.Touche x) => (t & x) != 0;
            SetValue(AuxTouches, true);
            var libre = questions.Children.Count == 0 && photo == null;
            if (Est(Manette.Touche.B)) Retour();
            else if (photo != null && (Est(Manette.Touche.Gauche) || Est(Manette.Touche.Droite))) TournerPage(Est(Manette.Touche.Gauche) ? -1 : 1);
            else if (libre && (Est(Manette.Touche.PageG) || Est(Manette.Touche.PageD))) Aller(Pages[(Array.IndexOf(Pages, PageActuelle) + (Est(Manette.Touche.PageG) ? Pages.Length - 1 : 1)) % Pages.Length]);
            else if (libre && Est(Manette.Touche.Y)) Rechercher("");
            else if (libre && Est(Manette.Touche.X) && PageActuelle == "Accueil" && choisi != null) Modifier(choisi);
            else if (Est(Manette.Touche.A))
            {
                if (Keyboard.FocusedElement is CheckBox c) c.IsChecked = c.IsChecked != true;
                else if (Keyboard.FocusedElement is Button b) b.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent, b));
                else MoveFocus(new TraversalRequest(FocusNavigationDirection.First));
            }
            else if (Est(Manette.Touche.Haut)) Deplacer(FocusNavigationDirection.Up);
            else if (Est(Manette.Touche.Bas)) Deplacer(FocusNavigationDirection.Down);
            else if (Est(Manette.Touche.Gauche)) Deplacer(FocusNavigationDirection.Left);
            else if (Est(Manette.Touche.Droite)) Deplacer(FocusNavigationDirection.Right);
        }

        private void Deplacer(FocusNavigationDirection sens)
        {
            if (Keyboard.FocusedElement is UIElement e && e != this) e.MoveFocus(new TraversalRequest(sens));
            else (questions.Children.Count > 0 ? questions : page).MoveFocus(new TraversalRequest(FocusNavigationDirection.First));
        }

        // ---- Questions par-dessus la page

        private void Demander(string titre, UIElement corps, double largeur, params Button[] boutons) => Demander(titre, corps, largeur, null, null, boutons);

        private void Demander(string titre, UIElement corps, double largeur, Button aGauche, UIElement premier, Button[] boutons)
        {
            var droite = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
            foreach (var b in boutons) droite.Children.Add(Place(b, 12));
            var bas = Colonnes("a *", aGauche ?? (UIElement)new Border(), droite);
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
            if (questions.Children.Count == 0) avantQuestion = Keyboard.FocusedElement;
            renoncer = null;
            questions.Children.Clear();
            questions.Background = Voile;
            page.IsEnabled = haut.IsEnabled = false;
            questions.Children.Add(new Border
            {
                Width = largeur, MaxHeight = 690, Background = Fond, BorderBrush = Gris, BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(18),
                Padding = new Thickness(36, 32, 36, 32), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Child = g
            });
            // Tout de suite, pour que la lettre tapée juste après arrive au bon endroit.
            questions.UpdateLayout();
            if (!((premier ?? boutons.LastOrDefault())?.Focus() ?? false)) Dispatcher.BeginInvoke(new Action(() => (premier ?? boutons.LastOrDefault())?.Focus()), DispatcherPriority.Input);
        }

        /// <summary>Une question que personne n'a demandée : la touche ou le clic déjà partis vers autre chose ne doivent pas y répondre.</summary>
        private async void Proposer(string titre, UIElement corps, double largeur, params Button[] boutons)
        {
            Demander(titre, corps, largeur, null, this, boutons);
            questions.IsHitTestVisible = false;
            await Task.Delay(500);
            questions.IsHitTestVisible = true;
        }

        private void FermerQuestion()
        {
            questions.Children.Clear();
            questions.Background = null;
            page.IsEnabled = haut.IsEnabled = true;
            if (!(avantQuestion is FrameworkElement f) || !(f.IsVisible && f.Focus())) Focus();
        }

        private void Confirmer(string titre, string detail, string oui, Action faire) =>
            Demander(titre, Paragraphe(detail, 19), 660,
                BoutonTexte("Annuler", false, FermerQuestion),
                BoutonTexte(oui, true, () => { FermerQuestion(); faire(); }));

        private void Signaler(string titre, string detail) =>
            Demander(titre, Paragraphe(detail, 19), 660, BoutonTexte("D’accord", true, FermerQuestion));

        // ---- Images : gardées après la première lecture, pour qu'une page redessinée ne clignote pas

        private static readonly Dictionary<string, Task<ImageSource>> images = new Dictionary<string, Task<ImageSource>>();

        private static async void Remplir(string cle, Func<Task<ImageSource>> lire, Action<ImageSource> montrer)
        {
            if (!images.TryGetValue(cle, out var lecture))
            {
                if (images.Count > 80) images.Clear();
                images[cle] = lecture = lire();
            }
            var s = await lecture;
            if (s != null) montrer(s);
        }

        private static void RemplirIcone(Image i, string cible, string programme, int taille) =>
            Remplir(taille + cible + programme, () => Logiciels.Icone(cible, programme, taille), s => i.Source = s);
    }
}
