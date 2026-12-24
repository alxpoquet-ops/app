# Passe d'une ancienne Tanière à la nouvelle, comme sur le PC de la famille : rien ne doit se perdre.
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Photos, [Parameter(Mandatory)][string]$Premiere, [Parameter(Mandatory)][string]$Precedente)
. "$PSScriptRoot\outils.ps1"
$allumage = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
function Partir { } # ouvrir $Exe est justement ce que l'on essaie ici
function Numero($programme) { (Get-Item $programme).VersionInfo.FileVersion }
function Boutons { @((Get-Content "$donnees\reglages.json" -Raw -Encoding UTF8 | ConvertFrom-Json).Entrees | ForEach-Object Cible) }
# Vrai si une seule Tanière tourne, et que c'est celle-là.
function Seule($programme) { $p = @(Get-Process Taniere -ErrorAction SilentlyContinue); $p.Count -eq 1 -and $p[0].Path -eq $programme -and $p[0].MainWindowHandle -ne 0 }
function Verifier-Reste {
  $script:venus = @(Boutons | Where-Object { $_ -notin $avant })
  Exiger ($avant.Count -gt 0 -and -not ($avant | Where-Object { $_ -notin @(Boutons) })) "boutons avant : $($avant -join ', ') ; après : $((Boutons) -join ', ')"
  Exiger ((Get-ItemProperty $allumage).Taniere -eq "`"$installee`"") "à l'allumage : $((Get-ItemProperty $allumage).Taniere)"
}
# Ferme Tanière et attend que Windows ait vraiment lâché son fichier.
function Arreter {
  $p = @(Get-Process Taniere -ErrorAction SilentlyContinue)
  $p | Stop-Process -ErrorAction SilentlyContinue
  $p | Wait-Process -Timeout 20 -ErrorAction SilentlyContinue
  if (Test-Path "$donnees\journal.txt") { '--- journal'; Get-Content "$donnees\journal.txt" -Encoding UTF8 }
}
if ((Test-Path $donnees) -or (Test-Path $installee)) { throw 'Une Tanière est déjà passée ici' }
if (-not (Test-Path $allumage)) { New-Item $allumage | Out-Null }

Etape 'La toute première version' {
  Start-Process $Premiere
  Attendre 'sa fenêtre' { Seule $Premiere } 180 | Out-Null
  Attendre 'ses boutons' { (Test-Path "$donnees\reglages.json") -and (Boutons).Count -gt 0 } 180 | Out-Null
  # Elle s'ouvrait à l'allumage depuis le dossier où on l'avait posée.
  Set-ItemProperty $allumage Taniere "`"$Premiere`""
  $script:avant = Boutons
  Revenir; Start-Sleep 1
  Photo 'premiere'
  "      $(Numero $Premiere), $($avant.Count) boutons"
}
Etape 'La nouvelle prend sa place' {
  Start-Process $Exe
  Attendre 'la bienvenue' { Element 'Installer sur ce PC' 'Button' } 180 | Out-Null
  Exiger (Seule $Exe) 'l''ancienne tourne encore'
  Revenir; Start-Sleep 1
  Photo 'bienvenue'
  Cliquer 'Installer sur ce PC'
  Attendre 'la version installée' { Seule $installee } 180 | Out-Null
  Attendre 'son accueil' { Element 'Claude' 'Button' } 40 | Out-Null
  Start-Sleep 2
  Photo 'installee'
  Verifier-Reste
  "      En plus : $($venus -join ', ')"
  # La toute première ne savait pas fouiller les boutiques de jeux.
  Exiger ($venus -contains 'steam:440' -and -not ($venus -like 'web:*')) 'les jeux des boutiques ne sont pas venus, ou bien plus que des jeux'
}
# Tout effacer, pour repartir d'un PC neuf.
Arreter
Attendre 'le ménage' { Remove-Item (Split-Path $installee), $donnees -Recurse -Force -ErrorAction SilentlyContinue; -not (Test-Path $installee) -and -not (Test-Path $donnees) } 60 | Out-Null
Remove-ItemProperty $allumage Taniere -ErrorAction SilentlyContinue

Etape 'La version d''avant, installée' {
  Start-Process $Precedente
  Attendre 'la bienvenue' { Element 'Installer sur ce PC' 'Button' } 180 | Out-Null
  Revenir; Start-Sleep 1
  Cliquer 'Installer sur ce PC'
  Attendre 'la version installée' { Seule $installee } 180 | Out-Null
  Attendre 'son accueil' { Element 'Claude' 'Button' } 40 | Out-Null
  Exiger ((Numero $installee) -eq (Numero $Precedente)) 'ce n''est pas la bonne version'
  $script:avant = Boutons
  Verifier-Reste
  "      $(Numero $installee), $($avant.Count) boutons"
}
Etape 'Mettre à jour' {
  Start-Process $Exe
  Attendre 'la question' { Element 'Mettre à jour' 'Button' } 180 | Out-Null
  Exiger (Seule $Exe) 'l''ancienne tourne encore'
  Revenir; Start-Sleep 1
  Photo 'mettre-a-jour'
  Cliquer 'Mettre à jour'
  Attendre 'la nouvelle, installée' { (Seule $installee) -and (Numero $installee) -eq (Numero $Exe) } 180 | Out-Null
  Attendre 'son accueil' { Element 'Claude' 'Button' } 40 | Out-Null
  Start-Sleep 2
  Photo 'a-jour'
  Verifier-Reste
  "      $(Numero $installee), en plus : $($venus -join ', ')"
  # La version d'avant ne connaissait ni Riot, ni Amazon, ni EA, ni Xbox : leurs jeux arrivent, et rien d'autre.
  Exiger ($venus -contains 'riot:essai:live' -and $venus -contains 'amazon:essai-1' -and -not ($venus -like 'web:*')) 'les jeux des nouvelles boutiques ne sont pas venus, ou bien plus que des jeux'
}
# Comme à l'allumage : le bureau de Windows repart de zéro, et ouvre lui-même ce qui est inscrit au démarrage.
function Rallumer {
  Arreter | Out-Null
  $sessions = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\SessionInfo'
  Get-ChildItem $sessions -ErrorAction SilentlyContinue | ForEach-Object { Remove-Item "$($_.PSPath)\StartupHasBeenRun" -Recurse -ErrorAction SilentlyContinue }
  $debut = Get-Date
  Get-Process explorer -ErrorAction SilentlyContinue | Stop-Process -Force
  $bureau = Attendre 'le bureau de Windows' {
    if (((Get-Date) - $debut).TotalSeconds -gt 15 -and -not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer.exe }
    Get-Process explorer -ErrorAction SilentlyContinue | Where-Object StartTime -gt $debut | Select-Object -First 1
  } 60
  $t = Attendre 'Tanière, ouverte par Windows' { Get-Process Taniere -ErrorAction SilentlyContinue | Select-Object -First 1 } 120
  [math]::Round(($t.StartTime - $bureau.StartTime).TotalSeconds, 1)
}
Etape 'À l''allumage' {
  $attente = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Serialize'
  $noms = 'StartupDelayInMSec', 'WaitForIdleState'
  Exiger (-not ($noms | Where-Object { (Get-ItemProperty $attente).$_ -ne 0 })) 'Windows attend encore avant d''ouvrir Tanière'
  $vite = Rallumer
  Attendre 'son accueil' { Element 'Claude' 'Button' } 60 | Out-Null
  Start-Sleep 2
  Photo 'allumage'
  # La même chose avec l'attente habituelle de Windows, pour savoir ce qu'on y gagne.
  $noms | ForEach-Object { Remove-ItemProperty $attente $_ }
  "      Ouverte $vite s après le bureau de Windows, au lieu de $(Rallumer) s"
}
Arreter
if ($script:rates) { exit 1 }
