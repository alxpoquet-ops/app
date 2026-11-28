<?php
/**
 * Les Minis Monstres : le test de la boîte, chaque soir (Alex, 28 novembre 2026 : « on peut faire ça, un test tous les soirs »).
 *
 * But : savoir tout de suite si nos mails de prospection arrivent en boîte de réception ou en indésirables.
 *  1. À 17 h 30 (heure de Paris), chaque jour, le site envoie un vrai mail de prospection (le gabarit validé, avec la vidéo,
 *     au nom d'une entreprise d'exemple) par le même chemin que les vrais mails, à l'adresse de test d'Alex
 *     (sa boîte Gmail avec « +test » : alx.poquet+test@gmail.com, réglage aled08_px_test_adresse).
 *  2. À 17 h 47, le Répondeur regarde dans Gmail où il est arrivé (son poste lui donne « test_boite ») et le dit au site :
 *     POST /aled08/v1/atelier/test-boite {resultat, details}. Puis il archive ce seul message de test.
 *  3. À 18 h 15, le bilan du soir donne le résultat ; s'il est mauvais, il passe en tête (IMPORTANT).
 * Limite connue : la boîte d'Alex connaît déjà notre adresse, elle peut être plus indulgente qu'une boîte inconnue.
 * Si le test est mauvais deux soirs de suite, les envois sont ralentis tout seuls (moitié du quota) jusqu'à un test bon.
 */
defined('ABSPATH') || exit;

function aled08e_tb_adresse() {
    $a = (string) get_option('aled08_px_test_adresse', '');
    if (is_email($a)) return $a;
    $to = (string) (function_exists('aled08e_to') ? aled08e_to() : get_option('admin_email'));
    return preg_match('/^([^@+]+)@(gmail\.com|googlemail\.com)$/i', $to, $m) ? $m[1] . '+test@' . $m[2] : $to;
}
function aled08e_tb_etat() { $e = get_option('aled08_px_test_boite', []); return is_array($e) ? $e + ['envoye_le' => 0, 'resultat' => '', 'details' => '', 'vu_le' => 0, 'historique' => []] : ['envoye_le' => 0, 'resultat' => '', 'details' => '', 'vu_le' => 0, 'historique' => []]; }
function aled08e_tb_libelles() {
    return ['principale' => 'arrivé en boîte de réception (onglet Principale)', 'promotions' => 'arrivé dans l’onglet Promotions (pas en indésirables, mais moins vu)',
        'autre_onglet' => 'arrivé dans un autre onglet (Réseaux sociaux, Notifications ou Forums)', 'indesirables' => 'arrivé en INDÉSIRABLES', 'introuvable' => 'introuvable dans la boîte (sans doute en indésirables, ou bloqué)'];
}

/* Le mail de test : le vrai gabarit, une entreprise d'exemple, la vidéo de son métier, envoyé comme un vrai premier mail */
function aled08e_tb_envoyer() {
    if (!function_exists('aled08e_px_mail') || !function_exists('aled08e_px_active') || !aled08e_px_active()) return false;
    $p = aled08e_px_exemple();
    $p += ['metier' => 'Boulangerie pâtisserie', 'ville' => 'Charleville-Mézières']; // un métier qui a sa vidéo : le mail de test est complet
    $m = $p['morceaux'];
    if (function_exists('aled08e_px_apercu_essai')) $p['apercu_lien'] = aled08e_px_apercu_essai($p, $m);
    $p['domaine_libre'] = '';
    $mail = aled08e_px_mail($p, $m, 'envoyer', 'MAIL' . aled08e_px_remise() . '-TEST', time() + aled08e_px_offre()['jours'] * DAY_IN_SECONDS);
    $ok = aled08e_px_poster(aled08e_tb_adresse(), $mail, 0);
    $e = aled08e_tb_etat();
    if ($e['envoye_le'] && $e['resultat'] === '') $e['historique'][] = ['le' => (int) $e['envoye_le'], 'resultat' => 'non_verifie'];
    $e['historique'] = array_slice((array) $e['historique'], -14);
    $e['envoye_le'] = $ok ? time() : 0; $e['resultat'] = ''; $e['details'] = $ok ? '' : 'Le mail de test n’est pas parti (wp_mail).'; $e['vu_le'] = 0; $e['sujet'] = $mail['sujet'];
    update_option('aled08_px_test_boite', $e, false);
    return (bool) $ok;
}
/* Le test en attente de lecture (envoyé il y a moins de 20 heures, pas encore vu) : ce que le Répondeur doit faire */
function aled08e_tb_a_verifier() {
    $e = aled08e_tb_etat();
    if (!$e['envoye_le'] || $e['resultat'] !== '' || time() - (int) $e['envoye_le'] > 20 * HOUR_IN_SECONDS) return null;
    $adr = aled08e_tb_adresse();
    return [
        'envoye_le' => wp_date('Y-m-d H:i', (int) $e['envoye_le']), 'adresse' => $adr, 'sujet' => (string) ($e['sujet'] ?? ''),
        'recherche' => 'to:' . $adr . ' newer_than:1d',
        'recherche_indesirables' => 'in:spam to:' . $adr . ' newer_than:1d',
        'consigne' => 'Fais seulement ces deux recherches. Gmail peut ranger le mail de test dans une conversation avec d’autres : prends seulement le message envoyé à « adresse » et reçu après « envoye_le » (le plus récent). Regarde ses étiquettes (labelIds) : SPAM = indesirables ; INBOX avec CATEGORY_PROMOTIONS = promotions ; INBOX avec CATEGORY_SOCIAL, CATEGORY_UPDATES ou CATEGORY_FORUMS = autre_onglet ; INBOX sinon = principale. Rien trouvé par les deux recherches = introuvable. Envoie POST /aled08/v1/atelier/test-boite {"resultat": "…", "details": "une phrase : les étiquettes vues"}. Puis archive ce seul message de test (unlabel_message : retire l’étiquette INBOX de ce message-là, pas de la conversation), pour ne pas encombrer la boîte d’Alex. Ne touche à aucun autre mail.',
    ];
}
function aled08e_tb_noter($d) {
    $r = sanitize_key((string) ($d['resultat'] ?? ''));
    if (!isset(aled08e_tb_libelles()[$r])) return new WP_Error('aled08_tb', 'resultat : principale, promotions, autre_onglet, indesirables ou introuvable.', ['status' => 400]);
    $e = aled08e_tb_etat();
    if (!$e['envoye_le']) return new WP_Error('aled08_tb', 'Aucun mail de test en attente.', ['status' => 409]);
    $e['resultat'] = $r; $e['details'] = sanitize_text_field(mb_substr((string) ($d['details'] ?? ''), 0, 300)); $e['vu_le'] = time();
    $e['historique'][] = ['le' => (int) $e['envoye_le'], 'resultat' => $r];
    $e['historique'] = array_slice((array) $e['historique'], -14);
    update_option('aled08_px_test_boite', $e, false);
    // deux mauvais tests de suite : on ralentit tout seul (la moitié du quota) jusqu'au prochain bon test
    $mauvais = function ($x) { return in_array($x['resultat'] ?? '', ['indesirables', 'introuvable'], true); };
    $h = array_values((array) $e['historique']);
    $n = count($h);
    $ralentir = $n >= 2 && $mauvais($h[$n - 1]) && $mauvais($h[$n - 2]);
    if ($ralentir && !get_option('aled08_px_ralenti')) update_option('aled08_px_ralenti', time(), false);
    if (!$mauvais($h[$n - 1]) && get_option('aled08_px_ralenti')) delete_option('aled08_px_ralenti');
    if ($mauvais($h[$n - 1]) && function_exists('aled08e_memoire_ajouter')) aled08e_memoire_ajouter('journal', 'Test de la boîte : ' . aled08e_tb_libelles()[$r], 'Le mail de test du soir est ' . aled08e_tb_libelles()[$r] . '.' . ($ralentir ? ' Deuxième soir de suite : les envois sont ralentis (moitié du quota) jusqu’à un test bon.' : ''), 0, 'repondeur');
    return ['ok' => true, 'resultat' => $r, 'envois_ralentis' => (bool) get_option('aled08_px_ralenti')];
}
/* Le quota ralenti après deux mauvais tests (lu par aled08e_px_plafond_creneau, prospection-plus.php) */
function aled08e_tb_facteur() { return get_option('aled08_px_ralenti') ? 0.5 : 1; }

/* Les lignes du bilan du soir, et l'alerte quand c'est mauvais */
function aled08e_tb_bilan() {
    $e = aled08e_tb_etat();
    $lib = aled08e_tb_libelles();
    if (!$e['envoye_le'] || time() - (int) $e['envoye_le'] > 20 * HOUR_IN_SECONDS) return ['ligne' => 'Test de la boîte : pas de mail de test ce soir' . ($e['details'] !== '' ? ' (' . $e['details'] . ')' : '') . '.', 'alerte' => ''];
    if ($e['resultat'] === '') return ['ligne' => 'Test de la boîte : le mail de test est parti à ' . wp_date('G \h i', (int) $e['envoye_le']) . ', mais le Répondeur n’a pas encore regardé où il est arrivé.', 'alerte' => ''];
    $ligne = 'Test de la boîte (le vrai mail de prospection, envoyé ce soir à ' . aled08e_tb_adresse() . ') : ' . $lib[$e['resultat']] . '.';
    $alerte = '';
    if (in_array($e['resultat'], ['indesirables', 'introuvable'], true)) $alerte = 'Le mail de test de ce soir est ' . $lib[$e['resultat']] . '.' . (get_option('aled08_px_ralenti') ? ' C’est le deuxième soir de suite : les envois sont ralentis tout seuls (moitié du quota) jusqu’à un test bon.' : ' Si demain c’est pareil, les envois seront ralentis tout seuls.');
    return ['ligne' => $ligne, 'alerte' => $alerte];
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
            return new WP_REST_Response(['etat' => aled08e_tb_etat(), 'a_verifier' => aled08e_tb_a_verifier(), 'adresse' => aled08e_tb_adresse(), 'envois_ralentis' => (bool) get_option('aled08_px_ralenti')], 200);
        }],
        ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function (WP_REST_Request $r) {
            $d = (array) $r->get_json_params();
            // « envoyer » : un test tout de suite (pour vérifier sans attendre le soir)
            if (($d['faire'] ?? '') === 'envoyer') return new WP_REST_Response(['ok' => aled08e_tb_envoyer(), 'adresse' => aled08e_tb_adresse()], 200);
            $x = aled08e_tb_noter($d);
            return is_wp_error($x) ? $x : new WP_REST_Response($x, 200);
        }],
    ]);
});
