using System;
using System.Windows;
using Taniere.Core;
using Taniere.Systeme;

namespace Taniere.Interface
{
    internal sealed partial class Fenetre
    {
        /// <summary>Ramène Tanière devant.</summary>
        public void Revenir()
        {
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Maximized;
            Activate();
            Aller("Accueil");
        }

        /// <summary>Au tout premier lancement : cherche les jeux et les outils déjà installés.</summary>
        public async void Composer()
        {
            Annoncer("Je cherche tes jeux et tes outils…");
            try
            {
                Reglages.Entrees = Catalogue.Composer(await Logiciels.Installes());
            }
            catch (Exception e)
            {
                Journal.Noter("Premier lancement", e);
                Reglages.Entrees = Catalogue.Composer(new AppInstallee[0]);
            }
            Enregistrer();
            Redessiner();
        }
    }
}
