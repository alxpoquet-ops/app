<?php
/**
 * Les Minis Monstres Espace client : le transfert d'un site WordPress (Alex, 30 novembre 2026).
 * Une entreprise qui a déjà un beau site WordPress chez un autre hébergeur le transfère chez nous : 49 € une fois, puis le
 * forfait Mini. Commande de type « transfert ». Tout est automatique, et rien n'est jamais coupé ni effacé chez l'ancien
 * hébergeur : tant que le domaine mène là-bas, l'ancien site continue de marcher.
 *
 * Le parcours, piloté par l'automate de provision.php (aled08e_prov_avancer → aled08e_tr_avancer) :
 *  - payee            : e-mail au client « installez notre connecteur » ; la clé est dans « Ma commande » (jamais par e-mail).
 *                       L'automate vérifie toutes les 5 minutes, avec la vérification de relier.php, que le connecteur répond
 *                       avec cette clé ; il relie alors le site à la fiche du client (aled08e_relier_poser).
 *  - domaine_attribue : une Lune est choisie (aled08e_cp_choisir_pour), le domaine additionnel y est créé ; son dossier est
 *                       joignable tout de suite par le sous-domaine que cPanel crée avec lui. Le connecteur fabrique la copie
 *                       « wordpress », une base est créée (aled08e_pose_base), puis pose/minis-restaure.php est déposé et
 *                       appelé : il télécharge, déplie, importe, écrit un wp-config.php neuf (même préfixe), repose la clé du
 *                       connecteur, vérifie et s'efface. On vérifie ensuite tables, wp-load.php, thème.
 *  - hebergement      : e-mail au client : les enregistrements A (et www) vers l'IP de la Lune, jamais les serveurs DNS
 *                       (ses boîtes e-mail restent là où elles sont). L'automate attend que le domaine mène chez nous. Sans
 *                       bascule au bout d'une semaine, la copie est refaite (le site d'origine a pu changer).
 *  - ssl              : certificat AutoSSL, le site répond en HTTPS, le connecteur répond toujours avec sa clé (sinon elle
 *                       est reposée), puis en_ligne (le forfait Mini démarre comme d'habitude).
 * Garde-fous : WordPress seulement (connecteur), taille maximale du zip (aled08_transfert_max_mo, 2 000 Mo), place sur la Lune,
 * une seule commande à la fois par domaine ; au-delà ou en cas d'échec : arrêt, journal, « intervention nécessaire » (e-mail à
 * Alex) et une alerte dans le bilan du soir. Aucun mot de passe, aucune clé ni aucun jeton dans un journal ou un e-mail.
 *
 * Pour tester sans vrai client : POST /aled08/v1/atelier/transfert-essai (administrateur), voir plus bas.
 */
defined('ABSPATH') || exit;

/* ---------- les réglages ---------- */
function aled08e_tr_max_mo() { return max(10, (int) get_option('aled08_transfert_max_mo', 2000)); }
function aled08e_tr_rafraichir_jours() { return max(1, (int) get_option('aled08_transfert_rafraichir_jours', 7)); }
function aled08e_tr_est($c) { return is_array($c) && ($c['type'] ?? '') === 'transfert'; }
/* Le domaine du transfert, sans « www. » (le domaine additionnel couvre aussi www) */
function aled08e_tr_domaine($c) { return preg_replace('/^www\./', '', strtolower(trim((string) ($c['domaine'] ?? '')))); }
/* Le connecteur à installer : le même paquet que la mise à jour automatique (includes/connecteur-maj.php) */
function aled08e_tr_connecteur_url() { return plugins_url('pkg/alexlia-connecteur.zip', ALED08E_FILE); }
/* Attentes avant le message « plus long que prévu » à Alex : les étapes « à vous » laissent au client le temps de faire */
function aled08e_tr_limites() {
    return ['payee' => 7 * DAY_IN_SECONDS, 'domaine_commande' => 7 * DAY_IN_SECONDS, 'domaine_attribue' => 6 * HOUR_IN_SECONDS, 'hebergement' => 10 * DAY_IN_SECONDS, 'ssl' => DAY_IN_SECONDS];
}
function aled08e_tr_etat($cid) { $t = get_post_meta((int) $cid, '_aled08_transfert', true); return is_array($t) ? $t : []; }
function aled08e_tr_sauver($cid, $T) { update_post_meta((int) $cid, '_aled08_transfert', $T); }
function aled08e_tr_mo($o) { return number_format_i18n(max(0, (float) $o) / 1048576, 1); }
function aled08e_tr_entetes() { return aled08e_mail_headers(aled08e_data()['name'] . ' <' . aled08e_to() . '>'); }
function aled08e_tr_signature() { return "\n\nÀ très vite,\nLa bande des Minis Monstres\n"; }

/* Un arrêt sans nouvel essai possible : intervention (journal + e-mail à Alex), le client voit une phrase rassurante.
 * Le remboursement des 49 € (CGV) est décidé et fait par Alex : rien n'est remboursé automatiquement. */
function aled08e_tr_stop($c, $msg) {
    aled08e_prov_intervention($c, 'Transfert arrêté : ' . $msg . ' Rien n’a été touché chez l’ancien hébergeur. Si le transfert est abandonné, le remboursement des 49 € (CGV) est à faire à la main.');
    return 'intervention';
}

/* Le même site ? (avec ou sans www) */
function aled08e_tr_meme_site($url, $dom) { return function_exists('aled08e_relier_hote') && aled08e_relier_hote($url) === preg_replace('/^www\./', '', strtolower((string) $dom)); }

/* Une autre commande vivante porte déjà ce domaine ? (une seule commande transfert à la fois par domaine) */
function aled08e_tr_doublon($c) {
    $dom = aled08e_tr_domaine($c);
    $ids = get_posts(['post_type' => ALED08E_CPT_CMD, 'post_status' => 'any', 'numberposts' => 10, 'fields' => 'ids', 'suppress_filters' => true, 'post__not_in' => [(int) $c['id']],
        'meta_query' => [['key' => '_aled08_domaine', 'value' => [$dom, 'www.' . $dom], 'compare' => 'IN'], ['key' => '_aled08_statut', 'value' => array_merge(aled08e_cmd_statuts_en_cours(), ['en_ligne']), 'compare' => 'IN']]]);
    return $ids ? (int) $ids[0] : 0;
}

/* La clé du connecteur : celle de la fiche si elle est déjà reliée à ce site, sinon une clé neuve gardée dans la commande
 * (même fabrication que la fiche client : aled08e_lia_secret_nouveau). Jamais affichée ailleurs que dans « Ma commande ». */
function aled08e_tr_cle($c) {
    $uid = (int) $c['user'];
    $sec = aled08e_meta($uid, 'lia_secret');
    if ($sec !== '' && aled08e_tr_meme_site(aled08e_meta($uid, 'lia_url'), aled08e_tr_domaine($c))) return $sec;
    $k = (string) get_post_meta($c['id'], '_aled08_transfert_cle', true);
    if ($k === '') { $k = aled08e_lia_secret_nouveau(); update_post_meta($c['id'], '_aled08_transfert_cle', $k); }
    return $k;
}

/* =========================================================================
 *  L'automate : une étape par passage (appelé par aled08e_prov_avancer pour les commandes « transfert »)
 * ========================================================================= */
function aled08e_tr_avancer($c) {
    if (function_exists('set_time_limit')) @set_time_limit(900);
    switch ($c['statut']) {
        case 'payee':
        case 'domaine_commande': return aled08e_tr_etape_connecteur($c);
        case 'domaine_attribue': return aled08e_tr_etape_copie($c);
        case 'hebergement': return aled08e_tr_etape_dns($c);
        case 'ssl': return aled08e_tr_etape_ssl($c);
    }
    return 'rien';
}

/* Un seul passage à la fois par commande (la copie peut durer plus que le verrou de 4 minutes de l'automate) */
function aled08e_tr_verrou($cid, $prendre = true) {
    $k = 'aled08_tr_verrou_' . preg_replace('/[^a-z0-9_]/', '', strtolower((string) $cid));
    if (!$prendre) { delete_transient($k); return true; }
    if (get_transient($k)) return false;
    set_transient($k, 1, 20 * MINUTE_IN_SECONDS);
    return true;
}

/* ---------- 1. payee : le connecteur sur le WordPress actuel ---------- */
function aled08e_tr_etape_connecteur($c) {
    $cid = $c['id'];
    $dom = aled08e_tr_domaine($c);
    $uid = (int) $c['user'];
    if ($dom === '' || !preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/', $dom)) return aled08e_tr_stop($c, 'la commande n’a pas de nom de domaine valable.');
    if (!$uid) return aled08e_tr_stop($c, 'la commande n’a pas de compte client.');
    if (aled08e_hebergeur() !== 'cpanel') return aled08e_tr_stop($c, 'l’hébergeur réglé n’est pas o2switch (cPanel) : le transfert automatique ne se fait que là.');
    if ($autre = aled08e_tr_doublon($c)) return aled08e_tr_stop($c, 'une autre commande en cours ou en ligne porte déjà le domaine ' . $dom . ' (' . aled08e_cmd_admin_url($autre) . ').');
    $lu = aled08e_meta($uid, 'lia_url');
    if ($lu !== '' && !aled08e_tr_meme_site($lu, $dom)) return aled08e_tr_stop($c, 'le compte du client est déjà relié à un autre site (' . aled08e_relier_hote($lu) . ').');
    $cle = aled08e_tr_cle($c);

    // premier passage (souvent pendant la confirmation du paiement) : l'e-mail seulement, sans appel réseau lent
    if (!get_post_meta($cid, '_aled08_tr_mail_connecteur', true)) {
        update_post_meta($cid, '_aled08_tr_mail_connecteur', time());
        aled08e_cmd_set_domaine($cid, 'client');
        aled08e_tr_mail_connecteur($c);
        aled08e_cmd_journal($cid, 'Transfert : e-mail « installez notre connecteur » envoyé au client (la clé est dans « Ma commande », pas dans l’e-mail).');
        return 'attente';
    }
    // une fois : le site ressemble-t-il à un WordPress ? (sans bloquer : un pare-feu peut cacher les signes)
    if (!get_post_meta($cid, '_aled08_tr_wp_vu', true)) {
        update_post_meta($cid, '_aled08_tr_wp_vu', time());
        if (!aled08e_tr_semble_wordpress($dom)) {
            aled08e_cmd_journal($cid, 'Transfert : le site ne montre aucun signe de WordPress (ni wp-content, ni wp-json) : Alex prévenu.');
            aled08e_prov_mail_owner($c, 'Transfert : le site ne ressemble pas à un WordPress (' . $dom . ')', 'Commande ' . $c['ref'] . ' (' . aled08e_cmd_nom($c) . ') : le site https://' . $dom . "/ ne montre aucun signe de WordPress (ni wp-content, ni wp-json).\n\nLe client a reçu la marche à suivre pour installer le connecteur (il ne s’installe que sur un WordPress). Si ce n’est pas un WordPress, le transfert automatique est impossible : contactez-le, et remboursez les 49 € si besoin (CGV).\n\nFiche : " . aled08e_cmd_admin_url($cid));
        }
    }

    // le connecteur répond-il avec cette clé ? (la vérification de relier.php)
    $url = '';
    $cands = array_unique(array_filter([$lu !== '' ? untrailingslashit($lu) : '', 'https://' . $dom, 'https://www.' . $dom]));
    foreach ($cands as $u) if (aled08e_relier_verifier($u, $cle)) { $url = $u; break; }
    if ($url === '') {
        // relances au client : au bout de 2 jours, puis de 5 jours
        $mail = (int) get_post_meta($cid, '_aled08_tr_mail_connecteur', true);
        $n = (int) get_post_meta($cid, '_aled08_tr_relances_connecteur', true);
        $jours = [2, 5];
        if (isset($jours[$n]) && $mail && time() - $mail > $jours[$n] * DAY_IN_SECONDS) {
            update_post_meta($cid, '_aled08_tr_relances_connecteur', $n + 1);
            aled08e_tr_mail_relance_connecteur($c);
            aled08e_cmd_journal($cid, 'Transfert : connecteur toujours pas relié, relance ' . ($n + 1) . ' envoyée au client.');
        }
        return 'attente';
    }
    if (aled08e_meta($uid, 'lia_url') !== untrailingslashit($url) || aled08e_meta($uid, 'lia_secret') !== $cle) aled08e_relier_poser($uid, $url, $cle);
    $i = aled08e_lia_appel($uid, 'infos');
    if (is_wp_error($i)) return new WP_Error('aled08_prov', 'Transfert : le connecteur répond à la vérification mais pas à « infos » : ' . $i->get_error_message());
    if (empty($i['wordpress'])) return aled08e_tr_stop($c, 'le site relié ne dit pas sa version de WordPress : ce n’est pas un WordPress utilisable.');
    if (version_compare((string) ($i['connecteur'] ?? '0'), '2.15.0', '<')) return aled08e_tr_stop($c, 'le connecteur installé sur le site est en version ' . ($i['connecteur'] ?? '?') . ' : il faut la 2.15.0 ou plus pour la copie (demandez au client d’installer celui du lien).');
    // l'adresse exacte du site (avec ou sans www), telle que WordPress la donne
    if (!empty($i['url']) && aled08e_tr_meme_site((string) $i['url'], $dom) && wp_parse_url((string) $i['url'], PHP_URL_SCHEME) === 'https') update_user_meta($uid, 'aled08_lia_url', untrailingslashit((string) $i['url']));
    delete_post_meta($cid, '_aled08_transfert_cle'); // la clé est maintenant dans la fiche du client, comme pour tout site relié
    aled08e_cmd_journal($cid, 'Transfert : connecteur relié (WordPress ' . sanitize_text_field((string) $i['wordpress']) . ', connecteur ' . sanitize_text_field((string) $i['connecteur']) . ', ' . esc_url_raw(aled08e_meta($uid, 'lia_url')) . ').');
    return aled08e_prov_set($cid, 'domaine_attribue', 'connecteur relié, copie du site') ? 'ok' : 'erreur';
}
/* Un signe de WordPress sur la page d'accueil ou wp-json (sans bloquer : un pare-feu peut cacher les deux) */
function aled08e_tr_semble_wordpress($dom) {
    foreach (['https://' . $dom . '/wp-json/', 'https://www.' . $dom . '/wp-json/'] as $u) {
        $r = wp_remote_get($u, ['timeout' => 10, 'redirection' => 3]);
        $d = is_wp_error($r) ? null : json_decode((string) wp_remote_retrieve_body($r), true);
        if (is_array($d) && isset($d['namespaces'])) return true;
    }
    $r = wp_remote_get('https://' . $dom . '/', ['timeout' => 10, 'redirection' => 3]);
    return !is_wp_error($r) && preg_match('#wp-(content|includes)/#', (string) wp_remote_retrieve_body($r));
}

/* ---------- 2. domaine_attribue : la Lune, le domaine additionnel, la copie et la restauration ---------- */
function aled08e_tr_etape_copie($c) {
    $cid = $c['id'];
    $dom = aled08e_tr_domaine($c);
    if (aled08e_hebergeur() !== 'cpanel') return aled08e_tr_stop($c, 'l’hébergeur réglé n’est pas o2switch (cPanel).');
    if (!aled08e_tr_verrou($cid)) return 'attente';
    $T = aled08e_tr_etat($cid);
    if (empty($T['compte'])) {
        $compte = aled08e_cp_choisir_pour($cid);
        if (is_wp_error($compte)) {
            aled08e_tr_verrou($cid, false);
            if ($compte->get_error_code() === 'aled08_cp_plein') { aled08e_cp_plein_prevenir($c, $compte->get_error_message()); return 'attente'; }
            return $compte;
        }
        $g = aled08e_cp_entrer($compte);
        $r = aled08e_hb_cpanel_attacher($dom);
        if (is_wp_error($r)) { aled08e_tr_verrou($cid, false); return $r; }
        aled08e_cp_retenir($cid, $compte);
        update_post_meta($cid, '_aled08_cpanel_branche', time());
        delete_transient('aled08_cp_etat_' . $compte);
        $acces = aled08e_tr_acces($dom, $compte);
        $ip = $acces['ip'] !== '' ? $acces['ip'] : aled08e_hb_cpanel_ip();
        if ($ip === '') { aled08e_tr_verrou($cid, false); return new WP_Error('aled08_prov', 'Transfert : l’adresse IP du compte ' . aled08e_cp_libelle($compte) . ' est introuvable.'); }
        aled08e_hb_cpanel_autossl();
        $T = ['compte' => $compte, 'domaine' => $dom, 'acces' => $acces['hote'], 'ip' => $ip, 'dossier' => aled08e_pose_dossier($dom), 'uid' => (int) $c['user'], 'etape' => 'copie', 'essai' => 0, 'journal' => []];
        aled08e_tr_sauver($cid, $T);
        aled08e_cmd_journal($cid, 'Transfert, cPanel (' . aled08e_cp_libelle($compte) . ') : ' . $r . '. Dossier ' . $T['dossier'] . ', joignable avant tout changement de DNS par ' . $T['acces'] . ' (' . $acces['note'] . '), IP ' . $ip . '.');
    }
    $res = aled08e_tr_moteur($T, aled08e_tr_ctx_commande($c));
    aled08e_tr_sauver($cid, $T);
    aled08e_tr_verrou($cid, false);
    if (is_wp_error($res)) return $res->get_error_code() === 'aled08_tr_stop' ? aled08e_tr_stop($c, $res->get_error_message()) : $res;
    if ($res !== 'fini') return 'attente';
    if (!get_post_meta($cid, '_aled08_tr_mail_dns', true)) {
        update_post_meta($cid, '_aled08_tr_mail_dns', time());
        aled08e_tr_mail_dns($c, $T);
        aled08e_cmd_journal($cid, 'Transfert : e-mail des réglages DNS envoyé au client (enregistrements A vers ' . $T['ip'] . ', serveurs DNS et MX inchangés).');
    }
    return aled08e_prov_set($cid, 'hebergement', 'site copié chez nous, en attente des DNS') ? 'ok' : 'erreur';
}
/* Le contexte du moteur pour une commande : son journal, sa base (aled08e_pose_base), la clé du connecteur à reposer */
function aled08e_tr_ctx_commande($c) {
    $cid = (int) $c['id'];
    return [
        'noter' => function ($m) use ($cid) { aled08e_cmd_journal($cid, 'Transfert : ' . $m); },
        'base' => function () use ($cid) { return aled08e_pose_base($cid); },
        'cle' => aled08e_meta((int) $c['user'], 'lia_secret'),
        'budget' => 100,
    ];
}

/* Le nom par lequel on joint le dossier avant le changement des DNS : le sous-domaine que cPanel crée avec un domaine additionnel
 * (sous-domaine.<domaine principal du compte>), vérifié avec DomainInfo. La demande part directement vers l'IP du compte
 * (sans dépendre des DNS de ce sous-domaine). Rend ['hote', 'ip', 'note'] ; à appeler dans le compte (aled08e_cp_entrer). */
function aled08e_tr_acces($dom, $compte) {
    $cpt = aled08e_cp_compte($compte);
    $main = strtolower((string) ($cpt['main_domain'] ?? ''));
    $d = aled08e_hb_cpanel_uapi('DomainInfo', 'single_domain_data', ['domain' => $dom]);
    $ip = is_array($d) && filter_var((string) ($d['ip'] ?? ''), FILTER_VALIDATE_IP) ? (string) $d['ip'] : '';
    if ($main !== '' && is_array($d)) {
        foreach (preg_split('/\s+/', strtolower((string) ($d['serveralias'] ?? ''))) as $a) {
            if ($a !== '' && strpos($a, 'www.') !== 0 && substr($a, -strlen('.' . $main)) === '.' . $main) return ['hote' => $a, 'ip' => $ip, 'note' => 'sous-domaine lu par DomainInfo'];
        }
    }
    if ($main !== '') {
        $sub = preg_replace('/[^a-z0-9-]/', '', strtolower(strtok($dom, '.'))) . '.' . $main; // celui que crée aled08e_hb_cpanel_attacher
        $s = aled08e_hb_cpanel_uapi('DomainInfo', 'single_domain_data', ['domain' => $sub]);
        if (is_array($s) && !empty($s['documentroot']) && (!is_array($d) || empty($d['documentroot']) || rtrim($s['documentroot'], '/') === rtrim($d['documentroot'], '/'))) return ['hote' => $sub, 'ip' => $ip, 'note' => 'sous-domaine vérifié par DomainInfo'];
    }
    return ['hote' => $dom, 'ip' => $ip, 'note' => 'sous-domaine introuvable : le domaine lui-même, envoyé directement à l’IP du compte'];
}

/* ---------- 3. hebergement : le client change ses enregistrements A ---------- */
function aled08e_tr_etape_dns($c) {
    $cid = $c['id'];
    $dom = aled08e_tr_domaine($c);
    $T = aled08e_tr_etat($cid);
    if (empty($T['compte'])) return new WP_Error('aled08_prov', 'Transfert : l’état du transfert est introuvable (compte cPanel).');
    $g = aled08e_cp_entrer($T['compte']);
    $ip = (string) ($T['ip'] ?? '') ?: aled08e_hb_cpanel_ip();
    $dns = aled08e_tr_dns($dom, $ip);
    if ($dns['ok'] && ($T['etape'] ?? '') === 'fini') {
        aled08e_hb_cpanel_autossl();
        $T['autossl_le'] = time();
        aled08e_tr_sauver($cid, $T);
        aled08e_cmd_journal($cid, 'Transfert : ' . $dns['texte'] . ' Certificat HTTPS demandé (AutoSSL).');
        return aled08e_prov_set($cid, 'ssl', 'le domaine mène chez nous') ? 'ok' : 'erreur';
    }
    // une copie fraîche en cours (le site d'origine a pu changer depuis la première copie)
    if (($T['etape'] ?? '') !== 'fini') {
        if (!aled08e_tr_verrou($cid)) return 'attente';
        $res = aled08e_tr_moteur($T, aled08e_tr_ctx_commande($c));
        aled08e_tr_sauver($cid, $T);
        aled08e_tr_verrou($cid, false);
        if (is_wp_error($res)) return $res->get_error_code() === 'aled08_tr_stop' ? aled08e_tr_stop($c, $res->get_error_message()) : $res;
        if ($res === 'fini') aled08e_cmd_journal($cid, 'Transfert : copie rafraîchie et vérifiée.');
        return 'attente';
    }
    // pas encore de bascule : au bout de N jours, on refait la copie, tant qu'aucun visiteur n'arrive chez nous
    if (!$dns['partiel'] && (int) ($T['fini_le'] ?? 0) < time() - aled08e_tr_rafraichir_jours() * DAY_IN_SECONDS && (int) ($T['rafraichi'] ?? 0) < 4) {
        $T['etape'] = 'copie';
        $T['rafraichi'] = (int) ($T['rafraichi'] ?? 0) + 1;
        unset($T['zip_ok'], $T['resultat'], $T['jeton']);
        aled08e_tr_sauver($cid, $T);
        aled08e_cmd_journal($cid, 'Transfert : les DNS n’ont pas changé depuis ' . aled08e_tr_rafraichir_jours() . ' jours, la copie est refaite pour garder le site à jour (fois ' . $T['rafraichi'] . ').');
        return 'attente';
    }
    // relances au client : au bout de 3 jours, puis de 7 jours
    $mail = (int) get_post_meta($cid, '_aled08_tr_mail_dns', true);
    $n = (int) get_post_meta($cid, '_aled08_tr_relances_dns', true);
    $jours = [3, 7];
    if (isset($jours[$n]) && $mail && time() - $mail > $jours[$n] * DAY_IN_SECONDS) {
        update_post_meta($cid, '_aled08_tr_relances_dns', $n + 1);
        aled08e_tr_mail_dns($c, $T, true);
        aled08e_cmd_journal($cid, 'Transfert : DNS pas encore changés (' . $dns['texte'] . '), relance ' . ($n + 1) . ' envoyée au client.');
    }
    return 'attente';
}
/* Le domaine (et www, s'il existe) mène-t-il à l'IP de la Lune ? Résolution DNS réelle, comme aled08e_prov_dns_vers. */
function aled08e_tr_dns($dom, $ip) {
    $out = ['ok' => false, 'partiel' => false, 'texte' => ''];
    if ($ip === '') { $out['texte'] = 'IP du compte inconnue.'; return $out; }
    $nu = aled08e_prov_dns_vers($dom, $ip);
    $www = @dns_get_record('www.' . $dom, DNS_A | DNS_CNAME);
    $wwwExiste = is_array($www) && $www;
    $wwwOk = !$wwwExiste || aled08e_prov_dns_vers('www.' . $dom, $ip);
    $out['ok'] = $nu && $wwwOk;
    $out['partiel'] = $nu || ($wwwExiste && $wwwOk);
    $out['texte'] = $dom . ($nu ? ' mène' : ' ne mène pas encore') . ' à ' . $ip . ($wwwExiste ? ', www.' . $dom . ($wwwOk ? ' aussi.' : ' pas encore.') : ' (pas de www).');
    return $out;
}

/* ---------- 4. ssl : HTTPS, le connecteur toujours relié, puis en ligne ---------- */
function aled08e_tr_etape_ssl($c) {
    $cid = $c['id'];
    $dom = aled08e_tr_domaine($c);
    $T = aled08e_tr_etat($cid);
    $g = aled08e_cp_entrer((string) ($T['compte'] ?? aled08e_cp_de_commande($cid)));
    $ip = (string) ($T['ip'] ?? '') ?: aled08e_hb_cpanel_ip();
    if (!aled08e_tr_dns($dom, $ip)['ok']) return 'attente'; // le client a remis l'ancien réglage : on attend
    if (!aled08e_prov_https_ok($dom)) {
        if ((int) ($T['autossl_le'] ?? 0) < time() - 3 * HOUR_IN_SECONDS) { aled08e_hb_cpanel_autossl(); $T['autossl_le'] = time(); aled08e_tr_sauver($cid, $T); }
        return 'attente';
    }
    $lien = aled08e_tr_lien_assurer($c, $T);
    if (is_wp_error($lien)) return $lien;
    update_post_meta($cid, '_aled08_realisation', 'non'); // pas une création des Minis Monstres : pas dans « Nos réalisations »
    aled08e_tr_mail_en_ligne($c);
    return aled08e_prov_set($cid, 'en_ligne', 'site transféré chez nous, HTTPS et connecteur vérifiés') ? 'ok' : 'erreur';
}

/* Le connecteur, copié avec le site, est-il toujours relié ? La copie WordPress du connecteur ne contient jamais sa clé
 * (alexlia-connecteur/copie.php) : minis-restaure.php la repose dans la nouvelle base. On le vérifie ici avec la vérification
 * de relier.php, sur le site qui tourne maintenant chez nous ; sinon la clé est reposée (et le connecteur réinstallé s'il manque,
 * comme aled08e_pose_connecteur), puis on vérifie de nouveau. */
function aled08e_tr_lien_assurer($c, $T) {
    $cid = $c['id'];
    $uid = (int) $c['user'];
    $url = aled08e_meta($uid, 'lia_url') ?: 'https://' . aled08e_tr_domaine($c);
    $cle = aled08e_meta($uid, 'lia_secret');
    if ($cle === '') return new WP_Error('aled08_prov', 'Transfert : la fiche du client n’a plus de clé de connecteur.');
    if (aled08e_relier_verifier($url, $cle)) { aled08e_cmd_journal($cid, 'Transfert : le connecteur du site, chez nous, répond avec sa clé : toujours relié à l’espace client.'); return true; }
    $r = aled08e_tr_cle_reposer($c, $T, $cle);
    if (!is_wp_error($r) && empty($r['connecteur'])) {
        $v = aled08e_pose_connecteur($cid); // le connecteur manque : on le remet
        if (is_wp_error($v)) return new WP_Error('aled08_prov', 'Transfert : connecteur absent du site et impossible à remettre : ' . $v->get_error_message());
        $r = aled08e_tr_cle_reposer($c, $T, $cle);
    }
    if (is_wp_error($r)) return $r;
    if (!aled08e_relier_verifier($url, $cle)) return new WP_Error('aled08_prov', 'Transfert : le connecteur ne répond toujours pas avec sa clé après l’avoir reposée.');
    aled08e_cmd_journal($cid, 'Transfert : clé du connecteur reposée sur le site, relié de nouveau à l’espace client.');
    return true;
}
/* Un tout petit fichier déposé par cPanel repose la clé (reçue par POST, jamais écrite dans le fichier) et active le connecteur */
function aled08e_tr_cle_reposer($c, $T, $cle) {
    $dom = aled08e_tr_domaine($c);
    $jeton = wp_generate_password(40, false, false);
    $code = "<?php\nerror_reporting(0);\nheader('Content-Type: application/json; charset=utf-8');\nheader('Cache-Control: no-store');\n"
        . "if (!hash_equals('" . hash('sha256', $jeton) . "', hash('sha256', (string) (\$_POST['t'] ?? '')))) { http_response_code(403); echo '{\"ok\":false}'; exit; }\n"
        . "\$k = preg_replace('/[^A-Za-z0-9]/', '', (string) (\$_POST['k'] ?? ''));\n"
        . "require __DIR__ . '/wp-load.php';\nrequire_once ABSPATH . 'wp-admin/includes/plugin.php';\n"
        . "\$f = 'alexlia-connecteur/alexlia-connecteur.php'; \$la = is_file(WP_PLUGIN_DIR . '/' . \$f);\n"
        . "if (\$la && strlen(\$k) >= 32) { update_option('alexlia_secret', \$k, false); if (!is_plugin_active(\$f)) activate_plugin(\$f); }\n"
        . "@unlink(__FILE__);\necho json_encode(['ok' => true, 'connecteur' => \$la]);\n";
    $r = aled08e_pose_uapi_post('Fileman', 'save_file_content', ['dir' => (string) ($T['dossier'] ?? aled08e_pose_dossier($dom)), 'file' => 'minis-cle.php', 'content' => $code, 'from_charset' => 'UTF-8', 'to_charset' => 'UTF-8', 'fallback' => 0]);
    if (is_wp_error($r)) return new WP_Error('aled08_prov', 'Transfert : fichier pour reposer la clé non déposé : ' . $r->get_error_message());
    $d = aled08e_tr_http('https://' . $dom . '/minis-cle.php', ['t' => $jeton, 'k' => $cle], (string) ($T['ip'] ?? ''), 60);
    if (is_wp_error($d)) return new WP_Error('aled08_prov', 'Transfert : la clé n’a pas pu être reposée : ' . $d->get_error_message());
    return $d;
}

/* =========================================================================
 *  Le moteur commun (commande et essai) : copie → base → dépôt → restauration → vérification.
 *  $T est l'état (modifié sur place), $ctx : noter (journal), base (rend la base ou WP_Error), cle (clé du connecteur à reposer,
 *  vide pour un essai), budget (secondes). Rend 'fini', 'attente' ou WP_Error ('aled08_tr_stop' : arrêt sans nouvel essai).
 * ========================================================================= */
function aled08e_tr_moteur(array &$T, array $ctx) {
    $fin = time() + (int) ($ctx['budget'] ?? 90);
    $g = aled08e_cp_entrer($T['compte']);
    $secrets = array_filter([(string) ($ctx['cle'] ?? ''), (string) ($T['copie']['url'] ?? ''), (string) ($T['jeton'] ?? '')]);
    $dire = function ($m) use (&$T, $ctx, &$secrets) {
        $m = aled08e_tr_propre($m, $secrets);
        $T['journal'] = array_slice(array_merge((array) ($T['journal'] ?? []), [['le' => time(), 'texte' => $m]]), -60);
        if (!empty($ctx['noter'])) ($ctx['noter'])($m);
    };
    $stop = function ($m) { return new WP_Error('aled08_tr_stop', $m); };
    for ($tour = 0; $tour < 400 && time() < $fin; $tour++) {
        switch ($T['etape'] ?? 'copie') {
            case 'copie':
                // la copie « wordpress » du connecteur (alexlia-connecteur/copie.php) : un zip sur le serveur d'origine, 2 heures
                $r = aled08e_lia_appel((int) $T['uid'], 'copie', ['format' => 'wordpress']);
                if (is_wp_error($r)) {
                    if (stripos($r->get_error_message(), 'Action inconnue') !== false) return $stop('le connecteur du site est trop ancien pour faire une copie (il faut la 2.15.0 ou plus).');
                    return new WP_Error('aled08_tr', 'la copie a été refusée par le site d’origine : ' . aled08e_tr_propre($r->get_error_message(), $secrets));
                }
                $url = (string) ($r['url'] ?? '');
                $source = aled08e_meta((int) $T['uid'], 'lia_url');
                if ($url === '' || wp_parse_url($url, PHP_URL_SCHEME) !== 'https' || !aled08e_tr_meme_site($url, aled08e_relier_hote($source))) return new WP_Error('aled08_tr', 'la copie reçue ne mène pas au site d’origine en https.');
                if (($r['format'] ?? '') !== 'wordpress' || !isset($r['prefixe'])) return $stop('la copie reçue n’est pas une copie WordPress complète.');
                $taille = (int) ($r['taille'] ?? 0);
                if ($taille < 1000) return new WP_Error('aled08_tr', 'la copie reçue est vide.');
                if ($taille > aled08e_tr_max_mo() * 1048576) return $stop('le site pèse ' . aled08e_tr_mo($taille) . ' Mo une fois compressé, au-delà de la limite de ' . aled08e_tr_max_mo() . ' Mo (réglage aled08_transfert_max_mo).');
                $e = aled08e_cp_etat($T['compte'], true);
                $libre = $e['mo_max'] > 0 ? $e['mo_max'] - $e['mo'] : -1;
                if ($libre >= 0 && $libre < 3 * $taille / 1048576 + 300) return $stop('pas assez de place sur ' . aled08e_cp_libelle($T['compte']) . ' (' . round($libre) . ' Mo libres pour une copie de ' . aled08e_tr_mo($taille) . ' Mo, il en faut environ trois fois plus).');
                $T['copie'] = ['url' => $url, 'taille' => $taille, 'tables' => (int) ($r['tables'] ?? 0), 'prefixe' => (string) $r['prefixe'], 'fichiers' => (int) ($r['fichiers'] ?? 0), 'le' => time()];
                $secrets[] = $url;
                unset($T['zip_ok'], $T['resultat'], $T['derniere']);
                $T['etape'] = 'base';
                $dire('copie WordPress préparée sur le site d’origine (' . aled08e_tr_mo($taille) . ' Mo, ' . $T['copie']['fichiers'] . ' fichiers, ' . $T['copie']['tables'] . ' tables, préfixe « ' . $T['copie']['prefixe'] . ' »), sans rien y modifier.');
                break;
            case 'base':
                $db = ($ctx['base'])();
                if (is_wp_error($db)) return new WP_Error('aled08_tr', 'base de données non créée : ' . $db->get_error_message());
                $T['base'] = $db['nom'];
                $T['etape'] = 'depot';
                $dire('base de données « ' . $db['nom'] . ' » prête sur ' . aled08e_cp_libelle($T['compte']) . '.');
                break;
            case 'depot':
                $db = ($ctx['base'])();
                if (is_wp_error($db)) return new WP_Error('aled08_tr', 'base de données introuvable : ' . $db->get_error_message());
                $jeton = wp_generate_password(40, false, false);
                $conf = [
                    'jeton' => hash('sha256', $jeton), 'session' => wp_generate_password(12, false, false), 'prive' => 'minis-restaure-' . strtolower(wp_generate_password(16, false, false)),
                    'db' => ['nom' => $db['nom'], 'user' => $db['user'], 'hote' => $db['hote'] ?: 'localhost'],
                    'taille' => (int) $T['copie']['taille'], 'tables' => (int) $T['copie']['tables'], 'prefixe' => (string) $T['copie']['prefixe'],
                    'source_hote' => strtolower((string) wp_parse_url($T['copie']['url'], PHP_URL_HOST)), 'essai' => !empty($T['essai']) ? 1 : 0,
                    'url_finale' => !empty($T['essai']) ? 'https://' . $T['domaine'] : '', 'budget' => 40,
                ];
                $code = (string) @file_get_contents(dirname(__DIR__) . '/pose/minis-restaure.php');
                if (strpos($code, '/*CONFIG*/') === false) return $stop('fichier pose/minis-restaure.php introuvable dans l’extension.');
                $code = str_replace('/*CONFIG*/', base64_encode(wp_json_encode($conf)), $code);
                $r = aled08e_pose_uapi_post('Fileman', 'save_file_content', ['dir' => $T['dossier'], 'file' => 'minis-restaure.php', 'content' => $code, 'from_charset' => 'UTF-8', 'to_charset' => 'UTF-8', 'fallback' => 0]);
                if (is_wp_error($r)) return new WP_Error('aled08_tr', 'fichier de restauration non déposé : ' . $r->get_error_message());
                $T['jeton'] = $jeton;
                $secrets[] = $jeton;
                $T['etape'] = 'restaure';
                $dire('fichier de restauration déposé dans ' . $T['dossier'] . '.');
                break;
            case 'restaure':
                // le zip ne vit que 2 heures sur le serveur d'origine : pas encore téléchargé au bout de 100 minutes, on en refait un
                if (empty($T['zip_ok']) && time() - (int) $T['copie']['le'] > 100 * MINUTE_IN_SECONDS) { $T['etape'] = 'copie'; $dire('la copie n’était pas téléchargée au bout de 100 minutes : on en refait une.'); break; }
                $db = ($ctx['base'])();
                if (is_wp_error($db)) return new WP_Error('aled08_tr', 'base de données introuvable : ' . $db->get_error_message());
                $secrets[] = (string) $db['mdp'];
                $d = aled08e_tr_http('https://' . $T['acces'] . '/minis-restaure.php', ['t' => $T['jeton'], 's' => wp_json_encode(['db' => $db['mdp'], 'zip' => $T['copie']['url'], 'cle' => (string) ($ctx['cle'] ?? '')])], (string) $T['ip'], 300);
                if (is_wp_error($d)) {
                    if ((int) (($d->get_error_data()['code'] ?? 0)) === 404) { $T['etape'] = 'depot'; $dire('le fichier de restauration a disparu : on le redépose, la restauration recommence.'); break; }
                    return new WP_Error('aled08_tr', 'restauration : ' . aled08e_tr_propre($d->get_error_message(), $secrets));
                }
                if (!empty($d['zip_ok'])) $T['zip_ok'] = 1;
                if (empty($d['ok'])) return new WP_Error('aled08_tr', 'restauration, étape « ' . sanitize_key((string) ($d['etape'] ?? '?')) . ' » : ' . aled08e_tr_propre((string) ($d['message'] ?? 'refusée'), $secrets));
                if (($d['etape'] ?? '') !== ($T['derniere'] ?? '') || !empty($d['fini'])) { $T['derniere'] = (string) ($d['etape'] ?? ''); $dire(aled08e_tr_propre((string) ($d['message'] ?? ''), $secrets)); }
                if (!empty($d['fini'])) {
                    $T['resultat'] = array_intersect_key($d, array_flip(['tables', 'prefixe', 'siteurl', 'home', 'wordpress', 'wp_load', 'theme', 'theme_ok', 'extensions_absentes', 'notes', 'cle', 'fichiers']));
                    unset($T['jeton']);
                    $T['etape'] = 'verifie';
                }
                break;
            case 'verifie':
                $r = (array) ($T['resultat'] ?? []);
                $pb = [];
                if (empty($r['wp_load'])) $pb[] = 'wp-load.php absent';
                if ((int) ($r['tables'] ?? 0) < max(1, (int) $T['copie']['tables'])) $pb[] = (int) ($r['tables'] ?? 0) . ' tables dans la nouvelle base pour ' . (int) $T['copie']['tables'] . ' dans la copie';
                if ($T['copie']['prefixe'] !== '' && ($r['prefixe'] ?? '') !== $T['copie']['prefixe']) $pb[] = 'préfixe « ' . ($r['prefixe'] ?? '?') . ' » au lieu de « ' . $T['copie']['prefixe'] . ' »';
                if (empty($r['siteurl'])) $pb[] = 'adresse du site (siteurl) absente de la base';
                if (empty($r['theme_ok'])) $pb[] = 'le thème actif (' . sanitize_text_field((string) ($r['theme'] ?? '?')) . ') est absent des fichiers';
                if ((string) ($ctx['cle'] ?? '') !== '' && empty($r['cle'])) $pb[] = 'la clé du connecteur n’a pas été reposée';
                if ($pb) return $stop('la vérification de la restauration a échoué : ' . implode(' ; ', $pb) . '.');
                $http = '';
                if (!empty($T['essai'])) {
                    $h = aled08e_tr_http('https://' . $T['acces'] . '/', null, (string) $T['ip'], 30, true);
                    $http = ' La page d’accueil de la copie répond ' . (is_wp_error($h) ? 'avec une erreur (' . $h->get_error_message() . ')' : (int) $h) . '.';
                }
                $T['etape'] = 'fini';
                $T['fini_le'] = time();
                $abs = array_slice(array_map('sanitize_text_field', (array) ($r['extensions_absentes'] ?? [])), 0, 10);
                $dire('restauration vérifiée : WordPress ' . sanitize_text_field((string) ($r['wordpress'] ?? '?')) . ', ' . (int) $r['tables'] . ' tables, préfixe « ' . $r['prefixe'] . ' », wp-load.php présent, thème « ' . sanitize_text_field((string) ($r['theme'] ?? '')) . ' » en place'
                    . ($abs ? ', extensions actives introuvables : ' . implode(', ', $abs) : '') . (!empty($r['notes']) ? '. ' . implode(' ; ', array_map('sanitize_text_field', (array) $r['notes'])) : '') . '.' . $http);
                return 'fini';
            case 'fini':
                return 'fini';
            default:
                $T['etape'] = 'copie';
        }
    }
    return 'attente';
}

/* Retirer d'un texte tout secret connu (lien de la copie, jeton, mot de passe, clé), par prudence avant un journal */
function aled08e_tr_propre($m, $secrets = []) {
    $m = (string) $m;
    foreach ((array) $secrets as $s) {
        $s = (string) $s;
        if (strlen($s) < 8) continue;
        $m = str_replace($s, '…', $m);
        $b = basename((string) wp_parse_url($s, PHP_URL_PATH));
        if (strlen($b) > 12) $m = str_replace($b, '…', $m);
    }
    return mb_substr($m, 0, 350);
}

/* Une demande au serveur de la Lune : directement à son IP (CURLOPT_RESOLVE), sans dépendre des DNS du nom ; le certificat
 * du nom n'existe pas forcément encore, d'où sslverify à false (c'est notre propre serveur, la connexion reste chiffrée).
 * Rend le tableau JSON de la réponse, ou le code HTTP si $code_seul. */
function aled08e_tr_http($url, $corps, $ip, $timeout = 120, $code_seul = false) {
    $hote = strtolower((string) wp_parse_url($url, PHP_URL_HOST));
    $fixer = function ($h) use ($hote, $ip) { if (defined('CURLOPT_RESOLVE')) curl_setopt($h, CURLOPT_RESOLVE, [$hote . ':443:' . $ip, $hote . ':80:' . $ip]); };
    $avecIp = filter_var($ip, FILTER_VALIDATE_IP) !== false;
    if ($avecIp) add_action('http_api_curl', $fixer, 99);
    $args = ['timeout' => $timeout, 'redirection' => 0, 'sslverify' => false, 'headers' => ['User-Agent' => 'MinisMonstres-Transfert/1.0']];
    if ($corps !== null) $args['body'] = $corps;
    $r = $corps === null ? wp_remote_get($url, $args) : wp_remote_post($url, $args);
    if ($avecIp) remove_action('http_api_curl', $fixer, 99);
    if (is_wp_error($r)) return new WP_Error('aled08_tr', $r->get_error_message());
    $code = (int) wp_remote_retrieve_response_code($r);
    if ($code_seul) return $code;
    $d = json_decode((string) wp_remote_retrieve_body($r), true);
    if (!is_array($d)) return new WP_Error('aled08_tr', 'réponse ' . $code . ' illisible', ['code' => $code]);
    if ($code === 403) return new WP_Error('aled08_tr', 'le fichier a refusé le jeton (403)', ['code' => $code]);
    return $d;
}

/* =========================================================================
 *  Les e-mails au client : au « nous », signés « La bande des Minis Monstres », sans clé ni mot de passe
 * ========================================================================= */
function aled08e_tr_mail_connecteur($c) {
    $dom = aled08e_tr_domaine($c);
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\nMerci pour votre confiance ! Nous allons transférer votre site " . $dom . " chez nous, sans rien casser : votre site actuel continue de marcher pendant tout le transfert, et nous n’effaçons rien chez votre hébergeur actuel.\n\n"
        . "La première étape est pour vous, elle prend cinq minutes : installer notre connecteur sur votre WordPress actuel.\n\n"
        . "1. Téléchargez le connecteur :\n" . aled08e_tr_connecteur_url() . "\n\n"
        . "2. Dans l’administration de votre WordPress : Extensions, Ajouter, Téléverser une extension. Choisissez le fichier, cliquez « Installer maintenant », puis « Activer ».\n\n"
        . "3. Toujours dans votre WordPress : Réglages, Les Minis Monstres. Collez votre clé personnelle dans « Clé secrète », puis cliquez « Enregistrer ». Votre clé vous attend dans votre espace client, onglet « Ma commande » (pour votre sécurité, nous ne l’envoyons jamais par e-mail) :\n"
        . aled08e_url() . "#commande\n\n"
        . "C’est tout : nous voyons tout seuls que votre site est relié, puis la copie se fait automatiquement. Nous vous écrivons ensuite pour le dernier réglage, celui de votre nom de domaine.\n\n"
        . "Ne nous envoyez jamais vos identifiants : nous n’en avons pas besoin. Une question ? Répondez simplement à cet e-mail." . aled08e_tr_signature();
    wp_mail($c['email'], 'Transfert de votre site : la première étape', $corps, aled08e_tr_entetes());
}
function aled08e_tr_mail_relance_connecteur($c) {
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\nPetit rappel : pour transférer votre site " . aled08e_tr_domaine($c) . " chez nous, il ne manque que notre connecteur sur votre WordPress actuel. La marche à suivre et votre clé sont dans votre espace client, onglet « Ma commande » :\n"
        . aled08e_url() . "#commande\n\nLe connecteur se télécharge ici :\n" . aled08e_tr_connecteur_url() . "\n\nVous préférez qu’on vous guide ? Répondez à cet e-mail, on s’en occupe ensemble." . aled08e_tr_signature();
    wp_mail($c['email'], 'Votre transfert attend notre connecteur', $corps, aled08e_tr_entetes());
}
/* Les réglages DNS : seulement les enregistrements A (et www), jamais les serveurs DNS (les MX et les boîtes e-mail ne bougent pas) */
function aled08e_tr_dns_lignes($dom, $ip) {
    return "- l’enregistrement A de " . $dom . " (nom vide ou « @ ») : remplacez l’adresse par " . $ip . "\n"
        . "- l’enregistrement de www." . $dom . " : un enregistrement A vers " . $ip . ", ou un CNAME vers " . $dom . "\n";
}
function aled08e_tr_mail_dns($c, $T, $relance = false) {
    $dom = aled08e_tr_domaine($c);
    $ip = (string) ($T['ip'] ?? '');
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\n" . ($relance ? 'Petit rappel : votre site ' . $dom . ' vous attend chez nous, copié et vérifié. Il ne reste que le réglage de votre nom de domaine.' : 'Bonne nouvelle : votre site ' . $dom . ' est copié chez nous et vérifié, avec toutes vos pages, vos images et vos réglages. Il ne reste qu’un réglage.')
        . "\n\nIl se fait chez le fournisseur de votre nom de domaine (là où vous l’avez acheté), rubrique « Zone DNS » :\n\n" . aled08e_tr_dns_lignes($dom, $ip)
        . "\nNe touchez à rien d’autre : ni aux serveurs DNS, ni aux enregistrements MX ou TXT. Vos boîtes e-mail restent là où elles sont et continuent de marcher.\n\n"
        . "Pendant la bascule (de quelques minutes à 24 heures), vos visiteurs arrivent soit sur votre site actuel, soit sur sa copie chez nous : c’est le même site, rien n’est coupé. Évitez simplement de modifier votre site d’ici là.\n\n"
        . "Dès que votre domaine mène chez nous, la suite est automatique : le certificat de sécurité, les dernières vérifications, puis un e-mail pour vous dire que c’est fini. Les mêmes réglages sont dans votre espace client, onglet « Ma commande » :\n"
        . aled08e_url() . "#commande\n\nVous ne trouvez pas la rubrique, ou vous préférez qu’on vous guide ? Répondez à cet e-mail." . aled08e_tr_signature();
    wp_mail($c['email'], $relance ? 'Votre site attend son dernier réglage' : 'Votre site est prêt chez nous : le dernier réglage', $corps, aled08e_tr_entetes());
}
function aled08e_tr_mail_en_ligne($c) {
    if (get_post_meta($c['id'], '_aled08_tr_mail_fin', true)) return;
    update_post_meta($c['id'], '_aled08_tr_mail_fin', time());
    $dom = aled08e_tr_domaine($c);
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\nC’est fait : votre site " . $dom . " tourne maintenant chez nous, avec son certificat de sécurité. Nous avons vérifié qu’il répond et qu’il reste relié à votre espace client.\n\n"
        . "Quelques conseils :\n- Gardez votre ancien hébergement encore une à deux semaines, le temps que tout internet suive le changement. Ensuite, vous pouvez le résilier. Si vos boîtes e-mail sont chez cet ancien hébergeur, gardez la partie e-mail, ou parlez-nous-en avant.\n"
        . "- Nous n’avons rien effacé chez votre ancien hébergeur.\n- Pour faire évoluer votre site, envoyez vos demandes depuis votre espace client, onglet « Mes modifications » :\n"
        . aled08e_url() . "\n\nBienvenue dans la bande !" . aled08e_tr_signature();
    wp_mail($c['email'], 'Votre site est chez nous', $corps, aled08e_tr_entetes());
}

/* =========================================================================
 *  L'espace client : la frise, les textes, la consigne dans « Ma commande », la jauge
 * ========================================================================= */
function aled08e_tr_etapes_client($c) {
    return [
        ['id' => 'commande', 'label' => 'Commande reçue', 'icon' => 'clipboard-check', 'statuts' => []],
        ['id' => 'paiement', 'label' => 'Paiement', 'icon' => 'credit-card', 'statuts' => ['attente_paiement']],
        ['id' => 'connecteur', 'label' => 'Votre connecteur', 'icon' => 'package', 'statuts' => ['payee', 'domaine_commande'], 'date' => 'domaine_attribue'],
        ['id' => 'copie', 'label' => 'Copie chez nous', 'icon' => 'layers', 'statuts' => ['domaine_attribue'], 'date' => 'hebergement'],
        ['id' => 'dns', 'label' => 'Vos réglages DNS', 'icon' => 'globe', 'statuts' => ['hebergement'], 'date' => 'ssl'],
        ['id' => 'ssl', 'label' => 'Sécurité (SSL)', 'icon' => 'shield-check', 'statuts' => ['ssl'], 'date' => 'en_ligne'],
        ['id' => 'en_ligne', 'label' => 'En ligne', 'icon' => 'rocket', 'statuts' => []],
    ];
}
function aled08e_tr_libelle($s) {
    $l = ['payee' => 'Payée, merci ! Place au connecteur', 'domaine_commande' => 'Place au connecteur', 'domaine_attribue' => 'Copie de votre site en cours', 'hebergement' => 'Votre site est prêt chez nous', 'ssl' => 'Certificat de sécurité en cours'];
    return $l[$s] ?? aled08e_cmd_libelle_client($s);
}
function aled08e_tr_texte_client($c, $intervention = false) {
    if ($intervention) return 'Une petite vérification est nécessaire : l’équipe s’en occupe et vous prévient par e-mail. Votre site actuel continue de marcher, rien n’est coupé.';
    $t = [
        'attente_paiement' => 'Dès que votre paiement est confirmé, le transfert démarre.',
        'payee' => 'À vous : installez notre connecteur sur votre WordPress actuel (la marche à suivre est juste en dessous). Votre site actuel continue de marcher, rien n’est coupé.',
        'domaine_attribue' => 'Votre connecteur est bien relié. Nous copions votre site chez nous : fichiers, images et base de données. Votre site actuel continue de marcher pendant ce temps.',
        'hebergement' => 'Votre site est prêt chez nous. À vous : changez les enregistrements A de votre domaine (la marche à suivre est juste en dessous, et dans votre e-mail). Vos boîtes e-mail ne bougent pas.',
        'ssl' => 'Votre domaine mène bien chez nous. Le certificat de sécurité (le cadenas HTTPS) se met en place, puis nous vérifions que tout répond.',
        'en_ligne' => 'Votre site est chez nous, et en ligne !',
        'annulee' => 'Cette commande est annulée.',
    ];
    $t['domaine_commande'] = $t['payee'];
    return $t[$c['statut']] ?? '';
}
/* La consigne sous la frise (rafraîchie avec elle) : le connecteur et la clé, puis les réglages DNS */
function aled08e_tr_consigne_html($c) {
    $s = $c['statut'];
    $dom = aled08e_tr_domaine($c);
    if (in_array($s, ['payee', 'domaine_commande'], true)) {
        $cle = aled08e_tr_cle($c);
        return '<div class="esp-transfert"><p class="app-sub">Installer notre connecteur sur votre WordPress</p><ol class="esp-transfert-etapes">'
            . '<li>Téléchargez notre connecteur : <a class="btn btn-ghost" href="' . esc_url(aled08e_tr_connecteur_url()) . '" download>' . aled08e_icon('download') . '<span>Télécharger le connecteur</span></a></li>'
            . '<li>Dans l’administration de votre WordPress actuel : <strong>Extensions › Ajouter › Téléverser une extension</strong>. Choisissez le fichier, puis « Installer maintenant » et « Activer ».</li>'
            . '<li>Toujours dans votre WordPress : <strong>Réglages › Les Minis Monstres</strong>. Collez cette clé dans « Clé secrète », puis « Enregistrer » :<br>'
            . '<input type="text" readonly class="esp-transfert-cle" value="' . esc_attr($cle) . '" onclick="this.select()" aria-label="Votre clé personnelle"> '
            . '<button type="button" class="btn btn-ghost" onclick="var i=this.previousElementSibling;i.select();if(navigator.clipboard)navigator.clipboard.writeText(i.value);this.textContent=\'Clé copiée\';">Copier la clé</button></li>'
            . '</ol><p>C’est tout. Nous voyons tout seuls que votre site est relié (en général en moins de 5 minutes), puis la copie se fait automatiquement. Votre site actuel continue de marcher, et rien n’est effacé chez votre hébergeur actuel.</p>'
            . '<p class="esp-note">Cette clé est personnelle : ne la donnez à personne d’autre. Nous ne vous demanderons jamais vos identifiants.</p></div>';
    }
    if ($s === 'hebergement') {
        $T = aled08e_tr_etat($c['id']);
        $ip = esc_html((string) ($T['ip'] ?? ''));
        if ($ip === '') return '';
        return '<div class="esp-transfert"><p class="app-sub">Le dernier réglage : votre nom de domaine</p>'
            . '<p>Chez le fournisseur de votre nom de domaine (là où vous l’avez acheté), rubrique « Zone DNS » :</p><ul class="esp-transfert-etapes">'
            . '<li>l’enregistrement <strong>A</strong> de <strong>' . esc_html($dom) . '</strong> (nom vide ou « @ ») : remplacez l’adresse par <strong>' . $ip . '</strong> ;</li>'
            . '<li>l’enregistrement de <strong>www.' . esc_html($dom) . '</strong> : un enregistrement <strong>A</strong> vers <strong>' . $ip . '</strong>, ou un <strong>CNAME</strong> vers <strong>' . esc_html($dom) . '</strong>.</li></ul>'
            . '<p>Ne touchez à rien d’autre : ni aux serveurs DNS, ni aux enregistrements MX ou TXT. Vos boîtes e-mail restent là où elles sont. Dès que votre domaine mène chez nous, la suite est automatique.</p></div>';
    }
    return '';
}
/* La grande jauge en haut de l'espace, version transfert (les mêmes classes que aled08e_jauge_html) */
function aled08e_tr_jauge_html($cmd) {
    $s = $cmd['statut'];
    if (!function_exists('aled08e_jauge_active') || !aled08e_jauge_active($cmd)) return '';
    $inter = (bool) get_post_meta($cmd['id'], '_aled08_intervention', true);
    $e = ['attente_paiement' => [0, 5, 'Votre commande attend son paiement', 'Dès que le paiement est confirmé, le transfert démarre.', true],
        'payee' => [1, 20, 'À vous : installez notre connecteur', 'Cinq minutes dans votre WordPress actuel : la marche à suivre et votre clé sont dans « Ma commande ».', true],
        'domaine_attribue' => [2, 50, 'Nous copions votre site chez nous', 'Fichiers, images et base de données. Votre site actuel continue de marcher. Vous n’avez rien à faire.', false],
        'hebergement' => [3, 75, 'À vous : le dernier réglage', 'Votre site est prêt chez nous. Changez les enregistrements A de votre domaine : tout est expliqué dans « Ma commande ».', true],
        'ssl' => [4, 90, 'Dernières vérifications', 'Le certificat de sécurité se met en place, puis nous vérifions que tout répond.', false]];
    $e['domaine_commande'] = $e['payee'];
    $x = $e[$s] ?? $e['ssl'];
    if ($inter) { $x[2] = 'Une petite vérification'; $x[3] = 'L’équipe s’en occupe et vous prévient par e-mail. Votre site actuel continue de marcher.'; $x[4] = false; }
    $etapes = ['Paiement', 'Connecteur', 'Copie', 'Vos DNS', 'Vérifications', 'En ligne'];
    $h = '<section class="esp-jauge' . ($x[4] ? ' is-avous' : '') . '" id="jauge-creation" aria-label="Avancement du transfert de votre site">'
        . '<div class="esp-jauge-tete"><span class="esp-jauge-art" aria-hidden="true">' . aled08e_monster($x[4] ? 'mascotte' : 'mochi') . '</span>'
        . '<div class="esp-jauge-txt"><p class="esp-jauge-titre">' . esc_html($x[2]) . '</p><p>' . esc_html($x[3]) . '</p></div>'
        . '<strong class="esp-jauge-pct">' . (int) $x[1] . '&nbsp;%</strong></div>'
        . '<div class="esp-jauge-barre" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' . (int) $x[1] . '"><i style="width:' . (int) $x[1] . '%"></i></div><ol class="esp-jauge-etapes">';
    foreach ($etapes as $i => $lab) $h .= '<li class="' . ($i < $x[0] ? 'is-done' : ($i === $x[0] ? 'is-now' : '')) . '"><span>' . esc_html($lab) . '</span></li>';
    return $h . '</ol><div class="esp-jauge-pied"><button type="button" class="btn ' . ($x[4] ? 'btn-primary' : 'btn-ghost') . '" data-go="commande">' . esc_html($x[4] ? 'Voir la marche à suivre' : 'Suivre mon transfert') . '</button>'
        . '<p class="esp-jauge-note">' . aled08e_icon('lock') . '<span>Demandes, extras et boutique s’ouvrent dès que votre site est chez nous.</span></p></div></section>';
}

/* Le bilan du soir (avec l'hébergement) : les transferts arrêtés, à reprendre ou à rembourser par Alex */
function aled08e_tr_bilan_alertes() {
    $ids = get_posts(['post_type' => ALED08E_CPT_CMD, 'post_status' => 'any', 'numberposts' => 20, 'fields' => 'ids', 'suppress_filters' => true,
        'meta_query' => [['key' => '_aled08_type', 'value' => 'transfert'], ['key' => '_aled08_intervention', 'compare' => 'EXISTS'], ['key' => '_aled08_statut', 'value' => aled08e_cmd_statuts_en_cours(), 'compare' => 'IN']]]);
    $out = [];
    foreach ($ids as $cid) {
        if (!get_post_meta($cid, '_aled08_intervention', true)) continue;
        $out[] = 'Transfert arrêté, commande ' . get_post_meta($cid, '_aled08_ref', true) . ' (' . get_post_meta($cid, '_aled08_domaine', true) . ') : ' . mb_substr((string) get_post_meta($cid, '_aled08_intervention_msg', true), 0, 220) . ' À reprendre (« Réessayer » dans la fiche), sinon remboursement des 49 € à faire à la main (CGV). ' . aled08e_cmd_admin_url($cid);
    }
    return $out;
}

/* =========================================================================
 *  L'essai, sans vrai client (administrateur) :
 *  POST /aled08/v1/atelier/transfert-essai { "source": "https://un-site-relie.fr", "vers": "essai-x.<domaine principal d'une Lune>" }
 *    → copie le site relié (rien n'est touché sur le site d'origine), crée le sous-domaine de test sur la Lune, restaure.
 *      Répond étape par étape, avec { essai: "id", suite: true } tant que ce n'est pas fini (une passe dure 100 s au plus).
 *  { "essai": "id" } : la suite ; { "essai": "id", "faire": "nettoyer" } : retire la base et le sous-domaine de test
 *  (les fichiers restent dans le dossier, à effacer dans le gestionnaire de fichiers de la Lune).
 *  La copie d'essai est fermée aux moteurs, n'envoie aucun e-mail (extension « minis-essai » dans mu-plugins), n'a pas de tâches
 *  planifiées, et son connecteur n'a pas de clé.
 * ========================================================================= */
function aled08e_tr_essais() { $l = get_option('aled08_tr_essais', []); return is_array($l) ? $l : []; }
function aled08e_tr_essai_sauver($id, $T) {
    $l = aled08e_tr_essais();
    if ($T === null) unset($l[$id]); else $l[$id] = $T;
    if (count($l) > 10) $l = array_slice($l, -10, null, true);
    if (get_option('aled08_tr_essais', null) === null) add_option('aled08_tr_essais', $l, '', false); else update_option('aled08_tr_essais', $l, false);
}
/* La base d'un essai : la même logique que aled08e_pose_base (nom court préfixé par l'utilisateur du compte, trois appels cPanel) */
function aled08e_tr_base_essai(array &$T) {
    $db = (array) ($T['db'] ?? []);
    if (!empty($db['pret'])) return $db;
    if (empty($db['nom'])) {
        $nom = substr(aled08e_cp_courant()['user'], 0, 8) . '_t' . substr(bin2hex(random_bytes(4)), 0, 6);
        $db = ['nom' => $nom, 'user' => $nom, 'mdp' => wp_generate_password(24, false, false), 'hote' => 'localhost', 'pret' => 0];
        $T['db'] = $db;
    }
    $deja = function ($e) { return is_wp_error($e) && stripos($e->get_error_message(), 'exist') !== false; };
    $r = aled08e_hb_cpanel_uapi('Mysql', 'create_database', ['name' => $db['nom']]);
    if (is_wp_error($r) && !$deja($r)) return $r;
    $r = aled08e_pose_uapi_post('Mysql', 'create_user', ['name' => $db['user'], 'password' => $db['mdp']]);
    if (is_wp_error($r) && !$deja($r)) return $r;
    $r = aled08e_hb_cpanel_uapi('Mysql', 'set_privileges_on_database', ['user' => $db['user'], 'database' => $db['nom'], 'privileges' => 'ALL PRIVILEGES']);
    if (is_wp_error($r)) return $r;
    $db['pret'] = 1;
    $T['db'] = $db;
    return $db;
}
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/atelier/transfert-essai', ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => 'aled08e_tr_essai_route']);
});
function aled08e_tr_essai_route(WP_REST_Request $req) {
    if (function_exists('set_time_limit')) @set_time_limit(900);
    $p = (array) $req->get_json_params();
    $non = function ($m, $code = 400) { return new WP_REST_Response(['ok' => false, 'message' => $m], $code); };
    $vue = function ($id, $T, $res = null) {
        $etapes = array_map(function ($e) { return ['le' => aled08e_date_fr_tr((int) $e['le']), 'texte' => (string) $e['texte']]; }, (array) ($T['journal'] ?? []));
        return ['ok' => !is_wp_error($res), 'essai' => $id, 'etape' => (string) ($T['etape'] ?? ''), 'suite' => !is_wp_error($res) && ($T['etape'] ?? '') !== 'fini',
            'adresse' => 'https://' . ($T['domaine'] ?? ''), 'compte' => aled08e_cp_libelle((string) ($T['compte'] ?? '')), 'dossier' => (string) ($T['dossier'] ?? ''), 'base' => (string) ($T['db']['nom'] ?? ''),
            'erreur' => is_wp_error($res) ? $res->get_error_message() : '', 'etapes' => $etapes];
    };
    $id = sanitize_key((string) ($p['essai'] ?? ''));
    if ($id !== '') {
        $l = aled08e_tr_essais();
        if (empty($l[$id])) return $non('Essai inconnu.', 404);
        $T = $l[$id];
        $g = aled08e_cp_entrer($T['compte']);
        if (($p['faire'] ?? '') === 'nettoyer') {
            $m = [];
            if (!empty($T['db']['nom'])) {
                $a = aled08e_hb_cpanel_uapi('Mysql', 'delete_database', ['name' => $T['db']['nom']]);
                $b = aled08e_hb_cpanel_uapi('Mysql', 'delete_user', ['name' => $T['db']['user']]);
                $m[] = 'base ' . $T['db']['nom'] . (is_wp_error($a) ? ' non retirée (' . $a->get_error_message() . ')' : ' retirée') . ', utilisateur ' . (is_wp_error($b) ? 'non retiré' : 'retiré');
            }
            $s = aled08e_hb_cpanel_api2('SubDomain', 'delsubdomain', ['domain' => $T['domaine']]);
            $m[] = 'sous-domaine ' . $T['domaine'] . (is_wp_error($s) ? ' non retiré (' . $s->get_error_message() . ')' : ' retiré');
            aled08e_tr_essai_sauver($id, null);
            return new WP_REST_Response(['ok' => true, 'essai' => $id, 'message' => implode(' ; ', $m) . '. Les fichiers restent dans ' . $T['dossier'] . ' (à effacer dans le gestionnaire de fichiers de la Lune).'], 200);
        }
        if (!aled08e_tr_verrou('essai_' . $id)) return $non('Une passe de cet essai est déjà en cours : réessayez dans une minute.', 409);
        $res = aled08e_tr_moteur($T, aled08e_tr_ctx_essai($T));
        aled08e_tr_essai_sauver($id, $T);
        aled08e_tr_verrou('essai_' . $id, false);
        return new WP_REST_Response($vue($id, $T, $res), 200);
    }

    // un nouvel essai : la source, un site déjà relié à l'espace client
    $source = esc_url_raw(trim((string) ($p['source'] ?? '')));
    $hote = aled08e_relier_hote($source);
    if ($hote === '' || wp_parse_url($source, PHP_URL_SCHEME) !== 'https') return $non('« source » : l’adresse https d’un site déjà relié à l’espace client.');
    if ($hote === aled08e_relier_hote(home_url())) return $non('« source » : pas le site des Minis Monstres lui-même.');
    $uid = aled08e_relier_client($hote);
    if (!$uid || aled08e_meta($uid, 'lia_secret') === '' || !aled08e_tr_meme_site(aled08e_meta($uid, 'lia_url'), $hote)) return $non('« source » : ce site n’est relié à aucune fiche client (connecteur et clé).');
    // la cible : <nom>.<domaine principal d'une Lune>, jamais le compte principal
    $vers = strtolower(trim((string) ($p['vers'] ?? '')));
    $compte = ''; $etiquette = '';
    foreach (aled08e_cp_clients_regles() as $cid => $cpt) {
        $main = strtolower($cpt['main_domain']);
        if ($main !== '' && substr($vers, -strlen('.' . $main)) === '.' . $main) { $compte = $cid; $etiquette = substr($vers, 0, -strlen('.' . $main)); break; }
    }
    if ($compte === '' || !preg_match('/^[a-z0-9][a-z0-9-]{0,39}$/', $etiquette)) {
        $doms = array_map(function ($c) { return 'essai-transfert.' . $c['main_domain']; }, array_values(aled08e_cp_clients_regles()));
        return $non('« vers » : un sous-domaine de test d’une Lune, par exemple ' . ($doms ? implode(' ou ', $doms) : '(aucune Lune réglée)') . '.');
    }
    foreach (aled08e_tr_essais() as $x) if (($x['domaine'] ?? '') === $vers && ($x['etape'] ?? '') !== 'fini') return $non('Un essai vers ' . $vers . ' est déjà en cours : continuez-le avec son identifiant, ou nettoyez-le.', 409);
    $g = aled08e_cp_entrer($compte);
    $main = strtolower(aled08e_cp_compte($compte)['main_domain']);
    $s = aled08e_hb_cpanel_uapi('SubDomain', 'addsubdomain', ['domain' => $etiquette, 'rootdomain' => $main, 'dir' => 'public_html/' . $vers]);
    if (is_wp_error($s) && stripos($s->get_error_message(), 'exist') === false && stripos($s->get_error_message(), 'déjà') === false) return $non('Sous-domaine refusé par cPanel : ' . $s->get_error_message(), 502);
    $d = aled08e_hb_cpanel_uapi('DomainInfo', 'single_domain_data', ['domain' => $vers]);
    if (is_wp_error($d) || !is_array($d) || empty($d['documentroot'])) return $non('Le sous-domaine ' . $vers . ' est introuvable dans DomainInfo après sa création.', 502);
    $ip = filter_var((string) ($d['ip'] ?? ''), FILTER_VALIDATE_IP) ? (string) $d['ip'] : aled08e_hb_cpanel_ip();
    aled08e_hb_cpanel_autossl();
    $id = 'e' . strtolower(wp_generate_password(8, false, false));
    $T = ['compte' => $compte, 'domaine' => $vers, 'acces' => $vers, 'ip' => $ip, 'dossier' => aled08e_pose_dossier($vers), 'uid' => $uid, 'etape' => 'copie', 'essai' => 1,
        'journal' => [['le' => time(), 'texte' => 'sous-domaine ' . $vers . ' ' . (is_wp_error($s) ? 'déjà présent' : 'créé') . ' sur ' . aled08e_cp_libelle($compte) . ', dossier ' . aled08e_pose_dossier($vers) . ', IP ' . $ip . '. Source : ' . $hote . ' (fiche n° ' . $uid . ').']]];
    aled08e_tr_essai_sauver($id, $T);
    aled08e_tr_verrou('essai_' . $id);
    $res = aled08e_tr_moteur($T, aled08e_tr_ctx_essai($T));
    aled08e_tr_essai_sauver($id, $T);
    aled08e_tr_verrou('essai_' . $id, false);
    return new WP_REST_Response($vue($id, $T, $res), 200);
}
/* Le contexte d'un essai : pas de journal de commande, sa propre base, aucune clé de connecteur posée sur la copie */
function aled08e_tr_ctx_essai(array &$T) {
    return ['noter' => null, 'base' => function () use (&$T) { return aled08e_tr_base_essai($T); }, 'cle' => '', 'budget' => 100];
}
function aled08e_date_fr_tr($t) { return function_exists('aled08e_date_fr') ? aled08e_date_fr($t) : wp_date('j F Y à H:i', $t); }
