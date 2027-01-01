# What a hand does in the windows of a program that show.ps1 started, step by step, each a line of a file:
#   click X Y, right X Y, double X Y, move X Y, drag X Y X Y, wheel X Y N    the mouse; from the corner of the first window, as a picture shows it
#   down X Y, move X Y, up                                                   a drag in parts, for a picture on the way
#   press NAME, press NAME, open NAME    a click in the middle of what a screen reader calls so; "NAME #2" for the second of them; right NAME as well
#   tap X Y, swipe X Y DX DY, hold X Y MS, carry X Y DX DY                   a finger; carry rests before it goes
#   type TEXT, key NAME                                                      as "key ctrl+a", "key escape"
#   film NAME                                                                clicks what is called so, and takes six pictures while it changes: film-0 and on
#   wait MS, shot NAME, heard                                                a picture of all windows of the program; what a screen reader finds
# Nothing of other programs is in a picture.
param([System.Diagnostics.Process]$Of, [string]$Steps, [string]$To)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Collections.Generic; using System.Drawing; using System.Runtime.InteropServices; using System.Threading;
public static class Hand {
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int X, Y, Data; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct Key { public ushort Code, Scan; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] struct Either { [FieldOffset(0)] public Mouse M; [FieldOffset(0)] public Key K; }
    [StructLayout(LayoutKind.Sequential)] struct Input { public uint Kind; public Either What; }
    [StructLayout(LayoutKind.Sequential)] struct Pointer {
        public int Kind; public uint Id, Frame, Flags; public IntPtr Device, Window; public int X, Y, HX, HY, RX, RY, RHX, RHY;
        public uint Time, Count; public int Data; public uint Keys; public ulong Performance; public int Button; }
    [StructLayout(LayoutKind.Sequential)] struct Touch { public Pointer P; public uint Flags, Mask; public Rect Contact, RawContact; public uint Orientation, Pressure; }
    delegate bool Each(IntPtr h, IntPtr l);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, Input[] all, int size);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out long at);
    // Whether somebody else moves the mouse: then it is theirs.
    public static bool Taken() { long a, b; GetCursorPos(out a); for (var i = 0; i < 15; i++) { Thread.Sleep(100); GetCursorPos(out b); if (a != b) return true; } return false; }
    [DllImport("user32.dll")] static extern bool InitializeTouchInjection(uint most, uint how);
    [DllImport("user32.dll")] static extern bool InjectTouchInput(uint n, Touch[] all);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint how);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int what, out Rect r, int size);
    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int Cloaked(IntPtr h, int what, out int on, int size);
    public static Rect Frame(IntPtr h) { Rect r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r); return r; }
    public static void Front(IntPtr h) { SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 3); SetForegroundWindow(h); }
    static void Send(params Input[] all) { if (SendInput((uint)all.Length, all, Marshal.SizeOf(typeof(Input))) == 0) throw new Exception("Windows takes no input: " + Marshal.GetLastWin32Error()); }
    static void Do(uint flags, int data) { var i = new Input(); i.What.M.Flags = flags; i.What.M.Data = data; Send(i); Thread.Sleep(40); }
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int what);
    // As a mouse does it: with a button down, programs hear nothing of SetCursorPos.
    static void Go(int x, int y) {
        int l = GetSystemMetrics(76), t = GetSystemMetrics(77), w = GetSystemMetrics(78), h = GetSystemMetrics(79);
        var i = new Input(); i.What.M.Flags = 0xC001;
        i.What.M.X = (int)(((x - l) * 65536L + 32768) / w); i.What.M.Y = (int)(((y - t) * 65536L + 32768) / h); Send(i); }
    public static void Move(int x, int y) {
        Go(x, y); Thread.Sleep(80);
        long at; GetCursorPos(out at); if (Math.Abs((int)at - x) > 1 || Math.Abs((int)(at >> 32) - y) > 1) throw new OperationCanceledException("somebody uses the mouse there"); }
    public static void Click(int x, int y, bool right, int times) {
        Move(x, y); for (var i = 0; i < times; i++) { Do(right ? 8u : 2u, 0); Thread.Sleep(50); Do(right ? 16u : 4u, 0); } }
    public static void Drag(int x, int y, int to, int down) {
        Move(x, y); Do(2, 0); for (var i = 1; i <= 12; i++) Move(x + (to - x) * i / 12, y + (down - y) * i / 12); Thread.Sleep(100); Do(4, 0); }
    public static void Down(int x, int y) { Move(x, y); Do(2, 0); }
    public static void Up() { Do(4, 0); }
    public static void Wheel(int x, int y, int n) { Move(x, y); for (var i = 0; i < Math.Abs(n); i++) Do(0x800, n > 0 ? -120 : 120); }
    static Input Code(ushort code, ushort scan, uint flags) { var i = new Input(); i.Kind = 1; i.What.K.Code = code; i.What.K.Scan = scan; i.What.K.Flags = flags; return i; }
    public static void Type(string s) { foreach (var c in s) { Send(Code(0, c, 4)); Send(Code(0, c, 6)); Thread.Sleep(15); } }
    public static void Keys(ushort[] all) {
        foreach (var k in all) { Send(Code(k, 0, 0)); Thread.Sleep(20); }
        Array.Reverse(all); foreach (var k in all) { Send(Code(k, 0, 2)); Thread.Sleep(20); } }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
    // One that was stopped halfway leaves them down, for everything on that desktop.
    public static void LetGo() {
        foreach (ushort k in new ushort[] { 0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C, 0x10, 0x11, 0x12 }) if (GetAsyncKeyState(k) < 0) Send(Code(k, 0, 2));
        if (GetAsyncKeyState(1) < 0) Do(4, 0); }
    static void Finger(int x, int y, uint flags) {
        var t = new Touch(); t.P.Kind = 2; t.P.Flags = flags; t.P.X = x; t.P.Y = y; InjectTouchInput(1, new[] { t }); Thread.Sleep(16); }
    public static void Slide(int x, int y, int dx, int dy, int rests) {
        InitializeTouchInjection(1, 3); Finger(x, y, 0x10006);
        for (var i = 0; i * 16 < rests; i++) Finger(x, y, 0x20006);
        if (dx != 0 || dy != 0) for (var i = 1; i <= 14; i++) Finger(x + dx * i / 14, y + dy * i / 14, 0x20006);
        Finger(x + dx, y + dy, 0x40000); }
    public static void Take(int id, IntPtr main, string path) { using (var b = Look(id, main)) if (b != null) b.Save(path, System.Drawing.Imaging.ImageFormat.Png); }
    public static void Film(int id, IntPtr main, int x, int y, string folder) {
        Move(x, y); Do(2, 0); Do(4, 0);
        var all = new List<Bitmap>(); for (var i = 0; i < 6; i++) { all.Add(Look(id, main)); Thread.Sleep(15); }
        for (var i = 0; i < 6; i++) if (all[i] != null) { all[i].Save(folder + "\\film-" + i + ".png", System.Drawing.Imaging.ImageFormat.Png); all[i].Dispose(); } }
    static Bitmap Look(int id, IntPtr main) {
        var all = new List<Rect>();
        EnumWindows((h, l) => { uint of; int hidden; GetWindowThreadProcessId(h, out of); Cloaked(h, 14, out hidden, 4);
            var m = Frame(main); var r = Frame(h);
            // Not the bar of an input method in the corner of the screen.
            var near = r.L < m.R + 200 && r.R > m.L - 200 && r.T < m.B + 200 && r.B > m.T - 200;
            if (of == id && hidden == 0 && IsWindowVisible(h) && near && r.R > r.L && r.B > r.T) all.Add(r); return true; }, IntPtr.Zero);
        if (all.Count == 0) return null;
        int l0 = int.MaxValue, t0 = int.MaxValue, r0 = int.MinValue, b0 = int.MinValue;
        foreach (var r in all) { l0 = Math.Min(l0, r.L); t0 = Math.Min(t0, r.T); r0 = Math.Max(r0, r.R); b0 = Math.Max(b0, r.B); }
        var b = new Bitmap(r0 - l0, b0 - t0);
        using (var g = Graphics.FromImage(b)) { g.Clear(Color.Magenta); foreach (var r in all) g.CopyFromScreen(r.L, r.T, r.L - l0, r.T - t0, new Size(r.R - r.L, r.B - r.T)); }
        return b; }
}
"@
$codes = @{ ctrl = 0x11; shift = 0x10; alt = 0x12; win = 0x5B; enter = 0x0D; escape = 0x1B; tab = 0x09; space = 0x20; backspace = 0x08; delete = 0x2E
    left = 0x25; up = 0x26; right = 0x27; down = 0x28; home = 0x24; end = 0x23; pageup = 0x21; pagedown = 0x22 }
1..12 | ForEach-Object { $codes["f$_"] = 0x6F + $_ }
function Everything {
    $mine = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ProcessIdProperty, $Of.Id)
    foreach ($w in [Windows.Automation.AutomationElement]::RootElement.FindAll("Children", $mine)) {
        $w.FindAll("Descendants", [Windows.Automation.Condition]::TrueCondition) | Where-Object { -not $_.Current.IsOffscreen }
    }
}
function Named([string]$name) {
    $nth = 1
    if ($name -match '^(.*) #(\d+)$') { $name = $Matches[1]; $nth = [int]$Matches[2] }
    for ($i = 0; $i -lt 10; $i++) {
        $found = @(Everything | Where-Object { $_.Current.Name -eq $name -and $_.Current.BoundingRectangle.Width -gt 0 })
        # A button and the text in it are called the same: the button.
        $best = @($found | Where-Object { $_.Current.ControlType.ProgrammaticName -ne "ControlType.Text" })
        if ($best.Count -ge $nth) { $found = $best }
        if ($found.Count -ge $nth) { $r = $found[$nth - 1].Current.BoundingRectangle; return [int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2) }
        Start-Sleep -Milliseconds 200
    }
    throw "nothing here is called '$name'"
}
Add-Type -AssemblyName PresentationFramework
if (-not [Windows.SystemParameters]::ClientAreaAnimation) { "animations are turned off there: what an app moves by itself jumps" }
if ([Hand]::Taken()) { "somebody uses the mouse there: nothing was done"; exit 3 }
[Hand]::LetGo()
[Hand]::Front($Of.MainWindowHandle)
Start-Sleep -Milliseconds 300
try {
foreach ($line in Get-Content -Encoding UTF8 $Steps) {
    $verb, $rest = $line.Trim() -split " ", 2
    if (-not $verb) { continue }
    try {
        $f = [Hand]::Frame($Of.MainWindowHandle)
        $n = @(if ($rest -match '^[-\d. ]+$') { $rest -split " " | ForEach-Object { [int]$_ } })
        $at = if ($n.Count -ge 2) { ($f.L + $n[0]), ($f.T + $n[1]) } elseif ($verb -in "press", "right", "double", "over", "tap", "hold", "film") { Named $rest } else { 0, 0 }
        switch ($verb) {
            { $_ -in "click", "press" } { [Hand]::Click($at[0], $at[1], $false, 1) }
            "right" { [Hand]::Click($at[0], $at[1], $true, 1) }
            "double" { [Hand]::Click($at[0], $at[1], $false, 2) }
            { $_ -in "move", "over" } { [Hand]::Move($at[0], $at[1]) }
            "drag" { [Hand]::Drag($at[0], $at[1], $f.L + $n[2], $f.T + $n[3]) }
            "down" { [Hand]::Down($at[0], $at[1]) }
            "up" { [Hand]::Up() }
            "wheel" { [Hand]::Wheel($at[0], $at[1], $n[2]) }
            "film" { [Hand]::Film($Of.Id, $Of.MainWindowHandle, $at[0], $at[1], $To) }
            "tap" { [Hand]::Slide($at[0], $at[1], 0, 0, 0) }
            "hold" { [Hand]::Slide($at[0], $at[1], 0, 0, $(if ($n.Count -gt 2) { $n[2] } else { 800 })) }
            "carry" { [Hand]::Slide($at[0], $at[1], $n[2], $n[3], 800) }
            "swipe" { [Hand]::Slide($at[0], $at[1], $n[2], $n[3], 0) }
            "type" { [Hand]::Type($rest) }
            "key" { [Hand]::Keys([uint16[]]@($rest -split "\+" | ForEach-Object { if ($codes.ContainsKey($_)) { $codes[$_] } else { [int][char]$_.ToUpper() } })) }
            "wait" { Start-Sleep -Milliseconds $n[0] }
            "shot" { Start-Sleep -Milliseconds 250; [Hand]::Take($Of.Id, $Of.MainWindowHandle, (Join-Path $To "$rest.png")) }
            "heard" { Everything | ForEach-Object { $c = $_.Current; if ($c.Name) { "  " + $c.ControlType.ProgrammaticName.Substring(12) + " " + $c.Name } } }
            default { "no such step: $line" }
        }
        Start-Sleep -Milliseconds 120
        if ($Of.HasExited) { "it ended at: $line"; break }
    } catch {
        "at '$line': $($_.Exception.Message)"
        if ($_.Exception.GetBaseException() -is [OperationCanceledException]) { exit 3 }
    }
}
} finally { [Hand]::LetGo() }
