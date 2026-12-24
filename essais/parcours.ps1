# Se sert de la vraie Tanière comme une personne : souris, clavier, et l'écran pris en photo à chaque étape.
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Photos)
. "$PSScriptRoot\outils.ps1"
# Chaque étape part de Tanière devant, pour que la panne d'une étape n'en entraîne pas d'autres.
function Partir { if (Taniere) { Relancer } }

if (Test-Path $donnees) { Remove-Item $donnees -Recurse -Force }
# Le programme livré, avec au bout le lien de Filou, comme celui que reçoit la famille. Ici, il mène à un faux site sur cette machine.
$avecLien = "$env:RUNNER_TEMP\avec-lien\Taniere.exe"
New-Item -ItemType Directory -Force (Split-Path $avecLien) | Out-Null
Copy-Item $Exe $avecLien -Force
[IO.File]::AppendAllText($avecLien, 'TANIERE-FILOU:' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('http://localhost:8125/question|cle-essai')) + ':FIN')
$Exe = $avecLien
$site = Start-Job {
  $s = New-Object Net.HttpListener
  $s.Prefixes.Add('http://localhost:8125/')
  $s.Start()
  while ($true) {
    $c = $s.GetContext()
    "$($c.Request.Headers['X-Taniere']) $((New-Object IO.StreamReader $c.Request.InputStream, ([Text.Encoding]::UTF8)).ReadToEnd())"
    Start-Sleep 1 # le temps de voir Filou réfléchir
    $o = [Text.Encoding]::UTF8.GetBytes('{"reponse":"Le soleil envoie toutes les couleurs. En traversant le ciel, le bleu part dans tous les sens : on le voit partout.","gestes":["page:fichiers"]}')
    $c.Response.ContentType = 'application/json; charset=utf-8'
    $c.Response.OutputStream.Write($o, 0, $o.Length)
    $c.Response.Close()
  }
}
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
  if ((Devant) -ne 'Tanière') { "      Devant au départ : $(Devant)"; Revenir; Start-Sleep 1 }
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
  # La fenêtre « wsl » de la machine peut prendre les lettres à la place de Tanière : on les retape alors, comme une personne.
  Attendre 'la recherche' { Taper '{ESC}'; Taper 'char'; Taper 'act'; Start-Sleep 1; Element 'Chercher sur internet : charact' 'Button' } 60 | Out-Null
  Photo 'recherche'
  Taper '{ENTER}'
  # Sa fenêtre peut venir bien après : si l'on revient avant elle, elle passe par-dessus Tanière.
  Attendre 'la table des caractères' { Get-Process charmap -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 } 40 | Out-Null
  Start-Sleep 1
  Photo 'charmap-devant'
  Relancer
  Exiger ((Taniere).Count -eq 1) 'deux Tanière à la fois'
}
Etape 'Ouvert et fermer' {
  # La fenêtre « wsl » de la machine peut surgir juste au moment du clic, et le prendre pour elle : on clique alors de nouveau.
  $croix = Attendre 'la croix' { Cliquer (Attendre 'onglet Ouvert' { Bouton '^Ouvert \(' }).Current.Name; Bouton '^Fermer (Character Map|Table des)' } 60
  Photo 'ouvert'
  Cliquer $croix.Current.Name
  Attendre 'la fermeture' { -not (Get-Process charmap -ErrorAction SilentlyContinue) } | Out-Null
}
Etape 'Un outil web' {
  Cliquer 'Claude'
  Attendre 'la fenêtre de Claude' { Reduire-Intrus -Laisser; (Devant) -like '*Claude*' } 60 | Out-Null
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
# Le volet se cache dès qu'une autre fenêtre passe devant, même la fenêtre « wsl » de la machine : on le rappelle.
function Cliquer-Croix([switch]$Double) {
  foreach ($essai in 1..3) {
    try {
      $c = Attendre 'la croix du jeu' { if (-not (Fenetre 'Volet de Tanière')) { Reduire-Intrus; Volet }; Bouton '^Fermer Essai' 'Volet de Tanière' }
      Cliquer $c.Current.Name 'Volet de Tanière' -Double:$Double
      return
    }
    catch { if ($essai -eq 3) { throw }; "      Volet à rappeler : $($_.Exception.Message)" }
  }
}
# Avec beaucoup de jeux, la rangée dépasse de l'écran : on clique sur sa flèche, comme une personne, jusqu'à voir celui qu'on cherche.
function Montrer($nom) {
  $large = [Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
  foreach ($fois in 1..6) {
    $c = (Attendre "« $nom »" { Element $nom 'Button' }).Current.BoundingRectangle
    if ($c.Width -gt 0 -and $c.Left -ge 0 -and $c.Right -le $large) { return }
    Cliquer $(if ($c.Left -lt 0) { "Jeux d$([char]0x2019)avant" } else { 'Jeux suivants' })
  }
  throw "« $nom » reste hors de l'écran"
}
Etape 'Un jeu, d''un double-clic' {
  Montrer 'Essai GOG'
  Photo 'rangee'
  Verrou 200000
  try {
    Cliquer 'Essai GOG' -Double
    Attendre 'le jeu devant Tanière' { Reduire-Intrus -Laisser; (Devant) -eq 'jeu-essai' } 40 | Out-Null
  }
  finally { Verrou 0 }
  Start-Sleep 1
  Exiger (@(Get-Process jeu-essai).Count -eq 1) 'le jeu est ouvert deux fois'
  # Une partie ne doit pas se perdre pour un clic de trop.
  Cliquer-Croix -Double
  Start-Sleep 1
  Photo 'jeu-et-volet'
  Exiger (Get-Process jeu-essai -ErrorAction SilentlyContinue) 'un double-clic a suffi pour fermer le jeu'
  # Un clic de plus suffit ; deux si le volet a été rappelé entre-temps, car il repose alors sa question.
  foreach ($fois in 1, 2) { if (Get-Process jeu-essai -ErrorAction SilentlyContinue) { Cliquer-Croix; Start-Sleep 2 } }
  Exiger (-not (Get-Process jeu-essai -ErrorAction SilentlyContinue)) 'le jeu ne se ferme pas'
}
$lent = "Programme d$([char]0x2019)essai" # le bouton de VieuxJeu.exe, qui met cinq secondes à montrer sa fenêtre
Etape 'Un jeu lent, et un clic de trop' {
  Montrer $lent
  Verrou 200000
  try {
    Cliquer $lent
    Start-Sleep 1
    Cliquer $lent # la personne s'impatiente : Windows ne laisse alors plus le jeu passer devant de lui-même
    Photo 'jeu-lent'
    Attendre 'le jeu devant Tanière' { Reduire-Intrus -Laisser; (Devant) -eq 'VieuxJeu' } 60 | Out-Null
  }
  finally { Verrou 0 }
  Photo 'jeu-lent-devant'
  Exiger (@(Get-Process VieuxJeu).Count -eq 1) 'le jeu est ouvert deux fois'
  # Revenue dans Tanière, la personne y reste : le jeu ne repasse pas devant tout seul.
  Start-Sleep 1 # elle l'a vu arriver avant d'en revenir
  Relancer
  Start-Sleep 4
  Exiger ((Devant) -like '*Tanière*') 'le jeu repasse devant'
  Get-Process VieuxJeu | ForEach-Object { $_.CloseMainWindow() } | Out-Null
  Attendre 'le jeu fermé' { -not (Get-Process VieuxJeu -ErrorAction SilentlyContinue) } | Out-Null
}
# Le vrai chemin de Dofus : son lanceur se montre, et le jeu ne vient que douze secondes après.
Etape 'Un lanceur, puis son jeu' {
  Montrer 'Dofus'
  Verrou 200000
  try {
    Cliquer 'Dofus' -Double
    Attendre 'le lanceur devant' { Reduire-Intrus -Laisser; (Devant) -eq 'Ankama Launcher' } 40 | Out-Null
    Start-Sleep 1
    # La personne range le lanceur, qui prépare encore le jeu. Elle revoit Tanière : c'est là que le jeu doit arriver.
    [Essai.Win]::ShowWindowAsync([Essai.Win]::GetForegroundWindow(), 6) | Out-Null
    Attendre 'Tanière, une fois le lanceur rangé' { Reduire-Intrus; (Devant) -eq 'Tanière' } | Out-Null
    Attendre 'le jeu devant Tanière' { Reduire-Intrus; (Devant) -eq 'Dofus' } 40 | Out-Null
  }
  finally { Verrou 0 }
  Photo 'lanceur-puis-jeu'
  Start-Sleep 11 # Tanière regarde ce qui tourne toutes les dix secondes : elle a vu la partie commencer
  Get-Process Dofus | ForEach-Object { $_.CloseMainWindow() } | Out-Null
  Attendre 'le jeu fermé' { -not (Get-Process Dofus -ErrorAction SilentlyContinue) } | Out-Null
  # Le lanceur est resté ouvert : la fois d'après, c'est une nouvelle partie, à préparer comme la première.
  Relancer
  Montrer 'Dofus'
  Cliquer 'Dofus'
  Photo 'lanceur-reste'
  Exiger (-not (Element 'Reprendre' 'Text')) 'le lanceur resté ouvert passe pour le jeu'
  Cliquer 'Jouer à Dofus'
  Attendre 'la nouvelle partie' { Element 'Ouverture de Dofus' 'Text' } 5 | Out-Null
  Attendre 'le lanceur, de nouveau devant' { Reduire-Intrus -Laisser; (Devant) -eq 'Ankama Launcher' } | Out-Null
  Get-Process 'Ankama Launcher' | ForEach-Object { $_.CloseMainWindow() } | Out-Null
}
Etape 'Passer par Windows' {
  Montrer $lent
  Cliquer $lent -Droit
  Cliquer 'Passer par Windows'
  Photo 'passer-par-windows'
  Cliquer 'Enregistrer'
  Montrer $lent
  $t = (Taniere)[0].MainWindowHandle
  Verrou 200000
  try {
    Cliquer $lent -Double
    Attendre 'Tanière qui s''efface' { [Essai.Win]::IsIconic($t) } 40 | Out-Null
    # Elle attend le jeu avant de s'effacer : sinon Windows mettrait une autre fenêtre devant, et le jeu derrière.
    Attendre 'le jeu devant' { Reduire-Intrus -Laisser; (Devant) -eq 'VieuxJeu' } | Out-Null
  }
  finally { Verrou 0 }
  Start-Sleep 1
  Photo 'par-windows'
  # Pendant le jeu, la personne va voir autre chose un moment, puis revient jouer.
  $jeu = (Get-Process VieuxJeu).MainWindowHandle
  Start-Process charmap
  $autre = (Attendre 'autre chose' { Get-Process charmap -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 } 40).MainWindowHandle
  [Essai.Win]::SetForegroundWindow($autre) | Out-Null
  Start-Sleep 12
  "      Pendant le jeu, devant : $(Devant)"
  [Essai.Win]::SetForegroundWindow($jeu) | Out-Null
  Start-Sleep 12
  Reduire-Intrus -Laisser
  Verrou 200000
  try {
    # Le jeu se ferme comme d'habitude : par un clic sur sa croix.
    $r = (Fenetre 'VieuxJeu').Current.BoundingRectangle
    [Essai.Win]::SetCursorPos([int]$r.Right - 24, [int]$r.Top + 16) | Out-Null
    [Essai.Win]::mouse_event(2, 0, 0, 0, 0); Start-Sleep -Milliseconds 40; [Essai.Win]::mouse_event(4, 0, 0, 0, 0)
    Attendre 'le jeu fermé' { -not (Get-Process VieuxJeu -ErrorAction SilentlyContinue) } | Out-Null
    $fin = Get-Date
    Start-Sleep 1
    "      Le jeu fermé, devant : $(Devant)"
    Attendre 'Tanière qui revient' { Reduire-Intrus -Laisser; (Devant) -eq 'Tanière' } 90 | Out-Null
    "      Revenue $([int]((Get-Date) - $fin).TotalSeconds) s après la fin du jeu"
  }
  finally { Verrou 0; Get-Process charmap -ErrorAction SilentlyContinue | Stop-Process }
  Start-Sleep 1
  Photo 'revenue'
}
Etape 'Applis' {
  Cliquer 'Applis'
  Attendre 'les applis' { Element 'Installer une appli' 'Button' } | Out-Null
  Start-Sleep 3
  Photo 'applis'
  Taper 'char'
  $nom = (Attendre 'la table des caractères' { Bouton '^(Character Map|Table des)' }).Current.Name
  Cliquer $nom -Droit
  Attendre 'ses actions' { Element 'Ouvrir en administrateur' 'Button' } | Out-Null
  Photo 'applis-actions'
  Cliquer (Bouton '^Mettre sur l.accueil, avec les outils$').Current.Name
  Cliquer 'Accueil'
  Attendre 'son bouton sur l''accueil' { Element $nom 'Button' } | Out-Null
}
Etape 'Filou' {
  Taper '{F1}'
  Attendre 'la discussion' { Element 'Envoyer la question' 'Button' } | Out-Null
  Start-Sleep 1
  Photo 'filou'
  # Ce qu'il sait déjà ne part pas sur internet, et son bouton mène au bon endroit.
  Taper 'comment agrandir le texte{ENTER}'
  Cliquer 'Son, lumière, texte'
  Attendre 'le réglage du texte' { Element 'Plus, Texte' 'Button' } | Out-Null
  Start-Sleep 1
  Photo 'filou-montre'
  # Le reste est demandé au site de la famille.
  Cliquer 'Demander à Filou'
  Taper 'pourquoi le ciel est bleu{ENTER}'
  Photo 'filou-cherche'
  Attendre 'la réponse du site' { Element 'Ouvrir mes fichiers' 'Button' } | Out-Null
  Start-Sleep 1
  Photo 'filou-site'
  $recu = @(Receive-Job $site -Keep)
  Exiger ($recu.Count -eq 1 -and $recu[0] -like 'cle-essai *pourquoi le ciel est bleu*') "reçu par le site : $($recu -join ' | ')"
  Cliquer 'Cacher Filou'
  Attendre 'la bulle partie' { -not (Element 'Demander à Filou' 'Button') } | Out-Null
  Photo 'filou-cache'
  Taper '{F1}'
  Attendre 'son retour' { Element 'Envoyer la question' 'Button' } | Out-Null
  Taper '{ESC}'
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
  # Le deuxième clic tombe sur la première photo du dossier qui vient de s'ouvrir.
  Cliquer 'Téléphone' -Double
  Attendre 'les photos du téléphone' { Bouton '^IMG_' } | Out-Null
  Start-Sleep 1
  Photo 'double-clic'
  Exiger (-not (Element 'Fermer la photo' 'Button')) 'le double-clic a ouvert le dossier, puis une photo'
}
Etape 'Glisser, jeter, annuler' {
  # Pas « $photos » : c'est déjà, à une majuscule près, le dossier où l'essai range ses captures.
  $images = [Environment]::GetFolderPath('MyPictures')
  $ici = "$images\Essai 1.jpg"; $la = "$images\Vacances\Essai 1.jpg"
  Cliquer 'Fichiers'
  Cliquer 'Photos'
  Glisser 'Essai 1.jpg' 'Vacances' 'glisser'
  Attendre 'la photo dans le dossier' { (Test-Path $la) -and -not (Test-Path $ici) } | Out-Null
  Attendre 'le bouton pour annuler' { Element 'Annuler ce geste' 'Button' } | Out-Null
  Photo 'glisse'
  Exiger (-not (Element 'Fermer la photo' 'Button')) 'glisser la photo l''a aussi ouverte'
  Taper '^z'
  Attendre 'la photo revenue' { (Test-Path $ici) -and -not (Test-Path $la) } | Out-Null
  Cliquer 'Essai 1.jpg' -Droit
  Photo 'clic-droit'
  Cliquer 'Supprimer'
  Cliquer 'Supprimer'
  Attendre 'la photo jetée' { -not (Test-Path $ici) } | Out-Null
  Cliquer 'Annuler ce geste'
  Attendre 'la photo ressortie de la corbeille' { Test-Path $ici } | Out-Null
  Attendre 'la photo à l''écran' { Element 'Essai 1.jpg' 'Button' } | Out-Null
  # Sur la corbeille, le lâcher pose la même question que le bouton « Supprimer ».
  Glisser 'Essai 1.jpg' 'Corbeille'
  Attendre 'la question' { Element 'Supprimer' 'Button' } | Out-Null
  Cliquer 'Annuler'
  Exiger (Test-Path $ici) 'la photo est partie sans attendre la réponse'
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
  Cliquer 'bonjour.txt' -Double
  Attendre 'le Bloc-notes' { Reduire-Intrus -Laisser; (Devant) -like '*bonjour*' } 60 | Out-Null
  Start-Sleep 1
  Photo 'bloc-notes'
  Get-Process notepad | Stop-Process
  Cliquer 'Autres actions'
  Cliquer 'Nouveau dossier'
  Attendre 'la question du nom' { Element 'Créer' 'Button' } | Out-Null
  Taper 'Noël 2026{ENTER}'
  Attendre 'le nouveau dossier' { Element 'Noël 2026' 'Button' } | Out-Null
  Exiger (Test-Path "$env:TANIERE_ESSAIS\partage\Noël 2026") 'dossier non créé'
  Cliquer 'Choisir'
  Cliquer 'bonjour.txt' -Double # choisi une fois, pas choisi puis laissé
  Cliquer 'Copier vers…'
  Attendre 'la question' { Element 'Un autre dossier' 'Button' } | Out-Null
  Cliquer 'Documents'
  Attendre 'la copie' { Test-Path ([Environment]::GetFolderPath('MyDocuments') + '\bonjour.txt') } | Out-Null
  Photo 'copie'
}
Etape 'Calendrier et notifications' {
  Cliquer 'Date et calendrier'
  Attendre 'le mois' { Element 'Notifications' 'Button' } | Out-Null
  Photo 'calendrier'
  Cliquer 'Notifications'
  Start-Sleep 2
  "      Après « Notifications », devant : $(Devant)" | Out-Host
  Photo 'notifications'
  Touche 0x1B; Start-Sleep 1
  Revenir
  Exiger (-not (Element 'Notifications' 'Button')) 'le calendrier est resté ouvert'
}
Etape 'Alléger' {
  Cliquer 'Alléger'; Start-Sleep 1; Photo 'alleger-allumage'
  Cliquer 'En ce moment'; Attendre 'la liste' { Element 'Laissés tranquilles' } | Out-Null; Start-Sleep 1; Photo 'alleger-moment'
  Cliquer 'Avant un jeu'; Start-Sleep 2; Photo 'alleger-jeu'
  Cliquer 'Ménage'; Attendre 'le bilan' { Element 'Nettoyer' 'Button' } 60 | Out-Null; Photo 'alleger-menage'
}
# Ouvert depuis Windows, puis repris d'ici : Tanière le suit comme s'il venait d'elle, et revient quand il se ferme.
# Bien après « Passer par Windows » : elle suit encore un jeu quarante-cinq secondes après sa fermeture, et l'essai ne prouverait rien.
Etape 'Reprendre un jeu ouvert depuis Windows' {
  Start-Process 'C:\Vieux jeu\VieuxJeu.exe'
  Attendre 'la fenêtre du jeu' { Get-Process VieuxJeu -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 } 40 | Out-Null
  Start-Sleep 1
  Relancer
  Montrer $lent
  $t = (Taniere)[0].MainWindowHandle
  Cliquer $lent -Double
  Attendre 'Tanière qui s''efface' { [Essai.Win]::IsIconic($t) } 40 | Out-Null
  Attendre 'le jeu devant' { Reduire-Intrus -Laisser; (Devant) -eq 'VieuxJeu' } | Out-Null
  Exiger (@(Get-Process VieuxJeu).Count -eq 1) 'le jeu est ouvert deux fois'
  Start-Sleep 12 # Tanière regarde ce qui tourne toutes les dix secondes
  Get-Process VieuxJeu | ForEach-Object { $_.CloseMainWindow() } | Out-Null
  Attendre 'Tanière qui revient' { Reduire-Intrus -Laisser; (Devant) -eq 'Tanière' } 40 | Out-Null
}
Etape 'Réglages' {
  Cliquer 'Réglages'; Start-Sleep 4; Photo 'reglages-pc'
  Cliquer 'Plus, Texte'; Photo 'reglages-tres-grand'; Cliquer 'Moins, Texte'
}
Etape 'Volet' {
  Volet
  Photo 'volet'
  Cliquer 'Demander à Filou' 'Volet de Tanière'
  Attendre 'Filou dans le volet' { Element 'Envoyer la question' 'Button' 'Volet de Tanière' } | Out-Null
  Start-Sleep 1
  Photo 'volet-filou'
  Cliquer 'Retour' 'Volet de Tanière'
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
  Exiger ((Get-FileHash $installee).Hash -eq (Get-FileHash $Exe).Hash) 'la version installée n''est pas la même : le lien de Filou est perdu'
}
Etape 'Ouvertures' {
  foreach ($fois in 1..5) {
    (Taniere)[0].CloseMainWindow() | Out-Null
    Attendre 'la fermeture' { -not (Get-Process Taniere -ErrorAction SilentlyContinue) } | Out-Null
    Start-Process $installee
    Attendre 'son retour' { Element 'Essai Steam' 'Button' } 40 | Out-Null
    Start-Sleep 1
  }
  Get-Content "$donnees\journal.txt" -Encoding UTF8 | Where-Object { $_ -match 'cran en ([\d,.]+) s, dont ([\d,.]+)' } | Select-Object -Last 5 | ForEach-Object { "      Ouverte en $($Matches[1]) s, dont $($Matches[2]) s avant de commencer" }
}
Etape 'Légèreté' {
  $p = (Taniere)[0]
  Start-Sleep 5; $p.Refresh(); $avant = $p.CPU
  Start-Sleep 20; $p.Refresh()
  "      Devant : $(Poids) Mo, $([math]::Round($p.CPU - $avant, 2)) s de processeur en 20 s"
  # Le pire cas : des photos regardées juste avant de lancer un jeu.
  Cliquer 'Fichiers'; Start-Sleep 3; Cliquer 'Essai 1.jpg'; Start-Sleep 1; Taper '{ESC}'; Cliquer 'Accueil'
  $charge = Poids
  Start-Process notepad; Start-Sleep 8
  $p.Refresh(); $avant = $p.CPU; Start-Sleep 30; $p.Refresh()
  "      Après des photos : $charge Mo"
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
# Le faux site attend toujours une demande : l'arrêter peut traîner, et cela ne dit rien de Tanière.
"      Reçu par le faux site : $(@(Receive-Job $site -ErrorAction SilentlyContinue) -join ' | ')"
Stop-Job $site -ErrorAction SilentlyContinue
# Windows redonne vite le numéro d'un programme fermé à un autre : on suit donc les numéros dans l'ordre des lancements.
$departs = @(foreach ($e in (Get-Event -SourceIdentifier Departs | Sort-Object { [long]$_.SourceEventArgs.NewEvent.TIME_CREATED })) {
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
  $surprise = @($elle | Where-Object { $_.Nom -notlike 'Ankama Launch*' -and $_.Nom -notin 'Taniere.exe', 'charmap.exe', 'chrome.exe', 'msedge.exe', 'jeu-essai.exe', 'VieuxJeu.exe', 'notepad.exe' })
  foreach ($x in $surprise) { "      $($x.Heure) $($x.Nom) n° $($x.Numero), lancé par $($x.Parent) n° $($x.De)" }
  Exiger ($surprise.Count -eq 0) "inattendu : $($surprise.Nom -join ', ')"
  Exiger (@($elle | Where-Object Nom -eq 'notepad.exe').Count -le 1) 'le double-clic a ouvert le fichier deux fois'
}
foreach ($j in "$Photos\journal.txt", "$donnees\journal.txt") { if (Test-Path $j) { '--- journal'; Get-Content $j -Encoding UTF8 } }
if ($script:rates) { exit 1 }
