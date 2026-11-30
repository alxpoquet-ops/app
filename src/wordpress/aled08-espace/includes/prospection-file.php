<?php
/**
 * Les Minis Monstres : la file d'attente des mails de prospection (Alex, 30 novembre 2026 : « on va tout étaler sur la
 * journée pour les envois », et « avoir une grosse réserve de clients, histoire de pouvoir en envoyer quand on veut »).
 *
 *  - Le Facteur écrit ses mails quand il veut, même le soir : « envoyer » ou « relancer » ne part plus tout de suite, le
 *    mail est vérifié (garde-fous, vidéo, morceaux) puis mis dans la file (méta _aled08_px_file).
 *  - Toutes les 5 minutes, de 8 h à 18 h (heure de Paris, tous les jours), le site envoie un petit paquet : ce qui reste du
 *    quota du jour, réparti sur les passages qui restent avant 18 h. Les relances de la file sont réparties de la même façon.
 *  - Au moment du vrai envoi, le mail est fabriqué à neuf (version, remise, code, domaine libre revérifié), par la même
 *    route que d'habitude : tous les garde-fous s'appliquent encore.
 *  - La réserve : le Repéreur garde d'avance 7 jours d'envois (aled08_px_reserve_jours), le Facteur prépare de quoi remplir
 *    la journée en cours et le lendemain matin.
 */
defined('ABSPATH') || exit;

function aled08e_px_file_on() { return get_option('aled08_px_file_on', '1') === '1'; }
/* Les mails en file : [id => ['faire' => envoyer|relancer, 'le' => timestamp]] (les plus anciens d'abord) */
function aled08e_px_file_liste($faire = '') {
    $q = ['post_type' => ALED08E_CPT_PROSPECT, 'post_status' => 'private', 'numberposts' => 1000, 'fields' => 'ids', 'suppress_filters' => true, 'orderby' => 'ID', 'order' => 'ASC',
        'meta_query' => [['key' => '_aled08_px_file', 'compare' => 'EXISTS']]];
    $out = [];
    foreach (get_posts($q) as $id) {
        $f = get_post_meta($id, '_aled08_px_file', true);
        if (!is_array($f) || empty($f['faire'])) continue;
        if ($faire !== '' && $f['faire'] !== $faire) continue;
        $out[(int) $id] = $f;
    }
    uasort($out, function ($a, $b) { return (int) $a['le'] <=> (int) $b['le']; });
    return $out;
}
function aled08e_px_file_compte($faire = '') { return count(aled08e_px_file_liste($faire)); }
function aled08e_px_en_file($id) { return is_array(get_post_meta((int) $id, '_aled08_px_file', true)); }
/* Mettre un mail dans la file (appelé par la route, après les garde-fous) */
function aled08e_px_file_mettre($id, $faire, $d) {
    $garde = [];
    foreach (['sujet', 'sujet_type', 'phrase', 'points', 'texte'] as $k) if (isset($d[$k])) $garde[$k] = $d[$k];
    update_post_meta((int) $id, '_aled08_px_file', ['faire' => $faire, 'd' => $garde, 'le' => time()]);
    aled08e_px_journal((int) $id, $faire === 'envoyer' ? 'Mail prêt, dans la file d’attente : il partira dans la journée (8 h à 18 h).' : 'Relance prête, dans la file d’attente.');
}
function aled08e_px_file_retirer($id) { delete_post_meta((int) $id, '_aled08_px_file'); }

/* Le passage toutes les 5 minutes */
add_action('init', function () {
    if (!wp_doing_ajax() && !wp_next_scheduled('aled08_px_file')) wp_schedule_event(time() + 120, 'aled08_5min', 'aled08_px_file');
}, 22);
add_action('aled08_px_file', 'aled08e_px_file_tick');
function aled08e_px_file_tick() {
    if (!aled08e_px_file_on() || !aled08e_px_active() || !aled08e_px_site_pret() || !aled08e_px_heure_ok()) return ['envoyes' => 0, 'pourquoi' => 'hors des heures ou prospection fermée'];
    if (get_transient('aled08_px_file_verrou')) return ['envoyes' => 0, 'pourquoi' => 'un passage est déjà en cours'];
    set_transient('aled08_px_file_verrou', 1, 4 * MINUTE_IN_SECONDS);
    update_option('aled08_px_file_dernier', time(), false);
    // les passages qui restent avant 18 h (5 minutes chacun), celui-ci compris
    $fin = (new DateTime('today 18:00', wp_timezone()))->getTimestamp();
    $passages = max(1, (int) ceil(($fin - time()) / (5 * MINUTE_IN_SECONDS)));
    $envoyes = 0; $erreurs = [];
    foreach (['envoyer', 'relancer'] as $faire) {
        $file = aled08e_px_file_liste($faire);
        if (!$file) continue;
        if ($faire === 'envoyer') { $restant = aled08e_px_quota_restant(); $n = $restant > 0 ? min($restant, (int) ceil($restant / $passages)) : 0; }
        else $n = (int) ceil(count($file) / $passages);
        foreach (array_slice(array_keys($file), 0, max(0, $n), true) as $id) {
            $f = $file[$id];
            $req = new WP_REST_Request('POST', '/aled08/v1/atelier/prospect');
            $req->set_header('content-type', 'application/json');
            $req->set_body(wp_json_encode(['prospect' => $id, 'faire' => $faire] + (array) ($f['d'] ?? [])));
            $GLOBALS['aled08e_px_de_la_file'] = true;
            $r = aled08e_px_faire($req);
            unset($GLOBALS['aled08e_px_de_la_file']);
            if (is_wp_error($r)) {
                $st = (int) (($r->get_error_data() ?: [])['status'] ?? 0);
                // à réessayer plus tard (plafond, heure, envoi raté) ; sinon le mail n'a plus lieu d'être : il sort de la file
                if (in_array($st, [429, 502], true) || !empty(($r->get_error_data() ?: [])['attente_video'])) { $erreurs[] = $r->get_error_message(); break; }
                aled08e_px_file_retirer($id);
                aled08e_px_journal($id, 'Retiré de la file d’attente : ' . $r->get_error_message());
                continue;
            }
            aled08e_px_file_retirer($id);
            $envoyes++;
        }
    }
    delete_transient('aled08_px_file_verrou');
    return ['envoyes' => $envoyes, 'erreurs' => $erreurs];
}

/* Pour le bilan du soir et pour Jarvis */
function aled08e_px_file_bilan_ligne() {
    $p = aled08e_px_file_compte('envoyer'); $r = aled08e_px_file_compte('relancer');
    $der = (int) get_option('aled08_px_file_dernier', 0);
    $l = '- File d’attente : ' . $p . ' premier' . ($p > 1 ? 's' : '') . ' mail' . ($p > 1 ? 's' : '') . ' et ' . $r . ' relance' . ($r > 1 ? 's' : '') . ' prêts, envoyés par petits paquets de 8 h à 18 h.';
    if ($der && $der < time() - 2 * HOUR_IN_SECONDS && aled08e_px_heure_ok(time() - HOUR_IN_SECONDS)) $l .= ' Attention : dernier passage de la file il y a plus de deux heures (les tâches programmées du site ne tournent peut-être plus).';
    return $l;
}

/* Route pour voir la file et lancer un passage à la main : GET /aled08/v1/atelier/file, POST { faire: passer } */
add_action('rest_api_init', function () {
    $perm = function () { return current_user_can('manage_options'); };
    register_rest_route('aled08/v1', '/atelier/file', [
        ['methods' => 'GET', 'permission_callback' => $perm, 'callback' => function () {
            return new WP_REST_Response(['active' => aled08e_px_file_on(), 'premiers' => aled08e_px_file_compte('envoyer'), 'relances' => aled08e_px_file_compte('relancer'),
                'quota_restant_aujourdhui' => aled08e_px_quota_restant(), 'dernier_passage' => (int) get_option('aled08_px_file_dernier', 0) ? wp_date('j F Y à H:i', (int) get_option('aled08_px_file_dernier')) : 'jamais'], 200);
        }],
        ['methods' => 'POST', 'permission_callback' => $perm, 'callback' => function (WP_REST_Request $r) {
            $d = (array) $r->get_json_params();
            if (($d['faire'] ?? '') !== 'passer') return new WP_Error('aled08_px_file', 'faire : passer', ['status' => 400]);
            return new WP_REST_Response(aled08e_px_file_tick(), 200);
        }],
    ]);
});
