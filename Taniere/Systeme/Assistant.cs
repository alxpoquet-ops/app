using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Pose à l'IA du site de la famille les questions que Filou ne sait pas traiter seul.
    /// Il ne part que la question, les derniers messages échangés et le nom de la page.
    /// </summary>
    internal static class Assistant
    {
        [DataContract]
        private sealed class Demande
        {
            [DataMember(Name = "question")] public string Question { get; set; }
            [DataMember(Name = "page")] public string Page { get; set; }
            [DataMember(Name = "appareil")] public string Appareil { get; set; }
            [DataMember(Name = "avant")] public List<Echange> Avant { get; set; }
        }

        [DataContract]
        public sealed class Echange
        {
            [DataMember(Name = "q")] public string Question { get; set; }
            [DataMember(Name = "r")] public string Reponse { get; set; }
        }

        [DataContract]
        private sealed class Retour
        {
            [DataMember(Name = "reponse")] public string Reponse { get; set; }
            [DataMember(Name = "gestes")] public List<string> Gestes { get; set; }
        }

        public sealed class Reponse
        {
            public string Texte;
            public List<Aide.Geste> Gestes = new List<Aide.Geste>();
            /// <summary>Faux si le texte explique seulement pourquoi il n'y a pas de réponse.</summary>
            public bool Bonne;
        }

        private const string Debut = "TANIERE-FILOU:", Fin = ":FIN";
        private static bool cherchee;
        private static Uri adresse;
        private static string cle;
        private static HttpClient client;

        /// <summary>L'adresse du site et sa clé sont ajoutées à la fin du programme remis à la famille : elles ne sont pas dans son code, qui est public.</summary>
        public static bool Relie
        {
            get
            {
                if (cherchee) return cle != null;
                cherchee = true;
                try
                {
                    using (var f = new FileStream(Assembly.GetExecutingAssembly().Location, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                    {
                        var bout = new byte[Math.Min(1024, f.Length)];
                        f.Seek(-bout.Length, SeekOrigin.End);
                        var lus = f.Read(bout, 0, bout.Length);
                        var t = Encoding.ASCII.GetString(bout, 0, lus);
                        int a = t.LastIndexOf(Debut, StringComparison.Ordinal), b = t.LastIndexOf(Fin, StringComparison.Ordinal);
                        if (a < 0 || b < a) return false;
                        var p = Encoding.UTF8.GetString(Convert.FromBase64String(t.Substring(a + Debut.Length, b - a - Debut.Length))).Split('|');
                        // Une question ne voyage que chiffrée, sauf vers ce PC pendant les essais.
                        if (p.Length != 2 || !Uri.TryCreate(p[0], UriKind.Absolute, out adresse) || (adresse.Scheme != "https" && !adresse.IsLoopback)) return false;
                        cle = p[1];
                    }
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is FormatException || e is ArgumentException) { Journal.Noter("Lien de Filou illisible", e); }
                return cle != null;
            }
        }

        public static async Task<Reponse> Demander(string question, string page, IEnumerable<Echange> avant, string appareil, CancellationToken arret)
        {
            Reponse Raté(string t) => new Reponse { Texte = t };
            if (!Relie) return Raté("Celle-là, je ne la connais pas encore. Essaie avec d’autres mots, ou demande à Claude.");
            if (client == null)
            {
                client = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
                client.DefaultRequestHeaders.Add("X-Taniere", cle);
                client.DefaultRequestHeaders.ExpectContinue = false; // sinon chaque question commence par un aller-retour pour rien
                // Le pare-feu de l'hébergeur veut savoir à qui il a affaire : le programme, sa version, son Windows.
                var w = Environment.OSVersion.Version;
                client.DefaultRequestHeaders.UserAgent.ParseAdd("Taniere/" + Assembly.GetExecutingAssembly().GetName().Version.ToString(3) + " (Windows NT " + w.Major + "." + w.Minor + "; Win64; x64)");
            }
            try
            {
                var corps = new ByteArrayContent(Ecrire(new Demande { Question = question, Page = page, Appareil = appareil, Avant = avant.ToList() }));
                corps.Headers.Add("Content-Type", "application/json; charset=utf-8");
                using (var r = await client.PostAsync(adresse, corps, arret))
                {
                    if ((int)r.StatusCode == 429) return Raté("J’ai beaucoup répondu aujourd’hui ! Reviens un peu plus tard, ou demande à Claude.");
                    // Une page web au lieu d'une réponse : ce n'est pas le site qui parle, mais le pare-feu de son hébergeur.
                    var arrete = r.Content.Headers.ContentType?.MediaType == "text/html";
                    if (arrete || !r.IsSuccessStatusCode)
                    {
                        Journal.Noter("Filou : le site répond " + (int)r.StatusCode + (arrete ? ", par la voix de son pare-feu (cPanel, Tiger Protect)" : ""));
                        return Raté(arrete ? "Le pare-feu du site de la famille m’a pris pour un robot. Réessaie plus tard. Si ça recommence toujours, il faut autoriser ta box dans les réglages du site."
                            : r.StatusCode == HttpStatusCode.Forbidden || r.StatusCode == HttpStatusCode.Unauthorized ? "Le site de la famille ne me reconnaît plus. Il faut sûrement une version plus récente de Tanière."
                            : "Le site de la famille ne répond pas bien. Réessaie dans un moment.");
                    }
                    var lu = Lire(await r.Content.ReadAsByteArrayAsync());
                    if (lu == null || string.IsNullOrWhiteSpace(lu.Reponse)) return Raté("Je n’ai pas trouvé les mots. Pose ta question autrement ?");
                    return new Reponse { Texte = lu.Reponse.Trim(), Gestes = Aide.GestesDe(lu.Gestes), Bonne = true };
                }
            }
            catch (Exception e) when (e is HttpRequestException || e is OperationCanceledException || e is IOException || e is SerializationException || e is WebException)
            {
                if (!arret.IsCancellationRequested) Journal.Noter("Filou n’a pas pu joindre le site", e);
                return Raté("Je n’arrive pas à joindre internet. Je peux quand même t’aider pour ton PC, tes jeux et tes fichiers.");
            }
        }

        private static byte[] Ecrire(Demande d)
        {
            using (var m = new MemoryStream())
            {
                new DataContractJsonSerializer(typeof(Demande)).WriteObject(m, d);
                return m.ToArray();
            }
        }

        private static Retour Lire(byte[] o)
        {
            using (var m = new MemoryStream(o)) return new DataContractJsonSerializer(typeof(Retour)).ReadObject(m) as Retour;
        }
    }
}
