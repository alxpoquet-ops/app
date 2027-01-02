<?php
/**
 * Plugin Name: Applis
 * Description: L'accueil des applis et les écrans du ménage. Tout est dans appli/ et menage/, servis tels quels.
 * Version: 1.0.0
 * Requires PHP: 7.4
 */
defined( 'ABSPATH' ) || exit;

/** /applis/ mène à l'accueil. Le reste du site n'est pas touché. */
add_action( 'init', function () {
	$chemin = rtrim( (string) wp_parse_url( $_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH ), '/' );
	if ( $chemin !== rtrim( (string) wp_parse_url( home_url( '/applis' ), PHP_URL_PATH ), '/' ) ) {
		return;
	}
	nocache_headers();
	wp_safe_redirect( plugins_url( 'appli/index.html', __FILE__ ), 302 );
	exit;
}, 1 );
