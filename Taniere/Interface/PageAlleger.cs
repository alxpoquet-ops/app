using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Moins de choses derrière : à l'allumage, tout de suite, pendant un jeu, et sur le disque.</summary>
    internal sealed partial class Fenetre
    {
        private const string AuDemarrage = "À l’allumage", EnCeMoment = "En ce moment", AvantUnJeu = "Avant un jeu", LeMenage = "Ménage";

        private string segmentAlleger = AuDemarrage;
        private double hauteurAlleger;
        private List<ArrierePlan.Programme> derriere;
        private bool lectureDerriere, deuxCartes;

        public void MontrerAlleger(string segment)
        {
            segmentAlleger = segment;
            hauteurAlleger = 0;
            if (segment == LeMenage) menage = null;
            derriere = null;
            DessinerPage();
        }

        private UIElement PageAlleger()
        {
            string bas;
            UIElement corps;
            switch (segmentAlleger)
            {
                case EnCeMoment: corps = SegmentEnCeMoment(out bas); break;
                case AvantUnJeu: corps = SegmentAvantUnJeu(out bas); break;
                case LeMenage: corps = SegmentMenage(out bas); break;
                default: corps = SegmentDemarrage(out bas); break;
            }
            return PageASegments("Alléger", Segments(segmentAlleger, MontrerAlleger, AuDemarrage, EnCeMoment, AvantUnJeu, LeMenage),
                Defilante(corps, hauteurAlleger, x => hauteurAlleger = x), PiedDePage(bas));
        }

        private static UIElement PageASegments(string titre, FrameworkElement segments, FrameworkElement corps, FrameworkElement bas)
        {
            var g = new DockPanel { Margin = new Thickness(56, 102, 44, 24) };
            segments.VerticalAlignment = VerticalAlignment.Center;
            var tete = Place(Colonnes("* a", Texte(titre, 52, Gras), segments), 0, 0, 12, 16);
            DockPanel.SetDock(tete, Dock.Top);
            DockPanel.SetDock(bas, Dock.Bottom);
            g.Children.Add(tete);
            g.Children.Add(bas);
            g.Children.Add(corps);
            return g;
        }

        /// <summary>La phrase du bas. Elle garde sa place à droite pour l'assistant, que la liste ne passe jamais dessous.</summary>
        private FrameworkElement PiedDePage(string t, Brush couleur = null)
        {
            var p = Paragraphe(t, 17, couleur);
            p.LineHeight = Math.Round(p.FontSize * 1.35);
            return new Border { MinHeight = Reglages.Assistant ? 58 : 0, Margin = new Thickness(4, 12, Reglages.Assistant ? 100 : 12, 0), Child = p };
        }

        private static StackPanel Titree(string titre, params FrameworkElement[] e)
        {
            var c = new StackPanel();
            c.Children.Add(Place(Texte(titre, 24, Gras), 4, 0, 0, 10));
            foreach (var x in e) c.Children.Add(Place(x, 4, 4, 4, 8));
            return c;
        }

        private static Grid DeuxColonnes(FrameworkElement gauche, FrameworkElement droite) => Place(Colonnes("* 24 * 12", gauche, new Border(), droite, new Border()), 0, 0, 0, 0);

        /// <summary>Change un réglage, puis redessine. Un refus de Windows est dit simplement.</summary>
        private void Essai(string quoi, Action faire)
        {
            Tenter(quoi, faire);
            DessinerPage();
        }

        private static Dictionary<string, long> MemoireParFamille()
        {
            if (Ordinateur.Exemple) return new Dictionary<string, long> { { "discord", 540L << 20 } };
            var p = Ordinateur.Processus();
            var f = Memoire.Familles(p);
            return p.GroupBy(x => f[x.Id]).ToDictionary(g => g.Key, g => g.Sum(x => x.Octets));
        }

        private FrameworkElement LienWindows(string titre, string detail, string adresse) => LargeBouton(titre, detail, Texte("Ouvrir", 17, Demi, Doux), () => Vers(adresse), titre);

        // ---- À l'allumage

        private UIElement SegmentDemarrage(out string bas)
        {
            bas = "L’effet se voit au prochain allumage, et tu peux tout remettre. OneDrive coupé ne sauvegarde plus tes fichiers. L’antivirus et les mises à jour restent toujours actifs.";
            var programmes = new List<ProgrammeAuDemarrage>();
            var memoire = new Dictionary<string, long>();
            Tenter("Programmes au démarrage", () => { programmes = Allegement.AuDemarrage(); memoire = MemoireParFamille(); });
            var gauche = Titree("Démarre avec Windows");
            foreach (var p in programmes)
            {
                memoire.TryGetValue(Memoire.Famille(p.Processus), out var octets);
                var b = p.Modifiable
                    ? Interrupteur(p.Nom, octets > 0 ? "Utilise " + Memoire.Taille(octets) + " en ce moment" : "Ne tourne pas en ce moment", p.Actif, () => Essai(p.Nom, () => Allegement.Changer(p, !p.Actif)))
                    : LargeBouton(p.Nom, "Pour tout le PC. " + (p.Actif ? "Se coupe dans Windows" : "Déjà coupé"), Texte("Ouvrir", 17, Demi, Doux), () => Vers("ms-settings:startupapps"), p.Nom);
                gauche.Children.Add(Place(b, 4, 4, 4, 8));
            }
            if (programmes.Count == 0) gauche.Children.Add(Place(Paragraphe("Aucun programme trouvé ici. Regarde aussi dans les réglages de Windows.", 18), 4, 8));
            var droite = Titree("Extras de Windows", Allegement.Extras.Select(e => (FrameworkElement)Interrupteur(e.Nom, e.Detail, e.Actif, () => Essai(e.Nom, () => e.Actif = !e.Actif)))
                .Concat(new[]
                {
                    LienWindows("Widgets", "La météo et les infos : environ 130 Mo", "ms-settings:taskbar"),
                    LienWindows("Tout voir dans Windows", "Y compris les applis du Store", "ms-settings:startupapps")
                }).ToArray());
            return DeuxColonnes(gauche, droite);
        }

        // ---- En ce moment

        private async void LireDerriere()
        {
            if (lectureDerriere) return;
            lectureDerriere = true;
            var avecFenetre = ouverts.Select(o => o.Processus).ToList();
            try
            {
                derriere = await Task.Run(() => ArrierePlan.Lister(avecFenetre));
                if (segmentAlleger == AvantUnJeu) deuxCartes = await CarteGraphique.AuChoix();
            }
            finally { lectureDerriere = false; }
            if (PageActuelle == "Alléger" && (segmentAlleger == EnCeMoment || segmentAlleger == AvantUnJeu)) DessinerPage();
        }

        private UIElement SegmentEnCeMoment(out string bas)
        {
            bas = "Un programme arrêté revient quand tu l’ouvres, ou au prochain allumage s’il démarre avec Windows. Tanière ne propose jamais d’arrêter Windows, l’antivirus ou le matériel.";
            if (derriere == null) { LireDerriere(); return Place(Paragraphe("Je regarde ce qui tourne…", 20), 4, 8); }
            var auDemarrage = new HashSet<string>();
            Tenter("Programmes au démarrage", () => auDemarrage = new HashSet<string>(Allegement.AuDemarrage().Where(p => p.Actif).Select(p => Memoire.Famille(p.Processus))));
            const long Negligeable = 8L << 20;
            var libres = derriere.Where(p => p.Sorte == Sorte.Libre && p.Octets >= Negligeable).ToList();
            var gauche = Titree(libres.Count == 0 ? "Rien à arrêter" : libres.Count + (libres.Count > 1 ? " programmes" : " programme") + ", " + Memoire.Taille(libres.Sum(p => p.Octets)));
            foreach (var p in libres)
            {
                var arreter = BoutonTexte("Arrêter", false, () => Confirmer("Arrêter " + p.Nom + " ?", "Il rend " + Memoire.Taille(p.Octets) + " de mémoire. S’il télécharge ou s’il attend un message, laisse-le plutôt.", "Arrêter", () => { Arreter(p.Famille, p.Nom); derriere = null; }), 50, true);
                AutomationProperties.SetName(arreter, "Arrêter " + p.Nom);
                gauche.Children.Add(Place(Fiche(p.Nom, auDemarrage.Contains(p.Famille) ? "Revient à chaque allumage" : "", Memoire.Taille(p.Octets), arreter), 4, 4, 4, 8));
            }
            if (libres.Count == 0) gauche.Children.Add(Place(Paragraphe("Aucun programme inutile ne tourne derrière en ce moment.", 18), 4, 4));

            FrameworkElement Groupe(string titre, Sorte s)
            {
                var l = derriere.Where(p => p.Sorte == s && p.Famille != Programmes.Taniere && p.Octets > 0).ToList();
                var noms = string.Join(", ", l.Take(4).Select(p => p.Nom)) + (l.Count > 4 ? "…" : "");
                return Fiche(titre, l.Count == 0 ? "Rien" : noms, Memoire.Taille(l.Sum(p => p.Octets)), null);
            }
            return DeuxColonnes(gauche, Titree("Laissés tranquilles", Groupe("Matériel", Sorte.Materiel), Groupe("Protection", Sorte.Protection), Groupe("Windows", Sorte.Windows),
                Fiche("Tanière", "Ce qu’elle prend elle-même", Memoire.Taille(derriere.Where(p => p.Famille == Programmes.Taniere).Sum(p => p.Octets)), null)));
        }

        /// <summary>Une ligne d'information, avec ou sans bouton à droite.</summary>
        private static FrameworkElement Fiche(string titre, string detail, string valeur, Button action)
        {
            var textes = Colonne(3, Texte(titre, 20, Demi));
            if (detail.Length > 0) textes.Children.Add(Texte(detail, 16, Normal, Doux));
            textes.VerticalAlignment = VerticalAlignment.Center;
            var v = Texte(valeur, 19, Demi);
            v.Margin = new Thickness(14, 0, action == null ? 0 : 18, 0);
            return new Plaque { Height = 82, Child = Place(Colonnes("* a a", textes, v, action ?? (UIElement)new Border()), 24, 0, action == null ? 24 : 15) };
        }

        // ---- Avant un jeu

        private UIElement SegmentAvantUnJeu(out string bas)
        {
            bas = "Rien n’est fermé sans que tu l’aies choisi ici. Un programme qui a un travail à enregistrer pose sa question avant. Le jeu lui-même n’est jamais touché.";
            if (derriere == null) LireDerriere();
            var jeux = new HashSet<string>(Reglages.Entrees.Where(e => e.EstJeu).SelectMany(Memoire.ProgrammesDe));
            var noms = new Dictionary<string, string>();
            foreach (var o in ouverts.Where(o => o.Cible.Length == 0 && !Memoire.EstLanceur(o) && o.Processus != "explorer" && Memoire.BoutonDe(o, Reglages.Entrees)?.EstJeu != true)) noms[o.Processus] = o.Nom;
            foreach (var p in (derriere ?? new List<ArrierePlan.Programme>()).Where(p => p.Sorte == Sorte.Libre && p.Octets > 20L << 20 && !jeux.Contains(p.Famille)))
                if (!noms.ContainsKey(p.Famille)) noms[p.Famille] = p.Nom;
            foreach (var f in Reglages.ArreterAvantJeu.Where(f => !noms.ContainsKey(f))) noms[f] = Ordinateur.NomLisible(f, 0, char.ToUpper(f[0]) + f.Substring(1));

            var gauche = Titree("À fermer quand je lance un jeu");
            foreach (var n in noms.OrderByDescending(n => Reglages.ArreterAvantJeu.Contains(n.Key)).ThenBy(n => n.Value, StringComparer.CurrentCultureIgnoreCase))
            {
                var choisi = Reglages.ArreterAvantJeu.Contains(n.Key);
                gauche.Children.Add(Place(Interrupteur(n.Value, choisi ? "Se ferme avant le jeu" : "Reste ouvert", choisi, () =>
                {
                    if (!Reglages.ArreterAvantJeu.Remove(n.Key)) Reglages.ArreterAvantJeu.Add(n.Key);
                    Enregistrer();
                    DessinerPage();
                }), 4, 4, 4, 8));
            }
            if (noms.Count == 0) gauche.Children.Add(Place(Paragraphe(derriere == null ? "Je regarde ce qui tourne…" : "Rien d’autre ne tourne en ce moment. Ouvre tes logiciels habituels, puis reviens ici.", 18), 4, 4));

            Button Choix(string t, string d, bool actif, Action changer) => Interrupteur(t, d, actif, () => { changer(); Enregistrer(); DessinerPage(); });
            var droite = new List<FrameworkElement>
            {
                Choix("Tout rouvrir après le jeu", "Ce qui a été fermé revient tout seul", Reglages.RouvrirApres, () => Reglages.RouvrirApres = !Reglages.RouvrirApres),
                Choix("Vérifier la mémoire avant", "Propose de fermer, ne ferme rien seule", Reglages.VerifierAvantJeu, () => Reglages.VerifierAvantJeu = !Reglages.VerifierAvantJeu),
                Choix("Couper le bureau Windows", "Rend 100 à 300 Mo, revient après", Reglages.CouperBureau, () => Reglages.CouperBureau = !Reglages.CouperBureau)
            };
            if (deuxCartes)
                droite.Add(Choix("Carte graphique puissante", "Pour chaque jeu, dès la deuxième partie", Reglages.CartePuissante, () =>
                {
                    Reglages.CartePuissante = !Reglages.CartePuissante;
                    if (!Reglages.CartePuissante) Tenter("Carte graphique", () => CarteGraphique.Rendre(Reglages));
                }));
            return DeuxColonnes(gauche, Titree("Pendant le jeu", droite.ToArray()));
        }

        // ---- Ménage

        private sealed class EtatMenage { public Menage.Bilan Provisoires; public long Corbeille; }

        private EtatMenage menage;
        private bool lectureMenage, avecProvisoires = true, avecCorbeille;

        private async void LireMenage()
        {
            if (lectureMenage) return;
            lectureMenage = true;
            try
            {
                menage = await Task.Run(() => new EtatMenage
                {
                    Provisoires = Ordinateur.Exemple ? new Menage.Bilan { Octets = 1380L << 20, Fichiers = 412 } : Menage.Analyser(Stockage.Provisoires, Stockage.AssezVieux),
                    Corbeille = Stockage.Corbeille()
                });
            }
            finally { lectureMenage = false; }
            if (PageActuelle == "Alléger" && segmentAlleger == LeMenage) DessinerPage();
        }

        private UIElement SegmentMenage(out string bas)
        {
            bas = "Les fichiers provisoires de moins de deux jours sont gardés : une installation peut encore s’en servir. Tes documents et tes photos ne sont jamais touchés.";
            Stockage.Lire(out var taille, out var libre);
            var peu = libre < 20L << 30;
            var disque = new Plaque
            {
                Child = Colonne(16, Colonnes("* a", Texte(Math.Round(Memoire.EnGo(libre)) + " Go libres", 26, Gras), Texte("sur " + Math.Round(Memoire.EnGo(taille)) + " Go", 18, Normal, Doux)),
                    Jauge(1 - (double)libre / taille, 14, Interface.Style.Ligne, peu ? Alerte : Bleu))
            };
            Place((FrameworkElement)disque.Child, 24, 20, 24, 24);
            var droite = Titree("Pour aller plus loin",
                LienWindows("Désinstaller des logiciels", "Ceux qui ne servent plus prennent de la place", "ms-settings:appsfeatures"),
                LienWindows("Nettoyage par Windows", "Peut se faire tout seul chaque mois", "ms-settings:storagesense"));
            var gauche = Titree("Le disque", disque);
            if (menage == null)
            {
                LireMenage();
                gauche.Children.Add(Place(Paragraphe("Je cherche ce qui peut partir…", 18), 4, 8));
                return DeuxColonnes(gauche, droite);
            }
            CheckBox Case(string nom, string detail, bool coche, Action<bool> changer)
            {
                var c = CaseACocher(nom, detail, coche);
                c.Checked += (_, __) => changer(true);
                c.Unchecked += (_, __) => changer(false);
                return c;
            }
            gauche.Children.Add(Place(Case("Fichiers provisoires", Memoire.Taille(menage.Provisoires.Octets), avecProvisoires, x => avecProvisoires = x), 4, 6, 4));
            gauche.Children.Add(Place(Case("Corbeille", Memoire.Taille(menage.Corbeille), avecCorbeille, x => avecCorbeille = x), 4, 0, 4));
            var nettoyer = BoutonTexte("Nettoyer", true, Nettoyer);
            nettoyer.HorizontalAlignment = HorizontalAlignment.Left;
            gauche.Children.Add(Place(nettoyer, 4, 14, 4, 8));
            return DeuxColonnes(gauche, droite);
        }

        private void Nettoyer()
        {
            if (!avecProvisoires && !avecCorbeille) { Annoncer("Coche d’abord ce qui doit partir"); return; }
            if (avecCorbeille && menage.Corbeille > 0) Confirmer("Vider aussi la corbeille ?", "Ce qu’elle contient sera effacé pour de bon.", "Tout nettoyer", Faire);
            else Faire();

            async void Faire()
            {
                Annoncer("Ménage en cours…");
                var (provisoires, corbeille, contenu) = (avecProvisoires, avecCorbeille, menage.Corbeille);
                var octets = await Task.Run(() =>
                {
                    if (Ordinateur.Exemple) return 0;
                    var b = provisoires ? Menage.Vider(Stockage.Provisoires, Stockage.AssezVieux).Octets : 0;
                    return b + (corbeille && contenu > 0 && Stockage.ViderCorbeille() ? contenu : 0);
                });
                menage = null;
                avecCorbeille = false;
                Annoncer(octets > 0 ? Memoire.Taille(octets) + " libérés" : "Il n’y avait rien à enlever");
                if (PageActuelle == "Alléger") DessinerPage();
            }
        }

        // ---- Briques partagées avec les Réglages

        private static CheckBox CaseACocher(string nom, string detail, bool coche)
        {
            var c = new CheckBox
            {
                Content = Colonnes("* a", Texte(nom, 20, Demi), Texte(detail, 18, Normal, Doux)), IsChecked = coche,
                Height = 52, VerticalContentAlignment = VerticalAlignment.Center, HorizontalContentAlignment = HorizontalAlignment.Stretch, Foreground = Encre,
                Cursor = Cursors.Hand, FocusVisualStyle = null, Template = GabaritCase()
            };
            AutomationProperties.SetName(c, nom);
            return UneFois(c);
        }

        private static Button Interrupteur(string t, string d, bool actif, Action changer)
        {
            var rond = new Border { Width = 32, Height = 32, CornerRadius = new CornerRadius(16), Background = Blanc, HorizontalAlignment = actif ? HorizontalAlignment.Right : HorizontalAlignment.Left };
            var inter = new Border { Width = 72, Height = 42, CornerRadius = new CornerRadius(21), Padding = new Thickness(5), Background = actif ? Bleu : Gris, Child = rond };
            // Le nom lu ne change pas avec l'état : le clavier retrouve ainsi le bouton après le clic.
            var b = LargeBouton(t, d, inter, changer, t);
            AutomationProperties.SetItemStatus(b, actif ? "activé" : "désactivé");
            return b;
        }

        private static Button LargeBouton(string t, string d, UIElement droite, Action clic, string lu)
        {
            var textes = Colonne(3, Texte(t, 20, Demi), Texte(d, 16, Normal, Doux));
            textes.VerticalAlignment = VerticalAlignment.Center;
            textes.Margin = new Thickness(0, 0, 14, 0);
            var b = Bouton(Colonnes("* a", textes, droite), Panneau, 22, clic, lu);
            b.Height = 82;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(24, 0, 24, 0);
            return UneFois(b);
        }
    }
}
