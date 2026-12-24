<?php
defined('ABSPATH') || exit;

/* Le compteur Linky, par Conso API (conso.boris.sh), nouveau format Enedis depuis fin 2026.
 * Le jeton est donné par la personne après son accord sur le site d'Enedis. */
const TIRELIRE_CONSO = 'https://conso.boris.sh/api/';
const TIRELIRE_KVA = [3, 6, 9, 12, 15, 18, 24, 30, 36];

/** Un jeton contient les numéros de compteur (PDL) qu'il ouvre. */
function tirelire_linky_pdl(string $jeton): array {
    $p = explode('.', $jeton);
    $d = count($p) === 3 ? json_decode((string) base64_decode(strtr($p[1], '-_', '+/')), true) : null;
    return array_values(array_filter(array_map('strval', (array) ($d['sub'] ?? [])), fn($x) => preg_match('/^\d{14}$/', $x)));
}

function tirelire_linky_regler(array $d): void {
    $jeton = isset($d['jeton']) && is_string($d['jeton']) ? trim(preg_replace('/^Bearer\s+/i', '', trim($d['jeton']))) : null;
    if ($jeton) {
        if (strlen($jeton) > 4000 || !($pdls = tirelire_linky_pdl($jeton))) throw new Tirelire_Refus('Ce code n’a pas la bonne forme. Copie-le en entier depuis Conso API.');
        $pdl = tirelire_texte($d['pdl'] ?? '', 14);
        if ($pdl !== '' && !in_array($pdl, $pdls, true)) throw new Tirelire_Refus('Ce code correspond à un autre compteur que ce PDL.');
        $d['pdl'] = $pdl ?: $pdls[0];
    }
    if (!empty($d['pdl']) && !preg_match('/^\d{14}$/', (string) $d['pdl'])) throw new Tirelire_Refus('Un PDL a 14 chiffres.');
    tirelire_changer('conso', function (&$c) use ($d, $jeton) {
        if (isset($d['pdl'])) {
            if (($c['pdl'] ?? '') !== $d['pdl']) unset($c['jours'], $c['pmax'], $c['dernier']);
            $c['pdl'] = (string) $d['pdl'];
        }
        if ($jeton) { $c['jeton'] = $jeton; unset($c['erreur']); }
        if (isset($d['kva'])) $c['kva'] = in_array((int) $d['kva'], TIRELIRE_KVA, true) ? (int) $d['kva'] : null;
        if (isset($d['option'])) $c['option'] = in_array($d['option'], ['base', 'hchp'], true) ? $d['option'] : null;
        if (isset($d['kwh_an'])) $c['kwh_an'] = min(99999, max(0, (int) $d['kwh_an'])) ?: null;
        if (isset($d['max_kva'])) $c['max_kva'] = round(min(36, max(0, (float) $d['max_kva'])), 1) ?: null;
    });
    if ($jeton) tirelire_linky_relever();
}

function tirelire_linky_relever(): void {
    $c = tirelire_lire('conso');
    if (empty($c['jeton'])) return;
    $hier = gmdate('Y-m-d', time());
    try {
        $neuf = [];
        foreach (['jours' => 'consommation_quotidienne', 'pmax' => 'puissance_conso_max_quotidienne'] as $k => $type) {
            $connus = $c[$k] ?? [];
            $debut = $connus ? gmdate('Y-m-d', strtotime(max(array_keys($connus))) - 3 * DAY_IN_SECONDS) : gmdate('Y-m-d', time() - 365 * DAY_IN_SECONDS);
            $neuf[$k] = [];
            // Par tranches de trois mois, du plus récent au plus ancien : sans données, on s'arrête.
            for ($fin = $hier; $fin > $debut; $fin = $de) {
                $de = max($debut, gmdate('Y-m-d', strtotime($fin) - 90 * DAY_IN_SECONDS));
                $pts = tirelire_linky_lire($c, $type, $de, $fin);
                if ($pts === null) break;
                $neuf[$k] += $pts;
            }
        }
        if (!$neuf['jours'] && empty($c['jours'])) throw new Tirelire_Refus('Enedis n’a pas encore de données. Vérifie que la collecte est activée sur ton compte Enedis, puis réessaie demain.');
        tirelire_changer('conso', function (&$c) use ($neuf) {
            $limite = gmdate('Y-m-d', time() - 400 * DAY_IN_SECONDS);
            foreach ($neuf as $k => $v) { $t = $v + ($c[$k] ?? []); ksort($t); $c[$k] = array_filter($t, fn($d) => $d >= $limite, ARRAY_FILTER_USE_KEY); }
            $c['dernier'] = time();
            unset($c['erreur']);
        });
    } catch (Tirelire_Refus $x) {
        tirelire_changer('conso', function (&$c) use ($x) { $c['erreur'] = $x->getMessage(); });
        throw $x;
    }
}

/** Les points { date: valeur } en Wh ou en VA. null : pas de données sur la période. */
function tirelire_linky_lire(array $c, string $type, string $de, string $a): ?array {
    $r = wp_remote_get(apply_filters('tirelire_conso', TIRELIRE_CONSO) . $type . '?' . http_build_query(['pointId' => $c['pdl'], 'dateDebut' => $de, 'dateFin' => $a]), [
        'timeout' => 40, 'redirection' => 0, 'user-agent' => 'github.com/alxpoquet-ops/app', 'headers' => ['Authorization' => 'Bearer ' . $c['jeton'], 'Accept' => 'application/json'],
    ]);
    if (is_wp_error($r)) throw new Tirelire_Refus('Conso API ne répond pas. Réessaie plus tard.', 502);
    $code = (int) wp_remote_retrieve_response_code($r);
    if ($code === 404) return null;
    if ($code === 401 || $code === 403) throw new Tirelire_Refus('L’accord Enedis n’est plus valable. Redonne-le sur Conso API et colle le nouveau code.', 502);
    if ($code !== 200) throw new Tirelire_Refus("Enedis a répondu une erreur ($code). Réessaie plus tard.", 502);
    return tirelire_linky_points(json_decode(wp_remote_retrieve_body($r), true));
}

function tirelire_linky_points($d): array {
    $pts = [];
    foreach ($d['grandeur'] ?? [] as $g) {
        $fois = str_starts_with(strtolower((string) ($g['unite'] ?? '')), 'k') ? 1000 : 1;
        foreach ($g['points'] ?? [] as $p) {
            $j = tirelire_date(substr((string) ($p['d'] ?? ''), 0, 10));
            if ($j && is_numeric($p['v'] ?? null)) $pts[$j] = max($pts[$j] ?? 0, (int) round($p['v'] * $fois));
        }
    }
    return $pts;
}

function tirelire_linky_vue(array $offres): array {
    $c = tirelire_lire('conso');
    $jours = $c['jours'] ?? [];
    $n = count($jours);
    $mois = [];
    foreach ($jours as $d => $wh) { $k = substr($d, 0, 7); $mois[$k] = ($mois[$k] ?? 0) + $wh / 1000; }
    // Sur moins de dix mois, extrapoler une année serait trompeur : l'hiver pèse trop lourd.
    $an = $n >= 300 ? (int) round(array_sum($jours) / $n * 365 / 1000) : ($c['kwh_an'] ?? null);
    $max = !empty($c['pmax']) ? round(max($c['pmax']) / 1000, 1) : ($c['max_kva'] ?? null);
    $hiver = !empty($c['pmax']) && array_filter(array_keys($c['pmax']), fn($d) => in_array(substr($d, 5, 2), ['12', '01', '02'], true));
    $conseil = null;
    // 10 % de marge au-dessus du plus haut pic jamais vu.
    if ($max) foreach (TIRELIRE_KVA as $k) if ($k >= $max * 1.1) { $conseil = $k; break; }
    $pics = [];
    foreach ($c['pmax'] ?? [] as $d => $va) { $k = substr($d, 0, 7); $pics[$k] = max($pics[$k] ?? 0, round($va / 1000, 1)); }
    $kva = $c['kva'] ?? null;
    if ($kva && $conseil && $max <= $kva) $conseil = min($conseil, $kva); // le pic tient déjà : jamais plus haut
    $comparaison = [];
    if ($an && $kva) foreach ($offres as $o) {
        $abo = $o['abo'][$kva] ?? null;
        if ($abo) $comparaison[] = ['nom' => $o['nom'], 'fournisseur' => $o['fournisseur'], 'type' => $o['type'], 'an' => (int) round($an * $o['kwh'] + $abo), 'kwh' => $o['kwh'], 'url' => $o['url'], 'vu' => $o['vu']];
    }
    usort($comparaison, fn($a, $b) => $a['an'] <=> $b['an']);
    return ['pdl' => isset($c['pdl']) ? $c['pdl'] : null, 'lie' => !empty($c['jeton']), 'dernier' => $c['dernier'] ?? null, 'erreur' => $c['erreur'] ?? null, 'kva' => $kva, 'option' => $c['option'] ?? null,
        'mois' => array_map(fn($k, $v) => [$k, round($v)], array_keys($mois), $mois), 'pics' => array_map(fn($k, $v) => [$k, $v], array_keys($pics), $pics), 'jours' => $n, 'kwh_an' => $an, 'max' => $max, 'max_le' => !empty($c['pmax']) ? array_search(max($c['pmax']), $c['pmax'], true) : null,
        'hiver' => (bool) $hiver, 'conseil_kva' => $conseil, 'saisie' => ['kwh_an' => $c['kwh_an'] ?? null, 'max_kva' => $c['max_kva'] ?? null], 'comparaison' => $comparaison];
}
