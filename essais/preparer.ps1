# Prépare une machine d'essai de GitHub : programmes, jeux et dossier partagé factices.
# Ne jamais lancer sur un vrai PC : ce script écrit de faux jeux dans le registre.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Réservé aux machines d''essai de GitHub' }
Add-Type -AssemblyName System.Drawing

$d = Join-Path $env:RUNNER_TEMP 'essais'
New-Item -ItemType Directory -Force $d, "$d\partage\Été", "$d\partage\Vacances" | Out-Null
if (Get-Command Set-DisplayResolution -ErrorAction SilentlyContinue) { Set-DisplayResolution -Width 1920 -Height 1080 -Force }

# Programmes d'essai
Add-Type -TypeDefinition ([IO.File]::ReadAllText("$PSScriptRoot\ProgrammeEssai.cs", [Text.Encoding]::UTF8)) -OutputAssembly "$d\fond-essai.exe" -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms
foreach ($n in 'jeu', 'refuse', 'muet') { Copy-Item "$d\fond-essai.exe" "$d\$n-essai.exe" }

# Images : une affiche de jeu, et une photo prise debout avec un téléphone (enregistrée couchée)
function Image($chemin, $l, $h, $couleur, [switch]$Couchee) {
  $i = New-Object Drawing.Bitmap $l, $h
  $g = [Drawing.Graphics]::FromImage($i)
  $g.Clear([Drawing.Color]::FromName($couleur))
  $g.FillEllipse([Drawing.Brushes]::Gold, $l * 0.6, $h * 0.15, $h * 0.3, $h * 0.3)
  $g.DrawString('Haut', (New-Object Drawing.Font 'Arial', ($h / 9)), [Drawing.Brushes]::White, 20, 10)
  if ($Couchee) {
    $i.RotateFlip('Rotate270FlipNone')
    $p = [Runtime.Serialization.FormatterServices]::GetUninitializedObject([Drawing.Imaging.PropertyItem])
    $p.Id = 0x0112; $p.Type = 3; $p.Len = 2; $p.Value = [byte[]](6, 0)
    $i.SetPropertyItem($p)
  }
  $i.Save($chemin, [Drawing.Imaging.ImageFormat]::Jpeg)
  $g.Dispose(); $i.Dispose()
}
$photos = [Environment]::GetFolderPath('MyPictures')
New-Item -ItemType Directory -Force "$photos\Vacances" | Out-Null
1..12 | ForEach-Object { Image "$photos\Essai $_.jpg" 1600 1000 ('SteelBlue', 'IndianRed', 'SeaGreen', 'SlateBlue')[$_ % 4] }
Image "$photos\Debout.jpg" 900 1400 'DarkOrange' -Couchee
Image "$photos\Vacances\Plage.jpg" 1600 1000 'DeepSkyBlue'
New-Item -ItemType Directory -Force "$photos\Téléphone" | Out-Null
1..300 | ForEach-Object { Copy-Item "$photos\Essai $(1 + $_ % 12).jpg" "$photos\Téléphone\IMG_$_.jpg" }
Copy-Item "$photos\Debout.jpg" "$d\debout.jpg"

# Faux jeux, rangés comme le font Steam, Epic, GOG, Ubisoft et HoYoPlay
$steam = "$d\steam"
New-Item -ItemType Directory -Force "$steam\steamapps", "$steam\appcache\librarycache\440", "$d\hoyo" | Out-Null
New-Item -Force 'HKCU:\Software\Valve\Steam' | Set-ItemProperty -Name SteamPath -Value ($steam -replace '\\', '/')
Set-Content "$steam\steamapps\libraryfolders.vdf" @('"libraryfolders"', '{', '  "0"', '  {', ('    "path"  "' + $steam.Replace('\', '\\') + '"'), '  }', '}')
Set-Content "$steam\steamapps\appmanifest_440.acf" @('"AppState"', '{', '  "appid"  "440"', '  "name"  "Essai Steam"', '  "StateFlags"  "4"', '  "LastPlayed"  "1760000000"', '}')
Image "$steam\appcache\librarycache\440\library_600x900.jpg" 600 900 'DarkRed'
Image "$steam\appcache\librarycache\440\library_hero.jpg" 1920 620 'DarkRed'
$epic = "$env:ProgramData\Epic\EpicGamesLauncher\Data\Manifests"
New-Item -ItemType Directory -Force $epic | Out-Null
@{ DisplayName = 'Essai Epic'; AppName = 'essai'; CatalogNamespace = 'esp'; CatalogItemId = 'obj'; InstallLocation = $d; LaunchExecutable = 'jeu-essai.exe'; bIsIncompleteInstall = $false; AppCategories = @('public', 'games') } |
  ConvertTo-Json | Set-Content "$epic\essai.item" -Encoding UTF8
New-Item -Force 'HKLM:\SOFTWARE\WOW6432Node\GOG.com\Games\1' | Out-Null
Set-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\GOG.com\Games\1' -Name gameName -Value 'Essai GOG'
Set-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\GOG.com\Games\1' -Name exe -Value "$d\jeu-essai.exe"
New-Item -Force 'HKLM:\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs\77' | Set-ItemProperty -Name InstallDir -Value "$d/ubisoft/"
New-Item -Force 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Uplay Install 77' | Set-ItemProperty -Name DisplayName -Value 'Essai Ubisoft'
Copy-Item "$d\jeu-essai.exe" "$d\hoyo\PetitPlanet.exe"
New-Item -Force 'HKCU:\Software\Cognosphere\HYP\1_0\essai' | Set-ItemProperty -Name GameInstallPath -Value "$d\hoyo"

# Un dossier partagé, comme celui du futur NAS
Set-Content "$d\partage\bonjour.txt" 'bonjour'
if (-not (Get-SmbShare -Name grenier-essai -ErrorAction SilentlyContinue)) { New-SmbShare -Name grenier-essai -Path "$d\partage" -FullAccess "$env:USERDOMAIN\$env:USERNAME" | Out-Null }

[IO.File]::AppendAllText($env:GITHUB_ENV, "TANIERE_ESSAIS=$d`nTANIERE_PARTAGE=\\localhost\grenier-essai`n")
"Prêt : $d"
