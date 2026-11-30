<?php
/**
 * Les Minis Monstres : restauration d'une copie WordPress, pour le transfert d'un site (includes/transfert.php).
 * Ce fichier est déposé dans le dossier du site par les-minis-monstres.fr (cPanel), appelé plusieurs fois de suite (une étape
 * par appel, 40 secondes de travail au plus), puis il s'efface avec tout ce qu'il a téléchargé. Sans le bon jeton, il ne fait rien.
 * Les secrets (mot de passe de la nouvelle base, lien de la copie, clé du connecteur) arrivent à chaque appel par POST : ils ne
 * sont jamais écrits dans ce fichier, ni renvoyés dans une réponse.
 * Étapes : télécharger le zip (par morceaux), le déplier, importer la base, écrire un wp-config.php neuf (même préfixe de tables,
 * nouvelles clés), reposer la clé du connecteur, assainir les réglages PHP de l'ancien hébergeur, vérifier, ménage.
 * Rien n'est jamais envoyé ni effacé sur le site d'origine : on ne fait qu'y télécharger la copie.
 */
error_reporting(0);
@set_time_limit(300);
@ignore_user_abort(true);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$C = json_decode(base64_decode('/*CONFIG*/'), true);
$dire = function ($a) { echo json_encode($a, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; };
if (!is_array($C) || empty($C['jeton']) || !hash_equals((string) $C['jeton'], hash('sha256', (string) ($_POST['t'] ?? '')))) { http_response_code(403); $dire(['ok' => false, 'message' => 'refusé']); }
$S = json_decode((string) ($_POST['s'] ?? ''), true);
if (!is_array($S)) $S = [];

$ici = __DIR__;
$prive = $ici . '/' . preg_replace('/[^a-z0-9-]/', '', (string) ($C['prive'] ?? 'minis-restaure-prive'));
$fin = time() + max(10, (int) ($C['budget'] ?? 40));
$Mo = function ($o) { return number_format($o / 1048576, 1, ',', ' '); };
/* aucun secret dans une réponse */
$propre = function ($m) use ($S) {
    $m = (string) $m;
    foreach (['zip', 'db', 'cle'] as $k) {
        $v = (string) ($S[$k] ?? '');
        if (strlen($v) < 6) continue;
        $m = str_replace($v, '…', $m);
        if ($k === 'zip') { $b = basename((string) parse_url($v, PHP_URL_PATH)); if (strlen($b) > 12) $m = str_replace($b, '…', $m); }
    }
    return substr($m, 0, 300);
};
$vider = function ($d, $garder = []) use (&$vider) {
    if (!is_dir($d) || is_link($d)) return;
    foreach (scandir($d) as $x) {
        if ($x === '.' || $x === '..' || in_array($x, $garder, true)) continue;
        $p = $d . '/' . $x;
        is_dir($p) && !is_link($p) ? $vider($p) : @unlink($p);
    }
    if (!$garder) @rmdir($d);
};
$rate = function ($etape, $m) use ($dire, $propre) { $dire(['ok' => false, 'etape' => $etape, 'message' => $propre($m)]); };

/* effacer tout, sans rien faire d'autre (abandon) */
if (($_POST['faire'] ?? '') === 'effacer') { $vider($prive); @unlink(__FILE__); $dire(['ok' => true, 'etape' => 'effacer', 'message' => 'Fichier de restauration effacé.']); }

/* le dossier privé : la copie et la base, jamais lisibles depuis le web */
if (!is_dir($prive) && !@mkdir($prive, 0700, true)) $rate('preparer', 'dossier de travail impossible à créer');
if (!is_file($prive . '/.htaccess')) @file_put_contents($prive . '/.htaccess', "Require all denied\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\nOptions -Indexes\n");
if (!is_file($prive . '/index.php')) @file_put_contents($prive . '/index.php', "<?php // rien à voir ici\n");
$etatF = $prive . '/etat.json';
$E = is_file($etatF) ? (array) json_decode((string) file_get_contents($etatF), true) : [];
if (($E['session'] ?? '') !== (string) $C['session']) { $vider($prive, ['.htaccess', 'index.php']); $E = ['session' => (string) $C['session']]; }
$noter = function () use (&$E, $etatF) { file_put_contents($etatF, json_encode($E)); };
$connecter = function () use ($C, $S, $rate) {
    if (!class_exists('mysqli')) $rate('base', 'l’extension PHP mysqli manque');
    mysqli_report(MYSQLI_REPORT_OFF);
    $db = @new mysqli((string) ($C['db']['hote'] ?: 'localhost'), (string) $C['db']['user'], (string) ($S['db'] ?? ''), (string) $C['db']['nom']);
    if ($db->connect_errno) $rate('base', 'connexion à la nouvelle base impossible (erreur ' . $db->connect_errno . ')');
    $db->set_charset('utf8mb4');
    $db->query("SET SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO'");
    $db->query('SET FOREIGN_KEY_CHECKS = 0');
    return $db;
};

try {
    /* 1. télécharger la copie, par morceaux (reprise là où on s'était arrêté) */
    $zip = $prive . '/copie.zip';
    $taille = (int) ($C['taille'] ?? 0);
    if (empty($E['zip_ok'])) {
        $url = (string) ($S['zip'] ?? '');
        $nu = function ($x) { return preg_replace('/^www\./', '', strtolower((string) $x)); };
        if (parse_url($url, PHP_URL_SCHEME) !== 'https' || $nu(parse_url($url, PHP_URL_HOST)) === '' || $nu(parse_url($url, PHP_URL_HOST)) !== $nu($C['source_hote'] ?? '')) $rate('telecharger', 'lien de la copie refusé (il doit mener au site d’origine, en https)');
        if (!function_exists('curl_init')) $rate('telecharger', 'curl manque sur l’hébergement');
        if ($taille <= 0) $rate('telecharger', 'taille de la copie inconnue');
        clearstatcache();
        $deb = is_file($zip) ? (int) filesize($zip) : 0;
        if ($deb > $taille) { @unlink($zip); $deb = 0; }
        $tirer = function ($depuis, $duree) use ($url, $zip) {
            $f = fopen($zip, $depuis > 0 ? 'ab' : 'wb');
            if (!$f) return ['err' => 'écriture impossible dans le dossier', 'code' => 0, 'ignore' => false];
            $ignore = false;
            $c = curl_init($url);
            $o = [CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3, CURLOPT_CONNECTTIMEOUT => 15, CURLOPT_TIMEOUT => max(10, $duree), CURLOPT_USERAGENT => 'minis-restaure',
                CURLOPT_WRITEFUNCTION => function ($ch, $data) use ($f, $depuis, &$ignore) {
                    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
                    if ($code !== 200 && $code !== 206) return 0; // jamais une page d'erreur dans le zip
                    if ($depuis > 0 && $code === 200) { $ignore = true; return 0; } // le serveur ne sait pas reprendre
                    return (int) fwrite($f, $data);
                }];
            if ($depuis > 0) $o[CURLOPT_RANGE] = $depuis . '-';
            curl_setopt_array($c, $o);
            curl_exec($c);
            $r = ['code' => (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'errno' => curl_errno($c), 'err' => curl_error($c), 'ignore' => $ignore];
            curl_close($c); fclose($f);
            return $r;
        };
        if ($deb < $taille) {
            $r = $tirer($deb, $fin - time());
            if ($r['ignore']) { @unlink($zip); $deb = 0; $r = $tirer(0, 250); } // pas de reprise possible : tout d'un coup
            clearstatcache();
            $now = is_file($zip) ? (int) filesize($zip) : 0;
            if ($r['code'] === 404 || $r['code'] === 410) $rate('telecharger', 'la copie n’existe plus sur le site d’origine (réponse ' . $r['code'] . ')');
            if ($r['code'] !== 200 && $r['code'] !== 206) $rate('telecharger', 'téléchargement refusé (réponse ' . $r['code'] . ($r['errno'] ? ', ' . $r['err'] : '') . ')');
            if ($now <= $deb && $r['errno']) $rate('telecharger', 'téléchargement raté (' . $r['err'] . ')');
            $deb = $now;
        }
        if ($deb < $taille) $dire(['ok' => true, 'etape' => 'telecharger', 'suite' => true, 'message' => 'Téléchargement de la copie : ' . (int) floor(100 * $deb / $taille) . ' %.']);
        if ($deb !== $taille) { @unlink($zip); $rate('telecharger', 'taille inattendue (' . $deb . ' octets au lieu de ' . $taille . ')'); }
        $E['zip_ok'] = 1; $noter();
        $dire(['ok' => true, 'etape' => 'telecharger', 'suite' => true, 'zip_ok' => true, 'message' => 'Copie téléchargée (' . $Mo($taille) . ' Mo).']);
    }

    /* 2. la déplier dans le dossier du site (sans jamais toucher à ce fichier ni au dossier privé) */
    if (empty($E['deplie'])) {
        if (!class_exists('ZipArchive')) $rate('deplier', 'ZipArchive manque sur l’hébergement');
        $z = new ZipArchive();
        if ($z->open($zip) !== true) { unset($E['zip_ok']); @unlink($zip); $noter(); $rate('deplier', 'archive illisible : elle sera téléchargée de nouveau'); }
        if (!isset($E['racine'])) {
            $racine = null;
            for ($i = 0; $i < $z->numFiles; $i++) {
                $n = (string) $z->getNameIndex($i);
                $fin_sql = '/base-de-donnees.sql';
                if (substr_count($n, '/') === 1 && substr($n, -strlen($fin_sql)) === $fin_sql) { $racine = substr($n, 0, -strlen($fin_sql) + 1); break; }
            }
            if ($racine === null || $z->locateName($racine . 'site/wp-load.php') === false || $z->locateName($racine . 'site/wp-includes/version.php') === false) $rate('deplier', 'cette copie n’est pas un WordPress complet (wp-load.php, wp-includes ou la base manquent)');
            $E['racine'] = $racine; $E['i'] = 0; $E['n'] = 0; $noter();
        }
        $racine = (string) $E['racine'];
        $base = $racine . 'site/';
        $speciaux = ['.htaccess' => 'source.htaccess', '.user.ini' => 'source.user.ini', 'php.ini' => 'source.php.ini']; // réglés à la fin
        $moi = basename(__FILE__);
        $i = (int) $E['i'];
        $total = $z->numFiles;
        while ($i < $total && time() < $fin) {
            $nom = $z->getNameIndex($i);
            $i++;
            if ($nom === false) continue;
            if ($nom === $racine . 'base-de-donnees.sql') $cible = $prive . '/base.sql';
            elseif (strpos($nom, $base) === 0) {
                $rel = substr($nom, strlen($base));
                if ($rel === '' || preg_match('#(^|/)\.\.(/|$)#', $rel) || $rel[0] === '/' || strpos($rel, "\0") !== false || strpos($rel, '\\') !== false) continue;
                if (substr($rel, -1) === '/') { if (!is_dir($ici . '/' . $rel)) @mkdir($ici . '/' . rtrim($rel, '/'), 0755, true); continue; }
                if (in_array($rel, ['wp-config.php', 'wp-config-a-completer.php', $moi], true) || strpos($rel, basename($prive) . '/') === 0 || strpos($rel, 'minis-restaure') === 0) continue;
                $cible = isset($speciaux[$rel]) ? $prive . '/' . $speciaux[$rel] : $ici . '/' . $rel;
            } else continue;
            $d = dirname($cible);
            if (!is_dir($d) && !@mkdir($d, 0755, true)) { $E['i'] = $i - 1; $noter(); $rate('deplier', 'dossier impossible à créer : ' . substr($nom, strlen($base))); }
            $in = $z->getStream($nom);
            $out = @fopen($cible, 'wb');
            if (!$in || !$out) { $E['i'] = $i - 1; $noter(); $rate('deplier', 'fichier impossible à écrire : ' . substr($nom, strlen($base))); }
            stream_copy_to_stream($in, $out);
            fclose($in); fclose($out);
            $E['n'] = (int) $E['n'] + 1;
        }
        $E['i'] = $i;
        if ($i >= $total) {
            $E['deplie'] = 1;
            // la page par défaut de l'hébergement, si le site n'en a pas
            foreach (['index.html', 'default.html', 'index.htm'] as $x) if ($z->locateName($base . $x) === false && is_file($ici . '/' . $x)) @unlink($ici . '/' . $x);
            @unlink($zip); // le zip n'est plus utile : de la place pour la suite
        }
        $z->close();
        $noter();
        $dire(['ok' => true, 'etape' => 'deplier', 'suite' => true, 'zip_ok' => true, 'message' => !empty($E['deplie']) ? 'Fichiers du site dépliés (' . (int) $E['n'] . ').' : 'Fichiers dépliés : ' . (int) floor(100 * $i / max(1, $total)) . ' %.']);
    }

    /* 3. importer la base, requête par requête, en reprenant là où on s'était arrêté */
    if (empty($E['base_ok'])) {
        $sql = $prive . '/base.sql';
        if (!is_file($sql)) $rate('base', 'le fichier de la base manque dans la copie');
        $db = $connecter();
        $off = (int) ($E['off'] ?? 0);
        $tables = (array) ($E['tables'] ?? []);
        $err = (int) ($E['err'] ?? 0);
        $errs = (array) ($E['errs'] ?? []);
        $nb = (int) ($E['req'] ?? 0);
        $h = fopen($sql, 'rb');
        if (!$h) $rate('base', 'fichier de la base illisible');
        fseek($h, $off);
        $req = ''; $eof = false;
        while (true) {
            if ($req === '' && time() >= $fin) break;
            $l = fgets($h);
            if ($l === false) { $eof = true; break; }
            if ($req === '' && (trim($l) === '' || strpos(ltrim($l), '--') === 0)) { $off = ftell($h); continue; }
            $req .= $l;
            if (substr(rtrim($l), -1) !== ';') continue; // une requête se termine par « ; » en fin de ligne (les valeurs n'ont pas de retour à la ligne)
            $q = rtrim(rtrim($req), ';');
            $req = '';
            if (preg_match('/^\s*CREATE TABLE\s+`([^`]+)`/i', $q, $m)) {
                $tables[] = $m[1];
                $q = preg_replace('/\butf8mb4_0900_[a-z_]+/i', 'utf8mb4_unicode_ci', $q); // MySQL 8 vers MariaDB
            }
            if (!$db->query($q)) { $err++; if (count($errs) < 3) $errs[] = $propre(substr($db->error, 0, 160)); }
            $nb++;
            $off = ftell($h);
        }
        $taille_sql = (int) filesize($sql);
        fclose($h);
        $db->close();
        if ($eof && trim($req) !== '') { $err++; $errs[] = 'dernière requête incomplète'; }
        if (!$eof) {
            $E['off'] = $off; $E['tables'] = $tables; $E['err'] = $err; $E['errs'] = $errs; $E['req'] = $nb; $noter();
            $dire(['ok' => true, 'etape' => 'base', 'suite' => true, 'zip_ok' => true, 'message' => 'Base de données : ' . (int) floor(100 * $off / max(1, $taille_sql)) . ' % importés (' . count(array_unique($tables)) . ' tables).']);
        }
        if ($err > 0) {
            // tout sera refait au prochain appel (chaque table est recréée)
            $E['off'] = 0; $E['tables'] = []; $E['err'] = 0; $E['errs'] = []; $E['req'] = 0; $noter();
            $rate('base', $err . ' requête(s) refusée(s) par la base, par exemple : ' . implode(' | ', $errs));
        }
        $E['tables'] = array_values(array_unique($tables)); $E['req'] = $nb; $E['base_ok'] = 1; $noter();
        @unlink($sql);
        $dire(['ok' => true, 'etape' => 'base', 'suite' => true, 'zip_ok' => true, 'message' => 'Base de données importée : ' . count($E['tables']) . ' tables, ' . $nb . ' requêtes.']);
    }

    /* 4. wp-config.php neuf : la nouvelle base, de nouvelles clés, le même préfixe de tables (lu dans le SQL) */
    if (empty($E['regle'])) {
        $tables = (array) $E['tables'];
        $cands = [];
        foreach ($tables as $t) {
            if (substr($t, -7) !== 'options') continue;
            $p = substr($t, 0, -7);
            if (in_array($p . 'posts', $tables, true) && in_array($p . 'users', $tables, true) && in_array($p . 'usermeta', $tables, true)) $cands[] = $p;
        }
        if (count($cands) !== 1) $rate('regler', 'préfixe des tables introuvable dans la base (' . (count($cands) ? 'plusieurs possibles : ' . implode(', ', $cands) : 'aucune table options, posts, users') . ')');
        $prefixe = $cands[0];
        if (!preg_match('/^[A-Za-z0-9_]+$/', $prefixe)) $rate('regler', 'préfixe des tables inattendu');
        if ((string) ($C['prefixe'] ?? '') !== '' && $C['prefixe'] !== $prefixe) $rate('regler', 'le préfixe lu dans la base (' . $prefixe . ') n’est pas celui annoncé par le site d’origine (' . $C['prefixe'] . ')');
        $q = function ($v) { return var_export((string) $v, true); };
        $essai = !empty($C['essai']);
        $cles = '';
        foreach (['AUTH_KEY', 'SECURE_AUTH_KEY', 'LOGGED_IN_KEY', 'NONCE_KEY', 'AUTH_SALT', 'SECURE_AUTH_SALT', 'LOGGED_IN_SALT', 'NONCE_SALT'] as $k) $cles .= "define('" . $k . "', '" . bin2hex(random_bytes(32)) . "');\n";
        $cfg = "<?php\n/**\n * Réglages de WordPress, écrits par Les Minis Monstres au transfert du site (" . gmdate('Y-m-d H:i') . " UTC).\n * Nouvelle base de données, nouvelles clés de sécurité, même préfixe de tables qu’avant.\n */\n"
            . "define('DB_NAME', " . $q($C['db']['nom']) . ");\ndefine('DB_USER', " . $q($C['db']['user']) . ");\ndefine('DB_PASSWORD', " . $q($S['db'] ?? '') . ");\ndefine('DB_HOST', " . $q($C['db']['hote'] ?: 'localhost') . ");\n"
            . "define('DB_CHARSET', 'utf8mb4');\ndefine('DB_COLLATE', '');\n\n" . $cles . "\n\$table_prefix = " . $q($prefixe) . ";\n\ndefine('WP_DEBUG', false);\n"
            . ($essai ? "// Copie d'essai : son adresse de test, aucune tâche planifiée (donc aucun e-mail aux clients du site).\ndefine('WP_HOME', " . $q($C['url_finale']) . ");\ndefine('WP_SITEURL', " . $q($C['url_finale']) . ");\ndefine('DISABLE_WP_CRON', true);\n" : '')
            . "\nif (!defined('ABSPATH')) define('ABSPATH', __DIR__ . '/');\nrequire_once ABSPATH . 'wp-settings.php';\n";
        if (!@file_put_contents($ici . '/wp-config.php', $cfg)) $rate('regler', 'wp-config.php non écrit');
        @chmod($ici . '/wp-config.php', 0600);
        $db = $connecter();
        $o = '`' . $prefixe . 'options`';
        // la clé du connecteur (jamais dans la copie) : le site reste relié à l'espace client
        $E['cle'] = 0;
        $cle = preg_replace('/[^A-Za-z0-9]/', '', (string) ($S['cle'] ?? ''));
        if (strlen($cle) >= 32) {
            $db->query("DELETE FROM $o WHERE option_name = 'alexlia_secret'");
            $st = $db->prepare("INSERT INTO $o (option_name, option_value, autoload) VALUES ('alexlia_secret', ?, 'no')");
            if ($st) { $st->bind_param('s', $cle); $E['cle'] = $st->execute() ? 1 : 0; $st->close(); }
            if (!$E['cle']) $rate('regler', 'la clé du connecteur n’a pas pu être reposée dans la base');
        }
        if ($essai) {
            $u = $db->real_escape_string((string) $C['url_finale']);
            $db->query("UPDATE $o SET option_value = '$u' WHERE option_name IN ('siteurl', 'home')");
            $db->query("UPDATE $o SET option_value = '0' WHERE option_name = 'blog_public'");
            if (!is_dir($ici . '/wp-content/mu-plugins')) @mkdir($ici . '/wp-content/mu-plugins', 0755, true);
            @file_put_contents($ici . '/wp-content/mu-plugins/minis-essai.php', "<?php\n/* Copie d'essai des Minis Monstres : aucun e-mail ne part d'ici, et les moteurs de recherche ne l'indexent pas. */\nadd_filter('pre_wp_mail', '__return_false', 1);\nadd_filter('pre_option_blog_public', function () { return '0'; });\n");
        }
        $db->close();
        $E['prefixe'] = $prefixe; $E['regle'] = 1; $noter();
        $dire(['ok' => true, 'etape' => 'regler', 'suite' => true, 'zip_ok' => true, 'message' => 'wp-config.php écrit : nouvelle base, nouvelles clés de sécurité, préfixe « ' . $prefixe . ' » gardé' . ($E['cle'] ? ', clé du connecteur reposée' : '') . ($essai ? ', copie d’essai fermée aux moteurs et sans e-mail' : '') . '.']);
    }

    /* 5. les réglages PHP de l'ancien hébergeur (une ligne inconnue ici casserait le site, ou servirait le PHP en texte) */
    $notes = [];
    $commenter = function ($texte, $motif, $marque) {
        $n = 0;
        $l = explode("\n", str_replace("\r", '', (string) $texte));
        foreach ($l as &$x) if (preg_match($motif, $x) && strpos(ltrim($x), $marque) !== 0) { $x = $marque . ' [Les Minis Monstres, transfert] ' . $x; $n++; }
        unset($x);
        return [implode("\n", $l), $n];
    };
    if (is_file($prive . '/source.htaccess')) {
        list($t, $n) = $commenter(file_get_contents($prive . '/source.htaccess'), '/^\s*(php_value|php_flag|php_admin_value|php_admin_flag|suPHP_ConfigPath)\b|^\s*(AddHandler|SetHandler|AddType|Action|SetEnv)\b.*php/i', '#');
        // le réglage PHP que cPanel a posé ici pour ce site est gardé, en tête
        $actuel = is_file($ici . '/.htaccess') ? (string) file_get_contents($ici . '/.htaccess') : '';
        $bloc = preg_match('/# php -- BEGIN cPanel-generated handler.*?# php -- END cPanel-generated handler[^\n]*\n?/s', $actuel, $m) ? rtrim($m[0]) . "\n\n" : '';
        if (@file_put_contents($ici . '/.htaccess', $bloc . $t) === false) $rate('assainir', '.htaccess non écrit');
        if ($n) $notes[] = $n . ' ligne(s) PHP de l’ancien hébergeur mises en commentaire dans .htaccess';
    }
    foreach (['.user.ini' => 'source.user.ini', 'php.ini' => 'source.php.ini'] as $nom => $src) {
        if (!is_file($prive . '/' . $src)) continue;
        list($t, $n) = $commenter(file_get_contents($prive . '/' . $src), '/^\s*(auto_prepend_file|auto_append_file|error_log|session\.save_path|upload_tmp_dir|open_basedir|include_path|extension|zend_extension)\s*=/i', ';');
        @file_put_contents($ici . '/' . $nom, $t);
        if ($n) $notes[] = $n . ' ligne(s) de ' . $nom . ' mises en commentaire (chemins de l’ancien hébergeur)';
    }
    if (is_file($ici . '/wp-content/object-cache.php')) { @rename($ici . '/wp-content/object-cache.php', $ici . '/wp-content/object-cache.php.minis-desactive'); $notes[] = 'cache d’objets de l’ancien hébergeur mis de côté (wp-content/object-cache.php)'; }

    /* 6. vérifier : les tables, l'adresse, le thème, les extensions, les fichiers de WordPress */
    $db = $connecter();
    $prefixe = (string) $E['prefixe'];
    $like = $db->real_escape_string(str_replace(['\\', '_', '%'], ['\\\\', '\\_', '\\%'], $prefixe)) . '%';
    $r = $db->query("SHOW TABLES LIKE '$like'");
    $nbTables = $r ? (int) $r->num_rows : 0;
    $opt = [];
    $r = $db->query("SELECT option_name, option_value FROM `" . $prefixe . "options` WHERE option_name IN ('siteurl', 'home', 'template', 'stylesheet', 'active_plugins')");
    if ($r) while ($x = $r->fetch_assoc()) $opt[$x['option_name']] = (string) $x['option_value'];
    $db->close();
    $themes = $ici . '/wp-content/themes/';
    $theme = (string) ($opt['stylesheet'] ?? '');
    $themeOk = $theme !== '' && is_dir($themes . $theme) && ($opt['template'] ?? '') !== '' && is_dir($themes . $opt['template']);
    $absentes = [];
    $actives = @unserialize((string) ($opt['active_plugins'] ?? ''), ['allowed_classes' => false]);
    foreach (is_array($actives) ? $actives : [] as $p) if (is_string($p) && !is_file($ici . '/wp-content/plugins/' . $p)) $absentes[] = $p;
    $version = preg_match("/\\\$wp_version\s*=\s*'([^']+)'/", (string) @file_get_contents($ici . '/wp-includes/version.php'), $m) ? $m[1] : '';
    $res = ['ok' => true, 'etape' => 'fin', 'suite' => false, 'fini' => true, 'zip_ok' => true,
        'tables' => $nbTables, 'prefixe' => $prefixe, 'siteurl' => (string) ($opt['siteurl'] ?? ''), 'home' => (string) ($opt['home'] ?? ''), 'wordpress' => $version,
        'wp_load' => is_file($ici . '/wp-load.php') && is_file($ici . '/wp-settings.php') && is_file($ici . '/wp-config.php'), 'theme' => $theme, 'theme_ok' => $themeOk,
        'extensions_absentes' => array_slice($absentes, 0, 20), 'notes' => $notes, 'cle' => !empty($E['cle']), 'fichiers' => (int) ($E['n'] ?? 0)];
    $res['message'] = 'Restauration terminée : ' . $nbTables . ' tables, ' . (int) $res['fichiers'] . ' fichiers, WordPress ' . $version . '.';

    /* 7. le ménage : la copie, la base, l'état et ce fichier s'effacent */
    $vider($prive);
    @unlink(__FILE__);
    $dire($res);
} catch (\Throwable $e) {
    $rate('erreur', $e->getMessage());
}
