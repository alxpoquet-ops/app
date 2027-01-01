<?php
defined('ABSPATH') || exit;

/* On entre une première fois avec une invitation, puis avec son prénom et son mot de passe.
 * Tout le monde a les mêmes droits. Une invitation au nom de quelqu'un qui existe déjà sert à refaire son mot de passe. */
const TRAVAUX_COOKIE = 'travaux';
const TRAVAUX_DUREE = 180 * DAY_IN_SECONDS;

function travaux_inviter(string $nom): array {
    if ($nom === '') throw new Travaux_Refus('Il manque le prénom.');
    $code = travaux_code();
    $fin = time() + 7 * DAY_IN_SECONDS;
    travaux_changer('acces', function (&$a) use ($nom, $code, $fin) {
        $membre = null;
        foreach ($a['membres'] ?? [] as $m) if (mb_strtolower($m['nom']) === mb_strtolower($nom)) $membre = $m['id'];
        $reste = array_filter($a['invitations'] ?? [], fn($i) => $i['x'] > time() && mb_strtolower($i['nom']) !== mb_strtolower($nom));
        $a['invitations'] = [...array_values($reste), ['h' => hash('sha256', $code), 'nom' => $nom, 'membre' => $membre, 'x' => $fin]];
    });
    return ['lien' => travaux_url('#invitation=' . $code), 'nom' => $nom, 'expire' => $fin];
}

function travaux_invitation(array $a, string $code): ?array {
    $h = hash('sha256', $code);
    foreach ($a['invitations'] ?? [] as $i) if (hash_equals($i['h'], $h) && $i['x'] > time()) return $i;
    return null;
}

function travaux_entrer(string $code, $mdp): void {
    travaux_frein();
    if (!travaux_invitation(travaux_lire('acces'), $code)) travaux_rate('Ce lien ne marche plus. Demandes-en un nouveau.');
    if (!is_string($mdp) || mb_strlen($mdp) < 8) throw new Travaux_Refus('Choisis un mot de passe d’au moins 8 caractères.');
    if (strlen($mdp) > 72) throw new Travaux_Refus('Ce mot de passe est trop long.');
    $hache = password_hash($mdp, PASSWORD_DEFAULT);
    [$secret, $qui, $nouveau] = travaux_changer('acces', function (&$a) use ($code, $hache) {
        $i = travaux_invitation($a, $code) ?? throw new Travaux_Refus('Ce lien ne marche plus. Demandes-en un nouveau.', 403);
        $a['invitations'] = array_values(array_filter($a['invitations'], fn($x) => $x['h'] !== $i['h']));
        $k = array_search($i['membre'], array_column($a['membres'] ?? [], 'id'), true);
        $nouveau = $k === false;
        if ($nouveau) {
            $prises = array_column($a['membres'] ?? [], 'c');
            $libres = array_values(array_diff(range(0, 5), $prises));
            $a['membres'][] = ['id' => travaux_id(), 'nom' => $i['nom'], 'c' => $libres[0] ?? 0, 'vu' => 0];
            $k = array_key_last($a['membres']);
        }
        $a['membres'][$k]['mdp'] = $hache;
        $m = $a['membres'][$k];
        // Nouveau mot de passe : les anciens appareils de cette personne sont déconnectés.
        $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => $s['m'] !== $m['id']));
        return [travaux_session($a, $m['id']), ['id' => $m['id'], 'nom' => $m['nom']], $nouveau];
    });
    travaux_cookie($secret);
    if ($nouveau) travaux_modifier($qui, function (&$m) use ($qui) { travaux_noter($m, $qui, 'arrivee', ['i' => $qui['id']]); });
}

function travaux_connexion($nom, $mdp): void {
    travaux_frein();
    $nom = mb_strtolower(travaux_texte($nom, 40));
    $qui = null;
    foreach (travaux_lire('acces')['membres'] ?? [] as $m) if (mb_strtolower($m['nom']) === $nom) $qui = $m;
    // Même durée que la personne existe ou non.
    $hache = $qui['mdp'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
    if (!password_verify(is_string($mdp) ? $mdp : '', $hache) || !$qui) travaux_rate('Prénom ou mot de passe incorrect.');
    travaux_cookie(travaux_changer('acces', function (&$a) use ($qui) { return travaux_session($a, $qui['id']); }));
}

function travaux_session(array &$a, string $membre): string {
    $secret = bin2hex(random_bytes(32));
    $vives = array_filter($a['sessions'] ?? [], fn($s) => $s['x'] > time());
    // Huit appareils par personne, les plus récents.
    $siennes = array_slice(array_filter($vives, fn($s) => $s['m'] === $membre), -7);
    $a['sessions'] = [...array_filter($vives, fn($s) => $s['m'] !== $membre), ...$siennes, ['h' => hash('sha256', $secret), 'm' => $membre, 'x' => time() + TRAVAUX_DUREE]];
    return $secret;
}

function travaux_cookie(string $secret): void {
    setcookie(TRAVAUX_COOKIE, $secret, [
        'expires' => $secret === '' ? 1 : time() + TRAVAUX_DUREE, 'path' => (string) wp_parse_url(travaux_url(), PHP_URL_PATH),
        'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax',
    ]);
    $_COOKIE[TRAVAUX_COOKIE] = $secret; // la suite de cette demande connaît déjà la personne
}

/** La personne connectée, ou un refus 401. */
function travaux_qui(array $a): array {
    $c = $_COOKIE[TRAVAUX_COOKIE] ?? '';
    if (is_string($c) && strlen($c) === 64) {
        $h = hash('sha256', $c);
        foreach ($a['sessions'] ?? [] as $s) if (hash_equals($s['h'], $h) && $s['x'] > time()) {
            foreach ($a['membres'] as $m) if ($m['id'] === $s['m']) {
                if ($s['x'] < time() + TRAVAUX_DUREE - 7 * DAY_IN_SECONDS) {
                    travaux_changer('acces', function (&$a) use ($h) { foreach ($a['sessions'] as $k => $x) if ($x['h'] === $h) $a['sessions'][$k]['x'] = time() + TRAVAUX_DUREE; });
                    travaux_cookie($c);
                }
                return ['id' => $m['id'], 'nom' => $m['nom']];
            }
        }
    }
    throw new Travaux_Refus('Connecte-toi.', 401);
}

function travaux_deconnexion(): void {
    $h = hash('sha256', (string) ($_COOKIE[TRAVAUX_COOKIE] ?? ''));
    travaux_changer('acces', function (&$a) use ($h) { $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => $s['h'] !== $h)); });
    travaux_cookie('');
}

/** Retire une personne, ses appareils et ses invitations. */
function travaux_retirer(callable $lequel): int {
    return travaux_changer('acces', function (&$a) use ($lequel) {
        $partants = array_values(array_filter($a['membres'] ?? [], $lequel));
        $ids = array_column($partants, 'id');
        $noms = array_map('mb_strtolower', array_column($partants, 'nom'));
        $a['membres'] = array_values(array_filter($a['membres'] ?? [], fn($m) => !in_array($m['id'], $ids, true)));
        $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => !in_array($s['m'], $ids, true)));
        $a['invitations'] = array_values(array_filter($a['invitations'] ?? [], fn($i) => !in_array(mb_strtolower($i['nom']), $noms, true)));
        return count($ids);
    });
}

/* Le frein : 10 erreurs par adresse en 15 minutes, 100 en tout par heure. */
function travaux_frein_cles(): array {
    return ['travaux_f_' . substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . wp_salt()), 0, 20) => [10, 15 * MINUTE_IN_SECONDS], 'travaux_f_tous' => [100, HOUR_IN_SECONDS]];
}
function travaux_frein(): void {
    foreach (travaux_frein_cles() as $k => [$max]) if ((int) get_transient($k) >= $max) throw new Travaux_Refus('Trop d’essais. Réessaie dans un quart d’heure.', 429);
}
function travaux_rate(string $texte): never {
    foreach (travaux_frein_cles() as $k => [, $duree]) set_transient($k, (int) get_transient($k) + 1, $duree);
    throw new Travaux_Refus($texte, 403);
}
