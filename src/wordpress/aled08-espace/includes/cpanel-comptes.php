<?php
/**
 * Les Minis Monstres Espace client : plusieurs comptes cPanel (Alex, 29 novembre 2026).
 *
 * Pourquoi : dans un même compte cPanel, tous les domaines tournent avec le même utilisateur système. Un site client piraté
 * pourrait lire les fichiers de les-minis-monstres.fr (wp-config, base, jeton cPanel, clés Stripe, clé Claude), et un site
 * attaqué consomme les ressources de tous les autres. Les nouveaux sites clients vont donc dans des sous-comptes o2switch
 * (offre Cloud : 8 « Lunes », des comptes cPanel à part), jamais dans celui de les-minis-monstres.fr.
 *
 *  - Le compte principal : les réglages aled08_cpanel_* et les constantes ALED08_CPANEL_*, inchangés (identifiant « principal »).
 *  - Les sous-comptes clients : l'option aled08_cpanel_comptes { id => {nom, host, user, main_domain, token, pass, plafond, actif} },
 *    sans chargement automatique ; les secrets ne sont jamais affichés ni écrits dans un journal ou un e-mail.
 *  - Chaque commande retient son compte dans la méta _aled08_cpanel_compte. Sans cette méta : le compte principal (les sites
 *    déjà en ligne ne bougent pas).
 *  - Le choix, au moment de brancher l'hébergement : le premier sous-compte actif, joignable, sous son plafond de sites et sous
 *    80 % du disque et des fichiers. Alex peut imposer un autre compte dans la fiche, avant le branchement. Dès qu'un sous-compte
 *    est réglé, plus aucun nouveau site ne va sur le compte principal (sauf choix d'Alex). Plus de place nulle part : la
 *    commande attend, Alex est prévenu (bilan et e-mail, une fois par jour).
 *  - Toutes les fonctions cPanel (provision.php, pose.php) travaillent sur le « compte en cours » : le principal par défaut,
 *    celui de la commande quand on travaille pour elle (aled08e_cp_entrer). Le mode « de l'intérieur du serveur » ne vaut que
 *    pour le compte principal (celui où tourne WordPress) ; un sous-compte passe toujours par HTTPS (port 2083).
 */
defined('ABSPATH') || exit;

/* ---------- les comptes ---------- */
function aled08e_cp_principal() {
    return ['id' => 'principal', 'nom' => 'Compte principal (les-minis-monstres.fr)', 'host' => (string) ALED08_CPANEL_HOST, 'user' => (string) ALED08_CPANEL_USER,
        'main_domain' => (string) ALED08_CPANEL_MAIN_DOMAIN, 'token' => (string) ALED08_CPANEL_TOKEN, 'pass' => (string) ALED08_CPANEL_PASS,
        'plafond' => max(1, (int) get_option('aled08_cpanel_plafond_principal', 150)), 'actif' => true, 'principal' => true];
}
/* Les sous-comptes clients, dans l'ordre où Alex les a ajoutés */
function aled08e_cp_clients() {
    $l = get_option('aled08_cpanel_comptes', []);
    $out = [];
    foreach ((array) $l as $id => $x) {
        if (!is_array($x) || !preg_match('/^c[a-z0-9]{4,12}$/', (string) $id)) continue;
        $out[$id] = ['id' => (string) $id, 'nom' => (string) ($x['nom'] ?? $id), 'host' => (string) ($x['host'] ?? ''), 'user' => (string) ($x['user'] ?? ''),
            'main_domain' => (string) ($x['main_domain'] ?? ''), 'token' => (string) ($x['token'] ?? ''), 'pass' => (string) ($x['pass'] ?? ''),
            'plafond' => max(1, (int) ($x['plafond'] ?? 120)), 'actif' => !empty($x['actif']), 'principal' => false];
    }
    return $out;
}
function aled08e_cp_compte($id) {
    $id = (string) $id;
    if ($id === '' || $id === 'principal') return aled08e_cp_principal();
    $l = aled08e_cp_clients();
    return $l[$id] ?? null;
}
function aled08e_cp_ok($cpt) { return is_array($cpt) && $cpt['host'] !== '' && $cpt['user'] !== '' && $cpt['main_domain'] !== '' && ($cpt['token'] !== '' || $cpt['pass'] !== ''); }
/* Les sous-comptes clients réglés (tous les champs, actifs ou non) */
function aled08e_cp_clients_regles() { return array_filter(aled08e_cp_clients(), 'aled08e_cp_ok'); }
/* Le libellé d'un compte, sans aucun secret */
function aled08e_cp_libelle($id) { $c = aled08e_cp_compte($id); return $c ? $c['nom'] . ' (' . $c['user'] . '@' . $c['host'] . ')' : 'compte inconnu (' . $id . ')'; }

/* ---------- le compte en cours ---------- */
function aled08e_cp_courant() {
    $id = $GLOBALS['aled08e_cp_courant'] ?? 'principal';
    $c = aled08e_cp_compte($id);
    return $c ?: aled08e_cp_principal();
}
function aled08e_cp_courant_principal() { return !empty(aled08e_cp_courant()['principal']); }
/* Travailler sur un compte jusqu'à la fin de la fonction qui l'appelle : $g = aled08e_cp_entrer($id); (le compte d'avant revient
 * tout seul quand $g disparaît, même en cas d'erreur) */
class Aled08e_Cp_Garde {
    private $avant;
    public function __construct($id) { $this->avant = $GLOBALS['aled08e_cp_courant'] ?? 'principal'; $GLOBALS['aled08e_cp_courant'] = (string) $id; }
    public function __destruct() { $GLOBALS['aled08e_cp_courant'] = $this->avant; }
}
function aled08e_cp_entrer($id) { return new Aled08e_Cp_Garde($id ?: 'principal'); }
/* Les transients propres à un compte (le principal garde ses noms d'avant) */
function aled08e_cp_cle($base, $cpt = null) { $cpt = $cpt ?: aled08e_cp_courant(); return !empty($cpt['principal']) ? $base : $base . '_' . $cpt['id']; }

/* ---------- le compte d'une commande ---------- */
function aled08e_cp_de_commande($cid) {
    $id = (string) get_post_meta((int) $cid, '_aled08_cpanel_compte', true);
    return $id !== '' && aled08e_cp_compte($id) ? $id : 'principal';
}
/* Le compte qui porte un domaine : celui de sa commande, sinon le compte principal (les domaines des Minis Monstres) */
function aled08e_cp_pour_domaine($dom) {
    $dom = strtolower(trim((string) $dom));
    if ($dom === '') return 'principal';
    $ids = get_posts(['post_type' => ALED08E_CPT_CMD, 'post_status' => 'any', 'numberposts' => 1, 'fields' => 'ids', 'suppress_filters' => true, 'orderby' => 'ID', 'order' => 'DESC',
        'meta_query' => [['key' => '_aled08_domaine', 'value' => $dom]]]);
    return $ids ? aled08e_cp_de_commande((int) $ids[0]) : 'principal';
}

/* ---------- l'état d'un compte (gardé 10 minutes) : joignable, disque, fichiers, ressources, nombre de sites ---------- */
function aled08e_cp_etat($id, $frais = false) {
    $cpt = aled08e_cp_compte($id);
    if (!$cpt || !aled08e_cp_ok($cpt)) return ['joignable' => false, 'erreur' => 'compte incomplet'];
    $cle = 'aled08_cp_etat_' . $cpt['id'];
    if (!$frais) { $c = get_transient($cle); if (is_array($c)) return $c; }
    $g = aled08e_cp_entrer($cpt['id']);
    $e = ['joignable' => false, 'erreur' => '', 'mo' => 0, 'mo_max' => 0, 'fichiers' => 0, 'fichiers_max' => 0, 'ressources' => [], 'sites' => null, 'le' => time()];
    $q = aled08e_hb_cpanel_uapi('Quota', 'get_quota_info', []);
    if (is_wp_error($q)) { $e['erreur'] = $q->get_error_message(); set_transient($cle, $e, 5 * MINUTE_IN_SECONDS); return $e; }
    $e['joignable'] = true;
    $d = isset($q['data']) && is_array($q['data']) ? $q['data'] : (array) $q;
    $e['mo'] = (float) ($d['megabytes_used'] ?? 0); $e['mo_max'] = (float) ($d['megabyte_limit'] ?? 0);
    $e['fichiers'] = (float) ($d['inodes_used'] ?? 0); $e['fichiers_max'] = (float) ($d['inode_limit'] ?? 0);
    $u = aled08e_hb_cpanel_uapi('ResourceUsage', 'get_usages', []);
    if (!is_wp_error($u) && is_array($u)) foreach ((array) (isset($u['data']) ? $u['data'] : $u) as $x) {
        if (!is_array($x) || empty($x['maximum']) || !isset($x['usage']) || !is_numeric($x['maximum']) || !is_numeric($x['usage']) || (float) $x['maximum'] <= 0) continue;
        $e['ressources'][] = ['nom' => sanitize_text_field((string) ($x['description'] ?? $x['id'] ?? '')), 'pc' => (int) round(100 * (float) $x['usage'] / (float) $x['maximum'])];
    }
    // le nombre de sites : les domaines additionnels du compte (ce que cPanel voit vraiment, y compris ce qui est fait à la main)
    $l = aled08e_hb_cpanel_uapi('DomainInfo', 'list_domains', []);
    if (!is_wp_error($l) && is_array($l)) $e['sites'] = count((array) ($l['addon_domains'] ?? []));
    else $e['sites'] = aled08e_cp_sites_commandes($cpt['id']);
    set_transient($cle, $e, 10 * MINUTE_IN_SECONDS);
    return $e;
}
/* À défaut, le nombre de commandes branchées sur ce compte */
function aled08e_cp_sites_commandes($id) {
    $q = ['post_type' => ALED08E_CPT_CMD, 'post_status' => 'any', 'numberposts' => -1, 'fields' => 'ids', 'suppress_filters' => true];
    if ($id === 'principal') $q['meta_query'] = ['relation' => 'OR', ['key' => '_aled08_cpanel_compte', 'compare' => 'NOT EXISTS'], ['key' => '_aled08_cpanel_compte', 'value' => 'principal']];
    else $q['meta_query'] = [['key' => '_aled08_cpanel_compte', 'value' => $id]];
    $n = 0;
    foreach (get_posts($q) as $cid) if (get_post_meta($cid, '_aled08_cpanel_branche', true) || in_array(get_post_meta($cid, '_aled08_statut', true), ['ssl', 'pret', 'en_creation', 'en_ligne'], true)) $n++;
    return $n;
}
function aled08e_cp_pc($a, $b) { return $b > 0 ? (int) round(100 * $a / $b) : 0; }
/* '' si le compte peut recevoir un site de plus, sinon pourquoi */
function aled08e_cp_refus($id) {
    $cpt = aled08e_cp_compte($id);
    if (!$cpt) return 'compte inconnu';
    if (!aled08e_cp_ok($cpt)) return 'réglages incomplets';
    if (!$cpt['actif']) return 'désactivé';
    $e = aled08e_cp_etat($id, true);
    if (!$e['joignable']) return 'injoignable (' . $e['erreur'] . ')';
    if ($e['sites'] !== null && $e['sites'] >= $cpt['plafond']) return 'plafond de sites atteint (' . $e['sites'] . ' sur ' . $cpt['plafond'] . ')';
    if ($e['mo_max'] > 0 && $e['mo'] >= 0.8 * $e['mo_max']) return 'disque à ' . aled08e_cp_pc($e['mo'], $e['mo_max']) . ' %';
    if ($e['fichiers_max'] > 0 && $e['fichiers'] >= 0.8 * $e['fichiers_max']) return 'fichiers à ' . aled08e_cp_pc($e['fichiers'], $e['fichiers_max']) . ' %';
    return '';
}

/* ---------- le choix du compte d'une commande, au moment de brancher l'hébergement ---------- */
/* L'identifiant du compte, ou WP_Error 'aled08_cp_plein' quand il n'y a plus de place nulle part */
function aled08e_cp_choisir_pour($cid) {
    $impose = (string) get_post_meta((int) $cid, '_aled08_cpanel_compte', true);
    if ($impose !== '') {
        if (!aled08e_cp_compte($impose)) return new WP_Error('aled08_cp', 'Le compte choisi pour cette commande n’existe plus (' . $impose . ') : choisissez-en un autre dans la fiche.');
        return $impose; // choisi par Alex dans la fiche (ou déjà choisi à un passage précédent)
    }
    $clients = aled08e_cp_clients_regles();
    if (!$clients) return 'principal'; // aucun sous-compte réglé : comme avant (avertissement dans l'admin et le bilan)
    $raisons = [];
    foreach ($clients as $id => $cpt) {
        $r = aled08e_cp_refus($id);
        if ($r === '') return $id;
        $raisons[] = $cpt['nom'] . ' : ' . $r;
    }
    return new WP_Error('aled08_cp_plein', 'Plus de place dans les sous-comptes clients (' . implode(' ; ', $raisons) . ').');
}
/* Retenir le compte d'une commande (une fois branché, il ne change plus) */
function aled08e_cp_retenir($cid, $id) {
    update_post_meta((int) $cid, '_aled08_cpanel_compte', (string) $id);
}
/* Plus de place : la commande attend, Alex est prévenu (une fois par jour au plus) */
function aled08e_cp_plein_prevenir($c, $msg) {
    update_option('aled08_cp_plein', ['le' => time(), 'msg' => $msg], false);
    if (!get_transient('aled08_cp_plein_journal_' . $c['id'])) { set_transient('aled08_cp_plein_journal_' . $c['id'], 1, DAY_IN_SECONDS); aled08e_cmd_journal($c['id'], 'Hébergement en attente : ' . $msg); }
    if (get_transient('aled08_cp_plein_mail')) return;
    set_transient('aled08_cp_plein_mail', 1, DAY_IN_SECONDS);
    wp_mail(aled08e_to(), 'Ouvrir un nouveau sous-compte o2switch', "La commande " . $c['ref'] . " attend son hébergement : " . $msg . "\n\nOuvrez un nouveau sous-compte clients chez o2switch (une « Lune » de l’offre Cloud), créez son jeton API, puis ajoutez-le dans les réglages (Les Minis Monstres › Réglages › Sous-comptes clients) et cliquez « Tester ». La commande repart toute seule au passage suivant.\n\n" . aled08e_cmd_admin_url($c['id']), aled08e_mail_headers());
}

/* ---------- le bilan du soir : une ligne par compte, et les alertes ---------- */
function aled08e_cp_bilan() {
    $lignes = []; $alertes = [];
    $comptes = ['principal' => aled08e_cp_principal()] + aled08e_cp_clients_regles();
    foreach ($comptes as $id => $cpt) {
        if (!aled08e_cp_ok($cpt)) continue;
        $e = aled08e_cp_etat($id, true);
        $nom = !empty($cpt['principal']) ? 'Compte principal' : $cpt['nom'];
        if (!$e['joignable']) { $lignes[] = '- ' . $nom . ' : injoignable (' . $e['erreur'] . ')'; if (empty($cpt['principal']) && $cpt['actif']) $alertes[] = 'Le sous-compte « ' . $cpt['nom'] . ' » ne répond pas : les nouveaux sites vont dans les autres. Vérifiez son jeton (Réglages › Sous-comptes clients › Tester).'; continue; }
        $ress = '';
        $haut = array_filter($e['ressources'], function ($x) { return $x['pc'] >= 50; });
        if ($haut) $ress = ', ' . implode(', ', array_map(function ($x) { return $x['nom'] . ' ' . $x['pc'] . ' %'; }, $haut));
        $lignes[] = '- ' . $nom . ' : ' . number_format_i18n($e['mo'] / 1024, 1) . ' Go' . ($e['mo_max'] > 0 ? ' sur ' . number_format_i18n($e['mo_max'] / 1024, 0) . ' Go (' . aled08e_cp_pc($e['mo'], $e['mo_max']) . ' %)' : ' (sans limite)')
            . ($e['fichiers_max'] > 0 ? ', fichiers ' . aled08e_cp_pc($e['fichiers'], $e['fichiers_max']) . ' %' : '') . $ress
            . ', ' . ($e['sites'] === null ? '? sites' : (int) $e['sites'] . ' site' . ((int) $e['sites'] > 1 ? 's' : '')) . ' sur ' . (int) $cpt['plafond'] . (empty($cpt['principal']) && !$cpt['actif'] ? ' (désactivé)' : '') . '.';
        if ($e['mo_max'] > 0 && $e['mo'] > 0.8 * $e['mo_max']) $alertes[] = $nom . ' : disque rempli à ' . aled08e_cp_pc($e['mo'], $e['mo_max']) . ' %.' . (empty($cpt['principal']) ? ' Les nouveaux sites vont ailleurs ; prévoyez un nouveau sous-compte.' : ' Faites le ménage dans les sauvegardes, ou prenez plus de place.');
        if ($e['fichiers_max'] > 0 && $e['fichiers'] > 0.8 * $e['fichiers_max']) $alertes[] = $nom . ' : nombre de fichiers à ' . aled08e_cp_pc($e['fichiers'], $e['fichiers_max']) . ' % de la limite.';
        foreach ($e['ressources'] as $x) if ($x['pc'] >= 80) $alertes[] = $nom . ' : « ' . $x['nom'] . ' » à ' . $x['pc'] . ' % de la limite.';
        if ($e['sites'] !== null && $e['sites'] >= 0.9 * $cpt['plafond']) $alertes[] = $nom . ' : ' . (int) $e['sites'] . ' sites sur ' . (int) $cpt['plafond'] . ($e['sites'] >= $cpt['plafond'] ? ', plafond atteint.' : ', le plafond approche.') . (empty($cpt['principal']) ? ' Ouvrez un nouveau sous-compte clients chez o2switch.' : '');
    }
    if (!aled08e_cp_clients_regles()) $alertes[] = 'Aucun sous-compte clients n’est réglé : les nouveaux sites clients s’installent encore dans le compte de les-minis-monstres.fr. Ouvrez une « Lune » chez o2switch et ajoutez-la dans les réglages (Sous-comptes clients).';
    $p = get_option('aled08_cp_plein');
    if (function_exists('aled08e_tr_bilan_alertes')) $alertes = array_merge($alertes, aled08e_tr_bilan_alertes()); // les transferts arrêtés (includes/transfert.php)
    if (is_array($p) && (int) $p['le'] > time() - DAY_IN_SECONDS) $alertes[] = 'Une commande attend son hébergement : plus de place dans les sous-comptes clients. Ouvrez un nouveau sous-compte chez o2switch. (' . $p['msg'] . ')';
    return ['lignes' => $lignes, 'alertes' => array_values(array_unique($alertes))];
}

/* ---------- les réglages : la liste des sous-comptes clients ---------- */
function aled08e_cp_reglages_html() {
    $l = aled08e_cp_clients();
    echo '<h3>Sous-comptes clients (o2switch Cloud, « Lunes »)</h3>';
    if (!aled08e_cp_clients_regles()) echo '<div class="notice notice-warning inline"><p><strong>Aucun sous-compte clients :</strong> les nouveaux sites clients s’installent encore dans le compte de les-minis-monstres.fr. Un site client piraté pourrait alors lire les fichiers de votre site. Ajoutez un sous-compte ci-dessous.</p></div>';
    echo '<p>Chaque nouveau site client va dans le premier sous-compte actif, joignable, sous son plafond de sites et sous 80 % du disque et des fichiers. Dès qu’un sous-compte est réglé, plus aucun nouveau site client ne va sur le compte principal, sauf si vous le choisissez dans la fiche d’une commande. Les sites déjà en ligne ne bougent pas.</p>';
    echo '<p>Compte principal : plafond de <input type="number" min="1" max="2000" name="cp_plafond_principal" value="' . (int) get_option('aled08_cpanel_plafond_principal', 150) . '" class="small-text"> sites (alerte dans le bilan à 90 %).</p>';
    $lignes = $l + ['nouveau' => ['id' => 'nouveau', 'nom' => '', 'host' => '', 'user' => '', 'main_domain' => '', 'token' => '', 'pass' => '', 'plafond' => 120, 'actif' => true]];
    foreach ($lignes as $id => $x) {
        $nouveau = $id === 'nouveau';
        $p = 'cp_comptes[' . esc_attr($id) . ']';
        echo '<fieldset style="border:1px solid #dcdcde;padding:10px 14px;margin:0 0 12px;max-width:760px"><legend><strong>' . ($nouveau ? 'Ajouter un sous-compte' : esc_html($x['nom'])) . '</strong></legend><table class="form-table" role="presentation" style="margin:0">';
        echo '<tr><th>Nom</th><td><input type="text" name="' . $p . '[nom]" value="' . esc_attr($x['nom']) . '" class="regular-text" placeholder="Clients 1"></td></tr>';
        foreach (['host' => ['Hôte cPanel', 'exemple.o2switch.net'], 'user' => ['Utilisateur cPanel', ''], 'main_domain' => ['Domaine principal du sous-compte', 'clients1.les-minis-monstres.fr']] as $k => $d) echo '<tr><th>' . esc_html($d[0]) . '</th><td><input type="text" name="' . $p . '[' . $k . ']" value="' . esc_attr($x[$k]) . '" class="regular-text" placeholder="' . esc_attr($d[1]) . '" autocomplete="off"></td></tr>';
        foreach (['token' => 'Jeton d’API', 'pass' => 'Ou le mot de passe cPanel'] as $k => $lab) echo '<tr><th>' . esc_html($lab) . '</th><td><input type="password" name="' . $p . '[' . $k . ']" class="regular-text" autocomplete="new-password"><p class="description">' . ($x[$k] !== '' ? 'Enregistré. ' : 'Rien d’enregistré. ') . 'Laissez vide pour ne rien changer.</p></td></tr>';
        echo '<tr><th>Plafond de sites</th><td><input type="number" min="1" max="2000" name="' . $p . '[plafond]" value="' . (int) $x['plafond'] . '" class="small-text"> <label><input type="checkbox" name="' . $p . '[actif]" value="1"' . checked(!empty($x['actif']), true, false) . '> Actif (reçoit de nouveaux sites)</label></td></tr>';
        if (!$nouveau) {
            $e = aled08e_cp_ok($x) ? aled08e_cp_etat($id) : null;
            echo '<tr><th>État</th><td>' . ($e === null ? 'Réglages incomplets.' : ($e['joignable'] ? esc_html(($e['sites'] === null ? '?' : (int) $e['sites']) . ' sites sur ' . (int) $x['plafond'] . ', disque ' . ($e['mo_max'] > 0 ? aled08e_cp_pc($e['mo'], $e['mo_max']) . ' %' : number_format_i18n($e['mo'] / 1024, 1) . ' Go') . ($e['fichiers_max'] > 0 ? ', fichiers ' . aled08e_cp_pc($e['fichiers'], $e['fichiers_max']) . ' %' : '') . '.') : 'Injoignable : ' . esc_html($e['erreur'])))
                . ' <button type="submit" name="tester_compte" value="' . esc_attr($id) . '" class="button">Tester</button> <label style="margin-left:12px"><input type="checkbox" name="' . $p . '[supprimer]" value="1"> Retirer ce sous-compte</label></td></tr>';
        }
        echo '</table></fieldset>';
    }
    echo '<p class="description">Créez le sous-compte et son jeton chez o2switch (voir le guide <code>docs/gestion-du-site.md</code>), puis remplissez une fiche, enregistrez et cliquez « Tester ». Un sous-compte retiré n’efface rien chez o2switch, et les sites déjà installés dessus le restent (leurs commandes ne sont plus pilotées tant qu’il n’est pas remis).</p>';
}
function aled08e_cp_reglages_save($P) {
    if (isset($P['cp_plafond_principal'])) update_option('aled08_cpanel_plafond_principal', max(1, min(2000, (int) $P['cp_plafond_principal'])), false);
    if (!isset($P['cp_comptes']) || !is_array($P['cp_comptes'])) return '';
    $l = get_option('aled08_cpanel_comptes', []); if (!is_array($l)) $l = [];
    foreach ($P['cp_comptes'] as $id => $x) {
        if (!is_array($x)) continue;
        $id = (string) $id;
        if ($id === 'nouveau') {
            if (trim((string) ($x['host'] ?? '')) === '' && trim((string) ($x['user'] ?? '')) === '') continue;
            $id = 'c' . strtolower(wp_generate_password(6, false, false));
            $l[$id] = [];
        } elseif (!isset($l[$id])) continue;
        if (!empty($x['supprimer'])) { unset($l[$id]); delete_transient('aled08_cp_etat_' . $id); delete_transient('aled08_cpanel_session_' . $id); continue; }
        $c = $l[$id];
        $c['nom'] = sanitize_text_field((string) ($x['nom'] ?? '')) ?: 'Clients ' . (count($l));
        foreach (['host', 'main_domain'] as $k) { $v = strtolower(trim((string) ($x[$k] ?? ''))); if ($v === '' || preg_match('/^[a-z0-9.-]{3,190}$/', $v)) $c[$k] = $v; }
        $v = trim((string) ($x['user'] ?? '')); if ($v === '' || preg_match('/^[A-Za-z0-9_]{2,32}$/', $v)) $c['user'] = $v;
        foreach (['token', 'pass'] as $k) { $v = (string) ($x[$k] ?? ''); if (trim($v) !== '' && strlen($v) <= 200) $c[$k] = $k === 'token' ? trim($v) : $v; }
        $c['plafond'] = max(1, min(2000, (int) ($x['plafond'] ?? 120)));
        $c['actif'] = !empty($x['actif']) ? 1 : 0;
        $l[$id] = $c;
        delete_transient('aled08_cp_etat_' . $id);
        delete_transient('aled08_cpanel_session_' . $id); // une connexion neuve avec les nouveaux réglages
    }
    if (count($l) > 20) $l = array_slice($l, 0, 20, true);
    if (get_option('aled08_cpanel_comptes', null) === null) add_option('aled08_cpanel_comptes', $l, '', false);
    else update_option('aled08_cpanel_comptes', $l, false);
    // le test d'un sous-compte
    if (!empty($P['tester_compte'])) {
        $id = sanitize_key((string) $P['tester_compte']);
        $cpt = aled08e_cp_compte($id);
        if (!$cpt || !empty($cpt['principal'])) return 'Erreur : sous-compte inconnu.';
        if (!aled08e_cp_ok($cpt)) return 'Erreur : réglages incomplets (hôte, utilisateur, domaine principal et jeton ou mot de passe).';
        delete_transient('aled08_cpanel_session_' . $id);
        $g = aled08e_cp_entrer($id);
        $t = aled08e_hb_cpanel_test();
        $e = aled08e_cp_etat($id, true);
        return is_wp_error($t) ? 'Erreur : ' . $t->get_error_message() : $t . ($e['joignable'] && $e['sites'] !== null ? ', ' . (int) $e['sites'] . ' sites sur ' . (int) $cpt['plafond'] : '') . ' (' . $cpt['nom'] . ').';
    }
    return '';
}

/* ---------- pour vérifier sans secret : l'état de chaque compte (administrateur) ---------- */
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/atelier/hebergement', ['methods' => 'GET', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function () {
        $out = [];
        foreach (['principal' => aled08e_cp_principal()] + aled08e_cp_clients() as $id => $cpt) {
            $e = aled08e_cp_ok($cpt) ? aled08e_cp_etat($id, true) : ['joignable' => false, 'erreur' => 'réglages incomplets'];
            $out[] = ['id' => $id, 'nom' => $cpt['nom'], 'hote' => $cpt['host'], 'utilisateur' => $cpt['user'], 'domaine_principal' => $cpt['main_domain'], 'acces' => $cpt['token'] !== '' ? 'jeton' : ($cpt['pass'] !== '' ? 'mot de passe' : 'aucun'),
                'actif' => (bool) $cpt['actif'], 'plafond' => (int) $cpt['plafond'], 'etat' => $e, 'commandes' => aled08e_cp_sites_commandes($id), 'refus' => empty($cpt['principal']) ? aled08e_cp_refus($id) : ''];
        }
        return new WP_REST_Response(['comptes' => $out, 'sous_comptes_regles' => count(aled08e_cp_clients_regles())], 200);
    }]);
});

/* ---------- La fiche de la commande : le compte du site ---------- */
function aled08e_cp_fiche_html($cid, $c, $s) {
    if (!$c['domaine'] || in_array($s, ['annulee'], true)) return;
    $clients = aled08e_cp_clients();
    if (!aled08e_cpanel_ok() && !$clients) return;
    $choisi = (string) get_post_meta($cid, '_aled08_cpanel_compte', true);
    $branche = get_post_meta($cid, '_aled08_cpanel_branche', true) || in_array($s, ['hebergement', 'ssl', 'pret', 'en_creation', 'en_ligne'], true); // déjà rattaché : le compte ne change plus
    echo '<div class="aled08-prov"><strong>Compte o2switch du site</strong><br>';
    if ($branche || $s === 'en_ligne') {
        echo esc_html(aled08e_cp_libelle(aled08e_cp_de_commande($cid))) . ($choisi === '' ? ' (commande d’avant les sous-comptes)' : '') . '.</div>';
        return;
    }
    if (!aled08e_cp_clients_regles()) echo '<em>Aucun sous-compte clients réglé : ce site ira dans le compte de les-minis-monstres.fr (Réglages › Sous-comptes clients).</em><br>';
    echo $choisi !== '' ? 'Choisi : ' . esc_html(aled08e_cp_libelle($choisi)) . '.' : 'Choix automatique au branchement : le premier sous-compte actif qui a de la place.';
    echo '</div>';
    $opt = '<p><select name="cp_compte"><option value="">Automatique</option>';
    foreach (['principal' => aled08e_cp_principal()] + $clients as $id => $cpt) {
        if (!aled08e_cp_ok($cpt)) continue;
        $opt .= '<option value="' . esc_attr($id) . '"' . selected($choisi, $id, false) . '>' . esc_html(!empty($cpt['principal']) ? 'Compte principal (les-minis-monstres.fr)' : $cpt['nom'] . (!$cpt['actif'] ? ' (désactivé)' : '')) . '</option>';
    }
    $opt .= '</select></p>';
    echo aled08e_cmd_bouton($cid, 'cpanel_compte', 'Imposer ce compte', 'button', '', $opt);
}
function aled08e_cp_fiche_save($cid, $valeur) {
    if (get_post_meta($cid, '_aled08_cpanel_branche', true) || in_array((aled08e_cmd_get($cid) ?: [])['statut'] ?? '', ['hebergement', 'ssl', 'pret', 'en_creation', 'en_ligne'], true)) return new WP_Error('aled08_cp', 'Le site est déjà branché sur son compte : il ne change pas de compte ici.');
    $valeur = sanitize_key((string) $valeur);
    if ($valeur === '') { delete_post_meta($cid, '_aled08_cpanel_compte'); aled08e_cmd_journal($cid, 'Compte o2switch : choix automatique.'); return 'Compte o2switch : choix automatique au branchement.'; }
    if (!aled08e_cp_compte($valeur)) return new WP_Error('aled08_cp', 'Compte inconnu.');
    aled08e_cp_retenir($cid, $valeur);
    aled08e_cmd_journal($cid, 'Compte o2switch imposé : ' . aled08e_cp_libelle($valeur) . '.');
    return 'Compte o2switch imposé : ' . aled08e_cp_libelle($valeur) . '.';
}
