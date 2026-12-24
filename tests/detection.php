<?php
/* wp eval-file tests/detection.php : la reconnaissance des abonnements, sur des opérations inventées. */
$ko = 0;
$ok = function ($vrai, string $nom) use (&$ko) { if (!$vrai) $ko++; echo $vrai ? '  ok ' : '  KO ', $nom, "\n"; };
$ops = [];
$mettre = function (string $l, string $code, array $montants, int $jour, int $pas = 1, string $tiers = '') use (&$ops) {
    $n = count($montants);
    foreach ($montants as $i => $m) {
        $d = (new DateTime('2026-12-01'))->modify('-' . (($n - 1 - $i) * $pas) . ' months')->modify('+' . ($jour - 1 + $i % 2) . ' days')->format('Y-m-d');
        if ($d <= '2026-12-24') $ops[] = ['c' => 'x', 'd' => $d, 'm' => -$m, 'l' => $l . ' ' . (1000 + $i), 't' => $tiers, 'y' => tirelire_type($l, $code)];
    }
};
$mettre('PRLV SEPA GROUPAMA', '', array_fill(0, 12, 140.10), 5);
$mettre('PRLV SEPA GROUPAMA', '', array_fill(0, 12, 60.20), 5);
$mettre('PRLV FREE TELECOM', '', [39.99, 39.99, 39.99, 49.99, 49.99], 6);
$mettre('PRLV SEPA ALPIQ', '', [310.5, 250.2, 160.7, 90.1, 60.4, 50.2, 48.9, 70.3], 8);
$mettre('ECHEANCE PRET 12345', '', array_fill(0, 12, 800), 15);
$mettre('CB SPLIIIT', '', array_fill(0, 5, 6.24), 16);
$mettre('CB E LECLERC', '', [82.1, 45.3, 120.6, 33.2, 97.4, 61.8, 15.2], 3);
$mettre('CB BOULANGERIE', '', array_fill(0, 7, 4.5), 9);
for ($i = 0; $i < 60; $i++) $ops[] = ['c' => 'x', 'd' => gmdate('Y-m-d', strtotime('2026-12-20') - $i * 3 * 86400), 'm' => -(3 + $i % 9), 'l' => 'CB BOULANGERIE', 't' => '', 'y' => 'carte'];
$mettre('PRLV SEPA NETFLIX COM', '', array_fill(0, 5, 14.99), 12);
foreach ($ops as &$o) if (str_contains($o['l'], 'NETFLIX')) $o['d'] = (new DateTime($o['d']))->modify('-6 months')->format('Y-m-d');
unset($o);
$mettre('PRLV SEPA EAU DU PAYS', '', [80, 82, 81], 10, 3);
$ops[] = ['c' => 'x', 'd' => '2026-12-14', 'm' => -24.99, 'l' => 'PRLV SOSH', 't' => '', 'y' => 'prelevement'];
$ops[] = ['c' => 'x', 'd' => '2026-12-14', 'm' => 1700, 'l' => 'VIR SALAIRE', 't' => '', 'y' => 'virement'];

$flux = tirelire_flux($ops, '2026-12-24');
$de = fn($n) => array_values(array_filter($flux, fn($f) => str_contains(tirelire_normaliser($f['nom']), $n)));
$ok(count($de('GROUPAMA')) === 2, 'deux contrats chez le même assureur restent séparés');
$ok(count($de('FREE')) === 1 && ($de('FREE')[0]['change']['avant'] ?? 0) === 39.99 && $de('FREE')[0]['montant'] === 49.99, 'la hausse de la box est vue');
$ok(count($de('ALPIQ')) === 1 && $de('ALPIQ')[0]['variable'] && $de('ALPIQ')[0]['mensuel'] > 100, 'l’électricité est lissée');
$ok(($de('PRET')[0]['categorie'] ?? '') === 'pret', 'le prêt est reconnu');
$ok(count($de('SPLIIIT')) === 1, 'un abonnement par carte est reconnu');
$ok(!$de('LECLERC') && !$de('BOULANGERIE'), 'les courses ne sont pas des abonnements');
$ok(($de('EAU')[0]['periode'] ?? 0) === 3 && $de('EAU')[0]['mensuel'] === 27.0, 'une facture tous les trois mois');
$ok(($de('NETFLIX')[0]['actif'] ?? true) === false, 'Netflix est arrêté');
$ok(count($de('SOSH')) === 1, 'un tout nouveau prélèvement connu apparaît');

$c = fn($id, $nom, $m, $motif) => tirelire_contrat(['nom' => $nom, 'montant' => $m, 'jour' => 5, 'categorie' => 'assurance'], ['id' => $id, 'source' => 'releves', 'motifs' => [$motif]]) + [];
$l = tirelire_fusionner([$c('g1', 'Ma voiture', 138, 'GROUPAMA'), $c('g2', 'Ma maison', 61, 'GROUPAMA'), $c('z', 'Vieux contrat', 12, 'MACIF')], $flux, '2026-12-24');
$l2 = tirelire_fusionner([tirelire_contrat(['nom' => 'La maison', 'montant' => 800, 'jour' => 14, 'categorie' => 'pret'], ['id' => 'm', 'source' => 'releves', 'motifs' => ['AUTRE LIBELLE']])], $flux, '2026-12-24');
$ok(count(array_filter($l2, fn($x) => $x['montant'] === 800.0)) === 1 && $l2[0]['source'] === 'banque', 'un prêt au libellé différent n’est pas compté deux fois');
$i = array_column($l, null, 'id');
$ok($i['g1']['montant'] === 140.1 && $i['g2']['montant'] === 60.2 && $i['g1']['nom'] === 'Ma voiture', 'la banque met à jour les bons contrats, sans toucher aux noms');
$ok(!empty($i['z']['absent']), 'un contrat jamais prélevé est signalé');
$ok(!array_filter($l, fn($x) => $x['nom'] === 'Netflix'), 'un abonnement déjà fini n’est pas ajouté');
$ok(count(tirelire_fusionner($l, $flux, '2026-12-24')) === count($l), 'une seconde lecture ne crée pas de doublon');
$mettre2 = fn($l, $m, $d) => ['c' => 'x', 'd' => $d, 'm' => $m, 'l' => $l, 't' => '', 'y' => 'autre'];
$o2 = []; foreach (['2026-10-16', '2026-11-16', '2026-12-16'] as $d) { $o2[] = $mettre2('* COTISATION FORMULE CONFORT', -20.02, $d); $o2[] = $mettre2('*REMB COTIS FORMULE CONFORT', 9, $d); }
foreach ([['2026-10-08', 45.96], ['2026-11-08', 78.86], ['2026-12-08', 74.83]] as [$d, $m]) $o2[] = ['c' => 'x', 'd' => $d, 'm' => -$m, 'l' => 'PRLV ALPIQ', 't' => '', 'y' => 'prelevement'];
foreach (['2026-11-14', '2026-12-14'] as $d) $o2[] = ['c' => 'x', 'd' => $d, 'm' => -6.98, 'l' => 'PRLV SFR', 't' => '', 'y' => 'prelevement'];
$f2 = tirelire_flux($o2, '2026-12-24');
$l3 = [$c('f', 'Formule', 20.02, 'FORMULE CONFORT'), ['variable' => true, 'mensuel' => 130.0] + $c('e', 'Alpiq', 60, 'ALPIQ'), $c('s', 'SFR', 4.99, 'SFR')];
for ($k = 0; $k < 2; $k++) $l3 = tirelire_fusionner($l3, $f2, '2026-12-24');
$taxe = ['periode' => 12, 'dernier' => '2026-10-26', 'absent' => true] + $c('t', 'Taxe foncière', 405, 'DGFIP');
$ok(empty(tirelire_fusionner([$taxe], [], '2026-12-24')[0]['absent']) && !empty(tirelire_fusionner([$taxe], [], '2028-02-01')[0]['absent']), 'une taxe annuelle n’est réclamée qu’une fois son tour passé');
$l4 = $l3; $l4[2]['statut'] = 'arrete';
$ok(tirelire_fusionner($l4, $f2, '2026-12-24')[2]['statut'] === 'arrete', 'un abonnement rangé dans les arrêtés y reste');
$f4 = tirelire_flux([...$o2, ['c' => 'x', 'd' => '2027-01-14', 'm' => -6.98, 'l' => 'PRLV SFR', 't' => '', 'y' => 'prelevement']], '2027-01-15');
$ok(tirelire_fusionner($l4, $f4, '2027-01-15')[2]['statut'] === 'actif', 'mais il revient s’il est prélevé de nouveau');
$i = array_column($l3, null, 'id');
$ok(count($l3) === 3 && $i['f']['montant'] === 11.02, 'le remboursement mensuel est déduit');
$ok($i['e']['mensuel'] === 130.0 && $i['e']['montant'] === 74.83, 'trois mois d’électricité n’effacent pas la moyenne de l’année');
$ok(($i['s']['change']['avant'] ?? 0) === 4.99 && $i['s']['montant'] === 6.98, 'une hausse entre deux lectures reste signalée');
echo $ko ? "\n$ko échec(s)\n" : "\ntout passe\n";
exit($ko ? 1 : 0);
