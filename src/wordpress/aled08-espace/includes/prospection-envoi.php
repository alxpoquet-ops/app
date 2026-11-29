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
function aled08e_px_exp2_actif() { return !get_option('aled08_px_exp2_arret') && get_option('aled08_px_exp2_on', 1); }
/* Le nombre de jours d'envoi (tous les jours depuis le 30 novembre 2026) depuis le démarrage de la seconde adresse */
function aled08e_px_exp2_jours($now = null) {
    $debut = (int) get_option('aled08_px_exp2_debut', 0);
    if (!$debut) { $debut = time(); update_option('aled08_px_exp2_debut', $debut, false); }
    $d = new DateTime('@' . $debut); $d->setTimezone(wp_timezone()); $d->setTime(0, 0, 0);
    $fin = new DateTime('@' . (int) ($now ?? time())); $fin->setTimezone(wp_timezone()); $fin->setTime(0, 0, 0);
    $n = 0;
    $we = (int) get_option('aled08_px_weekend_depuis', 1795993200); // depuis le 30 novembre 2026, le week-end est un jour d'envoi
    while ($d < $fin) { $d->modify('+1 day'); if ((int) $d->format('N') <= 5 || $d->getTimestamp() >= $we) $n++; }
    return $n;
}
/* Ce que la seconde adresse peut envoyer aujourd'hui (premiers mails) : 10, + 5 par jour d'envoi, 50 au plus */
function aled08e_px_exp2_quota_jour($now = null) {
    if (!aled08e_px_exp2_actif()) return 0;
    $q = min((int) get_option('aled08_px_exp2_max', 50), (int) get_option('aled08_px_exp2_depart', 10) + 5 * aled08e_px_exp2_jours($now));
    return function_exists('aled08e_tb_facteur') ? (int) floor($q * aled08e_tb_facteur()) : $q;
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
/* L'adresse d'un premier mail : la seconde tant qu'elle est moins avancée que la principale dans sa journée */
function aled08e_px_exp_choisir() {
    if (!aled08e_px_exp2_actif()) return ALED08E_PX_EXP_PRINCIPAL;
    $q2 = aled08e_px_exp2_quota_jour();
    if ($q2 <= 0) return ALED08E_PX_EXP_PRINCIPAL;
    $c = aled08e_px_exp_compte();
    $n1 = (int) ($c[ALED08E_PX_EXP_PRINCIPAL] ?? 0); $n2 = (int) ($c[ALED08E_PX_EXP_SITE] ?? 0);
    if ($n2 >= $q2) return ALED08E_PX_EXP_PRINCIPAL;
    $q1 = max(1, (int) aled08e_px_quota_jour() - $q2);
    return $n2 / $q2 < $n1 / $q1 ? ALED08E_PX_EXP_SITE : ALED08E_PX_EXP_PRINCIPAL;
}
/* L'adresse d'un prospect déjà écrit (relance, réponse du Répondeur) : celle de son premier mail */
function aled08e_px_exp_de($id) {
    $e = $id ? sanitize_email((string) aled08e_px_meta($id, 'expediteur')) : '';
    return is_email($e) ? $e : ALED08E_PX_EXP_PRINCIPAL;
}
function aled08e_px_exp_liste() {
    $l = [ALED08E_PX_EXP_PRINCIPAL => 'principale'];
    if (aled08e_px_exp2_actif()) $l[ALED08E_PX_EXP_SITE] = 'adresse du site';
    return $l;
}
/* La part de la seconde adresse s'ajoute au plafond de chaque envoi (prospection-plus.php) */
function aled08e_px_exp2_par_creneau($now = null) {
    $nb = max(1, count(aled08e_px_creneaux()));
    return (int) ceil(aled08e_px_exp2_quota_jour($now) / $nb);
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
