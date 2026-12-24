using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using Taniere.Core;
using Taniere.Systeme;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Filou dans sa bulle, en bas à droite : ses conseils, ses réponses, et les boutons qu'il propose.</summary>
    internal sealed partial class Fenetre
    {
        public const int QuestionMax = 300;
        public readonly Conversation Conversation = new Conversation();

        private readonly Grid compagnon = new Grid();
        private readonly DispatcherTimer finConseil = new DispatcherTimer();
        private Filou filou;
        private Touche bulle;
        private Discussion discussion;
        private FrameworkElement panneau, conseil;
        private readonly AdornerDecorator reperes;
        private Anneau anneau;

        /// <summary>Refait la bulle, au départ et quand les couleurs changent.</summary>
        private void PoserFilou()
        {
            var ouverte = panneau != null;
            filou?.Endormir();
            compagnon.Children.Clear();
            panneau = conseil = null;
            filou = new Filou(76);
            bulle = new Touche
            {
                Content = filou, Background = Rien, Rayon = 38, Width = 76, Height = 76, Margin = new Thickness(0, 0, 24, 19),
                HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom, ToolTip = "Une question ? La touche F1 m’appelle aussi."
            };
            AutomationProperties.SetName(bulle, "Demander à " + Filou.SonNom);
            bulle.Click += (_, __) => MontrerDiscussion(panneau == null);
            bulle.MouseEnter += (_, __) => filou.Survole = true;
            bulle.MouseLeave += (_, __) => filou.Survole = false;
            bulle.MouseRightButtonUp += (_, e) => { e.Handled = true; CacherFilou(); };
            compagnon.Children.Add(bulle);
            MontrerAssistant();
            if (ouverte) MontrerDiscussion(true);
        }

        /// <summary>Montre ou cache la bulle, selon le réglage. Pendant une discussion, elle est toujours là.</summary>
        private void MontrerAssistant()
        {
            var la = Reglages.Assistant || panneau != null;
            bulle.Visibility = la ? Visibility.Visible : Visibility.Collapsed;
            if (la && IsActive) filou.Eveiller(); else filou.Endormir();
            if (!la) FermerConseil();
        }

        private void CacherFilou()
        {
            Reglages.Assistant = false;
            Enregistrer();
            MontrerDiscussion(false);
            MontrerAssistant();
            DessinerPage(); // la page reprend sa place
            Annoncer(Filou.SonNom + " est caché. La touche F1 le rappelle.");
        }

        private void MontrerDiscussion(bool oui)
        {
            FermerConseil();
            if (oui && panneau == null)
            {
                discussion = new Discussion(this, filou, PageActuelle, Faire);
                var cacher = Bouton(Texte("Cacher", 15, Demi, Doux), Rien, 14, CacherFilou, "Cacher " + Filou.SonNom);
                cacher.Height = 44;
                cacher.Padding = new Thickness(12, 0, 12, 0);
                var fermer = Bouton(Icones.Creer("croix", 21, Encre), Leger, 16, () => MontrerDiscussion(false), "Fermer la discussion");
                fermer.Width = fermer.Height = 48;
                var contenu = new DockPanel { Margin = new Thickness(22, 16, 16, 20) };
                var tete = Place(Colonnes("* a 6 a", Texte(Filou.SonNom, 25, Gras), cacher, new Border(), fermer), 0, 0, 4, 12);
                DockPanel.SetDock(tete, Dock.Top);
                contenu.Children.Add(tete);
                contenu.Children.Add(discussion);
                panneau = new Plaque
                {
                    Rayon = 28, Contour = Bord, Epaisseur = 2, Child = contenu, Width = 446, Height = 556, Margin = new Thickness(0, 0, 24, 114),
                    HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom
                };
                compagnon.Children.Add(panneau);
                MontrerAssistant();
                filou.Saluer();
                compagnon.UpdateLayout();
            }
            else if (!oui && panneau != null)
            {
                compagnon.Children.Remove(panneau);
                panneau = null;
                discussion = null;
                MontrerAssistant();
                Focus();
            }
            if (oui) discussion.Ecrire();
        }

        // ---- Ses petits conseils, dits une seule fois

        private void FermerConseil()
        {
            finConseil.Stop();
            if (conseil != null) compagnon.Children.Remove(conseil);
            conseil = null;
        }

        /// <summary>Quelques mots dans une petite bulle au-dessus de lui. Elle s'en va toute seule.</summary>
        public void Dire(string texte, double secondes = 9)
        {
            FermerConseil();
            if (panneau != null || bulle.Visibility != Visibility.Visible) return;
            var p = Paragraphe(texte, 17, Encre);
            p.LineHeight = Math.Round(p.FontSize * 1.35);
            p.MaxWidth = 330;
            var b = Bouton(p, Panneau, 22, () => MontrerDiscussion(true), Filou.SonNom + " : " + texte, Bord);
            b.Padding = new Thickness(20, 13, 20, 14);
            b.HorizontalAlignment = HorizontalAlignment.Right;
            b.VerticalAlignment = VerticalAlignment.Bottom;
            // Un trait autour : la page, dessous, est souvent blanche elle aussi.
            var cadre = new Plaque { Rayon = 24, Relief = 0, Epaisseur = 2, Contour = Palette(2)[2], Child = Place(b, 2, 2, 2, 2) };
            cadre.HorizontalAlignment = HorizontalAlignment.Right;
            cadre.VerticalAlignment = VerticalAlignment.Bottom;
            conseil = Place(cadre, 0, 0, 24, 116);
            compagnon.Children.Add(conseil);
            filou.Parler(texte);
            finConseil.Interval = TimeSpan.FromSeconds(secondes);
            finConseil.Start();
        }

        /// <summary>À la première visite d'une page, une phrase pour s'y retrouver. Jamais deux fois.</summary>
        private void Conseiller()
        {
            if (!Reglages.Assistant || !Reglages.Accueilli || questions.Children.Count > 0 || photo != null || panneau != null || Ordinateur.Exemple) return;
            var t = Aide.Conseil(PageActuelle);
            if (t == null || Reglages.ConseilsVus.Contains("page:" + PageActuelle)) return;
            Reglages.ConseilsVus.Add("page:" + PageActuelle);
            Enregistrer();
            Dire(t);
        }

        /// <summary>Un trait autour d'un bouton. Il le suit si la page défile, et part avec lui.</summary>
        private sealed class Anneau : Adorner
        {
            public Anneau(UIElement b) : base(b) { IsHitTestVisible = false; }

            protected override void OnRender(DrawingContext d)
            {
                var trait = new Pen(Alerte, 5);
                trait.Freeze();
                var r = new Rect(AdornedElement.RenderSize);
                r.Inflate(6, 6);
                d.DrawRoundedRectangle(null, trait, r, 25, 25);
            }
        }

        /// <summary>Entoure un bouton quelques secondes : « c'est celui-là ». Sans nom, retire l'anneau.</summary>
        private async void Entourer(string nom)
        {
            if (anneau != null) reperes.AdornerLayer.Remove(anneau);
            anneau = null;
            if (nom == null) return;
            await Dispatcher.Yield(DispatcherPriority.ContextIdle); // la page vient seulement d'être dessinée
            var b = Retrouver(reperes, nom);
            if (b == null) return;
            b.BringIntoView();
            var a = anneau = new Anneau(b);
            reperes.AdornerLayer.Add(a);
            if (!Ordinateur.Exemple) a.BeginAnimation(OpacityProperty, new DoubleAnimation(1, .15, TimeSpan.FromMilliseconds(550)) { AutoReverse = true, RepeatBehavior = new RepeatBehavior(5) });
            await Task.Delay(5500);
            if (anneau == a) Entourer(null);
        }

        // ---- Répondre : d'abord ce qu'il sait, puis le site de la famille

        public async void Poser(string question)
        {
            question = question.Trim();
            if (question.Length == 0 || Conversation.Attend) return;
            if (question.Length > QuestionMax) question = question.Substring(0, QuestionMax);
            Conversation.Ajouter(new Conversation.Message { DeMoi = true, Texte = question });
            var nom = Aide.AOuvrir(question);
            if (nom != null && await OuvrirParNom(nom) is string fait) { Repondre(new Conversation.Message { Texte = fait }); return; }
            var l = Aide.Trouver(question);
            if (l.Count == 1) Repondre(new Conversation.Message { Texte = l[0].Reponse, Gestes = Aide.GestesDe(l[0].Actions), Montre = l[0].Montre, Relance = l[0].Mots == null ? null : question });
            else if (l.Count > 1) Repondre(new Conversation.Message { Texte = "Tu parles de quoi ?", Choix = l, Relance = question });
            else DemanderAuSite(question);
        }

        /// <summary>Une question choisie dans une liste.</summary>
        public void Repondre(Aide.Fiche f)
        {
            if (Conversation.Attend) return;
            Conversation.Ajouter(new Conversation.Message { DeMoi = true, Texte = f.Question });
            Repondre(new Conversation.Message { Texte = f.Reponse, Gestes = Aide.GestesDe(f.Actions), Montre = f.Montre });
        }

        private void Repondre(Conversation.Message m)
        {
            Conversation.Ajouter(m);
            if (panneau == null && IsActive) Dire(m.Texte, 14); // la discussion a été refermée entre-temps
        }

        public async void DemanderAuSite(string question)
        {
            if (Conversation.Attend) return;
            var claude = Aide.GestesDe(new[] { "faire:claude" });
            if (!Reglages.AssistantEnLigne || !Assistant.Relie)
            {
                Repondre(new Conversation.Message { Texte = "Ça, je ne sais pas y répondre tout seul. Essaie avec d’autres mots, ou demande à Claude.", Gestes = claude });
                return;
            }
            if (Reglages.Appareil.Length == 0)
            {
                Reglages.Appareil = Guid.NewGuid().ToString("N").Substring(0, 16);
                Enregistrer();
            }
            var avant = Recents();
            Conversation.Attendre();
            var r = await Assistant.Demander(question, PageActuelle, avant, Reglages.Appareil, CancellationToken.None);
            Repondre(new Conversation.Message { Texte = r.Texte, Gestes = r.Bonne ? r.Gestes : claude, DuSite = r.Bonne });
        }

        /// <summary>Les deux derniers échanges, s'ils sont récents : assez pour comprendre « et sinon ? », sans envoyer toute la discussion.</summary>
        private List<Assistant.Echange> Recents()
        {
            var l = new List<Assistant.Echange>();
            var m = Conversation.Messages;
            string Court(string t) => t.Length > QuestionMax ? t.Substring(0, QuestionMax) : t;
            for (var i = 0; i + 1 < m.Count; i++)
                if (m[i].DeMoi && !m[i + 1].DeMoi && m[i + 1].Choix.Count == 0 && DateTime.Now - m[i].Quand < TimeSpan.FromMinutes(10))
                    l.Add(new Assistant.Echange { Question = Court(m[i].Texte), Reponse = Court(m[i + 1].Texte) });
            return l.Skip(Math.Max(0, l.Count - 2)).ToList();
        }

        /// <summary>« Ouvre Minecraft » : une page, un bouton de l'accueil ou un logiciel installé. Rend null si rien ne porte ce nom.</summary>
        private async Task<string> OuvrirParNom(string nom)
        {
            var p = Pages.FirstOrDefault(x => Catalogue.Simplifier(x) == nom);
            if (p != null)
            {
                Aller(p);
                return "Voilà la page « " + p + " ».";
            }
            var e = Recherche.Classer(Reglages.Entrees, x => x.Nom, nom).FirstOrDefault();
            if (e == null && nom.Length > 2)
            {
                applis = applis ?? await LireInstallees();
                var a = applis == null ? null : Recherche.Classer(applis, x => x.Nom, nom).FirstOrDefault();
                if (a != null) e = EntreeDe(a);
            }
            if (e == null) return null;
            Ouvrir(e);
            return "J’ouvre " + e.Nom + ".";
        }

        // ---- Les boutons qu'il propose

        private static readonly Dictionary<string, string> PagesDeWindows = new Dictionary<string, string>
        {
            ["bluetooth"] = "ms-settings:bluetooth", ["son"] = "ms-settings:sound", ["ecran"] = "ms-settings:display", ["imprimantes"] = "ms-settings:printers", ["misesajour"] = "ms-settings:windowsupdate",
            ["souris"] = "ms-settings:mousetouchpad", ["clavier"] = "ms-settings:regionlanguage", ["heure"] = "ms-settings:dateandtime", ["compte"] = "ms-settings:signinoptions", ["desinstaller"] = "ms-settings:appsfeatures",
            ["pardefaut"] = "ms-settings:defaultapps", ["batterie"] = "ms-settings:powersleep", ["notifications"] = "ms-settings:notifications", ["protection"] = "windowsdefender:", ["manettes"] = "control.exe|joy.cpl",
            ["micro"] = "ms-settings:privacy-microphone"
        };

        /// <summary>Le clic sur un bouton proposé. La liste des gestes est fermée : voir Aide.Gestes.</summary>
        public void Faire(Aide.Geste g, Conversation.Message m)
        {
            var i = g.Code.IndexOf(':');
            string quoi = g.Code.Substring(0, i), ou = g.Code.Substring(i + 1);
            if (g.Code == "faire:nuit") { Reglages.Nuit = !Reglages.Nuit; Enregistrer(); Repeindre(); return; }
            MontrerDiscussion(false);
            switch (quoi)
            {
                case "page": Aller(Pages.First(p => Catalogue.Simplifier(p) == ou)); break;
                case "fichiers":
                    if (ou == "endroit") { ModifierEndroit(null); break; }
                    if (PageActuelle != "Fichiers") Aller("Fichiers");
                    Entrer(ou == "pc" ? CePcEntier : ou == "recents" ? LesRecents : ou == "corbeille" ? LaCorbeille : Dossiers.Habituels(Reglages).First(x => x.ParDate));
                    break;
                case "alleger":
                    if (PageActuelle != "Alléger") Aller("Alléger");
                    MontrerAlleger(ou == "allumage" ? AuDemarrage : ou == "moment" ? EnCeMoment : ou == "jeu" ? AvantUnJeu : LeMenage);
                    break;
                case "reglages":
                    if (PageActuelle != "Réglages") Aller("Réglages");
                    MontrerReglages(ou == "pc" ? CePc : ou == "windows" ? DeWindows : LaTaniere);
                    break;
                case "windows": Vers(ou == "wifi" ? Logiciels.PageReseau : PagesDeWindows[ou]); return;
                default: Agir(ou); return;
            }
            // Il répète ce qu'il a dit pendant qu'on regarde la page, et montre le bouton.
            if (m != null && Reglages.Assistant && questions.Children.Count == 0) Dire(m.Texte, 15);
            if (m?.Montre != null) Entourer(m.Montre);
        }

        /// <summary>Le même geste, demandé depuis le volet par-dessus un jeu : Tanière passe devant si c'est chez elle.</summary>
        public void FaireDevant(Aide.Geste g, Conversation.Message m)
        {
            if (!g.Code.StartsWith("windows:") && !new[] { "faire:capture", "faire:gestionnaire", "faire:claude", "faire:bureau" }.Contains(g.Code)) Revenir();
            Faire(g, m);
        }

        private void Agir(string quoi)
        {
            switch (quoi)
            {
                case "place": Actualiser(); if (ouverts.Any(o => o.Fenetres.Count > 0)) FaireDeLaPlace(null, 0); else Annoncer("Rien à fermer"); break;
                case "chercher": Rechercher(""); break;
                case "calendrier": MontrerCalendrier(); break;
                case "ajouterjeu": Ajouter(true); break;
                case "ajouteroutil": Ajouter(false); break;
                case "installer": ProposerInstallation(); break;
                case "bureau": AuBureau(); break;
                case "gestionnaire": Vers("taskmgr.exe"); break;
                case "eteindre": Eteindre(false); break;
                case "redemarrer": Eteindre(true); break;
                case "capture": Vers("ms-screenclip:"); break;
                case "claude":
                    var q = Conversation.Messages.LastOrDefault(x => x.DeMoi)?.Texte ?? "";
                    var avant = DejaLa();
                    if (OuvrirDevant("Ouverture de Claude", () => Logiciels.Site(q.Length > 0 ? "https://claude.ai/new?q=" + Uri.EscapeDataString(q) : "https://claude.ai", true))) SuivreFenetre(null, avant);
                    break;
            }
        }
    }
}
