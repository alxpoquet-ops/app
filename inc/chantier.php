<?php
defined('ABSPATH') || exit;

/* La maison : { v, nom, pieces: [{ id, nom, ico, c, taches: [{ id, nom, desc, statut, articles: [{ id, nom, qte, prix, achete }], r, par, le }] }], journal, corbeille, partages }
 * v augmente à chaque changement : c'est lui que les téléphones comparent pour savoir s'il y a du neuf.
 * r est la valeur de v au dernier changement de la tâche ; il évite d'écraser sans le dire ce que l'autre vient d'écrire. */
const TRAVAUX_STATUTS = ['afaire', 'encours', 'fait'];

function travaux_maison(): array {
    return travaux_lire('maison') + ['v' => 0, 'nom' => 'Notre maison', 'pieces' => [], 'journal' => [], 'corbeille' => [], 'partages' => []];
}

function travaux_modifier(array $qui, callable $f): mixed {
    return travaux_changer('maison', function (&$m) use ($f) {
        $m += ['v' => 0, 'nom' => 'Notre maison', 'pieces' => [], 'journal' => [], 'corbeille' => [], 'partages' => []];
        $m += ['signal' => bin2hex(random_bytes(8))];
        $m['v']++;
        return $f($m);
    }, 'travaux_signaler');
}

/** Le rang de la pièce. */
function travaux_ou_piece(array $m, string $id): int {
    foreach ($m['pieces'] as $p => $x) if ($x['id'] === $id) return $p;
    throw new Travaux_Refus('Cette pièce n’existe plus.', 410, ['disparu' => 'piece']);
}
/** Le rang de la pièce et celui de la tâche. */
function travaux_ou_tache(array $m, string $id): array {
    foreach ($m['pieces'] as $p => $x) foreach ($x['taches'] as $t => $y) if ($y['id'] === $id) return [$p, $t];
    throw new Travaux_Refus('Cette tâche n’existe plus.', 410, ['disparu' => 'tache']);
}

function travaux_total(array $taches): float {
    $s = 0;
    foreach ($taches as $t) foreach ($t['articles'] as $a) $s += round(($a['prix'] ?? 0) * $a['qte'], 2);
    return round($s, 2);
}

function travaux_articles($liste): array {
    $l = [];
    foreach (array_slice(is_array($liste) ? $liste : [], 0, 80) as $a) {
        if (!is_array($a)) continue;
        $nom = travaux_texte($a['nom'] ?? '', 120);
        $prix = travaux_nombre($a['prix'] ?? null, 9999999);
        if ($nom === '' && $prix === null) continue; // une ligne laissée vide
        $id = $a['id'] ?? '';
        $l[] = [
            'id' => in_array($id, array_column($l, 'id'), true) ? travaux_id() : travaux_cle($id),
            'nom' => $nom, 'qte' => travaux_nombre($a['qte'] ?? null, 99999) ?? 1.0, 'prix' => $prix, 'achete' => ($a['achete'] ?? false) === true,
        ];
    }
    return $l;
}

/** Ajoute une ligne au journal, la plus récente en tête. Plusieurs retouches de suite sur la même chose n'en font qu'une. */
function travaux_noter(array &$m, array $qui, string $quoi, array $plus): void {
    $e = ['v' => $m['v'], 't' => time(), 'm' => $qui['id'], 'n' => $qui['nom'], 'q' => $quoi] + $plus;
    $d = $m['journal'][0] ?? null;
    if ($d && $d['m'] === $e['m'] && $d['i'] === $e['i'] && $e['t'] - $d['t'] < 10 * MINUTE_IN_SECONDS) {
        $retouche = ['tache~' => ['tache~', 'tache+'], 'piece~' => ['piece~', 'piece+'], 'achat' => ['achat'], 'statut' => ['statut']][$quoi] ?? [];
        if (in_array($d['q'], $retouche, true)) {
            if ($quoi === 'tache~') { $e['q'] = $d['q']; if (isset($d['a'])) $e['a'] = $d['a']; else unset($e['a']); }
            if ($quoi === 'piece~') $e['q'] = $d['q'];
            array_shift($m['journal']);
        }
    }
    $m['journal'] = array_slice([$e, ...$m['journal']], 0, 150);
}

/** Marque une tâche comme touchée maintenant par cette personne. */
function travaux_toucher(array &$m, int $p, int $t, array $qui): void {
    $m['pieces'][$p]['taches'][$t] = ['r' => $m['v'], 'par' => $qui['id'], 'le' => time()] + $m['pieces'][$p]['taches'][$t];
}

function travaux_jeter(array &$m, array $quoi): string {
    $k = travaux_id();
    $m['corbeille'] = array_slice([['k' => $k] + $quoi, ...$m['corbeille']], 0, 30);
    return $k;
}

/** Les demandes qui changent la maison. Renvoie ce qu'il faut ajouter à la réponse. */
function travaux_changement(string $op, array $d, array $qui): array {
    $t = fn(string $k, int $max = 40) => travaux_texte($d[$k] ?? '', $max);
    return travaux_modifier($qui, function (&$m) use ($op, $d, $t, $qui) {
        switch ($op) {
            case 'maison':
                $m['nom'] = $t('nom', 60) ?: 'Notre maison';
                return [];

            case 'piece':
                $nom = $t('nom', 60);
                if ($nom === '') throw new Travaux_Refus('Donne un nom à la pièce.');
                $x = ['nom' => $nom, 'ico' => preg_match('/^[a-z]{1,12}$/', $t('ico')) ? $t('ico') : 'autre', 'c' => min(7, max(0, (int) ($d['c'] ?? 0)))];
                if ($t('id') !== '') {
                    $p = travaux_ou_piece($m, $t('id'));
                    $m['pieces'][$p] = $x + $m['pieces'][$p];
                    travaux_noter($m, $qui, 'piece~', ['i' => $t('id'), 'p' => $t('id'), 'x' => $nom]);
                    return ['id' => $t('id')];
                }
                if (count($m['pieces']) >= 60) throw new Travaux_Refus('60 pièces, c’est le maximum.');
                $id = travaux_cle($d['cle'] ?? null);
                if (in_array($id, array_column($m['pieces'], 'id'), true)) return ['id' => $id]; // déjà reçu
                $m['pieces'][] = ['id' => $id] + $x + ['taches' => []];
                travaux_noter($m, $qui, 'piece+', ['i' => $id, 'p' => $id, 'x' => $nom]);
                return ['id' => $id];

            case 'piece_bouger':
                $p = travaux_ou_piece($m, $t('id'));
                $vers = $p + (($d['sens'] ?? 0) === -1 ? -1 : 1);
                if (isset($m['pieces'][$vers])) [$m['pieces'][$p], $m['pieces'][$vers]] = [$m['pieces'][$vers], $m['pieces'][$p]];
                return [];

            case 'piece_supprimer':
                $p = travaux_ou_piece($m, $t('id'));
                [$x] = array_splice($m['pieces'], $p, 1);
                $k = travaux_jeter($m, ['quoi' => 'piece', 'rang' => $p, 'objet' => $x]);
                travaux_noter($m, $qui, 'piece-', ['i' => $x['id'], 'x' => $x['nom'], 'a' => travaux_total($x['taches']), 'k' => $k]);
                return ['corbeille' => $k];

            case 'tache':
                $nom = $t('nom', 120);
                if ($nom === '') throw new Travaux_Refus('Dis ce qu’il y a à faire.');
                $x = ['nom' => $nom, 'desc' => travaux_texte($d['desc'] ?? '', 2000, true), 'statut' => in_array($d['statut'] ?? '', TRAVAUX_STATUTS, true) ? $d['statut'] : 'afaire', 'articles' => travaux_articles($d['articles'] ?? [])];
                $id = $t('id');
                $force = ($d['force'] ?? false) === true;
                if ($id !== '') {
                    try { $ou = travaux_ou_tache($m, $id); }
                    catch (Travaux_Refus $e) { if (!$force) throw $e; $id = ''; } // supprimée entre-temps : on la recrée si la personne le veut
                }
                if ($id === '') {
                    $p = travaux_ou_piece($m, $t('piece'));
                    if (count($m['pieces'][$p]['taches']) >= 200) throw new Travaux_Refus('200 tâches dans une pièce, c’est le maximum.');
                    $id = travaux_cle($d['cle'] ?? null);
                    if (in_array($id, array_column($m['pieces'][$p]['taches'], 'id'), true)) return ['id' => $id]; // déjà reçue
                    $m['pieces'][$p]['taches'][] = ['id' => $id] + $x;
                    travaux_toucher($m, $p, array_key_last($m['pieces'][$p]['taches']), $qui);
                    travaux_noter($m, $qui, 'tache+', ['i' => $id, 'p' => $m['pieces'][$p]['id'], 'x' => $nom, 'b' => travaux_total([$x])]);
                    return ['id' => $id];
                }
                [$p, $n] = $ou;
                $avant = $m['pieces'][$p]['taches'][$n];
                if (!$force && isset($d['base']) && $d['base'] !== $avant['r'] && $avant['par'] !== $qui['id']) {
                    throw new Travaux_Refus('Cette tâche vient d’être modifiée par quelqu’un d’autre.', 409, ['conflit' => $avant['par']]);
                }
                $m['pieces'][$p]['taches'][$n] = $x + $avant;
                travaux_toucher($m, $p, $n, $qui);
                travaux_noter($m, $qui, 'tache~', ['i' => $id, 'p' => $m['pieces'][$p]['id'], 'x' => $nom, 'a' => travaux_total([$avant]), 'b' => travaux_total([$x])]);
                return ['id' => $id];

            case 'tache_statut':
                [$p, $n] = travaux_ou_tache($m, $t('id'));
                if (!in_array($d['statut'] ?? '', TRAVAUX_STATUTS, true)) throw new Travaux_Refus('Demande illisible.');
                $m['pieces'][$p]['taches'][$n]['statut'] = $d['statut'];
                travaux_toucher($m, $p, $n, $qui);
                travaux_noter($m, $qui, 'statut', ['i' => $t('id'), 'p' => $m['pieces'][$p]['id'], 'x' => $m['pieces'][$p]['taches'][$n]['nom'], 's' => $d['statut']]);
                return [];

            case 'article_achete':
                [$p, $n] = travaux_ou_tache($m, $t('tache'));
                $tache = &$m['pieces'][$p]['taches'][$n];
                $k = array_search($t('id'), array_column($tache['articles'], 'id'), true);
                if ($k === false) throw new Travaux_Refus('Cet élément n’existe plus.', 410);
                $tache['articles'][$k]['achete'] = ($d['achete'] ?? false) === true;
                $nb = count(array_filter($tache['articles'], fn($a) => $a['achete']));
                $sur = count($tache['articles']);
                $nom = $tache['nom'];
                unset($tache);
                travaux_toucher($m, $p, $n, $qui);
                travaux_noter($m, $qui, 'achat', ['i' => $t('tache'), 'p' => $m['pieces'][$p]['id'], 'x' => $nom, 'nb' => $nb, 'sur' => $sur]);
                return [];

            case 'tache_supprimer':
                [$p, $n] = travaux_ou_tache($m, $t('id'));
                [$x] = array_splice($m['pieces'][$p]['taches'], $n, 1);
                $k = travaux_jeter($m, ['quoi' => 'tache', 'piece' => $m['pieces'][$p]['id'], 'rang' => $n, 'objet' => $x]);
                travaux_noter($m, $qui, 'tache-', ['i' => $x['id'], 'p' => $m['pieces'][$p]['id'], 'x' => $x['nom'], 'a' => travaux_total([$x]), 'k' => $k]);
                return ['corbeille' => $k];

            case 'retablir':
                $k = array_search($t('k'), array_column($m['corbeille'], 'k'), true);
                if ($k === false) throw new Travaux_Refus('C’est déjà rétabli, ou trop ancien.', 410);
                $c = $m['corbeille'][$k];
                if ($c['quoi'] === 'piece') array_splice($m['pieces'], min($c['rang'], count($m['pieces'])), 0, [$c['objet']]);
                else {
                    try { $p = travaux_ou_piece($m, $c['piece']); }
                    catch (Travaux_Refus) { throw new Travaux_Refus('Sa pièce a été supprimée. Rétablis d’abord la pièce.', 410); }
                    array_splice($m['pieces'][$p]['taches'], min($c['rang'], count($m['pieces'][$p]['taches'])), 0, [$c['objet']]);
                    travaux_toucher($m, $p, min($c['rang'], count($m['pieces'][$p]['taches']) - 1), $qui);
                }
                array_splice($m['corbeille'], $k, 1);
                travaux_noter($m, $qui, 'retabli', ['i' => $c['objet']['id'], 'p' => $c['piece'] ?? $c['objet']['id'], 'x' => $c['objet']['nom']]);
                return [];

            case 'partage_creer':
                if (count($m['partages']) >= 20) throw new Travaux_Refus('20 liens, c’est le maximum. Coupes-en un.');
                $x = ['id' => travaux_id(), 'nom' => $t('nom', 60) ?: 'Lien de partage', 'prix' => ($d['prix'] ?? false) === true, 'code' => travaux_code(), 'le' => time()];
                $m['partages'][] = $x;
                return ['id' => $x['id']];

            case 'partage_couper':
                $m['partages'] = array_values(array_filter($m['partages'], fn($x) => $x['id'] !== $t('id')));
                return [];
        }
        throw new Travaux_Refus('Demande inconnue.');
    });
}
