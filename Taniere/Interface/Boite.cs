using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>La petite fenêtre de désinstallation, ouverte par « Applications installées » ou par les Réglages.</summary>
    internal sealed class Boite : Window
    {
        private readonly CheckBox garder;

        public Boite()
        {
            Title = "Désinstaller Tanière";
            Width = 620;
            SizeToContent = SizeToContent.Height;
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            Background = Fond;
            FontFamily = Police;
            UseLayoutRounding = true;
            UnCoupALaFois(this);
            garder = UneFois(new CheckBox { Content = Texte("Garder mes boutons, au cas où je la réinstalle", 17, FontWeights.SemiBold), Height = 50, VerticalContentAlignment = VerticalAlignment.Center, Foreground = Encre, Cursor = Cursors.Hand, FocusVisualStyle = null, Template = GabaritCase() });
            Montrer("Désinstaller Tanière ?", "Les réglages de Windows qu’elle a changés reviennent comme avant. Tes jeux, tes logiciels et tes fichiers ne bougent pas.", garder,
                BoutonTexte("Annuler", false, Close, 54), BoutonTexte("Désinstaller", true, Faire, 54));
        }

        private void Montrer(string titre, string texte, UIElement milieu, params Button[] boutons)
        {
            var t = Texte(titre, 28, FontWeights.ExtraBold);
            t.TextWrapping = TextWrapping.Wrap;
            var bas = Rangee(12, boutons);
            bas.HorizontalAlignment = HorizontalAlignment.Right;
            Content = Place(milieu == null ? Colonne(18, t, Paragraphe(texte, 17), bas) : Colonne(18, t, Paragraphe(texte, 17), milieu, bas), 30, 26, 30, 28);
            boutons.Last().Loaded += (s, _) => ((Button)s).Focus();
        }

        private void Faire()
        {
            var autre = Installation.Autre(out _);
            if (autre != IntPtr.Zero && !Installation.FermerAutre(autre))
            {
                Montrer("Tanière est encore ouverte", "Ferme-la, puis recommence.", null, BoutonTexte("D’accord", true, Close, 54));
                return;
            }
            var restes = Installation.Desinstaller(garder.IsChecked == true);
            Montrer("C’est fait", restes.Count == 0 ? "Tanière est désinstallée et Windows est comme avant." : "Tanière est désinstallée, mais Windows a refusé de toucher à : " + string.Join(", ", restes) + ".", null, BoutonTexte("Fermer", true, Close, 54));
        }
    }
}
