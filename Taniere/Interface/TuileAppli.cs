using System;
using System.Windows;
using System.Windows.Media;
using Taniere.Core;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Une appli installée : son icône et son nom, dessinés d'un seul morceau. La page entière s'affiche ainsi d'un coup.</summary>
    internal sealed class TuileAppli : Touche
    {
        private readonly string nom, lettre, dessin;
        private readonly int couleur;
        private ImageSource icone;
        private FormattedText texte, initiale;

        /// <summary>« comme » : le bouton qu'elle aurait sur l'accueil, avec son dessin si elle est connue.</summary>
        public TuileAppli(AppInstallee a, Entree comme)
        {
            nom = a.Nom;
            dessin = comme.Icone;
            // En attendant l'icône, ou si Windows n'en a pas : la première lettre sur une couleur qui ne change pas d'un jour à l'autre.
            var i = nom.IndexOfAny("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789éèàçÉÈÀÇ".ToCharArray());
            lettre = (i < 0 ? "?" : nom.Substring(i, 1)).ToUpper();
            var somme = 0;
            foreach (var c in nom) somme += c;
            couleur = dessin.Length > 0 ? comme.Couleur : somme % Couleurs;
            Background = Panneau;
            Tranche = Bord;
            Rayon = 22;
            Relief = 4;
            Height = 82 + Math.Round(64 * Math.Max(1, Echelle));
        }

        public void Montrer(ImageSource s)
        {
            icone = s;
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
            if (icone != null)
            {
                var e = Math.Min(1, Math.Min(Cote / icone.Width, Cote / icone.Height));
                d.DrawImage(icone, new Rect(cadre.X + (Cote - icone.Width * e) / 2, cadre.Y + (Cote - icone.Height * e) / 2, icone.Width * e, icone.Height * e));
            }
            else
            {
                d.DrawRoundedRectangle(Palette(couleur)[1], null, cadre, 17, 17);
                if (dessin.Length > 0) Icones.Tracer(d, dessin, new Rect(cadre.X + 12, cadre.Y + 12, Cote - 24, Cote - 24), Encre, 1.9);
                else
                {
                    initiale = initiale ?? Ecrire(lettre, 26 / Echelle, FontWeights.ExtraBold, Encre, Cote);
                    d.DrawText(initiale, new Point(cadre.X + (Cote - initiale.Width) / 2, cadre.Y + (Cote - initiale.Height) / 2));
                }
            }
            var large = r.Width - 20;
            texte = texte ?? Ecrire(nom, 16.5, FontWeights.SemiBold, Encre, large, 2);
            var coupe = texte.MaxTextWidth > 0;
            if (coupe) texte.TextAlignment = TextAlignment.Center;
            d.DrawText(texte, new Point(r.X + 10 + (coupe ? 0 : (large - texte.Width) / 2), cadre.Bottom + 12));
        }
    }
}
