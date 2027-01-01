<?php
defined('ABSPATH') || exit;

/* Deux tiroirs, chacun dans une option du site :
 *   acces  : les personnes, leurs appareils, les invitations ;
 *   maison : les pièces, les tâches, le journal, la corbeille, les liens de partage. */
const TRAVAUX_TIROIRS = ['acces', 'maison'];

/** Un refus à montrer tel quel à la personne. $plus part avec la réponse. */
class Travaux_Refus extends Exception {
    public function __construct(string $texte, int $code = 400, public readonly array $plus = []) { parent::__construct($texte, $code); }
}

function travaux_lire(string $tiroir): array {
    global $wpdb;
    $brut = $wpdb->get_var($wpdb->prepare("SELECT option_value FROM $wpdb->options WHERE option_name = %s", "travaux_$tiroir"));
    // Une panne ne doit jamais passer pour un tiroir vide : il serait écrasé à la prochaine écriture.
    if ($brut === null && $wpdb->last_error) throw new Travaux_Refus('Le site ne répond pas bien. Réessaie dans un instant.', 503);
    if ($brut === null) return [];
    $v = json_decode($brut, true);
    if (!is_array($v)) throw new Travaux_Refus('Les données sont illisibles.', 500);
    return $v;
}

function travaux_ecrire(string $tiroir, array $v): void {
    global $wpdb;
    $json = wp_json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $ok = $json === false ? false : $wpdb->query($wpdb->prepare(
        "INSERT INTO $wpdb->options (option_name, option_value, autoload) VALUES (%s, %s, 'no') ON DUPLICATE KEY UPDATE option_value = VALUES(option_value)",
        "travaux_$tiroir", $json));
    if ($ok === false) throw new Travaux_Refus('Impossible d’enregistrer. Réessaie.', 500);
}

/** $f reçoit le tiroir par référence. Le verrou évite que deux téléphones s'écrasent. $apres passe une fois la chose enregistrée, toujours sous verrou. */
function travaux_changer(string $tiroir, callable $f, ?callable $apres = null): mixed {
    global $wpdb;
    $verrou = substr(md5(DB_NAME . $wpdb->prefix), 0, 12) . "_travaux_$tiroir";
    if (!$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 10)', $verrou))) throw new Travaux_Refus('Trop de monde à la fois. Réessaie.', 503);
    try {
        $v = travaux_lire($tiroir);
        $r = $f($v);
        travaux_ecrire($tiroir, $v);
        if ($apres) $apres($v);
        return $r;
    } finally {
        $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $verrou));
    }
}

/* Le signal : un petit fichier public qui ne contient que le numéro de version de la maison. Les téléphones le regardent
 * toutes les 3 secondes et n'appellent WordPress que s'il a changé : l'hébergeur freine vite les appels à PHP venus d'une même box. */
function travaux_signal_fichier(array $m): string { return wp_upload_dir(null, false)['basedir'] . '/travaux/' . ($m['signal'] ?? '') . '.txt'; }

function travaux_signaler(array $m): void {
    $f = travaux_signal_fichier($m);
    // Écrit à côté puis renommé : personne ne lit un fichier à moitié écrit. En cas d'échec, l'appli s'en passe.
    if (!wp_mkdir_p(dirname($f)) || @file_put_contents("$f.tmp", (string) $m['v']) === false || !@rename("$f.tmp", $f)) error_log('Nos travaux : le signal ne s’écrit pas dans ' . dirname($f));
}

function travaux_signal_url(array $m): ?string {
    if (empty($m['signal']) || !is_file(travaux_signal_fichier($m))) return null;
    return wp_parse_url(wp_upload_dir(null, false)['baseurl'], PHP_URL_PATH) . '/travaux/' . $m['signal'] . '.txt';
}

function travaux_tout_effacer(): void {
    global $wpdb;
    $f = travaux_signal_fichier(travaux_lire('maison'));
    if (is_file($f)) { unlink($f); @rmdir(dirname($f)); }
    foreach (TRAVAUX_TIROIRS as $t) $wpdb->delete($wpdb->options, ['option_name' => "travaux_$t"]);
}

function travaux_texte($v, int $max, bool $lignes = false): string {
    if (!is_scalar($v)) return '';
    $s = wp_check_invalid_utf8((string) $v, true);
    $s = $lignes ? preg_replace(['/\r\n?/', '/[^\S\n]+/u', '/\n{3,}/'], ["\n", ' ', "\n\n"], $s) : preg_replace('/\s+/u', ' ', $s);
    return mb_substr(trim((string) $s), 0, $max);
}
/** Un nombre positif, ou null si la case est vide. */
function travaux_nombre($v, float $max): ?float {
    return is_int($v) || is_float($v) ? round(min($max, max(0, $v)), 2) : null;
}
function travaux_id(): string { return bin2hex(random_bytes(5)); }
/** L'identifiant choisi par le téléphone, s'il est bien formé : renvoyer deux fois le même ajout n'ajoute qu'une fois. */
function travaux_cle($v): string { return is_string($v) && preg_match('/^[a-f0-9]{10}$/', $v) ? $v : travaux_id(); }
function travaux_code(): string { return rtrim(strtr(base64_encode(random_bytes(24)), '+/', '-_'), '='); }
