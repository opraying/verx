# Runs a program in the session of whoever is logged in, for programs with windows: one that is started over SSH has no
# screen. Writes a picture of its first window if asked to, and closes it. Used by scripts/windows.py.
#   show.ps1 PROGRAM PICTURE|none SECONDS [-Words "…"]     from anywhere; the words are what the program is told
#   show.ps1 PROGRAM FOLDER SECONDS [-Words "…"] -Steps FILE   does what hands.ps1 says, and leaves the pictures in the folder
#   show.ps1 test.cmd none SECONDS PACKAGE,TAG    the same for the tests with a tag, that may take so long
param([string]$Program, [string]$Picture = "none", [int]$Seconds = 3, [string]$Tests = "", [string]$Words = "", [string]$Steps = "", [switch]$Within)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
# Not named as this script: what is left from the last time is removed.
$out = Join-Path (Split-Path $Program) "shown"

if (-not $Within) {
    Remove-Item "$out.*" -ErrorAction SilentlyContinue
    if ($Picture -ne "none" -and -not $Steps) { Remove-Item $Picture -ErrorAction SilentlyContinue }
    # What draws by the compositor, as WinUI does, draws nothing for a desktop that is locked.
    if (Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $s = $_.SessionId; Get-Process LogonUI -ErrorAction SilentlyContinue | Where-Object SessionId -eq $s }) { Write-Output "the desktop there is locked: a picture of WinUI stays white, and only what a screen reader finds is right" }
    $user = (Get-CimInstance Win32_ComputerSystem).UserName
    if (-not $user) { $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name }
    # Several work on that machine, each with a task of their own.
    $name = "blood-bindings-show-$PID"
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" `"$Program`" `"$Picture`" $Seconds `"$Tests`" `"$Words`" `"$Steps`" -Within"
    $who = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive
    Register-ScheduledTask -TaskName $name -Action $action -Principal $who -Force | Out-Null
    try {
        Start-ScheduledTask -TaskName $name
        # One at a time has the screen; the time counts from then.
        $end = (Get-Date).AddMinutes(20)
        while (-not (Test-Path "$out.begun") -and -not (Test-Path "$out.code") -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 }
        $end = (Get-Date).AddSeconds($Seconds + $(if ($Steps) { 180 } else { 60 }))
        while (-not (Test-Path "$out.code") -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 }
    } finally {
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
    }
    foreach ($f in "$out.did", "$out.out", "$out.err") { if (Test-Path $f) { Get-Content -Encoding UTF8 $f } }
    if (-not (Test-Path "$out.code")) { Write-Output "nobody is logged in there, or the program did not end"; exit 1 }
    exit [int](Get-Content "$out.code")
}

$code = 1
$screen = New-Object Threading.Mutex($false, "Local\blood-screen")
try { if (-not $screen.WaitOne([TimeSpan]::FromMinutes(20))) { exit 1 } } catch [Threading.AbandonedMutexException] { }
Set-Content "$out.begun" 1
try {
    Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.Runtime.InteropServices;
public static class Shot {
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int what, out Rect r, int size);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    public static void Take(IntPtr h, string path) {
        SetProcessDpiAwarenessContext((IntPtr)(-4));
        Rect r; GetWindowRect(h, out r);
        using (var b = new Bitmap(r.R - r.L, r.B - r.T)) {
            using (var g = Graphics.FromImage(b)) { var dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); }
            // Around the frame there is a margin that nobody sees.
            Rect f; if (DwmGetWindowAttribute(h, 9, out f, 16) != 0) f = r;
            using (var c = b.Clone(new Rectangle(f.L - r.L, f.T - r.T, f.R - f.L, f.B - f.T), b.PixelFormat)) c.Save(path, System.Drawing.Imaging.ImageFormat.Png);
        }
    }
}
"@
    if ($Tests) {
        $p = Start-Process -FilePath $Program -ArgumentList $Tests -WindowStyle Hidden -PassThru -RedirectStandardOutput "$out.out" -RedirectStandardError "$out.err"
        $null = $p.Handle
        if ($p.WaitForExit($Seconds * 1000)) { $code = $p.ExitCode } else { Stop-Process -Id $p.Id; "it had to be stopped" | Add-Content "$out.err" }
        Set-Content "$out.code" $code
        exit
    }
    $told = @{}
    if ($Words) { $told.ArgumentList = $Words }
    $p = Start-Process -FilePath $Program @told -WorkingDirectory (Split-Path $Program) -PassThru -RedirectStandardOutput "$out.out" -RedirectStandardError "$out.err"
    $null = $p.Handle
    $end = (Get-Date).AddSeconds($Seconds + 10)
    while (-not $p.HasExited -and $p.MainWindowHandle -eq 0 -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 100; $p.Refresh() }
    if (-not $p.HasExited -and $p.MainWindowHandle -ne 0) {
        Start-Sleep -Seconds $Seconds
        if ($Steps) { & (Join-Path (Split-Path $PSCommandPath) "hands.ps1") $p $Steps $Picture 2>&1 | Out-String | Set-Content -Encoding UTF8 "$out.did" }
        elseif ($Picture -ne "none") { [Shot]::Take($p.MainWindowHandle, $Picture) }
        $null = $p.CloseMainWindow()
    }
    if (-not $p.WaitForExit(10000)) { $p.Kill(); $p.WaitForExit(); "it had to be stopped" | Add-Content "$out.err" }
    else { $code = $p.ExitCode }
} catch { $_ | Out-String | Set-Content -Encoding UTF8 "$out.err" }
Set-Content "$out.code" $code
