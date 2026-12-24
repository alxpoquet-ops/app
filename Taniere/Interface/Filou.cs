using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>
    /// Filou, le petit renard. Ce sont de vraies images en volume, préparées une fois pour toutes :
    /// l'afficher ne demande rien à la carte graphique, et il ne bouge que si on le regarde.
    /// </summary>
    internal sealed class Filou : FrameworkElement
    {
        public const string SonNom = "Filou";
        private const int Directions = 5;
        private static readonly Dictionary<string, ImageSource> images = new Dictionary<string, ImageSource>();

        private readonly double rond;
        private readonly int fond;
        private readonly DispatcherTimer vie = new DispatcherTimer(DispatcherPriority.Background);
        private readonly Random hasard = new Random();
        private string pose = "face3";
        private DateTime vuBouger = DateTime.Now, finParole, prochainClin = DateTime.Now.AddSeconds(4);
        private bool pense, survol;
        private int syllabe;

        /// <summary>« rond » : la largeur de la bulle. Les oreilles dépassent au-dessus.</summary>
        public Filou(double rond, int fond = 2)
        {
            this.rond = rond;
            this.fond = fond;
            Width = Height = rond;
            IsHitTestVisible = false;
            vie.Tick += (_, __) => Vivre();
        }

        public static ImageSource Image(string nom)
        {
            if (images.TryGetValue(nom, out var i)) return i;
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("filou-" + nom + ".png"))
            {
                var b = new BitmapImage();
                b.BeginInit();
                b.CacheOption = BitmapCacheOption.OnLoad;
                b.StreamSource = s;
                b.EndInit();
                b.Freeze();
                return images[nom] = b;
            }
        }

        // ---- Vivre, seulement quand on le regarde

        public void Eveiller()
        {
            vuBouger = DateTime.Now;
            Montrer(Repos());
            if (Systeme.Ordinateur.Exemple) return;
            vie.Interval = TimeSpan.FromMilliseconds(500);
            vie.Start();
        }

        public void Endormir() => vie.Stop();

        private string Repos() => pense ? "pense" : survol ? "content" : "face3";

        private void Montrer(string p)
        {
            if (p == pose) return;
            pose = p;
            InvalidateVisual();
        }

        private void Vivre()
        {
            var t = DateTime.Now;
            if (t < finParole)
            {
                Montrer(new[] { "parle", "parle2", "face2", "parle", "face2", "parle2" }[syllabe++ % 6]);
                return;
            }
            if (vie.Interval.TotalMilliseconds < 400) { vie.Interval = TimeSpan.FromMilliseconds(500); Montrer(Repos()); }
            if (pense) return;
            if (pose == "clin") { vie.Interval = TimeSpan.FromMilliseconds(500); Montrer("face3"); return; }
            var calme = t - vuBouger;
            if (calme > TimeSpan.FromMinutes(3)) { Montrer("dort"); return; }
            if (calme < TimeSpan.FromSeconds(3)) return;
            if (t > prochainClin && pose == "face3")
            {
                prochainClin = t.AddSeconds(4 + hasard.Next(6));
                Montrer("clin");
                vie.Interval = TimeSpan.FromMilliseconds(130);
                return;
            }
            Montrer(Repos());
        }

        /// <summary>Tourne la tête vers la souris.</summary>
        public void Regarder(Point souris)
        {
            vuBouger = DateTime.Now;
            if (pense || survol || DateTime.Now < finParole || !IsVisible) return;
            double x = souris.X - ActualWidth / 2, y = souris.Y - ActualHeight / 2;
            if (Math.Abs(x) < rond && Math.Abs(y) < rond) { Montrer("face3"); return; }
            var i = x < -900 ? 0 : x < -480 ? 1 : x < -140 ? 2 : x < 120 ? 3 : Directions - 1;
            Montrer((y < -190 ? "haut" : "face") + i);
        }

        public bool Survole { set { survol = value; if (!pense && DateTime.Now >= finParole) Montrer(Repos()); } }

        public bool Pense
        {
            set
            {
                pense = value;
                vuBouger = DateTime.Now;
                Montrer(Repos());
            }
        }

        public void Parler(string texte)
        {
            pense = false;
            vuBouger = DateTime.Now;
            if (Systeme.Ordinateur.Exemple) { Montrer("parle"); return; }
            finParole = DateTime.Now.AddSeconds(Math.Min(3.2, .8 + texte.Length / 60.0));
            vie.Interval = TimeSpan.FromMilliseconds(150);
            vie.Start();
        }

        public void Saluer() => Montrer("content");

        protected override void OnRender(DrawingContext d)
        {
            var c = new Point(rond / 2, rond / 2);
            var p = Palette(fond);
            d.DrawEllipse(p[3], null, new Point(c.X, c.Y + 4), rond / 2, rond / 2);
            var anneau = new Pen(Panneau, 4);
            anneau.Freeze();
            d.DrawEllipse(p[1], anneau, c, rond / 2 - 2, rond / 2 - 2);
            // Le corps reste dans la bulle, les oreilles en sortent : c'est ce qui donne le relief.
            var dedans = new EllipseGeometry(c, rond / 2 - 4, rond / 2 - 4);
            var dessus = new RectangleGeometry(new Rect(-rond, -rond, rond * 3, rond * 1.5));
            var decoupe = new CombinedGeometry(GeometryCombineMode.Union, dedans, dessus);
            decoupe.Freeze();
            var cote = rond * 1.14;
            d.PushClip(decoupe);
            d.DrawImage(Image(pose), new Rect(c.X - cote / 2, rond - 2 - cote, cote, cote));
            d.Pop();
        }
    }
}
