using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using Taniere.Core;
using static Taniere.Interface.Style;

namespace Taniere.Interface
{
    /// <summary>Ce que la personne et Filou se sont dit. Rien n'est écrit sur le disque : tout s'oublie en fermant Tanière.</summary>
    internal sealed class Conversation
    {
        internal sealed class Message
        {
            public bool DeMoi, DuSite;
            public string Texte = "";
            public List<Aide.Geste> Gestes = new List<Aide.Geste>();
            /// <summary>Plusieurs réponses possibles : la personne choisit la bonne.</summary>
            public List<Aide.Fiche> Choix = new List<Aide.Fiche>();
            /// <summary>La question d'origine, si une autre réponse peut encore être cherchée.</summary>
            public string Relance;
            /// <summary>Le bouton à entourer une fois la page ouverte.</summary>
            public string Montre;
            public readonly DateTime Quand = DateTime.Now;
        }

        public readonly List<Message> Messages = new List<Message>();
        public bool Attend { get; private set; }
        public event Action Changee;

        public Message Dernier => Messages.LastOrDefault();

        public void Ajouter(Message m)
        {
            Messages.Add(m);
            if (Messages.Count > 40) Messages.RemoveRange(0, 2);
            if (!m.DeMoi) Attend = false;
            Changee?.Invoke();
        }

        public void Attendre()
        {
            Attend = true;
            Changee?.Invoke();
        }

        public void Recommencer()
        {
            Messages.Clear();
            Changee?.Invoke();
        }
    }

    /// <summary>Le fil des questions et des réponses, avec de quoi écrire. Le même sert dans la fenêtre et dans le volet.</summary>
    internal sealed class Discussion : DockPanel
    {
        private readonly Fenetre f;
        private readonly Filou filou;
        private readonly string page;
        private readonly Action<Aide.Geste, Conversation.Message> faire;
        private readonly StackPanel fil = new StackPanel();
        private readonly ScrollViewer zone;
        private readonly TextBox champ;
        private Conversation.Message dit;

        /// <summary>« page » : ce qui est affiché en ce moment, pour proposer les bonnes questions.</summary>
        public Discussion(Fenetre f, Filou filou, string page, Action<Aide.Geste, Conversation.Message> faire)
        {
            this.f = f;
            this.filou = filou;
            this.page = page;
            this.faire = faire;
            dit = f.Conversation.Dernier;
            var cadre = Champ("Pose ta question", out champ, 54);
            champ.MaxLength = Fenetre.QuestionMax;
            champ.KeyDown += (_, e) => { if (e.Key == Key.Enter) { e.Handled = true; Envoyer(); } };
            var envoyer = Bouton(Icones.Creer("envoyer", 24, SurPrincipal, 2.2), Principal, 18, Envoyer, "Envoyer la question");
            envoyer.Width = envoyer.Height = 54;
            var bas = Place(Colonnes("* 10 a", cadre, new Border(), envoyer), 0, 12);
            SetDock(bas, Dock.Bottom);
            Children.Add(bas);
            Children.Add(zone = Defilante(Place(fil, 0, 0, 8)));
            Loaded += (_, __) => { f.Conversation.Changee -= Suivre; f.Conversation.Changee += Suivre; };
            Unloaded += (_, __) => { f.Conversation.Changee -= Suivre; filou.Pense = false; };
            Redessiner();
        }

        public void Ecrire(string debut = "")
        {
            champ.Focus();
            champ.AppendText(debut);
            champ.CaretIndex = champ.Text.Length;
        }

        private void Envoyer()
        {
            var t = champ.Text.Trim();
            if (t.Length == 0 || f.Conversation.Attend) return;
            champ.Clear();
            f.Poser(t);
        }

        private void Suivre()
        {
            Redessiner();
            filou.Pense = f.Conversation.Attend;
            var d = f.Conversation.Dernier;
            if (d != null && !d.DeMoi && d != dit) filou.Parler(d.Texte);
            dit = d;
        }

        private void Redessiner()
        {
            fil.Children.Clear();
            var l = f.Conversation.Messages;
            if (l.Count == 0)
            {
                Bulle("Coucou ! Je suis " + Filou.SonNom + ". Tu cherches quelque chose ?", false);
                foreach (var i in Aide.Idees(page)) Choix(i);
            }
            foreach (var m in l)
            {
                Bulle(m.Texte, m.DeMoi);
                foreach (var g in m.Gestes) Bouton2(g.Icone, g.Nom, () => faire(g, m));
                foreach (var c in m.Choix) Choix(c);
                if (m.DuSite) fil.Children.Add(Place(Texte("Réponse de l’IA du site. Elle peut se tromper.", 14, FontWeights.Normal, Doux), 6, 0, 0, 6));
                if (m != l[l.Count - 1] || m.DeMoi || f.Conversation.Attend) continue;
                var suite = new WrapPanel();
                if (m.Relance != null) suite.Children.Add(Discret(m.Choix.Count > 0 ? "Rien de tout ça" : "Ce n’est pas ma question", () => f.DemanderAuSite(m.Relance)));
                suite.Children.Add(Discret("Recommencer", f.Conversation.Recommencer));
                fil.Children.Add(suite);
            }
            if (f.Conversation.Attend) Bulle("Je réfléchis…", false);
            zone.UpdateLayout();
            zone.ScrollToEnd();
        }

        private void Bulle(string t, bool deMoi)
        {
            var p = Paragraphe(t, 17, deMoi ? SurPrincipal : Encre);
            p.LineHeight = System.Math.Round(p.FontSize * 1.35);
            fil.Children.Add(new Border
            {
                Child = p, Background = deMoi ? Principal : Leger, Padding = new Thickness(16, 10, 16, 11), Margin = new Thickness(deMoi ? 44 : 0, 0, deMoi ? 0 : 20, 8),
                CornerRadius = deMoi ? new CornerRadius(20, 20, 6, 20) : new CornerRadius(20, 20, 20, 6), HorizontalAlignment = deMoi ? HorizontalAlignment.Right : HorizontalAlignment.Left
            });
        }

        private void Choix(Aide.Fiche c) => Bouton2("bulle", c.Question, () => f.Repondre(c));

        private void Bouton2(string icone, string nom, Action clic)
        {
            var c = Palette(0);
            var b = Bouton(Colonnes("34 *", Aligne(Icones.Creer(icone, 21, Encre, 2)), Texte(nom, 16.5, FontWeights.SemiBold)), c[0], 16, clic, nom, c[1]);
            b.Height = 50;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            b.Padding = new Thickness(12, 0, 12, 0);
            fil.Children.Add(Place(UneFois(b), 0, 0, 20, 8));
        }

        private static FrameworkElement Aligne(FrameworkElement e)
        {
            e.HorizontalAlignment = HorizontalAlignment.Left;
            return e;
        }

        private static Button Discret(string t, Action clic)
        {
            var b = Bouton(Texte(t, 15, FontWeights.SemiBold, Doux), Rien, 14, clic, t);
            b.Height = 40;
            b.Padding = new Thickness(8, 0, 8, 0);
            return b;
        }
    }
}
