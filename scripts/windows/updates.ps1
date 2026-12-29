# An app on this Windows that takes newer versions of itself, as its users would have it: built by verx, started from a folder, and renewed with what `verx release --app` made. It has no window,
# and its server is a folder. Version 1 goes to 2; 3 falls, and 2 comes back; an older version and a damaged file are refused; 4 has to wait while something holds the folder; and the power goes
# while 5 is put in place. scripts/windows.py updates brings all this here and starts it. Some minutes.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$out = "out\updates"
# A path as people have them, and not below TEMP: that is where the Explorer runs what is still in a zip.
$dir = Join-Path $PSScriptRoot ("updates trial " + [char]0xE9 + [char]0x6F22)
$place = "$dir\Updates Trial"
$room = "$dir\.Updates Trial.update"
$program = "$place\updates-trial.exe"
$list = "HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
# Of nobody but this script and that for the Mac: what it signs is worth nothing elsewhere.
$env:UPDATES_TRIAL_KEY = "09" * 32

function Wrong($what) { Write-Output "WRONG: $what"; if (Test-Path "$dir\log") { Get-Content -Encoding UTF8 "$dir\log" }; End-All; exit 1 }
function Runs { @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir, "OrdinalIgnoreCase") }) }
# Whatever went wrong, nothing of the trial may start when the user logs in.
function Forget { $k = Get-Item $list -ErrorAction SilentlyContinue; if ($k) { foreach ($n in $k.GetValueNames()) { if ($n.StartsWith("Finish the update by ") -and $n.Contains("updates trial")) { Remove-ItemProperty -LiteralPath $list -Name $n } } } }
function End-All { Runs | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 1; Forget; Remove-Item -Recurse -Force -LiteralPath $dir -ErrorAction SilentlyContinue }
function Reminder { $k = Get-Item $list -ErrorAction SilentlyContinue; if ($k) { foreach ($n in $k.GetValueNames()) { if ($n.StartsWith("Finish the update by ") -and $n.Contains("updates trial")) { $k.GetValue($n) } } } }
function Verx($words) { & "$out\verx.exe" @words; if ($LASTEXITCODE) { Wrong "verx $words" } }
function Serve($number) { Remove-Item "$dir\server\*"; Copy-Item "$out\$number\*" "$dir\server" }
# Starts the app, and waits until its log says so many times that a version ends by itself, and nobody runs any more.
function Open-App($ends, $word = "") {
    Set-Content -LiteralPath "$dir\log" -Value $null
    if ($word) { Start-Process -FilePath $program -ArgumentList $word } else { Start-Process -FilePath $program }
    Wait-For { @(Get-Content -LiteralPath "$dir\log" | Select-String " ends: ").Count -ge $ends } 60
    if ($word -ne "wait") { Wait-For { (Runs).Count -eq 0 } 30 }
}
function Wait-For($what, $seconds) { $end = (Get-Date).AddSeconds($seconds); while (-not (& $what)) { if ((Get-Date) -gt $end) { Wrong "it takes too long: $what" }; Start-Sleep -Milliseconds 200 } }
function Wants($lines) {
    $said = @(Get-Content -Encoding UTF8 -LiteralPath "$dir\log")
    $said
    if (($said -join "|") -ne ($lines -join "|")) { Write-Output "this was to come:"; $lines; Wrong "the log" }
    if (Reminder) { Wrong "Windows is still reminded" }
}
function Is-Tidy { if (Test-Path -LiteralPath $room) { Wrong "the room is still there" } }
function Number { (Get-Content -Raw -LiteralPath "$place\updates.json" | ConvertFrom-Json).number }

End-All
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out, "$dir\server" | Out-Null
& blood build verx.main -o "$out\verx.exe"
if ($LASTEXITCODE) { Wrong "verx is not built" }
Verx @("pack", "-C", "e2e/updates", "--variant", "one", "--release", "-t", "windows-x64", "-f", "exe", "-o", "$out/one")
foreach ($n in @(2, "two"), @(3, "three"), @(4, "four"), @(5, "five")) {
    Verx @("release", "--app", "-C", "e2e/updates", "--variant", $n[1], "-t", "windows-x64", "--number", $n[0], "--key-env", "UPDATES_TRIAL_KEY", "-o", "$out/$($n[0])")
}
Copy-Item -Recurse (Get-ChildItem "$out\one\windows-x64" -Directory)[0].FullName $place

Write-Output "-- 1 becomes 2"
Serve 2
Open-App 2
Wants @("1 runs", "1 ends: 2 is put in place: Renewed.Restarts", "2 runs on trial", "2 is well", "2 ends: nothing newer")
Is-Tidy

Write-Output "-- 3 falls, and 2 comes back"
Serve 3
Open-App 2
Wants @("2 runs", "2 ends: 3 is put in place: Renewed.Restarts", "3 runs on trial", "3 runs on trial", "2 runs", "2 is back after 1.0.0-trial.3", "2 ends: nothing newer")
Is-Tidy

Write-Output "-- an older one, signed as it should be"
Serve 2
Open-App 1
Wants @("2 runs", "2 is back after 1.0.0-trial.3", "2 ends: nothing newer")

Write-Output "-- a file that was changed"
Serve 4
$file = (Get-ChildItem "$dir\server\*-4-*")[0].FullName
$bytes = [IO.File]::ReadAllBytes($file); $bytes[5000] = $bytes[5000] -bxor 1; [IO.File]::WriteAllBytes($file, $bytes)
Open-App 1
Wants @("2 runs", "2 is back after 1.0.0-trial.3", "2 ends: refused: Refused.Damaged")
Is-Tidy

Write-Output "-- 4 as it was signed, while something holds the folder: all stays as it is"
Serve 4
$held = [IO.File]::Open("$place\updates.json", "Open", "Read", "ReadWrite")
Set-Content -LiteralPath "$dir\log" -Value $null
Start-Process -FilePath $program -ArgumentList "later"
Wait-For { Reminder } 60
$line = Reminder
if ($line.Length -gt 260) { Write-Output "Windows does not start what is longer than 260: $($line.Length)" }
Wait-For { (Runs).Count -eq 0 } 30
$held.Close()
Wants @("2 runs", "2 is back after 1.0.0-trial.3", "2 ends: 4 is put in place: Renewed.AtNextStart")
if ((Number) -ne 2) { Wrong "it is not 2 any more" }

Write-Output "-- and now it is let go of"
Open-App 1 "later"
Wants @("2 runs", "2 ends: 4 is put in place: Renewed.AtNextStart")
if ((Number) -ne 4) { Wrong "it is not 4" }
Open-App 1
Wants @("4 runs on trial", "4 is well", "4 ends: nothing newer")
Is-Tidy

Write-Output "-- the power goes between the two steps of 5"
Serve 5
Open-App 1 "wait"
Runs | Stop-Process -Force
Wait-For { (Runs).Count -eq 0 } 10
Move-Item -LiteralPath $place "$room\spare.app"
# As Windows does when the user is there again.
Start-Process -FilePath "$dir\data\watcher\app\updates-trial.exe" -ArgumentList "--look-after-update", "`"$($dir.Replace('\', '/'))/data`"", "0", "quiet"
Wait-For { Test-Path -LiteralPath $program } 30
Wait-For { (Runs).Count -eq 0 } 30
if ((Number) -ne 5) { Wrong "it is not 5" }
Open-App 1
Wants @("5 runs on trial", "5 is well", "5 ends: nothing newer")
Is-Tidy

End-All
Write-Output "all as it should be"
