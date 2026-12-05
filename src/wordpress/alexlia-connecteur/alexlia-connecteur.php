<?php
/**
 * Plugin Name: Les Minis Monstres : connecteur
 * Description: À installer sur le site d'un client. Permet à Bricou (l'IA des Minis Monstres) de modifier et mettre à jour ce site, uniquement par des actions limitées et signées : lire les pages, changer un texte, publier une actualité, ajouter une image. Chaque changement garde une révision, pour pouvoir l'annuler.
 * Version: 2.16.6
 * Requires PHP: 7.4
 * Author: Les Minis Monstres
 * License: GPL-2.0-or-later
 */
defined('ABSPATH') || exit;

define('ALEXLIA_CONN_VERSION', '2.16.6');
require_once __DIR__ . '/mcp.php'; // serveur MCP intégré : les outils de Bricou, sans rien installer d'autre
require_once __DIR__ . '/copie.php'; // la copie du site (zip HTML et CSS, ou WordPress complet), à la demande de son propriétaire
require_once __DIR__ . '/editeur.php'; // le mode « je clique, je modifie » ouvert depuis l'application du client
require_once __DIR__ . '/securite.php'; // 2.16.0 : la sécurité de base du site (en-têtes, comptes cachés, XML-RPC coupé, essais de connexion limités)

/* 2.16.0 : la mise à jour automatique du connecteur. Deux fois par jour, WordPress demande à les-minis-monstres.fr la
 * dernière version ; si elle est plus récente, il l'installe tout seul (mises à jour automatiques activées pour le connecteur). */
function alexlia_conn_derniere() {
    $c = get_site_transient('alexlia_conn_derniere');
    if (is_array($c)) return $c;
    $r = wp_remote_get('https://www.les-minis-monstres.fr/wp-json/aled08/v1/connecteur', ['timeout' => 10]);
    $d = is_wp_error($r) ? null : json_decode((string) wp_remote_retrieve_body($r), true);
    $c = is_array($d) && !empty($d['version']) && !empty($d['paquet']) && strpos((string) $d['paquet'], 'https://www.les-minis-monstres.fr/') === 0 ? ['version' => (string) $d['version'], 'paquet' => (string) $d['paquet']] : [];
    set_site_transient('alexlia_conn_derniere', $c, 6 * HOUR_IN_SECONDS);
    return $c;
}
add_filter('pre_set_site_transient_update_plugins', function ($t) {
    if (!is_object($t)) return $t;
    $d = alexlia_conn_derniere();
    $f = plugin_basename(__FILE__);
    if (!empty($d['version']) && version_compare($d['version'], ALEXLIA_CONN_VERSION, '>')) {
        $t->response[$f] = (object) ['slug' => 'alexlia-connecteur', 'plugin' => $f, 'new_version' => $d['version'], 'package' => $d['paquet'], 'url' => 'https://www.les-minis-monstres.fr/'];
    }
    return $t;
});
add_filter('auto_update_plugin', function ($maj, $item) {
    return (is_object($item) && ($item->plugin ?? '') === plugin_basename(__FILE__)) ? true : $maj;
}, 10, 2);

/* 2.16.6 (Flore et Chenilles, 5 décembre 2026 : « l'installation du site ne se met pas à jour toute seule ») : le site du
 * client est entretenu par les Minis Monstres, donc toutes ses extensions et tous ses thèmes se mettent à jour tout seuls
 * (WordPress s'en charge deux fois par jour, et remet l'ancienne version si une mise à jour casse le site). Sans e-mail au
 * client (voir plus bas). Un site qui ne doit pas suivre (une extension payante réglée à la main, par exemple) : option
 * alexlia_conn_maj_auto à 0. */
function alexlia_conn_maj_auto() { return get_option('alexlia_conn_maj_auto', '1') !== '0'; }
add_filter('auto_update_plugin', function ($maj, $item) { return alexlia_conn_maj_auto() ? true : $maj; }, 20, 2);
add_filter('auto_update_theme', function ($maj, $item) { return alexlia_conn_maj_auto() ? true : $maj; }, 20, 2);
add_filter('auto_update_translation', function ($maj, $item) { return alexlia_conn_maj_auto() ? true : $maj; }, 20, 2);

/* 2.16.3 (Alex, 27 novembre 2026 : « le client ne doit pas être spammé ») : les mises à jour automatiques se font sans
 * prévenir le client par e-mail (extensions, thèmes, WordPress). Seul le cas grave est gardé : WordPress n'a pas pu se mettre
 * à jour et le site risque d'être cassé. La surveillance des sites, elle, passe par les Minis Monstres. */
add_filter('auto_plugin_update_send_email', '__return_false');
add_filter('auto_theme_update_send_email', '__return_false');
add_filter('auto_core_update_send_email', function ($envoyer, $type) { return $type === 'critical' ? $envoyer : false; }, 10, 2);
add_filter('send_core_update_notification_email', '__return_false');
add_filter('automatic_updates_send_debug_email', '__return_false');

/* 2.16.4 (Alex, 27 novembre 2026) : le formulaire de contact posé par les Minis Monstres parle français partout, et la page
 * ne promet aucun délai de réponse que le client n'a pas donné (« on vous répond vite » retiré). Une seule fois par site. */
function alexlia_conn_cf7_messages() {
    return [
        'mail_sent_ok' => 'Merci, votre message est bien parti.', // aucun délai promis : le client n'en a pas donné
        'mail_sent_ng' => 'Le message n’a pas pu partir. Réessayez dans un instant.',
        'validation_error' => 'Un champ est à corriger. Regardez juste au-dessus.',
        'spam' => 'Le message n’a pas pu partir. Réessayez dans un instant.',
        'accept_terms' => 'Cochez la case pour envoyer votre message.',
        'invalid_required' => 'Ce champ est à remplir.',
        'invalid_too_long' => 'Ce texte est trop long.',
        'invalid_too_short' => 'Ce texte est trop court.',
        'upload_failed' => 'Le fichier n’a pas pu être envoyé.',
        'upload_file_type_invalid' => 'Ce type de fichier n’est pas accepté.',
        'upload_file_too_large' => 'Ce fichier est trop lourd.',
        'upload_failed_php_error' => 'Le fichier n’a pas pu être envoyé.',
        'invalid_date' => 'Cette date ne semble pas complète.',
        'date_too_early' => 'Cette date est trop tôt.',
        'date_too_late' => 'Cette date est trop tard.',
        'invalid_number' => 'Ce nombre ne semble pas correct.',
        'number_too_small' => 'Ce nombre est trop petit.',
        'number_too_large' => 'Ce nombre est trop grand.',
        'quiz_answer_not_correct' => 'La réponse n’est pas la bonne.',
        'invalid_email' => 'Cette adresse e-mail ne semble pas complète.',
        'invalid_url' => 'Cette adresse ne semble pas complète.',
        'invalid_tel' => 'Ce numéro de téléphone ne semble pas complet.',
    ];
}
add_action('init', function () {
    if (get_option('alexlia_conn_fr_formulaire') === '1') return;
    update_option('alexlia_conn_fr_formulaire', '1', false);
    $avant = 'Une question, une envie ? Écrivez-nous, on vous répond vite.';
    $apres = 'Une question, une envie ? Écrivez-nous ici : votre message nous arrive directement.';
    foreach (get_posts(['post_type' => 'page', 'post_status' => 'any', 'numberposts' => 100, 's' => 'on vous répond vite']) as $p) {
        if (strpos($p->post_content, $avant) !== false) wp_update_post(['ID' => $p->ID, 'post_content' => str_replace($avant, $apres, $p->post_content)]);
    }
    $id = (int) get_option('minis_site_formulaire');
    if ($id && class_exists('WPCF7_ContactForm') && ($f = WPCF7_ContactForm::get_instance($id))) {
        $pr = $f->get_properties();
        $f->set_properties(['messages' => array_merge(is_array($pr['messages'] ?? null) ? $pr['messages'] : [], alexlia_conn_cf7_messages())]);
        $f->save();
    }
}, 99);

/* =========================================================================
 *  Réglage : la clé secrète partagée avec Alex & Co (Réglages › Alex & Co)
 * ========================================================================= */
function alexlia_conn_secret() {
    if (defined('ALEXLIA_SECRET') && ALEXLIA_SECRET) return (string) ALEXLIA_SECRET;
    return (string) get_option('alexlia_secret', '');
}
function alexlia_conn_source() {
    // le site d'Alex & Co, seule origine acceptée pour les images à importer
    return (string) get_option('alexlia_source', 'https://www.les-minis-monstres.fr');
}

add_action('admin_menu', function () {
    add_options_page('Les Minis Monstres', 'Les Minis Monstres', 'manage_options', 'alexlia', 'alexlia_conn_page');
});
function alexlia_conn_page() {
    if (!current_user_can('manage_options')) return;
    if (isset($_POST['_alexlia']) && wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['_alexlia'])), 'alexlia_save')) {
        $s = trim((string) wp_unslash($_POST['alexlia_secret'] ?? ''));
        if ($s !== '' && preg_match('/^[A-Za-z0-9]{32,128}$/', $s)) update_option('alexlia_secret', $s, false);
        $src = esc_url_raw(trim((string) wp_unslash($_POST['alexlia_source'] ?? '')));
        if ($src) update_option('alexlia_source', untrailingslashit($src), false);
        if (!empty($_POST['alexlia_pause'])) update_option('alexlia_pause', '1', false); else delete_option('alexlia_pause');
        echo '<div class="notice notice-success"><p>Réglages enregistrés.</p></div>';
    }
    $sec = alexlia_conn_secret();
    echo '<div class="wrap"><h1>Les Minis Monstres : connecteur</h1>';
    echo '<p>Ce connecteur permet à Bricou de modifier ce site à la demande de son propriétaire, depuis son espace client Les Minis Monstres. Bricou ne peut ni supprimer de page, ni toucher aux extensions, au thème ou aux comptes. Chaque changement garde une révision.</p>';
    echo '<form method="post">';
    wp_nonce_field('alexlia_save', '_alexlia');
    echo '<table class="form-table" role="presentation">';
    echo '<tr><th><label for="alexlia-secret">Clé secrète</label></th><td>';
    if (defined('ALEXLIA_SECRET') && ALEXLIA_SECRET) echo '<p>Définie dans wp-config.php.</p>';
    else echo '<input type="password" id="alexlia-secret" name="alexlia_secret" class="regular-text" autocomplete="off"><p class="description">' . ($sec ? 'Clé enregistrée, se termine par …' . esc_html(substr($sec, -4)) . '. Laissez vide pour ne rien changer.' : 'Collez ici la clé affichée dans la fiche du client, sur le site Les Minis Monstres.') . '</p>';
    echo '</td></tr>';
    echo '<tr><th><label for="alexlia-source">Site Les Minis Monstres</label></th><td><input type="url" id="alexlia-source" name="alexlia_source" class="regular-text" value="' . esc_attr(alexlia_conn_source()) . '"><p class="description">Les images envoyées par le client ne sont importées que depuis cette adresse.</p></td></tr>';
    echo '<tr><th>Pause</th><td><label><input type="checkbox" name="alexlia_pause" value="1"' . checked(get_option('alexlia_pause'), '1', false) . '> Mettre Lia en pause sur ce site (elle ne peut plus rien modifier)</label></td></tr>';
    echo '</table><p class="submit"><button class="button button-primary" type="submit">Enregistrer</button></p></form>';
    $j = get_option('alexlia_journal', []);
    if ($j) {
        echo '<h2>Derniers changements faits par Bricou</h2><ul>';
        foreach (array_slice((array) $j, 0, 30) as $e) echo '<li><small>' . esc_html($e['date']) . '</small> ' . esc_html($e['texte']) . '</li>';
        echo '</ul>';
    }
    echo '</div>';
}

/* =========================================================================
 *  Route REST signée : POST /wp-json/alexlia/v1/action
 *  En-têtes : X-AlexLia-Time (secondes UNIX), X-AlexLia-Signature = hex(hmac_sha256(time . "." . corps, clé))
 *  Corps JSON : {"action": "...", "args": {...}}
 * ========================================================================= */
add_action('rest_api_init', function () {
    register_rest_route('alexlia/v1', '/action', [
        'methods' => 'POST',
        'permission_callback' => '__return_true', // la signature est vérifiée dans le callback
        'callback' => 'alexlia_conn_action',
    ]);
});

function alexlia_conn_journal($texte) {
    $j = get_option('alexlia_journal', []);
    $j = is_array($j) ? $j : [];
    array_unshift($j, ['date' => current_time('mysql'), 'texte' => mb_substr((string) $texte, 0, 300)]);
    update_option('alexlia_journal', array_slice($j, 0, 100), false);
}

function alexlia_conn_action(WP_REST_Request $req) {
    $secret = alexlia_conn_secret();
    if ($secret === '') return new WP_Error('alexlia_off', 'Connecteur non configuré.', ['status' => 503]);
    $body = (string) $req->get_body();
    $ts = (int) $req->get_header('x_alexlia_time');
    $sig = (string) $req->get_header('x_alexlia_signature');
    if (!$ts || abs(time() - $ts) > 300 || !hash_equals(hash_hmac('sha256', $ts . '.' . $body, $secret), $sig)) {
        return new WP_Error('alexlia_signature', 'Signature refusée.', ['status' => 401]);
    }
    // une même requête signée ne sert qu'une fois
    $nonce = 'alexlia_' . substr(hash('sha256', $sig), 0, 32);
    if (get_transient($nonce)) return new WP_Error('alexlia_rejeu', 'Requête déjà reçue.', ['status' => 409]);
    set_transient($nonce, 1, 600);
    if (get_option('alexlia_pause') === '1') return new WP_Error('alexlia_pause', 'Lia est en pause sur ce site.', ['status' => 423]);
    if (strlen($body) > 400000) return new WP_Error('alexlia_trop_gros', 'Requête trop lourde.', ['status' => 413]);

    $data = json_decode($body, true);
    if (!is_array($data) || empty($data['action'])) return new WP_Error('alexlia_format', 'Requête illisible.', ['status' => 400]);
    $args = is_array($data['args'] ?? null) ? $data['args'] : [];

    // les changements sont faits au nom du premier administrateur (pour les révisions)
    $admins = get_users(['role' => 'administrator', 'number' => 1, 'orderby' => 'ID']);
    if ($admins) wp_set_current_user($admins[0]->ID);

    switch ((string) $data['action']) {
        case 'infos': return alexlia_conn_infos();
        case 'lister': return alexlia_conn_lister($args);
        case 'lire': return alexlia_conn_lire($args);
        case 'remplacer': return alexlia_conn_remplacer($args);
        case 'modifier': return alexlia_conn_modifier($args);
        case 'publier': return alexlia_conn_publier($args);
        case 'image': return alexlia_conn_image($args);
        case 'reglage': return alexlia_conn_reglage($args);
        case 'restaurer': return alexlia_conn_restaurer($args);
        case 'preparer': return alexlia_conn_preparer($args);
        case 'appliquer': return alexlia_conn_appliquer($args);
        case 'abandonner': return alexlia_conn_abandonner($args);
        case 'ecran': return alexlia_conn_ecran($args);
        case 'produits': return alexlia_conn_produits($args);
        case 'article_poser': return alexlia_conn_article_poser($args);
        case 'article_retirer': return alexlia_conn_article_retirer($args);
        case 'catalogue': return alexlia_bg_catalogue($args);
        case 'produit_regler': return alexlia_bg_produit_regler($args);
        case 'paiements_lire': return alexlia_bg_paiements_lire();
        case 'paiement_regler': return alexlia_bg_paiement_regler($args);
        case 'paiement_installer': return alexlia_bg_paiement_installer($args);
        case 'commandes_lire': return alexlia_bg_commandes_lire();
        case 'vente_lire': return alexlia_vitrine_lire();
        case 'categories_lire': return alexlia_cat_lire();
        case 'categorie_creer': return alexlia_cat_creer($args);
        case 'categorie_supprimer': return alexlia_cat_supprimer($args);
        case 'vente_regler': return alexlia_vitrine_regler($args);
        case 'commande_statut': return alexlia_bg_commande_statut($args);
        case 'livraison_lire': return alexlia_bg_livraison_lire();
        case 'livraison_regler': return alexlia_bg_livraison_regler($args);
        case 'stats': return alexlia_conn_stats();
        case 'copie': return alexlia_conn_copie($args);
        case 'vacances_lire': return alexlia_vac_get();
        case 'vacances_regler': return alexlia_vac_regler($args);
        case 'boutique_lire': return alexlia_bq_lire();
        case 'promo_creer': return alexlia_bq_promo_creer($args);
        case 'promo_supprimer': return alexlia_bq_promo_supprimer($args);
        case 'soldes_regler': return alexlia_bq_soldes_regler($args);
        case 'bandeau_regler': return alexlia_bq_bandeau_regler($args);
        case 'apparence_regler': return alexlia_apparence_regler($args);
        case 'atelier_rest': return alexlia_atelier_rest($args);
        case 'atelier_image': return alexlia_atelier_image($args);
        default: return new WP_Error('alexlia_action', 'Action inconnue.', ['status' => 400]);
    }
}

/* =========================================================================
 *  L'atelier : le travail d'Alex sur le site (visuel, pages, modèles, styles), sans autre branchement.
 *  Ces deux actions ne sont pas dans les outils de Bricou : seul l'atelier des Minis Monstres (réservé à Alex) les appelle.
 *  atelier_rest rejoue une requête de l'interface REST de WordPress au nom de l'administrateur.
 *  Jamais les comptes ni les mots de passe d'application, jamais ce connecteur lui-même.
 * ========================================================================= */
function alexlia_atelier_rest($a) {
    $m = strtoupper((string) ($a['methode'] ?? 'GET'));
    if (!in_array($m, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) return new WP_Error('alexlia_atelier', 'Méthode refusée.', ['status' => 400]);
    $route = '/' . ltrim((string) ($a['route'] ?? ''), '/');
    if (strpos($route, '..') !== false || strpos($route, '?') !== false || !preg_match('#^/[A-Za-z0-9_\-./%]+$#', $route)) return new WP_Error('alexlia_atelier', 'Route refusée.', ['status' => 400]);
    if (preg_match('#^/(wp/v2/users|wp/v2/application-passwords|alexlia/|wp-site-health/|wp/v2/block-directory)#i', $route) || stripos($route, 'application-passwords') !== false) {
        return new WP_Error('alexlia_atelier', 'Cette partie du site n’est pas ouverte à l’atelier.', ['status' => 403]);
    }
    $req = new WP_REST_Request($m, $route);
    if (!empty($a['requete']) && is_array($a['requete'])) $req->set_query_params($a['requete']);
    if (isset($a['corps']) && is_array($a['corps'])) {
        $req->set_header('content-type', 'application/json');
        $req->set_body(wp_json_encode($a['corps'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }
    $res = rest_do_request($req);
    $donnees = rest_get_server()->response_to_data($res, false);
    if ($m !== 'GET') alexlia_conn_journal('Atelier : ' . $m . ' ' . mb_substr($route, 0, 120) . ' (' . (int) $res->get_status() . ').');
    $h = $res->get_headers();
    return ['statut' => (int) $res->get_status(), 'total' => isset($h['X-WP-Total']) ? (int) $h['X-WP-Total'] : null, 'donnees' => $donnees];
}
/* Une image pour le visuel : depuis une adresse https publique, ou envoyée telle quelle (base64, 3 Mo au plus) */
function alexlia_atelier_image($a) {
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    $nom = sanitize_file_name((string) ($a['nom'] ?? ''));
    if (!empty($a['base64'])) {
        $bin = base64_decode(preg_replace('#^data:[^,]*,#', '', (string) $a['base64']), true);
        if ($bin === false || $bin === '' || strlen($bin) > 3 * MB_IN_BYTES) return new WP_Error('alexlia_image', 'Image illisible ou trop lourde.', ['status' => 400]);
        $tmp = wp_tempnam($nom ?: 'image');
        if (!$tmp || file_put_contents($tmp, $bin) === false) return new WP_Error('alexlia_image', 'Écriture impossible.', ['status' => 500]);
    } else {
        $url = esc_url_raw((string) ($a['url'] ?? ''));
        if (wp_parse_url($url, PHP_URL_SCHEME) !== 'https' || !wp_http_validate_url($url)) return new WP_Error('alexlia_image', 'Adresse refusée (https public seulement).', ['status' => 400]);
        $tmp = download_url($url, 60);
        if (is_wp_error($tmp)) return $tmp;
        if ($nom === '') $nom = sanitize_file_name(basename((string) wp_parse_url($url, PHP_URL_PATH)));
    }
    if ($nom === '' || !preg_match('/\.(jpe?g|png|gif|webp|avif|svg|ico)$/i', $nom)) { @unlink($tmp); return new WP_Error('alexlia_image', 'Nom de fichier obligatoire, avec son extension d’image.', ['status' => 400]); }
    if (preg_match('/\.svg$/i', $nom)) { @unlink($tmp); return new WP_Error('alexlia_image', 'Les SVG se posent dans le contenu, pas dans la médiathèque.', ['status' => 400]); }
    $id = media_handle_sideload(['name' => $nom, 'tmp_name' => $tmp], 0, sanitize_text_field((string) ($a['description'] ?? '')));
    if (is_wp_error($id)) { @unlink($tmp); return $id; }
    if (!empty($a['alt'])) update_post_meta($id, '_wp_attachment_image_alt', sanitize_text_field((string) $a['alt']));
    alexlia_conn_journal('Atelier : image ajoutée à la médiathèque (#' . (int) $id . ').');
    return ['ok' => true, 'image_id' => (int) $id, 'adresse' => wp_get_attachment_url($id)];
}

/* =========================================================================
 *  L'apparence du site : claire et sombre sont toujours prêtes ; le site s'ouvre en clair, sauf si le client choisit autre chose.
 *  clair (par défaut) / sombre : celle qui s'ouvre. auto : selon le réglage du téléphone du visiteur.
 *  Le visiteur bascule avec le bouton soleil / lune du site ; son choix est gardé dans son navigateur (minis-theme).
 *  Le visuel suit l'attribut data-theme posé sur <html> (couleurs en variables, deux jeux : clair et sombre).
 * ========================================================================= */
function alexlia_apparence() { $m = (string) get_option('alexlia_apparence', 'clair'); return in_array($m, ['auto', 'clair', 'sombre'], true) ? $m : 'clair'; }
function alexlia_apparence_regler($a) {
    $m = sanitize_key((string) ($a['mode'] ?? ''));
    if (!in_array($m, ['auto', 'clair', 'sombre'], true)) return new WP_Error('alexlia_apparence', 'Choix inconnu.', ['status' => 400]);
    update_option('alexlia_apparence', $m);
    alexlia_conn_journal('Apparence d’ouverture : ' . $m . '.');
    return ['ok' => true, 'mode' => $m];
}
add_action('wp_head', function () {
    $m = alexlia_apparence();
    $def = $m === 'sombre' ? '"dark"' : ($m === 'auto' ? '(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")' : '"light"');
    echo '<meta name="color-scheme" content="light dark">' . "\n";
    // le choix du visiteur (bouton soleil / lune) passe avant l'apparence d'ouverture ; posé avant l'affichage, sans clignotement
    echo '<script>(function(h){var t;try{t=localStorage.getItem("minis-theme")}catch(e){}h.setAttribute("data-theme",t==="dark"||t==="light"?t:' . $def . ');window.minisTheme=function(v){h.setAttribute("data-theme",v);try{localStorage.setItem("minis-theme",v)}catch(e){}};})(document.documentElement);</script>' . "\n";
}, 1);

/* ---------- lecture ---------- */
function alexlia_conn_types() { return ['page', 'post']; }
function alexlia_conn_post($id) {
    $p = get_post((int) $id);
    if (!$p || !in_array($p->post_type, alexlia_conn_types(), true) || in_array($p->post_status, ['trash', 'auto-draft', 'inherit'], true)) return null;
    return $p;
}
function alexlia_conn_infos() {
    return ['nom' => get_bloginfo('name'), 'slogan' => get_bloginfo('description'), 'url' => home_url('/'), 'wordpress' => get_bloginfo('version'), 'connecteur' => ALEXLIA_CONN_VERSION, 'mcp' => 1, 'edition' => 1, 'page_accueil' => (int) get_option('page_on_front')];
}
function alexlia_conn_lister($args) {
    $type = in_array($args['type'] ?? '', alexlia_conn_types(), true) ? $args['type'] : 'any';
    $q = get_posts(['post_type' => $type === 'any' ? alexlia_conn_types() : $type, 'post_status' => ['publish', 'draft', 'private'], 'numberposts' => 100, 'orderby' => 'menu_order title', 'order' => 'ASC']);
    $out = [];
    // 2.14.0 : publie (date de mise en ligne, horodatage) et role (accueil, boutique) en plus, pour « Mes pages » de l'espace client
    foreach ($q as $p) $out[] = ['id' => $p->ID, 'type' => $p->post_type, 'titre' => $p->post_title, 'statut' => $p->post_status, 'adresse' => get_permalink($p), 'modifie' => $p->post_modified,
        'publie' => $p->post_status === 'publish' ? (int) get_post_time('U', true, $p) : 0, 'role' => alexlia_conn_role($p)];
    return ['contenus' => $out];
}
/* Le rôle d'une page : l'accueil, une page de la boutique (WooCommerce), sinon rien */
function alexlia_conn_role($p) {
    if ($p->post_type !== 'page') return '';
    if ((int) get_option('page_on_front') === (int) $p->ID) return 'accueil';
    if (function_exists('wc_get_page_id')) foreach (['shop', 'cart', 'checkout', 'myaccount'] as $w) if ((int) wc_get_page_id($w) === (int) $p->ID) return 'boutique';
    return '';
}
function alexlia_conn_lire($args) {
    $p = alexlia_conn_post($args['id'] ?? 0);
    if (!$p) return new WP_Error('alexlia_introuvable', 'Contenu introuvable.', ['status' => 404]);
    $c = (string) $p->post_content;
    // avec un jeton : le contenu tel qu'il sera après les changements déjà préparés
    $b = alexlia_conn_brouillon($args['jeton'] ?? '');
    if ($b && isset($b['posts'][$p->ID]['contenu'])) $c = (string) $b['posts'][$p->ID]['contenu'];
    return ['id' => $p->ID, 'type' => $p->post_type, 'titre' => $p->post_title, 'contenu' => mb_substr($c, 0, 60000), 'tronque' => mb_strlen($c) > 60000, 'extrait' => $p->post_excerpt, 'adresse' => get_permalink($p)];
}

/* ---------- écriture (une révision est gardée avant chaque changement) ---------- */
function alexlia_conn_revision_avant($p) {
    if (!wp_revisions_enabled($p)) return 0;
    $rid = wp_save_post_revision($p->ID);
    if (!$rid) { $revs = wp_get_post_revisions($p->ID, ['numberposts' => 1]); $rid = $revs ? (int) array_key_first($revs) : 0; }
    return (int) $rid;
}
function alexlia_conn_propre($html) { return wp_kses_post((string) $html); }

function alexlia_conn_remplacer($args) {
    $p = alexlia_conn_post($args['id'] ?? 0);
    if (!$p) return new WP_Error('alexlia_introuvable', 'Contenu introuvable.', ['status' => 404]);
    $ancien = (string) ($args['ancien'] ?? '');
    $nouveau = alexlia_conn_propre($args['nouveau'] ?? '');
    if ($ancien === '' || mb_strlen($ancien) > 20000) return new WP_Error('alexlia_args', 'Texte à remplacer manquant.', ['status' => 400]);
    $n = substr_count($p->post_content, $ancien);
    if ($n === 0) return new WP_Error('alexlia_absent', 'Le texte à remplacer n’a pas été trouvé tel quel. Relisez la page.', ['status' => 409]);
    if ($n > 1 && empty($args['tous'])) return new WP_Error('alexlia_plusieurs', 'Le texte apparaît ' . $n . ' fois : précisez un passage plus long, ou demandez de tout remplacer.', ['status' => 409]);
    $rev = alexlia_conn_revision_avant($p);
    $contenu = $n > 1 ? str_replace($ancien, $nouveau, $p->post_content) : alexlia_conn_remplacer_un($p->post_content, $ancien, $nouveau);
    $r = wp_update_post(['ID' => $p->ID, 'post_content' => $contenu], true);
    if (is_wp_error($r)) return $r;
    alexlia_conn_journal('Texte remplacé sur « ' . $p->post_title . ' » (' . $n . ' fois).');
    return ['ok' => true, 'id' => $p->ID, 'remplacements' => $n, 'revision_avant' => $rev, 'adresse' => get_permalink($p)];
}
function alexlia_conn_remplacer_un($tout, $a, $b) {
    $i = strpos($tout, $a);
    return $i === false ? $tout : substr($tout, 0, $i) . $b . substr($tout, $i + strlen($a));
}
function alexlia_conn_modifier($args) {
    $p = alexlia_conn_post($args['id'] ?? 0);
    if (!$p) return new WP_Error('alexlia_introuvable', 'Contenu introuvable.', ['status' => 404]);
    $maj = ['ID' => $p->ID];
    if (isset($args['titre'])) $maj['post_title'] = sanitize_text_field((string) $args['titre']);
    if (isset($args['contenu'])) $maj['post_content'] = alexlia_conn_propre($args['contenu']);
    if (isset($args['extrait'])) $maj['post_excerpt'] = sanitize_textarea_field((string) $args['extrait']);
    if (count($maj) === 1) return new WP_Error('alexlia_args', 'Rien à modifier.', ['status' => 400]);
    $rev = alexlia_conn_revision_avant($p);
    $r = wp_update_post($maj, true);
    if (is_wp_error($r)) return $r;
    alexlia_conn_journal('Contenu modifié : « ' . ($maj['post_title'] ?? $p->post_title) . ' ».');
    return ['ok' => true, 'id' => $p->ID, 'revision_avant' => $rev, 'adresse' => get_permalink($p)];
}
function alexlia_conn_publier($args) {
    $titre = sanitize_text_field((string) ($args['titre'] ?? ''));
    $contenu = alexlia_conn_propre($args['contenu'] ?? '');
    if ($titre === '' || $contenu === '') return new WP_Error('alexlia_args', 'Titre et contenu obligatoires.', ['status' => 400]);
    $post = ['post_type' => 'post', 'post_status' => 'publish', 'post_title' => $titre, 'post_content' => $contenu];
    if (!empty($args['image_id'])) $img = (int) $args['image_id'];
    $id = wp_insert_post($post, true);
    if (is_wp_error($id)) return $id;
    if (!empty($img) && get_post($img) && get_post_type($img) === 'attachment') set_post_thumbnail($id, $img);
    alexlia_conn_journal('Actualité publiée : « ' . $titre . ' ».');
    return ['ok' => true, 'id' => (int) $id, 'adresse' => get_permalink($id)];
}
/* Importer une image envoyée par le client (uniquement depuis le site Alex & Co) */
function alexlia_conn_image($args) {
    $url = esc_url_raw((string) ($args['url'] ?? ''));
    // le site des Minis Monstres, sous son nom actuel ou son ancien nom (aled08.fr) : les photos déjà envoyées gardent leur adresse
    $src = wp_parse_url(alexlia_conn_source(), PHP_URL_HOST);
    $ok = [$src, 'aled08.fr', 'www.aled08.fr'];
    if (!$url || !in_array(wp_parse_url($url, PHP_URL_HOST), $ok, true)) return new WP_Error('alexlia_image', 'Image refusée : elle doit venir du site des Minis Monstres.', ['status' => 400]);
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    $id = media_sideload_image($url, 0, sanitize_text_field((string) ($args['description'] ?? '')), 'id');
    if (is_wp_error($id)) return $id;
    alexlia_conn_journal('Image ajoutée à la médiathèque (#' . (int) $id . ').');
    return ['ok' => true, 'image_id' => (int) $id, 'adresse' => wp_get_attachment_url($id), 'balise' => wp_get_attachment_image($id, 'large')];
}
/* Réglages autorisés : nom et slogan du site seulement */
function alexlia_conn_reglage($args) {
    $ok = ['nom' => 'blogname', 'slogan' => 'blogdescription'];
    $nom = (string) ($args['nom'] ?? '');
    if (!isset($ok[$nom])) return new WP_Error('alexlia_reglage', 'Réglage non autorisé.', ['status' => 403]);
    $avant = get_option($ok[$nom]);
    update_option($ok[$nom], sanitize_text_field((string) ($args['valeur'] ?? '')));
    alexlia_conn_journal('Réglage « ' . $nom . ' » changé.');
    return ['ok' => true, 'avant' => $avant];
}
/* Annuler : remettre une révision gardée avant un changement de Bricou */
function alexlia_conn_restaurer($args) {
    $rid = (int) ($args['revision'] ?? 0);
    $rev = $rid ? wp_get_post_revision($rid) : null;
    if (!$rev) return new WP_Error('alexlia_revision', 'Révision introuvable.', ['status' => 404]);
    $parent = alexlia_conn_post($rev->post_parent);
    if (!$parent) return new WP_Error('alexlia_revision', 'Contenu introuvable.', ['status' => 404]);
    $r = wp_restore_post_revision($rid);
    if (!$r) return new WP_Error('alexlia_revision', 'Restauration impossible.', ['status' => 500]);
    alexlia_conn_journal('Changement annulé sur « ' . $parent->post_title . ' ».');
    return ['ok' => true, 'id' => $parent->ID];
}

/* =========================================================================
 *  Aperçu avant mise en ligne : Bricou prépare les changements dans un brouillon (jeton),
 *  le client les voit sur son vrai site avec ?alexlia_apercu=jeton, puis confirme : « appliquer ».
 * ========================================================================= */
function alexlia_conn_jeton_ok($j) { return is_string($j) && preg_match('/^[A-Za-z0-9]{24,64}$/', $j); }
function alexlia_conn_brouillon($j) {
    if (!alexlia_conn_jeton_ok($j)) return null;
    $b = get_transient('alexlia_ap_' . $j);
    return is_array($b) ? $b : null;
}
function alexlia_conn_brouillon_set($j, $b) { set_transient('alexlia_ap_' . $j, $b, 21 * DAY_IN_SECONDS); }
function alexlia_conn_apercu_url($j, $url) { return add_query_arg('alexlia_apercu', $j, $url); }

function alexlia_conn_preparer($args) {
    $j = (string) ($args['jeton'] ?? '');
    if (!alexlia_conn_jeton_ok($j)) return new WP_Error('alexlia_jeton', 'Jeton d’aperçu invalide.', ['status' => 400]);
    $b = alexlia_conn_brouillon($j) ?: ['posts' => [], 'articles' => [], 'reglages' => [], 'cree' => time()];
    $op = (string) ($args['op'] ?? '');
    if ($op === 'remplacer' || $op === 'modifier') {
        $p = alexlia_conn_post($args['id'] ?? 0);
        if (!$p) return new WP_Error('alexlia_introuvable', 'Contenu introuvable.', ['status' => 404]);
        $d = $b['posts'][$p->ID] ?? [];
        $base = isset($d['contenu']) ? (string) $d['contenu'] : (string) $p->post_content;
        if ($op === 'remplacer') {
            $ancien = (string) ($args['ancien'] ?? '');
            $nouveau = alexlia_conn_propre($args['nouveau'] ?? '');
            if ($ancien === '' || mb_strlen($ancien) > 20000) return new WP_Error('alexlia_args', 'Texte à remplacer manquant.', ['status' => 400]);
            $n = substr_count($base, $ancien);
            if ($n === 0) return new WP_Error('alexlia_absent', 'Le texte à remplacer n’a pas été trouvé tel quel. Relisez la page (avec le jeton).', ['status' => 409]);
            if ($n > 1 && empty($args['tous'])) return new WP_Error('alexlia_plusieurs', 'Le texte apparaît ' . $n . ' fois : précisez un passage plus long, ou demandez de tout remplacer.', ['status' => 409]);
            $d['contenu'] = $n > 1 ? str_replace($ancien, $nouveau, $base) : alexlia_conn_remplacer_un($base, $ancien, $nouveau);
        } else {
            if (!isset($args['titre']) && !isset($args['contenu'])) return new WP_Error('alexlia_args', 'Rien à modifier.', ['status' => 400]);
            if (isset($args['titre'])) $d['titre'] = sanitize_text_field((string) $args['titre']);
            if (isset($args['contenu'])) $d['contenu'] = alexlia_conn_propre($args['contenu']);
        }
        $b['posts'][$p->ID] = $d;
        alexlia_conn_brouillon_set($j, $b);
        return ['ok' => true, 'prepare' => true, 'id' => $p->ID, 'apercu' => alexlia_conn_apercu_url($j, get_permalink($p)), 'adresse' => get_permalink($p)];
    }
    if ($op === 'publier') {
        $titre = sanitize_text_field((string) ($args['titre'] ?? ''));
        $contenu = alexlia_conn_propre($args['contenu'] ?? '');
        if ($titre === '' || $contenu === '') return new WP_Error('alexlia_args', 'Titre et contenu obligatoires.', ['status' => 400]);
        $b['articles'][] = ['titre' => $titre, 'contenu' => $contenu, 'image_id' => (int) ($args['image_id'] ?? 0)];
        alexlia_conn_brouillon_set($j, $b);
        $k = count($b['articles']) - 1;
        return ['ok' => true, 'prepare' => true, 'apercu' => alexlia_conn_apercu_url($j, add_query_arg('alexlia_article', $k, home_url('/')))];
    }
    if ($op === 'reglage') {
        $ok = ['nom' => 'blogname', 'slogan' => 'blogdescription'];
        $nom = (string) ($args['nom'] ?? '');
        if (!isset($ok[$nom])) return new WP_Error('alexlia_reglage', 'Réglage non autorisé.', ['status' => 403]);
        $b['reglages'][$nom] = sanitize_text_field((string) ($args['valeur'] ?? ''));
        alexlia_conn_brouillon_set($j, $b);
        $apercu = alexlia_conn_apercu_url($j, home_url('/'));
        // le nom s'affiche-t-il vraiment sur le site ? Certains thèmes l'écrivent en dur : le réglage ne change alors rien à l'écran.
        $visible = alexlia_conn_texte_visible($apercu, $b['reglages'][$nom]);
        $avant = (string) get_option($ok[$nom]);
        $remplace = false;
        // le thème écrit le nom lui-même : on remplace aussi l'ancien nom à l'écran (aperçu, puis site après l'accord du client)
        if ($visible === false && $avant !== '' && $avant !== $b['reglages'][$nom]) { // nom ou slogan écrit en dur par le thème
            $b['affichages'] = array_values(array_filter((array) ($b['affichages'] ?? []), function ($a) use ($avant) { return ($a['ancien'] ?? '') !== $avant; }));
            $b['affichages'][] = ['ancien' => $avant, 'nouveau' => $b['reglages'][$nom]];
            alexlia_conn_brouillon_set($j, $b);
            $visible = alexlia_conn_texte_visible($apercu, $b['reglages'][$nom]);
            $remplace = $visible === true;
        }
        $b['alertes'][$nom] = $visible === false ? 'Ce texte n’apparaît pas sur la page : le thème du site l’écrit lui-même et je n’ai pas pu le remplacer à l’écran.' : ($remplace ? 'Le thème du site écrit ce nom lui-même : il est aussi remplacé à l’écran (en-tête, pied de page…).' : '');
        alexlia_conn_brouillon_set($j, $b);
        return ['ok' => true, 'prepare' => true, 'avant' => $avant, 'apercu' => $apercu, 'visible_sur_le_site' => $visible, 'remplacement_affichage' => $remplace,
            'note' => $visible === false ? 'ATTENTION : le nouveau texte ne s’affiche PAS sur la page d’accueil (le thème l’écrit en dur). Le réglage ne change que l’onglet du navigateur et le référencement.' : ($remplace ? 'Le thème écrit le nom en dur : l’ancien nom est aussi remplacé à l’écran par le nouveau, visible dans l’aperçu.' : '')];
    }
    if ($op === 'affichage') {
        // un texte que le thème écrit lui-même (en-tête, accroche, pied de page…) : remplacé à l'écran dans l'aperçu, puis sur le site après l'accord du client
        $anc = trim((string) ($args['ancien'] ?? '')); $nou = trim((string) ($args['nouveau'] ?? ''));
        $limite = function_exists('alexlia_mcp_limites') ? alexlia_mcp_limites('affichage_remplacer', ['ancien' => $anc, 'nouveau' => $nou]) : null;
        if (is_wp_error($limite)) return new WP_Error('alexlia_args', $limite->get_error_message(), ['status' => 400]);
        if (mb_strlen($anc) < 4 || mb_strlen($anc) > 300 || $nou === '' || mb_strlen($nou) > 600 || $anc === $nou) return new WP_Error('alexlia_args', 'Textes manquants, trop courts ou trop longs.', ['status' => 400]);
        $b['affichages'] = array_values(array_filter((array) ($b['affichages'] ?? []), function ($a) use ($anc) { return ($a['ancien'] ?? '') !== $anc; }));
        $b['affichages'][] = ['ancien' => $anc, 'nouveau' => $nou];
        alexlia_conn_brouillon_set($j, $b);
        $apercu = alexlia_conn_apercu_url($j, home_url('/'));
        $visible = alexlia_conn_texte_visible($apercu, $nou);
        return ['ok' => true, 'prepare' => true, 'apercu' => $apercu, 'visible_sur_le_site' => $visible,
            'note' => $visible === false ? 'ATTENTION : le nouveau texte n’apparaît toujours pas sur la page d’accueil : vérifiez que « ancien » est écrit exactement comme à l’écran, ou que le texte est sur une autre page.' : 'Le nouveau texte est visible dans l’aperçu.'];
    }
    if ($op === 'produit_creer' || $op === 'produit_modifier') {
        // la boutique : le produit n'existe pas (ou ne change pas) tant que le client n'a pas validé ; il est créé / modifié à l'accord (appliquer)
        $champs = alexlia_conn_produit_champs($args, $op === 'produit_creer');
        if (is_wp_error($champs)) return $champs;
        if ($op === 'produit_modifier') {
            $prod = wc_get_product((int) ($args['id'] ?? 0));
            if (!$prod || !in_array($prod->get_type(), ['simple', 'variable', 'external'], true) || $prod->get_status() === 'trash') return new WP_Error('alexlia_introuvable', 'Produit introuvable.', ['status' => 404]);
            $champs['id'] = $prod->get_id();
            $champs['avant'] = ['nom' => $prod->get_name(), 'prix' => (string) $prod->get_regular_price()];
        } elseif (function_exists('alexlia_mcp_compter') && !alexlia_mcp_compter('produits', 3)) return new WP_Error('alexlia_limite', 'Limite atteinte : trois produits créés par heure au plus.', ['status' => 429]);
        $b['produits'][] = ['op' => $op === 'produit_creer' ? 'creer' : 'modifier'] + $champs;
        alexlia_conn_brouillon_set($j, $b);
        return ['ok' => true, 'prepare' => true, 'apercu' => '', 'note' => 'Préparé : le produit sera ' . ($op === 'produit_creer' ? 'créé dans la boutique' : 'modifié') . ' après l’accord du client (rien n’est en ligne avant).'];
    }
    return new WP_Error('alexlia_args', 'Opération inconnue.', ['status' => 400]);
}

/* ---------- La boutique (WooCommerce) : produits ---------- */
function alexlia_conn_produit_champs($a, $creation) {
    if (!function_exists('wc_get_product') || !class_exists('WC_Product_Simple')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $c = [];
    if (isset($a['nom'])) { $c['nom'] = sanitize_text_field((string) $a['nom']); if ($c['nom'] === '' || mb_strlen($c['nom']) > 120) return new WP_Error('alexlia_args', 'Nom de produit vide ou trop long.', ['status' => 400]); }
    // 2.6.0 : « sans_prix » : l'article est présenté sans prix (prix vide dans WooCommerce : il ne s'achète pas en ligne)
    if (!empty($a['sans_prix'])) $c['prix'] = '';
    elseif (isset($a['prix'])) {
        $p = (float) str_replace(',', '.', preg_replace('/[^\d,.]/', '', (string) $a['prix']));
        if ($p < 0.5 || $p > 5000) return new WP_Error('alexlia_args', 'Prix hors limites (entre 0,50 € et 5 000 €) : demandez le prix au client.', ['status' => 400]);
        $c['prix'] = wc_format_decimal($p);
    }
    if (isset($a['prix_promo']) && $a['prix_promo'] !== '' && $a['prix_promo'] !== null) {
        $p = (float) str_replace(',', '.', preg_replace('/[^\d,.]/', '', (string) $a['prix_promo']));
        if ($p < 0.5 || $p > 5000) return new WP_Error('alexlia_args', 'Prix promo hors limites.', ['status' => 400]);
        $c['prix_promo'] = wc_format_decimal($p);
    }
    if (isset($a['description'])) $c['description'] = mb_substr(alexlia_conn_propre((string) $a['description']), 0, 3000);
    if (isset($a['en_stock'])) $c['en_stock'] = (bool) $a['en_stock'];
    if (!empty($a['image_id']) && get_post_type((int) $a['image_id']) === 'attachment') $c['image_id'] = (int) $a['image_id'];
    if (!empty($a['categorie']) && taxonomy_exists('product_cat')) {
        $t = get_term_by('name', sanitize_text_field((string) $a['categorie']), 'product_cat');
        if ($t) $c['categorie'] = (int) $t->term_id;
    }
    if ($creation && (empty($c['nom']) || empty($c['prix']))) return new WP_Error('alexlia_args', 'Nom et prix obligatoires pour créer un produit.', ['status' => 400]);
    if (!$creation && count($c) < 1) return new WP_Error('alexlia_args', 'Rien à modifier.', ['status' => 400]);
    return $c;
}
function alexlia_conn_produit_appliquer($pr) {
    if (!function_exists('wc_get_product')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    if (($pr['op'] ?? '') === 'creer') { $p = new WC_Product_Simple(); $p->set_status('publish'); $p->set_catalog_visibility('visible'); }
    else { $p = wc_get_product((int) ($pr['id'] ?? 0)); if (!$p) return new WP_Error('alexlia_introuvable', 'Produit introuvable.', ['status' => 404]); }
    if (isset($pr['nom'])) $p->set_name($pr['nom']);
    if (isset($pr['prix'])) $p->set_regular_price($pr['prix']);
    if (isset($pr['prix_promo'])) $p->set_sale_price($pr['prix_promo']);
    if (isset($pr['description'])) { $p->set_description($pr['description']); if (($pr['op'] ?? '') === 'creer') $p->set_short_description(wp_trim_words(wp_strip_all_tags($pr['description']), 30)); }
    if (isset($pr['en_stock'])) $p->set_stock_status($pr['en_stock'] ? 'instock' : 'outofstock');
    if (isset($pr['image_id'])) $p->set_image_id($pr['image_id']);
    if (isset($pr['categorie'])) $p->set_category_ids([(int) $pr['categorie']]);
    $id = $p->save();
    alexlia_conn_journal((($pr['op'] ?? '') === 'creer' ? 'Produit créé' : 'Produit modifié') . ' après accord du client : « ' . $p->get_name() . ' » (' . $p->get_regular_price() . ' €).');
    return ['id' => (int) $id, 'titre' => $p->get_name(), 'adresse' => get_permalink($id)];
}

/* =========================================================================
 *  Ma boutique : le client gère tout depuis son espace (18 novembre 2026)
 *  Les prix et la mise en vente de ses produits, ses moyens de paiement (Stripe, PayPal, virement, chèque, paiement à la livraison)
 *  et ses commandes. Les clés de paiement ne sont jamais renvoyées à l'espace client ni écrites dans le journal.
 * ========================================================================= */
/* Le catalogue : les produits de la boutique (30 par page), avec leur prix actuel */
function alexlia_bg_catalogue($a) {
    if (!function_exists('wc_get_products')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $page = max(1, (int) ($a['page'] ?? 1));
    $lim = min(100, max(1, (int) ($a['limite'] ?? 30)));
    $r = wc_get_products(['limit' => $lim, 'page' => $page, 'paginate' => true, 'status' => ['publish', 'draft', 'private'], 'orderby' => 'date', 'order' => 'DESC', 'type' => ['simple', 'variable', 'external', 'grouped']]);
    $o = [];
    foreach ($r->products as $p) {
        $img = $p->get_image_id() ? wp_get_attachment_image_url($p->get_image_id(), 'medium') : '';
        $o[] = ['id' => $p->get_id(), 'nom' => $p->get_name(), 'type' => $p->get_type(), 'prix' => (string) ($p->get_regular_price() !== '' ? $p->get_regular_price() : $p->get_price()), 'a_partir' => $p->get_type() !== 'simple' && $p->get_price() !== '', 'prix_promo' => (string) $p->get_sale_price(), 'statut' => $p->get_status(),
            'en_stock' => $p->get_stock_status() === 'instock', 'image' => (string) $img, 'adresse' => (string) get_permalink($p->get_id()), 'modifiable' => $p->get_type() === 'simple', 'categories' => array_map('intval', (array) $p->get_category_ids()), 'description' => mb_substr(wp_strip_all_tags((string) $p->get_description()), 0, 3000)];
    }
    return ['produits' => $o, 'total' => (int) $r->total, 'pages' => (int) $r->max_num_pages, 'devise' => get_woocommerce_currency()];
}
/* Le prix, la promo, le stock et la mise en vente d'un produit simple. Une trace des anciennes valeurs reste dans le journal. */
function alexlia_bg_produit_regler($a) {
    if (!function_exists('wc_get_product')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    if (function_exists('alexlia_mcp_compter') && !alexlia_mcp_compter('prix_client', 60)) return new WP_Error('alexlia_limite', 'Trop de changements en une heure : réessayez plus tard.', ['status' => 429]);
    $p = wc_get_product((int) ($a['id'] ?? 0));
    if (!$p || $p->get_type() !== 'simple' || $p->get_status() === 'trash') return new WP_Error('alexlia_introuvable', 'Produit introuvable (seuls les produits simples se règlent ici).', ['status' => 404]);
    $avant = $p->get_regular_price() . ' €' . ($p->get_sale_price() !== '' ? ' (promo ' . $p->get_sale_price() . ' €)' : '') . ', ' . $p->get_status() . ', ' . $p->get_stock_status();
    $nb = function ($v) { return (float) str_replace(',', '.', preg_replace('/[^\d,.]/', '', (string) $v)); };
    if (isset($a['prix'])) {
        $v = $nb($a['prix']);
        if ($v < 0.5 || $v > 5000) return new WP_Error('alexlia_args', 'Prix hors limites (entre 0,50 € et 5 000 €).', ['status' => 400]);
        $p->set_regular_price(wc_format_decimal($v));
    }
    if (array_key_exists('prix_promo', $a)) {
        if ($a['prix_promo'] === '' || $a['prix_promo'] === null) $p->set_sale_price('');
        else {
            $v = $nb($a['prix_promo']);
            if ($v < 0.5 || $v >= (float) $p->get_regular_price()) return new WP_Error('alexlia_args', 'Le prix promo doit être plus bas que le prix normal.', ['status' => 400]);
            $p->set_sale_price(wc_format_decimal($v));
        }
    }
    if (isset($a['en_stock'])) $p->set_stock_status(!empty($a['en_stock']) ? 'instock' : 'outofstock');
    if (isset($a['statut']) && in_array($a['statut'], ['publish', 'draft'], true)) $p->set_status($a['statut']);
    $p->save();
    alexlia_conn_journal('Produit réglé par le client depuis son espace : « ' . $p->get_name() . ' ». Avant : ' . $avant . '.');
    return ['ok' => true, 'id' => $p->get_id()];
}
/* Les moyens de paiement : ceux de WooCommerce, ce qu'on sait régler depuis l'espace, et ce qui est installé */
function alexlia_bg_gateways_connus() {
    return [
        'stripe' => ['plugin' => 'woocommerce-gateway-stripe/woocommerce-gateway-stripe.php', 'nom' => 'Carte bancaire (Stripe)'],
        'ppcp-gateway' => ['plugin' => 'woocommerce-paypal-payments/woocommerce-paypal-payments.php', 'nom' => 'PayPal'],
        'bacs' => ['plugin' => '', 'nom' => 'Virement bancaire'],
        'cheque' => ['plugin' => '', 'nom' => 'Chèque'],
        'cod' => ['plugin' => '', 'nom' => 'Paiement à la livraison'],
    ];
}
function alexlia_bg_paiements_lire() {
    if (!function_exists('WC')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    require_once ABSPATH . 'wp-admin/includes/plugin.php';
    $connus = alexlia_bg_gateways_connus();
    $out = [];
    $presentes = WC()->payment_gateways() ? WC()->payment_gateways()->payment_gateways() : [];
    foreach ($connus as $id => $c) {
        $installe = $c['plugin'] === '' || is_plugin_active($c['plugin']) || isset($presentes[$id]);
        $g = $presentes[$id] ?? null;
        $set = get_option('woocommerce_' . $id . '_settings', []);
        $set = is_array($set) ? $set : [];
        $ligne = ['id' => $id, 'nom' => $c['nom'], 'installe' => (bool) $installe, 'actif' => $g ? $g->enabled === 'yes' : (($set['enabled'] ?? '') === 'yes'), 'config_url' => admin_url('admin.php?page=wc-settings&tab=checkout&section=' . $id)];
        if ($id === 'stripe') {
            $test = ($set['testmode'] ?? 'no') === 'yes';
            $ligne['mode'] = $test ? 'test' : 'reel';
            $ligne['cles'] = $test ? (!empty($set['test_publishable_key']) && !empty($set['test_secret_key'])) : (!empty($set['publishable_key']) && !empty($set['secret_key']));
        } elseif ($id === 'bacs') {
            $cptes = get_option('woocommerce_bacs_accounts', []);
            $c0 = is_array($cptes) && $cptes ? $cptes[0] : [];
            $ligne['compte'] = ['titulaire' => (string) ($c0['account_name'] ?? ''), 'banque' => (string) ($c0['bank_name'] ?? ''), 'iban' => (string) ($c0['iban'] ?? ''), 'bic' => (string) ($c0['bic'] ?? '')];
        } elseif ($id === 'cheque') {
            $ligne['instructions'] = (string) ($set['instructions'] ?? '');
        }
        $out[] = $ligne;
    }
    $autres = [];
    foreach ($presentes as $id => $g) if (!isset($connus[$id])) $autres[] = ['id' => $id, 'nom' => wp_strip_all_tags($g->get_method_title() ?: $g->title), 'actif' => $g->enabled === 'yes', 'config_url' => admin_url('admin.php?page=wc-settings&tab=checkout&section=' . $id)];
    return ['paiements' => $out, 'autres' => $autres, 'devise' => get_woocommerce_currency()];
}
function alexlia_bg_paiement_regler($a) {
    if (!function_exists('WC')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    if (function_exists('alexlia_mcp_compter') && !alexlia_mcp_compter('paiement_client', 20)) return new WP_Error('alexlia_limite', 'Trop de changements en une heure : réessayez plus tard.', ['status' => 429]);
    require_once ABSPATH . 'wp-admin/includes/plugin.php';
    $id = sanitize_key((string) ($a['id'] ?? ''));
    $connus = alexlia_bg_gateways_connus();
    $presentes = WC()->payment_gateways() ? WC()->payment_gateways()->payment_gateways() : [];
    if (!isset($connus[$id]) && !isset($presentes[$id])) return new WP_Error('alexlia_introuvable', 'Moyen de paiement inconnu.', ['status' => 404]);
    if (isset($connus[$id]) && $connus[$id]['plugin'] !== '' && !is_plugin_active($connus[$id]['plugin']) && !isset($presentes[$id])) return new WP_Error('alexlia_args', 'Ce moyen de paiement n’est pas encore installé sur votre site : nous pouvons l’installer.', ['status' => 400]);
    $cle = 'woocommerce_' . $id . '_settings';
    $set = get_option($cle, []);
    $set = is_array($set) ? $set : [];
    $actif = !empty($a['actif']);
    $note = [];
    if ($id === 'stripe' && !empty($a['cles']) && is_array($a['cles'])) {
        $pk = trim((string) ($a['cles']['publiable'] ?? '')); $sk = trim((string) ($a['cles']['secrete'] ?? ''));
        $test = !empty($a['cles']['test']);
        if ($pk !== '' || $sk !== '') {
            if (!preg_match('/^pk_(test|live)_[A-Za-z0-9]{10,}$/', $pk) || !preg_match('/^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/', $sk)) return new WP_Error('alexlia_args', 'Les clés Stripe n’ont pas le bon format (elles commencent par pk_ et sk_).', ['status' => 400]);
            if ((strpos($pk, '_test_') !== false) !== $test || (strpos($sk, '_test_') !== false) !== $test) return new WP_Error('alexlia_args', $test ? 'Pour le mode test, utilisez des clés de test (pk_test_ et sk_test_).' : 'Pour le mode réel, utilisez des clés réelles (pk_live_ et sk_live_).', ['status' => 400]);
            // on vérifie la clé secrète auprès de Stripe avant de la garder
            $r = wp_remote_get('https://api.stripe.com/v1/balance', ['timeout' => 15, 'headers' => ['Authorization' => 'Bearer ' . $sk]]);
            if (is_wp_error($r) || (int) wp_remote_retrieve_response_code($r) === 401) return new WP_Error('alexlia_args', 'Stripe n’accepte pas cette clé secrète : vérifiez-la dans votre compte Stripe.', ['status' => 400]);
            $set['testmode'] = $test ? 'yes' : 'no';
            $set[$test ? 'test_publishable_key' : 'publishable_key'] = $pk;
            $set[$test ? 'test_secret_key' : 'secret_key'] = $sk;
            $note[] = 'clés enregistrées (' . ($test ? 'test' : 'réel') . ')';
        }
    }
    if ($id === 'bacs' && !empty($a['compte']) && is_array($a['compte'])) {
        $iban = strtoupper(preg_replace('/\s+/', '', (string) ($a['compte']['iban'] ?? '')));
        if ($iban !== '' && !preg_match('/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/', $iban)) return new WP_Error('alexlia_args', 'L’IBAN n’a pas le bon format.', ['status' => 400]);
        update_option('woocommerce_bacs_accounts', [['account_name' => sanitize_text_field((string) ($a['compte']['titulaire'] ?? '')), 'account_number' => '', 'sort_code' => '', 'bank_name' => sanitize_text_field((string) ($a['compte']['banque'] ?? '')), 'iban' => $iban, 'bic' => strtoupper(sanitize_text_field((string) ($a['compte']['bic'] ?? '')))]]);
        $note[] = 'coordonnées bancaires enregistrées';
    }
    if ($id === 'cheque' && isset($a['instructions'])) { $set['instructions'] = sanitize_textarea_field((string) $a['instructions']); $note[] = 'instructions enregistrées'; }
    $set['enabled'] = $actif ? 'yes' : 'no';
    update_option($cle, $set);
    alexlia_conn_journal('Moyen de paiement « ' . $id . ' » réglé par le client depuis son espace : ' . ($actif ? 'activé' : 'désactivé') . ($note ? ', ' . implode(', ', $note) : '') . '.');
    return ['ok' => true];
}
/* Installer l'extension de paiement officielle (Stripe ou PayPal) depuis le répertoire WordPress, puis l'activer.
 * Le moyen de paiement reste DÉSACTIVÉ tant que le client ne l'a pas réglé (clés Stripe, ou connexion PayPal). */
function alexlia_bg_paiement_installer($a) {
    if (!function_exists('WC')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    if (function_exists('alexlia_mcp_compter') && !alexlia_mcp_compter('paiement_installer', 4)) return new WP_Error('alexlia_limite', 'Trop d’installations en une heure : réessayez plus tard.', ['status' => 429]);
    $id = sanitize_key((string) ($a['id'] ?? ''));
    $slugs = ['stripe' => 'woocommerce-gateway-stripe', 'ppcp-gateway' => 'woocommerce-paypal-payments'];
    if (!isset($slugs[$id])) return new WP_Error('alexlia_args', 'Seules les extensions Stripe et PayPal s’installent ici.', ['status' => 400]);
    $connus = alexlia_bg_gateways_connus();
    $fichier = $connus[$id]['plugin'];
    require_once ABSPATH . 'wp-admin/includes/plugin.php';
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/misc.php';
    require_once ABSPATH . 'wp-admin/includes/plugin-install.php';
    require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
    if (defined('DISALLOW_FILE_MODS') && DISALLOW_FILE_MODS) return new WP_Error('alexlia_args', 'Ce site interdit l’installation d’extensions : nous nous en occupons.', ['status' => 400]);
    if (!file_exists(WP_PLUGIN_DIR . '/' . $fichier)) {
        $api = plugins_api('plugin_information', ['slug' => $slugs[$id], 'fields' => ['sections' => false]]);
        if (is_wp_error($api) || empty($api->download_link)) return new WP_Error('alexlia_args', 'L’extension n’a pas pu être trouvée. Réessayez plus tard.', ['status' => 502]);
        $up = new Plugin_Upgrader(new WP_Ajax_Upgrader_Skin());
        $r = $up->install($api->download_link);
        if (is_wp_error($r) || !$r) return new WP_Error('alexlia_args', 'L’installation n’a pas abouti' . (is_wp_error($r) ? ' : ' . $r->get_error_message() : '') . '.', ['status' => 502]);
    }
    if (!is_plugin_active($fichier)) {
        $r = activate_plugin($fichier);
        if (is_wp_error($r)) return new WP_Error('alexlia_args', 'L’extension est installée mais n’a pas pu être activée : ' . $r->get_error_message(), ['status' => 502]);
    }
    // le moyen de paiement reste éteint tant qu'il n'est pas réglé
    $cle = 'woocommerce_' . $id . '_settings';
    $set = get_option($cle, []);
    if (!is_array($set) || !isset($set['enabled'])) { $set = is_array($set) ? $set : []; $set['enabled'] = 'no'; update_option($cle, $set); }
    alexlia_conn_journal('Extension de paiement installée par le client depuis son espace : ' . $slugs[$id] . '.');
    return ['ok' => true, 'config_url' => admin_url('admin.php?page=wc-settings&tab=checkout&section=' . $id)];
}
/* Les dernières commandes (lecture seule) */
function alexlia_bg_commandes_lire() {
    if (!function_exists('wc_get_orders')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $o = [];
    foreach (wc_get_orders(['limit' => 15, 'orderby' => 'date', 'order' => 'DESC', 'type' => 'shop_order']) as $c) {
        $o[] = ['id' => (int) $c->get_id(), 'numero' => (string) $c->get_order_number(), 'date' => $c->get_date_created() ? $c->get_date_created()->date('Y-m-d H:i') : '', 'statut' => wc_get_order_status_name($c->get_status()), 'statut_id' => $c->get_status(),
            'total' => (string) $c->get_total(), 'client' => trim($c->get_billing_first_name() . ' ' . mb_substr($c->get_billing_last_name(), 0, 1) . '.'), 'articles' => (int) $c->get_item_count(), 'adresse' => $c->get_edit_order_url()];
    }
    $hpos = class_exists('\\Automattic\\WooCommerce\\Utilities\\OrderUtil') && \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();
    return ['commandes' => $o, 'devise' => get_woocommerce_currency(), 'liste' => $hpos ? admin_url('admin.php?page=wc-orders') : admin_url('edit.php?post_type=shop_order')];
}

/* Faire avancer une commande avec les statuts de WooCommerce (2.5.0) : « en cours » (payée, à préparer) ou « terminée » (expédiée ou remise).
 * C'est WooCommerce qui envoie ses propres e-mails au client de la boutique. Rien d'autre n'est possible d'ici (pas de remboursement). */
function alexlia_bg_commande_statut($a) {
    if (!function_exists('wc_get_order')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $o = wc_get_order((int) ($a['id'] ?? 0));
    $vers = sanitize_key((string) ($a['statut'] ?? ''));
    if (!$o || $o->get_type() !== 'shop_order') return new WP_Error('alexlia_args', 'Commande introuvable.', ['status' => 404]);
    if (!in_array($vers, ['processing', 'completed'], true)) return new WP_Error('alexlia_args', 'Ce statut ne se règle pas d’ici.', ['status' => 400]);
    if (!in_array($o->get_status(), ['pending', 'on-hold', 'processing'], true)) return new WP_Error('alexlia_args', 'Cette commande ne peut plus changer d’ici.', ['status' => 400]);
    $o->update_status($vers, 'Statut changé par le client depuis son espace Les Minis Monstres.');
    alexlia_conn_journal('Commande n° ' . $o->get_order_number() . ' passée à « ' . wc_get_order_status_name($vers) . ' » depuis l’espace client.');
    return ['ok' => true, 'statut' => wc_get_order_status_name($vers)];
}

/* La livraison, avec les modes d'expédition de WooCommerce (2.5.0) : forfait, livraison gratuite à partir d'un montant, retrait sur place.
 * On règle la zone « France » de la boutique (créée si besoin). Les autres zones, plus fines, restent dans WooCommerce. */
function alexlia_bg_livraison_zone($creer = false) {
    if (!class_exists('WC_Shipping_Zones')) return null;
    foreach (WC_Shipping_Zones::get_zones() as $z) {
        foreach ((array) ($z['zone_locations'] ?? []) as $l) if ($l->type === 'country' && $l->code === 'FR') return new WC_Shipping_Zone((int) $z['zone_id']);
    }
    if (!$creer) return null;
    $zone = new WC_Shipping_Zone();
    $zone->set_zone_name('France');
    $zone->add_location('FR', 'country');
    $zone->save();
    return $zone;
}
function alexlia_bg_livraison_lire() {
    if (!class_exists('WC_Shipping_Zones')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $r = ['forfait' => ['actif' => false, 'prix' => ''], 'gratuit' => ['actif' => false, 'minimum' => ''], 'retrait' => ['actif' => false], 'reglages' => admin_url('admin.php?page=wc-settings&tab=shipping'), 'devise' => get_woocommerce_currency()];
    $zone = alexlia_bg_livraison_zone();
    if (!$zone) return $r;
    foreach ($zone->get_shipping_methods() as $m) {
        $on = $m->enabled === 'yes';
        if ($m->id === 'flat_rate' && !$r['forfait']['actif']) $r['forfait'] = ['actif' => $on, 'prix' => (string) $m->get_option('cost')];
        if ($m->id === 'free_shipping' && !$r['gratuit']['actif']) $r['gratuit'] = ['actif' => $on, 'minimum' => $m->get_option('requires') === 'min_amount' ? (string) $m->get_option('min_amount') : ''];
        if ($m->id === 'local_pickup' && !$r['retrait']['actif']) $r['retrait'] = ['actif' => $on];
    }
    return $r;
}
function alexlia_bg_livraison_regler($a) {
    if (!class_exists('WC_Shipping_Zones')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $zone = alexlia_bg_livraison_zone(true);
    $nombre = function ($v) { $v = (float) str_replace(',', '.', preg_replace('/[^\d,.]/', '', (string) $v)); return $v > 0 && $v < 10000 ? (string) round($v, 2) : ''; };
    $voulu = [
        'flat_rate' => [!empty($a['forfait']), ['cost' => $nombre($a['forfait_prix'] ?? ''), 'title' => 'Livraison']],
        'free_shipping' => [!empty($a['gratuit']), ($min = $nombre($a['gratuit_minimum'] ?? '')) !== '' ? ['requires' => 'min_amount', 'min_amount' => $min, 'title' => 'Livraison gratuite'] : ['requires' => '', 'title' => 'Livraison gratuite']],
        'local_pickup' => [!empty($a['retrait']), ['title' => 'Retrait sur place']],
    ];
    if ($voulu['flat_rate'][0] && $voulu['flat_rate'][1]['cost'] === '') return new WP_Error('alexlia_args', 'Indiquez le prix de la livraison.', ['status' => 400]);
    global $wpdb;
    foreach ($voulu as $type => [$actif, $opts]) {
        $inst = 0;
        foreach ($zone->get_shipping_methods() as $m) if ($m->id === $type) { $inst = (int) $m->instance_id; break; }
        if (!$inst && !$actif) continue;
        if (!$inst) $inst = (int) $zone->add_shipping_method($type);
        if (!$inst) continue;
        if ($actif) {
            $cle = 'woocommerce_' . $type . '_' . $inst . '_settings';
            $set = get_option($cle, []);
            update_option($cle, array_merge(is_array($set) ? $set : [], $opts));
        }
        $wpdb->update($wpdb->prefix . 'woocommerce_shipping_zone_methods', ['is_enabled' => $actif ? 1 : 0], ['instance_id' => $inst]);
    }
    if (class_exists('WC_Cache_Helper')) WC_Cache_Helper::get_transient_version('shipping', true);
    alexlia_conn_journal('Livraison réglée par le client depuis son espace.');
    return ['ok' => true] + alexlia_bg_livraison_lire();
}

/* Les articles du client (18 novembre 2026) : le client remplit un emplacement dans son espace client (photo, description, prix) et
 * l'article est créé tout de suite dans la boutique. Depuis la 2.3.0, le client gère tous ses produits simples (les anciens aussi) :
 * il peut les modifier ou les retirer. Un produit retiré va à la corbeille (récupérable). Les produits à variantes restent pour Alex.
 * (Avant la 2.3.0 : seuls les articles posés depuis l'espace (méta _alexlia_article_client) pouvaient
 * être modifiés ou retirés ici.) */
function alexlia_conn_article_image($url) {
    $url = esc_url_raw((string) $url, ['https']);
    if ($url === '') return 0;
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    $tmp = download_url($url, 30);
    if (is_wp_error($tmp)) return 0;
    $taille = @filesize($tmp);
    $type = wp_check_filetype_and_ext($tmp, basename(wp_parse_url($url, PHP_URL_PATH) ?: 'photo.jpg'));
    if (!$taille || $taille > 8 * MB_IN_BYTES || !in_array($type['type'] ?? '', ['image/jpeg', 'image/png', 'image/webp'], true)) { @unlink($tmp); return 0; }
    $nom = sanitize_file_name(basename(wp_parse_url($url, PHP_URL_PATH) ?: 'photo.jpg'));
    $id = media_handle_sideload(['name' => $nom, 'tmp_name' => $tmp], 0);
    if (is_wp_error($id)) { @unlink($tmp); return 0; }
    return (int) $id;
}
function alexlia_conn_article_poser($args) {
    if (!function_exists('wc_get_product') || !class_exists('WC_Product_Simple')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $id = (int) ($args['id'] ?? 0);
    $champs = alexlia_conn_produit_champs($args, !$id);
    if (is_wp_error($champs)) return $champs;
    if ($id) {
        $p = wc_get_product($id);
        if (!$p || $p->get_type() !== 'simple' || $p->get_status() === 'trash') return new WP_Error('alexlia_introuvable', 'Ce produit ne se modifie pas ici (produit à variantes ou introuvable) : nous nous en occupons.', ['status' => 404]);
    } else {
        if (function_exists('alexlia_mcp_compter') && !alexlia_mcp_compter('articles_client', 30)) return new WP_Error('alexlia_limite', 'Trop d’articles posés en une heure : réessayez plus tard.', ['status' => 429]);
        $p = new WC_Product_Simple();
        $p->set_status('publish');
        $p->set_catalog_visibility('visible');
        $p->update_meta_data('_alexlia_article_client', '1');
    }
    if (isset($champs['nom'])) $p->set_name($champs['nom']);
    if (isset($champs['prix'])) { $p->set_regular_price($champs['prix']); if ($champs['prix'] === '') $p->set_sale_price(''); }
    if (isset($args['categories']) && is_array($args['categories'])) { $ids = array_values(array_filter(array_map('intval', $args['categories']), function ($t) { return $t > 0 && term_exists($t, 'product_cat'); })); $p->set_category_ids($ids); }
    if (isset($champs['description'])) { $p->set_description($champs['description']); $p->set_short_description(wp_trim_words(wp_strip_all_tags($champs['description']), 30)); }
    if (!empty($args['image_url'])) { $img = alexlia_conn_article_image($args['image_url']); if ($img) $p->set_image_id($img); elseif (!$id) return new WP_Error('alexlia_image', 'La photo n’a pas pu être récupérée (JPG, PNG ou WEBP, 8 Mo au plus).', ['status' => 400]); }
    $p->set_stock_status('instock');
    $nouvelId = $p->save();
    alexlia_conn_journal(($id ? 'Article modifié' : 'Article posé') . ' par le client depuis son espace : « ' . $p->get_name() . ' » (' . $p->get_regular_price() . ' €).');
    return ['id' => (int) $nouvelId, 'titre' => $p->get_name(), 'adresse' => get_permalink($nouvelId), 'image' => (int) $p->get_image_id()];
}
function alexlia_conn_article_retirer($args) {
    if (!function_exists('wc_get_product')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $p = wc_get_product((int) ($args['id'] ?? 0));
    if (!$p || $p->get_status() === 'trash') return new WP_Error('alexlia_introuvable', 'Produit introuvable.', ['status' => 404]);
    $nom = $p->get_name();
    $p->delete(false); // corbeille : récupérable
    alexlia_conn_journal('Article retiré par le client depuis son espace (mis à la corbeille) : « ' . $nom . ' ».');
    return ['ok' => true];
}
function alexlia_conn_produits($args) {
    if (!function_exists('wc_get_products')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $q = ['limit' => 30, 'status' => ['publish', 'draft', 'private'], 'orderby' => 'date', 'order' => 'DESC'];
    if (!empty($args['recherche'])) $q['s'] = sanitize_text_field((string) $args['recherche']);
    $o = [];
    foreach (wc_get_products($q) as $p) $o[] = ['id' => $p->get_id(), 'nom' => $p->get_name(), 'prix' => (string) $p->get_regular_price(), 'prix_promo' => (string) $p->get_sale_price(), 'statut' => $p->get_status(), 'en_stock' => $p->get_stock_status() === 'instock', 'adresse' => get_permalink($p->get_id())];
    return ['produits' => $o];
}

function alexlia_conn_appliquer($args) {
    $j = (string) ($args['jeton'] ?? '');
    $b = alexlia_conn_brouillon($j);
    if (!$b) return new WP_Error('alexlia_jeton', 'Aperçu introuvable ou expiré.', ['status' => 404]);
    $faits = [];
    foreach ($b['posts'] as $id => $d) {
        $p = alexlia_conn_post($id);
        if (!$p) continue;
        $maj = ['ID' => $p->ID];
        if (isset($d['titre'])) $maj['post_title'] = $d['titre'];
        if (isset($d['contenu'])) $maj['post_content'] = $d['contenu'];
        $rev = alexlia_conn_revision_avant($p);
        $r = wp_update_post($maj, true);
        if (is_wp_error($r)) return $r;
        $faits[] = ['type' => 'contenu', 'id' => $p->ID, 'revision_avant' => $rev, 'adresse' => get_permalink($p), 'titre' => $maj['post_title'] ?? $p->post_title];
        alexlia_conn_journal('Contenu mis à jour après accord du client : « ' . ($maj['post_title'] ?? $p->post_title) . ' ».');
    }
    foreach ($b['articles'] as $a) {
        $r = alexlia_conn_publier($a);
        if (is_wp_error($r)) return $r;
        $faits[] = ['type' => 'publier', 'id' => $r['id'], 'revision_avant' => 0, 'adresse' => $r['adresse'], 'titre' => $a['titre']];
    }
    foreach ($b['reglages'] as $nom => $v) {
        $r = alexlia_conn_reglage(['nom' => $nom, 'valeur' => $v]);
        if (is_wp_error($r)) return $r;
        $faits[] = ['type' => 'reglage', 'id' => 0, 'revision_avant' => 0, 'adresse' => '', 'titre' => $nom, 'avant' => $r['avant']];
    }
    foreach ((array) ($b['produits'] ?? []) as $pr) {
        $r = alexlia_conn_produit_appliquer($pr);
        if (is_wp_error($r)) return $r;
        $faits[] = ['type' => 'produit', 'id' => $r['id'], 'revision_avant' => 0, 'adresse' => $r['adresse'], 'titre' => $r['titre']];
    }
    foreach ((array) ($b['affichages'] ?? []) as $a) alexlia_conn_affichage_ajouter($a['ancien'], $a['nouveau']);
    delete_transient('alexlia_ap_' . $j);
    return ['ok' => true, 'faits' => $faits];
}
function alexlia_conn_abandonner($args) {
    $j = (string) ($args['jeton'] ?? '');
    if (alexlia_conn_jeton_ok($j)) delete_transient('alexlia_ap_' . $j);
    return ['ok' => true];
}

/* Remplacements d'affichage : un texte que le thème écrit lui-même (le nom du site dans l'en-tête, le pied de page…) est remplacé dans la page
 * au moment de l'envoi au navigateur. Gardés dans l'option alexlia_affichages, dans l'ordre ; un nouveau changement de nom s'ajoute à la suite. */
function alexlia_conn_affichages() { $l = get_option('alexlia_affichages'); return is_array($l) ? $l : []; }
function alexlia_conn_affichage_ajouter($ancien, $nouveau) {
    $ancien = (string) $ancien; $nouveau = (string) $nouveau;
    if ($ancien === '' || $ancien === $nouveau) return;
    $l = alexlia_conn_affichages();
    $l[] = ['ancien' => $ancien, 'nouveau' => $nouveau, 'le' => time()];
    update_option('alexlia_affichages', array_slice($l, -20), false);
    alexlia_conn_journal('Affichage : « ' . $ancien . ' » remplacé par « ' . $nouveau . ' » à l’écran (le thème l’écrit lui-même).');
}
function alexlia_conn_affichage_regex($ancien) {
    $re = '';
    foreach (preg_split('//u', html_entity_decode((string) $ancien, ENT_QUOTES, 'UTF-8'), -1, PREG_SPLIT_NO_EMPTY) as $c) {
        if ($c === ' ') $re .= '(?:\s|&nbsp;|<[^>]*>)+';
        elseif ($c === '&') $re .= '(?:&amp;|&#038;|&#38;|&)';
        elseif ($c === "'" || $c === '’') $re .= "(?:'|’|&#039;|&#8217;|&rsquo;|&apos;)";
        else $re .= preg_quote($c, '/');
    }
    return '/' . $re . '/';
}
function alexlia_conn_affichages_appliquer($html, $liste) {
    // ni les scripts, ni les styles, ni l'encart d'aperçu ne sont touchés
    $morceaux = preg_split('/(<script\b.*?<\/script>|<style\b.*?<\/style>|<!--alexlia-ap-->.*?<!--\/alexlia-ap-->)/is', $html, -1, PREG_SPLIT_DELIM_CAPTURE);
    foreach ($morceaux as $i => $m) {
        if ($i % 2 === 1) continue;
        foreach ($liste as $a) {
            if (empty($a['ancien'])) continue;
            // dans l'aperçu, le texte remplacé est entouré de repères, qui deviennent un surlignage dans le texte de la page (et disparaissent dans les balises et l'en-tête)
            $out = @preg_replace_callback(alexlia_conn_affichage_regex($a['ancien']), function () use ($a) {
                $t = esc_html((string) $a['nouveau']);
                return !empty($a['marque']) ? "\u{E000}" . $t . "\u{E001}" : $t;
            }, $m);
            if (is_string($out)) $m = $out;
        }
        $morceaux[$i] = $m;
    }
    $html = implode('', $morceaux);
    if (strpos($html, "\u{E000}") !== false) {
        $net = function ($s) { return str_replace(["\u{E000}", "\u{E001}"], '', $s); };
        $html = preg_replace_callback('/<head\b.*?<\/head>/is', function ($m) use ($net) { return $net($m[0]); }, $html);
        $html = preg_replace_callback('/<[^>]*>/', function ($m) use ($net) { return $net($m[0]); }, $html); // jamais de surlignage à l'intérieur d'une balise (attributs)
        $html = str_replace(["\u{E000}", "\u{E001}"], ['<mark class="alexlia-mod">', '</mark>'], $html);
    }
    return $html;
}
add_action('template_redirect', function () {
    if (is_admin() || wp_doing_ajax() || is_feed() || is_robots() || (defined('REST_REQUEST') && REST_REQUEST)) return;
    $liste = alexlia_conn_affichages();
    $b = alexlia_conn_apercu_actif();
    if ($b && !empty($b['affichages'])) $liste = array_merge($liste, array_map(function ($a) { $a['marque'] = true; return $a; }, $b['affichages']));
    if (!$liste) return;
    ob_start(function ($h) use ($liste) { return (stripos($h, '<html') === false) ? $h : alexlia_conn_affichages_appliquer($h, $liste); });
}, 0);

/* Le texte affiché à l'écran sur une page du site (ce que voit le visiteur, thème compris), ligne par ligne : sert à retrouver un texte écrit par le thème */
function alexlia_conn_ecran($args) {
    $u = esc_url_raw((string) ($args['adresse'] ?? '')) ?: home_url('/');
    if (wp_parse_url($u, PHP_URL_HOST) !== wp_parse_url(home_url('/'), PHP_URL_HOST)) return new WP_Error('alexlia_adresse', 'Adresse hors du site.', ['status' => 400]);
    if (!empty($args['jeton']) && alexlia_conn_brouillon((string) $args['jeton'])) $u = alexlia_conn_apercu_url((string) $args['jeton'], $u);
    $r = wp_remote_get(add_query_arg('alexlia_v', time(), $u), ['timeout' => 15, 'redirection' => 3, 'headers' => ['Cache-Control' => 'no-cache']]);
    if (is_wp_error($r) || (int) wp_remote_retrieve_response_code($r) !== 200) return new WP_Error('alexlia_ecran', 'Page illisible.', ['status' => 502]);
    $h = (string) wp_remote_retrieve_body($r);
    $h = preg_replace('/<!--alexlia-ap-->.*?<!--\/alexlia-ap-->/s', '', $h);
    $h = preg_replace('/<head\b.*?<\/head>|<script\b.*?<\/script>|<style\b.*?<\/style>|<noscript\b.*?<\/noscript>|<svg\b.*?<\/svg>/is', '', $h);
    $h = preg_replace('/<(br|\/p|\/h[1-6]|\/li|\/div|\/section|\/header|\/footer|\/a|\/button|\/span|\/em)\b[^>]*>/i', "\n", $h);
    $t = html_entity_decode(wp_strip_all_tags($h), ENT_QUOTES, 'UTF-8');
    $lignes = [];
    foreach (preg_split('/\R/u', $t) as $l) { $l = trim(preg_replace('/[ \t\x{00A0}]+/u', ' ', $l)); if ($l !== '' && mb_strlen($l) > 1) $lignes[] = $l; }
    $txt = implode("\n", array_slice($lignes, 0, 400));
    return ['adresse' => $u, 'texte' => mb_substr($txt, 0, 9000), 'tronque' => mb_strlen($txt) > 9000];
}

/* Le texte apparaît-il dans la page affichée (hors balises d'en-tête et hors encart d'aperçu) ? null si on n'a pas pu regarder */
function alexlia_conn_texte_visible($url, $texte) {
    $r = wp_remote_get($url, ['timeout' => 12, 'redirection' => 3, 'headers' => ['Cache-Control' => 'no-cache']]);
    if (is_wp_error($r) || (int) wp_remote_retrieve_response_code($r) !== 200) return null;
    $h = (string) wp_remote_retrieve_body($r);
    $h = preg_replace('/<!--alexlia-ap-->.*?<!--\/alexlia-ap-->/s', '', $h);
    $h = preg_replace('/<head\b.*?<\/head>|<script\b.*?<\/script>|<style\b.*?<\/style>/is', '', $h);
    $t = html_entity_decode(trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags($h))), ENT_QUOTES, 'UTF-8');
    return mb_stripos($t, html_entity_decode((string) $texte, ENT_QUOTES, 'UTF-8')) !== false;
}

/* Affichage de l'aperçu sur le vrai site (rien n'est enregistré, rien n'est en cache, non indexé) */
function alexlia_conn_apercu_actif() {
    static $b = false;
    if ($b !== false) return $b;
    $b = null;
    if (!empty($_GET['alexlia_apercu'])) $b = alexlia_conn_brouillon(sanitize_text_field(wp_unslash($_GET['alexlia_apercu'])));
    return $b;
}
add_action('init', function () {
    $b = alexlia_conn_apercu_actif();
    if (!$b) return;
    if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
    add_action('send_headers', 'nocache_headers');
    add_filter('wp_robots', function ($r) { $r['noindex'] = true; $r['nofollow'] = true; return $r; });
    $art = isset($_GET['alexlia_article']) ? (int) $_GET['alexlia_article'] : -1;
    $article = ($art >= 0 && isset($b['articles'][$art])) ? $b['articles'][$art] : null;
    // ce qui change, calculé avant que les filtres de l'aperçu ne s'installent (valeurs d'origine)
    $changes = [];
    $marques = [];
    foreach ((array) ($b['posts'] ?? []) as $pid => $d) {
        $p = get_post((int) $pid);
        if (!$p) continue;
        if (isset($d['titre']) && $d['titre'] !== $p->post_title) $changes[] = ['quoi' => 'Titre de la page « ' . $p->post_title . ' »', 'avant' => $p->post_title, 'apres' => $d['titre']];
        if (isset($d['contenu'])) {
            $r = alexlia_conn_surligner($p->post_content, $d['contenu']);
            if ($r) { $marques[(int) $pid] = $r['html']; $changes[] = ['quoi' => 'Texte de la page « ' . $p->post_title . ' »', 'avant' => $r['avant'], 'apres' => $r['apres']]; }
        }
    }
    foreach ((array) ($b['reglages'] ?? []) as $k => $v) {
        $opt = $k === 'slogan' ? 'blogdescription' : 'blogname';
        $changes[] = ['quoi' => $k === 'slogan' ? 'Slogan du site' : 'Nom du site (en haut du site, dans l’onglet du navigateur)', 'avant' => (string) get_option($opt), 'apres' => (string) $v];
    }
    foreach ((array) ($b['articles'] ?? []) as $a) $changes[] = ['quoi' => 'Nouvelle actualité', 'avant' => '', 'apres' => (string) $a['titre']];
    foreach ((array) ($b['produits'] ?? []) as $pr) {
        $txt = trim(($pr['nom'] ?? '') . (isset($pr['prix']) ? ', ' . $pr['prix'] . ' €' : '') . (isset($pr['prix_promo']) ? ' (promo ' . $pr['prix_promo'] . ' €)' : '') . (isset($pr['en_stock']) ? ($pr['en_stock'] ? ', en stock' : ', épuisé') : ''), ', ');
        $changes[] = ($pr['op'] ?? '') === 'creer' ? ['quoi' => 'Nouveau produit dans la boutique', 'avant' => '', 'apres' => $txt] : ['quoi' => 'Produit modifié : « ' . ($pr['avant']['nom'] ?? '') . ' »', 'avant' => (string) ($pr['avant']['prix'] ?? '') . ' €', 'apres' => $txt];
    }
    foreach ((array) ($b['affichages'] ?? []) as $a) if (empty($b['reglages']) || !in_array($a['nouveau'], array_values((array) $b['reglages']), true)) $changes[] = ['quoi' => 'Texte du thème, remplacé à l’écran', 'avant' => (string) $a['ancien'], 'apres' => (string) $a['nouveau']];
    add_filter('the_content', function ($c) use ($b, $article, $marques) {
        $id = get_the_ID();
        if ($article && in_the_loop() && is_main_query()) return $article['contenu'] . ($article['image_id'] ? wp_get_attachment_image($article['image_id'], 'large') : '');
        // le contenu prévu passe ensuite par les filtres habituels (blocs, paragraphes, codes courts) ; ce qui change est surligné
        if ($id && isset($marques[$id])) return $marques[$id];
        if ($id && isset($b['posts'][$id]['contenu'])) return $b['posts'][$id]['contenu'];
        return $c;
    }, 1);
    add_filter('the_title', function ($t, $id = 0) use ($b, $article) {
        if ($article && in_the_loop() && is_main_query()) return $article['titre'];
        return isset($b['posts'][$id]['titre']) ? $b['posts'][$id]['titre'] : $t;
    }, 10, 2);
    foreach (['nom' => 'blogname', 'slogan' => 'blogdescription'] as $k => $opt) {
        if (isset($b['reglages'][$k])) { $v = $b['reglages'][$k]; add_filter('option_' . $opt, function () use ($v) { return $v; }); }
    }
    // l'actualité prévue s'affiche à la place de la page d'accueil (ou de la dernière actualité)
    if ($article) add_action('pre_get_posts', function ($q) {
        if (!$q->is_main_query() || is_admin()) return;
        $last = get_posts(['post_type' => 'post', 'numberposts' => 1, 'fields' => 'ids']);
        if ($last) { $q->set('p', $last[0]); $q->set('post_type', 'post'); $q->is_home = false; $q->is_single = true; $q->is_singular = true; $q->is_front_page = false; }
    });
    // un petit encart en bas de l'écran (il ne cache pas le site) : ce n'est qu'un aperçu, et il dit ce qui change
    $alertes = array_filter((array) ($b['alertes'] ?? []));
    add_action('wp_footer', function () use ($changes, $alertes) {
        $li = '';
        foreach ($changes as $c) {
            $cut = function ($t) { $t = trim((string) $t); return mb_strlen($t) > 140 ? mb_substr($t, 0, 137) . '…' : $t; };
            $li .= '<li style="margin:6px 0"><b>' . esc_html($c['quoi']) . '</b><br>'
                . ($c['avant'] !== '' ? '<del style="opacity:.7">' . esc_html($cut($c['avant'])) . '</del> → ' : '')
                . '<ins style="text-decoration:none;background:#ffe27a;color:#2E2A47;padding:0 4px;border-radius:4px">' . esc_html($cut($c['apres']) ?: '(retiré)') . '</ins></li>';
        }
        $al = $alertes ? '<p style="margin:8px 0 0;background:#ffe27a;color:#2E2A47;border-radius:10px;padding:6px 10px"><b>À savoir :</b> ' . esc_html(implode(' ', $alertes)) . '</p>' : '';
        echo '<!--alexlia-ap--><style>mark.alexlia-mod{background:#ffe27a;color:inherit;outline:2px solid #ff8fb3;outline-offset:2px;border-radius:3px;padding:0 2px}#alexlia-ap button{font:inherit;cursor:pointer;border:0;border-radius:999px;padding:5px 12px;background:#fff;color:#2E2A47;font-weight:700}</style>'
            . '<div id="alexlia-ap" role="status" style="position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;max-width:620px;margin:0 auto;background:#2E2A47;color:#fff;border-radius:18px;box-shadow:0 8px 30px rgba(0,0,0,.3);font:500 14px/1.45 system-ui,sans-serif;padding:12px 16px">'
            . '<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>Aperçu préparé par Bricou.</b> Rien n’est encore en ligne.</span><span style="display:flex;gap:6px"><button type="button" data-ap-liste aria-expanded="true">Ce qui change (' . count($changes) . ')</button><button type="button" data-ap-fermer aria-label="Masquer l’aperçu">×</button></span></div>'
            . '<div data-ap-detail style="margin-top:8px;max-height:38vh;overflow:auto"><ul style="margin:0;padding:0;list-style:none">' . $li . '</ul>' . $al . '<p style="margin:8px 0 0;opacity:.85">Le texte changé est surligné sur la page. Pour valider, retournez dans votre espace Les Minis Monstres.</p></div></div><!--/alexlia-ap-->'
            . '<script>(function(){var b=document.getElementById("alexlia-ap");if(!b)return;var d=b.querySelector("[data-ap-detail]"),l=b.querySelector("[data-ap-liste]");l.addEventListener("click",function(){d.hidden=!d.hidden;l.setAttribute("aria-expanded",d.hidden?"false":"true");});b.querySelector("[data-ap-fermer]").addEventListener("click",function(){b.style.display="none";});var m=document.querySelector("mark.alexlia-mod");if(m)setTimeout(function(){m.scrollIntoView({block:"center",behavior:"smooth"});},400);})();</script>';
    });
});

/* Le texte prévu, avec ce qui a changé entouré d'un surlignage (null si rien ne change) */
function alexlia_conn_surligner($ancien, $nouveau) {
    $a = (string) $ancien; $n = (string) $nouveau;
    if ($a === $n) return null;
    $la = strlen($a); $ln = strlen($n); $min = min($la, $ln);
    $p = 0; while ($p < $min && $a[$p] === $n[$p]) $p++;
    $s = 0; while ($s < $min - $p && $a[$la - 1 - $s] === $n[$ln - 1 - $s]) $s++;
    // le début : on recule jusqu'au début d'un mot, hors d'une balise
    $pre = substr($n, 0, $p);
    $lt = strrpos($pre, '<'); $gt = strrpos($pre, '>');
    if ($lt !== false && ($gt === false || $lt > $gt)) $p = $lt;
    while ($p > 0 && !in_array($n[$p - 1], [' ', '>', "\n"], true)) $p--;
    // la fin : on avance jusqu'à la fin du mot, hors d'une balise
    $e = $ln - $s;
    while ($e < $ln && !in_array($n[$e], [' ', '<', "\n"], true)) $e++;
    $post = substr($n, $e);
    $gt2 = strpos($post, '>'); $lt2 = strpos($post, '<');
    if ($gt2 !== false && ($lt2 === false || $gt2 < $lt2)) $e += $gt2 + 1;
    $ae = max($p, $la - ($ln - $e));
    $milieu = substr($n, $p, $e - $p);
    $marque = preg_replace_callback('/<[^>]*>|[^<]+/u', function ($m) {
        return ($m[0][0] === '<' || trim($m[0]) === '') ? $m[0] : '<mark class="alexlia-mod">' . $m[0] . '</mark>';
    }, $milieu);
    $txt = function ($h) { return trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags($h))); };
    return ['html' => substr($n, 0, $p) . $marque . substr($n, $e), 'avant' => $txt(substr($a, $p, $ae - $p)), 'apres' => $txt($milieu)];
}


/* =========================================================================
 *  Statistiques du site, pour le tableau de bord du client (extra « Chiffres détaillés »)
 *  Mesure d'audience sans cookie : chaque visiteur est compté par une empreinte
 *  anonyme (adresse IP + navigateur + sel du jour), jamais conservée en clair,
 *  et le sel change chaque jour. Aucune donnée personnelle n'est gardée.
 * ========================================================================= */
function alexlia_stats_get() { $s = get_option('alexlia_stats'); return is_array($s) ? $s : ['jours' => [], 'srv' => []]; }
/* Un fichier technique, pas une page (robots.txt, favicon.ico, plans du site, fichiers .xml, .php, images…) : jamais compté comme une page vue */
function alexlia_stats_technique($chemin) {
    $c = strtolower((string) $chemin);
    return (bool) preg_match('#(^|/)(robots\.txt|favicon\.ico|ads\.txt|sitemap[^/]*|wp-sitemap[^/]*|apple-touch-icon[^/]*|site\.webmanifest|manifest\.json|browserconfig\.xml)$#', $c)
        || (bool) preg_match('#\.(txt|ico|xml|php|png|jpe?g|gif|webp|svg|css|js|json|map|woff2?|ttf)$#', $c)
        || strpos($c, '/wp-') === 0 || strpos($c, '/.well-known/') === 0;
}
function alexlia_stats_robot($ua) { return $ua === '' || (bool) preg_match('/bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|curl|wget|python|headless|lighthouse|pingdom|uptime/i', $ua); }

add_action('template_redirect', function () {
    if (is_admin() || wp_doing_ajax() || is_feed() || is_preview() || is_404() || is_robots() || (function_exists('is_favicon') && is_favicon()) || (defined('REST_REQUEST') && REST_REQUEST)) return;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET' || isset($_GET['alexlia_apercu']) || is_user_logged_in()) return;
    if (alexlia_stats_technique((string) wp_parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH))) return;
    $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
    if (alexlia_stats_robot($ua)) return;
    $GLOBALS['alexlia_stats_hit'] = ['ua' => $ua, 'url' => (string) wp_parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH), 'ref' => (string) ($_SERVER['HTTP_REFERER'] ?? '')];
}, 1);

add_action('shutdown', function () {
    $hit = $GLOBALS['alexlia_stats_hit'] ?? null;
    if (!$hit) return;
    $jour = wp_date('Y-m-d');
    $sel = get_option('alexlia_stats_sel');
    if (!is_array($sel) || ($sel['jour'] ?? '') !== $jour) { $sel = ['jour' => $jour, 'sel' => wp_generate_password(32, false, false)]; update_option('alexlia_stats_sel', $sel, false); }
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $empreinte = substr(hash('sha256', $sel['sel'] . '|' . $ip . '|' . $hit['ua']), 0, 16);

    $s = alexlia_stats_get();
    $d = $s['jours'][$jour] ?? ['vues' => 0, 'visiteurs' => 0, 'vus' => [], 'pages' => [], 'sources' => [], 'appareils' => ['mobile' => 0, 'ordinateur' => 0, 'tablette' => 0], 'heures' => array_fill(0, 24, 0), 'temps' => 0, 'mesures' => 0];
    $d['vues']++;
    $d['heures'][(int) wp_date('G')]++;
    if (!isset($d['vus'][$empreinte])) {
        if (count($d['vus']) < 5000) $d['vus'][$empreinte] = 1;
        $d['visiteurs']++;
        $type = preg_match('/ipad|tablet/i', $hit['ua']) ? 'tablette' : (preg_match('/mobi|android|iphone/i', $hit['ua']) ? 'mobile' : 'ordinateur');
        $d['appareils'][$type]++;
        $hote = (string) wp_parse_url($hit['ref'], PHP_URL_HOST);
        $hote = preg_replace('/^www\./', '', strtolower($hote));
        $ici = preg_replace('/^www\./', '', strtolower((string) wp_parse_url(home_url(), PHP_URL_HOST)));
        $src = $hote === '' || $hote === $ici ? 'Accès direct' : (preg_match('/google\./', $hote) ? 'Google' : (preg_match('/facebook|fb\.|instagram/', $hote) ? 'Réseaux sociaux' : (preg_match('/bing|qwant|duckduckgo|ecosia|yahoo/', $hote) ? 'Autres moteurs' : 'Autres sites')));
        $d['sources'][$src] = ($d['sources'][$src] ?? 0) + 1;
    }
    $page = mb_substr($hit['url'] ?: '/', 0, 120);
    $d['pages'][$page] = ($d['pages'][$page] ?? 0) + 1;
    if (count($d['pages']) > 60) { arsort($d['pages']); $d['pages'] = array_slice($d['pages'], 0, 40, true); }
    if (!empty($_SERVER['REQUEST_TIME_FLOAT'])) { $d['temps'] += max(0, microtime(true) - (float) $_SERVER['REQUEST_TIME_FLOAT']); $d['mesures']++; }
    $s['jours'][$jour] = $d;
    // trente jours gardés ; les empreintes des jours passés sont effacées
    ksort($s['jours']);
    foreach (array_keys($s['jours']) as $k) { if ($k !== $jour) unset($s['jours'][$k]['vus']); }
    $s['jours'] = array_slice($s['jours'], -31, null, true);
    $s['srv'] = ['memoire' => memory_get_peak_usage(true), 'le' => time()];
    // visiteurs venus dans la dernière heure
    $actifs = get_transient('alexlia_actifs');
    $actifs = is_array($actifs) ? $actifs : [];
    $actifs[$empreinte] = time();
    $actifs = array_filter($actifs, function ($t) { return $t > time() - HOUR_IN_SECONDS; });
    set_transient('alexlia_actifs', array_slice($actifs, -2000, null, true), 2 * HOUR_IN_SECONDS);
    update_option('alexlia_stats', $s, false);
}, 99);

function alexlia_conn_octets($v) {
    $v = trim((string) $v); if ($v === '' || $v === '-1') return 0;
    $n = (float) $v; $u = strtolower(substr($v, -1));
    return (int) ($u === 'g' ? $n * 1073741824 : ($u === 'm' ? $n * 1048576 : ($u === 'k' ? $n * 1024 : $n)));
}
function alexlia_conn_stats() {
    $s = alexlia_stats_get();
    $jour = wp_date('Y-m-d');
    $jours = [];
    for ($i = 29; $i >= 0; $i--) {
        $k = wp_date('Y-m-d', time() - $i * DAY_IN_SECONDS);
        $d = $s['jours'][$k] ?? [];
        $jours[] = ['jour' => $k, 'vues' => (int) ($d['vues'] ?? 0), 'visiteurs' => (int) ($d['visiteurs'] ?? 0)];
    }
    $auj = $s['jours'][$jour] ?? [];
    $somme = function ($cle) use ($s) { $t = []; foreach ($s['jours'] as $d) foreach ((array) ($d[$cle] ?? []) as $k => $v) $t[$k] = ($t[$k] ?? 0) + (int) $v; arsort($t); return $t; };
    $actifs = get_transient('alexlia_actifs');
    $actifs = is_array($actifs) ? count(array_filter($actifs, function ($t) { return $t > time() - HOUR_IN_SECONDS; })) : 0;
    $tps = 0; $mes = 0; foreach ($s['jours'] as $d) { $tps += (float) ($d['temps'] ?? 0); $mes += (int) ($d['mesures'] ?? 0); }
    $charge = function_exists('sys_getloadavg') ? @sys_getloadavg() : false;
    $coeurs = 0;
    if (@is_readable('/proc/cpuinfo')) { $ci = (string) @file_get_contents('/proc/cpuinfo'); $coeurs = preg_match_all('/^processor\s*:/m', $ci); }
    $libre = function_exists('disk_free_space') ? @disk_free_space(ABSPATH) : false;
    $total = function_exists('disk_total_space') ? @disk_total_space(ABSPATH) : false;
    $comptes = wp_count_posts('page'); $articles = wp_count_posts('post');
    $boutique = null;
    if (function_exists('wc_get_orders')) {
        $cmd30 = wc_get_orders(['limit' => 500, 'status' => ['wc-processing', 'wc-completed'], 'date_created' => '>' . (time() - 30 * DAY_IN_SECONDS), 'return' => 'objects']);
        $ca = 0.0; $auj_n = 0; foreach ($cmd30 as $o) { $ca += (float) $o->get_total(); if ($o->get_date_created() && $o->get_date_created()->date('Y-m-d') === $jour) $auj_n++; }
        $prod = wp_count_posts('product');
        $boutique = ['commandes_30j' => count($cmd30), 'commandes_aujourdhui' => $auj_n, 'ventes_30j' => round($ca, 2), 'produits' => (int) ($prod->publish ?? 0), 'devise' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'EUR'];
    }
    return [
        'le' => time(),
        'aujourdhui' => ['vues' => (int) ($auj['vues'] ?? 0), 'visiteurs' => (int) ($auj['visiteurs'] ?? 0), 'actifs' => $actifs, 'heures' => array_values(array_map('intval', (array) ($auj['heures'] ?? array_fill(0, 24, 0))))],
        'jours' => $jours,
        'pages' => array_slice(array_filter($somme('pages'), function ($k) { return !alexlia_stats_technique((string) $k); }, ARRAY_FILTER_USE_KEY), 0, 8, true),
        'sources' => $somme('sources'),
        'appareils' => $somme('appareils'),
        'serveur' => [
            'memoire' => (int) ($s['srv']['memoire'] ?? memory_get_peak_usage(true)),
            'memoire_max' => alexlia_conn_octets(ini_get('memory_limit')),
            'coeurs' => $coeurs ?: null,
            'charge' => is_array($charge) ? array_map(function ($v) { return round((float) $v, 2); }, $charge) : null,
            'disque_libre' => $libre !== false ? (int) $libre : null,
            'disque_total' => $total !== false ? (int) $total : null,
            'temps_reponse' => $mes ? round($tps / $mes, 3) : null,
            'php' => PHP_VERSION, 'wordpress' => get_bloginfo('version'), 'https' => is_ssl() || strpos(home_url(), 'https://') === 0,
        ],
        'contenu' => ['pages' => (int) ($comptes->publish ?? 0), 'articles' => (int) ($articles->publish ?? 0)],
        'boutique' => $boutique,
        'google' => alexlia_conn_google(),
    ];
}

/* Les recherches Google qui amènent au site : lues dans les données Search Console que Rank Math
 * enregistre sur le site (si Search Console est relié dans Rank Math). Sinon : null, avec la raison. */
function alexlia_conn_google() {
    global $wpdb;
    $t = $wpdb->prefix . 'rank_math_analytics_gsc';
    if (!defined('RANK_MATH_VERSION') && !class_exists('RankMath')) return ['etat' => 'sans_rank_math'];
    if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $t)) !== $t) return ['etat' => 'non_relie'];
    $cols = $wpdb->get_col("SHOW COLUMNS FROM `$t`");
    foreach (['created', 'query', 'impressions', 'clicks', 'position'] as $c) if (!in_array($c, (array) $cols, true)) return ['etat' => 'format_inconnu'];
    $depuis = gmdate('Y-m-d H:i:s', time() - 28 * DAY_IN_SECONDS);
    $tot = $wpdb->get_row($wpdb->prepare("SELECT SUM(impressions) i, SUM(clicks) c FROM `$t` WHERE created >= %s", $depuis), ARRAY_A);
    if (!$tot || !(int) $tot['i']) return ['etat' => 'vide'];
    $rows = $wpdb->get_results($wpdb->prepare("SELECT query q, SUM(impressions) i, SUM(clicks) c, SUM(position * impressions) / NULLIF(SUM(impressions), 0) p FROM `$t` WHERE created >= %s AND query <> '' GROUP BY query ORDER BY SUM(clicks) DESC, SUM(impressions) DESC LIMIT 8", $depuis), ARRAY_A);
    $liste = [];
    foreach ((array) $rows as $r) $liste[] = ['recherche' => (string) $r['q'], 'position' => round((float) $r['p'], 1), 'apparitions' => (int) $r['i'], 'clics' => (int) $r['c']];
    return ['etat' => 'ok', 'jours' => 28, 'apparitions' => (int) $tot['i'], 'clics' => (int) $tot['c'], 'recherches' => $liste];
}


/* =========================================================================
 *  Mode vacances de la boutique (réglé par le client depuis son espace Alex & Co)
 *  mode « ferme » : plus aucune commande possible ; mode « retard » : commandes
 *  acceptées, expédition au retour. Un bandeau prévient les visiteurs.
 * ========================================================================= */
function alexlia_vac_get() {
    $v = get_option('alexlia_vacances');
    $v = is_array($v) ? $v : [];
    $v += ['actif' => false, 'debut' => '', 'fin' => '', 'mode' => 'ferme', 'message' => ''];
    $v['en_cours'] = alexlia_vac_en_cours($v);
    $v['boutique'] = class_exists('WooCommerce');
    return $v;
}
function alexlia_vac_date($d) { return preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $d) ? (string) $d : ''; }
function alexlia_vac_en_cours($v = null) {
    $v = $v ?? get_option('alexlia_vacances');
    if (!is_array($v) || empty($v['actif'])) return false;
    $auj = wp_date('Y-m-d');
    if (!empty($v['debut']) && $auj < $v['debut']) return false;
    if (!empty($v['fin']) && $auj > $v['fin']) return false;
    return true;
}
function alexlia_vac_regler($args) {
    $v = [
        'actif' => !empty($args['actif']),
        'debut' => alexlia_vac_date($args['debut'] ?? ''),
        'fin' => alexlia_vac_date($args['fin'] ?? ''),
        'mode' => ($args['mode'] ?? '') === 'retard' ? 'retard' : 'ferme',
        'message' => mb_substr(sanitize_textarea_field((string) ($args['message'] ?? '')), 0, 400),
    ];
    if ($v['debut'] && $v['fin'] && $v['fin'] < $v['debut']) return new WP_Error('alexlia_vac', 'La date de fin est avant la date de début.', ['status' => 400]);
    update_option('alexlia_vacances', $v, true);
    alexlia_conn_journal('Mode vacances ' . ($v['actif'] ? 'activé (' . ($v['debut'] ?: 'dès maintenant') . ' au ' . ($v['fin'] ?: 'sans date de fin') . ', ' . $v['mode'] . ')' : 'désactivé') . '.');
    if (function_exists('litespeed_purge_all')) litespeed_purge_all();
    do_action('litespeed_purge_all');
    if (function_exists('wp_cache_flush')) wp_cache_flush();
    return alexlia_vac_get();
}
function alexlia_vac_texte() {
    $v = alexlia_vac_get();
    $fin = $v['fin'] ? date_i18n('j F Y', strtotime($v['fin'])) : '';
    if ($v['message'] !== '') return $v['message'];
    if ($v['mode'] === 'retard') return 'Nous sommes en congés' . ($fin ? ' jusqu’au ' . $fin : '') . '. Vous pouvez commander : votre colis partira dès notre retour.';
    return 'La boutique est en pause pour congés' . ($fin ? ' jusqu’au ' . $fin : '') . '. Les commandes reprennent à notre retour. Merci de votre patience !';
}
add_action('init', function () {
    if (is_admin() || !alexlia_vac_en_cours()) return;
    $v = alexlia_vac_get();
    if ($v['mode'] === 'ferme') {
        add_filter('woocommerce_is_purchasable', '__return_false', 99);
        add_filter('woocommerce_variation_is_purchasable', '__return_false', 99);
        add_action('woocommerce_check_cart_items', function () { wc_add_notice(alexlia_vac_texte(), 'error'); });
    } else {
        add_action('woocommerce_before_cart', function () { wc_print_notice(alexlia_vac_texte(), 'notice'); });
        add_action('woocommerce_before_checkout_form', function () { wc_print_notice(alexlia_vac_texte(), 'notice'); });
    }
    add_action('woocommerce_single_product_summary', function () { echo '<p class="alexlia-vac-produit" style="padding:10px 14px;border-radius:12px;background:#fff4d6;color:#5b4300;font-weight:600">' . esc_html(alexlia_vac_texte()) . '</p>'; }, 25);
    $bandeau = function () {
        static $fait = false; if ($fait) return; $fait = true;
        echo '<div class="alexlia-vacances" role="status" style="position:relative;z-index:99999;padding:10px 16px;text-align:center;background:#fff4d6;color:#5b4300;font:600 15px/1.4 system-ui,sans-serif">' . esc_html(alexlia_vac_texte()) . '</div>';
    };
    add_action('wp_body_open', $bandeau, 1);
    add_action('wp_footer', function () use ($bandeau) { ob_start(); $bandeau(); $h = ob_get_clean(); if ($h) echo '<script>(function(){var d=document.createElement("div");d.innerHTML=' . wp_json_encode($h) . ';document.body.insertBefore(d.firstChild,document.body.firstChild);})();</script>'; }, 1);
});


/* =========================================================================
 *  Outils de la boutique, réglés par le client depuis son espace Alex & Co :
 *  codes promo, soldes rapides (un pourcentage sur tout ou une catégorie, avec des dates)
 *  et bandeau d'annonce en haut du site. Rien ne touche aux fiches produits : les soldes
 *  sont calculés à l'affichage, et s'arrêtent seuls à la date de fin.
 * ========================================================================= */
function alexlia_bq_vider_cache() {
    if (function_exists('litespeed_purge_all')) litespeed_purge_all();
    do_action('litespeed_purge_all');
    if (function_exists('wc_delete_product_transients')) wc_delete_product_transients();
    if (function_exists('wp_cache_flush')) wp_cache_flush();
}
function alexlia_bq_wc() { return class_exists('WooCommerce') && class_exists('WC_Coupon'); }
function alexlia_bq_soldes() {
    $v = get_option('alexlia_soldes');
    $v = is_array($v) ? $v : [];
    return $v + ['actif' => false, 'pct' => 10, 'debut' => '', 'fin' => '', 'categorie' => 0];
}
function alexlia_bq_bandeau() {
    $v = get_option('alexlia_bandeau');
    $v = is_array($v) ? $v : [];
    return $v + ['actif' => false, 'message' => '', 'couleur' => 'rose', 'fin' => ''];
}
function alexlia_bq_dans_dates($v) {
    if (empty($v['actif'])) return false;
    $auj = wp_date('Y-m-d');
    if (!empty($v['debut']) && $auj < $v['debut']) return false;
    if (!empty($v['fin']) && $auj > $v['fin']) return false;
    return true;
}
function alexlia_bq_lire() {
    if (!alexlia_bq_wc()) return ['boutique' => false];
    $promos = [];
    foreach (get_posts(['post_type' => 'shop_coupon', 'post_status' => 'publish', 'numberposts' => 40, 'orderby' => 'date', 'order' => 'DESC']) as $p) {
        $c = new WC_Coupon($p->ID);
        $exp = $c->get_date_expires();
        $promos[] = [
            'id' => $p->ID, 'code' => strtoupper($c->get_code()), 'type' => $c->get_discount_type(), 'montant' => (float) $c->get_amount(),
            'livraison' => (bool) $c->get_free_shipping(), 'minimum' => (float) $c->get_minimum_amount(),
            'fin' => $exp ? $exp->date('Y-m-d') : '', 'utilise' => (int) $c->get_usage_count(), 'limite' => (int) $c->get_usage_limit(),
            'expire' => $exp && $exp->getTimestamp() < time(),
        ];
    }
    $cats = [];
    foreach (get_terms(['taxonomy' => 'product_cat', 'hide_empty' => true, 'number' => 60]) as $t) if (!is_wp_error($t)) $cats[] = ['id' => $t->term_id, 'nom' => html_entity_decode($t->name)];
    $so = alexlia_bq_soldes(); $so['en_cours'] = alexlia_bq_dans_dates($so);
    $ba = alexlia_bq_bandeau(); $ba['en_cours'] = alexlia_bq_dans_dates($ba);
    return ['boutique' => true, 'devise' => get_woocommerce_currency(), 'promos' => $promos, 'categories' => $cats, 'soldes' => $so, 'bandeau' => $ba];
}
function alexlia_bq_promo_creer($a) {
    if (!alexlia_bq_wc()) return new WP_Error('alexlia_bq', 'Pas de boutique sur ce site.', ['status' => 400]);
    $code = strtoupper(preg_replace('/[^A-Za-z0-9-]/', '', (string) ($a['code'] ?? '')));
    if (strlen($code) < 3 || strlen($code) > 20) return new WP_Error('alexlia_bq', 'Le code doit faire de 3 à 20 lettres ou chiffres.', ['status' => 400]);
    if (wc_get_coupon_id_by_code($code)) return new WP_Error('alexlia_bq_pris', 'Ce code existe déjà.', ['status' => 409]);
    $type = ($a['type'] ?? '') === 'fixe' ? 'fixed_cart' : 'percent';
    $m = round((float) ($a['montant'] ?? 0), 2);
    $livraison = !empty($a['livraison']);
    if (!$livraison && ($m <= 0 || ($type === 'percent' && $m > 90) || ($type === 'fixed_cart' && $m > 500))) return new WP_Error('alexlia_bq', 'Montant de la réduction impossible.', ['status' => 400]);
    $c = new WC_Coupon();
    $c->set_code(strtolower($code));
    $c->set_discount_type($type);
    $c->set_amount(max(0, $m));
    $c->set_free_shipping($livraison);
    $c->set_individual_use(true);
    if (!empty($a['minimum'])) $c->set_minimum_amount(max(0, round((float) $a['minimum'], 2)));
    if (!empty($a['limite'])) $c->set_usage_limit(max(1, (int) $a['limite']));
    if (!empty($a['un_par_client'])) $c->set_usage_limit_per_user(1);
    $fin = alexlia_vac_date($a['fin'] ?? '');
    if ($fin) $c->set_date_expires(strtotime($fin . ' 23:59:59'));
    $c->set_description('Créé depuis l’espace Les Minis Monstres');
    $id = $c->save();
    if (!$id) return new WP_Error('alexlia_bq', 'Le code n’a pas pu être créé.', ['status' => 500]);
    alexlia_conn_journal('Code promo ' . $code . ' créé.');
    return alexlia_bq_lire();
}
function alexlia_bq_promo_supprimer($a) {
    $id = (int) ($a['id'] ?? 0);
    $p = $id ? get_post($id) : null;
    if (!$p || $p->post_type !== 'shop_coupon') return new WP_Error('alexlia_bq', 'Code introuvable.', ['status' => 404]);
    wp_trash_post($id);
    alexlia_conn_journal('Code promo ' . strtoupper($p->post_title) . ' supprimé (corbeille).');
    return alexlia_bq_lire();
}
function alexlia_bq_soldes_regler($a) {
    $v = [
        'actif' => !empty($a['actif']),
        'pct' => max(5, min(70, (int) ($a['pct'] ?? 10))),
        'debut' => alexlia_vac_date($a['debut'] ?? ''),
        'fin' => alexlia_vac_date($a['fin'] ?? ''),
        'categorie' => max(0, (int) ($a['categorie'] ?? 0)),
    ];
    if ($v['debut'] && $v['fin'] && $v['fin'] < $v['debut']) return new WP_Error('alexlia_bq', 'La date de fin est avant la date de début.', ['status' => 400]);
    update_option('alexlia_soldes', $v, true);
    alexlia_conn_journal('Soldes ' . ($v['actif'] ? 'activées : -' . $v['pct'] . ' %' : 'arrêtées') . '.');
    alexlia_bq_vider_cache();
    return alexlia_bq_lire();
}
function alexlia_bq_bandeau_regler($a) {
    $v = [
        'actif' => !empty($a['actif']),
        'message' => mb_substr(sanitize_text_field((string) ($a['message'] ?? '')), 0, 160),
        'couleur' => in_array($a['couleur'] ?? '', ['rose', 'vert', 'bleu', 'jaune'], true) ? $a['couleur'] : 'rose',
        'fin' => alexlia_vac_date($a['fin'] ?? ''),
    ];
    if ($v['actif'] && $v['message'] === '') return new WP_Error('alexlia_bq', 'Écrivez le message du bandeau.', ['status' => 400]);
    update_option('alexlia_bandeau', $v, true);
    alexlia_conn_journal('Bandeau ' . ($v['actif'] ? 'affiché' : 'retiré') . '.');
    alexlia_bq_vider_cache();
    return alexlia_bq_lire();
}

/* soldes : prix calculé à l'affichage, jamais enregistré dans le produit */
function alexlia_bq_solde_pour($product) {
    static $regle = null;
    if ($regle === null) { $s = alexlia_bq_soldes(); $regle = alexlia_bq_dans_dates($s) ? $s : false; }
    if (!$regle || !$product || !is_object($product)) return null;
    $pid = $product->get_parent_id() ?: $product->get_id();
    if ($regle['categorie'] && !has_term((int) $regle['categorie'], 'product_cat', $pid)) return null;
    $reg = $product->get_regular_price('edit');
    if ($reg === '' || (float) $reg <= 0) return null;
    $prix = round((float) $reg * (100 - (int) $regle['pct']) / 100, wc_get_price_decimals());
    $propre = $product->get_sale_price('edit');
    if ($propre !== '' && (float) $propre < $prix) return null; // une promo déjà plus forte sur le produit reste
    return $prix;
}
add_action('init', function () {
    if (!class_exists('WooCommerce') || (is_admin() && !wp_doing_ajax())) return;
    if (alexlia_bq_dans_dates(alexlia_bq_soldes())) {
        $prix = function ($p, $product) { $n = alexlia_bq_solde_pour($product); return $n === null ? $p : $n; };
        foreach (['woocommerce_product_get_price', 'woocommerce_product_get_sale_price', 'woocommerce_product_variation_get_price', 'woocommerce_product_variation_get_sale_price'] as $f) add_filter($f, $prix, 99, 2);
        add_filter('woocommerce_variation_prices_price', function ($p, $var) { $n = alexlia_bq_solde_pour($var); return $n === null ? $p : $n; }, 99, 2);
        add_filter('woocommerce_variation_prices_sale_price', function ($p, $var) { $n = alexlia_bq_solde_pour($var); return $n === null ? $p : $n; }, 99, 2);
        add_filter('woocommerce_get_variation_prices_hash', function ($h) { $h[] = 'alexlia-' . md5(wp_json_encode(alexlia_bq_soldes())); return $h; }, 99);
        add_filter('woocommerce_product_is_on_sale', function ($on, $product) { return alexlia_bq_solde_pour($product) !== null ? true : $on; }, 99, 2);
    }
    $b = alexlia_bq_bandeau();
    if (alexlia_bq_dans_dates($b) && $b['message'] !== '') {
        $c = ['rose' => ['#ffe1ea', '#7a1f3d'], 'vert' => ['#dcf5e8', '#145a3a'], 'bleu' => ['#dcecff', '#173f73'], 'jaune' => ['#fff4d6', '#5b4300']][$b['couleur']] ?? ['#ffe1ea', '#7a1f3d'];
        $bandeau = function () use ($b, $c) {
            static $fait = false; if ($fait) return; $fait = true;
            echo '<div class="alexlia-bandeau" role="status" style="position:relative;z-index:99998;padding:9px 16px;text-align:center;background:' . esc_attr($c[0]) . ';color:' . esc_attr($c[1]) . ';font:600 15px/1.4 system-ui,sans-serif">' . esc_html($b['message']) . '</div>';
        };
        add_action('wp_body_open', $bandeau, 2);
        add_action('wp_footer', function () use ($bandeau) { ob_start(); $bandeau(); $h = ob_get_clean(); if ($h) echo '<script>(function(){var d=document.createElement("div");d.innerHTML=' . wp_json_encode($h) . ';document.body.insertBefore(d.firstChild,document.body.firstChild);})();</script>'; }, 2);
    }
});

/* ---------- Boutique en vitrine (2.7.0) ----------
 * Le client peut couper la vente en ligne depuis son espace : la boutique devient une vitrine (les articles se regardent, sans panier
 * ni paiement), et chaque article renvoie vers le formulaire de contact. C'est aussi ce qui se passe, tout seul, tant qu'aucun moyen
 * de paiement n'est activé. On s'appuie sur WooCommerce : un article « non achetable » n'a plus de bouton d'achat. */
function alexlia_vitrine_contact_url() {
    $u = (string) get_option('alexlia_vitrine_contact', '');
    if ($u !== '') return $u;
    foreach (['contact', 'nous-contacter', 'contactez-nous', 'me-contacter'] as $slug) { $pg = get_page_by_path($slug); if ($pg && $pg->post_status === 'publish') return (string) get_permalink($pg); }
    return home_url('/#contact');
}
function alexlia_vitrine_moyens() {
    static $n = null;
    if ($n !== null) return $n;
    $n = 0;
    if (!function_exists('WC') || !WC()->payment_gateways()) return $n;
    foreach (WC()->payment_gateways()->payment_gateways() as $g) if (isset($g->enabled) && $g->enabled === 'yes') $n++;
    return $n;
}
/* La boutique est-elle en vitrine ? (vente coupée par le client, ou aucun moyen de paiement activé) */
function alexlia_vitrine_active() {
    if (!function_exists('WC')) return false;
    if (get_option('alexlia_vente', 'on') === 'off') return true;
    return did_action('wp_loaded') ? alexlia_vitrine_moyens() === 0 : false;
}
function alexlia_vitrine_lire() {
    if (!function_exists('WC')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $moyens = alexlia_vitrine_moyens();
    $voulue = get_option('alexlia_vente', 'on') !== 'off';
    return ['vente' => $voulue, 'moyens' => $moyens, 'vitrine' => !$voulue || $moyens === 0, 'contact' => alexlia_vitrine_contact_url()];
}
function alexlia_vitrine_regler($a) {
    if (!function_exists('WC')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    update_option('alexlia_vente', !empty($a['vente']) ? 'on' : 'off');
    alexlia_conn_journal(!empty($a['vente']) ? 'Vente en ligne activée par le client depuis son espace.' : 'Vente en ligne coupée par le client depuis son espace : la boutique est en vitrine.');
    return alexlia_vitrine_lire();
}
add_action('wp_loaded', function () {
    if (is_admin() || !function_exists('WC') || !alexlia_vitrine_active()) return;
    add_filter('woocommerce_is_purchasable', '__return_false', 99);
    add_filter('woocommerce_variation_is_purchasable', '__return_false', 99);
    add_filter('woocommerce_product_add_to_cart_text', function () { return 'Voir l’article'; }, 99);
    // sur la page d'un article : un bouton vers le formulaire de contact, à la place du panier
    // un site qui a déjà son propre formulaire de réservation peut retirer ce bouton (filtre alexlia_vitrine_bouton)
    if (apply_filters('alexlia_vitrine_bouton', true)) add_action('woocommerce_single_product_summary', function () {
        global $product;
        $nom = is_object($product) ? $product->get_name() : '';
        $url = add_query_arg('article', rawurlencode($nom), alexlia_vitrine_contact_url());
        echo '<p class="alexlia-vitrine"><a class="button alt" href="' . esc_url($url) . '">Nous contacter pour cet article</a></p>';
    }, 31);
    // le panier et la page de paiement n'ont plus lieu d'être : retour à la boutique
    add_action('template_redirect', function () {
        if (function_exists('is_cart') && (is_cart() || is_checkout()) && !is_wc_endpoint_url('order-received') && !is_wc_endpoint_url('order-pay')) {
            wp_safe_redirect(function_exists('wc_get_page_permalink') ? wc_get_page_permalink('shop') : home_url('/'), 302);
            exit;
        }
    });
    // les liens et l'icône du panier dans le menu : cachés
    add_action('wp_head', function () { echo '<style>.cart-contents,.site-header-cart,.wc-block-mini-cart,.widget_shopping_cart,a[href*="/panier"],a[href*="/cart"]{display:none!important}</style>'; });
}, 20);

/* ---------- Catégories de la boutique (2.8.0) : les catégories de produits de WooCommerce, gérées depuis l'espace client ---------- */
function alexlia_cat_lire() {
    if (!taxonomy_exists('product_cat')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $defaut = (int) get_option('default_product_cat', 0);
    $o = [];
    $termes = get_terms(['taxonomy' => 'product_cat', 'hide_empty' => false, 'orderby' => 'name']);
    foreach (is_array($termes) ? $termes : [] as $t) {
        if ((int) $t->term_id === $defaut) continue; // « Non classé » : la catégorie par défaut de WooCommerce
        $lien = get_term_link($t);
        $o[] = ['id' => (int) $t->term_id, 'nom' => $t->name, 'nombre' => (int) $t->count, 'adresse' => is_wp_error($lien) ? '' : (string) $lien];
    }
    return ['categories' => $o];
}
function alexlia_cat_creer($a) {
    if (!taxonomy_exists('product_cat')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    if (function_exists('alexlia_mcp_compter') && !alexlia_mcp_compter('categories', 20)) return new WP_Error('alexlia_limite', 'Trop de catégories créées en une heure : réessayez plus tard.', ['status' => 429]);
    $nom = trim(sanitize_text_field((string) ($a['nom'] ?? '')));
    if ($nom === '' || mb_strlen($nom) > 60) return new WP_Error('alexlia_args', 'Donnez un nom à la catégorie (60 caractères au plus).', ['status' => 400]);
    if (term_exists($nom, 'product_cat')) return new WP_Error('alexlia_args', 'Cette catégorie existe déjà.', ['status' => 400]);
    $r = wp_insert_term($nom, 'product_cat');
    if (is_wp_error($r)) return new WP_Error('alexlia_args', 'La catégorie n’a pas pu être créée.', ['status' => 400]);
    alexlia_conn_journal('Catégorie « ' . $nom . ' » créée par le client depuis son espace.');
    return ['ok' => true, 'id' => (int) $r['term_id']] + alexlia_cat_lire();
}
/* Supprimer une catégorie : ses articles ne sont pas supprimés, ils perdent seulement cette catégorie */
function alexlia_cat_supprimer($a) {
    if (!taxonomy_exists('product_cat')) return new WP_Error('alexlia_boutique', 'La boutique n’est pas installée sur ce site.', ['status' => 400]);
    $id = (int) ($a['id'] ?? 0);
    $t = get_term($id, 'product_cat');
    if (!$t || is_wp_error($t) || $id === (int) get_option('default_product_cat', 0)) return new WP_Error('alexlia_introuvable', 'Catégorie introuvable.', ['status' => 404]);
    $nom = $t->name;
    $r = wp_delete_term($id, 'product_cat');
    if (is_wp_error($r) || !$r) return new WP_Error('alexlia_args', 'La catégorie n’a pas pu être supprimée.', ['status' => 400]);
    alexlia_conn_journal('Catégorie « ' . $nom . ' » supprimée par le client depuis son espace (ses articles sont gardés).');
    return ['ok' => true] + alexlia_cat_lire();
}

