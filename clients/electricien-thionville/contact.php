<?php
// Formulaire de contact de Rinaldi Électricité : envoie la demande par e-mail aux Minis Monstres.
header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex, nofollow');
$dest = 'contact@les-minis-monstres.fr';
$json = stripos($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json') !== false;
$fin = function ($ok) use ($json) {
    if ($json) { echo json_encode(['ok' => $ok]); exit; }
    header('Content-Type: text/html; charset=utf-8');
    header('Location: ./' . ($ok ? '?envoye=1' : '?erreur=1') . '#contact', true, 303); exit;
};
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') $fin(false);
if (!empty($_POST['site'])) $fin(true); // robot : on fait semblant
$propre = function ($v, $max) { return mb_substr(trim(str_replace(["\r", "\n"], ' ', (string) $v)), 0, $max); };
$sujets = [
    'devis' => 'Un devis pour des travaux', 'depannage' => 'Un dépannage', 'renovation' => 'Une rénovation électrique',
    'normes' => 'Une mise aux normes', 'tableau' => 'Un tableau électrique', 'borne' => 'Une borne de recharge',
    'domotique' => 'De la domotique', 'eclairage' => 'De l’éclairage', 'interphone' => 'Un interphone ou un visiophone',
    'question' => 'Une question',
];
$sujet = $sujets[$_POST['sujet'] ?? ''] ?? 'Une demande';
$nom = $propre($_POST['nom'] ?? '', 80);
$tel = $propre(preg_replace('/[^0-9+ ().-]/', '', (string) ($_POST['telephone'] ?? '')), 30);
$emailBrut = trim((string) ($_POST['email'] ?? ''));
$email = $emailBrut === '' ? '' : filter_var($emailBrut, FILTER_VALIDATE_EMAIL);
$msg = mb_substr(trim((string) ($_POST['message'] ?? '')), 0, 2000);
if ($nom === '' || $msg === '' || $email === false || ($tel === '' && $email === '')) $fin(false);
$corps = "Demande : $sujet\nNom : $nom\nTéléphone : " . ($tel ?: '-') . "\nE-mail : " . ($email ?: '-') . "\n\n$msg\n\n(Envoyé depuis le site de Rinaldi Électricité)\n";
$entetes = "From: =?UTF-8?B?" . base64_encode('Rinaldi Électricité (site)') . "?= <no-reply@aled08.fr>\r\n";
if ($email) $entetes .= "Reply-To: $email\r\n";
$entetes .= "MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8";
$ok = mail($dest, '=?UTF-8?B?' . base64_encode('Nouvelle demande : ' . $sujet) . '?=', $corps, $entetes);
$fin((bool) $ok);
