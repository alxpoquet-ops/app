using System;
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
}
