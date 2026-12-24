using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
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
    /// Les fichiers, en grand : ceux du PC, des clés USB et des dossiers du NAS. Rien ne tourne quand la page est fermée,
    /// et seules les vignettes visibles sont lues.
    /// </summary>
    internal sealed partial class Fenetre
    {
        private const double LargeurCarreau = 172, HauteurImage = 112, EcartCarreau = 12, LargeurLieux = 264;
        private static double HauteurCarreau => HauteurImage + 21 + Math.Round(61 * Math.Max(1, Echelle));

        private Endroit endroit;
        private string ici;
        private List<Element> elements = new List<Element>();
        private List<Endroit> disques = new List<Endroit>();
        private string souci;
        /// <summary>« lu » : le dossier affiché a déjà répondu. « lecture » : il fait attendre.</summary>
        private bool lu, lecture, parDate, enChoix, motDePasse;
        private readonly HashSet<string> choix = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private int demande;
        private double hauteurFichiers, hauteurLieux;
        /// <summary>Le fichier à remettre sous les doigts après un retour en arrière.</summary>
        private string repereFichier;

        private static string IconeDe(Genre g) =>
            g == Genre.Dossier ? "dossier" : g == Genre.Photo ? "photo" : g == Genre.Video ? "video" : g == Genre.Musique ? "note" :
            g == Genre.Document ? "papier" : g == Genre.Archive ? "archive" : g == Genre.Programme ? "grille" : "papier";

        // ---- Lire un dossier

        /// <summary>Relit le dossier affiché : un fichier a pu arriver pendant qu'on regardait ailleurs.</summary>
        private void Relire()
        {
            if (endroit == null)
            {
                endroit = Dossiers.Habituels(Reglages).First();
                ici = endroit.Chemin;
                parDate = endroit.ParDate;
            }
            LireDisques();
            _ = Lire(!lu);
        }

        private async void LireDisques()
        {
            var lus = await Dossiers.Disques();
            string Resume(IEnumerable<Endroit> l) => string.Join("|", l.Select(e => e.Nom + e.Chemin));
            if (Resume(lus) == Resume(disques)) return;
            disques = lus;
            if (PageActuelle == "Fichiers") DessinerPage();
        }

        public void Entrer(Endroit e)
        {
            endroit = e;
            parDate = e.ParDate;
            Naviguer(e.Chemin);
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
            _ = Lire(true);
        }

        private async Task Lire(bool neuf)
        {
            var n = ++demande;
            var tache = Dossiers.Lire(ici, parDate);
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
            catch (Exception e) when (e is TimeoutException || e is IOException || e is UnauthorizedAccessException || e is ArgumentException || e is NotSupportedException || e is System.Security.SecurityException)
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
                : Dossiers.EstReseau(ici) ? "« " + endroit.Nom + " » ne répond pas. L’appareil est peut-être éteint, ou tu n’es pas à la maison."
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

        /// <summary>Remonte d'un dossier, sans sortir de l'endroit choisi. Rend faux tout en haut.</summary>
        private bool Remonter()
        {
            if (enChoix) { FinirChoix(); return true; }
            if (endroit == null || Fichiers.Contient(ici, endroit.Chemin)) return false;
            repereFichier = Path.GetFileName(ici.TrimEnd('\\'));
            Naviguer(Path.GetDirectoryName(ici.TrimEnd('\\')) ?? endroit.Chemin);
            return true;
        }

        // ---- Dessiner

        private UIElement PageFichiers()
        {
            if (endroit == null) Relire();
            var lieux = new StackPanel();
            void Lieu(Endroit e)
            {
                var actif = endroit != null && e.Chemin == endroit.Chemin;
                var encre = actif ? Blanc : Encre;
                var b = Bouton(Colonnes("44 *", Aligne(Icones.Creer(e.Icone, 26, encre)), Texte(e.Nom, 18, Demi, encre)), actif ? Bleu : Panneau, 16, () => Entrer(e), e.Nom);
                b.Height = 54;
                b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                b.Padding = new Thickness(16, 0, 12, 0);
                if (e.Ajoute) b.MouseRightButtonUp += (_, x) => { x.Handled = true; ModifierEndroit(e); };
                lieux.Children.Add(Place(b, 4, 4, 6, 4));
            }
            foreach (var e in Dossiers.Habituels(Reglages).Concat(disques)) Lieu(e);
            var plus = Bouton(Colonnes("44 *", Aligne(Icones.Creer("plus", 24, Doux)), Texte("Ajouter un endroit", 17, Demi, Doux)), Rien, 12, () => ModifierEndroit(null), "Ajouter un endroit");
            plus.Height = 54;
            plus.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            plus.Padding = new Thickness(16, 0, 12, 0);
            lieux.Children.Add(Place(plus, 4, 4, 6, 4));

            var droite = new DockPanel();
            var tete = Entete();
            DockPanel.SetDock(tete, Dock.Top);
            droite.Children.Add(tete);
            if (enChoix)
            {
                var bas = BarreChoix();
                DockPanel.SetDock(bas, Dock.Bottom);
                droite.Children.Add(bas);
            }
            droite.Children.Add(souci != null ? Probleme() : elements.Count > 0 ? Grille() : Message(lu ? "Ce dossier est vide." : lecture ? "Je regarde…" : ""));
            return Place(Colonnes(LargeurLieux + " 22 *", Defilante(lieux, hauteurLieux, x => hauteurLieux = x), new Border(), droite), 48, 96, 36, 20);
        }

        private static FrameworkElement Aligne(FrameworkElement e) { e.HorizontalAlignment = HorizontalAlignment.Left; return e; }
        private static FrameworkElement Message(string t) => Place(Paragraphe(t, 20), 8, 24);

        private FrameworkElement Entete()
        {
            if (endroit == null) return new Border();
            var enHaut = Fichiers.Contient(ici, endroit.Chemin);
            var nom = enHaut ? endroit.Nom : Path.GetFileName(ici.TrimEnd('\\'));
            var titre = Colonne(0, Texte(nom, 34, Gras));
            if (!enHaut)
            {
                var suite = Path.GetDirectoryName(ici.TrimEnd('\\')).Substring(Math.Min(endroit.Chemin.TrimEnd('\\').Length, Path.GetDirectoryName(ici.TrimEnd('\\')).Length)).Trim('\\').Replace("\\", " › ");
                titre.Children.Insert(0, Texte(endroit.Nom + (suite.Length > 0 ? " › " + suite : ""), 15, Normal, Doux));
            }
            titre.VerticalAlignment = VerticalAlignment.Center;
            var retour = UneFois(Bouton(Icones.Creer("retour", 28, Encre), Panneau, 12, () => Remonter(), "Revenir au dossier d’avant"));
            retour.Width = retour.Height = 54;
            retour.Margin = new Thickness(0, 0, 18, 0);
            retour.Visibility = enHaut ? Visibility.Collapsed : Visibility.Visible;
            var choisir = BoutonTexte("Choisir", false, () => { enChoix = true; DessinerPage(); }, 54);
            choisir.Visibility = enChoix || elements.Count == 0 ? Visibility.Collapsed : Visibility.Visible;
            var plus = Bouton(Icones.Creer("points", 28, Encre, 3.4), Panneau, 12, AutresActions, "Autres actions");
            plus.Width = plus.Height = 54;
            return new Border { Height = 66, Child = Colonnes("a * a", retour, titre, Rangee(12, choisir, plus)), Margin = new Thickness(6, 0, 22, 12) };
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

        private FrameworkElement Grille()
        {
            // La fenêtre est agrandie d'un bloc : on compte en largeur d'avant l'agrandissement.
            var echelle = racine.LayoutTransform is ScaleTransform s ? s.ScaleX : 1;
            var place = Math.Max(LargeurMin, ActualWidth / echelle) - 48 - LargeurLieux - 22 - 36 - 30;
            var n = Math.Max(2, (int)((place + EcartCarreau) / (LargeurCarreau + EcartCarreau)));
            var rangees = new List<Func<FrameworkElement>>();
            for (var i = 0; i < elements.Count; i += n)
            {
                var debut = i;
                rangees.Add(() =>
                {
                    var r = new StackPanel { Orientation = Orientation.Horizontal, Height = HauteurCarreau + EcartCarreau };
                    foreach (var e in elements.Skip(debut).Take(n)) r.Children.Add(Place(Carreau(e), 6, 6, 6, 6));
                    return r;
                });
            }
            var liste = Virtuelle(rangees, hauteurFichiers, x => hauteurFichiers = x);
            if (repereFichier != null)
            {
                var r = elements.FindIndex(e => e.Nom == repereFichier) / n;
                var nom = repereFichier;
                repereFichier = null;
                hauteurFichiers = Math.Max(0, r - 1) * (HauteurCarreau + EcartCarreau);
                liste = Virtuelle(rangees, hauteurFichiers, x => hauteurFichiers = x);
                liste.Loaded += (_, __) => { if ((bool)GetValue(AuxTouches)) Retrouver(liste, nom)?.Focus(); };
            }
            return liste;
        }

        private Button Carreau(Element f)
        {
            var choisi = choix.Contains(f.Chemin);
            var cadre = new Border { Height = HauteurImage, CornerRadius = new CornerRadius(12, 12, 0, 0), Background = f.EstDossier ? Rien : Interface.Style.Ligne };
            var icone = Icones.Creer(IconeDe(f.Genre), f.EstDossier ? 84 : 48, f.EstDossier ? Bleu : Doux, f.EstDossier ? 1.3 : 1.6);
            icone.HorizontalAlignment = HorizontalAlignment.Center;
            icone.VerticalAlignment = VerticalAlignment.Center;
            var haut = new Grid();
            haut.Children.Add(cadre);
            haut.Children.Add(icone);
            if (f.Genre == Genre.Video)
            {
                var lire = new Border { Width = 42, Height = 42, CornerRadius = new CornerRadius(21), Background = Ombre, Child = Aligne(Icones.Creer("jouer", 24, Blanc)), Padding = new Thickness(10, 0, 0, 0), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
                haut.Children.Add(lire);
                icone.Visibility = Visibility.Collapsed;
            }
            if (enChoix)
                haut.Children.Add(new Border
                {
                    Width = 34, Height = 34, CornerRadius = new CornerRadius(17), Margin = new Thickness(8), HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top,
                    Background = choisi ? Bleu : Ombre, BorderBrush = Blanc, BorderThickness = new Thickness(2), Child = choisi ? Icones.Creer("coche", 20, Blanc, 3) : null
                });
            var nom = SurDeuxLignes(Texte(f.NomCourt, 16, Demi));
            nom.VerticalAlignment = VerticalAlignment.Top;
            var detail = Texte(Fichiers.Detail(f, DateTime.Now), 14, Normal, Doux);
            DockPanel.SetDock(detail, Dock.Bottom);
            var textes = new DockPanel { Margin = new Thickness(12, 12, 10, 9), Height = HauteurCarreau - HauteurImage - 21 };
            textes.Children.Add(detail);
            textes.Children.Add(nom);
            var b = Bouton(Colonne(0, haut, textes), choisi ? Palette(0)[1] : Panneau, 18, () => { if (enChoix) Cocher(f); else OuvrirElement(f); }, f.Nom);
            b.Width = LargeurCarreau;
            b.Height = HauteurCarreau;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.VerticalContentAlignment = VerticalAlignment.Top;
            b.ToolTip = f.Nom;
            AutomationProperties.SetItemStatus(b, choisi ? "choisi" : "");
            b.MouseRightButtonUp += (_, x) => { x.Handled = true; enChoix = true; choix.Add(f.Chemin); DessinerPage(); };
            if (!f.EstDossier) Vignette(b, cadre, icone, f);
            return UneFois(b);
        }

        private static int apercus;

        private static async void Vignette(Button b, Border cadre, FrameworkElement icone, Element f)
        {
            var visible = new TaskCompletionSource<bool>();
            b.Loaded += (_, __) => visible.TrySetResult(true);
            await visible.Task;
            var s = await Logiciels.Miniature(f.Chemin, 256, f.Genre, () => b.IsLoaded);
            if (s == null || !b.IsLoaded) return;
            // Une photo remplit le cadre ; une page ou une icône reste entière.
            var plein = f.Genre == Genre.Photo || f.Genre == Genre.Video;
            if (plein) cadre.Background = new ImageBrush(s) { Stretch = Stretch.UniformToFill };
            else cadre.Child = new Image { Source = s, Margin = new Thickness(0, 12, 0, 12), Stretch = Stretch.Uniform };
            icone.Visibility = Visibility.Collapsed;
            // Ceux qui sont sortis de l'écran attendraient longtemps qu'on les lâche : un dossier de 3000 photos prendrait 500 Mo.
            if (++apercus % 64 == 0) _ = b.Dispatcher.InvokeAsync(RendreLaMemoire, DispatcherPriority.ContextIdle);
        }

        // ---- Ouvrir

        private void OuvrirElement(Element f)
        {
            if (f.EstDossier) Naviguer(f.Chemin);
            else if (f.Genre == Genre.Photo) MontrerPhoto(f);
            else if (f.Genre == Genre.Programme)
                Confirmer("Ouvrir ce programme ?", "« " + f.Nom + " » n’est pas un document : il va s’exécuter sur ce PC. Ouvre-le seulement si tu sais d’où il vient.", "Ouvrir", () => OuvrirAvecWindows(f));
            else OuvrirAvecWindows(f);
        }

        private void OuvrirAvecWindows(Element f)
        {
            if (Ordinateur.Exemple || EnRoute(f.Chemin, f.NomCourt)) return;
            Bureau.Remettre(); // les lecteurs de Windows en ont besoin
            try
            {
                Logiciels.Demarrer(f.Chemin, null, Path.GetDirectoryName(f.Chemin));
                lances[f.Chemin] = DateTime.Now;
                Annoncer("Ouverture de " + f.NomCourt);
            }
            catch (Exception e) when (e is Win32Exception || e is IOException || e is InvalidOperationException)
            {
                Journal.Noter("Ouverture de " + f.Chemin, e);
                Signaler("Ce fichier ne s’ouvre pas", "Aucun logiciel de ce PC ne sait lire « " + f.Nom + " », ou Windows a refusé.");
            }
        }

        private void DansWindows(string chemin) => Tenter("Ouverture de " + chemin, () => { Bureau.Remettre(); Logiciels.Demarrer("explorer.exe", "\"" + chemin + "\""); });

        // ---- Choisir, copier, renommer, supprimer

        private void Cocher(Element f)
        {
            if (!choix.Remove(f.Chemin)) choix.Add(f.Chemin);
            DessinerPage();
        }

        private void FinirChoix()
        {
            enChoix = false;
            choix.Clear();
            DessinerPage();
        }

        private FrameworkElement BarreChoix()
        {
            Button Action(string t, bool principal, Action a, bool possible)
            {
                var b = BoutonTexte(t, principal, a, 54);
                b.IsEnabled = possible;
                return b;
            }
            var tout = choix.Count == elements.Count;
            var gauche = Rangee(16, Texte(choix.Count == 0 ? "Touche ce que tu veux choisir" : choix.Count + (choix.Count > 1 ? " choisis" : " choisi"), 19, Demi),
                Action(tout ? "Rien" : "Tout", false, () => { if (tout) choix.Clear(); else choix.UnionWith(elements.Select(e => e.Chemin)); DessinerPage(); }, true));
            return Place(Colonnes("* a", gauche, Rangee(10, Action("Supprimer", false, Supprimer, choix.Count > 0), Action("Renommer", false, Renommer, choix.Count == 1),
                Action("Copier vers…", true, CopierVers, choix.Count > 0), Action("Terminé", false, FinirChoix, true))), 6, 12, 22);
        }

        private void CopierVers()
        {
            var quoi = choix.ToList();
            var liste = new StackPanel();
            foreach (var e in Dossiers.Habituels(Reglages).Concat(disques).Where(e => !(Fichiers.Contient(ici, e.Chemin) && Fichiers.Contient(e.Chemin, ici))))
                liste.Children.Add(Resultat(Icones.Creer(e.Icone, 28, Encre), e.Nom, "", () => { FermerQuestion(); Copier(quoi, e.Chemin, e.Nom); }));
            void Ailleurs()
            {
                var d = Dossiers.Choisir(Poignee, "Copier dans quel dossier ?");
                if (d == null) return;
                FermerQuestion();
                Copier(quoi, d, Path.GetFileName(d.TrimEnd('\\')));
            }
            Demander("Copier vers", new Border { Child = Defilante(liste), MaxHeight = 440 }, 700, BoutonTexte("Un autre dossier", false, Ailleurs), null, new[] { BoutonTexte("Annuler", false, FermerQuestion) });
        }

        private async void Copier(List<string> quoi, string vers, string nom)
        {
            if (quoi.Any(q => Fichiers.Contient(q, vers))) { Signaler("Impossible", "Un dossier ne peut pas être copié à l’intérieur de lui-même."); return; }
            Annoncer("Copie en cours…");
            var ok = await Dossiers.Copier(Poignee, quoi, vers);
            Annoncer(ok ? (quoi.Count > 1 ? quoi.Count + " éléments copiés" : "Copié") + (nom.Length > 0 ? " dans " + nom : "") : "La copie n’est pas complète");
            if (ok) FinirChoix();
            Relire();
        }

        private void Supprimer()
        {
            var quoi = choix.ToList();
            // Un disque du réseau ou une clé n'a pas de corbeille.
            var sansCorbeille = Fichiers.EstReseau(ici) || new DriveInfo(Path.GetPathRoot(ici)).DriveType != DriveType.Fixed;
            var combien = quoi.Count > 1 ? quoi.Count + " éléments" : "« " + elements.First(e => e.Chemin == quoi[0]).NomCourt + " »";
            Confirmer("Supprimer " + combien + " ?", sansCorbeille ? "Attention : ici, il n’y a pas de corbeille. Ce sera définitif." : "Tu pourras encore les retrouver dans la corbeille.", "Supprimer", async () =>
            {
                var ok = await Dossiers.Supprimer(Poignee, quoi);
                Annoncer(ok ? "C’est supprimé" : "Rien n’a été supprimé, ou pas tout");
                FinirChoix();
                Relire();
            });
        }

        private void Renommer()
        {
            var f = elements.First(e => e.Chemin == choix.First());
            // L'extension cachée à l'écran est remise toute seule : sans elle, le fichier ne s'ouvrirait plus.
            var fin = f.Nom.Substring(f.NomCourt.Length);
            DemanderNom("Renommer", f.NomCourt, "Renommer", nom =>
            {
                if (nom == f.NomCourt) return;
                Agir(() => Dossiers.Renommer(Poignee, f.Chemin, nom + fin), "C’est renommé", "Le nom n’a pas pu être changé");
            });
        }

        private async void Agir(Func<Task<bool>> faire, string oui, string non)
        {
            var ok = await faire();
            Annoncer(ok ? oui : non);
            FinirChoix();
            Relire();
        }

        private void DemanderNom(string titre, string depart, string valider, Action<string> faire)
        {
            var cadre = Champ("Nom", out var champ);
            champ.Text = depart;
            champ.MaxLength = 120;
            var refus = Texte("", 17, Normal, Alerte);
            void Valider()
            {
                var r = Fichiers.Refus(champ.Text);
                if (r != null) { refus.Text = r; champ.Focus(); return; }
                FermerQuestion();
                faire(champ.Text.Trim());
            }
            champ.KeyDown += (_, e) => { if (e.Key == Key.Enter) { e.Handled = true; Valider(); } };
            champ.GotKeyboardFocus += (_, __) => champ.SelectAll();
            Demander(titre, Colonne(10, cadre, refus), 700, null, champ, new[] { BoutonTexte("Annuler", false, FermerQuestion), BoutonTexte(valider, true, Valider) });
        }

        private void AutresActions()
        {
            var liste = new StackPanel();
            void Action(string icone, string nom, string detail, Action faire) => liste.Children.Add(Resultat(Icones.Creer(icone, 28, Encre), nom, detail, () => { FermerQuestion(); faire(); }));
            if (souci == null)
            {
                Action("plus", "Nouveau dossier", "Ici", () => DemanderNom("Nouveau dossier", "", "Créer", nom => Tenter("Nouveau dossier", () =>
                {
                    var chemin = Path.Combine(ici, nom);
                    if (Directory.Exists(chemin) || File.Exists(chemin)) { Annoncer("Ce nom existe déjà ici"); return; }
                    Directory.CreateDirectory(chemin);
                    Relire();
                })));
                Action("texte", parDate ? "Ranger par nom" : "Ranger par date", parDate ? "De A à Z" : "Le plus récent d’abord", () => { parDate = !parDate; hauteurFichiers = 0; _ = Lire(true); });
            }
            Action("ecran", "Ouvrir dans Windows", "L’Explorateur habituel", () => DansWindows(ici));
            if (endroit.Ajoute) Action("crayon", "Modifier « " + endroit.Nom + " »", "Nom ou adresse", () => ModifierEndroit(endroit));
            Demander("Ce dossier", liste, 700, BoutonTexte("Fermer", false, FermerQuestion));
        }

        // ---- Ajouter un endroit : un dossier du NAS, ou n'importe quel autre

        private void ModifierEndroit(Endroit e)
        {
            var garde = e == null ? null : Reglages.Endroits.FirstOrDefault(x => x.Chemin == e.Chemin);
            var cadreNom = Champ("Son nom, par exemple Le Grenier", out var nom);
            var cadreChemin = Champ(@"Son adresse, par exemple \\grenier\photos", out var chemin);
            nom.MaxLength = 30;
            nom.Text = garde?.Nom ?? "";
            chemin.Text = garde?.Chemin ?? "";
            var refus = Texte("", 17, Normal, Alerte);
            void Parcourir()
            {
                var d = Dossiers.Choisir(Poignee, "Quel dossier ajouter ?");
                if (d == null) return;
                chemin.Text = d;
                if (nom.Text.Trim().Length == 0) nom.Text = Path.GetFileName(d.TrimEnd('\\'));
            }
            void Valider()
            {
                var a = Fichiers.Adresse(chemin.Text);
                if (nom.Text.Trim().Length == 0) { refus.Text = "Donne-lui un nom"; nom.Focus(); return; }
                if (a == null) { refus.Text = @"Il faut l’appareil et le dossier, par exemple \\grenier\photos"; chemin.Focus(); return; }
                if (Reglages.Endroits.Any(x => x != garde && x.Chemin.Equals(a, StringComparison.OrdinalIgnoreCase))) { refus.Text = "Cet endroit est déjà dans la liste"; return; }
                if (garde == null) Reglages.Endroits.Add(garde = new Endroit());
                garde.Nom = nom.Text.Trim();
                garde.Chemin = a;
                Enregistrer();
                FermerQuestion();
                if (PageActuelle != "Fichiers") return;
                Entrer(Dossiers.Habituels(Reglages).First(x => x.Ajoute && x.Chemin == a));
            }
            void Retirer()
            {
                Reglages.Endroits.Remove(garde);
                Enregistrer();
                FermerQuestion();
                Annoncer(garde.Nom + " est retiré de la liste. Ses fichiers n’ont pas bougé.");
                Entrer(Dossiers.Habituels(Reglages).First());
            }
            var parcourir = BoutonTexte("Parcourir", false, Parcourir, 58);
            var gauche = garde == null ? null : BoutonTexte("Retirer", false, Retirer);
            Demander(garde == null ? "Ajouter un endroit" : "Modifier cet endroit",
                Colonne(14, Paragraphe("Un dossier de ton NAS, d’un autre PC de la maison ou de celui-ci. Il restera dans la colonne de gauche.", 18), cadreNom, Colonnes("* 12 a", cadreChemin, new Border(), parcourir), refus),
                800, gauche, nom, new[] { BoutonTexte("Annuler", false, FermerQuestion), BoutonTexte(garde == null ? "Ajouter" : "Enregistrer", true, Valider) });
        }

        // ---- Regarder les photos

        private Grid photo;
        private Element vue;
        private Image image;
        private TextBlock legende;

        private void MontrerPhoto(Element f)
        {
            photo = new Grid { Background = Brushes.Black };
            image = new Image { Stretch = Stretch.Uniform, StretchDirection = StretchDirection.DownOnly };
            legende = Texte("", 17, Demi);
            Button Rond(string icone, string nom, HorizontalAlignment ou, VerticalAlignment haut, Action clic)
            {
                var b = Bouton(Icones.Creer(icone, 30, Blanc), Ombre, 32, clic, nom);
                b.Width = b.Height = 64;
                b.HorizontalAlignment = ou;
                b.VerticalAlignment = haut;
                b.Margin = new Thickness(24);
                return b;
            }
            photo.Children.Add(image);
            photo.Children.Add(Rond("versgauche", "Photo précédente", HorizontalAlignment.Left, VerticalAlignment.Center, () => TournerPage(-1)));
            photo.Children.Add(Rond("versdroite", "Photo suivante", HorizontalAlignment.Right, VerticalAlignment.Center, () => TournerPage(1)));
            photo.Children.Add(Rond("croix", "Fermer la photo", HorizontalAlignment.Right, VerticalAlignment.Top, FermerPhoto));
            var bas = new Border { Background = Voile, CornerRadius = new CornerRadius(12), Padding = new Thickness(18, 10, 18, 10), Child = legende, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(24) };
            photo.Children.Add(bas);
            racine.Children.Insert(racine.Children.IndexOf(questions), photo);
            page.IsEnabled = haut.IsEnabled = false;
            Focus();
            Charger(f);
        }

        private bool enLecture;

        /// <summary>Une seule photo lue à la fois : une flèche gardée enfoncée saute celles qu'on n'a pas le temps de voir.</summary>
        private async void Charger(Element f)
        {
            vue = f;
            var photos = elements.Where(e => e.Genre == Genre.Photo).ToList();
            legende.Text = f.NomCourt + (photos.Count > 1 ? "   " + (photos.IndexOf(f) + 1) + " sur " + photos.Count : "");
            if (enLecture) return;
            enLecture = true;
            try { for (Element lue = null; photo != null && lue != vue;) await Afficher(lue = vue); }
            finally { enLecture = false; }
        }

        private async Task Afficher(Element f)
        {
            var largeur = (int)Math.Max(1024, ActualWidth * (PresentationSource.FromVisual(this)?.CompositionTarget.TransformToDevice.M11 ?? 1));
            // Windows sait lire des formats que Tanière ne connaît pas : on prend son aperçu en secours.
            var s = await Logiciels.Photo(f.Chemin, largeur) ?? await Logiciels.Miniature(f.Chemin, 1024, Genre.Photo, () => vue == f);
            if (photo == null || s == null && vue != f) return;
            image.Source = s;
            if (s == null) legende.Text = f.NomCourt + " ne s’affiche pas";
            // Une photo pèse 8 Mo ou plus : celle d'avant est lâchée dès que la nouvelle est à l'écran, au lieu de s'empiler.
            await Dispatcher.InvokeAsync(RendreLaMemoire, DispatcherPriority.ContextIdle);
        }

        private void TournerPage(int pas)
        {
            var photos = elements.Where(e => e.Genre == Genre.Photo).ToList();
            var i = photos.IndexOf(vue);
            if (photos.Count > 0) Charger(photos[(i + pas + photos.Count) % photos.Count]);
        }

        private void FermerPhoto()
        {
            racine.Children.Remove(photo);
            photo = null;
            image = null;
            legende = null; // elle tenait encore toute la photo
            page.IsEnabled = haut.IsEnabled = true;
            if (vue == null || !(Retrouver(page, vue.Nom)?.Focus() ?? false)) Focus();
            vue = null;
            _ = Dispatcher.InvokeAsync(RendreLaMemoire, DispatcherPriority.ContextIdle);
        }
    }
}
