<?php
/**
 * Les Minis Monstres : « on vous prépare votre maquette ? » (Alex, 1er décembre 2026 : « alléger les demandes, les faire plus
 * familiales… au lieu de mettre directement une maquette, lui dire : est-ce que vous voulez qu'on prenne entre 24 et 48 heures
 * à vous préparer la maquette de la page d'accueil… s'ils disent oui, 24 heures après, on leur envoie la fameuse maquette »).
 *
 *  - Le premier message est familial (la version E du mail, et le message des formulaires de contact) : qui nous sommes, pourquoi
 *    (la visibilité pour tout le monde), qu'on vient de se lancer (de grosses réductions pour nos premiers clients), puis la
 *    question : une maquette de la page d'accueil, gratuite et sans engagement ? Pas de vidéo, pas de comparaison de prix.
 *  - L'entreprise dit oui en répondant au mail (le Répondeur : faire « maquette_oui »), ou d'un clic sur « Oui, je veux ma
 *    maquette » : une page du site avec un bouton (un robot de messagerie qui suit les liens ne dit jamais oui à sa place).
 *  - Elle dit avec quoi : des images libres de droits pour se projeter, ou ses photos (envoyées en réponse au mail, que le
 *    Répondeur met dans la médiathèque : faire « maquette_infos »), et quelques mots sur son activité si elle veut.
 *  - 24 heures après le oui (au moins 6 heures après ses dernières infos ; 48 heures si elle a promis des photos qui ne sont pas
 *    venues), entre 8 h et 20 h, le site lui envoie sa maquette dans la même conversation : la page d'accueil type de son métier,
 *    à son nom et à sa ville, avec ses photos et ses mots. Le lien ouvre la maquette (signé, caché des moteurs).
 */
defined('ABSPATH') || exit;

function aled08e_pxm_lien_oui($id) { return add_query_arg('lmm_maquette_oui', (int) $id . '-' . aled08e_px_signe($id, 'maquette-oui'), home_url('/')); }
function aled08e_pxm_lien($id) { return add_query_arg('lmm_maquette', (int) $id . '-' . aled08e_px_signe($id, 'maquette'), home_url('/')); }
/* L'adresse où envoyer ses photos : celle du formulaire pour une entreprise contactée par son formulaire, sinon celle des réponses */
function aled08e_pxm_adresse_photos($id) {
    if (aled08e_px_meta($id, 'canal', '') === 'formulaire' && function_exists('aled08e_pxf_adresse')) return aled08e_pxf_adresse($id);
    return aled08e_px_reponse();
}
function aled08e_pxm_sur_notre_site($u) {
    $h = strtolower((string) wp_parse_url($u, PHP_URL_HOST));
    $nous = strtolower((string) wp_parse_url(home_url('/'), PHP_URL_HOST));
    return $h !== '' && preg_replace('/^www\./', '', $h) === preg_replace('/^www\./', '', $nous) && stripos((string) wp_parse_url($u, PHP_URL_PATH), '/wp-content/uploads/') === 0;
}
/* Quand la maquette part (timestamp) */
function aled08e_pxm_prevue($id) {
    $dem = (int) aled08e_px_meta($id, 'maquette_demandee_le', 0);
    if (!$dem) return 0;
    $t = max($dem + DAY_IN_SECONDS, (int) aled08e_px_meta($id, 'maquette_infos_le', 0) + 6 * HOUR_IN_SECONDS);
    // des photos promises qui ne sont pas encore venues : on les attend jusqu'à 48 heures, puis on fait avec des images libres
    if (aled08e_px_meta($id, 'maquette_images', '') === 'photos' && !aled08e_px_meta($id, 'maquette_photos', [])) $t = max($t, $dem + 2 * DAY_IN_SECONDS);
    return $t;
}

/* Les infos données pour la maquette : images (libres | photos), mot (quelques mots sur son activité), photos (adresses de
   notre médiathèque), email (pour une entreprise contactée par son formulaire, dont on n'a pas l'adresse) */
function aled08e_pxm_infos_noter($id, $d) {
    $ch = false;
    $img = sanitize_key((string) ($d['images'] ?? ''));
    if (in_array($img, ['libres', 'photos'], true)) { aled08e_px_set($id, 'maquette_images', $img); $ch = true; }
    $mot = trim(preg_replace('#https?://\S+|www\.\S+#i', '', wp_strip_all_tags((string) ($d['mot'] ?? ''))));
    $mot = mb_substr(preg_replace('/\s+/u', ' ', $mot), 0, 400);
    if (mb_strlen($mot) >= 3) { aled08e_px_set($id, 'maquette_mot', $mot); $ch = true; }
    $ph = (array) aled08e_px_meta($id, 'maquette_photos', []);
    foreach ((array) ($d['photos'] ?? []) as $u) {
        $u = esc_url_raw((string) $u);
        if ($u !== '' && aled08e_pxm_sur_notre_site($u) && preg_match('/\.(jpe?g|png|webp)$/i', (string) wp_parse_url($u, PHP_URL_PATH)) && !in_array($u, $ph, true)) $ph[] = $u;
    }
    if ($ph) { aled08e_px_set($id, 'maquette_photos', array_slice($ph, 0, 8)); aled08e_px_set($id, 'maquette_images', 'photos'); $ch = true; }
    $e = function_exists('aled08e_px_norm_email') ? aled08e_px_norm_email($d['email'] ?? '') : sanitize_email((string) ($d['email'] ?? ''));
    if (is_email($e) && !is_email((string) aled08e_px_meta($id, 'email', ''))) { aled08e_px_set($id, 'email', $e); $ch = true; }
    if ($ch) aled08e_px_set($id, 'maquette_infos_le', time());
    return $ch;
}

/* L'entreprise dit oui. Renvoie la date prévue, ou une erreur. */
function aled08e_pxm_demander($id, $infos = [], $par = 'mail') {
    $p = aled08e_px_get($id);
    if (!$p) return new WP_Error('aled08_pxm', 'Prospect introuvable.', ['status' => 404]);
    if (in_array($p['etat'], ['desinscrit', 'ecarte', 'rebond'], true) || aled08e_px_oppose($p['email'], $p['siren'] ?? '')) return new WP_Error('aled08_pxm', 'Cette entreprise ne veut plus de nos messages : pas de maquette.', ['status' => 409]);
    if (!aled08e_px_meta($id, 'envoye_le', 0)) return new WP_Error('aled08_pxm', 'On ne lui a encore rien écrit.', ['status' => 409]);
    if (aled08e_px_meta($id, 'maquette_envoyee_le', 0)) return new WP_Error('aled08_pxm', 'Sa maquette lui a déjà été envoyée.', ['status' => 409]);
    $deja = (int) aled08e_px_meta($id, 'maquette_demandee_le', 0);
    if (!$deja) {
        aled08e_px_set($id, 'maquette_demandee_le', time());
        aled08e_px_set($id, 'maquette_par', $par === 'clic' ? 'clic' : 'mail');
        aled08e_px_stat('maquettes_demandees');
        if (in_array($p['etat'], ['envoye', 'relance'], true)) { aled08e_px_set($id, 'repondu_le', time()); aled08e_px_set($id, 'etat', 'repondu'); aled08e_px_stat('repondus'); }
        if ((string) aled08e_px_meta($id, 'reponse_avis') !== 'interesse') { aled08e_px_set($id, 'reponse_avis', 'interesse'); aled08e_px_stat('interesses'); }
        aled08e_px_journal($id, 'A dit oui pour sa maquette (' . ($par === 'clic' ? 'bouton « Oui, je veux ma maquette »' : 'réponse au mail') . ').');
        delete_transient('aled08e_px_appr');
    }
    aled08e_pxm_infos_noter($id, $infos);
    // pas encore de maquette type pour son métier : le Facteur la fait (la même liste d'attente que les vidéos)
    if (function_exists('aled08e_mq_pour') && aled08e_mq_pour((string) $p['metier']) === '') aled08e_mq_attente_noter($id, (string) $p['metier']);
    return ['deja' => (bool) $deja, 'prevue' => aled08e_pxm_prevue($id)];
}

/* Les deux actions du Répondeur, par la route /aled08/v1/atelier/prospect (aled08e_px_faire) */
function aled08e_pxm_faire($id, $p, $d, $faire) {
    if ($faire === 'maquette_oui') {
        $msg = preg_match('/^<[^<>\s]{3,250}>$/', (string) ($d['message_id'] ?? '')) ? (string) $d['message_id'] : '';
        // la réponse du Répondeur (merci, c'est noté, sans engagement, quelques infos si elle veut) : vérifiée et envoyée comme
        // une réponse ordinaire, dans la même conversation
        $rep = null;
        if (trim((string) ($d['corps'] ?? '')) !== '' && function_exists('aled08e_px_repondre')) {
            $rep = aled08e_px_repondre($id, $p, ['avis' => 'interesse', 'resume' => (string) ($d['resume'] ?? '') ?: 'A dit oui pour sa maquette.', 'corps' => (string) $d['corps'], 'message_id' => $msg]);
            if (is_wp_error($rep)) return $rep;
        }
        $r = aled08e_pxm_demander($id, $d, 'mail');
        if (is_wp_error($r)) return $r;
        if ($msg !== '') aled08e_px_set($id, 'maquette_message_id', $msg);
        return new WP_REST_Response(['ok' => true, 'deja_demandee' => $r['deja'], 'maquette_prevue_le' => wp_date('j F Y à H:i', $r['prevue']), 'reponse_envoyee' => $rep ? (bool) ($rep->get_data()['envoye'] ?? false) : false], 200);
    }
    // maquette_infos : des photos ou quelques mots arrivés après le oui
    if (!aled08e_px_meta($id, 'maquette_demandee_le', 0)) return new WP_Error('aled08_pxm', 'Elle n’a pas encore demandé de maquette : faire « maquette_oui » d’abord.', ['status' => 409]);
    if (aled08e_px_meta($id, 'maquette_envoyee_le', 0)) return new WP_Error('aled08_pxm', 'Sa maquette est déjà partie : ses photos serviront pour son vrai site. Passe le cas « pour_alex » si elle veut une autre maquette.', ['status' => 409]);
    if (!aled08e_pxm_infos_noter($id, $d)) return new WP_Error('aled08_pxm', 'Rien de nouveau : donne « photos » (adresses de notre médiathèque, .jpg .png .webp), « mot » ou « images ».', ['status' => 400]);
    aled08e_px_journal($id, 'Infos reçues pour sa maquette' . (aled08e_px_meta($id, 'maquette_photos', []) ? ' (avec ses photos)' : '') . '.');
    return new WP_REST_Response(['ok' => true, 'maquette_prevue_le' => wp_date('j F Y à H:i', aled08e_pxm_prevue($id)), 'photos' => count((array) aled08e_px_meta($id, 'maquette_photos', []))], 200);
}

/* ====================================================================== la maquette, personnalisée */
function aled08e_pxm_html($id) {
    $p = aled08e_px_get($id);
    if (!$p || !function_exists('aled08e_mq_rendre')) return '';
    $g = aled08e_mq_pour((string) $p['metier']);
    if ($g === '') return '';
    $h = aled08e_mq_rendre($g, ['entreprise' => $p['entreprise'], 'ville' => $p['ville']], aled08e_px_liens($id));
    if ($h === '') return '';
    // ses photos, à la place des photos de la maquette (dans l'ordre, sans toucher au logo)
    $ph = array_values((array) aled08e_px_meta($id, 'maquette_photos', []));
    if ($ph) {
        $i = 0;
        $h = preg_replace_callback('#<img\b[^>]*>#i', function ($m) use ($ph, &$i) {
            $tag = $m[0];
            if (preg_match('/logo|icon|avatar/i', $tag) || $i >= count($ph)) return $tag;
            $tag = preg_replace('/\s(srcset|sizes)\s*=\s*("[^"]*"|\'[^\']*\')/i', '', $tag);
            $tag = preg_replace('/\ssrc\s*=\s*("[^"]*"|\'[^\']*\')/i', ' src="' . esc_url($ph[$i]) . '"', $tag, 1);
            $i++;
            return $tag;
        }, $h);
    }
    // ses mots, sous le grand titre
    $mot = (string) aled08e_px_meta($id, 'maquette_mot', '');
    if ($mot !== '') $h = preg_replace('#</h1>#i', '</h1><p style="max-width:640px;margin:14px auto 6px;font-size:1.06rem;line-height:1.55">' . esc_html($mot) . '</p>', $h, 1);
    return $h;
}
function aled08e_pxm_robot() {
    $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
    return $ua === '' || preg_match('/bot|crawl|spider|preview|scan|safelinks|proofpoint|mimecast|barracuda|curl|wget|python|headless/i', $ua);
}
/* Une petite page aux couleurs des Minis Monstres (le oui, et ses messages) */
function aled08e_pxm_page($titre, $corps) {
    nocache_headers();
    header('X-Robots-Tag: noindex, nofollow, noarchive');
    header('Content-Type: text/html; charset=utf-8');
    $logo = get_template_directory_uri() . '/assets/img/logo-192.png';
    echo '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' . esc_html($titre) . ' | Les Minis Monstres</title>'
        . '<style>body{margin:0;background:#f4f1fb;font-family:Arial,Helvetica,sans-serif;color:#2e2a47;line-height:1.55}main{max-width:560px;margin:24px auto;padding:0 16px}.c{background:#fff;border:1px solid #e6e1f5;border-radius:22px;padding:24px}'
        . 'h1{font-size:1.5rem;line-height:1.25;margin:10px 0 12px}label{display:block;margin:10px 0;font-weight:bold}.r{display:flex;gap:10px;align-items:flex-start;font-weight:normal;padding:10px 12px;border:2px solid #e6e1f5;border-radius:14px}'
        . 'input[type=email],textarea{width:100%;box-sizing:border-box;margin-top:6px;padding:12px;border:2px solid #ddd6f3;border-radius:12px;font:inherit}textarea{min-height:90px}'
        . 'button{display:block;width:100%;margin:16px 0 6px;padding:15px 18px;border:0;border-radius:999px;background:#5b3fc4;color:#fff;font:bold 1.05rem Arial,Helvetica,sans-serif;cursor:pointer}'
        . '.p{font-size:.85rem;color:#6b6789}a{color:#5b3fc4}</style></head><body><main><p><img src="' . esc_url($logo) . '" width="48" height="48" alt=""> <b>Les Minis Monstres</b></p><div class="c">'
        . $corps . '</div></main></body></html>';
    exit;
}

add_action('init', function () {
    if (isset($_GET['lmm_maquette_oui'])) aled08e_pxm_page_oui((string) wp_unslash($_GET['lmm_maquette_oui']));
    if (isset($_GET['lmm_maquette'])) aled08e_pxm_page_maquette((string) wp_unslash($_GET['lmm_maquette']));
}, 9);

function aled08e_pxm_page_oui($v) {
    $j = aled08e_px_lire_jeton($v, false);
    $p = $j && hash_equals(aled08e_px_signe($j['id'], 'maquette-oui'), $j['sig']) ? aled08e_px_get($j['id']) : null;
    if (!$p) { wp_safe_redirect(home_url('/'), 302); exit; }
    $id = (int) $j['id'];
    $nom = (string) $p['entreprise'];
    if (in_array($p['etat'], ['desinscrit', 'ecarte', 'rebond'], true)) aled08e_pxm_page('Votre maquette', '<h1>Vous ne recevrez plus de message</h1><p>Vous nous avez demandé de ne plus vous écrire : c’est bien noté. Pour nous écrire quand même : <a href="' . esc_url(home_url('/contact/')) . '">notre page de contact</a>.</p>');
    if (aled08e_px_meta($id, 'maquette_envoyee_le', 0)) aled08e_pxm_page('Votre maquette', '<h1>Votre maquette est déjà partie !</h1><p>Elle vous a été envoyée par e-mail. <a href="' . esc_url(aled08e_pxm_lien($id)) . '">La voir</a>.</p>');
    $adr = aled08e_pxm_adresse_photos($id);
    $sansEmail = !is_email((string) $p['email']);
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && ($_POST['oui'] ?? '') === '1') {
        $P = wp_unslash($_POST);
        if ($sansEmail && !is_email(sanitize_email((string) ($P['email'] ?? '')))) $erreur = 'Il nous faut votre adresse e-mail pour vous envoyer votre maquette.';
        else {
            $r = aled08e_pxm_demander($id, ['images' => (string) ($P['images'] ?? ''), 'mot' => (string) ($P['mot'] ?? ''), 'email' => (string) ($P['email'] ?? '')], 'clic');
            if (is_wp_error($r)) aled08e_pxm_page('Votre maquette', '<h1>Oups</h1><p>' . esc_html($r->get_error_message()) . '</p>');
            $photos = aled08e_px_meta($id, 'maquette_images', '') === 'photos';
            aled08e_pxm_page('C’est noté', '<h1>C’est noté, merci&nbsp;! &#127881;</h1>'
                . '<p>On prépare la maquette de la page d’accueil ' . ($nom !== '' ? 'de <b>' . esc_html($nom) . '</b>' : 'de votre site') . '. Elle arrive par e-mail le <b>' . esc_html(wp_date('j F', $r['prevue'])) . '</b>, vers ' . esc_html(wp_date('G', max($r['prevue'], 0))) . '&nbsp;h.</p>'
                . ($photos ? '<p><b>Vos photos&nbsp;:</b> envoyez-les par e-mail à <a href="mailto:' . esc_attr($adr) . '">' . esc_html($adr) . '</a> (ou en répondant à notre message). Sans photo d’ici là, on la prépare avec des images libres de droits.</p>' : '<p>On la prépare avec des images libres de droits, juste pour vous aider à vous projeter. Vos vraies photos iront dans votre vrai site.</p>')
                . '<p>C’est gratuit et sans engagement. À très vite,<br><b>La bande des Minis Monstres</b></p>');
        }
    }
    aled08e_pxm_page('Votre maquette', '<h1>' . ($nom !== '' ? 'On prépare la maquette de ' . esc_html($nom) . '&nbsp;?' : 'On vous prépare votre maquette&nbsp;?') . '</h1>'
        . '<p>La page d’accueil de votre site, pour vous aider à vous projeter. On vous l’envoie par e-mail <b>d’ici 24 à 48 heures</b>. C’est gratuit et sans engagement.</p>'
        . (!empty($erreur) ? '<p style="color:#a3305f"><b>' . esc_html($erreur) . '</b></p>' : '')
        . '<form method="post"><input type="hidden" name="oui" value="1">'
        . ($sansEmail ? '<label>Votre adresse e-mail, pour vous l’envoyer<input type="email" name="email" required maxlength="150" autocomplete="email"></label>' : '')
        . '<p><b>On la prépare avec&nbsp;:</b></p>'
        . '<label class="r"><input type="radio" name="images" value="libres" checked><span>Des images libres de droits, juste pour me projeter</span></label>'
        . '<label class="r"><input type="radio" name="images" value="photos"><span>Mes photos&nbsp;: je les envoie par e-mail à ' . esc_html($adr) . '</span></label>'
        . '<label>Quelques mots sur votre activité <span style="font-weight:normal">(facultatif)</span><textarea name="mot" maxlength="400" placeholder="Ce que vous faites, ce qui vous rend fier, ce que vos clients aiment…"></textarea></label>'
        . '<button type="submit">Oui, préparez ma maquette</button></form>'
        . '<p class="p">Vous préférez ne plus avoir de nos nouvelles&nbsp;? <a href="' . esc_url(aled08e_px_lien($id, 'stop')) . '">Un clic suffit</a>.</p>');
}

function aled08e_pxm_page_maquette($v) {
    $j = aled08e_px_lire_jeton($v, false);
    $p = $j && hash_equals(aled08e_px_signe($j['id'], 'maquette'), $j['sig']) ? aled08e_px_get($j['id']) : null;
    if (!$p || !aled08e_px_meta($j['id'], 'maquette_demandee_le', 0) || in_array($p['etat'], ['desinscrit', 'ecarte'], true)) { wp_safe_redirect(home_url('/'), 302); exit; }
    $id = (int) $j['id'];
    $h = aled08e_pxm_html($id);
    if ($h === '') aled08e_pxm_page('Votre maquette', '<h1>Votre maquette arrive</h1><p>On la termine : vous la recevrez par e-mail très bientôt.</p>');
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET' && !aled08e_pxm_robot()) {
        if (!aled08e_px_meta($id, 'maquette_vue_le', 0)) { aled08e_px_set($id, 'maquette_vue_le', time()); aled08e_px_stat('maquettes_vues'); aled08e_px_journal($id, 'A ouvert sa maquette.'); }
        aled08e_px_set($id, 'nb_clics', (int) aled08e_px_meta($id, 'nb_clics', 0) + 1);
    }
    nocache_headers();
    header('X-Robots-Tag: noindex, nofollow, noarchive');
    header('Content-Type: text/html; charset=utf-8');
    echo $h; // phpcs:ignore WordPress.Security.EscapeOutput -- maquette nettoyée à l'enregistrement (aled08e_mq_nettoyer), textes échappés
    exit;
}

/* ====================================================================== l'envoi, 24 heures après le oui */
add_action('init', function () {
    if (!wp_doing_ajax() && !wp_next_scheduled('aled08_pxm_tick')) wp_schedule_event(time() + 300, 'hourly', 'aled08_pxm_tick');
}, 23);
add_action('aled08_pxm_tick', 'aled08e_pxm_tick');
function aled08e_pxm_a_envoyer() {
    return get_posts(['post_type' => ALED08E_CPT_PROSPECT, 'post_status' => 'private', 'numberposts' => 100, 'fields' => 'ids', 'suppress_filters' => true,
        'meta_query' => [['key' => '_aled08_px_maquette_demandee_le', 'compare' => 'EXISTS'], ['key' => '_aled08_px_maquette_envoyee_le', 'compare' => 'NOT EXISTS']]]);
}
function aled08e_pxm_tick() {
    $h = (int) wp_date('G');
    if ($h < 8 || $h >= 20) return ['envoyees' => 0, 'pourquoi' => 'les maquettes partent de 8 h à 20 h'];
    $n = 0; $err = [];
    foreach (aled08e_pxm_a_envoyer() as $id) {
        if (time() < aled08e_pxm_prevue($id)) continue;
        $r = aled08e_pxm_envoyer((int) $id);
        if (is_wp_error($r)) $err[] = '#' . $id . ' : ' . $r->get_error_message(); else $n++;
    }
    // la petite relance, 3 jours après la maquette (Alex, 1er décembre 2026 : « fais les quatre »)
    $rel = 0;
    foreach (aled08e_pxm_a_relancer() as $id) { $r = aled08e_pxm_relancer((int) $id); if (is_wp_error($r)) $err[] = '#' . $id . ' : ' . $r->get_error_message(); else $rel++; }
    return ['envoyees' => $n, 'relances' => $rel, 'erreurs' => $err];
}

/* ====================================================================== la petite relance, 3 jours après la maquette */
/* Une seule fois, seulement si elle a ouvert sa maquette et ne nous a rien écrit depuis, sans commande ni désinscription. */
function aled08e_pxm_a_relancer() {
    $out = [];
    $ids = get_posts(['post_type' => ALED08E_CPT_PROSPECT, 'post_status' => 'private', 'numberposts' => 100, 'fields' => 'ids', 'suppress_filters' => true,
        'meta_query' => [['key' => '_aled08_px_maquette_vue_le', 'compare' => 'EXISTS'], ['key' => '_aled08_px_maquette_relance_le', 'compare' => 'NOT EXISTS']]]);
    foreach ($ids as $id) {
        $env = (int) aled08e_px_meta($id, 'maquette_envoyee_le', 0);
        if ($env <= 0 || time() < $env + 3 * DAY_IN_SECONDS) continue;
        if (in_array((string) aled08e_px_meta($id, 'etat', ''), ['desinscrit', 'ecarte', 'rebond', 'commande'], true) || aled08e_px_meta($id, 'commande', '')) continue;
        // une réponse depuis la maquette (notée par le Répondeur) : pas de relance, la conversation est en cours
        $depuis = array_filter((array) aled08e_px_meta($id, 'echanges', []), function ($x) use ($env) { return (int) ($x['le'] ?? 0) > $env + 120; });
        if ($depuis || aled08e_px_meta($id, 'pour_alex', 0) > $env) continue;
        $out[] = (int) $id;
    }
    return $out;
}
function aled08e_pxm_relancer($id) {
    $p = aled08e_px_get($id);
    if (!$p || !is_email((string) $p['email']) || aled08e_px_oppose($p['email'], $p['siren'] ?? '')) { aled08e_px_set($id, 'maquette_relance_le', -1); return new WP_Error('aled08_pxm', 'Pas de relance possible.'); }
    $nom = (string) $p['entreprise'];
    $l = aled08e_px_liens($id);
    $hote = (string) wp_parse_url(home_url(), PHP_URL_HOST);
    $GLOBALS['aled08e_px_remise_force'] = aled08e_px_remise_de($id);
    $prix = aled08e_px_prix();
    $r = aled08e_px_remise();
    unset($GLOBALS['aled08e_px_remise_force']);
    $code = (string) $p['code'];
    $fin = aled08e_px_code_fin($id);
    $offreT = $r > 0 && $code !== '' && time() < $fin ? 'Votre réduction de lancement tient toujours : -' . $r . ' % sur la création, soit ' . aled08e_euro_txt($prix['reduit']) . ', avec votre code ' . $code . ', jusqu’au ' . wp_date('j F Y', $fin) . '.' : '';
    $sujet = 'Re: ' . preg_replace('/^(re\s*:\s*)+/i', '', (string) ($p['sujet'] !== '' && $p['sujet'] !== 'Formulaire de contact' ? $p['sujet'] : 'La maquette de votre site' . ($nom !== '' ? ', ' . $nom : '')));
    $P = function ($h) { return '<p style="margin:0 0 14px;font-size:15.5px;line-height:1.6;color:#2e2a47;">' . $h . '</p>'; };
    $html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;">'
        . $P('Bonjour,')
        . $P('Alors, cette maquette vous a plu&nbsp;? &#128522; <a href="' . esc_url(aled08e_pxm_lien($id)) . '" style="color:#5b3fc4;font-weight:bold;">La revoir</a>.')
        . $P('Une question, une envie de changement (les couleurs, les photos, les textes)&nbsp;? Répondez simplement à ce mail&nbsp;: c’est nous qui vous lisons, et c’est toujours sans engagement.')
        . ($offreT !== '' ? $P(esc_html($offreT)) : '')
        . $P('Et quand vous êtes prêt, votre vrai site se crée ici&nbsp;: <a href="' . esc_url($l['creer']) . '" style="color:#5b3fc4;font-weight:bold;">créer mon site</a>. Il est en ligne en moins d’une semaine.')
        . $P('Bonne journée,<br><b>La bande des Minis Monstres</b><br><a href="' . esc_url(home_url('/')) . '" style="color:#5b3fc4;">' . esc_html($hote) . '</a>')
        . '<p style="font-size:11.5px;color:#7a7795;">C’est notre dernier message à ce sujet. Pour ne plus rien recevoir : <a href="' . esc_url($l['stop']) . '" style="color:#6a5bd6;">se désinscrire en un clic</a>.<br>' . esc_html(aled08e_px_identite()) . '</p></div>';
    $texte = "Bonjour,\n\nAlors, cette maquette vous a plu ? La revoir : " . aled08e_pxm_lien($id) . "\n\n"
        . "Une question, une envie de changement (les couleurs, les photos, les textes) ? Répondez simplement à ce mail : c’est nous qui vous lisons, et c’est toujours sans engagement.\n\n"
        . ($offreT !== '' ? $offreT . "\n\n" : '')
        . 'Et quand vous êtes prêt, votre vrai site se crée ici : ' . $l['creer'] . "\nIl est en ligne en moins d’une semaine.\n\nBonne journée,\nLa bande des Minis Monstres\n" . $hote
        . "\n\n--\nC’est notre dernier message à ce sujet. Pour ne plus rien recevoir : " . $l['stop'] . "\n" . aled08e_px_identite();
    $ok = aled08e_pxm_poster($id, $p, ['sujet' => $sujet, 'html' => $html, 'texte' => $texte]);
    if (!$ok) return new WP_Error('aled08_pxm', 'Envoi impossible (messagerie du site) : nouvel essai au prochain passage.');
    aled08e_px_set($id, 'maquette_relance_le', time());
    aled08e_px_stat('maquettes_relancees');
    aled08e_px_journal($id, 'Petite relance envoyée, 3 jours après sa maquette.');
    return true;
}
/* L'envoi dans la même conversation, depuis l'adresse du premier message */
function aled08e_pxm_poster($id, $p, $mail) {
    $ref = (string) aled08e_px_meta($id, 'msgid');
    $leur = (string) aled08e_px_meta($id, 'maquette_message_id', '');
    $chaine = trim($ref . ' ' . $leur);
    $init = function ($m) use ($mail, $leur, $ref, $chaine) {
        $m->AltBody = $mail['texte'];
        if ($leur !== '' || $ref !== '') $m->addCustomHeader('In-Reply-To', $leur !== '' ? $leur : $ref);
        if ($chaine !== '') $m->addCustomHeader('References', $chaine);
    };
    $entetes = array_values(array_filter((array) aled08e_mail_headers('Les Minis Monstres <' . aled08e_pxm_adresse_photos($id) . '>'), function ($e) { return stripos($e, 'content-type:') !== 0; }));
    $entetes[] = 'Content-Type: text/html; charset=UTF-8';
    $entetes[] = 'From: "Les Minis Monstres" <' . (function_exists('aled08e_px_exp_de') ? aled08e_px_exp_de($id) : aled08e_px_expediteur()) . '>';
    $entetes[] = 'List-Unsubscribe: <' . aled08e_px_lien($id, 'stop') . '>';
    add_action('phpmailer_init', $init, 20);
    $ok = wp_mail($p['email'], $mail['sujet'], $mail['html'], $entetes);
    remove_action('phpmailer_init', $init, 20);
    return $ok;
}
function aled08e_pxm_envoyer($id) {
    $p = aled08e_px_get($id);
    if (!$p) return new WP_Error('aled08_pxm', 'Prospect introuvable.');
    if (in_array($p['etat'], ['desinscrit', 'ecarte', 'rebond'], true) || aled08e_px_oppose($p['email'], $p['siren'] ?? '')) { aled08e_px_set($id, 'maquette_envoyee_le', -1); return new WP_Error('aled08_pxm', 'Désinscrit entre-temps : pas de maquette.'); }
    $pourAlex = function ($pourquoi) use ($id) {
        if (aled08e_px_meta($id, 'maquette_alex', 0)) return;
        aled08e_px_set($id, 'maquette_alex', time());
        aled08e_px_set($id, 'pour_alex', time());
        if (function_exists('aled08e_px_echange_noter')) aled08e_px_echange_noter($id, ['avis' => 'interesse', 'resume' => 'Attend sa maquette depuis plus de 3 jours : ' . $pourquoi, 'pour_alex' => true]);
    };
    if (!is_email((string) $p['email'])) { $pourAlex('pas d’adresse e-mail pour la lui envoyer.'); return new WP_Error('aled08_pxm', 'Pas d’adresse e-mail.'); }
    if (aled08e_pxm_html($id) === '') {
        aled08e_mq_attente_noter($id, (string) $p['metier']);
        if ((int) aled08e_px_meta($id, 'maquette_demandee_le', 0) < time() - 3 * DAY_IN_SECONDS) $pourAlex('pas encore de maquette type pour le métier « ' . $p['metier'] . ' » (le Facteur doit la faire).');
        return new WP_Error('aled08_pxm', 'Pas encore de maquette pour son métier (le Facteur la fait).');
    }
    $mail = aled08e_pxm_mail($id, $p);
    $ok = aled08e_pxm_poster($id, $p, $mail);
    if (!$ok) return new WP_Error('aled08_pxm', 'Envoi impossible (messagerie du site) : nouvel essai au prochain passage.');
    aled08e_px_set($id, 'maquette_envoyee_le', time());
    aled08e_px_stat('maquettes_envoyees');
    if (function_exists('aled08e_px_echange_noter')) aled08e_px_echange_noter($id, ['avis' => 'interesse', 'resume' => 'Maquette envoyée.', 'envoye' => true, 'reponse' => 'La maquette de sa page d’accueil.']);
    aled08e_px_journal($id, 'Maquette envoyée par e-mail' . (aled08e_px_meta($id, 'maquette_photos', []) ? ', avec ses photos' : '') . '.');
    return true;
}
function aled08e_pxm_mail($id, $p) {
    $nom = (string) $p['entreprise'];
    $lien = aled08e_pxm_lien($id);
    $l = aled08e_px_liens($id);
    $photos = (bool) aled08e_px_meta($id, 'maquette_photos', []);
    $hote = (string) wp_parse_url(home_url(), PHP_URL_HOST);
    // l'offre : son code personnel s'il est encore valable, sinon le prix de lancement
    $GLOBALS['aled08e_px_remise_force'] = aled08e_px_remise_de($id);
    $prix = aled08e_px_prix();
    $r = aled08e_px_remise();
    unset($GLOBALS['aled08e_px_remise_force']);
    $code = (string) $p['code'];
    $fin = aled08e_px_code_fin($id);
    $offreT = '';
    if ($r > 0 && $code !== '' && time() < $fin) $offreT = 'Et votre offre de lancement est toujours là : -' . $r . ' % sur la création de votre site, soit ' . aled08e_euro_txt($prix['reduit']) . ', avec votre code ' . $code . ', jusqu’au ' . wp_date('j F Y', $fin) . ' (possibilité de fractionner en 4 fois).';
    elseif (function_exists('aled08e_px_lancement') && ($lanc = aled08e_px_lancement())) $offreT = 'Et notre offre de lancement : ' . aled08e_euro_txt($prix['prix']) . ' la création de votre site (possibilité de fractionner en 4 fois), pour toute commande jusqu’au ' . $lanc['jusquau'] . '.';
    $avec = $photos ? 'avec vos photos' : 'avec des images libres de droits, juste pour vous aider à vous projeter';
    $sujet = (string) $p['sujet'] !== '' && $p['sujet'] !== 'Formulaire de contact' ? 'Re: ' . preg_replace('/^(re\s*:\s*)+/i', '', (string) $p['sujet']) : 'La maquette de votre site' . ($nom !== '' ? ', ' . $nom : '');
    $P = function ($h) { return '<p style="margin:0 0 14px;font-size:15.5px;line-height:1.6;color:#2e2a47;">' . $h . '</p>'; };
    $html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;">'
        . $P('Bonjour,')
        . $P('Comme promis, voici la maquette de la page d’accueil ' . ($nom !== '' ? 'de <b>' . esc_html($nom) . '</b>' : 'de votre site') . '&nbsp;! &#127881;')
        . '<p style="margin:4px 0 18px;"><a href="' . esc_url($lien) . '" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#5b3fc4;color:#ffffff;font-weight:bold;font-size:16px;text-decoration:none;">Voir ma maquette</a></p>'
        . $P('On l’a préparée pour vous, ' . esc_html($avec) . '. Elle s’affiche aussi sur téléphone. Votre vrai site, lui, est fait avec vos informations, et il est en ligne en moins d’une semaine.')
        . ($offreT !== '' ? $P(esc_html($offreT)) : '')
        . $P('Elle vous plaît&nbsp;? Vous pouvez <a href="' . esc_url($l['creer']) . '" style="color:#5b3fc4;font-weight:bold;">créer votre site ici</a>. Une question, une idée, un changement&nbsp;? Répondez simplement à ce mail&nbsp;: c’est nous qui vous lisons. Et toujours sans engagement, bien sûr.')
        . $P('À très vite,<br><b>La bande des Minis Monstres</b><br><a href="' . esc_url(home_url('/')) . '" style="color:#5b3fc4;">' . esc_html($hote) . '</a>')
        . '<p style="font-size:11.5px;color:#7a7795;">Vous recevez ce message parce que vous nous avez demandé votre maquette. Pour ne plus rien recevoir : <a href="' . esc_url($l['stop']) . '" style="color:#6a5bd6;">se désinscrire en un clic</a>.<br>' . esc_html(aled08e_px_identite()) . '</p></div>';
    $texte = "Bonjour,\n\nComme promis, voici la maquette de la page d’accueil " . ($nom !== '' ? 'de ' . $nom : 'de votre site') . " :\n" . $lien . "\n\n"
        . 'On l’a préparée pour vous, ' . $avec . ". Elle s’affiche aussi sur téléphone. Votre vrai site, lui, est fait avec vos informations, et il est en ligne en moins d’une semaine.\n\n"
        . ($offreT !== '' ? $offreT . "\n\n" : '')
        . 'Elle vous plaît ? Vous pouvez créer votre site ici : ' . $l['creer'] . "\nUne question, une idée, un changement ? Répondez simplement à ce mail : c’est nous qui vous lisons. Et toujours sans engagement, bien sûr.\n\n"
        . "À très vite,\nLa bande des Minis Monstres\n" . $hote . "\n\n--\nVous recevez ce message parce que vous nous avez demandé votre maquette. Pour ne plus rien recevoir : " . $l['stop'] . "\n" . aled08e_px_identite();
    return ['sujet' => $sujet, 'html' => $html, 'texte' => $texte];
}

/* Pour le bilan du soir et pour Jarvis */
function aled08e_pxm_bilan_ligne() {
    $att = count(aled08e_pxm_a_envoyer());
    $q = function ($k) { return count(get_posts(['post_type' => ALED08E_CPT_PROSPECT, 'post_status' => 'private', 'numberposts' => 2000, 'fields' => 'ids', 'suppress_filters' => true,
        'meta_query' => [['key' => '_aled08_px_' . $k, 'compare' => 'EXISTS']]])); };
    $dem = $q('maquette_demandee_le');
    if (!$dem) return '';
    return '- Maquettes : ' . $dem . ' demandée' . ($dem > 1 ? 's' : '') . ' (« oui, je veux ma maquette »), ' . $q('maquette_envoyee_le') . ' envoyée(s), ' . $q('maquette_vue_le') . ' ouverte(s), ' . $q('maquette_relance_le') . ' relancée(s) 3 jours après, ' . $att . ' en préparation.';
}
