<?php
/**
 * Plugin Name: Caleçon & Balai
 * Description: Garde la partie de l'appli Caleçon & Balai. N'ajoute rien aux pages du site.
 * Version: 1.3.0
 * Requires PHP: 8.1
 * Requires at least: 6.2
 */
defined('ABSPATH') || exit;

/* Une seule porte : POST /wp-json/calecon/v1/jeu, avec un corps JSON { op, ... }.
 * Les règles du jeu sont dans l'appli. Ici : accès, conflits entre téléphones, notifications.
 * Tout tient dans une option, supprimée avec l'extension. */
const CALECON_OPTION = 'calecon_maison';
const CALECON_EMPREINTE_APPLI = '__EMPREINTE__'; // SHA-256 de la clé de l'appli : sans elle, personne ne crée de maison
const CALECON_TAILLE_MAX = 600000;

class Calecon_Refus extends Exception {}

add_action('rest_api_init', function () {
    register_rest_route('calecon/v1', '/jeu', [
        'methods' => 'POST',
        'permission_callback' => '__return_true', // l'accès est vérifié par jeton dans calecon_traiter()
        'callback' => function (WP_REST_Request $req) {
            $brut = $req->get_body();
            $d = strlen($brut) <= CALECON_TAILLE_MAX ? json_decode($brut, true) : null;
            try {
                if (!is_array($d)) throw new Calecon_Refus('Demande illisible.', 400);
                $rep = new WP_REST_Response(['ok' => true, 't' => (int) (microtime(true) * 1000)] + calecon_traiter($d));
            } catch (Calecon_Refus $e) {
                $rep = new WP_REST_Response(['ok' => false, 'refus' => $e->getMessage()], $e->getCode() ?: 400);
            }
            $rep->header('Cache-Control', 'no-store');
            return $rep;
        },
    ]);
});

/* ---- Rangement : lecture directe, puis écriture seulement si rien n'a changé entre-temps ---- */
function calecon_lire() {
    global $wpdb;
    $brut = $wpdb->get_var($wpdb->prepare("SELECT option_value FROM $wpdb->options WHERE option_name = %s", CALECON_OPTION));
    return [$brut, $brut ? json_decode($brut, true) : null];
}
/** $f reçoit la maison par référence. S'il renvoie false, rien n'est écrit. */
function calecon_changer(callable $f) {
    global $wpdb;
    for ($i = 0; $i < 12; $i++) {
        [$brut, $m] = calecon_lire();
        if (!$m) throw new Calecon_Refus('Cette maison n’existe plus.', 401);
        $r = $f($m);
        if ($r === false) return $m;
        $m['n'] = ($m['n'] ?? 0) + 1; // garantit que la nouvelle valeur diffère toujours
        $ecrit = $wpdb->query($wpdb->prepare("UPDATE $wpdb->options SET option_value = %s WHERE option_name = %s AND BINARY option_value = %s", calecon_json($m), CALECON_OPTION, $brut));
        if ($ecrit) return $m;
        usleep(random_int(5000, 40000));
    }
    throw new Calecon_Refus('Trop de monde à la fois. Réessaie.', 503);
}
function calecon_json($v) { return wp_json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }

/* ---- Accès ---- */
function calecon_code() {
    $a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    $c = '';
    for ($i = 0; $i < 8; $i++) $c .= $a[random_int(0, strlen($a) - 1)];
    return $c;
}
function calecon_jeton(array &$m, string $membre) {
    $secret = bin2hex(random_bytes(32));
    $m['jetons'][] = ['e' => hash('sha256', $secret), 'm' => $membre];
    $siens = array_values(array_filter($m['jetons'], fn($j) => $j['m'] === $membre));
    if (count($siens) > 5) $m['jetons'] = array_values(array_filter($m['jetons'], fn($j) => $j !== $siens[0]));
    return $secret;
}
function calecon_qui(?array $m, array $d) {
    $e = hash('sha256', calecon_texte($d, 'jeton', 100));
    foreach ($m['jetons'] ?? [] as $j) if (hash_equals($j['e'], $e)) return $j['m'];
    throw new Calecon_Refus('Reconnecte-toi.', 401);
}
function calecon_texte(array $d, string $cle, int $max) {
    $v = $d[$cle] ?? '';
    return is_string($v) && strlen($v) <= $max ? $v : '';
}
/** Le jeu vu par l'appli, gardé tel quel (en texte) pour ne pas abîmer ses objets vides. */
function calecon_doc(array $d) {
    $doc = calecon_texte($d, 'doc', CALECON_TAILLE_MAX);
    $lu = json_decode($doc, true);
    if (!is_array($lu) || empty($lu['membres']) || !is_array($lu['membres']) || count($lu['membres']) > 2 || !isset($lu['reglages'])) throw new Calecon_Refus('Partie illisible.', 400);
    return [$doc, array_map(fn($x) => (string) ($x['id'] ?? ''), $lu['membres'])];
}
function calecon_membres(array $m) { return array_map(fn($x) => (string) $x['id'], json_decode($m['doc'], true)['membres']); }

function calecon_essai_permis() {
    $n = (int) get_transient('calecon_essais');
    if ($n >= 60) throw new Calecon_Refus('Trop d’essais. Réessaie dans une heure.', 429);
}
function calecon_essai_rate(string $texte) {
    set_transient('calecon_essais', (int) get_transient('calecon_essais') + 1, HOUR_IN_SECONDS);
    throw new Calecon_Refus($texte, 400);
}
function calecon_invitation(array $m, array $d) {
    $code = preg_replace('/[^A-Z0-9]/', '', strtoupper(calecon_texte($d, 'code', 40)));
    foreach ($m['codes'] ?? [] as $c) if (hash_equals($c['c'], $code) && $c['x'] > time()) return $c;
    return null;
}

/* ---- Présence ---- */
function calecon_presents(array $m, ?string $moi = null) {
    if ($moi && (int) get_transient("calecon_vu_$moi") < time() - 8) set_transient("calecon_vu_$moi", time(), 60);
    return array_values(array_filter(calecon_membres($m), fn($id) => $id === $moi || (int) get_transient("calecon_vu_$id") > time() - 20));
}

/** Range les nouveautés : pour le direct (fil), et pour les notifications des absents (file). */
function calecon_annoncer(array &$m, array $d, string $moi) {
    $evts = is_array($d['evts'] ?? null) ? array_slice($d['evts'], 0, 20) : [];
    if ($evts) $m['fil'] = array_slice([...($m['fil'] ?? []), ['v' => $m['v'], 'o' => calecon_texte($d, 'onglet', 60), 'e' => calecon_json($evts)]], -15);
    $membres = calecon_membres($m);
    $la = calecon_presents($m);
    foreach (array_slice(is_array($d['annonces'] ?? null) ? $d['annonces'] : [], 0, 10) as $a) {
        $id = (string) ($a['a'] ?? '');
        if (!in_array($id, $membres, true) || in_array($id, $la, true) || !is_array($a['n'] ?? null)) continue;
        $n = [];
        foreach (['titre' => 80, 'corps' => 200, 'tag' => 20, 'url' => 60] as $c => $max) $n[$c] = mb_substr((string) ($a['n'][$c] ?? ''), 0, $max);
        $file = array_values(array_filter($m['file'][$id] ?? [], fn($x) => $x['tag'] !== $n['tag']));
        $m['file'][$id] = array_slice([...$file, $n], -6);
    }
}

function calecon_vue(array $m, string $moi, int $depuis, string $onglet) {
    $r = ['v' => $m['v'], 'moi' => $moi, 'presents' => calecon_presents($m, $moi), 'code' => null, 'evts' => []];
    foreach ($m['codes'] ?? [] as $c) if ($c['m'] === null && $c['x'] > time()) $r['code'] = $c['c'];
    if ($depuis === $m['v']) return $r;
    if ($depuis >= 0) foreach ($m['fil'] ?? [] as $f) if ($f['v'] > $depuis && $f['o'] !== $onglet) $r['evts'] = [...$r['evts'], ...json_decode($f['e'], true)];
    return $r + ['doc' => $m['doc']];
}

/* ---- Le direct : la pose du personnage de chacun, en dehors de la partie et sans historique ---- */
function calecon_direct_nom(string $membre) { return 'calecon_direct_' . md5($membre); }
function calecon_direct(array $m, string $moi, array $d) {
    global $wpdb;
    $la = (int) (microtime(true) * 1000);
    $pose = calecon_texte($d, 'd', 2000);
    if ($pose !== '' && is_array(json_decode($pose, true))) {
        $wpdb->query($wpdb->prepare("INSERT INTO $wpdb->options (option_name, option_value, autoload) VALUES (%s, %s, 'no') ON DUPLICATE KEY UPDATE option_value = VALUES(option_value)", calecon_direct_nom($moi), "$la|$pose"));
    }
    $r = ['v' => $m['v'], 'autre' => null, 'age' => 0];
    foreach (calecon_membres($m) as $id) if ($id !== $moi) {
        $lu = $wpdb->get_var($wpdb->prepare("SELECT option_value FROM $wpdb->options WHERE option_name = %s", calecon_direct_nom($id)));
        if ($lu) { [$t, $r['autre']] = explode('|', $lu, 2); $r['age'] = max(0, $la - (int) $t); }
    }
    return $r;
}

/* ---- Les demandes de l'appli ---- */
function calecon_traiter(array $d) {
    [, $m] = calecon_lire();
    $onglet = calecon_texte($d, 'onglet', 60);
    $depuis = is_int($d['v'] ?? null) ? $d['v'] : -1;

    switch ($d['op'] ?? '') {
        case 'creer':
            calecon_essai_permis();
            if (!hash_equals(CALECON_EMPREINTE_APPLI, hash('sha256', calecon_texte($d, 'cle', 100)))) calecon_essai_rate('Cette appli n’est pas reconnue.');
            if ($m) throw new Calecon_Refus('La maison existe déjà. Demande un code d’invitation à l’autre joueur.', 400);
            [$doc, $membres] = calecon_doc($d);
            $m = ['n' => 0, 'v' => 1, 'doc' => $doc, 'jetons' => [], 'codes' => [['c' => calecon_code(), 'm' => null, 'x' => time() + 7 * DAY_IN_SECONDS]]];
            $jeton = calecon_jeton($m, $membres[0]);
            if (!add_option(CALECON_OPTION, calecon_json($m), '', false)) throw new Calecon_Refus('La maison existe déjà.', 400);
            return ['jeton' => $jeton];

        case 'entrer': // sans « doc » : à quoi sert ce code ? Avec : le nouveau joueur est déjà dans la partie.
            calecon_essai_permis();
            $inv = $m ? calecon_invitation($m, $d) : null;
            if (!$inv) calecon_essai_rate('Ce code ne marche pas, ou plus.');
            $nouveau = $inv['m'] === null;
            if (!empty($d['sonde'])) return ['reconnexion' => !$nouveau] + ($nouveau ? ['v' => $m['v'], 'doc' => $m['doc']] : []);
            $jeton = '';
            $conflit = false;
            $m = calecon_changer(function (&$m) use ($d, $depuis, $nouveau, &$jeton, &$conflit) {
                $inv = calecon_invitation($m, $d);
                if (!$inv) throw new Calecon_Refus('Ce code ne marche plus.', 400);
                $qui = $inv['m'];
                if ($nouveau) {
                    if ($conflit = $depuis !== $m['v']) return false;
                    [$doc, $membres] = calecon_doc($d);
                    $plus = array_values(array_diff($membres, calecon_membres($m)));
                    if (count($plus) !== 1) throw new Calecon_Refus('Vous êtes déjà deux dans cette maison.', 400);
                    $qui = $plus[0];
                    $m['doc'] = $doc;
                    $m['v']++;
                    calecon_annoncer($m, $d, $qui);
                }
                $m['codes'] = array_values(array_filter($m['codes'], fn($c) => $c['c'] !== $inv['c']));
                $jeton = calecon_jeton($m, $qui);
            });
            return $conflit ? ['conflit' => true, 'v' => $m['v'], 'doc' => $m['doc']] : ['jeton' => $jeton];

        case 'etat':
            $moi = calecon_qui($m, $d);
            if (!empty($m['file'][$moi])) $m = calecon_changer(function (&$m) use ($moi) { unset($m['file'][$moi]); });
            return calecon_vue($m, $moi, $depuis, $onglet);

        case 'ecrire':
            $moi = calecon_qui($m, $d);
            [$doc, $membres] = calecon_doc($d);
            $conflit = false;
            $m = calecon_changer(function (&$m) use ($d, $doc, $membres, $depuis, $moi, &$conflit) {
                if ($conflit = $depuis !== $m['v']) return false;
                if ($membres !== calecon_membres($m)) throw new Calecon_Refus('Partie illisible.', 400);
                $m['doc'] = $doc;
                $m['v']++;
                calecon_annoncer($m, $d, $moi);
            });
            return $conflit ? ['conflit' => true] + calecon_vue($m, $moi, $depuis, $onglet) : ['v' => $m['v']];

        case 'direct':
            return calecon_direct($m, calecon_qui($m, $d), $d);

        case 'inviter':
            calecon_qui($m, $d);
            $pour = calecon_texte($d, 'membre', 40) ?: null;
            $membres = calecon_membres($m);
            if ($pour ? !in_array($pour, $membres, true) : count($membres) > 1) throw new Calecon_Refus('Vous êtes déjà deux dans cette maison.', 400);
            $code = calecon_code();
            calecon_changer(function (&$m) use ($code, $pour) {
                $m['codes'] = array_values(array_filter($m['codes'] ?? [], fn($c) => $c['x'] > time() && $c['m'] !== $pour));
                $m['codes'][] = ['c' => $code, 'm' => $pour, 'x' => time() + ($pour ? 1 : 7) * DAY_IN_SECONDS];
            });
            return ['code' => $code];

        case 'notif': // appelée de temps en temps par le téléphone, appli fermée
            return ['liste' => calecon_notifications($m, calecon_qui($m, $d))];
    }
    throw new Calecon_Refus('Demande inconnue.', 400);
}

function calecon_notifications(array $m, string $moi) {
    $etat = json_decode($m['doc'], true);
    $ici = new DateTimeImmutable('now', new DateTimeZone('Europe/Paris'));
    $heure = $ici->format('H:i');
    if (!empty($etat['reglages']['nuitTranquille']) && ($heure >= '21:00' || $heure < '07:00')) return [];
    $jour = $ici->format('Y-m-d');
    $liste = $m['file'][$moi] ?? [];
    $gestes = ($etat['jour']['date'] ?? '') === $jour ? (int) ($etat['jour']['gestes'][$moi] ?? 0) : 0;
    $rappel = !empty($etat['reglages']['rappelSoir']) && $heure >= '18:30' && (!$gestes || $ici->format('N') === '7') && ($m['rappel'][$moi] ?? '') !== $jour;
    if (!$liste && !$rappel) return [];
    if ($rappel) {
        $liste[] = calecon_rappel($etat, $moi, $ici);
    }
    calecon_changer(function (&$m) use ($moi, $rappel, $jour) {
        unset($m['file'][$moi]);
        if ($rappel) $m['rappel'][$moi] = $jour;
    });
    return $liste;
}

/** Le mot du soir : ce qui reste à faire, ou, le dimanche, où en est la semaine. */
function calecon_rappel(array $etat, string $moi, DateTimeImmutable $ici) {
    $nom = current(array_filter($etat['membres'], fn($x) => $x['id'] === $moi))['nom'] ?? 'Ta moitié';
    $lundi = $ici->modify('monday this week')->format('Y-m-d');
    if ($ici->format('N') === '7' && count($etat['membres']) > 1 && ($etat['semaine']['debut'] ?? '') === $lundi) {
        $p = $etat['semaine']['points'] ?? [];
        $miens = (int) ($p[$moi] ?? 0);
        $siens = max([0, ...array_values(array_diff_key($p, [$moi => 0]))]);
        $manque = max((int) ($etat['reglages']['objectif'] ?? 280), $siens) - $miens;
        $corps = $manque > 0 ? "Plus que $manque point" . ($manque > 1 ? 's' : '') . " pour le bon ultime. La semaine se termine à minuit" : 'C’est bien parti pour le bon ultime. Tiens bon jusqu’à minuit !';
        return ['titre' => 'Dernier soir de la semaine', 'corps' => $corps, 'tag' => 'rappel', 'url' => '/'];
    }
    $auj = $ici->format('Y-m-d');
    $reste = [];
    foreach ($etat['taches'] ?? [] as $x) {
        [$date, $qui] = calecon_prochaine($etat, $x, $auj, $ici->getTimezone());
        if ($date && $date <= $auj && ($qui === null || $qui === $moi)) $reste[] = [$date, (string) $x['nom']];
    }
    usort($reste, fn($a, $b) => $a[0] <=> $b[0]);
    $n = count($reste) - 2;
    $corps = $reste ? implode(', ', array_column(array_slice($reste, 0, 2), 1)) . ($n > 0 ? " et $n autre" . ($n > 1 ? 's' : '') : '') . '. Un petit geste avant ce soir ?' : 'Un petit geste pour la maison avant ce soir ?';
    return ['titre' => $reste ? "$nom, ton agenda t’attend" : "$nom s’ennuie", 'corps' => $corps, 'tag' => 'rappel', 'url' => '/'];
}

/** La date de la prochaine fois et qui s'en charge, comme dans src/partage/agenda.ts. Pas de date : rien de prévu. */
function calecon_prochaine(array $etat, array $x, string $auj, DateTimeZone $zone) {
    $ids = array_column($etat['membres'], 'id');
    $quand = $x['dernier']['quand'] ?? 0;
    $p = $x['prochain'] ?? null;
    $choisi = is_array($p) && ($p['apres'] ?? null) == $quand;
    $qui = $x['qui'] ?? 'tour';
    if ($qui === 'libre') $qui = null;
    elseif (!in_array($qui, $ids, true)) {
        $autres = $quand ? array_values(array_diff($ids, [$x['dernier']['membre'] ?? ''])) : $ids;
        $qui = $autres[0] ?? $ids[0] ?? null;
    }
    if ($choisi && (($p['qui'] ?? null) === null || in_array($p['qui'], $ids, true))) $qui = $p['qui'] ?? null;
    if (count($ids) < 2) $qui = $ids[0] ?? null;
    if ($choisi) return [(string) $p['date'], $qui];
    $jours = $x['jours'] ?? [];
    if (!empty($x['unique'])) return [$quand ? null : $auj, $qui];
    if (!$jours && empty($x['rythme'])) return [null, $qui];
    if (!$quand && !$jours) return [$auj, $qui];
    $utc = new DateTimeZone('UTC');
    $d = new DateTimeImmutable($quand ? (new DateTimeImmutable('@' . (int) ($quand / 1000)))->setTimezone($zone)->format('Y-m-d') : $auj, $utc);
    if (!$jours) return [$d->modify('+' . (int) $x['rythme'] . ' days')->format('Y-m-d'), $qui];
    if ($quand) $d = $d->modify('+1 day');
    for ($i = 0; $i < 7 && !in_array((int) $d->format('N') - 1, $jours, true); $i++) $d = $d->modify('+1 day');
    return [$d->format('Y-m-d'), $qui];
}

register_uninstall_hook(__FILE__, 'calecon_effacer');
function calecon_effacer() {
    global $wpdb;
    delete_option(CALECON_OPTION);
    $wpdb->query($wpdb->prepare("DELETE FROM $wpdb->options WHERE option_name LIKE %s", $wpdb->esc_like('calecon_direct_') . '%'));
}
