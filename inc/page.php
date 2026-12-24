<?php
defined('ABSPATH') || exit;

/* Sert l'appli sur /tirelire/, sans passer par le thème du site. */
/* L'empreinte de la clé qui signe l'appli Android (dossier android/) : Android vérifie ici que l'appli et le site vont ensemble. */
const TIRELIRE_ANDROID = ['fr.lesminismonstres.tirelire', '08:D3:10:CC:C2:57:88:D5:40:3C:AF:F6:1C:76:C5:BA:F5:2E:A8:3C:E6:D4:31:23:FD:20:D2:85:51:D7:CD:D7'];

function tirelire_url(string $suite = ''): string { return home_url('/' . TIRELIRE_CHEMIN . '/' . $suite); }

add_action('init', function () {
    $base = rtrim((string) wp_parse_url(home_url(), PHP_URL_PATH), '/') . '/' . TIRELIRE_CHEMIN;
    $chemin = (string) wp_parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
    if ($chemin === '/.well-known/assetlinks.json') {
        status_header(200);
        header('Content-Type: application/json');
        header('Cache-Control: public, max-age=3600');
        echo wp_json_encode([['relation' => ['delegate_permission/common.handle_all_urls'], 'target' => ['namespace' => 'android_app', 'package_name' => TIRELIRE_ANDROID[0], 'sha256_cert_fingerprints' => [TIRELIRE_ANDROID[1]]]]], JSON_UNESCAPED_SLASHES);
        exit;
    }
    if ($chemin === $base) { wp_safe_redirect(tirelire_url(), 301); exit; }
    if (str_starts_with($chemin, "$base/")) tirelire_page(substr($chemin, strlen($base) + 1));
}, 1);

function tirelire_page(string $f): never {
    $types = ['' => 'text/html', 'appli.js' => 'text/javascript', 'plan.js' => 'text/javascript', 'age.js' => 'text/javascript', 'appli.css' => 'text/css', 'manifeste.webmanifest' => 'application/manifest+json', 'police.woff2' => 'font/woff2', 'icone.svg' => 'image/svg+xml', 'icone-192.png' => 'image/png', 'icone-512.png' => 'image/png', 'tirelire.apk' => 'application/vnd.android.package-archive'];
    header('X-Robots-Tag: noindex, nofollow');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (isset($types[$f])) {
        $chemin = dirname(__DIR__) . '/appli/' . ($f ?: 'index.html');
        header('Content-Type: ' . $types[$f] . (str_starts_with($types[$f], 'text/') ? '; charset=utf-8' : ''));
        header('Cache-Control: ' . ($f === '' ? 'no-store' : (isset($_GET['v']) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600')));
        if ($f === 'tirelire.apk') { header('Content-Disposition: attachment; filename="tirelire.apk"'); header('Content-Length: ' . filesize($chemin)); }
        status_header(200);
        echo $f === '' ? str_replace('{v}', TIRELIRE_VERSION, (string) file_get_contents($chemin)) : file_get_contents($chemin);
        exit;
    }
    header('Cache-Control: no-store');
    if ($f === 'retour') {
        $t = fn($k) => is_string($_GET[$k] ?? null) ? wp_unslash($_GET[$k]) : '';
        try {
            tirelire_banque_conclure($t('state'), $t('code'));
            tirelire_message('C’est relié', 'Ta banque a donné son accord, en lecture seule. Retourne dans Tirelire pour voir tes abonnements.', 200, '#banque-reliee');
        } catch (Tirelire_Refus $e) {
            tirelire_message('Pas encore relié', $e->getMessage(), 400, '#reglages');
        }
    }
    if ($f === 'confidentialite') tirelire_message('Confidentialité et conditions', [
        'Tirelire est une application privée, utilisée par une seule famille pour suivre ses propres abonnements. Elle n’est ouverte à personne d’autre et ne vend rien.',
        'Elle lit les comptes de la famille en lecture seule, avec l’accord donné chez la banque. Elle ne peut faire aucun virement.',
        'Les données sont chiffrées sur le serveur du site, gardées 14 mois au plus, et ne sont transmises à aucun annonceur. La famille se sert aussi d’un assistant (Claude, d’Anthropic) pour analyser ses abonnements.',
        'L’accès se coupe à tout moment dans les réglages de l’application, ou dans l’espace de la banque.',
    ], 200);
    tirelire_message('Page introuvable', 'Il n’y a rien ici.', 404);
}

function tirelire_message(string $titre, string|array $textes, int $code, string $ancre = ''): never {
    status_header($code);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . esc_html($titre) . '</title><link rel="stylesheet" href="' . esc_url(tirelire_url('appli.css?v=' . TIRELIRE_VERSION)) . '"><body class="seul"><main class="message"><img src="' . esc_url(tirelire_url('icone.svg')) . '" alt="" width="88" height="88"><h1>' . esc_html($titre) . '</h1>';
    foreach ((array) $textes as $t) echo '<p>' . esc_html($t) . '</p>';
    if ($ancre) echo '<p><a class="bouton" href="' . esc_url(tirelire_url($ancre)) . '">Ouvrir Tirelire</a></p>';
    echo '</main></body></html>';
    exit;
}
