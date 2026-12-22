using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;

namespace Taniere.Core
{
    /// <summary>Un réglage de Windows que Tanière a modifié, avec de quoi le remettre exactement comme avant.</summary>
    [DataContract]
    public sealed class Changement
    {
        [DataMember] public string Quoi { get; set; }
        [DataMember] public string Quand { get; set; }
        [DataMember] public string Cle { get; set; }
        [DataMember] public string Valeur { get; set; }
        /// <summary>Contenu d'origine, ou null si la valeur n'existait pas.</summary>
        [DataMember] public string Avant { get; set; }
    }

    [DataContract]
    public sealed class Reglages
    {
        public Reglages() => ParDefaut();

        [DataMember] public List<Entree> Entrees { get; set; }
        [DataMember] public bool VerifierAvantJeu { get; set; }
        [DataMember] public bool PrevenirMemoire { get; set; }
        [DataMember] public bool CompterTemps { get; set; }
        /// <summary>0 : normal, 1 : grand, 2 : très grand.</summary>
        [DataMember] public int TailleTexte { get; set; }
        /// <summary>Programmes à arrêter quand on lance un jeu.</summary>
        [DataMember] public List<string> ArreterAvantJeu { get; set; }
        [DataMember] public bool RouvrirApres { get; set; }
        [DataMember] public bool CouperBureau { get; set; }
        [DataMember] public bool Accueilli { get; set; }
        /// <summary>Vrai une fois les boutiques de jeux fouillées. La toute première version ne savait pas le faire.</summary>
        [DataMember] public bool JeuxCherches { get; set; }
        /// <summary>Dossiers ajoutés à la page Fichiers, comme ceux du NAS.</summary>
        [DataMember] public List<Endroit> Endroits { get; set; }
        [DataMember] public List<Changement> Changements { get; set; }

        private void ParDefaut()
        {
            Entrees = new List<Entree>();
            ArreterAvantJeu = new List<string>();
            Endroits = new List<Endroit>();
            Changements = new List<Changement>();
            VerifierAvantJeu = PrevenirMemoire = CompterTemps = RouvrirApres = true;
            TailleTexte = 1;
        }

        [OnDeserializing] private void Avant(StreamingContext c) => ParDefaut();

        [OnDeserialized]
        private void Apres(StreamingContext c)
        {
            Entrees = (Entrees ?? new List<Entree>()).Where(e => e != null).ToList();
            ArreterAvantJeu = (ArreterAvantJeu ?? new List<string>()).Where(p => !string.IsNullOrEmpty(p)).ToList();
            Endroits = (Endroits ?? new List<Endroit>()).Where(x => x != null && !string.IsNullOrEmpty(x.Chemin) && !string.IsNullOrEmpty(x.Nom)).ToList();
            Changements = (Changements ?? new List<Changement>()).Where(x => x != null && !string.IsNullOrEmpty(x.Cle) && x.Valeur != null).ToList();
            TailleTexte = Math.Max(0, Math.Min(2, TailleTexte));
        }

        /// <summary>
        /// Garde la trace d'un réglage modifié. La valeur d'origine est celle du tout premier changement ;
        /// revenir à cette valeur efface la ligne, puisqu'il n'y a plus rien à remettre.
        /// </summary>
        public void Noter(string quoi, string cle, string valeur, string avant, string apres, DateTime quand)
        {
            var c = Changements.FirstOrDefault(x => x.Cle == cle && x.Valeur == valeur);
            if (c == null)
            {
                if (avant == apres) return;
                Changements.Add(c = new Changement { Cle = cle, Valeur = valeur, Avant = avant });
            }
            else if (c.Avant == apres)
            {
                Changements.Remove(c);
                return;
            }
            c.Quoi = quoi;
            c.Quand = quand.ToString("yyyy-MM-dd");
        }

        /// <summary>Rend null si le fichier n'existe pas ou est abîmé (il est alors mis de côté, pas effacé).</summary>
        public static Reglages Lire(string chemin)
        {
            if (!File.Exists(chemin)) return null;
            try
            {
                using (var f = File.OpenRead(chemin))
                    return (Reglages)new DataContractJsonSerializer(typeof(Reglages)).ReadObject(f) ?? throw new SerializationException();
            }
            catch (Exception e) when (e is SerializationException || e is FormatException || e is InvalidCastException)
            {
                File.Copy(chemin, chemin + ".abime", true);
                return null;
            }
        }

        /// <summary>Écrit à côté puis remplace, pour ne jamais laisser un fichier à moitié écrit.</summary>
        public void Ecrire(string chemin)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(chemin));
            var tmp = chemin + ".tmp";
            using (var f = File.Create(tmp))
                new DataContractJsonSerializer(typeof(Reglages)).WriteObject(f, this);
            if (File.Exists(chemin)) File.Replace(tmp, chemin, null);
            else File.Move(tmp, chemin);
        }
    }
}
