<?php
/**
 * Les Minis Monstres Espace client : la mise en ligne automatique après paiement.
 *  États d'une commande (dans l'ordre) : attente_paiement → payee → domaine_commande → domaine_attribue → hebergement → ssl → pret → en_ligne
 *  Chaque étape est faite par la tâche « aled08_provision » (toutes les 5 minutes), ou par les boutons de l'admin.
 *  Hébergeur : OVH (API, en principal), cPanel (jeton, en secours) ou manuel (e-mail et boutons).
 *  Registrar : OVH (achat au nom du client), sinon manuel (e-mail de rappel et bouton « Domaine réservé »).
 *  Une étape qui échoue trois fois, ou qui dure trop, passe la commande en « intervention » : Les Minis Monstres reçoivent l'erreur
 *  exacte, le client voit une phrase rassurante. Rien n'est acheté avant le statut « payee ».
 */
defined('ABSPATH') || exit;

/* Durées d'attente avant de prévenir les Minis Monstres (secondes) */
function aled08e_prov_limites() {
    return ['payee' => 2 * HOUR_IN_SECONDS, 'domaine_commande' => DAY_IN_SECONDS, 'domaine_attribue' => 6 * HOUR_IN_SECONDS, 'hebergement' => 6 * HOUR_IN_SECONDS, 'ssl' => DAY_IN_SECONDS];
}
function aled08e_prov_etapes_auto() { return ['payee', 'domaine_commande', 'domaine_attribue', 'hebergement', 'ssl']; }

/* Hébergeur et registrar effectifs */
function aled08e_hebergeur() {
    $choix = (string) get_option('aled08_hebergeur', 'auto');
    if ($choix === 'ovh' && aled08e_ovh_hosting_ready()) return 'ovh';
    if ($choix === 'cpanel' && aled08e_cpanel_ok()) return 'cpanel';
    if ($choix === 'manuel') return 'manuel';
    if (aled08e_ovh_hosting_ready()) return 'ovh';
    if (aled08e_cpanel_ok()) return 'cpanel';
    return 'manuel';
}
function aled08e_registrar() { return aled08e_ovh_ready() ? 'ovh' : 'manuel'; }
function aled08e_hebergeur_libelle($h = null) {
    $h = $h ?: aled08e_hebergeur();
    return ['ovh' => 'OVH (automatique)', 'cpanel' => 'o2switch cPanel (jeton)', 'manuel' => 'manuel (vous ajoutez le domaine à la main)'][$h] ?? $h;
}

/* =========================================================================
 *  Tâche toutes les 5 minutes
 * ========================================================================= */
add_filter('cron_schedules', function ($s) {
    if (!isset($s['aled08_5min'])) $s['aled08_5min'] = ['interval' => 5 * MINUTE_IN_SECONDS, 'display' => 'Toutes les 5 minutes (Les Minis Monstres)'];
    return $s;
});
function aled08e_prov_planifier() {
    if (!wp_next_scheduled('aled08_provision')) wp_schedule_event(time() + 60, 'aled08_5min', 'aled08_provision');
}
add_action('init', function () { if (!wp_doing_ajax() && !wp_next_scheduled('aled08_provision')) aled08e_prov_planifier(); }, 21);
add_action('aled08_provision', 'aled08e_prov_tour');
/* Une commande vient d'être payée : première étape tout de suite (puis la tâche prend le relais) */
add_action('aled08e_statut_change', function ($id, $statut, $old) {
    if ($statut === 'payee') {
        update_post_meta($id, '_aled08_etape_depuis', time());
        delete_post_meta($id, '_aled08_etape_tentatives');
        aled08e_prov_avancer($id);
    }
}, 10, 3);

/* Commandes en cours de mise en ligne */
function aled08e_prov_en_cours() {
    return aled08e_cmd_par_statut(aled08e_prov_etapes_auto());
}
function aled08e_prov_tour() {
    foreach (aled08e_prov_en_cours() as $c) {
        if (get_post_meta($c['id'], '_aled08_intervention', true) || get_post_meta($c['id'], '_aled08_essai', true)) continue; // une commande d'essai n'achète rien
        aled08e_prov_avancer($c['id']);
    }
}

/* =========================================================================
 *  Avancer d'une étape (verrou de 4 minutes par commande)
 * ========================================================================= */
function aled08e_prov_avancer($cid, $force = false) {
    $lock = 'aled08_prov_' . (int) $cid;
    if (!$force && get_transient($lock)) return 'occupe';
    set_transient($lock, 1, 4 * MINUTE_IN_SECONDS);
    $c = aled08e_cmd_get($cid);
    if (!$c || !in_array($c['statut'], aled08e_prov_etapes_auto(), true)) { delete_transient($lock); return 'rien'; }
    if (!$force && get_post_meta($cid, '_aled08_intervention', true)) { delete_transient($lock); return 'intervention'; }
    $res = null;
    try {
        if ($c['type'] === 'transfert' && function_exists('aled08e_tr_avancer')) $res = aled08e_tr_avancer($c); // transfert d'un site WordPress (includes/transfert.php)
        else switch ($c['statut']) {
            case 'payee': $res = aled08e_prov_etape_domaine($c); break;
            case 'domaine_commande': $res = aled08e_prov_etape_suivi_domaine($c); break;
            case 'domaine_attribue': $res = aled08e_prov_etape_hebergement($c); break;
            case 'hebergement': $res = aled08e_prov_etape_dns_email($c); break;
            case 'ssl': $res = aled08e_prov_etape_ssl($c); break;
        }
    } catch (Throwable $e) {
        $res = new WP_Error('aled08_prov', 'Erreur interne : ' . $e->getMessage());
    }
    if (is_wp_error($res)) {
        $n = (int) get_post_meta($cid, '_aled08_etape_tentatives', true) + 1;
        update_post_meta($cid, '_aled08_etape_tentatives', $n);
        aled08e_cmd_journal($cid, 'Automate (' . $c['statut'] . ') : ' . $res->get_error_message() . ' (essai ' . $n . ')');
        if ($n >= 3) aled08e_prov_intervention($c, $res->get_error_message());
        delete_transient($lock);
        return 'erreur';
    }
    // étape trop longue sans erreur ?
    $depuis = (int) get_post_meta($cid, '_aled08_etape_depuis', true);
    $lim = ($c['type'] === 'transfert' && function_exists('aled08e_tr_limites') ? aled08e_tr_limites() : aled08e_prov_limites())[$c['statut']] ?? DAY_IN_SECONDS;
    $c2 = aled08e_cmd_get($cid);
    $patiente = function_exists('aled08e_cmd_attente_fin') && aled08e_cmd_attente_fin($cid) > time(); // le client attend ses 14 jours : ce n'est pas une lenteur
    if ($c2 && $c2['statut'] === $c['statut'] && $depuis && !$patiente && time() - $depuis > $lim && !get_post_meta($cid, '_aled08_lenteur_prevenu', true)) {
        update_post_meta($cid, '_aled08_lenteur_prevenu', 1);
        aled08e_prov_mail_owner($c, 'Mise en ligne plus longue que prévu', 'La commande ' . $c['ref'] . ' est à l’étape « ' . aled08e_cmd_statuts()[$c['statut']][0] . ' » depuis plus de ' . round($lim / HOUR_IN_SECONDS) . ' heures, sans erreur. Jetez un œil : ' . aled08e_cmd_admin_url($cid) . "\n\nJournal : voir la fiche. Le client voit « ça prend un peu plus de temps que prévu ».");
    }
    delete_transient($lock);
    return is_string($res) ? $res : 'ok';
}
/* Passage à l'étape suivante : remise à zéro des compteurs */
function aled08e_prov_set($cid, $statut, $note = '') {
    update_post_meta($cid, '_aled08_etape_depuis', time());
    delete_post_meta($cid, '_aled08_etape_tentatives');
    delete_post_meta($cid, '_aled08_lenteur_prevenu');
    delete_post_meta($cid, '_aled08_intervention');
    delete_post_meta($cid, '_aled08_intervention_msg');
    return aled08e_cmd_set_statut($cid, $statut, $note);
}
function aled08e_prov_intervention($c, $msg) {
    update_post_meta($c['id'], '_aled08_intervention', 1);
    update_post_meta($c['id'], '_aled08_intervention_msg', mb_substr((string) $msg, 0, 500));
    aled08e_cmd_journal($c['id'], 'Intervention nécessaire : ' . $msg);
    aled08e_prov_mail_owner($c, 'Intervention nécessaire : ' . $c['ref'], 'L’automate s’est arrêté sur la commande ' . $c['ref'] . ' (' . aled08e_cmd_nom($c) . "), étape « " . aled08e_cmd_statuts()[$c['statut']][0] . " ».\n\nErreur : " . $msg . "\n\nDans la fiche, corrigez puis cliquez « Réessayer », ou « Passer l’étape » si vous l’avez faite à la main :\n" . aled08e_cmd_admin_url($c['id']) . "\n\nLe client voit seulement : « Je m’en occupe personnellement, vous serez prévenu par e-mail ».");
}
function aled08e_prov_mail_owner($c, $sujet, $corps) {
    wp_mail(aled08e_to(), $sujet, $corps, aled08e_mail_headers());
}
function aled08e_prov_mdp() { return wp_generate_password(16, false); }

/* =========================================================================
 *  Étape 1 : nom de domaine (payee → domaine_commande ou domaine_attribue)
 * ========================================================================= */
function aled08e_prov_etape_domaine($c) {
    $cid = $c['id'];
    if (aled08e_est_seule($c['forfait'])) {
        // création seule : le client garde son nom de domaine et son hébergement. Rien à réserver ni à installer chez nous :
        // on passe directement à la création. À la fin, Alex remet le code du site au client.
        aled08e_prov_mail_owner($c, 'CRÉATION SEULE : commande ' . $c['ref'], 'La commande ' . $c['ref'] . ' (' . aled08e_cmd_nom($c) . ") est une création seule : le client a déjà son nom de domaine" . ($c['domaine'] ? ' (' . $c['domaine'] . ')' : '') . " et son hébergement.\n\nPas de domaine à réserver, pas d’hébergement à préparer, pas d’abonnement. Créez le site, puis remettez le code au client : les fichiers du site et une sauvegarde complète, avec une petite notice d’installation.\n\nFiche : " . aled08e_cmd_admin_url($cid) . "\n");
        if (!aled08e_prov_set($cid, 'pret', 'création seule : le client a son nom de domaine et son hébergement')) return 'erreur';
        aled08e_prov_mail_client_pret($c);
        return 'ok';
    }
    if (!$c['domaine']) {
        // pas de nom choisi : Les Minis Monstres le choisissent avec le client, l'automate attend le bouton « Domaine réservé »
        if (!get_post_meta($cid, '_aled08_prov_mail_domaine', true)) {
            update_post_meta($cid, '_aled08_prov_mail_domaine', 1);
            aled08e_prov_mail_owner($c, 'Commande ' . $c['ref'] . ' : nom de domaine à choisir', 'Le client n’a pas choisi de nom de domaine. Choisissez-le avec lui, renseignez-le dans la fiche, puis cliquez « Domaine réservé » quand il est acheté : ' . aled08e_cmd_admin_url($cid));
        }
        return 'attente';
    }
    if ($c['domaine_mien']) {
        // le client garde son domaine : réglages DNS envoyés, on passe directement à l'hébergement
        if (!get_post_meta($cid, '_aled08_prov_mail_dns', true)) {
            update_post_meta($cid, '_aled08_prov_mail_dns', 1);
            // son domaine mène déjà chez nous (26 novembre 2026) : inutile de lui demander de changer ses réglages
            if (aled08e_hebergeur() === 'cpanel' && function_exists('aled08e_prov_dns_ns_o2switch') && aled08e_prov_dns_ns_o2switch($c['domaine'])) aled08e_cmd_journal($cid, 'Le domaine mène déjà à notre hébergement : pas d’e-mail de réglages DNS.');
            else aled08e_prov_mail_client_dns($c);
        }
        aled08e_cmd_set_domaine($cid, 'client');
        return aled08e_prov_set($cid, 'domaine_attribue', 'domaine existant du client') ? 'ok' : 'erreur';
    }
    // Le client a choisi d'attendre ses 14 jours de rétractation (Alex, 26 novembre 2026) : le nom de domaine n'est acheté
    // qu'après. Il peut avoir été pris entre-temps (le client l'a accepté en commandant, nous n'en sommes pas responsables) :
    // on prend alors la forme la plus proche encore libre, et le client l'apprend dans l'e-mail « Tout est configuré ».
    $attente = function_exists('aled08e_cmd_attente_fin') ? aled08e_cmd_attente_fin($cid) : 0;
    if ($attente > time()) {
        if (!get_post_meta($cid, '_aled08_domaine_attente_note', true)) {
            update_post_meta($cid, '_aled08_domaine_attente_note', 1);
            aled08e_cmd_journal($cid, 'Le client attend ses 14 jours de rétractation : le nom de domaine ' . $c['domaine'] . ' sera acheté le ' . wp_date('j F Y', $attente) . ', s’il est encore libre.');
        }
        return 'attente';
    }
    if ($attente && !get_post_meta($cid, '_aled08_domaine_verifie', true)) {
        update_post_meta($cid, '_aled08_domaine_verifie', 1);
        update_post_meta($cid, '_aled08_etape_depuis', time()); // l'étape commence vraiment maintenant
        if (aled08e_rdap_statut($c['domaine']) === 'pris' && !aled08e_ovh_domaine_existe($c['domaine'])) {
            $autre = aled08e_prov_domaine_remplacant($c);
            if ($autre === '') return new WP_Error('aled08_prov', 'Le nom ' . $c['domaine'] . ' a été pris pendant les 14 jours d’attente du client, et aucune forme proche n’est libre.');
            update_post_meta($cid, '_aled08_domaine_avant', $c['domaine']);
            update_post_meta($cid, '_aled08_domaine', $autre);
            aled08e_cmd_journal($cid, 'Le nom ' . $c['domaine'] . ' a été pris pendant les 14 jours d’attente : le site sera à ' . $autre . ' (forme la plus proche encore libre).');
            $c = aled08e_cmd_get($cid);
        }
    }
    if (aled08e_registrar() !== 'ovh') {
        // registrar manuel : l'e-mail « commande payée » et le rappel quotidien demandent la réservation ; bouton « Domaine réservé »
        return 'attente';
    }
    if ($c['domaine_statut'] === 'reserve' || aled08e_ovh_domaine_existe($c['domaine'])) {
        aled08e_cmd_set_domaine($cid, 'reserve');
        return aled08e_prov_set($cid, 'domaine_attribue', 'déjà dans le compte OVH') ? 'ok' : 'erreur';
    }
    // hébergement o2switch (cPanel ou manuel) : le domaine acheté chez OVH pointe tout de suite vers o2switch
    $dns = aled08e_hebergeur() !== 'ovh' ? implode(';', aled08e_prov_ns_o2switch()) : '';
    $valide = (bool) get_post_meta($cid, '_aled08_ovh_valide', true);
    $r = aled08e_ovh_commander_domaine($c, $valide, $dns);
    if (is_wp_error($r)) return $r;
    if ($r['etape'] === 'devis') {
        if (!get_post_meta($cid, '_aled08_ovh_devis_mail', true)) {
            update_post_meta($cid, '_aled08_ovh_devis_mail', 1);
            update_post_meta($cid, '_aled08_ovh_devis', $r['prix']);
            aled08e_cmd_journal($cid, 'OVH, essai à blanc : ' . $c['domaine'] . ' à ' . ($r['prix'] !== null ? $r['prix'] . ' € TTC' : 'prix inconnu') . '. En attente de votre validation.');
            aled08e_prov_mail_owner($c, 'À valider : achat du domaine ' . $c['domaine'], 'Essai à blanc OVH réussi pour la commande ' . $c['ref'] . " :\n" . $c['domaine'] . ' pour 1 an, ' . ($r['prix'] !== null ? $r['prix'] . ' € TTC' : 'prix inconnu') . ", payé avec votre moyen de paiement OVH.\n\nPour acheter, ouvrez la fiche et cliquez « Confirmer l’achat OVH » :\n" . aled08e_cmd_admin_url($cid) . "\n\nPour ne plus valider à la main, décochez « Essai à blanc » dans les réglages.");
        }
        return 'devis';
    }
    update_post_meta($cid, '_aled08_ovh_order', $r['orderId']);
    update_post_meta($cid, '_aled08_ovh_prix', $r['prix']);
    aled08e_cmd_journal($cid, 'OVH : domaine ' . $c['domaine'] . ' commandé (n° ' . $r['orderId'] . ($r['prix'] !== null ? ', ' . $r['prix'] . ' € TTC' : '') . ').');
    return aled08e_prov_set($cid, 'domaine_commande') ? 'ok' : 'erreur';
}
/* Un nom de remplacement, fidèle au nom de l'entreprise (jamais un mot en moins : includes/prospection-suite.php), et libre */
function aled08e_prov_domaine_remplacant($c) {
    if (!function_exists('aled08e_px_domaine_candidats')) return '';
    $nom = $c['entreprise'] !== '' ? $c['entreprise'] : trim($c['prenom'] . ' ' . $c['nom']);
    $art = preg_match('/^(la|le|les|l’|l\')\s*/iu', $nom, $m) ? mb_strtolower(str_replace("'", '’', trim($m[1]))) : '';
    $tld = substr(strrchr((string) $c['domaine'], '.'), 1) ?: 'fr';
    $cands = aled08e_px_domaine_candidats($nom, (string) $c['ville'], $art);
    // même extension d'abord (.fr si le client avait choisi un .fr)
    usort($cands, function ($a, $b) use ($tld) { return (substr(strrchr($b, '.'), 1) === $tld) <=> (substr(strrchr($a, '.'), 1) === $tld); });
    foreach (array_slice($cands, 0, 6) as $d) if ($d !== $c['domaine'] && aled08e_rdap_statut($d) === 'libre') return $d;
    return '';
}
/* Étape 2 : la commande OVH est-elle livrée ? */
function aled08e_prov_etape_suivi_domaine($c) {
    $cid = $c['id'];
    $orderId = (string) get_post_meta($cid, '_aled08_ovh_order', true);
    if ($orderId === '') {
        if (aled08e_ovh_domaine_existe($c['domaine'])) { aled08e_cmd_set_domaine($cid, 'reserve'); return aled08e_prov_set($cid, 'domaine_attribue') ? 'ok' : 'erreur'; }
        return new WP_Error('aled08_prov', 'Numéro de commande OVH absent.');
    }
    $st = aled08e_ovh_statut_commande($orderId);
    if (is_wp_error($st)) return $st;
    if ($st === 'delivered' || aled08e_ovh_domaine_existe($c['domaine'])) {
        aled08e_cmd_set_domaine($cid, 'reserve');
        aled08e_ovh_renouvellement_auto($c['domaine']);
        aled08e_cmd_journal($c['id'], 'Nom de domaine réservé (visible sur la jauge de l’espace client, pas d’e-mail : Alex, 26 novembre 2026).');
        return aled08e_prov_set($cid, 'domaine_attribue', 'OVH : livré') ? 'ok' : 'erreur';
    }
    if ($st === 'notPaid' && !get_post_meta($cid, '_aled08_ovh_paye_tente', true)) {
        update_post_meta($cid, '_aled08_ovh_paye_tente', 1);
        $p = aled08e_ovh_payer_commande($orderId);
        if (is_wp_error($p)) return new WP_Error('aled08_prov', 'Commande OVH non payée et paiement impossible : ' . $p->get_error_message());
        aled08e_cmd_journal($cid, 'OVH : paiement de la commande ' . $orderId . ' lancé avec le moyen enregistré.');
        return 'attente';
    }
    if (in_array($st, ['cancelled', 'cancelling', 'documentsRequested'], true)) return new WP_Error('aled08_prov', 'Commande OVH ' . $orderId . ' : ' . $st . '. Voir https://www.ovh.com/manager/');
    return 'attente';
}
/* Étape 3 : rattacher le domaine à l'hébergement (domaine_attribue → hebergement) */
function aled08e_prov_etape_hebergement($c) {
    $cid = $c['id'];
    $h = aled08e_hebergeur();
    if ($h === 'ovh') {
        if ($c['domaine_mien'] && !aled08e_prov_dns_vers($c['domaine'], aled08e_ovh_hb_ip())) return 'attente';
        $r = aled08e_ovh_hb_attacher($c['domaine']);
        if (is_wp_error($r)) return $r;
        if (!empty($r['id'])) update_post_meta($cid, '_aled08_ovh_tache', (int) $r['id']);
        aled08e_cmd_journal($cid, !empty($r['deja']) ? 'OVH : domaine déjà rattaché à l’hébergement.' : 'OVH : domaine rattaché à l’hébergement (tâche ' . (int) $r['id'] . ', www ' . (!empty($r['www']) ? 'aussi' : 'non') . ').');
        return aled08e_prov_set($cid, 'hebergement') ? 'ok' : 'erreur';
    }
    if ($h === 'cpanel') {
        if (!aled08e_prov_dns_ns_o2switch($c['domaine'])) return 'attente';
        // le compte cPanel du site (includes/cpanel-comptes.php) : un sous-compte clients, jamais celui de les-minis-monstres.fr
        $compte = aled08e_cp_choisir_pour($cid);
        if (is_wp_error($compte)) {
            if ($compte->get_error_code() === 'aled08_cp_plein') { aled08e_cp_plein_prevenir($c, $compte->get_error_message()); return 'attente'; }
            return $compte;
        }
        $g = aled08e_cp_entrer($compte);
        $r = aled08e_hb_cpanel_attacher($c['domaine']);
        if (is_wp_error($r)) return $r;
        aled08e_cp_retenir($cid, $compte);
        update_post_meta($cid, '_aled08_cpanel_branche', time());
        delete_transient('aled08_cp_etat_' . $compte);
        aled08e_cmd_journal($cid, 'cPanel (' . aled08e_cp_libelle($compte) . ') : ' . $r . ($compte === 'principal' && aled08e_cp_clients_regles() ? ' — sur le compte principal, comme choisi dans la fiche.' : ($compte === 'principal' ? ' — aucun sous-compte clients réglé : site installé sur le compte principal.' : '')));
        return aled08e_prov_set($cid, 'hebergement') ? 'ok' : 'erreur';
    }
    // manuel : un e-mail, puis le bouton « Domaine ajouté sur l'hébergement »
    if (!get_post_meta($cid, '_aled08_prov_mail_hb', true)) {
        update_post_meta($cid, '_aled08_prov_mail_hb', 1);
        aled08e_prov_mail_owner($c, 'À faire : ajouter ' . $c['domaine'] . ' sur l’hébergement', 'Le nom de domaine ' . $c['domaine'] . ' de la commande ' . $c['ref'] . " est prêt.\n\nAjoutez-le sur l’hébergement (cPanel › Domaines, dossier public_html/" . $c['domaine'] . ($c['domaine_mien'] ? "). Le client garde son domaine : ses DNS doivent pointer vers l’hébergement (il a reçu les réglages par e-mail).\n" : ").\n") . (in_array('mail', $c['options'], true) ? 'Créez aussi la boîte contact@' . $c['domaine'] . " (option e-mail pro).\n" : '') . "\nPuis cliquez « Domaine ajouté sur l’hébergement » dans la fiche :\n" . aled08e_cmd_admin_url($cid));
    }
    return 'attente';
}
/* Étape 4 : DNS en place, boîte e-mail (hebergement → ssl) */
function aled08e_prov_etape_dns_email($c) {
    $cid = $c['id'];
    $h = aled08e_hebergeur();
    if ($h === 'ovh') {
        $t = (int) get_post_meta($cid, '_aled08_ovh_tache', true);
        $st = aled08e_ovh_hb_tache($t);
        if (in_array($st, ['error', 'cancelled'], true)) return new WP_Error('aled08_prov', 'Tâche OVH de rattachement en erreur (' . $st . ').');
        if (!in_array($st, ['done', 'inconnue'], true)) return 'attente';
        $ip = aled08e_ovh_hb_ip();
        if ($ip && !aled08e_prov_dns_vers($c['domaine'], $ip)) return 'attente';
        aled08e_prov_email($c);
        aled08e_prov_wordpress($c);
        return aled08e_prov_set($cid, 'ssl', 'DNS en place') ? 'ok' : 'erreur';
    }
    if ($h === 'cpanel') {
        $g = aled08e_cp_entrer(aled08e_cp_de_commande($cid)); // l'IP, la boîte e-mail et le certificat : sur le compte du site
        $ip = aled08e_hb_cpanel_ip();
        if ($ip && !aled08e_prov_dns_vers($c['domaine'], $ip)) return 'attente';
        aled08e_prov_email($c);
        aled08e_hb_cpanel_autossl();
        return aled08e_prov_set($cid, 'ssl', 'DNS en place') ? 'ok' : 'erreur';
    }
    // manuel : on attend que le domaine réponde en HTTPS (étape suivante), sans IP de référence
    return aled08e_prov_set($cid, 'ssl') ? 'ok' : 'erreur';
}
/* Étape 5 : le site répond en HTTPS (ssl → pret) */
function aled08e_prov_etape_ssl($c) {
    $cid = $c['id'];
    if (aled08e_prov_https_ok($c['domaine'])) {
        // o2switch : WordPress et l'extension du type commandé se posent tout seuls, en plusieurs passages
        if (function_exists('aled08e_pose_avancer') && aled08e_pose_avancer($c) === 'attente') return 'attente';
        aled08e_prov_mail_client_pret($c);
        // Quand WordPress s'est posé tout seul et que la bande crée les sites, Alex n'a rien à faire : pas d'e-mail (26 novembre 2026)
        if (function_exists('aled08e_chantier_auto') && aled08e_chantier_auto() && get_post_meta($cid, '_aled08_wp_admin', true)) aled08e_cmd_journal($cid, 'Tout est prêt : la bande crée le site (rien à faire pour Alex).');
        else aled08e_prov_mail_owner($c, 'Tout est prêt : ' . $c['domaine'], 'Le domaine ' . $c['domaine'] . ' de la commande ' . $c['ref'] . " répond en HTTPS. L’hébergement est prêt : à vous de créer le site, puis cliquez « Site en ligne » dans la fiche :\n" . aled08e_cmd_admin_url($cid) . (get_post_meta($cid, '_aled08_wp_admin', true) ? "\n\nWordPress a été installé automatiquement : identifiants dans la fiche (note interne)." : ''));
        return aled08e_prov_set($cid, 'pret', 'HTTPS actif') ? 'ok' : 'erreur';
    }
    return 'attente';
}

/* ---------- vérifications réseau ---------- */
function aled08e_prov_dns_vers($dom, $ip) {
    if (!$ip) return true;
    $recs = @dns_get_record($dom, DNS_A);
    if (!is_array($recs)) return false;
    foreach ($recs as $r) if (($r['ip'] ?? '') === $ip) return true;
    return false;
}
function aled08e_prov_dns_ns_o2switch($dom) {
    $recs = @dns_get_record($dom, DNS_NS);
    if (!is_array($recs)) return false;
    foreach ($recs as $r) if (stripos((string) ($r['target'] ?? ''), 'o2switch') !== false) return true;
    return false;
}
/* Les serveurs DNS d'o2switch (les mêmes que ceux donnés à l'achat d'un domaine chez OVH) */
function aled08e_prov_ns_o2switch() { return ['ns1.o2switch.net', 'ns2.o2switch.net']; }

/* « Faire pointer chez nous » : le client a déjà son domaine, il est dans le compte OVH relié au site, et l'étape
 * hébergement (cPanel) attend les serveurs DNS d'o2switch. On les change nous-mêmes chez OVH, puis on relance l'automate.
 * Bouton de la fiche (includes/admin.php) et POST /aled08/v1/atelier/dns-o2switch { "commande": ID } (administrateur).
 * Rend ['ok' => bool, 'domaine' => …, 'message' => …] ; aucun secret dans le message ni dans le journal. */
function aled08e_prov_dns_o2switch($cid) {
    $c = aled08e_cmd_get((int) $cid);
    if (!$c) return ['ok' => false, 'domaine' => '', 'message' => 'Commande introuvable.'];
    $dom = strtolower(trim((string) $c['domaine']));
    $non = function ($m) use ($dom) { return ['ok' => false, 'domaine' => $dom, 'message' => $m]; };
    if ($dom === '') return $non('Cette commande n’a pas de nom de domaine.');
    if (in_array($c['statut'], ['annulee'], true)) return $non('Cette commande est annulée.');
    if (aled08e_hebergeur() !== 'cpanel') return $non('L’hébergeur n’est pas « o2switch cPanel » : rien à changer.');
    if (!aled08e_ovh_ready()) return $non('Les clés OVH ne sont pas renseignées dans les réglages.');
    $hosts = aled08e_prov_ns_o2switch();
    $relancer = function () use ($cid, $c) {
        if (!in_array($c['statut'], aled08e_prov_etapes_auto(), true)) return '';
        delete_post_meta($cid, '_aled08_intervention'); delete_post_meta($cid, '_aled08_intervention_msg'); delete_post_meta($cid, '_aled08_etape_tentatives');
        $r = aled08e_prov_avancer($cid, true);
        $c2 = aled08e_cmd_get($cid);
        return ' Automate relancé : ' . $r . ($c2 ? ', étape « ' . aled08e_cmd_statuts()[$c2['statut']][0] . ' »' : '') . '.';
    };
    if (aled08e_prov_dns_ns_o2switch($dom)) return ['ok' => true, 'domaine' => $dom, 'message' => $dom . ' mène déjà chez o2switch : rien à changer chez OVH.' . $relancer()];
    // 1. le domaine est-il dans le compte OVH relié ? (on distingue « absent » d'« OVH ne répond pas »)
    $d = aled08e_ovh_request('GET', '/domain/' . rawurlencode($dom), null, true);
    if (is_wp_error($d)) {
        $code = (int) (($d->get_error_data()['code'] ?? 0));
        if (in_array($code, [403, 404], true)) return $non('Ce domaine n’est pas dans le compte OVH relié au site : il faut le faire depuis le compte où il a été acheté (ou demander au client). Rien n’a changé.');
        return $non('OVH n’a pas pu dire si ' . $dom . ' est dans le compte relié (' . $d->get_error_message() . '). Rien n’a changé, réessayez plus tard.');
    }
    // 2. le changement des serveurs DNS
    $r = aled08e_ovh_domaine_dns($dom, $hosts);
    if (is_wp_error($r)) {
        aled08e_cmd_journal($cid, 'Serveurs DNS de ' . $dom . ' : OVH a refusé le changement vers ' . implode(' et ', $hosts) . ' (' . $r->get_error_message() . ').');
        return $non('OVH a refusé le changement des serveurs DNS : ' . $r->get_error_message() . '. Rien n’a changé.');
    }
    $tache = is_array($r) && !empty($r['id']) ? ' (tâche OVH n° ' . (int) $r['id'] . ')' : '';
    // 3. le journal de la commande
    aled08e_cmd_journal($cid, 'Serveurs DNS de ' . $dom . ' changés chez OVH pour ' . implode(' et ', $hosts) . $tache . ', depuis l’administration. La propagation prend de quelques minutes à 24 heures.');
    // 4. l'automate : il passera l'étape hébergement dès que les nouveaux serveurs répondent
    return ['ok' => true, 'domaine' => $dom, 'message' => 'Serveurs DNS de ' . $dom . ' changés chez OVH pour ' . implode(' et ', $hosts) . $tache . '. La propagation prend de quelques minutes à 24 heures.' . $relancer()];
}
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/atelier/dns-o2switch', ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function (WP_REST_Request $r) {
        $p = (array) $r->get_json_params();
        $cid = (int) ($p['commande'] ?? $r->get_param('commande'));
        if ($cid <= 0) return new WP_REST_Response(['ok' => false, 'domaine' => '', 'message' => 'Il manque le numéro de la commande (« commande »).'], 400);
        return new WP_REST_Response(aled08e_prov_dns_o2switch($cid), 200);
    }]);
});
function aled08e_prov_https_ok($dom) {
    $r = wp_remote_head('https://' . $dom . '/', ['timeout' => 15, 'sslverify' => true, 'redirection' => 3]);
    if (is_wp_error($r)) return false;
    $code = (int) wp_remote_retrieve_response_code($r);
    return $code > 0 && $code < 500;
}

/* ---------- adresse e-mail pro (option mail), non bloquante ---------- */
function aled08e_prov_email($c) {
    $cid = $c['id'];
    if (!in_array('mail', $c['options'], true) || get_post_meta($cid, '_aled08_email_fait', true)) return;
    $mdp = aled08e_prov_mdp();
    $h = aled08e_hebergeur();
    if ($h === 'cpanel') $g = aled08e_cp_entrer(aled08e_cp_de_commande($cid));
    $r = $h === 'ovh' ? aled08e_ovh_email_creer($c['domaine'], 'contact', $mdp) : ($h === 'cpanel' ? aled08e_hb_cpanel_email($c['domaine'], 'contact', $mdp) : new WP_Error('aled08_prov', 'hébergeur manuel'));
    if (is_wp_error($r)) {
        aled08e_cmd_journal($cid, 'Boîte e-mail non créée automatiquement : ' . $r->get_error_message() . '. À créer à la main.');
        aled08e_prov_mail_owner($c, 'À faire : boîte contact@' . $c['domaine'], 'La boîte e-mail de la commande ' . $c['ref'] . " n’a pas pu être créée automatiquement : " . $r->get_error_message() . "\nCréez-la à la main et envoyez les identifiants au client.\n" . aled08e_cmd_admin_url($cid));
        return;
    }
    update_post_meta($cid, '_aled08_email_fait', 1);
    if (!empty($r['deja'])) { aled08e_cmd_journal($cid, 'Boîte contact@' . $c['domaine'] . ' déjà existante.'); return; }
    aled08e_cmd_journal($cid, 'Boîte contact@' . $c['domaine'] . ' créée (' . $h . '). Identifiants envoyés au client avec l’e-mail « Tout est configuré ».');
    $web = $h === 'ovh' ? 'https://www.ovhcloud.com/fr/mail/ (webmail OVH)' : 'https://' . (aled08e_cp_compte(aled08e_cp_de_commande($cid))['host'] ?? '' ?: 'webmail') . ':2096'; // le serveur du compte du site
    $corps = "Votre adresse e-mail professionnelle :\n"
        . 'Adresse : contact@' . $c['domaine'] . "\nMot de passe : " . $mdp . "\n\n"
        . "Pour la lire : " . $web . "\n"
        . ($h === 'ovh' ? "Sur votre téléphone ou Outlook : serveur entrant ssl0.ovh.net (IMAP, port 993), serveur sortant ssl0.ovh.net (SMTP, port 465), identifiant = l’adresse complète.\n" : "Sur votre téléphone ou Outlook : serveur entrant et sortant = celui de l’hébergement (IMAP 993, SMTP 465), identifiant = l’adresse complète.\n")
        . "Changez le mot de passe dès votre première connexion.";
    // envoyé avec l'e-mail « Tout est configuré » (un seul e-mail au client avant la livraison), puis effacé
    update_post_meta($cid, '_aled08_email_a_dire', $corps);
}
/* ---------- WordPress automatique sur OVH (expérimental, réglage), non bloquant ---------- */
function aled08e_prov_wordpress($c) {
    $cid = $c['id'];
    if (!aled08e_ovh_wp_auto() || aled08e_hebergeur() !== 'ovh' || get_post_meta($cid, '_aled08_wp_tente', true)) return;
    update_post_meta($cid, '_aled08_wp_tente', 1);
    $mdpDb = aled08e_prov_mdp();
    $db = aled08e_ovh_hb_base_creer($c['domaine'], $mdpDb);
    if (is_wp_error($db)) { aled08e_cmd_journal($cid, 'WordPress automatique : base non créée (' . $db->get_error_message() . ').'); return; }
    $infos = aled08e_ovh_hb_infos();
    $server = is_wp_error($infos) ? '' : (string) ($infos['hostingIp'] ?? '');
    $adminMdp = aled08e_prov_mdp();
    $r = aled08e_ovh_hb_wordpress($c['domaine'], ['name' => $db['user'], 'user' => $db['user'], 'password' => $mdpDb, 'server' => $server, 'port' => 3306], $adminMdp);
    if (is_wp_error($r)) { aled08e_cmd_journal($cid, 'WordPress automatique : module non installé (' . $r->get_error_message() . '). La base ' . $db['user'] . ' existe.'); return; }
    update_post_meta($cid, '_aled08_wp_admin', 'alex');
    $note = (string) get_post_meta($cid, '_aled08_note', true);
    update_post_meta($cid, '_aled08_note', trim($note . "\nWordPress OVH : admin « alex », mot de passe " . $adminMdp . ' ; base ' . $db['user'] . ', mot de passe ' . $mdpDb . ' (installation lancée, 15 minutes environ).'));
    aled08e_cmd_journal($cid, 'WordPress automatique : installation lancée sur ' . $c['domaine'] . ' (identifiants dans la note interne).');
}

/* =========================================================================
 *  cPanel (jeton) : adaptateur de secours
 * ========================================================================= */
function aled08e_hb_cpanel_base() { return 'https://' . aled08e_cp_courant()['host'] . ':2083'; } // le compte en cours (includes/cpanel-comptes.php)
/* Se connecter comme le navigateur : la page de connexion de cPanel donne une session (un cookie et un chemin /cpsess…).
   Beaucoup d'hébergeurs, dont o2switch, refusent le mot de passe envoyé à chaque demande (réponse 401) mais acceptent cette
   connexion-là. La session est gardée 15 minutes, jamais affichée. */
function aled08e_hb_cpanel_session($neuve = false) {
    $cpt = aled08e_cp_courant();
    $cle = aled08e_cp_cle('aled08_cpanel_session', $cpt); // une session par compte
    if (!$neuve) { $s = get_transient($cle); if (is_array($s) && !empty($s['jeton'])) return $s; }
    delete_transient($cle);
    if ($cpt['pass'] === '') return new WP_Error('aled08_cpanel', 'Pas de mot de passe cPanel pour ce compte.');
    $r = wp_remote_post(aled08e_hb_cpanel_base() . '/login/?login_only=1', ['timeout' => 30, 'redirection' => 0, 'body' => ['user' => $cpt['user'], 'pass' => $cpt['pass']]]);
    if (is_wp_error($r)) return $r->get_error_code() === 'aled08_cpanel' ? $r : new WP_Error('aled08_cpanel', 'cPanel injoignable : ' . $r->get_error_message());
    $d = json_decode((string) wp_remote_retrieve_body($r), true);
    $cookie = '';
    foreach ((array) wp_remote_retrieve_cookies($r) as $c) if (is_object($c) && $c->name === 'cpsession') $cookie = 'cpsession=' . $c->value;
    if (!is_array($d) || empty($d['status']) || empty($d['security_token']) || $cookie === '') {
        $why = is_array($d) && !empty($d['message']) ? ' (' . wp_strip_all_tags((string) $d['message']) . ')' : '';
        return new WP_Error('aled08_cpanel', 'cPanel refuse la connexion avec ce mot de passe' . $why . ' (' . (int) wp_remote_retrieve_response_code($r) . ').');
    }
    $s = ['jeton' => '/' . trim((string) $d['security_token'], '/'), 'cookie' => $cookie];
    set_transient($cle, $s, 15 * MINUTE_IN_SECONDS);
    return $s;
}
/* Une demande à cPanel : avec le jeton s'il y en a un, sinon par une session (et en dernier recours, le mot de passe direct) */
function aled08e_hb_cpanel_http($method, $chemin, $corps = null, $timeout = 40) {
    $args = ['timeout' => $timeout, 'redirection' => 0, 'headers' => []];
    if ($corps !== null) $args['body'] = $corps;
    $envoyer = function ($url, $args) use ($method) { return $method === 'POST' ? wp_remote_post($url, $args) : wp_remote_get($url, $args); };
    if (aled08e_cp_courant()['token'] !== '') {
        $args['headers'] = aled08e_hb_cpanel_headers();
        return $envoyer(aled08e_hb_cpanel_base() . $chemin, $args);
    }
    for ($essai = 0; $essai < 2; $essai++) {
        $s = aled08e_hb_cpanel_session($essai > 0);
        if (is_wp_error($s)) break;
        $args['headers'] = ['Cookie' => $s['cookie']];
        $r = $envoyer(aled08e_hb_cpanel_base() . $s['jeton'] . $chemin, $args);
        $code = is_wp_error($r) ? 0 : (int) wp_remote_retrieve_response_code($r);
        if (!in_array($code, [301, 302, 401, 403], true)) return $r; // une session expirée renvoie vers la connexion : on se reconnecte une fois
    }
    $args['headers'] = aled08e_hb_cpanel_headers(); // dernier recours : le mot de passe envoyé directement
    $r = $envoyer(aled08e_hb_cpanel_base() . $chemin, $args);
    if (!is_wp_error($r) && in_array((int) wp_remote_retrieve_response_code($r), [401, 403], true) && isset($s) && is_wp_error($s)) return $s;
    return $r;
}
function aled08e_hb_cpanel_headers() { $c = aled08e_cp_courant(); return ['Authorization' => $c['token'] !== '' ? 'cpanel ' . $c['user'] . ':' . $c['token'] : 'Basic ' . base64_encode($c['user'] . ':' . $c['pass'])]; }
/* cPanel de l'intérieur : le site LMM tourne sur le même compte o2switch que celui des clients. Il appelle alors les
   commandes de cPanel (uapi, cpapi2) directement sur le serveur, sans mot de passe ni jeton, et sans passer par internet.
   Utilisé seulement si le site tourne bien sous l'utilisateur cPanel indiqué, et si l'hébergeur permet de lancer une commande. */
function aled08e_hb_cpanel_local($outil = 'uapi') {
    static $cache = [];
    if (!aled08e_cp_courant_principal()) return ''; // un sous-compte passe toujours par HTTPS (port 2083), avec son propre jeton
    if (isset($cache[$outil])) return $cache[$outil];
    $cache[$outil] = '';
    if (get_option('aled08_cpanel_local', '1') !== '1' || !ALED08_CPANEL_USER) return '';
    if (!function_exists('proc_open') || in_array('proc_open', array_map('trim', explode(',', (string) ini_get('disable_functions'))), true)) return '';
    if (!function_exists('posix_geteuid') || !function_exists('posix_getpwuid')) return '';
    $moi = posix_getpwuid(posix_geteuid());
    if (!is_array($moi) || ($moi['name'] ?? '') !== ALED08_CPANEL_USER) return '';
    // déjà essayé : sur certains hébergeurs (o2switch), la commande existe mais ne marche pas dans l'espace isolé du site
    $essai = get_transient(aled08e_cp_cle('aled08_cpanel_local_essai'));
    if ($essai === 'non') return '';
    foreach (['/usr/local/cpanel/bin/' . $outil, '/usr/bin/' . $outil] as $bin) {
        if (!@is_executable($bin)) continue;
        if ($essai !== 'oui') {
            $t = aled08e_hb_cpanel_local_lancer($outil === 'uapi' ? $bin : dirname($bin) . '/uapi', 'Variables', 'get_user_information', ['name' => 'user']);
            $ok = !is_wp_error($t) && !is_wp_error(aled08e_hb_cpanel_uapi_lire($t));
            set_transient(aled08e_cp_cle('aled08_cpanel_local_essai'), $ok ? 'oui' : 'non', DAY_IN_SECONDS);
            if (!$ok) return '';
        }
        return $cache[$outil] = $bin;
    }
    return '';
}
function aled08e_hb_cpanel_local_lancer($bin, $module, $func, $params) {
    $cmd = escapeshellarg($bin) . ' --output=json ' . escapeshellarg($module) . ' ' . escapeshellarg($func);
    foreach ((array) $params as $k => $v) $cmd .= ' ' . escapeshellarg($k . '=' . (is_bool($v) ? (int) $v : (string) $v));
    $p = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($p)) return new WP_Error('aled08_cpanel', 'cPanel (serveur) : commande impossible à lancer.');
    $out = stream_get_contents($pipes[1]); $err = stream_get_contents($pipes[2]);
    fclose($pipes[1]); fclose($pipes[2]); proc_close($p);
    $d = json_decode((string) $out, true);
    if (!is_array($d)) return new WP_Error('aled08_cpanel', 'cPanel (serveur) : réponse illisible. ' . mb_substr(trim((string) $err), 0, 200));
    return $d;
}
/* Une réponse UAPI, qu'elle soit enveloppée dans « result » (ligne de commande) ou non (adresse web) */
function aled08e_hb_cpanel_uapi_lire($d, $code = 0) {
    $res = is_array($d) && isset($d['result']) && is_array($d['result']) ? $d['result'] : (is_array($d) && array_key_exists('status', $d) ? $d : null);
    if ($res === null) return new WP_Error('aled08_cpanel', $code === 401 || $code === 403 ? 'cPanel refuse l’identification (' . $code . ') : vérifiez l’utilisateur et le mot de passe, ou le jeton.' : 'Réponse cPanel illisible (' . $code . ').');
    if (empty($res['status'])) return new WP_Error('aled08_cpanel', implode(' ; ', array_filter((array) ($res['errors'] ?? ['erreur cPanel']))) ?: 'erreur cPanel');
    return $res['data'] ?? true;
}
function aled08e_hb_cpanel_uapi($module, $func, $params = []) {
    if (!aled08e_cp_ok(aled08e_cp_courant())) return new WP_Error('aled08_cpanel', 'cPanel non configuré pour ce compte.');
    if ($bin = aled08e_hb_cpanel_local('uapi')) {
        $d = aled08e_hb_cpanel_local_lancer($bin, $module, $func, $params);
        return is_wp_error($d) ? $d : aled08e_hb_cpanel_uapi_lire($d);
    }
    $url = '/execute/' . rawurlencode($module) . '/' . rawurlencode($func) . ($params ? '?' . http_build_query($params, '', '&') : '');
    $r = aled08e_hb_cpanel_http('GET', $url);
    if (is_wp_error($r)) return $r->get_error_code() === 'aled08_cpanel' ? $r : new WP_Error('aled08_cpanel', 'cPanel injoignable : ' . $r->get_error_message());
    return aled08e_hb_cpanel_uapi_lire(json_decode((string) wp_remote_retrieve_body($r), true), (int) wp_remote_retrieve_response_code($r));
}
function aled08e_hb_cpanel_api2($module, $func, $params = []) {
    if (!aled08e_cp_ok(aled08e_cp_courant())) return new WP_Error('aled08_cpanel', 'cPanel non configuré pour ce compte.');
    if ($bin = aled08e_hb_cpanel_local('cpapi2')) {
        $d = aled08e_hb_cpanel_local_lancer($bin, $module, $func, $params);
        if (is_wp_error($d)) return $d;
        return aled08e_hb_cpanel_api2_lire($d);
    }
    $q = array_merge(['cpanel_jsonapi_user' => aled08e_cp_courant()['user'], 'cpanel_jsonapi_apiversion' => 2, 'cpanel_jsonapi_module' => $module, 'cpanel_jsonapi_func' => $func], $params);
    $r = aled08e_hb_cpanel_http('POST', '/json-api/cpanel', $q);
    if (is_wp_error($r)) return $r->get_error_code() === 'aled08_cpanel' ? $r : new WP_Error('aled08_cpanel', 'cPanel injoignable : ' . $r->get_error_message());
    return aled08e_hb_cpanel_api2_lire(json_decode((string) wp_remote_retrieve_body($r), true), (int) wp_remote_retrieve_response_code($r));
}
function aled08e_hb_cpanel_api2_lire($d, $code = 0) {
    if (!is_array($d) || !isset($d['cpanelresult'])) return new WP_Error('aled08_cpanel', $code === 401 || $code === 403 ? 'cPanel refuse l’identification (' . $code . ').' : 'Réponse cPanel illisible.');
    $cr = $d['cpanelresult'];
    if (!empty($cr['error'])) return new WP_Error('aled08_cpanel', (string) $cr['error']);
    $data = $cr['data'] ?? [];
    $first = is_array($data) && isset($data[0]) ? $data[0] : $data;
    if (is_array($first) && isset($first['result']) && !(int) $first['result']) return new WP_Error('aled08_cpanel', (string) ($first['reason'] ?? 'refusé'));
    return $first;
}
function aled08e_hb_cpanel_ip() {
    $i = aled08e_hb_cpanel_uapi('Variables', 'get_user_information', ['name' => 'ip']);
    return is_wp_error($i) || !is_array($i) ? '' : (string) ($i['ip'] ?? '');
}
function aled08e_hb_cpanel_attacher($dom) {
    $sub = preg_replace('/[^a-z0-9-]/', '', strtolower(strtok($dom, '.')));
    $dir = 'public_html/' . $dom;
    $u = aled08e_hb_cpanel_uapi('AddonDomain', 'addaddondomain', ['newdomain' => $dom, 'subdomain' => $sub, 'dir' => $dir]);
    if (!is_wp_error($u)) return 'domaine ' . $dom . ' ajouté (UAPI), dossier ' . $dir;
    $a = aled08e_hb_cpanel_api2('AddonDomain', 'addaddondomain', ['newdomain' => $dom, 'subdomain' => $sub, 'dir' => $dir, 'ftp_is_optional' => 1]);
    if (is_wp_error($a)) {
        if (stripos($a->get_error_message(), 'already') !== false || stripos($a->get_error_message(), 'déjà') !== false) {
            // « déjà présent » : dans CE compte, ou dans un autre compte du même serveur (le compte principal, une autre Lune) ?
            $ici = aled08e_hb_cpanel_uapi('DomainInfo', 'single_domain_data', ['domain' => $dom]);
            if (is_wp_error($ici) || !is_array($ici) || empty($ici['documentroot'])) return new WP_Error('aled08_cpanel', 'Le domaine ' . $dom . ' existe déjà sur le serveur, mais dans un autre compte cPanel que ' . aled08e_cp_courant()['nom'] . ' : retirez-le de l’autre compte (s’il n’y a pas de site dessus), ou imposez cet autre compte dans la fiche.');
            return 'domaine ' . $dom . ' déjà présent dans ce compte';
        }
        return new WP_Error('aled08_cpanel', 'Ajout du domaine refusé : ' . $a->get_error_message() . ' (UAPI : ' . $u->get_error_message() . ')');
    }
    return 'domaine ' . $dom . ' ajouté (API 2), dossier ' . $dir;
}
function aled08e_hb_cpanel_email($dom, $compte, $mdp) {
    $r = aled08e_hb_cpanel_uapi('Email', 'add_pop', ['email' => $compte, 'domain' => $dom, 'password' => $mdp, 'quota' => 2048, 'send_welcome_email' => 0]);
    if (is_wp_error($r)) {
        if (stripos($r->get_error_message(), 'already') !== false || stripos($r->get_error_message(), 'exist') !== false) return ['deja' => true];
        return $r;
    }
    return ['deja' => false];
}
function aled08e_hb_cpanel_autossl() {
    aled08e_hb_cpanel_uapi('SSL', 'start_autossl_check');
}
function aled08e_hb_cpanel_test() {
    $i = aled08e_hb_cpanel_uapi('Variables', 'get_user_information', ['name-1' => 'user', 'name-2' => 'domain', 'name-3' => 'ip']);
    if (is_wp_error($i)) return $i;
    return 'OK' . (aled08e_hb_cpanel_local('uapi') ? ' (de l’intérieur du serveur)' : '') . ', compte ' . ($i['user'] ?? '?') . ', domaine principal ' . ($i['domain'] ?? '?') . ', IP ' . ($i['ip'] ?? '?');
}

/* Un renvoi d'adresse e-mail sur le compte o2switch (ex. contact@les-minis-monstres.fr vers la boîte d'Alex).
   POST /aled08/v1/admin/email-renvoi { "adresse": "contact@domaine.fr", "vers": "boite@exemple.fr" } (administrateur) */
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/admin/email-renvoi', ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); }, 'callback' => function (WP_REST_Request $r) {
        $p = (array) $r->get_json_params();
        $adresse = strtolower(trim((string) ($p['adresse'] ?? ''))); $vers = trim((string) ($p['vers'] ?? ''));
        if (!is_email($adresse) || !is_email($vers)) return new WP_Error('aled08_renvoi', 'Adresse ou destination invalide.', ['status' => 400]);
        $dom = substr($adresse, strpos($adresse, '@') + 1);
        $g = aled08e_cp_entrer(aled08e_cp_pour_domaine($dom)); // le domaine d'un client : son sous-compte ; ceux des Minis Monstres : le compte principal
        $liste = aled08e_hb_cpanel_uapi('Email', 'list_forwarders', ['domain' => $dom]);
        if (!is_wp_error($liste)) foreach ((array) $liste as $f) {
            if (strtolower((string) ($f['dest'] ?? '')) === $adresse && strtolower((string) ($f['forward'] ?? '')) === strtolower($vers)) return new WP_REST_Response(['ok' => true, 'deja' => true], 200);
        }
        $res = aled08e_hb_cpanel_uapi('Email', 'add_forwarder', ['domain' => $dom, 'email' => $adresse, 'fwdopt' => 'fwd', 'fwdemail' => $vers]);
        if (is_wp_error($res)) return new WP_Error('aled08_renvoi', $res->get_error_message(), ['status' => 502]);
        return new WP_REST_Response(['ok' => true, 'adresse' => $adresse, 'vers' => $vers], 200);
    }]);
});

/* =========================================================================
 *  E-mails au client (peu nombreux, rassurants)
 * ========================================================================= */
function aled08e_prov_signature() { return "\n\nÀ bientôt,\n" . aled08e_data()['name'] . "\n"; }
function aled08e_prov_mail_client_domaine($c) {
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\nVotre nom de domaine " . $c['domaine'] . " est réservé, à votre nom. Je prépare maintenant l’hébergement et le certificat de sécurité : c’est automatique, et en général tout est prêt en une heure environ.\n\nVous suivez l’avancement ici : " . aled08e_url() . '#commande' . aled08e_prov_signature();
    wp_mail($c['email'], 'Votre nom de domaine est réservé', $corps, aled08e_mail_headers(aled08e_data()['name'] . ' <' . aled08e_to() . '>'));
}
function aled08e_prov_mail_client_pret($c) {
    $delai = aled08e_cmd_delai_type($c);
    $debut = aled08e_est_seule($c['forfait'])
        ? "Merci pour votre commande. Vous gardez votre nom de domaine et votre hébergement : quand votre site sera prêt, je vous remets son code, prêt à installer. Je commence la création de votre site"
        : "Tout est configuré : votre nom de domaine, l’hébergement et le certificat de sécurité. Je commence la création de votre site";
    $boite = (string) get_post_meta($c['id'], '_aled08_email_a_dire', true);
    $avant = (string) get_post_meta($c['id'], '_aled08_domaine_avant', true);
    $change = $avant !== '' ? 'Le nom ' . $avant . ' a été pris par quelqu’un d’autre pendant vos 14 jours de rétractation (comme prévu à la commande, nous ne pouvions pas le réserver avant). Votre site sera donc à ' . $c['domaine'] . ', la forme la plus proche encore libre.' . "\n\n" : '';
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\n" . $change . $debut . ($delai ? ' (délai habituel : ' . $delai . ')' : '') . ".\n\n" . ($boite !== '' ? $boite . "\n\n" : '')
        . "Prochain e-mail : quand votre site sera en ligne. D’ici là, vous suivez l’avancement ici : " . aled08e_url() . '#commande' . aled08e_prov_signature();
    $ok = wp_mail($c['email'], 'Tout est configuré, je crée votre site', $corps, aled08e_mail_headers(aled08e_data()['name'] . ' <' . aled08e_to() . '>'));
    if ($ok && $boite !== '') delete_post_meta($c['id'], '_aled08_email_a_dire');
}
function aled08e_prov_mail_client_dns($c) {
    $h = aled08e_hebergeur();
    $regl = $h === 'ovh'
        ? "Enregistrement A : @ vers " . (aled08e_ovh_hb_ip() ?: 'l’adresse IP que je vous confirme') . "\nEnregistrement CNAME : www vers " . $c['domaine'] . "\n"
        : "Serveurs de noms : ns1.o2switch.net et ns2.o2switch.net\n";
    $corps = 'Bonjour ' . $c['prenom'] . ",\n\nVous gardez votre nom de domaine " . $c['domaine'] . ". Pour qu’il mène à votre nouveau site, il faut modifier ses réglages DNS chez votre fournisseur actuel :\n\n" . $regl . "\nCe réglage se trouve dans l’espace client de votre fournisseur de nom de domaine, rubrique « Serveurs DNS » (ou « DNS »). S’il vous manque quelque chose, son assistance le fait en quelques minutes. Ne nous envoyez jamais vos identifiants : nous n’en avons pas besoin. Dès que c’est en place, la suite est automatique et vous la suivez sur la jauge de votre espace client." . aled08e_prov_signature();
    wp_mail($c['email'], 'Vos réglages DNS pour ' . $c['domaine'], $corps, aled08e_mail_headers(aled08e_data()['name'] . ' <' . aled08e_to() . '>'));
}

/* =========================================================================
 *  Espace client : frise et texte d'attente, état en direct (REST)
 * ========================================================================= */
function aled08e_prov_etapes_client($c) {
    if ($c['type'] === 'transfert' && function_exists('aled08e_tr_etapes_client')) return aled08e_tr_etapes_client($c);
    $dom = $c['domaine'] && !$c['domaine_mien'];
    return [
        ['id' => 'commande', 'label' => 'Commande reçue', 'icon' => 'clipboard-check', 'statuts' => []],
        ['id' => 'paiement', 'label' => 'Paiement', 'icon' => 'credit-card', 'statuts' => ['attente_paiement']],
        ['id' => 'domaine', 'label' => $dom ? 'Nom de domaine' : 'Votre domaine', 'icon' => 'globe', 'statuts' => ['payee', 'domaine_commande']],
        ['id' => 'hebergement', 'label' => 'Hébergement', 'icon' => 'package', 'statuts' => ['domaine_attribue', 'hebergement']],
        ['id' => 'ssl', 'label' => 'Sécurité (SSL)', 'icon' => 'shield-check', 'statuts' => ['ssl']],
        ['id' => 'creation', 'label' => 'Création du site', 'icon' => 'wand-sparkles', 'statuts' => ['pret', 'en_creation']],
        ['id' => 'en_ligne', 'label' => 'En ligne', 'icon' => 'rocket', 'statuts' => []],
    ];
}
/* Index de l'étape en cours (0 = commande reçue, 6 = en ligne) et texte d'attente */
function aled08e_prov_etat_client($c) {
    $s = $c['statut'];
    $etapes = aled08e_prov_etapes_client($c);
    $idx = 6;
    if ($s !== 'en_ligne') {
        $idx = 1;
        foreach ($etapes as $i => $e) if (in_array($s, $e['statuts'], true)) { $idx = $i; break; }
    }
    $inter = (bool) get_post_meta($c['id'], '_aled08_intervention', true);
    $depuis = (int) get_post_meta($c['id'], '_aled08_etape_depuis', true);
    $long = $depuis && time() - $depuis > 2 * HOUR_IN_SECONDS && in_array($s, aled08e_prov_etapes_auto(), true);
    $textes = [
        'attente_paiement' => 'Dès que votre paiement est confirmé, tout s’enchaîne automatiquement.',
        'payee' => $c['domaine_mien'] ? 'Je prépare votre hébergement. Vous avez reçu vos réglages DNS par e-mail.' : 'Je réserve votre nom de domaine à votre nom.',
        'domaine_commande' => 'Votre nom de domaine est en cours d’attribution par le registre.',
        'domaine_attribue' => 'Nom de domaine attribué. Je prépare votre hébergement.',
        'hebergement' => 'Votre hébergement se met en place et votre adresse se propage sur internet.',
        'ssl' => 'Le certificat de sécurité (le cadenas HTTPS) est en cours de création.',
        'pret' => 'Tout est prêt : je crée votre site. Je vous écris dès que j’ai besoin de vous.',
        'en_creation' => 'Je crée votre site. Je vous écris dès que j’ai besoin de vous.',
        'en_ligne' => 'Votre site est en ligne !',
        'annulee' => 'Cette commande est annulée.',
    ];
    $texte = $textes[$s] ?? '';
    $finAttente = function_exists('aled08e_cmd_attente_fin') ? aled08e_cmd_attente_fin($c['id']) : 0;
    if ($s === 'payee' && !$c['domaine_mien'] && $finAttente > time()) {
        // le client a choisi d'attendre ses 14 jours : le nom n'est réservé qu'après, s'il est encore libre
        $texte = 'Comme vous l’avez choisi, j’attends la fin de votre délai de rétractation. Votre nom de domaine sera réservé le ' . wp_date('j F Y', $finAttente) . ', s’il est encore libre à cette date : sinon, je prends la forme la plus proche encore disponible.';
        $long = false;
    }
    if ($inter) $texte = 'Une petite vérification est nécessaire : je m’en occupe personnellement, et je vous préviens par e-mail dès que c’est réglé.';
    elseif ($long) $texte .= ' Ça prend un peu plus de temps que prévu, c’est normal pour certains noms de domaine.';
    if ($c['type'] === 'transfert' && function_exists('aled08e_tr_texte_client')) $texte = aled08e_tr_texte_client($c, $inter); // au « nous », sans les délais d'un nom de domaine
    $pct = (int) round($idx / 6 * 100);
    $auto = in_array($s, aled08e_prov_etapes_auto(), true);
    return ['idx' => $idx, 'pct' => $pct, 'texte' => $texte, 'auto' => $auto, 'intervention' => $inter, 'etapes' => $etapes];
}
/* Dates des étapes faites, depuis le journal (« Statut : … ») */
function aled08e_prov_dates($c) {
    $out = [];
    $lib = aled08e_cmd_statuts();
    foreach ($c['journal'] as $e) {
        foreach ($lib as $k => $v) {
            if (strpos((string) $e['texte'], 'Statut : ' . $v[0]) === 0) $out[$k] = $e['date'];
        }
    }
    $out['commande'] = $c['date'];
    return $out;
}
/* Le bloc d'attente et la frise (HTML), réutilisé par la page et par la route REST */
function aled08e_prov_frise_html($c) {
    $et = aled08e_prov_etat_client($c);
    $s = $c['statut'];
    $dates = aled08e_prov_dates($c);
    $tr = $c['type'] === 'transfert' && function_exists('aled08e_tr_libelle');
    $libStatut = $tr ? aled08e_tr_libelle($s) : aled08e_cmd_libelle_client($s);
    $out = '';
    if ($s !== 'annulee' && $s !== 'en_ligne' && $s !== 'attente_paiement') {
        $out .= '<div class="esp-wait' . ($et['intervention'] ? ' is-hold' : '') . '">'
            . '<span class="esp-wait-art">' . aled08e_monster('mascotte') . '</span>'
            . '<div class="esp-wait-txt"><p class="esp-wait-title">' . esc_html($libStatut) . '</p><p>' . esc_html($et['texte']) . '</p>'
            . ($et['auto'] && !$et['intervention'] && !$tr ? '<p class="esp-wait-note">En général, tout est prêt en une heure environ. Pour certains noms de domaine, ça peut prendre jusqu’à 24 heures. Vous pouvez fermer cette page : je vous préviens par e-mail.</p>' : '')
            . '</div>'
            . '<div class="esp-wait-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' . (int) $et['pct'] . '" aria-label="Avancement"><i style="width:' . (int) $et['pct'] . '%"></i></div>'
            . '</div>';
    }
    $out .= '<ol class="esp-timeline' . ($s === 'annulee' ? ' is-off' : '') . '">';
    foreach ($et['etapes'] as $i => $e) {
        $cls = $i < $et['idx'] || $s === 'en_ligne' ? 'is-done' : ($i === $et['idx'] ? 'is-now' : '');
        if ($s === 'annulee') $cls = $i === 0 ? 'is-done' : '';
        $when = '';
        if ($cls === 'is-done') {
            $d = $i === 0 ? ($dates['commande'] ?? '') : '';
            if ($i === 1) $d = $dates['payee'] ?? '';
            if ($i === 2) $d = $dates['domaine_attribue'] ?? '';
            if ($i === 3) $d = $dates['ssl'] ?? '';
            if ($i === 4) $d = $dates['pret'] ?? '';
            if ($i === 6) $d = $dates['en_ligne'] ?? '';
            if (isset($e['date'])) $d = $dates[$e['date']] ?? ''; // les étapes du transfert disent elles-mêmes leur date
            if ($d) $when = '<small>' . esc_html(wp_date('j M, H:i', strtotime(get_gmt_from_date($d) . ' UTC'))) . '</small>';
        } elseif ($cls === 'is-now' && $et['auto'] && !$et['intervention']) {
            $when = '<small>en cours</small>';
        }
        $out .= '<li class="' . $cls . '"><span class="esp-tl-ico">' . aled08e_icon($cls === 'is-done' ? 'check' : $e['icon']) . '</span><span class="esp-tl-txt">' . esc_html($e['label']) . $when . '</span></li>';
    }
    $out .= '</ol>';
    if ($tr && function_exists('aled08e_tr_consigne_html')) $out .= aled08e_tr_consigne_html($c); // le connecteur et sa clé, puis les réglages DNS
    return $out;
}
/* Route REST : état de la commande du client connecté (rafraîchissement sans recharger la page) */
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/commande/etat', [
        'methods' => 'GET',
        'permission_callback' => function () { return is_user_logged_in(); },
        'callback' => function (WP_REST_Request $req) {
            $cid = (int) $req->get_param('cid');
            $c = $cid ? aled08e_cmd_get($cid) : null;
            if (!$c || (int) $c['user'] !== get_current_user_id()) return new WP_Error('aled08_refuse', 'Commande introuvable.', ['status' => 404]);
            $et = aled08e_prov_etat_client($c);
            return ['statut' => $c['statut'], 'idx' => $et['idx'], 'pct' => $et['pct'], 'auto' => $et['auto'], 'html' => aled08e_prov_frise_html($c), 'libelle' => aled08e_cmd_libelle_client($c['statut'])];
        },
    ]);
});
