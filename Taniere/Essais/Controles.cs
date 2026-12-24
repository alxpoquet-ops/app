using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;
using Taniere.Core;
using Taniere.Interface;
using Taniere.Systeme;

namespace Taniere.Essais
{
    /// <summary>
    /// Essaie pour de vrai ce qui touche à Windows, et écrit le résultat. Réservé aux machines d'essai :
    /// essais/preparer.ps1 y pose des programmes, des jeux et un dossier partagé factices.
    /// </summary>
    internal static class Controles
    {
        private static readonly StringBuilder texte = new StringBuilder();
        private static int rates;
        private static string sortie;

        private static void Essai(string nom, Func<string> f)
        {
            var t = Stopwatch.StartNew();
            try { texte.AppendLine("OK    " + nom + " : " + f() + "  (" + t.ElapsedMilliseconds + " ms)"); }
            catch (Exception e) { rates++; texte.AppendLine("RATÉ  " + nom + " : " + e); }
            File.WriteAllText(sortie, texte.ToString(), Encoding.UTF8);
        }

        private static void Exiger(bool vrai, string quoi) { if (!vrai) throw new InvalidOperationException(quoi); }

        private static bool Attendre(Func<bool> f, double secondes)
        {
            var fin = DateTime.Now.AddSeconds(secondes);
            while (!f()) { if (DateTime.Now > fin) return false; Thread.Sleep(200); }
            return true;
        }

        public static int Faire(string fichier)
        {
            sortie = fichier;
            Thread.CurrentThread.CurrentCulture = CultureInfo.GetCultureInfo("fr-FR");
            var essais = Environment.GetEnvironmentVariable("TANIERE_ESSAIS") ?? throw new InvalidOperationException("Lancer d’abord essais/preparer.ps1");
            Lectures();
            LesJeux();
            Programmes(essais);
            Reglages_de_Windows();
            Des_fichiers(essais);
            Le_web();
            Le_site();
            Une_partie(essais);
            Une_installation();
            L_ecran();
            return rates == 0 ? 0 : 1;
        }

        private static void Lectures()
        {
            var moi = Process.GetCurrentProcess();
            Essai("Mémoire", () =>
            {
                Ordinateur.Mesurer(out var t, out var u);
                Exiger(t > 1L << 30 && u > 0 && u < t, t + " / " + u);
                return Memoire.Texte(Memoire.EnGo(u)) + " / " + Memoire.Installee(t) + " Go";
            });
            Essai("Programmes", () =>
            {
                var p = Ordinateur.Processus();
                var m = p.Single(x => x.Id == moi.Id);
                Exiger(m.Nom.Equals("Taniere.exe", StringComparison.OrdinalIgnoreCase), m.Nom);
                Exiger(m.Octets > 1 << 20 && m.Octets < 1 << 30, "octets : " + m.Octets);
                Exiger(m.Session == moi.SessionId && Math.Abs(m.Naissance - moi.StartTime.ToFileTime()) < 10, "session ou naissance");
                return p.Count + " programmes, Tanière utilise " + m.Octets / (1 << 20) + " Mo";
            });
            Essai("Adresse d’un programme", () =>
            {
                Exiger(string.Equals(Ordinateur.Chemin(moi.Id), Installation.Moi, StringComparison.OrdinalIgnoreCase), Ordinateur.Chemin(moi.Id) + " au lieu de " + Installation.Moi);
                Exiger(Ordinateur.Chemin(0) == null, "le numéro 0 a une adresse");
                var tous = Ordinateur.Processus().Where(p => p.Session == moi.SessionId).ToList();
                return tous.Count(p => Ordinateur.Chemin(p.Id) != null) + " adresses sur " + tous.Count;
            });
            Essai("Arrière-plan", () =>
            {
                var l = ArrierePlan.Lister(new string[0]);
                Exiger(l.Count > 0 && l.All(p => p.Nom.Length > 0), "liste vide");
                Exiger(!l.Any(p => p.Sorte == Sorte.Libre && (p.Famille == "explorer" || p.Famille == "taniere")), "Windows ou Tanière proposés à l’arrêt");
                return string.Join(" ; ", l.GroupBy(p => p.Sorte).Select(g => g.Key + " : " + string.Join(", ", g.Take(7).Select(p => p.Nom + " " + Memoire.Taille(p.Octets)))));
            });
            Essai("Batterie", () => Batterie.Lire(out var p, out var b) ? p + " %" + (b ? ", branché" : "") : "pas de batterie ici");
            Essai("Réseau", () =>
            {
                Reseau.Relire().Wait();
                Exiger(Reseau.Internet, "internet non vu");
                return "connecté, page " + Logiciels.PageReseau;
            });
            Essai("Disque", () =>
            {
                Stockage.Lire(out var t, out var l);
                Exiger(t > l && l > 0, t + " / " + l);
                var m = Menage.Analyser(Stockage.Provisoires, Stockage.AssezVieux);
                return Memoire.Taille(l) + " libres, " + m.Fichiers + " vieux fichiers provisoires (" + Memoire.Taille(m.Octets) + "), corbeille " + Memoire.Taille(Stockage.Corbeille());
            });
            Essai("Fiche du PC", () =>
            {
                var c = CePC.Lire().Result;
                Exiger(c.Processeur != "Inconnu" && c.Windows.Length > 2 && c.Conseil.Length > 0, c.EnTexte());
                return c.EnTexte().Replace(Environment.NewLine, " ; ") + " ; " + c.Conseil;
            });
            Essai("Son", () => Son.Lire()?.ToString() ?? "pas de haut-parleur ici");
            Essai("Lumière", () => Lumiere.Lire()?.ToString() ?? "écran non réglable ici");
            Essai("Manette", () => Natif.XInputGetState(0, out _) == 1167 ? "aucune ici, la lecture marche" : "branchée");
        }

        private static void LesJeux()
        {
            List<AppInstallee> apps = null;
            Essai("Logiciels installés", () =>
            {
                apps = Logiciels.Installes().Result;
                Exiger(apps.Count > 3, "seulement " + apps.Count);
                return apps.Count + ", dont " + string.Join(", ", apps.Take(5).Select(a => a.Nom));
            });
            Essai("Jeux des boutiques", () =>
            {
                foreach (var a in new[] { new[] { "Essai Steam", "steam:440" }, new[] { "Essai Epic", "epic:" }, new[] { "Essai GOG", "fichier:" }, new[] { "Essai Ubisoft", "ubisoft:77" }, new[] { "Petit Planet", "fichier:" },
                    new[] { "Essai Riot", "riot:essai:live" }, new[] { "Essai Amazon", "amazon:essai-1" }, new[] { "Essai EA", "fichier:" }, new[] { "Essai Xbox", "app:" } })
                    Exiger(apps.Any(x => x.Nom == a[0] && x.Boutique && x.Cible.StartsWith(a[1])), a[0] + " absent. Vus : " + string.Join(", ", apps.Where(x => x.Boutique).Select(x => x.Nom + " " + x.Cible)));
                Exiger(!apps.Any(x => x.Nom == "EA app" && x.EstJeu), "un lanceur est pris pour un jeu");
                Exiger(apps.Any(x => x.DejaJoue && !x.Boutique && x.Cible.EndsWith("VieuxJeu.exe")), "le jeu que Windows a déjà vu tourner est oublié");
                var e = Catalogue.Composer(apps);
                foreach (var n in new[] { "Essai Steam", "Essai Riot", "Essai Amazon", "Essai EA", "Essai Xbox" }) Exiger(e.Any(x => x.EstJeu && x.Nom == n), n + " absent de l’accueil");
                Exiger(e.Any(x => x.EstJeu && x.Cible.EndsWith("PetitPlanet.exe")), "Petit Planet absent de l’accueil");
                var steam = e.First(x => x.Nom == "Essai Steam");
                Exiger(Logiciels.Visuel(steam, false) != null && Logiciels.Visuel(steam, true) != null, "images de Steam non trouvées");
                Exiger(Logiciels.Photo(Logiciels.Visuel(steam, true), 1920).Result != null, "image illisible");
                return string.Join(", ", e.Select(x => (x.EstJeu ? "[jeu] " : "") + x.Nom));
            });
            Essai("La liste gardée", () =>
            {
                var gardee = File.ReadAllText(Path.Combine(Journal.Dossier, "applis.json"), Encoding.UTF8);
                Exiger(gardee.Contains("riot:essai:live") && gardee.Contains("Essai Xbox"), "des jeux manquent dans le fichier");
                var relues = Logiciels.DejaLues();
                Exiger(relues.Count == apps.Count, relues.Count + " au lieu de " + apps.Count);
                return gardee.Length / 1024 + " Ko";
            });
            Essai("Lancer un jeu de Riot et un jeu Xbox", () =>
            {
                string Lancer(string nom, string programme)
                {
                    foreach (var x in Process.GetProcessesByName(programme)) x.Kill();
                    Logiciels.Lancer(Catalogue.Depuis(apps.First(a => a.Nom == nom), true, 0));
                    Process p = null;
                    Exiger(Attendre(() => (p = Process.GetProcessesByName(programme).FirstOrDefault()) != null, 20), nom + " ne s’ouvre pas");
                    var ou = Path.ChangeExtension(p.MainModule.FileName, ".txt");
                    var trace = "";
                    bool Ecrite()
                    {
                        try { return (trace = File.Exists(ou) ? File.ReadAllText(ou) : "").Length > 0; }
                        catch (IOException) { return false; } // le faux jeu est justement en train de l'écrire
                    }
                    Exiger(Attendre(Ecrite, 20), "aucune trace de " + nom);
                    p.Kill();
                    return trace.Trim();
                }
                var riot = Lancer("Essai Riot", "RiotClientServices");
                Exiger(riot.EndsWith("--launch-product=essai --launch-patchline=live"), riot);
                Lancer("Essai Xbox", "EssaiXbox");
                return riot;
            });
            Essai("Icônes", () =>
            {
                var n = apps.Take(20).Count(a => Logiciels.Icone(a.Cible, a.Programme, 96).Result != null);
                Exiger(n > 0, "aucune");
                return n + " sur " + Math.Min(20, apps.Count);
            });
        }

        // ---- Programmes d'essai : « fond » se cache quand on le ferme, comme Discord ; « refuse » dit toujours non.

        private static LogicielOuvert Ouvert(string famille) => Ordinateur.Ouverts().FirstOrDefault(o => o.Processus == famille);

        private static LogicielOuvert Demarrer(string essais, string nom)
        {
            Logiciels.Demarrer(Path.Combine(essais, nom + ".exe"), null, essais);
            Exiger(Attendre(() => Ouvert(nom) != null, 20), nom + " ne s’ouvre pas");
            return Ouvert(nom);
        }

        private static void Programmes(string essais)
        {
            Essai("Icônes demandées ensemble", () =>
            {
                byte[] Points(string fichier, int taille) => PointsDe(Logiciels.Icone("fichier:" + fichier, "", taille).Result);
                byte[] PointsDe(ImageSource s)
                {
                    if (!(s is BitmapSource b)) return new byte[0];
                    var p = new byte[b.PixelWidth * b.PixelHeight * 4];
                    b.CopyPixels(p, b.PixelWidth * 4, 0);
                    return p;
                }
                // Des fichiers que Windows n'a jamais vus, demandés tous à la fois et en deux tailles, comme par l'accueil.
                var jeu = Path.Combine(essais, "jeu-essai.exe");
                var neufs = Enumerable.Range(0, 12).Select(i => Path.Combine(essais, "icone-" + i + ".exe")).ToList();
                foreach (var n in neufs) File.Copy(jeu, n, true);
                var tailles = new[] { 96, 256 };
                var ensemble = neufs.SelectMany(n => tailles.Select(t => Logiciels.Icone("fichier:" + n, "", t))).ToArray();
                Task.WaitAll(ensemble);
                var inconnu = Path.Combine(essais, "icone.zzz");
                File.WriteAllText(inconnu, "");
                var bonnes = tailles.Select(t => Points(jeu, t)).ToArray();
                Exiger(bonnes[0].Length > 0 && !bonnes[0].SequenceEqual(Points(inconnu, 96)), "page blanche même seule");
                var ratees = Enumerable.Range(0, ensemble.Length).Count(i => !PointsDe(ensemble[i].Result).SequenceEqual(bonnes[i % 2]));
                Exiger(ratees == 0, ratees + " ratées sur " + ensemble.Length);
                return ensemble.Length + " bonnes";
            });
            Essai("Lancer, retrouver, afficher et fermer", () =>
            {
                Logiciels.Lancer(new Entree { Nom = "Essai", Cible = "fichier:" + Path.Combine(Environment.SystemDirectory, "charmap.exe") });
                Exiger(Attendre(() => Ouvert("charmap") != null, 20), "fenêtre introuvable");
                var o = Ouvert("charmap");
                Ordinateur.Afficher(o);
                Ordinateur.Fermer(o);
                Exiger(Attendre(() => Ordinateur.EstFerme(o), 10), "toujours ouverte");
                return o.Nom;
            });
            Essai("Un programme qui se cache", () =>
            {
                var o = Demarrer(essais, "fond-essai");
                Exiger(o.Nom == "Programme d’essai", "nom : " + o.Nom);
                Ordinateur.Fermer(o);
                Exiger(Attendre(() => Ordinateur.EstFerme(o), 10), "fenêtre encore là");
                Thread.Sleep(500);
                Exiger(Ordinateur.TourneEncore(o, out var octets) && octets > 0, "il aurait dû rester derrière");
                var p = ArrierePlan.Lister(Ordinateur.Ouverts().Select(x => x.Processus)).Single(x => x.Famille == "fond-essai");
                Exiger(p.Sorte == Sorte.Libre, p.Sorte.ToString());
                var r = ArrierePlan.Arreter(p).Result;
                Exiger(r == ArrierePlan.Resultat.Arrete && ArrierePlan.Trouver("fond-essai") == null, r.ToString());
                Exiger(File.ReadAllText(Path.Combine(essais, "fond-essai.txt")).Contains("rangé"), "arrêté sans avoir pu ranger ses affaires");
                return "caché, puis arrêté proprement";
            });
            Essai("Un programme sans fenêtre", () =>
            {
                Logiciels.Demarrer(Path.Combine(essais, "muet-essai.exe"), null, essais);
                Exiger(Attendre(() => ArrierePlan.Trouver("muet-essai") != null, 10), "pas démarré");
                var r = ArrierePlan.Arreter(ArrierePlan.Trouver("muet-essai")).Result;
                Exiger(r == ArrierePlan.Resultat.Arrete, r.ToString());
                return "arrêté";
            });
            Essai("Un programme qui refuse", () =>
            {
                var o = Demarrer(essais, "refuse-essai");
                var p = ArrierePlan.Trouver("refuse-essai");
                var r = ArrierePlan.Arreter(p).Result;
                Exiger(r == ArrierePlan.Resultat.Refuse && Ouvert("refuse-essai") != null, "il fallait le laisser : " + r);
                using (var x = Process.GetProcessById(p.Membres[0].Id)) x.Kill();
                return "laissé tranquille";
            });
            Essai("Windows n’est jamais arrêté", () =>
            {
                var p = ArrierePlan.Trouver("explorer");
                if (p == null) return "pas d’Explorateur ici";
                Exiger(p.Sorte == Sorte.Windows, p.Sorte.ToString());
                try { ArrierePlan.Arreter(p).Wait(); }
                catch (InvalidOperationException) { return "refusé"; }
                throw new InvalidOperationException("accepté !");
            });
            Essai("Couper et remettre le bureau", () =>
            {
                if (!Bureau.Present) return "pas de bureau ici";
                var essai = Path.Combine(Path.GetTempPath(), "dossier-essai");
                Directory.CreateDirectory(essai);
                Logiciels.Demarrer("explorer.exe", "\"" + essai + "\"");
                string DansLExplorateur() => string.Join(" | ", Ordinateur.Fenetres().Where(f => Ordinateur.Processus().Any(p => p.Id == f.Processus && p.Nom.Equals("explorer.exe", StringComparison.OrdinalIgnoreCase))).Select(f => f.Titre + " (" + Ordinateur.Classe(f.Poignee) + ")"));
                FenetreVue Dossier() => Ordinateur.Fenetres().FirstOrDefault(f => Ordinateur.Classe(f.Poignee) == "CabinetWClass");
                Exiger(Attendre(() => Dossier() != null, 30), "le dossier ne s’ouvre pas");
                Exiger(!Bureau.Couper().Result && Bureau.Present, "coupé alors qu’un dossier était ouvert");
                Natif.PostMessage(Dossier().Poignee, 0x0010, IntPtr.Zero, IntPtr.Zero);
                Exiger(Attendre(() => Dossier() == null, 15), "le dossier ne se ferme pas");
                var libre = Ordinateur.LibreGo();
                var t = Stopwatch.StartNew();
                var avant = DansLExplorateur();
                Exiger(Bureau.Couper().Result && !Bureau.Present, "toujours là après " + t.ElapsedMilliseconds + " ms, fenêtres de l’Explorateur : [" + avant + "]");
                var duree = t.ElapsedMilliseconds;
                Thread.Sleep(3000);
                Exiger(!Bureau.Present, "Windows l’a relancé tout seul");
                var gagne = Ordinateur.LibreGo() - libre;
                Bureau.Remettre();
                Exiger(Attendre(() => Bureau.Present, 20), "pas revenu");
                Thread.Sleep(3000);
                Exiger(!Bureau.Coupe && Dossier() == null, "un dossier s’est ouvert en plus du bureau : [" + DansLExplorateur() + "]");
                return "parti en " + duree + " ms, environ " + (int)(gagne * 1024) + " Mo rendus, fenêtres de l’Explorateur : [" + avant + "] puis [" + DansLExplorateur() + "]";
            });
        }

        private static void Reglages_de_Windows()
        {
            var reglages = new Reglages();
            Registre.Preparer(reglages, () => { });
            void ToutEstRemis() => Exiger(reglages.Changements.Count == 0, "il reste : " + string.Join(", ", reglages.Changements.Select(c => c.Quoi)));
            Essai("Extras de Windows", () =>
            {
                foreach (var x in Allegement.Extras)
                {
                    var avant = string.Join("|", x.Valeurs.Select(v => Registre.Lire(v[0], v[1])));
                    x.Actif = false; Exiger(!x.Actif, x.Nom + " non coupé");
                    x.Actif = true; Exiger(x.Actif, x.Nom + " non remis");
                    var apres = string.Join("|", x.Valeurs.Select(v => Registre.Lire(v[0], v[1])));
                    Exiger(apres == avant || avant.Contains("d:0"), x.Nom + " : " + avant + " devient " + apres);
                    x.Actif = false;
                }
                Exiger(reglages.Changements.Count > 0, "rien de noté");
                Exiger(Registre.ToutRemettre(reglages).Count == 0, "refus");
                ToutEstRemis();
                return "coupés, puis remis comme avant";
            });
            Essai("La carte graphique des jeux", () =>
            {
                const string Cle = @"Software\Microsoft\DirectX\UserGpuPreferences", Neuf = @"C:\Essai\neuf.exe", Hdr = @"C:\Essai\hdr.exe", Choisi = @"C:\Essai\choisi.exe";
                using (var k = Registry.CurrentUser.CreateSubKey(Cle)) { k.SetValue(Hdr, "AutoHDREnable=1;"); k.SetValue(Choisi, "GpuPreference=1;"); }
                try
                {
                    foreach (var p in new[] { Neuf, Hdr, Choisi, Neuf }) CarteGraphique.Preferer("Essai", p);
                    string Lu() => string.Join(" ", new[] { Neuf, Hdr, Choisi }.Select(p => Registre.Lire(Cle, p) ?? "rien"));
                    Exiger(Lu() == "s:GpuPreference=2; s:AutoHDREnable=1;GpuPreference=2; s:GpuPreference=1;", Lu());
                    Exiger(reglages.Changements.Count == 2, reglages.Changements.Count + " changements notés");
                    CarteGraphique.Rendre(reglages);
                    Exiger(Lu() == "rien s:AutoHDREnable=1; s:GpuPreference=1;", "après : " + Lu());
                    ToutEstRemis();
                }
                finally { using (var k = Registry.CurrentUser.CreateSubKey(Cle)) foreach (var p in new[] { Neuf, Hdr, Choisi }) k.DeleteValue(p, false); }
                return "notée, puis remise ; ici : " + string.Join(", ", CePC.Cartes()) + (CarteGraphique.AuChoix().Result ? ", deux cartes" : ", pas le choix");
            });
            Essai("L’attente de Windows à l’allumage", () =>
            {
                const string Cle = @"Software\Microsoft\Windows\CurrentVersion\Explorer\Serialize";
                string Lu() => Registre.Lire(Cle, "StartupDelayInMSec") + "|" + Registre.Lire(Cle, "WaitForIdleState");
                var avant = Lu();
                Allumage.Actif = true;
                Exiger(Lu() == "d:0|d:0" && Allumage.Actif, "allumé : " + Lu());
                Allumage.Actif = false;
                Exiger(Lu() == avant && !Allumage.Actif, "éteint : " + Lu() + " au lieu de " + avant);
                ToutEstRemis();
                return "enlevée, puis remise";
            });
            const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run", Accord = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", Nom = "TaniereEssai";
            Essai("Couper un programme à l’allumage", () =>
            {
                using (var k = Registry.CurrentUser.CreateSubKey(Run)) k.SetValue(Nom, "\"C:\\Essai\\essai.exe\" /x");
                ProgrammeAuDemarrage Lui() => Allegement.AuDemarrage().Single(p => p.Cle == Nom);
                try
                {
                    Exiger(Lui().Actif && Lui().Modifiable && Lui().Processus == "essai", "mal lu");
                    Exiger(Allegement.Commande("essai") == "\"C:\\Essai\\essai.exe\" /x", "commande : " + Allegement.Commande("essai"));
                    Allegement.Changer(Lui(), false);
                    Exiger(!Lui().Actif, "toujours actif");
                    Allegement.Changer(Lui(), true);
                    Exiger(Lui().Actif && Registre.Lire(Accord, Nom) == null, "non remis comme avant");
                    ToutEstRemis();
                }
                finally
                {
                    using (var k = Registry.CurrentUser.CreateSubKey(Run)) k.DeleteValue(Nom, false);
                    using (var k = Registry.CurrentUser.CreateSubKey(Accord)) k.DeleteValue(Nom, false);
                }
                return "coupé puis remis";
            });
        }

        private static void Des_fichiers(string essais)
        {
            var ici = Path.Combine(essais, "fichiers");
            var la = Path.Combine(essais, "copies");
            Directory.CreateDirectory(ici);
            Directory.CreateDirectory(la);
            Essai("Copier, renommer et mettre à la corbeille", () =>
            {
                var a = Path.Combine(ici, "photo 1.png");
                var p = new PngBitmapEncoder();
                p.Frames.Add(BitmapFrame.Create(BitmapSource.Create(64, 40, 96, 96, PixelFormats.Bgr24, null, Enumerable.Range(0, 64 * 40 * 3).Select(i => (byte)i).ToArray(), 64 * 3)));
                using (var s = File.Create(a)) p.Save(s);
                File.WriteAllText(Path.Combine(ici, "note.txt"), "bonjour");
                Directory.CreateDirectory(Path.Combine(ici, "Été"));
                Exiger(Dossiers.Copier(IntPtr.Zero, new[] { a, Path.Combine(ici, "Été") }, la).Result && File.Exists(Path.Combine(la, "photo 1.png")) && Directory.Exists(Path.Combine(la, "Été")), "copie");
                Exiger(Dossiers.Renommer(IntPtr.Zero, Path.Combine(la, "photo 1.png"), "chat.png").Result && File.Exists(Path.Combine(la, "chat.png")), "nom");
                var avant = Stockage.Corbeille();
                Exiger(Dossiers.Supprimer(IntPtr.Zero, new[] { Path.Combine(ici, "note.txt") }).Result && !File.Exists(Path.Combine(ici, "note.txt")), "suppression");
                Exiger(Stockage.Corbeille() > avant, "pas dans la corbeille");
                var note = Path.Combine(ici, "note.txt");
                Exiger(Dossiers.Rattraper(new[] { note }).Result && File.ReadAllText(note) == "bonjour" && !Dossiers.Rattraper(new[] { note }).Result, "pas ressorti de la corbeille, ou deux fois");
                File.Delete(note);
                var l = Dossiers.Lire(ici, Tri.Nom).Result;
                Exiger(l.Count == 2 && l[0].EstDossier && l[1].Genre == Genre.Photo && l[1].Octets > 0, string.Join(", ", l.Select(e => e.Nom)));
                Exiger(Logiciels.Miniature(l[1].Chemin, 256, Genre.Photo, () => true).Result != null, "pas de vignette");
                Exiger(((BitmapSource)Logiciels.Photo(l[1].Chemin, 1920).Result).PixelWidth == 64, "photo agrandie pour rien");
                var debout = Logiciels.Photo(Path.Combine(essais, "debout.jpg"), 1920).Result;
                Exiger(debout.Height > debout.Width, "photo de téléphone couchée");
                return "copié, renommé, supprimé, rattrapé, vignette lue";
            });
            Essai("Photos abîmées", () =>
            {
                var bonne = File.ReadAllBytes(Path.Combine(essais, "debout.jpg"));
                var hasard = new byte[5000];
                new Random(1).NextBytes(hasard);
                var cas = new Dictionary<string, byte[]>
                {
                    { "coupée en deux", bonne.Take(bonne.Length / 2).ToArray() }, { "juste le début", bonne.Take(200).ToArray() },
                    { "brouillée", bonne.Take(400).Concat(hasard).ToArray() }, { "du hasard", hasard }, { "vide", new byte[0] }, { "du texte", Encoding.UTF8.GetBytes("bonjour") }
                };
                return string.Join(" ; ", cas.Select(c =>
                {
                    var x = Path.Combine(ici, c.Key + ".jpg");
                    File.WriteAllBytes(x, c.Value);
                    var (grande, petite) = (Logiciels.Photo(x, 1920).Result, Logiciels.Miniature(x, 256, Genre.Photo, () => true).Result);
                    File.Delete(x);
                    return c.Key + " : " + (grande == null ? "refusée" : "lue") + (petite == null ? "" : ", vignette");
                }));
            });
            var partage = Environment.GetEnvironmentVariable("TANIERE_PARTAGE");
            Essai("Un dossier partagé, comme celui du NAS", () =>
            {
                Exiger(Dossiers.Connecter(IntPtr.Zero, partage + @"\Été").Result == 0, "connexion");
                Exiger(Dossiers.Copier(IntPtr.Zero, new[] { Path.Combine(la, "chat.png") }, partage).Result, "copie");
                var l = Dossiers.Lire(partage, Tri.Date).Result;
                Exiger(l.Any(e => e.Nom == "chat.png") && l.Any(e => e.Nom == "bonjour.txt"), string.Join(", ", l.Select(e => e.Nom)));
                Exiger(Logiciels.Miniature(Path.Combine(partage, "chat.png"), 256, Genre.Photo, () => true).Result != null, "pas de vignette");
                Exiger(Dossiers.Renommer(IntPtr.Zero, Path.Combine(partage, "chat.png"), "chien.png").Result, "nom");
                File.Delete(Path.Combine(partage, "chien.png"));
                return partage + " : " + l.Count + " éléments";
            });
            Essai("Un NAS éteint", () =>
            {
                var t = Stopwatch.StartNew();
                try { Dossiers.Lire(@"\\10.255.255.1\photos", Tri.Nom).GetAwaiter().GetResult(); }
                catch (Exception e) when (e is TimeoutException || e is IOException) { Exiger(t.ElapsedMilliseconds < 15000, "trop long : " + t.ElapsedMilliseconds + " ms"); return e.GetType().Name + " en " + t.ElapsedMilliseconds + " ms"; }
                throw new InvalidOperationException("il a répondu !");
            });
            Essai("Endroits et disques", () =>
            {
                var h = Dossiers.Habituels(new Reglages());
                Exiger(h.Count >= 6 && h.All(e => Directory.Exists(e.Chemin)), string.Join(", ", h.Select(e => e.Nom + " " + e.Chemin)));
                return string.Join(", ", h.Select(e => e.Nom)) + " ; " + string.Join(", ", Dossiers.Disques().Result.Select(e => e.Nom));
            });
        }

        /// <summary>Un petit site local sert de « Claude » : sa fenêtre doit être reconnue et fermée sans toucher au reste.</summary>
        private static void Le_web() => Essai("Un outil web dans sa fenêtre", () =>
        {
            const string Adresse = "http://localhost:8123/";
            using (Servir(Adresse, c => (200, "text/html", "<!doctype html><meta charset=utf-8><title>Discussion d’essai</title><h1>Essai</h1>")))
            {
                var e = new Entree { Nom = "Claude", Cible = "web:" + Adresse };
                var avant = new HashSet<IntPtr>(Ordinateur.FenetresDesNavigateurs().Select(f => f.Poignee));
                Logiciels.Lancer(e);
                FenetreVue neuve = null;
                Exiger(Attendre(() => (neuve = Ordinateur.FenetresDesNavigateurs().FirstOrDefault(f => !avant.Contains(f.Poignee) && !Memoire.EstNavigation(f.Titre))) != null, 45),
                    "fenêtre introuvable. Vues : " + string.Join(" | ", Ordinateur.FenetresDesNavigateurs().Select(f => f.Titre)));
                Ordinateur.FenetresWeb[e.Cible] = neuve.Poignee;
                var ouverts = Ordinateur.Ouverts(new[] { e });
                var l = Memoire.Trouver(e, ouverts);
                Exiger(l != null && l.Nom == "Claude" && l.Dans.Length > 0, string.Join(", ", ouverts.Select(o => o.Nom)));
                Exiger(ouverts.Any(o => o.Sert.Contains("Claude") && o.Octets > 0), "le navigateur ne dit pas qui il sert");
                Ordinateur.Fermer(l);
                Exiger(Attendre(() => Ordinateur.EstFerme(l), 15), "toujours ouverte");
                return "« " + neuve.Titre + " » dans " + l.Dans;
            }
        });

        /// <summary>Un tout petit site, sur ce PC, le temps d'un essai.</summary>
        private static IDisposable Servir(string adresse, Func<HttpListenerContext, (int Code, string Genre, string Texte)> repondre)
        {
            var s = new HttpListener();
            s.Prefixes.Add(adresse);
            s.Start();
            new Thread(() =>
            {
                try
                {
                    while (true)
                    {
                        var c = s.GetContext();
                        var r = repondre(c);
                        var o = Encoding.UTF8.GetBytes(r.Texte);
                        c.Response.StatusCode = r.Code;
                        c.Response.ContentType = r.Genre;
                        c.Response.OutputStream.Write(o, 0, o.Length);
                        c.Response.Close();
                    }
                }
                catch (HttpListenerException) { }
                catch (ObjectDisposedException) { }
                catch (InvalidOperationException) { }
            }) { IsBackground = true }.Start();
            return s;
        }

        /// <summary>Le vrai site n'est jamais appelé d'ici : le lien ajouté au programme d'essai mène à ce faux site.</summary>
        private static void Le_site() => Essai("Filou demande au site de la famille", () =>
        {
            Exiger(Assistant.Relie, "le lien ajouté à la fin du programme n’est pas lu");
            string recu = "", cle = "", qui = "";
            Assistant.Reponse Poser(string q) => Assistant.Demander(q, "Fichiers", new[] { new Assistant.Echange { Question = "Et avant ?", Reponse = "Voilà." } }, "essai0123456789", CancellationToken.None).Result;
            void Verifier(string q, bool bonne, string attendu)
            {
                var r = Poser(q);
                Exiger(r.Bonne == bonne && r.Texte.Contains(attendu), "« " + q + " » : " + r.Texte);
            }
            using (Servir("http://localhost:8124/", c =>
            {
                recu = new StreamReader(c.Request.InputStream, Encoding.UTF8).ReadToEnd();
                cle = c.Request.Headers["X-Taniere"];
                qui = c.Request.UserAgent;
                const string Json = "application/json; charset=UTF-8";
                return recu.Contains("trop") ? (429, Json, "{\"refus\":\"jour\"}") : recu.Contains("mur") ? (503, "text/html", "<html><title>Security check</title></html>") : recu.Contains("cassé") ? (200, Json, "{\"reponse\":")
                    : recu.Contains("vide") ? (200, Json, "{\"reponse\":\"\",\"gestes\":[]}") : recu.Contains("fermé") ? (401, Json, "{}") : recu.Contains("panne") ? (500, Json, "{}")
                    : (200, Json, "{\"reponse\":\"Le ciel est bleu, « c’est tout ».\",\"gestes\":[\"windows:son\",\"format:c\",\"page:fichiers\"]}");
            }))
            {
                var r = Poser("Pourquoi le ciel est bleu ? \"été\"");
                Exiger(r.Bonne && r.Texte == "Le ciel est bleu, « c’est tout ».", r.Texte);
                Exiger(string.Join(",", r.Gestes.Select(g => g.Code)) == "windows:son,page:fichiers", "un geste inconnu est passé, ou un bon a été perdu");
                Exiger(cle == "cle-essai" && System.Text.RegularExpressions.Regex.IsMatch(qui, @"^Taniere/\d+\.\d+\.\d+ \(Windows NT 10\.0; Win64; x64\)$"), "il se présente mal : " + qui);
                foreach (var m in new[] { "Pourquoi le ciel est bleu ? \\\"été\\\"", "\"page\":\"Fichiers\"", "\"appareil\":\"essai0123456789\"", "\"q\":\"Et avant ?\"", "\"r\":\"Voilà.\"" }) Exiger(recu.Contains(m), m + " absent de " + recu);
                Verifier("trop", false, "beaucoup répondu");
                Verifier("mur", false, "pare-feu");
                Verifier("fermé", false, "ne me reconnaît plus");
                Verifier("panne", false, "ne répond pas bien");
                Verifier("vide", false, "pas trouvé les mots");
                Verifier("cassé", false, "joindre internet");
            }
            Verifier("tout seul", false, "joindre internet");
            return "répondu, et sept pannes expliquées";
        });

        /// <summary>Un programme mis de côté, un jeu, le bureau coupé, puis tout qui revient.</summary>
        private static void Une_partie(string essais) => Essai("Une partie, du début à la fin", () =>
        {
            const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";
            var trace = Path.Combine(essais, "fond-essai.txt");
            File.Delete(trace);
            using (var k = Registry.CurrentUser.CreateSubKey(Run)) k.SetValue("TaniereEssai", "\"" + Path.Combine(essais, "fond-essai.exe") + "\" --discret");
            try
            {
                var jeu = new Entree { Nom = "Jeu d’essai", EstJeu = true, Cible = "fichier:" + Path.Combine(essais, "jeu-essai.exe"), Processus = { "jeu-essai" } };
                var r = new Reglages { CouperBureau = Bureau.Present };
                r.Entrees.Add(jeu);
                r.ArreterAvantJeu.Add("fond-essai");
                r.ArreterAvantJeu.Add("refuse-essai");
                var annonces = new List<string>();
                var partie = new Partie(r, () => { }, annonces.Add);

                var refuse = Demarrer(essais, "refuse-essai");
                var fond = Demarrer(essais, "fond-essai");
                Ordinateur.Fermer(fond); // il se cache
                Thread.Sleep(1000);
                var attend = partie.Preparer(jeu, Ordinateur.Ouverts()).Result;
                Exiger(attend != null && attend.Processus == "refuse-essai", "celui qui pose une question n’est pas signalé");
                using (var x = Process.GetProcessById(refuse.Fenetres[0].Processus)) x.Kill();
                Exiger(ArrierePlan.Trouver("fond-essai") == null && partie.NomsDeCote == "Programme d’essai", "mal mis de côté : " + partie.NomsDeCote);

                var avant = Ordinateur.Ouverts();
                Logiciels.Lancer(jeu);
                partie.Commencer(jeu, avant);
                Exiger(Attendre(() => Ouvert("jeu-essai") != null, 20), "le jeu ne s’ouvre pas");
                for (var i = 0; i < 4; i++) { partie.Battre(false).Wait(); Thread.Sleep(1500); }
                Exiger(jeu.TempsSecondes >= 3 && jeu.DernierJeu == Temps.Jour(DateTime.Now), "temps : " + jeu.TempsSecondes);
                Exiger(!r.CouperBureau || Bureau.Coupe, "bureau non coupé");
                Exiger(ArrierePlan.Trouver("fond-essai") == null, "rouvert en pleine partie");

                Ordinateur.Fermer(Ouvert("jeu-essai"));
                var fin = Stopwatch.StartNew();
                Exiger(Attendre(() => { partie.Battre(false).Wait(); Thread.Sleep(2000); return ArrierePlan.Trouver("fond-essai") != null; }, 80), "rien n’est revenu");
                Exiger(Attendre(() => !r.CouperBureau || Bureau.Present, 20), "le bureau n’est pas revenu");
                Exiger(Attendre(() => File.ReadAllText(trace).Contains("--discret"), 10), "rouvert en grand au lieu de rester discret : " + File.ReadAllText(trace));
                Exiger(partie.NomsDeCote == "" && annonces.Count == 1, "annonces : " + string.Join(" | ", annonces));
                ArrierePlan.Arreter(ArrierePlan.Trouver("fond-essai")).Wait();
                return jeu.TempsSecondes + " s comptées, tout est revenu " + fin.ElapsedMilliseconds / 1000 + " s après la fin";
            }
            finally
            {
                Bureau.Remettre();
                using (var k = Registry.CurrentUser.CreateSubKey(Run)) k.DeleteValue("TaniereEssai", false);
            }
        });

        private static void Une_installation() => Essai("Installer puis désinstaller", () =>
        {
            const string Fiche = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Taniere";
            var bureau = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Tanière.lnk");
            var menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Tanière.lnk");
            Exiger(!Installation.Faite, "déjà installée");
            Installation.Installer();
            Exiger(Installation.Faite && !Installation.EnRetard && File.Exists(bureau) && File.Exists(menu), "fichiers absents");
            Exiger(Installation.VersionDe(Installation.Exe) == Installation.VersionDe(Installation.Moi), "version");
            Exiger(File.ReadAllBytes(Installation.Exe).SequenceEqual(File.ReadAllBytes(Installation.Moi)), "le lien de Filou est perdu en route");
            using (var k = Registry.CurrentUser.OpenSubKey(Fiche)) Exiger((string)k.GetValue("UninstallString") == "\"" + Installation.Exe + "\" --desinstaller", "fiche");
            Exiger(!Allumage.Actif, "allumage déjà actif");
            Allumage.Actif = true;
            Exiger(Allumage.Actif && Allumage.Demande, "allumage non activé");
            Installation.Installer(); // une deuxième fois, comme une mise à jour
            Exiger(Allumage.Actif, "allumage perdu à la mise à jour");
            var restes = Installation.Desinstaller(true);
            Exiger(restes.Count == 0, string.Join(", ", restes));
            Exiger(!Installation.Faite && !File.Exists(bureau) && !File.Exists(menu) && !Allumage.Demande && !Directory.Exists(Installation.Dossier), "il reste quelque chose");
            using (var k = Registry.CurrentUser.OpenSubKey(Fiche)) Exiger(k == null, "fiche encore là");
            return "tout est parti";
        });

        private static void L_ecran()
        {
            Essai("Raccourci du volet", () =>
            {
                SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
                new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                var v = new Volet(new Fenetre(null, new Reglages()));
                Exiger(v.Ecouter(), "refusé");
                v.Montrer();
                Exiger(v.IsVisible, "volet invisible");
                v.Arreter();
                Avis.Montrer("Essai", "Ce message ne doit pas prendre la main", 1);
                return Volet.Touches;
            });

            Essai("Les boutons que Filou montre", () =>
            {
                var f = new Fenetre(Path.Combine(Path.GetTempPath(), "filou-essai.json"), new Reglages { JeuxCherches = true, Accueilli = true });
                f.Show();
                var manquent = new List<string>();
                var vus = 0;
                foreach (var x in Aide.Fiches.Where(x => x.Montre != null))
                {
                    // Sans haut-parleur ni écran réglable, ces boutons n'existent pas.
                    if (x.Montre == "Plus, Son" && Son.Lire() == null || x.Montre == "Plus, Lumière" && Lumiere.Lire() == null) continue;
                    // Celui-ci n'apparaît qu'une fois Tanière installée : le parcours s'en sert pour de vrai.
                    if (x.Montre == "Désinstaller Tanière" && !Installation.Faite) continue;
                    var trouve = false;
                    foreach (var g in Aide.GestesDe(x.Actions).Where(g => !g.Code.StartsWith("windows:") && !g.Code.StartsWith("faire:")))
                    {
                        if (trouve) break;
                        f.Faire(g, null);
                        for (var fin = DateTime.Now.AddSeconds(8); !trouve && DateTime.Now < fin; Thread.Sleep(20))
                        {
                            f.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle);
                            trouve = Fenetre.Retrouver(f, x.Montre)?.IsEnabled == true;
                        }
                    }
                    if (trouve) vus++; else manquent.Add(x.Question + " : " + x.Montre);
                }
                f.Close();
                Exiger(manquent.Count == 0, "introuvables : " + string.Join(" ; ", manquent));
                return vus + " trouvés";
            });

            Essai("La bienvenue attend son tour", () =>
            {
                var f = new Fenetre(null, new Reglages { JeuxCherches = true });
                bool Passer(double secondes, Func<bool> fini)
                {
                    for (var fin = DateTime.Now.AddSeconds(secondes); !fini() && DateTime.Now < fin; Thread.Sleep(20)) f.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle);
                    return fini();
                }
                bool Bienvenue() => Fenetre.Retrouver(f, "Juste essayer") != null;
                f.Show();
                f.Rechercher("mine");
                f.Commencer();
                Exiger(!Passer(1.5, Bienvenue) && Fenetre.Retrouver(f, "Voir des images : mine") != null, "elle a remplacé la recherche");
                var fermer = Fenetre.Retrouver(f, "Fermer");
                fermer.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent, fermer));
                Exiger(Passer(3, Bienvenue), "elle n’est jamais venue");
                Exiger(!(Keyboard.FocusedElement is ButtonBase), "une touche y répondrait");
                bool Avalee(bool gardee)
                {
                    var e = new KeyEventArgs(Keyboard.PrimaryDevice, PresentationSource.FromVisual(f), 0, Key.Enter) { RoutedEvent = Keyboard.PreviewKeyDownEvent };
                    typeof(KeyEventArgs).GetMethod("SetRepeat", BindingFlags.NonPublic | BindingFlags.Instance).Invoke(e, new object[] { gardee });
                    f.RaiseEvent(e);
                    return e.Handled;
                }
                Exiger(!Avalee(false) && Avalee(true), "Entrée gardée enfoncée compte plusieurs fois");
                f.Close();
                return "après la recherche, sans prendre la touche";
            });
        }
    }
}
