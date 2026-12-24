using System.Collections.Generic;
using System.Runtime.Serialization;

namespace Taniere.Core
{
    /// <summary>Un bouton de l'accueil : un jeu ou un outil.</summary>
    [DataContract]
    public sealed class Entree
    {
        public Entree() => ParDefaut();

        [DataMember] public string Nom { get; set; }
        [DataMember] public bool EstJeu { get; set; }
        /// <summary>app:ID, steam:ID, epic:ID, ubisoft:ID, riot:PRODUIT:BRANCHE, amazon:ID, web:URL, dossier:CHEMIN ou fichier:CHEMIN.</summary>
        [DataMember] public string Cible { get; set; }
        /// <summary>Nom d'une icône dessinée, ou vide pour l'icône d'origine du logiciel.</summary>
        [DataMember] public string Icone { get; set; }
        [DataMember] public int Couleur { get; set; }
        /// <summary>Mémoire libre conseillée avant de lancer, en Go (0 : valeur habituelle).</summary>
        [DataMember] public double MemoireConseillee { get; set; }
        /// <summary>Noms des programmes, sans .exe, qui indiquent que l'entrée est ouverte.</summary>
        [DataMember] public List<string> Processus { get; set; }
        /// <summary>Image choisie par la personne, ou vide.</summary>
        [DataMember] public string Image { get; set; }
        /// <summary>Fichier .exe du jeu quand la boutique le donne : sert à son icône, et à voir s'il est ouvert.</summary>
        [DataMember] public string Programme { get; set; }
        [DataMember] public long TempsSecondes { get; set; }
        /// <summary>Dernier jour de jeu, au format 2026-12-22, ou vide.</summary>
        [DataMember] public string DernierJeu { get; set; }
        /// <summary>« Passer par Windows » : ce jeu a besoin du bureau habituel, Tanière le lui rend et s'efface.</summary>
        [DataMember] public bool ParWindows { get; set; }

        public bool EstWeb => Cible.StartsWith("web:");
        /// <summary>Les applis du Microsoft Store ont un « ! » dans leur identifiant. Elles ont besoin du bureau Windows.</summary>
        public bool EstDuStore => Cible.StartsWith("app:") && Cible.IndexOf('!') > 0;

        private void ParDefaut()
        {
            Nom = Cible = Icone = Image = Programme = DernierJeu = "";
            Processus = new List<string>();
        }

        // Un fichier écrit par une ancienne version n'a pas toutes les lignes : on part des valeurs habituelles.
        [OnDeserializing] private void Avant(StreamingContext c) => ParDefaut();

        [OnDeserialized]
        private void Apres(StreamingContext c)
        {
            Nom = Nom ?? "";
            Cible = Cible ?? "";
            Icone = Icone ?? "";
            Image = Image ?? "";
            Programme = Programme ?? "";
            DernierJeu = DernierJeu ?? "";
            Processus = Processus ?? new List<string>();
        }
    }

    /// <summary>Un logiciel installé, tel que Windows ou une boutique de jeux le présente.</summary>
    public sealed class AppInstallee
    {
        public string Nom = "";
        public string Cible = "";
        /// <summary>Date du dernier lancement selon la boutique, en secondes Unix (0 : inconnue).</summary>
        public long DernierLancement;
        /// <summary>Vrai pour un jeu trouvé dans une boutique ou chez un éditeur de jeux.</summary>
        public bool Boutique;
        /// <summary>Vrai pour un programme que Windows a déjà vu tourner comme un jeu.</summary>
        public bool DejaJoue;
        public bool EstJeu => Boutique || DejaJoue;
        /// <summary>Chemin du .exe quand la boutique le donne.</summary>
        public string Programme = "";
    }
}
