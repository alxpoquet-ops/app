using System;
using System.Collections.Generic;
using System.Globalization;

namespace Taniere.Core
{
    /// <summary>Le temps de jeu, en mots simples.</summary>
    public static class Temps
    {
        private static readonly CultureInfo Fr = CultureInfo.GetCultureInfo("fr-FR");

        public static string Jour(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        /// <summary>« Vendredi 1er janvier 2027 ».</summary>
        public static string EnToutesLettres(DateTime d) => Majuscule(d.ToString("dddd ", Fr) + (d.Day == 1 ? "1er" : d.Day.ToString()) + d.ToString(" MMMM yyyy", Fr));

        /// <summary>« Janvier 2027 ».</summary>
        public static string NomDuMois(DateTime d) => Majuscule(d.ToString("MMMM yyyy", Fr));

        private static string Majuscule(string t) => char.ToUpper(t[0], Fr) + t.Substring(1);

        /// <summary>Les jours à montrer pour ce mois, par semaines entières, du lundi au dimanche.</summary>
        public static List<DateTime> Semaines(DateTime mois)
        {
            var d = new DateTime(mois.Year, mois.Month, 1);
            var fin = d.AddMonths(1);
            var r = new List<DateTime>();
            for (d = d.AddDays(-(((int)d.DayOfWeek + 6) % 7)); d < fin || r.Count % 7 != 0; d = d.AddDays(1)) r.Add(d);
            return r;
        }

        public static string Duree(long secondes) =>
            secondes < 60 ? "" : secondes < 3600 ? secondes / 60 + " min de jeu" : secondes / 3600 + " h de jeu";

        public static string Derniere(string jour, DateTime maintenant)
        {
            if (!DateTime.TryParseExact(jour, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return "";
            var n = (maintenant.Date - d).Days;
            if (n < 0) return "";
            if (n == 0) return "joué aujourd’hui";
            if (n == 1) return "joué hier";
            if (n < 7) return "joué il y a " + n + " jours";
            return "joué le " + (d.Day == 1 ? "1er" : d.Day.ToString()) + d.ToString(d.Year == maintenant.Year ? " MMMM" : " MMMM yyyy", Fr);
        }

        /// <summary>« 12 h de jeu · joué hier », ou vide si le jeu n'a pas encore servi.</summary>
        public static string Resume(Entree e, DateTime maintenant)
        {
            var a = Duree(e.TempsSecondes);
            var b = Derniere(e.DernierJeu, maintenant);
            return a.Length > 0 && b.Length > 0 ? a + " · " + b : a + (b.Length > 0 ? Majuscule(b) : "");
        }
    }

    /// <summary>
    /// Suit un jeu lancé depuis Tanière, pour savoir quand il est vraiment terminé.
    /// Un lanceur peut mettre plusieurs minutes, puis se fermer juste avant que le jeu apparaisse.
    /// </summary>
    public sealed class SuiviJeu
    {
        private static readonly TimeSpan Patience = TimeSpan.FromMinutes(15), Absence = TimeSpan.FromSeconds(45);
        private DateTime vu;

        public SuiviJeu(Entree jeu, DateTime maintenant) { Jeu = jeu; Depart = vu = maintenant; }

        public Entree Jeu { get; }
        public DateTime Depart { get; }
        /// <summary>Vrai dès que le jeu lui-même a été vu, pas seulement son lanceur.</summary>
        public bool Commence { get; private set; }

        /// <summary>Lancé depuis un bon moment, sans lanceur au travail, et la personne attend dans Tanière : il ne s'est sûrement pas ouvert.</summary>
        public bool Absent(bool lanceurOuvert, bool revenu, DateTime maintenant) => !Commence && revenu && !lanceurOuvert && maintenant - Depart >= TimeSpan.FromSeconds(75);

        /// <summary>Le jeu n'est plus là depuis un petit moment. Il peut encore revenir : certains se relancent d'eux-mêmes.</summary>
        public bool Quitte(DateTime maintenant) => Commence && maintenant - vu >= TimeSpan.FromSeconds(9);

        /// <summary>
        /// Rend vrai une fois le jeu terminé. S'il n'a jamais été reconnu, on attend longtemps,
        /// puis que la personne soit revenue dans Tanière : mieux vaut trop tard qu'en pleine partie.
        /// </summary>
        public bool Fini(bool enJeu, bool lanceurOuvert, bool revenu, DateTime maintenant)
        {
            if (enJeu) Commence = true;
            if (enJeu || (lanceurOuvert && !Commence && !revenu)) { vu = maintenant; return false; }
            return Commence ? maintenant - vu >= Absence : revenu && maintenant - vu >= Patience;
        }
    }

    /// <summary>Ce que la personne regarde pendant un jeu, pour ne pas lui passer devant quand il se ferme.</summary>
    public sealed class Regard
    {
        private string dernier;
        private HashSet<IntPtr> connues = new HashSet<IntPtr>();

        /// <summary>Pendant le jeu. « devant » : le logiciel regardé, ou null si c'est le jeu, son lanceur ou le bureau.</summary>
        public void Noter(string devant, IEnumerable<IntPtr> fenetres)
        {
            dernier = devant;
            connues = new HashSet<IntPtr>(fenetres);
        }

        /// <summary>
        /// Le jeu s'est fermé : vrai si la personne se sert d'autre chose. Elle le regardait déjà, ou vient de l'ouvrir.
        /// Une fenêtre que Windows montre seulement parce que le jeu n'est plus devant ne compte pas.
        /// </summary>
        public bool Ailleurs(string devant, IntPtr fenetre) => devant != null && (devant == dernier || !connues.Contains(fenetre));
    }

    /// <summary>Compte le temps passé, sans se laisser tromper par une mise en veille du PC.</summary>
    public sealed class Compteur
    {
        private const double TropLong = 60;
        private DateTime? dernier;

        /// <summary>Secondes écoulées depuis le passage précédent.</summary>
        public long Passer(DateTime maintenant)
        {
            var s = dernier == null ? 0 : (maintenant - dernier.Value).TotalSeconds;
            dernier = maintenant;
            return s <= 0 || s > TropLong ? 0 : (long)Math.Round(s);
        }

        public static bool Ajouter(IEnumerable<Entree> enCours, long secondes, DateTime maintenant)
        {
            var change = false;
            foreach (var e in enCours)
            {
                if (secondes == 0) continue;
                e.TempsSecondes += secondes;
                e.DernierJeu = Temps.Jour(maintenant);
                change = true;
            }
            return change;
        }
    }
}
