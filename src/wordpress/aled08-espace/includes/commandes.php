<?php
/**
 * Les Minis Monstres Espace client : les commandes passées sur /commander/.
 *  - type de contenu privé « aled08_commande » (référence ALED-AAAA-NNNN, métas _aled08_*)
 *  - montants recalculés côté serveur depuis data.json (le navigateur ne fait jamais foi)
 *  - traitement du formulaire POST (anti-robot, validation stricte, compte client, e-mails, Stripe ou attente)
 *  - changements de statut et e-mails qui vont avec, rappel quotidien des noms de domaine à réserver
 */
defined('ABSPATH') || exit;

/* Statuts d'une commande et du nom de domaine */
function aled08e_cmd_statuts() {
    return [
        'attente_paiement' => ['En attente de paiement', 'st-new'],
        'payee' => ['Payée', 'st-doing'],
        'domaine_commande' => ['Nom de domaine en cours d’attribution', 'st-doing'],
        'domaine_attribue' => ['Nom de domaine attribué', 'st-doing'],
        'hebergement' => ['Hébergement en préparation', 'st-doing'],
        'ssl' => ['Certificat SSL en cours', 'st-doing'],
        'pret' => ['Prêt : création du site', 'st-doing'],
        'en_creation' => ['En création', 'st-doing'],
        'en_ligne' => ['En ligne', 'st-done'],
        'annulee' => ['Annulée', 'esp-st-off'],
    ];
}
/* Statuts d'une commande payée et vivante (tout sauf attente de paiement et annulée) */
function aled08e_cmd_statuts_payes($avec_en_ligne = true) {
    $l = ['payee', 'domaine_commande', 'domaine_attribue', 'hebergement', 'ssl', 'pret', 'en_creation'];
    if ($avec_en_ligne) $l[] = 'en_ligne';
    return $l;
}
/* Statuts « en cours de mise en ligne ou de création » (après paiement, avant la mise en ligne) */
function aled08e_cmd_statuts_en_cours() { return aled08e_cmd_statuts_payes(false); }
function aled08e_cmd_domaine_statuts() {
    return ['a_reserver' => 'À réserver', 'reserve' => 'Réservé', 'en_ligne' => 'En ligne', 'client' => 'Au client (il l’a déjà)'];
}

/* =========================================================================
 *  Type de contenu « Commande » (privé, pas de création à la main)
 * ========================================================================= */
add_action('init', function () {
    register_post_type(ALED08E_CPT_CMD, [
        'labels' => [
            'name' => 'Commandes', 'singular_name' => 'Commande', 'menu_name' => 'Commandes', 'all_items' => 'Commandes',
            'edit_item' => 'Commande', 'view_item' => 'Voir la commande', 'search_items' => 'Chercher une commande',
            'not_found' => 'Aucune commande pour le moment. Les commandes passées sur la page /commander/ arrivent ici.', 'not_found_in_trash' => 'Aucune commande dans la corbeille.',
        ],
        'public' => false,
        'show_ui' => true,
        'show_in_menu' => 'aled08',
        'show_in_rest' => false,
        'supports' => ['title'],
        'capability_type' => 'post',
        'capabilities' => aled08e_cpt_caps(),
        'map_meta_cap' => true,
    ]);
}, 9);

/* Les commandes et les demandes (coordonnées, identifiants Stripe) ne se voient et ne se modifient qu'avec manage_options :
 * un éditeur ou un auteur WordPress n'y a pas accès. Rien n'est créé à la main. */
function aled08e_cpt_caps() {
    $caps = ['create_posts' => 'do_not_allow'];
    foreach (['edit_posts', 'edit_others_posts', 'edit_published_posts', 'edit_private_posts', 'publish_posts', 'read_private_posts', 'delete_posts', 'delete_others_posts', 'delete_published_posts', 'delete_private_posts'] as $cap) {
        $caps[$cap] = 'manage_options';
    }
    return $caps;
}

/* « un mois », « 2 mois » */
function aled08e_mois_txt($n) {
    $n = (int) $n;
    return $n === 1 ? 'un mois' : $n . ' mois';
}

/* Référence ALED-AAAA-NNNN : compteur dans une option, remis à zéro chaque année.
 * Appelée une fois la commande créée, et revérifiée : deux commandes au même instant ne partagent pas une référence. */
function aled08e_cmd_reference() {
    $annee = (int) wp_date('Y');
    $essais = 0;
    do {
        $c = get_option('aled08_commande_compteur', []);
        if (!is_array($c) || (int) ($c['annee'] ?? 0) !== $annee) $c = ['annee' => $annee, 'n' => 0];
        $c['n'] = (int) $c['n'] + 1;
        update_option('aled08_commande_compteur', $c, false);
        $ref = sprintf('ALED-%d-%04d', $annee, $c['n']);
    } while (aled08e_cmd_by_ref($ref) && ++$essais < 20);
    return $ref;
}

/* =========================================================================
 *  Montants (le serveur fait foi)
 *  $cfg : type, forfait, periode (mois|annee), lissage (0, ou nombre de mensualités : 6 ou 12), options (tableau d'ids)
 * ========================================================================= */
function aled08e_cmd_forfait_existe($id) {
    if (aled08e_est_seule($id)) return true;
    foreach (aled08e_data()['forfaits'] as $f) if ($f['id'] === $id) return true;
    return false;
}
/* Paiement du site en plusieurs fois : 6 ou 12 (« oui » des anciens liens = 12), sinon 0 */
function aled08e_cmd_lissage_n($v) {
    $n = $v === 'oui' ? 12 : (int) $v;
    $ok = (array) (aled08e_data()['lissageDurees'] ?? [6, 12]);
    return in_array($n, array_map('intval', $ok), true) ? $n : 0;
}
/* Pages en plus : au-delà des pages comprises, un prix par page, payé une fois (borné à pagesPlusMax) */
function aled08e_cmd_pages_plus($v) {
    $max = (int) (aled08e_data()['creation']['pagesPlusMax'] ?? 40);
    return max(0, min($max, (int) $v));
}
function aled08e_cmd_page_prix() { return (float) (aled08e_data()['creation']['pagePlus'] ?? 10); }
function aled08e_cmd_pages_plus_txt($n) { $n = (int) $n; return $n . ($n > 1 ? ' pages en plus' : ' page en plus'); }
/* Codes promo (l'ancienne « offre événement », retirée du site le 17 novembre 2026) : les codes valables se règlent dans
 * les réglages de l'extension, la remise en % sur la création. Aucun code par défaut. */
function aled08e_codes_evenement() {
    $v = get_option('aled08_codes_evenement', '');
    return array_values(array_filter(array_map('aled08e_clean_code', preg_split('/[\s,;]+/', (string) $v))));
}
function aled08e_code_evenement_ok($code) {
    $c = aled08e_clean_code($code);
    if ($c === '') return false;
    // une date de fin (data.json « evenement.fin », par exemple 2027-01-31 pour le flyer LANCEMENT50) : le code ne marche plus le lendemain
    $fin = (string) (aled08e_data()['evenement']['fin'] ?? '');
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $fin) && wp_date('Y-m-d') > $fin) return false;
    $codes = array_merge(aled08e_codes_evenement(), array_map('aled08e_clean_code', (array) (aled08e_data()['evenement']['codes'] ?? [])));
    return in_array($c, $codes, true);
}
function aled08e_remise_evenement() { return max(0, min(90, (int) (aled08e_data()['evenement']['remise'] ?? 20))); }
/* Vérification d'un code depuis le configurateur et la page Commander (20 essais par heure et par adresse IP) */
function aled08e_code_evenement_ajax() {
    $ip = isset($_SERVER['REMOTE_ADDR']) ? sanitize_text_field(wp_unslash($_SERVER['REMOTE_ADDR'])) : '0';
    $k = 'aled08_code_ev_' . md5($ip);
    $n = (int) get_transient($k);
    if ($n >= 20) wp_send_json_error(['message' => 'Trop d’essais. Réessayez dans une heure.'], 429);
    set_transient($k, $n + 1, HOUR_IN_SECONDS);
    $code = wp_unslash($_GET['code'] ?? '');
    // le code du gagnant du jeu-concours (GAGNANT-…) : seulement avec son compte, une fois, dans les 30 jours (includes/concours.php)
    if (function_exists('aled08e_concours_lot') && aled08e_concours_lot($code)) {
        $refus = aled08e_concours_lot_refus($code, get_current_user_id());
        if ($refus !== '') wp_send_json_error(['message' => $refus]);
        wp_send_json_success(['type' => 'lot', 'remise' => 100, 'sur' => 'site']);
    }
    // une seule case pour le code promo et le code de parrainage : on dit seulement de quel genre il est (jamais à qui il appartient)
    if (aled08e_code_evenement_ok($code)) wp_send_json_success(['type' => 'promo', 'remise' => aled08e_remise_evenement()]);
    // le code personnel d'un mail de prospection (MAIL10-7KQ2) : sa remise, sur la création seulement, pendant 30 jours après l'envoi
    if (function_exists('aled08e_px_code_ok') && ($pxid = aled08e_px_code_ok($code))) wp_send_json_success(['type' => 'mail', 'remise' => aled08e_px_remise_de($pxid), 'sur' => 'creation']); // la remise de son mail (test des remises)
    // le parrainage est retiré (19 novembre 2026) : un ancien code de parrainage n'est plus reconnu
    // le code de parrainage d'un client : 6 mois de forfait Mini offerts au filleul et au parrain (includes/parrainage.php)
    $pp = aled08e_user_by_code(aled08e_clean_code($code));
    if ($pp) {
        if (is_user_logged_in() && (int) $pp->ID === get_current_user_id()) wp_send_json_error(['message' => 'C’est votre propre code de parrainage : donnez-le à vos proches !']);
        wp_send_json_success(['type' => 'parrain', 'mois' => (int) (aled08e_data()['parrainageMois'] ?? 3)]);
    }
    wp_send_json_error(['message' => 'Code inconnu.']);
}
add_action('wp_ajax_aled08e_code_evenement', 'aled08e_code_evenement_ajax');
add_action('wp_ajax_nopriv_aled08e_code_evenement', 'aled08e_code_evenement_ajax');

/* Le prix du nom de domaine que nous achetons et mettons en place pour le client (payé une fois, à la commande).
 * 0 s'il garde le sien, en création seule, pour un transfert, pour le lot du jeu-concours, ou avec le Site Ultra (offert). */
function aled08e_cmd_domaine_prix($cfg) {
    if (!empty($cfg['domaine_mien']) || aled08e_est_seule($cfg['forfait'] ?? '') || ($cfg['type'] ?? '') === 'transfert') return 0.0;
    if (($cfg['remise_sur'] ?? '') === 'site') return 0.0;
    $t = aled08e_type($cfg['type'] ?? '');
    if (!$t || !empty($t['domaineOffert'])) return 0.0;
    return (float) (aled08e_data()['domaineCreation'] ?? 0);
}
function aled08e_cmd_montants($cfg) {
    $D = aled08e_data();
    $type = aled08e_type($cfg['type'] ?? '');
    $f = aled08e_forfait($cfg['forfait'] ?? '');
    $annee = ($cfg['periode'] ?? 'mois') === 'annee';
    $mult = $annee ? max(1, 12 - (int) $D['moisOfferts']) : 1; // à l'année : 10 mois payés
    $creation = (float) ($type ? $type['price'] : 0);
    $acompte = round($creation * (int) $D['acompte'] / 100, 2);
    $solde = round($creation - $acompte, 2);
    $mensuelForfait = (float) $f['month'] * $mult;
    // le nom de domaine fourni par nous : supplément par mois (data.json domainePrix ; 0 depuis le 6 décembre 2026, il est compris dans le forfait)
    $domaineMensuel = ((float) $f['month'] > 0 && empty($cfg['domaine_mien']) && !aled08e_est_seule($cfg['forfait'] ?? '')) ? (float) ($D['domainePrix'] ?? 0) * $mult : 0.0;
    $mensuelForfait += $domaineMensuel;
    // le nom de domaine acheté et mis en place par nous (Alex, 6 décembre 2026) : achat, réglages, liaison avec notre serveur
    // et https, payé une fois à la commande (data.json domaineCreation, 50 €), offert avec le Site Ultra (types[].domaineOffert).
    // Rien si le client garde son nom de domaine, en création seule, pour un transfert ou pour le lot du jeu-concours.
    $domaineUneFois = aled08e_cmd_domaine_prix($cfg);
    $mensuelOptions = 0.0;
    $ponctuel = 0.0;
    foreach ((array) ($cfg['options'] ?? []) as $oid) {
        $o = aled08e_option($oid);
        if (!$o) continue;
        $mensuelOptions += (float) $o['month'] * $mult;
        $ponctuel += (float) $o['once'];
    }
    $pagesPlus = aled08e_cmd_pages_plus($cfg['pages_plus'] ?? 0);
    $ponctuel += $pagesPlus * aled08e_cmd_page_prix();
    // code événement : la remise porte sur la création (le site et ce qui se paie une fois), pas sur la formule
    // remise_sur 'creation' (le code personnel d'un mail de prospection) : seulement le prix de création du site
    $lot = ($cfg['remise_sur'] ?? '') === 'site'; // le lot du jeu-concours : le Site Starter offert (avec le Site Ultra, la différence reste à payer)
    $remise = max(0, min($lot ? 100 : 90, (int) ($cfg['remise'] ?? 0)));
    if ($remise && $lot) {
        $ess = aled08e_type('une-page');
        $base = $ess ? min($creation, (float) $ess['price']) : $creation;
        $creation = round($creation - $base * $remise / 100, 2);
        $acompte = round($creation * (int) $D['acompte'] / 100, 2);
        $solde = round($creation - $acompte, 2);
    } elseif ($remise) {
        $creation = round($creation * (100 - $remise) / 100, 2);
        if (($cfg['remise_sur'] ?? '') !== 'creation') $ponctuel = round($ponctuel * (100 - $remise) / 100, 2);
        $acompte = round($creation * (int) $D['acompte'] / 100, 2);
        $solde = round($creation - $acompte, 2);
    }
    // À la commande : l'acompte (25 %) et les options ponctuelles. À la réception du site : le reste,
    // en une fois ou en 6 / 12 fois sans frais (engagement le temps de payer), et le forfait démarre.
    $nb = (int) ($cfg['lissage'] ?? 0);
    $lissage = $nb > 0;
    $mensualite = $lissage ? floor($solde / $nb * 100) / 100 : 0.0; // arrondi au centime inférieur : jamais plus que le reste dû
    $totalJour = $acompte + $ponctuel + $domaineUneFois;
    return [
        'creation' => $creation,
        'acompte' => $acompte,
        'solde' => $solde,
        'mensuel_forfait' => $mensuelForfait,
        'domaine_mensuel' => $domaineMensuel,
        'domaine_une_fois' => $domaineUneFois,
        'mensuel_options' => $mensuelOptions,
        'options_ponctuel' => $ponctuel,
        'pages_plus' => $pagesPlus,
        'lissage_mensualite' => $lissage ? $mensualite : 0.0,
        'lissage_total_echeances' => $lissage ? $nb : 0,
        'total_jour' => round($totalJour, 2),
        'remise' => $remise,
    ];
}

/* =========================================================================
 *  Lecture d'une commande
 * ========================================================================= */
function aled08e_cmd_get($id) {
    $p = get_post($id);
    if (!$p || $p->post_type !== ALED08E_CPT_CMD) return null;
    $g = function ($k, $def = '') use ($id) {
        $v = get_post_meta($id, '_aled08_' . $k, true);
        return ($v === '' || $v === false || $v === null) ? $def : $v;
    };
    $m = $g('montants', []);
    $m = (is_array($m) ? $m : []) + ['creation' => 0, 'acompte' => 0, 'solde' => 0, 'mensuel_forfait' => 0, 'mensuel_options' => 0, 'options_ponctuel' => 0, 'domaine_une_fois' => 0, 'lissage_mensualite' => 0, 'lissage_total_echeances' => 0, 'total_jour' => 0];
    $out = [
        'id' => (int) $id, 'ref' => (string) $g('ref', '#' . $id), 'date' => $p->post_date, 'post' => $p,
        'type' => (string) $g('type'), 'forfait' => (string) $g('forfait'), 'periode' => (string) $g('periode', 'mois'),
        'lissage' => (int) $g('lissage', 0), 'options' => array_values((array) $g('options', [])), 'pages_plus' => (int) $g('pages_plus', 0),
        'domaine' => (string) $g('domaine'), 'domaine_mien' => (int) $g('domaine_mien', 0), 'domaine_statut' => (string) $g('domaine_statut', 'a_reserver'),
        'statut' => (string) $g('statut', 'attente_paiement'), 'montants' => $m,
        'message' => (string) $g('message'), 'parrain' => (string) $g('parrain'), 'user' => (int) $g('user', $p->post_author),
        'code_evenement' => (string) $g('code_evenement'), 'remise' => (int) $g('remise', 0), 'remise_sur' => (string) $g('remise_sur'),
        'stripe_session' => (string) $g('stripe_session'), 'stripe_customer' => (string) $g('stripe_customer'), 'stripe_subscription' => (string) $g('stripe_subscription'),
        'stripe_lissage_item' => (string) $g('stripe_lissage_item'), 'lissage_paye' => (int) $g('lissage_paye', 0), 'solde_paye' => (int) $g('solde_paye', 0), 'solde_session' => (string) $g('solde_session'),
        'paiement_en_cours' => (int) $g('paiement_en_cours', 0), 'reception_payee' => (int) $g('reception_payee', 0), 'solde_fois' => (int) $g('solde_fois', 0),
        'journal' => array_values((array) $g('journal', [])),
    ];
    foreach (['prenom', 'nom', 'entreprise', 'adresse', 'code_postal', 'ville', 'telephone', 'email'] as $k) $out[$k] = (string) $g($k);
    return $out;
}
function aled08e_cmd_liste($args = []) {
    $posts = get_posts(array_merge(['post_type' => ALED08E_CPT_CMD, 'post_status' => 'private', 'numberposts' => 200, 'orderby' => 'date', 'order' => 'DESC'], $args));
    $out = [];
    foreach ($posts as $p) { $c = aled08e_cmd_get($p->ID); if ($c) $out[] = $c; }
    return $out;
}
function aled08e_cmd_user_commandes($uid) {
    return $uid ? aled08e_cmd_liste(['author' => (int) $uid]) : [];
}
function aled08e_cmd_par_statut($statuts) {
    return aled08e_cmd_liste(['meta_query' => [['key' => '_aled08_statut', 'value' => (array) $statuts, 'compare' => 'IN']]]);
}
function aled08e_cmd_par_meta($k, $v) {
    $l = aled08e_cmd_liste(['numberposts' => 1, 'meta_key' => '_aled08_' . $k, 'meta_value' => $v]);
    return $l ? $l[0] : null;
}
function aled08e_cmd_by_ref($ref) { return aled08e_cmd_par_meta('ref', $ref); }
/* Commandes passées avec cette adresse e-mail depuis $depuis secondes */
function aled08e_cmd_recentes_email($email, $depuis) {
    $out = [];
    foreach (aled08e_cmd_liste(['numberposts' => 20, 'meta_key' => '_aled08_email', 'meta_value' => $email]) as $c) {
        if (strtotime(get_gmt_from_date($c['date']) . ' UTC') >= time() - $depuis) $out[] = $c;
    }
    return $out;
}
/* Même configuration (type, forfait, période, lissage, options, nom de domaine) ? */
function aled08e_cmd_meme_config($c, $cfg) {
    $a = [(int) ($c['pages_plus'] ?? 0), $c['type'], $c['forfait'], $c['periode'], (int) $c['lissage'], array_values((array) $c['options']), $c['domaine'], (int) $c['domaine_mien']];
    $b = [(int) ($cfg['pages_plus'] ?? 0), $cfg['type'], $cfg['forfait'], $cfg['periode'], (int) ($cfg['lissage'] ?? 0), array_values((array) $cfg['options']), $cfg['domaine'], !empty($cfg['domaine_mien']) ? 1 : 0];
    return $a === $b;
}

function aled08e_cmd_journal($id, $texte) {
    $j = get_post_meta($id, '_aled08_journal', true);
    $j = is_array($j) ? $j : [];
    $j[] = ['date' => current_time('mysql'), 'texte' => mb_substr((string) $texte, 0, 400)];
    update_post_meta($id, '_aled08_journal', array_slice($j, -100));
}
function aled08e_cmd_nom($c) { return trim($c['prenom'] . ' ' . $c['nom']) . ($c['entreprise'] ? ' (' . $c['entreprise'] . ')' : ''); }
function aled08e_cmd_admin_url($id) { return admin_url('post.php?post=' . (int) $id . '&action=edit'); }
function aled08e_cmd_delai_type($c) { $t = aled08e_type($c['type']); return $t ? $t['delai'] : ''; }

/* Récapitulatif en texte brut (e-mails) */
function aled08e_cmd_recap_txt($c) {
    $D = aled08e_data();
    $m = $c['montants'];
    $type = aled08e_type($c['type']);
    $f = aled08e_forfait($c['forfait']);
    $annee = $c['periode'] === 'annee';
    $per = $annee ? 'par an' : 'par mois';
    $opts = [];
    foreach ($c['options'] as $oid) {
        $o = aled08e_option($oid);
        if ($o) $opts[] = $o['name'] . ', ' . ($o['once'] ? aled08e_euro_txt($o['once']) . ' une fois' : aled08e_euro_txt($annee ? $o['month'] * max(1, 12 - (int) $D['moisOfferts']) : $o['month']) . ' ' . $per);
    }
    if (!empty($c['pages_plus'])) $opts[] = aled08e_cmd_pages_plus_txt($c['pages_plus']) . ', ' . aled08e_euro_txt($c['pages_plus'] * aled08e_cmd_page_prix()) . ' une fois';
    if (!$c['domaine']) $dom = 'à choisir ensemble';
    elseif ($c['domaine_mien']) $dom = $c['domaine'] . ' (le client l’a déjà)';
    else $dom = $c['domaine'] . ' (à réserver au nom du client, ' . ((float) $m['domaine_une_fois'] > 0 ? 'achat et mise en place : ' . aled08e_euro_txt($m['domaine_une_fois']) . ' une fois' : 'offert') . ')';
    if ((float) $m['solde'] <= 0) $pay = 'la création en entier à la commande, en une fois, ou en 3 ou 4 fois avec Alma ou Klarna sur la page de paiement' . (aled08e_est_seule($c['forfait']) ? '' : ' ; l’abonnement démarre à la mise en ligne du site');
    else $pay = 'acompte de ' . aled08e_euro_txt($m['acompte']) . ' à la commande, puis à la réception du site : '
        . ($c['lissage'] ? 'le reste en ' . (int) $m['lissage_total_echeances'] . ' fois sans frais, ' . aled08e_euro_txt($m['lissage_mensualite']) . ' par mois (engagement de ' . (int) $m['lissage_total_echeances'] . ' mois)' . (aled08e_est_seule($c['forfait']) ? '' : ', avec l’abonnement') : 'le reste en une fois, ' . aled08e_euro_txt($m['solde']) . (aled08e_est_seule($c['forfait']) ? '' : ', et l’abonnement démarre'));
    return 'Référence : ' . $c['ref'] . "\n"
        . 'Site : ' . ($type ? $type['label'] : $c['type']) . ', création ' . aled08e_euro_txt($m['creation']) . ($type ? ' (délai habituel : ' . $type['delai'] . ')' : '') . "\n"
        . 'Nom de domaine : ' . $dom . "\n"
        . (aled08e_est_seule($c['forfait']) ? "Formule : création seule, sans abonnement (le code du site est remis au client)\n" : 'Abonnement : ' . aled08e_euro_txt($m['mensuel_forfait']) . ' ' . $per . ($annee ? ' (' . (int) $D['moisOfferts'] . ' mois offerts)' : '') . "\n")
        . 'Options et extras : ' . ($opts ? implode(' ; ', $opts) : 'aucun') . "\n"
        . 'Paiement de la création : ' . $pay . "\n"
        . 'Montant du jour de la commande : ' . aled08e_euro_txt($m['total_jour']) . "\n";
}
function aled08e_cmd_titulaire_txt($c) {
    return aled08e_cmd_nom($c) . "\n" . $c['adresse'] . "\n" . $c['code_postal'] . ' ' . $c['ville'] . "\n" . $c['email'] . "\n" . $c['telephone'];
}

/* =========================================================================
 *  Nom de domaine : nettoyage, forme, vérification RDAP côté serveur (cache 10 min)
 * ========================================================================= */
function aled08e_cmd_nettoyer_domaine($v) {
    $v = strtolower(trim(remove_accents((string) $v)));
    $v = preg_replace('#^https?://#', '', $v);
    $v = preg_replace('#^www\.#', '', $v);
    $v = preg_replace('#[/?\#].*$#', '', $v);
    $v = preg_replace('/\s+/', '', $v);
    return substr($v, 0, 253);
}
function aled08e_cmd_domaine_valide($d) {
    return (bool) preg_match('/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/', $d);
}
/* Retour : libre | pris | inconnu (extension non vérifiable ou service injoignable : on ne bloque pas) */
function aled08e_rdap_statut($domaine) {
    $key = 'aled08_rdap_' . md5($domaine);
    $cache = get_transient($key);
    if ($cache) return $cache;
    $tld = substr(strrchr($domaine, '.'), 1);
    $bases = [
        'fr' => 'https://rdap.nic.fr/domain/',
        'com' => 'https://rdap.verisign.com/com/v1/domain/',
        'net' => 'https://rdap.verisign.com/net/v1/domain/',
        'org' => 'https://rdap.publicinterestregistry.org/rdap/domain/',
        'info' => 'https://rdap.identitydigital.services/rdap/domain/',
        'pro' => 'https://rdap.identitydigital.services/rdap/domain/',
    ];
    if (!isset($bases[$tld])) {
        // le .be et le .lu n'ont pas de service RDAP public : on demande à OVH si le nom est commandable (Alex, 29 novembre 2026)
        $res = in_array($tld, ['be', 'lu', 'eu'], true) && function_exists('aled08e_ovh_domaine_libre') ? aled08e_ovh_domaine_libre($domaine) : 'inconnu';
        if ($res !== 'inconnu') set_transient($key, $res, 10 * MINUTE_IN_SECONDS);
        return $res;
    }
    $r = wp_remote_get($bases[$tld] . rawurlencode($domaine), ['timeout' => 8, 'headers' => ['Accept' => 'application/rdap+json']]);
    if (is_wp_error($r)) return 'inconnu';
    $code = (int) wp_remote_retrieve_response_code($r);
    $res = $code === 404 ? 'libre' : ($code >= 200 && $code < 300 ? 'pris' : 'inconnu');
    if ($res !== 'inconnu') set_transient($key, $res, 10 * MINUTE_IN_SECONDS);
    return $res;
}

/* La vérification d'un nom pour le formulaire « Votre nom de domaine » (Alex, 29 novembre 2026 : « donner plus de choix,
 * autant qu'on peut vérifier ») : pour les extensions sans service public (.be, .lu, .eu), le site demande à OVH.
 * Publique, limitée à 30 questions par 10 minutes et par visiteur ; ne renvoie que libre, pris ou inconnu. */
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/domaine-libre', ['methods' => 'GET', 'permission_callback' => '__return_true', 'callback' => function (WP_REST_Request $r) {
        $d = aled08e_cmd_nettoyer_domaine((string) $r->get_param('d'));
        if (!aled08e_cmd_domaine_valide($d) || !preg_match('/\.(fr|com|be|lu|eu|net|org|info|pro)$/', $d)) return new WP_REST_Response(['statut' => 'inconnu'], 200);
        $ip = md5((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
        $n = (int) get_transient('aled08_dom_q_' . $ip);
        if ($n >= 30) return new WP_REST_Response(['statut' => 'inconnu'], 200);
        set_transient('aled08_dom_q_' . $ip, $n + 1, 10 * MINUTE_IN_SECONDS);
        return new WP_REST_Response(['statut' => aled08e_rdap_statut($d)], 200);
    }]);
});

/* Adresse de retour vers /commander/ avec la configuration conservée */
function aled08e_cmd_url_commander($cfg, $extra = []) {
    $q = $extra + [
        'type' => $cfg['type'] ?? '', 'forfait' => $cfg['forfait'] ?? '', 'periode' => $cfg['periode'] ?? '',
        'lissage' => !empty($cfg['lissage']) ? (string) (int) $cfg['lissage'] : '', 'domaine' => $cfg['domaine'] ?? '',
        'domaine_statut' => !empty($cfg['domaine_mien']) ? 'mien' : '', 'options' => implode(',', (array) ($cfg['options'] ?? [])), 'pages_plus' => !empty($cfg['pages_plus']) ? (string) (int) $cfg['pages_plus'] : '', 'parrain' => $cfg['parrain'] ?? '', 'code' => $cfg['code_evenement'] ?? '',
    ];
    $q = array_filter($q, function ($v) { return (string) $v !== ''; });
    // le transfert a sa propre page : on y revient avec le message d'erreur
    if (($cfg['type'] ?? '') === 'transfert') return home_url('/transfert-de-site/') . (isset($extra['erreur']) ? '?erreur=' . rawurlencode((string) $extra['erreur']) : '') . '#commander-transfert';
    return home_url('/commander/') . ($q ? '?' . http_build_query($q, '', '&', PHP_QUERY_RFC3986) : '');
}
function aled08e_cmd_redirect_erreur($code, $cfg) {
    wp_safe_redirect(aled08e_cmd_url_commander($cfg, ['erreur' => $code]), 303);
    exit;
}
/* Après l'enregistrement : page de paiement Stripe si configuré, sinon confirmation « en attente » (lien envoyé à la main).
 * En cas d'erreur Stripe, retour sur /commander/?erreur=paiement : la commande reste en attente et un nouvel envoi la reprend. */
function aled08e_cmd_vers_paiement($pid, $ref, $cfg) {
    if (aled08e_stripe_ready()) {
        $url = aled08e_stripe_checkout($pid);
        if (is_wp_error($url)) {
            aled08e_cmd_journal($pid, 'Paiement Stripe impossible : ' . $url->get_error_message());
            aled08e_cmd_redirect_erreur('paiement', $cfg);
        }
        wp_redirect($url, 303); // phpcs:ignore WordPress.Security.SafeRedirect -- page de paiement Stripe
        exit;
    }
    wp_safe_redirect(home_url('/commande-confirmee/?ref=' . rawurlencode($ref) . '&attente=1'), 303);
    exit;
}

/* =========================================================================
 *  Traitement du formulaire de /commander/ (POST aled08_order=1)
 * ========================================================================= */
add_action('template_redirect', 'aled08e_cmd_traiter_post', 1);
function aled08e_cmd_traiter_post() {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || empty($_POST['aled08_order'])) return;
    $P = wp_unslash($_POST);
    $get = function ($k, $max = 200) use ($P) {
        $v = $P[$k] ?? '';
        if (is_array($v)) return '';
        return mb_substr(trim(preg_replace('/[\r\n\t]+/', ' ', wp_strip_all_tags((string) $v))), 0, $max);
    };
    $optionsIn = $P['options'] ?? [];
    if (!is_array($optionsIn)) $optionsIn = explode(',', (string) $optionsIn);
    $options = [];
    foreach ($optionsIn as $o) { $o = sanitize_key($o); $oo = $o !== '' ? aled08e_option($o) : null; if ($oo && empty($oo['retire']) && ($oo['quand'] ?? '') !== 'espace') $options[] = $o; } // pas d'option retirée, ni le Pack SEO (il se prend dans l'espace client)
    // options réservées à certains types de site (stock, comptes clients : boutique seulement)
    $typeIn = sanitize_key($get('type', 30));
    $options = array_values(array_filter($options, function ($oid) use ($typeIn) { $o = aled08e_option($oid); return $o && (empty($o['types']) || in_array($typeIn, (array) $o['types'], true)); }));
    $cfg = [
        'type' => $typeIn,
        'forfait' => sanitize_key($get('forfait', 30)),
        'periode' => 'mois', // le paiement à l'année n'est plus proposé (19 novembre 2026)
        'lissage' => aled08e_cmd_lissage_n($get('lissage', 5)),
        'options' => array_values(array_unique($options)),
        'pages_plus' => aled08e_cmd_pages_plus($get('pages_plus', 4)),
        'domaine' => aled08e_cmd_nettoyer_domaine($get('domaine', 253)),
        'domaine_mien' => $get('domaine_mien', 2) === '1',
        'parrain' => '', // parrainage retiré (19 novembre 2026)
        'code_evenement' => aled08e_clean_code($get('code_evenement', 30)),
    ];
    // code événement : vérifié ici, la remise est recalculée par le serveur
    $cfg['remise'] = ($cfg['code_evenement'] !== '' && aled08e_code_evenement_ok($cfg['code_evenement'])) ? aled08e_remise_evenement() : 0;
    $cfg['remise_sur'] = '';
    // ou le code personnel d'un mail de prospection : -10 % sur la création seulement, accepté 30 jours après l'envoi (includes/prospection.php)
    if (!$cfg['remise'] && $cfg['code_evenement'] !== '' && function_exists('aled08e_px_code_ok') && ($pxid = aled08e_px_code_ok($cfg['code_evenement']))) { $cfg['remise'] = aled08e_px_remise_de($pxid); $cfg['remise_sur'] = 'creation'; }
    // ou le code du gagnant du jeu-concours : le Site Starter offert, et le forfait Mini offert 6 mois (includes/concours.php)
    $cfg['lot'] = false;
    if (!$cfg['remise'] && $cfg['code_evenement'] !== '' && function_exists('aled08e_concours_lot') && aled08e_concours_lot($cfg['code_evenement']) && aled08e_concours_lot_refus($cfg['code_evenement'], get_current_user_id()) === '') {
        $cfg['remise'] = 100; $cfg['remise_sur'] = 'site'; $cfg['lot'] = true; $cfg['lissage'] = 0;
    }
    if ($cfg['lissage']) $cfg['periode'] = 'mois'; // le site en plusieurs fois se paie avec un forfait au mois
    // « Je m'en occupe moi-même » (champ gestion = moi) : création seule, sans formule. Le client garde son nom de domaine
    // et son hébergement. Il peut payer le reste en une fois ou étalé (un abonnement Stripe qui ne porte que les mensualités).
    if (sanitize_key($get('gestion', 10)) === 'moi') $cfg['forfait'] = 'sans';
    if (aled08e_est_seule($cfg['forfait'])) { $cfg['domaine_mien'] = true; $cfg['domaine'] = ''; $cfg['periode'] = 'mois'; }
    $err = function ($code) use ($cfg) { aled08e_cmd_redirect_erreur($code, $cfg); };
    // la case « Code promo ou parrainage » : un code de parrainage tapé là devient le parrain de la commande
    // (le parrainage revient le 25 novembre 2026 : 6 mois de forfait Mini offerts au filleul et au parrain, includes/parrainage.php)
    if ($cfg['code_evenement'] !== '' && !$cfg['remise'] && aled08e_user_by_code($cfg['code_evenement'])) {
        if ($cfg['parrain'] === '') $cfg['parrain'] = $cfg['code_evenement'];
        $cfg['code_evenement'] = '';
    }
    if ($cfg['code_evenement'] !== '' && !$cfg['remise']) $err('code');

    // anti-robot : champ piège rempli ; horodatage absent, envoi en moins de 3 secondes, horodatage dans le futur ou vieux de plus de 24 heures
    // (le champ _t est rempli par le script de la page ; un robot qui poste le HTML brut ne passe pas)
    if ($get('site_web', 200) !== '') $err('robot');
    $t = (float) $get('_t', 20);
    $now = microtime(true) * 1000;
    if ($t <= 0 || $now - $t < 3000 || $t > $now + 60000 || $now - $t > DAY_IN_SECONDS * 1000) $err('robot');
    // limite par adresse IP : 5 commandes par heure (et 20 essais)
    $ip = isset($_SERVER['REMOTE_ADDR']) ? sanitize_text_field(wp_unslash($_SERVER['REMOTE_ADDR'])) : '0';
    $kCmd = 'aled08_cmd_ip_' . md5($ip);
    $kTry = 'aled08_try_ip_' . md5($ip);
    $nTry = (int) get_transient($kTry);
    set_transient($kTry, $nTry + 1, HOUR_IN_SECONDS);
    if ((int) get_transient($kCmd) >= 5 || $nTry >= 20) $err('robot');

    // configuration
    if (!aled08e_type($cfg['type']) || !empty(aled08e_type($cfg['type'])['retire']) || !aled08e_cmd_forfait_existe($cfg['forfait'])) $err('champs'); // un site retiré (Site Visibilité) ne se commande plus

    // coordonnées
    $c = [
        'prenom' => $get('prenom', 60), 'nom' => $get('nom', 60), 'entreprise' => $get('entreprise', 120),
        'adresse' => $get('adresse', 200), 'code_postal' => preg_replace('/\s+/', '', $get('code_postal', 10)), 'ville' => $get('ville', 80),
        'telephone' => $get('telephone', 30), 'email' => sanitize_email($get('email', 150)),
    ];
    foreach (['prenom', 'nom', 'adresse', 'code_postal', 'ville', 'telephone'] as $k) if ($c[$k] === '') $err('champs');
    if (!is_email($c['email'])) $err('email');
    // France : 5 chiffres ; Belgique : 4 chiffres ; Luxembourg : 4 chiffres, avec ou sans « L- » (Alex, 29 novembre 2026)
    if (!preg_match('/^([0-9]{5}|[0-9]{4}|L-?[0-9]{4})$/i', $c['code_postal'])) $err('champs');
    // le transfert d'un site WordPress (30 novembre 2026) : l'adresse du site actuel est obligatoire, et elle reste au client
    if ($cfg['type'] === 'transfert') {
        if ($cfg['domaine'] === '') $err('domaine');
        $cfg['domaine_mien'] = true; $cfg['options'] = []; $cfg['pages_plus'] = 0; $cfg['lissage'] = 0;
        if (aled08e_est_seule($cfg['forfait'])) $err('champs'); // le transfert va toujours avec le forfait Mini
    }
    if (!preg_match('/^\+?[0-9][0-9 .()-]{5,19}$/', $c['telephone'])) $err('champs');
    $message = mb_substr(sanitize_textarea_field((string) ($P['message'] ?? '')), 0, 3000);

    // nom de domaine : forme, puis disponibilité (seulement s'il faut le réserver)
    if ($cfg['domaine'] !== '' && !aled08e_cmd_domaine_valide($cfg['domaine'])) $err('domaine');
    if ($cfg['domaine'] !== '' && !$cfg['domaine_mien'] && aled08e_rdap_statut($cfg['domaine']) === 'pris') $err('domaine');

    // cases à cocher
    if ($get('cgv', 5) !== 'oui') $err('cgv');
    // quand commencer : « oui » (tout de suite, le client renonce à se rétracter une fois le site livré) ou « attendre » (après les 14 jours)
    $demarrage = sanitize_key($get('demarrage', 10));
    if (!in_array($demarrage, ['oui', 'attendre'], true)) $err('demarrage');
    if ($cfg['lissage'] && $get('engagement', 5) !== 'oui') $err('engagement');

    // montants recalculés ici, jamais repris du navigateur
    $m = aled08e_cmd_montants($cfg);
    if ($m['total_jour'] <= 0 && empty($cfg['lot'])) $err('champs'); // le gagnant du jeu-concours ne paie rien

    // le compte : on commande toujours depuis son espace client. Connecté : la commande va sur ce compte.
    // Sinon, le même formulaire sert à tout : nouveau client, il choisit son mot de passe (le compte est créé et il est connecté) ;
    // client déjà inscrit, il tape son mot de passe habituel (il est connecté). Pas d'e-mail « choisissez votre mot de passe ».
    $compte = null;
    if (is_user_logged_in()) {
        $moi = wp_get_current_user();
        $c['email'] = $moi->user_email;
        if (!aled08e_is_client($moi) && aled08e_compte_simple($moi)) $moi->add_role(ALED08E_ROLE);
        $compte = ['id' => (int) $moi->ID, 'cree' => false, 'login' => $moi->user_login];
    } else {
        $mdp = isset($_POST['mot_de_passe']) && is_string($_POST['mot_de_passe']) ? (string) wp_unslash($_POST['mot_de_passe']) : '';
        if ($mdp === '' || strlen($mdp) > 200) $err('mot_de_passe');
        $deja = get_user_by('email', $c['email']);
        if ($deja) {
            $u = wp_signon(['user_login' => $deja->user_login, 'user_password' => $mdp, 'remember' => true], is_ssl());
            if (is_wp_error($u)) $err('compte');
            wp_set_current_user($u->ID);
            if (!aled08e_is_client($u) && aled08e_compte_simple($u)) $u->add_role(ALED08E_ROLE);
            $compte = ['id' => (int) $u->ID, 'cree' => false, 'login' => $u->user_login];
        } elseif (strlen($mdp) < 8) {
            $err('mot_de_passe');
        }
    }

    // même adresse e-mail : pas plus de 3 commandes par heure
    $recentes = aled08e_cmd_recentes_email($c['email'], HOUR_IN_SECONDS);
    if (count($recentes) >= 3) $err('robot');

    // nouveau client : son compte est créé avec le mot de passe qu'il a choisi, et il est connecté
    if (!$compte) {
        $compte = aled08e_compte_pour_commande($c + $cfg);
        if (is_wp_error($compte)) $err('inconnu');
        wp_set_password($mdp, $compte['id']);
        wp_set_current_user($compte['id']);
        wp_set_auth_cookie($compte['id'], true, is_ssl());
    }
    $uid = $compte['id'];
    // le parrainage : jamais son propre code, et un seul parrain par client
    if ($cfg['parrain'] !== '') { $pp = aled08e_user_by_code($cfg['parrain']); if (!$pp || (int) $pp->ID === (int) $uid || aled08e_meta($uid, 'parrain') !== '') $cfg['parrain'] = ''; }

    // un nouvel envoi du même formulaire (après une erreur
    // Stripe, un retour arrière…) reprend la commande encore en attente au lieu d'en créer une deuxième
    foreach ($recentes as $r) {
        if ($r['statut'] === 'attente_paiement' && !$r['paiement_en_cours'] && (int) $r['user'] === (int) $compte['id'] && aled08e_cmd_meme_config($r, $cfg)) {
            aled08e_cmd_journal($r['id'], 'Formulaire renvoyé depuis le site : reprise de cette commande (pas de nouvelle commande, pas de nouvel e-mail).');
            aled08e_cmd_vers_paiement($r['id'], $r['ref'], $cfg);
        }
    }


    // la commande, puis sa référence (le compteur n'est consommé que si la commande existe)
    $type = aled08e_type($cfg['type']);
    $titre = trim($c['prenom'] . ' ' . $c['nom']) . ($c['entreprise'] ? ', ' . $c['entreprise'] : '') . ' (' . $type['label'] . ')';
    $pid = wp_insert_post([
        'post_type' => ALED08E_CPT_CMD, 'post_status' => 'private', 'post_author' => $uid, 'post_title' => $titre,
        'comment_status' => 'closed', 'ping_status' => 'closed',
    ], true);
    if (is_wp_error($pid)) $err('inconnu');
    $ref = aled08e_cmd_reference();
    update_post_meta($pid, '_aled08_ref', $ref);
    // la preuve du choix du client, avec sa date
    update_post_meta($pid, '_aled08_demarrage', $demarrage);
    update_post_meta($pid, '_aled08_demarrage_le', time());
    wp_update_post(['ID' => $pid, 'post_title' => $ref . ' : ' . $titre]);
    $metas = [
        'ref' => $ref, 'type' => $cfg['type'], 'forfait' => $cfg['forfait'], 'periode' => $cfg['periode'], 'lissage' => (int) $cfg['lissage'], 'options' => $cfg['options'], 'pages_plus' => (int) $cfg['pages_plus'],
        'domaine' => $cfg['domaine'], 'domaine_mien' => $cfg['domaine_mien'] ? 1 : 0, 'domaine_statut' => $cfg['domaine_mien'] ? 'client' : 'a_reserver',
        'statut' => 'attente_paiement', 'montants' => $m, 'message' => $message, 'parrain' => $cfg['parrain'], 'user' => $uid,
        'code_evenement' => $cfg['remise'] ? $cfg['code_evenement'] : '', 'remise' => (int) $cfg['remise'], 'remise_sur' => $cfg['remise_sur'],
        'stripe_session' => '', 'stripe_customer' => '', 'stripe_subscription' => '', 'stripe_lissage_item' => '', 'lissage_paye' => 0, 'solde_paye' => 0, 'solde_session' => '',
    ];
    foreach ($c as $k => $v) $metas[$k] = $v;
    foreach ($metas as $k => $v) update_post_meta($pid, '_aled08_' . $k, $v);
    aled08e_cmd_journal($pid, 'Commande reçue depuis le site.');
    do_action('aled08e_commande_recue', $pid, $cfg, $c); // la prospection par e-mail y reconnaît son code ou son adresse
    aled08e_cmd_journal($pid, $demarrage === 'oui'
        ? 'Choix du client : démarrer tout de suite. Il a demandé expressément le démarrage avant la fin des 14 jours et reconnu qu’il perd son droit de rétractation une fois le site entièrement livré.'
        : 'Choix du client : attendre 14 jours. La création ne commence pas avant le ' . wp_date('j F Y', time() + 14 * DAY_IN_SECONDS) . ' (fin du délai de rétractation).');
    aled08e_cmd_journal($pid, $compte['cree'] ? 'Compte client créé : ' . $compte['login'] . '.' : 'Commande rattachée au compte existant : ' . $compte['login'] . '.');
    set_transient($kCmd, (int) get_transient($kCmd) + 1, HOUR_IN_SECONDS);
    $cmd = aled08e_cmd_get($pid);

    // e-mails : aucun ici quand le paiement en ligne marche. Le client et Alex reçoivent chacun un seul e-mail, au paiement
    // (et le client une relance une heure plus tard s'il n'a pas payé). Sans paiement en ligne, il faut envoyer le lien à la main :
    // Alex et le client sont prévenus tout de suite.
    $stripe = aled08e_stripe_ready();
    if (!$stripe) {
        aled08e_cmd_mail_owner_nouvelle($cmd, $compte, $stripe);
        aled08e_cmd_mail_client_nouvelle($cmd, $compte, $stripe);
    }

    // le gagnant du jeu-concours : le code est utilisé, le forfait Mini offert 6 mois ; rien à payer, la commande est « payée » tout de suite
    if (!empty($cfg['lot'])) {
        aled08e_concours_lot_utilise($cfg['code_evenement'], $pid);
        update_post_meta($pid, '_aled08_lot', 1);
        if ($cfg['forfait'] === 'base') {
            update_user_meta($uid, 'aled08_offert', '1');
            update_user_meta($uid, 'aled08_offert_fin', strtotime('+' . (defined('ALED08E_LOT_SITE_MOIS') ? ALED08E_LOT_SITE_MOIS : 6) . ' months'));
            delete_user_meta($uid, 'aled08_offert_rappel');
        }
        aled08e_cmd_journal($pid, 'Lot du jeu-concours (code ' . $cfg['code_evenement'] . ') : Site Starter offert' . ($cfg['forfait'] === 'base' ? ', forfait Mini offert jusqu’au ' . aled08e_date_fr((int) get_user_meta($uid, 'aled08_offert_fin', true), false) : '') . '.');
        if ($m['total_jour'] <= 0) {
            aled08e_cmd_set_statut($pid, 'payee', 'Lot du jeu-concours : rien à payer');
            wp_safe_redirect(home_url('/commande-confirmee/?ref=' . rawurlencode($ref)), 303);
            exit;
        }
    }
    // paiement : Stripe si configuré, sinon « en attente » (lien envoyé à la main)
    aled08e_cmd_vers_paiement($pid, $ref, $cfg);
}

/* =========================================================================
 *  Changements de statut (admin ou Stripe) et leurs e-mails
 * ========================================================================= */
/* Le client a choisi « attendre 14 jours » : la fin de son délai de rétractation (0 s'il a choisi de démarrer tout de suite).
   Le délai part du paiement (la conclusion du contrat), ou de la commande pour une commande payée avant cette date. */
function aled08e_cmd_attente_fin($id) {
    if (get_post_meta((int) $id, '_aled08_demarrage', true) !== 'attendre') return 0;
    $depart = (int) get_post_meta((int) $id, '_aled08_paye_le', true) ?: (int) get_post_meta((int) $id, '_aled08_demarrage_le', true);
    return $depart ? strtotime('tomorrow', $depart + 14 * DAY_IN_SECONDS) : 0; // jusqu'à la fin du 14e jour
}
function aled08e_cmd_set_statut($id, $statut, $note = '') {
    $cmd = aled08e_cmd_get($id);
    if (!$cmd || !isset(aled08e_cmd_statuts()[$statut])) return false;
    $old = $cmd['statut'];
    if ($old === $statut) return true;
    update_post_meta($id, '_aled08_statut', $statut);
    aled08e_cmd_journal($id, 'Statut : ' . aled08e_cmd_statuts()[$statut][0] . ($note ? ' (' . $note . ')' : '') . '.');
    $cmd['statut'] = $statut;
    do_action('aled08e_statut_change', $id, $statut, $old);
    if ($statut === 'payee' && $old === 'attente_paiement') {
        if (!get_post_meta($id, '_aled08_paye_le', true)) update_post_meta($id, '_aled08_paye_le', time()); // le contrat est conclu : le délai de rétractation part d'ici
        aled08e_compte_metas_commande($cmd); // le compte reprend les choix de la commande, maintenant qu'elle est payée
        aled08e_cmd_mois_offre($cmd); // 6 décembre 2026 : 6 mois de forfait Mini offerts avec le Site Starter et le Site Ultra
        aled08e_cmd_mail_client_payee($cmd);
        aled08e_cmd_mail_owner_payee($cmd);
    }
    if ($statut === 'en_ligne') {
        if ($cmd['domaine'] && !$cmd['domaine_mien'] && $cmd['domaine_statut'] !== 'client') { update_post_meta($id, '_aled08_domaine_statut', 'en_ligne'); $cmd['domaine_statut'] = 'en_ligne'; }
        if ($cmd['user'] && $cmd['domaine'] && aled08e_meta($cmd['user'], 'site') === '') update_user_meta($cmd['user'], 'aled08_site', 'https://' . $cmd['domaine']);
        if ($cmd['type'] !== 'transfert') aled08e_cmd_mail_client_en_ligne($cmd); // le transfert envoie son propre e-mail (includes/transfert.php)
        aled08e_cmd_parrainage_en_ligne($cmd);
    }
    return true;
}
/* Les mois de forfait Mini offerts par l'offre (Alex, 6 décembre 2026), crédités une seule fois, au paiement :
 * - 6 mois avec le Site Starter comme avec le Site Ultra (data.json, types[].moisOfferts) ;
 * - domaineMienMois (un mois si le client garde son nom de domaine) : 0 depuis la 2e décision du 6 décembre 2026.
 * Une commande déjà payée garde ce qui lui a été crédité (méta _aled08_mois_offre).
 * Seulement avec le forfait Mini (rien en Autonomie), et pour les commandes passées depuis la nouvelle offre.
 * Les mois vont au compteur du client (includes/parrainage.php) : ils deviennent l'essai gratuit de l'abonnement Stripe
 * à la mise en ligne, ou suspendent ses factures s'il a déjà un abonnement en cours. */
function aled08e_cmd_mois_offre($cmd) {
    if (empty($cmd['id']) || empty($cmd['user']) || !function_exists('aled08e_mois_offerts_ajouter')) return 0;
    if (get_post_meta($cmd['id'], '_aled08_mois_offre', true) !== '') return 0;
    if (substr((string) $cmd['date'], 0, 10) < '2026-12-06') return 0;
    if (aled08e_est_seule($cmd['forfait'] ?? '') || $cmd['type'] === 'transfert') return 0;
    // le gagnant du jeu-concours a déjà son forfait Mini offert 6 mois (règlement) : pas de mois de l'offre en plus
    if (get_post_meta($cmd['id'], '_aled08_lot', true) || ($cmd['remise_sur'] ?? '') === 'site') return 0;
    $f = aled08e_forfait($cmd['forfait'] ?: 'base');
    if (!$f || (float) ($f['month'] ?? 0) <= 0) return 0;
    $D = aled08e_data();
    $t = aled08e_type($cmd['type']);
    $maxi = (int) ($t['moisOfferts'] ?? 0);
    $dom = !empty($cmd['domaine_mien']) ? (int) ($D['domaineMienMois'] ?? 0) : 0;
    $mois = $maxi + $dom;
    update_post_meta($cmd['id'], '_aled08_mois_offre', (string) $mois);
    if ($mois <= 0) return 0;
    $txt = aled08e_mois_offerts_ajouter($cmd['user'], $mois, 'offre');
    $pourquoi = array_filter([$maxi ? aled08e_mois_txt($maxi) . ' avec le ' . ($t['name'] ?? 'site') : '', $dom ? aled08e_mois_txt($dom) . ' pour le nom de domaine gardé' : '']);
    aled08e_cmd_journal($cmd['id'], 'Forfait ' . ($f['name'] ?? 'Mini') . ' offert : ' . implode(', ', $pourquoi) . '. ' . $txt);
    return $mois;
}
function aled08e_cmd_set_domaine($id, $statut) {
    if (!isset(aled08e_cmd_domaine_statuts()[$statut])) return false;
    update_post_meta($id, '_aled08_domaine_statut', $statut);
    aled08e_cmd_journal($id, 'Nom de domaine : ' . aled08e_cmd_domaine_statuts()[$statut] . '.');
    return true;
}
/* Site du filleul en ligne : le parrain reçoit son mois offert (une seule fois par commande).
 * C'est ici, et seulement ici, que le filleul reçoit la méta aled08_parrain : le parrain ne compte un filleul
 * « en ligne » qu'une fois le site vraiment en ligne, pas dès le formulaire de commande. */
function aled08e_cmd_parrainage_en_ligne($cmd) {
    if (function_exists('aled08e_parrainage_programmer')) { aled08e_parrainage_programmer($cmd); return; } // 25 novembre 2026 : 6 mois chacun, un mois après la mise en ligne
    return;
    if (!$cmd['parrain'] || get_post_meta($cmd['id'], '_aled08_parrain_prevenu', true)) return;
    $p = aled08e_user_by_code($cmd['parrain']);
    if (!$p || $p->ID === $cmd['user']) return;
    update_post_meta($cmd['id'], '_aled08_parrain_prevenu', 1);
    $mois = (int) aled08e_data()['parrainageMois'];
    update_user_meta($p->ID, 'aled08_mois_offerts', (int) aled08e_meta($p->ID, 'mois_offerts') + $mois);
    if ($cmd['user']) {
        update_user_meta($cmd['user'], 'aled08_mois_offerts', (int) aled08e_meta($cmd['user'], 'mois_offerts') + $mois);
        if (aled08e_meta($cmd['user'], 'parrain') === '') update_user_meta($cmd['user'], 'aled08_parrain', aled08e_clean_code($cmd['parrain']));
    }
    $corps = 'Bonjour ' . aled08e_prenom($p) . ",\n\n"
        . 'Bonne nouvelle : ' . $cmd['prenom'] . ' a créé son site grâce à vous. Vous recevez ' . aled08e_mois_txt($mois) . " d’abonnement offert, merci !\n\n"
        . "Vos parrainages sont dans votre espace client :\n" . aled08e_url() . "#parrainage\n\nÀ bientôt,\nLa bande des Minis Monstres\n";
    wp_mail($p->user_email, 'Votre parrainage : ' . aled08e_mois_txt($mois) . ' offert' . ($mois > 1 ? 's' : ''), $corps, aled08e_mail_headers());
    aled08e_cmd_journal($cmd['id'], 'Parrainage : ' . aled08e_mois_txt($mois) . ' offert au parrain ' . $p->display_name . ' et au client.');
}

/* ---------- e-mails ---------- */
function aled08e_cmd_mail_owner_nouvelle($c, $compte, $stripe) {
    $sujet = 'Nouvelle commande ' . $c['ref'] . ' : ' . aled08e_cmd_nom($c);
    $corps = "Nouvelle commande sur " . home_url('/commander/') . "\n\n"
        . aled08e_cmd_recap_txt($c) . "\n"
        . "Client :\n" . aled08e_cmd_titulaire_txt($c) . "\n\n"
        . (!empty($c['remise']) ? 'Code promo : ' . $c['code_evenement'] . ' (' . (int) $c['remise'] . " % de remise sur la création, déjà déduits)\n" : '')
        . ($c['message'] ? "Message du client :\n" . $c['message'] . "\n\n" : '')
        . (get_post_meta($c['id'], '_aled08_demarrage', true) === 'attendre'
            ? 'DÉMARRAGE : le client a choisi d’attendre 14 jours. Ne commencez pas la création avant le ' . wp_date('j F Y', time() + 14 * DAY_IN_SECONDS) . ".\n"
            : "Démarrage : tout de suite (le client renonce à se rétracter une fois le site entièrement livré).\n")
        . 'Compte client : ' . ($compte['cree'] ? 'créé (' . $compte['login'] . ')' : 'déjà existant (' . $compte['login'] . '), commande rattachée') . "\n"
        . 'Paiement : ' . ($stripe ? 'le client est envoyé sur la page de paiement Stripe. Vous recevrez un e-mail quand il sera confirmé.' : 'paiement en ligne non activé. Envoyez-lui un lien ou un RIB, puis marquez la commande « Payée » dans l’administration.') . "\n\n"
        . 'Fiche commande : ' . aled08e_cmd_admin_url($c['id']) . "\n";
    wp_mail(aled08e_to(), $sujet, $corps, aled08e_mail_headers(aled08e_cmd_nom($c) . ' <' . $c['email'] . '>'));
}
function aled08e_cmd_mail_client_nouvelle($c, $compte, $stripe) {
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\n"
        . "Merci pour votre commande ! Voici son récapitulatif.\n\n"
        . aled08e_cmd_recap_txt($c) . "\n"
        . "Ce qui se passe ensuite :\n"
        . ($stripe
            ? "1. Votre paiement est confirmé par e-mail dans les minutes qui suivent (un peu plus pour un prélèvement).\n"
            : "1. Je vous envoie le lien de paiement sous 24 heures.\n")
        . ($c['domaine'] && !$c['domaine_mien'] ? '2. Je réserve le nom de domaine ' . $c['domaine'] . " à votre nom.\n" : "2. Je prépare l’hébergement de votre site.\n")
        . "3. Remplissez votre questionnaire dans votre espace client : c’est lui qui lance la création. Je vous écris quand tout est configuré, puis quand votre site est en ligne.\n"
        . "4. Vous suivez tout dans votre espace client : " . aled08e_url() . "\n"
        . "   Connectez-vous avec l’adresse e-mail et le mot de passe choisis à la commande.\n\n"
        . "Une question ? Répondez à cet e-mail.\n\nÀ bientôt,\nLa bande des Minis Monstres\n";
    wp_mail($c['email'], 'Votre commande ' . $c['ref'] . ' est bien reçue', $corps, aled08e_mail_headers('Les Minis Monstres <' . aled08e_to() . '>'));
}
function aled08e_cmd_mail_client_payee($c) {
    // Le seul e-mail du client pour sa commande, aux couleurs du site : le merci, le récapitulatif, le bouton vers le questionnaire.
    $m = $c['montants'];
    $type = aled08e_type($c['type']);
    $delai = aled08e_cmd_delai_type($c);
    $attente = function_exists('aled08e_cmd_attente_fin') ? aled08e_cmd_attente_fin($c['id']) : 0;
    $lien = (function_exists('aled08e_clic_lien') && $c['user'] ? aled08e_clic_lien($c['user']) : aled08e_url()) . '#commande';
    $seule = aled08e_est_seule($c['forfait']);
    $p = function ($t, $taille = 16, $marge = 14) { return '<p style="margin:0 0 ' . $marge . 'px;font-size:' . $taille . 'px;line-height:1.6;color:#4B4668;">' . $t . '</p>'; };
    $ligne = function ($k, $v) { return '<tr><td style="padding:5px 10px 5px 0;font-size:14px;color:#6B6789;vertical-align:top;white-space:nowrap;">' . esc_html($k) . '</td><td style="padding:5px 0;font-size:15px;color:#2E2A47;font-weight:bold;">' . $v . '</td></tr>'; };
    $dom = !$c['domaine'] ? 'à choisir ensemble' : esc_html($c['domaine']) . ($c['domaine_mien'] ? ' (le vôtre)' : ', à votre nom');
    $recap = '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 0;">'
        . $ligne('Votre site', esc_html($type ? $type['label'] : $c['type']))
        . $ligne('Nom de domaine', $dom)
        . $ligne('Payé aujourd’hui', esc_html(aled08e_euro_txt($m['total_jour'] ?? $m['creation'])))
        . ($seule ? '' : $ligne('Votre forfait', esc_html(aled08e_euro_txt($m['mensuel_forfait'])) . ' par mois, à partir de la mise en ligne'))
        . $ligne('Référence', esc_html($c['ref']))
        . '</table>';
    $etape = function ($n, $titre, $texte) { return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;"><tr>'
        . '<td width="34" style="vertical-align:top;"><span style="display:inline-block;width:26px;height:26px;line-height:26px;border-radius:50%;background:#8C6CF2;color:#FFFFFF;font-size:14px;font-weight:bold;text-align:center;">' . $n . '</span></td>'
        . '<td style="vertical-align:top;"><p style="margin:2px 0 2px;font-size:16px;font-weight:bold;color:#2E2A47;">' . $titre . '</p><p style="margin:0;font-size:15px;line-height:1.55;color:#4B4668;">' . $texte . '</p></td></tr></table>'; };
    $h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:0 0 6px;">' . aled08e_mail_monstre('ravie', 100) . '</td></tr></table>'
        . '<h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:#2E2A47;text-align:center;">Merci, c’est payé !</h1>'
        . $p('Bonjour ' . esc_html($c['prenom']) . ', votre paiement est bien reçu. ' . ($c['type'] === 'transfert' ? 'Le transfert de votre site commence.' : 'Votre site est lancé, et toute la petite bande s’y met.'))
        . aled08e_mail_carte('menthe', $recap, 'mochi', aled08e_mail_etiquette('Votre commande', '#176A4C'))
        . ($c['type'] === 'transfert' ? aled08e_mail_carte('lilas',
            $etape(1, 'Ajoutez notre petite extension à votre WordPress', 'Nous vous envoyons la marche à suivre dans un e-mail à part. Votre clé personnelle est dans votre espace client, onglet « Ma commande » : elle n’est jamais envoyée par e-mail.')
            . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">' . aled08e_mail_bouton($lien, 'Ouvrir mon espace client') . '</td></tr></table>'
            . $etape(2, $attente > time() ? 'Le transfert commence le ' . esc_html(wp_date('j F Y', $attente)) : 'On copie votre site chez nous', $attente > time()
                ? 'Comme vous l’avez choisi, après votre délai de rétractation. Vous pouvez le lancer plus tôt à tout moment depuis votre espace client (onglet « Ma commande »).'
                : 'Votre site reste en ligne pendant la copie. Ensuite, on vous dit exactement quels réglages changer pour qu’il passe chez nous.'),
            'bricou', aled08e_mail_etiquette('La suite', '#5B3FC4'))
        : aled08e_mail_carte('lilas',
            $etape(1, 'Remplissez votre questionnaire', 'Une dizaine de minutes, dans votre espace client : vos couleurs, vos photos, vos prix ou vos produits. C’est lui qui lance la création.')
            . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">' . aled08e_mail_bouton($lien, 'Remplir mon questionnaire') . '</td></tr></table>'
            . $etape(2, $attente > time() ? 'La création commence le ' . esc_html(wp_date('j F Y', $attente)) : 'Votre site est créé', $attente > time()
                ? 'Comme vous l’avez choisi, après votre délai de rétractation. Vous pouvez déjà remplir le questionnaire, et lancer votre site plus tôt à tout moment depuis votre espace client (onglet « Ma commande »).' . ($c['domaine'] && !$c['domaine_mien'] ? ' Votre nom de domaine ' . esc_html($c['domaine']) . ' sera réservé à cette date, s’il est encore libre : il peut être pris par quelqu’un d’autre d’ici là, sans que nous en soyons responsables. Nous prendrions alors la forme la plus proche encore disponible.' : '')
                : 'À partir de vos réponses' . ($delai ? ', en ' . esc_html($delai) : '') . '. Vous recevez un e-mail dès qu’il est en ligne.'),
            'bricou', aled08e_mail_etiquette('La suite', '#5B3FC4')))
        . $p('Pour revenir dans votre espace client : votre adresse e-mail et le mot de passe choisi à la commande, sur <a href="' . esc_url(aled08e_url()) . '" style="color:#5B3FC4;">' . esc_html(preg_replace('#^https?://(www\.)?#', '', untrailingslashit(aled08e_url()))) . '</a>.', 14)
        . $p('Une question ? Répondez simplement à cet e-mail.<br>À bientôt,<br><b style="color:#2E2A47;">La bande des Minis Monstres</b>', 15, 0);
    $entetes = array_merge(['Content-Type: text/html; charset=UTF-8'], array_values(array_filter((array) aled08e_mail_headers('Les Minis Monstres <' . aled08e_to() . '>'), function ($e) { return stripos($e, 'content-type') !== 0; })));
    wp_mail($c['email'], 'Merci ! Votre commande ' . $c['ref'] . ' est payée', aled08e_mail_coque('Merci, c’est payé !', $h, $c['type'] === 'transfert' ? 'Le transfert de votre site commence : la marche à suivre arrive dans un instant.' : 'Votre site est lancé : il ne reste qu’à remplir votre questionnaire.'), $entetes);
}
/* Annuler une commande pas encore payée (essais, commandes abandonnées), sans e-mail au client.
   POST /aled08/v1/admin/commande-annuler { "commande": ID } (administrateur). Une commande payée s'annule dans sa fiche. */
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/admin/commande-annuler', ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function (WP_REST_Request $r) {
        $c = aled08e_cmd_get((int) (((array) $r->get_json_params())['commande'] ?? 0));
        if (!$c) return new WP_Error('aled08_cmd', 'Commande introuvable.', ['status' => 404]);
        if ($c['statut'] !== 'attente_paiement') return new WP_Error('aled08_cmd', 'Seule une commande en attente de paiement s’annule ici (statut : ' . $c['statut'] . ').', ['status' => 409]);
        aled08e_cmd_set_statut($c['id'], 'annulee', 'jamais payée, annulée depuis l’atelier');
        return new WP_REST_Response(['ok' => true, 'ref' => $c['ref']], 200);
    }]);
});

/* La page de commande demande si le visiteur est connecté à son espace client, pour préremplir et sauter le mot de passe */
add_action('wp_ajax_nopriv_aled08e_moi', function () { wp_send_json_success(['connecte' => false]); });
add_action('wp_ajax_aled08e_moi', function () {
    $u = wp_get_current_user();
    if (!$u || !$u->ID) wp_send_json_success(['connecte' => false]);
    $d = ['connecte' => true, 'email' => $u->user_email, 'prenom' => $u->first_name, 'nom' => $u->last_name,
        'telephone' => aled08e_meta($u->ID, 'telephone'), 'entreprise' => aled08e_meta($u->ID, 'entreprise')];
    $cmds = function_exists('aled08e_cmd_user_commandes') ? (array) aled08e_cmd_user_commandes($u->ID) : [];
    if ($cmds) { $last = reset($cmds); foreach (['adresse', 'code_postal', 'ville', 'telephone'] as $k) if (empty($d[$k]) && !empty($last[$k])) $d[$k] = $last[$k]; }
    nocache_headers();
    wp_send_json_success($d);
});

/* Un compte supprimé : ses commandes jamais payées partent avec lui (les commandes payées restent, pour la comptabilité).
   Et une commande en attente dont le compte n'existe plus (supprimé avant cette règle) est effacée au passage suivant. */
add_action('delete_user', function ($uid) {
    foreach (aled08e_cmd_user_commandes($uid) as $c) if ($c['statut'] === 'attente_paiement') wp_delete_post($c['id'], true);
});
add_action('aled08_provision', function () {
    foreach (aled08e_cmd_par_statut(['attente_paiement']) as $c) if ($c['user'] && !get_userdata((int) $c['user'])) wp_delete_post($c['id'], true);
});

/* Une commande pas payée une heure après : une seule relance au client, avec le bouton pour reprendre le paiement.
   Passe avec la tâche « aled08_provision » (toutes les 5 minutes). */
add_action('aled08_provision', 'aled08e_cmd_relancer_paiements');
function aled08e_cmd_relancer_paiements() {
    if (!aled08e_stripe_ready()) return;
    foreach (aled08e_cmd_par_statut(['attente_paiement']) as $c) {
        if (strpos((string) $c['ref'], 'ESSAI-') === 0 || get_post_meta($c['id'], '_aled08_relance', true) || !is_email($c['email'])) continue;
        $age = time() - (int) get_post_time('U', true, $c['id']);
        if ($age < HOUR_IN_SECONDS || $age > 3 * DAY_IN_SECONDS) continue;
        update_post_meta($c['id'], '_aled08_relance', time());
        $lien = (function_exists('aled08e_clic_lien') && $c['user'] ? aled08e_clic_lien($c['user']) : aled08e_url()) . '#commande';
        wp_mail($c['email'], 'Votre commande ' . $c['ref'] . ' attend son paiement', 'Bonjour ' . $c['prenom'] . ",\n\n"
            . "Votre commande est bien gardée, mais le paiement n’est pas encore passé. Vous pouvez le reprendre quand vous voulez, depuis votre espace client :\n\n"
            . $lien . "\n\n"
            . "Un souci pour payer, ou une question ? Répondez simplement à cet e-mail.\n\nÀ bientôt,\nLa bande des Minis Monstres\n", aled08e_mail_headers('Les Minis Monstres <' . aled08e_to() . '>'));
        aled08e_cmd_journal($c['id'], 'Relance envoyée au client : paiement pas encore fait une heure après la commande.');
    }
}
function aled08e_cmd_mail_owner_payee($c) {
    $dom = $c['domaine'] && !$c['domaine_mien'];
    $auto = $dom && function_exists('aled08e_registrar') && aled08e_registrar() === 'ovh';
    $sujet = 'Commande ' . $c['ref'] . ' payée' . ($dom && !$auto ? ' : nom de domaine à réserver' : '');
    $corps = 'La commande ' . $c['ref'] . ' de ' . aled08e_cmd_nom($c) . " est payée.\n\n"
        . aled08e_cmd_recap_txt($c) . "\n"
        . ($dom
            ? (function_exists('aled08e_registrar') && aled08e_registrar() === 'ovh'
                ? "Le nom de domaine s’achète tout seul chez OVH" . (function_exists('aled08e_ovh_essai') && aled08e_ovh_essai() ? ', après votre validation par e-mail (mode essai à blanc)' : '') . ".\n\n"
                : "Nom de domaine à réserver : " . $c['domaine'] . "\nTitulaire (le client) :\n" . aled08e_cmd_titulaire_txt($c) . "\n\nCommandez le domaine chez votre registrar, puis cliquez « Domaine réservé » dans la fiche commande.\n\n")
            : "Le client garde son nom de domaine : il faudra pointer ses DNS vers l’hébergement.\n\n")
        . 'Fiche commande : ' . aled08e_cmd_admin_url($c['id']) . "\n";
    wp_mail(aled08e_to(), $sujet, $corps, aled08e_mail_headers());
}
/* $vers : une autre adresse (l'aperçu envoyé à Alex avant le client).
 * $c['livraison'] (facultatif) remplace ce que le chantier a gardé : resume, pages_total, pages_google, articles,
 * pages_formule (les pages comprises dans la formule : au-delà, elles sont offertes), forfait_nom (ex. « Forfait personnalisé »)
 * et offerts : [[libellé, prix], …] ce que les Minis Monstres offrent, prix barré puis « Offert ». */
function aled08e_cmd_mail_client_en_ligne($c, $vers = '') {
    $L = (array) ($c['livraison'] ?? []);
    $site = $c['domaine'] ? 'https://' . $c['domaine'] : aled08e_meta($c['user'], 'site');
    $host = $site ? preg_replace('#^https?://(www\.)?#', '', untrailingslashit($site)) : '';
    $solde = (float) $c['montants']['solde'];
    $soldeDu = aled08e_cmd_reception_due(array_merge($c, ['statut' => 'en_ligne']));
    $boutique = $c['type'] === 'boutique';
    $google = isset($L['pages_google']) ? (int) $L['pages_google'] : (in_array($c['type'], ['vitrine', 'boutique'], true) && function_exists('aled08e_chantier_pages_google') ? aled08e_chantier_pages_google($c['id']) : 0);
    $total = isset($L['pages_total']) ? (int) $L['pages_total'] : (function_exists('aled08e_chantier_pages_total') ? aled08e_chantier_pages_total($c['id']) : 0);
    $articles = isset($L['articles']) ? (int) $L['articles'] : ($boutique && function_exists('aled08e_chantier_articles') ? aled08e_chantier_articles($c['id']) : 0);
    $res = isset($L['resume']) ? (string) $L['resume'] : (function_exists('aled08e_chantier_resume') ? aled08e_chantier_resume($c['id']) : '');
    $formule = (int) ($L['pages_formule'] ?? 0);
    $offertes = ($formule > 0 && $total > $formule) ? $total - $formule : 0;
    $principales = max(0, $total - $google);
    $forfaitNom = trim((string) ($L['forfait_nom'] ?? ''));
    $v1 = !isset($L['v1']) || !empty($L['v1']); // la première livraison : une V1 que le client peut modifier
    $offerts = array_values(array_filter((array) ($L['offerts'] ?? []), function ($o) { return is_array($o) && count($o) >= 2 && trim((string) $o[0]) !== ''; }));
    $espace = function_exists('aled08e_clic_lien') && $c['user'] ? aled08e_clic_lien((int) $c['user'], 14) : aled08e_url();
    $typeNom = (aled08e_type($c['type']) ?: [])['name'] ?? 'votre site';

    // le résumé : les lignes « - » deviennent une liste, le reste (ce qui manque) une carte à part
    $parties = []; $manque = [];
    foreach (preg_split('/\n/', str_replace("\r", '', $res)) as $l) {
        $l = trim($l);
        if ($l === '') continue;
        if (strpos($l, '- ') === 0) $parties[] = mb_substr($l, 2); else $manque[] = $l;
    }
    // ce qui se règle dans l'application, selon le site
    $reglages = $boutique
        ? [['mochi', 'Vos articles, leurs prix et vos promos', 'Ma boutique'], ['bricou', 'Vos paiements et votre livraison', 'Ma boutique'], ['gelee', 'Vos commandes, au fur et à mesure', 'Ma boutique']]
        : [];
    $reglages = array_merge($reglages, [['etoile', 'L’apparence claire ou sombre à l’ouverture du site', 'Mon compte'], ['champi', 'Vos demandes de changement : textes, photos, dates…', 'Mes modifications'], ['chaton', 'Votre compte, votre forfait et vos factures', 'Mon compte']]);

    $p = function ($t, $taille = 16) { return '<p style="margin:0 0 14px;font-size:' . $taille . 'px;line-height:1.6;color:#4B4668;">' . $t . '</p>'; };
    $h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:0 0 6px;">' . aled08e_mail_monstre('ravie', 110) . '</td></tr></table>'
        . '<h1 style="margin:0 0 10px;font-size:28px;line-height:1.2;color:#2E2A47;text-align:center;">Votre site est en ligne !</h1>'
        . ($v1 ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;background:#F1ECFF;border:2px solid #8C6CF2;border-radius:18px;"><tr><td style="padding:14px 16px;">'
            . '<p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#5B3FC4;">Version 1</p>'
            . '<p style="margin:0;font-size:15px;line-height:1.55;color:#2E2A47;"><b>Voici la V1 de votre site</b>, faite à partir de vos réponses. Un texte ou une photo à changer ? Faites-le vous-même depuis votre application, avec le bouton « Modifier mon site moi-même », ou demandez-le-nous dans « Mes modifications ».</p>'
            . '</td></tr></table>' : '')
        . $p('Bonjour ' . esc_html($c['prenom']) . ', bonne nouvelle : votre ' . esc_html(mb_strtolower($typeNom)) . ' est prêt, et toute la petite bande est fière de vous le présenter.')
        . ($site ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">' . aled08e_mail_bouton($site, 'Voir mon site') . '<p style="margin:-4px 0 18px;font-size:14px;font-weight:bold;color:#5B3FC4;">' . esc_html($host) . '</p></td></tr></table>' : '');
    if ($google > 0 || $total > 0) {
        $h .= aled08e_mail_carte('beurre',
            ($total > 0 ? '<p style="margin:6px 0 2px;font-size:15px;color:#4B4668;">Votre site compte</p><p style="margin:0 0 10px;font-size:40px;line-height:1;font-weight:bold;color:#2E2A47;">' . $total . ' <span style="font-size:18px;">pages</span></p>' : '')
            . ($google > 0 ? '<p style="margin:0 0 8px;font-size:17px;line-height:1.4;color:#2E2A47;">' . ($total > 0 ? 'dont ' : '') . '<b>' . $google . ' pages de visibilité Google</b></p>'
                . '<p style="margin:0;font-size:15px;line-height:1.55;color:#4B4668;">Ce sont autant de <b style="color:#2E2A47;">portes d’entrée sur votre site</b> : chacune parle d’un sujet précis, et Google peut la montrer aux personnes qui le cherchent.' . ($total > $google ? ' Les autres sont les pages principales : accueil, ' . ($boutique ? 'boutique, panier, commande…' : 'contact…') : '') . ' Tout est détaillé juste en dessous.</p>' : '')
            . ($offertes > 0 ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 0;background:#FFFFFF;border-radius:16px;"><tr><td style="padding:12px 14px;">'
                . '<p style="margin:0 0 4px;font-size:15px;line-height:1.5;color:#4B4668;">Votre formule ' . esc_html($typeNom) . ' comprend <b style="color:#2E2A47;">' . $formule . ' pages</b>' . ($principales > 0 && $formule > $principales ? ' : ' . $principales . ' pages principales et ' . ($formule - $principales) . ' pages de visibilité' : '') . '.</p>'
                . '<p style="margin:0;font-size:17px;line-height:1.45;color:#A3305F;"><b>Les ' . $offertes . ' pages en plus vous sont offertes par les Minis Monstres.</b></p></td></tr></table>' : ''),
            'etoile', aled08e_mail_etiquette('Votre site en chiffres', '#7A5600'));
    }
    if ($offerts) {
        // deux cartes, comme dans l'application : ce qui se paie une fois (création, pages), puis le forfait au mois
        $montantDe = function ($t) { return (float) str_replace([' ', "\u{00A0}", "\u{202F}", ','], ['', '', '', '.'], preg_replace('/[^\d ,\x{00A0}\x{202F}]/u', '', explode('€', $t)[0])); };
        $ligne = function ($o, $bord) { return '<tr><td style="padding:9px 0;border-bottom:1px solid ' . $bord . ';font-size:15px;line-height:1.4;color:#2E2A47;"><b>' . esc_html($o[0]) . '</b></td>'
            . '<td align="right" style="padding:9px 0 9px 10px;border-bottom:1px solid ' . $bord . ';white-space:nowrap;font-size:14px;line-height:1.4;"><s style="color:#8A84A8;">' . esc_html($o[1]) . '</s><br><b style="font-size:16px;color:#A3305F;">Offert</b></td></tr>'; };
        $ligneTotal = function ($m, $suffixe, $bord) { return '<tr><td style="padding:12px 0 2px;font-size:16px;color:#2E2A47;"><b>Total' . ($suffixe !== '' ? ' ' . $suffixe : '') . '</b></td><td align="right" style="padding:12px 0 2px 10px;white-space:nowrap;"><s style="font-size:15px;color:#8A84A8;">' . esc_html(aled08e_euro_txt($m)) . '</s> <b style="font-size:20px;color:#A3305F;">Offert</b></td></tr>'; };
        $uneFois = []; $auMois = [];
        foreach ($offerts as $o) { if (preg_match('/par mois|par an/u', $o[1])) $auMois[] = $o; else $uneFois[] = $o; }
        if ($uneFois) {
            $li = ''; $somme = 0;
            foreach ($uneFois as $o) { $li .= $ligne($o, '#F7C6DA'); $somme += $montantDe($o[1]); }
            if (count($uneFois) > 1 && $somme > 0) $li .= $ligneTotal($somme, '', '#F7C6DA');
            $h .= aled08e_mail_carte('rose', '<p style="margin:6px 0 8px;font-size:15px;line-height:1.55;color:#4B4668;">Voici ce que les Minis Monstres vous offrent :</p>'
                . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px;">' . $li . '</table>', 'clin', aled08e_mail_etiquette('Offert par les Minis Monstres', '#A3305F'));
        }
        if ($auMois) {
            $li = ''; $somme = 0;
            foreach ($auMois as $o) { $li .= $ligne($o, '#BFDDF7'); $somme += $montantDe($o[1]); }
            if (count($auMois) > 1 && $somme > 0) $li .= $ligneTotal($somme, strpos($auMois[0][1], 'par an') !== false ? 'chaque année' : 'chaque mois', '#BFDDF7');
            $h .= aled08e_mail_carte('ciel', ($forfaitNom !== '' ? '<p style="margin:6px 0 4px;font-size:22px;line-height:1.25;font-weight:bold;color:#2E2A47;">' . esc_html($forfaitNom) . '</p>' : '')
                . '<p style="margin:0 0 8px;font-size:15px;line-height:1.55;color:#4B4668;">Hébergement, sécurité, sauvegardes et modifications : votre forfait' . (count($auMois) > 1 ? ' et votre nom de domaine vous sont offerts' : ' vous est offert') . ' par les Minis Monstres.</p>'
                . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;">' . $li . '</table>'
                . '<p style="margin:0;font-size:14px;line-height:1.5;color:#4B4668;">Ce détail est aussi dans votre application, rubrique « Mon compte », puis « Mon forfait et mes factures ».</p>', 'chaton', aled08e_mail_etiquette('Votre forfait', '#1F5E9E'));
        }
    } elseif ($forfaitNom !== '') {
        $h .= aled08e_mail_carte('ciel', '<p style="margin:6px 0 4px;font-size:22px;line-height:1.25;font-weight:bold;color:#2E2A47;">' . esc_html($forfaitNom) . '</p>'
            . '<p style="margin:0;font-size:15px;line-height:1.55;color:#4B4668;">Votre forfait est fait sur mesure pour vous. Son détail est dans votre application, rubrique « Mon compte ».</p>', 'chaton', aled08e_mail_etiquette('Votre forfait', '#1F5E9E'));
    }
    if ($articles > 0) {
        $h .= aled08e_mail_carte('rose',
            '<p style="margin:6px 0 2px;font-size:15px;color:#4B4668;">Votre boutique compte</p><p style="margin:0 0 10px;font-size:40px;line-height:1;font-weight:bold;color:#2E2A47;">' . $articles . ' <span style="font-size:18px;">article' . ($articles > 1 ? 's' : '') . '</span></p>'
            . '<p style="margin:0;font-size:15px;line-height:1.55;color:#4B4668;">Ajoutez-en autant que vous voulez, <b style="color:#2E2A47;">sans limite</b>, depuis votre application, rubrique « Ma boutique », puis « Mes articles ». Prix, photos, promos : tout se change de là.</p>',
            'mochi', aled08e_mail_etiquette('Votre boutique', '#A3305F'));
    }
    if ($parties) {
        $li = '';
        foreach ($parties as $k => $x) { $d = explode(' : ', $x, 2); $x = count($d) === 2 ? '<b style="color:#2E2A47;">' . esc_html($d[0]) . '</b> : ' . esc_html($d[1]) : esc_html($x); $li .= '<tr><td width="26" style="padding:6px 0;vertical-align:top;font-size:15px;color:#8C6CF2;font-weight:bold;">&#10022;</td><td style="padding:6px 0;font-size:15px;line-height:1.55;color:#4B4668;">' . $x . '</td></tr>'; }
        $h .= aled08e_mail_carte('lilas', '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px;">' . $li . '</table>', 'gelee', aled08e_mail_etiquette('Ce que contient votre site', '#5B3FC4'));
    }
    if ($manque) {
        $h .= aled08e_mail_carte('peche', '<p style="margin:6px 0 0;font-size:15px;line-height:1.6;color:#4B4668;">' . implode('<br>', array_map('esc_html', $manque)) . '</p>', 'bricou', aled08e_mail_etiquette('À ajouter quand vous pourrez', '#9C4220'));
    }
    $li = '';
    foreach ($reglages as [$m, $quoi, $ou]) $li .= '<tr><td width="44" style="padding:5px 0;vertical-align:middle;">' . aled08e_mail_monstre($m, 36) . '</td><td style="padding:5px 0;font-size:15px;line-height:1.45;color:#4B4668;"><b style="color:#2E2A47;">' . esc_html($quoi) . '</b><br><span style="font-size:13px;color:#176A4C;">' . esc_html($ou) . '</span></td></tr>';
    $h .= aled08e_mail_carte('menthe',
        '<p style="margin:6px 0 10px;font-size:15px;line-height:1.55;color:#4B4668;">Votre espace client, c’est l’application des Minis Monstres : tout votre site se paramètre de là, depuis votre téléphone.</p>'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">' . $li . '</table>'
        . aled08e_mail_bouton($espace, 'Ouvrir mon application', '#FFFFFF'), 'mascotte', aled08e_mail_etiquette('Tout se règle depuis votre application', '#176A4C'));
    if ($soldeDu) {
        // la création est souvent déjà payée en entier : il ne reste alors qu'à démarrer le forfait (jamais « Il reste 0 € »)
        $h .= aled08e_mail_carte('rose', '<p style="margin:6px 0 0;font-size:15px;line-height:1.6;color:#4B4668;">' . ($solde > 0 ? 'Il reste ' . esc_html(aled08e_euro_txt($solde)) . ' pour la création : en une fois, ou ' . esc_html(aled08e_fois_txt()) . '. Votre forfait démarre à ce moment-là. ' : 'Votre création est payée, merci ! Il ne reste qu’à démarrer votre forfait, pour l’hébergement et le suivi de votre site. ') . (aled08e_stripe_ready() ? 'Tout se fait dans votre application, onglet « Ma commande ».' : 'Je vous envoie le lien de paiement dans un e-mail séparé.') . '</p>', '', aled08e_mail_etiquette($solde > 0 ? 'Le solde de la création' : 'Votre forfait'));
    }
    $h .= $p('Votre site existe en deux apparences, claire et sombre. Il s’ouvre en clair, et vos visiteurs passent en sombre d’un geste avec le petit soleil ou la lune en haut du site.', 15)
        . '<p style="margin:16px 0 0;font-size:16px;line-height:1.6;color:#2E2A47;">Merci pour votre confiance,<br><b>La bande des Minis Monstres</b></p>';

    // la version texte, pour les messageries qui n'affichent pas le HTML
    $txt = 'Bonjour ' . $c['prenom'] . ",\n\nBonne nouvelle : votre site est en ligne !\n" . ($v1 ? "Voici la V1 de votre site, faite à partir de vos réponses. Un texte ou une photo à changer ? Faites-le vous-même depuis votre application (bouton « Modifier mon site moi-même »), ou demandez-le-nous dans « Mes modifications ».\n" : '') . ($site ? 'Adresse : ' . $site . "\n" : '') . "\n"
        . ($total > 0 ? 'Votre site compte ' . $total . ' pages' . ($google > 0 ? ', dont ' . $google . ' pages de visibilité Google : autant de portes d’entrée sur votre site' : '') . ".\n\n" : ($google > 0 ? 'Votre site compte ' . $google . " pages de visibilité Google : autant de portes d’entrée sur votre site.\n\n" : ''))
        . ($offertes > 0 ? 'Votre formule ' . $typeNom . ' comprend ' . $formule . ' pages. Les ' . $offertes . " pages en plus vous sont offertes par les Minis Monstres.\n\n" : '')
        . ($offerts ? "Offert par les Minis Monstres :\n" . implode("\n", array_map(function ($o) { return '- ' . $o[0] . ' : ' . $o[1] . ', offert'; }, $offerts)) . "\n\n" : ($forfaitNom !== '' ? 'Votre forfait : ' . $forfaitNom . " (le détail est dans votre application, rubrique Mon compte).\n\n" : ''))
        . ($articles > 0 ? 'Votre boutique compte ' . $articles . ' article' . ($articles > 1 ? 's' : '') . ". Ajoutez-en autant que vous voulez, sans limite, depuis votre application (Ma boutique, puis Mes articles).\n\n" : '')
        . ($res !== '' ? "Ce que contient votre site :\n" . $res . "\n\n" : '')
        . "Tout se règle depuis votre application (votre espace client) :\n" . implode("\n", array_map(function ($r) { return '- ' . $r[1] . ' (' . $r[2] . ')'; }, $reglages)) . "\n" . aled08e_url() . "\n\n"
        . ($soldeDu ? ($solde > 0 ? 'Il reste ' . aled08e_euro_txt($solde) . ' pour la création : en une fois, ou ' . aled08e_fois_txt() . ". Votre forfait démarre à ce moment-là.\n\n" : "Votre création est payée, merci ! Il ne reste qu’à démarrer votre forfait, pour l’hébergement et le suivi de votre site : dans votre application, onglet « Ma commande ».\n\n") : '')
        . "Votre site existe en deux apparences, claire et sombre. Il s’ouvre en clair, et vos visiteurs passent en sombre avec le petit soleil ou la lune en haut du site.\n\nMerci pour votre confiance,\nLa bande des Minis Monstres\n";
    $alt = function ($m) use ($txt) { $m->AltBody = $txt; };
    add_action('phpmailer_init', $alt, 20);
    wp_mail($vers !== '' ? $vers : $c['email'], ($vers !== '' ? '[Aperçu pour ' . $c['prenom'] . '] ' : '') . 'Votre site est en ligne', aled08e_mail_coque('Votre site est en ligne', $h, 'Votre site est en ligne : voici ce qu’il contient, et comment tout régler depuis votre application.'), array_merge(['Content-Type: text/html; charset=UTF-8'], array_values(array_filter((array) aled08e_mail_headers('Les Minis Monstres <' . aled08e_to() . '>'), function ($e) { return stripos($e, 'content-type:') !== 0; }))));
    remove_action('phpmailer_init', $alt, 20);
}

/* Rappel quotidien : noms de domaine à réserver (commandes payées) */
function aled08e_cmd_rappel_domaines() {
    $list = [];
    if (function_exists('aled08e_registrar') && aled08e_registrar() === 'ovh') return; // l'automate achète les domaines chez OVH
    foreach (aled08e_cmd_par_statut(['payee', 'en_creation']) as $c) {
        if ($c['domaine'] && !$c['domaine_mien'] && $c['domaine_statut'] === 'a_reserver') $list[] = $c;
    }
    if (!$list) return;
    $corps = count($list) . ' nom(s) de domaine à réserver chez votre registrar (par exemple https://www.ovh.com/manager/ ou https://clients.o2switch.fr) :' . "\n\n";
    foreach ($list as $c) {
        $corps .= $c['domaine'] . ' (commande ' . $c['ref'] . ")\nTitulaire :\n" . aled08e_cmd_titulaire_txt($c) . "\nFiche : " . aled08e_cmd_admin_url($c['id']) . "\n\n";
    }
    $corps .= "Quand c’est fait, cliquez « Domaine réservé » dans la fiche de la commande : ce rappel s’arrête.\n";
    wp_mail(aled08e_to(), 'Rappel : ' . count($list) . ' nom(s) de domaine à réserver', $corps, aled08e_mail_headers());
}
add_action('aled08_quotidien', 'aled08e_cmd_rappel_domaines', 20);

/* À la réception : le reste de la création (et le démarrage du forfait) est-il encore à régler ? */
/* Le paiement en plusieurs fois passe par un organisme externe (Alma, Klarna), sur la page de paiement Stripe :
 * il avance la somme, le client le rembourse. « en 3 ou 4 fois avec Alma ou Klarna » */
function aled08e_fois_txt() {
    $f = (array) (aled08e_data()['fractionne'] ?? []);
    return 'en ' . ($f['fois'] ?? '3 ou 4') . ' fois avec ' . ($f['organismes'] ?? 'Alma ou Klarna');
}
function aled08e_cmd_reception_due($c) {
    if ($c['statut'] !== 'en_ligne' || !empty($c['reception_payee']) || !empty($c['solde_paye'])) return false;
    if ((float) $c['montants']['solde'] > 0) return true;
    // la création est déjà payée en entier : il reste à démarrer le forfait (sauf forfait Autonome ou forfait offert)
    return !aled08e_est_seule($c['forfait']) && !($c['user'] && aled08e_meta($c['user'], 'offert') === '1');
}
/* Montants recalculés pour le choix fait à la réception (n = 0 : en une fois ; 6 ou 12 : en plusieurs fois, forfait au mois) */
function aled08e_cmd_montants_reception($c, $n) {
    $cfg = ['type' => $c['type'], 'forfait' => $c['forfait'], 'periode' => $n ? 'mois' : $c['periode'], 'lissage' => $n, 'options' => $c['options'], 'pages_plus' => $c['pages_plus'] ?? 0, 'remise' => (int) ($c['remise'] ?? 0), 'remise_sur' => (string) ($c['remise_sur'] ?? '')];
    return aled08e_cmd_montants($cfg);
}
