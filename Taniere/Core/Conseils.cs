using System;
using System.Collections.Generic;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>Le conseil le plus utile pour ce PC, et un seul. On ne pousse pas à la dépense quand ce n'est pas nécessaire.</summary>
    public static class Conseils
    {
        /// <summary>Les cartes Intel, AMD et NVIDIA branchées dans le PC. Les écrans virtuels et les adaptateurs USB ne comptent pas.</summary>
        public static int CartesReelles(IEnumerable<string> identifiants) =>
            identifiants.Count(i => i != null && new[] { "VEN_8086", "VEN_1002", "VEN_10DE" }.Any(v => i.StartsWith(@"PCI\" + v, StringComparison.OrdinalIgnoreCase)));

        public static string Pour(int memoireGo, int barrettes, int places, bool disqueAPlateau, double disqueLibreGo)
        {
            if (disqueAPlateau) return "Ton disque est un ancien modèle à plateau. Le remplacer par un SSD est ce qui accélérera le plus ce PC.";
            if (disqueLibreGo < 20) return "Il reste peu de place sur le disque. Windows ralentit quand il est presque plein : passe par Alléger, puis Ménage.";
            if (memoireGo <= 8 && barrettes > 0 && places > barrettes) return "Il y a une place libre pour ajouter de la mémoire : c’est l’amélioration la plus utile pour jouer.";
            if (memoireGo <= 8) return "Avec " + memoireGo + " Go, ferme le navigateur avant un gros jeu : c’est lui qui prend le plus de place.";
            return "Rien à changer : ce PC a ce qu’il faut.";
        }
    }
}
