<?php
/**
 * Les mois de forfait Mini offerts (6 avec le Site Starter comme avec le Site Ultra, jeu-concours).
 * aled08e_mois_offerts_ajouter :
 *  - abonnement Stripe en cours : ses factures sont suspendues (pause_collection, factures annulées) jusqu'à la nouvelle date ;
 *  - forfait déjà offert (lot du jeu-concours) : la date de fin recule ;
 *  - forfait pas encore démarré : les mois sont gardés (méta aled08_mois_offerts) et deviennent une période d'essai au démarrage
 *    du forfait (includes/stripe.php, trial_end).
 * Le parrainage, qui utilisait aussi ces mois, est arrêté depuis le 6 décembre 2026 (Alex : « Retire le parrainage entièrement du
 * site, on fait plus ») et son code est retiré.
 */
defined('ABSPATH') || exit;

/* Ajoute des mois de forfait Mini offerts à un compte. Renvoie une phrase pour le journal. */
function aled08e_mois_offerts_ajouter($uid, $mois, $raison = '') {
    $uid = (int) $uid; $mois = (int) $mois;
    if (!$uid || $mois <= 0) return '';
    $sub = aled08e_meta($uid, 'stripe_subscription');
    // 1. un abonnement Stripe en cours : on suspend ses factures, et on rallonge si des mois sont déjà offerts
    if ($sub !== '' && in_array(aled08e_meta($uid, 'abonnement'), ['active', 'trialing', 'past_due'], true) && function_exists('aled08e_stripe_ready') && aled08e_stripe_ready()) {
        $s = aled08e_stripe_request('GET', '/v1/subscriptions/' . rawurlencode($sub), [], '', true);
        if (!is_wp_error($s) && !empty($s['id'])) {
            $depuis = max(time(), (int) ($s['pause_collection']['resumes_at'] ?? 0), (int) ($s['trial_end'] ?? 0));
            $fin = strtotime('+' . $mois . ' months', $depuis);
            $r = aled08e_stripe_request('POST', '/v1/subscriptions/' . rawurlencode($sub), ['pause_collection' => ['behavior' => 'void', 'resumes_at' => $fin]], 'mois-offerts-' . $uid . '-' . $fin, true);
            if (!is_wp_error($r)) {
                update_user_meta($uid, 'aled08_mois_offerts_jusquau', $fin);
                return aled08e_mois_txt($mois) . ' offerts : les factures du forfait reprennent le ' . aled08e_date_fr($fin, false) . '.';
            }
        }
    }
    // 2. le forfait est déjà offert (lot du jeu-concours) : la fin recule
    $offFin = (int) aled08e_meta($uid, 'offert_fin');
    if (aled08e_meta($uid, 'offert') === '1' && $offFin) {
        $fin = strtotime('+' . $mois . ' months', max(time(), $offFin));
        update_user_meta($uid, 'aled08_offert_fin', $fin);
        delete_user_meta($uid, 'aled08_offert_rappel');
        return aled08e_mois_txt($mois) . ' offerts : forfait offert jusqu’au ' . aled08e_date_fr($fin, false) . '.';
    }
    // 3. le forfait n'a pas commencé : les mois attendent son démarrage
    update_user_meta($uid, 'aled08_mois_offerts', (int) aled08e_meta($uid, 'mois_offerts') + $mois);
    return aled08e_mois_txt($mois) . ' offerts, gardés pour le démarrage du forfait (' . (int) aled08e_meta($uid, 'mois_offerts') . ' mois en tout).';
}

/* Les mois offerts encore à venir, en clair, pour l'espace client */
function aled08e_mois_offerts_txt($uid) {
    $attente = (int) aled08e_meta($uid, 'mois_offerts');
    $jusq = (int) aled08e_meta($uid, 'mois_offerts_jusquau');
    if ($jusq > time()) return 'Votre forfait Mini est offert jusqu’au ' . aled08e_date_fr($jusq, false) . '.';
    if ($attente > 0) return 'Vous avez ' . aled08e_mois_txt($attente) . ' de forfait Mini offerts, qui commenceront au démarrage de votre forfait.';
    return '';
}

/* Le compteur des mois offerts, sur l'Accueil de l'espace client */
function aled08e_mois_offerts_html($uid) {
    $moTxt = aled08e_mois_offerts_txt($uid);
    if ($moTxt === '') return '';
    return '<p class="pr-mo">' . aled08e_icon('gift') . '<span>' . esc_html($moTxt) . '</span></p>';
}

/* Une date en français, à l'heure de Paris, quelle que soit la langue réglée dans WordPress (« 5 mars 2027 à 18 h 16 ») */
function aled08e_date_fr($ts, $heure = true) {
    $mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    try { $d = new DateTime('@' . (int) $ts); $d->setTimezone(new DateTimeZone('Europe/Paris')); } catch (Exception $e) { return ''; }
    $j = (int) $d->format('j');
    $t = ($j === 1 ? '1er' : $j) . ' ' . $mois[(int) $d->format('n') - 1] . ' ' . $d->format('Y');
    return $heure ? $t . ' à ' . (int) $d->format('G') . ' h ' . $d->format('i') : $t;
}
