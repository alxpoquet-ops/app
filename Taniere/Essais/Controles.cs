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
                foreach (var a in new[] { new[] { "Essai Steam", "steam:440" }, new[] { "Essai Epic", "epic:" }, new[] { "Essai GOG", "fichier:" }, new[] { "Essai Ubisoft", "ubisoft:77" }, new[] { "Petit Planet", "fichier:" } })
                    Exiger(apps.Any(x => x.Nom == a[0] && x.Boutique && x.Cible.StartsWith(a[1])), a[0] + " absent. Vus : " + string.Join(", ", apps.Where(x => x.Boutique).Select(x => x.Nom + " " + x.Cible)));
                var e = Catalogue.Composer(apps);
                Exiger(e.Any(x => x.EstJeu && x.Nom == "Essai Steam") && e.Any(x => x.EstJeu && x.Cible.EndsWith("PetitPlanet.exe")), "absents de l’accueil");
                var steam = e.First(x => x.Nom == "Essai Steam");
                Exiger(Logiciels.Visuel(steam, false) != null && Logiciels.Visuel(steam, true) != null, "images de Steam non trouvées");
                Exiger(Logiciels.Photo(Logiciels.Visuel(steam, true), 1920).Result != null, "image illisible");
                return string.Join(", ", e.Select(x => (x.EstJeu ? "[jeu] " : "") + x.Nom));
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
                var l = Dossiers.Lire(ici, Tri.Nom).Result;
                Exiger(l.Count == 2 && l[0].EstDossier && l[1].Genre == Genre.Photo && l[1].Octets > 0, string.Join(", ", l.Select(e => e.Nom)));
                Exiger(Logiciels.Miniature(l[1].Chemin, 256, Genre.Photo, () => true).Result != null, "pas de vignette");
                Exiger(((BitmapSource)Logiciels.Photo(l[1].Chemin, 1920).Result).PixelWidth == 64, "photo agrandie pour rien");
                var debout = Logiciels.Photo(Path.Combine(essais, "debout.jpg"), 1920).Result;
                Exiger(debout.Height > debout.Width, "photo de téléphone couchée");
                return "copié, renommé, supprimé, vignette lue";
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
            using (var s = new HttpListener())
            {
                s.Prefixes.Add(Adresse);
                s.Start();
                new Thread(() =>
                {
                    try
                    {
                        while (true)
                        {
                            var c = s.GetContext();
                            var o = Encoding.UTF8.GetBytes("<!doctype html><meta charset=utf-8><title>Discussion d’essai</title><h1>Essai</h1>");
                            c.Response.ContentType = "text/html";
                            c.Response.OutputStream.Write(o, 0, o.Length);
                            c.Response.Close();
                        }
                    }
                    catch (HttpListenerException) { }
                    catch (ObjectDisposedException) { }
                    catch (InvalidOperationException) { }
                }) { IsBackground = true }.Start();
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
