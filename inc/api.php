<?php
defined('ABSPATH') || exit;

/* Deux portes.
 * POST /travaux/api : l'appli, avec son cookie, ou un code de partage en lecture seule. Corps { op, ... }.
 * /wp-json/travaux/v1/... : réservé aux administrateurs du site, pour donner les premiers liens et dépanner. */
function travaux_porte(): never {
    try {
        // Contre les demandes lancées depuis un autre site, en plus du cookie SameSite.
        $origine = $_SERVER['HTTP_ORIGIN'] ?? '';
        if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || ($_SERVER['HTTP_X_TRAVAUX'] ?? '') !== '1' || ($origine && wp_parse_url($origine, PHP_URL_HOST) !== wp_parse_url(home_url(), PHP_URL_HOST))) throw new Travaux_Refus('Demande refusée.', 403);
        $corps = (string) file_get_contents('php://input', false, null, 0, 300001);
        $d = strlen($corps) <= 300000 ? json_decode($corps, true) : null;
        if (!is_array($d)) throw new Travaux_Refus('Demande illisible.');
        $code = 200;
        $rep = ['ok' => true] + travaux_traiter($d);
    } catch (Travaux_Refus $e) {
        $code = $e->getCode();
        $rep = ['ok' => false, 'refus' => $e->getMessage()] + $e->plus;
    } catch (Throwable $e) {
        error_log('Nos travaux : ' . $e->getMessage() . ' (' . basename($e->getFile()) . ':' . $e->getLine() . ')');
        $code = 500;
        $rep = ['ok' => false, 'refus' => 'Quelque chose a coincé sur le site. Réessaie.'];
    }
    status_header($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo wp_json_encode($rep, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function travaux_traiter(array $d): array {
    $op = is_string($d['op'] ?? null) ? $d['op'] : '';
    $t = fn(string $k, int $max = 40) => travaux_texte($d[$k] ?? '', $max);
    $connu = is_int($d['v'] ?? null) ? $d['v'] : null; // la version que le téléphone a déjà

    if ($op === 'voir') return travaux_vue_partage($t('code'), $connu);
    if ($op === 'invitation') {
        $i = travaux_invitation(travaux_lire('acces'), $t('code')) ?? throw new Travaux_Refus('Ce lien ne marche plus. Demandes-en un nouveau.', 403);
        return ['nom' => $i['nom'], 'deja' => (bool) $i['membre']];
    }
    if ($op === 'entrer') { travaux_entrer($t('code'), $d['mdp'] ?? null); $op = 'etat'; }
    if ($op === 'connexion') { travaux_connexion($d['nom'] ?? '', $d['mdp'] ?? ''); $op = 'etat'; }

    $qui = travaux_qui(travaux_lire('acces'));
    $plus = [];
    switch ($op) {
        case 'etat': break;
        case 'deconnexion': travaux_deconnexion(); return [];
        case 'vu':
            travaux_changer('acces', function (&$a) use ($qui, $connu) { foreach ($a['membres'] as $k => $m) if ($m['id'] === $qui['id']) $a['membres'][$k]['vu'] = max($m['vu'] ?? 0, $connu ?? 0); });
            $connu = null;
            break;
        case 'inviter': return ['invitation' => travaux_inviter($t('nom'))];
        case 'membre_retirer':
            if ($t('id') === $qui['id']) throw new Travaux_Refus('Tu ne peux pas te retirer toi-même.');
            travaux_retirer(fn($m) => $m['id'] === $t('id'));
            $connu = null;
            break;
        default: $plus = travaux_changement($op, $d, $qui); $connu = null;
    }
    $m = travaux_maison();
    if ($connu === $m['v']) return ['v' => $connu, 'pareil' => true];
    return $plus + travaux_etat($m, travaux_lire('acces'), $qui);
}

function travaux_etat(array $m, array $a, array $qui): array {
    $moi = ['vu' => 0];
    $membres = [];
    foreach ($a['membres'] ?? [] as $x) {
        $membres[] = ['id' => $x['id'], 'nom' => $x['nom'], 'c' => $x['c'] ?? 0];
        if ($x['id'] === $qui['id']) $moi = $x;
    }
    $corbeille = array_column($m['corbeille'], 'k');
    $journal = array_map(function ($e) use ($corbeille) {
        if (isset($e['k']) && !in_array($e['k'], $corbeille, true)) unset($e['k']);
        return $e;
    }, array_slice($m['journal'], 0, 80));
    return [
        'v' => $m['v'], 'heure' => time(), 'version' => TRAVAUX_VERSION, 'signal' => travaux_signal_url($m), 'moi' => $qui['id'], 'vu' => $moi['vu'] ?? 0, 'membres' => $membres,
        'maison' => $m['nom'], 'pieces' => $m['pieces'], 'journal' => $journal,
        'partages' => array_map(fn($x) => ['id' => $x['id'], 'nom' => $x['nom'], 'prix' => $x['prix'], 'lien' => travaux_url('#voir=' . $x['code'])], $m['partages']),
    ];
}

/** Ce que voit une personne qui a reçu un lien : jamais qui a fait quoi, et les prix seulement si on l'a voulu. */
function travaux_vue_partage(string $code, ?int $connu): array {
    $m = travaux_maison();
    $lien = null;
    foreach ($m['partages'] as $x) if ($code !== '' && hash_equals($x['code'], $code)) $lien = $x;
    if (!$lien) throw new Travaux_Refus('Ce lien a été coupé. Demande-en un nouveau.', 403);
    if ($connu === $m['v']) return ['v' => $connu, 'pareil' => true];
    $pieces = array_map(fn($p) => ['taches' => array_map(fn($t) => [
        'id' => $t['id'], 'nom' => $t['nom'], 'desc' => $t['desc'], 'statut' => $t['statut'],
        'articles' => array_map(function ($a) use ($lien) { if (!$lien['prix']) unset($a['prix'], $a['achete']); return $a; }, $t['articles']),
    ], $p['taches'])] + $p, $m['pieces']);
    return ['v' => $m['v'], 'heure' => time(), 'signal' => travaux_signal_url($m), 'partage' => ['nom' => $lien['nom'], 'prix' => $lien['prix']], 'maison' => $m['nom'], 'pieces' => $pieces];
}

add_action('rest_api_init', function () {
    foreach (['etat' => 'GET', 'invitation' => 'POST', 'retirer' => 'POST'] as $r => $methode)
        register_rest_route('travaux/v1', "/$r", ['methods' => $methode, 'permission_callback' => fn() => current_user_can('manage_options'), 'callback' => function (WP_REST_Request $q) use ($r) {
            try {
                $nom = travaux_texte($q->get_param('nom') ?? '', 40);
                $rep = new WP_REST_Response(match ($r) {
                    'etat' => array_diff_key(travaux_etat(travaux_maison(), travaux_lire('acces'), ['id' => '']), ['moi' => 1, 'vu' => 1, 'partages' => 1]),
                    'invitation' => travaux_inviter($nom),
                    'retirer' => ['retires' => travaux_retirer(fn($m) => mb_strtolower($m['nom']) === mb_strtolower($nom))],
                });
            } catch (Travaux_Refus $e) { $rep = new WP_REST_Response(['refus' => $e->getMessage()], $e->getCode()); }
            $rep->header('Cache-Control', 'no-store');
            return $rep;
        }]);
});
