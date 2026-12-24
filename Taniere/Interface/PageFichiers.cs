using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>
    /// Les fichiers, en grand : ceux du PC, des clés USB et des dossiers du NAS. Tout ce que fait l'Explorateur y est,
    /// mais rien ne tourne quand la page est fermée, et seules les vignettes visibles sont lues.
    /// </summary>
    internal sealed partial class Fenetre
    {
        private const double EcartCarreau = 12, LargeurLieux = 260, MargeFichiers = 44;

        private Endroit endroit;
        private string ici;
        private List<Element> elements = new List<Element>();
        private List<Endroit> disques = new List<Endroit>();
        private string souci;
        /// <summary>« lu » : le dossier affiché a déjà répondu. « lecture » : il fait attendre.</summary>
        private bool lu, lecture, enChoix, motDePasse;
        private Tri tri;
        private readonly HashSet<string> choix = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private int demande;
        private double hauteurFichiers, hauteurLieux;
        private bool lieuNeuf;
        /// <summary>Le fichier à remettre sous les doigts après un retour en arrière.</summary>
        private string repereFichier;
        /// <summary>Le contenu du dossier et la barre du bas, refaits sans toucher au reste de la page.</summary>
        private Border zoneFichiers, barreFichiers;

        private string cherche = "";
        private CancellationTokenSource arretRecherche;
        private bool enRecherche;

        private static readonly Endroit CePcEntier = new Endroit { Nom = "Ce PC", Icone = "ecran", Chemin = Endroit.CePc };
        private static readonly Endroit LesRecents = new Endroit { Nom = "Récents", Icone = "horloge", Chemin = Endroit.Recents };
        private static readonly Endroit LaCorbeille = new Endroit { Nom = "Corbeille", Icone = "corbeille", Chemin = Endroit.LaCorbeille };

        private bool Special => Endroit.EstSpecial(ici);
        private bool ToutEnHaut => endroit == null || Special || Fichiers.Contient(ici, endroit.Chemin);

        // ---- Aller et venir

        /// <summary>Relit le dossier affiché : un fichier a pu arriver pendant qu'on regardait ailleurs.</summary>
        private void Relire()
        {
            if (endroit == null)
            {
                endroit = Dossiers.Habituels(Reglages).First();
                ici = endroit.Chemin;
                tri = endroit.ParDate ? Tri.Date : Tri.Nom;
            }
            LireDisques();
            if (cherche.Length == 0) _ = Lire(!lu);
        }

        private async void LireDisques()
        {
            var lus = await Dossiers.Disques();
            string Resume(IEnumerable<Endroit> l) => string.Join("|", l.Select(e => e.Nom + e.Chemin + (ici == Endroit.CePc ? (e.Libre >> 24).ToString() : "")));
            if (Resume(lus) == Resume(disques)) return;
            disques = lus;
            if (PageActuelle == "Fichiers") DessinerPage();
        }

        public void Entrer(Endroit e)
        {
            endroit = e;
            lieuNeuf = true;
            tri = e.ParDate ? Tri.Date : Tri.Nom;
            Naviguer(e.Chemin);
        }

        /// <summary>Ouvre n'importe quel dossier, en le rattachant à l'endroit de la colonne de gauche qui le contient.</summary>
        private void AllerDans(string chemin, string repere = null)
        {
            var e = Fichiers.LePlusProche(Dossiers.Habituels(Reglages).Concat(disques), chemin);
            if (e == null)
            {
                var racine = Path.GetPathRoot(chemin);
                e = new Endroit { Nom = Path.GetFileName(racine.TrimEnd('\\')), Icone = "grenier", Chemin = racine };
                if (e.Nom.Length == 0) e.Nom = racine;
            }
            endroit = e;
            tri = e.ParDate ? Tri.Date : Tri.Nom;
            repereFichier = repere;
            if (PageActuelle != "Fichiers") { ici = chemin; Aller("Fichiers"); }
            Naviguer(chemin);
        }

        private void Naviguer(string chemin)
        {
            ici = chemin;
            enChoix = false;
            choix.Clear();
            elements = new List<Element>();
            souci = null;
            lu = false;
            hauteurFichiers = 0;
            cherche = "";
            arretRecherche?.Cancel();
            enRecherche = false;
            _ = Lire(true);
        }

        private async Task Lire(bool neuf)
        {
            var n = ++demande;
            if (ici == Endroit.CePc)
            {
                lu = true;
                lecture = false;
                if (neuf && PageActuelle == "Fichiers") DessinerPage();
                return;
            }
            var tache = Dossiers.Lire(ici, tri, Reglages.FichiersCaches);
            // Un dossier de ce PC répond tout de suite : inutile de faire clignoter un message d'attente.
            if (neuf && await Task.WhenAny(tache, Task.Delay(150)) != tache)
            {
                if (n != demande) return;
                lecture = true;
                if (PageActuelle == "Fichiers") DessinerPage();
            }
            var avant = Empreinte();
            try
            {
                var lus = await tache;
                if (n != demande) return;
                elements = lus;
                souci = null;
                lu = true;
                choix.IntersectWith(lus.Select(e => e.Chemin));
            }
            catch (Exception e) when (e is TimeoutException || Dossiers.Refuse(e))
            {
                if (n != demande) return;
                elements = new List<Element>();
                Expliquer(e);
            }
            var attendait = lecture;
            lecture = false;
            if (PageActuelle == "Fichiers" && (neuf || attendait || Empreinte() != avant)) DessinerPage();
        }

        private string Empreinte() => souci + "|" + string.Join("|", elements.Select(e => e.Nom + e.Octets + e.Date.Ticks));

        private void Expliquer(Exception e)
        {
            const int MotDePasseFaux = 1326, AccesRefuse = 5, SessionRefusee = 1385, CompteInconnu = 1331, DejaAutreCompte = 1219, SansInvite = 1272;
            var numero = e.HResult & 0xFFFF;
            motDePasse = Fichiers.EstReseau(ici) && (e is UnauthorizedAccessException || new[] { MotDePasseFaux, AccesRefuse, SessionRefusee, CompteInconnu, DejaAutreCompte, SansInvite }.Contains(numero));
            souci = motDePasse ? "« " + endroit.Nom + " » demande un mot de passe."
                : !Special && Dossiers.EstReseau(ici) ? "« " + endroit.Nom + " » ne répond pas. L’appareil est peut-être éteint, ou tu n’es pas à la maison."
                : e is UnauthorizedAccessException ? "Windows garde ce dossier pour lui."
                : "Ce dossier n’est plus là. La clé ou le disque a peut-être été débranché.";
            Journal.Noter("Dossier illisible : " + ici, e);
        }

        private async void Connecter()
        {
            var code = await Dossiers.Connecter(Poignee, ici);
            const int Annule = 1223;
            if (code == 0) Naviguer(ici);
            else if (code != Annule) { Journal.Noter("Connexion à " + ici + " refusée : " + code); Annoncer("La connexion n’a pas marché"); }
        }

        /// <summary>Un pas en arrière : le choix, la recherche, puis le dossier du dessus. Rend faux tout en haut.</summary>
        private bool Remonter()
        {
            if (enChoix) { FinirChoix(); return true; }
            if (cherche.Length > 0) { Naviguer(ici); return true; }
            if (endroit == null) return false;
            if (!ToutEnHaut)
            {
                repereFichier = Path.GetFileName(ici.TrimEnd('\\'));
                Naviguer(Path.GetDirectoryName(ici.TrimEnd('\\')) ?? endroit.Chemin);
                return true;
            }
            if (!endroit.Principal) return false;
            Entrer(CePcEntier);
            return true;
        }

        // ---- Chercher dans le dossier et tout ce qu'il contient

        private async void Fouiller(string texte)
        {
            arretRecherche?.Cancel();
            texte = texte.Trim();
            if (texte.Length < 2)
            {
                if (cherche.Length == 0) return;
                cherche = "";
                enRecherche = false;
                elements = new List<Element>();
                lu = false;
                await Lire(false);
                MontrerElements();
                return;
            }
            var arret = arretRecherche = new CancellationTokenSource();
            var n = ++demande;
            cherche = texte;
            enRecherche = true;
            souci = null;
            enChoix = false;
            choix.Clear();
            hauteurFichiers = 0;
            void Recevoir(List<Element> l)
            {
                if (n != demande || arret.IsCancellationRequested) return;
                elements = Fichiers.Ranger(l, tri);
                MontrerElements();
            }
            elements = elements.Where(e => Recherche.DansLeNom(e.Nom, texte)).ToList();
            MontrerElements();
            List<Element> tous;
            // Les récents et la corbeille sont des listes : il n'y a rien dedans à parcourir.
            if (ici == Endroit.Recents || ici == Endroit.LaCorbeille) tous = (await Dossiers.Lire(ici, tri)).Where(e => Recherche.DansLeNom(e.Nom, texte)).ToList();
            else tous = await Dossiers.Chercher(ici == Endroit.CePc ? Dossiers.Habituels(Reglages).Where(e => !e.Ajoute).Concat(disques.OrderBy(d => d.Principal ? 1 : 0)).Select(e => e.Chemin) : new[] { ici },
                texte, Reglages.FichiersCaches, arret.Token, l => Dispatcher.BeginInvoke(new Action(() => Recevoir(l))));
            if (n != demande || arret.IsCancellationRequested) return;
            enRecherche = false;
            Recevoir(tous);
        }

        /// <summary>Cherche des fichiers sur tout le PC, depuis la loupe de n'importe quelle page.</summary>
        private void ChercherDesFichiers(string texte)
        {
            endroit = CePcEntier;
            ici = Endroit.CePc;
            lu = true;
            cherche = texte;
            Aller("Fichiers");
            Fouiller(texte);
        }

        // ---- Dessiner

        private UIElement PageFichiers()
        {
            if (endroit == null) Relire();
            var lieux = new StackPanel();
            Button choisi = null;
            void Lieu(Endroit e)
            {
                var actif = endroit != null && (e.Chemin == endroit.Chemin || e == CePcEntier && endroit.Principal);
                var encre = actif ? Blanc : Encre;
                var b = Bouton(Colonnes("40 *", Aligne(Icones.Creer(e.Icone, 25, encre)), Texte(e.Nom, 17.5, Demi, encre)), actif ? Bleu : Rien, 17, () => Entrer(e), e.Nom);
                b.Height = 50;
                b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                b.Padding = new Thickness(15, 0, 3, 0);
                if (actif) choisi = b;
                if (e.Ajoute) b.MouseRightButtonUp += (_, x) => { x.Handled = true; ModifierEndroit(e); };
                if (e.Amovible) b.MouseRightButtonUp += (_, x) => { x.Handled = true; RetirerCle(e); };
                if (e == LaCorbeille) RecevoirPourJeter(b);
                else if (!Endroit.EstSpecial(e.Chemin)) RecevoirDans(b, e.Chemin, e.Nom);
                lieux.Children.Add(Place(b, 4, 2, 6, 2));
            }
            Lieu(CePcEntier);
            Lieu(LesRecents);
            foreach (var e in Dossiers.Habituels(Reglages).Concat(disques.Where(d => !d.Principal))) Lieu(e);
            Lieu(LaCorbeille);
            var plus = Bouton(Colonnes("40 *", Aligne(Icones.Creer("plus", 23, Doux)), Texte("Ajouter un endroit", 16.5, Demi, Doux)), Rien, 17, () => ModifierEndroit(null), "Ajouter un endroit");
            plus.Height = 50;
            plus.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            plus.Padding = new Thickness(15, 0, 3, 0);
            lieux.Children.Add(Place(plus, 4, 2, 6, 6));

            var droite = new DockPanel();
            var tete = EnTeteFichiers();
            DockPanel.SetDock(tete, Dock.Top);
            droite.Children.Add(tete);
            DockPanel.SetDock(barreFichiers = new Border { Child = Barre() }, Dock.Bottom);
            droite.Children.Add(barreFichiers);
            droite.Children.Add(zoneFichiers = new Border { Child = Contenu(), Background = Rien });
            if (!Special && souci == null) RecevoirDans(zoneFichiers, ici, ToutEnHaut ? endroit.Nom : Path.GetFileName(ici.TrimEnd('\\')));
            DefilerAuBord(zoneFichiers);
            var colonne = new Plaque { Child = Place(Defilante(lieux, hauteurLieux, x => hauteurLieux = x), 4, 8, 2, 8), VerticalAlignment = VerticalAlignment.Top };
            DefilerAuBord(colonne);
            // Le dernier endroit dépasse souvent du bas : une fois choisi, il se montre en entier.
            if (lieuNeuf) colonne.Loaded += (_, __) => choisi?.BringIntoView();
            lieuNeuf = false;
            return Place(Colonnes(LargeurLieux + " 20 *", colonne, new Border(), droite), MargeFichiers, 98, 32, 16);
        }

        private static FrameworkElement Aligne(FrameworkElement e) { e.HorizontalAlignment = HorizontalAlignment.Left; return e; }

        private void MontrerElements()
        {
            if (PageActuelle == "Fichiers" && zoneFichiers != null) zoneFichiers.Child = Contenu();
        }

        private FrameworkElement Contenu()
        {
            if (souci != null) return Probleme();
            if (cherche.Length == 0 && ici == Endroit.CePc) return CePcEnGrand();
            if (elements.Count > 0) return Reglages.FichiersEnListe || ici == Endroit.LaCorbeille ? Liste() : Grille();
            return Place(Paragraphe(cherche.Length > 0 ? enRecherche ? "Je cherche « " + cherche + " »…" : "Rien ne s’appelle « " + cherche + " » ici."
                : !lu ? lecture ? "Je regarde…" : "" : ici == Endroit.LaCorbeille ? "La corbeille est vide." : ici == Endroit.Recents ? "Rien d’ouvert récemment." : "Ce dossier est vide.", 20), 8, 24);
        }

        private FrameworkElement EnTeteFichiers()
        {
            if (endroit == null) return new Border();
            var titre = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            // Le chemin parcouru : chaque nom ramène dans son dossier.
            if (!ToutEnHaut || endroit.Principal)
            {
                var miettes = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(-8, 0, 0, -2) };
                void Miette(string nom, string vers, Action clic)
                {
                    var b = Bouton(Texte(nom + "  ›", 15, Demi, Doux), Rien, 9, clic, "Aller dans " + nom);
                    b.Height = 25;
                    b.Padding = new Thickness(8, 0, 6, 0);
                    b.Focusable = false;
                    if (vers != null) RecevoirDans(b, vers, nom);
                    miettes.Children.Add(b);
                }
                if (endroit.Principal) Miette("Ce PC", null, () => Entrer(CePcEntier));
                foreach (var m in ToutEnHaut ? new List<KeyValuePair<string, string>>() : Fichiers.Miettes(endroit.Nom, endroit.Chemin, ici))
                    Miette(m.Key, m.Value, () => { repereFichier = null; Naviguer(m.Value); });
                titre.Children.Add(new ScrollViewer { Content = miettes, HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, Focusable = false });
            }
            titre.Children.Add(Texte(ToutEnHaut ? endroit.Nom : Path.GetFileName(ici.TrimEnd('\\')), 31, Gras));

            Button Rond(string icone, string nom, Action clic)
            {
                var b = Bouton(Icones.Creer(icone, 27, Encre, 2.3), Panneau, 18, clic, nom);
                b.Width = 58;
                b.Height = 56;
                b.ToolTip = nom;
                return b;
            }
            var retour = UneFois(Rond("retour", "Revenir au dossier d’avant", () => Remonter()));
            retour.Margin = new Thickness(0, 0, 18, 0);
            retour.Visibility = ToutEnHaut && !endroit.Principal && cherche.Length == 0 ? Visibility.Collapsed : Visibility.Visible;

            var droite = new StackPanel { Orientation = Orientation.Horizontal };
            void Ajouter(FrameworkElement e) => droite.Children.Add(Place(e, 10));
            var cadre = Champ(ici == Endroit.CePc ? "Chercher partout" : "Chercher ici", out var champ, 54);
            cadre.Width = 224;
            champ.Text = cherche;
            AutomationProperties.SetName(champ, "Chercher un fichier");
            var pause = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(350) };
            pause.Tick += (_, __) => { pause.Stop(); if (AdresseTapee(champ.Text) == null) Fouiller(champ.Text); };
            champ.TextChanged += (_, __) => { pause.Stop(); pause.Start(); };
            champ.Unloaded += (_, __) => pause.Stop();
            champ.PreviewKeyDown += (_, e) =>
            {
                if (e.Key == Key.Down && PremierBouton(zoneFichiers) is Button b) { e.Handled = true; b.Focus(); }
                if (e.Key != Key.Enter) return;
                e.Handled = true;
                pause.Stop();
                var a = AdresseTapee(champ.Text);
                if (a == null) Fouiller(champ.Text); else AllerDans(a);
            };
            Ajouter(cadre);
            if (endroit.Amovible) Ajouter(BoutonTexte("Retirer la clé", false, () => RetirerCle(endroit), 56));
            if (ici == Endroit.LaCorbeille && elements.Count > 0) Ajouter(BoutonTexte("Vider", false, ViderLaCorbeille, 56));
            if (ici != Endroit.CePc && elements.Count > 0) Ajouter(BoutonTexte(enChoix ? "Tout choisir" : "Choisir", false, enChoix ? (Action)ToutChoisir : () => { enChoix = true; DessinerPage(); }, 56));
            if (!Special) Ajouter(Rond("points", "Autres actions", AutresActions));
            return new Border { Height = 66, Child = Colonnes("a * a", retour, titre, droite), Margin = new Thickness(6, 0, 16, 12) };
        }

        /// <summary>« C:\Jeux », « \\grenier\photos » ou « %appdata% », tapé comme dans l'Explorateur.</summary>
        private static string AdresseTapee(string t)
        {
            t = t.Trim();
            return t.StartsWith("\\\\") || t.StartsWith("%") || (t.Length > 1 && t[1] == ':') ? Fichiers.Adresse(t) : null;
        }

        private FrameworkElement Probleme()
        {
            var boutons = Rangee(12, BoutonTexte("Réessayer", !motDePasse, () => Naviguer(ici)));
            if (motDePasse) boutons.Children.Insert(0, Place(BoutonTexte("Se connecter", true, Connecter), 0, 0, 12));
            boutons.Children.Add(Place(BoutonTexte("Ouvrir dans Windows", false, () => DansWindows(ici)), 12));
            var t = Paragraphe(souci, 22, Encre);
            t.MaxWidth = 700;
            t.HorizontalAlignment = HorizontalAlignment.Left;
            return Place(Colonne(22, t, boutons), 8, 24);
        }

        /// <summary>Tous les disques avec leur place, comme « Ce PC » dans l'Explorateur.</summary>
        private FrameworkElement CePcEnGrand()
        {
            var c = new StackPanel();
            void Deux(List<FrameworkElement> l)
            {
                for (var i = 0; i < l.Count; i += 2) c.Children.Add(Place(Egales(16, l[i], i + 1 < l.Count ? l[i + 1] : new Border()), 4, 0, 12, 14));
            }
            Deux(disques.Select(CarteDisque).ToList());
            c.Children.Add(Place(Texte("Aller vite à", 20, Gras), 8, 10, 0, 12));
            Deux(new List<FrameworkElement>
            {
                LienIllustre("telecharger", 0, "Téléchargements récents", "Ce qui vient d’internet", () => Entrer(Dossiers.Habituels(Reglages).First(e => e.Nom == "Téléchargements"))),
                LienIllustre("horloge", 2, "Fichiers récents", "Ce que tu as ouvert en dernier", () => Entrer(LesRecents)),
                LienIllustre("corbeille", 5, "La corbeille", "Retrouver ce qui a été jeté", () => Entrer(LaCorbeille)),
                LienIllustre("grenier", 3, "Un dossier de la maison", "Un NAS ou un autre PC", () => ModifierEndroit(null))
            });
            return Defilante(c);
        }

        private FrameworkElement CarteDisque(Endroit d)
        {
            var plein = d.Total > 0 ? 1 - (double)d.Libre / d.Total : 0;
            var i = Icones.Creer(d.Icone, 34, Encre, 1.8);
            i.HorizontalAlignment = HorizontalAlignment.Center;
            var carre = new Border { Width = 66, Height = 66, CornerRadius = new CornerRadius(20), Background = Palette(d.Amovible ? 2 : 0)[1], Child = i, HorizontalAlignment = HorizontalAlignment.Left };
            var textes = Colonne(8, Texte(d.Nom, 19.5, Demi), Jauge(plein, 10, Leger, plein > .9 ? Alerte : Bleu),
                Texte(d.Total > 0 ? "Il reste " + Memoire.Taille(d.Libre) + " sur " + Memoire.Taille(d.Total) : "", 15.5, Normal, plein > .9 ? Alerte : Doux));
            textes.VerticalAlignment = VerticalAlignment.Center;
            var b = Bouton(Colonnes("84 *", carre, textes), Panneau, 24, () => Entrer(d), d.Nom);
            b.Height = 124;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(18, 0, 20, 0);
            if (d.Amovible) b.MouseRightButtonUp += (_, x) => { x.Handled = true; RetirerCle(d); };
            RecevoirDans(b, d.Chemin, d.Nom);
            return UneFois(b);
        }

        private double LargeurListe
        {
            get
            {
                // La fenêtre est agrandie d'un bloc : on compte en largeur d'avant l'agrandissement.
                var echelle = racine.LayoutTransform is ScaleTransform s ? s.ScaleX : 1;
                return Math.Max(LargeurMin, ActualWidth / echelle) - MargeFichiers - LargeurLieux - 20 - 32 - 24;
            }
        }

        private FrameworkElement Grille()
        {
            var n = Math.Max(2, (int)((LargeurListe + EcartCarreau) / (TuileFichier.Largeur + EcartCarreau)));
            var rangees = new List<Func<FrameworkElement>>();
            for (var i = 0; i < elements.Count; i += n)
            {
                var debut = i;
                rangees.Add(() =>
                {
                    var r = new StackPanel { Orientation = Orientation.Horizontal, Height = TuileFichier.Hauteur + EcartCarreau };
                    foreach (var e in elements.Skip(debut).Take(n)) r.Children.Add(Place(Carreau(e, false), 6, 4, 6, 8));
                    return r;
                });
            }
            return ListeAuBonEndroit(rangees, TuileFichier.Hauteur + EcartCarreau, n);
        }

        private FrameworkElement Liste() =>
            ListeAuBonEndroit(elements.Select(e => (Func<FrameworkElement>)(() => Place(Carreau(e, true), 6, 3, 16, 3))).ToList(), TuileFichier.HauteurLigne + 6, 1);

        private FrameworkElement ListeAuBonEndroit(List<Func<FrameworkElement>> rangees, double hauteur, int parRangee)
        {
            var nom = repereFichier;
            repereFichier = null;
            if (nom != null) hauteurFichiers = Math.Max(0, elements.FindIndex(e => e.Nom == nom) / parRangee - 1) * hauteur;
            var liste = Virtuelle(rangees, hauteurFichiers, x => hauteurFichiers = x);
            if (nom != null) liste.Loaded += (_, __) => { if ((bool)GetValue(AuxTouches)) Retrouver(liste, nom)?.Focus(); };
            return liste;
        }

        private Button Carreau(Element f, bool ligne)
        {
            var b = new TuileFichier(f, ligne) { ToolTip = f.Ou.Length > 0 ? f.Nom + "\n" + f.Ou : f.Nom };
            var choisi = choix.Contains(f.Chemin);
            if (enChoix) b.Marquer(true, choisi);
            AutomationProperties.SetName(b, f.Nom);
            AutomationProperties.SetItemStatus(b, choisi ? "choisi" : "");
            b.Click += (_, __) => CliquerElement(b);
            b.MouseRightButtonUp += (_, x) => { x.Handled = true; ActionsSur(b); };
            if (ici != Endroit.LaCorbeille)
            {
                Attraper(b);
                if (f.EstDossier) RecevoirDans(b, f.Chemin, f.Nom); else Vignette(b, ligne ? 96 : 256);
            }
            return UneFois(b);
        }

        private static int apercus;

        private static async void Vignette(TuileFichier b, int taille)
        {
            var visible = new TaskCompletionSource<bool>();
            b.Loaded += (_, __) => visible.TrySetResult(true);
            await visible.Task;
            var s = await Logiciels.Miniature(b.Fichier.Chemin, taille, b.Fichier.Genre, () => b.IsLoaded);
            if (s == null || !b.IsLoaded) return;
            b.Montrer(s, b.Fichier.Genre == Genre.Photo || b.Fichier.Genre == Genre.Video);
            // Ceux qui sont sortis de l'écran attendraient longtemps qu'on les lâche : un dossier de 3000 photos prendrait 500 Mo.
            if (++apercus % 64 == 0) _ = b.Dispatcher.InvokeAsync(RendreLaMemoire, DispatcherPriority.ContextIdle);
        }
    }
}
