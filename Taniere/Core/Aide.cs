using System;
using System.Collections.Generic;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>Ce que Filou sait répondre tout seul : tout de suite, sans internet et sans rien coûter.</summary>
    public static partial class Aide
    {
        /// <summary>Une réponse toute prête. « Mots » : ce qui la fait reconnaître ; « + » devant les plus parlants, « ! » devant celui qui suffit.</summary>
        public sealed class Fiche
        {
            public string Question, Mots, Reponse;
            public string[] Actions;
            /// <summary>Le nom du bouton à entourer quand la page s'ouvre, ou null.</summary>
            public string Montre;
        }

        /// <summary>Un bouton que Filou peut proposer. La liste est fermée : rien d'autre n'est jamais exécuté, même si le site le demandait.</summary>
        public sealed class Geste
        {
            public string Code, Nom, Icone;
        }

        public static readonly Geste[] Gestes =
        {
            G("page:accueil", "Aller à l’accueil", "manette"), G("page:applis", "Voir toutes les applis", "grille"), G("page:ouvert", "Voir ce qui est ouvert", "ecran"),
            G("page:fichiers", "Ouvrir mes fichiers", "dossier"), G("page:alleger", "Ouvrir Alléger", "plume"), G("page:reglages", "Ouvrir les réglages", "reglages"),
            G("fichiers:pc", "Voir les disques", "disque"), G("fichiers:telechargements", "Voir les téléchargements", "telecharger"), G("fichiers:recents", "Voir les fichiers récents", "horloge"),
            G("fichiers:corbeille", "Ouvrir la corbeille", "corbeille"), G("fichiers:endroit", "Ajouter un endroit", "plus"),
            G("alleger:allumage", "Voir ce qui démarre", "eclair"), G("alleger:moment", "Voir ce qui tourne", "activite"), G("alleger:jeu", "Régler l’avant-jeu", "manette"), G("alleger:menage", "Faire le ménage", "disque"),
            G("reglages:pc", "Son, lumière, texte", "reglages"), G("reglages:windows", "Réglages de Windows", "ecran"), G("reglages:taniere", "Réglages de Tanière", "reglages"),
            G("windows:wifi", "Choisir le Wi-Fi", "wifi"), G("windows:bluetooth", "Ouvrir Bluetooth", "casque"), G("windows:son", "Réglages du son", "son"), G("windows:ecran", "Réglages de l’écran", "ecran"),
            G("windows:imprimantes", "Voir les imprimantes", "imprimante"), G("windows:misesajour", "Voir les mises à jour", "tourner"), G("windows:souris", "Régler la souris", "souris"), G("windows:clavier", "Régler le clavier", "clavier"),
            G("windows:heure", "Régler l’heure", "horloge"), G("windows:compte", "Compte et code PIN", "personne"), G("windows:desinstaller", "Liste des logiciels", "grille"), G("windows:pardefaut", "Applis par défaut", "grille"),
            G("windows:batterie", "Réglages de la batterie", "batterie"), G("windows:notifications", "Régler les notifications", "cloche"), G("windows:protection", "Sécurité de Windows", "confiance"), G("windows:manettes", "Essayer la manette", "manette"),
            G("windows:micro", "Autoriser le micro", "son"),
            G("faire:place", "Faire de la place", "plume"), G("faire:chercher", "Chercher", "loupe"), G("faire:ajouterjeu", "Ajouter un jeu", "plus"), G("faire:ajouteroutil", "Ajouter un outil", "plus"),
            G("faire:installer", "Installer une appli", "telecharger"), G("faire:bureau", "Aller au bureau de Windows", "ecran"), G("faire:gestionnaire", "Gestionnaire des tâches", "activite"),
            G("faire:nuit", "Changer jour ou nuit", "lune"), G("faire:calendrier", "Voir le calendrier", "horloge"), G("faire:eteindre", "Éteindre le PC", "arret"), G("faire:redemarrer", "Redémarrer le PC", "tourner"), G("faire:claude", "En parler avec Claude", "bulle"), G("faire:capture", "Capturer l’écran", "appareil")
        };

        private static Geste G(string code, string nom, string icone) => new Geste { Code = code, Nom = nom, Icone = icone };

        /// <summary>Les gestes connus parmi ces codes, trois au plus. Un code inconnu est simplement oublié.</summary>
        public static List<Geste> GestesDe(IEnumerable<string> codes) =>
            (codes ?? new string[0]).Select(c => Gestes.FirstOrDefault(g => g.Code == (c ?? "").Trim())).Where(g => g != null).Distinct().Take(3).ToList();

        // ---- Reconnaître une question

        private static readonly HashSet<string> Vides = new HashSet<string>(("a ai as au aux avec c ca ce cela ces cet cette comment d dans de des du elle elles en est et eu faire fais fait faut il ils j je l la le les leur lui m ma mais me mes moi mon n ne nous on ou par peut peux possible pour pourquoi puis qu quand que quel quelle quels quelles qui quoi s sa se ses si son sont stp sur svp t ta te tes toi ton tout toute tu un une va vais veut veux vous y j'aimerais voudrais aimerais aide aider aidez bonjour salut coucou merci filou tanierre taniere pc ordi ordinateur").Split(' '));

        /// <summary>Les mots qui comptent, sans accents ni pluriels.</summary>
        public static List<string> MotsDe(string t)
        {
            var mots = Catalogue.Simplifier(t ?? "").Replace("wi-fi", "wifi").Replace("wi fi", "wifi").Replace("haut-parleur", "hautparleur").Split(" -:.,;!?_'’\"()/\\«»+\n\r\t".ToCharArray(), StringSplitOptions.RemoveEmptyEntries);
            // « son » veut dire deux choses : « le son » compte, « son nom » non.
            var l = new List<string>();
            for (var i = 0; i < mots.Length; i++)
                if (!Vides.Contains(mots[i]) || (mots[i] == "son" && (i == 0 || i == mots.Length - 1 || new[] { "le", "de", "du", "pas", "un", "mon", "plus" }.Contains(mots[i - 1])))) l.Add(Racine(mots[i]));
            return l;
        }

        /// <summary>« photos », « photo » ; « ouvrir », « ouvre » ; « installation », « installer » : assez pour comparer.</summary>
        private static string Racine(string m)
        {
            foreach (var fin in new[] { "ations", "ation", "ements", "ement", "ees", "ee", "ers", "er", "ez", "es", "ent", "ir", "re", "s", "x", "e", "t" })
                if (m.Length - fin.Length >= 4 && m.EndsWith(fin, StringComparison.Ordinal)) return m.Substring(0, m.Length - fin.Length);
            return m;
        }

        private static bool Pareils(string a, string b) => a == b
            || (a.Length >= 4 && b.Length >= 4 && Math.Abs(a.Length - b.Length) <= 3 && (a.StartsWith(b, StringComparison.Ordinal) || b.StartsWith(a, StringComparison.Ordinal)))
            || (a.Length >= 6 && b.Length >= 6 && UneFaute(a, b));

        /// <summary>Vrai s'il n'y a qu'une lettre de différence : « televerser », « telechrger ».</summary>
        private static bool UneFaute(string a, string b)
        {
            if (Math.Abs(a.Length - b.Length) > 1) return false;
            var i = 0;
            while (i < a.Length && i < b.Length && a[i] == b[i]) i++;
            int x = a.Length - 1, y = b.Length - 1;
            while (x >= i && y >= i && a[x] == b[y]) { x--; y--; }
            return x - i < 1 && y - i < 1 || (x - i == 1 && y - i == 1 && a[i] == b[i + 1] && a[i + 1] == b[i]);
        }

        private sealed class Cle { public string Mot; public bool Fort, Decisif; }
        private static List<Cle[]> cles;
        /// <summary>Un mot que beaucoup de fiches partagent en dit moins qu'un mot rare.</summary>
        private static Dictionary<string, int> partages;

        private static void Preparer()
        {
            if (cles != null) return;
            partages = new Dictionary<string, int>();
            cles = Fiches.Select(f => f.Mots.Split(' ').Select(c => new Cle { Fort = c[0] == '+' || c[0] == '!', Decisif = c[0] == '!', Mot = Racine(c.TrimStart('+', '!')) }).ToArray()).ToList();
            foreach (var m in cles.SelectMany(c => c.Where(x => x.Fort).Select(x => x.Mot).Distinct())) partages[m] = partages.TryGetValue(m, out var n) ? n + 1 : 1;
        }

        private static double Points(int fiche, List<string> mots)
        {
            Preparer();
            double p = 0;
            var vus = 0;
            foreach (var m in mots.Distinct())
            {
                var c = cles[fiche].FirstOrDefault(x => x.Fort && Pareils(x.Mot, m)) ?? cles[fiche].FirstOrDefault(x => Pareils(x.Mot, m));
                if (c == null) continue;
                vus++;
                p += c.Decisif ? 7 : c.Fort ? 3.4 - .35 * Math.Min(4, partages[c.Mot] - 1) : 1;
            }
            // Une longue question dont un seul mot est reconnu parle sûrement d'autre chose.
            return vus == 0 ? 0 : p - (mots.Count - vus) * .35;
        }

        /// <summary>Les fiches qui répondent sans doute à la question, la meilleure d'abord. Une seule si elle se détache.</summary>
        public static List<Fiche> Trouver(string question)
        {
            var mots = MotsDe(question);
            if (mots.Count == 0) return Politesse(question);
            var l = Fiches.Select((f, i) => new { f, p = Points(i, mots) }).Where(x => x.p >= 2.2).OrderByDescending(x => x.p).Take(3).ToList();
            if (l.Count == 0) return Politesse(question);
            return l.Count == 1 || l[0].p - l[1].p >= .9 ? new List<Fiche> { l[0].f } : l.Where(x => l[0].p - x.p < 1.2).Select(x => x.f).ToList();
        }

        private static List<Fiche> Politesse(string t)
        {
            var s = " " + Catalogue.Simplifier(t ?? "").Trim(' ', '!', '.', '?') + " ";
            bool Dit(params string[] l) => l.Any(m => s.Contains(" " + m + " "));
            if (s.Length > 40) return new List<Fiche>();
            if (Dit("merci", "super", "parfait", "genial", "top", "cool")) return new List<Fiche> { new Fiche { Question = t, Reponse = "Avec plaisir ! Je reste là si tu as besoin.", Actions = new string[0] } };
            if (Dit("bonjour", "salut", "coucou", "hello", "bonsoir", "hey")) return new List<Fiche> { new Fiche { Question = t, Reponse = "Coucou ! Pose-moi ta question, ou choisis une idée juste en dessous.", Actions = new string[0] } };
            if (Dit("aide", "aide moi", "help", "filou", "au secours")) return new List<Fiche> { Fiches.First(f => f.Question == "Que sais-tu faire ?") };
            return new List<Fiche>();
        }

        /// <summary>« ouvre Minecraft », « lance le jeu Dofus » : rend le nom demandé, ou null.</summary>
        public static string AOuvrir(string question)
        {
            var t = " " + Catalogue.Simplifier(question ?? "").Trim(' ', '!', '.', '?') + " ";
            foreach (var debut in new[] { " ouvre moi ", " ouvre ", " ouvrir ", " lance moi ", " lance ", " lancer ", " demarre ", " demarrer ", " jouer a ", " joue a ", " mets moi ", " va sur ", " aller sur " })
            {
                if (!t.StartsWith(debut) && !t.StartsWith(" tu peux" + debut) && !t.StartsWith(" je veux" + debut) && !t.StartsWith(" peux tu" + debut)) continue;
                var nom = t.Substring(t.IndexOf(debut, StringComparison.Ordinal) + debut.Length).Trim();
                foreach (var a in new[] { "le jeu ", "l'appli ", "l'application ", "le logiciel ", "le ", "la ", "les ", "mon ", "ma ", "mes ", "l'", "l " }) if (nom.StartsWith(a)) { nom = nom.Substring(a.Length); break; }
                return nom.Length > 1 ? nom : null;
            }
            return null;
        }

        /// <summary>Trois idées de questions pour la page affichée, ou « Jeu » pour le volet.</summary>
        public static List<Fiche> Idees(string page)
        {
            string[] q;
            switch (page)
            {
                case "Applis": q = new[] { "Comment installer une appli ?", "Comment désinstaller une appli ?", "Comment mettre une appli sur l’accueil ?" }; break;
                case "Ouvert": q = new[] { "La mémoire est pleine", "Un programme est bloqué", "Comment revenir dans Tanière pendant un jeu ?" }; break;
                case "Fichiers": q = new[] { "Comment copier un fichier ?", "Où sont mes téléchargements ?", "Comment récupérer un fichier supprimé ?" }; break;
                case "Alléger": q = new[] { "Est-ce que je peux tout couper ?", "Mon PC est lent", "Le disque est plein" }; break;
                case "Jeu": q = new[] { "Mon jeu rame", "Je n’ai plus de son", "Discord pendant un jeu" }; break;
                case "Réglages": q = new[] { "Je n’ai plus de son", "Le Wi-Fi ne marche pas", "Comment agrandir le texte ?" }; break;
                default: q = new[] { "Comment ajouter un jeu ?", "Mon jeu rame", "Un jeu ne s’ouvre pas" }; break;
            }
            return q.Select(x => Fiches.First(f => f.Question == x)).ToList();
        }

        /// <summary>Le conseil montré une seule fois, à la première visite d'une page.</summary>
        public static string Conseil(string page)
        {
            switch (page)
            {
                case "Accueil": return "Je suis Filou. Clique sur moi si tu cherches quelque chose !";
                case "Applis": return "Tout ce qui est installé est ici. Clic droit pour le mettre sur l’accueil.";
                case "Ouvert": return "Ici, tu vois ce qui prend de la mémoire. La croix ferme.";
                case "Fichiers": return "Clic droit sur un fichier : tout ce qu’on peut en faire apparaît.";
                case "Alléger": return "Coupe ce qui ne te sert pas. Tout se remet comme avant.";
                case "Réglages": return "Tous les réglages de Windows sont dans l’onglet « Windows ».";
                default: return null;
            }
        }
    }
}
