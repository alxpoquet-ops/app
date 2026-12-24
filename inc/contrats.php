<?php
defined('ABSPATH') || exit;

/* Reconnaître les abonnements dans les opérations, puis tenir la liste des contrats à jour.
 * Une opération : { c: compte, d: date, m: montant signé, l: libellé, t: tiers, y: type } */
const TIRELIRE_CATEGORIES = ['pret', 'assurance', 'energie', 'internet', 'telephone', 'loisirs', 'famille', 'banque', 'impots', 'autre'];
const TIRELIRE_PERIODES = [1 => [24, 37], 2 => [54, 68], 3 => [82, 100], 6 => [170, 196], 12 => [345, 385]];

/* Les enseignes connues : motif => [nom affiché, catégorie]. Le premier qui convient gagne. */
const TIRELIRE_ENSEIGNES = [
    'FREE MOBILE' => ['Free Mobile', 'telephone'], 'FREE( TELECOM| HAUT DEBIT|BOX)?|PROXAD' => ['Free', 'internet'],
    'SOSH' => ['Sosh', 'telephone'], 'RED BY SFR' => ['RED by SFR', 'telephone'], 'SFR' => ['SFR', 'telephone'], 'BOUYGUES TEL\w*|B YOU' => ['Bouygues Telecom', 'telephone'],
    'ORANGE' => ['Orange', 'telephone'], 'YOUPRICE' => ['YouPrice', 'telephone'], 'LEBARA|LYCA\w*|SYMA|PRIXTEL|NRJ MOBILE|CORIOLIS|CDISCOUNT MOBILE' => [null, 'telephone'],
    'NETFLIX' => ['Netflix', 'loisirs'], 'DISNEY\w*' => ['Disney+', 'loisirs'], 'SPOTIFY' => ['Spotify', 'loisirs'], 'DEEZER' => ['Deezer', 'loisirs'], 'CANAL( PLUS)?' => ['Canal+', 'loisirs'],
    'AMAZON PRIME|PRIME VIDEO' => ['Amazon Prime', 'loisirs'], 'YOUTUBE' => ['YouTube', 'loisirs'], 'CRUNCHYROLL' => ['Crunchyroll', 'loisirs'], 'SPLIIIT' => ['Spliiit', 'loisirs'],
    'PLAYSTATION|SONY INTERACTIVE' => ['PlayStation', 'loisirs'], 'XBOX|MICROSOFT' => ['Microsoft', 'loisirs'], 'NINTENDO' => ['Nintendo', 'loisirs'], 'APPLE COM\w*|ITUNES' => ['Apple', 'loisirs'],
    'GOOGLE' => ['Google', 'loisirs'], 'ANTHROPIC|CLAUDE' => ['Claude', 'loisirs'], 'OPENAI|CHATGPT' => ['ChatGPT', 'loisirs'], 'ADOBE' => ['Adobe', 'loisirs'], 'BASIC FIT|FITNESS PARK' => [null, 'loisirs'],
    'EDF' => ['EDF', 'energie'], 'ENGIE' => ['Engie', 'energie'], 'ALPIQ' => ['Alpiq', 'energie'], 'TOTALENERGIES|TOTAL ENERGIES' => ['TotalEnergies', 'energie'], 'OHM ENERGIE' => ['OHM Énergie', 'energie'],
    'OCTOPUS|EKWATEUR|ENERCOOP|VATTENFALL|ILEK|MINT ENERGIE|PRIMEO|ENI|VEOLIA|SAUR|SUEZ' => [null, 'energie'],
    'GROUPAMA' => ['Groupama', 'assurance'], 'ALLIANZ' => ['Allianz', 'assurance'], 'OLIVIER ASSURANCE\w*' => ['L’olivier Assurance', 'assurance'],
    'MAIF|MACIF|MATMUT|MAAF|GMF|AXA|GENERALI|CNP|MGEN|HARMONIE|MALAKOFF|DIRECT ASSURANCE|MMA|SWISSLIFE|APRIL|ALAN|\w*ASSURANCES?|MUTUELLE' => [null, 'assurance'],
    'CREATIS' => ['Creatis', 'pret'], 'CA CONSUMER|SOFINCO|COFIDIS|CETELEM|ONEY|COFINOGA|FRANFINANCE|YOUNITED|FLOA|CARREFOUR BANQUE|BPCE FINANCEMENT|IZICARTE|IKEA' => [null, 'pret'],
    'PRET|ECHEANCE PRET' => ['Prêt', 'pret'],
    'DGFIP|IMPOTS?|TRESOR PUBLIC|DIRECTION GENERALE DES FINANCES' => ['Impôts', 'impots'],
    'CANTINE|PERISCOLAIRE|ECOLE|CRECHE' => [null, 'famille'],
    'FORMULE|COTISATION|FRAIS BANCAIRES' => [null, 'banque'],
];

function tirelire_normaliser(string $s): string {
    $s = strtoupper(remove_accents($s));
    $s = preg_replace('/[^A-Z0-9]+/', ' ', $s);
    return trim($s);
}

/** La clé du commerçant : son nom sans numéros, dates ni mots de la banque. */
function tirelire_cle_tiers(string $libelle, string $tiers = ''): string {
    $s = ' ' . tirelire_normaliser($tiers !== '' ? $tiers : $libelle) . ' ';
    $s = preg_replace('/ (?=\w*\d)\w+(?= )/', ' ', $s);
    $s = preg_replace('/ (PRLV|PRELEVEMENTS?|PRELVT|SEPA|CORE|RCUR|FRST|CB|CARTE|PAIEMENT|ACHAT|VIR|VIREMENT|INST|INSTANTANE|FACTURE|REF|ICS|RUM|MANDAT|DE|DU|DES|LE|LA|EUR|EUROS?|SA|SAS|SARL|FRANCE|FR|WWW|COM|HTTPS?|PAYPAL|EMIS|FAVEUR|POUR|PAR)(?= )/', ' ', $s);
    $mots = array_slice(preg_split('/\s+/', trim($s), -1, PREG_SPLIT_NO_EMPTY), 0, 3);
    return implode(' ', $mots);
}

function tirelire_enseigne(string $texte): ?array {
    $t = tirelire_normaliser($texte);
    foreach (TIRELIRE_ENSEIGNES as $motif => [$nom, $cat]) if (preg_match("/\\b(?:$motif)\\b/", $t, $m)) return [$nom ?? mb_convert_case($m[0], MB_CASE_TITLE), $cat];
    return null;
}

function tirelire_type(string $libelle, string $code = ''): string {
    $t = tirelire_normaliser("$code $libelle");
    if (preg_match('/\b(PRLV|PRELEVEMENTS?|PRELVT|DIRECT DEBIT|RDDT|ESDD)\b/', $t)) return 'prelevement';
    if (preg_match('/\b(ECH\w* PRET|PRET|LOAN)\b/', $t)) return 'pret';
    if (preg_match('/\b(CHEQUE|CHQ|RETRAIT)\b/', $t)) return 'hors';
    if (preg_match('/\b(CB|CARTE|CCRD|CARD)\b/', $t)) return 'carte';
    if (preg_match('/\b(VIR|VIREMENT|ICDT|TRANSFER)\b/', $t)) return 'virement';
    return 'autre';
}

function tirelire_jours(string $a, string $b): int { return (int) round((strtotime("$b 12:00 UTC") - strtotime("$a 12:00 UTC")) / DAY_IN_SECONDS); }

/** « REMB COTIS FORMULE X » juste après « COTISATION FORMULE X » : on compte ce qui reste vraiment payé. */
function tirelire_remboursements(array $ops): array {
    $mots = fn($o) => array_filter(explode(' ', tirelire_normaliser($o['l'])), fn($m) => strlen($m) > 3 && !preg_match('/\d/', $m));
    foreach ($ops as $r) {
        if ($r['m'] <= 0 || !preg_match('/\bREMB/', tirelire_normaliser($r['l']))) continue;
        foreach ($ops as $i => $o) if ($o['m'] < 0 && $o['c'] === $r['c'] && $r['m'] < -$o['m'] && abs(tirelire_jours($o['d'], $r['d'])) <= 3 && count(array_intersect($mots($o), $mots($r))) >= 2) { $ops[$i]['m'] = round($o['m'] + $r['m'], 2); break; }
    }
    return $ops;
}

/** Repère les paiements réguliers. $jour est la date jusqu'où le relevé est connu. */
function tirelire_flux(array $ops, string $jour): array {
    $ops = tirelire_remboursements($ops);
    $groupes = [];
    foreach ($ops as $o) {
        if ($o['m'] >= 0 || $o['y'] === 'hors') continue;
        $k = tirelire_cle_tiers($o['l'], $o['t']);
        if ($k !== '') $groupes[$o['c'] . '|' . $k][] = $o;
    }
    $flux = [];
    foreach ($groupes as $cle => $liste) {
        usort($liste, fn($a, $b) => strcmp($a['d'], $b['d']));
        $mois = tirelire_jours($liste[0]['d'], end($liste)['d']) / 30.4 + 1;
        // Un commerce où l'on paie souvent par carte (boulangerie, courses) n'est pas un abonnement.
        if (count($liste) / $mois > 2 && end($liste)['y'] !== 'prelevement' && !tirelire_enseigne(end($liste)['t'] . ' ' . end($liste)['l'])) continue;
        // Un seul paiement par mois : un seul contrat, même si le montant change (l'électricité). Sinon, on sépare par montant.
        $fils = [];
        if (count($liste) / $mois <= 1.25) $fils = [$liste];
        else foreach ($liste as $o) {
            $choix = null; $mieux = .35;
            foreach ($fils as $i => $f) {
                $d = end($f);
                $ecart = abs($o['m'] - $d['m']) / abs($d['m']);
                if (tirelire_jours($d['d'], $o['d']) >= 20 && $ecart <= $mieux) { $choix = $i; $mieux = $ecart; }
            }
            if ($choix === null) $fils[] = [$o]; else $fils[$choix][] = $o;
        }
        foreach ($fils as $f) if ($x = tirelire_regulier($f, $jour)) $flux[] = ['cle' => explode('|', $cle, 2)[1]] + $x;
    }
    return $flux;
}

function tirelire_regulier(array $f, string $jour): ?array {
    $n = count($f);
    $dernier = $f[$n - 1];
    $type = $dernier['y'];
    $connu = tirelire_enseigne($dernier['t'] . ' ' . $dernier['l']);
    $fixe = $type === 'prelevement' || $type === 'pret';
    $montants = array_map(fn($o) => abs($o['m']), $f);
    $moyenne = array_sum($montants) / $n;
    $variation = sqrt(array_sum(array_map(fn($m) => ($m - $moyenne) ** 2, $montants)) / $n) / $moyenne;

    if ($n === 1) {
        // Un tout nouveau prélèvement d'une enseigne connue : on le montre, à confirmer.
        if (!$fixe || !$connu || tirelire_jours($dernier['d'], $jour) > 40) return null;
        $periode = 1;
    } else {
        $ecarts = [];
        for ($i = 1; $i < $n; $i++) $ecarts[] = tirelire_jours($f[$i - 1]['d'], $f[$i]['d']);
        $tri = $ecarts; sort($tri);
        $median = $tri[intdiv(count($tri), 2)];
        $periode = null;
        foreach (TIRELIRE_PERIODES as $p => [$min, $max]) if ($median >= $min && $median <= $max) $periode = $p;
        if (!$periode) return null;
        [$min, $max] = TIRELIRE_PERIODES[$periode];
        $bons = count(array_filter($ecarts, fn($e) => ($e >= $min && $e <= $max) || ($e >= 2 * $min && $e <= 2 * $max)));
        if ($bons / count($ecarts) < .6) return null;
        // Une carte ou un virement ne compte que si le montant est stable : les courses ne sont pas un abonnement.
        if (!$fixe && !($variation <= .12 && $n >= 3) && !($connu && $variation <= .35)) return null;
    }

    $variable = $variation > .15 && $periode === 1 && count(array_unique(array_map(fn($m) => (string) round($m, 2), $montants))) > $n * .6;
    $montant = $montants[$n - 1];
    $mensuel = $montant / $periode;
    if ($variable) {
        $an = array_filter($f, fn($o) => tirelire_jours($o['d'], $jour) <= 365);
        if ($an) $mensuel = array_sum(array_map(fn($o) => abs($o['m']), $an)) / count($an);
    }
    $change = null;
    if (!$variable) for ($i = $n - 1; $i > 0; $i--) if (abs($montants[$i] - $montants[$i - 1]) >= .5) { $change = ['avant' => round($montants[$i - 1], 2), 'apres' => round($montants[$i], 2), 'date' => $f[$i]['d']]; break; }
    $quand = array_count_values(array_map(fn($o) => (int) substr($o['d'], 8), array_slice($f, -6)));
    arsort($quand);
    return [
        'montant' => round($montant, 2), 'mensuel' => round($mensuel, 2), 'periode' => $periode, 'variable' => $variable, 'jour' => array_key_first($quand),
        'depuis' => $f[0]['d'], 'dernier' => $dernier['d'], 'moyen' => $type === 'pret' ? 'prelevement' : $type, 'change' => $change,
        'actif' => tirelire_jours($dernier['d'], $jour) <= $periode * 31 * 1.5, 'nom' => $connu[0] ?? mb_convert_case($dernier['t'] ?: tirelire_cle_tiers($dernier['l']), MB_CASE_TITLE),
        'categorie' => $connu[1] ?? ($type === 'pret' ? 'pret' : 'autre'), 'histo' => array_map(fn($o) => [$o['d'], round(abs($o['m']), 2)], array_slice($f, -14)),
    ];
}

/** Met les contrats à jour d'après la banque. Ce qu'une personne a corrigé n'est jamais écrasé. */
function tirelire_fusionner(array $contrats, array $flux, string $jour): array {
    usort($flux, fn($a, $b) => $b['mensuel'] <=> $a['mensuel']);
    $pris = [];
    foreach ($flux as $f) {
        $choix = null; $mieux = INF;
        foreach ($contrats as $i => $c) {
            if (isset($pris[$i]) || $c['source'] === 'manuel') continue;
            $lie = false;
            foreach ($c['motifs'] ?? [] as $m) if ($m !== '' && (str_contains(" {$f['cle']} ", " $m ") || str_contains(" $m ", " {$f['cle']} "))) $lie = true;
            if (!$lie) continue;
            $ecart = abs($c['montant'] - $f['montant']) / max($c['montant'], $f['montant'], 1);
            if ($ecart > .45 && empty($c['variable']) && !$f['variable']) continue;
            if ($ecart < $mieux) { $choix = $i; $mieux = $ecart; }
        }
        // Libellé inconnu, mais même montant et même jour qu'un contrat repris des relevés : c'est le même.
        if ($choix === null) foreach ($contrats as $i => $c) {
            $jours = abs($c['jour'] - $f['jour']);
            if (!isset($pris[$i]) && $c['source'] === 'releves' && !$f['variable'] && $c['periode'] === $f['periode'] && abs($c['montant'] - $f['montant']) <= max(.02, $c['montant'] * .01) && min($jours, 31 - $jours) <= 5) { $choix = $i; break; }
        }
        if ($choix === null) {
            if (!$f['actif']) continue;
            $contrats[] = ['id' => bin2hex(random_bytes(5)), 'motifs' => [$f['cle']], 'source' => 'banque', 'statut' => 'nouveau', 'nom' => $f['nom'], 'categorie' => $f['categorie'], 'vu' => $jour];
            $choix = array_key_last($contrats);
        }
        $pris[$choix] = true;
        $c = &$contrats[$choix];
        // La banque ne remonte que quelques mois : une facture qui suit les saisons garde sa moyenne connue jusqu'à en avoir dix.
        if ($f['variable'] && isset($c['mensuel']) && tirelire_jours($f['depuis'], $f['dernier']) < 270) $f['mensuel'] = $c['mensuel'];
        // Un prix changé depuis la dernière lecture, même si le relevé seul ne le montre pas.
        if (!$f['variable'] && !$f['change'] && isset($c['montant'])) {
            if (abs($c['montant'] - $f['montant']) >= .5) $f['change'] = ['avant' => $c['montant'], 'apres' => $f['montant'], 'date' => $f['depuis']];
            elseif (!empty($c['change']) && abs($c['change']['apres'] - $f['montant']) < .5) $f['change'] = $c['change'];
        }
        $range = $c['statut'] === 'arrete' && isset($c['dernier']) && $f['dernier'] <= $c['dernier']; // rangé par quelqu'un, et rien de prélevé depuis
        foreach (['montant', 'mensuel', 'periode', 'variable', 'jour', 'dernier', 'moyen', 'change', 'histo'] as $k) $c[$k] = $f[$k];
        $c['depuis'] = min($c['depuis'] ?? $f['depuis'], $f['depuis']);
        $c['source'] = 'banque';
        if (!in_array($f['cle'], $c['motifs'] ?? [], true)) $c['motifs'][] = $f['cle'];
        if ($c['statut'] !== 'ignore' && $c['statut'] !== 'nouveau' && !$range) $c['statut'] = $f['actif'] ? 'actif' : 'arrete';
        elseif ($c['statut'] === 'nouveau' && !$f['actif']) $c['statut'] = 'arrete';
        unset($c['absent']);
        unset($c);
    }
    foreach ($contrats as $i => $c) if (!isset($pris[$i]) && $c['source'] !== 'manuel' && in_array($c['statut'], ['actif', 'nouveau'], true)) {
        // Une taxe annuelle payée en octobre n'a pas à revenir en décembre : elle ne manque qu'une fois son tour passé.
        if (isset($c['dernier']) && $c['periode'] > 1 && tirelire_jours($c['dernier'], $jour) <= $c['periode'] * 31 * 1.2) unset($contrats[$i]['absent']);
        else $contrats[$i]['absent'] = true;
    }
    return array_values($contrats);
}

/** Vérifie et complète un contrat écrit à la main, ou par Claude. */
function tirelire_contrat(array $d, array $base = []): array {
    $c = $base + ['id' => bin2hex(random_bytes(5)), 'source' => 'manuel', 'statut' => 'actif', 'motifs' => [], 'histo' => [], 'change' => null, 'moyen' => 'prelevement', 'periode' => 1, 'variable' => false, 'jour' => 1];
    if (isset($d['nom'])) $c['nom'] = tirelire_texte($d['nom'], 60);
    if (empty($c['nom'])) throw new Tirelire_Refus('Il manque le nom.');
    if (isset($d['categorie'])) $c['categorie'] = in_array($d['categorie'], TIRELIRE_CATEGORIES, true) ? $d['categorie'] : 'autre';
    $c['categorie'] ??= 'autre';
    if (isset($d['periode'])) $c['periode'] = isset(TIRELIRE_PERIODES[(int) $d['periode']]) ? (int) $d['periode'] : 1;
    if (isset($d['montant'])) $c['montant'] = round(min(99999, max(0, (float) $d['montant'])), 2);
    if (!isset($c['montant'])) throw new Tirelire_Refus('Il manque le montant.');
    if (isset($d['variable'])) $c['variable'] = (bool) $d['variable'];
    if (isset($d['mensuel'])) $c['mensuel'] = round(min(99999, max(0, (float) $d['mensuel'])), 2);
    elseif (isset($d['montant']) || isset($d['periode']) || !isset($c['mensuel'])) if (!$c['variable'] || !isset($c['mensuel'])) $c['mensuel'] = round($c['montant'] / $c['periode'], 2);
    if (isset($d['jour'])) $c['jour'] = min(31, max(1, (int) $d['jour']));
    if (array_key_exists('souhait', $d)) $c['souhait'] = $d['souhait'] ? min(28, max(1, (int) $d['souhait'])) : null;
    if (array_key_exists('engagement', $d)) $c['engagement'] = tirelire_date($d['engagement']);
    if (isset($d['note'])) $c['note'] = tirelire_texte($d['note'], 400);
    if (isset($d['statut']) && in_array($d['statut'], ['actif', 'nouveau', 'arrete', 'ignore'], true)) $c['statut'] = $d['statut'];
    return $c;
}
