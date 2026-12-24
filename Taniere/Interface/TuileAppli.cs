using System;
using System.Windows;
using System.Windows.Media;
using Taniere.Core;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>L'icône d'une appli. En l'attendant, ou si Windows n'en a pas : son dessin, ou sa première lettre, sur une couleur pastel.</summary>
    internal sealed class Medaillon
    {
        private readonly string lettre, dessin;
        private readonly int couleur;
        private FormattedText initiale;

        public ImageSource Icone;

        /// <summary>« comme » : le bouton qu'elle aurait sur l'accueil, avec son dessin si elle est connue.</summary>
        public Medaillon(string nom, Entree comme)
        {
            dessin = comme.Icone;
            var i = nom.IndexOfAny("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789éèàçÉÈÀÇ".ToCharArray());
            lettre = (i < 0 ? "?" : nom.Substring(i, 1)).ToUpper();
            var somme = 0; // la même couleur d'un jour à l'autre
            foreach (var c in nom) somme += c;
            couleur = dessin.Length > 0 ? comme.Couleur : somme % Couleurs;
        }

        public void Tracer(Visual qui, DrawingContext d, Rect cadre)
        {
            var cote = cadre.Width;
            if (Icone != null)
            {
                var e = Math.Min(1, Math.Min(cote / Icone.Width, cote / Icone.Height));
                d.DrawImage(Icone, new Rect(cadre.X + (cote - Icone.Width * e) / 2, cadre.Y + (cote - Icone.Height * e) / 2, Icone.Width * e, Icone.Height * e));
                return;
            }
            d.DrawRoundedRectangle(Palette(couleur)[1], null, cadre, cote * .3, cote * .3);
            var bord = Math.Round(cote * .21);
            if (dessin.Length > 0) { Icones.Tracer(d, dessin, new Rect(cadre.X + bord, cadre.Y + bord, cote - 2 * bord, cote - 2 * bord), Encre, 1.9); return; }
            initiale = initiale ?? Touche.EcrirePour(qui, lettre, cote * .46 / Echelle, FontWeights.ExtraBold, Encre, cote);
            d.DrawText(initiale, new Point(cadre.X + (cote - initiale.Width) / 2, cadre.Y + (cote - initiale.Height) / 2));
        }
    }

    /// <summary>La même icône, en petit, au début d'une ligne.</summary>
    internal sealed class PetiteIcone : FrameworkElement
    {
        private readonly Medaillon medaillon;

        public PetiteIcone(AppInstallee a, Entree comme, double cote)
        {
            medaillon = new Medaillon(a.Nom, comme);
            Width = Height = cote;
        }

        public void Montrer(ImageSource s)
        {
            medaillon.Icone = s;
            InvalidateVisual();
        }

        protected override void OnRender(DrawingContext d) => medaillon.Tracer(this, d, new Rect(RenderSize));
    }

    /// <summary>Une appli installée : son icône et son nom, dessinés d'un seul morceau. La page entière s'affiche ainsi d'un coup.</summary>
    internal sealed class TuileAppli : Touche
    {
        private readonly string nom;
        private readonly Medaillon medaillon;
        private FormattedText texte;

        public TuileAppli(AppInstallee a, Entree comme)
        {
            nom = a.Nom;
            medaillon = new Medaillon(nom, comme);
            Background = Panneau;
            Tranche = Bord;
            Rayon = 22;
            Relief = 4;
            Height = 82 + Math.Round(64 * Math.Max(1, Echelle));
        }

        public void Montrer(ImageSource s)
        {
            medaillon.Icone = s;
            InvalidateVisual();
        }

        protected override void OnRenderSizeChanged(SizeChangedInfo s)
        {
            texte = null;
            base.OnRenderSizeChanged(s);
        }

        protected override void Dessiner(DrawingContext d, Rect r)
        {
            const double Cote = 56;
            var cadre = new Rect(r.X + (r.Width - Cote) / 2, r.Y + 16, Cote, Cote);
            medaillon.Tracer(this, d, cadre);
            var large = r.Width - 20;
            texte = texte ?? Ecrire(nom, 16.5, FontWeights.SemiBold, Encre, large, 2);
            var coupe = texte.MaxTextWidth > 0;
            if (coupe) texte.TextAlignment = TextAlignment.Center;
            d.DrawText(texte, new Point(r.X + 10 + (coupe ? 0 : (large - texte.Width) / 2), cadre.Bottom + 12));
        }
    }
}
