// Compiled by pc.ps1 with the C# 5 compiler that comes with Windows, so no newer syntax here.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Deck {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator { }
  [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClient { }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flow, int state, out IMMDeviceCollection list);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection { [PreserveSig] int GetCount(out int n); [PreserveSig] int Item(int i, out IMMDevice device); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr args, [MarshalAs(UnmanagedType.IUnknown)] out object made);
    [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetState(out int state);
  }
  [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid Id; public int Pid; }
  [StructLayout(LayoutKind.Explicit, Size = 24)] struct PropVariant { [FieldOffset(0)] public short Type; [FieldOffset(8)] public IntPtr Pointer; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetAt(int i, out PropertyKey key);
    [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
  }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 { [PreserveSig] int NotUsed1(); [PreserveSig] int NotUsed2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator list); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object session); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int N1(); [PreserveSig] int N2(); [PreserveSig] int N3(); [PreserveSig] int N4(); [PreserveSig] int N5(); [PreserveSig] int N6(); [PreserveSig] int N7(); [PreserveSig] int N8(); [PreserveSig] int N9(); [PreserveSig] int N10();
    [PreserveSig] int GetProcessId(out int pid);
    [PreserveSig] int IsSystemSoundsSession();
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level, IntPtr ctx);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }
  [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float peak); }
  [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPolicyConfig {
    [PreserveSig] int P1(); [PreserveSig] int P2(); [PreserveSig] int P3(); [PreserveSig] int P4(); [PreserveSig] int P5(); [PreserveSig] int P6(); [PreserveSig] int P7(); [PreserveSig] int P8(); [PreserveSig] int P9(); [PreserveSig] int P10();
    [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  }

  class Session { public string Id, Path, Name; public bool Playing; public ISimpleAudioVolume Volume; public IAudioMeterInformation Meter; public int Level; public bool Muted; }

  public static class Pc {
    [StructLayout(LayoutKind.Sequential)] struct MemoryStatus { public int Size; public int Load; public ulong Total, Free, a, b, c, d, e; }
    [StructLayout(LayoutKind.Explicit, Size = 16)] struct CounterValue { [FieldOffset(0)] public int Status; [FieldOffset(8)] public double Value; }
    [StructLayout(LayoutKind.Sequential)] struct CounterItem { public IntPtr Name; public CounterValue Value; }
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MemoryStatus m);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder name, ref int size);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int pid);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhOpenQuery(string source, IntPtr user, out IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);
    [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhGetFormattedCounterArray(IntPtr counter, int format, ref int size, out int count, IntPtr items);

    static readonly object gate = new object();
    static readonly Queue<string> commands = new Queue<string>();
    static readonly AutoResetEvent wake = new AutoResetEvent(false);
    static readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    static readonly Dictionary<string, string> said = new Dictionary<string, string>();
    static bool mixer, stats, closed;

    static string Text(string s) {
      if (s == null) return "null";
      StringBuilder b = new StringBuilder("\"");
      foreach (char c in s) { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 32 || c == 0x2028 || c == 0x2029) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); }
      return b.Append('"').ToString();
    }
    static string Num(double v) { return Math.Round(v, 3).ToString(CultureInfo.InvariantCulture); }
    static void Say(string kind, string json, bool always) {
      string old;
      if (!always && said.TryGetValue(kind, out old) && old == json) return;
      said[kind] = json;
      Console.Out.WriteLine("{\"" + kind + "\":" + json + "}"); Console.Out.Flush();
    }
    static void Trouble(string where, Exception e) {
      string line = where + ": " + e.Message, old;
      if (said.TryGetValue("!" + where, out old) && old == line) return; // once is enough
      said["!" + where] = line; Console.Error.WriteLine(line);
    }

    static string PathOf(int pid) {
      IntPtr h = OpenProcess(0x1000, false, pid);
      if (h == IntPtr.Zero) return null;
      try { StringBuilder b = new StringBuilder(1024); int n = b.Capacity; return QueryFullProcessImageName(h, 0, b, ref n) ? b.ToString() : null; } finally { CloseHandle(h); }
    }
    static string NameOf(string path) {
      string name;
      if (names.TryGetValue(path, out name)) return name;
      try { name = FileVersionInfo.GetVersionInfo(path).FileDescription; } catch { }
      if (String.IsNullOrWhiteSpace(name)) name = System.IO.Path.GetFileNameWithoutExtension(path);
      return names[path] = name.Trim();
    }

    /* ---- Sound ---- */

    static IMMDevice DefaultDevice(IMMDeviceEnumerator all) { IMMDevice d; return all.GetDefaultAudioEndpoint(0, 1, out d) == 0 ? d : null; }

    // Programs on every connected output, the default one first, because a headset can have a second output just for chat.
    static List<Session> Sessions(IMMDeviceEnumerator all) {
      List<Session> found = new List<Session>();
      string first = null; IMMDevice device = DefaultDevice(all);
      if (device != null) { device.GetId(out first); AddSessions(device, found); }
      IMMDeviceCollection list; int n;
      if (all.EnumAudioEndpoints(0, 1, out list) != 0) return found;
      list.GetCount(out n);
      for (int i = 0; i < n; i++) {
        string id;
        if (list.Item(i, out device) != 0 || device.GetId(out id) != 0 || id == first) continue;
        try { AddSessions(device, found); } catch (Exception e) { Trouble("output", e); }
      }
      return found;
    }
    static void AddSessions(IMMDevice device, List<Session> found) {
      Guid iid = typeof(IAudioSessionManager2).GUID; object made; IAudioSessionEnumerator list; int n;
      Marshal.ThrowExceptionForHR(device.Activate(ref iid, 23, IntPtr.Zero, out made));
      Marshal.ThrowExceptionForHR(((IAudioSessionManager2)made).GetSessionEnumerator(out list));
      list.GetCount(out n);
      for (int i = 0; i < n; i++) {
        object raw;
        if (list.GetSession(i, out raw) != 0) continue;
        IAudioSessionControl2 c = raw as IAudioSessionControl2;
        if (c == null) continue;
        int state, pid; c.GetState(out state);
        if (state == 2) continue; // expired
        Session s = new Session();
        if (c.IsSystemSoundsSession() == 0) { s.Id = "system"; s.Name = "System sounds"; }
        else {
          c.GetProcessId(out pid);
          s.Path = pid > 0 ? PathOf(pid) : null;
          if (s.Path == null) continue;
          s.Id = System.IO.Path.GetFileName(s.Path).ToLowerInvariant(); s.Name = NameOf(s.Path);
        }
        s.Playing = state == 1; s.Volume = raw as ISimpleAudioVolume; s.Meter = raw as IAudioMeterInformation;
        if (s.Volume == null) continue;
        float level; bool muted; s.Volume.GetMasterVolume(out level); s.Volume.GetMute(out muted);
        s.Level = (int)Math.Round(level * 100); s.Muted = muted;
        found.Add(s);
      }
    }

    // One row per program, even when it plays through several sessions.
    static void TellApps(List<Session> list) {
      SortedDictionary<string, List<Session>> rows = new SortedDictionary<string, List<Session>>();
      foreach (Session s in list) { if (!rows.ContainsKey(s.Id)) rows[s.Id] = new List<Session>(); rows[s.Id].Add(s); }
      List<string> parts = new List<string>();
      foreach (List<Session> row in rows.Values) {
        Session lead = row[0]; bool playing = false, muted = true;
        foreach (Session s in row) { if (s.Playing && !playing) { lead = s; playing = true; } muted &= s.Muted; }
        parts.Add("{\"id\":" + Text(lead.Id) + ",\"name\":" + Text(lead.Name) + ",\"path\":" + Text(lead.Path) + ",\"level\":" + lead.Level + ",\"muted\":" + (muted ? "true" : "false") + ",\"playing\":" + (playing ? "true" : "false") + "}");
      }
      Say("apps", "[" + String.Join(",", parts.ToArray()) + "]", false);
    }
    static void TellPeaks(List<Session> list) {
      Dictionary<string, float> top = new Dictionary<string, float>();
      foreach (Session s in list) { float p = 0, old; if (s.Meter != null) s.Meter.GetPeakValue(out p); top.TryGetValue(s.Id, out old); top[s.Id] = Math.Max(old, p); }
      List<string> parts = new List<string>();
      foreach (KeyValuePair<string, float> t in top) parts.Add(Text(t.Key) + ":" + Num(Math.Round(t.Value, 2)));
      Say("peaks", "{" + String.Join(",", parts.ToArray()) + "}", false);
    }
    static void TellOutputs(IMMDeviceEnumerator all) {
      IMMDeviceCollection list; int n; string current = null;
      IMMDevice now = DefaultDevice(all);
      if (now != null) now.GetId(out current);
      if (all.EnumAudioEndpoints(0, 1, out list) != 0) return;
      list.GetCount(out n);
      List<string> parts = new List<string>();
      for (int i = 0; i < n; i++) {
        IMMDevice d; IPropertyStore store; string id, name = null;
        if (list.Item(i, out d) != 0 || d.GetId(out id) != 0) continue;
        if (d.OpenPropertyStore(0, out store) == 0) {
          PropertyKey key = new PropertyKey(); key.Id = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"); key.Pid = 14;
          PropVariant v; if (store.GetValue(ref key, out v) == 0 && v.Type == 31) name = Marshal.PtrToStringUni(v.Pointer);
        }
        parts.Add("{\"id\":" + Text(id) + ",\"name\":" + Text(name ?? "Sound output") + ",\"on\":" + (id == current ? "true" : "false") + "}");
      }
      Say("outputs", "[" + String.Join(",", parts.ToArray()) + "]", false);
    }

    /* ---- Load ---- */

    static long idle0, total0, netIn0, netOut0; static DateTime netAt; static IntPtr query, gpuCounter; static bool gpuTried;
    static void TellStats() {
      long idle, kernel, user; GetSystemTimes(out idle, out kernel, out user);
      long total = kernel + user; double cpu = total0 == 0 || total == total0 ? 0 : 100.0 * (1 - (double)(idle - idle0) / (total - total0));
      idle0 = idle; total0 = total;
      MemoryStatus m = new MemoryStatus(); m.Size = Marshal.SizeOf(typeof(MemoryStatus)); GlobalMemoryStatusEx(ref m);
      long down = 0, up = 0;
      try {
        foreach (NetworkInterface i in NetworkInterface.GetAllNetworkInterfaces()) {
          if (i.OperationalStatus != OperationalStatus.Up || i.NetworkInterfaceType == NetworkInterfaceType.Loopback || i.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
          if (i.GetIPProperties().GatewayAddresses.Count == 0) continue; // virtual switches would count the same traffic twice
          IPv4InterfaceStatistics s = i.GetIPv4Statistics(); down += s.BytesReceived; up += s.BytesSent;
        }
      } catch (Exception e) { Trouble("network", e); }
      double secs = netAt == DateTime.MinValue ? 0 : (DateTime.UtcNow - netAt).TotalSeconds;
      double dr = secs > 0 ? Math.Max(0, (down - netIn0) / secs) : 0, ur = secs > 0 ? Math.Max(0, (up - netOut0) / secs) : 0;
      netIn0 = down; netOut0 = up; netAt = DateTime.UtcNow;
      double gpu = Gpu();
      Say("stats", "{\"cpu\":" + Num(Math.Max(0, cpu)) + ",\"ram\":" + Num(100.0 * (m.Total - m.Free) / Math.Max(1, m.Total)) + ",\"ramUsed\":" + (m.Total - m.Free) + ",\"ramTotal\":" + m.Total
        + ",\"down\":" + Num(dr) + ",\"up\":" + Num(ur) + ",\"gpu\":" + (gpu < 0 ? "null" : Num(gpu)) + "}", true);
    }
    // The busiest 3D engine of any graphics card, which is what Task Manager shows. Below zero when unknown.
    static double Gpu() {
      if (!gpuTried) {
        gpuTried = true;
        if (PdhOpenQuery(null, IntPtr.Zero, out query) != 0 || PdhAddEnglishCounter(query, "\\GPU Engine(*engtype_3D)\\Utilization Percentage", IntPtr.Zero, out gpuCounter) != 0) gpuCounter = IntPtr.Zero;
        if (gpuCounter != IntPtr.Zero) PdhCollectQueryData(query);
        return -1;
      }
      if (gpuCounter == IntPtr.Zero || PdhCollectQueryData(query) != 0) return -1;
      int size = 0, count; IntPtr items = IntPtr.Zero;
      PdhGetFormattedCounterArray(gpuCounter, 0x200, ref size, out count, IntPtr.Zero);
      if (size <= 0) return -1;
      try {
        items = Marshal.AllocHGlobal(size);
        if (PdhGetFormattedCounterArray(gpuCounter, 0x200, ref size, out count, items) != 0) return -1;
        Dictionary<string, double> engines = new Dictionary<string, double>(); int step = Marshal.SizeOf(typeof(CounterItem));
        for (int i = 0; i < count; i++) {
          CounterItem c = (CounterItem)Marshal.PtrToStructure(new IntPtr(items.ToInt64() + (long)i * step), typeof(CounterItem));
          if (c.Value.Status > 1) continue;
          string name = Marshal.PtrToStringUni(c.Name); int at = name.IndexOf("luid"); // pid_12_luid_0x0_0x1_phys_0_eng_0_engtype_3D
          name = at < 0 ? name : name.Substring(at); double old; engines.TryGetValue(name, out old); engines[name] = old + c.Value.Value;
        }
        double top = 0; foreach (double v in engines.Values) top = Math.Max(top, v);
        return Math.Min(100, top);
      } finally { if (items != IntPtr.Zero) Marshal.FreeHGlobal(items); }
    }

    static int frontPid = -1;
    static void TellFront() {
      int pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
      if (pid == frontPid) return;
      frontPid = pid;
      string path = pid > 0 ? PathOf(pid) : null;
      Say("front", Text(path == null ? "" : System.IO.Path.GetFileName(path).ToLowerInvariant()), false);
    }

    /* ---- Keeping the mouse off the deck ---- */

    [StructLayout(LayoutKind.Sequential)] struct Spot { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct MouseMove { public Spot At; public int Data, Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr Window; public int Id; public IntPtr W, L; public int Time; public Spot At; }
    delegate IntPtr MouseHook(int code, IntPtr what, IntPtr data);
    [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int kind, MouseHook hook, IntPtr module, int thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr what, IntPtr data);
    [DllImport("user32.dll")] static extern int GetMessage(out Message m, IntPtr window, int first, int last);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(int thread, int id, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Spot at);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Spot at, int otherwise);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
    [DllImport("kernel32.dll")] static extern int GetCurrentThreadId();

    static readonly MouseHook onMouse = OnMouse; // held here, or it would be collected while Windows still calls it
    static volatile int[] fence; static int fenceThread; static Spot outside; static bool wasOutside;
    static bool Inside(Spot p, int[] f) { return p.X >= f[0] && p.X < f[2] && p.Y >= f[1] && p.Y < f[3]; }

    static void SetFence(int[] f) {
      wasOutside = false; fence = f;
      if (f == null) { if (fenceThread != 0) PostThreadMessage(fenceThread, 0x12, IntPtr.Zero, IntPtr.Zero); fenceThread = 0; return; }
      if (fenceThread != 0) return;
      ManualResetEvent ready = new ManualResetEvent(false);
      Thread t = new Thread(delegate () {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { } // real pixels on every screen
        IntPtr hook = SetWindowsHookEx(14, onMouse, GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) Console.Error.WriteLine("fence: Windows refused (" + Marshal.GetLastWin32Error() + ")");
        fenceThread = GetCurrentThreadId(); ready.Set();
        Message m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
        UnhookWindowsHookEx(hook);
      });
      t.IsBackground = true; t.Start(); ready.WaitOne(3000);
    }
    static IntPtr OnMouse(int code, IntPtr what, IntPtr data) {
      int[] f = fence;
      if (code >= 0 && f != null && what.ToInt64() == 0x200) {
        MouseMove m = (MouseMove)Marshal.PtrToStructure(data, typeof(MouseMove));
        bool finger = (m.Extra.ToInt64() & 0xFFFFFF00L) == 0xFF515700L; // Windows marks mouse moves that come from touch or a pen
        if (!finger) {
          if (!Inside(m.At, f)) { outside = m.At; wasOutside = true; }
          else {
            Spot now; GetCursorPos(out now);
            if (Inside(now, f)) { // it is already in, for example because a touch took it there
              if (!wasOutside) return CallNextHookEx(IntPtr.Zero, code, what, data);
              SetCursorPos(outside.X, outside.Y);
            } else { // stop at the edge it came from, but keep sliding along it
              Spot to = m.At;
              if (now.X < f[0]) to.X = f[0] - 1; else if (now.X >= f[2]) to.X = f[2]; else if (now.Y < f[1]) to.Y = f[1] - 1; else to.Y = f[3];
              if (MonitorFromPoint(to, 0) == IntPtr.Zero) { if (now.X < f[0] || now.X >= f[2]) to.Y = now.Y; else to.X = now.X; }
              if (MonitorFromPoint(to, 0) != IntPtr.Zero) { SetCursorPos(to.X, to.Y); outside = to; wasOutside = true; }
            }
            return new IntPtr(1);
          }
        }
      }
      return CallNextHookEx(IntPtr.Zero, code, what, data);
    }

    /* ---- Commands: level|app|35, mute|app|1, output|device, watch|mixer,stats, fence|left,top,right,bottom ---- */

    static void Do(string line, IMMDeviceEnumerator all) {
      string[] c = line.Split('|');
      if (c[0] == "watch") { mixer = c[1].Contains("mixer"); stats = c[1].Contains("stats"); if (!stats) { total0 = 0; netAt = DateTime.MinValue; } }
      else if (c[0] == "level" || c[0] == "mute") {
        foreach (Session s in Sessions(all)) {
          if (s.Id != c[1]) continue;
          if (c[0] == "mute") s.Volume.SetMute(c[2] == "1", IntPtr.Zero); else s.Volume.SetMasterVolume(Math.Max(0, Math.Min(100, Int32.Parse(c[2]))) / 100f, IntPtr.Zero);
        }
      } else if (c[0] == "fence") {
        SetFence(c[1] == "" ? null : Array.ConvertAll(c[1].Split(','), Int32.Parse));
      } else if (c[0] == "output") {
        IPolicyConfig p = (IPolicyConfig)new PolicyConfigClient();
        for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(p.SetDefaultEndpoint(c[1], role));
      }
    }

    static void Listen() {
      string line;
      while ((line = Console.In.ReadLine()) != null) { lock (gate) commands.Enqueue(line); wake.Set(); }
      closed = true; wake.Set();
    }

    static void Loop(int parent) {
      IMMDeviceEnumerator all = null; List<Session> sessions = new List<Session>();
      Stopwatch clock = Stopwatch.StartNew(); long apps = -9999, outputs = -9999, load = -9999, alive = 0;
      Process owner = parent > 0 ? Process.GetProcessById(parent) : null;
      while (!closed) {
        bool acted = false;
        if (all == null) { try { all = (IMMDeviceEnumerator)new DeviceEnumerator(); } catch (Exception e) { Trouble("sound", e); } }
        while (true) {
          string line; lock (gate) line = commands.Count > 0 ? commands.Dequeue() : null;
          if (line == null) break;
          acted = true;
          try { Do(line, all); } catch (Exception e) { said.Remove("!command"); Trouble("command", e); }
        }
        long now = clock.ElapsedMilliseconds;
        try { TellFront(); } catch (Exception e) { Trouble("front", e); }
        if (all != null) {
          try {
            if (acted || now - apps > (mixer ? 700 : 2000)) { apps = now; sessions = Sessions(all); TellApps(sessions); }
            if (mixer) TellPeaks(sessions);
            if (acted || now - outputs > 3000) { outputs = now; TellOutputs(all); }
          } catch (Exception e) { Trouble("sound", e); }
        }
        if (stats && now - load > 1000) { load = now; try { TellStats(); } catch (Exception e) { Trouble("load", e); } }
        if (owner != null && now - alive > 2000) { alive = now; if (owner.HasExited) return; }
        wake.WaitOne(mixer ? 70 : 250);
      }
    }

    public static void Run(int parent) {
      Thread listen = new Thread(Listen); listen.IsBackground = true; listen.Start();
      Thread loop = new Thread(delegate () { try { Loop(parent); } catch (Exception e) { Console.Error.WriteLine("stopped: " + e); } });
      loop.SetApartmentState(ApartmentState.MTA); loop.Start(); loop.Join();
    }
  }
}
