# Writes which library of the SDK has which symbol: a line with the library, then its symbols.
$um = Get-ChildItem (Join-Path ${env:WindowsSdkDir} "Lib\$($env:WindowsSDKLibVersion.TrimEnd('\'))\um\x64") -Filter *.lib
$out = New-Object System.IO.StreamWriter((Join-Path $PSScriptRoot "exports.txt"), $false, (New-Object System.Text.UTF8Encoding $false))
foreach ($lib in $um) {
    $out.WriteLine("lib " + $lib.BaseName.ToLower())
    & llvm-nm --defined-only --format=just-symbols $lib.FullName 2>$null | Where-Object { $_ -match '^[A-Za-z_][A-Za-z0-9_]*$' -and $_ -notmatch '^__imp_|^__IMPORT|^__NULL' } | Sort-Object -Unique | ForEach-Object { $out.WriteLine($_) }
}
$out.Close()
