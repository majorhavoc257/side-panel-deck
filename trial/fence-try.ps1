
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class M { [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
 [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
 [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, IntPtr e);
 public static string At() { P p; GetCursorPos(out p); return p.X + "," + p.Y; }
 public static void Go(int dx, int dy, long extra) { mouse_event(1, dx, dy, 0, new IntPtr(extra)); System.Threading.Thread.Sleep(60); } }
"@
[M]::SetCursorPos(300,300) | Out-Null; [M]::Go(40,0,0); "FENCE start $([M]::At())"
1..15 | % { [M]::Go(40,10,0) }; "FENCE pushed right $([M]::At())"
1..5 | % { [M]::Go(10,0,0xFF515780) }; "FENCE by finger $([M]::At())"
[M]::Go(5,0,0); "FENCE mouse again $([M]::At())"
1..3 | % { [M]::Go(-30,0,0) }; "FENCE away $([M]::At())"
