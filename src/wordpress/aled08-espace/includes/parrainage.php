<?php
/**
 * Le parrainage (25 novembre 2026, demande d'Alex : « montrer la puissance du parrainage »).
 *
 * Chaque compte a un code (aled08e_code, par exemple CAMILL-7KQ) et un lien /creer-mon-site/?code=CODE. Un nouveau client tape
 * ce code dans « Code promo ou parrainage » en commandant son site. UN MOIS après la mise en ligne de son site (décision d'Alex,
 * 25 novembre 2026 : le délai de rétractation passé, et le filleul toujours client) :
 *  - le filleul reçoit 3 mois de forfait Mini offerts (s'il a pris le forfait Mini ; 6 mois avant le 26 novembre 2026, Alex : « 6 mois c'est trop ») ;
 *  - le parrain reçoit 3 mois de forfait Mini offerts, pour CHAQUE filleul, sans limite.
 * Les mois offerts (aled08e_mois_offerts_ajouter) :
 *  - abonnement Stripe en cours : ses factures sont suspendues (pause_collection, factures annulées) jusqu'à la nouvelle date,
 *    rallongée de 3 mois à chaque filleul ;
 *  - forfait déjà offert (lot du jeu-concours) : la date de fin recule de 3 mois ;
 *  - forfait pas encore démarré : les mois sont gardés (méta aled08_mois_offerts) et deviennent une période d'essai au démarrage
 *    du forfait (includes/stripe.php, trial_end).
 * La durée vient de config.fidelite.parrainageMois (data.json : parrainageMois).
 *
 * ARRÊTÉ le 6 décembre 2026 (Alex : « Retire le parrainage entièrement du site, on fait plus ») : plus de page, plus de code dans
 * l'espace client, un code de parrainage n'est plus accepté à la commande. Les parrainages déjà enregistrés dans une commande
 * restent honorés (un mois après la mise en ligne), et les mois offerts gardent leur mécanique (offre, jeu-concours).
 */
defined('ABSPATH') || exit;

function aled08e_parrainage_mois() { return max(1, (int) (aled08e_data()['parrainageMois'] ?? 3)); }

/* Ajoute des mois de forfait Mini offerts à un compte. Renvoie une phrase pour le journal. */
function aled08e_mois_offerts_ajouter($uid, $mois, $raison = '') {
    $uid = (int) $uid; $mois = (int) $mois;
    if (!$uid || $mois <= 0) return '';
    $sub = aled08e_meta($uid, 'stripe_subscription');
    // 1. un abonnement Stripe en cours : on suspend ses factures, et on rallonge à chaque nouveau filleul
    if ($sub !== '' && in_array(aled08e_meta($uid, 'abonnement'), ['active', 'trialing', 'past_due'], true) && function_exists('aled08e_stripe_ready') && aled08e_stripe_ready()) {
        $s = aled08e_stripe_request('GET', '/v1/subscriptions/' . rawurlencode($sub), [], '', true);
        if (!is_wp_error($s) && !empty($s['id'])) {
            $depuis = max(time(), (int) ($s['pause_collection']['resumes_at'] ?? 0), (int) ($s['trial_end'] ?? 0));
            $fin = strtotime('+' . $mois . ' months', $depuis);
            $r = aled08e_stripe_request('POST', '/v1/subscriptions/' . rawurlencode($sub), ['pause_collection' => ['behavior' => 'void', 'resumes_at' => $fin]], 'parrainage-' . $uid . '-' . $fin, true);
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

/* Le site du filleul est en ligne : l'avantage est programmé un mois plus tard, et le parrain est prévenu */
function aled08e_parrainage_programmer($cmd) {
    if (empty($cmd['parrain']) || empty($cmd['user']) || get_post_meta($cmd['id'], '_aled08_parrain_prevenu', true) || get_post_meta($cmd['id'], '_aled08_parrain_le', true)) return;
    $p = aled08e_user_by_code($cmd['parrain']);
    if (!$p || (int) $p->ID === (int) $cmd['user']) return;
    $le = strtotime('+1 month');
    update_post_meta($cmd['id'], '_aled08_parrain_le', $le);
    if (aled08e_meta($cmd['user'], 'parrain') === '') update_user_meta($cmd['user'], 'aled08_parrain', aled08e_clean_code($cmd['parrain']));
    wp_schedule_single_event($le, 'aled08e_parrainage_du', [(int) $cmd['id']]);
    $mois = aled08e_parrainage_mois();
    aled08e_cmd_journal($cmd['id'], 'Parrainage par ' . $p->display_name . ' : les ' . aled08e_mois_txt($mois) . ' offerts s’activeront le ' . aled08e_date_fr($le, false) . ' (un mois après la mise en ligne).');
    wp_mail($p->user_email, 'Votre filleul est en ligne : vos ' . aled08e_mois_txt($mois) . ' offerts arrivent', 'Bonjour ' . aled08e_prenom($p) . ",

"
        . 'Le site de ' . $cmd['prenom'] . ($cmd['entreprise'] ? ' (' . $cmd['entreprise'] . ')' : '') . ', que vous avez parrainé, est en ligne. Merci !' . "

"
        . 'Vos ' . aled08e_mois_txt($mois) . ' de forfait Mini offerts s’activeront le ' . aled08e_date_fr($le, false) . ", un mois après la mise en ligne. Vous recevrez un e-mail ce jour-là.

À bientôt,
La bande des Minis Monstres
", aled08e_mail_headers('Les Minis Monstres <' . aled08e_to() . '>'));
}
/* Un mois plus tard : l'avantage, si la commande est toujours là (pas annulée ni remboursée) */
function aled08e_parrainage_du($cid) {
    $c = function_exists('aled08e_cmd_get') ? aled08e_cmd_get((int) $cid) : null;
    if (!$c || get_post_meta($c['id'], '_aled08_parrain_prevenu', true)) return;
    $le = (int) get_post_meta($c['id'], '_aled08_parrain_le', true);
    if (!$le || $le > time()) return;
    if ($c['statut'] !== 'en_ligne') { update_post_meta($c['id'], '_aled08_parrain_prevenu', 1); aled08e_cmd_journal($c['id'], 'Parrainage : la commande n’est plus en ligne (' . $c['statut'] . '), aucun mois offert.'); return; }
    aled08e_parrainage_recompenser($c);
}
add_action('aled08e_parrainage_du', 'aled08e_parrainage_du');
/* Filet : chaque jour, les avantages arrivés à échéance (si la tâche programmée n'est pas partie) */
add_action('aled08_quotidien', function () {
    $ids = get_posts(['post_type' => ALED08E_CPT_CMD, 'post_status' => 'any', 'numberposts' => 50, 'fields' => 'ids',
        'meta_query' => [['key' => '_aled08_parrain_le', 'value' => time(), 'compare' => '<=', 'type' => 'NUMERIC'], ['key' => '_aled08_parrain_prevenu', 'compare' => 'NOT EXISTS']]]);
    foreach ($ids as $cid) aled08e_parrainage_du($cid);
}, 40);

/* Un mois après la mise en ligne : 3 mois pour le filleul (s'il a le forfait Mini) et 3 mois pour son parrain, une seule fois par commande */
function aled08e_parrainage_recompenser($cmd) {
    if (empty($cmd['parrain']) || empty($cmd['user']) || get_post_meta($cmd['id'], '_aled08_parrain_prevenu', true)) return;
    $p = aled08e_user_by_code($cmd['parrain']);
    if (!$p || (int) $p->ID === (int) $cmd['user']) return;
    update_post_meta($cmd['id'], '_aled08_parrain_prevenu', 1);
    $mois = aled08e_parrainage_mois();
    if (aled08e_meta($cmd['user'], 'parrain') === '') update_user_meta($cmd['user'], 'aled08_parrain', aled08e_clean_code($cmd['parrain']));
    $txtP = aled08e_mois_offerts_ajouter($p->ID, $mois, 'parrain');
    $txtF = ($cmd['forfait'] ?? '') === 'base' ? aled08e_mois_offerts_ajouter($cmd['user'], $mois, 'filleul') : '';
    aled08e_cmd_journal($cmd['id'], 'Parrainage par ' . $p->display_name . ' : parrain, ' . $txtP . ($txtF !== '' ? ' Filleul, ' . $txtF : ' Le filleul n’a pas le forfait Mini : rien pour lui.'));
    $nbF = count(aled08e_filleuls($p->ID));
    $h = aled08e_mail_headers('Les Minis Monstres <' . aled08e_to() . '>');
    wp_mail($p->user_email, 'Parrainage : ' . aled08e_mois_txt($mois) . ' de forfait Mini offerts !', 'Bonjour ' . aled08e_prenom($p) . ",\n\n"
        . 'Ça y est : le site de ' . $cmd['prenom'] . ($cmd['entreprise'] ? ' (' . $cmd['entreprise'] . ')' : '') . ', que vous avez parrainé, est en ligne depuis un mois. Merci pour votre confiance !' . "\n\n"
        . 'Vous recevez ' . aled08e_mois_txt($mois) . ' de forfait Mini offerts. ' . $txtP . "\n"
        . 'Vous avez déjà parrainé ' . $nbF . ' site' . ($nbF > 1 ? 's' : '') . '. Chaque nouveau filleul vous rapporte encore ' . aled08e_mois_txt($mois) . ".\n\n"
        . "Votre code et votre lien de parrainage sont dans votre espace client :\n" . aled08e_url() . "\n\nÀ bientôt,\nLa bande des Minis Monstres\n", $h);
    if ($txtF !== '') wp_mail($cmd['email'], 'Votre parrainage : ' . aled08e_mois_txt($mois) . ' de forfait Mini offerts', 'Bonjour ' . $cmd['prenom'] . ",\n\n"
        . 'Votre site est en ligne depuis un mois, et vous êtes venu grâce à ' . aled08e_prenom($p) . ' : vous recevez ' . aled08e_mois_txt($mois) . ' de forfait Mini offerts. ' . $txtF . "\n\n"
        . 'À votre tour : votre code de parrainage est dans votre espace client. Chaque proche qui crée son site avec lui vous rapporte ' . aled08e_mois_txt($mois) . " de forfait offerts, et à lui aussi.\n" . aled08e_url() . "\n\nÀ bientôt,\nLa bande des Minis Monstres\n", $h);
    wp_mail(aled08e_to(), 'Parrainage récompensé : ' . $p->display_name . ' → ' . aled08e_cmd_nom($cmd), 'Parrain : ' . $p->display_name . ' <' . $p->user_email . ">\n" . $txtP . "\n\nFilleul : " . aled08e_cmd_nom($cmd) . ' (' . $cmd['ref'] . ")\n" . ($txtF !== '' ? $txtF : 'Pas de forfait Mini : rien pour lui.') . "\n", aled08e_mail_headers());
    if (function_exists('aled08e_memoire_ajouter')) aled08e_memoire_ajouter('journal', 'Parrainage : ' . $p->display_name . ' a parrainé ' . aled08e_cmd_nom($cmd), $txtP . ' ' . $txtF, (int) $p->ID, 'claude');
}

/* Les mois offerts encore à venir, en clair, pour l'espace client */
function aled08e_mois_offerts_txt($uid) {
    $attente = (int) aled08e_meta($uid, 'mois_offerts');
    $jusq = (int) aled08e_meta($uid, 'mois_offerts_jusquau');
    if ($jusq > time()) return 'Votre forfait Mini est offert jusqu’au ' . aled08e_date_fr($jusq, false) . '.';
    if ($attente > 0) return 'Vous avez ' . aled08e_mois_txt($attente) . ' de forfait Mini offerts, qui commenceront au démarrage de votre forfait.';
    return '';
}

/* Le parrainage est arrêté (Alex, 6 décembre 2026 : « Retire le parrainage entièrement du site, on fait plus ») : plus de code ni
 * de lien dans l'espace client. Il ne reste que le compteur des mois offerts (offre, parrainages d'avant, jeu-concours), sur l'Accueil.
 * Les parrainages enregistrés dans une commande d'avant le 6 décembre 2026 sont toujours honorés (aled08e_parrainage_programmer). */
function aled08e_parrainage_html($uid, $compact = false) {
    $moTxt = aled08e_mois_offerts_txt($uid);
    if (!$compact || $moTxt === '') return '';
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
