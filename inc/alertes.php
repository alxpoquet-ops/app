<?php
defined('ABSPATH') || exit;

/* Ce que l'appli voit toute seule, sans Claude. */
function tirelire_euros(float $v): string { return str_replace(',00', '', number_format($v, 2, ',', "\u{202f}")) . "\u{a0}€"; }

function tirelire_alertes(array $contrats, array $banque, string $jour): array {
    $l = [];
    $actifs = array_filter($contrats, fn($c) => in_array($c['statut'], ['actif', 'nouveau'], true));
    if ($banque['expiree']) $l[] = ['ton' => 'fort', 'texte' => 'L’autorisation de la banque a expiré. Renouvelle-la dans les réglages.', 'vers' => 'reglages'];
    elseif ($banque['fin'] && ($j = tirelire_jours($jour, $banque['fin'])) <= 14) $l[] = ['ton' => 'fort', 'texte' => 'L’autorisation de la banque se termine dans ' . max(0, $j) . ' jours. Renouvelle-la dans les réglages.', 'vers' => 'reglages'];
    if ($n = count(array_filter($actifs, fn($c) => $c['statut'] === 'nouveau'))) $l[] = ['ton' => 'doux', 'texte' => $n > 1 ? "$n prélèvements nouveaux à confirmer." : 'Un prélèvement nouveau à confirmer.', 'vers' => 'nouveaux'];
    foreach ($actifs as $c) {
        $h = $c['change'] ?? null;
        if ($h && $h['apres'] > $h['avant'] && tirelire_jours($h['date'], $jour) <= 90) $l[] = ['ton' => 'fort', 'texte' => "{$c['nom']} est passé de " . tirelire_euros($h['avant']) . ' à ' . tirelire_euros($h['apres']) . '.', 'contrat' => $c['id']];
        if (!empty($c['engagement']) && ($j = tirelire_jours($jour, $c['engagement'])) >= 0 && $j <= 45) $l[] = ['ton' => 'fort', 'texte' => "{$c['nom']} : fin d’engagement ou de promo dans $j jours. C’est le moment de comparer.", 'contrat' => $c['id']];
        if (!empty($c['absent'])) $l[] = ['ton' => 'doux', 'texte' => "{$c['nom']} : je ne le vois pas sur les comptes reliés. Toujours actif ?", 'contrat' => $c['id']];
    }
    $box = array_values(array_filter($actifs, fn($c) => $c['categorie'] === 'internet'));
    if (count($box) > 1) $l[] = ['ton' => 'fort', 'texte' => 'Deux abonnements internet sont payés en même temps : ' . implode(' et ', array_column($box, 'nom')) . '.', 'contrat' => $box[1]['id']];
    return $l;
}
