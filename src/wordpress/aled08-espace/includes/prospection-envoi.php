<?php
/**
 * Les Minis Monstres : plus de mails, mieux ciblés, sans budget (Alex, 29 novembre 2026 : « mets tout en place »).
 *
 *  1. DEUX ADRESSES D'ENVOI. La prospection part de contact@lesminismonstres.fr (la principale) ET de
 *     contact@les-minis-monstres.fr (l'adresse du site, qui garde aussi les mails des clients). La seconde démarre à
 *     10 mails par jour, + 5 par jour d'envoi, jusqu'à 50 par jour. Chaque premier mail part de l'adresse qui a le plus de
 *     place ce jour-là ; la relance et les réponses du Répondeur repartent de la même adresse que le premier mail.
 *     Sécurité (décision d'Alex) : au premier test du soir mauvais pour l'adresse du site, la prospection s'y arrête tout de
 *     suite (option aled08_px_exp2_arret) ; elle ne sert plus qu'aux clients. Alex seul la rallume.
 *  2. LES MAILS AUX CLIENTS partent de contact@les-minis-monstres.fr (bienvenue.php, filtre aled08e_bienvenue_from).
 *  3. LES SITES EN MAUVAIS ÉTAT, vérifiés par le site lui-même : injoignable, sans « https », pas fait pour le téléphone,
 *     abandonné (année du pied de page vieille de 4 ans ou plus), domaine en vente. Un constat vérifié donne « site_casse »
 *     et des points ; le Facteur peut l'écrire tel quel dans sa phrase, parce qu'il est prouvé.
 */
defined('ABSPATH') || exit;

const ALED08E_PX_EXP_PRINCIPAL = 'contact@lesminismonstres.fr';
const ALED08E_PX_EXP_SITE = 'contact@les-minis-monstres.fr';

/* Les mails aux clients : l'adresse du site (protégée de la prospection par la sécurité ci-dessus) */
add_filter('aled08e_bienvenue_from', function ($f) { $o = sanitize_email((string) get_option('aled08_mail_clients', '')); return is_email($o) ? $o : ALED08E_PX_EXP_SITE; });

/* ---------- 1. les adresses d'envoi ---------- */
/* Les domaines de prospection en plus (Alex, 29 novembre 2026 : « je vais prendre lesminismonstres.com, et aussi avec les
 * tirets ») : chacun entre tout seul dans les envois dès que son domaine est prêt sur l'hébergement (SPF et signature DKIM
 * trouvés dans le DNS), avec sa propre montée (10 par jour, + 5 par jour d'envoi, 50 au plus) et son test du soir. */
function aled08e_px_exp_extras_adresses() {
    $l = get_option('aled08_px_exp_extras', ['contact@lesminismonstres.com', 'contact@les-minis-monstres.com']);
    return array_values(array_filter(array_map('sanitize_email', (array) $l), 'is_email'));
}
/* Le domaine est-il prêt à envoyer ? (SPF et DKIM « default » publiés : ce que l'hébergement pose quand on y ajoute le domaine) */
function aled08e_px_exp_dns_ok($adresse) {
    $dom = strtolower((string) substr(strrchr((string) $adresse, '@'), 1));
    if ($dom === '' || !function_exists('dns_get_record')) return false;
    $cle = 'aled08_px_dns_' . md5($dom);
    $c = get_transient($cle);
    if ($c === 'oui' || $c === 'non') return $c === 'oui';
    // les enregistrements TXT du domaine : par le DNS du serveur, sinon par le service DNS public de Google
    $txt = function ($nom) {
        $l = [];
        foreach ((array) @dns_get_record($nom, DNS_TXT) as $r) $l[] = (string) ($r['txt'] ?? '');
        if (!$l) {
            $r = wp_remote_get('https://dns.google/resolve?type=TXT&name=' . rawurlencode($nom), ['timeout' => 8]);
            $j = is_wp_error($r) ? null : json_decode((string) wp_remote_retrieve_body($r), true);
            foreach ((array) ($j['Answer'] ?? []) as $x) $l[] = trim(str_replace('" "', '', (string) ($x['data'] ?? '')), '"');
        }
        return $l;
    };
    $spf = false; $dkim = false;
    foreach ($txt($dom) as $t) if (stripos($t, 'v=spf1') === 0) $spf = true;
    foreach ($txt('default._domainkey.' . $dom) as $t) if (stripos($t, 'v=DKIM1') !== false) $dkim = true;
    $ok = $spf && $dkim;
    set_transient($cle, $ok ? 'oui' : 'non', $ok ? 6 * HOUR_IN_SECONDS : HOUR_IN_SECONDS);
    return $ok;
}
/* Le nombre de jours d'envoi depuis une date (tous les jours depuis le 30 novembre 2026) */
function aled08e_px_exp_jours_depuis($debut, $now = null) {
    $d = new DateTime('@' . (int) $debut); $d->setTimezone(wp_timezone()); $d->setTime(0, 0, 0);
    $fin = new DateTime('@' . (int) ($now ?? time())); $fin->setTimezone(wp_timezone()); $fin->setTime(0, 0, 0);
    $n = 0;
    $we = (int) get_option('aled08_px_weekend_depuis', 1795993200); // depuis le 30 novembre 2026, le week-end est un jour d'envoi
    while ($d < $fin) { $d->modify('+1 day'); if ((int) $d->format('N') <= 5 || $d->getTimestamp() >= $we) $n++; }
    return $n;
}
/* Les adresses d'envoi en plus de la principale : l'adresse du site, puis les domaines de prospection.
 * [adresse => ['type' => site|extra, 'actif' => bool, 'raison' => '', 'debut' => timestamp]] */
function aled08e_px_exp_secondaires() {
    $out = [];
    // l'adresse du site : arrêtée au premier mauvais test, ou à la retraite quand les domaines .com ont pris le relais
    $arret = get_option('aled08_px_exp2_arret'); $retraite = get_option('aled08_px_exp2_retraite');
    $deb = (int) get_option('aled08_px_exp2_debut', 0);
    if (!$deb) { $deb = time(); update_option('aled08_px_exp2_debut', $deb, false); }
    $out[ALED08E_PX_EXP_SITE] = ['type' => 'site', 'actif' => !$arret && !$retraite && (bool) get_option('aled08_px_exp2_on', 1), 'debut' => $deb,
        'raison' => $arret ? 'arrêtée après un test du soir mauvais' : ($retraite ? 'retirée de la prospection : les domaines .com ont pris le relais' : '')];
    $debuts = get_option('aled08_px_exp_debuts', []); if (!is_array($debuts)) $debuts = [];
    $pauses = get_option('aled08_px_exp_pause', []); if (!is_array($pauses)) $pauses = [];
    $chg = false;
    foreach (aled08e_px_exp_extras_adresses() as $a) {
        $pret = aled08e_px_exp_dns_ok($a);
        if ($pret && empty($debuts[$a])) { $debuts[$a] = time(); $chg = true; if (function_exists('aled08e_memoire_ajouter')) aled08e_memoire_ajouter('journal', 'Nouvelle adresse d’envoi : ' . $a, 'Le domaine est prêt (SPF et DKIM trouvés) : ' . $a . ' entre dans la prospection, ' . (int) get_option('aled08_px_exp_extras_depart', 20) . ' mails par jour au départ.', 0, 'claude'); }
        $pal = get_option('aled08_px_exp_palier', []);
        $out[$a] = ['type' => 'extra', 'adresse' => $a, 'actif' => $pret && empty($pauses[$a]), 'debut' => (int) ($debuts[$a] ?? 0), 'palier' => is_array($pal) && !empty($pal[$a]) ? $pal[$a] : null,
            'raison' => !$pret ? 'pas encore prête : le domaine n’est pas encore ajouté à l’hébergement (SPF ou DKIM introuvable)' : (!empty($pauses[$a]) ? 'en pause : deux tests du soir mauvais de suite' : '')];
    }
    if ($chg) update_option('aled08_px_exp_debuts', $debuts, false);
    return $out;
}
/* Ce qu'une adresse en plus peut envoyer aujourd'hui (premiers mails) : l'adresse du site 10, + 5 par jour, 50 au plus ; les .com 20, + 10 par jour, 150 au plus */
function aled08e_px_exp_quota($info, $now = null, $brut = false) {
    if (empty($info['actif']) || empty($info['debut'])) return 0;
    if (($info['type'] ?? '') === 'extra') {
        // les domaines .com (Alex, 29 novembre 2026 : « on commence à 20 », puis « elles montent de 10 par jour jusqu'à 150 ») :
        // 20 le premier jour, + 10 par jour d'envoi, 150 au plus. Protection : si le dernier test du soir de l'adresse est mauvais,
        // elle reste à 50 par jour jusqu'à un test bon (et en pause après deux mauvais de suite, test-boite.php)
        $q = min((int) get_option('aled08_px_exp_extras_max', 150), (int) get_option('aled08_px_exp_extras_depart', 20) + (int) get_option('aled08_px_exp_extras_hausse', 10) * aled08e_px_exp_jours_depuis($info['debut'], $now));
        if (!empty($info['adresse']) && function_exists('aled08e_tb_etat')) {
            $h = array_values((array) (aled08e_tb_etat($info['adresse'])['historique'] ?? []));
            if ($h && aled08e_tb_mauvais((string) ($h[count($h) - 1]['resultat'] ?? ''))) $q = min($q, 50);
        }
    } else {
        // l'adresse du site : 10, + 5 par jour d'envoi, 50 au plus (elle sert aussi aux clients)
        $q = min((int) get_option('aled08_px_exp2_max', 50), (int) get_option('aled08_px_exp2_depart', 10) + 5 * aled08e_px_exp_jours_depuis($info['debut'], $now));
    }
    return !$brut && function_exists('aled08e_tb_facteur') ? (int) floor($q * aled08e_tb_facteur()) : $q;
}
function aled08e_px_exp2_actif() { $s = aled08e_px_exp_secondaires(); return !empty($s[ALED08E_PX_EXP_SITE]['actif']); }
/* Toutes les adresses en plus, ensemble, aujourd'hui. Et la retraite de l'adresse du site : dès que les domaines de
 * prospection peuvent envoyer 50 mails par jour à eux seuls, l'adresse du site ne sert plus qu'aux clients (sans risque). */
function aled08e_px_exp2_quota_jour($now = null) {
    $t = 0; $extras = 0;
    foreach (aled08e_px_exp_secondaires() as $a => $i) { $t += aled08e_px_exp_quota($i, $now); if ($i['type'] === 'extra') $extras += aled08e_px_exp_quota($i, $now, true); }
    if ($extras >= 50 && !get_option('aled08_px_exp2_retraite')) {
        update_option('aled08_px_exp2_retraite', time(), false);
        if (function_exists('aled08e_memoire_ajouter')) aled08e_memoire_ajouter('journal', 'L’adresse du site sort de la prospection', 'Les domaines .com envoient maintenant 50 mails par jour à eux seuls : contact@les-minis-monstres.fr ne sert plus qu’aux mails des clients, comme prévu avec Alex le 29 novembre 2026.', 0, 'claude');
    }
    return $t;
}
/* Les premiers mails partis de chaque adresse, aujourd'hui */
function aled08e_px_exp_compte() {
    $c = get_option('aled08_px_envois_exp', []);
    $j = wp_date('Y-m-d');
    return is_array($c) && isset($c[$j]) && is_array($c[$j]) ? $c[$j] : [];
}
function aled08e_px_exp_noter($adresse) {
    $c = get_option('aled08_px_envois_exp', []);
    if (!is_array($c)) $c = [];
    $j = wp_date('Y-m-d');
    $c = array_slice($c, -6, null, true);
    $c[$j][$adresse] = (int) ($c[$j][$adresse] ?? 0) + 1;
    update_option('aled08_px_envois_exp', $c, false);
}
/* L'adresse d'un premier mail : celle qui est la moins avancée dans sa journée, parmi celles qui ont encore de la place */
function aled08e_px_exp_choisir() {
    $c = aled08e_px_exp_compte();
    $quotas = [];
    foreach (aled08e_px_exp_secondaires() as $a => $i) { $q = aled08e_px_exp_quota($i); if ($q > 0) $quotas[$a] = $q; }
    $quotas[ALED08E_PX_EXP_PRINCIPAL] = max(1, (int) aled08e_px_quota_jour() - array_sum($quotas));
    $choix = ALED08E_PX_EXP_PRINCIPAL; $mieux = INF;
    foreach ($quotas as $a => $q) {
        $n = (int) ($c[$a] ?? 0);
        if ($n >= $q && $a !== ALED08E_PX_EXP_PRINCIPAL) continue;
        if ($n / $q < $mieux) { $mieux = $n / $q; $choix = $a; }
    }
    return $choix;
}
/* L'adresse d'un prospect déjà écrit (relance, réponse du Répondeur) : celle de son premier mail */
function aled08e_px_exp_de($id) {
    $e = $id ? sanitize_email((string) aled08e_px_meta($id, 'expediteur')) : '';
    return is_email($e) ? $e : ALED08E_PX_EXP_PRINCIPAL;
}
function aled08e_px_exp_liste() {
    $l = [ALED08E_PX_EXP_PRINCIPAL => 'principale'];
    foreach (aled08e_px_exp_secondaires() as $a => $i) if ($i['actif']) $l[$a] = $i['type'] === 'site' ? 'adresse du site' : 'domaine de prospection';
    return $l;
}
/* La part des adresses en plus s'ajoute au plafond de chaque envoi (prospection-plus.php) */
function aled08e_px_exp2_par_creneau($now = null) {
    $nb = max(1, count(aled08e_px_creneaux()));
    return (int) ceil(aled08e_px_exp2_quota_jour($now) / $nb);
}
/* Pour le bilan du soir : où en est chaque adresse d'envoi */
function aled08e_px_exp_bilan_lignes() {
    $c = aled08e_px_exp_compte();
    $l = ['Adresses d’envoi : ' . ALED08E_PX_EXP_PRINCIPAL . ' (principale, ' . (int) ($c[ALED08E_PX_EXP_PRINCIPAL] ?? 0) . ' aujourd’hui)'];
    foreach (aled08e_px_exp_secondaires() as $a => $i) $l[] = '  ' . $a . ' : ' . ($i['actif'] ? (int) ($c[$a] ?? 0) . ' aujourd’hui sur ' . aled08e_px_exp_quota($i) . ' permis' : $i['raison']) . '.';
    return $l;
}

/* ---------- 3. le site actuel est-il en mauvais état ? (vérifié ici : jamais deviné) ---------- */
function aled08e_px_site_verifier($url) {
    $url = esc_url_raw((string) $url);
    if ($url === '') return ['casse' => false, 'constats' => []];
    $cle = 'aled08_px_sv_' . md5($url);
    $c = get_transient($cle);
    if (is_array($c)) return $c;
    $constats = [];
    $hote = strtolower((string) wp_parse_url($url, PHP_URL_HOST));
    // les pages Facebook, Google, PagesJaunes… ne sont pas des sites : rien à constater
    if (preg_match('/(^|\.)(facebook\.com|instagram\.com|google\.[a-z.]+|pagesjaunes\.fr|linktr\.ee|etsy\.com)$/', $hote)) return ['casse' => false, 'constats' => [], 'pas_un_site' => true];
    $r = wp_remote_get($url, ['timeout' => 15, 'redirection' => 4, 'user-agent' => 'Mozilla/5.0 (compatible; LesMinisMonstres/1.0)', 'limit_response_size' => 2000000, 'sslverify' => true]);
    if (is_wp_error($r)) {
        $msg = strtolower($r->get_error_message());
        if (strpos($msg, 'ssl') !== false || strpos($msg, 'certificate') !== false) $constats[] = 'son site affiche une alerte de sécurité (certificat invalide)';
        elseif (strpos($msg, 'resolve') !== false || strpos($msg, 'could not resolve') !== false) $constats[] = 'son adresse de site ne répond plus (le nom de domaine ne mène nulle part)';
        else $constats[] = 'son site ne s’ouvre pas';
    } else {
        $code = (int) wp_remote_retrieve_response_code($r);
        $html = (string) wp_remote_retrieve_body($r);
        if ($code >= 500) $constats[] = 'son site affiche une erreur';
        elseif ($code >= 400) $constats[] = 'son site affiche une page introuvable';
        else {
            $low = strtolower($html);
            if (preg_match('/(ce domaine est (à|a) vendre|domain (is )?for sale|this domain may be for sale|parked domain|domaine parqu)/i', $html)) $constats[] = 'son adresse de site mène à une page « domaine à vendre »';
            if (stripos($url, 'http://') === 0 && !preg_match('#https://#i', (string) wp_remote_retrieve_header($r, 'location'))) {
                $s = wp_remote_head(preg_replace('#^http://#i', 'https://', $url), ['timeout' => 10, 'redirection' => 2]);
                if (is_wp_error($s)) $constats[] = 'son site n’est pas sécurisé (pas de « https », le navigateur affiche « non sécurisé »)';
            }
            if (strlen($html) > 500 && strpos($low, 'name="viewport"') === false && strpos($low, "name='viewport'") === false && strpos($low, 'name=viewport') === false) $constats[] = 'son site n’est pas fait pour le téléphone (il s’affiche en tout petit)';
            if (preg_match_all('/(?:©|&copy;|copyright)\s*(?:[^<]{0,40}?)((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/iu', $html, $m, PREG_SET_ORDER)) {
                $an = 0;
                foreach ($m as $x) $an = max($an, (int) ($x[2] ?? 0) ?: (int) $x[1]);
                if ($an && $an <= (int) wp_date('Y') - 4) $constats[] = 'son site semble abandonné (le bas de page indique ' . $an . ')';
            }
        }
    }
    $out = ['casse' => (bool) $constats, 'constats' => array_values(array_unique($constats)), 'le' => wp_date('Y-m-d')];
    set_transient($cle, $out, 3 * DAY_IN_SECONDS);
    return $out;
}

/* ---------- 4. les domaines de prospection mènent au site (Alex, 29 novembre 2026 : « fais une redirection vers le site
 * principal aussi ») : quelqu'un qui tape lesminismonstres.com (ou clique sur le domaine de l'adresse qui lui a écrit) arrive
 * sur les-minis-monstres.fr. Posée par l'accès cPanel du site (Redirections, permanente, avec ou sans www, toutes les pages),
 * une seule fois par domaine ; refaite si l'hébergement la perd. ---------- */
function aled08e_px_dom_rediriger($forcer = false, $www = 0) {
    if (!function_exists('aled08e_hb_cpanel_uapi') || !function_exists('aled08e_cpanel_ok') || !aled08e_cpanel_ok()) return ['ok' => false, 'raison' => 'accès cPanel non configuré'];
    $faits = get_option('aled08_px_dom_rediriges', []); if (!is_array($faits)) $faits = [];
    $cible = 'https://www.les-minis-monstres.fr/';
    $out = [];
    foreach (aled08e_px_exp_extras_adresses() as $a) {
        $dom = strtolower((string) substr(strrchr($a, '@'), 1));
        if ($dom === '' || (!$forcer && !empty($faits[$dom]))) { $out[$dom] = 'déjà fait'; continue; }
        if (!aled08e_px_exp_dns_ok($a)) { $out[$dom] = 'domaine pas encore prêt'; continue; }
        $r = aled08e_hb_cpanel_uapi('Mime', 'add_redirect', ['domain' => $dom, 'src' => '/', 'redirect' => $cible, 'type' => 'permanent', 'redirect_wildcard' => 1, 'redirect_www' => (int) $www]); // 0 : avec et sans www
        if (is_wp_error($r)) { $out[$dom] = 'refusé : ' . $r->get_error_message(); continue; }
        $faits[$dom] = time();
        $out[$dom] = 'redirigé vers ' . $cible;
    }
    update_option('aled08_px_dom_rediriges', $faits, false);
    return ['ok' => true, 'domaines' => $out];
}
add_action('aled08_quotidien', function () { aled08e_px_dom_rediriger(); }, 40);
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/atelier/domaines', ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function (WP_REST_Request $r) {
        $d = (array) $r->get_json_params();
        if (($d['faire'] ?? '') !== 'rediriger') return new WP_Error('aled08_dom', 'faire : rediriger', ['status' => 400]);
        return new WP_REST_Response(aled08e_px_dom_rediriger(!empty($d['forcer']), isset($d['www']) ? max(0, min(2, (int) $d['www'])) : 0), 200);
    }]);
});
