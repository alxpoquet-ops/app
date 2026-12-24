using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Les photos en plein écran. Une seule est gardée en mémoire à la fois.</summary>
    internal sealed partial class Fenetre
    {
        private Grid photo;
        private Element vue;
        private Image image;
        private TextBlock legende;

        private void MontrerPhoto(Element f)
        {
            photo = new Grid { Background = Brushes.Black };
            image = new Image { Stretch = Stretch.Uniform, StretchDirection = StretchDirection.DownOnly };
            legende = Texte("", 17, Demi, Blanc);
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
            photo.Children.Add(Rond("points", "Actions sur la photo", HorizontalAlignment.Right, VerticalAlignment.Bottom, () => { var f0 = vue; FermerPhoto(); Actions(new List<Element> { f0 }); }));
            var bas = new Border { Background = Ombre, CornerRadius = new CornerRadius(20), Padding = new Thickness(20, 10, 20, 11), Child = legende, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(24) };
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
