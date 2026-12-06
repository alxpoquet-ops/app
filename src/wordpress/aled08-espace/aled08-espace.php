<?php
/**
 * Plugin Name: Les Minis Monstres Espace client
 * Description: L'espace client des Minis Monstres sur la page /mon-espace/ et la gestion du site : commandes passées sur /commander/, paiement Stripe, comptes clients automatiques, demandes de modification, parrainage, tableau de bord.
 * Version: 2.20.0
 * Requires PHP: 7.4
 * Author: Les Minis Monstres
 * License: GPL-2.0-or-later
 */
defined('ABSPATH') || exit;

define('ALED08E_VERSION', '2.20.0');
define('ALED08E_FILE', __FILE__);
define('ALED08E_ROLE', 'aled08_client');
define('ALED08E_CPT', 'aled08_demande');
define('ALED08E_CPT_CMD', 'aled08_commande');

/* =========================================================================
 *  Données (abonnement, types de site, options et extras, montants, icônes, dessins de Cerise) : data.json, généré depuis le site
 * ========================================================================= */
function aled08e_data() {
    static $d = null;
    if ($d === null) {
        $raw = @file_get_contents(__DIR__ . '/data.json');
        $d = $raw ? (json_decode($raw, true) ?: []) : [];
        $d += [
            'name' => 'Les Minis Monstres', 'whatsapp' => '', 'email' => '',
            'forfaits' => [], 'types' => [], 'options' => [], 'icons' => [], 'monsters' => [],
            'moisOfferts' => 2, 'boost' => 5, 'aLaDemande' => [], 'lissageDurees' => [6, 12], 'acompte' => 100, 'parrainageMois' => 1, 'remiseSecondSite' => 10,
            'delais' => ['reponse' => '72 heures', 'titan' => '72 heures', 'urgent' => '24 heures'], 'creation' => ['prix' => 500, 'boutique' => 200],
        ];
    }
    return $d;
}
/* Énergie et outils en pause (src/config.js, enService, novembre 2026). Sans réglage dans data.json, tout reste en service.
 * En pause : pas d'onglet Outils, rien n'est compté en énergie. Cerise répond sans compter (limites.bulleJour messages par
 * jour) et Bricou fait au plus limites.bricouMois petites retouches par mois et par client. */
function aled08e_en_service($quoi) {
    $s = aled08e_data()['enService'] ?? null;
    return !is_array($s) || !empty($s[$quoi]);
}
function aled08e_energie_on() { return aled08e_en_service('energie'); }
function aled08e_outils_on() { return aled08e_en_service('outils'); }
function aled08e_limite($quoi, $defaut) { $l = (array) (aled08e_data()['limites'] ?? []); return max(0, (int) ($l[$quoi] ?? $defaut)); }
function aled08e_icon($n) { $d = aled08e_data(); return $d['icons'][$n] ?? ''; }
function aled08e_monster($n) { $d = aled08e_data(); return $d['monsters'][$n] ?? ($d['monsters']['mascotte'] ?? ''); }
/* Création seule (id « sans ») : le client a déjà son nom de domaine et son hébergement. Il paie le site, sans formule,
 * et reçoit le code de son site. Pas d'abonnement, pas de maintenance ni de modifications comprises. */
function aled08e_est_seule($id) { return $id === 'sans' && !empty(aled08e_data()['creationSeule']); }
function aled08e_forfait($id) {
    if (aled08e_est_seule($id)) return aled08e_data()['creationSeule'] + ['month' => 0, 'quota' => 0, 'periode' => '', 'jetons' => 0, 'modifs' => 'sans abonnement : maintenance et modifications non comprises', 'tagline' => '', 'illimite' => false, 'main' => []];
    foreach (aled08e_data()['forfaits'] as $f) if ($f['id'] === $id) return $f;
    // un ancien abonnement (Maxi, 20 €) n'existe plus : ceux qui l'avaient sont au forfait Mini (19 novembre 2026)
    foreach ((array) (aled08e_data()['forfaitsAnciens'] ?? []) as $f) if ($f['id'] === $id && !empty(aled08e_data()['forfaits'][0])) return aled08e_data()['forfaits'][0];
    $all = aled08e_data()['forfaits'];
    return $all ? $all[0] : ['id' => 'base', 'name' => 'Abonnement', 'month' => 10, 'quota' => 1, 'periode' => 'trimestre', 'jetons' => 250, 'modifs' => 'les petites retouches et les outils de la bande, et une intervention de l’équipe par trimestre', 'color' => 'pink', 'tagline' => ''];
}
/* Le nom de l'abonnement sur une facture ou dans un e-mail */
function aled08e_abo_nom($f) { return 'Forfait ' . $f['name']; }
/* Les extras de l'abonnement : les options payées chaque mois, qu'on ajoute ou retire quand on veut */
function aled08e_extras() {
    $out = [];
    foreach (aled08e_data()['options'] as $o) if ((float) $o['month'] > 0) $out[] = $o;
    return $out;
}
/* Un extra est-il actif pour ce client ? */
function aled08e_extra_actif($uid, $id) { return aled08e_meta($uid, $id) === '1'; }
/* Les métas « extras » d'un compte d'après la liste d'options d'une commande : [id => '1' ou ''] */
function aled08e_extras_metas($options) {
    $m = [];
    foreach (aled08e_extras() as $o) $m[$o['id']] = in_array($o['id'], (array) $options, true) ? '1' : '';
    return $m;
}
/* Le prix du Boost (une intervention d'Alex en plus), en texte */
function aled08e_boost_txt() { return aled08e_euro_txt((float) (aled08e_data()['boost'] ?? 5)); }
/* Les extras à la demande, payés une fois (intervention d'Alex en plus, demande sous 24 heures, article, point avec Alex) */
function aled08e_a_la_demande($id = null, $tous = false) {
    $all = (array) (aled08e_data()['aLaDemande'] ?? []);
    // offre du 17 novembre 2026 : plus d'extras à la demande. Les anciens restent lisibles ($tous) pour les demandes passées.
    if (!$tous) $all = array_values(array_filter($all, function ($x) { return empty($x['retire']); }));
    if (!$all && $tous) $all = [['id' => 'alex', 'name' => 'Une intervention de l’équipe en plus', 'prix' => (float) (aled08e_data()['boost'] ?? 5), 'icon' => 'user-check', 'desc' => '']];
    if ($id === null) return $all;
    foreach ($all as $x) if ($x['id'] === $id) return $x;
    return null;
}
/* Sans abonnement (création seule, ou compte sans commande) : pas de modifications comprises. La page de visibilité Google en plus reste possible. */
function aled08e_sans_formule($uid) {
    return aled08e_meta($uid, 'forfait') === '' && aled08e_meta($uid, 'offert') !== '1' && aled08e_meta($uid, 'famille') !== '1' && aled08e_meta($uid, 'abonnement_manuel') !== '1';
}
function aled08e_extra_prix($id) { $x = aled08e_a_la_demande($id, true); return $x ? (float) $x['prix'] : 0.0; }
/* Période des interventions d'Alex : 'trimestre' depuis l'offre V2 (novembre 2026), 'mois' pour les clients inscrits avant */
function aled08e_alex_periode($uid) {
    if (aled08e_meta($uid, 'alex_mensuel') === '1') return 'mois';
    $f = aled08e_forfait(aled08e_meta($uid, 'forfait'));
    return ($f['periode'] ?? 'mois') === 'trimestre' ? 'trimestre' : 'mois';
}
/* « ce mois-ci » ou « ce trimestre » */
function aled08e_periode_ce($uid) { return aled08e_alex_periode($uid) === 'trimestre' ? 'ce trimestre' : 'ce mois-ci'; }
/* Début de la période en cours (heure du site) : le 1er du mois, ou le 1er du trimestre (janvier, avril, juillet, octobre) */
function aled08e_periode_debut($periode) {
    $m = (int) wp_date('n');
    if ($periode === 'trimestre') $m -= ($m - 1) % 3;
    return sprintf('%04d-%02d-01 00:00:00', (int) wp_date('Y'), $m);
}
/* Interventions d'Alex déjà utilisées sur la période du client (mois ou trimestre) */
function aled08e_count_alex($uid) { return aled08e_count_month($uid, 'alex', aled08e_alex_periode($uid)); }
/* « une intervention d'Alex par trimestre » (ou par mois) ; avec l'offre du 17 novembre 2026 : « modifications incluses » */
function aled08e_alex_txt($uid, $f) {
    if (!empty($f['illimite'])) return 'modifications incluses, traitées ' . aled08e_delai_txt($f);
    $q = (int) $f['quota'];
    return ($q === 1 ? 'une intervention' : $q . ' interventions') . ' de l’équipe par ' . aled08e_alex_periode($uid);
}
/* Les modifications sont incluses, sans limite (abonnements Mini et Maxi).
 * Le client écrit sa demande ; Cerise la précise avec lui et la lui fait confirmer ; Alex la reçoit et fait la modification
 * (includes/reformulation.php). Une modification prend 48 h au plus, une demande à la fois (deux avec l'extra « Deux demandes à la fois »). */
function aled08e_modifs_illimitees($uid) { return !empty(aled08e_forfait(aled08e_meta($uid, 'forfait'))['illimite']); }
function aled08e_modif_delai($f) { return (string) (($f['delai'] ?? '') ?: (aled08e_data()['delais']['reponse'] ?? '72 heures')); }
/* Le délai en clair : la phrase de l'abonnement (« sous 7 jours ouvrés » avec Mini, « dans l'heure pour les petites, sous 48 h
 * pour les grosses » avec Maxi), sinon « 72 heures au plus » pour les anciens comptes */
function aled08e_delai_txt($f) {
    if (!empty($f['delaiTexte'])) return (string) $f['delaiTexte'];
    return aled08e_modif_delai($f) . ((!empty($f['delaiMoyen']) || !empty($f['priorite'])) ? ' en moyenne' : ' au plus');
}
/* Ancien abonnement Maxi : demandes traitées en priorité */
function aled08e_priorite($uid) { return !empty(aled08e_forfait(aled08e_meta($uid, 'forfait'))['priorite']); }
/* Ce que le client a pris en extra au mois (depuis le 18 novembre 2026, Maxi n'existe plus : tout se prend à la carte) */
function aled08e_mirette_actif($uid) { return !empty(aled08e_forfait(aled08e_meta($uid, 'forfait'))['optimisation']) || aled08e_extra_actif($uid, 'mirette') || aled08e_famille($uid); }
/* Le rythme des pages de visibilité Google écrites pour ce client : 'semaine', 'mois' ou '' (aucune) */
function aled08e_seo_rythme($uid) {
    $f = aled08e_forfait(aled08e_meta($uid, 'forfait'));
    if (($f['pageSeo'] ?? '') === 'semaine' || aled08e_extra_actif($uid, 'seosemaine')) return 'semaine';
    if (($f['pageSeo'] ?? '') === 'mois' || aled08e_extra_actif($uid, 'seomois')) return 'mois';
    return '';
}
function aled08e_type($id) {
    foreach (aled08e_data()['types'] as $t) if ($t['id'] === $id) return $t;
    return null;
}
function aled08e_option($id) {
    foreach (aled08e_data()['options'] as $o) if ($o['id'] === $id) return $o;
    return null;
}
/* Montant en HTML (espace insécable avant l'euro) et en texte brut (pour les e-mails) */
function aled08e_euro($n) {
    $n = (float) $n;
    return number_format($n, floor($n) == $n ? 0 : 2, ',', ' ') . '&nbsp;€';
}
function aled08e_euro_txt($n) {
    $n = (float) $n;
    return number_format($n, floor($n) == $n ? 0 : 2, ',', ' ') . ' €';
}
function aled08e_to() {
    if (get_option('aled08_form_to')) return get_option('aled08_form_to');
    return defined('ALED08_FORM_TO') ? ALED08_FORM_TO : get_option('admin_email');
}
function aled08e_url($q = []) { return add_query_arg($q, home_url('/mon-espace/')); }
function aled08e_meta($uid, $k) { return (string) get_user_meta($uid, 'aled08_' . $k, true); }
function aled08e_mail_headers($reply = '') {
    $h = ['Content-Type: text/plain; charset=UTF-8'];
    // « Les Minis Monstres <x@y> » : le nom affiché contient un caractère spécial, on le met entre guillemets
    if ($reply && preg_match('/^\s*([^<"]+?)\s*<([^>]+)>\s*$/', $reply, $mm)) $reply = '"' . str_replace('"', '', $mm[1]) . '" <' . $mm[2] . '>';
    if ($reply) $h[] = 'Reply-To: ' . $reply;
    return $h;
}
function aled08e_date($mysql) { return $mysql ? wp_date('j F Y', strtotime(get_gmt_from_date($mysql) . ' UTC')) : ''; }
function aled08e_prenom($u) { return $u ? ($u->first_name ?: $u->display_name) : ''; }

/* Statuts d'une demande */
function aled08e_statuts() {
    return ['recue' => ['Reçue', 'st-new'], 'encours' => ['En cours', 'st-doing'], 'faite' => ['Faite', 'st-done'], 'annulee' => ['Annulée', 'esp-st-off']];
}

/* =========================================================================
 *  Les autres parties de l'extension
 * ========================================================================= */
require_once __DIR__ . '/includes/comptes.php';
require_once __DIR__ . '/includes/commandes.php';
require_once __DIR__ . '/includes/stripe.php';
require_once __DIR__ . '/includes/admin.php';
require_once __DIR__ . '/includes/ovh.php';
require_once __DIR__ . '/includes/provision.php';
require_once __DIR__ . '/includes/cpanel-comptes.php'; // plusieurs comptes cPanel : le principal et les sous-comptes des clients
require_once __DIR__ . '/includes/demarrer.php';
require_once __DIR__ . '/includes/realisations.php';
require_once __DIR__ . '/includes/connecteur-maj.php'; // la dernière version du connecteur, pour la mise à jour automatique des sites clients
if (is_file(__DIR__ . '/includes/securite.php')) require_once __DIR__ . '/includes/securite.php'; // la sécurité de base (copie de alexlia-connecteur/securite.php, faite par l'export) // le client lance son site avant la fin de ses 14 jours, en signant
require_once __DIR__ . '/includes/lia.php';
require_once __DIR__ . '/includes/mcp.php';
require_once __DIR__ . '/includes/echanges.php';
require_once __DIR__ . '/includes/reformulation.php';
require_once __DIR__ . '/includes/compte.php';
require_once __DIR__ . '/includes/inscription.php';
require_once __DIR__ . '/includes/changer.php';
require_once __DIR__ . '/includes/gestion.php';
require_once __DIR__ . '/includes/stats.php';
require_once __DIR__ . '/includes/vacances.php';
require_once __DIR__ . '/includes/boutique.php';
require_once __DIR__ . '/includes/brief.php';
require_once __DIR__ . '/includes/jetons.php';
require_once __DIR__ . '/includes/reseaux.php';
require_once __DIR__ . '/includes/bulle.php';
require_once __DIR__ . '/includes/bulle-site.php';
require_once __DIR__ . '/includes/extras.php';
require_once __DIR__ . '/includes/articles.php';
require_once __DIR__ . '/includes/boutique-gestion.php';
require_once __DIR__ . '/includes/paiement-direct.php';
require_once __DIR__ . '/includes/bienvenue.php';
require_once __DIR__ . '/includes/relier.php';
require_once __DIR__ . '/includes/pose.php';
require_once __DIR__ . '/includes/transfert.php'; // le transfert d'un site WordPress de chez un autre hébergeur (commande « transfert »)
require_once __DIR__ . '/includes/ouverture.php';
require_once __DIR__ . '/includes/atelier.php';
require_once __DIR__ . '/includes/delai.php';
require_once __DIR__ . '/includes/parrainage.php'; // le parrainage : 6 mois de forfait Mini offerts au filleul et au parrain
require_once __DIR__ . '/includes/concours.php';
require_once __DIR__ . '/includes/copie.php'; // « Télécharger mon site » : un zip HTML et CSS, ou WordPress complet // le jeu-concours de Ruban, le monstre cadeau (éteint par défaut) // le site livré 12 heures après les informations complètes (annoncé « en moins d’une semaine »)
require_once __DIR__ . '/includes/mails.php';
require_once __DIR__ . '/includes/messages.php';
require_once __DIR__ . '/includes/lumi.php';
require_once __DIR__ . '/includes/pages-google.php';
require_once __DIR__ . '/includes/mes-pages.php'; // « Mes pages » : la liste de toutes les pages du site du client (onglet Mon site)
require_once __DIR__ . '/includes/statistiques.php';
require_once __DIR__ . '/includes/sous-menus.php'; // les sous-menus des onglets (comme Ma boutique) // l'onglet « Statistiques » de Mon site (meilleures pages, visiteurs, Google)
require_once __DIR__ . '/includes/regles.php';
require_once __DIR__ . '/includes/agents.php';
require_once __DIR__ . '/includes/prospection.php'; // la prospection par e-mail (le Repéreur et le Facteur), éteinte par défaut
require_once __DIR__ . '/includes/prospection-suite.php'; // l'aperçu personnalisé, ce qui marche, le Répondeur, le débrief du soir, la pause automatique
require_once __DIR__ . '/includes/prospection-plus.php';
require_once __DIR__ . '/includes/prospection-envoi.php'; // Alex, 29 novembre 2026 : deux adresses d'envoi, les mails clients depuis l'adresse du site, les sites en mauvais état vérifiés
require_once __DIR__ . '/includes/prospection-file.php';
require_once __DIR__ . '/includes/prospection-formulaire.php'; // Alex, 30 novembre 2026 : la prospection par les formulaires de contact des entreprises // Alex, 30 novembre 2026 : la file d'attente, les envois étalés de 8 h à 18 h, la grosse réserve
require_once __DIR__ . '/includes/chercheur.php'; // Alex, 1er décembre 2026 : le Repéreur sur le site, avec la clé Claude (80 $ par mois au plus)
require_once __DIR__ . '/includes/prospection-maquette.php'; // Alex, 1er décembre 2026 : « on vous prépare votre maquette ? », envoyée 24 h après le oui
require_once __DIR__ . '/includes/test-boite.php'; // Alex, 28 novembre 2026 : chaque soir, le mail de prospection arrive-t-il en boîte de réception ou en indésirables ? // Alex, 26 novembre 2026 : 40 km au moins, une maquette par métier, le bilan du soir (hébergement)
require_once __DIR__ . '/includes/reseaux-lmm.php'; // Alex, 26 novembre 2026 : la publication du jour des Minis Monstres (Instagram, Facebook, TikTok en un clic)
require_once __DIR__ . '/includes/mirette.php';
require_once __DIR__ . '/includes/edition.php';
// la maison et ses ateliers (24 novembre 2026) : les outils par abonnement, le fil de la bande. L'écran de chaque outil
// (atelier-outils.php, avec le kit de publication) est écrit à part : sans lui, les outils s'affichent « bientôt ».
// Outils mis de côté (outilsOffre.actif faux, 24 novembre 2026) : ni l'écran des outils ni le kit de publication ne sont
// chargés (aucune route, aucune tâche). Les fichiers restent pour plus tard.
require_once __DIR__ . '/includes/abonnements-outils.php';
require_once __DIR__ . '/includes/appli.php'; // l'application (/appli/) : Publier partout, compris dans le forfait Mini
if ((aled08e_outils_offre() || aled08e_appli_on()) && file_exists(__DIR__ . '/includes/atelier-outils.php')) require_once __DIR__ . '/includes/atelier-outils.php';
// la tâche de ménage du kit, si elle avait été planifiée pendant un essai : retirée (sans le kit, elle ne ferait rien)
if (!aled08e_outils_offre()) add_action('init', function () { if (wp_next_scheduled('aled08_kits_menage')) wp_clear_scheduled_hook('aled08_kits_menage'); }, 30);
// l'aide en lien avec Mes Tutos (les petits tutos gratuits) : les liens « ? » à côté des endroits clés
require_once __DIR__ . '/includes/aide.php';

/* =========================================================================
 *  Rôle « Client des Minis Monstres » et type de contenu « Demande »
 * ========================================================================= */
function aled08e_add_role() {
    if (!get_role(ALED08E_ROLE)) add_role(ALED08E_ROLE, 'Client des Minis Monstres', ['read' => true]);
}
register_activation_hook(__FILE__, function () {
    aled08e_add_role();
    aled08e_planifier_quotidien();
});
register_deactivation_hook(__FILE__, function () {
    wp_clear_scheduled_hook('aled08_quotidien');
    wp_clear_scheduled_hook('aled08_provision');
});

add_action('init', function () {
    aled08e_add_role();
    register_post_type(ALED08E_CPT, [
        'labels' => [
            'name' => 'Demandes clients', 'singular_name' => 'Demande', 'menu_name' => 'Demandes clients',
            'all_items' => 'Demandes clients', 'edit_item' => 'Demande du client', 'view_item' => 'Voir la demande',
            'search_items' => 'Chercher une demande', 'not_found' => 'Aucune demande pour le moment.', 'not_found_in_trash' => 'Aucune demande dans la corbeille.',
        ],
        'public' => false,
        'show_ui' => true,
        'show_in_menu' => 'aled08',
        'show_in_rest' => false,
        'supports' => ['title', 'editor', 'author', 'thumbnail'],
        'capability_type' => 'post',
        'capabilities' => aled08e_cpt_caps(), // réservé à l'administrateur (manage_options), voir includes/commandes.php
        'map_meta_cap' => true,
    ]);
}, 10);

/* =========================================================================
 *  Connexion : retour sur /mon-espace/, pas d'administration pour les clients
 * ========================================================================= */
function aled08e_is_client($user = null) {
    $user = $user ?: wp_get_current_user();
    return $user && $user->exists() && in_array(ALED08E_ROLE, (array) $user->roles, true);
}
add_filter('login_redirect', function ($to, $requested, $user) {
    if ($user instanceof WP_User && aled08e_is_client($user)) return aled08e_url();
    return $to;
}, 20, 3);
/* Après la connexion : l'espace, ou « Mes outils » avec l'outil choisi (lien public /mon-espace/?outil=…) */
function aled08e_login_retour($ok) {
    $outil = function_exists('aled08e_outils_param') ? aled08e_outils_param($_POST['outil'] ?? '') : '';
    if (!$ok) return aled08e_url(['connexion' => 'erreur'] + ($outil ? ['outil' => $outil] : []));
    return $outil ? aled08e_url(['choix' => $outil]) . '#outils' : aled08e_url();
}
add_action('wp_login_failed', function () {
    if (!empty($_POST['aled08_login'])) { wp_safe_redirect(aled08e_login_retour(false), 303); exit; }
});
/* Connexion depuis la page /mon-espace/ elle-même (la page wp-login.php est filtrée par le pare-feu de l'hébergeur) */
add_action('template_redirect', function () {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || empty($_POST['aled08_login'])) return;
    if (is_user_logged_in()) { wp_safe_redirect(aled08e_login_retour(true), 303); exit; }
    // les champs doivent être des chaînes (un tableau log[]=… ferait planter is_email)
    $log = $_POST['log'] ?? '';
    $pwd = $_POST['pwd'] ?? '';
    if (!is_string($log) || !is_string($pwd)) { wp_safe_redirect(aled08e_login_retour(false), 303); exit; }
    $log = wp_unslash($log);
    $login = is_email($log) ? sanitize_email($log) : sanitize_user($log);
    $pass = (string) wp_unslash($pwd);
    if ($login === '' || $pass === '') { wp_safe_redirect(aled08e_login_retour(false), 303); exit; }
    $user = wp_signon(['user_login' => $login, 'user_password' => $pass, 'remember' => !empty($_POST['rememberme'])], is_ssl());
    if (is_wp_error($user)) { wp_safe_redirect(aled08e_login_retour(false), 303); exit; }
    wp_safe_redirect(aled08e_login_retour(true), 303);
    exit;
}, 1);
add_action('admin_init', function () {
    if (wp_doing_ajax() || !aled08e_is_client()) return;
    $script = basename(isset($_SERVER['SCRIPT_NAME']) ? wp_unslash($_SERVER['SCRIPT_NAME']) : '');
    if ($script === 'admin-post.php') return;
    wp_safe_redirect(aled08e_url());
    exit;
});
add_filter('show_admin_bar', function ($show) { return aled08e_is_client() ? false : $show; });

/* E-mail d'arrivée d'un nouveau client : le lien pour choisir son mot de passe, en français simple.
 * Quand le compte vient d'une commande, l'e-mail la mentionne (contexte posé par includes/comptes.php). */
add_filter('wp_new_user_notification_email', function ($email, $user) {
    if (!aled08e_is_client($user)) return $email;
    $link = '';
    if (preg_match('#(https?://\S*action=rp\S*)#', $email['message'], $m)) $link = rtrim($m[1], '>');
    if (!$link) return $email;
    $ctx = aled08e_compte_contexte();
    $email['subject'] = 'Votre espace client des Minis Monstres';
    $email['message'] = 'Bonjour ' . aled08e_prenom($user) . ",\n\n"
        . ($ctx && !empty($ctx['ref'])
            ? 'Votre commande ' . $ctx['ref'] . ' est bien enregistrée. Votre espace client des Minis Monstres est prêt : vous y suivez votre commande, puis vous y envoyez vos demandes de modification. Vous y retrouvez aussi votre parrainage et vos factures.' . "\n\n"
            : (get_user_meta($user->ID, 'aled08_inscrit_seul', true) ? 'Votre compte des Minis Monstres est créé, merci ! Quand vous commanderez votre site, vous y suivrez tout : la commande, vos demandes de modification aux petits monstres ou à l’équipe et votre parrainage.' . "\n\n"
            : 'Votre espace client des Minis Monstres est prêt. Vous y envoyez vos demandes de modification, vous suivez leur avancement, et vous retrouvez vos factures.' . "\n\n"))
        . "Pour choisir votre mot de passe, ouvrez ce lien :\n" . $link . "\n\n"
        . "Ensuite, connectez-vous ici :\n" . aled08e_url() . "\n"
        . 'Votre identifiant : ' . $user->user_login . " (ou votre adresse e-mail)\n\n"
        . "À bientôt,\nLa bande des Minis Monstres\n";
    $email['headers'] = 'Content-Type: text/plain; charset=UTF-8';
    return $email;
}, 10, 2);

/* Pas de cache pour l'espace client ni pour la page de confirmation de commande */
add_action('template_redirect', function () {
    if (!is_page('mon-espace') && !is_page('commande-confirmee')) return;
    nocache_headers();
    do_action('litespeed_control_set_nocache', 'espace client des Minis Monstres');
    if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
}, 0);

/* =========================================================================
 *  Parrainage
 * ========================================================================= */
function aled08e_clean_code($c) { return strtoupper(substr(preg_replace('/[^A-Za-z0-9-]/', '', (string) $c), 0, 20)); }
function aled08e_user_by_code($code) {
    $code = aled08e_clean_code($code);
    if (strlen($code) < 3) return null;
    $u = get_users(['meta_key' => 'aled08_code', 'meta_value' => $code, 'number' => 1]);
    return $u ? $u[0] : null;
}
function aled08e_code($uid) {
    $c = aled08e_meta($uid, 'code');
    if ($c) return $c;
    $u = get_userdata($uid);
    $base = strtoupper(preg_replace('/[^A-Za-z]/', '', remove_accents($u->first_name ?: $u->display_name)));
    $base = substr($base ?: 'ALED', 0, 6);
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do {
        $suffix = '';
        for ($i = 0; $i < 3; $i++) $suffix .= $chars[wp_rand(0, strlen($chars) - 1)];
        $c = $base . '-' . $suffix;
    } while (aled08e_user_by_code($c));
    update_user_meta($uid, 'aled08_code', $c);
    return $c;
}
function aled08e_filleuls($uid) {
    $code = aled08e_meta($uid, 'code');
    if (!$code) return [];
    return get_users(['meta_key' => 'aled08_parrain', 'meta_value' => $code]);
}

/* Le formulaire de contact du thème signale un code de parrainage : on le note chez le parrain */
add_filter('aled08_parrain_info', function ($info, $code, $nom) {
    $p = aled08e_user_by_code($code);
    if (!$p) return 'code inconnu';
    $list = get_user_meta($p->ID, 'aled08_filleuls_demandes', true);
    $list = is_array($list) ? $list : [];
    $first = trim(strtok((string) $nom, ' '));
    $list[] = ['nom' => mb_substr($first, 0, 40), 'date' => current_time('mysql')];
    update_user_meta($p->ID, 'aled08_filleuls_demandes', array_slice($list, -50));
    return $p->display_name . ' (' . $p->user_email . ')';
}, 10, 3);

/* =========================================================================
 *  Demandes de modification : envoi depuis l'espace
 * ========================================================================= */
/* Demandes du mois (ou du trimestre avec $periode = 'trimestre') : $par = 'alex' (interventions à la main), 'lia' (jetons Cerise, automatisations) ou '' (toutes) */
function aled08e_count_month($uid, $par = 'alex', $periode = 'mois') {
    $args = [
        'post_type' => ALED08E_CPT, 'author' => $uid, 'post_status' => ['private', 'publish'], 'fields' => 'ids',
        'posts_per_page' => 200, 'no_found_rows' => true,
        'date_query' => $periode === 'trimestre' ? [['after' => aled08e_periode_debut('trimestre'), 'inclusive' => true]] : [['year' => (int) wp_date('Y'), 'month' => (int) wp_date('n')]],
    ];
    $pasAnnulee = ['key' => '_aled08_annulee_le', 'compare' => 'NOT EXISTS'];
    // un article ou un point avec Alex, payés à part, ne comptent pas dans les interventions de l'abonnement
    $pasExtra = ['key' => '_aled08_extra', 'compare' => 'NOT EXISTS'];
    if ($par === 'lia') $args['meta_query'] = ['relation' => 'AND', ['key' => '_aled08_par', 'value' => 'lia'], $pasAnnulee];
    elseif ($par === 'alex') $args['meta_query'] = ['relation' => 'AND', ['relation' => 'OR', ['key' => '_aled08_par', 'value' => 'alex'], ['key' => '_aled08_par', 'compare' => 'NOT EXISTS']], $pasAnnulee, $pasExtra];
    else $args['meta_query'] = [$pasAnnulee];
    $q = new WP_Query($args);
    return count($q->posts);
}
/* =========================================================================
 *  Annulation d'une demande par le client : gratuite dans les 24 heures, 3 fois par mois.
 *  La demande ne compte plus dans le mois ; ce que Cerise avait mis en ligne est remis comme avant.
 * ========================================================================= */
const ALED08E_ANNUL_MOIS = 3;
const ALED08E_ANNUL_HEURES = 24;
function aled08e_annulations_mois($uid) {
    $q = new WP_Query(['post_type' => ALED08E_CPT, 'author' => (int) $uid, 'post_status' => ['private', 'publish'], 'fields' => 'ids', 'posts_per_page' => 50, 'no_found_rows' => true,
        'meta_query' => [['key' => '_aled08_annulee_le', 'value' => wp_date('Y-m'), 'compare' => 'LIKE']]]);
    return count($q->posts);
}
/* '' si la demande peut être annulée, sinon la raison : 'deja', 'delai', 'quota' */
function aled08e_annulation_possible($p) {
    if (get_post_meta($p->ID, '_aled08_annulee_le', true)) return 'deja';
    if (aled08e_annul_illimite((int) $p->post_author)) return ''; // abonnement à 20 € : annulations à tout moment, sans limite
    if (time() - (int) get_post_time('U', true, $p) > ALED08E_ANNUL_HEURES * HOUR_IN_SECONDS) return 'delai';
    if (aled08e_annulations_mois($p->post_author) >= ALED08E_ANNUL_MOIS) return 'quota';
    return '';
}
/* Annulations sans limite (ni délai de 24 h, ni 3 par mois) : l'abonnement avec l'optimisation continue (Maxi, 20 €), et les comptes famille */
function aled08e_annul_illimite($uid) {
    $f = aled08e_forfait(aled08e_meta($uid, 'forfait'));
    return !empty($f['optimisation']) || aled08e_famille($uid);
}
/* Le client peut annuler une demande tant qu'Alex ne l'a pas commencée (croix de la jauge). Elle est aussi annulée toute seule
 * (aled08e_ech_en_retard, $auto) quand le client n'a pas répondu à Cerise pendant 7 jours. */
function aled08e_annuler_demande($pid, $auto = false) {
    $p = get_post($pid);
    if (!$p || $p->post_type !== ALED08E_CPT) return new WP_Error('aled08_annul', 'Demande introuvable.');
    if (get_post_meta($pid, '_aled08_annulee_le', true)) return new WP_Error('aled08_annul', 'deja');
    if (!in_array(get_post_meta($pid, '_aled08_statut', true) ?: 'recue', ['recue', 'encours'], true)) return new WP_Error('aled08_annul', 'terminee'); // seule une demande en cours s'annule
    if (!$auto && get_post_meta($pid, '_aled08_par', true) === 'alex' && get_post_meta($pid, '_aled08_statut', true) === 'encours') return new WP_Error('aled08_annul', 'commencee'); // Alex a commencé
    $uid = (int) $p->post_author;
    $etat = (string) get_post_meta($pid, '_aled08_lia_etat', true);
    $chezAlex = get_post_meta($pid, '_aled08_par', true) === 'alex';
    $note = '';
    if (in_array($etat, ['a_confirmer', 'validation'], true) && function_exists('aled08e_lia_appel')) aled08e_lia_appel($uid, 'abandonner', ['jeton' => (string) get_post_meta($pid, '_aled08_lia_jeton', true)]);
    if (function_exists('aled08e_mcp_annuler')) aled08e_mcp_annuler($pid); // ancien circuit (MCP) : rien si aucune modification n'a été faite
    wp_clear_scheduled_hook('aled08_valider', [(int) $pid, 'auto']);
    wp_clear_scheduled_hook('aled08_lia_traiter', [(int) $pid]);
    if ($etat === 'fait' && function_exists('aled08e_lia_annuler')) $note = aled08e_lia_annuler($pid);
    update_post_meta($pid, '_aled08_annulee_le', current_time('mysql'));
    // ce que Cerise a publié de nouveau (actualité, photo, nom du site) ne se défait pas tout seul : dans ce cas les jetons restent comptés
    $resteEnLigne = false;
    if ($etat === 'fait') foreach ((array) get_post_meta($pid, '_aled08_lia_actions', true) as $a) if (in_array($a['type'] ?? '', ['publier', 'image', 'reglage'], true)) $resteEnLigne = true;
    if (!$resteEnLigne) aled08e_jl_rendre($uid, 'demande:' . $pid);
    update_post_meta($pid, '_aled08_statut', 'annulee');
    if ($etat) update_post_meta($pid, '_aled08_lia_etat', 'annule');
    update_post_meta($pid, '_aled08_reponse', $resteEnLigne
        ? 'Demande annulée. Ce que les petits monstres avaient publié de nouveau reste en ligne : nous le retirons à la main. ' . (aled08e_energie_on() ? 'L’énergie de cette demande reste comptée.' : 'Elle reste comptée dans vos retouches du mois.')
        : ($auto ? 'Bricou n’a pas eu de réponse pendant 7 jours : la demande est annulée et ne compte pas. Vous pouvez la refaire quand vous voulez.' : 'Demande annulée. Rien n’a été changé sur votre site, et elle ne compte pas. Vous pouvez en faire une autre quand vous voulez.'));
    $u = get_userdata($uid);
    if (!$auto) {
        // annulée par le client : Alex n'est prévenu que si elle était déjà chez lui
        if ($chezAlex) wp_mail(aled08e_to(), 'Demande annulée par ' . ($u ? $u->display_name : 'le client'), "Le client a annulé cette demande avant que vous la commenciez : rien à faire.\n\n" . (trim((string) get_post_meta($pid, '_aled08_resume', true)) ?: $p->post_content) . "\n", aled08e_mail_headers());
        return true;
    }
    if (!$chezAlex) return true; // sans réponse du client à Cerise : rien à signaler
    wp_mail(aled08e_to(), 'Demande annulée toute seule', "Le client n'a pas répondu pendant 7 jours.\n\nClient : " . ($u ? $u->display_name : '?') . "\nDemande : " . $p->post_content . "\n"
        . ($note ? "\nNote : " . $note . "\n" : '')
        . (get_post_meta($pid, '_aled08_hors_forfait', true) ? "\nC'était une intervention d'Alex en plus (" . aled08e_boost_txt() . ") : à rembourser ou retirer de sa facture.\n" : '')
        . (aled08e_extras_demande($pid) ? "\nExtras payés à retirer de sa facture : " . aled08e_extras_demande_txt($pid) . "\n" : '')
        . "\nFiche : " . admin_url('post.php?post=' . $pid . '&action=edit') . "\n", aled08e_mail_headers());
    return true;
}
add_action('template_redirect', function () {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || empty($_POST['aled08e_annuler'])) return;
    if (!is_user_logged_in()) { wp_safe_redirect(aled08e_url(), 303); exit; }
    $pid = (int) $_POST['aled08e_annuler'];
    $p = get_post($pid);
    $ok = $p && (int) $p->post_author === get_current_user_id() && wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['_aled08e_annul'] ?? '')), 'aled08e_annuler_' . $pid);
    $r = $ok ? aled08e_annuler_demande($pid) : new WP_Error('aled08_annul', 'erreur');
    $m = !is_wp_error($r) ? 'annul_ok' : ($r->get_error_message() === 'quota' ? 'annul_quota' : ($r->get_error_message() === 'delai' ? 'annul_delai' : ($r->get_error_message() === 'commencee' ? 'annul_commencee' : 'erreur')));
    wp_safe_redirect(aled08e_url(['m' => $m]) . '#demandes', 303);
    exit;
}, 4);

function aled08e_annulation_html($p) {
    return ''; // plus d'annulation par le client : une demande lancée va jusqu'au bout, ou elle est annulée toute seule après 24 h sans réponse
    if (get_post_meta($p->ID, '_aled08_annulee_le', true)) return '';
    $pourquoi = aled08e_annulation_possible($p);
    if ($pourquoi === 'delai') return '';
    if ($pourquoi === 'quota') return '<span class="req-annul-info">Vous avez utilisé vos 3 annulations du mois. Pour annuler celle-ci, <a href="' . esc_url(home_url('/contact/')) . '">écrivez-nous</a>.</span>';
    $illim = aled08e_annul_illimite((int) $p->post_author);
    $reste = ALED08E_ANNUL_MOIS - aled08e_annulations_mois($p->post_author);
    return '<form method="post" action="' . esc_url(aled08e_url()) . '" class="req-annul" data-confirmer>'
        . '<input type="hidden" name="aled08e_annuler" value="' . (int) $p->ID . '">' . wp_nonce_field('aled08e_annuler_' . $p->ID, '_aled08e_annul', true, false)
        . '<button class="link-btn" type="submit">' . aled08e_icon('x') . 'Annuler la demande</button><small>' . ($illim ? 'annulations illimitées, à tout moment' : 'gratuit pendant 24 heures, encore ' . (int) $reste . ' ce mois-ci') . '</small></form>';
}
/* Jetons Cerise du forfait (null = illimité) */
function aled08e_jetons($f) { return array_key_exists('jetons', $f) ? $f['jetons'] : 1; }
/* Comptes « famille » : modifications par Bricou et par Alex sans limite */
function aled08e_famille($uid) { return aled08e_meta($uid, 'famille') === '1'; }
/* Jetons Cerise du mois pour ce client : ceux du forfait, plus ceux de l'option Cerise + */
function aled08e_jetons_user($uid, $f) { return aled08e_jl_mois($uid, $f); }
/* Ce que Cerise peut faire dans une demande : nombre de mots selon le nombre d'images (0, 1, 2 ou 3 images) */
function aled08e_lia_limites() {
    if (!empty($GLOBALS['aled08e_lia_seo'])) return ['mots' => [900, 800, 700, 600], 'images' => 3]; // une page de visibilité Google de Mirette
    return ['mots' => [300, 200, 100, 40], 'images' => 3];
}

add_action('template_redirect', function () {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || empty($_POST['aled08e_demande'])) return;
    $cible = !empty($_POST['extra']) ? 'extras' : 'demandes'; // un extra se commande dans l'onglet Extras
    $back = function ($m) use ($cible) { wp_safe_redirect(aled08e_url(['m' => $m]) . '#' . $cible, 303); exit; };
    if (!is_user_logged_in()) { wp_safe_redirect(aled08e_url(), 303); exit; }
    if (!wp_verify_nonce(isset($_POST['_aled08e']) ? sanitize_text_field(wp_unslash($_POST['_aled08e'])) : '', 'aled08e_demande')) $back('erreur');

    $uid = get_current_user_id();
    $txt = trim(sanitize_textarea_field(wp_unslash($_POST['demande'] ?? '')));
    if ($txt === '' && sanitize_key(wp_unslash($_POST['extra'] ?? '')) === 'packseo') $txt = 'Mirette choisit les sujets.';
    if ($txt === '') $back('vide');
    $txt = mb_substr($txt, 0, 4000);

    // garde-fou : pas plus de 10 demandes par jour
    $today = new WP_Query(['post_type' => ALED08E_CPT, 'author' => $uid, 'post_status' => 'private', 'fields' => 'ids', 'posts_per_page' => 11, 'no_found_rows' => true, 'date_query' => [['after' => '24 hours ago']]]);
    if (count($today->posts) >= 10) $back('trop');
    // trois demandes à la fois (les pages de Mirette ne comptent pas)
    if (empty($_POST['extra']) && count(aled08e_demandes_en_cours($uid)) >= aled08e_demandes_max($uid)) $back('deux_max');

    $f = aled08e_forfait(aled08e_meta($uid, 'forfait'));
    // extra à la demande, payé à part : un article écrit et publié, ou un point de 30 minutes avec Alex
    $extra = sanitize_key(wp_unslash($_POST['extra'] ?? ''));
    if ($extra === 'urgent' || !aled08e_a_la_demande($extra)) $extra = ''; // « urgent » se coche sur une demande de modification, il ne se commande pas seul
    if ($extra && empty($_POST['extra_ok'])) $back('extra_accord');
    // sans abonnement : les modifications ne sont pas comprises (la page de visibilité Google en plus, payée à part, reste possible)
    if (!$extra && aled08e_sans_formule($uid)) $back('sans_formule');
    // par Cerise (automatique, un jeton) ou par Alex (à la main) ; plus de jeton ce mois-ci : la demande passe à Alex
    $par = !$extra && sanitize_key(wp_unslash($_POST['par'] ?? 'alex')) === 'lia' ? 'lia' : 'alex';
    // modifications incluses : le client ne choisit plus, Bricou prépare toujours (Alex reprend si besoin)
    $illimite = aled08e_modifs_illimitees($uid);
    if ($illimite && !$extra) $par = 'lia';
    // Cerise ne peut pas travailler pour ce client (clé Claude absente ou site pas encore relié) : la demande va à Alex, sans jeton
    $attendu = ($par === 'lia' && !aled08e_cer_prete()) ? 'clé Claude ou kit absent : Cerise ne peut pas relire la demande' : '';
    if ($attendu !== '') $par = 'alex';
    // deux compteurs séparés : les modifications par Cerise (forfait + option Cerise +) et celles par Alex
    $famille = aled08e_famille($uid);
    // prix de la modification par Cerise, en Jetons Cerise : selon le nombre de mots écrits et de photos jointes
    $nbPhotos = 0;
    if (!empty($_FILES['photos']['name']) && is_array($_FILES['photos']['name'])) $nbPhotos = min(aled08e_lia_limites()['images'], count(array_filter($_FILES['photos']['name'], 'strlen')));
    elseif (!empty($_FILES['photo']['name'])) $nbPhotos = 1;
    $prixLia = aled08e_jl_prix_modif($txt, $nbPhotos);
    if (!$famille && $par === 'lia' && aled08e_energie_on() && $prixLia > aled08e_jl_etat($uid, $f)['solde']) $back('lia_epuise');
    // énergie en pause : Bricou fait au plus limites.bricouMois petites retouches par mois
    if (!$famille && $par === 'lia' && !aled08e_energie_on() && aled08e_jl_retouches_reste($uid) < 1) $back('lia_limite');
    // interventions d'Alex de la période (mois ou trimestre) utilisées : la demande devient une intervention en plus, payante,
    // avec l'accord du client (le « Boost »). Un article ou un point avec Alex se paient à part et ne comptent pas.
    $over = !$illimite && !$famille && !$extra && $par === 'alex' && aled08e_count_alex($uid) >= (int) $f['quota'];
    if ($over && empty($_POST['boost_ok'])) $back('boost_accord');
    // demande traitée sous 24 heures : seulement pour Alex (Cerise fait la sienne tout de suite)
    $urgent = !$famille && !$extra && !empty($_POST['urgent']) && aled08e_a_la_demande('urgent');
    $xInfo = $extra ? aled08e_a_la_demande($extra) : null;
    $prefixe = $xInfo ? ($extra === 'packseo' ? 'Page de visibilité Google : ' : (!empty($xInfo['devis']) ? 'Devis, ' : '') . $xInfo['name'] . ' : ') : '';
    $title = mb_strlen($txt) > 70 ? rtrim(mb_substr($txt, 0, 67)) . '…' : $txt;
    $title = $prefixe . trim(preg_replace('/\s+/', ' ', $title));
    $pid = wp_insert_post(['post_type' => ALED08E_CPT, 'post_status' => 'private', 'post_author' => $uid, 'post_title' => $title, 'post_content' => $txt, 'comment_status' => 'closed', 'ping_status' => 'closed'], true);
    if (is_wp_error($pid)) $back('erreur');
    update_post_meta($pid, '_aled08_statut', 'recue');
    update_post_meta($pid, '_aled08_par', $par);
    if ($attendu !== '') update_post_meta($pid, '_aled08_lia_attendu', $attendu); // Bricou la prendra dès qu'il sera prêt (aled08e_lia_rattraper)
    if (aled08e_priorite($uid)) update_post_meta($pid, '_aled08_priorite', 1); // Maxi : passe en premier
    if ($over) { update_post_meta($pid, '_aled08_boost', 1); update_post_meta($pid, '_aled08_hors_forfait', 1); aled08e_boost_facturer($pid, $uid); }
    $payes = [];
    if ($extra) {
        update_post_meta($pid, '_aled08_extra', $extra); if (empty($xInfo['devis'])) $payes[] = $extra; else update_post_meta($pid, '_aled08_devis', 1); // sur devis : rien à payer à la commande
        update_post_meta($pid, '_aled08_par', 'alex'); update_post_meta($pid, '_aled08_lia_etat', 'transmise');
        update_post_meta($pid, '_aled08_transmise_le', time()); update_post_meta($pid, '_aled08_echeance', time() + 7 * DAY_IN_SECONDS);
    }
    if ($urgent) update_post_meta($pid, '_aled08_urgent', 1); // la date limite passera à 24 h quand Cerise l'aura transmise
    if ($extra && $xInfo && !empty($xInfo['packs'])) update_post_meta($pid, '_aled08_quantite', aled08e_extra_quantite($xInfo, wp_unslash($_POST['quantite'] ?? 0)));
    if ($urgent) { update_post_meta($pid, '_aled08_urgent', 1); $payes[] = 'urgent'; }
    // payé tout de suite par carte (Stripe) : la demande reste en brouillon jusqu'au paiement ; sans Stripe, Alex facture à la main
    $aPayer = $payes && !$famille && aled08e_pd_pret();
    if ($payes) {
        update_post_meta($pid, '_aled08_extras', $payes);
        if (!$famille && !$aPayer) foreach ($payes as $x) aled08e_extra_facturer($pid, $uid, $x);
    }

    $photo = '';
    $photoFail = false;
    $fichiers = [];
    if (!empty($_FILES['photos']['name']) && is_array($_FILES['photos']['name'])) {
        foreach ($_FILES['photos']['name'] as $k => $nom) {
            if ($nom === '' || count($fichiers) >= aled08e_lia_limites()['images']) continue;
            $fichiers[] = ['name' => $nom, 'type' => $_FILES['photos']['type'][$k], 'tmp_name' => $_FILES['photos']['tmp_name'][$k], 'error' => $_FILES['photos']['error'][$k], 'size' => $_FILES['photos']['size'][$k]];
        }
    } elseif (!empty($_FILES['photo']['name'])) {
        $fichiers[] = $_FILES['photo'];
    }
    $photosIds = [];
    foreach ($fichiers as $fichier) {
        if (!empty($fichier['error']) || $fichier['size'] > 8 * 1024 * 1024) { $photoFail = true; continue; }
        require_once ABSPATH . 'wp-admin/includes/file.php';
        require_once ABSPATH . 'wp-admin/includes/image.php';
        require_once ABSPATH . 'wp-admin/includes/media.php';
        $_FILES['aled08e_une_photo'] = $fichier;
        $att = media_handle_upload('aled08e_une_photo', $pid, ['post_author' => $uid], [
            'test_form' => false,
            'mimes' => ['jpg|jpeg|jpe' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp', 'heic' => 'image/heic'],
        ]);
        if (is_wp_error($att)) { $photoFail = true; continue; }
        if (!$photosIds) { set_post_thumbnail($pid, $att); $photo = wp_get_attachment_url($att); }
        $photosIds[] = (int) $att;
    }
    if ($photosIds) update_post_meta($pid, '_aled08_photos', $photosIds);
    // les Jetons Cerise sont comptés ici, sur les photos vraiment jointes. Pas assez de jetons au dernier moment
    // (deux demandes envoyées en même temps) : la demande est retirée, rien n'est compté.
    if ($par === 'lia') {
        $prixLia = aled08e_jl_prix_modif($txt, count($photosIds));
        // énergie en pause : deux demandes envoyées en même temps ne passent pas la limite du mois
        if (!$famille && !aled08e_energie_on() && aled08e_jl_retouches_reste($uid) < 1) {
            foreach ($photosIds as $att) wp_delete_attachment($att, true);
            wp_delete_post($pid, true);
            $back('lia_limite');
        }
        if (!aled08e_jl_debiter($uid, $prixLia, 'Modification par les petits monstres', 'demande:' . $pid)) {
            foreach ($photosIds as $att) wp_delete_attachment($att, true);
            wp_delete_post($pid, true);
            $back(aled08e_energie_on() ? 'lia_epuise' : 'erreur');
        }
        update_post_meta($pid, '_aled08_jetons', $famille ? 0 : $prixLia);
    }

    $u = wp_get_current_user();
    $delai = $urgent ? (aled08e_data()['delais']['urgent'] ?? '24 heures') : ($illimite ? aled08e_delai_txt($f) . (aled08e_priorite($uid) ? ' (PRIORITAIRE, ' . ($f['name'] ?? 'Maxi') . ')' : '') : aled08e_data()['delais']['reponse']);
    if ($extra === 'packseo') $quoi = 'Pages de visibilité Google commandées : ' . max(1, (int) get_post_meta($pid, '_aled08_quantite', true)) . ' page(s) pour Google';
    elseif ($xInfo && !empty($xInfo['devis'])) $quoi = 'DEVIS DEMANDÉ : ' . $xInfo['name'] . ' (répondre au client avec un prix)';
    elseif ($xInfo) $quoi = 'Extra commandé : ' . (!empty($xInfo['packs']) ? max(1, (int) get_post_meta($pid, '_aled08_quantite', true)) . ' × ' : '') . $xInfo['name'] . ($extra === 'point' ? ' (à caler avec le client)' : '');
    else $quoi = !empty($_POST['aled08e_msg_id']) ? 'Suggestion de la bande acceptée par le client' : 'Nouvelle demande de modification';
    $corps = $quoi . "\n\n"
        . 'Client   : ' . $u->display_name . ' (' . $u->user_email . ")\n"
        . 'Site     : ' . (aled08e_meta($uid, 'site') ?: 'non renseigné') . "\n"
        . 'Délai    : réponse sous ' . $delai . ($urgent ? ' (URGENT)' : '') . ($over ? ' (INTERVENTION EN PLUS : ' . aled08e_boost_txt() . ', ' . (get_post_meta($pid, '_aled08_boost_facture', true) ? 'ajoutée à sa prochaine facture Stripe' : 'à facturer à la main') . ')' : '') . "\n"
        . ($payes ? 'Extras   : ' . aled08e_extras_demande_txt($pid) . "\n" : '')
        . 'Par      : ' . ($par === 'lia' ? 'Cerise la relit avec le client, puis vous la transmet' : 'Alex' . ($attendu !== '' ? ' (Cerise n’a pas pu la relire : ' . $attendu . ')' : '')) . "\n"
        . ($photo ? "Photo    : $photo\n" : '')
        . "\nDemande :\n$txt\n\n"
        . 'Suivre et répondre : ' . admin_url('post.php?post=' . $pid . '&action=edit') . "\n";
    $sujet = ($urgent ? 'URGENT 24 h, ' : '') . ($extra === 'packseo' ? 'Page de visibilité Google à préparer : ' : ($xInfo ? (!empty($xInfo['devis']) ? 'Devis demandé (' : 'Extra à faire (') . $xInfo['name'] . ') : ' : (!empty($_POST['aled08e_msg_id']) ? 'Suggestion acceptée : ' : 'Demande de modification : ')));
    if ($aPayer) {
        // la page de paiement : ce qui est payé, au bon prix (avec la quantité d'un pack)
        $lignes = [];
        foreach ($payes as $x) {
            $xi = aled08e_a_la_demande($x, true);
            if (!$xi) continue;
            $q = $x === $extra ? max(1, (int) get_post_meta($pid, '_aled08_quantite', true)) : 1;
            $lignes[] = [$xi['name'], (float) $xi['prix'], $q];
        }
        update_post_meta($pid, '_aled08_differe', ['sujet' => $sujet . $u->display_name, 'corps' => $corps, 'from' => $u->display_name . ' <' . $u->user_email . '>', 'par' => $par]);
        wp_update_post(['ID' => $pid, 'post_status' => 'draft']);
        $url = $lignes ? aled08e_pd_session($uid, $lignes, ['type' => 'demande', 'demande' => (int) $pid], $extra ? 'extras' : 'demandes') : new WP_Error('aled08_pd', 'rien à payer');
        if (!is_wp_error($url)) { wp_redirect($url, 303); exit; }
        // Stripe ne répond pas : la demande part quand même, Alex facture à la main
        wp_update_post(['ID' => $pid, 'post_status' => 'private']);
        delete_post_meta($pid, '_aled08_differe');
        foreach ($payes as $x) aled08e_extra_facturer($pid, $uid, $x);
        $corps .= "\n(Le paiement par carte n'a pas pu s'ouvrir : " . $url->get_error_message() . ". À FACTURER À LA MAIN.)\n";
    }
    if ($par !== 'lia' && !(function_exists('aled08e_agents_pour_modifs') && aled08e_agents_pour_modifs($pid))) wp_mail(aled08e_to(), $sujet . $u->display_name, $corps, aled08e_mail_headers($u->display_name . ' <' . $u->user_email . '>')); // avec Cerise, Alex reçoit la demande claire à la transmission
    do_action('aled08e_demande_creee', $pid, $par, $uid);

    $back($photoFail ? 'photo' : ($extra ? (!empty($xInfo['devis']) ? 'devis_ok' : 'extra_ok') : ($over ? 'boost' : ($urgent ? 'urgent_ok' : 'ok'))));
}, 5);

/* =========================================================================
 *  Administration des demandes : statut, réponse, colonnes
 * ========================================================================= */
add_action('add_meta_boxes_' . ALED08E_CPT, function ($post) {
    add_meta_box('aled08e_suivi', 'Suivi de la demande', 'aled08e_suivi_box', ALED08E_CPT, 'side', 'high');
    add_meta_box('aled08e_client', 'Client', 'aled08e_client_box', ALED08E_CPT, 'side', 'default');
});
function aled08e_suivi_box($post) {
    wp_nonce_field('aled08e_suivi', '_aled08e_suivi');
    $st = get_post_meta($post->ID, '_aled08_statut', true) ?: 'recue';
    echo '<p><label for="aled08e-st"><strong>Statut</strong></label><br><select id="aled08e-st" name="aled08e_statut" style="width:100%">';
    foreach (aled08e_statuts() as $k => $v) echo '<option value="' . esc_attr($k) . '"' . selected($st, $k, false) . '>' . esc_html($v[0]) . '</option>';
    echo '</select></p>';
    echo '<p><label for="aled08e-rep"><strong>Message au client</strong> (facultatif, affiché dans son espace)</label><textarea id="aled08e-rep" name="aled08e_reponse" rows="4" style="width:100%">' . esc_textarea(get_post_meta($post->ID, '_aled08_reponse', true)) . '</textarea></p>';
    echo '<p class="description">Quand vous passez la demande à « Faite », le client reçoit un e-mail.</p>';
    if (get_post_meta($post->ID, '_aled08_hors_forfait', true)) echo '<p style="color:#b32d2e"><strong>Intervention en plus (' . esc_html(aled08e_boost_txt()) . ') :</strong> celles de la période étaient déjà utilisées. ' . (get_post_meta($post->ID, '_aled08_boost_facture', true) ? 'Ajoutée à la prochaine facture Stripe du client.' : 'À facturer à la main.') . '</p>';
    if (aled08e_extras_demande($post->ID)) echo '<p style="color:#b32d2e"><strong>Extras payés :</strong> ' . esc_html(aled08e_extras_demande_txt($post->ID)) . '</p>';
}
function aled08e_client_box($post) {
    $u = get_userdata($post->post_author);
    if (!$u) { echo '<p>Client inconnu.</p>'; return; }
    $f = aled08e_forfait(aled08e_meta($u->ID, 'forfait'));
    echo '<p><strong>' . esc_html($u->display_name) . '</strong><br><a href="mailto:' . esc_attr($u->user_email) . '">' . esc_html($u->user_email) . '</a></p>';
    if (aled08e_meta($u->ID, 'site')) echo '<p>Site : <a href="' . esc_url(aled08e_meta($u->ID, 'site')) . '" target="_blank" rel="noopener">' . esc_html(aled08e_meta($u->ID, 'site')) . '</a></p>';
    $jt = aled08e_jetons($f);
    if (aled08e_modifs_illimitees($u->ID)) echo '<p>Abonnement ' . esc_html($f['name']) . ' · modifications incluses' . (aled08e_priorite($u->ID) ? ' · prioritaire' : '') . '</p>';
    else echo '<p>Abonnement · Alex ' . (int) aled08e_count_alex($u->ID) . ' / ' . (int) $f['quota'] . ' ' . esc_html(aled08e_periode_ce($u->ID)) . ' · ' . (aled08e_energie_on() ? 'Énergie ' . (int) aled08e_jl_etat($u->ID, $f)['solde'] . ' restants (' . (int) aled08e_jl_mois($u->ID, $f) . ' par mois)' : 'Retouches de Bricou ' . (int) aled08e_jl_retouches_mois($u->ID) . ' / ' . aled08e_limite('bricouMois', 8) . ' ce mois-ci') . '</p>';
    $par = get_post_meta($post->ID, '_aled08_par', true) === 'lia' ? 'Cerise (relit la demande avec le client)' : 'Alex';
    echo '<p><strong>Demandée à : ' . esc_html($par) . '</strong></p>';
    echo '<p><a href="' . esc_url(get_edit_user_link($u->ID)) . '#aled08e">Fiche client</a></p>';
    if (has_post_thumbnail($post)) echo '<p>' . get_the_post_thumbnail($post, 'medium', ['style' => 'max-width:100%;height:auto;border-radius:8px']) . '</p>';
}
add_action('save_post_' . ALED08E_CPT, function ($pid, $post) {
    if (!isset($_POST['_aled08e_suivi']) || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['_aled08e_suivi'])), 'aled08e_suivi')) return;
    if (!current_user_can('edit_post', $pid) || wp_is_post_revision($pid)) return;
    aled08e_demande_marquer($pid, sanitize_key(wp_unslash($_POST['aled08e_statut'] ?? 'recue')), sanitize_textarea_field(wp_unslash($_POST['aled08e_reponse'] ?? '')));
}, 10, 2);
/* Statut privé conservé quand on enregistre depuis l'administration (demandes et commandes) */
add_filter('wp_insert_post_data', function ($data) {
    if (in_array($data['post_type'], [ALED08E_CPT, ALED08E_CPT_CMD], true) && in_array($data['post_status'], ['publish', 'future', 'pending', 'draft'], true)) $data['post_status'] = 'private';
    return $data;
});

add_filter('manage_' . ALED08E_CPT . '_posts_columns', function ($c) {
    return ['cb' => $c['cb'] ?? '', 'title' => 'Demande', 'aled08_client' => 'Client', 'aled08_par' => 'Par', 'aled08_statut' => 'Statut', 'date' => 'Date'];
});
add_action('manage_' . ALED08E_CPT . '_posts_custom_column', function ($col, $pid) {
    if ($col === 'aled08_par') echo get_post_meta($pid, '_aled08_par', true) === 'lia' ? '<strong>Cerise</strong>' : 'Alex';
    if ($col === 'aled08_client') {
        $u = get_userdata(get_post_field('post_author', $pid));
        echo $u ? esc_html($u->display_name) : '';
    }
    if ($col === 'aled08_statut') {
        $st = get_post_meta($pid, '_aled08_statut', true) ?: 'recue';
        $colors = ['recue' => '#2C67AE', 'encours' => '#9a6a00', 'faite' => '#1f7a55'];
        echo '<strong style="color:' . esc_attr($colors[$st] ?? '#333') . '">' . esc_html(aled08e_statuts()[$st][0] ?? $st) . '</strong>';
        if (get_post_meta($pid, '_aled08_hors_forfait', true)) echo '<br><small>Intervention en plus ' . esc_html(aled08e_boost_txt()) . '</small>';
        foreach (aled08e_extras_demande($pid) as $x) { $xx = aled08e_a_la_demande($x, true); if ($xx) echo '<br><small>' . esc_html($xx['name'] . ' ' . aled08e_euro_txt($xx['prix'])) . '</small>'; }
    }
}, 10, 2);

/* =========================================================================
 *  Fiche client (profil utilisateur, réservé à l'administrateur)
 * ========================================================================= */
function aled08e_fields() {
    $forfaits = [];
    foreach (aled08e_data()['forfaits'] as $f) $forfaits[$f['id']] = $f['name'];
    foreach ((array) (aled08e_data()['forfaitsAnciens'] ?? []) as $f) $forfaits[$f['id']] = $f['name'] . ' (ancien, plus proposé)'; // pour ne pas changer l'abonnement d'un ancien client en enregistrant sa fiche
    if (!$forfaits) $forfaits = ['base' => 'Abonnement'];
    $extras = [];
    foreach (aled08e_extras() as $o) $extras[$o['id']] = ['Extra : ' . $o['name'] . ' (' . aled08e_euro_txt($o['month']) . ' par mois)', 'check', 'Actif'];
    return [
        'forfait' => ['Abonnement', 'select', $forfaits],
        'forfait_nom' => ['Nom du forfait affiché (facultatif)', 'text', 'personnalisé'],
        'paiement' => ['Paiement de l’abonnement', 'select', ['mois' => 'Au mois', 'annee' => 'À l’année']],
        'site' => ['Adresse du site', 'url', 'https://www.exemple.fr'],
    ] + $extras + [
        'domaine_info' => ['Nom de domaine (info affichée)', 'text', 'exemple.fr, renouvelé le 3 mars 2027'],
        'avis' => ['Lien d’avis Google', 'url', 'https://g.page/r/.../review'],
        'mois_offerts' => ['Mois offerts à utiliser', 'text', '0'],
        'boutique' => ['Boutique en ligne', 'check', 'Oui : le client a une boutique (onglet Vacances, ventes dans le tableau de bord).'],
        'famille' => ['Famille : modifications illimitées', 'check', 'Oui : modifications sans limite (affichées ∞ avec un cœur).'],
        'alex_mensuel' => ['Une intervention d’Alex chaque mois', 'check', 'Oui : client inscrit avant l’offre V2 (16 novembre 2026), il garde une intervention par mois. Sinon : une par trimestre.'],
        'offert' => ['Abonnement offert', 'check', 'Oui : l’abonnement, l’option nom de domaine et les extras sont offerts à ce client (prix barrés, « Offert », dans son espace). Son compte n’est jamais supprimé automatiquement.'],
        'abonnement_manuel' => ['Abonnement actif hors Stripe', 'check', 'Oui : ce client paie autrement (virement, espèces). Son compte n’est jamais supprimé automatiquement.'],
        'stats_mois' => ['Tableau de bord : mois', 'text', 'Novembre 2026'],
        'stats_visites' => ['Visites', 'text', '1240'],
        'stats_google' => ['Apparitions sur Google', 'text', '3420'],
        'stats_appels' => ['Appels ou contacts', 'text', '23'],
        'stats_ventes' => ['Ventes (boutique)', 'text', ''],
        'stats_recherches' => ['Meilleures recherches (une par ligne : recherche | position)', 'textarea', "pâtisserie rethel | 4\ntarte aux fraises rethel | 2"],
        'stats_rapport' => ['Lien du rapport mensuel (PDF)', 'url', ''],
        'suggestions' => ['Suggestions de la bande (Maxi), une par ligne : monstre | titre | texte', 'textarea', "plume | Une page pour la bûche de Noël | Des gens cherchent « bûche de Noël Rethel ». Je prépare une page pour cette recherche ?\nbricou | Vos horaires des fêtes | Je peux ajouter un bandeau en haut de l’accueil."],
        'factures' => ['Factures saisies à la main (une par ligne : date ; libellé ; montant ; lien)', 'textarea', "Novembre 2026 ; Abonnement ; 10 € ; https://..."],
    ];
}
function aled08e_profile_fields($user) {
    if (!current_user_can('edit_users')) return;
    $uid = is_object($user) ? $user->ID : 0;
    echo '<h2 id="aled08e">Espace client des Minis Monstres</h2><p>Ces informations s’affichent dans l’espace client (page <a href="' . esc_url(aled08e_url()) . '" target="_blank">Mon espace</a>).</p>';
    if ($uid) {
        $abo = aled08e_meta($uid, 'abonnement') ?: 'none';
        $libAbo = ['active' => 'actif', 'past_due' => 'en retard de paiement', 'canceled' => 'arrêté', 'none' => 'aucun abonnement Stripe'];
        $derniere = aled08e_meta($uid, 'derniere_connexion');
        $u = get_userdata($uid);
        echo '<table class="form-table" role="presentation">';
        echo '<tr><th>Abonnement Stripe</th><td>' . esc_html($libAbo[$abo] ?? $abo) . (aled08e_meta($uid, 'stripe_customer') ? ' <span class="description">(client ' . esc_html(aled08e_meta($uid, 'stripe_customer')) . ')</span>' : '') . '</td></tr>';
        echo '<tr><th>Dernière connexion</th><td>' . esc_html($derniere ? aled08e_date($derniere) : 'jamais (inscrit le ' . aled08e_date($u->user_registered) . ')') . '<p class="description">Un compte client sans connexion depuis 12 mois et sans abonnement actif est supprimé automatiquement, avec un e-mail d’avertissement un mois avant.</p></td></tr>';
        $cmds = aled08e_cmd_user_commandes($uid);
        if ($cmds) {
            echo '<tr><th>Commandes</th><td>';
            foreach ($cmds as $c) echo '<a href="' . esc_url(get_edit_post_link($c['id'])) . '">' . esc_html($c['ref']) . '</a> : ' . esc_html(aled08e_cmd_statuts()[$c['statut']][0] ?? $c['statut']) . '<br>';
            echo '</td></tr>';
        }
        echo '</table>';
    }
    echo '<table class="form-table" role="presentation">';
    foreach (aled08e_fields() as $k => [$label, $type, $extra]) {
        $v = $uid ? aled08e_meta($uid, $k) : '';
        $id = 'aled08e-' . $k;
        echo '<tr><th><label for="' . esc_attr($id) . '">' . esc_html($label) . '</label></th><td>';
        if ($type === 'select') {
            echo '<select id="' . esc_attr($id) . '" name="aled08e[' . esc_attr($k) . ']">';
            foreach ($extra as $ok => $ol) echo '<option value="' . esc_attr($ok) . '"' . selected($v, $ok, false) . '>' . esc_html($ol) . '</option>';
            echo '</select>';
        } elseif ($type === 'check') {
            echo '<label><input type="checkbox" id="' . esc_attr($id) . '" name="aled08e[' . esc_attr($k) . ']" value="1"' . checked($v, '1', false) . '> ' . esc_html($extra) . '</label>';
        } elseif ($type === 'textarea') {
            echo '<textarea id="' . esc_attr($id) . '" name="aled08e[' . esc_attr($k) . ']" rows="4" class="large-text" placeholder="' . esc_attr($extra) . '">' . esc_textarea($v) . '</textarea>';
        } else {
            echo '<input type="' . ($type === 'url' ? 'url' : 'text') . '" id="' . esc_attr($id) . '" name="aled08e[' . esc_attr($k) . ']" value="' . esc_attr($v) . '" class="regular-text" placeholder="' . esc_attr($extra) . '">';
        }
        if ($k === 'factures') echo '<p class="description">Les factures Stripe s’ajoutent toutes seules dans l’espace du client.</p>';
        echo '</td></tr>';
    }
    echo '</table>';
    wp_nonce_field('aled08e_profile', '_aled08e_profile');
}
add_action('show_user_profile', 'aled08e_profile_fields');
add_action('edit_user_profile', 'aled08e_profile_fields');
add_action('user_new_form', function ($ctx) { if ($ctx === 'add-new-user') aled08e_profile_fields(null); });

function aled08e_profile_save($uid) {
    if (!current_user_can('edit_users') || !isset($_POST['_aled08e_profile'])) return;
    if (!wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['_aled08e_profile'])), 'aled08e_profile')) return;
    $in = isset($_POST['aled08e']) && is_array($_POST['aled08e']) ? wp_unslash($_POST['aled08e']) : [];
    $oldParrain = aled08e_meta($uid, 'parrain');
    foreach (aled08e_fields() as $k => [$label, $type, $extra]) {
        $v = $in[$k] ?? '';
        if ($type === 'check') $v = $v ? '1' : '';
        elseif ($type === 'url') $v = esc_url_raw(trim((string) $v));
        elseif ($type === 'textarea') $v = sanitize_textarea_field((string) $v);
        elseif ($type === 'select') $v = array_key_exists($v, $extra) ? $v : array_key_first($extra);
        else $v = sanitize_text_field((string) $v);
        if ($k === 'code' || $k === 'parrain') $v = aled08e_clean_code($v);
        if ($k === 'code' && $v) {
            $other = aled08e_user_by_code($v);
            if ($other && $other->ID !== (int) $uid) continue; // code déjà pris : on garde l'ancien
        }
        update_user_meta($uid, 'aled08_' . $k, $v);
    }
    // un nouveau filleul en ligne : on prévient le parrain
    $parrain = aled08e_meta($uid, 'parrain');
    if (false && $parrain && $parrain !== $oldParrain) { // parrainage retiré (19 novembre 2026)
        $p = aled08e_user_by_code($parrain);
        $u = get_userdata($uid);
        if ($p && $u && $p->ID !== $u->ID) {
            $m = (int) aled08e_data()['parrainageMois'];
            $corps = 'Bonjour ' . aled08e_prenom($p) . ",\n\n"
                . 'Bonne nouvelle : ' . aled08e_prenom($u) . ' a créé son site grâce à vous. Vous recevez ' . aled08e_mois_txt($m) . " d’abonnement offert, merci !\n\n"
                . "Vos parrainages sont dans votre espace client :\n" . aled08e_url() . "#parrainage\n\nÀ bientôt,\nLa bande des Minis Monstres\n";
            wp_mail($p->user_email, 'Votre parrainage : ' . aled08e_mois_txt($m) . ' offert' . ($m > 1 ? 's' : ''), $corps, aled08e_mail_headers());
        }
    }
}
add_action('personal_options_update', 'aled08e_profile_save');
add_action('edit_user_profile_update', 'aled08e_profile_save');
add_action('user_register', 'aled08e_profile_save');

/* Colonne « Forfait » dans la liste des utilisateurs */
add_filter('manage_users_columns', function ($c) { $c['aled08_forfait'] = 'Abonnement des Minis Monstres'; return $c; });
add_filter('manage_users_custom_column', function ($out, $col, $uid) {
    if ($col !== 'aled08_forfait') return $out;
    $u = get_userdata($uid);
    if (!$u || !aled08e_is_client($u)) return '';
    $abo = aled08e_meta($uid, 'abonnement');
    return esc_html(aled08e_forfait(aled08e_meta($uid, 'forfait'))['name']) . ($abo === 'past_due' ? ' <span style="color:#b32d2e">(retard de paiement)</span>' : '');
}, 10, 3);

/* =========================================================================
 *  La page « Mon espace » : [aled08_espace]…formulaire de connexion…[/aled08_espace]
 * ========================================================================= */
add_action('wp_enqueue_scripts', function () {
    if (!is_page('mon-espace')) return;
    $porteOutil = !is_user_logged_in() && !empty($_GET['outil']); // la page publique d'un outil (créer son compte, se connecter)
    if (!is_user_logged_in() && !$porteOutil) return;
    if ($porteOutil) {
        $theme = get_template_directory() . '/assets/css/espace.css';
        if (file_exists($theme)) wp_enqueue_style('aled08-espace', get_template_directory_uri() . '/assets/css/espace.css', ['aled08'], (string) filemtime($theme));
        elseif (file_exists(__DIR__ . '/espace.css')) wp_enqueue_style('aled08-espace', plugins_url('espace.css', __FILE__), ['aled08'], ALED08E_VERSION);
        return;
    }
    wp_enqueue_script('aled08-qrcode', plugins_url('qrcode.js', __FILE__), [], ALED08E_VERSION, ['in_footer' => true, 'strategy' => 'defer']);
    if (aled08e_outils_on()) wp_enqueue_script('aled08-outils', plugins_url('outils.js', __FILE__), [], (string) @filemtime(__DIR__ . '/outils.js'), ['in_footer' => true, 'strategy' => 'defer']);
    // Styles propres à l'espace client : dans le thème (assets/css/espace.css), sinon la copie livrée avec l'extension
    $theme = get_template_directory() . '/assets/css/espace.css';
    if (file_exists($theme)) wp_enqueue_style('aled08-espace', get_template_directory_uri() . '/assets/css/espace.css', ['aled08'], (string) filemtime($theme));
    elseif (file_exists(__DIR__ . '/espace.css')) wp_enqueue_style('aled08-espace', plugins_url('espace.css', __FILE__), ['aled08'], ALED08E_VERSION);
});

add_shortcode('aled08_espace', function ($atts, $content = '') {
    if (!is_user_logged_in()) {
        // /mon-espace/?outil=<id> : l'outil présenté, avec « Je crée mon compte » (e-mail et mot de passe) et « J'ai déjà un compte »
        $outil = function_exists('aled08e_outils_param') && aled08e_outils_offre() ? aled08e_outils_param($_GET['outil'] ?? '') : '';
        if ($outil !== '') return aled08e_outils_porte_html($outil);
        $c = str_replace(
            ['action="/wp-login.php"', 'href="/wp-login.php?action=lostpassword"'],
            ['action="' . esc_url(aled08e_url()) . '"', 'href="' . esc_url(wp_lostpassword_url(aled08e_url(['mdp' => 'envoye']))) . '"'],
            (string) $content
        );
        if (isset($_GET['mdp'])) $c = str_replace('<form class="form" method="post"', '<p class="esp-warn">Si cette adresse correspond à un compte, un e-mail vient de partir pour choisir un nouveau mot de passe.</p><form class="form" method="post"', $c);
        if (isset($_GET['connexion'])) $c = str_replace('data-login-error hidden', 'data-login-error', $c);
        return aled08e_inscription_message($c);
    }
    return aled08e_dashboard();
});

function aled08e_tab($id, $ic, $label, $on = false) {
    return '<button type="button" role="tab" id="tab-' . $id . '" aria-controls="t-' . $id . '" aria-selected="' . ($on ? 'true' : 'false') . '"' . ($on ? '' : ' tabindex="-1"') . ' data-tab="' . $id . '">' . aled08e_icon($ic) . '<span>' . esc_html($label) . '</span></button>';
}

/* Libellés de la commande pour le client */
function aled08e_cmd_libelle_client($statut) {
    $l = [
        'attente_paiement' => 'En attente de paiement', 'payee' => 'Payée, merci !', 'domaine_commande' => 'Nom de domaine en cours d’attribution',
        'domaine_attribue' => 'Nom de domaine attribué', 'hebergement' => 'Hébergement en préparation', 'ssl' => 'Certificat de sécurité en cours',
        'pret' => 'Tout est prêt : je crée votre site', 'en_creation' => 'Je crée votre site', 'en_ligne' => 'En ligne', 'annulee' => 'Annulée',
    ];
    return $l[$statut] ?? $statut;
}
function aled08e_cmd_domaine_libelle_client($cmd) {
    if (!$cmd['domaine']) return 'On le choisit ensemble';
    if ($cmd['domaine_mien']) return 'Votre nom de domaine actuel, on le garde';
    $l = ['a_reserver' => 'Je le réserve à votre nom dès le paiement', 'reserve' => 'Réservé à votre nom', 'en_ligne' => 'En ligne', 'client' => 'Votre nom de domaine'];
    if ($cmd['statut'] === 'attente_paiement') return 'Je le réserve à votre nom dès le paiement';
    if ($cmd['statut'] === 'payee' || $cmd['statut'] === 'domaine_commande') return 'Réservation en cours, à votre nom';
    return $l[$cmd['domaine_statut']] ?? 'À réserver';
}

/* Onglet « Ma commande » : frise d'état, nom de domaine, montants, solde */
function aled08e_panel_commande($cmd, $u, $D) {
    $m = $cmd['montants'];
    $type = aled08e_type($cmd['type']);
    $f = aled08e_forfait($cmd['forfait']);
    $annuel = $cmd['periode'] === 'annee';
    $per = $annuel ? 'par an' : 'par mois';
    $s = $cmd['statut'];
    $enCours = in_array($s, aled08e_prov_etapes_auto(), true);
    $frise = '<div class="esp-etat" data-commande-etat data-cid="' . (int) $cmd['id'] . '" data-url="' . esc_attr(rest_url('aled08/v1/commande/etat')) . '" data-nonce="' . esc_attr(wp_create_nonce('wp_rest')) . '"' . ($enCours ? ' data-poll="60"' : '') . '>' . aled08e_prov_frise_html($cmd) . '</div>';

    $opts = [];
    foreach ((array) $cmd['options'] as $oid) {
        $o = aled08e_option($oid);
        if ($o) $opts[] = $o['name'] . ' (' . ($o['once'] ? aled08e_euro_txt($o['once']) . ' une fois' : aled08e_euro_txt($annuel ? $o['month'] * (12 - (int) $D['moisOfferts']) : $o['month']) . ' ' . $per) . ')';
    }
    if (!empty($cmd['pages_plus']) && function_exists('aled08e_cmd_pages_plus_txt')) $opts[] = aled08e_cmd_pages_plus_txt($cmd['pages_plus']) . ' (' . aled08e_euro_txt($cmd['pages_plus'] * aled08e_cmd_page_prix()) . ' une fois)';
    $solde = (float) ($m['solde'] ?? 0);
    $soldeDu = aled08e_cmd_reception_due($cmd);
    $seule = aled08e_est_seule($cmd['forfait']); // création seule : pas d'abonnement, le code du site est remis au client
    $flash = '';
    if (isset($_GET['solde']) && $_GET['solde'] === 'ok') $flash = '<p class="esp-empty" role="status">Merci ! Votre paiement est en cours de confirmation. Il apparaîtra ici dans quelques minutes, et votre abonnement démarre.</p>';
    if (isset($_GET['solde']) && $_GET['solde'] === 'fois_ok') $flash = '<p class="esp-empty" role="status">Merci ! Votre paiement en plusieurs fois est en cours de confirmation. Il apparaîtra ici dans quelques minutes.</p>';
    if (isset($_GET['m']) && sanitize_key(wp_unslash($_GET['m'])) === 'fois_erreur') $flash = '<p class="esp-warn" role="status">Le paiement en plusieurs fois n’est pas disponible pour le moment. Vous pouvez payer en une fois, ou m’écrire : on trouve une solution ensemble.</p>';
    if (isset($_GET['m']) && sanitize_key(wp_unslash($_GET['m'])) === 'paiement_erreur') $flash = '<p class="esp-warn" role="status">Le paiement en ligne n’a pas pu démarrer. Réessayez dans un instant, ou écrivez-moi : je vous envoie un lien de paiement.</p>';

    ob_start();
    ?>
          <h2 class="app-h">Ma commande</h2>
          <?php echo aled08e_aide_html('commande'); // phpcs:ignore ?>
          <?php echo $flash; // phpcs:ignore ?>
          <div class="esp-order">
            <p class="esp-order-head"><span>Référence <b><?php echo esc_html($cmd['ref']); ?></b></span><em class="st <?php echo esc_attr(aled08e_cmd_statuts()[$s][1] ?? 'st-new'); ?>"><?php echo esc_html(($cmd['type'] ?? '') === 'transfert' && function_exists('aled08e_tr_libelle') ? aled08e_tr_libelle($s) : aled08e_cmd_libelle_client($s)); ?></em></p>
            <?php echo $frise; // phpcs:ignore ?>
            <?php if (function_exists('aled08e_demarrer_html')) echo aled08e_demarrer_html($cmd); // phpcs:ignore -- « Je ne veux plus attendre » (includes/demarrer.php) ?>
            <?php if ($s === 'attente_paiement' && $cmd['paiement_en_cours']) : ?>
              <p class="esp-empty">Votre prélèvement est en cours de confirmation : cela prend quelques jours. Je vous écris dès qu’il est validé.</p>
            <?php elseif ($s === 'attente_paiement') : ?>
              <?php if (aled08e_stripe_ready()) : ?>
              <form method="post" action="<?php echo esc_url(aled08e_url()); ?>" class="esp-pay">
                <input type="hidden" name="aled08e_payer" value="1"><input type="hidden" name="cid" value="<?php echo (int) $cmd['id']; ?>">
                <?php wp_nonce_field('aled08e_payer_' . $cmd['id'], '_aled08e_payer'); ?>
                <p>Votre commande attend son paiement. Vous pouvez payer en une fois, ou en 3 ou 4 fois avec Alma ou Klarna, directement sur la page de paiement. Dès qu’il est fait, je réserve votre nom de domaine et je commence.</p>
                <button class="btn btn-primary btn-flaque" type="submit"><?php echo aled08e_icon('credit-card'); // phpcs:ignore ?><span><?php echo (int) $D['acompte'] >= 100 ? 'Payer ' : 'Payer l’acompte de '; ?><?php echo aled08e_euro($m['total_jour']); // phpcs:ignore ?></span></button>
              </form>
              <?php else : ?>
              <p class="esp-warn">Je vous envoie le lien de paiement par e-mail sous 24 heures. Dès le paiement, je réserve votre nom de domaine et je commence.</p>
              <?php endif; ?>
            <?php elseif ($s === 'pret' || $s === 'en_creation') : ?>
              <p class="esp-empty">Votre nom de domaine, votre hébergement et votre certificat sont prêts. Je crée votre site<?php echo $type ? ' (' . esc_html($type['delai']) . ' en général)' : ''; ?> et je vous écris dès que j’ai besoin de vous.</p>
            <?php elseif ($s === 'en_ligne') : ?>
              <p class="esp-empty"><?php echo $seule ? 'Votre site est terminé : je vous remets son code, prêt à installer chez votre hébergeur. Envie d’une formule plus tard ? Écrivez-moi.' : 'Votre site est en ligne. Pour le faire évoluer, envoyez vos demandes depuis « Mes modifications ».'; ?></p>
            <?php elseif ($s === 'annulee') : ?>
              <p class="esp-warn">Cette commande est annulée. Une question ? Écrivez-moi, je vous réponds vite.</p>
            <?php endif; ?>
          </div>
          <?php echo aled08e_chantier_html($cmd); // phpcs:ignore ?>
          <?php echo aled08e_brief_html($cmd); // phpcs:ignore ?>

          <p class="app-sub">Votre site</p>
          <dl class="esp-grid">
            <div><dt>Type de site</dt><dd><?php echo esc_html($type ? $type['label'] : $cmd['type']); ?><small><?php echo aled08e_euro($m['creation']); // phpcs:ignore ?> de création</small></dd></div>
            <div><dt>Nom de domaine</dt><dd><?php echo esc_html($cmd['domaine'] ?: 'À choisir'); ?><small><?php echo esc_html(aled08e_cmd_domaine_libelle_client($cmd)); ?></small></dd></div>
            <?php if ($seule) : ?><div><dt>Formule</dt><dd>Forfait Autonome<small>Sans abonnement : vous gardez votre nom de domaine et votre hébergement, je vous remets le code du site</small></dd></div>
            <?php else : ?><div><dt>Abonnement</dt><dd><?php echo aled08e_euro($m['mensuel_forfait']) . ' ' . esc_html($per); // phpcs:ignore ?><small>Nom de domaine, hébergement, suivi, <?php echo aled08e_energie_on() ? 'énergie des petits monstres' : 'modifications incluses'; ?></small></dd></div><?php endif; ?>
            <div><dt>Options</dt><dd><?php echo $opts ? esc_html(implode(', ', $opts)) : 'Aucune'; ?></dd></div>
          </dl>

          <?php $toutPaye = (float) $m['solde'] <= 0; // la création se paie en entier à la commande (en une fois, ou en 3 ou 4 fois avec Alma ou Klarna) ?>
          <p class="app-sub">Paiement</p>
          <ul class="esp-amounts">
            <li><span><?php echo $toutPaye ? 'Création du site, à la commande' : 'Acompte de ' . (int) $D['acompte'] . ' % à la commande'; ?></span><b><?php echo aled08e_euro($m['acompte']); // phpcs:ignore ?></b><small><?php echo in_array($s, aled08e_cmd_statuts_payes(), true) ? 'payé, merci !' : ($toutPaye ? 'en une fois, ou en 3 ou 4 fois avec Alma ou Klarna' : 'à payer à la commande'); ?></small></li>
            <?php if ((float) ($m['domaine_une_fois'] ?? 0) > 0) : ?><li><span>Nom de domaine : achat et mise en place</span><b><?php echo aled08e_euro($m['domaine_une_fois']); // phpcs:ignore ?></b><small>à la commande, une fois</small></li><?php endif; ?>
            <?php if ($m['options_ponctuel'] > 0) : ?><li><span>Options payées une fois</span><b><?php echo aled08e_euro($m['options_ponctuel']); // phpcs:ignore ?></b><small>à la commande</small></li><?php endif; ?>
            <?php if ($cmd['reception_payee'] && $cmd['lissage']) : ?>
            <li><span>Le reste, en <?php echo (int) $m['lissage_total_echeances']; ?> fois sans frais</span><b><?php echo aled08e_euro($m['lissage_mensualite']) . ' par mois'; // phpcs:ignore ?></b><small><?php echo (int) $cmd['lissage_paye']; ?> / <?php echo (int) $m['lissage_total_echeances']; ?> échéances payées, puis plus rien à payer</small></li>
            <?php elseif (!$toutPaye) : ?>
            <li><span>Le reste, à la réception du site</span><b><?php echo aled08e_euro($solde); // phpcs:ignore ?></b><small><?php echo ($cmd['solde_paye'] || $cmd['reception_payee']) ? 'payé, merci !' : ($cmd['solde_fois'] ? 'payé en plusieurs fois, merci !' : 'en une fois, ou ' . esc_html(aled08e_fois_txt())); ?></small></li>
            <?php endif; ?>
            <?php if (!$seule) : ?><li><span>Abonnement<?php echo $m['mensuel_options'] > 0 ? ' et extras' : ''; ?></span><b><?php echo aled08e_euro($m['mensuel_forfait'] + $m['mensuel_options']) . ' ' . esc_html($per); // phpcs:ignore ?></b><small><?php echo $cmd['reception_payee'] ? 'en cours' : 'démarre à la réception du site'; ?></small></li><?php endif; ?>
          </ul>
          <?php if ($soldeDu) : ?>
            <?php if (aled08e_stripe_ready()) :
                $mf = aled08e_cmd_montants_reception($cmd, 0); ?>
            <form method="post" action="<?php echo esc_url(aled08e_url()); ?>" class="esp-pay esp-reception">
              <input type="hidden" name="aled08e_solde" value="1"><input type="hidden" name="cid" value="<?php echo (int) $cmd['id']; ?>">
              <?php wp_nonce_field('aled08e_solde_' . $cmd['id'], '_aled08e_solde'); ?>
              <?php if ($cmd['solde_fois'] || $toutPaye) : ?>
              <input type="hidden" name="reste" value="0">
              <p><strong>Votre site est payé, merci !</strong> Dernière étape : démarrer votre forfait, <?php echo aled08e_euro($mf['mensuel_forfait'] + $mf['mensuel_options']) . ' ' . esc_html($per); // phpcs:ignore ?>, sans engagement.</p>
              <button class="btn btn-primary btn-flaque" type="submit"><?php echo aled08e_icon('credit-card'); // phpcs:ignore ?><span>Démarrer mon forfait</span></button>
              <?php elseif ($seule) : ?>
              <p><strong>Votre site est prêt !</strong> Il reste <?php echo aled08e_euro($solde); // phpcs:ignore ?> pour la création. Choisissez comment payer : dès le paiement, je vous remets le code de votre site.</p>
              <label class="esp-reste"><input type="radio" name="reste" value="0" checked><span><strong>En une fois</strong><small><?php echo aled08e_euro($mf['solde']); // phpcs:ignore ?>, par carte</small></span></label>
              <label class="esp-reste"><input type="radio" name="reste" value="fois"><span><strong>En plusieurs fois</strong><small><?php echo esc_html(ucfirst(aled08e_fois_txt())); ?>. Vous choisissez l’échéancier sur la page de paiement, et ce sont eux qui donnent leur accord.</small></span></label>
              <button class="btn btn-primary btn-flaque" type="submit"><?php echo aled08e_icon('credit-card'); // phpcs:ignore ?><span>Payer et recevoir mon site</span></button>
              <?php else : ?>
              <p><strong>Votre site est en ligne !</strong> Il reste <?php echo aled08e_euro($solde); // phpcs:ignore ?> pour la création. Choisissez comment payer.</p>
              <label class="esp-reste"><input type="radio" name="reste" value="0" checked><span><strong>En une fois</strong><small><?php echo aled08e_euro($mf['solde']); // phpcs:ignore ?> par carte, et votre forfait démarre en même temps : <?php echo aled08e_euro($mf['mensuel_forfait'] + $mf['mensuel_options']) . ' ' . esc_html($per); // phpcs:ignore ?></small></span></label>
              <label class="esp-reste"><input type="radio" name="reste" value="fois"><span><strong>En plusieurs fois</strong><small><?php echo esc_html(ucfirst(aled08e_fois_txt())); ?>. Vous choisissez l’échéancier sur la page de paiement, et ce sont eux qui donnent leur accord. Vous démarrez ensuite votre forfait ici, en un clic.</small></span></label>
              <button class="btn btn-primary btn-flaque" type="submit"><?php echo aled08e_icon('credit-card'); // phpcs:ignore ?><span>Payer</span></button>
              <?php endif; ?>
            </form>
            <?php else : ?>
            <p class="esp-warn"><?php if ($seule) : ?>Votre site est prêt : il reste <?php echo aled08e_euro($solde); // phpcs:ignore ?> pour la création, en une fois ou <?php echo esc_html(aled08e_fois_txt()); ?>. Je vous envoie le lien de paiement par e-mail, puis je vous remets le code.<?php else : ?>Votre site est en ligne : il reste <?php echo aled08e_euro($solde); // phpcs:ignore ?> pour la création, en une fois ou <?php echo esc_html(aled08e_fois_txt()); ?>. Je vous envoie le lien de paiement par e-mail.<?php endif; ?></p>
            <?php endif; ?>
          <?php endif; ?>
          <p class="app-note">Une question sur votre commande ? Répondez à l’e-mail de confirmation, ou passez par le <a href="<?php echo esc_url(home_url('/contact/')); ?>">formulaire de contact</a>.</p>
    <?php
    return ob_get_clean();
}

/* Les factures du client : celles de Stripe (automatiques) puis celles saisies à la main dans la fiche client */
function aled08e_factures_html($uid) {
    $factures = [];
    $stripeF = get_user_meta($uid, 'aled08_factures_stripe', true);
    $stripeF = is_array($stripeF) ? array_reverse($stripeF) : [];
    foreach ($stripeF as $fa) {
        $lien = $fa['url'] ?? '';
        $pdf = $fa['pdf'] ?? '';
        $factures[] = '<li><span>' . esc_html(aled08e_date($fa['date'] ?? '') . (!empty($fa['number']) ? ' · ' . $fa['number'] : '')) . '</span><b>' . aled08e_euro($fa['montant'] ?? 0) . '</b>'
            . ($lien ? '<a class="link-btn" href="' . esc_url($lien) . '" target="_blank" rel="noopener">Voir</a>' : '') . ($pdf ? '<a class="link-btn" href="' . esc_url($pdf) . '" target="_blank" rel="noopener">PDF</a>' : '') . '</li>';
    }
    foreach (preg_split('/\r?\n/', aled08e_meta($uid, 'factures')) as $line) {
        $p = array_map('trim', explode(';', $line));
        if ($p[0] === '') continue;
        $lien = $p[3] ?? '';
        $factures[] = '<li><span>' . esc_html($p[0] . (!empty($p[1]) ? ' · ' . $p[1] : '')) . '</span><b>' . esc_html($p[2] ?? '') . '</b>' . ($lien ? '<a class="link-btn" href="' . esc_url($lien) . '" target="_blank" rel="noopener">Voir</a>' : '') . '</li>';
    }
    return $factures ? '<ul class="invoices">' . implode('', $factures) . '</ul>' : '<p class="esp-empty">Vos factures apparaîtront ici après chaque paiement.</p>';
}

function aled08e_dashboard() {
    $u = wp_get_current_user();
    $uid = $u->ID;
    if (aled08e_est_gerant()) return aled08e_gestion($u); // l'administrateur voit la gestion, pas l'espace client
    if (aled08e_sans_forfait($uid)) return aled08e_dashboard_libre($u);
    $D = aled08e_data();
    $f = aled08e_forfait(aled08e_meta($uid, 'forfait'));
    $annuel = aled08e_meta($uid, 'paiement') === 'annee';
    $mail = aled08e_meta($uid, 'mail') === '1';
    $optMail = aled08e_option('mail') ?: ['name' => 'Adresse e-mail pro', 'month' => 3];
    $site = aled08e_meta($uid, 'site');
    $host = $site ? preg_replace('#^www\.#', '', (string) wp_parse_url($site, PHP_URL_HOST)) : '';
    $prenom = aled08e_prenom($u);
    $used = aled08e_count_alex($uid);
    $periodeCe = aled08e_periode_ce($uid); // « ce trimestre » ou « ce mois-ci »
    $periodeDu = aled08e_alex_periode($uid) === 'trimestre' ? 'du trimestre' : 'du mois';
    $jetonsMax = aled08e_jetons_user($uid, $f);
    $jl = aled08e_jl_etat($uid, $f);
    $jlModif = aled08e_jl_cfg()['modif'];
    $jetonsLeft = (int) $jl['solde']; // Jetons Cerise restants (forfait du mois + recharge)
    $illimite = false;
    $quota = (int) $f['quota'];
    $left = max(0, $quota - $used); // modifications par Alex restantes
    $famille = aled08e_famille($uid);
    if ($famille) { $left = 999; $jetonsLeft = 999; }
    // énergie en pause : la jauge compte les petites retouches de Bricou du mois
    $enPause = !aled08e_energie_on();
    $retMax = aled08e_limite('bricouMois', 8);
    $retLeft = $famille ? 999 : aled08e_jl_retouches_reste($uid);
    $illimite = aled08e_modifs_illimitees($uid); // offre du 17 novembre 2026 : modifications incluses
    if ($illimite) { $left = 999; $retLeft = 999; }
    $infini = '<span class="jauge-infini">∞ <span class="jauge-coeur" aria-hidden="true">♥</span></span><span class="sr-only">illimité</span>';
    $liaLim = aled08e_lia_limites();
    // options mensuelles actives du compte (e-mail pro, stock, comptes clients, modifications illimitées)
    $optsMois = [];
    foreach (aled08e_extras() as $o) if (aled08e_extra_actif($uid, $o['id'])) $optsMois[] = $o;
    $code = aled08e_code($uid);
    $plink = home_url('/creer-mon-site/?parrain=' . rawurlencode($code));
    $filleuls = aled08e_filleuls($uid);
    $demandesFilleuls = get_user_meta($uid, 'aled08_filleuls_demandes', true);
    $demandesFilleuls = is_array($demandesFilleuls) ? $demandesFilleuls : [];
    $moisGagnes = count($filleuls) * (int) $D['parrainageMois'];
    $moisDispo = (int) aled08e_meta($uid, 'mois_offerts');
    $delai = $D['delais']['reponse'];
    $boostTxt = aled08e_boost_txt();

    // la commande la plus récente (une commande annulée n'est montrée que s'il n'y en a pas d'autre)
    $cmds = aled08e_cmd_user_commandes($uid);
    $cmd = null;
    foreach ($cmds as $c) if ($c['statut'] !== 'annulee') { $cmd = $c; break; }
    if (!$cmd && $cmds) $cmd = $cmds[0];
    if ($cmd && !$host && $cmd['domaine'] && !$cmd['domaine_mien']) $host = $cmd['domaine'];
    $siteEtat = $host ? 'En ligne' : 'Bientôt en ligne';
    $siteOk = (bool) $host;
    if ($cmd && $cmd['statut'] !== 'en_ligne') { $siteEtat = $cmd['statut'] === 'attente_paiement' ? 'En attente de paiement' : ($cmd['statut'] === 'annulee' ? 'Commande annulée' : (in_array($cmd['statut'], aled08e_prov_etapes_auto(), true) ? 'Mise en ligne en cours' : 'En création')); $siteOk = false; }

    $reqs = get_posts(['post_type' => ALED08E_CPT, 'author' => $uid, 'post_status' => ['private', 'publish'], 'numberposts' => 30, 'orderby' => 'date', 'order' => 'DESC']);
    $reqItem = function ($p, $full = true) { return aled08e_req_item($p, $full); };

    $flash = '';
    $m = isset($_GET['m']) ? sanitize_key(wp_unslash($_GET['m'])) : '';
    $msgs = [
        'ok' => ['esp-empty', 'Demande envoyée, merci ! Elle est bien arrivée, et vous suivez son avancement juste en dessous.'],
        'changer_ok' => ['esp-empty', 'C’est enregistré ! Un extra ajouté est actif tout de suite : la part du mois en cours est payée maintenant par carte, puis il suit votre abonnement. Un extra retiré n’est plus facturé.'],
        'changer_rien' => ['esp-empty', 'Rien n’a changé : ce sont déjà vos extras.'],
        'changer_erreur' => ['esp-warn', 'Le changement n’a pas pu se faire tout seul : nous sommes prévenus et on s’en occupe.'],
        'boost' => ['esp-empty', 'Demande envoyée à l’équipe : c’est une intervention en plus, ' . $boostTxt . ' ajoutés à votre prochaine facture.'],
        'boost_accord' => ['esp-warn', 'Votre intervention de l’équipe ' . $periodeDu . ' est utilisée. Cochez la case « une intervention en plus » (' . $boostTxt . ') pour envoyer cette demande.'],
        'urgent_ok' => ['esp-empty', 'Demande envoyée : nous la traitons sous ' . ($D['delais']['urgent'] ?? '24 heures') . ', du lundi au vendredi. Le supplément est ajouté à votre prochaine facture.'],
        'extra_ok' => ['esp-empty', 'C’est commandé, merci ! On s’en occupe. Vous suivez l’avancement dans vos demandes.'],
        'devis_ok' => ['esp-empty', 'Votre demande de devis est partie, merci ! Vous recevez un prix très vite, sans engagement. La réponse arrive dans vos demandes.'],
        'extra_accord' => ['esp-warn', 'Cochez la case qui accepte le prix avant de commander.'],
        'lia_epuise' => ['esp-warn', 'Il ne vous reste pas assez d’énergie pour cette demande. Raccourcissez-la, redonnez de l’énergie dans l’onglet Outils, ou confiez-la à l’équipe.'],
        'lia_limite' => ['esp-warn', 'Vous avez utilisé vos ' . aled08e_limite('bricouMois', 8) . ' petites retouches du mois avec Bricou. Elles reviennent le 1er du mois. Pour celle-ci, confiez-la à l’équipe.'],
        'photo' => ['esp-warn', 'Demande envoyée, mais la photo n’a pas pu être ajoutée (8 Mo au plus, format JPG, PNG ou WEBP). Réessayez avec une photo plus légère.'],
        'vide' => ['esp-warn', 'Écrivez votre demande en quelques mots avant de l’envoyer.'],
        'sans_formule' => ['esp-warn', 'Vous avez le forfait Autonome : les modifications ne sont pas comprises. Avec le forfait Mini, elles le sont : le bouton est juste en dessous.'],
        'lia_refait' => ['esp-empty', 'Merci pour vos précisions : Bricou reprend votre demande. Vous la voyez ici dans un instant.'],
        'rep_ok' => ['esp-empty', 'Merci ! Bricou reprend votre demande avec votre réponse.'],
        'rep_vide' => ['esp-warn', 'Écrivez votre réponse ou joignez une capture d’écran, puis envoyez.'],
        'deux_max' => ['esp-warn', (aled08e_demandes_max($uid) > 1 ? 'Deux demandes sont déjà en cours' : 'Une demande est déjà en cours') . ' : c’est le maximum à la fois avec votre abonnement. Dès qu’' . (aled08e_demandes_max($uid) > 1 ? 'une' : 'elle') . ' est terminée, vous pourrez envoyer la suivante.'],
        'trop' => ['esp-warn', 'Vous avez envoyé beaucoup de demandes aujourd’hui. Écrivez-nous par le formulaire de contact si c’est pressé.'],
        'erreur' => ['esp-warn', 'L’envoi n’a pas abouti. Réessayez dans un instant.'],
        'lia_oui' => ['esp-empty', 'Merci pour vos précisions ! Bricou a transmis votre demande à l’équipe. Vous suivez l’avancement dans la jauge.'],
        'annul_ok' => ['esp-empty', 'Demande annulée. Elle ne compte pas dans vos interventions.'],
        'annul_commencee' => ['esp-warn', 'Cette demande est déjà commencée : elle ne s’annule plus. Écrivez-nous si besoin, on vous répond vite.'],
        'annul_quota' => ['esp-warn', 'Les demandes lancées ne s’annulent plus.'],
        'annul_delai' => ['esp-warn', 'Les demandes lancées ne s’annulent plus.'],
        'lia_non' => ['esp-empty', 'Merci pour vos précisions. Bricou a transmis votre demande à l’équipe, avec toutes vos remarques.'],
        'edition_indispo' => ['esp-warn', 'Le mode modification n’a pas pu s’ouvrir : votre site ne répond pas pour le moment. Réessayez dans un instant, ou faites une demande.'],
        'lia_erreur' => ['esp-warn', 'Cette demande a déjà été confirmée. Vous suivez son avancement dans la jauge.'],
    ];
    if (isset($msgs[$m])) $flash = '<p class="' . $msgs[$m][0] . '" role="status">' . esc_html($msgs[$m][1]) . '</p>';
    $flashForfait = '';
    if (in_array($m, ['changer_ok', 'changer_rien', 'changer_erreur'], true)) { $flashForfait = $flash; $flash = ''; }
    if ($m === 'resiliation') $flashForfait = '<p class="esp-ok" role="status">C’est noté : votre forfait s’arrêtera à la fin de la période déjà payée. Vous recevrez l’export de votre site.</p>';
    if ($m === 'resiliation_recue') $flashForfait = '<p class="esp-ok" role="status">Votre demande de résiliation est bien reçue : votre forfait s’arrêtera à la fin de la période déjà payée. Un e-mail vous le confirme.</p>';
    if ($m === 'portail_erreur') $flashForfait = '<p class="esp-warn" role="status">La page de gestion du paiement n’a pas pu s’ouvrir. Réessayez dans un instant, ou écrivez-moi.</p>';

    $prixForfait = $annuel ? ($f['month'] * (12 - (int) $D['moisOfferts'])) : $f['month'];
    $domMois = (float) aled08e_domaine_mensuel($uid); // le nom de domaine fourni (anciennes commandes : + 2 € par mois ; compris depuis le 6 décembre 2026)
    $prixDomaine = $annuel ? $domMois * (12 - (int) $D['moisOfferts']) : $domMois;
    $price = $prixForfait + $prixDomaine;
    $prixPlein = $price;
    $per = $annuel ? 'par an' : 'par mois';
    $offert = aled08e_meta($uid, 'offert') === '1';
    if ($offert) $price = 0;
    $fNom = aled08e_meta($uid, 'forfait_nom') !== '' ? aled08e_meta($uid, 'forfait_nom') : ($f['name'] ?? '');
    // un prix offert : barré, puis « Offert »
    $offertFin = (int) aled08e_meta($uid, 'offert_fin'); // le lot du jeu-concours : offert 6 mois, jusqu'à cette date
    $barre = function ($montant) use ($per, $offertFin) { return '<s class="app-barre">' . aled08e_euro($montant) . ' ' . esc_html($per) . '</s> <b class="app-offert">Offert' . ($offertFin ? ' jusqu’au ' . esc_html(wp_date('j F Y', $offertFin)) : '') . '</b>'; };
    $total = $price;
    if (!$offert) foreach ($optsMois as $o) $total += $annuel ? $o['month'] * (12 - (int) $D['moisOfferts']) : $o['month'];
    $wa = home_url('/contact/');
    $share = 'https://wa.me/?text=' . rawurlencode('Je te recommande les Minis Monstres pour ton site internet. Avec mon lien, on a chacun un mois d’abonnement offert : ' . $plink);

    $stats = [];
    foreach (['visites' => 'visites', 'google' => 'apparitions sur Google', 'appels' => 'appels ou contacts', 'ventes' => 'ventes'] as $k => $lab) {
        $v = aled08e_meta($uid, 'stats_' . $k);
        if ($v !== '') $stats[] = '<div><b>' . esc_html($v) . '</b><small>' . esc_html($lab) . '</small></div>';
    }
    $ranks = [];
    foreach (preg_split('/\r?\n/', aled08e_meta($uid, 'stats_recherches')) as $line) {
        $parts = array_map('trim', explode('|', $line));
        if ($parts[0] === '') continue;
        $ranks[] = '<li><span>' . esc_html($parts[0]) . '</span>' . (isset($parts[1]) && $parts[1] !== '' ? '<b>' . esc_html($parts[1]) . '<sup>e</sup></b>' : '') . '</li>';
    }
    $siteTabs = ['stats' => ['chart-line', 'Statistiques']] + ($cmd ? ['commande' => ['package', 'Ma commande']] : []) + ['demandes' => ['pencil', 'Modifications'], 'extras' => ['sparkles', 'Extras'], 'vacances' => [aled08e_est_boutique($uid) ? 'shopping-bag' : 'lock', 'Ma boutique']];
    $siteInfo = ['ok' => true, 'host' => $host, 'etat' => $siteEtat, 'formule' => !aled08e_sans_formule($uid)];
    $avis = aled08e_meta($uid, 'avis');
    $mois = aled08e_meta($uid, 'stats_mois');
    $rapport = aled08e_meta($uid, 'stats_rapport');
    $abo = aled08e_meta($uid, 'abonnement');
    $portail = aled08e_stripe_ready() && aled08e_meta($uid, 'stripe_customer');

    ob_start();
    ?>
<section class="section section-app"><div class="container">
  <div class="app app-maison" data-espace<?php echo aled08e_jauge_verrou($cmd) ? ' data-verrou="' . esc_attr(aled08e_jauge_verrou($cmd)) . '"' : ''; ?>>
    <?php echo aled08e_bulle_html($uid); // phpcs:ignore ?>
    <?php echo aled08e_jauge_html($cmd); // phpcs:ignore ?>
    <div class="app-shell">
      <aside class="app-side">
        <div class="app-user"><?php echo aled08e_monster('mascotte'); // phpcs:ignore ?><div><strong><?php echo esc_html($u->display_name); ?></strong><small><?php echo esc_html($host ?: $u->user_email); ?></small></div></div>
        <?php if ($illimite) : ?><p class="app-badge"><?php echo aled08e_icon('wrench'); // phpcs:ignore ?><span>Modifications incluses<?php echo aled08e_priorite($uid) ? ', prioritaires' : ''; ?></span></p><?php endif; ?>

        <div class="app-tabs" role="tablist" aria-label="Mon espace">
          <?php
          // la maison (24 novembre 2026) : Accueil, Mon site (et ses rubriques), Mon compte. « Mes outils » seulement quand les
          // outils sont proposés (outilsOffre.actif) ; l'aide est dans Mes Tutos (liens « ? », includes/aide.php).
          echo aled08e_tab_monstre('accueil', 'mascotte', 'Accueil', true) . aled08e_tab_monstre('site', 'bricou', 'Mon site'); // phpcs:ignore
          foreach ($siteTabs as $sid => [$sic, $slab]) echo aled08e_tab_sous($sid, $sic, $slab); // phpcs:ignore
          echo (aled08e_outils_offre() ? aled08e_tab_monstre('outils', 'etoile', 'Mes outils') : '') . aled08e_tab_monstre('compte', 'clin', 'Mon compte'); // phpcs:ignore
          ?>
        </div>
        <?php echo aled08e_outils_nouveau_html($uid); // phpcs:ignore ?>
        <a class="app-logout" href="<?php echo esc_url(wp_logout_url(aled08e_url())); ?>"><?php echo aled08e_icon('log-out'); // phpcs:ignore ?><span>Me déconnecter</span></a>
      </aside>
      <div class="app-main">

        <div class="app-panel" role="tabpanel" id="t-accueil" aria-labelledby="tab-accueil">
          <h2 class="app-h mm-bonjour">Bonjour <?php echo esc_html($prenom); ?> <span aria-hidden="true">👋</span></h2>
          <p class="app-p acc-intro">Voici ce que la bande a fait pour vous ces derniers jours.</p>
          <?php echo aled08e_aide_html('accueil'); // phpcs:ignore ?>
          <?php if ($cmd && $cmd['statut'] !== 'annulee' && $cmd['statut'] !== 'en_ligne' && (aled08e_brief_le($cmd['id']) === '' || get_post_meta($cmd['id'], '_aled08_brief_brouillon', true))) : ?>
          <p class="esp-warn bf-rappel"><?php echo aled08e_icon('clipboard-check'); // phpcs:ignore ?><span><b>À faire :</b> votre questionnaire de création attend vos réponses. C’est lui qui lance la création de votre site.</span> <button type="button" class="link-btn" data-go="commande">Le remplir</button></p>
          <?php endif; ?>
          <?php if ($cmd && $cmd['statut'] === 'attente_paiement') : ?>
          <p class="esp-warn">Votre commande <?php echo esc_html($cmd['ref']); ?> attend son paiement. <button type="button" class="link-btn" data-go="commande">Voir ma commande</button></p>
          <?php elseif ($cmd && aled08e_cmd_reception_due($cmd)) : ?>
          <?php if ((float) $cmd['montants']['solde'] > 0) : ?>
          <p class="esp-warn">Votre site est en ligne : il reste <?php echo aled08e_euro($cmd['montants']['solde']); // phpcs:ignore ?> pour la création, en une fois ou en plusieurs fois, et votre abonnement démarre. <button type="button" class="link-btn" data-go="commande">Voir ma commande</button></p>
          <?php else : ?>
          <p class="esp-warn">Votre site est en ligne : il ne reste plus qu’à démarrer votre forfait. <button type="button" class="link-btn" data-go="commande">Voir ma commande</button></p>
          <?php endif; ?>
          <?php endif; ?>
          <?php if ($abo === 'past_due') : ?><p class="esp-warn">Votre dernier paiement n’a pas abouti. <button type="button" class="link-btn" data-go="forfait">Mettre à jour mon moyen de paiement</button></p><?php endif; ?>
          <?php echo aled08e_ateliers_cartes_html($uid, $siteInfo); // phpcs:ignore ?>
          <?php echo aled08e_fil_html($uid, 3); // phpcs:ignore -- l'Accueil simplifié (25 novembre 2026) : les 3 dernières nouvelles seulement ?>
          <?php echo aled08e_parrainage_html($uid, true); // phpcs:ignore -- le parrainage, mis en avant (6 mois offerts chacun) ?>
          <?php echo aled08e_annonces_html(1); // phpcs:ignore ?>
        </div>

        <div class="app-panel" role="tabpanel" id="t-site" aria-labelledby="tab-site" hidden>
          <h2 class="app-h">Mon site</h2>
          <?php echo aled08e_site_nav_html('', $siteTabs) . aled08e_aide_html('site'); // phpcs:ignore ?>
          <?php ob_start(); ?>
          <div class="app-cards">
            <button type="button" class="app-card c-mint" data-go="<?php echo $cmd ? 'commande' : 'demandes'; ?>"><span class="app-card-ico"><?php echo aled08e_icon('globe'); // phpcs:ignore ?></span><span><small>Votre site</small><strong><?php echo esc_html($host ?: 'En préparation'); ?></strong><span class="<?php echo $siteOk ? 'dot-ok' : ''; ?>"><?php echo esc_html($siteEtat); ?></span></span></button>
            <button type="button" class="app-card c-<?php echo esc_attr($f['color']); ?>" data-go="forfait"><span class="app-card-art"><?php echo aled08e_monster(($f['id'] ?? '') === 'evolution' ? 'maxi' : 'clin'); // phpcs:ignore ?></span><span><small>Votre forfait</small><strong><?php echo esc_html($fNom !== '' ? mb_strtoupper(mb_substr($fNom, 0, 1)) . mb_substr($fNom, 1) : 'Abonnement'); ?></strong><span><?php echo ($offert ? $barre($prixPlein) : aled08e_euro($price) . ' ' . esc_html($per)) . ' · ' . ($optsMois ? 'avec ' . count($optsMois) . ' extra' . (count($optsMois) > 1 ? 's' : '') : 'tout compris'); // phpcs:ignore ?></span></span></button>
          </div>
          <?php if ($host && $siteOk) : ?><p class="mm-site-lien"><a class="btn btn-light btn-sm" href="<?php echo esc_url($site ?: 'https://' . $host); ?>" target="_blank" rel="noopener"><?php echo aled08e_icon('eye'); // phpcs:ignore ?><span>Voir mon site</span></a></p><?php endif; ?>
          <div class="acc-actions">
            <?php echo aled08e_edition_bouton_html($uid); // phpcs:ignore ?>
            <button type="button" class="acc-action c-sky" data-go="demandes"><span class="acc-art" aria-hidden="true"><?php echo aled08e_monster('bricou'); // phpcs:ignore ?></span><strong>Demander une modification</strong><small>Bricou prépare, l’équipe modifie</small></button>
            <button type="button" class="acc-action c-butter" data-go="extras"><span class="acc-art" aria-hidden="true"><?php echo aled08e_monster('etoile'); // phpcs:ignore ?></span><strong>Ajouter un extra</strong><small>Pépite vous montre les petits plus</small></button>
            <button type="button" class="acc-action c-pink" data-go="vacances"><span class="acc-art" aria-hidden="true"><?php echo aled08e_monster('mochi'); // phpcs:ignore ?></span><strong>Ma boutique</strong><small><?php echo aled08e_est_boutique($uid) ? 'Articles, prix, paiements, commandes' : 'Option verrouillée : voir comment l’ouvrir'; ?></small></button>
          </div>
          <?php $smSite = ob_get_clean(); $smPages = aled08e_mp_html($uid); ob_start(); ?>
          <?php if ($reqs) : ?>
          <ul class="reqs"><?php foreach (array_slice($reqs, 0, 3) as $p) echo $reqItem($p, false); // phpcs:ignore ?></ul>
          <?php else : ?>
          <p class="esp-empty">Aucune demande pour le moment. Un horaire, un prix, une photo à changer ? Écrivez-le dans « Modifications ».</p>
          <?php endif; ?>
          <?php $smDem = ob_get_clean(); echo aled08e_sm_html(['monsite' => ['globe', 'Mon site', $smSite], 'pages' => ['list-checks', 'Mes pages', $smPages], 'dernieres' => ['clock', 'Mes demandes', $smDem], 'copie' => ['download', 'Télécharger', aled08e_copie_html($uid)]], 'Rubriques de Mon site'); // phpcs:ignore ?>
        </div>

        <?php if ($cmd) : ?>
        <div class="app-panel" role="tabpanel" id="t-commande" aria-labelledby="tab-commande" hidden>
          <?php echo aled08e_site_nav_html('commande', $siteTabs); // phpcs:ignore ?>
          <?php echo aled08e_panel_commande($cmd, $u, $D); // phpcs:ignore ?>
        </div>
        <?php endif; ?>

        <div class="app-panel" role="tabpanel" id="t-stats" aria-labelledby="tab-stats" hidden>
          <?php echo aled08e_site_nav_html('stats', $siteTabs); // phpcs:ignore ?>
          <h2 class="app-h">Mes statistiques</h2>
          <?php echo aled08e_stats2_html($uid); // phpcs:ignore ?>
        </div>

        <div class="app-panel" role="tabpanel" id="t-demandes" aria-labelledby="tab-demandes" hidden>
          <?php echo aled08e_site_nav_html('demandes', $siteTabs); // phpcs:ignore ?>
          <h2 class="app-h">Mes modifications</h2>
          <?php echo aled08e_aide_html('demandes'); // phpcs:ignore ?>
          <?php echo aled08e_pd_flash_html() . $flash; // phpcs:ignore ?>
          <?php $smEnCours = trim(wp_strip_all_tags(aled08e_gauge_html($uid))) !== '' ? aled08e_gauge_zone_html($uid) : ''; // « En cours » : seulement s'il y a une demande en cours
           $smMoi = aled08e_edition_rappel_html($uid); ob_start(); ?>
          <section class="bricou-bloc" aria-label="Votre demande de modification">
          <div class="bricou-tete"><span class="bricou-art" aria-hidden="true"><?php echo aled08e_monster('bricou'); // phpcs:ignore ?></span><div><strong>Une modification plus compliquée, ou pas envie de la faire vous-même ?</strong><p>Moi, c’est Bricou : écrivez-la-moi ici, je m’en occupe. Vous suivez où ça en est juste en dessous.</p></div></div>
          <?php if (aled08e_sans_formule($uid)) : ?><?php echo aled08e_autonomie_html($uid); // phpcs:ignore ?>
          <?php else : ?>
          <?php if ($illimite) : ?>
          <ol class="req-etapes"><li><?php echo aled08e_icon('message-circle'); // phpcs:ignore ?><span>Vous écrivez votre demande</span></li><li><?php echo aled08e_icon('sparkles'); // phpcs:ignore ?><span>Bricou la clarifie avec vous</span></li><li><?php echo aled08e_icon('wrench'); // phpcs:ignore ?><span>C’est fait : vous êtes prévenu(e)</span></li></ol>
          <?php endif; ?>
          <form class="req-form" method="post" enctype="multipart/form-data" action="<?php echo esc_url(aled08e_url()); ?>" data-req-real>
            <input type="hidden" name="aled08e_demande" value="1">
            <?php wp_nonce_field('aled08e_demande', '_aled08e'); ?>
            <input type="hidden" name="par" value="lia" data-par>
            <?php $xUrg = aled08e_a_la_demande('urgent'); if ($xUrg && !$famille) : ?><label class="check"><input type="checkbox" name="urgent" value="1"><span>Je la veux sous <?php echo esc_html($D['delais']['urgent'] ?? '24 heures'); ?>, du lundi au vendredi (<?php echo esc_html(aled08e_euro_txt($xUrg['prix'])); ?>, payés par carte en envoyant la demande)</span></label><?php endif; ?>
            <div class="field"><label for="req-txt">Votre demande</label><textarea id="req-txt" name="demande" rows="4" maxlength="4000" required placeholder="Ex. : nous serons fermés le lundi 24 novembre"></textarea></div>
            <label class="req-photo"><input type="file" name="photos[]" accept="image/*" multiple class="sr-only" data-req-file><?php echo aled08e_icon('image-plus'); // phpcs:ignore ?><span data-req-file-name>Ajouter jusqu’à 3 photos (facultatif)</span></label>
            <button class="btn btn-primary" type="submit"><?php echo aled08e_icon('send'); // phpcs:ignore ?><span>Envoyer ma demande</span></button>
          </form>
          <?php endif; ?>
          </section>
          <?php $smNouv = ob_get_clean(); $smHist = aled08e_suivi_html($uid);
          echo aled08e_sm_html(['encours' => ['clock', 'En cours', $smEnCours], 'nouvelle' => ['send', 'Nouvelle demande', $smNouv], 'moi' => ['pencil', 'Moi-même', $smMoi], 'historique' => ['list-checks', 'Historique', $smHist]], 'Rubriques de Mes modifications'); // phpcs:ignore ?>
        </div>

        <div class="app-panel" role="tabpanel" id="t-extras" aria-labelledby="tab-extras" hidden>
          <?php echo aled08e_site_nav_html('extras', $siteTabs); // phpcs:ignore ?>
          <h2 class="app-h">Les extras</h2>
          <?php echo aled08e_aide_html('extras', 3, array_keys(aled08e_aide_a_la_une())); // phpcs:ignore -- les tutos « À la une » sont sur leur carte ?>
          <?php echo aled08e_extras_html($uid, $famille, aled08e_pd_flash_html() . $flash . $flashForfait); // phpcs:ignore ?>
        </div>

        <?php if (aled08e_outils_offre()) : ?>
        <div class="app-panel" role="tabpanel" id="t-outils" aria-labelledby="tab-outils" hidden>
          <?php echo aled08e_outils_panel_html($uid); // phpcs:ignore ?>
          <?php if (aled08e_outils_on()) echo '<p class="app-sub">Les petits outils</p>' . aled08e_jl_onglet_html($uid, $f, $site, $host, $avis); // phpcs:ignore -- ancien système (énergie), en pause ?>
        </div>
        <?php endif; ?>

        <?php if (false) : // retiré le 19 novembre 2026 (tableau) ?>
        <div class="app-panel" role="tabpanel" id="t-tableau" aria-labelledby="tab-tableau" hidden>
          <h2 class="app-h">Mon site</h2>
          <?php echo aled08e_stats_html($uid); // phpcs:ignore ?>
          <p class="app-sub">Votre rapport du mois<?php echo $mois ? ' : ' . esc_html($mois) : ''; ?></p>
          <?php if ($stats || $ranks) : ?>
            <?php if ($stats) : ?><div class="kpis"><?php echo implode('', $stats); // phpcs:ignore ?></div><?php endif; ?>
            <?php if ($ranks) : ?><p class="app-sub">Vos meilleures recherches sur Google</p><ul class="ranks"><?php echo implode('', $ranks); // phpcs:ignore ?></ul><?php endif; ?>
          <?php else : ?>
            <p class="esp-empty">Vos premiers chiffres arrivent dans le mois qui suit la mise en ligne : visites, apparitions sur Google, appels.</p>
          <?php endif; ?>
          <?php if ($rapport) : ?><a class="btn btn-light" href="<?php echo esc_url($rapport); ?>" target="_blank" rel="noopener"><?php echo aled08e_icon('download'); // phpcs:ignore ?><span>Rapport du mois</span></a><?php endif; ?>
          <?php if (!$famille && !aled08e_extra_actif($uid, 'mirette')) : ?><p class="app-note">Pour aller plus loin : l’analyse de Mirette et les pages de visibilité Google régulières se prennent dans l’onglet <button type="button" class="link-btn" data-go="extras">Extras</button>.</p><?php endif; ?>
        </div>


        <?php endif; ?>
        <?php if (false) : // retiré le 19 novembre 2026 (parrainage) ?>
        <div class="app-panel" role="tabpanel" id="t-parrainage" aria-labelledby="tab-parrainage" hidden>
          <h2 class="app-h">Parrainage</h2>
          <p class="app-p">Un proche fait créer son site avec votre lien ou votre code : quand il est en ligne, vous recevez chacun <?php echo esc_html(aled08e_mois_txt($D['parrainageMois'])); ?> d’abonnement offert.</p>
          <p class="app-sub">Votre code</p>
          <p class="parrain-code"><?php echo esc_html($code); ?></p>
          <p class="app-sub">Votre lien</p>
          <div class="tool-card">
            <input class="copy-in" id="parrain-link" type="text" readonly value="<?php echo esc_attr($plink); ?>" aria-label="Votre lien de parrainage">
            <div class="share-row">
              <button type="button" class="btn btn-primary" data-copy="parrain-link" data-copy-msg="Lien de parrainage copié"><?php echo aled08e_icon('link'); // phpcs:ignore ?><span>Copier le lien</span></button>
              <a class="btn btn-wa" href="<?php echo esc_url($share); ?>" target="_blank" rel="noopener"><?php echo aled08e_icon('whatsapp'); // phpcs:ignore ?><span>Envoyer sur WhatsApp</span></a>
            </div>
          </div>
          <div class="parrain-stats">
            <div><b><?php echo (int) count($demandesFilleuls); ?></b><small>demande<?php echo count($demandesFilleuls) > 1 ? 's' : ''; ?> avec votre code</small></div>
            <div><b><?php echo (int) count($filleuls); ?></b><small>site<?php echo count($filleuls) > 1 ? 's' : ''; ?> en ligne</small></div>
            <div><b><?php echo (int) $moisGagnes; ?></b><small>mois offert<?php echo $moisGagnes > 1 ? 's' : ''; ?> gagné<?php echo $moisGagnes > 1 ? 's' : ''; ?></small></div>
          </div>
          <?php if ($filleuls) : ?><ul class="reqs"><?php foreach ($filleuls as $fl) echo '<li><span><strong>' . esc_html(aled08e_prenom($fl)) . '</strong><small>site en ligne</small></span><em class="st st-done">' . esc_html(aled08e_mois_txt($D['parrainageMois'])) . ' offert</em></li>'; // phpcs:ignore ?></ul><?php endif; ?>
          <?php if ($moisDispo > 0) : ?><p class="esp-empty">Mois offerts à utiliser sur votre abonnement : <?php echo (int) $moisDispo; ?>.</p><?php endif; ?>
        </div>

        <?php endif; ?>
        <div class="app-panel" role="tabpanel" id="t-compte" aria-labelledby="tab-compte" hidden>
          <?php $smInfos = aled08e_panel_compte($u); $smTitre = '';
          if (preg_match('#^\s*(<h2\b.*?</h2>\s*(?:<p class="mm-aide">.*?</p>)?)#s', $smInfos, $mT)) { $smTitre = $mT[1]; $smInfos = substr($smInfos, strpos($smInfos, $mT[1]) + strlen($mT[1])); }
          echo $smTitre; // phpcs:ignore
          ob_start(); ?>
          <section class="compte-forfait" id="forfait-bloc">
          <h2 class="app-h">Mon forfait</h2>
          <?php echo $flashForfait; // phpcs:ignore ?>
          <div class="app-card c-<?php echo esc_attr($f['color']); ?>"><span class="app-card-art"><?php echo aled08e_monster(($f['id'] ?? '') === 'evolution' ? 'maxi' : 'ravie'); // phpcs:ignore ?></span><span><small>Votre forfait <?php echo esc_html($fNom); ?></small><strong>Hébergement, sécurité, modifications</strong><span><?php echo ($offert ? $barre($prixPlein) : aled08e_euro($price) . ' ' . esc_html($per)) . ' · ' . esc_html($f['modifs']); // phpcs:ignore ?></span></span></div>
          <p class="app-sub">Le détail</p>
          <p class="app-domain"><?php echo aled08e_icon('check'); // phpcs:ignore ?><span><strong>Forfait <?php echo esc_html($fNom); ?></strong><small><?php echo $offert ? $barre($prixForfait) : aled08e_euro($prixForfait) . ' ' . esc_html($per); // phpcs:ignore ?></small></span></p>
          <?php if ($prixDomaine > 0) : ?><p class="app-domain"><?php echo aled08e_icon('globe'); // phpcs:ignore ?><span><strong>Option nom de domaine</strong><small><?php echo $offert ? $barre($prixDomaine) : aled08e_euro($prixDomaine) . ' ' . esc_html($per); // phpcs:ignore ?></small></span></p><?php endif; ?>
          <?php if ($offert) : ?><p class="app-note">Votre forfait<?php echo $prixDomaine > 0 ? ' et votre nom de domaine vous sont offerts' : ' vous est offert'; ?> par les Minis Monstres. Merci de votre confiance !</p><?php endif; ?>
          <?php if ($optsMois) : ?>
          <p class="app-sub">Vos extras</p>
          <?php foreach ($optsMois as $o) : ?>
          <p class="app-domain"><?php echo aled08e_icon('check'); // phpcs:ignore ?><span><strong><?php echo esc_html($o['name']); ?></strong><small><?php echo aled08e_euro($annuel ? $o['month'] * (12 - (int) $D['moisOfferts']) : $o['month']) . ' ' . esc_html($per); // phpcs:ignore ?></small></span></p>
          <?php endforeach; ?>
          <?php endif; ?>
          <p class="app-total"><span>Total <?php echo $annuel ? 'chaque année' : 'chaque mois'; ?></span><b><?php echo $offert ? '<s class="app-barre">' . aled08e_euro($prixPlein) . '</s> Offert' : aled08e_euro($total); // phpcs:ignore ?></b></p>
          <?php if ($annuel) : ?><p class="app-note">Vous payez à l’année.</p><?php endif; ?>
          <?php if ($cmd && $cmd['lissage'] && $cmd['lissage_paye'] < $cmd['montants']['lissage_total_echeances']) : ?><p class="app-note">Et la création de votre site, lissée : <?php echo aled08e_euro($cmd['montants']['lissage_mensualite']) . ' ' . esc_html($cmd['periode'] === 'annee' ? 'par an' : 'par mois'); // phpcs:ignore ?>, <?php echo (int) $cmd['lissage_paye']; ?> / <?php echo (int) $cmd['montants']['lissage_total_echeances']; ?> échéances payées.</p><?php endif; ?>
          <?php if ($abo === 'past_due') : ?><p class="esp-warn">Votre dernier paiement n’a pas abouti. Mettez à jour votre moyen de paiement ci-dessous, ou écrivez-nous.</p><?php endif; ?>
          <div class="esp-actions">
            <?php if ($portail) : ?>
            <form method="post" action="<?php echo esc_url(aled08e_url()); ?>">
              <input type="hidden" name="aled08e_portal" value="1">
              <?php wp_nonce_field('aled08e_portal', '_aled08e_portal'); ?>
              <button class="btn btn-primary" type="submit"><?php echo aled08e_icon('credit-card'); // phpcs:ignore ?><span>Gérer mon paiement et mes factures</span></button>
            </form>
            <?php endif; ?>
            <?php if (aled08e_meta($uid, 'stripe_subscription') && in_array($abo, ['active', 'trialing', 'past_due'], true)) : ?>
            <form method="post" action="<?php echo esc_url(aled08e_url()); ?>">
              <input type="hidden" name="aled08e_resilier" value="1">
              <?php wp_nonce_field('aled08e_resilier', '_aled08e_resilier'); ?>
              <button class="btn btn-light" type="submit"><span>Résilier mon forfait</span></button>
            </form>
            <?php endif; ?>

          </div>
          <p class="ex-renvoi"><?php echo aled08e_icon('sparkles'); // phpcs:ignore ?><span>Pour ajouter ou retirer un extra au mois, rendez-vous dans l’onglet Extras.</span> <button type="button" class="btn btn-light btn-sm" data-go="extras">Gérer mes extras</button></p>
          <?php echo aled08e_outils_flash_html_compte(); // phpcs:ignore ?>
          <?php echo aled08e_abonnement_outils_compte_html($uid); // phpcs:ignore ?>
          </section>
          <?php $smForfait = ob_get_clean(); $smFact = aled08e_factures_html($uid); ob_start(); ?>
          <?php if (aled08e_meta($uid, 'domaine_info') || $host) : ?>
          <p class="app-sub">Nom de domaine</p>
          <p class="app-domain"><?php echo aled08e_icon('globe'); // phpcs:ignore ?><span><strong><?php echo esc_html($host ?: aled08e_meta($uid, 'domaine_info')); ?></strong><small><?php echo esc_html(aled08e_meta($uid, 'domaine_info') ?: ($cmd && $cmd['domaine_mien'] ? 'Votre nom de domaine actuel' : 'À votre nom, renouvelé avec l’abonnement')); ?></small></span></p>
          <?php endif; ?>
          <?php $smDom = ob_get_clean(); echo aled08e_sm_html(['infos' => ['circle-user', 'Mes infos', $smInfos], 'parrainage' => ['gift', 'Parrainage', aled08e_parrainage_html($uid)], 'forfait' => ['credit-card', 'Mon forfait', (function_exists('aled08e_mois_offerts_txt') && aled08e_mois_offerts_txt($uid) !== '' ? '<p class="esp-ok mo-offerts">' . aled08e_icon('gift') . '<span>' . esc_html(aled08e_mois_offerts_txt($uid)) . '</span></p>' : '') . $smForfait], 'factures' => ['receipt', 'Factures', $smFact], 'domaine' => ['globe', 'Nom de domaine', $smDom]], 'Rubriques de Mon compte'); // phpcs:ignore ?>
        </div>

        <div class="app-panel" role="tabpanel" id="t-vacances" aria-labelledby="tab-vacances" hidden>
          <?php echo aled08e_site_nav_html('vacances', $siteTabs); // phpcs:ignore ?>
          <?php
          // Ma boutique demande des informations au site du client : elle n'est préparée que quand on l'ouvre (ou qu'on y revient
          // après un changement), pour que l'espace s'affiche tout de suite. Sinon, une attente, chargée en arrière-plan.
          $bqTout = isset($_GET['sub']) || isset($_GET['pg']) || isset($_GET['bq']) || !aled08e_est_boutique($uid);
          if ($bqTout) echo aled08e_est_boutique($uid) ? aled08e_boutique_html($uid) : aled08e_boutique_verrou_html($uid); // phpcs:ignore
          else echo '<div class="bq-attente" data-charger="' . esc_url(aled08e_url(['bq' => '1'])) . '"><span class="bq-attente-rond" aria-hidden="true"></span><p>On ouvre votre boutique…</p></div>';
          ?>
        </div>

      </div>
    </div>
    <p class="app-toast" data-toast role="status" hidden></p>
  </div>
</div></section>
<?php echo aled08e_site_groupe_js(); // phpcs:ignore ?>
    <?php
    return ob_get_clean();
}

/* Les extras payés d'une demande : ['urgent', 'article', 'point'] */
function aled08e_extras_demande($pid) { $x = get_post_meta($pid, '_aled08_extras', true); return is_array($x) ? $x : []; }
function aled08e_extras_demande_txt($pid) {
    $out = [];
    foreach (aled08e_extras_demande($pid) as $id) {
        $x = aled08e_a_la_demande($id, true);
        $q = max(1, (int) get_post_meta($pid, '_aled08_quantite', true));
        if ($x) $out[] = ($q > 1 ? $q . ' × ' : '') . $x['name'] . ' (' . aled08e_euro_txt($x['prix'] * $q) . ', ' . (get_post_meta($pid, '_aled08_extra_facture_' . $id, true) ? 'ajouté à sa prochaine facture Stripe' : 'à facturer à la main') . ')';
    }
    return implode(', ', $out);
}
/* Un extra à la demande, ajouté à la prochaine facture Stripe du client (sinon : à facturer à la main) */
function aled08e_extra_facturer($pid, $uid, $id) {
    $x = aled08e_a_la_demande($id, true);
    $cus = aled08e_meta($uid, 'stripe_customer');
    if (aled08e_sans_formule($uid)) return false; // pas d'abonnement, donc pas de « prochaine facture » : Alex facture à la main
    if (!$x || (float) $x['prix'] <= 0 || !function_exists('aled08e_stripe_ready') || !aled08e_stripe_ready() || $cus === '') return false;
    $q = max(1, (int) get_post_meta($pid, '_aled08_quantite', true));
    $r = aled08e_stripe_request('POST', '/v1/invoiceitems', ['customer' => $cus, 'amount' => (int) round((float) $x['prix'] * $q * 100), 'currency' => 'eur', 'description' => ($q > 1 ? $q . ' × ' : '') . $x['name'] . ' (demande n° ' . (int) $pid . ')'], 'extra_' . $id . '_' . (int) $pid, true);
    if (is_wp_error($r) || empty($r['id'])) return false;
    update_post_meta($pid, '_aled08_extra_facture_' . $id, (string) $r['id']);
    return true;
}
/* Le bloc « À la demande » de l'onglet Mes demandes : commander un article ou un point avec Alex, payés une fois */
/* Une demande dans la liste de suivi (la même mise en page pour la page et pour le rafraîchissement automatique) */
function aled08e_req_item($p, $full = true) {
    $st = aled08e_statuts();
    $s = get_post_meta($p->ID, '_aled08_statut', true) ?: 'recue';
    $rep = get_post_meta($p->ID, '_aled08_reponse', true);
    $thumb = $full && has_post_thumbnail($p) ? get_the_post_thumbnail($p, 'thumbnail', ['class' => 'req-thumb', 'alt' => '']) : '';
    $text = $full ? $p->post_content : $p->post_title;
    return '<li' . ($full ? ' id="req-' . (int) $p->ID . '"' : '') . '>' . $thumb . '<span><strong>' . nl2br(esc_html(mb_strlen($text) > 220 ? mb_substr($text, 0, 217) . '…' : $text)) . '</strong><small>' . (get_post_meta($p->ID, '_aled08_par', true) === 'lia' ? 'avec Cerise, ' : 'pour l’équipe, ') . 'envoyée le ' . esc_html(aled08e_date($p->post_date)) . '</small>'
        . ($full && $rep ? (preg_match('/^(Cerise|Bricou) : /u', $rep)
            ? '<span class="req-reply req-bricou">' . aled08e_monster('bricou') . '<span><b>Bricou</b>' . nl2br(esc_html(preg_replace('/^(Cerise|Bricou) : /u', '', $rep))) . '</span></span>'
            : '<span class="req-reply">' . nl2br(esc_html($rep)) . '</span>') : '') . '</span><em class="st ' . esc_attr($st[$s][1]) . '">' . esc_html($st[$s][0]) . '</em></li>';
}
/* Le contenu du suivi : la liste des demandes (30 dernières, la plus récente en haut) */
function aled08e_suivi_liste_html($uid) {
    $reqs = get_posts(['post_type' => ALED08E_CPT, 'author' => $uid, 'post_status' => ['private', 'publish'], 'numberposts' => 30, 'orderby' => 'date', 'order' => 'DESC']);
    if (!$reqs) return '<p class="esp-empty">Vos demandes apparaîtront ici, avec leur avancement : reçue, en cours, faite.</p>';
    $h = '<ul class="reqs">';
    foreach ($reqs as $p) $h .= aled08e_req_item($p);
    return $h . '</ul>';
}
/* Y a-t-il une demande qui avance (Bricou ou Alex y travaille) ? Alors on rafraîchit plus souvent. */
function aled08e_suivi_actif($uid) {
    return (bool) get_posts(['post_type' => ALED08E_CPT, 'author' => $uid, 'post_status' => ['private', 'publish'], 'numberposts' => 1, 'fields' => 'ids', 'meta_query' => [['key' => '_aled08_statut', 'value' => ['recue', 'encours'], 'compare' => 'IN']]]);
}
add_action('wp_ajax_aled08e_suivi', function () {
    if (!check_ajax_referer('aled08e_suivi', '_n', false)) wp_send_json_error(['etat' => 'session'], 403);
    $uid = get_current_user_id();
    if (!$uid) wp_send_json_error(['etat' => 'session'], 403);
    $h = aled08e_suivi_liste_html($uid);
    $g = aled08e_gauge_html($uid);
    $m = aled08e_gauge_modals_html($uid);
    wp_send_json_success(['html' => $h, 'gauge' => $g, 'modals' => $m, 'empreinte' => md5($h . $g . $m), 'actif' => aled08e_suivi_actif($uid)]);
});
/* Le bloc « Suivi » en haut de « Mes modifications », avec son rafraîchissement automatique (sans recharger la page) */
function aled08e_suivi_html($uid) {
    $nonce = wp_create_nonce('aled08e_suivi');
    $liste = aled08e_suivi_liste_html($uid);
    $h = '<section class="req-suivi" data-emp="' . md5($liste . aled08e_gauge_html($uid) . aled08e_gauge_modals_html($uid)) . '" data-suivi data-ajax="' . esc_url(admin_url('admin-ajax.php')) . '" data-nonce="' . esc_attr($nonce) . '" data-actif="' . (aled08e_suivi_actif($uid) ? '1' : '0') . '" aria-live="polite">'
        . '<p class="app-sub">Historique, de la plus récente à la plus ancienne<small class="req-live" data-suivi-live hidden>à jour</small></p><div data-suivi-liste>' . $liste . '</div></section>';
    $h .= <<<'JS'
<script>
(function(){
  var box=document.querySelector('[data-suivi]'); if(!box||!window.fetch) return;
  var liste=box.querySelector('[data-suivi-liste]'), badge=box.querySelector('[data-suivi-live]');
  var actif=box.getAttribute('data-actif')==='1', busy=false, timer=null; box._emp=box.getAttribute('data-emp');
  var gauge=document.querySelector('[data-gauge]');
  function visible(){ return !document.hidden; }
  function occupe(){ // on ne touche à rien si le client écrit, ou si une fenêtre de la jauge est ouverte
    if(document.querySelector('[data-gauge-modals] dialog[open]')) return true;
    var a=document.activeElement; if(a&&liste.contains(a)&&/^(TEXTAREA|INPUT|SELECT|BUTTON|SUMMARY)$/.test(a.tagName)) return true;
    return !!liste.querySelector('details[open]');
  }
  function planifier(){ clearTimeout(timer); timer=setTimeout(tour, actif?6000:25000); }
  function tour(){
    if(busy||!visible()||occupe()){ planifier(); return; }
    busy=true;
    var fd=new FormData(); fd.append('action','aled08e_suivi'); fd.append('_n',box.getAttribute('data-nonce'));
    fetch(box.getAttribute('data-ajax'),{method:'POST',credentials:'same-origin',body:fd}).then(function(r){return r.json();}).then(function(j){
      busy=false;
      if(j&&j.success){
        actif=!!j.data.actif;
        if(j.data.empreinte!==box._emp && !occupe()){
          box._emp=j.data.empreinte;
          liste.innerHTML=j.data.html; if(gauge&&j.data.gauge!==undefined) gauge.innerHTML=j.data.gauge; var mod=document.querySelector('[data-gauge-modals]'); if(mod&&j.data.modals!==undefined) mod.innerHTML=j.data.modals; if(badge){ badge.hidden=false; badge.textContent='mis à jour'; setTimeout(function(){ badge.hidden=true; },3000); }
        }
      }
      planifier();
    }).catch(function(){ busy=false; planifier(); });
  }
  // « Voir le visuel » / « Répondre à Bricou » dans la jauge : la fenêtre s'ouvre tout de suite, sans rien chercher plus bas dans la page
  document.addEventListener('click',function(e){
    var t=e.target.closest?e.target:null; if(!t) return;
    var o=t.closest('[data-gauge-ouvrir]');
    if(o){
      var d=document.getElementById(o.getAttribute('data-gauge-ouvrir')); if(!d) return;
      e.preventDefault();
      var f=d.querySelector('iframe[data-src]'); if(f&&!f.getAttribute('src')) f.setAttribute('src',f.getAttribute('data-src'));
      if(d.showModal) d.showModal(); else d.setAttribute('open','');
      return;
    }
    var x=t.closest('[data-fermer]'); if(x){ var dd=x.closest('dialog'); if(dd&&dd.close) dd.close(); return; }
    if(t.tagName==='DIALOG'&&t.classList.contains('visuel-modal')&&t.close) t.close(); // un clic à côté de la fenêtre la ferme
  });
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) { clearTimeout(timer); timer=setTimeout(tour,300); } });
  planifier();
})();
</script>
JS;
    return $h;
}

/* Boost : une intervention d'Alex en plus, payante, ajoutée à la prochaine facture Stripe du client (sinon : à facturer à la main) */
function aled08e_boost_facturer($pid, $uid) {
    $prix = (float) (aled08e_data()['boost'] ?? 5);
    $cus = aled08e_meta($uid, 'stripe_customer');
    if (!function_exists('aled08e_stripe_ready') || !aled08e_stripe_ready() || $cus === '') return false;
    $r = aled08e_stripe_request('POST', '/v1/invoiceitems', ['customer' => $cus, 'amount' => (int) round($prix * 100), 'currency' => 'eur', 'description' => 'Une intervention de l’équipe en plus (demande n° ' . (int) $pid . ')'], 'boost_' . (int) $pid, true);
    if (is_wp_error($r) || empty($r['id'])) return false;
    update_post_meta($pid, '_aled08_boost_facture', (string) $r['id']);
    return true;
}

/* Passage à l'offre unique (novembre 2026) : les anciens forfaits deviennent l'abonnement, avec les extras
 * qui correspondent à ce que le client avait (Power : SEO suivi ; Titan : SEO suivi et chiffres détaillés).
 * Fait une seule fois. L'abonnement Stripe d'un ancien client ne bouge pas tant qu'il ne change pas ses extras. */
add_action('init', function () {
    if (get_option('aled08e_offre') === '2') return;
    $anciens = ['chico' => [], 'power' => ['seo'], 'titan' => ['seo', 'stats']];
    foreach (get_users(['meta_key' => 'aled08_forfait', 'meta_value' => array_keys($anciens), 'meta_compare' => 'IN', 'fields' => 'ID']) as $uid) {
        $avant = (string) get_user_meta($uid, 'aled08_forfait', true);
        foreach ($anciens[$avant] ?? [] as $extra) update_user_meta($uid, 'aled08_' . $extra, '1');
        update_user_meta($uid, 'aled08_forfait_avant', $avant);
        update_user_meta($uid, 'aled08_forfait', 'base');
    }
    update_option('aled08e_offre', '2', false);
}, 5);

/* Offre V2 (16 novembre 2026) : une intervention d'Alex par trimestre pour les nouveaux clients. Les clients déjà inscrits
 * gardent une intervention par mois (case « Une intervention d'Alex chaque mois » de leur fiche). Fait une seule fois. */
add_action('init', function () {
    if (get_option('aled08e_offre_v2') === '1') return;
    $ids = array_unique(array_merge(
        (array) get_users(['meta_key' => 'aled08_forfait', 'fields' => 'ID']),
        (array) get_users(['role__in' => ['aled08_client'], 'fields' => 'ID'])
    ));
    foreach ($ids as $uid) if ((string) get_user_meta($uid, 'aled08_alex_mensuel', true) === '') update_user_meta($uid, 'aled08_alex_mensuel', '1');
    update_option('aled08e_offre_v2', '1', false);
}, 6);
/* Annonce des extras à la demande (une seule fois), pour les clients déjà inscrits */
add_action('init', function () {
    if (get_option('aled08e_annonce_v2') === '1' || !post_type_exists(ALED08E_CPT_ANNONCE)) return;
    $t = [];
    foreach (['article', 'point', 'urgent'] as $id) { $x = aled08e_a_la_demande($id); if ($x) $t[] = mb_strtolower(mb_substr($x['name'], 0, 1)) . mb_substr($x['name'], 1) . ' (' . aled08e_euro_txt($x['prix']) . ')'; }
    if ($t) wp_insert_post([
        'post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private',
        'post_title' => 'Nouveau : des extras à la demande, payés une fois',
        'post_content' => "Vous gardez votre intervention de l’équipe chaque mois, rien ne change pour vous.\n"
            . 'Nouveau, dans « Mes modifications » : ' . implode(', ', $t) . ". Ils s’ajoutent à votre prochaine facture, seulement si vous les commandez.",
    ]);
    update_option('aled08e_annonce_v2', '1', false);
}, 21);

/* Annonces de novembre 2026 (une seule fois) : les anciennes annonces sont retirées de l'espace des clients (passées en
 * brouillon, pas supprimées) et trois annonces à jour les remplacent : l'énergie du mois, le prix des outils, la page en plus. */
add_action('init', function () {
    if (get_option('aled08e_annonce_energie') === '1' || !post_type_exists(ALED08E_CPT_ANNONCE)) return;
    update_option('aled08e_annonce_energie', '1', false); // posé d'abord : deux visites en même temps ne publient pas deux fois
    foreach (get_posts(['post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private', 'numberposts' => 100, 'suppress_filters' => true]) as $p) wp_update_post(['ID' => $p->ID, 'post_status' => 'draft']);
    $energie = (int) aled08e_jetons(aled08e_forfait('base'));
    $corriger = function_exists('aled08e_jl_outil') ? (int) ((aled08e_jl_outil('corriger') ?: [])['jetons'] ?? 12) : 12;
    $page = aled08e_a_la_demande('page');
    $annonces = []; // de la plus ancienne à la plus récente : la plus récente s'affiche en premier
    if ($page) $annonces[] = ['Nouveau : une page en plus pour ' . aled08e_euro_txt($page['prix']), "Besoin d’une nouvelle page sur votre site ? Commandez-la dans « Mes modifications ». Je la prépare avec vos textes et vos photos, puis je la publie. Les " . aled08e_euro_txt($page['prix']) . " s’ajoutent à votre prochaine facture."];
    $annonces[] = ['Le prix de chaque outil, sur sa carte', "Dans l’onglet Outils, chaque carte montre l’énergie que l’outil utilise, par exemple " . $corriger . " pour corriger un texte. Tous les outils en utilisent un peu, même le QR code ou le recadrage d’une photo. Une même action ne compte qu’une fois par jour : retélécharger ne coûte rien de plus."];
    $annonces[] = ['Plus d’énergie : ' . $energie . ' chaque mois', "Votre abonnement donne maintenant " . $energie . " d’énergie par mois à vos petits monstres, au lieu de 100. Vous avez plus de place pour les outils et les petites retouches de votre site, au même prix."];
    $admins = get_users(['role' => 'administrator', 'number' => 1, 'orderby' => 'ID', 'fields' => 'ids']);
    $t = time(); // wp_date() passe l'heure dans le fuseau du site
    foreach ($annonces as $i => $a) {
        wp_insert_post([
            'post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private', 'post_title' => $a[0], 'post_content' => $a[1],
            'post_author' => $admins ? (int) $admins[0] : 0, 'post_date' => wp_date('Y-m-d H:i:s', $t - (count($annonces) - $i) * 60),
        ]);
    }
    update_option('aled08_annonce_derniere', ['titre' => end($annonces)[0], 'le' => current_time('mysql'), 'total' => count(aled08e_annonces(100))], false);
}, 22);

/* Offre du 17 novembre 2026 (une seule fois) : les annonces qui parlent d'énergie, d'outils, de retouches comptées ou
 * d'interventions sont retirées de l'espace des clients (passées en brouillon, pas supprimées), et une annonce explique. */
add_action('init', function () {
    if (get_option('aled08e_annonce_offre2') === '1' || !post_type_exists(ALED08E_CPT_ANNONCE)) return;
    update_option('aled08e_annonce_offre2', '1', false); // posé d'abord : deux visites en même temps ne publient pas deux fois
    foreach (get_posts(['post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private', 'numberposts' => 100, 'suppress_filters' => true]) as $p) {
        if (preg_match('/énergie|outil|retouche|intervention|extra|Plus rien à compter/iu', $p->post_title . ' ' . $p->post_content)) wp_update_post(['ID' => $p->ID, 'post_status' => 'draft']);
    }
    $admins = get_users(['role' => 'administrator', 'number' => 1, 'orderby' => 'ID', 'fields' => 'ids']);
    $evo = aled08e_forfait('evolution');
    $titre = 'Vos modifications sont incluses';
    wp_insert_post([
        'post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private', 'post_title' => $titre,
        'post_content' => 'Plus rien à compter : vos modifications sont comprises dans votre formule. Écrivez votre demande, Cerise vous aide à la formuler, puis je fais la modification.'
            . (($evo['id'] ?? '') === 'evolution' ? ' Besoin d’aller plus vite ? La formule ' . $evo['name'] . ', à ' . aled08e_euro_txt($evo['month']) . ' par mois, traite vos demandes en priorité et ajoute une page pour Google chaque semaine. Elle se choisit dans Mon compte.' : ''),
        'post_author' => $admins ? (int) $admins[0] : 0, 'post_date' => wp_date('Y-m-d H:i:s'),
    ]);
    update_option('aled08_annonce_derniere', ['titre' => $titre, 'le' => current_time('mysql'), 'total' => count(aled08e_annonces(100))], false);
}, 23);

/* Annonce de l'offre unique (une seule fois) : les anciennes annonces qui parlent des forfaits Chico, Power et Titan
 * sont retirées de l'espace des clients (passées en brouillon, pas supprimées), et une annonce à jour les remplace. */
add_action('init', function () {
    if (get_option('aled08e_annonce_offre') === '1' || !post_type_exists(ALED08E_CPT_ANNONCE)) return;
    foreach (get_posts(['post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private', 'numberposts' => 50, 'suppress_filters' => true]) as $p) {
        if (preg_match('/\b(Chico|Power|Titan)\b/u', $p->post_title . ' ' . $p->post_content)) wp_update_post(['ID' => $p->ID, 'post_status' => 'draft']);
    }
    wp_insert_post([
        'post_type' => ALED08E_CPT_ANNONCE, 'post_status' => 'private',
        'post_title' => 'Nouveau : un seul abonnement, et des extras à la carte',
        'post_content' => "Votre forfait devient l’abonnement des Minis Monstres : vous gardez tout ce que vous aviez, au même prix.\n"
            . "Les extras (SEO suivi, chiffres détaillés, e-mail pro…) s’ajoutent ou se retirent quand vous voulez, dans Mon compte. Le petit « i » montre ce que chacun ajoute.\n"
            . "Et Cerise s’installe dans la bulle en bas de votre espace : bientôt, vous pourrez lui écrire directement.",
    ]);
    update_option('aled08e_annonce_offre', '1', false);
}, 20);
