(setq *IBAMNU:DCL-BANDEAU* "  : image { key = \"bandeau\"; width = 60; height = 2.8; fixed_height = true; color = -15; }")
(setq *IBAMNU:COULEUR-BANDEAU* -15)
(setq *IBAMNU:COULEUR-ACCENT*  176)
(setq *IBAMNU:LOGO*
  '((0.000 0.000 0.418 0.048 0.000 0.418)
    (0.000 0.516 1.029 0.048 0.520 1.117)
    (0.000 1.568 1.879 0.048 1.557 1.886)
    (0.081 0.004 0.421 0.125 0.004 0.418)
    (0.081 0.520 1.172 0.125 0.516 1.205)
    (0.081 1.549 1.905 0.125 1.542 1.912)
    (0.161 0.004 0.418 0.201 0.004 0.421)
    (0.161 0.516 1.220 0.201 0.516 1.231)
    (0.161 1.531 1.912 0.201 1.527 1.927)
    (0.242 0.106 0.322 0.282 0.103 0.319)
    (0.242 0.623 0.817 0.282 0.623 0.821)
    (0.242 1.015 1.242 0.282 1.015 1.245)
    (0.242 1.516 1.934 0.282 1.513 1.941)
    (0.322 0.106 0.315 0.363 0.103 0.322)
    (0.322 0.619 0.813 0.363 0.619 0.817)
    (0.322 1.018 1.231 0.363 1.015 1.223)
    (0.322 1.502 1.692 0.363 1.498 1.696)
    (0.322 1.747 1.941 0.363 1.762 1.952)
    (0.399 0.103 0.322 0.443 0.106 0.319)
    (0.399 0.619 1.198 0.443 0.619 1.179)
    (0.399 1.484 1.689 0.443 1.484 1.678)
    (0.399 1.769 1.967 0.443 1.773 1.971)
    (0.480 0.106 0.319 0.524 0.103 0.322)
    (0.480 0.619 1.128 0.524 0.619 1.161)
    (0.480 1.469 1.659 0.524 1.462 1.663)
    (0.480 1.788 1.985 0.524 1.788 1.993)
    (0.560 0.103 0.322 0.601 0.106 0.322)
    (0.560 0.619 1.216 0.601 0.619 1.220)
    (0.560 1.451 2.000 0.601 1.451 2.000)
    (0.641 0.103 0.319 0.681 0.106 0.322)
    (0.641 0.619 0.817 0.681 0.619 0.817)
    (0.641 1.015 1.245 0.681 1.015 1.253)
    (0.641 1.440 2.015 0.681 1.432 2.015)
    (0.718 0.106 0.319 0.762 0.103 0.322)
    (0.718 0.619 0.817 0.762 0.619 0.813)
    (0.718 1.015 1.264 0.762 1.015 1.264)
    (0.718 1.425 2.033 0.762 1.410 2.040)
    (0.799 0.007 0.418 0.842 0.004 0.425)
    (0.799 0.516 1.256 0.842 0.516 1.245)
    (0.799 1.300 1.601 0.842 1.304 1.597)
    (0.799 1.853 2.158 0.842 1.853 2.165)
    (0.875 0.000 0.407 0.923 0.000 0.418)
    (0.875 0.520 1.216 0.923 0.516 1.198)
    (0.875 1.308 1.579 0.923 1.304 1.575)
    (0.875 1.868 2.158 0.923 1.868 2.165)
    (0.956 0.004 0.418 1.000 0.004 0.421)
    (0.956 0.524 1.139 1.000 0.516 1.092)
    (0.956 1.308 1.564 1.000 1.304 1.568)
    (0.956 1.886 2.158 1.000 1.890 2.158)))
(setq *IBAMNU:POLICE*
  '((65 "0602204246" "0343") (66 "00063645443303" "0030414233") (67 "4130100105163645")
    (68 "00062644422000") (69 "40000646" "0333") (70 "400006" "0333")
    (71 "41301001051636454323") (72 "0006" "4046" "0343") (73 "2026" "1030" "1636")
    (74 "4045361605") (75 "0006" "400346") (76 "000646") (77 "0600234046") (78 "06004640")
    (79 "103041453616050110") (80 "06003041423303") (81 "103041453616050110" "2446")
    (82 "06003041423303" "2346") (83 "413010010213334445361605") (84 "0040" "2026")
    (85 "000516364540") (86 "002640") (87 "0016233640") (88 "0046" "4006") (89 "002340" "2326")
    (90 "00400646")
    (48 "103041453616050110") (49 "112026" "1636") (50 "01103041420646")
    (51 "0110304142334445361605" "2333") (52 "300444" "3036") (53 "400003334445361605")
    (54 "30100105163645443303") (55 "004016") (56 "103041423313020110" "1304051636454433")
    (57 "43130201103041453616") (45 "1333") (47 "0640") (46 "2526") (39 "2021") (43 "1333" "2224")
    (33 "2024" "2526") (63 "011030414223" "2526")))
(defun ibamnu:glyphe (x y s code c gras / g i xa ya xb yb)
  (foreach g (cdr (assoc code *IBAMNU:POLICE*))
    (setq i 1 xa nil)
    (while (< i (strlen g))
      (setq xb (+ x (fix (+ 0.5 (* s (- (ascii (substr g i 1)) 48)))))
            yb (+ y (fix (+ 0.5 (* s (- (ascii (substr g (1+ i) 1)) 48))))))
      (if xa
        (progn (vector_image xa ya xb yb c)
               (if gras (vector_image (1+ xa) ya (1+ xb) yb c))))
      (setq xa xb ya yb i (+ i 2))))
)
(defun ibamnu:ecrire (x y s str c gras / i)
  (setq i 1)
  (repeat (strlen str)
    (ibamnu:glyphe x y s (ascii (substr str i 1)) c gras)
    (setq x (+ x (fix (+ 0.5 (* s 5.8)))) i (1+ i)))
  x
)
(defun ibamnu:bandeau (titre / w h s st y L x)
  (setq w (dimx_tile "bandeau") h (dimy_tile "bandeau")
        L (fix (* 0.66 h)) x (+ (fix (* 0.3 h)) (fix (* 2.165 L)) (fix (* 0.45 h)))
        s (/ (* 0.34 h) 6.0)
        st (min s (/ (- w x 10.0) (* 5.8 (max 1 (strlen titre)))))
        y (fix (* 0.33 h)))
  (start_image "bandeau")
  (fill_image 0 0 w h *IBAMNU:COULEUR-BANDEAU*)
  (ibamnu:logo-image (fix (* 0.3 h)) (fix (* 0.13 h)) L *IBAMNU:COULEUR-ACCENT*)
  (fill_image (- x (fix (* 0.22 h))) (fix (* 0.2 h)) 2 (fix (* 0.52 h)) *IBAMNU:COULEUR-ACCENT*)
  (fill_image 0 (- h 3) w 3 *IBAMNU:COULEUR-ACCENT*)
  (ibamnu:ecrire x (+ y (fix (* 3.0 (- s st)))) st titre *IBAMNU:COULEUR-ACCENT* T)
  (end_image)
)
(defun ibamnu:logo-image (x0 y0 L c / q ya yb yy t1 xa xb)
  (foreach q *IBAMNU:LOGO*
    (setq ya (+ y0 (fix (+ 0.5 (* L (car q))))) yb (+ y0 (fix (+ 0.5 (* L (nth 3 q))))) yy ya)
    (while (< yy yb)
      (setq t1 (/ (- yy ya -0.5) (max 1.0 (float (- yb ya))))
            xa (+ x0 (fix (+ 0.5 (* L (+ (nth 1 q) (* t1 (- (nth 4 q) (nth 1 q))))))))
            xb (+ x0 (fix (+ 0.5 (* L (+ (nth 2 q) (* t1 (- (nth 5 q) (nth 2 q))))))) -1))
      (if (>= xb xa) (vector_image xa yy xb yy c))
      (setq yy (1+ yy))))
)
(setq *IBAMNU:MENU*
  '(("LÉGENDE" "IBALEGENDE.lsp" "Légende"
     "Posez-la, corrigez-la sur le plan, puis Mettre à jour."
     ("CE QUE ÇA FAIT"
      "Compte les symboles du plan et pose le tableau IBA : Qté, Symbole, Désignation."
      "Les étiquettes, connexions et annotations ne sont jamais comptées."
      ""
      "POSER LA LÉGENDE"
      "1. Tapez la taille du texte (Entrée = celle proposée)."
      "2. Symboles Noir ou Couleur (Couleur : une fois par couleur du plan)."
      "3. Cliquez le coin haut-gauche du tableau (Entrée = à la même place)."
      ""
      "LA CORRIGER SUR LE PLAN, PUIS « METTRE À JOUR LA LÉGENDE »"
      "Texte : double-clic sur une désignation et réécrivez-la."
      "Ordre : déplacez le symbole d'une ligne au-dessus ou en dessous d'une autre."
      "Retirer une ligne : effacez son symbole ou sa désignation."
      "Sens d'un symbole : tournez-le (ROTATION)."
      "Toute la légende : déplacez-la ou tournez-la, elle reste là."
      ""
      "À SAVOIR"
      "La mise à jour recompte le plan et garde toutes vos corrections."
      "Poser la légende de nouveau remet les lignes retirées."
      "U annule la dernière pose ou mise à jour.")
     (("Poser la légende" . "ibaleg:menu-poser") ("Mettre à jour la légende" . "ibaleg:menu-maj")))
    ("IBASELECTION" "IBASELECTION.lsp" "Sélection par visuel"
     "Sélectionne tous les symboles au même dessin : autre nom, autre calque, tourné."
     ("CE QUE ÇA FAIT"
      "Un « sélectionner similaire » amélioré."
      "Prend tous les symboles qui ont le même dessin :"
      "    même si le bloc a un autre nom,"
      "    même s'il est sur un autre calque (autre étage),"
      "    même s'il est tourné."
      ""
      "COMMENT"
      "1. Cliquez un symbole puis tapez IBASELECTION."
      "    (ou lancez IBASELECTION puis cliquez un symbole)"
      "2. Tous les symboles identiques sont sélectionnés."
      "3. Le nombre par calque s'affiche sur la ligne de commande (F2)."
      "4. Enchaînez : Propriétés, Supprimer, Copier..."
      ""
      "À SAVOIR"
      "Marche aussi en cliquant un symbole de la légende."
      "Légende par calque : seulement ce calque."
      "Plusieurs symboles présélectionnés : tous leurs dessins sont pris."
      "Un symbole en miroir n'est pas le même dessin."
      "Le cartouche et la légende sont ignorés."))
    ("IBAPDF" "IBAPDF.lsp" "Impression PDF"
     "Sur une présentation : trouve le cadre, règle le format, ouvre Tracer prêt."
     ("CE QUE ÇA FAIT"
      "Prépare l'impression PDF d'une présentation."
      "Le cadre du cartouche est trouvé."
      "Le format PDF est calculé."
      ""
      "COMMENT"
      "1. Ouvrez la présentation à imprimer."
      "2. Lancez IBAPDF."
      "3. La fenêtre Tracer s'ouvre déjà réglée : cliquez OK."
      "4. Choisissez où enregistrer le PDF."
      ""
      "À SAVOIR"
      "La mise en page d'avant est toujours remise après."
      "Même si vous annulez ou faites Échap."))))
(defun ibamnu:menu-fn (o) (eval (read (if (nth 5 o) (cdr (car (nth 5 o))) (strcat "C:" (car o))))))
(defun ibamnu:menu-etat (o)
  (cond ((ibamnu:menu-fn o) "prêt")
        ((findfile (cadr o)) (strcat "sera chargé depuis " (cadr o)))
        (T (strcat (cadr o) " introuvable : APPLOAD"))))
(defun ibamnu:menu-dcl (/ f fic k o)
  (setq fic (strcat (getvar "TEMPPREFIX") "LispIBAMENU.dcl"))
  (if (setq f (open fic "w"))
    (progn
      (foreach l
        (append
          (list "iba_menu : dialog { label = \"IBA - Menu des outils\";"
                *IBAMNU:DCL-BANDEAU*
                "  : text { label = \"Cliquez un outil pour le lancer.   ?  =  à quoi il sert et comment l'utiliser.\"; }"
                "  : spacer { height = 0.5; }")
          (progn (setq k 0 l nil)
                 (foreach o *IBAMNU:MENU*
                   (setq l (append l
                     (list "  : boxed_row { label = \"\";"
                           (if (nth 5 o)
                             (strcat "    : button { key = \"go" (itoa k) "\"; label = \"" (car (car (nth 5 o))) "\"; width = 20; fixed_width = true; }"
                                     " : button { key = \"gb" (itoa k) "\"; label = \"" (car (cadr (nth 5 o))) "\"; width = 26; fixed_width = true; }")
                             (strcat "    : button { key = \"go" (itoa k) "\"; label = \"" (car o) "\"; width = 20; fixed_width = true; }"))
                           "    : column {"
                           (strcat "      : text { key = \"ti" (itoa k) "\"; width = " (if (nth 5 o) "46" "72") "; }")
                           (strcat "      : text { key = \"de" (itoa k) "\"; width = " (if (nth 5 o) "46" "72") "; } }")
                           (strcat "    : button { key = \"aide" (itoa k) "\"; label = \"?\"; width = 5; fixed_width = true; } }"))))
                   (setq k (1+ k)))
                 l)
          (list "  : spacer { height = 0.5; }"
                "  : row {"
                "    : text { label = \"Usage interne IBA : l'outil aide, il ne remplace pas votre contrôle du plan.\"; }"
                "    : button { key = \"cancel\"; label = \"Fermer\"; width = 12; is_cancel = true; is_default = true; fixed_width = true; } }"
                "}"
                "iba_menu_aide : dialog { label = \"IBA - Aide\";"
                *IBAMNU:DCL-BANDEAU*)
          (progn (setq k 0 l nil)
                 (repeat 21 (setq l (append l (list (strcat "  : text { key = \"a" (itoa k) "\"; width = 80; height = 1; }"))) k (1+ k)))
                 l)
          (list "  : row { : button { key = \"lancer\"; label = \"Lancer\"; width = 14; fixed_width = true; }"
                "          : button { key = \"cancel\"; label = \"Retour\"; width = 14; is_cancel = true; is_default = true; fixed_width = true; } }"
                "}"))
        (write-line l f))
      (close f)
      (setq *gfmnu-dcl* (load_dialog fic)))))
(defun ibamnu:menu-aide (k / o l n r)
  (setq o (nth k *IBAMNU:MENU*))
  (if (new_dialog "iba_menu_aide" *gfmnu-dcl*)
    (progn
      (ibamnu:bandeau (car o))
      (setq n 0)
      (foreach p (nth 4 o)
        (foreach s (if (= p "") (list "") (ibamnu:accueil-lignes p 90))
          (if (< n 21) (set_tile (strcat "a" (itoa n)) s))
          (setq n (1+ n))))
      (action_tile "lancer" "(done_dialog 1)")
      (action_tile "cancel" "(done_dialog 0)")
      (setq r (start_dialog))
      (if (= r 1) (done_dialog (+ 100 k)))))
)
(defun ibamnu:menu-lancer (o b / f g)
  (if (and (null (ibamnu:menu-fn o)) (setq f (findfile (cadr o)))) (load f))
  (setq g (if (nth 5 o) (eval (read (cdr (nth b (nth 5 o))))) (ibamnu:menu-fn o)))
  (if g
    (apply g nil)
    (alert (strcat (cadr o) " est introuvable.\n\nChargez-le avec APPLOAD, ou mettez-le dans le même dossier que vos dessins ou dans un chemin de recherche d'AutoCAD.")))
)
(defun ibamnu:menu (/ k r)
  (ibamnu:menu-dcl)
  (if (and *gfmnu-dcl* (new_dialog "iba_menu" *gfmnu-dcl*))
    (progn
      (ibamnu:bandeau "MENU")
      (setq k 0)
      (foreach o *IBAMNU:MENU*
        (set_tile (strcat "ti" (itoa k)) (strcat (caddr o) "   (" (ibamnu:menu-etat o) ")"))
        (set_tile (strcat "de" (itoa k)) (cadddr o))
        (action_tile (strcat "go" (itoa k)) (strcat "(done_dialog " (itoa (+ 100 k)) ")"))
        (if (nth 5 o) (action_tile (strcat "gb" (itoa k)) (strcat "(done_dialog " (itoa (+ 200 k)) ")")))
        (action_tile (strcat "aide" (itoa k)) (strcat "(ibamnu:menu-aide " (itoa k) ")"))
        (setq k (1+ k)))
      (action_tile "cancel" "(done_dialog 0)")
      (setq r (start_dialog))
      (unload_dialog *gfmnu-dcl*)
      (setq *gfmnu-dcl* nil)
      (cond ((>= r 200) (ibamnu:menu-lancer (nth (- r 200) *IBAMNU:MENU*) 1))
            ((>= r 100) (ibamnu:menu-lancer (nth (- r 100) *IBAMNU:MENU*) 0)))))
  (princ)
)
(defun ibamnu:accueil-lignes (s n / l k)
  (while (> (strlen s) n)
    (setq k n)
    (while (and (> k 1) (/= (substr s k 1) " ")) (setq k (1- k)))
    (if (= k 1) (setq k n))
    (setq l (cons (substr s 1 k) l) s (substr s (1+ k))))
  (reverse (cons s l))
)
(defun c:IBAMENU (/ *error*)
  (defun *error* (m) (if *gfmnu-dcl* (unload_dialog *gfmnu-dcl*)) (setq *gfmnu-dcl* nil) (princ))
  (setq *gfmnu-dcl* nil)
  (ibamnu:menu))
(setq c:IBASEL nil)
(princ "\nIBA Menu chargé : tapez IBAMENU.")
(princ)
