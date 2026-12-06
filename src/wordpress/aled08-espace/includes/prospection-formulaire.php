<?php
/**
 * Les Minis Monstres : la prospection par les formulaires de contact (Alex, 30 novembre 2026 : « mets en place les formulaires ;
 * en contrepartie des mails pas envoyés, on va faire énormément de demandes par formulaires directs »).
 *
 * Pourquoi : un message laissé dans le formulaire « Contactez-nous » du site d'une entreprise part de SON site vers SA boîte.
 * Rien ne passe par nos serveurs d'envoi : o2switch n'envoie rien, et ne risque rien.
 *
 *  - Le poste « formulaire » (GET /aled08/v1/atelier/poste?agent=formulaire) donne les entreprises vérifiées qui ont un site,
 *    un de chaque pays à tour de rôle (France, Belgique, Luxembourg), seulement quand la vidéo de leur métier est prête.
 *  - L'agent écrit la phrase vraie, puis POST /aled08/v1/atelier/prospect { faire: formulaire_preparer, prospect, phrase } :
 *    le site rend le message complet (vidéo, offre, code, nom de domaine libre, désinscription), le nom et l'adresse à mettre.
 *  - L'agent remplit le formulaire, puis { faire: formulaire_fait, prospect, resultat: envoye | captcha | pas_de_formulaire |
 *    refuse | erreur, url }. Envoyé : l'entreprise est « écrite » (une seule fois, pas de relance). Sinon : elle reste pour le
 *    mail, comme avant.
 *  - Jamais de captcha contourné, jamais un formulaire qui dit refuser les sollicitations, jamais deux messages à la même
 *    entreprise. Même offre et mêmes garde-fous que les mails (Belgique et Luxembourg : sociétés seulement).
 */
defined('ABSPATH') || exit;

function aled08e_pxf_on() { return get_option('aled08_pxf_on', '1') === '1'; }
function aled08e_pxf_max_jour() { return max(0, min(1000, (int) get_option('aled08_pxf_max_jour', 800))); } // Alex, 30 novembre 2026 : 800 par jour
function aled08e_pxf_faits_aujourdhui() { $c = aled08e_px_stats_sur(1); return (int) ($c['formulaires'] ?? 0); }
/* Des heures polies : de 7 h à 21 h, heure de Paris, tous les jours */
function aled08e_pxf_heure_ok() { $h = (int) wp_date('G'); return $h >= 7 && $h < 21; }
/* Un prospect qui attend encore sa chance par formulaire (le Facteur ne lui écrit pas pendant 2 jours) */
function aled08e_pxf_reserve($p) {
    if (!aled08e_pxf_on() || trim((string) ($p['site_actuel'] ?? '')) === '') return false;
    $id = (int) ($p['prospect'] ?? 0);
    if ((string) aled08e_px_meta($id, 'formulaire_statut', '') !== '') return false;
    // le site a déjà vu un captcha ou aucun formulaire : pas la peine d'attendre, elle part au mail (1er décembre 2026)
    if (in_array((string) aled08e_px_meta($id, 'formulaire_precheck', ''), ['captcha', 'aucun'], true)) return false;
    return (int) get_post_time('U', true, $id) > time() - 2 * DAY_IN_SECONDS;
}

/* L'adresse de réponse de ce prospect : une des 4 adresses des domaines, à tour de rôle, gardée sur sa fiche */
function aled08e_pxf_adresse($id) {
    $a = sanitize_email((string) aled08e_px_meta((int) $id, 'formulaire_adresse', ''));
    if (is_email($a)) return $a;
    $l = aled08e_px_adresses_formulaire();
    $a = $l[(int) $id % count($l)];
    aled08e_px_set((int) $id, 'formulaire_adresse', $a);
    return $a;
}

/* Le message du formulaire, en texte simple (pas de HTML), court */
function aled08e_pxf_message($p, $phrase, $code, $fin) {
    $id = (int) $p['prospect'];
    $l = aled08e_px_liens($id);
    $nom = (string) $p['entreprise'];
    $prix = aled08e_px_prix();
    $r = aled08e_px_remise();
    $tel = aled08e_px_telephone();
    $dom = (string) ($p['domaine_libre'] ?? '');
    if ($dom !== '' && function_exists('aled08e_px_domaine_fidele') && !aled08e_px_domaine_fidele($dom, $nom)) $dom = '';
    $dom2 = $dom !== '' && function_exists('aled08e_px_domaine_com') ? aled08e_px_domaine_com($dom) : '';
    // le message familial (Alex, 1er décembre 2026) : qui nous sommes, notre envie, la réduction, et la maquette sur demande
    $t = "Bonjour,\n\n" . trim($phrase) . "\n\n";
    $t .= 'Nous, c’est Les Minis Monstres : une toute petite équipe des Ardennes. On a créé les Minis Monstres pour que tout le monde puisse être visible sur internet, de l’artisan du coin à la petite association. Pour nous, être trouvé quand quelqu’un vous cherche, c’est super important.' . "\n\n";
    $t .= 'On vient de se lancer et on a envie de se faire connaître : c’est pour ça qu’on fait une réduction de lancement à nos premiers clients.';
    if ($r > 0 && $code !== '') $t .= ' Pour ' . $nom . ' : -' . $r . ' % sur la création de votre site, soit ' . aled08e_euro_txt($prix['reduit']) . ', avec le code ' . $code . ', jusqu’au ' . wp_date('j F Y', $fin) . ' (possibilité de fractionner en 4 fois).';
    elseif (function_exists('aled08e_px_lancement') && ($lanc = aled08e_px_lancement())) $t .= ' Notre prix de lancement : ' . aled08e_euro_txt($prix['prix']) . ' la création de votre site (possibilité de fractionner en 4 fois), jusqu’au ' . $lanc['jusquau'] . '.';
    $t .= "\n\n" . 'Et si on vous préparait une maquette ? Avec un visuel, c’est tellement plus facile de se projeter. Si vous voulez, on prend 24 à 48 heures pour vous préparer la maquette de la page d’accueil de votre site. C’est gratuit et sans engagement.' . "\n";
    $t .= 'Pour dire oui, un clic : ' . (function_exists('aled08e_pxm_lien_oui') ? aled08e_pxm_lien_oui($id) : $l['site']) . "\n";
    $t .= 'Ou écrivez-nous à ' . aled08e_pxf_adresse($id) . ($tel !== '' ? ', ou appelez-nous au ' . $tel : '') . ".\n\n";
    $t .= 'Nos sites déjà en ligne : ' . $l['realisations'] . "\n\n";
    $t .= "À très vite,\nLa bande des Minis Monstres\n\n";
    $t .= 'Vous préférez ne plus avoir de nos nouvelles ? Un clic suffit : ' . $l['stop'];
    return $t;
}

/* Le message « transfert » (Alex, 30 novembre 2026 : « propose notre hébergement… on trouve déjà un beau site ») : pour une
   entreprise dont le site WordPress est déjà réussi, on ne propose pas un nouveau site, mais de l'héberger et de le suivre.
   Éteint tant que le transfert n'a pas réussi sur un vrai site (option aled08_transfert_on, mise à 1 par Alex) :
   on n'envoie pas une offre qu'on ne pourrait pas honorer. */
function aled08e_pxf_transfert_on() { return get_option('aled08_transfert_on', '0') === '1' && aled08e_type('transfert'); }
function aled08e_pxf_message_transfert($p, $phrase) {
    $id = (int) $p['prospect'];
    $l = aled08e_px_liens($id);
    $trf = aled08e_type('transfert');
    $mini = aled08e_forfait('base');
    $tel = aled08e_px_telephone();
    $t = "Bonjour,\n\n" . trim($phrase) . "\n\n";
    $t .= 'Nous sommes Les Minis Monstres, une petite équipe des Ardennes qui s’occupe des sites internet des artisans, des commerçants et des associations. Votre site est fait avec WordPress : nous pouvons le transférer chez nous tel qu’il est, sans rien changer, pour ' . aled08e_euro_txt($trf['price']) . ' une fois.' . "\n\n";
    $t .= 'Ensuite, ' . aled08e_euro_txt($mini['month']) . ' par mois, sans engagement : l’hébergement, les sauvegardes, la sécurité, les mises à jour, et une équipe qui répond quand vous voulez changer quelque chose. Votre site reste en ligne pendant le transfert, et vos boîtes e-mail ne bougent pas.' . "\n\n";
    $t .= 'Tout est expliqué ici : ' . home_url('/transfert-de-site/') . "\n";
    $t .= 'Pour nous répondre : ' . aled08e_pxf_adresse($id) . ($tel !== '' ? ' ou ' . $tel : '') . "\n\n";
    $t .= "La bande des Minis Monstres\n\n";
    $t .= 'Vous préférez ne plus avoir de nos nouvelles ? Un clic suffit : ' . $l['stop'];
    return $t;
}

/* Le téléphone au format international (+33 6 …), pour les formulaires qui refusent le format français */
function aled08e_pxf_tel_inter() {
    $t = preg_replace('/[^0-9+]/', '', (string) aled08e_px_telephone());
    if (preg_match('/^0([1-9]\d{8})$/', $t, $m)) return '+33 ' . $m[1][0] . ' ' . implode(' ', str_split(substr($m[1], 1), 2));
    return (string) aled08e_px_telephone();
}
/* Les deux actions, appelées par la route /aled08/v1/atelier/prospect (aled08e_px_faire) */
function aled08e_pxf_faire($id, $p, $d, $faire) {
    $err = function ($msg, $st = 409) { return new WP_Error('aled08_pxf', $msg, ['status' => $st]); };
    if (!aled08e_pxf_on()) return $err('Les formulaires de contact sont éteints (option aled08_pxf_on).', 403);
    if (!aled08e_px_active()) return $err('La prospection est éteinte : rien n’est envoyé.', 403);
    if (!aled08e_px_site_pret()) return $err('Le site ou les ventes ne sont pas ouverts : on n’envoie pas une offre qu’on ne pourrait pas honorer.', 409);
    if (aled08e_px_oppose($p['email'], $p['siren'])) return $err('Cette entreprise est sur la liste d’opposition : on ne la contacte jamais.');
    if ($p['etat'] !== 'a_ecrire') return $err('On ne contacte qu’une entreprise « a_ecrire » (elle est « ' . $p['etat'] . ' »).');
    if (trim((string) $p['site_actuel']) === '') return $err('Pas de site connu pour cette entreprise : elle reste pour le mail.');
    $statut = (string) aled08e_px_meta($id, 'formulaire_statut', '');
    if ($statut === 'envoye') return $err('Déjà contactée par formulaire : jamais deux fois.');

    if ($faire === 'formulaire_preparer') {
        if (!aled08e_pxf_heure_ok()) return $err('Les formulaires se remplissent de 7 h à 21 h, heure de Paris.');
        if (aled08e_pxf_faits_aujourdhui() >= aled08e_pxf_max_jour()) return $err('Plafond du jour atteint pour les formulaires. La suite demain.', 429);
        $transfert = sanitize_key((string) ($d['offre'] ?? '')) === 'transfert';
        if ($transfert && !aled08e_pxf_transfert_on()) return $err('L’offre de transfert n’est pas encore ouverte (option aled08_transfert_on) : écrivez le message habituel, sans « offre ».', 409);
        // le message familial n'a pas de vidéo (Alex, 1er décembre 2026) : la maquette type de son métier sera prête avant qu'on la lui envoie
        if (!$transfert && function_exists('aled08e_mq_pour') && aled08e_mq_pour((string) $p['metier']) === '') aled08e_mq_attente_noter($id, (string) $p['metier']);
        $phrase = aled08e_px_texte($d['phrase'] ?? '', 400);
        if (mb_strlen($phrase) < 40) return $err('La phrase vraie manque (40 à 400 caractères) : ce que vous avez constaté sur cette entreprise.', 400);
        if (($x = aled08e_px_interdits($phrase)) !== '') return $err('Phrase refusée : ' . $x . '.', 400);
        if ($transfert) {
            $texte = aled08e_pxf_message_transfert($p, $phrase);
            aled08e_px_set($id, 'formulaire_texte', $texte);
            aled08e_px_set($id, 'formulaire_phrase', $phrase);
            aled08e_px_set($id, 'formulaire_offre', 'transfert');
            return new WP_REST_Response(['ok' => true, 'offre' => 'transfert', 'a_remplir' => [
                'nom' => 'La bande des Minis Monstres', 'prenom' => 'Les Minis Monstres', 'entreprise' => 'Les Minis Monstres',
                'email' => aled08e_pxf_adresse($id), 'telephone' => aled08e_px_telephone(), 'objet' => 'L’hébergement de votre site, ' . $p['entreprise'],
                'message' => $texte,
            ], 'consignes' => 'Remplissez seulement les champs du formulaire avec ces valeurs (laissez vides les champs facultatifs que nous n’avons pas). Ne cochez jamais une case d’inscription à une lettre d’information. Captcha, ou formulaire qui refuse les sollicitations : n’envoyez rien.'], 200);
        }
        // la remise et le code, comme pour un premier mail (le test des remises)
        if (!aled08e_px_meta($id, 'remise', 0) && ($arms = aled08e_px_remises_test())) aled08e_px_set($id, 'remise', $arms[random_int(0, count($arms) - 1)]);
        $GLOBALS['aled08e_px_remise_force'] = aled08e_px_remise_de($id);
        $code = $p['code'] ?: (aled08e_px_remise() > 0 ? aled08e_px_code_nouveau() : '');
        if ($code !== '') aled08e_px_set($id, 'code', $code);
        $fin = time() + aled08e_px_offre()['jours'] * DAY_IN_SECONDS;
        $texte = aled08e_pxf_message($p, $phrase, $code, $fin);
        unset($GLOBALS['aled08e_px_remise_force']);
        aled08e_px_set($id, 'formulaire_texte', $texte);
        aled08e_px_set($id, 'formulaire_phrase', $phrase);
        return new WP_REST_Response(['ok' => true, 'a_remplir' => [
            'nom' => 'La bande des Minis Monstres', 'prenom' => 'Les Minis Monstres', 'entreprise' => 'Les Minis Monstres',
            'email' => aled08e_pxf_adresse($id), 'telephone' => aled08e_px_telephone(), 'telephone_international' => aled08e_pxf_tel_inter(), 'objet' => 'Un site internet pour ' . $p['entreprise'],
            'message' => $texte,
        ], 'consignes' => 'Remplissez seulement les champs du formulaire avec ces valeurs (laissez vides les champs facultatifs que nous n’avons pas). Ne cochez jamais une case d’inscription à une lettre d’information. Captcha, ou formulaire qui refuse les sollicitations commerciales : n’envoyez rien et répondez « captcha » ou « refuse ». Ensuite : faire = formulaire_fait.'], 200);
    }

    // formulaire_fait
    $res = sanitize_key((string) ($d['resultat'] ?? ''));
    if (!in_array($res, ['envoye', 'incertain', 'captcha', 'pas_de_formulaire', 'refuse', 'erreur'], true)) return $err('resultat : envoye, incertain, captcha, pas_de_formulaire, refuse ou erreur.', 400);
    $url = esc_url_raw((string) ($d['url'] ?? ''));
    $texte = (string) aled08e_px_meta($id, 'formulaire_texte', '');
    if (in_array($res, ['envoye', 'incertain'], true) && $texte === '') return $err('Préparez d’abord le message (faire = formulaire_preparer).');
    aled08e_px_set($id, 'formulaire_statut', $res);
    aled08e_px_set($id, 'formulaire_le', time());
    if ($url !== '') aled08e_px_set($id, 'formulaire_url', $url);
    if (!in_array($res, ['envoye', 'incertain'], true)) {
        aled08e_px_stat('formulaires_sautes');
        aled08e_px_journal($id, 'Formulaire de contact : ' . ['captcha' => 'captcha, rien envoyé', 'pas_de_formulaire' => 'pas de formulaire trouvé', 'refuse' => 'le formulaire refuse les sollicitations, rien envoyé', 'erreur' => 'le formulaire n’a pas marché'][$res] . ($url !== '' ? ' (' . $url . ')' : '') . '. L’entreprise reste pour le mail.');
        return new WP_REST_Response(['ok' => true, 'etat' => 'a_ecrire', 'message' => 'Noté. Elle reste pour le mail.'], 200);
    }
    aled08e_px_set($id, 'envoye_le', time());
    aled08e_px_set($id, 'canal', 'formulaire');
    aled08e_px_set($id, 'variante', aled08e_px_meta($id, 'formulaire_offre', '') === 'transfert' ? 'T' : 'G'); // G : le message familial (1er décembre 2026)
    aled08e_px_set($id, 'sujet', 'Formulaire de contact');
    aled08e_px_set($id, 'contenu', $texte);
    update_post_meta($id, '_aled08_px_etat', 'envoye');
    aled08e_px_stat('formulaires');
    delete_transient('aled08e_px_appr');
    if ($res === 'incertain') aled08e_px_stat('formulaires_incertains');
    aled08e_px_journal($id, ($res === 'incertain' ? 'Message envoyé dans son formulaire de contact, sans confirmation claire : on le compte comme contactée (pas de mail en plus)' : 'Message laissé dans son formulaire de contact') . ($url !== '' ? ' (' . $url . ')' : '') . '. Pas de relance.');
    return new WP_REST_Response(['ok' => true, 'etat' => 'envoye', 'faits_aujourdhui' => aled08e_pxf_faits_aujourdhui(), 'plafond' => aled08e_pxf_max_jour()], 200);
}

/* Le poste de l'agent « formulaire » */
function aled08e_pxf_poste() {
    $out = ['agent' => 'formulaire'];
    $pourquoi = '';
    if (!aled08e_pxf_on()) $pourquoi = 'Les formulaires de contact sont éteints.';
    elseif (!aled08e_px_active() || !aled08e_px_site_pret()) $pourquoi = 'La prospection est éteinte, ou le site et les ventes sont fermés.';
    elseif (!aled08e_pxf_heure_ok()) $pourquoi = 'Hors des heures (7 h à 21 h).';
    $restant = max(0, aled08e_pxf_max_jour() - aled08e_pxf_faits_aujourdhui());
    if ($pourquoi === '' && $restant <= 0) $pourquoi = 'Plafond du jour atteint pour les formulaires.';
    $liste = [];
    if ($pourquoi === '') {
        $liste = aled08e_px_lots_verrou(function () use ($restant) {
        $liste = [];
        $parPays = ['FR' => [], 'BE' => [], 'LU' => []];
        foreach (aled08e_px_liste(['etat' => ['a_ecrire'], 'limite' => 600, 'sans_lot' => true, 'meta_key' => '_aled08_px_note', 'order' => 'DESC']) as $p) {
            if (trim((string) $p['site_actuel']) === '' || (string) aled08e_px_meta($p['prospect'], 'formulaire_statut', '') !== '') continue;
            // le pré-contrôle du site (1er décembre 2026) : un captcha ou pas de formulaire, l'agent n'y va pas
            $pre = (string) aled08e_px_meta($p['prospect'], 'formulaire_precheck', '');
            if ($pre === 'captcha') continue;
            if ($pre === 'aucun' && is_email((string) $p['email'])) continue; // elle a un e-mail : le mail suffit
            if (function_exists('aled08e_px_en_file') && aled08e_px_en_file($p['prospect'])) continue;
            // plus de vidéo à attendre : le message familial n'en a pas (1er décembre 2026)
            $parPays[aled08e_px_pays((string) ($p['departement'] ?? ''))][] = ['prospect' => $p['prospect'], 'entreprise' => $p['entreprise'], 'metier' => $p['metier'], 'ville' => $p['ville'],
                'pays' => aled08e_px_pays((string) ($p['departement'] ?? '')), 'site_actuel' => $p['site_actuel'], 'raisons' => $p['raisons'], 'constat' => $p['constat'], 'site_constat' => $p['site_constat'] ?? null, 'pre_controle' => $pre !== '' ? $pre : 'pas_encore', 'page_du_formulaire' => (string) aled08e_px_meta($p['prospect'], 'formulaire_precheck_page', '')];
        }
        $rang = function ($x) { $v = (string) aled08e_px_meta($x['prospect'], 'formulaire_precheck', ''); return $v === 'ok' ? 0 : ($v === 'wix' ? 2 : ($v === 'aucun' ? 3 : 1)); };
        foreach ($parPays as $pp => $lx) { usort($lx, function ($a, $b) use ($rang) { return $rang($a) <=> $rang($b); }); $parPays[$pp] = $lx; }
        // un lot réservé pour ce sous-agent (?lot=N, 50 au plus ; 40 sans précision) : les autres sous-agents ne le reçoivent pas
        $lot = (int) ($GLOBALS['aled08e_px_lot'] ?? 0);
        $n = min($lot > 0 ? $lot : 40, $restant);
        while (count($liste) < $n && ($parPays['FR'] || $parPays['BE'] || $parPays['LU'])) foreach (['FR', 'BE', 'LU'] as $pp) if ($parPays[$pp] && count($liste) < $n) $liste[] = array_shift($parPays[$pp]);
        foreach ($liste as $x) update_post_meta((int) $x['prospect'], '_aled08_px_lot', time());
        return $liste;
        });
        if (!$liste) $pourquoi = 'Aucune entreprise avec un site à contacter pour l’instant.';
    }
    $out['travail'] = ['a_contacter' => $liste, 'restant_aujourdhui' => $restant, 'faits_aujourdhui' => aled08e_pxf_faits_aujourdhui(), 'offre_transfert' => (bool) aled08e_pxf_transfert_on()];
    $out['rien_a_faire'] = $pourquoi !== '';
    if ($pourquoi !== '') $out['pourquoi'] = $pourquoi;
    else $out['fiche_de_poste'] = aled08e_regles_texte('agent-formulaire');
    return $out;
}

/* Le poste « verification » : un lot de nouveaux prospects à vérifier, réservé pour un sous-agent (Alex, 30 novembre 2026) */
function aled08e_pxf_poste_verification() {
    $out = ['agent' => 'verification'];
    if (!aled08e_px_active()) return $out + ['rien_a_faire' => true, 'pourquoi' => 'La prospection est éteinte.'];
    $lot = (int) ($GLOBALS['aled08e_px_lot'] ?? 0); $lot = $lot > 0 ? $lot : 30;
    $l = aled08e_px_lots_verrou(function () use ($lot) {
        $l = aled08e_px_liste(['etat' => ['nouveau'], 'limite' => $lot, 'sans_lot' => true, 'orderby' => 'date', 'order' => 'ASC', 'avec_email' => aled08e_px_mail_seul()]);
        foreach ($l as $p) update_post_meta((int) $p['prospect'], '_aled08_px_lot', time());
        return $l;
    });
    if (!$l) return $out + ['rien_a_faire' => true, 'pourquoi' => 'Rien à vérifier.'];
    return $out + ['rien_a_faire' => false, 'travail' => ['a_verifier' => $l], 'fiche_de_poste' => aled08e_regles_texte('agent-facteur'), 'consigne' => 'Vérifie seulement ces entreprises (retenir ou écarter), comme le dit la fiche du Facteur, partie « vérifier ». Ne leur écris pas : ' . (aled08e_px_mail_seul() ? 'les mails viennent après.' : 'les formulaires et les mails viennent après.')];
}
/* Plusieurs zones de recherche distinctes, une par sous-agent du Repéreur (pays en rotation, métiers pas faits depuis 120 jours) */
function aled08e_pxf_zones($n) {
    $t = aled08e_px_tournee(); $metiers = aled08e_px_metiers_tournee(); $limite = time() - 120 * DAY_IN_SECONDS;
    if (!$metiers) return [];
    $pays = get_option('aled08_px_etranger_on', 1) ? ['FR', 'BE', 'FR', 'BE', 'LU'] : ['FR']; // le Luxembourg autant que possible (1er décembre 2026)
    $deps = ['FR' => aled08e_px_departements(), 'BE' => ['BE'], 'LU' => ['LU']];
    $out = []; $pris = []; $i = (int) get_option('aled08_prospection_tour', 0);
    for ($k = 0; count($out) < $n && $k < 60; $k++) {
        $pp = $pays[($i + $k) % count($pays)];
        foreach ($deps[$pp] as $dep) {
            $trouve = false;
            foreach ($metiers as $slug => $m) {
                if (isset($pris[$dep . '|' . $slug]) || (int) ($t[$dep . '|' . $slug] ?? 0) > $limite) continue;
                $pris[$dep . '|' . $slug] = 1;
                $out[] = ['departement' => $dep, 'metier' => ['slug' => $slug, 'nom' => (string) $m['nom'], 'qui' => (string) $m['qui']] + (!empty($m['naf']) ? ['naf' => $m['naf']] : [])];
                $trouve = true; break;
            }
            if ($trouve) break;
        }
    }
    return $out;
}

/* La ligne du bilan du soir */
function aled08e_pxf_bilan_ligne() {
    $c = aled08e_px_stats_sur(1);
    $pc = '';
    $n = (int) ($c['precheck_ok'] ?? 0) + (int) ($c['precheck_captcha'] ?? 0) + (int) ($c['precheck_aucun'] ?? 0) + (int) ($c['precheck_wix'] ?? 0);
    if ($n) $pc = ' Pré-contrôle du site aujourd’hui : ' . (int) ($c['precheck_ok'] ?? 0) . ' formulaires utilisables, ' . (int) ($c['precheck_captcha'] ?? 0) . ' avec captcha, ' . (int) ($c['precheck_aucun'] ?? 0) . ' sans formulaire vu, ' . (int) ($c['precheck_wix'] ?? 0) . ' Wix.';
    return '- Formulaires de contact : ' . (int) ($c['formulaires'] ?? 0) . ' messages laissés aujourd’hui (plafond ' . aled08e_pxf_max_jour() . '), ' . (int) ($c['formulaires_sautes'] ?? 0) . ' sautés (captcha, pas de formulaire, refus des sollicitations).' . $pc;
}

/* Une fois (Alex, 1er décembre 2026 : « fais les quatre ») : les entreprises écartées avec l'ancienne règle reviennent au Facteur.
 *  - une note de 40 à 59 (le seuil passe de 60 à 40) ;
 *  - un site connu, mais écartée parce qu'il n'y avait pas d'e-mail, ou parce que son site semblait correct : son formulaire de
 *    contact reçoit le message familial (ou le transfert, pour un beau site WordPress).
 * Jamais une désinscrite, une entreprise de la liste d'opposition, ni une écartée pour une autre raison (40 km, pas de société…). */
add_action('init', function () {
    if (get_option('aled08_px_reprise_ecartes') !== 'fait1' && !wp_next_scheduled('aled08e_px_reprise_ecartes')) wp_schedule_single_event(time() + 90, 'aled08e_px_reprise_ecartes');
}, 47);
add_action('aled08e_px_reprise_ecartes', 'aled08e_px_reprendre_ecartes');
function aled08e_px_reprendre_ecartes() {
    $ids = get_posts(['post_type' => ALED08E_CPT_PROSPECT, 'post_status' => 'private', 'numberposts' => 3000, 'fields' => 'ids', 'suppress_filters' => true,
        'meta_query' => [['key' => '_aled08_px_etat', 'value' => 'ecarte']]]);
    $n = 0;
    foreach ($ids as $id) {
        $raison = (string) aled08e_px_meta($id, 'ecarte_raison', '');
        $note = (int) aled08e_px_meta($id, 'note', 0);
        $site = trim((string) aled08e_px_meta($id, 'site_actuel', ''));
        $parNote = preg_match('/^Note \d+ sur 100/u', $raison) && $note >= ALED08E_PX_NOTE_MIN;
        $parSite = $site !== '' && preg_match('/e-mail|email|adresse électronique|site correct|doute sur le site|déjà un site|site existe/iu', $raison)
            && !preg_match('/40 ?km|opposition|désinscri|particulier|franchise|chaîne|personnelle|BCE|RCS|SIREN|fermé|radié|cessé/iu', $raison);
        if (!$parNote && !$parSite) continue;
        if (aled08e_px_oppose((string) aled08e_px_meta($id, 'email', ''), (string) aled08e_px_meta($id, 'siren', ''))) continue;
        aled08e_px_set($id, 'etat', 'nouveau');
        aled08e_px_set($id, 'ecarte_avant', $raison);
        delete_post_meta($id, '_aled08_px_ecarte_raison');
        aled08e_px_journal($id, 'Reprise le 1er décembre 2026 (nouvelles règles : note minimale 40, entreprises avec un site gardées pour leur formulaire de contact). Écartée avant : ' . $raison);
        $n++;
    }
    update_option('aled08_px_reprise_ecartes', 'fait1', false);
    update_option('aled08_px_reprise_ecartes_n', $n, false);
    return $n;
}

/* ====================================================================== le pré-contrôle des formulaires (1er décembre 2026)
 * Alex : « fais tout pour au mieux ». Sur 224 formulaires tentés, 197 ont été sautés (captcha, pas de formulaire, champ impossible).
 * Avant d'envoyer l'agent, le site regarde lui-même, par une simple lecture de la page (comme un navigateur, sans rien remplir) :
 * l'accueil et une ou deux pages de contact. Il note sur la fiche « formulaire_precheck » :
 *  - ok : un formulaire avec un champ de message, sans captcha visible dans la page ;
 *  - captcha : reCAPTCHA, hCaptcha, Turnstile ou question anti-robot dans la page du formulaire ;
 *  - aucun : pages lues, aucun formulaire de message ;
 *  - wix : site Wix (formulaire chargé par script, souvent une fenêtre anti-robot au clic) ;
 *  - inconnu : site injoignable ou lecture impossible.
 * captcha : l'agent des formulaires n'y va pas ; avec un e-mail, elle part tout de suite au mail ; sans e-mail, elle est écartée
 * (on ne peut pas la joindre honnêtement). aucun : avec un e-mail, le mail ; sans e-mail, l'agent essaie quand même, en dernier. Toutes les 5 minutes, 6 fiches au plus. */
add_action('init', function () {
    if (!wp_doing_ajax() && !wp_next_scheduled('aled08_pxf_precheck')) wp_schedule_event(time() + 180, 'aled08_5min', 'aled08_pxf_precheck');
}, 24);
add_action('aled08_pxf_precheck', 'aled08e_pxf_precheck_tick');
function aled08e_pxf_precheck_tick($n = 6) {
    if (!aled08e_pxf_on()) return [];
    if (get_transient('aled08_pxf_precheck_verrou')) return [];
    set_transient('aled08_pxf_precheck_verrou', 1, 4 * MINUTE_IN_SECONDS);
    $ids = get_posts(['post_type' => ALED08E_CPT_PROSPECT, 'post_status' => 'private', 'numberposts' => (int) $n, 'fields' => 'ids', 'suppress_filters' => true,
        'orderby' => 'ID', 'order' => 'DESC',
        'meta_query' => [['key' => '_aled08_px_etat', 'value' => ['nouveau', 'a_ecrire'], 'compare' => 'IN'], ['key' => '_aled08_px_site_actuel', 'value' => '', 'compare' => '!='],
            ['key' => '_aled08_px_formulaire_precheck', 'compare' => 'NOT EXISTS']]]);
    $out = [];
    foreach ($ids as $id) $out[$id] = aled08e_pxf_precheck((int) $id);
    delete_transient('aled08_pxf_precheck_verrou');
    return $out;
}
function aled08e_pxf_lire($url) {
    $r = wp_remote_get($url, ['timeout' => 7, 'redirection' => 3, 'limit_response_size' => 1500000, 'sslverify' => false,
        'user-agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
        'headers' => ['Accept-Language' => 'fr-FR,fr;q=0.9']]);
    if (is_wp_error($r) || (int) wp_remote_retrieve_response_code($r) >= 400) return null;
    return (string) wp_remote_retrieve_body($r);
}
function aled08e_pxf_precheck($id) {
    $site = esc_url_raw((string) aled08e_px_meta($id, 'site_actuel', ''));
    if ($site === '') return '';
    $hote = strtolower((string) wp_parse_url($site, PHP_URL_HOST));
    $accueil = aled08e_pxf_lire($site);
    if ($accueil === null) { aled08e_px_set($id, 'formulaire_precheck', 'inconnu'); return 'inconnu'; }
    $wix = (bool) preg_match('/static\.wixstatic\.com|wix\.com\/|X-Wix|_wixCssImports|wix-warmup-data/i', $accueil);
    // les pages de contact : liens du même site dont l'adresse ou le texte parle de contact, de devis, de nous écrire
    $pages = [$site => $accueil];
    if (preg_match_all('#<a\b[^>]*href\s*=\s*["\']([^"\']+)["\'][^>]*>(.*?)</a>#is', $accueil, $m, PREG_SET_ORDER)) {
        foreach ($m as $a) {
            if (count($pages) >= 3) break;
            $txt = strtolower(remove_accents(wp_strip_all_tags($a[2])));
            if (!preg_match('/contact|devis|nous ecrire|ecrivez|joindre|rendez-vous|kontakt/', strtolower(remove_accents($a[1])) . ' ' . $txt)) continue;
            $lien = preg_replace('/\#.*$/', '', $a[1]); // « /formules#devis » : la page, sans l'ancre ; « #contact » : la page d'accueil, déjà lue
            if ($lien === '') continue;
            $u = WP_Http::make_absolute_url($lien, $site);
            $h = strtolower((string) wp_parse_url($u, PHP_URL_HOST));
            if ($u === '' || preg_replace('/^www\./', '', $h) !== preg_replace('/^www\./', '', $hote) || isset($pages[$u]) || preg_match('/^mailto:|^tel:/i', $a[1])) continue;
            $b = aled08e_pxf_lire($u);
            if ($b !== null) $pages[$u] = $b;
        }
    }
    $captcha = false; $form = false; $ou = '';
    foreach ($pages as $u => $h) {
        // un formulaire de message : une zone de texte (pas la recherche du site, ni l'inscription à une lettre d'information)
        $f = false;
        if (preg_match_all('#<form\b.*?</form>#is', $h, $fs)) foreach ($fs[0] as $x) {
            if (preg_match('/role\s*=\s*["\']search|name\s*=\s*["\']s["\']|type\s*=\s*["\']search/i', $x) && !preg_match('/<textarea/i', $x)) continue;
            if (preg_match('/<textarea/i', $x)) { $f = true; break; } // une zone de message (un champ e-mail seul, c'est une lettre d'information)
        }
        // les formulaires chargés par script (Contact Form 7, WPForms, Gravity, Elementor, Jotform…) se repèrent aussi à leur marque
        if (!$f && preg_match('/wpcf7-form|wpforms-form|gform_wrapper|jotform\.com|typeform\.com/i', $h)) $f = true;
        if (!$f) continue;
        $form = true; $ou = $u;
        if (preg_match('/g-recaptcha|recaptcha\/api\.js|grecaptcha|hcaptcha|h-captcha|cf-turnstile|challenges\.cloudflare\.com\/turnstile|friendlycaptcha|frc-captcha|captcha_code|securimage|really-simple-captcha|cf7-math|wpcf7-quiz|antispam-question|mathcaptcha/i', $h)) $captcha = true;
        else { $captcha = false; break; } // un formulaire sans captcha suffit
    }
    // rien vu dans le code des pages, mais un formulaire peut être dans un cadre (Webforce, Jotform, Google Forms…) ou construit par
    // un script après le chargement : alors « inconnu », l'agent ira voir avec son navigateur (1er décembre 2026)
    $peutEtre = false;
    if (!$form) foreach ($pages as $h) {
        $texte = trim(preg_replace('/\s+/', ' ', wp_strip_all_tags(preg_replace('#<(script|style|noscript)\b.*?</\1>#is', ' ', $h))));
        if (preg_match('#<iframe\b[^>]*src\s*=\s*["\'][^"\']*(form|jotform|typeform|tally\.so|webforce|hubspot|wufoo|cognito|calendly)#i', $h)
            || preg_match('/id\s*=\s*["\'](root|app|__next|__nuxt)["\']|__NEXT_DATA__|data-reactroot|ng-version|window\.__NUXT__/i', $h)
            || mb_strlen($texte) < 400) { $peutEtre = true; break; }
    }
    $res = $form ? ($captcha ? 'captcha' : 'ok') : ($wix ? 'wix' : ($peutEtre ? 'inconnu' : 'aucun'));
    aled08e_px_set($id, 'formulaire_precheck', $res);
    if ($ou !== '') aled08e_px_set($id, 'formulaire_precheck_page', $ou);
    aled08e_px_stat('precheck_' . $res);
    // sans e-mail, une entreprise qu'aucun formulaire ne peut joindre est écartée (sans rien lui envoyer)
    // (« aucun » sans e-mail reste pour l'agent, en dernier : un formulaire peut se cacher sur une page qui ne s'appelle pas « contact »)
    if ($res === 'captcha' && !is_email((string) aled08e_px_meta($id, 'email', '')) && (string) aled08e_px_meta($id, 'etat', '') === 'a_ecrire') {
        aled08e_px_set($id, 'ecarte_raison', 'Formulaire de contact protégé par un captcha, et pas d’e-mail publié : on ne peut pas la joindre.');
        aled08e_px_set($id, 'etat', 'ecarte');
        aled08e_px_stat('ecartes');
    }
    aled08e_px_journal($id, 'Pré-contrôle du formulaire de contact : ' . ['ok' => 'un formulaire sans captcha', 'captcha' => 'formulaire avec captcha (pas pour l’agent des formulaires)', 'aucun' => 'pas de formulaire trouvé', 'wix' => 'site Wix (à essayer en dernier)', 'inconnu' => 'formulaire peut-être dans un cadre ou construit par un script (l’agent ira voir)'][$res] . ($ou !== '' ? ' (' . $ou . ')' : '') . '.');
    return $res;
}
/* Route pour lancer un pré-contrôle à la main : POST /aled08/v1/atelier/formulaires-precheck { n } */
add_action('rest_api_init', function () {
    register_rest_route('aled08/v1', '/atelier/formulaires-precheck', ['methods' => 'POST', 'permission_callback' => function () { return current_user_can('manage_options'); },
        'callback' => function (WP_REST_Request $r) { $n = max(1, min(15, (int) (((array) $r->get_json_params())['n'] ?? 6))); delete_transient('aled08_pxf_precheck_verrou'); return new WP_REST_Response(['resultats' => aled08e_pxf_precheck_tick($n)], 200); }]);
});
/* Une fois : les premiers « aucun » du 1er décembre 2026 (avant la prise en compte des cadres, des scripts et des liens avec ancre)
   sont refaits */
add_action('init', function () {
    if (get_option('aled08_pxf_precheck_v') === '2') return;
    delete_metadata('post', 0, '_aled08_px_formulaire_precheck', 'aucun', true);
    update_option('aled08_pxf_precheck_v', '2', false);
}, 25);
