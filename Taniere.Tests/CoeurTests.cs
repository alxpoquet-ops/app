using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Taniere.Core;
using Xunit;

public class CoeurTests
{
    static AppInstallee A(string nom, string cible = null) => new AppInstallee { Nom = nom, Cible = cible ?? "app:" + nom };

    [Fact]
    public void Accueil_reconnait_les_jeux_et_prefere_Dofus_a_son_lanceur()
    {
        var r = Catalogue.Composer(new[] { A("Ankama Launcher"), A("DOFUS"), A("Minecraft Launcher"), A("Steam"), A("Google Chrome"), A("Discord"), A("Bloc-notes") });
        Assert.Equal("app:DOFUS", r.Single(e => e.Nom == "Dofus").Cible);
        Assert.Equal(new[] { "Dofus", "Minecraft", "Steam" }, r.Where(e => e.EstJeu).Select(e => e.Nom));
        Assert.Contains("ankama launcher", r[0].Processus);
        Assert.Equal(new[] { "Internet", "Claude", "Discord", "Mails", "Fichiers" }, r.Where(e => !e.EstJeu).Select(e => e.Nom));
    }

    [Fact]
    public void Accueil_sans_rien_d_installe_garde_les_outils_web()
    {
        var r = Catalogue.Composer(new AppInstallee[0]);
        Assert.DoesNotContain(r, e => e.EstJeu);
        Assert.Equal("web:https://claude.ai", r.Single(e => e.Nom == "Claude").Cible);
        Assert.Empty(r.Single(e => e.Nom == "Claude").Processus);
    }

    [Fact]
    public void Accueil_d_une_ancienne_version_gagne_les_jeux_des_boutiques_sans_rien_perdre()
    {
        // La toute première version : ni boutiques, ni « P’tite Planète ». Ici, « Mails » a été retiré et Dofus renommé.
        var avant = new[]
        {
            new Entree { Nom = "Dofus de Papa", EstJeu = true, Cible = "app:DOFUS" }, new Entree { Nom = "Petit Planet", EstJeu = true, Cible = "app:Petit Planet" },
            new Entree { Nom = "Internet", Cible = "app:Chrome" }, new Entree { Nom = "Fichiers", Cible = "dossier:" }
        };
        var steam = A("Stardew Valley", "steam:413150");
        var hoyo = A("Petit Planet", @"fichier:D:\HoYo\PetitPlanet.exe");
        steam.Boutique = hoyo.Boutique = true;
        hoyo.Programme = @"D:\HoYo\PetitPlanet.exe";
        var trouves = Catalogue.Composer(new[] { hoyo, A("DOFUS"), A("Steam"), A("Google Chrome"), A("Discord"), steam });
        Assert.Equal(new[] { "Dofus de Papa", "Petit Planet", "Internet", "Fichiers", "Steam", "Stardew Valley" }, Catalogue.Completer(avant, trouves, false).Select(e => e.Nom));
        // Son fichier s'apprend en passant : il sert à voir que le jeu est ouvert.
        Assert.Equal(hoyo.Programme, avant[1].Programme);
        Assert.Equal(trouves.Select(e => e.Nom), Catalogue.Completer(new Entree[0], trouves, true).Select(e => e.Nom));
        // Ajouté à la main pendant la toute première recherche : il reste, et n'est pas en double.
        Assert.Equal(new[] { "Discord", "Dofus" }, Catalogue.Completer(new[] { new Entree { Nom = "Discord", Cible = "app:Discord" } }, trouves, true).Take(2).Select(e => e.Nom));
        Assert.Single(Catalogue.Completer(new[] { new Entree { Nom = "Discord", Cible = "app:Discord" } }, trouves, true), e => e.Nom == "Discord");
    }

    [Fact]
    public void Accueil_ignore_les_desinstalleurs()
    {
        Assert.True(Catalogue.EstDesinstalleur("Désinstaller League of Legends"));
        Assert.True(Catalogue.EstDesinstalleur("Uninstall Dofus"));
        Assert.Equal("petit planet", Catalogue.Simplifier("Petit Planet™"));
    }

    [Fact]
    public void Memoire_reunit_tous_les_processus_d_un_logiciel()
    {
        var p = new[]
        {
            new ProcessusVu { Id = 1, Nom = "chrome.exe", Octets = 300 }, new ProcessusVu { Id = 2, Nom = "chrome.exe", Octets = 200 },
            new ProcessusVu { Id = 3, Nom = "steam.exe", Octets = 50 }, new ProcessusVu { Id = 4, Nom = "steamwebhelper.exe", Octets = 70 },
            new ProcessusVu { Id = 5, Nom = "svchost.exe", Octets = 999 },
        };
        var f = new[] { new FenetreVue { Processus = 1, Titre = "Gmail" }, new FenetreVue { Processus = 1, Titre = "YouTube" }, new FenetreVue { Processus = 4, Titre = "Steam" }, new FenetreVue { Processus = 77, Titre = "Disparue" } };
        var r = Memoire.Regrouper(p, f);
        Assert.Equal(new[] { "chrome", "steam" }, r.Select(x => x.Processus));
        Assert.Equal(500, r[0].Octets);
        Assert.Equal(2, r[0].Fenetres.Count);
        Assert.Equal(120, r[1].Octets);
    }

    [Fact]
    public void Un_onglet_qui_parle_d_un_jeu_n_est_pas_le_jeu()
    {
        var ouverts = Memoire.Regrouper(new[] { new ProcessusVu { Id = 1, Nom = "chrome.exe" }, new ProcessusVu { Id = 2, Nom = "stardew.exe" } },
            new[] { new FenetreVue { Processus = 1, Titre = "Hollow Knight - Google" }, new FenetreVue { Processus = 2, Titre = "Stardew Valley 1.6" } });
        Assert.Null(Memoire.Trouver(new Entree { Nom = "Hollow Knight", Cible = "steam:1" }, ouverts));
        Assert.Equal("stardew", Memoire.Trouver(new Entree { Nom = "Stardew Valley", Cible = "steam:2" }, ouverts).Processus);
        Assert.Null(Memoire.Trouver(new Entree { Nom = "Mails", Cible = "web:x" }, ouverts));
    }

    [Theory]
    [InlineData(7.8, 8)] [InlineData(8.0, 8)] [InlineData(15.7, 16)] [InlineData(3.9, 4)] [InlineData(11.8, 12)]
    [InlineData(6.9, 8)] // une partie des 8 Go réservée à la puce graphique
    public void Memoire_installee_est_arrondie(double visible, int attendu) =>
        Assert.Equal(attendu, Memoire.Installee((long)(visible * 1024 * 1024 * 1024)));

    [Fact]
    public void Texte_en_francais() => Assert.Equal("6,2", Memoire.Texte(6.21));

    [Fact]
    public void Steam_lit_bibliotheques_et_jeux()
    {
        Assert.Equal(new[] { @"C:\Program Files (x86)\Steam", @"D:\Jeux" },
            Steam.Bibliotheques("\"libraryfolders\"\n{\n \"0\"\n {\n  \"path\"  \"C:\\\\Program Files (x86)\\\\Steam\"\n }\n \"1\"\n {\n  \"path\" \"D:\\\\Jeux\"\n }\n}"));
        var j = Steam.Jeu("\"AppState\"\n{\n\t\"appid\"\t\t\"413150\"\n\t\"name\"\t\t\"Stardew Valley\"\n}");
        Assert.Equal("steam:413150", j.Cible);
        Assert.Null(Steam.Jeu("\"appid\" \"228980\"\n\"name\" \"Steamworks Common Redistributables\""));
        Assert.Null(Steam.Jeu("n'importe quoi"));
    }

    [Fact]
    public void Reglages_survivent_a_un_aller_retour_et_a_un_fichier_abime()
    {
        var d = Path.Combine(Path.GetTempPath(), "taniere-" + Guid.NewGuid());
        var c = Path.Combine(d, "reglages.json");
        try
        {
            Assert.Null(Reglages.Lire(c));
            var r = new Reglages { TailleTexte = 2, PrevenirMemoire = false, Entrees = Catalogue.Composer(new[] { A("Dofus") }) };
            r.Ecrire(c);
            r.Ecrire(c);
            var l = Reglages.Lire(c);
            Assert.Equal(2, l.TailleTexte);
            Assert.False(l.PrevenirMemoire);
            Assert.Equal("Dofus", l.Entrees[0].Nom);
            File.WriteAllText(c, "{ abîmé");
            Assert.Null(Reglages.Lire(c));
            Assert.True(File.Exists(c + ".abime"));
        }
        finally { Directory.Delete(d, true); }
    }

    [Fact]
    public void Demarrage_lit_et_ecrit_l_interrupteur_de_Windows()
    {
        Assert.True(Demarrage.EstActif(null));
        Assert.True(Demarrage.EstActif(new byte[] { 6, 0 }));
        Assert.False(Demarrage.EstActif(new byte[] { 3, 0 }));
        Assert.True(Demarrage.EstActif(Demarrage.Valeur(true, DateTime.Now)));
        Assert.False(Demarrage.EstActif(Demarrage.Valeur(false, DateTime.Now)));
        Assert.Equal(12, Demarrage.Valeur(false, DateTime.Now).Length);
    }

    [Theory]
    [InlineData("\"C:\\Program Files\\Steam\\steam.exe\" -silent", "steam")]
    [InlineData("C:\\Program Files\\Truc\\truc.exe /auto", "truc")]
    [InlineData("\"C:\\x\\Discord\\Update.exe\" --processStart Discord.exe", "Discord")]
    [InlineData(null, "")]
    public void Demarrage_retrouve_le_programme(string commande, string attendu) => Assert.Equal(attendu, Demarrage.ProcessusReel(commande));

    // ---- Reconnaissance et recherche

    [Theory]
    [InlineData("P’tite Planète")] [InlineData("P'tite Planète")] [InlineData("Petit Planet")]
    public void La_petite_planete_est_reconnue_en_francais_et_en_anglais(string nom)
    {
        var e = Catalogue.Composer(new[] { A(nom) }).Single(x => x.EstJeu);
        Assert.Equal("P’tite Planète", e.Nom);
        // Son programme n'est pas connu d'avance : le nom de sa fenêtre suffit, dans les deux langues.
        LogicielOuvert O(string titre) => new LogicielOuvert { Processus = "x", Nom = "x", Fenetres = { new FenetreVue { Titre = titre } } };
        Assert.NotNull(Memoire.BoutonDe(O("Petit Planet"), new[] { e }));
        Assert.NotNull(Memoire.BoutonDe(O("P'tite Planète"), new[] { e }));
        Assert.Null(Memoire.BoutonDe(O("Petite planète Terre - Word"), new[] { e }));
    }

    [Fact]
    public void Un_jeu_du_menu_demarrer_et_de_sa_boutique_ne_fait_qu_un_bouton()
    {
        var hoyo = A("Petit Planet", @"fichier:D:\HoYo\Planet.exe");
        hoyo.Boutique = true;
        hoyo.Programme = @"D:\HoYo\Planet.exe";
        var e = Catalogue.Composer(new[] { hoyo, A("P'tite Planète") }).Single(x => x.EstJeu);
        Assert.Equal("app:P'tite Planète", e.Cible);
        Assert.Equal(hoyo.Programme, e.Programme);
    }

    [Fact]
    public void Accueil_pose_les_jeux_des_boutiques_les_plus_recents()
    {
        var jeux = Enumerable.Range(1, 20).Select(i => new AppInstallee { Nom = "Jeu " + i, Cible = "steam:" + i, DernierLancement = i, Boutique = true });
        var r = Catalogue.Composer(jeux.Concat(new[] { A("Steam"), A("Dofus") }));
        var noms = r.Where(e => e.EstJeu).Select(e => e.Nom).ToList();
        Assert.Equal(2 + Catalogue.JeuxAuto, noms.Count);
        Assert.Equal(new[] { "Dofus", "Steam", "Jeu 20", "Jeu 19" }, noms.Take(4));
        Assert.Equal("Fichiers", r.Last().Nom);
        Assert.True(r.FindLastIndex(e => e.EstJeu) < r.FindIndex(e => !e.EstJeu));
    }

    [Fact]
    public void Recherche_classe_le_plus_ressemblant_d_abord()
    {
        var noms = new[] { "Mode d'emploi Dofus", "Dofus", "Dofus Retro", "League of Legends", "Éditeur vidéo", "P’tite Planète" };
        Assert.Equal(new[] { "Dofus", "Dofus Retro", "Mode d'emploi Dofus" }, Recherche.Classer(noms, n => n, "dofus"));
        Assert.Equal(new[] { "League of Legends" }, Recherche.Classer(noms, n => n, "LOL"));
        Assert.Equal(new[] { "Éditeur vidéo" }, Recherche.Classer(noms, n => n, "editeur video"));
        Assert.Equal(new[] { "P’tite Planète" }, Recherche.Classer(noms, n => n, "petit"));
        Assert.Equal(noms.Length, Recherche.Classer(noms, n => n, " ").Count);
        Assert.Empty(Recherche.Classer(noms, n => n, "zzz"));
    }

    [Theory]
    [InlineData("netflix.com", "https://netflix.com/")] [InlineData(" https://www.caf.fr/compte ", "https://www.caf.fr/compte")]
    [InlineData("jeu.exe", null)] [InlineData("3.5", null)] [InlineData("bonjour", null)] [InlineData("deux mots.fr", null)]
    [InlineData("javascript://a.fr/%0aalert(1)", null)] [InlineData("file://serveur.fr/x", null)] [InlineData("moi@exemple.fr", null)] [InlineData(null, null)]
    [InlineData("a.fr\" --autre", null)]
    public void Recherche_reconnait_une_adresse(string texte, string attendu) => Assert.Equal(attendu, Recherche.Adresse(texte));

    [Theory]
    [InlineData("https://www.netflix.com/browse", "netflix")] [InlineData("https://mail.google.com", "gmail")] [InlineData("https://claude.ai", "claude")]
    [InlineData("https://www.bbc.co.uk/", "bbc")] [InlineData("https://www.impots.gouv.fr", "impots")] [InlineData("n'importe quoi", "")]
    public void Recherche_nomme_un_site(string adresse, string attendu) => Assert.Equal(attendu, Recherche.NomDuSite(adresse));

    [Fact]
    public void Installer_propose_ce_qui_manque_et_pas_ce_qui_est_deja_la()
    {
        var la = new[] { A("Ankama Launcher"), A("Discord") };
        Assert.Equal(new[] { "P’tite Planète" }, Catalogue.AInstaller("planet", la, true).Select(c => c.Nom));
        Assert.DoesNotContain(Catalogue.AInstaller("", la, null), c => c.Nom == "Dofus" || c.Nom == "Discord");
        Assert.All(Catalogue.Connus, c => Assert.StartsWith("https://", c.Site));
    }

    // ---- Fenêtres web

    static LogicielOuvert Chrome(params string[] titres) => new LogicielOuvert
    {
        Processus = "chrome", Nom = "Chrome", Octets = 900,
        Fenetres = titres.Select((t, i) => new FenetreVue { Titre = t, Poignee = new IntPtr(i + 1) }).ToList()
    };

    [Fact]
    public void Claude_et_Mails_sont_separes_de_Chrome()
    {
        var entrees = Catalogue.Composer(new[] { A("Google Chrome") });
        entrees.Add(new Entree { Nom = "Ma banque", Cible = "web:https://www.xyz-banque.fr" });
        var connues = new System.Collections.Generic.Dictionary<string, IntPtr> { { "web:https://www.xyz-banque.fr", new IntPtr(4) } };
        var r = Memoire.SeparerWeb(new System.Collections.Generic.List<LogicielOuvert> { Chrome("Claude - Google Chrome", "Boîte de réception - Gmail", "Claude", "Bonjour", "DevTools") }, entrees, connues);
        Assert.Equal(new[] { "Chrome", "Mails", "Claude", "Ma banque" }, r.Select(o => o.Nom));
        Assert.Equal(new[] { "Claude - Google Chrome", "DevTools" }, r[0].Fenetres.Select(f => f.Titre));
        Assert.Equal(new[] { "Mails", "Claude", "Ma banque" }, r[0].Sert);
        Assert.Equal("Claude", Memoire.Trouver(entrees.Single(e => e.Nom == "Claude"), r).Fenetres.Single().Titre);
        Assert.Equal("Chrome", Memoire.Trouver(entrees.Single(e => e.Nom == "Internet"), r).Nom);
    }

    [Fact]
    public void Internet_n_est_pas_ouvert_quand_seul_Claude_l_est()
    {
        var entrees = Catalogue.Composer(new[] { A("Google Chrome") });
        var r = Memoire.SeparerWeb(new System.Collections.Generic.List<LogicielOuvert> { Chrome("Claude") }, entrees, new System.Collections.Generic.Dictionary<string, IntPtr>());
        Assert.Null(Memoire.Trouver(entrees.Single(e => e.Nom == "Internet"), r));
        Assert.NotNull(Memoire.Trouver(entrees.Single(e => e.Nom == "Claude"), r));
        Assert.Null(Memoire.Trouver(entrees.Single(e => e.Nom == "Mails"), r));
        // Sans Chrome, « Internet » retrouve le navigateur habituel.
        var edge = new[] { new LogicielOuvert { Processus = "msedge", Nom = "Edge", Fenetres = { new FenetreVue { Titre = "Google - Microsoft Edge" } } } };
        Assert.Equal("Edge", Memoire.Trouver(Catalogue.Composer(new AppInstallee[0]).Single(e => e.Nom == "Internet"), edge).Nom);
    }

    [Theory]
    [InlineData("Accueil - Personnel - Microsoft\u200B Edge", true)] [InlineData("Nouvel onglet - Google Chrome", true)] [InlineData("Claude", false)]
    public void Une_fenetre_de_navigation_se_reconnait_a_son_titre(string titre, bool attendu) => Assert.Equal(attendu, Memoire.EstNavigation(titre));

    [Fact]
    public void Le_moteur_web_est_compte_chez_son_proprietaire()
    {
        var p = new[]
        {
            new ProcessusVu { Id = 1, Nom = "WidgetBoard.exe", Octets = 5, Naissance = 10 }, new ProcessusVu { Id = 2, Nom = "msedgewebview2.exe", Parent = 1, Octets = 50, Naissance = 11 },
            new ProcessusVu { Id = 3, Nom = "msedgewebview2.exe", Parent = 2, Octets = 100, Naissance = 12 },
            new ProcessusVu { Id = 4, Nom = "msedgewebview2.exe", Parent = 99, Octets = 7, Naissance = 12 },
            // Numéro de parent réutilisé par un programme plus jeune : ce n'est pas le vrai parent.
            new ProcessusVu { Id = 5, Nom = "msedgewebview2.exe", Parent = 6, Octets = 7, Naissance = 12 }, new ProcessusVu { Id = 6, Nom = "dofus.exe", Naissance = 50 },
        };
        var f = Memoire.Familles(p);
        Assert.Equal(new[] { "widgets", "widgets", "widgets", "msedgewebview2", "msedgewebview2", "dofus" }, p.Select(x => f[x.Id]));
    }

    [Fact]
    public void Un_jeu_ouvert_porte_le_nom_de_son_bouton_et_deux_lignes_jamais_le_meme()
    {
        LogicielOuvert O(string p, string nom, string titre = "") => new LogicielOuvert { Processus = p, Nom = nom, Fenetres = { new FenetreVue { Titre = titre } } };
        var boutons = Catalogue.Composer(new[] { A("Minecraft Launcher"), A("DOFUS"), A("League of Legends"), A("Google Chrome") });
        boutons.Add(new Entree { Nom = "Hades II", EstJeu = true, Cible = "steam:1145350" });
        var l = new[] { O("leagueclient", "League of Legends"), O("league of legends", "League of Legends (partie)"), O("hades2", "Bootstrap", "Hades II"), O("ankama launcher", "Ankama Launcher"), O("javaw", "Minecraft (Java)"), O("minecraftlauncher", "Minecraft Launcher"), O("chrome", "Chrome", "Hades II - Google") }.ToList();
        Assert.Equal(new[] { "League of Legends", "League of Legends (partie)", "Hades II", "Ankama Launcher", "Minecraft", "Minecraft Launcher", "Chrome" }, Memoire.Nommer(l, boutons).Select(o => o.Nom));
        // Fermer un jeu demande une confirmation : il faut le reconnaître, même sans connaître son programme.
        Assert.Equal(new[] { true, true, true, true, true, true, false }, l.Select(o => Memoire.BoutonDe(o, boutons).EstJeu));
        Assert.Null(Memoire.BoutonDe(O("notepad", "Bloc-notes", "Hades II.txt - Bloc-notes"), boutons));
        Assert.Null(Memoire.BoutonDe(O("notepad", "Bloc-notes", "Hades II - Bloc-notes"), boutons));
        Assert.Null(Memoire.BoutonDe(O("steam", "Steam", "Hades II"), boutons));
        Assert.Null(Memoire.BoutonDe(O("explorer", "Dossiers", "Hades II"), boutons));
        Assert.Equal("Hades II", Memoire.BoutonDe(O("x", "x", "Hades II: la suite"), boutons).Nom);
    }

    [Fact]
    public void Un_jeu_inconnu_est_devine_et_un_lanceur_n_est_pas_un_jeu()
    {
        LogicielOuvert O(string p, long mo) => new LogicielOuvert { Processus = p, Octets = mo << 20, Fenetres = { new FenetreVue() } };
        var entrees = Catalogue.Composer(new[] { A("Discord") });
        Assert.Equal("celeste", Memoire.Deviner(new[] { O("notepad", 900) }, new[] { O("notepad", 900), O("chrome", 2000), O("discord", 800), O("steam", 700), O("celeste", 400), O("petit", 100) }, entrees));
        Assert.Null(Memoire.Deviner(new LogicielOuvert[0], new[] { O("petit", 100), O("explorer", 500) }, entrees));
        var m = Catalogue.Composer(new[] { A("Minecraft Launcher"), A("Steam"), A("Dofus") });
        Assert.False(Memoire.EnJeu(m.Single(e => e.Nom == "Minecraft"), new[] { O("minecraftlauncher", 1) }));
        Assert.True(Memoire.EnJeu(m.Single(e => e.Nom == "Minecraft"), new[] { O("minecraftlauncher", 1), O("javaw", 1) }));
        Assert.False(Memoire.EnJeu(m.Single(e => e.Nom == "Minecraft"), new LogicielOuvert[0]));
        Assert.True(Memoire.EstLanceur(m.Single(e => e.Nom == "Steam")));
        Assert.False(Memoire.EstLanceur(m.Single(e => e.Nom == "Dofus")));
        // Le lanceur de Minecraft est resté ouvert : le bouton dit encore « Jouer ». Pour celui de Steam, Steam est bien ouvert.
        Assert.Null(Memoire.EnCours(m.Single(e => e.Nom == "Minecraft"), new[] { O("minecraftlauncher", 1) }));
        Assert.Equal("javaw", Memoire.EnCours(m.Single(e => e.Nom == "Minecraft"), new[] { O("minecraftlauncher", 1), O("javaw", 1) }).Processus);
        Assert.NotNull(Memoire.EnCours(m.Single(e => e.Nom == "Steam"), new[] { O("steam", 1) }));
        Assert.NotNull(Memoire.EnCours(new Entree { Nom = "Ma boutique", Cible = @"fichier:C:\Jeux\upc.exe" }, new[] { O("upc", 1) }));
        Assert.Equal("steam", Memoire.LanceurDe(new Entree { Cible = "steam:10" }));
        Assert.Equal("riot client", Memoire.LanceurDe(Catalogue.Composer(new[] { A("League of Legends") })[0]));
        Assert.Null(Memoire.LanceurDe(m.Single(e => e.Nom == "Dofus")));
    }

    [Fact]
    public void Un_jeu_choisi_par_fichier_est_retrouve_par_son_programme()
    {
        var o = new[] { new LogicielOuvert { Processus = "celeste", Nom = "xyz", Fenetres = { new FenetreVue { Titre = "autre" } } } };
        Assert.NotNull(Memoire.Trouver(new Entree { Nom = "Mon jeu", Cible = @"fichier:C:\Jeux\Celeste.exe" }, o));
        var deux = new Entree { Nom = "Mon jeu", Cible = @"fichier:C:\Jeux\Celeste.exe", Processus = { "autre" } };
        Assert.Equal(new[] { "autre", "celeste" }, Memoire.ProgrammesDe(deux));
        Assert.NotNull(Memoire.Trouver(deux, o));
        Assert.Null(Memoire.Trouver(new Entree { Nom = "Mon jeu", Cible = @"fichier:C:\Jeux\autre.lnk" }, o));
    }

    [Theory]
    [InlineData(0, "0 Mo")] [InlineData(300 << 10, "1 Mo")] [InlineData(540 << 20, "540 Mo")] [InlineData(1288490188, "1,2 Go")]
    public void Taille_lisible(long octets, string attendu) => Assert.Equal(attendu, Memoire.Taille(octets).Replace('\u202F', ' '));

    // ---- Boutiques

    const string FicheEpic = "{\"FormatVersion\":0,\"bIsIncompleteInstall\":false,\"LaunchExecutable\":\"Jeu.exe\",\"DisplayName\":\"Petit Jeu\",\"AppCategories\":[\"public\",\"games\",\"applications\"],\"CatalogNamespace\":\"9d2d\",\"CatalogItemId\":\"ab12\",\"AppName\":\"Sugar\",\"MainGameAppName\":\"Sugar\"}";

    [Theory]
    [InlineData(@"C:\HoYo\Petit Planet Game\", "PetitPlanet,UnityCrashHandler64", "", "Petit Planet", "PetitPlanet.exe")]
    [InlineData(@"C:\HoYo\Petit Planet Game", "aide,Planet,launcher", "Planet_Data", "Petit Planet", "Planet.exe")] // programme au nom inattendu
    [InlineData(@"D:/HoYo/Genshin Impact game", "GenshinImpact", "GenshinImpact_Data", "Genshin Impact", "GenshinImpact.exe")]
    [InlineData(@"D:\HoYo\Honkai Impact 3rd Game", "BH3,unins000", "BH3_Data", "Honkai Impact 3rd", "BH3.exe")]
    [InlineData(@"D:\HoYo\temp", "UnityCrashHandler64,launcher", "", null, null)]
    public void HoYoPlay_trouve_le_jeu_dans_son_dossier(string dossier, string programmes, string sousDossiers, string nom, string exe)
    {
        var j = Hoyo.Jeu(dossier, programmes.Split(','), sousDossiers.Split(','));
        Assert.Equal(nom, j?.Nom);
        if (exe == null) return;
        Assert.Equal(dossier.TrimEnd('\\') + "\\" + exe, j.Programme);
        Assert.Equal("fichier:" + j.Programme, j.Cible);
        Assert.True(j.Boutique);
    }

    [Fact]
    public void Epic_lit_un_jeu_et_refuse_le_reste()
    {
        var j = Epic.Jeu(FicheEpic);
        Assert.Equal("Petit Jeu", j.Nom);
        Assert.Equal("com.epicgames.launcher://apps/9d2d%3Aab12%3ASugar?action=launch&silent=true", Epic.Adresse(j.Cible.Substring(5)));
        Assert.Equal("", j.Programme);
        var place = Epic.Jeu(FicheEpic.Replace("\"FormatVersion\"", "\"InstallLocation\":\"D:\\\\Jeux/Petit Jeu\",\"FormatVersion\"").Replace("Jeu.exe", "Bin/Jeu.exe"));
        Assert.Equal(@"D:\Jeux\Petit Jeu\Bin\Jeu.exe", place.Programme);
        // Le programme de la fiche en ouvre souvent un autre : les deux sont le même jeu.
        foreach (var vu in new[] { "Jeu.exe", "Jeu-Win64-Shipping.exe" })
            Assert.NotNull(Memoire.Trouver(Catalogue.Depuis(place, true, 0), new[] { new LogicielOuvert { Processus = Memoire.Famille(vu), Fenetres = { new FenetreVue() } } }));
        Assert.Null(Epic.Jeu(FicheEpic.Replace("\"bIsIncompleteInstall\":false", "\"bIsIncompleteInstall\":true")));
        Assert.Null(Epic.Jeu(FicheEpic.Replace("\"MainGameAppName\":\"Sugar\"", "\"MainGameAppName\":\"Autre\"")));
        Assert.Null(Epic.Jeu(FicheEpic.Replace("\"games\",", "")));
        Assert.Null(Epic.Jeu(FicheEpic.Replace("\"AppName\":\"Sugar\"", "\"AppName\":\"Su&action=x\"")));
        Assert.Null(Epic.Jeu("{ abîmé"));
        Assert.Null(Epic.Jeu(""));
    }

    [Fact]
    public void Steam_trouve_ses_images_quel_que_soit_leur_rangement()
    {
        var d = Path.Combine(Path.GetTempPath(), "taniere-" + Guid.NewGuid());
        var cache = Path.Combine(d, "appcache", "librarycache");
        try
        {
            Directory.CreateDirectory(Path.Combine(cache, "20", "abcdef"));
            Directory.CreateDirectory(Path.Combine(cache, "30"));
            File.WriteAllText(Path.Combine(cache, "10_library_hero.jpg"), "");
            File.WriteAllText(Path.Combine(cache, "20", "abcdef", "library_hero.jpg"), "");
            File.WriteAllText(Path.Combine(cache, "30", "header.jpg"), "");
            foreach (var id in new[] { "10", "20", "30" }) Assert.NotNull(Steam.Image(d, id, "library_hero.jpg", "header.jpg"));
            Assert.Null(Steam.Image(d, "40", "library_hero.jpg"));
            Assert.Null(Steam.Image(d, "..", "library_hero.jpg"));
            Assert.Null(Steam.Image(null, "10", "library_hero.jpg"));
        }
        finally { Directory.Delete(d, true); }
    }

    // ---- Temps de jeu

    [Fact]
    public void Temps_de_jeu_en_mots_simples()
    {
        var n = new DateTime(2026, 12, 22, 18, 0, 0);
        Assert.Equal("", Temps.Resume(new Entree(), n));
        Assert.Equal("12 h de jeu · joué hier", Temps.Resume(new Entree { TempsSecondes = 12 * 3600 + 59, DernierJeu = "2026-12-21" }, n));
        Assert.Equal("Joué aujourd’hui", Temps.Resume(new Entree { TempsSecondes = 30, DernierJeu = "2026-12-22" }, n));
        Assert.Equal("joué il y a 6 jours", Temps.Derniere("2026-12-16", n));
        Assert.Equal("joué le 1er décembre", Temps.Derniere("2026-12-01", n));
        Assert.Equal("joué le 3 mai 2025", Temps.Derniere("2025-05-03", n));
        Assert.Equal("", Temps.Derniere("abîmé", n));
        Assert.Equal("", Temps.Derniere("2027-01-01", n));
    }

    [Fact]
    public void Le_mois_se_montre_par_semaines_entieres()
    {
        Assert.Equal("Jeudi 24 décembre 2026", Temps.EnToutesLettres(new DateTime(2026, 12, 24, 10, 50, 0)));
        Assert.Equal("Vendredi 1er janvier 2027", Temps.EnToutesLettres(new DateTime(2027, 1, 1)));
        Assert.Equal("Août 2027", Temps.NomDuMois(new DateTime(2027, 8, 15)));
        var decembre = Temps.Semaines(new DateTime(2026, 12, 24));
        Assert.Equal(35, decembre.Count);
        Assert.Equal(new DateTime(2026, 11, 30), decembre[0]);
        Assert.Equal(new DateTime(2027, 1, 3), decembre[34]);
        // Un mois qui commence un lundi et finit un dimanche, puis un mois à cheval sur six semaines.
        Assert.Equal(28, Temps.Semaines(new DateTime(2027, 2, 1)).Count);
        Assert.Equal(42, Temps.Semaines(new DateTime(2026, 8, 31)).Count);
        for (var m = new DateTime(2024, 1, 31); m.Year < 2030; m = m.AddMonths(1))
        {
            var s = Temps.Semaines(m);
            Assert.True(s.Count % 7 == 0 && s[0].DayOfWeek == DayOfWeek.Monday && s.Count(d => d.Month == m.Month) == DateTime.DaysInMonth(m.Year, m.Month), m.ToString());
        }
    }

    [Fact]
    public void Une_mise_en_veille_ne_compte_pas_comme_du_jeu()
    {
        var c = new Compteur();
        var t = new DateTime(2026, 12, 22, 18, 0, 0);
        Assert.Equal(0, c.Passer(t));
        Assert.Equal(10, c.Passer(t.AddSeconds(10)));
        Assert.Equal(0, c.Passer(t.AddHours(8)));
        Assert.Equal(10, c.Passer(t.AddHours(8).AddSeconds(10)));
        Assert.Equal(0, c.Passer(t));
        var e = new Entree();
        Assert.True(Compteur.Ajouter(new[] { e }, 10, t));
        Assert.False(Compteur.Ajouter(new[] { e }, 0, t));
        Assert.Equal(10, e.TempsSecondes);
        Assert.Equal("2026-12-22", e.DernierJeu);
    }

    [Fact]
    public void La_fin_du_jeu_n_est_pas_confondue_avec_son_lanceur()
    {
        var t = new DateTime(2026, 12, 22, 18, 0, 0);
        var s = new SuiviJeu(new Entree(), t);
        Assert.False(s.Fini(false, false, true, t.AddMinutes(5)));    // rien encore : on patiente
        Assert.False(s.Fini(false, true, false, t.AddMinutes(14)));   // le lanceur télécharge une mise à jour
        Assert.False(s.Fini(false, false, true, t.AddMinutes(20)));   // il se ferme juste avant le jeu
        Assert.False(s.Commence);
        Assert.False(s.Fini(true, false, false, t.AddMinutes(21)));
        Assert.True(s.Commence);
        Assert.False(s.Quitte(t.AddMinutes(21).AddSeconds(5)));
        Assert.False(s.Fini(false, true, false, t.AddMinutes(21).AddSeconds(20)));
        Assert.True(s.Quitte(t.AddMinutes(21).AddSeconds(20)));       // parti, mais peut-être pas pour de bon
        Assert.True(s.Fini(false, true, false, t.AddMinutes(22)));    // le jeu est fermé, le lanceur reste
    }

    [Fact]
    public void Un_ecran_virtuel_n_est_pas_une_carte_graphique()
    {
        Assert.Equal(2, Conseils.CartesReelles(new[] { @"PCI\VEN_8086&DEV_3E9B&SUBSYS_1", @"PCI\VEN_10DE&DEV_1C8D&SUBSYS_2", @"ROOT\DISPLAY\0000", @"USB\VID_17E9&PID_4323", null }));
        Assert.Equal(1, Conseils.CartesReelles(new[] { @"pci\ven_1002&dev_1638" }));
        Assert.Equal(0, Conseils.CartesReelles(new[] { @"VMBUS\{DA0A7802-E377-4AAC-8E77-0558EB1073F8}" }));
    }

    [Fact]
    public void Un_jeu_jamais_reconnu_n_est_pas_derange()
    {
        var t = new DateTime(2026, 12, 22, 18, 0, 0);
        var s = new SuiviJeu(new Entree(), t);
        Assert.False(s.Fini(false, false, false, t.AddHours(3)));
        Assert.True(s.Fini(false, false, true, t.AddHours(3)));
        // La personne a renoncé : le lanceur reste ouvert mais elle est revenue dans Tanière.
        Assert.True(new SuiviJeu(new Entree(), t).Fini(false, true, true, t.AddMinutes(16)));
    }

    // ---- Ce qui s'ouvre doit arriver devant

    private const int Moi = 10;
    private static ProcessusVu Ne(int id, string nom, int parent, long naissance) => new ProcessusVu { Id = id, Nom = nom, Parent = parent, Naissance = naissance };
    private static FenetreVue Vitre(int poignee, int processus, string titre = "Fenêtre") => new FenetreVue { Poignee = new IntPtr(poignee), Processus = processus, Titre = titre };

    /// <summary>À l'instant 1000 : Tanière, le bureau, Windows, Steam et Discord marchent déjà.</summary>
    private static readonly ProcessusVu[] Avant1000 =
    {
        Ne(2, "explorer.exe", 1, 10), Ne(3, "svchost.exe", 1, 5), Ne(Moi, "Taniere.exe", 2, 100), Ne(20, "steam.exe", 2, 200), Ne(21, "steamwebhelper.exe", 20, 210), Ne(30, "Discord.exe", 2, 900),
    };

    private static int[] Siennes(Arrivee a, FenetreVue[] fenetres, params ProcessusVu[] nes) =>
        a.Siennes(fenetres, () => Avant1000.Concat(nes)).Select(f => f.Poignee.ToInt32()).ToArray();

    [Fact]
    public void Seule_la_fenetre_de_ce_qu_on_a_ouvert_passe_devant()
    {
        var a = new Arrivee(new Entree { Nom = "Vieux jeu", EstJeu = true, Cible = @"fichier:C:\Jeux\depart.exe" }, null, new[] { Vitre(1, 30) }, Moi, 1000);
        Assert.Empty(Siennes(a, new[] { Vitre(1, 30) }));
        // Le PC vient de s'allumer : Discord et Steam ouvrent leur fenêtre au même moment.
        Assert.Empty(Siennes(a, new[] { Vitre(5, 30, "Discord"), Vitre(6, 21, "Steam"), Vitre(7, 40, "Mise à jour") }, Ne(40, "maj.exe", 2, 1010)));
        Assert.False(a.Vue);
        // Le jeu est lancé par un petit programme, lui-même lancé par Tanière.
        Assert.Equal(new[] { 8 }, Siennes(a, new[] { Vitre(5, 30, "Discord"), Vitre(8, 51) }, Ne(50, "depart.exe", Moi, 1001), Ne(51, "moteur.exe", 50, 1005)));
        Assert.True(a.Vue);
        Assert.True(a.PremiereFois(new IntPtr(8)));
        Assert.False(a.PremiereFois(new IntPtr(8)));
    }

    [Fact]
    public void Un_numero_deja_servi_ne_trompe_pas()
    {
        var a = new Arrivee(new Entree { Nom = "Vieux jeu", Cible = @"fichier:C:\Jeux\depart.exe" }, null, new FenetreVue[0], Moi, 1000);
        // Le parent est mort, et son numéro 60 a été donné à un enfant de Tanière né après lui.
        Assert.Empty(Siennes(a, new[] { Vitre(9, 61) }, Ne(61, "autre.exe", 60, 1005), Ne(60, "depart.exe", Moi, 1009)));
        // Lancé par Tanière, mais avant : ce n'est pas ce qu'on vient de demander.
        Assert.Empty(Siennes(a, new[] { Vitre(9, 62) }, Ne(62, "autre.exe", Moi, 999)));
    }

    [Fact]
    public void Un_jeu_vient_de_sa_boutique()
    {
        var steam = new Arrivee(new Entree { Nom = "Stardew Valley", EstJeu = true, Cible = "steam:413150" }, null, new FenetreVue[0], Moi, 1000);
        Assert.Equal(new[] { 6 }, Siennes(steam, new[] { Vitre(6, 21, "Steam"), Vitre(5, 30, "Discord") })); // Steam demande quelque chose
        Assert.Equal(new[] { 7 }, Siennes(steam, new[] { Vitre(7, 70, "Ferme") }, Ne(70, "ferme.exe", 20, 1200)));
        // Son programme n'est relié à rien, mais sa fenêtre porte le nom du bouton.
        Assert.Equal(new[] { 8 }, Siennes(steam, new[] { Vitre(8, 71, "Stardew Valley") }, Ne(71, "inconnu.exe", 999, 1200)));
        // Un lanceur déjà ouvert, connu du bouton, montre son jeu.
        var dofus = new Arrivee(new Entree { Nom = "Dofus", EstJeu = true, Cible = @"fichier:C:\Ankama\Ankama Launcher.exe", Processus = { "dofus", "ankama launcher" } }, null, new FenetreVue[0], Moi, 1000);
        Assert.Equal(new[] { 9 }, Siennes(dofus, new[] { Vitre(9, 81, "Une page") }, Ne(80, "Ankama Launcher.exe", 2, 300), Ne(81, "zaap-page.exe", 80, 1300)));
    }

    [Fact]
    public void Voir_le_lanceur_n_est_pas_encore_voir_le_jeu()
    {
        var ouvertes = new HashSet<int> { 6, 7, 8 };
        bool Ouverte(IntPtr h) => ouvertes.Contains(h.ToInt32());
        FenetreVue lanceur = Vitre(6, 80, "Ankama Launcher"), image = Vitre(7, 81, "Dofus"), jeu = Vitre(8, 81, "Dofus");
        var nes = new[] { Ne(80, "Ankama Launcher.exe", Moi, 1001), Ne(81, "Dofus.exe", 80, 1300) };
        var a = new Arrivee(new Entree { Nom = "Dofus", EstJeu = true, Cible = "app:ankama", Processus = { "dofus", "ankama launcher" } }, null, new FenetreVue[0], Moi, 1000);

        a.PremiereFois(lanceur.Poignee);
        Assert.Equal(new[] { 6 }, Siennes(a, new[] { lanceur }, nes));
        Assert.True(a.Vue);
        Assert.False(a.EstLa(Ouverte));                       // la personne range le lanceur : on attend toujours le jeu
        Assert.Equal(new[] { 7 }, Siennes(a, new[] { image }, nes));
        Assert.False(a.EstLa(Ouverte));                       // le jeu est là, mais caché derrière Tanière
        a.PremiereFois(image.Poignee);
        Assert.True(a.EstLa(Ouverte));
        ouvertes.Remove(7);                                   // ce n'était que son image de démarrage
        Assert.False(a.EstLa(Ouverte));
        a.PremiereFois(jeu.Poignee);                          // passé devant avant d'avoir été reconnu
        Assert.Equal(new[] { 8 }, Siennes(a, new[] { jeu }, nes));
        Assert.True(a.EstLa(Ouverte));

        // Pour le bouton du lanceur lui-même, c'est bien lui qu'on attend.
        var steam = new Arrivee(new Entree { Nom = "Steam", EstJeu = true, Cible = "app:steam", Processus = { "steam" } }, null, new FenetreVue[0], Moi, 1000);
        Siennes(steam, new[] { Vitre(6, 20, "Steam") });
        steam.PremiereFois(new IntPtr(6));
        Assert.True(steam.EstLa(Ouverte));
    }

    [Fact]
    public void Une_appli_du_Store_et_un_document_passent_par_Windows()
    {
        var calculatrice = Ne(90, "CalculatorApp.exe", 3, 1100);
        Assert.Equal(new[] { 4 }, Siennes(new Arrivee(new Entree { Nom = "Calcul", Cible = "app:Microsoft.Calc_8we!App" }, null, new FenetreVue[0], Moi, 1000), new[] { Vitre(4, 90) }, calculatrice));
        Assert.Empty(Siennes(new Arrivee(new Entree { Nom = "Autre", Cible = @"fichier:C:\a.exe" }, null, new FenetreVue[0], Moi, 1000), new[] { Vitre(4, 90) }, calculatrice));
        Assert.Equal(new[] { 4 }, Siennes(new Arrivee(null, null, new FenetreVue[0], Moi, 1000), new[] { Vitre(4, 90) }, calculatrice));

        // Un logiciel déjà ouvert montre le document dans sa fenêtre : seul son titre change.
        var deja = new[] { Vitre(1, 30, "Vacances - Navigateur"), Vitre(2, 30, "Accueil - Navigateur") };
        var a = new Arrivee(null, "Vacances.pdf", deja, Moi, 1000);
        Assert.Empty(Siennes(a, deja));
        Assert.Equal(new[] { 2 }, Siennes(a, new[] { deja[0], Vitre(2, 30, "vacances.pdf - Navigateur") }));
        // Un nom trop court se trouverait partout : il faut alors le nom entier.
        var court = new Arrivee(null, "a.txt", deja, Moi, 1000);
        Assert.Empty(Siennes(court, new[] { deja[0], Vitre(2, 30, "Cartes - Navigateur") }));
        Assert.Equal(new[] { 2 }, Siennes(court, new[] { deja[0], Vitre(2, 30, "a.txt - Bloc-notes") }));
    }

    [Fact]
    public void Taniere_revient_apres_le_jeu_sauf_si_on_fait_deja_autre_chose()
    {
        IntPtr jeu = new IntPtr(1), discord = new IntPtr(2), neuve = new IntPtr(3);
        var r = new Regard();
        r.Noter("discord", new[] { jeu, discord });            // un coup d'œil à Discord pendant la partie…
        r.Noter(null, new[] { jeu, discord });                 // … puis le jeu de nouveau
        Assert.False(r.Ailleurs("discord", discord));          // le jeu se ferme : Windows montre Discord, personne ne l'a demandé
        Assert.False(r.Ailleurs(null, IntPtr.Zero));           // le bureau, ou le lanceur du jeu
        Assert.True(r.Ailleurs("chrome", neuve));              // une fenêtre ouverte depuis la fin
        r.Noter("discord", new[] { jeu, discord });
        Assert.True(r.Ailleurs("discord", discord));           // elle lisait Discord quand le jeu s'est fermé
    }

    // ---- Arrière-plan

    [Theory]
    [InlineData("discord", @"C:\Users\a\AppData\Local\Discord\Discord.exe", "Discord Inc.", Sorte.Libre)]
    [InlineData("onedrive", @"C:\Program Files\Microsoft OneDrive\OneDrive.exe", "Microsoft Corporation", Sorte.Libre)]
    [InlineData("runtimebroker", @"c:\windows\System32\RuntimeBroker.exe", "Microsoft Corporation", Sorte.Windows)]
    [InlineData("faux", @"C:\WindowsVieux\faux.exe", "", Sorte.Libre)]
    [InlineData("rtkaud", @"C:\Program Files\Realtek\rtkaud.exe", "Realtek Semiconductor", Sorte.Materiel)]
    [InlineData("igfx", @"C:\Program Files\Intel\igfx.exe", "Intel Corporation", Sorte.Materiel)]
    [InlineData("truc", @"C:\Program Files\Truc\truc.exe", "Intelligent Software", Sorte.Libre)]
    [InlineData("avastui", @"C:\Program Files\Avast\AvastUI.exe", "Gen Digital Inc.", Sorte.Protection)]
    [InlineData("vgtray", @"C:\Program Files\Riot Vanguard\vgtray.exe", "Riot Games, Inc.", Sorte.Protection)]
    [InlineData("nvda", @"C:\Program Files\NVDA\nvda.exe", "NV Access", Sorte.Protection)]
    [InlineData("secret", null, null, Sorte.Protection)]
    [InlineData("explorer", @"C:\Windows\explorer.exe", "Microsoft Corporation", Sorte.Windows)]
    public void Arriere_plan_ne_touche_ni_au_materiel_ni_a_la_securite(string famille, string chemin, string societe, Sorte attendu) =>
        Assert.Equal(attendu, Programmes.Classer(famille, chemin, societe, @"C:\Windows"));

    [Theory]
    [InlineData("Dofus", "de Dofus")] [InlineData("Internet", "d’Internet")] [InlineData("Élan", "d’Élan")] [InlineData("YouTube", "de YouTube")] [InlineData("7-Zip", "de 7-Zip")] [InlineData("", "de ")]
    public void Un_nom_se_dit_bien_en_francais(string nom, string attendu) => Assert.Equal(attendu, Programmes.De(nom));

    [Theory]
    [InlineData(@"C:\Jeux\serveur\lance.exe", "lance.exe")] [InlineData("Dofus : le Temple", "Dofus : le Temple")] [InlineData(@"D:\", @"D:\")] [InlineData("", "")]
    public void Un_programme_ne_se_montre_pas_avec_son_adresse(string titre, string attendu) => Assert.Equal(attendu, Programmes.SansAdresse(titre));

    // ---- Tout remettre comme avant

    [Fact]
    public void Un_changement_garde_la_toute_premiere_valeur()
    {
        var r = new Reglages();
        var t = new DateTime(2026, 12, 22);
        r.Noter("rien", "k", "v", "d:1", "d:1", t);
        Assert.Empty(r.Changements);
        r.Noter("coupé", "k", "v", null, "d:0", t);
        r.Noter("encore", "k", "v", "d:0", "d:5", t);
        var c = Assert.Single(r.Changements);
        Assert.Null(c.Avant);
        Assert.Equal("encore", c.Quoi);
        r.Noter("remis", "k", "v", "d:5", null, t);
        Assert.Empty(r.Changements);
    }

    [Fact]
    public void Les_reglages_de_la_version_0_1_sont_repris()
    {
        var d = Path.Combine(Path.GetTempPath(), "taniere-" + Guid.NewGuid());
        var c = Path.Combine(d, "reglages.json");
        Directory.CreateDirectory(d);
        try
        {
            File.WriteAllText(c, "{\"Entrees\":[{\"Cible\":\"app:Chrome\",\"Couleur\":0,\"EstJeu\":false,\"Icone\":\"globe\",\"MemoireConseillee\":0,\"Nom\":\"Internet\",\"Processus\":[\"chrome\"]},null],\"PrevenirMemoire\":false,\"TailleTexte\":7,\"VerifierAvantJeu\":true}");
            var r = Reglages.Lire(c);
            var e = Assert.Single(r.Entrees);
            Assert.Equal("", e.Image);
            Assert.Equal("", e.DernierJeu);
            Assert.False(r.PrevenirMemoire);
            Assert.True(r.CompterTemps && r.RouvrirApres);
            Assert.False(r.Accueilli || r.CouperBureau);
            Assert.Equal(2, r.TailleTexte);
            Assert.Empty(r.Changements);
            Assert.Empty(r.ArreterAvantJeu);
        }
        finally { Directory.Delete(d, true); }
    }

    // ---- Ménage

    [Fact]
    public void Menage_ne_suit_pas_les_liens_et_ne_touche_qu_au_dossier_provisoire()
    {
        var d = Path.Combine(Path.GetTempPath(), "taniere-" + Guid.NewGuid());
        var temp = Path.Combine(d, "Local", "Temp");
        var documents = Path.Combine(d, "Documents");
        Directory.CreateDirectory(Path.Combine(temp, "a", "b"));
        Directory.CreateDirectory(documents);
        try
        {
            File.WriteAllText(Path.Combine(documents, "photo.jpg"), "précieux");
            File.WriteAllText(Path.Combine(temp, "vieux.tmp"), "12345");
            File.WriteAllText(Path.Combine(temp, "a", "b", "vieux2.tmp"), "123");
            File.WriteAllText(Path.Combine(temp, "neuf.tmp"), "1");
            var avant = DateTime.Now.AddMinutes(5);
            File.SetLastWriteTime(Path.Combine(temp, "neuf.tmp"), DateTime.Now.AddHours(1));
            Directory.CreateSymbolicLink(Path.Combine(temp, "lien"), documents);
            File.CreateSymbolicLink(Path.Combine(temp, "lien.jpg"), Path.Combine(documents, "photo.jpg"));
            Assert.Equal(8, Menage.Analyser(temp, avant).Octets);
            var b = Menage.Vider(temp, avant);
            Assert.Equal(8, b.Octets);
            Assert.Equal(2, b.Fichiers);
            Assert.True(File.Exists(Path.Combine(documents, "photo.jpg")));
            Assert.True(File.Exists(Path.Combine(temp, "neuf.tmp")));
            Assert.False(Directory.Exists(Path.Combine(temp, "a")));
            Assert.True(Directory.Exists(temp));
            Assert.Throws<InvalidOperationException>(() => Menage.Vider(documents, avant));
            Assert.Throws<InvalidOperationException>(() => Menage.Analyser("/", avant));
        }
        finally { Directory.Delete(d, true); }
    }

    [Theory]
    [InlineData("\"C:\\a b\\x.exe\" /fond --y", true, @"C:\a b\x.exe", "/fond --y")] [InlineData(@"C:\a b\X.EXE -s", true, @"C:\a b\X.EXE", "-s")]
    [InlineData("\"C:\\a.exe\"", true, @"C:\a.exe", "")] [InlineData("\"C:\\a.exe", false, "", "")] [InlineData("rundll32 truc", false, "", "")] [InlineData(null, false, "", "")]
    public void Commande_de_demarrage_separee(string commande, bool bon, string programme, string options)
    {
        Assert.Equal(bon, Demarrage.Separer(commande, out var p, out var o));
        if (bon) { Assert.Equal(programme, p); Assert.Equal(options, o); }
    }

    [Theory]
    [InlineData("0.2.0.0", "0.1.0.0", true)] [InlineData("0.2.0.0", "0.2.0.0", false)] [InlineData("0.10.0.0", "0.9.0.0", true)]
    [InlineData("0.2.0.0", null, true)] [InlineData("abîmée", "0.1.0.0", false)]
    public void Versions_comparees(string a, string b, bool attendu) => Assert.Equal(attendu, Versions.PlusRecente(a, b));

    // ---- Fichiers

    static Element F(string nom, int jour = 1, long octets = 3 << 20) => new Element { Nom = nom, Genre = Fichiers.GenreDe(nom), Date = new DateTime(2026, 5, jour), Octets = octets };

    [Fact]
    public void Fichiers_ranges_comme_on_les_cherche()
    {
        var d = new Element { Nom = "Été", Genre = Genre.Dossier, Date = new DateTime(2020, 1, 1) };
        var d2 = new Element { Nom = "album", Genre = Genre.Dossier, Date = new DateTime(2026, 1, 1) };
        var tout = new[] { F("photo 10.jpg", 3), F("Photo 2.jpg", 9), F("photo 1.jpg", 5), d, d2 };
        Assert.Equal(new[] { "album", "Été", "photo 1.jpg", "Photo 2.jpg", "photo 10.jpg" }, Fichiers.Ranger(tout, false).Select(e => e.Nom));
        Assert.Equal(new[] { "album", "Été", "Photo 2.jpg", "photo 1.jpg", "photo 10.jpg" }, Fichiers.Ranger(tout, true).Select(e => e.Nom));
        Assert.True(Fichiers.ComparerNoms("a", "a1") < 0);
        Assert.Equal(0, Fichiers.ComparerNoms("Élan", "elan"));
        Assert.Equal(0, Fichiers.ComparerNoms("img007", "img7"));
    }

    [Fact]
    public void Un_programme_deguise_garde_son_vrai_nom()
    {
        Assert.Equal("facture.pdf.exe", F("facture.pdf.exe").NomCourt);
        Assert.Equal("facture", F("facture.pdf").NomCourt);
        Assert.Equal("Programme", Fichiers.Detail(F("x.lnk"), new DateTime(2026, 6, 1)));
        Assert.Equal("3 Mo · 1er mai", Fichiers.Detail(F("a.jpg", 1), new DateTime(2026, 6, 1)));
        Assert.Equal("3 Mo · hier", Fichiers.Detail(F("a.JPG", 9), new DateTime(2026, 5, 10)));
        Assert.Equal("240 Ko · hier", Fichiers.Detail(new Element { Nom = "a.pdf", Genre = Genre.Document, Octets = 239 * 1024 + 5, Date = new DateTime(2026, 5, 9) }, new DateTime(2026, 5, 10)));
        Assert.Equal("0 Ko · hier", Fichiers.Detail(new Element { Nom = "a.txt", Genre = Genre.Document, Date = new DateTime(2026, 5, 9) }, new DateTime(2026, 5, 10)));
        Assert.Equal("3 Mo · 9 mai 2026", Fichiers.Detail(F("a.jpg", 9), new DateTime(2027, 5, 10)));
    }

    [Theory]
    [InlineData("desktop.ini", FileAttributes.Normal, true)] [InlineData(".DS_Store", FileAttributes.Normal, true)] [InlineData("@eaDir", FileAttributes.Directory, true)]
    [InlineData("vacances.jpg", FileAttributes.Hidden, true)] [InlineData("vacances.jpg", FileAttributes.Archive, false)]
    public void Fichiers_de_rangement_caches(string nom, FileAttributes a, bool attendu) => Assert.Equal(attendu, Fichiers.ACacher(nom, a));

    [Theory]
    [InlineData("Vacances 2026", true)] [InlineData("", false)] [InlineData("a/b", false)] [InlineData("nul", false)] [InlineData("COM1.txt", false)] [InlineData("Fin.", false)] [InlineData("Nulle part", true)]
    public void Noms_interdits_par_Windows(string nom, bool bon) => Assert.Equal(bon, Fichiers.Refus(nom) == null);

    [Fact]
    public void On_ne_copie_pas_un_dossier_dans_lui_meme()
    {
        Assert.True(Fichiers.Contient(@"C:\Photos", @"c:\photos\Été"));
        Assert.True(Fichiers.Contient(@"C:\Photos\", @"C:\Photos"));
        Assert.False(Fichiers.Contient(@"C:\Photos", @"C:\Photos 2"));
        Assert.True(Fichiers.EstReseau(@"\\grenier\famille"));
        Assert.False(Fichiers.EstReseau(@"C:\a"));
    }

    [Theory]
    // Sur le même disque, un fichier change de place. Ailleurs, il est copié.
    [InlineData(@"C:\Photos\a.jpg", @"C:\Photos\Été", false, false, Lacher.Deplacer)]
    [InlineData(@"c:\a.jpg", @"C:\Photos", false, false, Lacher.Deplacer)]
    [InlineData(@"C:\Photos\a.jpg", @"E:\", false, false, Lacher.Copier)]
    [InlineData(@"C:\Photos\a.jpg", @"\\grenier\photos", false, false, Lacher.Copier)]
    [InlineData(@"\\grenier\photos\a.jpg", @"\\grenier\photos\Été", false, false, Lacher.Deplacer)]
    [InlineData(@"\\grenier\photos\a.jpg", @"\\grenier\films", false, false, Lacher.Copier)]
    // Ctrl copie toujours, Maj déplace toujours.
    [InlineData(@"C:\Photos\a.jpg", @"C:\Photos\Été", true, false, Lacher.Copier)]
    [InlineData(@"C:\Photos\a.jpg", @"E:\", false, true, Lacher.Deplacer)]
    // Il y est déjà, sauf si on en veut une copie.
    [InlineData(@"C:\Photos\a.jpg", @"C:\Photos", false, false, Lacher.Rien)]
    [InlineData(@"C:\Photos\a.jpg", @"C:\photos\", false, true, Lacher.Rien)]
    [InlineData(@"E:\a.jpg", @"E:\", false, false, Lacher.Rien)]
    [InlineData(@"C:\Photos\a.jpg", @"C:\Photos", true, false, Lacher.Copier)]
    // Un dossier ne va jamais dans lui-même.
    [InlineData(@"C:\Photos", @"C:\Photos\Été", false, false, Lacher.Rien)]
    [InlineData(@"C:\Photos", @"C:\Photos", true, false, Lacher.Rien)]
    [InlineData(@"C:\Photos", @"C:\Photos 2", false, false, Lacher.Deplacer)]
    public void Un_fichier_lache_va_ou_l_explorateur_le_mettrait(string quoi, string vers, bool ctrl, bool maj, Lacher attendu) =>
        Assert.Equal(attendu, Fichiers.AuLacher(new[] { quoi }, vers, ctrl, maj));

    [Fact]
    public void Plusieurs_fichiers_laches_ensemble()
    {
        Assert.Equal(Lacher.Rien, Fichiers.AuLacher(new string[0], @"C:\Photos", false, false));
        // Venus de deux disques : on copie, rien ne disparaît d'où que ce soit.
        Assert.Equal(Lacher.Copier, Fichiers.AuLacher(new[] { @"C:\a.jpg", @"E:\b.jpg" }, @"C:\Photos", false, false));
        Assert.Equal(Lacher.Deplacer, Fichiers.AuLacher(new[] { @"C:\Photos\a.jpg", @"C:\b.jpg" }, @"C:\Photos", false, false));
        Assert.Equal(Lacher.Rien, Fichiers.AuLacher(new[] { @"C:\a.jpg", @"C:\Photos" }, @"C:\Photos\Été", false, false));
        Assert.Equal("C:", Fichiers.Parent(@"C:\a.jpg"));
        Assert.Equal(@"\\grenier\photos", Fichiers.Parent(@"\\grenier\photos\Été\"));
    }

    [Theory]
    [InlineData(8, 1, 2, false, 100, "place libre")] [InlineData(8, 2, 2, false, 100, "navigateur")] [InlineData(8, 1, 2, true, 5, "SSD")] [InlineData(16, 2, 2, false, 5, "Ménage")] [InlineData(16, 2, 2, false, 100, "Rien à changer")]
    public void Un_seul_conseil_le_plus_utile(int go, int barrettes, int places, bool plateau, double libre, string attendu) => Assert.Contains(attendu, Conseils.Pour(go, barrettes, places, plateau, libre));

    [Theory]
    [InlineData("grenier/photos", @"\\grenier\photos")]
    [InlineData(@"\\grenier\photos\", @"\\grenier\photos")]
    [InlineData("smb://192.168.1.20/famille/Été 2024", @"\\192.168.1.20\famille\Été 2024")]
    [InlineData(" \"D:\\Films\" ", @"D:\Films")]
    [InlineData("E:", @"E:\")]
    [InlineData(@"\\grenier", null)]
    [InlineData("grenier", null)]
    [InlineData("", null)]
    [InlineData("https://exemple.fr/photos", null)]
    [InlineData(@"\\grenier\..\c$", null)]
    [InlineData("C:photos", null)]
    [InlineData("a|b/c", null)]
    public void L_adresse_d_un_dossier_est_remise_d_aplomb(string tapee, string attendue) => Assert.Equal(attendue, Fichiers.Adresse(tapee));

    // ---- Filou

    [Theory]
    [InlineData("comment j'ajoute un jeu", "Comment ajouter un jeu ?")]
    [InlineData("mon jeu ne se lance pas", "Un jeu ne s’ouvre pas")]
    [InlineData("le jeu veut pas s'ouvrir", "Un jeu ne s’ouvre pas")]
    [InlineData("je peux pas jouer à lol", "League of Legends ne marche pas")]
    [InlineData("valorant ça marche pas", "League of Legends ne marche pas")]
    [InlineData("ça lag trop", "Mon jeu rame")]
    [InlineData("mon jeu rame", "Mon jeu rame")]
    [InlineData("comment je reviens sur tanière quand je suis dans un jeu", "Comment revenir dans Tanière pendant un jeu ?")]
    [InlineData("la manette n'est pas reconnue", "La manette ne marche pas")]
    [InlineData("j'ai plus de son", "Je n’ai plus de son")]
    [InlineData("le son ne marche plus", "Je n’ai plus de son")]
    [InlineData("on m'entend pas sur discord mon micro marche pas", "Mon micro ne marche pas")]
    [InlineData("le wifi marche pas", "Le Wi-Fi ne marche pas")]
    [InlineData("je n'ai plus internet", "Le Wi-Fi ne marche pas")]
    [InlineData("comment installer un logiciel", "Comment installer une appli ?")]
    [InlineData("désinstaller un programme", "Comment désinstaller une appli ?")]
    [InlineData("où sont mes téléchargements", "Où sont mes téléchargements ?")]
    [InlineData("j'ai supprimé une photo par erreur", "Comment récupérer un fichier supprimé ?")]
    [InlineData("copier des photos sur une clé usb", "Comment copier un fichier ?|Une clé USB")]
    [InlineData("comment retirer la clé usb", "Une clé USB")]
    [InlineData("ouvrir un fichier zip", "Ouvrir ou créer un zip")]
    [InlineData("imprimer un document", "Imprimer")]
    [InlineData("mon pc est lent", "Mon PC est lent")]
    [InlineData("la mémoire est pleine", "La mémoire est pleine")]
    [InlineData("je peux rajouter de la ram ?", "Ajouter de la mémoire au PC")]
    [InlineData("disque plein", "Le disque est plein")]
    [InlineData("un programme est bloqué", "Un programme est bloqué")]
    [InlineData("ça chauffe", "Le PC chauffe ou fait du bruit")]
    [InlineData("comment retrouver le bureau windows", "Retrouver le Windows habituel")]
    [InlineData("j'ai un virus", "L’antivirus")]
    [InlineData("quel jour on est aujourd'hui", "Quel jour sommes-nous ?")]
    [InlineData("ouvrir le calendrier du mois", "Quel jour sommes-nous ?")]
    [InlineData("mise à jour de windows", "Les mises à jour")]
    [InlineData("l'heure du pc est fausse", "L’heure est fausse")]
    [InlineData("le clavier est en qwerty", "Le clavier écrit de travers")]
    [InlineData("comment faire une capture d'écran", "Faire une capture d’écran")]
    [InlineData("brancher la télé en hdmi", "Brancher une télé ou un deuxième écran")]
    [InlineData("agrandir le texte", "Comment agrandir le texte ?")]
    [InlineData("mode nuit", "Mettre les couleurs de nuit")]
    [InlineData("éteindre l'ordinateur", "Éteindre le PC")]
    [InlineData("comment te cacher filou", "Cacher ou revoir Filou")]
    [InlineData("tu sers à quoi", "Que sais-tu faire ?")]
    [InlineData("est-ce que c'est dangereux de couper", "Est-ce que je peux tout couper ?")]
    [InlineData("changer l'image d'un bouton", "Comment changer un bouton ?")]
    [InlineData("je retrouve pas mon document", "Je ne retrouve pas un fichier")]
    [InlineData("ouvrir un pdf", "Ouvrir un document Word ou PDF")]
    public void Filou_reconnait_les_questions_courantes(string question, string attendues)
    {
        var l = Aide.Trouver(question);
        Assert.True(l.Count > 0, "rien");
        Assert.True(attendues.Split('|').Contains(l[0].Question), string.Join(" | ", l.Select(f => f.Question)));
    }

    [Theory]
    [InlineData("quelle est la capitale du Pérou")]
    [InlineData("raconte-moi une blague sur les poules")]
    [InlineData("combien font 12 fois 8")]
    [InlineData("à quelle heure se couche le soleil en Norvège au mois de mars")]
    [InlineData("comment on obtient un dofus émeraude")]
    [InlineData("pourquoi le ciel est bleu")]
    [InlineData("quels sont les meilleurs jeux de gestion pour un enfant de dix ans")]
    public void Filou_laisse_passer_ce_qu_il_ne_sait_pas(string question) => Assert.Empty(Aide.Trouver(question).Select(f => f.Question));

    [Fact]
    public void Chaque_fiche_a_des_gestes_connus_et_se_retrouve_par_sa_question()
    {
        foreach (var f in Aide.Fiches)
        {
            Assert.All(f.Actions, a => Assert.Contains(Aide.Gestes, g => g.Code == a));
            Assert.True(f.Actions.Length <= 3 && f.Reponse.Length < 300, f.Question + " : " + f.Reponse.Length);
            Assert.True(Aide.Trouver(f.Question).Any(x => x == f), f.Question + " donne " + string.Join(" | ", Aide.Trouver(f.Question).Select(x => x.Question)));
        }
        foreach (var p in new[] { "Accueil", "Applis", "Ouvert", "Fichiers", "Alléger", "Réglages" }) { Assert.Equal(3, Aide.Idees(p).Count); Assert.NotNull(Aide.Conseil(p)); }
        Assert.Equal(Aide.Gestes.Length, Aide.Gestes.Select(g => g.Code).Distinct().Count());
    }

    [Theory]
    [InlineData("ouvre Minecraft", "minecraft")]
    [InlineData("Lance le jeu Dofus !", "dofus")]
    [InlineData("tu peux ouvrir discord ?", "discord")]
    [InlineData("je veux jouer à petit planet", "petit planet")]
    [InlineData("mon jeu ne se lance pas", null)]
    [InlineData("ouvre", null)]
    public void Filou_comprend_ouvre_quelque_chose(string question, string attendu) => Assert.Equal(attendu, Aide.AOuvrir(question));

    [Fact]
    public void Un_geste_inconnu_est_oublie()
    {
        Assert.Equal(new[] { "page:applis", "faire:place" }, Aide.GestesDe(new[] { "page:applis", "supprimer:tout", null, "faire:place", "page:applis" }).Select(g => g.Code));
        Assert.Empty(Aide.GestesDe(null));
    }

    // ---- Les jeux des autres éditeurs, tels que Windows les note

    [Theory]
    [InlineData("Riot Game league_of_legends.live", "League of Legends", "Riot Games, Inc", @"""C:\Riot Games\Riot Client\RiotClientServices.exe"" --uninstall-product=league_of_legends --uninstall-patchline=live", @"C:\ProgramData\Riot Games\Metadata\league_of_legends.live\league_of_legends.live.ico", "riot:league_of_legends:live")]
    [InlineData("AmazonGames/Dead Cells", "Dead Cells", "", @"""C:\Users\a\AppData\Local\Amazon Games\App\Amazon Game Remover.exe"" -m Game -p 2a7b1f2c-1111", "", "amazon:2a7b1f2c-1111")]
    [InlineData("{A1}", "Les Sims™ 4", "Electronic Arts, Inc.", "", @"C:\Program Files\EA Games\The Sims 4\Game\Bin\TS4_x64.exe,0", @"fichier:C:\Program Files\EA Games\The Sims 4\Game\Bin\TS4_x64.exe")]
    [InlineData("Hearthstone", "Hearthstone", "Blizzard Entertainment", "", @"""C:\Program Files (x86)\Hearthstone\Hearthstone.exe""", @"fichier:C:\Program Files (x86)\Hearthstone\Hearthstone.exe")]
    [InlineData("Diablo IV", "Diablo IV", "Blizzard Entertainment", "", @"C:/Program Files (x86)/Diablo IV/Diablo IV Launcher.exe", "")] // seul le menu Démarrer saura l'ouvrir
    [InlineData("Crash", "Crash Bandicoot 4", "Activision", "", "", "")]
    public void Les_jeux_des_editeurs_sont_reconnus(string cle, string nom, string editeur, string retrait, string dessin, string cible)
    {
        var j = Editeurs.Jeu(cle, nom, editeur, retrait, dessin);
        Assert.True(j.Boutique);
        Assert.Equal(cible, j.Cible);
        Assert.DoesNotContain("™", j.Nom);
    }

    [Theory]
    [InlineData("Riot Vanguard", "Riot Vanguard", "Riot Games, Inc.")]
    [InlineData("Battle.net", "Battle.net", "Blizzard Entertainment")]
    [InlineData("{B1}", "EA app", "Electronic Arts")]
    [InlineData("{B2}", "Ubisoft Connect", "Ubisoft")]
    [InlineData("{B3}", "Rockstar Games Launcher", "Rockstar Games")]
    [InlineData("Steam App 440", "Team Fortress 2", "Ubisoft")] // déjà lu dans Steam
    [InlineData("{B4}", "Focusrite Control", "Focusrite Audio Engineering Ltd.")]
    [InlineData("{B5}", "Suite bureautique", "Un éditeur sérieux")]
    [InlineData("{B6}", "", "Ubisoft")]
    [InlineData(null, null, null)]
    public void Un_lanceur_ou_un_logiciel_n_est_pas_un_jeu(string cle, string nom, string editeur) => Assert.Null(Editeurs.Jeu(cle, nom, editeur, null, null));

    [Fact]
    public void Un_jeu_du_Game_Pass_donne_son_nom_et_son_programme()
    {
        const string Debut = "<?xml version=\"1.0\" encoding=\"utf-8\"?><Game configVersion=\"1\">";
        var j = Xbox.Jeu(Debut + "<ExecutableList><Executable Name=\"Bin/Jeu.exe\" Id=\"Game\"/></ExecutableList><ShellVisuals DefaultDisplayName=\"Un beau jeu\"/></Game>", @"C:\XboxGames\Beau jeu\Content\");
        Assert.Equal(new[] { "Un beau jeu", @"C:\XboxGames\Beau jeu\Content\Bin\Jeu.exe", "" }, new[] { j.Nom, j.Programme, j.Cible });
        // Le nom est parfois un renvoi vers un autre fichier : on prend celui du dossier.
        Assert.Equal("Beau jeu", Xbox.Jeu(Debut + "<ShellVisuals DefaultDisplayName=\"ms-resource:Nom\"/></Game>", @"C:\XboxGames\Beau jeu\Content").Nom);
        Assert.Null(Xbox.Jeu("abîmé", @"C:\XboxGames\X\Content"));
    }

    [Theory]
    [InlineData(@"D:\Jeux\HollowKnight\hollow_knight.exe", "Hollow Knight", null, "Hollow Knight")]
    [InlineData(@"D:\Jeux\MonJeu\MonJeuRigolo-Win64-Shipping.exe", "", "BootstrapPackagedGame", "Mon Jeu Rigolo")]
    [InlineData(@"D:\Jeux\CrashBandicootNSaneTrilogy.exe", null, null, "Crash Bandicoot NSane Trilogy")]
    [InlineData(@"C:\Program Files\Java\bin\javaw.exe", "Java", null, null)]
    [InlineData(@"C:\Program Files (x86)\Steam\steam.exe", "Steam", null, null)]
    [InlineData(@"D:\Jeux\UnityCrashHandler64.exe", null, null, null)]
    [InlineData(@"D:\Jeux\lisez-moi.txt", null, null, null)]
    [InlineData(null, null, null, null)]
    public void Un_jeu_deja_vu_par_Windows_est_retrouve(string exe, string produit, string description, string attendu) => Assert.Equal(attendu, DejaJoues.Jeu(exe, produit, description)?.Nom);

    [Fact]
    public void Une_ancienne_version_gagne_Passer_par_Windows_et_les_couleurs_une_seule_fois()
    {
        var r = new Reglages { JeuxCherches = true };
        r.Entrees.Add(new Entree { Nom = "League of Legends", EstJeu = true, Icone = "bouclier", Cible = "app:lol" });
        r.Entrees.Add(new Entree { Nom = "Minecraft", EstJeu = true, Icone = "cube", Cible = "app:mc" });
        r.Entrees.Add(new Entree { Nom = "Discord", Icone = "casque", Cible = "app:discord" });
        Catalogue.MettreAJour(r);
        Assert.Equal(new[] { true, false, false }, r.Entrees.Select(e => e.ParWindows));
        Assert.Equal(2, r.Entrees[2].Couleur);
        Assert.False(r.JeuxCherches);
        r.Entrees[0].ParWindows = false; // choisi depuis par la personne
        r.JeuxCherches = true;
        Catalogue.MettreAJour(r);
        Assert.False(r.Entrees[0].ParWindows);
        Assert.True(r.JeuxCherches);
    }

    [Fact]
    public void Un_jeu_qui_ne_s_ouvre_pas_est_remarque()
    {
        var t = new DateTime(2026, 12, 24, 18, 0, 0);
        var s = new SuiviJeu(new Entree(), t);
        Assert.False(s.Absent(false, true, t.AddSeconds(30)));  // trop tôt
        Assert.False(s.Absent(true, true, t.AddSeconds(90)));   // son lanceur travaille
        Assert.False(s.Absent(false, false, t.AddSeconds(90))); // autre chose est devant : peut-être lui
        Assert.True(s.Absent(false, true, t.AddSeconds(90)));
        s.Fini(true, false, false, t.AddSeconds(95));
        Assert.False(s.Absent(false, true, t.AddSeconds(200))); // il a bien commencé
    }

    // ---- Fichiers, comme dans l'Explorateur

    static byte[] Jete(long version, long taille, DateTime quand, string origine)
    {
        var nom = System.Text.Encoding.Unicode.GetBytes(origine + "\0");
        var l = BitConverter.GetBytes(version).Concat(BitConverter.GetBytes(taille)).Concat(BitConverter.GetBytes(quand.ToFileTime()));
        return (version == 2 ? l.Concat(BitConverter.GetBytes(origine.Length + 1)).Concat(nom) : l.Concat(nom).Concat(new byte[520 - nom.Length])).ToArray();
    }

    [Theory]
    [InlineData(1L)] [InlineData(2L)]
    public void La_corbeille_dit_ce_qu_elle_contient(long version)
    {
        var quand = new DateTime(2026, 12, 20, 10, 30, 0);
        var e = Corbeille.Lire(@"C:\$Recycle.Bin\S-1-5\$IABC12.jpg", Jete(version, 2048, quand, @"C:\Users\a\Pictures\Été à la mer.jpg"), false);
        Assert.Equal(new[] { "Été à la mer.jpg", @"C:\Users\a\Pictures", @"C:\$Recycle.Bin\S-1-5\$RABC12.jpg" }, new[] { e.Nom, e.Ou, e.Chemin });
        Assert.Equal(quand, e.Date);
        Assert.Equal(2048, e.Octets);
        Assert.Equal(@"C:\$Recycle.Bin\S-1-5\$IABC12.jpg", Corbeille.Note(e.Chemin));
    }

    [Fact]
    public void Une_note_de_corbeille_abimee_est_ignoree()
    {
        var bonne = Jete(2, 1, new DateTime(2026, 1, 1), @"C:\a\b.txt");
        Assert.Null(Corbeille.Lire("$I1", null, false));
        Assert.Null(Corbeille.Lire("$I1", bonne.Take(20).ToArray(), false));
        Assert.Null(Corbeille.Lire("$I1", new byte[300], false));
        BitConverter.GetBytes(int.MaxValue).CopyTo(bonne, 24);
        Assert.Null(Corbeille.Lire("$I1", bonne, false));
    }

    [Fact]
    public void Un_nom_deja_pris_en_trouve_un_autre()
    {
        var pris = new HashSet<string> { "photo.jpg", "photo (2).jpg", "Vacances" };
        Assert.Equal("libre.jpg", Fichiers.NomLibre("libre.jpg", pris.Contains));
        Assert.Equal("photo (3).jpg", Fichiers.NomLibre("photo.jpg", pris.Contains));
        Assert.Equal("Vacances (2)", Fichiers.NomLibre("Vacances", pris.Contains));
    }

    [Fact]
    public void Le_chemin_se_lit_depuis_l_endroit_choisi()
    {
        if (Path.DirectorySeparatorChar != '\\') return; // les chemins de Windows ne se lisent que sur Windows
        var l = Fichiers.Miettes("Documents", @"C:\Users\a\Documents", @"C:\Users\a\Documents\Maison\Factures");
        Assert.Equal(new[] { "Documents", "Maison" }, l.Select(x => x.Key));
        Assert.Equal(@"C:\Users\a\Documents\Maison", l[1].Value);
        Assert.Empty(Fichiers.Miettes("Documents", @"C:\Users\a\Documents", @"C:\Users\a\Documents"));
        Assert.Equal(new[] { "Disque" }, Fichiers.Miettes("Disque", @"D:\", @"D:\Jeux").Select(x => x.Key));
    }

    [Fact]
    public void Le_dossier_appartient_a_l_endroit_le_plus_precis()
    {
        var l = new[] { new Endroit { Nom = "Disque", Chemin = @"C:\" }, new Endroit { Nom = "Photos", Chemin = @"C:\Users\a\Pictures" }, new Endroit { Nom = "Corbeille", Chemin = Endroit.LaCorbeille } };
        Assert.Equal("Photos", Fichiers.LePlusProche(l, @"C:\Users\a\Pictures\Été").Nom);
        Assert.Equal("Disque", Fichiers.LePlusProche(l, @"C:\Jeux").Nom);
        Assert.Null(Fichiers.LePlusProche(l, @"D:\Jeux"));
    }

    [Theory]
    [InlineData("Facture EDF mars.pdf", "edf facture", true)] [InlineData("Facture EDF mars.pdf", "*.pdf", true)] [InlineData("Été.jpg", "ete", true)]
    [InlineData("Facture.pdf", "facture avril", false)] [InlineData("Facture.pdf", " ", false)] [InlineData("Facture.pdf", null, false)]
    public void Chercher_un_fichier_par_quelques_mots(string nom, string texte, bool attendu) => Assert.Equal(attendu, Recherche.DansLeNom(nom, texte));

    [Fact]
    public void Les_fichiers_se_rangent_de_quatre_facons()
    {
        Element E(string nom, long octets, int jour, Genre g) => new Element { Nom = nom, Octets = octets, Date = new DateTime(2026, 12, jour), Genre = g };
        var tout = new[] { E("b10.txt", 5, 3, Genre.Document), E("b2.txt", 50, 1, Genre.Document), E("a.jpg", 20, 2, Genre.Photo), E("Dossier 2", 0, 9, Genre.Dossier), E("Dossier 1", 0, 1, Genre.Dossier) };
        string Noms(Tri t) => string.Join(",", Fichiers.Ranger(tout, t).Skip(2).Select(e => e.Nom));
        foreach (Tri t in Enum.GetValues(typeof(Tri))) Assert.Equal(new[] { "Dossier 1", "Dossier 2" }, Fichiers.Ranger(tout, t).Take(2).Select(e => e.Nom));
        Assert.Equal("a.jpg,b2.txt,b10.txt", Noms(Tri.Nom));
        Assert.Equal("b10.txt,a.jpg,b2.txt", Noms(Tri.Date));
        Assert.Equal("b2.txt,a.jpg,b10.txt", Noms(Tri.Taille));
        Assert.Equal("a.jpg,b2.txt,b10.txt", Noms(Tri.Genre));
    }

    [Fact]
    public void La_liste_des_applis_se_garde_et_se_relit()
    {
        var f = new System.Runtime.Serialization.Json.DataContractJsonSerializer(typeof(List<AppInstallee>));
        var l = new List<AppInstallee> { new AppInstallee { Nom = "Été d’essai", Cible = "app:Essai!App", Programme = @"C:\Essai\a.exe" }, new AppInstallee { Nom = "Jeu", Cible = "steam:440", Boutique = true, DernierLancement = 1760000000 } };
        using (var m = new System.IO.MemoryStream())
        {
            f.WriteObject(m, l);
            m.Position = 0;
            var r = (List<AppInstallee>)f.ReadObject(m);
            Assert.Equal(new[] { "Été d’essai|app:Essai!App|C:\\Essai\\a.exe|False|0", "Jeu|steam:440||True|1760000000" }, r.Select(a => a.Nom + "|" + a.Cible + "|" + a.Programme + "|" + a.EstJeu + "|" + a.DernierLancement));
        }
    }
}
