<?php
/**
 * Plugin Name: Sliménage
 * Description: Garde la partie de l'appli Sliménage et fait répondre son Génie. N'ajoute rien aux pages du site.
 * Version: 1.0.0
 * Requires PHP: 8.1
 * Requires at least: 6.2
 */
defined('ABSPATH') || exit;

/* Une seule porte : POST /wp-json/slimenage/v1/jeu, avec un corps JSON { op, ... }.
 * Les règles du jeu sont dans l'appli. Ici : accès, conflits entre téléphones, notifications et IA.
 * Tout tient dans une option, supprimée avec l'extension. */
const SLIM_OPTION = 'slimenage_maison';
const SLIM_EMPREINTE_APPLI = '__EMPREINTE__'; // SHA-256 de la clé de l'appli : sans elle, personne ne crée de maison
const SLIM_DEMANDES_JOUR = 12;
const SLIM_TAILLE_MAX = 600000;

class Slim_Refus extends Exception {}

add_action('rest_api_init', function () {
    register_rest_route('slimenage/v1', '/jeu', [
        'methods' => 'POST',
        'permission_callback' => '__return_true', // l'accès est vérifié par jeton dans slim_traiter()
        'callback' => function (WP_REST_Request $req) {
            $brut = $req->get_body();
            $d = strlen($brut) <= SLIM_TAILLE_MAX ? json_decode($brut, true) : null;
            try {
                if (!is_array($d)) throw new Slim_Refus('Demande illisible.', 400);
                $rep = new WP_REST_Response(['ok' => true, 't' => (int) (microtime(true) * 1000)] + slim_traiter($d));
            } catch (Slim_Refus $e) {
                $rep = new WP_REST_Response(['ok' => false, 'refus' => $e->getMessage()], $e->getCode() ?: 400);
            }
            $rep->header('Cache-Control', 'no-store');
            return $rep;
        },
    ]);
});

/* ---- Rangement : lecture directe, puis écriture seulement si rien n'a changé entre-temps ---- */
function slim_lire() {
    global $wpdb;
    $brut = $wpdb->get_var($wpdb->prepare("SELECT option_value FROM $wpdb->options WHERE option_name = %s", SLIM_OPTION));
    return [$brut, $brut ? json_decode($brut, true) : null];
}
/** $f reçoit la maison par référence. S'il renvoie false, rien n'est écrit. */
function slim_changer(callable $f) {
    global $wpdb;
    for ($i = 0; $i < 12; $i++) {
        [$brut, $m] = slim_lire();
        if (!$m) throw new Slim_Refus('Cette maison n’existe plus.', 401);
        $r = $f($m);
        if ($r === false) return $m;
        $m['n'] = ($m['n'] ?? 0) + 1; // garantit que la nouvelle valeur diffère toujours
        $ecrit = $wpdb->query($wpdb->prepare("UPDATE $wpdb->options SET option_value = %s WHERE option_name = %s AND BINARY option_value = %s", slim_json($m), SLIM_OPTION, $brut));
        if ($ecrit) return $m;
        usleep(random_int(5000, 40000));
    }
    throw new Slim_Refus('Trop de monde à la fois. Réessaie.', 503);
}
function slim_json($v) { return wp_json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }

/* ---- Accès ---- */
function slim_code() {
    $a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    $c = '';
    for ($i = 0; $i < 8; $i++) $c .= $a[random_int(0, strlen($a) - 1)];
    return $c;
}
function slim_jeton(array &$m, string $membre) {
    $secret = bin2hex(random_bytes(32));
    $m['jetons'][] = ['e' => hash('sha256', $secret), 'm' => $membre];
    $siens = array_values(array_filter($m['jetons'], fn($j) => $j['m'] === $membre));
    if (count($siens) > 5) $m['jetons'] = array_values(array_filter($m['jetons'], fn($j) => $j !== $siens[0]));
    return $secret;
}
function slim_qui(?array $m, array $d) {
    $e = hash('sha256', slim_texte($d, 'jeton', 100));
    foreach ($m['jetons'] ?? [] as $j) if (hash_equals($j['e'], $e)) return $j['m'];
    throw new Slim_Refus('Reconnecte-toi.', 401);
}
function slim_texte(array $d, string $cle, int $max) {
    $v = $d[$cle] ?? '';
    return is_string($v) && strlen($v) <= $max ? $v : '';
}
/** Le jeu vu par l'appli, gardé tel quel (en texte) pour ne pas abîmer ses objets vides. */
function slim_doc(array $d) {
    $doc = slim_texte($d, 'doc', SLIM_TAILLE_MAX);
    $lu = json_decode($doc, true);
    if (!is_array($lu) || empty($lu['membres']) || !is_array($lu['membres']) || count($lu['membres']) > 2 || !isset($lu['reglages'])) throw new Slim_Refus('Partie illisible.', 400);
    return [$doc, array_map(fn($x) => (string) ($x['id'] ?? ''), $lu['membres'])];
}
function slim_membres(array $m) { return array_map(fn($x) => (string) $x['id'], json_decode($m['doc'], true)['membres']); }

function slim_essai_permis() {
    $n = (int) get_transient('slimenage_essais');
    if ($n >= 60) throw new Slim_Refus('Trop d’essais. Réessaie dans une heure.', 429);
}
function slim_essai_rate(string $texte) {
    set_transient('slimenage_essais', (int) get_transient('slimenage_essais') + 1, HOUR_IN_SECONDS);
    throw new Slim_Refus($texte, 400);
}
function slim_invitation(array $m, array $d) {
    $code = preg_replace('/[^A-Z0-9]/', '', strtoupper(slim_texte($d, 'code', 40)));
    foreach ($m['codes'] ?? [] as $c) if (hash_equals($c['c'], $code) && $c['x'] > time()) return $c;
    return null;
}

/* ---- Présence ---- */
function slim_presents(array $m, ?string $moi = null) {
    if ($moi && (int) get_transient("slimenage_vu_$moi") < time() - 8) set_transient("slimenage_vu_$moi", time(), 60);
    return array_values(array_filter(slim_membres($m), fn($id) => $id === $moi || (int) get_transient("slimenage_vu_$id") > time() - 20));
}

/** Range les nouveautés : pour le direct (fil), et pour les notifications des absents (file). */
function slim_annoncer(array &$m, array $d, string $moi) {
    $evts = is_array($d['evts'] ?? null) ? array_slice($d['evts'], 0, 20) : [];
    if ($evts) $m['fil'] = array_slice([...($m['fil'] ?? []), ['v' => $m['v'], 'o' => slim_texte($d, 'onglet', 60), 'e' => slim_json($evts)]], -15);
    $membres = slim_membres($m);
    $la = slim_presents($m);
    foreach (array_slice(is_array($d['annonces'] ?? null) ? $d['annonces'] : [], 0, 10) as $a) {
        $id = (string) ($a['a'] ?? '');
        if (!in_array($id, $membres, true) || in_array($id, $la, true) || !is_array($a['n'] ?? null)) continue;
        $n = [];
        foreach (['titre' => 80, 'corps' => 200, 'tag' => 20, 'url' => 60] as $c => $max) $n[$c] = mb_substr((string) ($a['n'][$c] ?? ''), 0, $max);
        $file = array_values(array_filter($m['file'][$id] ?? [], fn($x) => $x['tag'] !== $n['tag']));
        $m['file'][$id] = array_slice([...$file, $n], -6);
    }
}

function slim_vue(array $m, string $moi, int $depuis, string $onglet) {
    $r = ['v' => $m['v'], 'moi' => $moi, 'presents' => slim_presents($m, $moi), 'genie' => slim_genie_pret(), 'code' => null, 'evts' => []];
    foreach ($m['codes'] ?? [] as $c) if ($c['m'] === null && $c['x'] > time()) $r['code'] = $c['c'];
    if ($depuis === $m['v']) return $r;
    if ($depuis >= 0) foreach ($m['fil'] ?? [] as $f) if ($f['v'] > $depuis && $f['o'] !== $onglet) $r['evts'] = [...$r['evts'], ...json_decode($f['e'], true)];
    return $r + ['doc' => $m['doc']];
}

/* ---- Les demandes de l'appli ---- */
function slim_traiter(array $d) {
    [, $m] = slim_lire();
    $onglet = slim_texte($d, 'onglet', 60);
    $depuis = is_int($d['v'] ?? null) ? $d['v'] : -1;

    switch ($d['op'] ?? '') {
        case 'creer':
            slim_essai_permis();
            if (!hash_equals(SLIM_EMPREINTE_APPLI, hash('sha256', slim_texte($d, 'cle', 100)))) slim_essai_rate('Cette appli n’est pas reconnue.');
            if ($m) throw new Slim_Refus('La maison existe déjà. Demande un code d’invitation à l’autre slime.', 400);
            [$doc, $membres] = slim_doc($d);
            $m = ['n' => 0, 'v' => 1, 'doc' => $doc, 'jetons' => [], 'codes' => [['c' => slim_code(), 'm' => null, 'x' => time() + 7 * DAY_IN_SECONDS]]];
            $jeton = slim_jeton($m, $membres[0]);
            if (!add_option(SLIM_OPTION, slim_json($m), '', false)) throw new Slim_Refus('La maison existe déjà.', 400);
            return ['jeton' => $jeton];

        case 'entrer': // sans « doc » : à quoi sert ce code ? Avec : le nouveau slime est déjà dans la partie.
            slim_essai_permis();
            $inv = $m ? slim_invitation($m, $d) : null;
            if (!$inv) slim_essai_rate('Ce code ne marche pas, ou plus.');
            $nouveau = $inv['m'] === null;
            if (!empty($d['sonde'])) return ['reconnexion' => !$nouveau] + ($nouveau ? ['v' => $m['v'], 'doc' => $m['doc']] : []);
            $jeton = '';
            $conflit = false;
            $m = slim_changer(function (&$m) use ($d, $depuis, $nouveau, &$jeton, &$conflit) {
                $inv = slim_invitation($m, $d);
                if (!$inv) throw new Slim_Refus('Ce code ne marche plus.', 400);
                $qui = $inv['m'];
                if ($nouveau) {
                    if ($conflit = $depuis !== $m['v']) return false;
                    [$doc, $membres] = slim_doc($d);
                    $plus = array_values(array_diff($membres, slim_membres($m)));
                    if (count($plus) !== 1) throw new Slim_Refus('Vous êtes déjà deux dans cette maison.', 400);
                    $qui = $plus[0];
                    $m['doc'] = $doc;
                    $m['v']++;
                    slim_annoncer($m, $d, $qui);
                }
                $m['codes'] = array_values(array_filter($m['codes'], fn($c) => $c['c'] !== $inv['c']));
                $jeton = slim_jeton($m, $qui);
            });
            return $conflit ? ['conflit' => true, 'v' => $m['v'], 'doc' => $m['doc']] : ['jeton' => $jeton];

        case 'etat':
            $moi = slim_qui($m, $d);
            if (!empty($m['file'][$moi])) $m = slim_changer(function (&$m) use ($moi) { unset($m['file'][$moi]); });
            return slim_vue($m, $moi, $depuis, $onglet);

        case 'ecrire':
            $moi = slim_qui($m, $d);
            [$doc, $membres] = slim_doc($d);
            $conflit = false;
            $m = slim_changer(function (&$m) use ($d, $doc, $membres, $depuis, $moi, &$conflit) {
                if ($conflit = $depuis !== $m['v']) return false;
                if ($membres !== slim_membres($m)) throw new Slim_Refus('Partie illisible.', 400);
                $m['doc'] = $doc;
                $m['v']++;
                slim_annoncer($m, $d, $moi);
            });
            return $conflit ? ['conflit' => true] + slim_vue($m, $moi, $depuis, $onglet) : ['v' => $m['v']];

        case 'inviter':
            slim_qui($m, $d);
            $pour = slim_texte($d, 'membre', 40) ?: null;
            $membres = slim_membres($m);
            if ($pour ? !in_array($pour, $membres, true) : count($membres) > 1) throw new Slim_Refus('Vous êtes déjà deux dans cette maison.', 400);
            $code = slim_code();
            slim_changer(function (&$m) use ($code, $pour) {
                $m['codes'] = array_values(array_filter($m['codes'] ?? [], fn($c) => $c['x'] > time() && $c['m'] !== $pour));
                $m['codes'][] = ['c' => $code, 'm' => $pour, 'x' => time() + ($pour ? 1 : 7) * DAY_IN_SECONDS];
            });
            return ['code' => $code];

        case 'notif': // appelée de temps en temps par le téléphone, appli fermée
            return ['liste' => slim_notifications($m, slim_qui($m, $d))];

        case 'genie':
            slim_qui($m, $d);
            return ['reponse' => slim_genie($d)];
    }
    throw new Slim_Refus('Demande inconnue.', 400);
}

function slim_notifications(array $m, string $moi) {
    $etat = json_decode($m['doc'], true);
    $ici = new DateTimeImmutable('now', new DateTimeZone('Europe/Paris'));
    $heure = $ici->format('H:i');
    if (!empty($etat['reglages']['nuitTranquille']) && ($heure >= '21:00' || $heure < '07:00')) return [];
    $jour = $ici->format('Y-m-d');
    $liste = $m['file'][$moi] ?? [];
    $gestes = ($etat['jour']['date'] ?? '') === $jour ? (int) ($etat['jour']['gestes'][$moi] ?? 0) : 0;
    $rappel = !empty($etat['reglages']['rappelSoir']) && $heure >= '18:30' && !$gestes && ($m['rappel'][$moi] ?? '') !== $jour;
    if (!$liste && !$rappel) return [];
    if ($rappel) {
        $nom = current(array_filter($etat['membres'], fn($x) => $x['id'] === $moi))['nom'] ?? 'Ton slime';
        $liste[] = ['titre' => "$nom s’ennuie", 'corps' => 'Un petit geste pour la maison avant ce soir ?', 'tag' => 'rappel', 'url' => '/#/taches'];
    }
    slim_changer(function (&$m) use ($moi, $rappel, $jour) {
        unset($m['file'][$moi]);
        if ($rappel) $m['rappel'][$moi] = $jour;
    });
    return $liste;
}

/* ---- Le Génie : même clé et même kit Claude que le reste du site. La clé ne sort jamais d'ici. ---- */
function slim_genie_pret() {
    return function_exists('aled08e_lia_cle') && function_exists('aled08e_lia_sdk_present') && aled08e_lia_cle() !== '' && aled08e_lia_sdk_present();
}
function slim_genie(array $d) {
    if (!slim_genie_pret() || !aled08e_lia_sdk()) throw new Slim_Refus('Le Génie dort encore : il lui manque sa clé.', 503);
    $voeu = trim(str_replace(['<', '>'], ' ', slim_texte($d, 'texte', 1500)));
    if ($voeu === '') throw new Slim_Refus('Écris d’abord ton vœu.', 400);
    $jour = wp_date('Y-m-d', null, new DateTimeZone('Europe/Paris'));
    slim_changer(function (&$m) use ($jour) {
        $n = ($m['genie']['j'] ?? '') === $jour ? $m['genie']['n'] : 0;
        if ($n >= SLIM_DEMANDES_JOUR) throw new Slim_Refus('Le Génie a assez essoré pour aujourd’hui. Reviens demain.', 429);
        $m['genie'] = ['j' => $jour, 'n' => $n + 1];
    });
    $nom = fn($c) => trim(preg_replace('/[<>\s]+/u', ' ', slim_texte($d, $c, 60)));
    $demande = 'Demande de : ' . $nom('de') . '. Autre personne : ' . ($nom('autre') ?: 'pas encore inscrite') . ".\nDate : $jour. Bulles en poche : " . (int) ($d['bulles'] ?? 0)
        . '. Budget restant ce mois-ci : ' . (int) ($d['budget'] ?? 0) . " €.\n<voeu>" . mb_substr($voeu, 0, 300) . '</voeu>';
    $cadre = json_decode((string) file_get_contents(__DIR__ . '/genie.json'), true);
    @set_time_limit(90);
    try {
        $client = new \Anthropic\Client(apiKey: aled08e_lia_cle());
        $r = $client->messages->create(
            model: aled08e_lia_modele(),
            maxTokens: 4000,
            system: [['type' => 'text', 'text' => $cadre['consignes']]],
            messages: [['role' => 'user', 'content' => $demande]],
            outputConfig: ['effort' => 'low', 'format' => ['type' => 'json_schema', 'schema' => $cadre['schema']]],
        );
    } catch (\Throwable $e) {
        error_log('Sliménage, Génie : ' . $e->getMessage());
        throw new Slim_Refus('Le Génie n’a pas répondu. Réessaie dans un instant.', 502);
    }
    if (($r->stopReason ?? '') === 'refusal') return $cadre['refus'];
    $brut = '';
    foreach ($r->content as $b) if ($b->type === 'text') $brut .= $b->text;
    $rep = json_decode($brut, true);
    if (($r->stopReason ?? '') !== 'end_turn' || !is_array($rep) || array_diff($cadre['schema']['required'], array_keys($rep))) throw new Slim_Refus('Le Génie s’est emmêlé dans le linge. Réessaie.', 502);
    return $rep;
}

register_uninstall_hook(__FILE__, 'slim_effacer');
function slim_effacer() { delete_option(SLIM_OPTION); }
