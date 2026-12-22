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
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint quoi);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int max);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
        [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint touche);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int taille);
        [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(uint droits, bool heriter, int pid);
        [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern bool QueryFullProcessImageName(IntPtr h, uint f, StringBuilder s, ref int taille);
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
    }
}
