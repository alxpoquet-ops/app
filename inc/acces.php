<?php
defined('ABSPATH') || exit;

/* Deux rôles : « titulaire » (lie la banque, invite, efface) et « membre » (voit tout, répond, corrige un abonnement).
 * On entre une première fois avec une invitation, puis avec son prénom et son mot de passe. */
const TIRELIRE_COOKIE = 'tirelire';
const TIRELIRE_DUREE = 90 * DAY_IN_SECONDS;

function tirelire_inviter(string $nom, string $role, ?string $membre = null): array {
    $nom = tirelire_texte($nom, 40);
    if ($nom === '') throw new Tirelire_Refus('Il manque le prénom.');
    $code = rtrim(strtr(base64_encode(random_bytes(24)), '+/', '-_'), '=');
    $fin = time() + 7 * DAY_IN_SECONDS;
    tirelire_changer('acces', function (&$a) use ($nom, $role, $membre, $code, $fin) {
        if (!$membre) foreach ($a['membres'] ?? [] as $m) if (mb_strtolower($m['nom']) === mb_strtolower($nom)) $membre = $m['id'];
        $reste = array_filter($a['invitations'] ?? [], fn($i) => $i['x'] > time() && mb_strtolower($i['nom']) !== mb_strtolower($nom));
        $a['invitations'] = [...array_values($reste), ['h' => hash('sha256', $code), 'nom' => $nom, 'role' => $role, 'membre' => $membre, 'x' => $fin]];
    });
    return ['lien' => tirelire_url('#invitation=' . $code), 'nom' => $nom, 'expire' => gmdate('c', $fin)];
}

function tirelire_invitation(array $a, string $code): ?array {
    $h = hash('sha256', $code);
    foreach ($a['invitations'] ?? [] as $i) if (hash_equals($i['h'], $h) && $i['x'] > time()) return $i;
    return null;
}

function tirelire_mdp_valide($mdp): string {
    if (!is_string($mdp) || mb_strlen($mdp) < 10) throw new Tirelire_Refus('Choisis un mot de passe d’au moins 10 caractères.');
    if (strlen($mdp) > 72) throw new Tirelire_Refus('Ce mot de passe est trop long.');
    return password_hash($mdp, PASSWORD_DEFAULT);
}

function tirelire_entrer(string $code, $mdp): void {
    tirelire_frein();
    if (!tirelire_invitation(tirelire_lire('acces'), $code)) tirelire_rate('Cette invitation ne marche pas, ou plus.');
    $hache = tirelire_mdp_valide($mdp);
    $secret = tirelire_changer('acces', function (&$a) use ($code, $hache) {
        $i = tirelire_invitation($a, $code) ?? throw new Tirelire_Refus('Cette invitation ne marche plus.');
        $a['invitations'] = array_values(array_filter($a['invitations'], fn($x) => $x['h'] !== $i['h']));
        $id = $i['membre'] ?: bin2hex(random_bytes(6));
        $trouve = false;
        foreach ($a['membres'] ?? [] as $k => $m) if ($m['id'] === $id) { $a['membres'][$k]['mdp'] = $hache; $trouve = true; }
        if (!$trouve) $a['membres'][] = ['id' => $id, 'nom' => $i['nom'], 'role' => $i['role'], 'mdp' => $hache];
        // Nouveau mot de passe : les anciens appareils de cette personne sont déconnectés.
        $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => $s['m'] !== $id));
        return tirelire_session($a, $id);
    });
    tirelire_cookie($secret);
}

function tirelire_connexion($nom, $mdp): void {
    tirelire_frein();
    $nom = mb_strtolower(tirelire_texte($nom, 40));
    $a = tirelire_lire('acces');
    $qui = null;
    foreach ($a['membres'] ?? [] as $m) if (mb_strtolower($m['nom']) === $nom) $qui = $m;
    // Même durée que la personne existe ou non.
    $hache = $qui['mdp'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
    if (!password_verify(is_string($mdp) ? $mdp : '', $hache) || !$qui) tirelire_rate('Prénom ou mot de passe incorrect.');
    tirelire_cookie(tirelire_changer('acces', function (&$a) use ($qui) { return tirelire_session($a, $qui['id']); }));
}

function tirelire_session(array &$a, string $membre): string {
    $secret = bin2hex(random_bytes(32));
    $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => $s['x'] > time()));
    $a['sessions'][] = ['h' => hash('sha256', $secret), 'm' => $membre, 'x' => time() + TIRELIRE_DUREE];
    $siennes = array_values(array_filter($a['sessions'], fn($s) => $s['m'] === $membre));
    if (count($siennes) > 6) $a['sessions'] = array_values(array_filter($a['sessions'], fn($s) => $s !== $siennes[0]));
    return $secret;
}

function tirelire_cookie(string $secret): void {
    setcookie(TIRELIRE_COOKIE, $secret, [
        'expires' => $secret === '' ? 1 : time() + TIRELIRE_DUREE, 'path' => '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax',
    ]);
}

/** La personne connectée, ou un refus 401. */
function tirelire_qui(): array {
    $c = $_COOKIE[TIRELIRE_COOKIE] ?? '';
    if (is_string($c) && strlen($c) === 64) {
        $h = hash('sha256', $c);
        $a = tirelire_lire('acces');
        foreach ($a['sessions'] ?? [] as $s) if (hash_equals($s['h'], $h) && $s['x'] > time()) {
            foreach ($a['membres'] as $m) if ($m['id'] === $s['m']) {
                if ($s['x'] < time() + TIRELIRE_DUREE - 7 * DAY_IN_SECONDS) {
                    tirelire_changer('acces', function (&$a) use ($h) { foreach ($a['sessions'] as $k => $x) if ($x['h'] === $h) $a['sessions'][$k]['x'] = time() + TIRELIRE_DUREE; });
                    tirelire_cookie($c);
                }
                return ['id' => $m['id'], 'nom' => $m['nom'], 'role' => $m['role']];
            }
        }
    }
    throw new Tirelire_Refus('Connecte-toi.', 401);
}
function tirelire_deconnexion(): void {
    $h = hash('sha256', (string) ($_COOKIE[TIRELIRE_COOKIE] ?? ''));
    tirelire_changer('acces', function (&$a) use ($h) { $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => $s['h'] !== $h)); });
    tirelire_cookie('');
}

/* Le frein : 8 erreurs par adresse en 15 minutes, 60 en tout par heure. */
function tirelire_frein_cles(): array { return ['tirelire_f_' . substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . wp_salt()), 0, 20) => [8, 15 * MINUTE_IN_SECONDS], 'tirelire_f_tous' => [60, HOUR_IN_SECONDS]]; }
function tirelire_frein(): void {
    foreach (tirelire_frein_cles() as $k => [$max]) if ((int) get_transient($k) >= $max) throw new Tirelire_Refus('Trop d’essais. Réessaie plus tard.', 429);
}
function tirelire_rate(string $texte): never {
    foreach (tirelire_frein_cles() as $k => [, $duree]) set_transient($k, (int) get_transient($k) + 1, $duree);
    throw new Tirelire_Refus($texte, 403);
}
