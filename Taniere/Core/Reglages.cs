using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;

namespace Taniere.Core
{
    [DataContract]
    public sealed class Reglages
    {
        [DataMember] public List<Entree> Entrees { get; set; } = new List<Entree>();
        [DataMember] public bool VerifierAvantJeu { get; set; } = true;
        [DataMember] public bool PrevenirMemoire { get; set; } = true;
        /// <summary>0 : normal, 1 : grand, 2 : très grand.</summary>
        [DataMember] public int TailleTexte { get; set; } = 1;

        /// <summary>Rend null si le fichier n'existe pas ou est abîmé (il est alors mis de côté, pas effacé).</summary>
        public static Reglages Lire(string chemin)
        {
            if (!File.Exists(chemin)) return null;
            try
            {
                using (var f = File.OpenRead(chemin))
                {
                    var r = (Reglages)new DataContractJsonSerializer(typeof(Reglages)).ReadObject(f);
                    if (r == null || r.Entrees == null) throw new SerializationException();
                    foreach (var e in r.Entrees) if (e.Processus == null) e.Processus = new List<string>();
                    r.TailleTexte = Math.Max(0, Math.Min(2, r.TailleTexte));
                    return r;
                }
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
