# Ce que les essais ont en commun : voir l'écran, cliquer et taper comme une personne. À charger avec un point, après avoir reçu $Exe et $Photos.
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
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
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
  while ((Get-Date) -lt $fin) {
    # Une fenêtre qui se ferme pendant qu'on la lit rend une erreur : on regarde de nouveau.
    try { $r = & $f } catch [Management.Automation.MethodInvocationException] { $r = $null }
    if ($r) { return $r }
    Start-Sleep -Milliseconds 200
  }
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
function Bouton($modele, $titre = 'Tanière') {
  $f = Fenetre $titre
  if ($f) { $f.FindAll('Descendants', (Est ControlType ([Windows.Automation.ControlType]::Button))) | Where-Object { $_.Current.Name -match $modele } | Select-Object -First 1 }
}
function Titre($h) { $t = New-Object Text.StringBuilder 300; [Essai.Win]::GetWindowText($h, $t, 300) | Out-Null; $t.ToString() }
function Devant { Titre ([Essai.Win]::GetForegroundWindow()) }
# La fenêtre qui recevrait le clic à cet endroit de l'écran.
function Dessous([int]$x, [int]$y) { Titre ([Essai.Win]::GetAncestor([Essai.Win]::WindowFromPoint(([long]$y -shl 32) -bor [long]$x), 2)) }
# Un vrai clic de souris au milieu du bouton : s'il est caché par autre chose, l'essai échoue.
# -Double : deux clics rapprochés au même endroit, comme toute la famille ouvre un dossier dans Windows.
function Cliquer($nom, $titre = 'Tanière', $genre = 'Button', [switch]$Droit, [switch]$Double) {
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
  if ($Double) { Start-Sleep -Milliseconds 250; [Essai.Win]::mouse_event($bas, 0, 0, 0, 0); Start-Sleep -Milliseconds 40; [Essai.Win]::mouse_event($haut, 0, 0, 0, 0) }
  Start-Sleep -Milliseconds 600
}
# Prendre un bouton à la souris, le porter jusqu'à un autre, et le lâcher. $photo : l'écran juste avant de lâcher.
function Glisser($de, $vers, $photo) {
  Revenir
  $p = foreach ($n in $de, $vers) {
    $r = Attendre "« $n » à l'écran" { $e = Element $n 'Button'; if ($e -and -not $e.Current.IsOffscreen) { $c = $e.Current.BoundingRectangle; if ($c.Width -gt 0) { $c } } }
    , @([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
  }
  [Essai.Win]::SetCursorPos($p[0][0], $p[0][1]) | Out-Null; Start-Sleep -Milliseconds 120
  [Essai.Win]::mouse_event(2, 0, 0, 0, 0); Start-Sleep -Milliseconds 120
  foreach ($i in 1..15) {
    [Essai.Win]::SetCursorPos([int]($p[0][0] + ($p[1][0] - $p[0][0]) * $i / 15), [int]($p[0][1] + ($p[1][1] - $p[0][1]) * $i / 15)) | Out-Null
    [Essai.Win]::mouse_event(1, 0, 0, 0, 0) # un geste de rien, pour que Windows prévienne la fenêtre survolée
    Start-Sleep -Milliseconds 40
  }
  Start-Sleep -Milliseconds 500
  if ($photo) { Photo $photo }
  [Essai.Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep -Milliseconds 600
}
function Taper($t) { Revenir; [Windows.Forms.SendKeys]::SendWait($t); Start-Sleep -Milliseconds 500 }
function Touche($t) { [Essai.Win]::keybd_event($t, 0, 0, 0); [Essai.Win]::keybd_event($t, 0, 2, 0) }
# Ctrl + Alt + T, depuis n'importe quel logiciel.
function Volet {
  foreach ($t in 0x11, 0x12, 0x54) { [Essai.Win]::keybd_event($t, 0, 0, 0) }
  foreach ($t in 0x54, 0x12, 0x11) { [Essai.Win]::keybd_event($t, 0, 2, 0) }
  Attendre 'le volet' { $v = Fenetre 'Volet de Tanière'; $v -and -not $v.Current.IsOffscreen } | Out-Null
  Start-Sleep 1
}
function Attendre-Devant { Attendre 'Tanière devant' { Ecarter; Reduire-Intrus; (Devant) -like '*Tanière*' } | Out-Null }
# La machine Windows 11 ouvre d'elle-même une fenêtre « wsl » par-dessus tout, n'importe quand : on la réduit et on rend la place.
function Reduire-Intrus([switch]$Laisser) {
  $h = [Essai.Win]::GetForegroundWindow()
  if ((Titre $h) -notlike '*wsl.exe*') { return }
  '      Fenêtre « wsl » de la machine réduite' | Out-Host
  [Essai.Win]::ShowWindowAsync($h, 6) | Out-Null; Start-Sleep -Milliseconds 300
  if ($Laisser) { return } # on attend un autre logiciel que Tanière : Windows remet devant celui qu'elle cachait
  $t = @(Taniere); if ($t.Count) { [Essai.Win]::SetForegroundWindow($t[0].MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 200 }
}
# Ouvrir Tanière une seconde fois ramène la première à son accueil.
function Relancer { Start-Process $Exe -Wait; Attendre-Devant }
function Revenir {
  if ((Devant) -like '*Tanière*') { return }
  $t = @(Attendre 'Tanière' { Taniere })
  Attendre 'Tanière devant' {
    Ecarter; Reduire-Intrus
    if ((Devant) -notlike '*Tanière*') { [Essai.Win]::SetForegroundWindow($t[0].MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 200 }
    (Devant) -like '*Tanière*'
  } | Out-Null
}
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
    Partir
    & $f
    "OK    $nom ($(Poids) Mo)"
  }
  catch { $script:rates++; "RATÉ  $nom : $($_.Exception.Message) (ligne $($_.InvocationInfo.ScriptLineNumber)) ; devant : $(Devant)"; Photo "echec-$nom"; try { if (Taniere) { Taper '{ESC}' } } catch { } }
}

# Windows ne laisse passer devant qu'un programme ouvert d'un vrai clic : 200000 ms sur un PC ordinaire. Ici c'est le script qui l'ouvre : on lève ce verrou.
function Verrou([int]$duree) {
  [Essai.Win]::mouse_event(0, 0, 0, 0, 0) # seul le dernier à avoir fait un geste a le droit d'y toucher
  if (-not [Essai.Win]::SystemParametersInfo(0x2001, 0, [IntPtr]$duree, 0)) { "      Le verrou de Windows n'est pas passé à $duree" | Out-Host }
}
Verrou 0
