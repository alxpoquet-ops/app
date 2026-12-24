using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Taniere.Core;

namespace Taniere.Systeme
{
    /// <summary>
    /// Ce qui entoure un jeu : mettre de côté les programmes choisis, compter le temps, puis tout rouvrir à la fin.
    /// Le jeu lui-même n'est jamais touché.
    /// </summary>
    internal sealed class Partie
    {
        /// <summary>De quoi rouvrir un programme comme il était.</summary>
        private sealed class DeCote
        {
            public string Famille, Nom, Programme, Options = "";
            public List<Entree> Boutons = new List<Entree>();
        }

        private readonly Reglages reglages;
        private readonly Action enregistrer;
        private readonly Action<string> annoncer;
        private readonly List<DeCote> deCote = new List<DeCote>();
        private readonly Compteur compteur = new Compteur();
        private SuiviJeu suivi;
        private List<LogicielOuvert> avant = new List<LogicielOuvert>();
        private string pressenti;
        private bool aEcrire, bureauEssaye, absenceDite, departDit;
        private readonly HashSet<string> cartes = new HashSet<string>();
        private readonly Regard regard = new Regard();

        /// <summary>La personne vient de quitter le jeu lancé d'ici.</summary>
        public event Action<Entree> Quittee;
        /// <summary>Le jeu lancé d'ici est terminé : il ne s'est pas relancé tout seul.</summary>
        public event Action<Entree> Finie;
        /// <summary>Le jeu lancé d'ici ne s'est pas ouvert.</summary>
        public event Action<Entree> PasOuvert;
        private DateTime ecrit = DateTime.Now;

        public Partie(Reglages r, Action enregistre, Action<string> annonce)
        {
            reglages = r;
            enregistrer = enregistre;
            annoncer = annonce;
        }

        public string NomsDeCote => string.Join(", ", deCote.Select(d => d.Nom));

        /// <summary>Vrai tant que ce jeu, lancé d'ici, n'a pas encore été vu ouvert.</summary>
        public bool Attend(Entree jeu) => Suit(jeu) && !suivi.Commence;

        /// <summary>Vrai du lancement de ce jeu jusqu'à la fin de la partie.</summary>
        public bool Suit(Entree jeu) => suivi != null && suivi.Jeu == jeu;

        /// <summary>Ce jeu s'est fermé, et la personne se sert déjà d'autre chose.</summary>
        public bool Ailleurs(Entree jeu) => regard.Ailleurs(AutreDevant(jeu, Ordinateur.Ouverts()), Natif.GetForegroundWindow());

        private static string AutreDevant(Entree jeu, IEnumerable<LogicielOuvert> ouverts) =>
            Ordinateur.Devant(ouverts.Where(o => !Memoire.EstLanceur(o) && !Memoire.ProgrammesDe(jeu).Contains(o.Processus)));

        /// <summary>
        /// Ferme les programmes choisis dans « Avant un jeu », sauf ceux dont ce jeu a besoin.
        /// Rend celui qui attend une réponse (« Enregistrer ? »), ou null quand tout est prêt.
        /// </summary>
        public async Task<LogicielOuvert> Preparer(Entree jeu, List<LogicielOuvert> ouverts)
        {
            var besoin = new HashSet<string>(Memoire.ProgrammesDe(jeu)) { Memoire.LanceurDe(jeu) ?? "" };
            var attentes = await Task.WhenAll(reglages.ArreterAvantJeu.Where(f => !besoin.Contains(f)).Select(f => Ecarter(f, ouverts)));
            return attentes.FirstOrDefault(o => o != null);
        }

        private async Task<LogicielOuvert> Ecarter(string famille, List<LogicielOuvert> ouverts)
        {
            var p = await Task.Run(() => ArrierePlan.Trouver(famille));
            if (p == null || p.Sorte != Sorte.Libre) return null;
            var lignes = ouverts.Where(o => o.Processus == famille).ToList();
            var souvenir = Souvenir(p, lignes);
            foreach (var l in lignes) Ordinateur.Fermer(l);
            for (var i = 0; i < 20 && !lignes.All(Ordinateur.EstFerme); i++) await Task.Delay(250);
            var reste = lignes.FirstOrDefault(l => !Ordinateur.EstFerme(l));
            if (reste != null) return reste;
            // Beaucoup s'arrêtent seuls une fois leur fenêtre fermée.
            for (var i = 0; i < 6 && p != null && lignes.Count > 0; i++)
            {
                await Task.Delay(250);
                p = await Task.Run(() => ArrierePlan.Trouver(famille));
            }
            if (p != null && await ArrierePlan.Arreter(p) != ArrierePlan.Resultat.Arrete)
            {
                Journal.Noter(p.Nom + " n’a pas voulu s’arrêter avant le jeu");
                return null;
            }
            if (souvenir != null) deCote.Add(souvenir);
            return null;
        }

        private DeCote Souvenir(ArrierePlan.Programme p, List<LogicielOuvert> lignes)
        {
            var d = new DeCote { Famille = p.Famille, Nom = p.Nom, Programme = p.Chemin };
            if (Memoire.EstNavigateur(p.Famille))
            {
                // Avec des onglets : on les retrouve. Avec seulement Claude ou Mails : on rouvre ces boutons-là.
                if (lignes.Any(l => l.Cible.Length == 0 && l.Fenetres.Count > 0)) { d.Options = "--restore-last-session"; return d; }
                d.Programme = null;
                d.Boutons = reglages.Entrees.Where(e => lignes.Any(l => l.Cible == e.Cible)).ToList();
                return d.Boutons.Count > 0 ? d : null;
            }
            // Un programme sans fenêtre repart discrètement, avec la commande que Windows utilise à l'allumage.
            if (lignes.Count == 0 && Demarrage.Separer(Allegement.Commande(p.Famille), out var programme, out var options))
            {
                d.Programme = programme;
                d.Options = options;
            }
            // Une appli du Store ne se lance pas par son fichier.
            if (d.Programme.IndexOf(@"\WindowsApps\", StringComparison.OrdinalIgnoreCase) < 0) return d;
            d.Programme = null;
            d.Boutons = reglages.Entrees.Where(e => e.Processus.Any(x => Memoire.Famille(x) == p.Famille)).Take(1).ToList();
            return d.Boutons.Count > 0 ? d : null;
        }

        /// <summary>« dejaOuvert » : le jeu tourne déjà, il n'y a pas à se demander s'il va s'ouvrir.</summary>
        public void Commencer(Entree jeu, List<LogicielOuvert> ouverts, bool dejaOuvert = false)
        {
            suivi = new SuiviJeu(jeu, DateTime.Now);
            avant = ouverts;
            pressenti = null;
            bureauEssaye = departDit = false;
            absenceDite = dejaOuvert;
            if (jeu.ParWindows) Bureau.Remettre(); // un autre jeu a pu le couper
        }

        /// <summary>À appeler toutes les dix secondes. « revenu » : la personne regarde Tanière.</summary>
        public async Task Battre(bool revenu)
        {
            var maintenant = DateTime.Now;
            var secondes = compteur.Passer(maintenant);
            var jeux = reglages.Entrees.Where(e => e.EstJeu).ToList();
            if (suivi == null && (!reglages.CompterTemps || jeux.Count == 0)) return;
            var ouverts = Ordinateur.Ouverts();
            var steam = "steam:" + Logiciels.JeuSteamEnCours;
            bool EnJeu(Entree e) => e.Cible == steam || Memoire.EnJeu(e, ouverts);
            if (suivi != null) Reconnaitre(suivi.Jeu, ouverts, steam, maintenant);
            if (reglages.CompterTemps && Compteur.Ajouter(jeux.Where(EnJeu), secondes, maintenant)) aEcrire = true;
            if (suivi != null)
            {
                var jeu = suivi.Jeu;
                var installe = suivi.Commence;
                var ouvert = EnJeu(jeu) || (Memoire.EstLanceur(jeu) && Memoire.Trouver(jeu, ouverts) != null);
                var lanceur = ouverts.Any(Memoire.EstLanceur);
                if (suivi.Fini(ouvert, lanceur, revenu, maintenant)) { Terminer(); return; }
                if (ouvert)
                {
                    departDit = false;
                    regard.Noter(AutreDevant(jeu, ouverts), ouverts.SelectMany(o => o.Fenetres).Select(f => f.Poignee));
                }
                else if (!departDit && suivi.Quitte(maintenant))
                {
                    departDit = true;
                    Quittee?.Invoke(jeu);
                }
                if (ouvert && reglages.CartePuissante) await PrendreLaBonneCarte(jeu, ouverts);
                if (!installe && suivi.Commence)
                {
                    if (Puissance.Monter(reglages)) enregistrer();
                    Ordinateur.SeFairePetit(); // le jeu est là : Tanière lui laisse la mémoire et le processeur
                }
                if (!absenceDite && suivi.Absent(lanceur, revenu, maintenant))
                {
                    absenceDite = true;
                    PasOuvert?.Invoke(jeu);
                }
                // Au deuxième passage seulement : le jeu est bien là, son lanceur n'a plus besoin du bureau.
                else if (installe && reglages.CouperBureau && !bureauEssaye && !jeu.EstDuStore && !jeu.ParWindows && !Memoire.EstLanceur(jeu))
                {
                    bureauEssaye = true;
                    if (!await Bureau.Couper()) Journal.Noter("Le bureau est resté : un dossier est ouvert, ou Windows a tardé");
                }
            }
            if (aEcrire && maintenant - ecrit > TimeSpan.FromMinutes(5)) Ecrire();
        }

        /// <summary>Pour la prochaine partie : Windows ne regarde ce réglage qu'à l'ouverture du jeu.</summary>
        private async Task PrendreLaBonneCarte(Entree jeu, List<LogicielOuvert> ouverts)
        {
            var programmes = new HashSet<string>(Memoire.ProgrammesDe(jeu));
            var nouveaux = ouverts.Where(o => programmes.Contains(o.Processus) && !Memoire.EstLanceur(o)).SelectMany(o => o.Fenetres).Select(f => Ordinateur.Chemin(f.Processus))
                .Where(c => c != null && c.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && cartes.Add(c)).ToList();
            if (nouveaux.Count == 0 || !await CarteGraphique.AuChoix()) return;
            foreach (var c in nouveaux)
                try { CarteGraphique.Preferer(jeu.Nom, c); }
                catch (Exception e) when (Registre.EstRefus(e)) { Journal.Noter("Carte graphique de " + jeu.Nom, e); }
        }

        /// <summary>Apprend le nom du programme d'un jeu encore inconnu, une fois vu deux fois de suite.</summary>
        private void Reconnaitre(Entree jeu, List<LogicielOuvert> ouverts, string steam, DateTime maintenant)
        {
            if (jeu.Processus.Count > 0 || Memoire.Trouver(jeu, ouverts) != null) return;
            if (jeu.Cible.StartsWith("steam:") ? jeu.Cible != steam : maintenant - suivi.Depart > TimeSpan.FromMinutes(10)) return;
            var vu = Memoire.Deviner(avant, ouverts, reglages.Entrees);
            if (vu != null && vu == pressenti)
            {
                jeu.Processus.Add(vu);
                enregistrer();
            }
            pressenti = vu;
        }

        private void Terminer()
        {
            var jeu = suivi.Jeu;
            suivi = null;
            if (Puissance.Rendre(reglages) || aEcrire) Ecrire();
            Bureau.Remettre();
            if (deCote.Count > 0 && reglages.RouvrirApres) Rouvrir();
            Finie?.Invoke(jeu);
        }

        private void Ecrire()
        {
            aEcrire = false;
            ecrit = DateTime.Now;
            enregistrer();
        }

        public void Rouvrir()
        {
            var noms = NomsDeCote;
            foreach (var d in deCote.ToList()) Relancer(d);
            if (noms.Length > 0) annoncer("Je rouvre " + noms);
        }

        /// <summary>Si ce bouton correspond à un programme mis de côté, le rouvre comme il était.</summary>
        public bool Reprendre(Entree e)
        {
            var d = deCote.FirstOrDefault(x => x.Programme != null && e.Processus.Any(p => Memoire.Famille(p) == x.Famille));
            if (d == null) return false;
            Relancer(d);
            return true;
        }

        private void Relancer(DeCote d)
        {
            deCote.Remove(d);
            try
            {
                if (Ordinateur.Ouverts().Any(o => o.Processus == d.Famille)) return; // déjà rouvert à la main
                if (d.Programme != null) Logiciels.Demarrer(d.Programme, d.Options, Path.GetDirectoryName(d.Programme));
                foreach (var b in d.Boutons) Logiciels.Lancer(b);
            }
            catch (Exception e) when (e is Win32Exception || e is IOException || e is InvalidOperationException) { Journal.Noter("Réouverture de " + d.Nom, e); }
        }

        /// <summary>Tanière se ferme : on garde le temps de jeu et on remet le bureau.</summary>
        public void Quitter()
        {
            if (Puissance.Rendre(reglages) || aEcrire) Ecrire();
            Bureau.Remettre();
        }
    }
}
