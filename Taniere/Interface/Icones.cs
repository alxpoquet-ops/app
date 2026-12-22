using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;

namespace Taniere.Interface
{
    /// <summary>Icônes au trait, dessinées dans un carré de 24.</summary>
    internal static class Icones
    {
        private static readonly Dictionary<string, string> Traces = new Dictionary<string, string>
        {
            { "manette", "M7 7h10c3 0 5 4 5 8 0 3.5-3 4-4.500 1.500L16.500 15h-9L6.500 16.500C5 19 2 18.500 2 15c0-4 2-8 5-8zM7 9.500v3M5.500 11h3M16 10h.01M18 12h.01" },
            { "globe", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0zM3 12h18M12 3c3 3 3.500 6 3.500 9s-.5 6-3.500 9c-3-3-3.500-6-3.500-9s.5-6 3.500-9z" },
            { "bulle", "M4 5h16v11H11l-4.500 4V16H4zM8 9h8M8 12.500h5" },
            { "casque", "M4 14v-2a8 8 0 0 1 16 0v2M4.5 13.5h1a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1 -1.5 1.5h-1a1.5 1.5 0 0 1 -1.5 -1.5v-3a1.5 1.5 0 0 1 1.5 -1.5zM18.5 13.5h1a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1 -1.5 1.5h-1a1.5 1.5 0 0 1 -1.5 -1.5v-3a1.5 1.5 0 0 1 1.5 -1.5z" },
            { "lettre", "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM3.500 7l8.500 6 8.500-6" },
            { "dossier", "M3 6h6l2 2.500h10V19H3z" },
            { "note", "M9 18V6l10-2v12M4 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0zM14 16a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z" },
            { "plus", "M12 5v14M5 12h14" },
            { "croix", "M6 6l12 12M18 6L6 18" },
            { "retour", "M19 12H5M11 6l-6 6 6 6" },
            { "arret", "M12 3v9M6.500 7a8 8 0 1 0 11 0" },
            { "jouer", "M8 5l11 7-11 7z" },
            { "cube", "M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9" },
            { "oeuf", "M12 3c4 0 7 6 7 10.500S16 21 12 21s-7-3-7-7.500S8 3 12 3zM5.500 11.500l3.200 2 3.300-2 3.300 2 3.200-2" },
            { "planete", "M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0zM6.500 9.500C3.500 11 1.800 13 2.300 14.200c.8 1.900 6.200 1.300 11.700-1s8.700-5.300 7.900-7.200c-.5-1.100-2.900-1.200-5.800-.5" },
            { "bouclier", "M12 3l7.500 2.500V12c0 4.500-3.500 7.500-7.500 9-4-1.500-7.500-4.500-7.500-9V5.500zM9 9l6 6M15 9l-6 6" },
            { "grille", "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" },
            { "son", "M4 10v4h4l5 4V6L8 10zM17 9a4 4 0 0 1 0 6" },
            { "lumiere", "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0zM12 3v2M12 19v2M3 12h2M19 12h2" },
            { "texte", "M4 7V5h12v2M10 5v14M15 13v-1h6v1M18 12v7" },
            { "loupe", "M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0zM16.500 16.500l4 4" },
            { "wifi", "M3 9.500c5-5 13-5 18 0M6 13c3.500-3.500 8.500-3.500 12 0M9 16.300c1.700-1.700 4.300-1.700 6 0M12 19.500h.01" },
            { "sanswifi", "M3 9.500c2-2 4.500-3.200 7-3.600M14.500 6c2.400.5 4.600 1.700 6.500 3.500M6 13c1.300-1.300 2.900-2.100 4.500-2.500M9 16.300c1.700-1.700 4.300-1.700 6 0M12 19.500h.01M4 3l16 18" },
            { "points", "M5 12h.01M12 12h.01M19 12h.01" },
            { "corbeille", "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" },
            { "photo", "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM3.500 17l5-5 4 4 3-3 5 5M15.500 9h.01" },
            { "video", "M4.500 6h10.500a1.500 1.500 0 0 1 1.500 1.500v9a1.500 1.500 0 0 1 -1.500 1.500h-10.500a1.500 1.500 0 0 1 -1.500 -1.500v-9a1.500 1.500 0 0 1 1.500 -1.500zM16.500 11l4.500-3v8l-4.500-3" },
            { "papier", "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" },
            { "telecharger", "M12 4v11M7 10.500l5 5 5-5M4 20h16" },
            { "ecran", "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10a1 1 0 0 1 1 -1zM12 17v3.500M8.500 20.500h7" },
            { "cle", "M8 10h8v9a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2zM9.500 10V4h5v6M11.400 7h.01M12.700 7h.01" },
            { "disque", "M4 6h16v12H4zM4 13.500h16M16.500 15.800h.01M7 15.800h4" },
            { "grenier", "M3 11.500L12 4l9 7.500M5.500 9.800V20h13V9.800M5.500 15h13M12 12.300h.01M12 17.500h.01" },
            { "crayon", "M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500" },
            { "coche", "M5 12.500l4.500 4.500L19 7.500" },
            { "copier", "M9 9h11v11H9zM15 5.500V4H4v11h1.500" },
            { "versgauche", "M15 5l-7 7 7 7" },
            { "versdroite", "M9 5l7 7-7 7" },
            { "moins", "M5 12h14" },
            { "eclair", "M13 3L6 13h5l-1 8 7-10h-5z" },
            { "plume", "M20 4c-7 0-13 4-13 11v5M7 15c5 0 11-3 13-11M7 15l6-6" },
            { "pause", "M8.500 5v14M15.500 5v14" },
            { "archive", "M4 4h16v5H4zM5.500 9v11h13V9M10 13h4" },
            { "reglages", "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM6 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z" },
        };

        public static FrameworkElement Creer(string nom, double taille, Brush couleur, double trait = 2)
        {
            if (!Traces.TryGetValue(nom ?? "", out var d)) d = Traces["grille"];
            var toile = new Canvas { Width = 24, Height = 24 };
            toile.Children.Add(new Path
            {
                Data = Geometry.Parse(d), Stroke = couleur, StrokeThickness = trait,
                StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round, StrokeLineJoin = PenLineJoin.Round
            });
            return new Viewbox { Width = taille, Height = taille, Child = toile, IsHitTestVisible = false };
        }
    }
}
