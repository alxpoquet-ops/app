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
echo $ko ? "\n$ko échec(s)\n" : "\ntout passe\n";
exit($ko ? 1 : 0);
