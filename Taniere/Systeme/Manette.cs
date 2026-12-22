using System;
using System.Windows.Threading;

namespace Taniere.Systeme
{
    /// <summary>Une manette Xbox ou compatible, pour se déplacer dans Tanière. Elle n'est lue que lorsque Tanière est devant.</summary>
    internal sealed class Manette
    {
        [Flags]
        public enum Touche { Haut = 1, Bas = 2, Gauche = 4, Droite = 8, PageG = 0x100, PageD = 0x200, A = 0x1000, B = 0x2000, X = 0x4000, Y = 0x8000 }

        private const Touche Directions = Touche.Haut | Touche.Bas | Touche.Gauche | Touche.Droite;
        private const int Inclinaison = 18000;
        private readonly DispatcherTimer lecture = new DispatcherTimer(DispatcherPriority.Input) { Interval = TimeSpan.FromMilliseconds(40) };
        private readonly Action<Touche> appui;
        private int numero = -1;
        private Touche avant;
        private DateTime repetition;
        private bool absente;

        public Manette(Action<Touche> appui)
        {
            this.appui = appui;
            lecture.Tick += (_, __) => Lire();
        }

        public bool Branchee => lecture.IsEnabled;

        /// <summary>Cherche une manette. À appeler de temps en temps : interroger une prise vide est lent.</summary>
        public void Chercher()
        {
            if (lecture.IsEnabled || absente) return;
            try
            {
                for (numero = 0; numero < 4; numero++)
                    if (Natif.XInputGetState(numero, out var e) == 0)
                    {
                        // Les touches déjà enfoncées viennent du jeu qu'on quitte : on attend qu'elles soient relâchées.
                        avant = Touches(e);
                        repetition = DateTime.MaxValue;
                        lecture.Start();
                        return;
                    }
            }
            catch (DllNotFoundException) { absente = true; }
        }

        public void Reposer() => lecture.Stop();

        private void Lire()
        {
            if (Natif.XInputGetState(numero, out var e) != 0) { lecture.Stop(); return; }
            var t = Touches(e);
            var nouvelles = t & ~avant;
            if ((t & Directions) != (avant & Directions)) repetition = DateTime.Now.AddMilliseconds(420);
            else if ((t & Directions) != 0 && DateTime.Now >= repetition)
            {
                nouvelles |= t & Directions;
                repetition = DateTime.Now.AddMilliseconds(130);
            }
            avant = t;
            if (nouvelles != 0) appui(nouvelles);
        }

        private static Touche Touches(Natif.EtatManette e)
        {
            var t = (Touche)e.Boutons & (Directions | Touche.PageG | Touche.PageD | Touche.A | Touche.B | Touche.X | Touche.Y);
            // Une seule direction à la fois, la plus franche.
            if (Math.Max(Math.Abs((int)e.GaucheX), Math.Abs((int)e.GaucheY)) < Inclinaison) return t;
            if (Math.Abs((int)e.GaucheX) > Math.Abs((int)e.GaucheY)) return t | (e.GaucheX > 0 ? Touche.Droite : Touche.Gauche);
            return t | (e.GaucheY > 0 ? Touche.Haut : Touche.Bas);
        }
    }
}
