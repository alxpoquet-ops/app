using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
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
        private static readonly string[] Pages = { "Accueil", "Applis", "Ouvert", "Fichiers", "Alléger", "Réglages" };
        private static readonly FontWeight Normal = FontWeights.Normal, Demi = FontWeights.SemiBold, Gras = FontWeights.ExtraBold;

        private readonly string fichier;
        private readonly Grid racine = new Grid();
        private readonly Grid page = new Grid(), haut = new Grid(), questions = new Grid();
        private readonly TextBlock annonce = Texte("", 18, FontWeights.SemiBold);
        private readonly Border cadreAnnonce, placeAnnuler = new Border();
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
        private DateTime frappe;
        /// <summary>Ce que fait Échap dans la question affichée, si ce n'est pas seulement la fermer.</summary>
        private Action renoncer;

        public Fenetre(string fichier, Reglages reglages)
        {
            this.fichier = fichier;
            Reglages = reglages;
            Partie = new Partie(reglages, Enregistrer, Annoncer);
            Partie.Quittee += e => ApresLeJeu(e, false);
            Partie.Finie += e => ApresLeJeu(e, true);
            Partie.PasOuvert += JeuPasOuvert;
            manette = new Manette(Toucher);
            Title = "Tanière";
            FontFamily = Police;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            UseLayoutRounding = true;
            FocusVisualStyle = null;
            TextOptions.SetTextFormattingMode(this, TextFormattingMode.Ideal);
            UnCoupALaFois(this);

            cadreAnnonce = new Border
            {
                CornerRadius = new CornerRadius(26), Padding = new Thickness(28, 14, 28, 15), Child = Colonnes("* a", annonce, placeAnnuler), IsHitTestVisible = false,
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 98, 0, 0), Visibility = Visibility.Collapsed
            };
            var dessous = new Grid();
            dessous.Children.Add(page);
            dessous.Children.Add(haut);
            racine.Children.Add(reperes = new AdornerDecorator { Child = dessous });
            racine.Children.Add(compagnon);
            racine.Children.Add(questions);
            racine.Children.Add(cadreAnnonce);
            Content = racine;
            Colorer();
            AccepterLesLachers();

            SourceInitialized += (_, __) => HwndSource.FromHwnd(Poignee).AddHook(Entendre);
            SizeChanged += (_, __) => Agrandir();
            // Tanière ne travaille que lorsqu'on la regarde.
            Activated += (_, __) => { repos.Stop(); Actualiser(); horloge.Start(); manette.Chercher(); if (PageActuelle == "Fichiers") Relire(); MontrerAssistant(); };
            Deactivated += (_, __) => { horloge.Stop(); manette.Reposer(); repos.Start(); filou.Endormir(); };
            repos.Tick += (_, __) => { repos.Stop(); RendreLaMemoire(); };
            horloge.Tick += (_, __) => { Actualiser(); manette.Chercher(); };
            finAnnonce.Tick += (_, __) => Taire();
            finConseil.Tick += (_, __) => FermerConseil();
            PreviewMouseMove += (_, e) => { if (filou.IsVisible) filou.Regarder(e.GetPosition(filou)); };
            PreviewMouseDown += (_, e) =>
            {
                SetValue(AuxTouches, false);
                if (e.ChangedButton == MouseButton.XButton1) { e.Handled = true; Retour(); } // le bouton « précédent » de la souris
            };
            PreviewKeyDown += (_, e) =>
            {
                frappe = DateTime.Now;
                if (e.Key == Key.Tab || e.Key == Key.Enter || e.Key == Key.Space || (e.Key >= Key.Left && e.Key <= Key.Down)) SetValue(AuxTouches, true);
                if (photo != null && (e.Key == Key.Left || e.Key == Key.Right)) { TournerPage(e.Key == Key.Left ? -1 : 1); e.Handled = true; }
                else if (Raccourci(e.Key == Key.System ? e.SystemKey : e.Key, Keyboard.Modifiers)) e.Handled = true;
            };
            KeyDown += (_, e) => { if (e.Key == Key.Escape) Retour(); };
            // Taper une lettre suffit pour chercher, comme dans le menu Démarrer.
            PreviewTextInput += (_, e) =>
            {
                if (questions.Children.Count > 0 || photo != null || Keyboard.FocusedElement is TextBox || e.Text.Length != 1 || !char.IsLetterOrDigit(e.Text[0])) return;
                e.Handled = true;
                if (panneau != null) discussion.Ecrire(e.Text);
                else if ((PageActuelle == "Fichiers" || PageActuelle == "Applis") && PremierChamp(page) is TextBox champ)
                {
                    champ.Focus();
                    champ.AppendText(e.Text);
                    champ.CaretIndex = champ.Text.Length;
                }
                else Rechercher(e.Text);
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

        /// <summary>Ce qui reste en place quand une page est redessinée : le fond, les bulles d'aide et le petit message.</summary>
        private void Colorer()
        {
            Background = racine.Background = Fond;
            cadreAnnonce.Background = Principal;
            annonce.Foreground = SurPrincipal;
            Habiller(Resources);
            PoserFilou();
            if (etiquette != null) racine.Children.Remove(etiquette);
            etiquette = null; // refaite avec les bonnes couleurs quand on prendra un fichier
        }

        /// <summary>Passe aux couleurs du jour ou de la nuit, tout de suite.</summary>
        public void Repeindre()
        {
            Peindre(Reglages.Nuit);
            Colorer();
            Redessiner();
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
            Entourer(null);
            if (nom == "Fichiers") Relire();
            if (nom != "Ouvert" && nom != "Accueil") DessinerPage();
            Actualiser();
            Conseiller();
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
            page.Children.Add(PageActuelle == "Applis" ? PageApplis() : PageActuelle == "Ouvert" ? PageOuvert() : PageActuelle == "Fichiers" ? PageFichiers() : PageActuelle == "Alléger" ? PageAlleger() : PageActuelle == "Réglages" ? PageReglages() : PageAccueil());
            // Une question, ou une phrase en train d'être écrite à Filou, garde le clavier.
            if (questions.Children.Count > 0 || compagnon.IsKeyboardFocusWithin) return;
            page.UpdateLayout();
            // Sans rien de choisi au clavier, la fenêtre garde la main pour entendre les touches.
            if (string.IsNullOrEmpty(repere) || !(Retrouver(page, repere)?.Focus() ?? false)) Focus();
            else if (Keyboard.FocusedElement is TextBox t) t.CaretIndex = t.Text.Length; // on était en train d'écrire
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
                var b = Bouton(Texte(t, 18, Demi, ici ? SurPrincipal : Encre), ici ? Principal : Rien, 24, () => Aller(cible), t, plat: true);
                b.Height = 48;
                b.Padding = new Thickness(17, 0, 17, 0);
                return b;
            }
            Button Petit(string icone, string nom, Action clic, Brush couleur = null)
            {
                var b = Bouton(Icones.Creer(icone, 26, couleur ?? Encre), Rien, 24, clic, nom);
                b.Width = b.Height = 48;
                return b;
            }
            var jauge = Jauge((double)utilise / total, 10, Interface.Style.Ligne, Presque ? Alerte : Bleu);
            jauge.Width = 84;
            var memoire = Bouton(Rangee(12, jauge, Texte(TexteMemoire(), 17, Demi)), Rien, 24, () => Aller("Ouvert"), "Mémoire utilisée : " + TexteMemoire());
            memoire.Height = 48;
            memoire.Padding = new Thickness(12, 0, 12, 0);
            var droite = Rangee(4, Petit("loupe", "Chercher", () => Rechercher("")),
                Petit(Reseau.Internet ? "wifi" : "sanswifi", Reseau.Internet ? "Internet : connecté" : "Internet : coupé", () => Vers(Logiciels.PageReseau), Reseau.Internet ? null : Alerte));
            if (Batterie.Lire(out var pile, out var branche))
            {
                var b = Bouton(Rangee(9, Pile(pile, branche), Texte(pile + " %", 17, Demi)), Rien, 24, () => Vers("ms-settings:powersleep"), "Batterie : " + pile + " %" + (branche ? ", branché" : ""));
                b.Height = 48;
                b.Padding = new Thickness(8, 0, 8, 0);
                droite.Children.Add(b);
            }
            droite.Children.Add(memoire);
            var heure = Bouton(Texte(DateTime.Now.ToString("HH:mm"), 19, Demi), Rien, 24, MontrerCalendrier, "Date et calendrier");
            heure.Height = 48;
            heure.Padding = new Thickness(12, 0, 12, 0);
            heure.ToolTip = Temps.EnToutesLettres(DateTime.Now);
            droite.Children.Add(heure);
            // Deux bandeaux blancs : les onglets restent lisibles quelle que soit l'image du jeu derrière.
            haut.Children.Clear();
            haut.Children.Add(Place(Colonnes("a * a", new Plaque { Rayon = 32, Child = Place(Rangee(2, Pages.Select(Onglet).ToArray<UIElement>()), 7, 7, 7, 7) }, new Border(),
                new Plaque { Rayon = 32, Child = Place(droite, 7, 7, 7, 7) }), 40, 18, 40));
            haut.VerticalAlignment = VerticalAlignment.Top;
        }

        private string TexteMemoire() => Memoire.Texte(Memoire.EnGo(utilise)) + " / " + Memoire.Installee(total) + " Go";
        private bool Presque => utilise > total * .88;

        public void Annoncer(string t) => Annoncer(t, null);

        /// <summary>Un petit message en haut. « annuler » lui ajoute un bouton, et le laisse plus longtemps.</summary>
        private void Annoncer(string t, Action annuler)
        {
            annonce.Text = t;
            placeAnnuler.Child = null;
            if (annuler != null)
            {
                var b = Bouton(Texte("Annuler", 17, Gras, Principal), SurPrincipal, 19, annuler, "Annuler ce geste", plat: true);
                b.Height = 38;
                b.Padding = new Thickness(18, 0, 18, 0);
                b.Focusable = false;
                placeAnnuler.Child = Place(b, 22, -5, -14, -6);
            }
            cadreAnnonce.IsHitTestVisible = annuler != null;
            cadreAnnonce.Visibility = Visibility.Visible;
            finAnnonce.Interval = TimeSpan.FromSeconds(annuler == null ? 6 : 12);
            finAnnonce.Stop();
            finAnnonce.Start();
        }

        private void Taire()
        {
            finAnnonce.Stop();
            cadreAnnonce.Visibility = Visibility.Collapsed;
        }

        /// <summary>Ouvre une page des réglages de Windows, ou un de ses outils (« programme|option »).</summary>
        private void Vers(string adresse) => OuvrirDevant("Ouverture de " + adresse, () =>
        {
            Bureau.Remettre();
            var p = adresse.Split('|');
            Logiciels.Demarrer(p[0], p.Length > 1 ? p[1] : null);
        });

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

        /// <summary>Les raccourcis habituels de Windows, plus Ctrl + 1 à 6 pour les pages. Rend vrai si la touche a servi.</summary>
        private bool Raccourci(Key k, ModifierKeys m)
        {
            if (k == Key.F1 && m == ModifierKeys.None) { if (questions.Children.Count == 0 && photo == null) MontrerDiscussion(panneau == null); return true; }
            if (m == ModifierKeys.Alt && (k == Key.Left || (k == Key.Up && PageActuelle == "Fichiers"))) { Retour(); return true; }
            if (questions.Children.Count > 0 || photo != null) return false;
            if (m == ModifierKeys.Control && k >= Key.D1 && k < Key.D1 + Pages.Length) { Aller(Pages[k - Key.D1]); return true; }
            if (m == ModifierKeys.Control && (k == Key.F || k == Key.E))
            {
                if (PageActuelle != "Accueil" && PremierChamp(page) is TextBox champ) { champ.Focus(); champ.SelectAll(); } else Rechercher("");
                return true;
            }
            if (k == Key.F5 && m == ModifierKeys.None) { if (PageActuelle == "Fichiers") Naviguer(ici); else Aller(PageActuelle); return true; }
            // Dans un champ, Ctrl + C ou Suppr parlent du texte.
            return PageActuelle == "Fichiers" && !(Keyboard.FocusedElement is TextBox) && RaccourciFichiers(k, m);
        }

        private static TextBox PremierChamp(DependencyObject o)
        {
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
            {
                var e = VisualTreeHelper.GetChild(o, i);
                var t = e as TextBox ?? PremierChamp(e);
                if (t != null) return t;
            }
            return null;
        }

        /// <summary>Windows prévient toutes les fenêtres quand une clé ou un disque arrive ou s'en va.</summary>
        private IntPtr Entendre(IntPtr h, int message, IntPtr quoi, IntPtr details, ref bool traite)
        {
            const int Appareil = 0x219, Arrive = 0x8000, Parti = 0x8004, UnDisque = 2;
            if (message != Appareil || (quoi.ToInt64() != Arrive && quoi.ToInt64() != Parti) || details == IntPtr.Zero || System.Runtime.InteropServices.Marshal.ReadInt32(details, 4) != UnDisque) return IntPtr.Zero;
            if (quoi.ToInt64() == Arrive && IsActive) Annoncer("Clé ou disque branché : il est dans Fichiers");
            if (PageActuelle == "Fichiers" && IsActive) LireDisques();
            return IntPtr.Zero;
        }

        /// <summary>Échap, ou B sur la manette : ferme ce qui est devant, sinon revient en arrière.</summary>
        private void Retour()
        {
            if (photo != null) FermerPhoto();
            else if (questions.Children.Count > 0) (renoncer ?? FermerQuestion)();
            else if (panneau != null) MontrerDiscussion(false);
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
            (Keyboard.FocusedElement as FrameworkElement)?.BringIntoView();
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
            if (placeAnnuler.Child != null) Taire(); // la question a souvent son propre « Annuler »
            renoncer = null;
            questions.Children.Clear();
            questions.Background = Voile;
            page.IsEnabled = haut.IsEnabled = compagnon.IsEnabled = false;
            questions.Children.Add(new Border
            {
                Width = largeur, MaxHeight = 700, Background = Fond, BorderBrush = Bord, BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(30),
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
            page.IsEnabled = haut.IsEnabled = compagnon.IsEnabled = true;
            if (!(avantQuestion is FrameworkElement f) || !(f.IsVisible && f.Focus())) Focus();
        }

        private void Confirmer(string titre, string detail, string oui, Action faire) =>
            Demander(titre, Paragraphe(detail, 19), 660,
                BoutonTexte("Annuler", false, FermerQuestion),
                BoutonTexte(oui, true, () => { FermerQuestion(); faire(); }));

        private void Signaler(string titre, string detail) =>
            Demander(titre, Paragraphe(detail, 19), 660, BoutonTexte("D’accord", true, FermerQuestion));

        // ---- Images : gardées après la première lecture, pour qu'une page redessinée ne clignote pas

        private sealed class Gardee { public Task<ImageSource> Lecture; public long Octets, Vue; }
        private static readonly Dictionary<string, Gardee> images = new Dictionary<string, Gardee>();
        private const long PlaceDesImages = 24 << 20;
        private static long tour;

        private static async void Remplir(string cle, Func<Task<ImageSource>> lire, Action<ImageSource> montrer)
        {
            if (!images.TryGetValue(cle, out var g)) images[cle] = g = new Gardee { Lecture = lire() };
            g.Vue = ++tour;
            var s = await g.Lecture;
            if (g.Octets == 0)
            {
                g.Octets = s is BitmapSource b ? 4L * b.PixelWidth * b.PixelHeight : 64;
                // Au-delà, les images vues il y a le plus longtemps s'en vont : une bibliothèque de cent jeux ne doit rien coûter de plus.
                var place = images.Values.Sum(x => x.Octets);
                foreach (var x in images.Where(x => x.Value != g && x.Value.Octets > 0).OrderBy(x => x.Value.Vue).ToList())
                {
                    if (place <= PlaceDesImages) break;
                    place -= x.Value.Octets;
                    images.Remove(x.Key);
                }
            }
            if (s != null) montrer(s);
        }
    }
}
