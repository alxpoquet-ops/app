@echo off
rem IBA - lecture des fichiers traceur PDF (DWG To PDF.pc3 / .pmp), sans rien modifier.
rem Double-clic : un dossier IBA_traceur s'ouvre sur le Bureau avec le contenu en texte.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = Get-Content -LiteralPath '%~f0' -Raw; iex (($s -split '#[P]S#', 2)[1])"
echo.
pause
exit /b
#PS#
$ErrorActionPreference = 'Stop'
$out = Join-Path ([Environment]::GetFolderPath('Desktop')) 'IBA_traceur'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$base = Join-Path $env:APPDATA 'Autodesk'
Write-Host "Recherche des fichiers DWG To PDF dans $base ..."
$files = @(Get-ChildItem -LiteralPath $base -Recurse -File -ErrorAction SilentlyContinue |
           Where-Object { $_.Name -like 'DWG To PDF*.pc3' -or $_.Name -like 'DWG To PDF*.pmp' })
if ($files.Count -eq 0) { Write-Host 'Aucun fichier DWG To PDF trouve. Rien n a ete ecrit.'; return }
$rapport = New-Object System.Collections.Generic.List[string]
$rapport.Add('IBA - lecture des fichiers traceur (aucun fichier modifie)')
$i = 0
foreach ($f in $files) {
  $i++
  $b = [IO.File]::ReadAllBytes($f.FullName)
  $nom = '{0:D2}_{1}' -f $i, ($f.Name -replace '[^A-Za-z0-9\.]', '_')
  $z = -1
  for ($k = 0; $k -lt [Math]::Min($b.Length - 1, 600); $k++) {
    if ($b[$k] -eq 0x78 -and (((0x78 * 256) + $b[$k + 1]) % 31) -eq 0) { $z = $k; break }
  }
  $n = [Math]::Min($b.Length, 128)
  $hex = ($b[0..($n - 1)] | ForEach-Object { $_.ToString('X2') }) -join ' '
  $rapport.Add('')
  $rapport.Add("[$nom] $($f.FullName)")
  $rapport.Add("  taille $($b.Length) octets, debut des donnees compressees a l octet $z")
  $rapport.Add("  premiers octets : $hex")
  if ($z -ge 0) {
    try {
      $ms = New-Object IO.MemoryStream(,$b)
      $ms.Position = $z + 2
      $ds = New-Object IO.Compression.DeflateStream($ms, [IO.Compression.CompressionMode]::Decompress)
      $o = New-Object IO.MemoryStream
      $ds.CopyTo($o)
      $raw = $o.ToArray()
      [IO.File]::WriteAllBytes((Join-Path $out ($nom + '.txt')), $raw)
      $rapport.Add("  texte : $($raw.Length) octets -> $nom.txt (fin des donnees compressees a l octet $($ms.Position))")
    } catch { $rapport.Add("  lecture impossible : $($_.Exception.Message)") }
  }
  Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $out $nom) -Force
}
$rapport | Set-Content -LiteralPath (Join-Path $out '00_rapport.txt') -Encoding UTF8
Write-Host "Termine : $($files.Count) fichier(s) lus. Dossier : $out"
Start-Process explorer.exe $out
