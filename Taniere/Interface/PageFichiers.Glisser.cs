using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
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
    /// <summary>
    /// Prendre un fichier à la souris et le lâcher ailleurs, comme dans l'Explorateur : un autre dossier, la corbeille,
    /// un autre logiciel, ou depuis lui. Et défaire ce qu'on vient de faire.
    /// </summary>
    internal sealed partial class Fenetre
    {
        private Point prise;
        private IDataObject porte;
        private List<string> tenus = new List<string>();
        private Touche vise;
        /// <summary>Elle suit la souris : ce qu'on tient, et ce qui se passera si on le lâche ici.</summary>
        private Border etiquette;
        private TextBlock etiquetteNom, etiquetteEffet;

        // ---- Prendre

        private void Attraper(TuileFichier b)
        {
            const double Elan = 12; // une main qui tremble en cliquant ne doit pas emporter le fichier
            b.PreviewMouseLeftButtonDown += (_, e) => prise = e.GetPosition(racine);
            b.PreviewMouseMove += (_, e) =>
            {
                // Au doigt, le même geste fait défiler.
                if (!b.IsMouseCaptured || e.LeftButton != MouseButtonState.Pressed || e.StylusDevice != null || (e.GetPosition(racine) - prise).Length < Elan) return;
                b.ReleaseMouseCapture(); // sinon, le lâcher compterait aussi comme un clic
                Glisser(b);
            };
        }

        private async void Glisser(TuileFichier b)
        {
            var v = enChoix && choix.Contains(b.Fichier.Chemin) ? elements.Where(e => choix.Contains(e.Chemin)).Select(e => e.Chemin).ToList() : new List<string> { b.Fichier.Chemin };
            var liste = new StringCollection();
            liste.AddRange(v.ToArray());
            var d = new DataObject();
            d.SetFileDropList(liste);
            b.Opacity = .45;
            try { DragDrop.DoDragDrop(b, d, DragDropEffects.Copy | DragDropEffects.Move | DragDropEffects.Link); }
            catch (COMException x) { Journal.Noter("Glisser " + b.Fichier.Nom, x); }
            finally
            {
                b.Opacity = 1;
                FinirDeTenir();
            }
            // Lâché dans un autre logiciel, le fichier a pu changer de place.
            await Task.Delay(800);
            if (PageActuelle == "Fichiers") Rafraichir(v);
        }

        // ---- Tenir

        private void AccepterLesLachers()
        {
            racine.AllowDrop = true;
            void Suivre(object _, DragEventArgs e)
            {
                Porter(e, false);
                if (tenus.Count == 0) return;
                if (etiquette == null) CreerEtiquette();
                etiquetteNom.Text = tenus.Count > 1 ? tenus.Count + " éléments" : Path.GetFileName(tenus[0].TrimEnd('\\'));
                etiquette.Visibility = Visibility.Visible;
                var p = e.GetPosition(racine);
                var ou = (TranslateTransform)etiquette.RenderTransform;
                ou.X = Math.Min(p.X + 24, racine.ActualWidth - etiquette.MaxWidth);
                ou.Y = Math.Min(p.Y + 24, racine.ActualHeight - 80);
            }
            // Ailleurs que sur un dossier, rien ne se lâche.
            void Refuser(object _, DragEventArgs e)
            {
                e.Handled = true;
                e.Effects = DragDropEffects.None;
                Viser(null, "");
            }
            racine.PreviewDragEnter += Suivre;
            racine.PreviewDragOver += Suivre;
            racine.DragEnter += Refuser;
            racine.DragOver += Refuser;
            racine.DragLeave += (_, __) => FinirDeTenir();
            racine.Drop += (_, e) => { e.Handled = true; e.Effects = DragDropEffects.None; FinirDeTenir(); };
        }

        /// <summary>Les fichiers tenus à la souris, qu'ils viennent d'ici ou d'un autre logiciel. Aucun si c'est du texte ou un lien.</summary>
        private void Porter(DragEventArgs e, bool relire)
        {
            if (!relire && ReferenceEquals(porte, e.Data)) return;
            porte = e.Data;
            try { tenus = (e.Data.GetData(DataFormats.FileDrop) as string[] ?? new string[0]).ToList(); }
            catch (Exception x) when (x is ExternalException || x is OutOfMemoryException) { tenus = new List<string>(); }
        }

        private void CreerEtiquette()
        {
            etiquetteNom = Texte("", 17, Demi);
            etiquetteEffet = Texte("", 15.5, Normal, Doux);
            racine.Children.Add(etiquette = new Border
            {
                Background = Panneau, BorderBrush = Bleu, BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(16), Padding = new Thickness(16, 9, 16, 10), MaxWidth = 400,
                HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top, IsHitTestVisible = false, RenderTransform = new TranslateTransform(),
                Child = Colonne(3, etiquetteNom, etiquetteEffet)
            });
        }

        private void Viser(Touche t, string effet)
        {
            if (vise != t && vise != null) vise.Vise = false;
            if (t != null) t.Vise = true;
            vise = t;
            if (etiquette == null) return;
            etiquetteEffet.Text = effet;
            etiquetteEffet.Visibility = effet.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
        }

        private void FinirDeTenir()
        {
            Viser(null, "");
            porte = null;
            if (etiquette != null) etiquette.Visibility = Visibility.Collapsed;
        }

        // ---- Lâcher

        /// <summary>Un endroit où l'on peut lâcher : « quel » dit ce qui se passera, « faire » le fait.</summary>
        private void Recevoir(FrameworkElement ou, Func<DragEventArgs, Lacher> quel, Func<Lacher, string> dire, Action<List<string>, Lacher> faire)
        {
            ou.AllowDrop = true;
            void Voir(object _, DragEventArgs e)
            {
                e.Handled = true;
                var l = quel(e);
                e.Effects = l == Lacher.Copier ? DragDropEffects.Copy : l == Lacher.Deplacer ? DragDropEffects.Move : DragDropEffects.None;
                Viser(l == Lacher.Rien ? null : ou as Touche, l == Lacher.Rien ? "" : dire(l));
            }
            ou.DragEnter += Voir;
            ou.DragOver += Voir;
            ou.Drop += (_, e) =>
            {
                e.Handled = true;
                Porter(e, true); // 7-Zip et d'autres ne sortent leurs fichiers qu'au moment du lâcher
                var l = quel(e);
                var quoi = tenus;
                // Tanière déplace elle-même : l'autre logiciel ne doit surtout rien effacer de son côté.
                e.Effects = l == Lacher.Copier ? DragDropEffects.Copy : DragDropEffects.None;
                FinirDeTenir();
                if (l != Lacher.Rien) faire(quoi, l);
            };
        }

        /// <summary>Le dossier des fichiers provisoires. Windows l'écrit parfois en raccourci (ALEXAN~1) : on regarde les deux.</summary>
        private static bool Provisoire(string chemin) =>
            new[] { Path.GetTempPath(), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Temp") }.Any(t => Fichiers.Contient(t, chemin));

        /// <summary>Ce qu'on lâche sur ce dossier y va.</summary>
        private void RecevoirDans(FrameworkElement ou, string vers, string nom)
        {
            // Un logiciel comme 7-Zip prête des fichiers provisoires et les efface dès que c'est lâché.
            bool Pretes() => tenus.Any(Provisoire) && !Provisoire(ici ?? "");
            Recevoir(ou, e =>
            {
                // Une recherche montre des fichiers de partout : lâchés dans le vide, ils ne doivent pas changer de dossier.
                if (ou == zoneFichiers && cherche.Length > 0) return Lacher.Rien;
                var l = Fichiers.AuLacher(tenus, vers, (e.KeyStates & DragDropKeyStates.ControlKey) != 0, (e.KeyStates & DragDropKeyStates.ShiftKey) != 0);
                return l == Lacher.Deplacer && ((e.AllowedEffects & DragDropEffects.Move) == 0 || Pretes()) ? Lacher.Copier : l;
            }, l => (l == Lacher.Copier ? "Copier dans " : "Déplacer dans ") + nom, (quoi, l) =>
            {
                var attendre = Pretes();
                var fini = Envoyer(quoi, vers, vers == ici ? "" : nom, l == Lacher.Deplacer);
                if (!attendre || fini.IsCompleted) return;
                // On ne rend la main à l'autre logiciel qu'une fois la copie finie. Tanière reste vivante pendant ce temps.
                var tour = new DispatcherFrame();
                fini.ContinueWith(_ => tour.Continue = false, TaskScheduler.FromCurrentSynchronizationContext());
                Dispatcher.PushFrame(tour);
            });
        }

        private void RecevoirPourJeter(FrameworkElement ou) => Recevoir(ou, e => tenus.Count > 0 ? Lacher.Deplacer : Lacher.Rien, _ => "Mettre à la corbeille", (quoi, _) => Supprimer(quoi));

        /// <summary>Tenir un fichier près du haut ou du bas fait défiler la liste.</summary>
        private static void DefilerAuBord(FrameworkElement zone) => zone.PreviewDragOver += (_, e) =>
        {
            const double Bord = 54, Pas = 18;
            if (!(Premier<ScrollViewer>(zone) is ScrollViewer s)) return;
            var y = e.GetPosition(s).Y;
            if (y < Bord) s.ScrollToVerticalOffset(s.VerticalOffset - Pas);
            else if (y > s.ActualHeight - Bord) s.ScrollToVerticalOffset(s.VerticalOffset + Pas);
        };

        private static T Premier<T>(DependencyObject o) where T : DependencyObject
        {
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(o); i++)
            {
                var e = VisualTreeHelper.GetChild(o, i);
                if ((e as T ?? Premier<T>(e)) is T t) return t;
            }
            return null;
        }

        // ---- Défaire

        private sealed class Geste { public string Nom; public Func<Task<bool>> Inverse; }
        private readonly Stack<Geste> gestes = new Stack<Geste>();
        private bool enDefaire;

        /// <summary>Retient comment défaire ce qui vient d'être fait. Avec un message, « Annuler » est juste à côté.</summary>
        private void PouvoirDefaire(string message, string nom, Func<Task<bool>> inverse)
        {
            gestes.Push(new Geste { Nom = nom, Inverse = inverse });
            if (message != null) Annoncer(message, Defaire);
        }

        private async void Defaire()
        {
            if (enDefaire) return;
            if (gestes.Count == 0) { Annoncer("Il n’y a rien à annuler"); return; }
            enDefaire = true;
            var g = gestes.Pop();
            Taire();
            var ok = false;
            try { ok = await g.Inverse(); }
            finally { enDefaire = false; }
            Annoncer((ok ? "Annulé : " : "Impossible d’annuler : ") + g.Nom);
            if (PageActuelle != "Fichiers") return;
            if (cherche.Length > 0) Fouiller(cherche); else Relire();
        }

#if ESSAI
        /// <summary>Le message d'une suppression, pour les photos d'essai.</summary>
        public void MontrerAnnuler() => PouvoirDefaire("C’est dans la corbeille", "suppression", () => Task.FromResult(true));

        /// <summary>Un fichier tenu au-dessus d'un dossier, pour les photos d'essai.</summary>
        public void MontrerTenu(string nom, string dossier)
        {
            CreerEtiquette();
            etiquetteNom.Text = nom;
            var b = (Touche)Retrouver(page, dossier);
            Viser(b, "Déplacer dans " + dossier);
            var p = b.TranslatePoint(new Point(b.ActualWidth * .6, b.ActualHeight * .55), racine);
            etiquette.RenderTransform = new TranslateTransform(p.X, p.Y);
        }

        public void LacherTout() => FinirDeTenir();
#endif
    }
}
