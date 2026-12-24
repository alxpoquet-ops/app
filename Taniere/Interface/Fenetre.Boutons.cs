using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Chercher, ajouter et modifier les boutons.</summary>
    internal sealed partial class Fenetre
    {
        private const string FiltreImages = "Images|*.jpg;*.jpeg;*.png;*.bmp;*.webp;*.gif";

        /// <summary>Une ligne de résultat : dessin, nom, et ce que fait le clic.</summary>
        private static Button Resultat(FrameworkElement dessin, string nom, string action, Action clic)
        {
            dessin.HorizontalAlignment = HorizontalAlignment.Center;
            var b = Bouton(Colonnes("56 * a", dessin, Texte(nom, 19, Demi), Texte(action, 16, Normal, Doux)), Panneau, 10, clic, nom);
            b.Height = 56;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(6, 0, 20, 0);
            return Place(b, 4, 4, 12, 4);
        }

        private FrameworkElement DessinDe(AppInstallee a)
        {
            var i = new PetiteIcone(a, EntreeDe(a), 34);
            Remplir("32" + a.Cible + a.Programme, () => Logiciels.Icone(a.Cible, a.Programme, 32), i.Montrer);
            return i;
        }

        private static DockPanel AvecChamp(FrameworkElement champ, StackPanel liste, double hauteur)
        {
            var c = new DockPanel { Height = hauteur };
            DockPanel.SetDock(champ, Dock.Top);
            c.Children.Add(Place(champ, 4, 0, 4, 10));
            c.Children.Add(Defilante(liste));
            return c;
        }

        /// <summary>Entrée ouvre le premier résultat, la flèche du bas descend dans la liste. « complete » : quand la liste aura tous ses résultats.</summary>
        private static void Enchainer(TextBox champ, StackPanel liste, Task complete = null) => champ.PreviewKeyDown += async (_, e) =>
        {
            if (e.Key != Key.Enter && e.Key != Key.Down) return;
            Button Premier() => liste.Children.OfType<Button>().FirstOrDefault();
            // Un bouton de l'accueil est sûr. Sinon, le bon logiciel n'est peut-être pas encore dans la liste.
            if (e.Key == Key.Enter && complete != null && !(Premier()?.Tag is Entree))
            {
                e.Handled = true;
                await complete;
            }
            var premier = Premier();
            if (premier == null || !champ.IsVisible) return;
            e.Handled = true;
            if (e.Key == Key.Down) premier.Focus();
            else premier.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent, premier));
        };

        private async Task<List<AppInstallee>> LireInstallees()
        {
            try { return await Logiciels.Installes(); }
            catch (Exception e) when (e is System.Runtime.InteropServices.COMException || e is System.IO.IOException || e is UnauthorizedAccessException || e is InvalidCastException) { Journal.Noter("Liste des logiciels", e); return null; }
        }

        // ---- Chercher partout

        public async void Rechercher(string debut)
        {
            var cadre = Champ("Un jeu, un outil, un site ou une question", out var champ);
            var liste = new StackPanel();
            // La liste de la dernière fois répond tout de suite ; elle est relue pendant ce temps.
            var apps = applis ?? Logiciels.DejaLues() ?? new List<AppInstallee>();
            var lecture = LireInstallees();
            Enchainer(champ, liste, apps.Count > 0 ? null : lecture);

            void Aller2(Action faire) { FermerQuestion(); faire(); }
            void Internet(string adresse, bool aPart) => Aller2(() =>
            {
                var avant = DejaLa();
                if (!OuvrirDevant("Ouverture d’un site", () => Logiciels.Site(adresse, aPart))) return;
                Annoncer("Ouverture d’internet");
                if (aPart) SuivreFenetre(null, avant);
            });
            void Montrer()
            {
                var t = champ.Text.Trim();
                liste.Children.Clear();
                var deja = new HashSet<string>(Reglages.Entrees.Select(e => e.Cible));
                if (t.Length > 0)
                    foreach (var e in Recherche.Classer(Reglages.Entrees, x => x.Nom, t).Take(6))
                    {
                        var b = Resultat(Dessin(e, 30, 2), e.Nom, Memoire.Trouver(e, ouverts) != null ? "Déjà ouvert" : e.EstJeu ? "Jouer" : "Ouvrir", () => Aller2(() => Ouvrir(e)));
                        b.Tag = e;
                        liste.Children.Add(b);
                    }
                foreach (var a in Recherche.Classer(apps.Where(x => !deja.Contains(x.Cible)), x => x.Nom, t).Take(t.Length == 0 ? 60 : 10))
                    liste.Children.Add(Resultat(DessinDe(a), a.Nom, "Ouvrir", () => Aller2(() => Ouvrir(Catalogue.Depuis(a, false, 0)))));
                if (t.Length == 0) return;
                if (t.Length > 1) liste.Children.Add(Resultat(Icones.Creer("dossier", 28, Encre), "Chercher dans mes fichiers : " + t, "Fichiers", () => Aller2(() => ChercherDesFichiers(t))));
                if (Recherche.Adresse(t) is string adresse) liste.Children.Add(Resultat(Icones.Creer("globe", 28, Encre), "Aller sur " + t, "Site", () => Internet(adresse, false)));
                var q = Uri.EscapeDataString(t);
                liste.Children.Add(Resultat(Icones.Creer("bulle", 28, Encre), "Demander à Claude : " + t, "Question", () => Internet("https://claude.ai/new?q=" + q, true)));
                liste.Children.Add(Resultat(Icones.Creer("photo", 28, Encre), "Voir des images : " + t, "Images", () => Internet("https://www.google.com/search?udm=2&q=" + q, false)));
                liste.Children.Add(Resultat(Icones.Creer("loupe", 28, Encre), "Chercher sur internet : " + t, "Google", () => Internet("https://www.google.com/search?q=" + q, false)));
                if (apps.Count > 0)
                    foreach (var c in Catalogue.AInstaller(t, apps, null))
                        liste.Children.Add(Resultat(Icones.Creer(c.Icone, 28, Encre), "Installer " + c.Nom, "Site officiel", () => Internet(c.Site, false)));
                if (apps.Count == 0 && !lecture.IsCompleted) liste.Children.Add(Place(Paragraphe("Je regarde aussi dans tes logiciels…", 17), 8, 8));
            }
            champ.TextChanged += (_, __) => Montrer();
            champ.Text = debut;
            champ.CaretIndex = debut.Length;
            Montrer();
            Demander("Chercher", AvecChamp(cadre, liste, 440), 860, null, champ, new[] { BoutonTexte("Fermer", false, FermerQuestion) });
            apps = await lecture ?? apps;
            Montrer();
        }

        // ---- Ajouter un bouton

        public async void Ajouter(bool jeu)
        {
            var titre = jeu ? "Ajouter un jeu" : "Ajouter un outil";
            var cadre = Champ(jeu ? "Nom du jeu" : "Nom du logiciel, ou adresse d’un site", out var champ);
            var liste = new StackPanel();
            Enchainer(champ, liste);
            liste.Children.Add(Place(Paragraphe("Je regarde ce qui est installé…", 18), 6, 6));

            void Poser(Entree e)
            {
                FermerQuestion();
                if (Reglages.Entrees.Any(x => x.Cible == e.Cible && x.EstJeu == jeu)) { Annoncer(e.Nom + " est déjà là"); return; }
                Reglages.Entrees.Add(e);
                if (jeu) choisi = e;
                Enregistrer();
                Redessiner();
            }
            void Choisie(AppInstallee a) => Poser(Catalogue.Depuis(a, jeu, Reglages.Entrees.Count(x => x.EstJeu)));
            void Parcourir()
            {
                var d = new Microsoft.Win32.OpenFileDialog { Title = titre, Filter = "Programmes et raccourcis|*.exe;*.lnk;*.url", DereferenceLinks = false };
                if (d.ShowDialog(this) == true) Choisie(new AppInstallee { Nom = System.IO.Path.GetFileNameWithoutExtension(d.FileName), Cible = "fichier:" + d.FileName });
            }
            Demander(titre, AvecChamp(cadre, liste, 420), 800, BoutonTexte("Choisir un fichier", false, Parcourir), champ, new[] { BoutonTexte("Annuler", false, FermerQuestion) });

            var apps = await LireInstallees();
            if (apps == null)
            {
                liste.Children.Clear();
                liste.Children.Add(Place(Paragraphe("Windows n’a pas donné la liste. Utilise « Choisir un fichier ».", 18), 6, 6));
                apps = new List<AppInstallee>();
            }
            void Montrer()
            {
                var t = champ.Text.Trim();
                liste.Children.Clear();
                if (!jeu && Recherche.Adresse(t) is string adresse)
                {
                    var nom = Recherche.NomDuSite(adresse);
                    if (nom.Length > 0) nom = char.ToUpper(nom[0]) + nom.Substring(1);
                    liste.Children.Add(Resultat(Icones.Creer("globe", 28, Encre), "Le site " + t, "Ajouter", () => Poser(new Entree { Nom = nom, Icone = "globe", Cible = "web:" + adresse })));
                }
                var trouves = Recherche.Classer(jeu && t.Length == 0 ? apps.OrderByDescending(a => a.EstJeu) : (IEnumerable<AppInstallee>)apps, a => a.Nom, t);
                foreach (var a in trouves.Take(60)) liste.Children.Add(Resultat(DessinDe(a), a.Nom, a.Boutique ? "Jeu installé" : a.DejaJoue ? "Déjà joué sur ce PC" : "", () => Choisie(a)));
                foreach (var c in Catalogue.AInstaller(t, apps, jeu))
                    liste.Children.Add(Resultat(Icones.Creer(c.Icone, 28, Encre), c.Nom + " n’est pas installé", "Aller sur le site officiel", () => { FermerQuestion(); OuvrirDevant("Site de " + c.Nom, () => Logiciels.Site(c.Site, false)); }));
                if (liste.Children.Count == 0) liste.Children.Add(Place(Paragraphe("Rien à ce nom. Tu peux aussi choisir un fichier.", 18), 6, 6));
            }
            champ.TextChanged += (_, __) => Montrer();
            Montrer();
        }

        // ---- Modifier un bouton

        public void Modifier(Entree e)
        {
            var voisins = Reglages.Entrees.Where(x => x.EstJeu == e.EstJeu).ToList();
            int place = voisins.IndexOf(e), couleur = e.Couleur;
            var parWindows = e.ParWindows;
            string image = e.Image, neuve = null;
            var cadre = Champ("Nom du bouton", out var nom);
            nom.Text = e.Nom;
            nom.MaxLength = 40;
            var lignes = new StackPanel();
            FrameworkElement Ligne2(string t, FrameworkElement droite)
            {
                droite.HorizontalAlignment = HorizontalAlignment.Left;
                return Place(Colonnes("150 *", Texte(t, 18, Demi, Doux), droite), 4, 18);
            }
            void Dessiner()
            {
                lignes.Children.Clear();
                {
                    var ronds = new StackPanel { Orientation = Orientation.Horizontal };
                    for (var i = 0; i < Couleurs; i++)
                    {
                        var n = i;
                        var b = Bouton(n == couleur % Couleurs ? Icones.Creer("coche", 24, Encre, 3) : (UIElement)new Border(), Palette(n)[2], 24, () => { couleur = n; Dessiner(); }, "Couleur " + (n + 1));
                        b.Width = b.Height = 48;
                        ronds.Children.Add(Place(b, 0, 0, 12));
                    }
                    lignes.Children.Add(Ligne2("Couleur", ronds));
                }
                if (e.EstJeu)
                {
                    var enlever = BoutonTexte("Enlever", false, () => { image = ""; Dessiner(); }, 48);
                    enlever.Visibility = image.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
                    lignes.Children.Add(Ligne2("Image", Rangee(12, BoutonTexte(image.Length > 0 ? "Changer l’image" : "Choisir une image", false, ChoisirImage, 48), enlever)));
                }
                if (e.EstJeu && !e.EstWeb)
                {
                    var par = Interrupteur("Passer par Windows", "Rend le bureau habituel au jeu. Tanière revient quand il se ferme.", parWindows, () => { parWindows = !parWindows; Dessiner(); });
                    lignes.Children.Add(Place(par, 0, 18));
                }
                Button Pas(string icone, int d, string lu)
                {
                    var b = Bouton(Icones.Creer(icone, 22, Encre), Panneau, 18, () => { place += d; Dessiner(); }, lu);
                    b.Width = b.Height = 48;
                    b.IsEnabled = place + d >= 0 && place + d < voisins.Count;
                    return b;
                }
                lignes.Children.Add(Ligne2("Place", Rangee(14, Pas("versgauche", -1, "Avancer"), Texte(place + 1 + " sur " + voisins.Count, 19, Demi), Pas("versdroite", 1, "Reculer"))));
                if (e.EstJeu && e.Processus.Count == 1 && Catalogue.Connus.All(c => !c.Processus.Contains(e.Processus[0])))
                    lignes.Children.Add(Ligne2("Reconnu à", Rangee(14, Texte(e.Processus[0], 18, Normal), BoutonTexte("Oublier", false, () => { e.Processus.Clear(); Enregistrer(); Dessiner(); }, 48))));
            }
            void ChoisirImage()
            {
                var d = new Microsoft.Win32.OpenFileDialog { Title = "Image pour " + e.Nom, Filter = FiltreImages };
                if (d.ShowDialog(this) != true) return;
                var gardee = Logiciels.GarderImage(d.FileName);
                if (gardee == null) { Annoncer("Cette image ne s’ouvre pas"); return; }
                Logiciels.OublierImage(neuve);
                image = neuve = gardee;
                Dessiner();
            }
            void Renoncer() { if (neuve != null) Logiciels.OublierImage(neuve); FermerQuestion(); }
            void Garder()
            {
                if (nom.Text.Trim().Length > 0) e.Nom = nom.Text.Trim();
                e.Couleur = couleur;
                e.ParWindows = parWindows;
                if (image != e.Image) { Logiciels.OublierImage(e.Image); if (image != neuve) Logiciels.OublierImage(neuve); e.Image = image; }
                voisins.Remove(e);
                voisins.Insert(place, e);
                // Les jeux et les outils sont rangés ensemble : on remet les voisins dans l'ordre, aux mêmes places.
                var file = new Queue<Entree>(voisins);
                for (var i = 0; i < Reglages.Entrees.Count; i++)
                    if (Reglages.Entrees[i].EstJeu == e.EstJeu) Reglages.Entrees[i] = file.Dequeue();
                Enregistrer();
                FermerQuestion();
                Redessiner();
            }
            void Retirer()
            {
                Reglages.Entrees.Remove(e);
                Logiciels.OublierImage(e.Image);
                Enregistrer();
                FermerQuestion();
                Redessiner();
                Annoncer(e.Nom + " est retiré de l’accueil. Il reste installé.");
            }
            Dessiner();
            Demander("Modifier ce bouton", Colonne(4, cadre, lignes), 800, BoutonTexte("Retirer", false, Retirer), null, new[] { BoutonTexte("Annuler", false, Renoncer), BoutonTexte("Enregistrer", true, Garder) });
            renoncer = Renoncer;
        }
    }
}
