using System;
using System.Runtime.InteropServices;
using System.Text;

namespace Taniere.Systeme
{
    /// <summary>Appels directs à Windows. Aucun n'écrit dans la mémoire d'un autre programme.</summary>
    internal static class Natif
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct EtatMemoire
        {
            public uint Taille, Charge;
            public ulong TotalPhysique, LibrePhysique, TotalPage, LibrePage, TotalVirtuel, LibreVirtuel, LibreEtendu;
        }

        public delegate bool SurFenetre(IntPtr h, IntPtr l);

        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GlobalMemoryStatusEx(ref EtatMemoire m);
        [DllImport("ntdll.dll")] public static extern int NtQuerySystemInformation(int classe, IntPtr tampon, int taille, out int requis);
        [DllImport("user32.dll")] public static extern bool EnumWindows(SurFenetre f, IntPtr l);
        [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, SurFenetre f, IntPtr l);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool LockWorkStation();
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint quoi);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int max);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
        [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("kernel32.dll")] public static extern bool SetProcessWorkingSetSize(IntPtr processus, IntPtr min, IntPtr max);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int processus);

        /// <summary>Laisse n'importe quel programme passer devant, jusqu'au prochain geste de la personne. Sans effet si Tanière n'est pas devant.</summary>
        public static void CederLaPlace() => AllowSetForegroundWindow(-1);

        [StructLayout(LayoutKind.Sequential, Size = 40)] private struct Geste { public int Sorte; }
        [DllImport("user32.dll")] private static extern uint SendInput(uint combien, Geste[] gestes, int taille);

        /// <summary>
        /// Met cette fenêtre devant. Windows le refuse à un programme resté derrière, sauf s'il vient de recevoir un geste :
        /// on lui en donne un vide, qui ne bouge rien. À réserver à un retour que la personne attend.
        /// </summary>
        public static void PasserDevant(IntPtr h)
        {
            SetForegroundWindow(h);
            if (GetForegroundWindow() == h) return;
            SendInput(1, new Geste[1], Marshal.SizeOf(typeof(Geste)));
            SetForegroundWindow(h);
        }

        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint touche);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int taille);
        [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int taille);

        /// <summary>Demande à Windows 11 des coins ronds, avec son ombre à lui. Ailleurs, rien ne se passe.</summary>
        public static void Arrondir(IntPtr h)
        {
            const int Coins = 33;
            var ronds = 2;
            DwmSetWindowAttribute(h, Coins, ref ronds, 4);
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string classe, string titre);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool SystemParametersInfo(uint action, uint p, out int valeur, uint options);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool SystemParametersInfo(uint action, uint p, IntPtr valeur, uint options);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern int QueryDosDevice(string lettre, StringBuilder s, int max);
        [DllImport("powrprof.dll", SetLastError = true)] public static extern byte SetSuspendState(byte hiberner, byte forcer, byte sansReveil);

        // ---- Batterie

        [StructLayout(LayoutKind.Sequential)] public struct EtatAlimentation { public byte Secteur, Drapeaux, Pourcent, Economie; public int Reste, Autonomie; }
        [DllImport("kernel32.dll")] public static extern bool GetSystemPowerStatus(out EtatAlimentation e);

        // ---- Corbeille

        [StructLayout(LayoutKind.Sequential)] public struct EtatCorbeille { public int Taille; public long Octets, Nombre; }
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHQueryRecycleBin(string racine, ref EtatCorbeille e);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHEmptyRecycleBin(IntPtr h, string racine, uint options);

        // ---- Manette

        [StructLayout(LayoutKind.Sequential)] public struct EtatManette { public uint Numero; public ushort Boutons; public byte GachetteG, GachetteD; public short GaucheX, GaucheY, DroiteX, DroiteY; }
        [DllImport("xinput1_4.dll")] public static extern int XInputGetState(int n, out EtatManette e);

        // ---- Gestionnaire de redémarrage : la façon officielle de demander à un programme de s'arrêter

        [StructLayout(LayoutKind.Sequential)] public struct ProcessusUnique { public int Id; public System.Runtime.InteropServices.ComTypes.FILETIME Naissance; }
        [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] public static extern int RmStartSession(out uint session, int options, StringBuilder cle);
        [DllImport("rstrtmgr.dll")] public static extern int RmEndSession(uint session);
        [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] public static extern int RmRegisterResources(uint session, uint nFichiers, string[] fichiers, uint nProgrammes, ProcessusUnique[] programmes, uint nServices, string[] services);
        [DllImport("rstrtmgr.dll")] public static extern int RmShutdown(uint session, uint options, IntPtr suivi);
        [DllImport("rstrtmgr.dll")] public static extern int RmCancelCurrentTask(uint session);

        // ---- Menu Démarrer et icônes

        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        [return: MarshalAs(UnmanagedType.Interface)]
        public static extern IFabriqueImage SHCreateItemFromParsingName(string nom, IntPtr contexte, [MarshalAs(UnmanagedType.LPStruct)] Guid iid);

        [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IFabriqueImage
        {
            [PreserveSig] int GetImage(Dimensions taille, int options, out IntPtr bitmap);
        }

        [StructLayout(LayoutKind.Sequential)] public struct Dimensions { public int L, H; }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false, EntryPoint = "SHCreateItemFromParsingName")]
        [return: MarshalAs(UnmanagedType.Interface)]
        public static extern IElement ElementDe(string nom, IntPtr contexte, [MarshalAs(UnmanagedType.LPStruct)] Guid iid);

        [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IElement
        {
            [PreserveSig] int BindToHandler(IntPtr contexte, [MarshalAs(UnmanagedType.LPStruct)] Guid sorte, [MarshalAs(UnmanagedType.LPStruct)] Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
            [PreserveSig] int GetParent(out IElement parent);
            [PreserveSig] int GetDisplayName(uint forme, [MarshalAs(UnmanagedType.LPWStr)] out string nom);
        }

        [ComImport, Guid("70629033-e363-4a28-a567-0db78006e6d7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IListeElements
        {
            [PreserveSig] int Next(uint combien, out IElement e, out uint lus);
        }

        // ---- Dossiers : choisir, copier, mettre à la corbeille, avec les fenêtres de Windows

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint options, IntPtr jeton, [MarshalAs(UnmanagedType.LPWStr)] out string chemin);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern bool SHObjectProperties(IntPtr fenetre, uint sorte, string nom, string onglet);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct OuvrirAvec { public string Fichier, Classe; public int Options; }
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHOpenWithDialog(IntPtr fenetre, ref OuvrirAvec o);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string nom, uint acces, uint partage, IntPtr securite, uint mode, uint options, IntPtr modele);
        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool DeviceIoControl(Microsoft.Win32.SafeHandles.SafeFileHandle h, uint code, IntPtr entree, int tailleEntree, IntPtr sortie, int tailleSortie, out int rendus, IntPtr attente);

        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] public class ChoixFichier { }

        // L'ordre des méthodes est celui de Windows : ne rien déplacer.
        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IChoixFichier
        {
            [PreserveSig] int Show(IntPtr parent);
            void SetFileTypes(uint n, IntPtr types);
            void SetFileTypeIndex(uint i);
            void GetFileTypeIndex(out uint i);
            void Advise(IntPtr e, out uint c);
            void Unadvise(uint c);
            void SetOptions(uint o);
            void GetOptions(out uint o);
            void SetDefaultFolder(IElement e);
            void SetFolder(IElement e);
            void GetFolder(out IElement e);
            void GetCurrentSelection(out IElement e);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
            void GetResult(out IElement e);
        }

        [ComImport, Guid("3ad05575-8857-4850-9277-11b85bdb8e09")] public class Operation { }

        // L'ordre des méthodes est celui de Windows : ne rien déplacer.
        [ComImport, Guid("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IOperation
        {
            void Advise(IntPtr s, out uint c);
            void Unadvise(uint c);
            void SetOperationFlags(uint o);
            void SetProgressMessage([MarshalAs(UnmanagedType.LPWStr)] string t);
            void SetProgressDialog(IntPtr d);
            void SetProperties(IntPtr p);
            void SetOwnerWindow(IntPtr h);
            void ApplyPropertiesToItem(IElement e);
            void ApplyPropertiesToItems([MarshalAs(UnmanagedType.IUnknown)] object e);
            void RenameItem(IElement e, [MarshalAs(UnmanagedType.LPWStr)] string nom, IntPtr s);
            void RenameItems([MarshalAs(UnmanagedType.IUnknown)] object e, [MarshalAs(UnmanagedType.LPWStr)] string nom);
            void MoveItem(IElement e, IElement vers, [MarshalAs(UnmanagedType.LPWStr)] string nom, IntPtr s);
            void MoveItems([MarshalAs(UnmanagedType.IUnknown)] object e, IElement vers);
            void CopyItem(IElement e, IElement vers, [MarshalAs(UnmanagedType.LPWStr)] string nom, IntPtr s);
            void CopyItems([MarshalAs(UnmanagedType.IUnknown)] object e, IElement vers);
            void DeleteItem(IElement e, IntPtr s);
            void DeleteItems([MarshalAs(UnmanagedType.IUnknown)] object e);
            void NewItem(IElement vers, uint attributs, [MarshalAs(UnmanagedType.LPWStr)] string nom, [MarshalAs(UnmanagedType.LPWStr)] string modele, IntPtr s);
            [PreserveSig] int PerformOperations();
            void GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool annule);
        }

        // ---- Dossiers du réseau : c'est Windows qui demande le mot de passe, Tanière ne le voit jamais

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct RessourceReseau { public int Portee, Genre, Affichage, Usage; public string Local, Distant, Commentaire, Fournisseur; }

        [DllImport("mpr.dll", CharSet = CharSet.Unicode)] public static extern int WNetUseConnection(IntPtr h, ref RessourceReseau r, string motDePasse, string utilisateur, int options, IntPtr nom, IntPtr taille, IntPtr resultat);

        // ---- Raccourcis du menu Démarrer

        [ComImport, Guid("00021401-0000-0000-C000-000000000046")] public class Raccourci { }

        // L'ordre des méthodes est celui de Windows : ne rien déplacer.
        [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IRaccourci
        {
            void GetPath([MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int max, IntPtr infos, uint options);
            void GetIDList(out IntPtr id);
            void SetIDList(IntPtr id);
            void GetDescription([MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int max);
            void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
            void GetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int max);
            void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
            void GetArguments([MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int max);
            void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
            void GetHotkey(out short t);
            void SetHotkey(short t);
            void GetShowCmd(out int c);
            void SetShowCmd(int c);
            void GetIconLocation([MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int max, out int i);
            void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
            void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r);
            void Resolve(IntPtr h, uint options);
            void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
        }
    }
}
