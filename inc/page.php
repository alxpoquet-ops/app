<?php
defined('ABSPATH') || exit;

/* Sert l'appli sur /travaux/, sans passer par le thème du site. Seuls la page et le manifeste passent par PHP ;
 * le reste (styles, code, police, icônes) est pris directement dans le dossier de l'extension. */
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
    header("Content-Security-Policy: default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    // La page, le manifeste et le service worker passent par PHP (pour y glisser la version et les adresses) ; le reste est pris en direct.
    $types = ['' => 'text/html', 'manifeste.webmanifest' => 'application/manifest+json', 'sw.js' => 'text/javascript'];
    if (!isset($types[$f])) { wp_safe_redirect(travaux_url(), 302); exit; }
    status_header(200);
    header('Content-Type: ' . $types[$f] . '; charset=utf-8');
    header('Cache-Control: ' . match ($f) { '' => 'no-store', 'sw.js' => 'no-cache', default => 'public, max-age=86400' });
    $appli = dirname(__DIR__) . '/appli/';
    $adresse = (string) wp_parse_url(plugins_url('appli/', dirname(__DIR__) . '/travaux.php'), PHP_URL_PATH);
    echo strtr((string) file_get_contents($appli . ($f ?: 'index.html')), ['{v}' => TRAVAUX_VERSION, '{d}' => $adresse]);
    exit;
}
