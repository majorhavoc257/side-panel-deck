// Compiled by apple-queue.ps1 with the C# 5 compiler that comes with Windows, so no newer syntax here.
// It only looks. The window is never shown, moved, scrolled or brought to the front, so a game keeps its keyboard.
// The one exception is "open", which a person asks for by tapping the deck: it presses Apple Music's own queue button.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

namespace Deck {
  public static class AppleQueue {
    delegate bool EachWindow(IntPtr window, IntPtr extra);
    [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr extra);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);

    const int Most = 30;
    static readonly string[] Headings = { "playing next", "up next", "autoplay", "continue playing", "now playing", "manually added", "history", "clear" };
    static readonly Condition IsText = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text);
    static readonly Condition IsList = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.List);
    static volatile bool closed, open;
    static readonly AutoResetEvent wake = new AutoResetEvent(false);

    static string Text(string s) {
      StringBuilder b = new StringBuilder("\"");
      foreach (char c in s ?? "") { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 32 || c == 0x2028 || c == 0x2029) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); }
      return b.Append('"').ToString();
    }
    static string Array(List<string> parts) { return "[" + String.Join(",", parts.ToArray()) + "]"; }

    static IntPtr Find() {
      HashSet<int> pids = new HashSet<int>(); IntPtr found = IntPtr.Zero;
      foreach (Process p in Process.GetProcessesByName("AppleMusic")) { pids.Add(p.Id); p.Dispose(); }
      if (pids.Count == 0) return found;
      EnumWindows(delegate (IntPtr w, IntPtr x) {
        int pid; GetWindowThreadProcessId(w, out pid);
        if (!pids.Contains(pid) || !IsWindowVisible(w) || GetWindowTextLength(w) == 0) return true;
        found = w; return false;
      }, IntPtr.Zero);
      return found;
    }
    static AutomationElement ById(AutomationElement root, string id) { return root.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.AutomationIdProperty, id)); }

    static void Rows(AutomationElement list, List<string> rows, List<string> heads) {
      foreach (AutomationElement item in list.FindAll(TreeScope.Children, Condition.TrueCondition)) {
        if (rows.Count >= Most) return;
        List<string> parts = new List<string>();
        foreach (AutomationElement t in item.FindAll(TreeScope.Descendants, IsText)) { string s = (t.Current.Name ?? "").Trim(); if (s != "") parts.Add(s); }
        if (parts.Count == 0) continue;
        bool heading = System.Array.IndexOf(Headings, parts[0].ToLowerInvariant()) >= 0;
        for (int i = 1; heading && i < parts.Count; i++) if (parts[i].IndexOf(':') > 0 && Char.IsDigit(parts[i][0])) heading = false; // a song that happens to be called "History" has a length
        List<string> said = new List<string>(); foreach (string p in parts) said.Add(Text(p));
        (heading ? heads : rows).Add(Array(said));
      }
    }

    static AutomationElement window; static IntPtr handle; static AutomationElement list, manual;
    static string Look() {
      IntPtr now = Find();
      if (now == IntPtr.Zero) { window = list = manual = null; handle = now; return "{\"state\":\"closed\"}"; }
      if (now != handle || window == null) { handle = now; window = AutomationElement.FromHandle(now); list = manual = null; }
      if (open) { open = false; Press(); }
      if (list != null && Hidden(list, now)) list = null;
      if (list == null) {
        list = ById(window, "PlayQueueListView"); manual = ById(window, "PlayQueueListViewManual");
        if (list != null && Hidden(list, now)) list = null;
      }
      List<string> rows = new List<string>(), heads = new List<string>(), lists = new List<string>();
      if (list == null) {
        // The names of the lists that are there help to find out what an Apple Music update changed.
        foreach (AutomationElement l in window.FindAll(TreeScope.Descendants, IsList)) if (lists.Count < 12) lists.Add(Text(l.Current.AutomationId));
        return "{\"state\":\"shut\",\"button\":" + (ById(window, "PlayQueueToggleButton") != null ? "true" : "false") + ",\"small\":" + (IsIconic(now) ? "true" : "false") + ",\"lists\":" + Array(lists) + "}";
      }
      try { if (manual != null) Rows(manual, rows, heads); } catch (ElementNotAvailableException) { manual = null; }
      Rows(list, rows, heads);
      return "{\"state\":\"open\",\"rows\":" + Array(rows) + ",\"heads\":" + Array(heads) + "}";
    }
    // A closed queue can stay behind as a list nobody sees. In a minimized window that says nothing.
    static bool Hidden(AutomationElement e, IntPtr w) { try { return e.Current.IsOffscreen && !IsIconic(w); } catch (ElementNotAvailableException) { return true; } }
    static void Press() {
      AutomationElement button = ById(window, "PlayQueueToggleButton"); object found;
      if (button == null || !button.TryGetCurrentPattern(TogglePattern.Pattern, out found)) return;
      TogglePattern toggle = (TogglePattern)found; IntPtr before = GetForegroundWindow();
      if (toggle.Current.ToggleState == ToggleState.On) return;
      toggle.Toggle(); Thread.Sleep(600);
      if (GetForegroundWindow() != before) SetForegroundWindow(before);
    }

    static void Listen() {
      string line;
      while ((line = Console.In.ReadLine()) != null) { if (line == "open") { open = true; wake.Set(); } }
      closed = true; wake.Set();
    }
    static void Loop(int parent) {
      Process owner = parent > 0 ? Process.GetProcessById(parent) : null; string last = "", trouble = "";
      while (!closed && (owner == null || !owner.HasExited)) {
        string next = null;
        try { next = Look(); } catch (Exception e) {
          window = list = manual = null;
          if (e.Message != trouble) { trouble = e.Message; Console.Error.WriteLine(e.GetType().Name + ": " + e.Message); }
        }
        if (next != null && next != last) { last = next; Console.Out.WriteLine(next); Console.Out.Flush(); }
        wake.WaitOne(list != null ? 1500 : 4000); // searching the whole window costs more than reading one list
      }
    }
    public static void Run(int parent) {
      Thread listen = new Thread(Listen); listen.IsBackground = true; listen.Start();
      Thread loop = new Thread(delegate () { try { Loop(parent); } catch (Exception e) { Console.Error.WriteLine("stopped: " + e.Message); } });
      loop.SetApartmentState(ApartmentState.MTA); loop.Start(); loop.Join();
    }
  }
}
