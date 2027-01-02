<?php
defined('ABSPATH') || exit;

/* Deux portes.
 * POST /tirelire/v1/appli : l'appli, avec le cookie de Tirelire. Corps { op, ... }.
 * /tirelire/v1/claude/... : Claude, par le connecteur WordPress, réservé aux administrateurs du site. */
add_action('rest_api_init', function () {
    register_rest_route('tirelire/v1', '/appli', ['methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => 'tirelire_porte']); // l'accès est vérifié dans tirelire_porte()
    $admin = fn() => current_user_can('manage_options');
    foreach ([['GET', 'point'], ['GET', 'operations'], ['POST', 'contrats'], ['POST', 'conseils'], ['POST', 'questions'], ['POST', 'offres-elec'], ['POST', 'profil'], ['POST', 'invitation'], ['POST', 'retirer'], ['POST', 'essai']] as [$m, $r])
        register_rest_route('tirelire/v1', "/claude/$r", ['methods' => $m, 'permission_callback' => $admin, 'callback' => function (WP_REST_Request $q) use ($r) {
            try { $rep = new WP_REST_Response(tirelire_claude($r, $q->get_method() === 'GET' ? $q->get_query_params() : (array) $q->get_json_params())); }
            catch (Tirelire_Refus $e) { $rep = new WP_REST_Response(['refus' => $e->getMessage()], $e->getCode() ?: 400); }
            $rep->header('Cache-Control', 'no-store');
            return $rep;
        }]);
});

function tirelire_porte(WP_REST_Request $q): WP_REST_Response {
    try {
        // Contre les demandes lancées depuis un autre site, en plus du cookie SameSite.
        $origine = $q->get_header('origin');
        if ($q->get_header('x_tirelire') !== '1' || ($origine && wp_parse_url($origine, PHP_URL_HOST) !== wp_parse_url(home_url(), PHP_URL_HOST))) throw new Tirelire_Refus('Demande refusée.', 403);
        $d = strlen($q->get_body()) < 200000 ? json_decode($q->get_body(), true) : null;
        if (!is_array($d)) throw new Tirelire_Refus('Demande illisible.');
        $rep = new WP_REST_Response(['ok' => true] + tirelire_traiter($d));
    } catch (Tirelire_Refus $e) {
        $rep = new WP_REST_Response(['ok' => false, 'refus' => $e->getMessage()], $e->getCode() ?: 400);
    }
    $rep->header('Cache-Control', 'no-store');
    return $rep;
}

function tirelire_traiter(array $d): array {
    $op = is_string($d['op'] ?? null) ? $d['op'] : '';
    $t = fn(string $k, int $max = 200) => tirelire_texte($d[$k] ?? '', $max);
    if ($op === 'invitation') {
        $i = tirelire_invitation(tirelire_lire('acces'), $t('code'));
        if (!$i) throw new Tirelire_Refus('Cette invitation ne marche pas, ou plus.');
        return ['nom' => $i['nom']];
    }
    if ($op === 'entrer') { tirelire_entrer($t('code'), $d['mdp'] ?? null); return []; }
    if ($op === 'connexion') { tirelire_connexion($d['nom'] ?? '', $d['mdp'] ?? ''); return []; }

    $qui = tirelire_qui();
    $titulaire = function () use ($qui) { if ($qui['role'] !== 'titulaire') throw new Tirelire_Refus('Seul le titulaire peut faire ça.', 403); };
    $maison = fn(callable $f) => tirelire_changer('maison', $f);

    switch ($op) {
        case 'etat': break;
        case 'deconnexion': tirelire_deconnexion(); return [];

        case 'contrat':
            $id = $t('id', 20);
            $maison(function (&$m) use ($d, $id) {
                if ($id === '') { $m['contrats'][] = tirelire_contrat($d); return; }
                foreach ($m['contrats'] ?? [] as $i => $c) if ($c['id'] === $id) {
                    // Le montant vient de la banque quand elle le connaît.
                    if ($c['source'] === 'banque') unset($d['montant'], $d['mensuel'], $d['periode'], $d['variable'], $d['jour']);
                    $m['contrats'][$i] = tirelire_contrat($d, $c);
                    if (($d['statut'] ?? '') === 'actif') unset($m['contrats'][$i]['absent']);
                    return;
                }
                throw new Tirelire_Refus('Cet abonnement n’existe plus.');
            });
            break;
        case 'souhaits': // les jours de prélèvement souhaités, d'un coup
            $maison(function (&$m) use ($d) {
                foreach ($m['contrats'] ?? [] as $i => $c) if (array_key_exists($c['id'], (array) ($d['jours'] ?? []))) $m['contrats'][$i] = tirelire_contrat(['souhait' => $d['jours'][$c['id']]], $c);
            });
            break;
        case 'conseil':
            $maison(function (&$m) use ($t) {
                foreach ($m['conseils'] ?? [] as $i => $c) if ($c['id'] === $t('id', 40) && in_array($t('statut'), ['a_faire', 'fait', 'non'], true)) { $m['conseils'][$i]['statut'] = $t('statut'); $m['conseils'][$i]['statut_le'] = tirelire_aujourdhui(); }
            });
            break;
        case 'repondre':
            $maison(function (&$m) use ($t, $qui) {
                foreach ($m['questions'] ?? [] as $i => $q) if ($q['id'] === $t('id', 40)) { $m['questions'][$i]['reponse'] = $t('reponse', 500) ?: null; $m['questions'][$i]['par'] = $qui['nom']; }
            });
            break;
        case 'paies':
            $l = [];
            foreach (array_slice((array) ($d['paies'] ?? []), 0, 6) as $p) if (is_array($p) && tirelire_texte($p['nom'] ?? '', 40) !== '') $l[] = ['nom' => tirelire_texte($p['nom'], 40), 'jour' => min(31, max(1, (int) ($p['jour'] ?? 1))), 'montant' => round(min(99999, max(0, (float) ($p['montant'] ?? 0))), 2)];
            $maison(function (&$m) use ($l) { $m['paies'] = $l; });
            break;

        case 'linky': tirelire_linky_regler($d); break;
        case 'linky_relever': tirelire_linky_relever(); break;
        case 'linky_couper': tirelire_ecrire('conso', []); break;

        case 'banque_preparer': $titulaire(); tirelire_banque_preparer(); break;
        case 'banque_application': $titulaire(); tirelire_banque_application($t('app', 60)); break;
        case 'banque_verifier': $titulaire(); tirelire_banque_verifier(); break;
        case 'banque_liste': $titulaire(); return ['banques' => array_column(tirelire_banque_liste(), 'nom')];
        case 'banque_autoriser': $titulaire(); return ['url' => tirelire_banque_autoriser($t('banque', 120))];
        case 'banque_relever': $titulaire(); tirelire_banque_relever(true); break;
        case 'banque_suivre':
            $titulaire();
            tirelire_changer('banque', function (&$b) use ($t, $d) { foreach ($b['comptes'] ?? [] as $i => $c) if ($c['h'] === $t('h', 20)) $b['comptes'][$i]['suivi'] = !empty($d['suivi']); });
            break;
        case 'banque_couper': $titulaire(); tirelire_banque_couper(); break;

        case 'inviter': $titulaire(); return tirelire_inviter($t('nom', 40), 'membre');
        case 'membre_retirer':
            $titulaire();
            tirelire_changer('acces', function (&$a) use ($t, $qui) {
                $id = $t('id', 20);
                if ($id === $qui['id']) throw new Tirelire_Refus('Tu ne peux pas te retirer toi-même.');
                $a['membres'] = array_values(array_filter($a['membres'], fn($m) => $m['id'] !== $id));
                $a['sessions'] = array_values(array_filter($a['sessions'], fn($s) => $s['m'] !== $id));
            });
            break;
        case 'tout_effacer':
            $titulaire();
            if ($t('confirmation') !== 'EFFACER') throw new Tirelire_Refus('Écris EFFACER pour confirmer.');
            tirelire_banque_couper();
            foreach (['maison', 'banque', 'conso'] as $x) tirelire_ecrire($x, []);
            break;
        default: throw new Tirelire_Refus('Demande inconnue.');
    }
    return ['etat' => tirelire_etat($qui)];
}

function tirelire_etat(array $qui): array {
    $m = tirelire_lire('maison');
    $banque = tirelire_banque_vue($qui);
    $a = tirelire_lire('acces');
    $contrats = $m['contrats'] ?? [];
    return [
        'moi' => $qui, 'jour' => tirelire_aujourdhui(), 'contrats' => $contrats, 'conseils' => $m['conseils'] ?? [], 'conseils_le' => $m['conseils_le'] ?? null, 'questions' => $m['questions'] ?? [], 'paies' => $m['paies'] ?? [],
        'alertes' => tirelire_alertes($contrats, $banque, tirelire_aujourdhui()), 'banque' => $banque, 'elec' => tirelire_linky_vue($m['offres_elec'] ?? []),
        'membres' => array_map(fn($x) => ['id' => $x['id'], 'nom' => $x['nom'], 'role' => $x['role']], $a['membres'] ?? []), 'version' => TIRELIRE_VERSION,
    ];
}

/* ---- Claude ---- */
function tirelire_claude(string $route, array $d): array {
    $id = fn($v) => sanitize_key(tirelire_texte($v, 40)) ?: bin2hex(random_bytes(5));
    switch ($route) {
        case 'point':
            $e = tirelire_etat(['id' => '', 'nom' => 'Claude', 'role' => 'membre']);
            unset($e['moi'], $e['membres'], $e['elec']['pdl'], $e['banque']['soldes']); // le solde total suffit à Claude, pas le détail par compte
            $k = empty($d['detail']) ? [] : tirelire_lire('conso');
            if ($k) $e['elec']['par_jour'] = array_map(fn($d, $wh) => [$d, round($wh / 1000, 1), isset($k['pmax'][$d]) ? round($k['pmax'][$d] / 1000, 1) : null], array_keys($k['jours'] ?? []), $k['jours'] ?? []);
            foreach ($e['contrats'] as $i => $c) unset($e['contrats'][$i]['histo'], $e['contrats'][$i]['motifs']);
            $e['total_mensuel'] = round(array_sum(array_column(array_filter($e['contrats'], fn($c) => in_array($c['statut'], ['actif', 'nouveau'], true)), 'mensuel')), 2);
            $e['offres_elec'] = tirelire_lire('maison')['offres_elec'] ?? [];
            return $e;
        case 'operations': // pour une analyse complète, seulement sur demande
            $l = tirelire_lire('operations')['liste'] ?? [];
            usort($l, fn($a, $b) => strcmp($b['d'], $a['d']));
            $de = tirelire_date($d['depuis'] ?? null) ?? gmdate('Y-m-d', time() - 31 * DAY_IN_SECONDS);
            $a = tirelire_date($d['jusqua'] ?? null) ?? '9999-12-31';
            $l = array_values(array_filter($l, fn($o) => $o['d'] >= $de && $o['d'] <= $a));
            $page = max(1, (int) ($d['page'] ?? 1));
            if (!empty($d['court'])) return ['total' => count($l), 'lignes' => implode("\n", array_map(fn($o) => substr($o['d'], 2) . ' ' . $o['m'] . ' ' . preg_replace(['/ FACT (\d{6})/', '/\s+\d{6}\*+\d$/', '/\s+/'], ['', '', ' '], $o['l']), $l))];
            return ['total' => count($l), 'page' => $page, 'operations' => array_map(fn($o) => ['date' => $o['d'], 'montant' => $o['m'], 'libelle' => $o['l'], 'type' => $o['y']], array_slice($l, ($page - 1) * 300, 300))];
        case 'contrats': // ajoute, ou corrige celui qui a le même id
            return tirelire_changer('maison', function (&$m) use ($d, $id) {
                foreach ((array) ($d['contrats'] ?? []) as $x) {
                    $x['id'] = $id($x['id'] ?? '');
                    $k = array_search($x['id'], array_column($m['contrats'] ?? [], 'id'), true);
                    $base = $k === false ? ['id' => $x['id'], 'source' => 'releves'] : $m['contrats'][$k];
                    $c = tirelire_contrat($x, $base);
                    if (isset($x['motifs'])) $c['motifs'] = array_values(array_filter(array_map(fn($s) => tirelire_normaliser(tirelire_texte($s, 60)), (array) $x['motifs'])));
                    foreach (['depuis', 'dernier'] as $j) if (isset($x[$j])) $c[$j] = tirelire_date($x[$j]);
                    if (isset($x['moyen'])) $c['moyen'] = $x['moyen'] === 'carte' ? 'carte' : 'prelevement';
                    if ($k === false) $m['contrats'][] = $c; else $m['contrats'][$k] = $c;
                }
                return ['contrats' => count($m['contrats'] ?? [])];
            });
        case 'conseils': // remplace la liste, ou la complète avec « garder » ; le statut choisi dans l'appli est gardé pour un même id
            return tirelire_changer('maison', function (&$m) use ($d, $id) {
                $avant = array_column($m['conseils'] ?? [], null, 'id');
                $l = [];
                foreach (array_slice((array) ($d['conseils'] ?? []), 0, 30) as $x) {
                    $i = $id($x['id'] ?? '');
                    $l[] = [
                        'id' => $i, 'titre' => tirelire_texte($x['titre'] ?? '', 120), 'texte' => tirelire_texte($x['texte'] ?? '', 700), 'gain' => round(max(0, (float) ($x['gain'] ?? 0)), 2), 'categorie' => in_array($x['categorie'] ?? '', TIRELIRE_CATEGORIES, true) ? $x['categorie'] : 'autre',
                        'avant' => tirelire_texte($x['avant'] ?? '', 160), 'apres' => tirelire_texte($x['apres'] ?? '', 160), 'etapes' => array_map(fn($s) => tirelire_texte($s, 300), array_slice((array) ($x['etapes'] ?? []), 0, 8)),
                        'attention' => tirelire_texte($x['attention'] ?? '', 400), 'url' => tirelire_lien($x['url'] ?? ''), 'source' => tirelire_texte($x['source'] ?? '', 80), 'vu' => tirelire_date($x['vu'] ?? null) ?? tirelire_aujourdhui(),
                        'statut' => $avant[$i]['statut'] ?? 'a_faire', 'statut_le' => $avant[$i]['statut_le'] ?? null,
                    ];
                }
                // Ce qui a été fait ou refusé reste en mémoire, même si Claude ne le renvoie pas.
                foreach ($avant as $i => $c) if (($c['statut'] !== 'a_faire' || !empty($d['garder'])) && !in_array($i, array_column($l, 'id'), true)) $l[] = $c;
                $m['conseils'] = $l;
                $m['conseils_le'] = tirelire_aujourdhui();
                return ['conseils' => count($l)];
            });
        case 'questions': // ajoute ; une question déjà posée garde sa réponse
            return tirelire_changer('maison', function (&$m) use ($d, $id) {
                foreach ((array) ($d['questions'] ?? []) as $x) {
                    $q = ['id' => $id($x['id'] ?? ''), 'texte' => tirelire_texte($x['texte'] ?? '', 240), 'pourquoi' => tirelire_texte($x['pourquoi'] ?? '', 240), 'choix' => array_map(fn($s) => tirelire_texte($s, 60), array_slice((array) ($x['choix'] ?? []), 0, 6))];
                    $k = array_search($q['id'], array_column($m['questions'] ?? [], 'id'), true);
                    if ($k === false) $m['questions'][] = $q; else $m['questions'][$k] = $q + $m['questions'][$k];
                }
                foreach ((array) ($d['retirer'] ?? []) as $r) $m['questions'] = array_values(array_filter($m['questions'] ?? [], fn($q) => $q['id'] !== $r));
                return ['questions' => count($m['questions'] ?? [])];
            });
        case 'offres-elec':
            $l = [];
            foreach (array_slice((array) ($d['offres'] ?? []), 0, 20) as $x) {
                $abo = [];
                foreach ((array) ($x['abo'] ?? []) as $k => $v) if (in_array((int) $k, TIRELIRE_KVA, true) && (float) $v > 0) $abo[(int) $k] = round((float) $v, 2);
                if ($abo && ($x['kwh'] ?? 0) > 0.05 && $x['kwh'] < 1) $l[] = ['fournisseur' => tirelire_texte($x['fournisseur'] ?? '', 60), 'nom' => tirelire_texte($x['nom'] ?? '', 80), 'type' => tirelire_texte($x['type'] ?? '', 80), 'kwh' => round((float) $x['kwh'], 4), 'abo' => $abo, 'url' => tirelire_lien($x['url'] ?? ''), 'vu' => tirelire_date($x['vu'] ?? null) ?? tirelire_aujourdhui()];
            }
            if (!$l) throw new Tirelire_Refus('Aucune offre lisible.');
            return tirelire_changer('maison', function (&$m) use ($l) { $m['offres_elec'] = $l; return ['offres' => count($l)]; });
        case 'profil': // les rentrées d'argent, pour le calendrier
            if (in_array((int) ($d['kva'] ?? 0), TIRELIRE_KVA, true)) tirelire_changer('conso', function (&$c) use ($d) { $c['kva'] = (int) $d['kva']; });
            if (!isset($d['paies'])) return ['kva' => tirelire_lire('conso')['kva'] ?? null];
            return tirelire_changer('maison', function (&$m) use ($d) {
                $m['paies'] = array_map(fn($p) => ['nom' => tirelire_texte($p['nom'] ?? '', 40), 'jour' => min(31, max(1, (int) ($p['jour'] ?? 1))), 'montant' => round(max(0, (float) ($p['montant'] ?? 0)), 2)], array_slice((array) ($d['paies'] ?? []), 0, 6));
                return ['paies' => count($m['paies'])];
            });
        case 'invitation': return tirelire_inviter(tirelire_texte($d['nom'] ?? '', 40), ($d['role'] ?? '') === 'titulaire' ? 'titulaire' : 'membre');
        case 'retirer': // retire une personne, ses appareils et ses invitations
            return tirelire_changer('acces', function (&$a) use ($d) {
                $nom = mb_strtolower(tirelire_texte($d['nom'] ?? '', 40));
                $ids = array_column(array_filter($a['membres'] ?? [], fn($m) => mb_strtolower($m['nom']) === $nom), 'id');
                $a['membres'] = array_values(array_filter($a['membres'] ?? [], fn($m) => !in_array($m['id'], $ids, true)));
                $a['sessions'] = array_values(array_filter($a['sessions'] ?? [], fn($s) => !in_array($s['m'], $ids, true)));
                $a['invitations'] = array_values(array_filter($a['invitations'] ?? [], fn($i) => mb_strtolower($i['nom']) !== $nom));
                return ['retires' => count($ids), 'membres' => count($a['membres']), 'invitations' => count($a['invitations'])];
            });
        case 'essai': // la clé se fabrique-t-elle, et les deux services répondent-ils depuis ce serveur ?
            tirelire_banque_preparer();
            $b = tirelire_lire('banque');
            try { tirelire_banque_appel($b, 'GET', '/application', null, [], $b['app'] ?? wp_generate_uuid4()); $eb = 'accepté'; } catch (Tirelire_Refus $e) { $eb = $e->getMessage(); }
            $r = wp_remote_get(TIRELIRE_CONSO . 'consommation_quotidienne', ['timeout' => 20, 'redirection' => 0]);
            return ['cert' => openssl_x509_parse($b['cert'])['subject'] ?? null, 'pem' => $b['cert'], 'enable_banking' => $eb, 'conso_api' => is_wp_error($r) ? $r->get_error_message() : wp_remote_retrieve_response_code($r)];
    }
    throw new Tirelire_Refus('Demande inconnue.', 404);
}
