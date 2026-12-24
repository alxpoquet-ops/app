using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Lancer, retrouver et fermer les logiciels.</summary>
    internal sealed partial class Fenetre
    {
        private readonly Dictionary<string, DateTime> lances = new Dictionary<string, DateTime>();
        private bool enPreparation;

        public async void Ouvrir(Entree e)
        {
            if (enPreparation) return;
            if (e.Cible == "dossier:") { Aller("Fichiers"); return; }
            if (e.Cible.StartsWith("dossier:")) { AllerDans(e.Cible.Substring(8)); return; }
            Actualiser();
            var deja = Memoire.Trouver(e, ouverts);
            if (deja != null) { Ordinateur.Afficher(deja); return; }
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
            if (!lances.TryGetValue(cible, out var quand) || DateTime.Now - quand > TimeSpan.FromSeconds(8)) return false;
            Annoncer(nom + " s’ouvre, encore un instant");
            return true;
        }

        private void VerifierPuisLancer(Entree e)
        {
            var conseil = e.MemoireConseillee > 0 ? e.MemoireConseillee : 1.5;
            var libre = Memoire.EnGo(total - utilise);
            if (e.EstJeu && Reglages.VerifierAvantJeu && libre < conseil && ouverts.Count > 0) FaireDeLaPlace(e, libre);
            else Lancer(e);
        }

        private void Lancer(Entree e)
        {
            try
            {
                if (!e.EstJeu && Partie.Reprendre(e)) { Annoncer("Ouverture de " + e.Nom); return; }
                var avant = e.EstWeb ? DejaLa() : null;
                Logiciels.Lancer(e);
                lances[e.Cible] = DateTime.Now;
                Annoncer(e.ParWindows ? e.Nom + " passe par Windows. Tanière revient à la fin du jeu." : "Ouverture de " + e.Nom);
                if (e.EstJeu) Partie.Commencer(e, ouverts);
                if (e.ParWindows) SEffacer();
                if (e.EstWeb && e.Processus.Count == 0) SuivreFenetre(e.Cible, avant);
            }
            catch (Exception x) when (x is System.ComponentModel.Win32Exception || x is System.IO.IOException || x is InvalidOperationException)
            {
                Journal.Noter("Lancement de " + e.Nom + " (" + e.Cible + ")", x);
                Signaler(e.Nom + " ne s’ouvre pas", "Le logiciel a peut-être été déplacé ou désinstallé. Retire son bouton avec un clic droit, puis ajoute-le de nouveau.");
            }
        }

        /// <summary>Laisse la place au bureau habituel de Windows, après le temps de lire le message.</summary>
        private async void SEffacer()
        {
            if (Ordinateur.Exemple) return;
            await Task.Delay(1500);
            if (questions.Children.Count == 0) WindowState = WindowState.Minimized;
        }

        /// <summary>Un jeu passé par Windows est fini : Tanière revient, sauf si la personne se servait déjà d'un autre logiciel pendant la partie.</summary>
        private void ApresLeJeu(Entree e, bool pourDeBon)
        {
            if (!e.ParWindows || WindowState != WindowState.Minimized) return;
            if (!Partie.AutreChoseDevant) { Revenir(); Natif.PasserDevant(Poignee); }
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
            Annoncer("Arrêt de " + nom + "…");
            var p = Ordinateur.Exemple ? null : await Task.Run(() => ArrierePlan.Trouver(famille));
            var r = p == null ? ArrierePlan.Resultat.Arrete : p.Sorte != Sorte.Libre ? ArrierePlan.Resultat.Rate : await ArrierePlan.Arreter(p);
            Annoncer(r == ArrierePlan.Resultat.Arrete ? nom + " est arrêté" : r == ArrierePlan.Resultat.Refuse ? nom + " a un travail en cours : il préfère rester" : "Windows ne permet pas d’arrêter " + nom);
            Redessiner();
        }

        /// <summary>Propose de fermer des logiciels. Rien n'est coché d'avance : c'est la personne qui choisit.</summary>
        private void FaireDeLaPlace(Entree puis, double libre)
        {
            var choix = new List<KeyValuePair<CheckBox, LogicielOuvert>>();
            var liste = new StackPanel();
            foreach (var o in ouverts)
            {
                if (o.Fenetres.Count == 0) continue; // un navigateur qui ne fait que porter Claude ou Mails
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
