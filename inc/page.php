<?php
defined('ABSPATH') || exit;

/* Sert l'appli sur /travaux/, sans passer par le thème du site. */
function travaux_url(string $suite = ''): string { return home_url('/' . TRAVAUX_CHEMIN . '/' . $suite); }

add_action('init', function () {
    $base = rtrim((string) wp_parse_url(home_url(), PHP_URL_PATH), '/') . '/' . TRAVAUX_CHEMIN;
    $chemin = (string) wp_parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
    if ($chemin === $base) { wp_safe_redirect(travaux_url(), 301); exit; }
    if (str_starts_with($chemin, "$base/")) travaux_page(substr($chemin, strlen($base) + 1));
}, 1);

function travaux_page(string $f): never {
    header('X-Robots-Tag: noindex, nofollow');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    if ($f === 'api') travaux_porte();
    header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    $types = ['' => 'text/html', 'appli.js' => 'text/javascript', 'appli.css' => 'text/css', 'manifeste.webmanifest' => 'application/manifest+json', 'police.woff2' => 'font/woff2', 'icone.svg' => 'image/svg+xml', 'icone-192.png' => 'image/png', 'icone-512.png' => 'image/png'];
    if (!isset($types[$f])) { wp_safe_redirect(travaux_url(), 302); exit; }
    status_header(200);
    header('Content-Type: ' . $types[$f] . (str_starts_with($types[$f], 'text/') ? '; charset=utf-8' : ''));
    header('Cache-Control: ' . ($f === '' ? 'no-store' : (isset($_GET['v']) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600')));
    $contenu = (string) file_get_contents(dirname(__DIR__) . '/appli/' . ($f ?: 'index.html'));
    echo $f === '' ? str_replace('{v}', TRAVAUX_VERSION, $contenu) : $contenu;
    exit;
}
