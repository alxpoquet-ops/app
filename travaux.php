<?php
/**
 * Plugin Name: Nos travaux
 * Description: L'appli privée des travaux de la maison, sur /travaux/ : les pièces, ce qui reste à faire, le budget. N'ajoute rien aux pages du site.
 * Version: 1.0.1
 * Requires PHP: 8.1
 * Requires at least: 6.2
 */
defined('ABSPATH') || exit;

const TRAVAUX_VERSION = '1.0.1';
const TRAVAUX_CHEMIN = 'travaux';

foreach (['donnees', 'acces', 'chantier', 'api', 'page'] as $f) require_once __DIR__ . "/inc/$f.php";

register_uninstall_hook(__FILE__, 'travaux_tout_effacer');
