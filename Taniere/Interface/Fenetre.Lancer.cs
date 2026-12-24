using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Lancer, retrouver et fermer les logiciels.</summary>
    internal sealed partial class Fenetre
    {
        private readonly Dictionary<string, DateTime> lances = new Dictionary<string, DateTime>();
        /// <summary>Ce qu'on vient d'ouvrir. Une seule à la fois : la dernière demande l'emporte.</summary>
        private Arrivee arrivee;
        private bool enPreparation;

        public async void Ouvrir(Entree e)
        {
            if (enPreparation) return;
            if (e.Cible == "dossier:") { Aller("Fichiers"); return; }
            if (e.Cible.StartsWith("dossier:")) { AllerDans(e.Cible.Substring(8)); return; }
            Actualiser();
            var deja = Memoire.Trouver(e, ouverts);
            // Un lanceur resté ouvert depuis la dernière fois : c'est une nouvelle partie, à préparer comme la première.
            if (deja != null && (Memoire.EnCours(e, ouverts) != null || Partie.Attend(e))) { Reprendre(deja, e); return; }
            if (EnRoute(e.Cible, e.Nom)) return;
            if (e.EstJeu && Reglages.ArreterAvantJeu.Count > 0 && !Ordinateur.Exemple)
            {
                enPreparation = true;
                Annoncer("Je fais de la place pour " + e.Nom);
                LogicielOuvert attend;
                try { attend = await Partie.Preparer(e, ouverts); }
                finally { enPreparation = false; }
                Actualiser();
                if (attend != null)
                {
                    Confirmer(attend.Nom + " attend ta réponse", "Il veut sûrement savoir s’il doit enregistrer ton travail. Réponds-lui, puis relance " + e.Nom + ".", "Jouer quand même", () => VerifierPuisLancer(e));
                    Ordinateur.Afficher(attend);
                    return;
                }
            }
            VerifierPuisLancer(e);
        }

        /// <summary>Un vieux PC met du temps à ouvrir : un deuxième clic ne doit pas ouvrir une deuxième fois.</summary>
        private bool EnRoute(string cible, string nom)
        {
            var attente = arrivee != null && arrivee.Cible == cible && !arrivee.Vue ? 30 : 8;
            if (!lances.TryGetValue(cible, out var quand) || DateTime.Now - quand > TimeSpan.FromSeconds(attente)) return false;
            Annoncer(nom + " s’ouvre, encore un instant");
            return true;
        }

        private void VerifierPuisLancer(Entree e)
        {
            var conseil = e.MemoireConseillee > 0 ? e.MemoireConseillee : 1.5;
            var libre = Memoire.EnGo(total - utilise);
            if (e.EstJeu && Reglages.VerifierAvantJeu && libre < conseil && AFermer(e).Any()) FaireDeLaPlace(e, libre);
            else Lancer(e);
        }

        private void Lancer(Entree e)
        {
            try
            {
                var a = Guetter(e);
                if (!e.EstJeu && Partie.Reprendre(e)) { Accompagner(a, "Ouverture " + Programmes.De(e.Nom)); return; }
                var avant = e.EstWeb ? DejaLa() : null;
                if (e.EstJeu && Memoire.Trouver(e, ouverts) is LogicielOuvert lanceur) Ordinateur.Afficher(lanceur);
                else Logiciels.Lancer(e);
                lances[e.Cible] = DateTime.Now;
                if (e.EstJeu) Partie.Commencer(e, ouverts);
                Accompagner(a, e.ParWindows ? e.Nom + " passe par Windows. Tanière revient à la fin du jeu." : "Ouverture " + Programmes.De(e.Nom), e);
                if (e.EstWeb && e.Processus.Count == 0) SuivreFenetre(e.Cible, avant);
            }
            catch (Exception x) when (x is System.ComponentModel.Win32Exception || x is System.IO.IOException || x is InvalidOperationException)
            {
                Journal.Noter("Lancement de " + e.Nom + " (" + e.Cible + ")", x);
                Signaler(e.Nom + " ne s’ouvre pas", "Le logiciel a peut-être été déplacé ou désinstallé. Retire son bouton avec un clic droit, puis ajoute-le de nouveau.");
            }
        }

        /// <summary>À appeler juste avant une ouverture : ce qui était déjà là ne sera pas pris pour elle.</summary>
        private static Arrivee Guetter(Entree e, string fichier = null) =>
            Ordinateur.Exemple ? null : new Arrivee(e, fichier, Ordinateur.Fenetres(), Process.GetCurrentProcess().Id, DateTime.UtcNow.ToFileTimeUtc());

        /// <summary>Ouvre un site ou une page de Windows, et l'accompagne jusqu'à l'écran.</summary>
        private bool OuvrirDevant(string quoi, Action ouvrir)
        {
            var a = Guetter(null);
            if (!Tenter(quoi, ouvrir)) return false;
            Accompagner(a);
            return true;
        }

        /// <summary>La personne ne fait rien d'autre : pas de question ouverte, de mot en train d'être tapé, ni de souris tenue.</summary>
        private bool Patiente => questions.Children.Count == 0 && photo == null && Mouse.LeftButton == MouseButtonState.Released && DateTime.Now - frappe > TimeSpan.FromSeconds(1.5);

        /// <summary>
        /// Ce qu'on vient d'ouvrir doit arriver sous les yeux. Le petit message reste tant que rien n'est là, une fenêtre
        /// ouverte derrière Tanière passe devant, et un jeu qui passe par Windows retrouve son bureau.
        /// </summary>
        private async void Accompagner(Arrivee a, string message = null, Entree e = null)
        {
            if (message != null) Annoncer(message);
            if (a == null) return;
            arrivee = a;
            Natif.CederLaPlace();
            var page = PageActuelle;
            bool jeu = e != null && e.EstJeu, aLaisser = e != null && e.ParWindows;
            IntPtr vue = IntPtr.Zero, imposee = new IntPtr(-1);
            Stopwatch montre = Stopwatch.StartNew(), presence = new Stopwatch();
            bool Avant(double secondes) => montre.Elapsed < TimeSpan.FromSeconds(secondes);
            // Un jeu peut venir bien après son lanceur, le temps d'une mise à jour.
            while (Avant(90) || Avant(900) && Partie.Suit(e))
            {
                await Task.Delay(Avant(90) ? 400 : 1500);
                if (a != arrivee) return;
                var devant = Natif.GetForegroundWindow();
                var ici = devant == Poignee;
                var nouvelle = !ici && a.PremiereFois(devant);
                if (!ici) { a.Vue = true; vue = devant; }
                else if (!a.Vue && Avant(30) && annonce.Text == message && finAnnonce.IsEnabled) { finAnnonce.Stop(); finAnnonce.Start(); }

                // Fini quand la personne s'en sert depuis un moment, ou revient d'elle-même dans Tanière. D'un jeu, voir son lanceur ne suffit pas.
                if (!(jeu ? a.EstLa(Natif.IsWindowVisible) : vue != IntPtr.Zero && Natif.IsWindowVisible(vue))) presence.Reset();
                else if (ici || presence.Elapsed > TimeSpan.FromMinutes(1)) return;
                else presence.Start();
                if (ici && jeu && !Partie.Suit(e)) return; // la partie est déjà terminée
                // Autre chose est devant : on ne le dérange pas. On regarde seulement, à chaque nouvelle fenêtre, si c'est elle qu'on attend.
                if (!ici && !nouvelle && !aLaisser && devant != imposee) continue;

                var siennes = a.Siennes(Ordinateur.Fenetres().Where(f => !Natif.IsIconic(f.Poignee)), Ordinateur.Processus);
                var estLa = siennes.Any(f => f.Poignee == devant);
                var attend = ici && Patiente && PageActuelle == page;
                if (!estLa && (attend || devant == imposee) && siennes.FirstOrDefault(f => a.PremiereFois(f.Poignee)) is FenetreVue cachee)
                {
                    Natif.PasserDevant(cachee.Poignee);
                    continue;
                }
                if (!aLaisser || (estLa ? Avant(1.5) : Avant(10) || ici && !attend)) continue;
                aLaisser = false;
                Natif.CederLaPlace();
                WindowState = WindowState.Minimized;
                if (!ici) continue;
                // Le jeu n'est pas encore là : ce que Windows met devant à la place n'est pas un choix de la personne.
                await Task.Delay(300);
                imposee = Natif.GetForegroundWindow();
            }
        }

        /// <summary>Remet devant un logiciel déjà ouvert. S'il passe par Windows, Tanière lui rend aussi le bureau.</summary>
        public async void Reprendre(LogicielOuvert o, Entree e = null)
        {
            Ordinateur.Afficher(o);
            if (Ordinateur.Exemple) return;
            e = e ?? EntreeDe(o);
            // Un jeu ouvert depuis Windows, ou avant Tanière : elle le suit comme s'il venait d'ici.
            if (e.EstJeu && !Partie.Suit(e) && Memoire.EnJeu(e, ouverts) && Reglages.Entrees.Contains(e)) Partie.Commencer(e, ouverts, true);
            if (!e.ParWindows) return;
            await Task.Delay(400); // sa fenêtre d'abord : sinon Windows en choisirait une autre
            WindowState = WindowState.Minimized;
        }

        /// <summary>Un jeu passé par Windows est fini : Tanière revient, sauf si la personne se sert déjà d'autre chose.</summary>
        private void ApresLeJeu(Entree e, bool pourDeBon)
        {
            if (!e.ParWindows || WindowState != WindowState.Minimized) return;
            if (!Partie.Ailleurs(e)) { Revenir(); Natif.PasserDevant(Poignee); }
            else if (pourDeBon) Avis.Montrer("Ton jeu est fermé", Volet.Touches + " pour revenir dans Tanière.", 8);
        }

        /// <summary>Un jeu lancé il y a plus d'une minute n'est toujours pas là. On ne le demande qu'une fois par jeu.</summary>
        private void JeuPasOuvert(Entree e)
        {
            if (e.ParWindows || questions.Children.Count > 0 || Reglages.ConseilsVus.Contains("par:" + e.Cible)) return;
            Reglages.ConseilsVus.Add("par:" + e.Cible);
            Enregistrer();
            Proposer(e.Nom + " ne s’est pas ouvert ?", Paragraphe("Certains jeux veulent le bureau habituel de Windows. Tanière peut le leur rendre, s’effacer, puis revenir quand tu fermes le jeu. Ce choix se change avec un clic droit sur le jeu.", 19), 700,
                BoutonTexte("Il est ouvert", false, FermerQuestion),
                BoutonTexte("Passer par Windows", true, () => { FermerQuestion(); e.ParWindows = true; Enregistrer(); lances.Remove(e.Cible); Lancer(e); }));
        }

        private static HashSet<IntPtr> DejaLa() => new HashSet<IntPtr>(Ordinateur.FenetresDesNavigateurs().Select(f => f.Poignee));

        /// <summary>
        /// Attend la fenêtre que le navigateur vient d'ouvrir et la met en grand. Si elle vient d'un bouton,
        /// elle est retenue : le prochain clic y ramènera, au lieu d'en ouvrir une autre.
        /// </summary>
        private static async void SuivreFenetre(string cible, HashSet<IntPtr> avant)
        {
            for (var i = 0; i < 75; i++) // trente secondes : un vieux PC est lent à ouvrir son navigateur
            {
                await Task.Delay(400);
                var f = Ordinateur.FenetresDesNavigateurs().FirstOrDefault(x => !avant.Contains(x.Poignee) && !Memoire.EstNavigation(x.Titre));
                if (f == null) continue;
                const int EnGrand = 3;
                Natif.ShowWindowAsync(f.Poignee, EnGrand);
                if (cible != null) Ordinateur.FenetresWeb[cible] = f.Poignee;
                return;
            }
        }

        private async void Fermer(LogicielOuvert o)
        {
            Ordinateur.Fermer(o);
            for (var n = 0; n < 12 && !Ordinateur.EstFerme(o); n++) await Task.Delay(250);
            // S'il est encore là, il pose sûrement une question du type « Enregistrer ? ».
            if (!Ordinateur.EstFerme(o)) { Ordinateur.Afficher(o); return; }
            Actualiser();
            var encore = true;
            long octets = 0;
            for (var n = 0; n < 10 && encore; n++) { await Task.Delay(300); encore = Ordinateur.TourneEncore(o, out octets); }
            if (!encore) Actualiser();
            else if (octets > 30L << 20 && questions.Children.Count == 0 && IsActive) ProposerArret(o.Processus, o.Nom, octets);
        }

        /// <summary>Discord, Steam et d'autres se cachent quand on les ferme, et gardent leur mémoire.</summary>
        private void ProposerArret(string famille, string nom, long octets) =>
            Proposer(nom + " continue derrière", Paragraphe("Il garde " + Memoire.Taille(octets) + " de mémoire. C’est utile s’il télécharge ou s’il attend un message. Sinon, tu peux l’arrêter : il reviendra quand tu l’ouvriras.", 19), 660,
                BoutonTexte("Laisser", false, FermerQuestion),
                BoutonTexte("Arrêter", true, () => { FermerQuestion(); Arreter(famille, nom); }));

        private async void Arreter(string famille, string nom)
        {
            Annoncer("Arrêt " + Programmes.De(nom) + "…");
            var p = Ordinateur.Exemple ? null : await Task.Run(() => ArrierePlan.Trouver(famille));
            var r = p == null ? ArrierePlan.Resultat.Arrete : p.Sorte != Sorte.Libre ? ArrierePlan.Resultat.Rate : await ArrierePlan.Arreter(p);
            Annoncer(r == ArrierePlan.Resultat.Arrete ? nom + " est arrêté" : r == ArrierePlan.Resultat.Refuse ? nom + " a un travail en cours : il préfère rester" : "Windows ne permet pas d’arrêter " + nom);
            Redessiner();
        }

        /// <summary>Ce qui peut être fermé avant ce jeu : ni son lanceur, ni un navigateur qui ne fait que porter Claude ou Mails.</summary>
        private IEnumerable<LogicielOuvert> AFermer(Entree avant)
        {
            var lanceur = avant == null ? null : Memoire.Trouver(avant, ouverts);
            return ouverts.Where(o => o.Fenetres.Count > 0 && o != lanceur);
        }

        /// <summary>Propose de fermer des logiciels. Rien n'est coché d'avance : c'est la personne qui choisit.</summary>
        private void FaireDeLaPlace(Entree puis, double libre)
        {
            var choix = new List<KeyValuePair<CheckBox, LogicielOuvert>>();
            var liste = new StackPanel();
            foreach (var o in AFermer(puis))
            {
                var c = CaseACocher(o.Nom, o.Dans.Length > 0 ? "dans " + o.Dans : Memoire.Taille(o.Octets), false);
                choix.Add(new KeyValuePair<CheckBox, LogicielOuvert>(c, o));
                liste.Children.Add(c);
            }
            var corps = new DockPanel();
            var intro = Paragraphe(puis == null ? "Coche ce que tu veux fermer. Enregistre d’abord ton travail en cours."
                : "Il reste " + Memoire.Texte(libre) + " Go de mémoire. " + puis.Nom + " risque de ramer. Tu peux fermer un ou deux logiciels avant de jouer.", 19);
            DockPanel.SetDock(intro, Dock.Top);
            corps.Children.Add(intro);
            corps.Children.Add(Defilante(Place(liste, 0, 12, 12)));
            async void Valider()
            {
                var a = choix.Where(k => k.Key.IsChecked == true).Select(k => k.Value).ToList();
                FermerQuestion();
                foreach (var o in a) Ordinateur.Fermer(o);
                if (a.Count > 0) Annoncer("Fermeture en cours");
                for (var i = 0; i < 20 && !a.All(Ordinateur.EstFerme); i++) await Task.Delay(250);
                var restent = a.Where(o => !Ordinateur.EstFerme(o)).ToList();
                Actualiser();
                if (restent.Count > 0)
                {
                    Annoncer(restent[0].Nom + " attend ta réponse");
                    Ordinateur.Afficher(restent[0]);
                }
                else if (puis != null) Lancer(puis);
            }
            var boutons = new List<Button> { BoutonTexte("Annuler", false, FermerQuestion) };
            if (puis != null) boutons.Add(BoutonTexte("Jouer quand même", false, () => { FermerQuestion(); Lancer(puis); }));
            boutons.Add(BoutonTexte(puis == null ? "Fermer la sélection" : "Fermer et jouer", true, Valider));
            Demander(puis == null ? "Faire de la place" : "La mémoire est presque pleine", corps, 760, boutons.ToArray());
        }
    }
}
