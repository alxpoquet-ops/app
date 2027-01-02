<?php
defined('ABSPATH') || exit;

/* La banque, en lecture seule, par Enable Banking (établissement agréé DSP2).
 * L'appli ne voit jamais l'identifiant ni le code de la banque : tout se passe chez la banque.
 * La clé privée est fabriquée ici, reste ici, chiffrée ; seul le certificat public sort. */
const TIRELIRE_EB = 'https://api.enablebanking.com';

function tirelire_banque_retour(): string { return tirelire_url('retour'); }

function tirelire_banque_preparer(): void {
    if (!empty(tirelire_lire('banque')['cle'])) return;
    // Certains hébergeurs n'ont pas de openssl.cnf lisible : on fournit le strict nécessaire.
    $cnf = tempnam(get_temp_dir(), 'tirelire');
    file_put_contents($cnf, "[req]\ndistinguished_name=dn\n[dn]\n");
    $o = ['config' => $cnf, 'private_key_bits' => 4096, 'private_key_type' => OPENSSL_KEYTYPE_RSA, 'digest_alg' => 'sha256'];
    $cle = openssl_pkey_new($o);
    $csr = $cle ? openssl_csr_new(['commonName' => 'Tirelire', 'countryName' => 'FR'], $cle, $o) : false;
    $x = $csr ? openssl_csr_sign($csr, null, $cle, 3650, $o, random_int(1, PHP_INT_MAX)) : false;
    $ok = $x && openssl_x509_export($x, $cert) && openssl_pkey_export($cle, $pem, null, $o);
    unlink($cnf);
    if (!$ok) throw new Tirelire_Refus('Impossible de fabriquer la clé sur ce serveur.', 500);
    tirelire_changer('banque', function (&$b) use ($pem, $cert) { if (empty($b['cle'])) $b = ['cle' => $pem, 'cert' => $cert] + $b; });
}

function tirelire_banque_jeton(array $b, ?string $app = null): string {
    $b64 = fn($s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
    $t = time();
    $corps = $b64(wp_json_encode(['typ' => 'JWT', 'alg' => 'RS256', 'kid' => $app ?? $b['app']])) . '.' .
        $b64(wp_json_encode(['iss' => 'enablebanking.com', 'aud' => 'api.enablebanking.com', 'iat' => $t, 'exp' => $t + 600], JSON_UNESCAPED_SLASHES));
    if (!openssl_sign($corps, $signature, $b['cle'], OPENSSL_ALGO_SHA256)) throw new Tirelire_Refus('La clé de liaison est illisible.', 500);
    return $corps . '.' . $b64($signature);
}

class Tirelire_Banque_Erreur extends Tirelire_Refus { public string $type = ''; }

function tirelire_banque_appel(array $b, string $methode, string $chemin, ?array $corps = null, array $entetes = [], ?string $app = null): array {
    if (empty($b['cle']) || (empty($b['app']) && !$app)) throw new Tirelire_Refus('La liaison n’est pas encore préparée.');
    $r = wp_remote_request(apply_filters('tirelire_eb', TIRELIRE_EB) . $chemin, [
        'method' => $methode, 'timeout' => 60, 'redirection' => 0, 'user-agent' => 'Tirelire/' . TIRELIRE_VERSION,
        'headers' => ['Authorization' => 'Bearer ' . tirelire_banque_jeton($b, $app), 'Accept' => 'application/json'] + ($corps ? ['Content-Type' => 'application/json'] : []) + $entetes,
        'body' => $corps ? tirelire_json($corps) : null,
    ]);
    if (is_wp_error($r)) throw new Tirelire_Refus('Enable Banking ne répond pas. Réessaie dans un moment.', 502);
    $code = (int) wp_remote_retrieve_response_code($r);
    $d = json_decode(wp_remote_retrieve_body($r), true);
    if ($code >= 200 && $code < 300 && is_array($d)) return $d;
    $type = tirelire_texte($d['error'] ?? '', 60);
    $e = new Tirelire_Banque_Erreur(match (true) {
        in_array($type, ['EXPIRED_SESSION', 'REVOKED_SESSION', 'CLOSED_SESSION', 'SESSION_DOES_NOT_EXIST'], true) => 'L’autorisation de la banque a expiré. Il faut la renouveler.',
        $code === 429 => 'La banque limite les lectures automatiques. Ce sera pour demain.',
        $code === 401 || $code === 403 => 'Enable Banking refuse l’accès. Vérifie l’identifiant de l’application, et qu’elle est bien activée.',
        default => 'La banque a répondu une erreur' . ($type ? " ($type)" : " ($code)") . '.',
    }, 502);
    $e->type = $type;
    throw $e;
}

/** Étape 2 : l'identifiant de l'application. On l'essaie avant de le garder. */
function tirelire_banque_application(string $app): void {
    $app = strtolower(trim($app));
    if (!preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $app)) throw new Tirelire_Refus('Cet identifiant n’a pas la bonne forme. Il ressemble à 1234abcd-12ab-34cd-56ef-1234567890ab.');
    $d = tirelire_banque_appel(tirelire_lire('banque'), 'GET', '/application', null, [], $app);
    if (isset($d['redirect_urls']) && !in_array(tirelire_banque_retour(), (array) $d['redirect_urls'], true)) throw new Tirelire_Refus('L’adresse de retour manque dans l’application Enable Banking. Ajoute : ' . tirelire_banque_retour());
    tirelire_changer('banque', function (&$b) use ($app, $d) { $b['app'] = $app; $b['active'] = !empty($d['active']); });
}
/** Étape 3 : l'application est-elle activée ? */
function tirelire_banque_verifier(): void {
    $d = tirelire_banque_appel(tirelire_lire('banque'), 'GET', '/application');
    tirelire_changer('banque', function (&$b) use ($d) { $b['active'] = !empty($d['active']); });
    if (empty($d['active'])) throw new Tirelire_Refus('L’application n’est pas encore activée chez Enable Banking.');
}

function tirelire_banque_liste(): array {
    $l = get_transient('tirelire_banques');
    if (is_array($l)) return $l;
    $d = tirelire_banque_appel(tirelire_lire('banque'), 'GET', '/aspsps?country=FR&psu_type=personal');
    $l = [];
    foreach ($d['aspsps'] ?? [] as $a) if (in_array('personal', $a['psu_types'] ?? ['personal'], true))
        $l[] = ['nom' => tirelire_texte($a['name'] ?? '', 120), 'duree' => (int) ($a['maximum_consent_validity'] ?? 0), 'entetes' => array_map('strval', $a['required_psu_headers'] ?? [])];
    usort($l, fn($a, $b) => strcasecmp($a['nom'], $b['nom']));
    if ($l) set_transient('tirelire_banques', $l, DAY_IN_SECONDS);
    return $l;
}

/** Étape 4 : l'adresse de la banque où donner l'autorisation. */
function tirelire_banque_autoriser(string $nom): string {
    $banque = current(array_filter(tirelire_banque_liste(), fn($a) => $a['nom'] === $nom));
    if (!$banque) throw new Tirelire_Refus('Choisis ta banque dans la liste.');
    $duree = min($banque['duree'] ?: 90 * DAY_IN_SECONDS, 180 * DAY_IN_SECONDS) - HOUR_IN_SECONDS;
    $etat = bin2hex(random_bytes(24));
    $d = tirelire_banque_appel(tirelire_lire('banque'), 'POST', '/auth', [
        'access' => ['valid_until' => gmdate('Y-m-d\TH:i:s+00:00', time() + $duree)], 'aspsp' => ['name' => $nom, 'country' => 'FR'],
        'state' => $etat, 'redirect_url' => tirelire_banque_retour(), 'psu_type' => 'personal', 'language' => 'fr',
    ]);
    $url = $d['url'] ?? '';
    if (!is_string($url) || !str_starts_with($url, 'https://')) throw new Tirelire_Refus('Enable Banking n’a pas donné d’adresse.', 502);
    tirelire_changer('banque', function (&$b) use ($etat, $nom, $banque) { $b['attente'] = ['etat' => hash('sha256', $etat), 'x' => time() + 30 * MINUTE_IN_SECONDS, 'nom' => $nom, 'entetes' => $banque['entetes']]; });
    return $url;
}

/** Retour de la banque. Sur iPhone il s'ouvre hors de l'appli, donc sans cookie : c'est « state », secret et à usage unique, qui fait foi. */
function tirelire_banque_conclure(string $etat, string $code): void {
    $attente = tirelire_changer('banque', function (&$b) use ($etat) {
        $a = $b['attente'] ?? null;
        if (!$a || $a['x'] < time() || !hash_equals($a['etat'], hash('sha256', $etat))) throw new Tirelire_Refus('Cette demande a expiré. Recommence depuis Tirelire.');
        unset($b['attente']);
        return $a;
    });
    if ($code === '') throw new Tirelire_Refus('L’autorisation n’a pas été donnée.');
    $d = tirelire_banque_appel(tirelire_lire('banque'), 'POST', '/sessions', ['code' => $code]);
    $comptes = [];
    foreach ($d['accounts'] ?? [] as $c) if (!empty($c['uid'])) $comptes[] = [
        'uid' => (string) $c['uid'], 'h' => substr(hash('sha256', (string) ($c['identification_hash'] ?? $c['account_id']['iban'] ?? $c['uid'])), 0, 16),
        'nom' => tirelire_texte($c['details'] ?? $c['product'] ?? $c['name'] ?? 'Compte', 60), 'fin' => substr((string) ($c['account_id']['iban'] ?? ''), -4),
    ];
    if (!$comptes) throw new Tirelire_Refus('Aucun compte reçu. Chez Enable Banking, relie d’abord ce compte avec « Activate by linking accounts ».');
    tirelire_changer('banque', function (&$b) use ($d, $comptes, $attente) {
        $coupes = array_column(array_filter($b['comptes'] ?? [], fn($c) => empty($c['suivi'])), 'h');
        $b['comptes'] = array_map(fn($c) => $c + ['suivi' => !in_array($c['h'], $coupes, true)], $comptes);
        $b['session'] = (string) $d['session_id'];
        $b['fin'] = substr((string) ($d['access']['valid_until'] ?? ''), 0, 10);
        $b['nom'] = $attente['nom'];
        $b['entetes'] = $attente['entetes'];
        unset($b['erreur'], $b['expiree']);
    });
    // L'historique complet n'est ouvert que la première heure : on n'attend pas que l'appli soit rouverte.
    wp_schedule_single_event(time(), 'tirelire_premiere');
}
add_action('tirelire_premiere', function () { try { tirelire_banque_relever(); } catch (Tirelire_Refus $e) { /* rangée dans l'état */ } });

/** Lit les opérations, puis met les abonnements à jour. $present : quelqu'un a demandé la lecture. */
function tirelire_banque_relever(bool $present = false): void {
    $b = tirelire_lire('banque');
    if (empty($b['session']) || !empty($b['expiree'])) return;
    // La banque veut tous les en-têtes qu'elle réclame, ou aucun (lecture automatique, 4 par jour).
    $e = [];
    if ($present) {
        $possibles = ['psu-ip-address' => $_SERVER['REMOTE_ADDR'] ?? '', 'psu-user-agent' => substr(sanitize_text_field($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250)];
        foreach ($b['entetes'] ?? [] as $n) $e[$n] = $possibles[strtolower($n)] ?? '';
        if (in_array('', $e, true)) $e = [];
    }
    try {
        $soldes = [];
        foreach ($b['comptes'] as $c) if ($c['suivi']) { tirelire_banque_compte($b, $c, $e); $soldes[$c['h']] = tirelire_banque_solde($b, $c, $e); }
        $suivis = array_column(array_filter($b['comptes'], fn($c) => $c['suivi']), 'h');
        tirelire_changer('operations', function (&$o) use ($suivis) {
            $limite = gmdate('Y-m-d', time() - 420 * DAY_IN_SECONDS);
            $o['liste'] = array_values(array_filter($o['liste'] ?? [], fn($x) => $x['d'] >= $limite && in_array($x['c'], $suivis, true)));
        });
        tirelire_banque_analyser();
        tirelire_changer('banque', function (&$b) use ($soldes, $suivis) {
            foreach ($soldes as $h => $s) if ($s !== null) $b['soldes'][$h] = $s;
            $b['soldes'] = array_intersect_key($b['soldes'] ?? [], array_flip($suivis)); // on oublie le solde d'un compte qu'on ne suit plus
            $b['dernier'] = time();
            unset($b['erreur']);
        });
    } catch (Tirelire_Refus $x) {
        $expiree = $x instanceof Tirelire_Banque_Erreur && str_ends_with($x->type, '_SESSION') || $x instanceof Tirelire_Banque_Erreur && $x->type === 'SESSION_DOES_NOT_EXIST';
        tirelire_changer('banque', function (&$b) use ($x, $expiree) { $b['erreur'] = $x->getMessage(); if ($expiree) $b['expiree'] = true; });
        throw $x;
    }
}

function tirelire_banque_compte(array $b, array $c, array $entetes): void {
    $dates = array_column(array_filter(tirelire_lire('operations')['liste'] ?? [], fn($x) => $x['c'] === $c['h']), 'd');
    // On relit toujours les 12 derniers jours : une opération peut arriver ou changer après coup.
    $depuis = $dates ? gmdate('Y-m-d', strtotime(max($dates)) - 12 * DAY_IN_SECONDS) : gmdate('Y-m-d', time() - 400 * DAY_IN_SECONDS);
    $q = ['date_from' => $depuis, 'strategy' => $dates ? 'default' : 'longest'];
    $recues = [];
    $suite = null;
    for ($page = 0; $page < 80; $page++) {
        $d = tirelire_banque_appel($b, 'GET', '/accounts/' . rawurlencode($c['uid']) . '/transactions?' . http_build_query($q + ($suite ? ['continuation_key' => $suite] : [])), null, $entetes);
        foreach ($d['transactions'] ?? [] as $t) if ($o = tirelire_banque_operation($t, $c['h'])) $recues[] = $o;
        $suite = $d['continuation_key'] ?? null;
        if (!$suite) break;
    }
    if ($suite) throw new Tirelire_Refus('La banque renvoie trop de pages.', 502);
    // Tout est arrivé : on remplace la période relue d'un coup, donc sans doublon possible.
    tirelire_changer('operations', function (&$o) use ($c, $depuis, $recues) {
        $garde = array_filter($o['liste'] ?? [], fn($x) => $x['c'] !== $c['h'] || $x['d'] < $depuis);
        $o['liste'] = [...array_values($garde), ...array_values(array_filter($recues, fn($x) => $x['d'] >= $depuis))];
    });
}

function tirelire_banque_operation(array $t, string $compte): ?array {
    if (($t['status'] ?? 'BOOK') !== 'BOOK') return null;
    $date = tirelire_date(substr((string) ($t['booking_date'] ?? $t['transaction_date'] ?? $t['value_date'] ?? ''), 0, 10));
    $montant = $t['transaction_amount']['amount'] ?? null;
    if (!$date || !is_numeric($montant)) return null;
    $debit = ($t['credit_debit_indicator'] ?? '') === 'DBIT';
    $libelle = tirelire_texte(implode(' ', array_filter((array) ($t['remittance_information'] ?? []), 'is_string')), 200);
    $tiers = tirelire_texte($t[$debit ? 'creditor' : 'debtor']['name'] ?? '', 80);
    $code = $t['bank_transaction_code'] ?? [];
    $code = is_array($code) ? implode(' ', array_filter([$code['code'] ?? '', $code['sub_code'] ?? '', $code['description'] ?? ''], 'is_string')) : '';
    return ['c' => $compte, 'd' => $date, 'm' => ($debit ? -1 : 1) * abs((float) $montant), 'l' => $libelle ?: $tiers, 't' => $tiers, 'y' => tirelire_type($libelle, $code)];
}

/** Le solde d'un compte, au moment de la lecture. On préfère l'argent disponible (ce qu'on peut dépenser),
 * sinon le solde comptable. Renvoie null si la banque n'ouvre pas le solde : on garde alors l'ancien. */
function tirelire_banque_solde(array $b, array $c, array $entetes): ?array {
    try {
        $d = tirelire_banque_appel($b, 'GET', '/accounts/' . rawurlencode($c['uid']) . '/balances', null, $entetes);
    } catch (Tirelire_Refus $e) {
        return null;
    }
    // Priorité au disponible (CLAV/ITAV/OPAV), puis attendu (XPCD), puis comptable (CLBD/ITBD), puis la veille (PRCD).
    $rangs = ['CLAV' => 6, 'ITAV' => 5, 'OPAV' => 4, 'XPCD' => 3, 'CLBD' => 2, 'ITBD' => 2, 'PRCD' => 1];
    $best = null; $rang = -1;
    foreach ($d['balances'] ?? [] as $s) {
        $m = $s['balance_amount']['amount'] ?? null;
        if (!is_numeric($m)) continue;
        $r = $rangs[strtoupper((string) ($s['balance_type'] ?? ''))] ?? 0;
        if ($r > $rang) { $rang = $r; $best = ['m' => round((float) $m, 2), 'devise' => strtoupper(substr((string) ($s['balance_amount']['currency'] ?? 'EUR'), 0, 3)), 'le' => time()]; }
    }
    return $best;
}

function tirelire_banque_analyser(): void {
    $ops = tirelire_lire('operations')['liste'] ?? [];
    if (!$ops) return;
    $flux = tirelire_flux($ops, tirelire_aujourdhui());
    tirelire_changer('maison', function (&$m) use ($flux) { $m['contrats'] = tirelire_fusionner($m['contrats'] ?? [], $flux, tirelire_aujourdhui()); });
}

/** Coupe l'accès chez la banque et oublie les opérations. Les abonnements restent. */
function tirelire_banque_couper(): void {
    $b = tirelire_lire('banque');
    if (!empty($b['session'])) try { tirelire_banque_appel($b, 'DELETE', '/sessions/' . rawurlencode($b['session'])); } catch (Tirelire_Refus $e) { /* déjà fermée */ }
    tirelire_changer('banque', function (&$b) { $b = array_intersect_key($b, array_flip(['cle', 'cert', 'app', 'active'])); });
    tirelire_ecrire('operations', []);
}

function tirelire_banque_vue(array $qui): array {
    $b = tirelire_lire('banque');
    $v = ['liee' => !empty($b['session']) && empty($b['expiree']), 'expiree' => !empty($b['expiree']), 'nom' => $b['nom'] ?? null, 'fin' => $b['fin'] ?? null, 'dernier' => $b['dernier'] ?? null, 'erreur' => $b['erreur'] ?? null];
    // Le solde des comptes suivis, visible de toute la famille (elle voit tout, sans toucher à la banque).
    $soldes = $b['soldes'] ?? [];
    $lignes = [];
    foreach ($b['comptes'] ?? [] as $c) if (!empty($c['suivi']) && isset($soldes[$c['h']]['m'])) $lignes[] = ['nom' => $c['nom'], 'fin' => $c['fin'], 'm' => $soldes[$c['h']]['m'], 'le' => $soldes[$c['h']]['le'] ?? null];
    $v['solde'] = $lignes && $v['liee'] ? round(array_sum(array_column($lignes, 'm')), 2) : null;
    $v['soldes'] = $v['liee'] ? $lignes : [];
    $v['solde_le'] = $lignes ? max(array_column($lignes, 'le')) : null;
    if ($qui['role'] !== 'titulaire') return $v;
    return $v + ['cert' => $b['cert'] ?? null, 'app' => $b['app'] ?? null, 'active' => !empty($b['active']), 'retour' => tirelire_banque_retour(), 'confidentialite' => tirelire_url('confidentialite'),
        'comptes' => array_map(fn($c) => ['h' => $c['h'], 'nom' => $c['nom'], 'fin' => $c['fin'], 'suivi' => $c['suivi']], $b['comptes'] ?? [])];
}
