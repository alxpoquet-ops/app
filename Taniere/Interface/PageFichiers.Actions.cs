using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Ce qu'on fait d'un fichier. Le clic droit de Windows, en grands boutons.</summary>
    internal sealed partial class Fenetre
    {
        /// <summary>Les fichiers copiés ou coupés d'ici, en attente du bon dossier.</summary>
        private List<string> aColler;
        private bool aDeplacer;
        private string dernierTouche;

        // ---- Toucher un fichier

        private void CliquerElement(TuileFichier b)
        {
            var f = b.Fichier;
            var touches = Keyboard.Modifiers;
            if (touches == ModifierKeys.Shift && dernierTouche != null && elements.FindIndex(e => e.Chemin == dernierTouche) is int de && de >= 0)
            {
                var a = elements.IndexOf(f);
                for (var i = Math.Min(de, a); i <= Math.Max(de, a); i++) choix.Add(elements[i].Chemin);
                enChoix = true;
                DessinerPage();
                return;
            }
            dernierTouche = f.Chemin;
            if (touches == ModifierKeys.Control && !enChoix)
            {
                enChoix = true;
                choix.Add(f.Chemin);
                DessinerPage();
            }
            else if (enChoix)
            {
                if (!choix.Remove(f.Chemin)) choix.Add(f.Chemin);
                b.Marquer(true, choix.Contains(f.Chemin));
                AutomationProperties.SetItemStatus(b, choix.Contains(f.Chemin) ? "choisi" : "");
                barreFichiers.Child = Barre();
            }
            else if (ici == Endroit.LaCorbeille) ActionsSur(b);
            else OuvrirElement(f);
        }

        private void ToutChoisir()
        {
            var tout = choix.Count == elements.Count;
            choix.Clear();
            if (!tout) choix.UnionWith(elements.Select(e => e.Chemin));
            DessinerPage();
        }

        private void FinirChoix()
        {
            enChoix = false;
            choix.Clear();
            DessinerPage();
        }

        /// <summary>Ce que visent les raccourcis du clavier : les fichiers cochés, sinon celui sous les doigts.</summary>
        private List<Element> Vises() => enChoix && choix.Count > 0 ? elements.Where(e => choix.Contains(e.Chemin)).ToList()
            : Keyboard.FocusedElement is TuileFichier t ? new List<Element> { t.Fichier } : new List<Element>();

        /// <summary>Les raccourcis de l'Explorateur. Rend vrai si la touche a servi.</summary>
        private bool RaccourciFichiers(Key k, ModifierKeys m)
        {
            var v = Vises();
            var ordinaire = ici != Endroit.LaCorbeille;
            if (m == ModifierKeys.Control && k == Key.A && elements.Count > 0) { enChoix = true; choix.UnionWith(elements.Select(e => e.Chemin)); DessinerPage(); return true; }
            if (m == ModifierKeys.Control && (k == Key.C || k == Key.X) && v.Count > 0 && ordinaire) { Garder(v, k == Key.X); return true; }
            if (m == ModifierKeys.Control && k == Key.V && !Special) { Coller(ici); return true; }
            if (m == (ModifierKeys.Control | ModifierKeys.Shift) && k == Key.N && !Special) { NouveauDossier(); return true; }
            if (m == ModifierKeys.Control && k == Key.Z) { Defaire(); return true; }
            if (m == ModifierKeys.None && k == Key.F2 && v.Count == 1 && ordinaire) { Renommer(v[0]); return true; }
            if (m == ModifierKeys.None && k == Key.Delete && v.Count > 0 && ordinaire) { Supprimer(v); return true; }
            if (m == ModifierKeys.Alt && k == Key.Enter && v.Count == 1 && ordinaire) { Proprietes(v[0]); return true; }
            if (m == ModifierKeys.None && k == Key.Back) { Remonter(); return true; }
            if ((k == Key.Apps || (m == ModifierKeys.Shift && k == Key.F10)) && Keyboard.FocusedElement is TuileFichier t) { ActionsSur(t); return true; }
            return false;
        }

        // ---- La barre du bas : ce qui est choisi, ou ce qui attend d'être collé

        private FrameworkElement Barre()
        {
            var place = Reglages.Assistant ? 92 : 8; // la bulle de l'assistant reste libre
            if (enChoix)
            {
                Button Action(string t, bool principal, Action a, bool possible = true)
                {
                    var b = BoutonTexte(t, principal, a, 56);
                    b.Padding = new Thickness(20, 0, 20, 0);
                    b.IsEnabled = possible;
                    return b;
                }
                var v = elements.Where(e => choix.Contains(e.Chemin)).ToList();
                var nombre = Texte(v.Count == 0 ? "Touche les fichiers" : v.Count + (v.Count > 1 ? " choisis" : " choisi"), 18, Demi);
                var boutons = ici == Endroit.LaCorbeille
                    ? Rangee(10, Action("Remettre à leur place", true, () => Restaurer(v), v.Count > 0), Action("Terminé", false, FinirChoix))
                    : Rangee(10, Action("Supprimer", false, () => Supprimer(v), v.Count > 0), Action("Copier vers…", true, () => EnvoyerVers(v, false), v.Count > 0),
                        Action("Déplacer vers…", false, () => EnvoyerVers(v, true), v.Count > 0), Action("Plus…", false, () => Actions(v), v.Count > 0), Action("Terminé", false, FinirChoix));
                return Place(Colonnes("* a", nombre, boutons), 8, 12, place);
            }
            if (aColler == null) return null;
            var texte = aColler.Count > 1 ? aColler.Count + (aDeplacer ? " éléments à déplacer" : " éléments copiés") : "« " + Path.GetFileName(aColler[0].TrimEnd('\\')) + " » " + (aDeplacer ? "à déplacer" : "copié");
            var coller = BoutonTexte("Coller ici", true, () => Coller(ici), 56);
            coller.IsEnabled = !Special;
            var bande = new Plaque { Child = Place(Colonnes("* a", Texte(texte + (Special ? ". Ouvre le dossier où le mettre." : ""), 18, Demi), Rangee(10, BoutonTexte("Annuler", false, () => { aColler = null; Dossiers.Oublier(); barreFichiers.Child = null; Taire(); }, 56, true), coller)), 22, 10, 10, 10) };
            return Place(bande, 6, 12, place);
        }

        // ---- Le clic droit, en grand

#if ESSAI
        /// <summary>Le clic droit des photos d'essai.</summary>
        public void ActionsSurLePremier() => Actions(new List<Element> { elements.First(e => !e.EstDossier) });
#endif

        private void ActionsSur(TuileFichier b) => Actions(enChoix && choix.Contains(b.Fichier.Chemin) ? elements.Where(e => choix.Contains(e.Chemin)).ToList() : new List<Element> { b.Fichier });

        private void Actions(List<Element> v)
        {
            var f = v[0];
            var seul = v.Count == 1;
            var l = new List<FrameworkElement>();
            void A(string icone, string nom, Action faire) => l.Add(BoutonAction(icone, nom, () => { FermerQuestion(); faire(); }));
            if (ici == Endroit.LaCorbeille)
            {
                A("retour", "Remettre à sa place", () => Restaurer(v));
                A("ecran", "Voir la corbeille de Windows", () => DansWindows("shell:RecycleBinFolder"));
            }
            else
            {
                if (seul) A("jouer", "Ouvrir", () => OuvrirElement(f));
                if (seul && !f.EstDossier) A("grille", "Ouvrir avec…", () => Dossiers.OuvrirAvec(Poignee, f.Chemin));
                if (seul && f.Ou.Length > 0) A("dossier", "Ouvrir son dossier", () => AllerDans(f.Ou, f.Nom));
                A("copier", "Copier", () => Garder(v, false));
                A("ciseaux", "Couper", () => Garder(v, true));
                A("versdroite", "Copier vers…", () => EnvoyerVers(v, false));
                A("versdroite", "Déplacer vers…", () => EnvoyerVers(v, true));
                if (seul) A("crayon", "Renommer", () => Renommer(f));
                A("corbeille", "Supprimer", () => Supprimer(v));
                if (seul && Path.GetExtension(f.Nom).Equals(".zip", StringComparison.OrdinalIgnoreCase)) A("archive", "Extraire ici", () => Extraire(f));
                else A("archive", "Compresser en zip", () => Compresser(v));
                if (seul && !f.EstDossier && !Ordinateur.Exemple && Dossiers.SImprime(f.Chemin)) A("imprimante", "Imprimer", () => Tenter("Impression de " + f.Nom, () => Logiciels.Imprimer(f.Chemin)));
                if (seul && Path.GetExtension(f.Nom).Equals(".exe", StringComparison.OrdinalIgnoreCase)) A("bouclier", "Ouvrir en administrateur", () => Tenter("Ouverture en administrateur de " + f.Nom, () => Logiciels.EnAdministrateur(f.Chemin)));
                if (seul) A("grenier", "Mettre sur l’accueil", () => PoserSurLAccueil(f));
                if (seul && f.EstDossier && Reglages.Endroits.All(e => !e.Chemin.Equals(f.Chemin, StringComparison.OrdinalIgnoreCase))) A("epingle", "Garder à gauche", () => GarderAGauche(f));
                if (seul) A("lien", "Copier son adresse", () => Annoncer(Dossiers.RetenirTexte(f.Chemin) ? "Adresse copiée" : "La copie n’a pas marché"));
                if (!enChoix) A("coche", "Choisir plusieurs", () => { enChoix = true; choix.Add(f.Chemin); DessinerPage(); });
                // Le vrai Explorateur, avec ce fichier choisi : ce que d'autres logiciels ajoutent au clic droit de Windows s'y trouve.
                if (seul) A("ecran", "Montrer dans Windows", () => OuvrirDevant("Montrer " + f.Nom, () => { Bureau.Remettre(); Logiciels.Demarrer("explorer.exe", "/select,\"" + f.Chemin + "\""); }));
                if (seul) A("info", "Propriétés", () => Proprietes(f));
            }
            var c = new StackPanel();
            const int ParRangee = 3;
            for (var i = 0; i < l.Count; i += ParRangee) c.Children.Add(Place(Egales(12, Enumerable.Range(i, ParRangee).Select(n => n < l.Count ? l[n] : new Border()).ToArray()), 4, 4, 12, 4));
            Demander(seul ? f.Nom : v.Count + " éléments", new Border { MaxHeight = 470, Child = Defilante(c) }, 1080, BoutonTexte("Fermer", false, FermerQuestion));
        }

        /// <summary>Un programme, un dossier ou un document devient un gros bouton de l'accueil.</summary>
        private void PoserSurLAccueil(Element f)
        {
            var cible = (f.EstDossier ? "dossier:" : "fichier:") + f.Chemin;
            if (Reglages.Entrees.Any(e => e.Cible.Equals(cible, StringComparison.OrdinalIgnoreCase))) { Annoncer("Il est déjà sur l’accueil"); return; }
            if (f.Genre == Genre.Programme) { MettreSurLAccueil(new AppInstallee { Nom = Path.GetFileNameWithoutExtension(f.Nom), Cible = cible, Programme = f.Chemin }, false); return; }
            Reglages.Entrees.Add(new Entree { Nom = f.NomCourt.Length > 40 ? f.NomCourt.Substring(0, 40) : f.NomCourt, Cible = cible, Icone = TuileFichier.IconeDe(f.Genre), Couleur = TuileFichier.CouleurDe(f.Genre) });
            Enregistrer();
            Annoncer("« " + f.NomCourt + " » est sur l’accueil");
        }

        /// <summary>Un bouton d'une liste d'actions : son dessin, puis ce qu'il fait.</summary>
        private static Button BoutonAction(string icone, string nom, Action clic)
        {
            var b = Bouton(Colonnes("44 *", Aligne(Icones.Creer(icone, 25, Encre)), Texte(nom, 18, Demi)), Panneau, 18, clic, nom);
            b.Height = 60;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(18, 0, 14, 0);
            return b;
        }

        // ---- Ouvrir

        private void OuvrirElement(Element f)
        {
            if (f.EstDossier) { if (f.Ou.Length > 0) AllerDans(f.Chemin); else Naviguer(f.Chemin); }
            else if (f.Genre == Genre.Photo) MontrerPhoto(f);
            else if (f.Genre == Genre.Programme && !EstUnRaccourci(f))
                Confirmer("Ouvrir ce programme ?", "« " + f.Nom + " » n’est pas un document : il va s’exécuter sur ce PC. Ouvre-le seulement si tu sais d’où il vient.", "Ouvrir", () => OuvrirAvecWindows(f));
            else OuvrirAvecWindows(f);
        }

        private static bool EstUnRaccourci(Element f) => Path.GetExtension(f.Nom).Equals(".lnk", StringComparison.OrdinalIgnoreCase) && Path.GetDirectoryName(f.Chemin) == Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);

        private void OuvrirAvecWindows(Element f)
        {
            if (Ordinateur.Exemple || EnRoute(f.Chemin, f.NomCourt)) return;
            Bureau.Remettre(); // les lecteurs de Windows en ont besoin
            var a = Guetter(null, f.Nom);
            try
            {
                Logiciels.Demarrer(f.Chemin, null, Path.GetDirectoryName(f.Chemin));
                lances[f.Chemin] = DateTime.Now;
                Accompagner(a, "Ouverture " + Programmes.De(f.NomCourt));
            }
            catch (Win32Exception) when (f.Genre != Genre.Programme && !f.EstDossier)
            {
                // Aucun logiciel choisi pour ce genre de fichier : Windows propose la liste, comme d'habitude.
                Dossiers.OuvrirAvec(Poignee, f.Chemin);
            }
            catch (Exception e) when (e is Win32Exception || e is IOException || e is InvalidOperationException)
            {
                Journal.Noter("Ouverture de " + f.Chemin, e);
                Signaler("Ce fichier ne s’ouvre pas", "Aucun logiciel de ce PC ne sait lire « " + f.Nom + " », ou Windows a refusé.");
            }
        }

        private void DansWindows(string chemin) => OuvrirDevant("Ouverture de " + chemin, () =>
        {
            Bureau.Remettre();
            Logiciels.Demarrer("explorer.exe", chemin == Endroit.CePc ? "shell:MyComputerFolder" : chemin.StartsWith("shell:") ? chemin : "\"" + chemin + "\"");
        });

        // ---- Copier, déplacer, coller

        private void Garder(List<Element> v, bool couper)
        {
            if (!Dossiers.Retenir(v.Select(e => e.Chemin), couper)) { Annoncer("La copie n’a pas marché. Essaie encore."); return; }
            aColler = v.Select(e => e.Chemin).ToList();
            aDeplacer = couper;
            Annoncer(couper ? "Maintenant, ouvre le bon dossier puis « Coller ici »" : "Copié. Colle dans un dossier, ou avec Ctrl + V dans Discord ou un mail");
            FinirChoix();
        }

        private async void Coller(string vers)
        {
            var quoi = Dossiers.Retenus(out var couper);
            if (quoi.Count == 0 && aColler != null) { quoi = aColler; couper = aDeplacer; }
            if (quoi.Count == 0) { Annoncer("Rien à coller. Copie d’abord un fichier."); return; }
            if (await Envoyer(quoi, vers, "", couper) && couper) Dossiers.Oublier();
            aColler = null;
            if (barreFichiers != null) barreFichiers.Child = Barre();
        }

        private void EnvoyerVers(List<Element> v, bool deplacer)
        {
            var quoi = v.Select(e => e.Chemin).ToList();
            var liste = new StackPanel();
            foreach (var e in Dossiers.Habituels(Reglages).Concat(disques).Where(e => !(Fichiers.Contient(ici, e.Chemin) && Fichiers.Contient(e.Chemin, ici))))
                liste.Children.Add(Resultat(Icones.Creer(e.Icone, 28, Encre), e.Nom, "", () => { FermerQuestion(); _ = Envoyer(quoi, e.Chemin, e.Nom, deplacer); }));
            void Ailleurs()
            {
                var d = Dossiers.Choisir(Poignee, deplacer ? "Déplacer dans quel dossier ?" : "Copier dans quel dossier ?");
                if (d == null) return;
                FermerQuestion();
                _ = Envoyer(quoi, d, Path.GetFileName(d.TrimEnd('\\')), deplacer);
            }
            Demander(deplacer ? "Déplacer vers" : "Copier vers", new Border { Child = Defilante(liste), MaxHeight = 440 }, 700, BoutonTexte("Un autre dossier", false, Ailleurs), null, new[] { BoutonTexte("Annuler", false, FermerQuestion) });
        }

        /// <summary>Windows fait le travail, avec sa propre barre de progression. Rend vrai si tout y est.</summary>
        private async Task<bool> Envoyer(List<string> quoi, string vers, string nom, bool deplacer)
        {
            if (quoi.Any(q => Fichiers.Contient(q, vers))) { Signaler("Impossible", "Un dossier ne peut pas être mis à l’intérieur de lui-même."); return false; }
            if (deplacer && quoi.All(q => string.Equals(Path.GetDirectoryName(q.TrimEnd('\\')), vers.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))) { Annoncer("C’est déjà ici"); return true; }
            Annoncer(deplacer ? "Déplacement en cours…" : "Copie en cours…");
            string Arrivee(string q) => Path.Combine(vers, Path.GetFileName(q.TrimEnd('\\')));
            // Ce qui portait déjà ce nom à l'arrivée n'est pas à nous : « Annuler » n'y touchera pas.
            var neufs = await Task.Run(() => quoi.Where(q => !Dossiers.Existe(Arrivee(q))).ToList());
            var ok = deplacer ? await Dossiers.Deplacer(Poignee, quoi, vers) : await Dossiers.Copier(Poignee, quoi, vers);
            var faits = await Task.Run(() => neufs.Where(q => Dossiers.Existe(Arrivee(q)) && (!deplacer || !Dossiers.Existe(q))).ToList());
            var fait = deplacer ? "déplacé" : "copié";
            var dit = ok ? (quoi.Count > 1 ? quoi.Count + " éléments " + fait + "s" : char.ToUpper(fait[0]) + fait.Substring(1)) + (nom.Length > 0 ? " dans " + nom : "") : "Tout n’a pas pu être " + fait;
            if (faits.Count == 0) Annoncer(dit);
            else if (!deplacer) PouvoirDefaire(dit, "copie", () => Dossiers.Supprimer(Poignee, faits.Select(Arrivee)));
            else PouvoirDefaire(dit, "déplacement", async () =>
            {
                var tout = true;
                foreach (var g in faits.GroupBy(Fichiers.Parent)) tout &= await Dossiers.Deplacer(Poignee, g.Select(Arrivee), g.Key + "\\");
                return tout;
            });
            if (faits.Count > 0 && vers == ici && cherche.Length == 0) repereFichier = Path.GetFileName(faits[0].TrimEnd('\\'));
            if (ok && enChoix) FinirChoix();
            Rafraichir(deplacer ? quoi : null);
            return ok;
        }

        /// <summary>Relit le dossier. Dans une liste trouvée par recherche, ce qui est parti est seulement retiré.</summary>
        private void Rafraichir(ICollection<string> partis)
        {
            if (cherche.Length > 0 && partis != null)
            {
                elements = elements.Where(e => !partis.Contains(e.Chemin) || File.Exists(e.Chemin) || Directory.Exists(e.Chemin)).ToList();
                choix.IntersectWith(elements.Select(e => e.Chemin));
                if (PageActuelle == "Fichiers") DessinerPage();
            }
            Relire();
        }

        private void Supprimer(List<Element> v) => Supprimer(v.Select(e => e.Chemin).ToList(), v[0].NomCourt);

        private void Supprimer(List<string> quoi, string nom = null)
        {
            // Un disque du réseau ou une clé n'a pas de corbeille.
            var sansCorbeille = quoi.Any(q => Fichiers.EstReseau(q) || new DriveInfo(Path.GetPathRoot(q)).DriveType != DriveType.Fixed);
            var combien = quoi.Count > 1 ? quoi.Count + " éléments" : "« " + (nom ?? Path.GetFileName(quoi[0].TrimEnd('\\'))) + " »";
            Confirmer("Supprimer " + combien + " ?", sansCorbeille ? "Attention : ici, il n’y a pas de corbeille. Ce sera définitif." : "Tu pourras encore les retrouver dans la corbeille.", "Supprimer", async () =>
            {
                var ok = await Dossiers.Supprimer(Poignee, quoi);
                if (ok && !sansCorbeille) PouvoirDefaire("C’est dans la corbeille", "suppression", () => Dossiers.Rattraper(quoi));
                else Annoncer(ok ? "C’est supprimé" : "Rien n’a été supprimé, ou pas tout");
                if (enChoix) FinirChoix();
                Rafraichir(quoi);
            });
        }

        private async void Restaurer(List<Element> v)
        {
            var remis = 0;
            foreach (var e in v) if (await Dossiers.Restaurer(e)) remis++;
            Annoncer(remis < v.Count ? "Windows n’a pas pu tout remettre" : remis > 1 ? remis + " éléments remis à leur place" : "Remis dans " + Path.GetFileName(v[0].Ou.TrimEnd('\\')));
            FinirChoix();
            Relire();
        }

        private void ViderLaCorbeille() => Confirmer("Vider la corbeille ?", "Ce qui est dedans sera effacé pour de bon.", "Vider", async () =>
        {
            var ok = await Task.Run(() => Ordinateur.Exemple || Stockage.ViderCorbeille());
            Annoncer(ok ? "La corbeille est vide" : "Windows n’a pas voulu la vider");
            Relire();
        });

        // ---- Renommer, créer, compresser

        private void Renommer(Element f)
        {
            // L'extension cachée à l'écran est remise toute seule : sans elle, le fichier ne s'ouvrirait plus.
            var fin = f.Nom.Substring(f.NomCourt.Length);
            DemanderNom("Renommer", f.NomCourt, "Renommer", async nom =>
            {
                if (nom == f.NomCourt) return;
                var neuf = Path.Combine(Fichiers.Parent(f.Chemin) + "\\", nom + fin);
                // Si ce nom est déjà pris, Windows en donne un autre : on ne saurait plus lequel remettre.
                var libre = neuf.Equals(f.Chemin, StringComparison.OrdinalIgnoreCase) || !Dossiers.Existe(neuf);
                var ok = await Dossiers.Renommer(Poignee, f.Chemin, nom + fin);
                if (ok && libre) PouvoirDefaire("C’est renommé", "nouveau nom", () => Dossiers.Renommer(Poignee, neuf, f.Nom));
                else Annoncer(ok ? "C’est renommé" : "Le nom n’a pas pu être changé");
                if (ok) repereFichier = nom + fin;
                if (enChoix) FinirChoix();
                if (cherche.Length > 0) Fouiller(cherche); else Relire();
            });
        }

        private async void Compresser(List<Element> v)
        {
            var ou = v[0].Ou.Length > 0 ? v[0].Ou : ici;
            Annoncer("Compression en cours…");
            var nom = await Dossiers.Compresser(v.Select(e => e.Chemin).ToList(), ou);
            Annoncer(nom == null ? "La compression n’a pas marché" : "« " + nom + " » est prêt");
            if (ou == ici && cherche.Length == 0) repereFichier = nom;
            if (enChoix) FinirChoix();
            Relire();
        }

        private async void Extraire(Element f)
        {
            Annoncer("Extraction en cours…");
            var nom = await Dossiers.Extraire(f.Chemin);
            Annoncer(nom == null ? "Ce zip est abîmé ou protégé" : "Tout est dans le dossier « " + nom + " »");
            if (cherche.Length == 0) repereFichier = nom;
            Relire();
        }

        private void NouveauDossier() => DemanderNom("Nouveau dossier", "", "Créer", nom => Tenter("Nouveau dossier", () =>
        {
            var chemin = Path.Combine(ici, nom);
            if (Directory.Exists(chemin) || File.Exists(chemin)) { Annoncer("Ce nom existe déjà ici"); return; }
            Directory.CreateDirectory(chemin);
            PouvoirDefaire(null, "nouveau dossier", () => Dossiers.Supprimer(Poignee, new[] { chemin }));
            repereFichier = nom;
            Relire();
        }));

        private void NouveauTexte() => DemanderNom("Nouveau document texte", "", "Créer", nom => Tenter("Nouveau document", () =>
        {
            var chemin = Path.Combine(ici, nom + ".txt");
            if (Directory.Exists(chemin) || File.Exists(chemin)) { Annoncer("Ce nom existe déjà ici"); return; }
            File.WriteAllText(chemin, "");
            PouvoirDefaire(null, "nouveau document", () => Dossiers.Supprimer(Poignee, new[] { chemin }));
            repereFichier = nom + ".txt";
            Relire();
            OuvrirAvecWindows(new Element { Nom = nom + ".txt", Chemin = chemin, Genre = Genre.Document });
        }));

        private void DemanderNom(string titre, string depart, string valider, Action<string> faire)
        {
            var cadre = Champ("Nom", out var champ);
            champ.Text = depart;
            champ.MaxLength = 120;
            var refus = Texte("", 17, Normal, Alerte);
            void Valider()
            {
                var r = Fichiers.Refus(champ.Text);
                if (r != null) { refus.Text = r; champ.Focus(); return; }
                FermerQuestion();
                faire(champ.Text.Trim());
            }
            champ.KeyDown += (_, e) => { if (e.Key == Key.Enter) { e.Handled = true; Valider(); } };
            champ.GotKeyboardFocus += (_, __) => champ.SelectAll();
            Demander(titre, Colonne(10, cadre, refus), 700, null, champ, new[] { BoutonTexte("Annuler", false, FermerQuestion), BoutonTexte(valider, true, Valider) });
        }

        // ---- Le dossier affiché

        private void AutresActions()
        {
            var l = new List<FrameworkElement>();
            void A(string icone, string nom, Action faire) => l.Add(BoutonAction(icone, nom, () => { FermerQuestion(); faire(); }));
            var corps = new StackPanel();
            if (souci == null)
            {
                A("plus", "Nouveau dossier", NouveauDossier);
                A("texte", "Nouveau document", NouveauTexte);
                A("coller", "Coller ici", () => Coller(ici));
                A("info", "Propriétés", () => Proprietes(new Element { Nom = Path.GetFileName(ici.TrimEnd('\\')) is string n && n.Length > 0 ? n : endroit.Nom, Chemin = ici, Genre = Genre.Dossier }));
            }
            A("ecran", "Ouvrir dans Windows", () => DansWindows(ici));
            if (gestes.Count > 0) A("retour", "Annuler : " + gestes.Peek().Nom, Defaire);
            if (endroit.Ajoute) A("crayon", "Modifier « " + endroit.Nom + " »", () => ModifierEndroit(endroit));
            else if (!ToutEnHaut) A("epingle", "Garder à gauche", () => GarderAGauche(new Element { Nom = Path.GetFileName(ici.TrimEnd('\\')), Chemin = ici, Genre = Genre.Dossier }));
            for (var i = 0; i < l.Count; i += 2) corps.Children.Add(Place(Egales(12, l[i], i + 1 < l.Count ? l[i + 1] : new Border()), 0, 4, 0, 4));
            var noms = new Dictionary<string, Tri> { ["Nom"] = Tri.Nom, ["Date"] = Tri.Date, ["Taille"] = Tri.Taille, ["Genre"] = Tri.Genre };
            FrameworkElement Choix(string titre, FrameworkElement quoi)
            {
                quoi.HorizontalAlignment = HorizontalAlignment.Right;
                return Place(Colonnes("a *", Texte(titre, 18, Demi), quoi), 4, 12, 0, 0);
            }
            corps.Children.Add(Choix("Ranger par", Segments(noms.First(x => x.Value == tri).Key, x => { FermerQuestion(); tri = noms[x]; hauteurFichiers = 0; if (cherche.Length > 0) { elements = Fichiers.Ranger(elements, tri); DessinerPage(); } else _ = Lire(true); }, noms.Keys.ToArray())));
            corps.Children.Add(Choix("Montrer en", Segments(Reglages.FichiersEnListe ? "Liste" : "Images", x => { FermerQuestion(); Reglages.FichiersEnListe = x == "Liste"; Enregistrer(); hauteurFichiers = 0; DessinerPage(); }, "Images", "Liste")));
            corps.Children.Add(Choix("Fichiers cachés", Segments(Reglages.FichiersCaches ? "Montrés" : "Cachés", x => { FermerQuestion(); Reglages.FichiersCaches = x == "Montrés"; Enregistrer(); _ = Lire(true); }, "Cachés", "Montrés")));
            Demander("Ce dossier", corps, 760, BoutonTexte("Fermer", false, FermerQuestion));
        }

        private void GarderAGauche(Element f)
        {
            Reglages.Endroits.Add(new Endroit { Nom = f.Nom.Length > 30 ? f.Nom.Substring(0, 30) : f.Nom, Chemin = f.Chemin });
            Enregistrer();
            Annoncer("« " + f.Nom + " » reste dans la colonne de gauche");
            DessinerPage();
        }

        private void Proprietes(Element f)
        {
            var arret = new CancellationTokenSource();
            var c = new StackPanel();
            TextBlock Ligne(string nom, string valeur)
            {
                var t = Texte(valeur, 18, Demi);
                t.TextWrapping = TextWrapping.Wrap;
                c.Children.Add(Place(Colonnes("170 *", Texte(nom, 17, Normal, Doux), t), 0, 7, 0, 7));
                return t;
            }
            Ligne("Genre", Fichiers.Sorte(f));
            var taille = Ligne("Taille", f.EstDossier ? "Je compte…" : Fichiers.Poids(f.Octets));
            try
            {
                var infos = f.EstDossier ? (FileSystemInfo)new DirectoryInfo(f.Chemin) : new FileInfo(f.Chemin);
                Ligne("Modifié", infos.LastWriteTime.ToString("d MMMM yyyy à HH:mm"));
                Ligne("Créé", infos.CreationTime.ToString("d MMMM yyyy à HH:mm"));
            }
            catch (Exception e) when (Dossiers.Refuse(e)) { }
            Ligne("Emplacement", Path.GetDirectoryName(f.Chemin.TrimEnd('\\')) ?? f.Chemin);
            async void Compter()
            {
                var r = await Dossiers.Peser(f.Chemin, arret.Token);
                if (!arret.IsCancellationRequested) taille.Text = Fichiers.Poids(r.Key) + ", " + (r.Value > 1 ? r.Value + " fichiers" : r.Value + " fichier");
            }
            c.Unloaded += (_, __) => arret.Cancel();
            if (f.EstDossier) Compter();
            Demander(f.Nom, c, 760, BoutonTexte("Plus de détails", false, () => { FermerQuestion(); Dossiers.Proprietes(Poignee, f.Chemin); }), null, new[] { BoutonTexte("Fermer", true, FermerQuestion) });
        }

        private async void RetirerCle(Endroit d)
        {
            if (Ordinateur.Exemple) return;
            // Nos propres vignettes ne doivent pas la retenir.
            if (endroit != null && Fichiers.Contient(d.Chemin, endroit.Chemin)) Entrer(CePcEntier);
            RendreLaMemoire();
            var ok = await Dossiers.Retirer(d.Chemin);
            if (ok) Annoncer("Tu peux retirer la clé");
            else Signaler("La clé est encore utilisée", "Un fichier de « " + d.Nom + " » est ouvert quelque part. Ferme-le, puis essaie encore.");
            LireDisques();
        }

        // ---- Ajouter un endroit : un dossier du NAS, ou n'importe quel autre

        private void ModifierEndroit(Endroit e)
        {
            var garde = e == null ? null : Reglages.Endroits.FirstOrDefault(x => x.Chemin == e.Chemin);
            var cadreNom = Champ("Son nom, par exemple Le Grenier", out var nom);
            var cadreChemin = Champ(@"Son adresse, par exemple \\grenier\photos", out var chemin);
            nom.MaxLength = 30;
            nom.Text = garde?.Nom ?? "";
            chemin.Text = garde?.Chemin ?? "";
            var refus = Texte("", 17, Normal, Alerte);
            void Parcourir()
            {
                var d = Dossiers.Choisir(Poignee, "Quel dossier ajouter ?");
                if (d == null) return;
                chemin.Text = d;
                if (nom.Text.Trim().Length == 0) nom.Text = Path.GetFileName(d.TrimEnd('\\'));
            }
            void Valider()
            {
                var a = Fichiers.Adresse(chemin.Text);
                if (nom.Text.Trim().Length == 0) { refus.Text = "Donne-lui un nom"; nom.Focus(); return; }
                if (a == null) { refus.Text = @"Il faut l’appareil et le dossier, par exemple \\grenier\photos"; chemin.Focus(); return; }
                if (Reglages.Endroits.Any(x => x != garde && x.Chemin.Equals(a, StringComparison.OrdinalIgnoreCase))) { refus.Text = "Cet endroit est déjà dans la liste"; return; }
                if (garde == null) Reglages.Endroits.Add(garde = new Endroit());
                garde.Nom = nom.Text.Trim();
                garde.Chemin = a;
                Enregistrer();
                FermerQuestion();
                if (PageActuelle != "Fichiers") return;
                Entrer(Dossiers.Habituels(Reglages).First(x => x.Ajoute && x.Chemin == a));
            }
            void Retirer()
            {
                Reglages.Endroits.Remove(garde);
                Enregistrer();
                FermerQuestion();
                Annoncer(garde.Nom + " est retiré de la liste. Ses fichiers n’ont pas bougé.");
                Entrer(Dossiers.Habituels(Reglages).First());
            }
            var parcourir = BoutonTexte("Parcourir", false, Parcourir, 58);
            var gauche = garde == null ? null : BoutonTexte("Retirer", false, Retirer);
            Demander(garde == null ? "Ajouter un endroit" : "Modifier cet endroit",
                Colonne(14, Paragraphe("Un dossier de ton NAS, d’un autre PC de la maison ou de celui-ci. Il restera dans la colonne de gauche.", 18), cadreNom, Colonnes("* 12 a", cadreChemin, new Border(), parcourir), refus),
                800, gauche, nom, new[] { BoutonTexte("Annuler", false, FermerQuestion), BoutonTexte(garde == null ? "Ajouter" : "Enregistrer", true, Valider) });
        }
    }
}
