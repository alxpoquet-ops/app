using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Programme d’essai")]

/// <summary>
/// Compilé une fois par preparer.ps1 puis copié sous plusieurs noms : son nom décide de son comportement.
/// fond : se cache quand on le ferme, comme Discord. refuse : ne se ferme jamais seul. muet : aucune fenêtre. VieuxJeu : met cinq secondes à montrer la sienne. jeu : une fenêtre ordinaire.
/// Ankama Launcher : se montre, puis ouvre Dofus douze secondes après, comme un lanceur qui met d'abord le jeu à jour.
/// </summary>
static class ProgrammeEssai
{
    [STAThread]
    static void Main(string[] options)
    {
        var nom = Path.GetFileNameWithoutExtension(Application.ExecutablePath);
        var trace = Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), nom + ".txt");
        File.AppendAllText(trace, "lancé " + string.Join(" ", options) + Environment.NewLine);
        if (nom.StartsWith("muet")) { Thread.Sleep(600000); return; }
        if (nom == "VieuxJeu") Thread.Sleep(5000);
        var f = new Form { Text = nom, Width = 640, Height = 400 };
        f.FormClosing += (s, e) =>
        {
            if (nom.StartsWith("refuse")) e.Cancel = true;
            else if (nom.StartsWith("fond") && e.CloseReason != CloseReason.WindowsShutDown) { e.Cancel = true; f.Hide(); }
            else File.AppendAllText(trace, "rangé" + Environment.NewLine);
        };
        if (Array.IndexOf(options, "--discret") >= 0) f.Shown += (s, e) => f.Hide();
        if (nom == "Ankama Launcher")
        {
            var attente = new System.Windows.Forms.Timer { Interval = 12000 };
            attente.Tick += (s, e) => { attente.Stop(); Process.Start(new ProcessStartInfo(Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), "Dofus.exe")) { UseShellExecute = false }); };
            attente.Start();
        }
        Application.Run(f);
    }
}
