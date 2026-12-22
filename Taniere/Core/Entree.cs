using System.Collections.Generic;
using System.Runtime.Serialization;

namespace Taniere.Core
{
    /// <summary>Un bouton de l'accueil : un jeu ou un outil.</summary>
    [DataContract]
    public sealed class Entree
    {
        [DataMember] public string Nom { get; set; } = "";
        [DataMember] public bool EstJeu { get; set; }
        /// <summary>app:ID, steam:ID, web:URL, dossier:CHEMIN ou fichier:CHEMIN.</summary>
        [DataMember] public string Cible { get; set; } = "";
        /// <summary>Nom d'une icône dessinée, ou vide pour l'icône d'origine du logiciel.</summary>
        [DataMember] public string Icone { get; set; } = "";
        [DataMember] public int Couleur { get; set; }
        /// <summary>Mémoire libre conseillée avant de lancer, en Go (0 : valeur habituelle).</summary>
        [DataMember] public double MemoireConseillee { get; set; }
        /// <summary>Noms des programmes, sans .exe, qui indiquent que l'entrée est ouverte.</summary>
        [DataMember] public List<string> Processus { get; set; } = new List<string>();
    }

    /// <summary>Un logiciel installé, tel que Windows le présente.</summary>
    public sealed class AppInstallee
    {
        public string Nom = "";
        public string Cible = "";
    }
}
