using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using Taniere.Core;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Un clic sur l'heure : la date, le mois et les notifications, comme sous l'horloge de Windows.</summary>
    internal sealed partial class Fenetre
    {
        private void MontrerCalendrier()
        {
            const double HauteurJour = 46;
            var mois = DateTime.Today;
            var nom = Texte("", 22, Demi);
            var jours = new UniformGrid { Columns = 7, VerticalAlignment = VerticalAlignment.Top };

            Border Case(string t, FontWeight poids, Brush encre, Brush fond)
            {
                var x = Texte(t, 19, poids, encre);
                x.HorizontalAlignment = HorizontalAlignment.Center;
                return new Border { Height = HauteurJour, Background = fond, CornerRadius = new CornerRadius(15), Child = x };
            }
            void Montrer(int pas)
            {
                mois = mois.AddMonths(pas);
                nom.Text = Temps.NomDuMois(mois);
                jours.Children.Clear();
                foreach (var j in new[] { "lun", "mar", "mer", "jeu", "ven", "sam", "dim" }) jours.Children.Add(Case(j, Demi, Doux, Rien));
                foreach (var d in Temps.Semaines(mois))
                {
                    var ici = d == DateTime.Today;
                    jours.Children.Add(Case(d.Day.ToString(), ici ? Gras : Normal, ici ? SurPrincipal : d.Month == mois.Month ? Encre : Gris, ici ? Principal : Rien));
                }
            }
            Button Fleche(string icone, string dit, int pas)
            {
                var b = Bouton(Icones.Creer(icone, 24, Encre), Panneau, 18, () => Montrer(pas), dit);
                b.Width = 62;
                b.Height = 50;
                return b;
            }
            Montrer(0);
            var tete = Colonnes("* a 10 a", nom, Fleche("versgauche", "Mois d’avant", -1), new Border(), Fleche("versdroite", "Mois d’après", 1));
            // La place de six semaines : les flèches ne bougent pas sous la souris d'un mois à l'autre.
            var corps = Colonne(12, tete, new Border { Height = 7 * HauteurJour, Child = jours });
            Demander(Temps.EnToutesLettres(DateTime.Now), corps, 640,
                BoutonTexte("Notifications", false, () => { FermerQuestion(); Vers("ms-actioncenter:"); }), null, new[] { BoutonTexte("Fermer", true, FermerQuestion) });
        }
    }
}
