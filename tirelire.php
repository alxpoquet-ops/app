<?php
/**
 * Plugin Name: Tirelire
 * Description: L'appli privée des abonnements de la maison, sur /tirelire/. N'ajoute rien aux pages du site.
 * Version: 1.1.4
 * Requires PHP: 8.1
 * Requires at least: 6.2
 */
defined('ABSPATH') || exit;

const TIRELIRE_VERSION = '1.1.4';
const TIRELIRE_CHEMIN = 'tirelire';

foreach (['coffre', 'acces', 'contrats', 'banque', 'linky', 'alertes', 'api', 'page'] as $f) require_once __DIR__ . "/inc/$f.php";

/* Une fois par jour, tôt le matin : la banque, puis le compteur. Une panne de l'un n'empêche pas l'autre. */
add_action('tirelire_quotidien', function () {
    foreach (['tirelire_banque_relever', 'tirelire_linky_relever'] as $f) {
        try { $f(); } catch (Throwable $e) { /* l'erreur utile est déjà rangée dans l'état du service */ }
    }
});
add_action('init', function () {
    if (wp_next_scheduled('tirelire_quotidien')) return;
    $demain = new DateTimeImmutable('tomorrow 07:' . random_int(11, 53), new DateTimeZone('Europe/Paris'));
    wp_schedule_event($demain->getTimestamp(), 'daily', 'tirelire_quotidien');
});
register_deactivation_hook(__FILE__, fn() => wp_clear_scheduled_hook('tirelire_quotidien'));
register_uninstall_hook(__FILE__, 'tirelire_tout_effacer');
