using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace Taniere.Core
{
    /// <summary>
    /// Reconnaît la fenêtre de ce qu'on vient d'ouvrir. Dès que la personne clique ailleurs, Windows ne laisse plus un programme
    /// passer devant de lui-même : sur un PC lent, il s'ouvrirait caché derrière Tanière.
    /// </summary>
    public sealed class Arrivee
    {
        private readonly Entree bouton;
        private readonly string document;
        private readonly Dictionary<IntPtr, string> avant = new Dictionary<IntPtr, string>();
        private readonly HashSet<IntPtr> montrees = new HashSet<IntPtr>(), voulues = new HashSet<IntPtr>();
        private readonly HashSet<string> attendus = new HashSet<string>(), relais = new HashSet<string>();
        private readonly int taniere;
        private readonly long depart;

        /// <summary>
        /// « e » : le bouton choisi, ou null. « fichier » : le nom du document ouvert, ou null. Ni l'un ni l'autre : une page de Windows ou un site.
        /// « fenetres » : celles d'avant l'ouverture. « quand » : son moment, compté comme la naissance d'un programme.
        /// </summary>
        public Arrivee(Entree e, string fichier, IEnumerable<FenetreVue> fenetres, int moi, long quand)
        {
            bouton = e;
            taniere = moi;
            depart = quand;
            foreach (var f in fenetres) avant[f.Poignee] = f.Titre;
            var court = Path.GetFileNameWithoutExtension(fichier ?? "");
            document = court.Length >= 4 ? court : fichier ?? ""; // « a » se trouverait dans tous les titres
            // Le jeu peut être lancé par sa boutique, ou par le lanceur que ce bouton ouvre.
            if (e != null) relais.UnionWith(Memoire.ProgrammesDe(e).Concat(new[] { Memoire.LanceurDe(e) ?? "" }).Where(Memoire.EstUnLanceur));
            else attendus.UnionWith(new[] { "explorer", "systemsettings" });
            attendus.UnionWith(relais);
            if (e == null || e.EstWeb) attendus.UnionWith(Memoire.Navigateurs);
            // Les applis du Store ne sont pas lancées par celui qui les demande, mais par Windows.
            if (e == null || e.EstDuStore) relais.UnionWith(new[] { "svchost", "sihost" });
        }

        public string Cible => bouton?.Cible;
        /// <summary>Quelque chose est arrivé : la personne n'attend plus devant un écran où rien ne bouge.</summary>
        public bool Vue { get; set; }

        /// <summary>Les fenêtres de ce qu'on a ouvert, sans celles d'un autre programme qui se lancerait au même moment.</summary>
        public List<FenetreVue> Siennes(IEnumerable<FenetreVue> fenetres, Func<IEnumerable<ProcessusVu>> processus)
        {
            var toutes = fenetres.ToList();
            var parId = new Dictionary<int, ProcessusVu>();
            if (toutes.Any(f => !avant.ContainsKey(f.Poignee))) foreach (var p in processus()) parId[p.Id] = p;
            var r = toutes.Where(f => MontreLeDocument(f) || !avant.ContainsKey(f.Poignee) && parId.TryGetValue(f.Processus, out var p) && EstSienne(f, p, parId)).ToList();
            if (r.Count > 0) Vue = true;
            // Le lanceur d'un jeu n'est pas encore le jeu.
            bool SeulementSonLanceur(FenetreVue f) => bouton != null && !Memoire.EstLanceur(bouton) && parId.TryGetValue(f.Processus, out var p) && Memoire.EstUnLanceur(Memoire.Famille(p.Nom));
            voulues.UnionWith(r.Where(f => !SeulementSonLanceur(f)).Select(f => f.Poignee));
            return r;
        }

        /// <summary>Ce qu'on a demandé est passé sous les yeux, et s'y trouve encore : une image de démarrage qui se referme ne compte pas.</summary>
        public bool EstLa(Func<IntPtr, bool> ouverte) => voulues.Any(h => montrees.Contains(h) && ouverte(h));

        /// <summary>Word ou un navigateur déjà ouvert montre le document dans une fenêtre qui était là : son titre change.</summary>
        private bool MontreLeDocument(FenetreVue f)
        {
            bool ParleDeLui(string titre) => titre.IndexOf(document, StringComparison.OrdinalIgnoreCase) >= 0;
            return document.Length > 0 && ParleDeLui(f.Titre) && !(avant.TryGetValue(f.Poignee, out var titre) && ParleDeLui(titre));
        }

        private bool EstSienne(FenetreVue f, ProcessusVu p, Dictionary<int, ProcessusVu> parId)
        {
            if (attendus.Contains(Memoire.Famille(p.Nom))) return true;
            if (bouton != null && Memoire.Trouver(bouton, Memoire.Regrouper(new[] { p }, new[] { f })) != null) return true;
            // Sinon, un programme né depuis, lancé par Tanière ou par un de ses relais.
            for (var i = 0; i < 8 && p.Naissance >= depart; i++)
            {
                // Un numéro peut resservir : un parent plus jeune que son enfant n'est pas le sien.
                if (!parId.TryGetValue(p.Parent, out var parent) || parent.Naissance > p.Naissance) return false;
                if (parent.Id == taniere || relais.Contains(Memoire.Famille(parent.Nom))) return true;
                p = parent;
            }
            return false;
        }

        /// <summary>Vrai une seule fois par fenêtre : si la personne revient dans Tanière, on ne la lui remet pas devant.</summary>
        public bool PremiereFois(IntPtr fenetre) => montrees.Add(fenetre);
    }
}
