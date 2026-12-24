<?php
defined('ABSPATH') || exit;

/* Le coffre : chaque tiroir est une option chiffrée. La clé vient des clés secrètes de wp-config.php :
 * une copie de la base de données seule ne permet pas de lire les comptes. */
const TIRELIRE_TIROIRS = ['acces', 'maison', 'banque', 'operations', 'conso'];

class Tirelire_Refus extends Exception {}

function tirelire_cle(): string {
    return sodium_crypto_generichash('tirelire|' . wp_salt('auth') . '|' . wp_salt('secure_auth'), '', SODIUM_CRYPTO_SECRETBOX_KEYBYTES);
}
function tirelire_json($v): string { return wp_json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }

function tirelire_lire(string $tiroir): array {
    global $wpdb;
    $brut = $wpdb->get_var($wpdb->prepare("SELECT option_value FROM $wpdb->options WHERE option_name = %s", "tirelire_$tiroir"));
    if ($brut === null) return [];
    $o = base64_decode($brut, true);
    $n = SODIUM_CRYPTO_SECRETBOX_NONCEBYTES;
    $clair = $o !== false && strlen($o) > $n ? sodium_crypto_secretbox_open(substr($o, $n), substr($o, 0, $n), tirelire_cle()) : false;
    // On refuse net : un coffre illisible ne doit jamais être pris pour un coffre vide, sinon il serait écrasé.
    if ($clair === false) throw new Tirelire_Refus('Le coffre est illisible : les clés secrètes du site ont changé.', 500);
    return json_decode($clair, true) ?: [];
}

function tirelire_ecrire(string $tiroir, array $v): void {
    global $wpdb;
    $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    $boite = base64_encode($nonce . sodium_crypto_secretbox(tirelire_json($v), $nonce, tirelire_cle()));
    $ok = $wpdb->query($wpdb->prepare(
        "INSERT INTO $wpdb->options (option_name, option_value, autoload) VALUES (%s, %s, 'no') ON DUPLICATE KEY UPDATE option_value = VALUES(option_value)",
        "tirelire_$tiroir", $boite));
    if ($ok === false) throw new Tirelire_Refus('Impossible d’enregistrer.', 500);
}

/** $f reçoit le tiroir par référence. Un verrou évite que deux téléphones s'écrasent. */
function tirelire_changer(string $tiroir, callable $f) {
    global $wpdb;
    $verrou = substr(md5(DB_NAME . $wpdb->prefix), 0, 12) . "_tirelire_$tiroir";
    if (!$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 15)', $verrou))) throw new Tirelire_Refus('Trop de monde à la fois. Réessaie.', 503);
    try {
        $v = tirelire_lire($tiroir);
        $r = $f($v);
        tirelire_ecrire($tiroir, $v);
        return $r;
    } finally {
        $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $verrou));
    }
}

function tirelire_tout_effacer(): void {
    global $wpdb;
    foreach (TIRELIRE_TIROIRS as $t) $wpdb->delete($wpdb->options, ['option_name' => "tirelire_$t"]);
    delete_transient('tirelire_banques');
    wp_clear_scheduled_hook('tirelire_quotidien');
}

function tirelire_texte($v, int $max): string { return is_scalar($v) ? mb_substr(trim(wp_strip_all_tags((string) $v)), 0, $max) : ''; }
function tirelire_aujourdhui(): string { return (new DateTimeImmutable('now', new DateTimeZone('Europe/Paris')))->format('Y-m-d'); }
function tirelire_date($v): ?string {
    if (!is_string($v) || !preg_match('/^\d{4}-\d\d-\d\d$/', $v)) return null;
    [$a, $m, $j] = array_map('intval', explode('-', $v));
    return checkdate($m, $j, $a) ? $v : null;
}
function tirelire_lien($v): string { $u = is_string($v) ? esc_url_raw($v, ['https']) : ''; return strlen($u) <= 500 ? $u : ''; }
