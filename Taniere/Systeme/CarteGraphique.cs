using System;
using System.Linq;
using System.Threading.Tasks;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Beaucoup de portables ont deux cartes graphiques, et Windows fait parfois tourner un jeu sur la plus faible.
    /// C'est le réglage « Écran, puis Graphismes » de Windows, jeu par jeu. Il compte à partir du lancement suivant.
    /// </summary>
    internal static class CarteGraphique
    {
        private const string Cle = @"Software\Microsoft\DirectX\UserGpuPreferences", Choix = "GpuPreference=", Forte = Choix + "2;";
        private static Task<bool> lecture;

        /// <summary>Vrai s'il y a le choix entre deux vraies cartes. Lu une seule fois, derrière, et seulement quand on en a besoin.</summary>
        public static Task<bool> AuChoix() => lecture ?? (lecture = Ordinateur.Exemple ? Task.FromResult(false) : Task.Run(() => Conseils.CartesReelles(CePC.Cartes()) > 1));

        public static void Preferer(string jeu, string programme)
        {
            var avant = Registre.Lire(Cle, programme) ?? "s:";
            if (!avant.StartsWith("s:") || avant.Contains(Choix)) return; // la personne a déjà choisi
            Registre.Ecrire("Carte graphique puissante pour " + jeu, Cle, programme, avant + (avant.Length == 2 || avant.EndsWith(";") ? "" : ";") + Forte);
        }

        /// <summary>Laisse de nouveau Windows choisir, pour tous les jeux réglés par Tanière.</summary>
        public static void Rendre(Reglages r)
        {
            foreach (var c in r.Changements.Where(c => c.Cle == Cle).ToList()) Registre.Remettre(c.Cle, c.Valeur);
        }
    }
}
