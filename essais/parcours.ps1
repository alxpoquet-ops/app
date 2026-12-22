# Se sert de la vraie Tanière comme une personne : souris, clavier, et l'écran pris en photo à chaque étape.
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Photos)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Réservé aux machines d''essai de GitHub' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type -Namespace Essai -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, IntPtr e);
[DllImport("user32.dll")] public static extern void keybd_event(byte t, byte s, int f, IntPtr e);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool SystemParametersInfo(int a, int b, IntPtr c, int d);
[DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long p);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, int g);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder t, int n);
'@
$A = [Windows.Automation.AutomationElement]
$donnees = "$env:APPDATA\Taniere"
$installee = "$env:LOCALAPPDATA\Programs\Taniere\Taniere.exe"
New-Item -ItemType Directory -Force $Photos | Out-Null
$script:n = 0
$script:rates = 0

function Photo($nom) {
  $script:n++
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($i)
  $g.CopyFromScreen(0, 0, 0, 0, $i.Size)
  $i.Save(('{0}\{1:00}-{2}.png' -f $Photos, $script:n, $nom)); $g.Dispose(); $i.Dispose()
}
function Attendre([string]$quoi, [scriptblock]$f, [int]$s = 20) {
  $fin = (Get-Date).AddSeconds($s)
  while ((Get-Date) -lt $fin) { $r = & $f; if ($r) { return $r }; Start-Sleep -Milliseconds 200 }
  throw "Rien vu : $quoi"
}
function Est($quoi, $valeur) { New-Object Windows.Automation.PropertyCondition ($A::"${quoi}Property"), $valeur }
function Fenetre($titre = 'Tanière') { $A::RootElement.FindFirst('Children', (Est Name $titre)) }
# Derrière une question, la page garde ses boutons, éteints : celui qu'on peut toucher passe en premier.
function Element($nom, $genre, $titre = 'Tanière') {
  $f = Fenetre $titre
  if (-not $f) { return $null }
  $c = Est Name $nom
  if ($genre) { $c = New-Object Windows.Automation.AndCondition $c, (Est ControlType ([Windows.Automation.ControlType]::$genre)) }
  $f.FindAll('Descendants', $c) | Sort-Object { -not $_.Current.IsEnabled } | Select-Object -First 1
}
# Un bouton dont on ne connaît que le début du nom, comme « Ouvert (2) ».
function Bouton($modele) { (Fenetre).FindAll('Descendants', (Est ControlType ([Windows.Automation.ControlType]::Button))) | Where-Object { $_.Current.Name -match $modele } | Select-Object -First 1 }
function Titre($h) { $t = New-Object Text.StringBuilder 300; [Essai.Win]::GetWindowText($h, $t, 300) | Out-Null; $t.ToString() }
function Devant { Titre ([Essai.Win]::GetForegroundWindow()) }
# La fenêtre qui recevrait le clic à cet endroit de l'écran.
function Dessous([int]$x, [int]$y) { Titre ([Essai.Win]::GetAncestor([Essai.Win]::WindowFromPoint(([long]$y -shl 32) -bor [long]$x), 2)) }
# Un vrai clic de souris au milieu du bouton : s'il est caché par autre chose, l'essai échoue.
function Cliquer($nom, $titre = 'Tanière', $genre = 'Button', [switch]$Droit) {
  # Une fenêtre étrangère peut surgir juste à ce moment : une personne la verrait, et ne cliquerait pas dedans.
  Attendre "« $nom » sous la souris" {
    Revenir
    # Une page redessinée entre-temps rend un bouton sans taille : on cherche alors le nouveau.
    $r = Attendre "bouton « $nom »" { $e = Element $nom $genre $titre; if ($e -and $e.Current.IsEnabled -and -not $e.Current.IsOffscreen) { $c = $e.Current.BoundingRectangle; if ($c.Width -gt 0) { $c } } }
    $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
    [Essai.Win]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 80
    (Dessous $x $y) -like '*Tanière*'
  } | Out-Null
  $bas, $haut = if ($Droit) { 8, 16 } else { 2, 4 }
  [Essai.Win]::mouse_event($bas, 0, 0, 0, 0); Start-Sleep -Milliseconds 40; [Essai.Win]::mouse_event($haut, 0, 0, 0, 0)
  Start-Sleep -Milliseconds 600
}
function Taper($t) { Revenir; [Windows.Forms.SendKeys]::SendWait($t); Start-Sleep -Milliseconds 500 }
function Touche($t) { [Essai.Win]::keybd_event($t, 0, 0, 0); [Essai.Win]::keybd_event($t, 0, 2, 0) }
function Attendre-Devant { Attendre 'Tanière devant' { Reduire-Intrus; (Devant) -like '*Tanière*' } | Out-Null }
# La machine Windows 11 ouvre d'elle-même une fenêtre « wsl » par-dessus tout, n'importe quand : on la réduit et on rend la place.
function Reduire-Intrus {
  $h = [Essai.Win]::GetForegroundWindow()
  if ((Titre $h) -notlike '*wsl.exe*') { return }
  '      Fenêtre « wsl » de la machine réduite' | Out-Host
  [Essai.Win]::ShowWindowAsync($h, 6) | Out-Null; Start-Sleep -Milliseconds 300
  $t = @(Taniere); if ($t.Count) { [Essai.Win]::SetForegroundWindow($t[0].MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 200 }
}
# Ouvrir Tanière une seconde fois ramène la première à son accueil.
function Relancer { Start-Process $Exe -Wait; Attendre-Devant }
function Revenir { if ((Devant) -notlike '*Tanière*') { $t = Attendre 'Tanière' { Taniere }; [Essai.Win]::SetForegroundWindow(@($t)[0].MainWindowHandle) | Out-Null; Attendre-Devant } }
function Exiger($vrai, $quoi) { if (-not $vrai) { throw $quoi } }
function Taniere { @(Get-Process Taniere -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) }
# La mémoire que montre le Gestionnaire des tâches, en Mo.
function Poids { $p = Taniere | Select-Object -First 1; if ($p) { [int]((Get-CimInstance Win32_PerfRawData_PerfProc_Process -Filter "IDProcess=$($p.Id)" -ErrorAction SilentlyContinue).WorkingSetPrivate / 1MB) } }
# La première fois, Windows 11 pose ses propres questions en plein écran et ouvre son menu Démarrer, par-dessus tout.
function Ecarter {
  Get-Process WWAHost -ErrorAction SilentlyContinue | Stop-Process -Force
  if ((Devant) -in 'Search', 'Start') { Touche 0x1B; Start-Sleep 1 }
}
function Etape($nom, [scriptblock]$f) {
  try {
    Ecarter
    # Chaque étape part de Tanière devant, pour que la panne d'une étape n'en entraîne pas d'autres.
    if (Taniere) { Relancer }
    & $f
    "OK    $nom ($(Poids) Mo)"
  }
  catch { $script:rates++; "RATÉ  $nom : $($_.Exception.Message) (ligne $($_.InvocationInfo.ScriptLineNumber)) ; devant : $(Devant)"; Photo "echec-$nom"; try { if (Taniere) { Taper '{ESC}' } } catch { } }
}

if (Test-Path $donnees) { Remove-Item $donnees -Recurse -Force }
# Windows ne laisse passer devant qu'un programme ouvert d'un vrai clic. Ici c'est le script qui l'ouvre : on lève ce verrou.
if (-not [Essai.Win]::SystemParametersInfo(0x2001, 0, [IntPtr]::Zero, 0)) { '      Le verrou de Windows est resté' }
# Windows note chaque programme lancé, et par qui : la dernière étape vérifie que Tanière n'a rien lancé d'elle-même.
$noms = @{}; Get-Process | ForEach-Object { $noms[$_.Id] = $_.ProcessName + '.exe' }
Register-WmiEvent -Query 'SELECT * FROM Win32_ProcessStartTrace' -SourceIdentifier Departs
Ecarter
$lancee = Get-Date
Start-Process $Exe
Etape 'Premier jour' {
  Attendre 'la fenêtre' { Taniere } 180 | Out-Null
  "      Fenêtre vue après $([math]::Round(((Get-Date) - $lancee).TotalSeconds, 1)) s"
  Attendre 'la bienvenue' { Element 'Juste essayer' 'Button' } 40 | Out-Null
  if ((Devant) -ne 'Tanière') { "      Devant au départ : $(Devant)"; Ecarter; Revenir; Start-Sleep 1 }
  Photo 'bienvenue'
  # Une touche tapée au moment où la question surgit ne doit pas installer Tanière à la place de la personne.
  Taper ' {ENTER}'
  Start-Sleep 1
  Exiger ((Element 'Juste essayer' 'Button') -and -not (Test-Path $installee)) 'une touche a répondu à la bienvenue'
  Cliquer 'Juste essayer'
  Attendre 'le jeu Steam' { Element 'Essai Steam' 'Button' } | Out-Null
  Photo 'accueil'
  Exiger ((Devant) -eq 'Tanière') 'Tanière n''est pas devant'
}
Etape 'Chercher en tapant' {
  Taper 'char'
  Attendre 'la recherche' { Element 'Chercher sur internet : char' 'Button' } | Out-Null
  Taper 'act'
  Start-Sleep 1
  Photo 'recherche'
  Taper '{ENTER}'
  Attendre 'la table des caractères' { Get-Process charmap -ErrorAction SilentlyContinue } | Out-Null
  Start-Sleep 2
  Photo 'charmap-devant'
  Relancer
  Exiger ((Taniere).Count -eq 1) 'deux Tanière à la fois'
}
Etape 'Ouvert et fermer' {
  Cliquer (Attendre 'onglet Ouvert' { Bouton '^Ouvert \(' }).Current.Name
  Photo 'ouvert'
  Cliquer (Attendre 'la croix' { Bouton '^Fermer (Character Map|Table des)' }).Current.Name
  Attendre 'la fermeture' { -not (Get-Process charmap -ErrorAction SilentlyContinue) } | Out-Null
}
Etape 'Un outil web' {
  Cliquer 'Claude'
  Attendre 'la fenêtre de Claude' { (Devant) -like '*Claude*' } 60 | Out-Null
  $h = [Essai.Win]::GetForegroundWindow()
  Attendre 'le plein écran' { [Essai.Win]::IsZoomed($h) } | Out-Null
  Start-Sleep 2
  Photo 'claude'
  Relancer
  Cliquer 'Claude'
  Attendre 'la même fenêtre' { [Essai.Win]::GetForegroundWindow() -eq $h } | Out-Null
  Relancer
  Cliquer (Attendre 'onglet Ouvert' { Bouton '^Ouvert \(' }).Current.Name
  Photo 'ouvert-claude'
  Cliquer 'Fermer Claude'
  Attendre 'la fermeture' { (Titre $h) -eq '' } | Out-Null
}
Etape 'Modifier un bouton' {
  Cliquer 'Essai Steam' -Droit
  Attendre 'la question' { Element 'Enregistrer' 'Button' } | Out-Null
  Photo 'modifier'
  Taper '{ESC}'
  Exiger (-not (Element 'Enregistrer' 'Button')) 'Échap ne ferme pas'
}
Etape 'Fichiers et photos' {
  Cliquer 'Fichiers'
  Attendre 'une photo' { Element 'Essai 1.jpg' 'Button' } | Out-Null
  Start-Sleep 3
  Photo 'fichiers'
  Cliquer 'Debout.jpg'
  Start-Sleep 1
  Photo 'photo-debout'
  Taper '{RIGHT}'
  Start-Sleep 1
  Photo 'photo-suivante'
  Taper '{ESC}'
  Cliquer 'Vacances'
  Attendre 'la plage' { Element 'Plage.jpg' 'Button' } | Out-Null
  Taper '{ESC}'
  Attendre 'le retour' { Element 'Debout.jpg' 'Button' } | Out-Null
}
Etape 'Dossier partagé' {
  Cliquer 'Fichiers'
  Cliquer 'Ajouter un endroit'
  Attendre 'la question de l''adresse' { Element 'Parcourir' 'Button' } | Out-Null
  Taper 'Le Grenier{TAB}'
  Taper 'localhost/grenier-essai'
  Photo 'ajouter-endroit'
  Cliquer 'Ajouter'
  Attendre 'le contenu du partage' { Element 'bonjour.txt' 'Button' } | Out-Null
  Start-Sleep 1
  Photo 'grenier'
  Cliquer 'Autres actions'
  Cliquer 'Nouveau dossier'
  Attendre 'la question du nom' { Element 'Créer' 'Button' } | Out-Null
  Taper 'Noël 2026{ENTER}'
  Attendre 'le nouveau dossier' { Element 'Noël 2026' 'Button' } | Out-Null
  Exiger (Test-Path "$env:TANIERE_ESSAIS\partage\Noël 2026") 'dossier non créé'
  Cliquer 'Choisir'
  Cliquer 'bonjour.txt'
  Cliquer 'Copier vers…'
  Attendre 'la question' { Element 'Un autre dossier' 'Button' } | Out-Null
  Cliquer 'Documents'
  Attendre 'la copie' { Test-Path ([Environment]::GetFolderPath('MyDocuments') + '\bonjour.txt') } | Out-Null
  Photo 'copie'
}
Etape 'Alléger' {
  Cliquer 'Alléger'; Start-Sleep 1; Photo 'alleger-allumage'
  Cliquer 'En ce moment'; Attendre 'la liste' { Element 'Laissés tranquilles' } | Out-Null; Start-Sleep 1; Photo 'alleger-moment'
  Cliquer 'Avant un jeu'; Start-Sleep 2; Photo 'alleger-jeu'
  Cliquer 'Ménage'; Attendre 'le bilan' { Element 'Nettoyer' 'Button' } 60 | Out-Null; Photo 'alleger-menage'
}
Etape 'Réglages' {
  Cliquer 'Réglages'; Start-Sleep 4; Photo 'reglages-pc'
  Cliquer 'Plus, Texte'; Photo 'reglages-tres-grand'; Cliquer 'Moins, Texte'
}
Etape 'Volet' {
  foreach ($t in 0x11, 0x12, 0x54) { [Essai.Win]::keybd_event($t, 0, 0, 0) }
  foreach ($t in 0x54, 0x12, 0x11) { [Essai.Win]::keybd_event($t, 0, 2, 0) }
  Attendre 'le volet' { Fenetre 'Volet de Tanière' } | Out-Null
  Start-Sleep 1
  Photo 'volet'
  Taper '{ESC}'
  Attendre 'le volet refermé' { $v = Fenetre 'Volet de Tanière'; -not $v -or $v.Current.IsOffscreen } | Out-Null
}
Etape 'Installer' {
  Cliquer 'Réglages'
  Cliquer 'Tanière'
  Photo 'reglages-taniere'
  Cliquer 'Installer sur ce PC'
  Attendre 'la version installée' { $p = Taniere; $p.Count -eq 1 -and $p[0].Path -eq $installee } 40 | Out-Null
  Attendre 'son accueil' { Element 'Essai Steam' 'Button' } | Out-Null
  Start-Sleep 2
  Photo 'installee'
}
Etape 'Légèreté' {
  $p = (Taniere)[0]
  Start-Sleep 5; $p.Refresh(); $avant = $p.CPU
  Start-Sleep 20; $p.Refresh()
  "      Devant : $(Poids) Mo, $([math]::Round($p.CPU - $avant, 2)) s de processeur en 20 s"
  # Le pire cas : des photos regardées juste avant de lancer un jeu.
  Cliquer 'Fichiers'; Start-Sleep 3; Cliquer 'Essai 1.jpg'; Start-Sleep 1; Taper '{ESC}'; Cliquer 'Accueil'
  $photos = Poids
  Start-Process notepad; Start-Sleep 8
  $p.Refresh(); $avant = $p.CPU; Start-Sleep 30; $p.Refresh()
  "      Après des photos : $photos Mo"
  "      Derrière : $(Poids) Mo ($([int]($p.PrivateMemorySize64/1MB)) réservés, $($p.Threads.Count) fils), $([math]::Round($p.CPU - $avant, 2)) s de processeur en 30 s"
  Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process
  Exiger ($p.PrivateMemorySize64 -lt 200MB) 'trop lourde'
}
Copy-Item "$donnees\journal.txt" "$Photos\journal.txt" -ErrorAction SilentlyContinue # la désinstallation l'efface
Etape 'Désinstaller' {
  Cliquer 'Réglages'
  Cliquer 'Tanière'
  Cliquer 'Désinstaller Tanière'
  Attendre 'la petite fenêtre' { Fenetre 'Désinstaller Tanière' } | Out-Null
  Start-Sleep 1
  Photo 'desinstaller'
  Cliquer 'Désinstaller' 'Désinstaller Tanière'
  Attendre 'la fin' { Element 'Fermer' 'Button' 'Désinstaller Tanière' } | Out-Null
  Photo 'desinstallee'
  Cliquer 'Fermer' 'Désinstaller Tanière'
  Exiger (-not (Test-Path $installee)) 'le programme est encore là'
  Exiger (-not (Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Taniere')) 'la fiche est encore là'
  $reste = @(Get-ChildItem $donnees -Recurse -File -ErrorAction SilentlyContinue)
  Exiger ($reste.Count -eq 0) "il reste : $($reste.FullName -join ', ')"
}
Get-Process Taniere -ErrorAction SilentlyContinue | Stop-Process
# Windows redonne vite le numéro d'un programme fermé à un autre : on suit donc les numéros dans l'ordre des lancements.
$departs = @(foreach ($e in Get-Event -SourceIdentifier Departs) {
  $d = $e.SourceEventArgs.NewEvent
  [pscustomobject]@{ Nom = $d.ProcessName; Numero = [int]$d.ProcessID; De = [int]$d.ParentProcessID; Parent = [string]$noms[[int]$d.ParentProcessID]; Heure = [DateTime]::FromFileTime([long]$d.TIME_CREATED).ToString('HH:mm:ss.fff') }
  $noms[[int]$d.ProcessID] = $d.ProcessName
})
Etape 'Rien lancé en cachette' {
  Exiger ($departs.Count -gt 20) "Windows n'a noté que $($departs.Count) lancements"
  $elle = @($departs | Where-Object Parent -like 'Taniere*')
  "      Lancés par Tanière : $(($elle | Group-Object Nom | ForEach-Object { "$($_.Name) x$($_.Count)" }) -join ', ')"
  $repris = @($departs | Where-Object { $_.Parent -notlike 'Taniere*' -and $noms[$_.De] -like 'Taniere*' })
  foreach ($r in $repris) { "      $($r.Heure) $($r.Nom), lancé par $($r.Parent) dont le numéro $($r.De) a ensuite été donné à Tanière" }
  $departs | Where-Object Nom -eq 'wsl.exe' | Group-Object Parent | ForEach-Object { "      wsl.exe x$($_.Count) : lancé par $($_.Name)" }
  $surprise = @($elle | Where-Object Nom -notin 'Taniere.exe', 'charmap.exe', 'chrome.exe', 'msedge.exe')
  foreach ($x in $surprise) { "      $($x.Heure) $($x.Nom) n° $($x.Numero), lancé par $($x.Parent) n° $($x.De)" }
  Exiger ($surprise.Count -eq 0) "inattendu : $($surprise.Nom -join ', ')"
}
foreach ($j in "$Photos\journal.txt", "$donnees\journal.txt") { if (Test-Path $j) { '--- journal'; Get-Content $j -Encoding UTF8 } }
if ($script:rates) { exit 1 }
