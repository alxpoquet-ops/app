using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Taniere.Core;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>
    /// Un fichier ou un dossier, en grande image ou sur une ligne. Tout est dessiné d'un seul morceau :
    /// un dossier de mille photos défile sans créer des milliers d'objets.
    /// </summary>
    internal sealed class TuileFichier : Touche
    {
        public const double Largeur = 172, HauteurImage = 108, HauteurLigne = 60;
        public static double Hauteur => HauteurImage + 27 + Math.Round(60 * Math.Max(1, Echelle));

        public readonly Element Fichier;
        private readonly bool ligne;
        private bool enChoix, choisi, pleine;
        private ImageSource vue;
        private FormattedText nom, detail, sorte, taille;

        public TuileFichier(Element f, bool ligne)
        {
            Fichier = f;
            this.ligne = ligne;
            Background = Panneau;
            Tranche = Bord;
            Rayon = ligne ? 16 : 20;
            Relief = ligne ? 2 : 4;
            Height = ligne ? HauteurLigne : Hauteur;
            if (!ligne) Width = Largeur;
        }

        public void Marquer(bool enChoix, bool choisi)
        {
            this.enChoix = enChoix;
            this.choisi = choisi;
            Background = choisi ? Palette(0)[1] : Panneau;
            Tranche = choisi ? Palette(0)[3] : Bord;
            InvalidateVisual();
        }

        /// <summary>« pleine » : une photo remplit le cadre. Une page ou une icône reste entière.</summary>
        public void Montrer(ImageSource s, bool pleine)
        {
            vue = s;
            this.pleine = pleine;
            InvalidateVisual();
        }

        public static string IconeDe(Genre g) =>
            g == Genre.Dossier ? "dossier" : g == Genre.Photo ? "photo" : g == Genre.Video ? "video" : g == Genre.Musique ? "note" :
            g == Genre.Archive ? "archive" : g == Genre.Programme ? "grille" : "papier";

        /// <summary>Le jaune des dossiers de Windows, puis une couleur par genre : on s'y retrouve sans lire.</summary>
        public static int CouleurDe(Genre g) => g == Genre.Dossier ? 3 : g == Genre.Photo ? 1 : g == Genre.Video ? 5 : g == Genre.Musique ? 2 : g == Genre.Document ? 0 : 4;

        private FormattedText Ecrire(string t, double corps, FontWeight poids, Brush couleur, double largeur, int lignes = 1)
        {
            var f = new FormattedText(t, CultureInfo.CurrentCulture, FlowDirection.LeftToRight, new Typeface(Police, FontStyles.Normal, poids, FontStretches.Normal), corps * Echelle, couleur, null, TextFormattingMode.Ideal, VisualTreeHelper.GetDpi(this).PixelsPerDip)
            {
                MaxTextWidth = Math.Max(1, largeur), MaxLineCount = lignes, Trimming = TextTrimming.CharacterEllipsis
            };
            if (lignes > 1) f.LineHeight = Math.Round(corps * Echelle * 1.25);
            return f;
        }

        protected override void OnRenderSizeChanged(SizeChangedInfo s)
        {
            nom = null; // la place a changé
            base.OnRenderSizeChanged(s);
        }

        protected override void Dessiner(DrawingContext d, Rect r)
        {
            if (ligne) EnLigne(d, r); else EnImage(d, r);
        }

        private void Icone(DrawingContext d, Rect ou, double cote, double trait)
        {
            var c = Palette(CouleurDe(Fichier.Genre));
            var carre = new Rect(ou.X + (ou.Width - cote) / 2, ou.Y + (ou.Height - cote) / 2, cote, cote);
            d.DrawRoundedRectangle(c[2], null, carre, cote * .28, cote * .28);
            Icones.Tracer(d, IconeDe(Fichier.Genre), new Rect(carre.X + cote * .2, carre.Y + cote * .2, cote * .6, cote * .6), Encre, trait);
        }

        private void Image(DrawingContext d, Rect ou, double rayon)
        {
            if (pleine)
            {
                var b = new ImageBrush(vue) { Stretch = Stretch.UniformToFill };
                b.Freeze();
                d.DrawRoundedRectangle(b, null, ou, rayon, rayon);
                return;
            }
            var e = Math.Min(1, Math.Min(ou.Width / vue.Width, ou.Height / vue.Height));
            d.DrawImage(vue, new Rect(ou.X + (ou.Width - vue.Width * e) / 2, ou.Y + (ou.Height - vue.Height * e) / 2, vue.Width * e, vue.Height * e));
        }

        private void Coche(DrawingContext d, Point centre)
        {
            var p = new Pen(choisi ? Blanc : Gris, 2);
            p.Freeze();
            d.DrawEllipse(choisi ? Bleu : Panneau, p, centre, 15, 15);
            if (choisi) Icones.Tracer(d, "coche", new Rect(centre.X - 10, centre.Y - 10, 20, 20), Blanc, 3.2);
        }

        private void EnImage(DrawingContext d, Rect r)
        {
            var cadre = new Rect(r.X + 8, r.Y + 8, r.Width - 16, HauteurImage);
            if (vue == null || !pleine) d.DrawRoundedRectangle(Fichier.EstDossier ? Palette(3)[0] : Fond, null, cadre, 14, 14);
            if (vue == null) Icone(d, cadre, 64, 1.7); else Image(d, pleine ? cadre : Rect.Inflate(cadre, -8, -10), 14);
            if (Fichier.Genre == Genre.Video && vue != null)
            {
                var m = new Point(cadre.X + cadre.Width / 2, cadre.Y + cadre.Height / 2);
                d.DrawEllipse(Ombre, null, m, 21, 21);
                Icones.Tracer(d, "jouer", new Rect(m.X - 12, m.Y - 12, 24, 24), Blanc, 2);
            }
            if (enChoix) Coche(d, new Point(cadre.X + 22, cadre.Y + 22));
            if (nom == null)
            {
                nom = Ecrire(Fichier.NomCourt, 16, FontWeights.SemiBold, Encre, r.Width - 24, 2);
                detail = Ecrire(Fichiers.Detail(Fichier, DateTime.Now), 14, FontWeights.Normal, Doux, r.Width - 24);
            }
            d.DrawText(nom, new Point(r.X + 12, cadre.Bottom + 9));
            d.DrawText(detail, new Point(r.X + 12, r.Bottom - 9 - detail.Height));
        }

        private void EnLigne(DrawingContext d, Rect r)
        {
            var gauche = r.X + 12;
            if (enChoix) { Coche(d, new Point(gauche + 15, r.Y + r.Height / 2)); gauche += 42; }
            var cadre = new Rect(gauche, r.Y + (r.Height - 42) / 2, 42, 42);
            if (vue == null) Icone(d, cadre, 42, 1.9); else Image(d, cadre, 10);
            // Les colonnes de l'Explorateur : nom, genre, taille, date.
            double colonne = Math.Min(150, r.Width * .17), fin = r.Right - 16, ouTaille = fin - colonne * 2, ouSorte = ouTaille - colonne;
            if (nom == null)
            {
                nom = Ecrire(Fichier.Nom, 17, FontWeights.SemiBold, Encre, ouSorte - gauche - 68);
                sorte = Ecrire(Fichier.Ou.Length > 0 ? Fichier.Ou : Fichiers.Sorte(Fichier), 15, FontWeights.Normal, Doux, colonne - 14);
                taille = Ecrire(Fichier.EstDossier ? "" : Fichiers.Poids(Fichier.Octets), 15, FontWeights.Normal, Doux, colonne - 14);
                detail = Ecrire(Fichiers.Quand(Fichier.Date, DateTime.Now), 15, FontWeights.Normal, Doux, colonne);
            }
            double Y(FormattedText t) => r.Y + (r.Height - t.Height) / 2;
            d.DrawText(nom, new Point(gauche + 56, Y(nom)));
            d.DrawText(sorte, new Point(ouSorte, Y(sorte)));
            d.DrawText(taille, new Point(ouTaille, Y(taille)));
            d.DrawText(detail, new Point(fin - colonne, Y(detail)));
        }
    }
}
