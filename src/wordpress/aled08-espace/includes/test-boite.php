<?php
/**
 * Les Minis Monstres : le test de la boîte, chaque soir (Alex, 28 novembre 2026 : « on peut faire ça, un test tous les soirs »).
 *
 * But : savoir tout de suite si nos mails de prospection arrivent en boîte de réception ou en indésirables.
 *  1. À 17 h 30 (heure de Paris), chaque jour, le site envoie un vrai mail de prospection (le gabarit validé, avec la vidéo,
 *     au nom d'une entreprise d'exemple) par le même chemin que les vrais mails, à l'adresse de test d'Alex (sa boîte Gmail
 *     avec « +test », réglage aled08_px_test_adresse) : un mail par adresse d'envoi (prospection-envoi.php, 29 novembre 2026).
 *  2. À 17 h 47, le Répondeur regarde dans Gmail où chacun est arrivé (son poste lui donne « test_boite ») et le dit au site :
 *     POST /aled08/v1/atelier/test-boite {expediteur, resultat, details}. Puis il archive ces seuls messages de test.
 *  3. À 18 h 15, le bilan du soir donne le résultat ; s'il est mauvais, il passe en tête (IMPORTANT).
 * Les règles : l'adresse principale, deux mauvais tests de suite → les envois ralentis de moitié jusqu'à un test bon ;
 * l'adresse du site (qui sert aussi aux clients), un seul mauvais test → la prospection s'y arrête tout de suite
 * (option aled08_px_exp2_arret, Alex seul la rallume).
 * Limite connue : la boîte d'Alex connaît déjà nos adresses, elle peut être plus indulgente qu'une boîte inconnue.
 */
defined('ABSPATH') || exit;

function aled08e_tb_adresse() {
    $a = (string) get_option('aled08_px_test_adresse', '');
    if (is_email($a)) return $a;
    $to = (string) (function_exists('aled08e_to') ? aled08e_to() : get_option('admin_email'));
    return preg_match('/^([^@+]+)@(gmail\.com|googlemail\.com)$/i', $to, $m) ? $m[1] . '+test@' . $m[2] : $to;
}
/* Les adresses testées : toutes celles qui prospectent, plus l'adresse du site même arrêtée (elle sert aux clients) */
function aled08e_tb_expediteurs() {
    $l = ['contact@lesminismonstres.fr'];
    if (defined('ALED08E_PX_EXP_SITE')) $l[] = ALED08E_PX_EXP_SITE;
    // les domaines de prospection en plus (.com), dès qu'ils sont prêts, même en pause (le test dit quand ils vont mieux)
    if (function_exists('aled08e_px_exp_extras_adresses')) foreach (aled08e_px_exp_extras_adresses() as $a) if (aled08e_px_exp_dns_ok($a)) $l[] = $a;
    return $l;
}
function aled08e_tb_principal($exp) { return strcasecmp($exp, 'contact@lesminismonstres.fr') === 0; }
function aled08e_tb_option($exp) { return aled08e_tb_principal($exp) ? 'aled08_px_test_boite' : 'aled08_px_test_boite_' . sanitize_key(str_replace(['@', '.'], '_', $exp)); }
function aled08e_tb_etat($exp = 'contact@lesminismonstres.fr') {
    $v = ['envoye_le' => 0, 'resultat' => '', 'details' => '', 'vu_le' => 0, 'historique' => []];
    $e = get_option(aled08e_tb_option($exp), []);
    return is_array($e) ? $e + $v : $v;
}
function aled08e_tb_libelles() {
    return ['principale' => 'arrivé en boîte de réception (onglet Principale)', 'promotions' => 'arrivé dans l’onglet Promotions (pas en indésirables, mais moins vu)',
        'autre_onglet' => 'arrivé dans un autre onglet (Réseaux sociaux, Notifications ou Forums)', 'indesirables' => 'arrivé en INDÉSIRABLES', 'introuvable' => 'introuvable dans la boîte (sans doute en indésirables, ou bloqué)'];
}
function aled08e_tb_mauvais($r) { return in_array($r, ['indesirables', 'introuvable'], true); }

/* Les mails de test : le vrai gabarit, une entreprise d'exemple, la vidéo de son métier, un par adresse d'envoi */
function aled08e_tb_envoyer() {
    if (!function_exists('aled08e_px_mail') || !function_exists('aled08e_px_active') || !aled08e_px_active()) return false;
    $p = aled08e_px_exemple();
    $p += ['metier' => 'Boulangerie pâtisserie', 'ville' => 'Charleville-Mézières']; // un métier qui a sa vidéo : le mail de test est complet
    $m = $p['morceaux'];
    if (function_exists('aled08e_px_apercu_essai')) $p['apercu_lien'] = aled08e_px_apercu_essai($p, $m);
    $p['domaine_libre'] = '';
    $mail = aled08e_px_mail($p, $m, 'envoyer', 'MAIL' . aled08e_px_remise() . '-TEST', time() + aled08e_px_offre()['jours'] * DAY_IN_SECONDS);
    $tous = true;
    foreach (aled08e_tb_expediteurs() as $exp) {
        $ok = aled08e_px_poster(aled08e_tb_adresse(), $mail, 0, false, $exp);
        $e = aled08e_tb_etat($exp);
        if ($e['envoye_le'] && $e['resultat'] === '') $e['historique'][] = ['le' => (int) $e['envoye_le'], 'resultat' => 'non_verifie'];
        $e['historique'] = array_slice((array) $e['historique'], -14);
        $e['envoye_le'] = $ok ? time() : 0; $e['resultat'] = ''; $e['details'] = $ok ? '' : 'Le mail de test n’est pas parti (wp_mail).'; $e['vu_le'] = 0; $e['sujet'] = $mail['sujet'];
        update_option(aled08e_tb_option($exp), $e, false);
        $tous = $tous && $ok;
    }
    return $tous;
}
/* Les tests en attente de lecture (envoyés il y a moins de 20 heures, pas encore vus) : ce que le Répondeur doit faire */
function aled08e_tb_a_verifier() {
    $adr = aled08e_tb_adresse();
    $tests = [];
    foreach (aled08e_tb_expediteurs() as $exp) {
        $e = aled08e_tb_etat($exp);
        if (!$e['envoye_le'] || $e['resultat'] !== '' || time() - (int) $e['envoye_le'] > 20 * HOUR_IN_SECONDS) continue;
        $tests[] = ['expediteur' => $exp, 'envoye_le' => wp_date('Y-m-d H:i', (int) $e['envoye_le']),
            'recherche' => 'from:' . $exp . ' to:' . $adr . ' newer_than:1d', 'recherche_indesirables' => 'in:spam from:' . $exp . ' to:' . $adr . ' newer_than:1d'];
    }
    if (!$tests) return null;
    return [
        'adresse' => $adr, 'sujet' => (string) (aled08e_tb_etat()['sujet'] ?? ''), 'tests' => $tests,
        'consigne' => 'Un test par adresse d’envoi (« tests »). Pour chacun : seulement ses deux recherches. Gmail peut ranger les mails de test dans une conversation avec d’autres : prends seulement le message envoyé par « expediteur » à « adresse » et reçu après « envoye_le » (le plus récent). Regarde ses étiquettes (labelIds) : SPAM = indesirables ; INBOX avec CATEGORY_PROMOTIONS = promotions ; INBOX avec CATEGORY_SOCIAL, CATEGORY_UPDATES ou CATEGORY_FORUMS = autre_onglet ; INBOX sinon = principale. Rien trouvé par les deux recherches = introuvable. Envoie POST /aled08/v1/atelier/test-boite {"expediteur": "…", "resultat": "…", "details": "une phrase : les étiquettes vues"}. Puis archive ce seul message de test (unlabel_message : retire l’étiquette INBOX de ce message-là, pas de la conversation), pour ne pas encombrer la boîte d’Alex. Ne touche à aucun autre mail.',
    ];
}
function aled08e_tb_noter($d) {
    $r = sanitize_key((string) ($d['resultat'] ?? ''));
    if (!isset(aled08e_tb_libelles()[$r])) return new WP_Error('aled08_tb', 'resultat : principale, promotions, autre_onglet, indesirables ou introuvable.', ['status' => 400]);
    $exp = sanitize_email((string) ($d['expediteur'] ?? 'contact@lesminismonstres.fr'));
    if (!in_array(strtolower($exp), array_map('strtolower', aled08e_tb_expediteurs()), true)) return new WP_Error('aled08_tb', 'expediteur : une des adresses d’envoi (' . implode(', ', aled08e_tb_expediteurs()) . ').', ['status' => 400]);
    $e = aled08e_tb_etat($exp);
    if (!$e['envoye_le']) return new WP_Error('aled08_tb', 'Aucun mail de test en attente pour ' . $exp . '.', ['status' => 409]);
    $e['resultat'] = $r; $e['details'] = sanitize_text_field(mb_substr((string) ($d['details'] ?? ''), 0, 300)); $e['vu_le'] = time();
    $e['historique'][] = ['le' => (int) $e['envoye_le'], 'resultat' => $r];
    $e['historique'] = array_slice((array) $e['historique'], -14);
    update_option(aled08e_tb_option($exp), $e, false);
    $h = array_values((array) $e['historique']);
    $n = count($h);
    $note = '';
    if (aled08e_tb_principal($exp)) {
        // l'adresse principale : deux mauvais tests de suite → la moitié du quota, jusqu'au prochain bon test
        $ralentir = $n >= 2 && aled08e_tb_mauvais($h[$n - 1]['resultat'] ?? '') && aled08e_tb_mauvais($h[$n - 2]['resultat'] ?? '');
        if ($ralentir && !get_option('aled08_px_ralenti')) update_option('aled08_px_ralenti', time(), false);
        if (!aled08e_tb_mauvais($r) && get_option('aled08_px_ralenti')) delete_option('aled08_px_ralenti');
        if ($ralentir) $note = ' Deuxième soir de suite : les envois sont ralentis (moitié du quota) jusqu’à un test bon.';
    } elseif (defined('ALED08E_PX_EXP_SITE') && strcasecmp($exp, ALED08E_PX_EXP_SITE) !== 0) {
        // un domaine de prospection (.com) : deux mauvais tests de suite → en pause, jusqu'au prochain bon test
        $p = get_option('aled08_px_exp_pause', []); if (!is_array($p)) $p = [];
        $deux = $n >= 2 && aled08e_tb_mauvais($h[$n - 1]['resultat'] ?? '') && aled08e_tb_mauvais($h[$n - 2]['resultat'] ?? '');
        if ($deux && empty($p[$exp])) { $p[$exp] = time(); update_option('aled08_px_exp_pause', $p, false); $note = ' Deuxième soir de suite : cette adresse est en pause jusqu’à un test bon.'; }
        if (!aled08e_tb_mauvais($r) && !empty($p[$exp])) { unset($p[$exp]); update_option('aled08_px_exp_pause', $p, false); }
        // le palier : 14 bons soirs de suite à son plafond → 25 de plus (jusqu'à 100) ; un mauvais test → 25 de moins (pas sous 50)
        $pal = get_option('aled08_px_exp_palier', []); if (!is_array($pal)) $pal = [];
        $actuel = !empty($pal[$exp]) ? (int) $pal[$exp]['max'] : 50;
        $bons = 0; for ($i = $n - 1; $i >= 0 && !aled08e_tb_mauvais($h[$i]['resultat'] ?? 'x') && ($h[$i]['resultat'] ?? '') !== 'non_verifie'; $i--) $bons++;
        $s = function_exists('aled08e_px_exp_secondaires') ? (aled08e_px_exp_secondaires()[$exp] ?? null) : null;
        $auPlafond = $s && aled08e_px_exp_quota($s, null, true) >= $actuel;
        if (!aled08e_tb_mauvais($r) && $auPlafond && $bons >= 14 && $actuel < 100 && (empty($pal[$exp]['depuis']) || $pal[$exp]['depuis'] < time() - 14 * DAY_IN_SECONDS)) {
            $pal[$exp] = ['max' => $actuel + 25, 'avant' => $actuel, 'depuis' => time()]; update_option('aled08_px_exp_palier', $pal, false);
            $note = ' 14 bons soirs de suite : cette adresse peut monter à ' . ($actuel + 25) . ' mails par jour.';
        } elseif (aled08e_tb_mauvais($r) && $actuel > 50) {
            $pal[$exp] = ['max' => $actuel - 25, 'avant' => $actuel - 25, 'depuis' => time()]; update_option('aled08_px_exp_palier', $pal, false);
        }
    } elseif (aled08e_tb_mauvais($r) && !get_option('aled08_px_exp2_arret')) {
        // l'adresse du site sert aussi aux clients : au premier mauvais test, plus de prospection depuis elle (Alex, 29 novembre 2026)
        update_option('aled08_px_exp2_arret', time(), false);
        $note = ' La prospection depuis cette adresse est arrêtée tout de suite : elle ne sert plus qu’aux clients. Alex seul la rallume.';
    }
    if (aled08e_tb_mauvais($r) && function_exists('aled08e_memoire_ajouter')) aled08e_memoire_ajouter('journal', 'Test de la boîte (' . $exp . ') : ' . aled08e_tb_libelles()[$r], 'Le mail de test du soir envoyé depuis ' . $exp . ' est ' . aled08e_tb_libelles()[$r] . '.' . $note, 0, 'repondeur');
    return ['ok' => true, 'expediteur' => $exp, 'resultat' => $r, 'envois_ralentis' => (bool) get_option('aled08_px_ralenti'), 'adresse_du_site_arretee' => (bool) get_option('aled08_px_exp2_arret')];
}
/* Le quota ralenti après deux mauvais tests de l'adresse principale (lu par aled08e_px_plafond_creneau et prospection-envoi.php) */
function aled08e_tb_facteur() { return get_option('aled08_px_ralenti') ? 0.5 : 1; }

/* Les lignes du bilan du soir, et l'alerte quand c'est mauvais */
function aled08e_tb_bilan() {
    $lib = aled08e_tb_libelles();
    $lignes = []; $alertes = [];
    foreach (aled08e_tb_expediteurs() as $exp) {
        $e = aled08e_tb_etat($exp);
        $qui = (aled08e_tb_principal($exp) || !defined('ALED08E_PX_EXP_SITE') || strcasecmp($exp, ALED08E_PX_EXP_SITE) !== 0) ? $exp : $exp . ' (l’adresse du site)';
        if (!$e['envoye_le'] || time() - (int) $e['envoye_le'] > 20 * HOUR_IN_SECONDS) { $lignes[] = 'Test de la boîte, ' . $qui . ' : pas de mail de test ce soir' . ($e['details'] !== '' ? ' (' . $e['details'] . ')' : '') . '.'; continue; }
        if ($e['resultat'] === '') { $lignes[] = 'Test de la boîte, ' . $qui . ' : le mail de test est parti à ' . wp_date('G \h i', (int) $e['envoye_le']) . ', mais le Répondeur n’a pas encore regardé où il est arrivé.'; continue; }
        $lignes[] = 'Test de la boîte, ' . $qui . ' : ' . $lib[$e['resultat']] . '.';
        if (aled08e_tb_mauvais($e['resultat'])) {
            if (aled08e_tb_principal($exp)) $alertes[] = 'Le mail de test de ce soir, envoyé depuis ' . $exp . ', est ' . $lib[$e['resultat']] . '.' . (get_option('aled08_px_ralenti') ? ' C’est le deuxième soir de suite : les envois sont ralentis tout seuls (moitié du quota) jusqu’à un test bon.' : ' Si demain c’est pareil, les envois seront ralentis tout seuls.');
            elseif (defined('ALED08E_PX_EXP_SITE') && strcasecmp($exp, ALED08E_PX_EXP_SITE) === 0) $alertes[] = 'Le mail de test de ce soir, envoyé depuis l’adresse du site (' . $exp . '), est ' . $lib[$e['resultat']] . '. La prospection depuis cette adresse est arrêtée : elle ne sert plus qu’aux clients (pour la rallumer, il faut votre accord).';
            else $alertes[] = 'Le mail de test de ce soir, envoyé depuis ' . $exp . ', est ' . $lib[$e['resultat']] . '.' . (!empty(((array) get_option('aled08_px_exp_pause', []))[$exp]) ? ' C’est le deuxième soir de suite : cette adresse est en pause jusqu’à un test bon (les autres continuent).' : ' Si demain c’est pareil, elle sera mise en pause toute seule.');
        }
    }
    if (function_exists('aled08e_px_exp_bilan_lignes')) foreach (aled08e_px_exp_bilan_lignes() as $x) $lignes[] = $x;
    if (get_option('aled08_px_exp2_arret') && !$alertes) $lignes[] = 'La prospection depuis l’adresse du site est arrêtée depuis le ' . wp_date('j F', (int) get_option('aled08_px_exp2_arret')) . ' (un test mauvais) : elle ne sert plus qu’aux clients.';
    return ['ligne' => implode("\n", $lignes), 'alerte' => implode("\n- ", $alertes)];
}

/* Chaque jour à 17 h 30, heure de Paris (une tâche à usage unique, reprogrammée : elle suit l'heure d'été) */
function aled08e_tb_prochain() {
    $d = new DateTime('now', wp_timezone());
    $d->setTime(17, 30, 0);
    if ($d->getTimestamp() <= time() + 60) $d->modify('+1 day');
    return $d->getTimestamp();
}
add_action('aled08e_tb_envoi', function () {
    aled08e_tb_envoyer();
    if (!wp_next_scheduled('aled08e_tb_envoi')) wp_schedule_single_event(aled08e_tb_prochain(), 'aled08e_tb_envoi');
});
add_action('init', function () {
    if (!wp_next_scheduled('aled08e_tb_envoi')) wp_schedule_single_event(aled08e_tb_prochain(), 'aled08e_tb_envoi');
}, 46);

add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/atelier/test-boite', [
        ['methods' => 'GET', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function () {
            $etats = [];
            foreach (aled08e_tb_expediteurs() as $exp) $etats[$exp] = aled08e_tb_etat($exp);
            return new WP_REST_Response(['etats' => $etats, 'a_verifier' => aled08e_tb_a_verifier(), 'adresse' => aled08e_tb_adresse(), 'envois_ralentis' => (bool) get_option('aled08_px_ralenti'), 'adresse_du_site_arretee' => (bool) get_option('aled08_px_exp2_arret')], 200);
        }],
        ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function (WP_REST_Request $r) {
            $d = (array) $r->get_json_params();
            // « envoyer » : un test tout de suite (pour vérifier sans attendre le soir)
            if (($d['faire'] ?? '') === 'envoyer') return new WP_REST_Response(['ok' => aled08e_tb_envoyer(), 'adresse' => aled08e_tb_adresse(), 'expediteurs' => aled08e_tb_expediteurs()], 200);
            $x = aled08e_tb_noter($d);
            return is_wp_error($x) ? $x : new WP_REST_Response($x, 200);
        }],
    ]);
});
