using System;
using System.Runtime.InteropServices;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Le curseur « Mode d'alimentation » de Windows, mis au maximum le temps d'un jeu, seulement sur secteur.
    /// La position d'avant est notée dans les réglages : elle est remise à la fin du jeu, ou au prochain départ si le PC s'est éteint au milieu.
    /// </summary>
    internal static class Puissance
    {
        private static readonly Guid Maximum = new Guid("ded574b5-45a0-4f42-8737-46345c09c238");

        [DllImport("powrprof.dll", EntryPoint = "PowerGetEffectiveOverlayScheme")] private static extern int Lire(out Guid mode);
        [DllImport("powrprof.dll", EntryPoint = "PowerSetActiveOverlayScheme")] private static extern int Regler(Guid mode);

        /// <summary>Rend faux si ce PC n'a pas ce curseur, ou s'il est déjà au maximum.</summary>
        public static bool Monter(Reglages r)
        {
            if (!r.PleinePuissance || r.PuissanceAvant.Length > 0 || Ordinateur.Exemple) return false;
            if (Batterie.Lire(out _, out var branche) && !branche) return false;
            try
            {
                if (Lire(out var avant) != 0 || avant == Maximum || Regler(Maximum) != 0) return false;
                r.PuissanceAvant = avant.ToString();
                return true;
            }
            catch (Exception e) when (e is EntryPointNotFoundException || e is DllNotFoundException) { return false; }
        }

        /// <summary>Rend vrai si quelque chose a été remis.</summary>
        public static bool Rendre(Reglages r)
        {
            if (r.PuissanceAvant.Length == 0) return false;
            // Changé à la main pendant la partie : ce choix-là reste.
            try { if (Guid.TryParse(r.PuissanceAvant, out var avant) && Lire(out var actuel) == 0 && actuel == Maximum) Regler(avant); }
            catch (Exception e) when (e is EntryPointNotFoundException || e is DllNotFoundException) { }
            r.PuissanceAvant = "";
            return true;
        }
    }
}
