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
        /// <summary>Les couleurs sombres au lieu des couleurs pastel.</summary>
        [DataMember] public bool Nuit { get; set; }
        /// <summary>Pendant un jeu, l'ordinateur branché tourne à pleine puissance.</summary>
        [DataMember] public bool PleinePuissance { get; set; }
        /// <summary>La puissance d'avant le jeu en cours, ou vide. Encore là au départ : le PC s'est éteint au milieu d'une partie.</summary>
        [DataMember] public string PuissanceAvant { get; set; }
        /// <summary>La bulle de l'assistant, en bas à droite.</summary>
        [DataMember] public bool Assistant { get; set; }
        /// <summary>Faux : l'assistant ne répond qu'avec ce qu'il sait déjà, sans rien envoyer.</summary>
        [DataMember] public bool AssistantEnLigne { get; set; }
        /// <summary>Un numéro tiré au hasard, qui sert seulement à compter les questions de ce PC.</summary>
        [DataMember] public string Appareil { get; set; }
        /// <summary>Les conseils déjà montrés, pour ne jamais les répéter.</summary>
        [DataMember] public List<string> ConseilsVus { get; set; }
        /// <summary>Les fichiers en lignes plutôt qu'en grandes images.</summary>
        [DataMember] public bool FichiersEnListe { get; set; }
        /// <summary>nom, date, taille ou genre.</summary>
        [DataMember] public string TriFichiers { get; set; }
        [DataMember] public bool FichiersCaches { get; set; }
        /// <summary>Ce que la dernière mise à jour a déjà complété dans ce fichier. Absent avant la version 0.3.</summary>
        [DataMember] public int Etape { get; set; }

        private void ParDefaut()
        {
            Entrees = new List<Entree>();
            ArreterAvantJeu = new List<string>();
            Endroits = new List<Endroit>();
            Changements = new List<Changement>();
            ConseilsVus = new List<string>();
            VerifierAvantJeu = PrevenirMemoire = CompterTemps = RouvrirApres = PleinePuissance = Assistant = AssistantEnLigne = true;
            Appareil = PuissanceAvant = "";
            TriFichiers = "nom";
            TailleTexte = 1;
        }

        public static readonly string[] Tris = { "nom", "date", "taille", "genre" };

        [OnDeserializing] private void Avant(StreamingContext c) => ParDefaut();

        [OnDeserialized]
        private void Apres(StreamingContext c)
        {
            Entrees = (Entrees ?? new List<Entree>()).Where(e => e != null).ToList();
            ArreterAvantJeu = (ArreterAvantJeu ?? new List<string>()).Where(p => !string.IsNullOrEmpty(p)).ToList();
            Endroits = (Endroits ?? new List<Endroit>()).Where(x => x != null && !string.IsNullOrEmpty(x.Chemin) && !string.IsNullOrEmpty(x.Nom)).ToList();
            Changements = (Changements ?? new List<Changement>()).Where(x => x != null && !string.IsNullOrEmpty(x.Cle) && x.Valeur != null).ToList();
            ConseilsVus = (ConseilsVus ?? new List<string>()).Where(x => !string.IsNullOrEmpty(x)).Distinct().ToList();
            TailleTexte = Math.Max(0, Math.Min(2, TailleTexte));
            Appareil = Appareil ?? "";
            PuissanceAvant = PuissanceAvant ?? "";
            if (!Tris.Contains(TriFichiers)) TriFichiers = Tris[0];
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
