;;; ===========================================================================
;;;  IBA  -  Outils AutoCAD LT 2024 / AutoCAD 2024  -  dessin en MÈTRES
;;;
;;;  Chargement : APPLOAD -> IBA.lsp (ou glisser le fichier dans le dessin).
;;;  Une seule commande : IBALISP. Elle ouvre le menu des outils :
;;;
;;;   GRAND FRAIS (rails lumière)
;;;     - Pose sur un tracé  : transforme des rectangles / lignes / polylignes
;;;                            tracés dans l'axe des rails en installation ;
;;;     - Ajout manuel       : on coche les côtés d'un rectangle (haut, bas,
;;;                            gauche, droite, milieu) et on tape les longueurs ;
;;;     - Rails à commander  : 3 m pleins, 2 m pleins, 2 m à tailler,
;;;                            3 m à tailler + angles, T, connecteurs,
;;;                            bouchons, alimentations.
;;;   LISP (outils divers, voir *IBA:OUTILS*)
;;;     - Légende des symboles : compte les blocs du plan et dessine une
;;;                            légende (symbole, quantité, description).
;;;
;;;  Les pièces de rail sont les MÊMES pour toutes les gammes (seul le calque
;;;  change) : GF RAIL 3M, GF RAIL 2M, GF ANGLE, GF T GAUCHE, GF T DROIT,
;;;  GF CONNECTEUR, GF BOUCHON, GF ALIMENTATION. Elles sont créées à partir des
;;;  blocs IBA présents dans le dessin (ou d'un symbole provisoire).
;;;
;;;  Tout suit le sens de l'affichage en cours (rotation de la vue).
;;;  Uniquement de l'AutoLISP "pur" (pas d'ActiveX) : compatible AutoCAD LT.
;;;  Si les fenêtres (DCL) ne sont pas disponibles, les questions sont posées
;;;  en ligne de commande.
;;; ===========================================================================

;;; ---------------------------------------------------------------------------
;;; PARAMÈTRES
;;; ---------------------------------------------------------------------------
;;; Pièces communes : (clé  nom-du-bloc  ((bloc-IBA échelle dx dy rotation) ...))
;;; Le premier bloc IBA trouvé dans le dessin sert de dessin à la pièce,
;;; décalé de (dx dy) et tourné de "rotation" degrés pour que :
;;;   - rails      : point de base au début du rail, rail selon +X ;
;;;   - angle      : point de base au coin d'axe, branches selon +X et +Y ;
;;;   - T          : point de base sur la dérivation, à 6 cm du rail principal ;
;;;   - connecteur : centré sur la jonction ;
;;;   - bouchon    : au bout du rail, tourné vers l'extérieur ;
;;;   - alimentation : au bout du rail, le corps du bloc vers l'extérieur.
(setq *GF:PIECES*
  '((RAIL3 "GF RAIL 3M"
     (("rail 3m" 1.0 0.0 0.0 0.0) ("RAIL 3M BOUCHERIE" 1.0 0.0 0.0 0.0)
      ("epicerie 2.39" 1.0 0.0 0.0 0.0) ("cremerie 2.39" 1.0 0.0 0.0 0.0)
      ("NL2420 239 33" 0.01 0.0 0.0 0.0)))
    (RAIL2 "GF RAIL 2M"
     (("rail 2m" 1.0 0.0 0.0 0.0) ("RAIL 2M BOUCHERIE" 1.0 0.0 0.0 0.0)
      ("epicerie 1.61" 1.0 0.0 0.0 0.0) ("cremerie 1.61" 1.0 0.0 0.0 0.0)
      ("NL2420 161 33" 0.01 0.0 0.0 0.0)))
    (ANGLE "GF ANGLE"
     (("angle fl" 1.0 0.0 0.0 0.0) ("L BOUCHERIE" 1.0 0.0 0.0 0.0)
      ("cremerie angle" 1.0 0.0 0.063 0.0) ("epicerie angle" 1.0 0.0 0.063 0.0)
      ("NL2408 01 20" 0.01 0.0 0.063 0.0)))
    (TG "GF T GAUCHE" (("epicerie T1" 1.0 0.0 0.0 0.0)))
    (TD "GF T DROIT"  (("epicerie T2" 1.0 0.0 0.0 0.0)))
    (CONN "GF CONNECTEUR"
     (("jonction f et l" 1.0 0.0 0.0 0.0) ("JONCTION BOUCHERIE" 1.0 0.0 0.0 0.0)
      ("cremerie connecteur" 1.0 0.0 0.0 0.0) ("conn alim" 1.0 0.0 0.0 0.0)
      ("NL2403 20" 0.01 0.0 0.0 0.0)))
    (BOUCHON "GF BOUCHON"
     (("ferm f et l" 1.0 0.0 0.0 0.0) ("EMBOUT BOUCHERIE" 1.0 0.0 0.0 0.0)
      ("cremerie embout" 1.0 0.0 0.0 0.0) ("embout alim" 1.0 0.0 0.0 0.0)
      ("NL2400 20" 0.01 0.0 0.0 0.0)))
    (ALIM "GF ALIMENTATION"
     (("ALIM BOUCHERIE" 1.0 0.0 0.0 0.0) ("alim f et l" 1.0 0.0 0.0 0.0)
      ("cremerie alim" 1.0 0.0 0.0 180.0) ("epicerie alim" 1.0 0.0 0.0 180.0)
      ("Alimentation" 0.01 0.0 0.0 180.0)))))

(setq *GF:DANGER* '(("Danger" 0.0007)))     ; picto "!" des rails coupés

;;; Anciens blocs IBA reconnus par le métré (plans dessinés à la main)
(setq *GF:ANCIENS*
  '(("NL2420 239 33" R3 "F&L") ("NL2420 161 33" R2 "F&L")
    ("cremerie 2.39" R3 "Crémerie") ("cremerie 1.61" R2 "Crémerie")
    ("epicerie 2.39" R3 "Épicerie / Fruits secs") ("epicerie 1.61" R2 "Épicerie / Fruits secs")
    ("RAIL 3M BOUCHERIE" R3 "Boucherie") ("RAIL 2M BOUCHERIE" R2 "Boucherie")
    ("rail 3m" R3 "Standard") ("rail 2m" R2 "Standard")
    ("angle fl" ANG) ("cremerie angle" ANG) ("epicerie angle" ANG) ("L BOUCHERIE" ANG) ("NL2408 01 20" ANG)
    ("jonction f et l" CONN) ("cremerie connecteur" CONN) ("conn alim" CONN) ("JONCTION BOUCHERIE" CONN) ("NL2403 20" CONN)
    ("ferm f et l" BOU) ("cremerie embout" BOU) ("embout alim" BOU) ("EMBOUT BOUCHERIE" BOU) ("NL2400 20" BOU)
    ("alim f et l" ALIM) ("cremerie alim" ALIM) ("epicerie alim" ALIM) ("ALIM BOUCHERIE" ALIM) ("Alimentation" ALIM)
    ("epicerie T1" T1) ("epicerie T2" T2) ("0.4m" DEC)))

;;; Calques jamais comptés dans le métré (légendes, cartouches). Le calque
;;; "0" porte la légende des plans IBA. Les calques éteints ou gelés sont
;;; aussi ignorés.
(setq *GF:CALQUES-IGNORES* "*CARTOUCHE*,*L?GENDE*,0")

;;; Nom de gamme affiché dans le métré, d'après le nom du calque
;;; (MAJUSCULES, jokers AutoCAD : * = n'importe quoi, ? = un caractère).
;;; Si rien ne correspond, c'est le nom du calque qui est affiché.
(setq *GF:GAMME-CALQUE*
  '(("*F&L*,*F & L*,*F ET L*,*FRUITS ET L*"                   . "F&L")
    ("*CR?MERIE*"                                              . "Crémerie")
    ("*FRUITS SECS*,*- FS *,*- FS,* FS ?CLAIRAGE*,*?PICERIE*"  . "Épicerie / Fruits secs")
    ("*BOUCHERIE*"                                             . "Boucherie")))

;;; Calepinage
(setq *GF:COUPE-MINI*      1.0)    ; pas de découpe plus courte (sauf côté trop court)
(setq *GF:RESTE-IGNORE*    0.01)   ; reste plus petit = ignoré (1 cm)
(setq *GF:RETRAIT-ANGLE*   0.063)  ; place de l'angle sur chaque branche
(setq *GF:RETRAIT-T*       0.06)   ; place du T de chaque côté + sur la dérivation
(setq *GF:RETRAIT-BOUCHON* 0.0)
(setq *GF:RETRAIT-ALIM*    0.0)
(setq *GF:RETRAIT-CONN*    0.0)    ; jeu d'un connecteur entre 2 rails
(setq *GF:T-INVERSER*      nil)    ; T = inverse T gauche / T droit

;;; Dessin
(setq *GF:ANGLE-LECTURE*   nil)    ; nil = suit l'affichage (rotation de la vue en cours)
                                    ; ou un angle fixe en degrés (90 = fenêtres IBA à 270°)
(setq *GF:LARGEUR-RAIL*    0.04)   ; largeur du rail coupé dessiné
(setq *GF:HAUTEUR-TEXTE*   0.10)   ; texte "Rail de ..."
(setq *GF:COULEUR-FOND*    2)      ; fond du texte : 2 = jaune
(setq *GF:DECIMALES*       2)
(setq *GF:TOL*             0.002)  ; points plus proches = même point (2 mm)
(setq *GF:HAUTEUR-TABLEAU* 0.30)   ; hauteur de texte du tableau de métré

;;; Mémoire des derniers choix
(if (null *gf-tab-mode*)   (setq *gf-tab-mode* "Clic"))
(if (null *gf-cotes*)      (setq *gf-cotes* '(("haut" . "1") ("bas" . "1") ("gauche" . "1") ("droite" . "1") ("milieu" . "0"))))
(if (null *gf-man-alim*)   (setq *gf-man-alim* 0))   ; 0 gauche, 1 droite, 2 haut, 3 bas
(if (null *gf-man-larg*)   (setq *gf-man-larg* "2"))
(if (null *gf-man-long*)   (setq *gf-man-long* "14"))

;;; ---------------------------------------------------------------------------
;;; KIT IBA INTÉGRÉ : dessin des pièces de rail, repris des blocs IBA. Il sert
;;; quand le dessin ne contient encore aucun bloc IBA (plan vierge).
;;; (liste produite automatiquement à partir des blocs : ne pas modifier à la main)
;;; ---------------------------------------------------------------------------
(setq *GF:KIT*
  '(
    (RAIL3   ; d'après "rail 3m"
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.0 -0.02 0.0) (11 3.0 -0.02001 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 3.0 -0.02001 0.0) (11 3.0 0.01999 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 3.0 0.01999 0.0) (11 0.0 0.02 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.0 0.02 0.0) (11 0.0 -0.02 0.0))
     ((0 . "MTEXT") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbMText") (10 0.0 0.10192 0.0) (40 . 0.05) (41 . 0.83884) (71 . 1) (72 . 1) (1 . "3m") (50 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 0.0 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 3.0 -0.00001) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (RAIL2   ; d'après "rail 2m"
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.0 -0.02 0.0) (11 2.0 -0.02001 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 2.0 -0.02001 0.0) (11 2.0 0.01999 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 2.0 0.01999 0.0) (11 0.0 0.02 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.0 0.02 0.0) (11 0.0 -0.02 0.0))
     ((0 . "MTEXT") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbMText") (10 0.0 0.10652 0.0) (40 . 0.05) (41 . 0.99269) (71 . 1) (72 . 1) (1 . "2m") (50 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 0.0 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 2.0 -0.00001) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (ANGLE   ; d'après "angle fl"
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 8) (100 . "AcDbPolyline") (90 . 3) (70 . 0) (10 0.0 0.063) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.0 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.063 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 3) (70 . 0) (10 0.063 0.0) (40 . 0.00525) (41 . 0.00525) (42 . 0.0) (10 0.0 0.0) (40 . 0.00525) (41 . 0.00525) (42 . 0.0) (10 0.0 0.063) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 7) (70 . 0) (10 -0.021 -0.021) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.063 -0.021) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.063 0.021) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.021 0.021) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.021 0.063) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.021 0.063) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.021 -0.021) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.021 0.021 0.0) (11 -0.021 0.021 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.021 0.021 0.0) (11 0.021 -0.021 0.0))
    )
    (TG   ; d'après "epicerie T1"
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 -0.06 0.08) (10 -0.02 0.04) (10 -0.06 0.04) (10 -0.02 0.08) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 0.02 0.08) (10 0.06 0.04) (10 0.02 0.04) (10 0.06 0.08) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 0.02 0.04) (10 -0.02 0.0) (10 -0.02 0.04) (10 0.02 0.0) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 -0.02 0.08) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.02 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 0.02 0.04) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.06 0.04) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 3) (70 . 0) (10 0.06 0.0775) (40 . 0.005) (41 . 0.005) (42 . 0.0) (10 -0.0175 0.0775) (40 . 0.005) (41 . 0.005) (42 . 0.0) (10 -0.0175 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 -0.0175 0.0775) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.06 0.0775) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (TD   ; d'après "epicerie T2"
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 -0.06 0.08) (10 -0.02 0.04) (10 -0.06 0.04) (10 -0.02 0.08) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 0.02 0.08) (10 0.06 0.04) (10 0.02 0.04) (10 0.06 0.08) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 0.02 0.04) (10 -0.02 0.0) (10 -0.02 0.04) (10 0.02 0.0) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 -0.02 0.08) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.02 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 0.02 0.04) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.06 0.04) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 3) (70 . 0) (10 -0.06 0.0775) (40 . 0.005) (41 . 0.005) (42 . 0.0) (10 0.0175 0.0775) (40 . 0.005) (41 . 0.005) (42 . 0.0) (10 0.0175 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 0.0175 0.0775) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.06 0.0775) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (CONN   ; d'après "jonction f et l"
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 255) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 4) (10 -0.03676 0.00795) (10 0.03676 0.00795) (10 0.03676 -0.00795) (10 -0.03676 -0.00795) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.0 0.0175 0.0) (11 0.0 -0.0175 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 4) (70 . 1) (10 -0.03676 0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.03676 0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.03676 -0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.03676 -0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 -0.03676 -0.0175 0.0) (11 -0.03676 0.0175 0.0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.03676 -0.0175 0.0) (11 0.03676 0.0175 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 4) (70 . 1) (10 -0.03676 0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.03676 0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.03676 -0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.03676 -0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (BOUCHON   ; d'après "ferm f et l"
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 0) (73 . 1) (93 . 8) (10 -0.03676 0.00795) (10 -0.00477 0.00795) (10 -0.00477 0.0175) (10 0.0 0.0175) (10 0.0 -0.0175) (10 -0.00477 -0.0175) (10 -0.00477 -0.00795) (10 -0.03676 -0.00795) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "LINE") (8 . "0") (62 . 0) (10 0.0 -0.011 0.0) (11 0.0 0.011 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 9) (70 . 0) (10 -0.03676 0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.00477 0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.00477 0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.0 0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.0 -0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.00477 -0.0175) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.00477 -0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.03676 -0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.03676 0.00795) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (ALIM   ; d'après "ALIM BOUCHERIE"
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 2) (92 . 3) (72 . 0) (73 . 1) (93 . 3) (10 -0.03115 0.12426) (10 -0.06754 0.10725) (10 -0.04296 0.08317) (97 . 0) (92 . 3) (72 . 0) (73 . 1) (93 . 6) (10 -0.05525 0.09521) (10 -0.08549 0.0638) (10 -0.03745 0.00264) (10 -0.06468 -0.12135) (10 -0.0215 0.01023) (10 -0.07557 0.06333) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 255) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 3) (92 . 3) (72 . 0) (73 . 1) (93 . 3) (10 -0.043 0.0) (10 0.0 -0.02047) (10 0.0 0.02047) (97 . 0) (92 . 3) (72 . 0) (73 . 1) (93 . 3) (10 -0.043 0.0) (10 -0.086 -0.02048) (10 -0.086 0.02046) (97 . 0) (92 . 3) (72 . 0) (73 . 1) (93 . 2) (10 0.0 0.02047) (10 -0.086 0.02046) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 4) (70 . 1) (10 -0.086 0.02046) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.0 0.02047) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.0 -0.02047) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.086 -0.02048) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 -0.086 0.02046 0.0) (11 0.0 -0.02047 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 0.0 0.02047 0.0) (11 -0.086 -0.02048 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 -0.086 0.02046 0.0) (11 -0.043 0.0 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 -0.043 0.0 0.0) (11 -0.086 -0.02048 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 -0.086 -0.02048 0.0) (11 -0.086 0.02046 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 0.0 0.02047 0.0) (11 -0.043 0.0 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 -0.043 0.0 0.0) (11 0.0 -0.02047 0.0))
     ((0 . "LINE") (8 . "0") (62 . 256) (10 0.0 -0.02047 0.0) (11 0.0 0.02047 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 0) (10 -0.086 0.01814) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 0.0 0.01815) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 7) (70 . 0) (10 -0.05525 0.09521) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.08549 0.0638) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.03745 0.00264) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.06468 -0.12135) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.0215 0.01023) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.07557 0.06333) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.05525 0.09521) (40 . 0.0) (41 . 0.0) (42 . 0.0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 256) (100 . "AcDbPolyline") (90 . 4) (70 . 0) (10 -0.03115 0.12426) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.06754 0.10725) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.04296 0.08317) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -0.03115 0.12426) (40 . 0.0) (41 . 0.0) (42 . 0.0))
    )
    (DANGER   ; d'après "Danger"
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 7) (420 . 16777215) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 1) (92 . 3) (72 . 1) (73 . 1) (93 . 6) (10 12.99038 291.03223) (42 . 0.57735) (10 -12.99038 291.03223) (42 . 0.0) (10 -165.42946 27.0) (42 . 0.57735) (10 -149.841 0.0) (42 . 0.0) (10 149.841 0.0) (42 . 0.57735) (10 165.42946 27.0) (42 . 0.0) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 1) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 2) (92 . 3) (72 . 0) (73 . 1) (93 . 3) (10 0.0 256.02673) (10 131.21669 28.75275) (10 -131.21669 28.75275) (97 . 0) (92 . 3) (72 . 1) (73 . 1) (93 . 6) (10 160.1757 23.96674) (42 . 0.0) (10 7.73662 287.99897) (42 . 0.57735) (10 -7.73662 287.99897) (42 . 0.0) (10 -160.1757 23.96674) (42 . 0.57735) (10 -149.841 6.06652) (42 . 0.0) (10 149.841 6.06652) (42 . 0.57735) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "HATCH") (100 . "AcDbEntity") (8 . "0") (62 . 250) (100 . "AcDbHatch") (10 0.0 0.0 0.0) (210 0.0 0.0 1.0) (2 . "SOLID") (70 . 1) (71 . 0) (91 . 2) (92 . 3) (72 . 1) (73 . 1) (93 . 4) (10 -8.07037 90.77666) (42 . 0.87637) (10 8.07037 90.77666) (42 . 0.0) (10 20.09684 181.64576) (42 . 1.14107) (10 -20.09684 181.64576) (42 . 0.0) (97 . 0) (92 . 3) (72 . 1) (73 . 1) (93 . 2) (10 -15.0 58.77238) (42 . 1.0) (10 15.0 58.77238) (42 . 1.0) (97 . 0) (75 . 0) (76 . 1) (98 . 0))
     ((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 250) (100 . "AcDbPolyline") (90 . 6) (70 . 1) (10 12.99038 291.03223) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 165.42946 27.0) (40 . 0.0) (41 . 0.0) (42 . -0.57735) (10 149.841 0.0) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -149.841 0.0) (40 . 0.0) (41 . 0.0) (42 . -0.57735) (10 -165.42946 27.0) (40 . 0.0) (41 . 0.0) (42 . 0.0) (10 -12.99038 291.03223) (40 . 0.0) (41 . 0.0) (42 . -0.57735))
    )
   ))

;;; ---------------------------------------------------------------------------
;;; Outils
;;; ---------------------------------------------------------------------------
(defun gf:2d (p) (list (car p) (cadr p)))
(defun gf:3d (p) (list (car p) (cadr p) 0.0))
(defun gf:rad (d) (* pi (/ d 180.0)))

;; direction "vers la droite de l'écran", dans le dessin (repère général) :
;; tient compte de la rotation de la vue (VIEWTWIST), donc d'une fenêtre de
;; présentation tournée ou d'un plan affiché tourné.
(defun gf:lecture ()
  (if *GF:ANGLE-LECTURE*
    (gf:rad *GF:ANGLE-LECTURE*)
    (rem (- (* 4.0 pi) (getvar "VIEWTWIST")) (* 2.0 pi)))
)
;; point cliqué (repère courant SCU) -> repère général SCG, en 2D
(defun gf:scg (p) (if p (gf:2d (trans p 1 0))))
(defun gf:nom (s) (car s))
(defun gf:ech (s) (cadr s))

(defun gf:tri (l / r)                      ; tri croissant de nombres
  (foreach x l (setq r (gf:ins-tri x r)))
  r
)
(defun gf:ins-tri (x l)
  (cond ((null l) (list x)) ((<= x (car l)) (cons x l)) (T (cons (car l) (gf:ins-tri x (cdr l)))))
)

(defun gf:inc (k n / a)                    ; compteur de quantités
  (if (setq a (assoc k *gf-cnt*))
    (setq *gf-cnt* (subst (cons k (+ n (cdr a))) a *gf-cnt*))
    (setq *gf-cnt* (cons (cons k n) *gf-cnt*)))
)
(defun gf:get (k / a) (if (setq a (assoc k *gf-cnt*)) (cdr a) 0))

(defun gf:alerte (msg)
  (setq *gf-alertes* (cons msg *gf-alertes*))
  (princ (strcat "\n  ! " msg))
)

;; premier bloc de la liste présent dans le dessin (sinon le premier)
(defun gf:choisir (alts / r)
  (foreach s alts (if (and (null r) (tblsearch "BLOCK" (gf:nom s))) (setq r s)))
  (if r r (car alts))
)

;; liste triée des calques du dessin (hors calques d'xref)
(defun gf:calques (/ e r)
  (setq e (tblnext "LAYER" T))
  (while e
    (if (not (wcmatch (cdr (assoc 2 e)) "*|*")) (setq r (cons (cdr (assoc 2 e)) r)))
    (setq e (tblnext "LAYER")))
  (acad_strlsort r)
)
(defun gf:position (x l / i r)
  (setq i 0)
  (foreach y l (if (and (null r) (= (strcase x) (strcase y))) (setq r i)) (setq i (1+ i)))
  r
)

;;; ---------------------------------------------------------------------------
;;; Création d'objets (entmake, couleur et épaisseur DUCALQUE)
;;; ---------------------------------------------------------------------------
(defun gf:bl-line (p q k)
  (list '(0 . "LINE") '(8 . "0") '(62 . 0)
        (list 10 (/ (car p) k) (/ (cadr p) k) 0.0) (list 11 (/ (car q) k) (/ (cadr q) k) 0.0))
)
(defun gf:bl-contour (pts k)
  (mapcar '(lambda (p q) (gf:bl-line p q k)) pts (append (cdr pts) (list (car pts))))
)
(defun gf:def-bloc (spec ents)
  (if (not (tblsearch "BLOCK" (gf:nom spec)))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 (gf:nom spec)) '(70 . 0) '(10 0.0 0.0 0.0)))
      (foreach e ents (entmake e))
      (entmake '((0 . "ENDBLK")))
      (gf:alerte (strcat "Bloc \"" (gf:nom spec) "\" absent du dessin : symbole provisoire créé."))))
)

;; nom de gamme d'après le nom du calque (sinon le nom du calque lui-même)
(defun gf:gamme-calque (lay / nom)
  (foreach x *GF:GAMME-CALQUE*
    (if (and (null nom) (wcmatch (strcase lay) (car x))) (setq nom (cdr x))))
  (if nom nom lay)
)

;;; ---------------------------------------------------------------------------
;;; Pièces communes (GF ...) : créées à partir des blocs IBA du dessin
;;; ---------------------------------------------------------------------------
(defun gf:provisoire (key / L)
  (cond
    ((member key '(RAIL3 RAIL2))
     (setq L (if (= key 'RAIL3) 3.0 2.0))
     (append (gf:bl-contour (list '(0.0 -0.02) (list L -0.02) (list L 0.02) '(0.0 0.02)) 1.0)
             (list (list '(0 . "TEXT") '(8 . "0") '(62 . 0) '(10 0.0 0.05 0.0) '(40 . 0.08)
                         (cons 1 (strcat (rtos L 2 0) "m"))))))
    ((= key 'ANGLE)
     (list (gf:bl-line '(0.063 0.0) '(0.0 0.0) 1.0) (gf:bl-line '(0.0 0.0) '(0.0 0.063) 1.0)))
    ((member key '(TG TD))
     (list (gf:bl-line '(-0.06 0.06) '(0.06 0.06) 1.0) (gf:bl-line '(0.0 0.06) '(0.0 0.0) 1.0)))
    ((= key 'CONN)
     (gf:bl-contour '((-0.037 -0.017) (0.037 -0.017) (0.037 0.017) (-0.037 0.017)) 1.0))
    ((= key 'BOUCHON)
     (gf:bl-contour '((-0.037 -0.017) (0.0 -0.017) (0.0 0.017) (-0.037 0.017)) 1.0))
    ((= key 'ALIM)
     (gf:bl-contour '((0.0 -0.12) (-0.086 -0.12) (-0.086 0.12) (0.0 0.12)) 1.0)))
)

;; renvoie (nom 1.0) de la pièce ; la crée si elle n'existe pas encore
(defun gf:piece (key / def nom src)
  (setq def (assoc key *GF:PIECES*) nom (cadr def))
  (if (not (tblsearch "BLOCK" nom))
    (progn
      (foreach s (caddr def) (if (and (null src) (tblsearch "BLOCK" (car s))) (setq src s)))
      (entmake (list '(0 . "BLOCK") (cons 2 nom) '(70 . 0) '(10 0.0 0.0 0.0)))
      (cond
        ;; 1. un bloc IBA existe dans le dessin : il sert de modèle
        (src
         (entmake (list '(0 . "INSERT") '(8 . "0") '(62 . 0) (cons 2 (car src))
                        (list 10 (nth 2 src) (nth 3 src) 0.0)
                        (cons 41 (cadr src)) (cons 42 (cadr src)) (cons 43 (cadr src))
                        (cons 50 (gf:rad (nth 4 src))))))
        ;; 2. plan vierge : dessin du kit IBA intégré
        ((cdr (assoc key *GF:KIT*))
         (foreach e (cdr (assoc key *GF:KIT*)) (entmake e)))
        ;; 3. dernier recours : symbole provisoire
        (T (foreach e (gf:provisoire key) (entmake e))))
      (entmake '((0 . "ENDBLK")))
      (if (and (null src) (null (assoc key *GF:KIT*)))
        (gf:alerte (strcat "Aucun modèle pour \"" nom "\" : symbole provisoire créé.")))))
  (list nom 1.0)
)

(defun gf:preparer ()
  (setq *gf-coude*   (gf:piece 'ANGLE)
        *gf-decal*   0.0
        *gf-conn*    (gf:piece 'CONN)
        *gf-bouchon* (gf:piece 'BOUCHON)
        *gf-alim*    (append (gf:piece 'ALIM) '(INT))
        *gf-rails*   (list (list 3.0 (gf:piece 'RAIL3)) (list 2.0 (gf:piece 'RAIL2)))
        *gf-t1*      (gf:piece 'TG)
        *gf-t2*      (gf:piece 'TD)
        *gf-danger*  (gf:choisir *GF:DANGER*))
  ;; picto absent du dessin : celui du kit IBA intégré
  (if (not (tblsearch "BLOCK" (gf:nom *gf-danger*)))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 (gf:nom *gf-danger*)) '(70 . 0) '(10 0.0 0.0 0.0)))
      (foreach e (cdr (assoc 'DANGER *GF:KIT*)) (entmake e))
      (entmake '((0 . "ENDBLK")))))
  ;; filet de sécurité : si le bloc n'a pas pu être créé, un triangle simple
  (if (not (tblsearch "BLOCK" (gf:nom *gf-danger*)))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 (gf:nom *gf-danger*)) '(70 . 0) '(10 0.0 0.0 0.0)))
      (entmake '((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 1) (100 . "AcDbPolyline") (90 . 3) (70 . 1)
                 (10 -165.0 0.0) (10 165.0 0.0) (10 0.0 291.0)))
      (entmake '((0 . "LINE") (8 . "0") (62 . 1) (10 0.0 210.0 0.0) (11 0.0 95.0 0.0)))
      (entmake '((0 . "LINE") (8 . "0") (62 . 1) (10 0.0 65.0 0.0) (11 0.0 50.0 0.0)))
      (entmake '((0 . "ENDBLK")))))
)

;; insertion de bloc ; devant = T -> mis au premier plan à la fin
(defun gf:ins (spec pt rot ys lay devant / s)
  (setq s (gf:ech spec))
  (entmake (list '(0 . "INSERT") (cons 2 (gf:nom spec)) (cons 8 lay)
                 '(62 . 256) '(370 . -1)
                 (cons 10 (gf:3d pt)) (cons 41 s) (cons 42 (* ys s)) (cons 43 s) (cons 50 rot)))
  (setq *gf-crees* (ssadd (entlast) *gf-crees*))
  (if devant (setq *gf-devant* (ssadd (entlast) *gf-devant*)))
  (gf:inc (gf:nom spec) 1)
)

;; polyligne DUCALQUE (couleur et épaisseur du calque)
(defun gf:pl (pts ferme lay / l)
  (setq l (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 lay) '(62 . 256) '(370 . -1)
                '(100 . "AcDbPolyline") (cons 90 (length pts)) (cons 70 (if ferme 1 0))))
  (foreach p pts (setq l (append l (list (cons 10 (gf:2d p))))))
  (entmake l)
  (setq *gf-crees* (ssadd (entlast) *gf-crees*))
)

;; texte multiligne avec fond de couleur (masque d'arrière-plan)
(defun gf:mtext-fond (pt str rot lay)
  (entmake (list '(0 . "MTEXT") '(100 . "AcDbEntity") (cons 8 lay) '(62 . 256)
                 '(100 . "AcDbMText") (cons 10 (gf:3d pt)) (cons 40 *GF:HAUTEUR-TEXTE*)
                 '(41 . 0.0) '(71 . 5) '(72 . 1) (cons 1 str) (cons 50 rot)
                 '(90 . 1) (cons 63 *GF:COULEUR-FOND*) '(45 . 1.3) '(441 . 0)))
  (setq *gf-crees* (ssadd (entlast) *gf-crees*))
  (setq *gf-devant* (ssadd (entlast) *gf-devant*))
)

;; une direction est "lisible" sur la feuille
(defun gf:lisible (ang / lec)
  (setq lec (gf:lecture))
  (or (> (cos (- ang lec)) 0.01) (and (>= (cos (- ang lec)) -0.01) (> (sin (- ang lec)) 0.0)))
)

;;; ---------------------------------------------------------------------------
;;; Lecture des formes -> segments
;;; ---------------------------------------------------------------------------
(defun gf:segments (ss / i e ed typ pts ferme res)
  (setq i 0)
  (while (< i (sslength ss))
    (setq e (ssname ss i) ed (entget e) typ (cdr (assoc 0 ed)) pts nil)
    (cond
      ((= typ "LINE")
       (setq res (cons (list (gf:2d (cdr (assoc 10 ed))) (gf:2d (cdr (assoc 11 ed)))) res)))
      ((= typ "LWPOLYLINE")
       (foreach g ed
         (cond ((= (car g) 10) (setq pts (cons (gf:2d (cdr g)) pts)))
               ((and (= (car g) 42) (/= (cdr g) 0.0))
                (gf:alerte "Une polyligne contient un arc : il est remplacé par une droite."))))
       (setq pts (reverse pts) ferme (= 1 (logand 1 (cdr (assoc 70 ed)))))
       (if (and ferme (> (length pts) 2)) (setq pts (append pts (list (car pts)))))
       (setq res (append (reverse (mapcar 'list pts (cdr pts))) res))))
    (setq i (1+ i)))
  ;; on enlève les segments de longueur nulle
  (setq pts nil)
  (foreach s res (if (> (distance (car s) (cadr s)) *GF:TOL*) (setq pts (cons s pts))))
  pts
)

;; p à l'intérieur du segment ab -> distance depuis a, sinon nil
(defun gf:surseg (p a b / d tt)
  (setq d (distance a b))
  (if (> d *GF:TOL*)
    (progn
      (setq tt (/ (+ (* (- (car p) (car a)) (- (car b) (car a)))
                     (* (- (cadr p) (cadr a)) (- (cadr b) (cadr a)))) d))
      (if (and (> tt *GF:TOL*) (< tt (- d *GF:TOL*))
               (< (distance p (polar a (angle a b) tt)) *GF:TOL*))
        tt)))
)

;;; ---------------------------------------------------------------------------
;;; Réseau : nœuds + arêtes
;;;   *gf-noeuds* = liste de points (index = position)
;;;   arêtes      = liste de (i j) avec i < j
;;; ---------------------------------------------------------------------------
(defun gf:noeud (p / i r)
  (setq i 0)
  (foreach q *gf-noeuds* (if (and (null r) (< (distance p q) *GF:TOL*)) (setq r i)) (setq i (1+ i)))
  (if r r (progn (setq *gf-noeuds* (append *gf-noeuds* (list p))) (1- (length *gf-noeuds*))))
)

(defun gf:reseau (segs / pts cut tt a b aretes i j e prev)
  ;; tous les bouts de segments
  (foreach s segs (setq pts (cons (car s) (cons (cadr s) pts))))
  (setq *gf-noeuds* nil)
  (foreach s segs
    (setq a (car s) b (cadr s) cut nil)
    ;; un bout d'un autre segment posé au milieu de celui-ci = point de coupure (T)
    (foreach p pts (if (setq tt (gf:surseg p a b)) (setq cut (cons tt cut))))
    (setq prev (gf:noeud a))
    (foreach tt (gf:tri cut)
      (setq j (gf:noeud (polar a (angle a b) tt)))
      (if (/= j prev) (setq aretes (cons (if (< prev j) (list prev j) (list j prev)) aretes)))
      (setq prev j))
    (setq j (gf:noeud b))
    (if (/= j prev) (setq aretes (cons (if (< prev j) (list prev j) (list j prev)) aretes))))
  ;; doublons (côtés communs dessinés deux fois)
  (setq e nil)
  (foreach x aretes (if (not (member x e)) (setq e (cons x e))))
  e
)

(defun gf:voisins (i aretes / r)
  (foreach x aretes
    (cond ((= (car x) i) (setq r (cons (cadr x) r)))
          ((= (cadr x) i) (setq r (cons (car x) r)))))
  r
)
(defun gf:pt (i) (nth i *gf-noeuds*))
(defun gf:dir (i j) (angle (gf:pt i) (gf:pt j)))
(defun gf:opposes (a b) (< (abs (+ 1.0 (cos (- a b)))) 1e-4))

;; type d'un nœud : (FIN) (PASSE a b) (ANGLE a b) (T m1 m2 branche) (X)
(defun gf:type (i aretes / v d a b c)
  (setq v (gf:voisins i aretes) d (length v))
  (cond
    ((= d 1) (list 'FIN))
    ((= d 2)
     (if (gf:opposes (gf:dir i (car v)) (gf:dir i (cadr v)))
       (list 'PASSE (car v) (cadr v))
       (list 'ANGLE (car v) (cadr v))))
    ((= d 3)
     (setq a (car v) b (cadr v) c (caddr v))
     (cond ((gf:opposes (gf:dir i a) (gf:dir i b)) (list 'T a b c))
           ((gf:opposes (gf:dir i a) (gf:dir i c)) (list 'T a c b))
           ((gf:opposes (gf:dir i b) (gf:dir i c)) (list 'T b c a))
           (T (list 'X))))
    (T (list 'X)))
)

;; tronçons droits : chaînes de nœuds passant par les nœuds PASSE
(defun gf:troncons (aretes types / faits res ch cur prev nxt ty)
  (foreach x aretes
    (if (not (member x faits))
      (progn
        (setq faits (cons x faits) ch (list (car x) (cadr x)))
        ;; vers l'avant
        (setq prev (car x) cur (cadr x))
        (while (and (= (car (setq ty (nth cur types))) 'PASSE)
                    (setq nxt (if (= (cadr ty) prev) (caddr ty) (cadr ty)))
                    (not (member (gf:cle cur nxt) faits)))
          (setq faits (cons (gf:cle cur nxt) faits) ch (append ch (list nxt)) prev cur cur nxt))
        ;; vers l'arrière
        (setq prev (cadr x) cur (car x))
        (while (and (= (car (setq ty (nth cur types))) 'PASSE)
                    (setq nxt (if (= (cadr ty) prev) (caddr ty) (cadr ty)))
                    (not (member (gf:cle cur nxt) faits)))
          (setq faits (cons (gf:cle cur nxt) faits) ch (cons nxt ch) prev cur cur nxt))
        (setq res (cons ch res)))))
  res
)
(defun gf:cle (i j) (if (< i j) (list i j) (list j i)))

;; composantes connexes : liste de listes de nœuds
(defun gf:composantes (n aretes / vu res pile c i j k)
  (setq i 0)
  (while (< i n)
    (if (not (member i vu))
      (progn
        (setq pile (list i) c nil)
        (while pile
          (setq j (car pile) pile (cdr pile))
          (if (not (member j vu))
            (progn (setq vu (cons j vu) c (cons j c))
                   (foreach k (gf:voisins j aretes) (if (not (member k vu)) (setq pile (cons k pile)))))))
        (setq res (cons c res))))
    (setq i (1+ i)))
  res
)

;; distances (le long des rails) depuis la source, sur une composante
(defun gf:distances (src comp aretes / dist chg d k nd)
  (setq dist (list (cons src 0.0)) chg T)
  (while chg
    (setq chg nil)
    (foreach x aretes
      (foreach sens (list x (reverse x))
        (if (setq d (cdr (assoc (car sens) dist)))
          (progn
            (setq k (cadr sens) nd (+ d (distance (gf:pt (car sens)) (gf:pt k))))
            (if (or (null (assoc k dist)) (< nd (- (cdr (assoc k dist)) 1e-9)))
              (setq dist (cons (cons k nd) (gf:sans-cle k dist)) chg T)))))))
  dist
)
(defun gf:sans-cle (k l / r)
  (foreach x l (if (/= (car x) k) (setq r (cons x r))))
  (reverse r)
)

;; "proximité" d'un point avec le tableau (plus grand = plus près)
(defun gf:score (p)
  (if (numberp *gf-tab*)
    (+ (* (car p) (cos *gf-tab*)) (* (cadr p) (sin *gf-tab*)))
    (- (distance p *gf-tab*)))
)

;;; ---------------------------------------------------------------------------
;;; Calepinage d'un tronçon droit
;;; ---------------------------------------------------------------------------
(defun gf:retrait (ty)
  (cond ((= ty 'ANGLE) *GF:RETRAIT-ANGLE*)
        ((member ty '(TB TH)) *GF:RETRAIT-T*)
        ((= ty 'ALIM) *GF:RETRAIT-ALIM*)
        ((= ty 'CAP) *GF:RETRAIT-BOUCHON*)
        (T 0.0))
)

;; combinaison relevée sur les plans IBA :
;;  1. le moins de pièces ; 2. sans découpe si possible ; 3. le plus de 3 m.
;;  Découpe entre COUPE-MINI et 3 m. Renvoie (n3 n2 découpe).
(defun gf:combinaison (u / L1 L2 n1 n2 r1 r best sc bsc)
  (setq L1 (car (car *gf-rails*)) L2 (car (cadr *gf-rails*))
        n1 (fix (/ (+ u 0.0005) L1)))
  (while (>= n1 0)
    (setq r1 (- u (* n1 L1)) n2 (fix (/ (+ r1 0.0005) L2)))
    (while (>= n2 0)
      (setq r (- r1 (* n2 L2)))
      (if (< (abs r) *GF:RESTE-IGNORE*) (setq r 0.0))
      (if (or (= r 0.0) (and (>= r (- *GF:COUPE-MINI* 0.0005)) (<= r (+ L1 0.0005))))
        (progn
          (setq sc (- (+ (* 1000 (+ n1 n2 (if (> r 0.0) 1 0))) (if (> r 0.0) 100 0)) n1))
          (if (or (null bsc) (< sc bsc)) (setq bsc sc best (list n1 n2 r)))))
      (setq n2 (1- n2)))
    (setq n1 (1- n1)))
  (if best best
    (progn
      (setq n1 (fix (/ (+ u 0.0005) L1)) r1 (- u (* n1 L1))
            n2 (fix (/ (+ r1 0.0005) L2)) r (- r1 (* n2 L2)))
      (list n1 n2 (if (> r *GF:RESTE-IGNORE*) r 0.0))))
)

;; découpe : rail dessiné (contour + axe, DUCALQUE) + picto + texte fond jaune
(defun gf:decoupe (p1 p2 len / ang n w lec bas m pd)
  (setq ang (angle p1 p2) n (+ ang (* 0.5 pi)) w (/ *GF:LARGEUR-RAIL* 2.0))
  (gf:pl (list (polar p1 n (- w)) (polar p2 n (- w)) (polar p2 n w) (polar p1 n w)) T *gf-cal-rail*)
  (gf:pl (list p1 p2) nil *gf-cal-rail*)
  (setq lec (gf:lecture)
        bas (- lec (* 0.5 pi))
        m   (polar p1 ang (/ (distance p1 p2) 2.0))
        pd  (polar m bas 0.085))
  (gf:ins *gf-danger* pd lec 1.0 *gf-cal-picto* T)
  (gf:mtext-fond (polar pd bas 0.10) (strcat "Rail de " (rtos len 2 *GF:DECIMALES*) "m") lec *gf-cal-picto*)
  (setq *gf-coupes* (cons len *gf-coupes*))
)

;; rail standard (bloc tourné pour que son texte se lise)
(defun gf:rail (p1 p2 spec)
  (if (gf:lisible (angle p1 p2))
    (gf:ins spec p1 (angle p1 p2) 1.0 *gf-cal-rail* nil)
    (gf:ins spec p2 (angle p2 p1) 1.0 *gf-cal-rail* nil))
)

;; la découpe va-t-elle au DÉBUT du tronçon a->b ?  (règle : à droite et en bas
;; de la feuille)
(defun gf:coupe-au-debut (ang / lec)
  (setq lec (gf:lecture))
  (if (>= (abs (cos (- ang lec))) 0.7)
    (< (cos (- ang lec)) 0.0)                    ; horizontal : découpe à droite
    (< (cos (- ang (- lec (* 0.5 pi)))) 0.0))    ; vertical : découpe en bas
)

;; remplit le tronçon a->b ; ta / tb = type des extrémités (CAP ALIM ANGLE TB TH X)
(defun gf:troncon (a b ta tb / ang d u pos combi pieces debut p1 jonctions)
  (setq ang (angle a b) d (distance a b)
        u (- d (gf:retrait ta) (gf:retrait tb)))
  ;; bouchons et alimentation
  (if (= ta 'CAP) (gf:ins *gf-bouchon* a (+ ang pi) 1.0 *gf-cal-rail* T))
  (if (= tb 'CAP) (gf:ins *gf-bouchon* b ang 1.0 *gf-cal-rail* T))
  (if (= ta 'ALIM) (gf:ins *gf-alim* a (if (= (caddr *gf-alim*) 'INT) ang (+ ang pi)) 1.0 *gf-cal-rail* T))
  (if (= tb 'ALIM) (gf:ins *gf-alim* b (if (= (caddr *gf-alim*) 'INT) (+ ang pi) ang) 1.0 *gf-cal-rail* T))
  (if (<= u *GF:RESTE-IGNORE*)
    (gf:alerte (strcat "Côté trop court (" (rtos d 2 3) " m) : aucun rail posé."))
    (progn
      ;; liste des pièces dans l'ordre : (longueur spec) ; spec nil = découpe
      (setq combi (gf:combinaison u))
      (foreach x *gf-rails*
        (repeat (car combi) (setq pieces (append pieces (list (list (car x) (cadr x))))))
        (setq combi (cdr combi)))
      (setq u (- u (apply '+ (mapcar 'car pieces))
                 (* *GF:RETRAIT-CONN* (if (> (car combi) 0.0) (length pieces) (max 0 (1- (length pieces)))))))
      (if (> u *GF:RESTE-IGNORE*)
        (progn
          (if (< u (- *GF:COUPE-MINI* 0.0005))
            (gf:alerte (strcat "Découpe courte de " (rtos u 2 3) " m (côté de " (rtos d 2 3) " m).")))
          (if (gf:coupe-au-debut ang)
            (setq pieces (cons (list u nil) pieces))
            (setq pieces (append pieces (list (list u nil)))))))
      ;; pose
      (setq pos (gf:retrait ta) debut T)
      (foreach pc pieces
        (if (not debut)
          (setq jonctions (cons (polar a ang (+ pos (/ *GF:RETRAIT-CONN* 2.0))) jonctions)
                pos (+ pos *GF:RETRAIT-CONN*)))
        (setq p1 (polar a ang pos))
        (if (cadr pc) (gf:rail p1 (polar a ang (+ pos (car pc))) (cadr pc))
                      (gf:decoupe p1 (polar a ang (+ pos (car pc))) (car pc)))
        (setq *gf-total* (+ *gf-total* (car pc)) pos (+ pos (car pc)) debut nil))
      ;; connecteurs posés après les rails : ils passent au-dessus
      (foreach p jonctions (gf:ins *gf-conn* p ang 1.0 *gf-cal-rail* T))))
)

;;; ---------------------------------------------------------------------------
;;; Pose complète
;;; ---------------------------------------------------------------------------
(defun gf:poser (ss / segs aretes n types i comps src fins dist tb ta ch a b t2 ty
                     v ab ah amont f alims)
  (setq segs   (gf:segments ss)
        aretes (gf:reseau segs)
        n      (length *gf-noeuds*)
        i 0 types nil)
  (while (< i n) (setq types (append types (list (gf:type i aretes))) i (1+ i)))

  ;; --- sources d'alimentation et sens du courant, par réseau ---------------
  (setq *gf-dist* nil)
  (foreach comp (gf:composantes n aretes)
    (setq fins nil src nil)
    (foreach k comp (if (= (car (nth k types)) 'FIN) (setq fins (cons k fins))))
    (foreach k (if fins fins comp)
      (if (or (null src) (and *gf-tab* (> (gf:score (gf:pt k)) (gf:score (gf:pt src)))))
        (setq src k)))
    (cond
      ((null *gf-tab*)
       (if fins (gf:alerte "Un rail ouvert n'a pas d'alimentation (aucun tableau indiqué).")))
      ;; une forme fermée n'a jamais d'alimentation
      (fins (setq alims (cons src alims))))
    (setq *gf-dist* (append (gf:distances src comp aretes) *gf-dist*)))

  ;; --- tronçons droits -------------------------------------------------------
  (foreach ch (gf:troncons aretes types)
    (setq a (car ch) b (last ch))
    (setq ta (gf:bout a (cadr ch) types alims)
          tb (gf:bout b (nth (- (length ch) 2) ch) types alims))
    (gf:troncon (gf:pt a) (gf:pt b) ta tb))

  ;; --- coudes, T, croisements, alimentation des cadres fermés ---------------
  (setq i 0)
  (foreach ty types
    (cond
      ((= (car ty) 'ANGLE)
       (setq v (gf:pt i)
             ab (gf:dir i (cadr ty))     ; branche 1 -> X du bloc
             ah (gf:dir i (caddr ty)))   ; branche 2 -> Y du bloc
       (gf:ins *gf-coude* (polar v ah *gf-decal*) ab (if (> (sin (- ah ab)) 0.0) 1.0 -1.0)
               *gf-cal-rail* T))
      ((= (car ty) 'T)
       (setq v (gf:pt i) ab (gf:dir i (cadddr ty)))
       ;; côté amont du rail principal = voisin le plus proche de l'alimentation
       (setq amont (if (<= (gf:d (cadr ty)) (gf:d (caddr ty))) (cadr ty) (caddr ty))
             ah (gf:dir amont i)
             f (< (sin (- ab ah)) 0.0))                 ; T = dérivation à droite
       (if *GF:T-INVERSER* (setq f (not f)))
       (gf:ins (if f *gf-t2* *gf-t1*) (polar v ab *GF:RETRAIT-T*) (+ ab (* 0.5 pi)) 1.0 *gf-cal-rail* T))
      ((= (car ty) 'X)
       (gf:alerte (strcat "Croisement de plus de 3 rails (ou en biais) non géré au point "
                          (rtos (car (gf:pt i)) 2 2) ", " (rtos (cadr (gf:pt i)) 2 2) "."))))
    (setq i (1+ i)))
)
(defun gf:d (k / x) (if (setq x (assoc k *gf-dist*)) (cdr x) 1e99))

;; type de l'extrémité k d'un tronçon dont le nœud voisin est j
(defun gf:bout (k j types alims / ty)
  (setq ty (nth k types))
  (cond
    ((= (car ty) 'FIN) (if (member k alims) 'ALIM 'CAP))
    ((= (car ty) 'ANGLE) 'ANGLE)
    ((= (car ty) 'T) (if (= j (cadddr ty)) 'TB 'TH))
    (T 'X))
)

;; texte sans les codes de mise en forme des textes multilignes
;; ex : "\pxt4;{\fArial|b0|i1|c0|p34;Rail de\P2,2m}" -> "Rail de 2,2m"
(defun gf:texte-brut (s / i c n r)
  (setq i 1 r "")
  (while (<= i (strlen s))
    (setq c (substr s i 1))
    (cond
      ((and (= c "\\") (< i (strlen s)))
       (setq n (substr s (1+ i) 1))
       (cond ((wcmatch n "P,`~") (setq r (strcat r " ") i (+ i 2)))
             ((wcmatch n "\\,{,}") (setq r (strcat r n) i (+ i 2)))
             ((wcmatch n "L,l,O,o,K,k") (setq i (+ i 2)))
             (T (while (and (<= i (strlen s)) (/= (substr s i 1) ";")) (setq i (1+ i)))
                (setq i (1+ i)))))
      ((wcmatch c "{,}") (setq i (1+ i)))
      (T (setq r (strcat r c) i (1+ i)))))
  r
)

;; longueur lue dans un texte de découpe "Rail de 1.55m" / "Rail 0,4m" ; nil sinon
(defun gf:longueur-texte (s / i c n)
  (setq s (gf:texte-brut s))
  (if (wcmatch (strcase s) "RAIL DE #*M*,RAIL #*M*")
    (progn
      (setq i 1 n "")
      (while (and (<= i (strlen s)) (not (wcmatch (substr s i 1) "#"))) (setq i (1+ i)))
      (while (and (<= i (strlen s)) (member (setq c (substr s i 1)) '("0" "1" "2" "3" "4" "5" "6" "7" "8" "9" "." ",")))
        (setq n (strcat n (if (= c ",") "." c)) i (1+ i)))
      (if (> (atof n) 0.0) (atof n))))
)

(setq *GF:LIGNES-METRE*
  '((R3 "Rails 3 m pleins") (R2 "Rails 2 m pleins")
    (D2 "Rails 2 m à tailler (découpes jusqu'à 2 m)") (D3 "Rails 3 m à tailler (découpes de plus de 2 m)")
    (ANG "Angles") (T1 "T gauche") (T2 "T droit")
    (CONN "Connecteurs") (BOU "Bouchons") (ALIM "Alimentations")))

;; tableau du métré : liste de (gamme désignation quantité)
(defun gf:tableau-metre (roles / tab n)
  (foreach l *GF:LIGNES-METRE*
    (setq n 0)
    (foreach r roles (if (= r (car l)) (setq n (1+ n))))
    (setq tab (cons (list (cadr l) n) tab)))
  (reverse tab)
)

;; tableau du métré dans le plan, dans le sens de l'écran ; p = coin haut-gauche
(defun gf:dessiner-tableau (tab p / h y c1 c2 lec up)
  (setq h *GF:HAUTEUR-TABLEAU* y 0.0 c1 (* h 34) c2 (* h 7)
        lec (gf:lecture) up (+ lec (* 0.5 pi)))
  (defun gf:tuv (u v) (polar (polar p lec u) up v))
  (defun gf:tl (a b) (entmake (list '(0 . "LINE") (cons 8 (getvar "CLAYER")) (cons 10 (gf:3d a)) (cons 11 (gf:3d b)))))
  (defun gf:tx (pt s) (entmake (list '(0 . "TEXT") (cons 8 (getvar "CLAYER")) (cons 10 (gf:3d pt)) (cons 40 h) (cons 1 s) (cons 50 lec))))
  (foreach r (cons (list "Désignation" "Qté") (mapcar '(lambda (x) (list (car x) (itoa (cadr x)))) tab))
    (gf:tl (gf:tuv 0.0 y) (gf:tuv (+ c1 c2) y))
    (gf:tx (gf:tuv (* 0.3 h) (- y (* 1.4 h))) (car r))
    (gf:tx (gf:tuv (+ c1 (* 0.3 h)) (- y (* 1.4 h))) (cadr r))
    (setq y (- y (* 2.0 h))))
  (gf:tl (gf:tuv 0.0 y) (gf:tuv (+ c1 c2) y))
  (foreach dx (list 0.0 c1 (+ c1 c2))
    (gf:tl (gf:tuv dx 0.0) (gf:tuv dx y)))
)

(defun gf:csv (tab / fic f)
  (setq fic (strcat (getvar "DWGPREFIX")
                    (substr (getvar "DWGNAME") 1 (max 1 (- (strlen (getvar "DWGNAME")) 4)))
                    "_rails.csv"))
  (if (setq f (open fic "w"))
    (progn
      (write-line "Désignation;Quantité" f)
      (foreach r tab (write-line (strcat (car r) ";" (itoa (cadr r))) f))
      (close f)
      fic))
)

;;; ---------------------------------------------------------------------------
;;; Exécution d'une pose (commune à "Pose sur un tracé" et "Ajout manuel")
;;; ---------------------------------------------------------------------------
;; tab = point du tableau, angle (direction) ou nil
(defun gf:executer (ss tab)
  (setq *gf-cnt* nil *gf-coupes* nil *gf-alertes* nil *gf-total* 0.0
        *gf-crees* (ssadd) *gf-devant* (ssadd) *gf-tab* tab)
  (gf:preparer)
  (gf:poser ss)
  ;; connecteurs, angles, T, alimentations, pictos au premier plan
  (if (> (sslength *gf-devant*) 0) (command "_.DRAWORDER" *gf-devant* "" "_F"))
  (gf:bilan)
)

;; lignes du bilan (pour la fenêtre de fin ou la ligne de commande)
(defun gf:bilan (/ l)
  (setq l (list (strcat "Calque des rails :\t" *gf-cal-rail*)
                (strcat "Longueur totale de rail :\t" (rtos *gf-total* 2 2) " m")
                ""
                (strcat "Rails 3 m pleins :\t" (itoa (gf:get (gf:nom (cadr (car *gf-rails*))))))
                (strcat "Rails 2 m pleins :\t" (itoa (gf:get (gf:nom (cadr (cadr *gf-rails*))))))
                (strcat "Rails coupés :\t" (itoa (length *gf-coupes*)))))
  (foreach x (gf:tri *gf-coupes*) (setq l (append l (list (strcat "      Rail de " (rtos x 2 2) " m\t")))))
  (foreach x (list (list "Connecteurs" *gf-conn*) (list "Angles" *gf-coude*)
                   (list "T gauche" *gf-t1*) (list "T droit" *gf-t2*)
                   (list "Bouchons" *gf-bouchon*) (list "Alimentations" *gf-alim*))
    (setq l (append l (list (strcat (car x) " :\t" (itoa (gf:get (gf:nom (cadr x)))))))))
  (if *gf-alertes*
    (setq l (append l (list "" "À vérifier :") (mapcar '(lambda (m) (strcat "  ! " m)) (reverse *gf-alertes*)))))
  l
)

;; position du tableau d'après le choix de l'étape 4
(defun gf:tableau (/ lec)
  (setq lec (gf:lecture))
  (cond ((= *gf-tab-mode* "Droite") lec)
        ((= *gf-tab-mode* "Gauche") (+ lec pi))
        ((= *gf-tab-mode* "Haut")   (+ lec (* 0.5 pi)))
        ((= *gf-tab-mode* "Bas")    (- lec (* 0.5 pi)))
        ((= *gf-tab-mode* "Clic")   *gf-tab-pt*)
        (T nil))
)

(defun gf:supprimer (ss / i)
  (setq i 0)
  (while (< i (sslength ss)) (entdel (ssname ss i)) (setq i (1+ i)))
)

;;; ---------------------------------------------------------------------------
;;; Ajout manuel
;;; ---------------------------------------------------------------------------
;; objet provisoire (tracé d'axe) qui sert de base à la pose, puis est effacé
(defun gf:tmp-pl (pts ferme / l)
  (setq l (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 *gf-cal-rail*)
                '(100 . "AcDbPolyline") (cons 90 (length pts)) (cons 70 (if ferme 1 0))))
  (foreach p pts (setq l (append l (list (cons 10 (gf:2d p))))))
  (entmake l)
  (entlast)
)

;; direction choisie par l'utilisateur (Entrée = horizontale de la feuille)
(defun gf:direction (p0 msg / p2)
  (setq p2 (getpoint p0 msg))
  (if p2 (angle (gf:scg p0) (gf:scg p2)) (gf:lecture))
)

;; place la forme choisie ; renvoie le bilan ou nil
(defun gf:cote (k) (= (cdr (assoc k *gf-cotes*)) "1"))
;; place à ajouter au bout des rails horizontaux, côté gauche ou droit :
;; un angle si un côté vertical rejoint le haut ou le bas, un T s'il ne
;; rejoint que le rail du milieu, rien sinon
(defun gf:bout-horiz (cote h b m)
  (cond ((and cote (or h b)) *GF:RETRAIT-ANGLE*)
        ((and cote m) *GF:RETRAIT-T*)
        (T 0.0))
)
(setq *GF:COTES-ALIM* '("Gauche" "Droite" "Haut" "Bas"))

;; place la forme cochée ; renvoie le bilan ou nil
;; Les longueurs saisies sont des longueurs de RAIL : la place des angles
;; (6,3 cm) est ajoutée seulement là où deux côtés cochés se rejoignent.
(defun gf:manuel-placer (/ ra lec up h b g d m L W Lax Wax p0 tmp tab res)
  (setq ra *GF:RETRAIT-ANGLE* lec (gf:lecture) up (+ lec (* 0.5 pi))
        h (gf:cote "haut") b (gf:cote "bas") g (gf:cote "gauche") d (gf:cote "droite") m (gf:cote "milieu")
        L (atof *gf-man-long*) W (atof *gf-man-larg*)
        Lax (+ L (gf:bout-horiz g h b m) (gf:bout-horiz d h b m))
        Wax (+ W (if (and b (or g d)) ra 0.0) (if (and h (or g d)) ra 0.0))
        tmp (ssadd))
  (if (setq p0 (getpoint "\nCliquez le coin EN BAS À GAUCHE de la forme (comme sur le schéma) : "))
    (progn
      (setq p0 (gf:scg p0))
      (defun gf:uv (u v) (polar (polar p0 lec u) up v))
      (if b (ssadd (gf:tmp-pl (list (gf:uv 0.0 0.0) (gf:uv Lax 0.0)) nil) tmp))
      (if h (ssadd (gf:tmp-pl (list (gf:uv 0.0 Wax) (gf:uv Lax Wax)) nil) tmp))
      (if g (ssadd (gf:tmp-pl (list (gf:uv 0.0 0.0) (gf:uv 0.0 Wax)) nil) tmp))
      (if d (ssadd (gf:tmp-pl (list (gf:uv Lax 0.0) (gf:uv Lax Wax)) nil) tmp))
      (if m (ssadd (gf:tmp-pl (list (gf:uv 0.0 (/ Wax 2.0)) (gf:uv Lax (/ Wax 2.0))) nil) tmp))
      ;; côté de l'alimentation (pour une forme ouverte)
      (setq tab (nth *gf-man-alim* (list (+ lec pi) lec up (+ up pi))))
      (command "_.UNDO" "_BEGIN")
      (setq res (gf:executer tmp tab))
      (gf:supprimer tmp)
      (command "_.UNDO" "_END")
      res))
)

;;; ---------------------------------------------------------------------------
;;; Métré
;;; ---------------------------------------------------------------------------
;; catalogue : NOM -> (rôle gamme) ; rôles R3 R2 ANG CONN BOU ALIM T1 T2 DEC
(defun gf:catalogue (/ r)
  (foreach x *GF:ANCIENS* (setq r (cons (list (strcase (car x)) (cadr x) (caddr x)) r)))
  (foreach p *GF:PIECES*
    (setq r (cons (list (strcase (cadr p))
                        (cdr (assoc (car p) '((RAIL3 . R3) (RAIL2 . R2) (ANGLE . ANG) (TG . T1) (TD . T2)
                                              (CONN . CONN) (BOUCHON . BOU) (ALIM . ALIM))))
                        nil)
                  r)))
  r
)

;; un calque à ignorer pour le métré (légende, cartouche) ou éteint / gelé ?
(defun gf:calque-ignore (lay / t1)
  (or (wcmatch (strcase lay) *GF:CALQUES-IGNORES*)
      (and (setq t1 (tblsearch "LAYER" lay))
           (or (< (cdr (assoc 62 t1)) 0) (= 1 (logand 1 (cdr (assoc 70 t1)))))))
)

;; renvoie la liste des rôles comptés (R3 R2 D2 D3 ANG T1 T2 CONN BOU ALIM)
(defun gf:metre (ss / cat i e ed typ x L res)
  (setq cat (gf:catalogue) i 0)
  (while (< i (sslength ss))
    (setq e (ssname ss i) ed (entget e) typ (cdr (assoc 0 ed)))
    (if (not (gf:calque-ignore (cdr (assoc 8 ed))))
      (cond
        ((and (= typ "INSERT") (setq x (assoc (strcase (cdr (assoc 2 ed))) cat)))
         (setq res (cons (if (= (cadr x) 'DEC) 'D2 (cadr x)) res)))
        ((and (member typ '("TEXT" "MTEXT")) (setq L (gf:longueur-texte (cdr (assoc 1 ed)))))
         (setq res (cons (if (<= L 2.0) 'D2 'D3) res)))))
    (setq i (1+ i)))
  res
)

;; lignes affichées dans la liste
(defun gf:lignes-metre (tab / l)
  (foreach r tab (setq l (append l (list (strcat "   " (car r) "\t" (itoa (cadr r)))))))
  l
)

(defun gf:calculer-metre (ss)
  (setq *gf-metre-tab* (gf:tableau-metre (gf:metre ss))
        *gf-metre-lignes* (gf:lignes-metre *gf-metre-tab*))
)
(defun gf:tout-le-dessin ()
  (ssget "_X" (list '(0 . "INSERT,TEXT,MTEXT") (cons 410 (getvar "CTAB"))))
)
(defun gf:selection-metre ()
  (princ "\nFaites une fenêtre autour des rails, des pièces et des textes \"Rail de ...\" à compter, puis Entrée :")
  (ssget '((0 . "INSERT,TEXT,MTEXT")))
)

;;; ---------------------------------------------------------------------------
;;; Fenêtre à onglets (DCL écrit dans le dossier temporaire)
;;; ---------------------------------------------------------------------------
(setq *GF:DCL-ONGLETS*
  (list
    "  : row { fixed_width = true; alignment = centered;"
    "    : button { key = \"ong_lisp\"; label = \"<  Retour aux outils\"; }"
    "    : spacer { width = 3; }"
    "    : button { key = \"ong_pose\";   label = \"  Pose sur un tracé  \"; }"
    "    : button { key = \"ong_manuel\"; label = \"  Ajout manuel  \"; }"
    "    : button { key = \"ong_metre\";  label = \"  Rails à commander  \"; } }"
    "  : spacer { height = 0.5; }"))

(setq *GF:DCL-CALQUES*
  (list
    "  : boxed_column { label = \"Étape 2 sur 4 : calque des rails\";"
    "    : popup_list { key = \"calrail\"; width = 60; } }"
    "  : boxed_column { label = \"Étape 3 sur 4 : calque des annotations\";"
    "    : text { label = \"Pictos ! et textes des rails coupés.\"; }"
    "    : popup_list { key = \"calpicto\"; width = 60; } }"))

(defun gf:dcl (/ f fic)
  (setq fic (strcat (getvar "TEMPPREFIX") "LispGrandFrais.dcl"))
  (if (setq f (open fic "w"))
    (progn
      (foreach l
        (append
          ;; ----- onglet 1 : pose sur un tracé -----
          (list "gf_pose : dialog { label = \"IBA - Grand Frais\";")
          *GF:DCL-ONGLETS*
          (list
            "  : text { label = \"Si le dessin contient déjà les blocs IBA (rail, angle, T, connecteur, bouchon, alimentation), ils servent de modèle.\"; }"
            "  : text { label = \"Sur un plan vierge, les pièces du kit IBA intégré sont créées automatiquement.\"; }"
            "  : boxed_column { label = \"Étape 1 sur 4 : formes à transformer\";"
            "    : text { label = \"Sélectionnez les rectangles, lignes ou polylignes tracés dans l'axe des rails.\"; }"
            "    : row { : button { key = \"sel\"; label = \"Sélectionner  <\"; fixed_width = true; }"
            "            : text { key = \"nbsel\"; width = 40; } } }")
          *GF:DCL-CALQUES*
          (list
            "  : boxed_column { label = \"Étape 4 sur 4 : emplacement du tableau électrique\";"
            "    : text { label = \"Le tableau donne la direction des alimentations : elles sont posées de ce côté.\"; }"
            "    : text { label = \"À l'opposé, le rail se termine par un bouchon.\"; }"
            "    : radio_column { key = \"tab\";"
            "      : radio_button { key = \"Clic\";   label = \"Je clique sur le tableau dans le plan\"; }"
            "      : radio_button { key = \"Haut\";   label = \"En haut de la feuille\"; }"
            "      : radio_button { key = \"Bas\";    label = \"En bas de la feuille\"; }"
            "      : radio_button { key = \"Gauche\"; label = \"À gauche de la feuille\"; }"
            "      : radio_button { key = \"Droite\"; label = \"À droite de la feuille\"; }"
            "      : radio_button { key = \"Aucun\";  label = \"Pas d'alimentation\"; } }"
            "    : row { : button { key = \"pick\"; label = \"Cliquer sur le tableau  <\"; fixed_width = true; }"
            "            : text { key = \"tabinfo\"; width = 30; } } }"
            "  : text { key = \"err\"; width = 60; }"
            "  : row { : button { key = \"accept\"; label = \"Poser les rails\"; is_default = true; fixed_width = true; }"
            "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
            "          : button { key = \"cancel\"; label = \"Fermer\"; is_cancel = true; fixed_width = true; } }"
            "}"
          ;; ----- onglet 2 : ajout manuel -----
            "gf_manuel : dialog { label = \"IBA - Grand Frais\";")
          *GF:DCL-ONGLETS*
          (list
            "  : text { label = \"Si le dessin contient déjà les blocs IBA (rail, angle, T, connecteur, bouchon, alimentation), ils servent de modèle.\"; }"
            "  : text { label = \"Sur un plan vierge, les pièces du kit IBA intégré sont créées automatiquement.\"; }"
            "  : text { label = \"Cochez les côtés à poser (ou cliquez dessus sur le schéma), tapez les longueurs de rail, puis cliquez sur Placer.\"; }"
            "  : row {"
            "    : boxed_column { label = \"Forme (cochez ou cliquez sur les côtés)\"; children_alignment = centered;"
            "      : toggle { key = \"haut\"; label = \"Haut\"; fixed_width = true; alignment = centered; }"
            "      : row { children_alignment = centered; fixed_width = true; alignment = centered;"
            "        : toggle { key = \"gauche\"; label = \"Gauche\"; fixed_width = true; }"
            "        : image_button { key = \"schema\"; width = 40; height = 12; color = -15; fixed_width = true; fixed_height = true; }"
            "        : toggle { key = \"droite\"; label = \"Droite\"; fixed_width = true; } }"
            "      : toggle { key = \"bas\"; label = \"Bas\"; fixed_width = true; alignment = centered; }"
            "      : toggle { key = \"milieu\"; label = \"Rail au milieu (horizontal)\"; fixed_width = true; alignment = centered; }"
            "      : text { key = \"txtlong\"; alignment = centered; width = 50; }"
            "    }"
            "    : boxed_column { label = \"Dimensions et calques\";"
            "      : edit_box { key = \"long\"; label = \"LONGUEUR (haut, bas, milieu) en m :\"; edit_width = 7; }"
            "      : edit_box { key = \"larg\"; label = \"LARGEUR (gauche, droite) en m :\"; edit_width = 7; }"
            "      : text { label = \"Ce sont des longueurs de rail : les angles sont ajoutés.\"; }"
            "      : spacer { height = 1; }"
            "      : popup_list { key = \"alim\"; label = \"Alimentation du côté :\"; width = 40; }"
            "      : text { label = \"(utile seulement si la forme n'est pas fermée)\"; }"
            "      : spacer { height = 1; }"
            "      : popup_list { key = \"calrail\"; label = \"Calque des rails :\"; width = 50; }"
            "      : popup_list { key = \"calpicto\"; label = \"Calque des annotations :\"; width = 50; }"
            "    }"
            "  }"
            "  : text { key = \"err\"; width = 60; }"
            "  : text { key = \"info\"; width = 60; }"
            "  : row { : button { key = \"accept\"; label = \"    Placer dans le plan  <    \"; is_default = true; fixed_width = true; }"
            "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
            "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
            "}"
          ;; ----- onglet 3 : rails à commander -----
            "gf_metre : dialog { label = \"IBA - Grand Frais\";")
          *GF:DCL-ONGLETS*
          (list
            "  : row { : button { key = \"zone\"; label = \"Compter une zone  <\"; fixed_width = true; }"
            "          : button { key = \"tout\"; label = \"Compter tout le dessin\"; fixed_width = true; } }"
            "  : text { label = \"Un rail coupé de 2 m ou moins = un rail de 2 m à tailler ; au-delà = un rail de 3 m à tailler.\"; }"
            "  : list_box { key = \"liste\"; height = 20; width = 80; tabs = \"55\"; }"
            "  : row { : button { key = \"table\"; label = \"Mettre le tableau dans le plan  <\"; }"
            "          : button { key = \"csv\";   label = \"Enregistrer pour Excel\"; }"
            "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
            "          : button { key = \"cancel\"; label = \"Fermer\"; is_cancel = true; } }"
            "  : text { key = \"info\"; width = 80; }"
            "}"
          ;; ----- fin de pose -----
            "gf_fin : dialog { label = \"IBA - Grand Frais - Pose terminée\";"
            "  : text { key = \"titre\"; width = 80; }"
            "  : list_box { key = \"liste\"; height = 18; width = 80; tabs = \"50\"; }"
            "  : toggle { key = \"suppr\"; label = \"Supprimer le tracé d'origine (décochez pour le garder)\"; }"
            "  : button { key = \"accept\"; label = \"Terminer\"; is_default = true; is_cancel = true; fixed_width = true; alignment = centered; }"
            "}")
          *IBA:DCL-LISP* *IBA:DCL-NOUVEAUX*)
        ;; une barre foncée au-dessus de chaque cadre d'étape (les bordures des
        ;; cadres eux-mêmes ne sont pas réglables dans les fenêtres AutoCAD)
        (if (wcmatch l "  : boxed_*")
          (write-line "  : image { height = 0.25; fixed_height = true; color = 250; }" f))
        (write-line l f))
      (close f)
      (if (and load_dialog (>= (setq *gf-dcl* (load_dialog fic)) 0)) *gf-dcl*)))
)

(defun gf:remplir (key lst)
  (start_list key) (foreach x lst (add_list x)) (end_list)
)
;; boutons d'onglets : l'onglet courant est grisé
(defun gf:init-onglets (actuel)
  (mode_tile (strcat "ong_" actuel) 1)
  (action_tile "ong_lisp"   "(gf:lire-tiles) (done_dialog 21)")
  (action_tile "ong_pose"   "(gf:lire-tiles) (done_dialog 10)")
  (action_tile "ong_manuel" "(gf:lire-tiles) (done_dialog 11)")
  (action_tile "ong_metre"  "(gf:lire-tiles) (done_dialog 12)")
)
(defun gf:onglet-code (res)
  (cond ((= res 10) "pose") ((= res 11) "manuel") ((= res 12) "metre") ((= res 21) "lisp") (T nil))
)
;; listes de calques
(defun gf:init-calques ()
  (gf:remplir "calrail" *gf-liste-cal*)
  (set_tile "calrail" (itoa (cond ((gf:position *gf-cal-rail* *gf-liste-cal*)) (0))))
  (gf:remplir "calpicto" *gf-liste-cal*)
  (set_tile "calpicto" (itoa (cond ((gf:position *gf-cal-picto* *gf-liste-cal*)) (0))))
)
;; lecture des champs de la fenêtre ouverte (selon l'onglet)
(defun gf:lire-tiles ()
  (cond
    ((= *gf-onglet* "pose")
     (setq *gf-cal-rail*  (nth (atoi (get_tile "calrail")) *gf-liste-cal*)
           *gf-cal-picto* (nth (atoi (get_tile "calpicto")) *gf-liste-cal*)
           *gf-tab-mode*  (get_tile "tab")))
    ((= *gf-onglet* "manuel")
     (setq *gf-cal-rail*  (nth (atoi (get_tile "calrail")) *gf-liste-cal*)
           *gf-cal-picto* (nth (atoi (get_tile "calpicto")) *gf-liste-cal*)
           *gf-man-alim*  (atoi (get_tile "alim"))
           *gf-man-larg*  (get_tile "larg")
           *gf-man-long*  (get_tile "long"))))
)

(defun gf:info-tableau ()
  (cond ((= *gf-tab-mode* "Aucun") "Aucune alimentation ne sera posée.")
        ((/= *gf-tab-mode* "Clic") "")
        (*gf-tab-pt* "Tableau indiqué.")
        (T "Tableau pas encore indiqué."))
)

;; Étape 1 : sélection des formes
(defun gf:selectionner ()
  (princ "\n\nÉtape 1 sur 4 : sélectionnez les rectangles, lignes ou polylignes tracés dans l'axe des rails,")
  (princ "\npuis appuyez sur Entrée.")
  (setq *gf-ss* (ssget '((0 . "LINE,LWPOLYLINE"))))
)
;; Étape 4 : clic sur le tableau
(defun gf:cliquer-tableau (/ p)
  (if (setq p (getpoint "\n\nÉtape 4 sur 4 : cliquez sur le tableau électrique (ou sur un point dans sa direction).\nLes alimentations seront posées de ce côté, les bouchons à l'opposé : "))
    (setq *gf-tab-pt* (gf:scg p) *gf-tab-mode* "Clic"))
)

;; fenêtre de fin de pose ; renvoie "1" si on supprime le tracé d'origine
(defun gf:fenetre-fin (lignes / suppr)
  (new_dialog "gf_fin" *gf-dcl*)
  (set_tile "titre" (strcat "Pose terminée : " (itoa (sslength *gf-crees*)) " objets créés. Vérifiez le plan."))
  (gf:remplir "liste" lignes)
  (set_tile "suppr" "1")
  (action_tile "accept" "(setq suppr (get_tile \"suppr\")) (done_dialog 1)")
  (start_dialog)
  suppr
)

;; ----- onglet 1 -----
(defun gf:onglet-pose (/ res fin lignes)
  (while (not fin)
    (new_dialog "gf_pose" *gf-dcl*)
    (gf:init-onglets "pose")
    (set_tile "nbsel" (cond ((null *gf-ss*) "Aucune forme sélectionnée.")
                            ((= (sslength *gf-ss*) 1) "1 forme sélectionnée.")
                            (T (strcat (itoa (sslength *gf-ss*)) " formes sélectionnées."))))
    (gf:init-calques)
    (set_tile "tab" *gf-tab-mode*)
    (set_tile "tabinfo" (gf:info-tableau))
    (action_tile "sel"    "(gf:lire-tiles) (done_dialog 2)")
    (action_tile "pick"   "(gf:lire-tiles) (done_dialog 3)")
    (action_tile "tab"    "(setq *gf-tab-mode* $value) (set_tile \"tabinfo\" (gf:info-tableau))")
    (action_tile "accept" "(gf:lire-tiles) (cond ((null *gf-ss*) (set_tile \"err\" \"Étape 1 : sélectionnez d'abord les formes à transformer.\")) ((and (= *gf-tab-mode* \"Clic\") (null *gf-tab-pt*)) (set_tile \"err\" \"Étape 4 : cliquez sur le tableau ou choisissez une direction.\")) (T (done_dialog 1)))")
    (action_tile "voir"   "(gf:lire-tiles) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 2) (gf:selectionner))
      ((= res 3) (gf:cliquer-tableau))
      ((= res 1)
       (command "_.UNDO" "_BEGIN")
       (setq lignes (gf:executer *gf-ss* (gf:tableau)))
       (if (= (gf:fenetre-fin lignes) "1") (gf:supprimer *gf-ss*))
       (command "_.UNDO" "_END")
       (setq *gf-ss* nil fin "fin"))
      ((gf:onglet-code res) (setq fin (gf:onglet-code res)))
      (T (setq fin "fin"))))
  fin
)

;; ----- onglet 2 -----
;; schéma : côtés cochés en bleu épais, côtés non posés en gris,
;; angles (orange) et T (rouge) là où les rails se rejoignent
(defun gf:schema (/ w h x0 y0 x1 y1 ym hh bb gg dd mm k)
  (setq w (dimx_tile "schema") h (dimy_tile "schema")
        x0 20 x1 (- w 20) y0 14 y1 (- h 14) ym (/ (+ y0 y1) 2)
        hh (gf:cote "haut") bb (gf:cote "bas") gg (gf:cote "gauche") dd (gf:cote "droite") mm (gf:cote "milieu"))
  (start_image "schema")
  (fill_image 0 0 w h -15)
  (defun gf:trait (xa ya xb yb on / k)
    (if on
      (foreach k '(-2 -1 0 1 2)
        (if (= ya yb) (vector_image xa (+ ya k) xb (+ yb k) 5) (vector_image (+ xa k) ya (+ xb k) yb 5)))
      (vector_image xa ya xb yb 8)))
  (defun gf:point (x y c) (fill_image (- x 4) (- y 4) 9 9 c))
  (gf:trait x0 y0 x1 y0 hh)
  (gf:trait x0 y1 x1 y1 bb)
  (gf:trait x0 y0 x0 y1 gg)
  (gf:trait x1 y0 x1 y1 dd)
  (gf:trait x0 ym x1 ym mm)
  ;; angles
  (if (and hh gg) (gf:point x0 y0 30)) (if (and hh dd) (gf:point x1 y0 30))
  (if (and bb gg) (gf:point x0 y1 30)) (if (and bb dd) (gf:point x1 y1 30))
  ;; T du rail du milieu
  (if (and mm gg) (gf:point x0 ym 1)) (if (and mm dd) (gf:point x1 ym 1))
  (end_image)
  (set_tile "txtlong" (strcat "LONGUEUR (horizontal) : " (get_tile "long") " m     LARGEUR (vertical) : " (get_tile "larg") " m"))
)
(defun gf:basculer (k v)
  (setq *gf-cotes* (subst (cons k v) (assoc k *gf-cotes*) *gf-cotes*))
  (gf:schema)
)
;; clic sur le schéma : le côté le plus proche du clic est coché / décoché
(defun gf:clic-schema (x y / w h dist best k ym)
  (setq w (dimx_tile "schema") h (dimy_tile "schema") ym (/ h 2))
  (foreach c (list (list "haut" (abs (- y 14))) (list "bas" (abs (- y (- h 14))))
                   (list "gauche" (abs (- x 20))) (list "droite" (abs (- x (- w 20))))
                   (list "milieu" (abs (- y ym))))
    (if (or (null dist) (< (cadr c) dist)) (setq dist (cadr c) best (car c))))
  (setq k (if (gf:cote best) "0" "1"))
  (set_tile best k)
  (gf:basculer best k)
)
(defun gf:verifier-manuel ()
  (cond
    ((not (or (gf:cote "haut") (gf:cote "bas") (gf:cote "gauche") (gf:cote "droite") (gf:cote "milieu")))
     (set_tile "err" "Cochez au moins un côté.") nil)
    ((and (or (gf:cote "haut") (gf:cote "bas") (gf:cote "milieu")) (<= (atof *gf-man-long*) 0.0))
     (set_tile "err" "Indiquez la LONGUEUR en mètres (par exemple 14).") nil)
    ((and (or (gf:cote "gauche") (gf:cote "droite")) (<= (atof *gf-man-larg*) 0.0))
     (set_tile "err" "Indiquez la LARGEUR en mètres (par exemple 2).") nil)
    (T T))
)
(defun gf:onglet-manuel (/ res fin info)
  (while (not fin)
    (new_dialog "gf_manuel" *gf-dcl*)
    (gf:init-onglets "manuel")
    (foreach c *gf-cotes*
      (set_tile (car c) (cdr c))
      (action_tile (car c) "(gf:basculer $key $value)"))
    (set_tile "long" *gf-man-long*)
    (set_tile "larg" *gf-man-larg*)
    (gf:remplir "alim" *GF:COTES-ALIM*)
    (set_tile "alim" (itoa *gf-man-alim*))
    (gf:init-calques)
    (gf:schema)
    (if info (set_tile "info" info))
    (action_tile "schema" "(gf:clic-schema $x $y)")
    (action_tile "long"   "(gf:schema)")
    (action_tile "larg"   "(gf:schema)")
    (action_tile "accept" "(gf:lire-tiles) (if (gf:verifier-manuel) (done_dialog 1))")
    (action_tile "voir"   "(gf:lire-tiles) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 1)
       (setq info (if (gf:manuel-placer)
                    (strcat "Forme posée : " (itoa (sslength *gf-crees*)) " objets. Vous pouvez en poser une autre.")
                    "Placement annulé.")))
      ((gf:onglet-code res) (setq fin (gf:onglet-code res)))
      (T (setq fin "fin"))))
  fin
)

;; ----- onglet 3 -----
(defun gf:onglet-metre (/ res fin info p ss)
  (while (not fin)
    (new_dialog "gf_metre" *gf-dcl*)
    (gf:init-onglets "metre")
    (gf:remplir "liste" (if *gf-metre-lignes* *gf-metre-lignes*
                            (list "Cliquez sur \"Compter une zone\" ou sur \"Compter tout le dessin\".")))
    (if info (set_tile "info" info))
    (action_tile "zone"   "(done_dialog 2)")
    (action_tile "tout"   "(done_dialog 4)")
    (action_tile "table"  "(if *gf-metre-tab* (done_dialog 5) (set_tile \"info\" \"Comptez d'abord une zone ou tout le dessin.\"))")
    (action_tile "csv"    "(set_tile \"info\" (cond ((null *gf-metre-tab*) \"Comptez d'abord une zone ou tout le dessin.\") ((setq p (gf:csv *gf-metre-tab*)) (strcat \"Fichier enregistré : \" p)) (T \"Impossible d'écrire le fichier : enregistrez d'abord le dessin.\")))")
    (action_tile "voir"   "(done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 2) (if (setq ss (gf:selection-metre)) (gf:calculer-metre ss)))
      ((= res 4) (if (setq ss (gf:tout-le-dessin)) (gf:calculer-metre ss)))
      ((= res 5)
       (if (setq p (getpoint "\nCliquez le coin haut-gauche du tableau dans le plan : "))
         (progn (gf:dessiner-tableau *gf-metre-tab* (gf:scg p)) (setq info "Tableau placé dans le plan."))))
      ((gf:onglet-code res) (setq fin (gf:onglet-code res)))
      (T (setq fin "fin"))))
  fin
)

;; boucle des onglets
(defun gf:interface (onglet)
  (setq *gf-liste-cal* (gf:calques) *gf-onglet* onglet)
  (if (null *gf-cal-rail*)  (setq *gf-cal-rail* (getvar "CLAYER")))
  (if (null *gf-cal-picto*) (setq *gf-cal-picto* (getvar "CLAYER")))
  (while (/= *gf-onglet* "fin")
    (setq *gf-onglet*
      (cond ((= *gf-onglet* "pose")   (gf:onglet-pose))
            ((= *gf-onglet* "manuel") (gf:onglet-manuel))
            ((= *gf-onglet* "metre")  (gf:onglet-metre))
            (T                        (iba:page-lisp)))))
  (unload_dialog *gf-dcl*)
)

;;; ---------------------------------------------------------------------------
;;; Mêmes questions en ligne de commande (si les fenêtres ne sont pas disponibles)
;;; ---------------------------------------------------------------------------
(defun gf:choisir-calque (etape quoi / e r l i)
  (setq l (gf:calques))
  (princ (strcat "\n\n" etape " : " quoi "."))
  (initget "Liste")
  (setq e (entsel "\nCliquez sur un objet déjà posé sur ce calque, ou tapez L pour afficher la liste [Liste] : "))
  (cond
    ((= e "Liste")
     (setq i 0)
     (foreach x l (princ (strcat "\n    " (itoa (setq i (1+ i))) " - " x)))
     (initget 7)
     (setq i (getint (strcat "\nNuméro du calque (de 1 à " (itoa (length l)) ") : ")))
     (setq r (nth (1- (max 1 (min i (length l)))) l)))
    (e (setq r (cdr (assoc 8 (entget (car e))))))
    (T (setq r (getvar "CLAYER"))))
  (princ (strcat "\nCalque retenu : " r))
  r
)
(defun gf:ligne-pose (/ k l)
  (gf:selectionner)
  (setq *gf-cal-rail*  (gf:choisir-calque "Étape 2 sur 4" "choisissez le calque des rails")
        *gf-cal-picto* (gf:choisir-calque "Étape 3 sur 4" "choisissez le calque des annotations (pictos ! et textes des rails coupés)"))
  (initget "Clic Haut Bas Gauche Droite Aucun")
  (setq k (getkword "\n\nÉtape 4 sur 4 : où se trouve le tableau électrique ? (alimentations de ce côté, bouchons à l'opposé) [Clic/Haut/Bas/Gauche/Droite/Aucun] <Clic> : "))
  (setq *gf-tab-mode* (if k k "Clic"))
  (if (= *gf-tab-mode* "Clic") (gf:cliquer-tableau))
  (if (and *gf-ss* (or (/= *gf-tab-mode* "Clic") *gf-tab-pt*))
    (progn
      (command "_.UNDO" "_BEGIN")
      (foreach x (gf:executer *gf-ss* (gf:tableau)) (princ (strcat "\n" x)))
      (initget "Oui Non")
      (if (/= (getkword "\n\nLe tracé d'origine va être supprimé. Voulez-vous le garder ? [Oui/Non] <Non> : ") "Oui")
        (gf:supprimer *gf-ss*))
      (command "_.UNDO" "_END"))
    (princ "\nPose annulée."))
)
(defun gf:ligne-manuel (/ k v)
  (setq k (getstring (strcat "\n\nCôtés à poser : tapez les lettres H (haut) B (bas) G (gauche) D (droite) M (milieu)"
                             "\nexemple : B = un trait, BG = un L, HBGD = un cadre fermé : ")))
  (foreach c '(("haut" . "H") ("bas" . "B") ("gauche" . "G") ("droite" . "D") ("milieu" . "M"))
    (setq *gf-cotes* (subst (cons (car c) (if (wcmatch (strcase k) (strcat "*" (cdr c) "*")) "1" "0"))
                            (assoc (car c) *gf-cotes*) *gf-cotes*)))
  (if (setq v (getreal (strcat "\nLONGUEUR de rail (haut, bas, milieu) en m <" *gf-man-long* "> : ")))
    (setq *gf-man-long* (rtos v 2 3)))
  (if (setq v (getreal (strcat "\nLARGEUR de rail (gauche, droite) en m <" *gf-man-larg* "> : ")))
    (setq *gf-man-larg* (rtos v 2 3)))
  (initget "Gauche Droite Haut Bas")
  (setq k (getkword "\nAlimentation du côté [Gauche/Droite/Haut/Bas] <Gauche> : "))
  (setq *gf-man-alim* (cond ((= k "Droite") 1) ((= k "Haut") 2) ((= k "Bas") 3) (T 0)))
  (setq *gf-cal-rail*  (gf:choisir-calque "Calque" "choisissez le calque des rails")
        *gf-cal-picto* (gf:choisir-calque "Calque" "choisissez le calque des annotations"))
  (foreach x (cond ((gf:manuel-placer)) ((list "Placement annulé."))) (princ (strcat "\n" x)))
)
(defun gf:ligne-metre (/ ss r p)
  (princ "\n(Entrée sans rien sélectionner = tout le dessin.)")
  (if (null (setq ss (gf:selection-metre))) (setq ss (gf:tout-le-dessin)))
  (if ss
    (progn
      (gf:calculer-metre ss)
      (foreach l *gf-metre-lignes* (princ (strcat "\n" l)))
      (initget "Tableau Excel Non")
      (setq r (getkword "\n\nMettre le tableau dans le plan ou enregistrer pour Excel ? [Tableau/Excel/Non] <Non> : "))
      (cond ((= r "Tableau") (if (setq p (getpoint "\nCoin haut-gauche du tableau : ")) (gf:dessiner-tableau *gf-metre-tab* (gf:scg p))))
            ((= r "Excel") (princ (strcat "\nFichier : " (cond ((gf:csv *gf-metre-tab*)) ("impossible à écrire")))))))
    (princ "\nRien à compter."))
)

;;; ===========================================================================
;;;  ONGLET "LISP" : outils divers. Premier outil : LÉGENDE DES SYMBOLES
;;; ===========================================================================
;;; Pour ajouter un outil : (titre  description  fonction-à-lancer  icône  précision).
;;; Description et précision : 95 caractères au plus, pour rester alignées.
;;; Icônes dessinées par iba:icone : LEGENDE, TABLEAU, RAIL, RACCORD, LUMINAIRE.
;;; La fonction renvoie le nom de la page suivante ("lisp", "fin", ...).
(setq *IBA:OUTILS*
  '(("Légende et tableau"
     "Légende des symboles du plan (symbole, quantité, description) ou tableau vierge."
     iba:page-legende LEGENDE
     "Les symboles sont comptés par calque, à la taille du plan.")
    ("Raccords multiples"
     "Arrondit tous les angles des polylignes choisies (ou de calques entiers)."
     iba:page-raccords RACCORD
     "Essaie 0.5, puis 0.4, 0.3... et garde le plus grand rayon qui tient.")
    ("Placement de luminaires"
     "Répartit un luminaire dans une pièce : colonnes, lignes, règle d'espacement."
     iba:page-luminaires LUMINAIRE
     "Le luminaire est posé par son centre, dans le sens choisi.")
    ("Tracer un câble"
     "Dessine le câble qui part d'une étiquette, d'équipement en équipement, dans le style du plan."
     iba:page-tracer TRACER
     "Sélectionnez l'étiquette, puis cliquez les équipements dans l'ordre ; Entrée termine le câble.")
    ("Vérification du câblage"
     "Contrôle que les équipements, les câbles et les repères sont bien reliés."
     iba:page-cablage CABLAGE
     "Chaque anomalie reçoit un point rouge sur le calque « Erreur », non imprimé.")
    ("Grand Frais"
     "Rails lumière : pose sur un tracé, ajout manuel, rails à commander."
     iba:ouvrir-grand-frais RAIL
     "Sur un plan vierge, les pièces du kit IBA intégré sont créées toutes seules.")))
(defun iba:ouvrir-grand-frais () "pose")

;;; Symboles DÉCOCHÉS d'office dans la liste (on peut les recocher) :
;;; repères, connexions, blocs collés, annotations... (MAJUSCULES, jokers AutoCAD)
(setq *IBA:LEGENDE-BLOCS-DECOCHES*   "REPERE*,REP?RE*,CONNEX*,A$C*,DANGER,*FLECHE*,*FL?CHE*,*NORD*,*COTE*,*CARTOUCHE*,*TITRE*,_*")
(setq *IBA:LEGENDE-CALQUES-DECOCHES* "*C?BLAGE*,*ANNOTATION*,*COTE*,*COTATION*,*TEXTE*,*REPERE*,*REP?RE*,DEFPOINTS")
;;; Les blocs sans dessin (vides, ou faits seulement de points / d'attributs)
;;; ne sont jamais listés.

;;; Nom commun des pièces de rail dans la légende : un rail de 3 m est un
;;; "Rail 3 m", quel que soit le bloc utilisé (RAIL 3M BOUCHERIE, cremerie 2.39,
;;; NL2420 239 33, GF RAIL 3M...). Les variantes sont comptées ensemble.
(setq *IBA:NOMS-COMMUNS*
  '((R3 . "Rail 3 m") (R2 . "Rail 2 m") (DEC . "Rail 0,4 m")
    (ANG . "Angle de rail") (T1 . "T de rail gauche") (T2 . "T de rail droit")
    (CONN . "Connecteur de rail") (BOU . "Bouchon de rail") (ALIM . "Alimentation de rail")))

;;; Types d'équipement, pour le regroupement "par type" :
;;;   (titre  noms-de-symbole  noms-de-calque)   en MAJUSCULES, jokers AutoCAD.
;;; Un symbole va dans le PREMIER type dont le nom ou le calque correspond.
;;; L'ordre de cette liste est l'ordre dans la légende.
(setq *IBA:TYPES*
  '(("LUMINAIRES"
     "LUM*,ECL*,*SPOT*,LUXCAN*,96.18*,HOLH*,SUSPENSION*,*HUBLOT*,*R?GLETTE*,SA ETANCHE*,GAMELLE*,BAES*,*PROJECTEUR*" "")
    ("RAILS ET ACCESSOIRES"
     "RAIL *,ANGLE DE RAIL,T DE RAIL*,CONNECTEUR DE RAIL,BOUCHON DE RAIL,ALIMENTATION DE RAIL" "")
    ("COMMANDES ET DÉTECTION"
     "*DETECT*,D?TECT*,BOUTON*,*POUSSOIR*,*INTER*,*SONNETTE*,*ARRET_URGENCE*,AU,*COUPURE*" "")
    ("PRISES ET ALIMENTATIONS"
     "*PC*,PRISE*,ALIM*,*CONVECTEUR*,*BDERIV*" "")
    ("TABLEAUX ET ARMOIRES"
     "TABLEAU*,ARMOIRE*,COFFRET*,*TGBT*" "*ARMOIRE*")
    ("FROID"
     "" "*EVAPORATEUR*,*?VAPORATEUR*,*FROID*,*FRIGO*")
    ("DIVERS" "*" "*")))

;;; Familles : les symboles sont regroupés par calque. Le nom de la famille
;;; est le nom du calque sans ces débuts de nom :
(setq *IBA:PREFIXES-CALQUE* '("_IBA - " "_IBA-" "IBA - " "_"))
;;; Les symboles sont dessinés à la MÊME TAILLE que sur le plan.
;;; Seule exception : un symbole démesuré (plus de 60 hauteurs de texte de large
;;; ou 30 de haut, par exemple un chemin de câble) est réduit pour tenir.
(setq *IBA:LEGENDE-SYMBOLE-MAX* '(60.0 30.0))  ; (largeur hauteur)
;;; Taille minimale (plus grand côté) : un symbole plus petit est agrandi pour
;;; rester lisible (connecteurs, bouchons...).
(setq *IBA:LEGENDE-SYMBOLE-MIN* 0.0)   ; 0 = jamais agrandi : taille exacte du plan
;;; Largeur de la colonne Description quand elle est laissée vierge, et du
;;; tableau vierge (en nombre de hauteurs de texte).
(setq *IBA:LEGENDE-LARGEUR-VIERGE* 45.0)
(setq *IBA:LEGENDE-TITRE*   "LÉGENDE")
(setq *IBA:LEGENDE-HAUTEUR* "0.20")   ; hauteur du texte (unités du dessin)
(setq *IBA:LEGENDE-LIGNES*  22)       ; lignes par colonne avant de passer à la suivante
(setq *IBA:LEGENDE-APPID*   "IBA_LEGENDE")

;;; ---------------------------------------------------------------------------
;;; Outils géométriques : encombrement d'un bloc
;;; Transformation 2D = (a b c d e f) : x' = a x + b y + c ; y' = d x + e y + f
;;; ---------------------------------------------------------------------------
(setq *iba-id* '(1.0 0.0 0.0 0.0 1.0 0.0))
(defun iba:app (m p)
  (list (+ (* (nth 0 m) (car p)) (* (nth 1 m) (cadr p)) (nth 2 m))
        (+ (* (nth 3 m) (car p)) (* (nth 4 m) (cadr p)) (nth 5 m)))
)
(defun iba:comp (m1 m2 / a b c d e f)
  (setq a (nth 0 m1) b (nth 1 m1) c (nth 2 m1) d (nth 3 m1) e (nth 4 m1) f (nth 5 m1))
  (list (+ (* a (nth 0 m2)) (* b (nth 3 m2))) (+ (* a (nth 1 m2)) (* b (nth 4 m2)))
        (+ (* a (nth 2 m2)) (* b (nth 5 m2)) c)
        (+ (* d (nth 0 m2)) (* e (nth 3 m2))) (+ (* d (nth 1 m2)) (* e (nth 4 m2)))
        (+ (* d (nth 2 m2)) (* e (nth 5 m2)) f))
)
(defun iba:m-insert (ed / ins r sx sy bp co si)
  (setq ins (cdr (assoc 10 ed))
        r   (cond ((cdr (assoc 50 ed))) (0.0))
        sx  (cond ((cdr (assoc 41 ed))) (1.0))
        sy  (cond ((cdr (assoc 42 ed))) (1.0))
        bp  (cdr (assoc 10 (tblsearch "BLOCK" (cdr (assoc 2 ed)))))
        co  (cos r) si (sin r))
  (iba:comp (list (* co sx) (- (* si sy)) (car ins) (* si sx) (* co sy) (cadr ins))
            (list 1.0 0.0 (- (car bp)) 0.0 1.0 (- (cadr bp))))
)
;; points d'un arc de cercle : ses deux bouts + les points cardinaux qu'il traverse
(defun iba:pts-arc (c r a0 a1 / pts q)
  (setq pts (list (polar c a0 r) (polar c a1 r)))
  (if (< a1 a0) (setq a1 (+ a1 (* 2.0 pi))))
  (foreach q (list 0.0 (* 0.5 pi) pi (* 1.5 pi) (* 2.0 pi) (* 2.5 pi) (* 3.0 pi) (* 3.5 pi))
    (if (and (> q a0) (< q a1)) (setq pts (cons (polar c q r) pts))))
  pts
)
;; points d'une polyligne, avec le sommet des arcs (segments bombés)
(defun iba:pts-poly (ed / pts p b prev pb d res)
  (foreach g ed
    (cond ((= (car g) 10) (setq pts (cons (list (cadr g) (caddr g) 0.0) pts)))
          ((= (car g) 42) (setq pts (cons (append (list (car (car pts)) (cadr (car pts))) (list (cdr g))) (cdr pts))))))
  (setq pts (reverse pts))
  (if (= 1 (logand 1 (cdr (assoc 70 ed)))) (setq pts (append pts (list (car pts)))))
  (foreach p pts
    (setq res (cons (list (car p) (cadr p)) res))
    (if (and prev (/= (caddr prev) 0.0))
      (progn
        ;; flèche de l'arc = bombement x demi-corde, à droite du sens prev -> p
        (setq d (distance (list (car prev) (cadr prev)) (list (car p) (cadr p))))
        (setq res (cons (polar (polar (list (car prev) (cadr prev)) (angle prev p) (/ d 2.0))
                               (- (angle prev p) (* 0.5 pi))
                               (* (caddr prev) (/ d 2.0)))
                        res))))
    (setq prev p))
  res
)
;; points du contour d'une hachure (entre le point d'élévation et les points de départ)
(defun iba:pts-hachure (ed / pts n fin)
  (setq n 0)
  (foreach g ed
    (cond ((member (car g) '(75 98)) (setq fin T))
          ((and (not fin) (member (car g) '(10 11)))
           (if (> n 0) (setq pts (cons (list (cadr g) (caddr g)) pts)))
           (setq n (1+ n)))))
  pts
)
;; points caractéristiques d'une entité (blocs imbriqués parcourus, 4 niveaux).
;; Ignorés : points isolés, attributs, objets invisibles, calque Defpoints.
(defun iba:points (e m niv / ed typ pts c r v k h)
  (setq ed (entget e) typ (cdr (assoc 0 ed)))
  (if (or (= (cdr (assoc 60 ed)) 1) (= (strcase (cdr (assoc 8 ed))) "DEFPOINTS"))
    (setq typ "INVISIBLE"))
  (setq pts
    (cond
      ((= typ "LINE") (list (cdr (assoc 10 ed)) (cdr (assoc 11 ed))))
      ((= typ "LWPOLYLINE") (iba:pts-poly ed))
      ((= typ "VERTEX") (list (cdr (assoc 10 ed))))
      ((= typ "SPLINE")
       (foreach g ed (if (member (car g) '(10 11)) (setq v (cons (cdr g) v))))
       v)
      ((= typ "CIRCLE")
       (iba:pts-arc (cdr (assoc 10 ed)) (cdr (assoc 40 ed)) 0.0 (* 2.0 pi)))
      ((= typ "ARC")
       (iba:pts-arc (cdr (assoc 10 ed)) (cdr (assoc 40 ed)) (cdr (assoc 50 ed)) (cdr (assoc 51 ed))))
      ((= typ "ELLIPSE")
       ;; centre +/- grand axe et +/- petit axe
       (setq c (cdr (assoc 10 ed)) v (cdr (assoc 11 ed)) k (cdr (assoc 40 ed)))
       (list (list (+ (car c) (car v)) (+ (cadr c) (cadr v)))
             (list (- (car c) (car v)) (- (cadr c) (cadr v)))
             (list (- (car c) (* k (cadr v))) (+ (cadr c) (* k (car v))))
             (list (+ (car c) (* k (cadr v))) (- (cadr c) (* k (car v))))))
      ((= typ "SOLID") (mapcar '(lambda (k) (cdr (assoc k ed))) '(10 11 12 13)))
      ((and (= typ "HATCH") *iba-hachures*) (iba:pts-hachure ed))
      ((and (member typ '("TEXT" "MTEXT")) *iba-hachures*)
       ;; encombrement estimé du texte : longueur x 0,8 x hauteur
       (setq c (cdr (assoc 10 ed)) h (cond ((cdr (assoc 40 ed))) (0.0))
             r (cond ((cdr (assoc 50 ed))) (0.0)))
       (if (and c (cdr (assoc 1 ed)))
         (list c (polar c r (* 0.8 h (strlen (cdr (assoc 1 ed))))) (polar c (+ r (* 0.5 pi)) h))))
      (T nil)))
  (cond
    (pts (mapcar '(lambda (q) (iba:app m q)) pts))
    ((and (= typ "INSERT") (< niv 4) (tblsearch "BLOCK" (cdr (assoc 2 ed))))
     (iba:points-bloc (cdr (assoc 2 ed)) (iba:comp m (iba:m-insert ed)) (1+ niv)))
    (T nil))
)
(defun iba:points-bloc (nom m niv / e pts)
  (setq e (entnext (tblobjname "BLOCK" nom)))
  (while (and e (/= (cdr (assoc 0 (entget e))) "ENDBLK"))
    (setq pts (append (iba:points e m niv) pts) e (entnext e)))
  pts
)
;; points du dessin d'un bloc. Les hachures et les textes ne comptent que si
;; le bloc n'a rien d'autre : le contour des hachures contient des points de
;; construction, et une étiquette posée à côté du symbole ("23W" à côté d'un
;; spot) le décalerait dans sa case. C'est le dessin lui-même qui est centré.
(defun iba:pts (nom m / r)
  (setq *iba-hachures* nil)
  (if (null (setq r (iba:points-bloc nom m 0)))
    (progn (setq *iba-hachures* T r (iba:points-bloc nom m 0) *iba-hachures* nil)))
  r
)

;; encombrement (x0 y0 x1 y1) d'une liste de points ; nil si vide.
;; Seuls les points égarés vraiment très loin du dessin (à plus de 8
;; écarts-types du centre) sont écartés : toutes les parties normales d'un
;; symbole (flèches, étiquette...) comptent pour le centrer.
(defun iba:boite-pts (pts / n mx my sx sy x0 y0 x1 y1)
  (if pts
    (progn
      (setq n (float (length pts)) mx 0.0 my 0.0 sx 0.0 sy 0.0)
      (foreach p pts (setq mx (+ mx (car p)) my (+ my (cadr p))))
      (setq mx (/ mx n) my (/ my n))
      (foreach p pts
        (setq sx (+ sx (* (- (car p) mx) (- (car p) mx)))
              sy (+ sy (* (- (cadr p) my) (- (cadr p) my)))))
      (if (>= n 20.0)
        (setq sx (* 8.0 (sqrt (/ sx n))) sy (* 8.0 (sqrt (/ sy n))))
        (setq sx 1e99 sy 1e99))
      (foreach p pts
        (if (and (<= (abs (- (car p) mx)) (+ sx 1e-9)) (<= (abs (- (cadr p) my)) (+ sy 1e-9)))
          (if x0
            (setq x0 (min x0 (car p)) x1 (max x1 (car p)) y0 (min y0 (cadr p)) y1 (max y1 (cadr p)))
            (setq x0 (car p) x1 x0 y0 (cadr p) y1 y0))))
      (if x0 (list x0 y0 x1 y1))))
)
;; encombrement d'un bloc dans son propre repère (gardé en mémoire) ; nil si vide
(defun iba:boite-bloc (nom / x bb)
  (if (setq x (assoc nom *iba-boites*))
    (cdr x)
    (progn
      (setq bb (iba:boite-pts (iba:pts nom *iba-id*))
            *iba-boites* (cons (cons nom bb) *iba-boites*))
      bb))
)
(defun iba:rot (a) (list (cos a) (- (sin a)) 0.0 (sin a) (cos a) 0.0))
(defun iba:aire (bb) (if bb (* (- (caddr bb) (car bb)) (- (cadddr bb) (cadr bb))) 0.0))

;;; ---------------------------------------------------------------------------
;;; Comptage des symboles
;;; ---------------------------------------------------------------------------
;; vrai nom d'un bloc dynamique (les blocs dynamiques modifiés s'appellent *U12...)
(defun iba:nom-effectif (nom / rec xd h e)
  (if (wcmatch nom "`*U*")
    (progn
      (setq rec (cdr (assoc 330 (entget (tblobjname "BLOCK" nom)))))
      (if (and rec
               (setq xd (cdr (assoc -3 (entget rec '("AcDbBlockRepBTag")))))
               (setq h (cdr (assoc 1005 (cdr (car xd)))))
               (setq e (handent h)))
        (cdr (assoc 2 (entget e)))
        nom))
    nom)
)

;; Couleurs et textes d'un bloc, résumés en un code : deux symboles de même
;; contour mais de couleur ou de lettre différente (spots FS / F&L / CR...)
;; ne sont PAS le même symbole.
(defun iba:teinte (nom niv / e ed typ c tx)
  (setq e (entnext (tblobjname "BLOCK" nom)) c 0 tx 0)
  (while (and e (/= (setq typ (cdr (assoc 0 (setq ed (entget e))))) "ENDBLK"))
    (if (/= typ "ATTDEF")
      (progn
        (setq c (+ c (cond ((cdr (assoc 62 ed))) (256))))
        (if (member typ '("TEXT" "MTEXT"))
          (foreach k (iba:codes (cdr (assoc 1 ed))) (setq tx (+ tx k))))
        (if (and (= typ "INSERT") (< niv 3) (tblsearch "BLOCK" (cdr (assoc 2 ed))))
          (setq tx (+ tx (atoi (iba:teinte (cdr (assoc 2 ed)) (1+ niv))))))))
    (setq e (entnext e)))
  (itoa (+ (* 1000 (rem c 100000)) (rem tx 1000)))
)
;; codes des caractères d'une chaîne (sans fonction vl-)
(defun iba:codes (s / i r)
  (setq i 1)
  (while (<= i (strlen s)) (setq r (cons (ascii (substr s i 1)) r) i (1+ i)))
  r
)

;; "Empreinte" du dessin d'un bloc : deux blocs qui ont la même empreinte ont
;; le même dessin (contour, taille, couleurs, textes), même si leurs noms sont
;; différents. Un même bloc posé à deux échelles reste UN seul symbole.
;; On redresse le dessin, on le ramène dans une grille de 40 cases, et on
;; additionne un code par trait (l'ordre des traits ne compte pas).
(defun iba:empreinte (nom ech / x sg m bb w h d s1 s2 n cx cy a b k)
  (if (setq x (assoc nom *iba-empreintes*))
    (cdr x)
    (progn
      (setq m  (iba:rot (iba:orientation nom))
            sg (mapcar '(lambda (g) (list (iba:app m (car g)) (iba:app m (cadr g)))) (iba:segs nom))
            bb (iba:boite-pts (apply 'append sg)))
      (if bb
        (progn
          (setq w (- (caddr bb) (car bb)) h (- (cadddr bb) (cadr bb)) d (max w h 1e-9)
                cx (/ (+ (car bb) (caddr bb)) 2.0) cy (/ (+ (cadr bb) (cadddr bb)) 2.0)
                s1 0.0 s2 0.0 n 0)
          (foreach g sg
            (if (> (distance (car g) (cadr g)) (/ d 80.0))        ; les tout petits traits ne comptent pas
              (progn
                ;; bouts du trait dans la grille, rangés dans un ordre fixe
                (setq a (+ (* 400.0 (+ 200 (fix (+ 0.5 (* 40.0 (/ (- (car (car g)) cx) d))))))
                           (+ 200 (fix (+ 0.5 (* 40.0 (/ (- (cadr (car g)) cy) d))))))
                      b (+ (* 400.0 (+ 200 (fix (+ 0.5 (* 40.0 (/ (- (car (cadr g)) cx) d))))))
                           (+ 200 (fix (+ 0.5 (* 40.0 (/ (- (cadr (cadr g)) cy) d))))))
                      k (+ (* 160000.0 (min a b)) (max a b))
                      s1 (+ s1 k)
                      s2 (+ s2 (* (rem k 99991.0) (rem k 99991.0)))
                      n (1+ n)))))
          ;; taille réelle (au centimètre) + nombre de traits + les deux sommes
          (setq x (strcat (rtos (* ech w) 2 2) "x" (rtos (* ech h) 2 2) "|" (itoa n) "|"
                          (rtos s1 2 0) "|" (rtos s2 2 0) "|" (iba:teinte nom 0))))
        (setq x (strcat "VIDE|" nom)))
      (setq *iba-empreintes* (cons (cons nom x) *iba-empreintes*))
      x))
)

;; compte les blocs de la sélection, par calque (famille) et par bloc
;; renvoie des lignes (nom quantité inclus? calque nom-inséré échelle-x échelle-y empreinte)
;; l'échelle est celle du premier symbole trouvé sur le plan
(defun iba:compter (ss / i e ed nom eff lay cpt x cle tb r cat ech)
  (setq i 0 cat (gf:catalogue))
  (while (< i (sslength ss))
    (setq e (ssname ss i) ed (entget e '("IBA_LEGENDE")) nom (cdr (assoc 2 ed)) lay (cdr (assoc 8 ed))
          tb (tblsearch "BLOCK" nom))
    (if (and tb
             (= 0 (logand 4 (cdr (assoc 70 tb))))        ; pas une xref
             (null (assoc -3 ed))                        ; pas un symbole d'une légende déjà posée
             (not (gf:calque-ignore lay)))
      (progn
        (setq eff (iba:nom-effectif nom)
              ech (abs (cond ((cdr (assoc 41 ed))) (1.0))))
        ;; pièce de rail connue -> nom commun ; sinon on regroupe d'après le DESSIN :
        ;; deux blocs au dessin identique vont sur la même ligne
        (if (setq x (assoc (strcase eff) cat))
          (setq eff (cdr (assoc (cadr x) *IBA:NOMS-COMMUNS*))
                cle (strcat (strcase lay) "|" (strcase eff)))
          (setq cle (strcat (strcase lay) "|" (iba:empreinte nom ech))))
        (if (setq x (assoc cle cpt))
          ;; même dessin : on ajoute 1, et le nom s'il est nouveau ("NOM1 / NOM2")
          (setq cpt (subst (cons cle (cons (if (member (strcase eff) (nth 8 x)) (cadr x) (strcat (cadr x) " / " eff))
                                           (cons (1+ (caddr x))
                                                 (append (list (nth 3 x) (nth 4 x) (nth 5 x) (nth 6 x) (nth 7 x))
                                                         (list (if (member (strcase eff) (nth 8 x)) (nth 8 x)
                                                                 (cons (strcase eff) (nth 8 x))))))))
                           x cpt))
          (setq cpt (cons (list cle eff 1
                                (not (or (wcmatch (strcase eff) *IBA:LEGENDE-BLOCS-DECOCHES*)
                                         (wcmatch (strcase lay) *IBA:LEGENDE-CALQUES-DECOCHES*)))
                                lay nom
                                (abs (cond ((cdr (assoc 41 ed))) (1.0)))
                                (abs (cond ((cdr (assoc 42 ed))) (1.0)))
                                (list (strcase eff)))
                          cpt)))))
    (setq i (1+ i)))
  ;; tri par calque puis par nom de bloc ; les blocs sans dessin sont écartés
  (foreach c cpt
    (if (iba:boite-bloc (nth 5 c))
      (setq r (cons (list (cadr c) (caddr c) (nth 3 c) (nth 4 c) (nth 5 c) (nth 6 c) (nth 7 c)
                          (substr (car c) (+ 2 (strlen (nth 4 c)))))     ; empreinte (ou nom commun)
                    r))))
  r
)
;; type d'équipement d'un symbole : (rang titre)
(defun iba:type (nom lay / i r)
  (setq i 0)
  (foreach ty *IBA:TYPES*
    (if (and (null r)
             (or (and (/= (cadr ty) "") (wcmatch (strcase nom) (cadr ty)))
                 (and (/= (caddr ty) "") (wcmatch (strcase lay) (caddr ty)))))
      (setq r (list i (car ty))))
    (setq i (1+ i)))
  (if r r (list i "DIVERS"))
)

;; liste affichée et dessinée, selon le regroupement choisi :
;;  "0" = par calque : une famille par calque ;
;;  "1" = par type d'équipement : luminaires, rails et accessoires, prises... ;
;;        quantités additionnées sur tous les calques ;
;;  "2" = tout rassemblé : une ligne par symbole, sans familles.
;; Chaque ligne reçoit en 8e position le titre de sa famille ("" = aucune).
;; (En "1" et "2", le symbole est dessiné sur le calque du premier trouvé.)
(defun iba:regrouper (/ r x cle fam ty res nom)
  (foreach it *iba-brut*
    ;; clé de regroupement = (famille) + empreinte du dessin
    (cond ((= *iba-groupe* "1")
           (setq ty (iba:type (car it) (nth 3 it))
                 fam (cadr ty)
                 cle (strcat (if (< (car ty) 10) "0" "") (itoa (car ty)) "|" (nth 7 it))))
          ((= *iba-groupe* "2")
           (setq fam "" cle (strcat "|" (nth 7 it))))
          (T
           (setq fam (iba:famille (nth 3 it))
                 cle (strcat (strcase (nth 3 it)) "|" (nth 7 it)))))
    (if (setq x (assoc cle r))
      (progn
        ;; même dessin : quantités additionnées, noms différents mis côte à côte
        (setq nom (car (cadr x)))
        (foreach n (iba:decouper (car it))
          (if (not (member (strcase n) (mapcar 'strcase (iba:decouper nom))))
            (setq nom (strcat nom " / " n))))
        (setq r (subst (list cle (list nom (+ (cadr (cadr x)) (cadr it))
                                       (or (caddr (cadr x)) (caddr it))
                                       (nth 3 (cadr x)) (nth 4 (cadr x)) (nth 5 (cadr x)) (nth 6 (cadr x)) fam))
                       x r)))
      (setq r (cons (list cle (list (car it) (cadr it) (caddr it) (nth 3 it) (nth 4 it) (nth 5 it) (nth 6 it) fam))
                    r))))
  ;; tri : par famille (début de la clé), puis par nom affiché
  (setq r (mapcar '(lambda (c) (list (strcat (substr (car c) 1 (iba:pos-barre (car c))) (strcase (car (cadr c))) "|" (car c))
                                     (cadr c)))
                  r))
  (foreach k (acad_strlsort (mapcar 'car r)) (setq res (cons (cadr (assoc k r)) res)))
  (reverse res)
)
;; position du premier "|" dans une chaîne
(defun iba:pos-barre (s / i)
  (setq i 1)
  (while (and (<= i (strlen s)) (/= (substr s i 1) "|")) (setq i (1+ i)))
  i
)
;; "A / B / C" -> ("A" "B" "C")
(defun iba:decouper (s / r i)
  (while (setq i (iba:pos-sep s))
    (setq r (cons (substr s 1 (1- i)) r) s (substr s (+ i 3))))
  (reverse (cons s r))
)
(defun iba:pos-sep (s / i r)
  (setq i 1)
  (while (and (null r) (<= (+ i 2) (strlen s)))
    (if (= (substr s i 3) " / ") (setq r i))
    (setq i (1+ i)))
  r
)
(defun iba:tous-les-blocs ()
  (ssget "_X" (list '(0 . "INSERT") (cons 410 (getvar "CTAB"))))
)
(defun iba:selection-blocs ()
  (princ "\nFaites une fenêtre autour des symboles à mettre dans la légende, puis Entrée :")
  (ssget '((0 . "INSERT")))
)
;; nom de la famille = nom du calque sans son préfixe, en majuscules
(defun iba:famille (lay / n)
  (setq n (strcase lay))
  (foreach pre *IBA:PREFIXES-CALQUE*
    (if (and (= n (strcase lay)) (> (strlen n) (strlen pre)) (= (substr n 1 (strlen pre)) pre))
      (setq n (substr n (1+ (strlen pre))))))
  n
)
;; texte de la colonne Description
(defun iba:description (it / d)
  (cond ((= *iba-desc-mode* "1") "")
        ((and (tblsearch "BLOCK" (car it))
              (setq d (cdr (assoc 4 (tblsearch "BLOCK" (car it))))) (/= d "")) d)
        (T (car it)))
)

;;; ---------------------------------------------------------------------------
;;; Dessin de la légende (dans le sens de l'écran)
;;; ---------------------------------------------------------------------------
(defun iba:xd () (list -3 (list *IBA:LEGENDE-APPID* '(1000 . "1"))))

(defun iba:leg-ligne (a b)
  (entmake (list '(0 . "LINE") (cons 8 *iba-cal-leg*) (cons 10 (gf:3d a)) (cons 11 (gf:3d b)) (iba:xd)))
)
;; alignement : 0 gauche, 1 centre ; le texte est centré en hauteur
(defun iba:leg-texte (pt str h al)
  (entmake (list '(0 . "TEXT") (cons 8 *iba-cal-leg*) (cons 10 (gf:3d pt)) (cons 11 (gf:3d pt))
                 (cons 40 h) (cons 1 str) (cons 50 *iba-lec*) (cons 72 al) '(73 . 2) (iba:xd)))
)
;; Angle dont il faut tourner un bloc pour qu'il soit DROIT dans la légende :
;;  1. si ses traits sont en biais (bloc dessiné de travers), on le redresse ;
;;  2. s'il est nettement plus haut que large (réglette dessinée debout),
;;     on le couche à l'horizontale.
;; Gardé en mémoire par bloc.
(defun iba:orientation (nom / x sg tot bins a L k best bw sa th bb pas)
  (if (setq x (assoc nom *iba-orients*))
    (cdr x)
    (progn
      (setq sg (iba:segs nom) tot 0.0 pas (/ pi 90.0) th 0.0)     ; classes de 2 degrés
      ;; 1. direction dominante des traits, à 90 degrés près
      (foreach g sg
        (setq L (distance (car g) (cadr g)))
        (if (> L 1e-9)
          (progn
            (setq a (rem (+ (angle (car g) (cadr g)) (/ pas 2.0)) (* 0.5 pi))
                  k (fix (/ a pas))
                  tot (+ tot L))
            (if (setq x (assoc k bins))
              (setq bins (subst (list k (+ (cadr x) L) (+ (caddr x) (* L a))) x bins))
              (setq bins (cons (list k L (* L a)) bins))))))
      (foreach b bins (if (or (null best) (> (cadr b) bw)) (setq best b bw (cadr b))))
      (if (and best (> (car best) 0) (>= bw (* 0.35 tot)))
        (progn
          (setq a (- (/ (caddr best) bw) (/ pas 2.0)))            ; angle moyen des traits dominants
          (setq th (if (<= a (* 0.25 pi)) (- a) (- (* 0.5 pi) a)))
          ;; on ne redresse que si le symbole devient nettement plus compact :
          ;; une croix ou un losange (traits à 45 degrés voulus) reste tel quel
          (if (not (< (iba:aire (iba:boite-pts (iba:pts nom (iba:rot th))))
                      (* 0.85 (iba:aire (iba:boite-pts (iba:pts nom *iba-id*))))))
            (setq th 0.0))))
      ;; 2. bloc debout -> couché
      (if (setq bb (iba:boite-pts (iba:pts nom (iba:rot th))))
        (if (> (- (cadddr bb) (cadr bb)) (* 1.5 (- (caddr bb) (car bb))))
          (setq th (- th (* 0.5 pi)))))
      (setq *iba-orients* (cons (cons nom th) *iba-orients*))
      th))
)

;; encombrement du symbole dans la légende : (largeur hauteur cx cy facteur angle)
;; - taille du plan ;
;; - réduit s'il dépasse la taille maximale, agrandi s'il est trop petit pour être lu ;
;; - cx cy = centre du dessin, mesuré depuis le point de base, symbole redressé.
(defun iba:taille (it h / nom th bp m bb w hh f)
  (setq nom (nth 4 it) th (iba:orientation nom)
        bp  (cdr (assoc 10 (tblsearch "BLOCK" nom)))
        m   (iba:comp (iba:rot th)
                      (iba:comp (list (nth 5 it) 0.0 0.0 0.0 (nth 6 it) 0.0)
                                (list 1.0 0.0 (- (car bp)) 0.0 1.0 (- (cadr bp))))))
  (if (setq bb (iba:boite-pts (iba:pts nom m)))
    (progn
      (setq w (- (caddr bb) (car bb)) hh (- (cadddr bb) (cadr bb))
            f (min 1.0 (/ (* h (car *IBA:LEGENDE-SYMBOLE-MAX*)) (max w 1e-6))
                       (/ (* h (cadr *IBA:LEGENDE-SYMBOLE-MAX*)) (max hh 1e-6))))
      (if (< (max w hh) (* h *IBA:LEGENDE-SYMBOLE-MIN*))
        (setq f (/ (* h *IBA:LEGENDE-SYMBOLE-MIN*) (max w hh 1e-6))))
      (list (* f w) (* f hh)
            (* f (/ (+ (car bb) (caddr bb)) 2.0)) (* f (/ (+ (cadr bb) (cadddr bb)) 2.0))
            f th))
    (list 0.0 0.0 0.0 0.0 1.0 0.0))
)
;; symbole inséré droit, centré en c
(defun iba:leg-symbole (it tl c)
  (entmake (list '(0 . "INSERT") (cons 2 (nth 4 it)) (cons 8 (nth 3 it))
                 (cons 10 (gf:3d (polar (polar c *iba-lec* (- (caddr tl)))
                                        (+ *iba-lec* (* 0.5 pi)) (- (cadddr tl)))))
                 (cons 41 (* (nth 4 tl) (nth 5 it))) (cons 42 (* (nth 4 tl) (nth 6 it)))
                 (cons 43 (* (nth 4 tl) (nth 5 it)))
                 (cons 50 (+ *iba-lec* (nth 5 tl))) (iba:xd)))
)

;; découpe la liste en colonnes de *IBA:LEGENDE-LIGNES* lignes ; chaque
;; famille commence par une ligne de titre (répétée avec "suite" si la
;; famille continue dans la colonne suivante)
;; ligne = (FAM "titre") ou (SYM item taille)
(defun iba:colonnes (items tailles / cols col fam it k nouv)
  (setq k 0)
  (foreach it items
    (setq nouv (and (/= (nth 7 it) "") (/= (nth 7 it) fam)))
    (if (or nouv (>= (length col) *IBA:LEGENDE-LIGNES*))
      (progn
        ;; nouvelle colonne si elle est pleine (ou s'il ne reste qu'une ligne pour un titre)
        (if (>= (length col) (- *IBA:LEGENDE-LIGNES* (if nouv 1 0)))
          (setq cols (append cols (list col)) col nil))
        (if (/= (nth 7 it) "")
          (setq col (append col (list (list 'FAM (strcat (nth 7 it) (if nouv "" " (suite)")))))))
        (setq fam (nth 7 it))))
    (setq col (append col (list (list 'SYM it (nth k tailles)))) k (1+ k)))
  (if col (setq cols (append cols (list col))))
  cols
)

;; items = lignes à dessiner (triées par calque) ; p = coin haut-gauche
(defun iba:legende-dessiner (items p / h rh ws wq wd wt cols col nc y x0 it tl hl haut tailles lmax li)
  (if (not (tblsearch "APPID" *IBA:LEGENDE-APPID*)) (regapp *IBA:LEGENDE-APPID*))
  (setq h (atof *IBA:LEGENDE-HAUTEUR*))
  (if (<= h 0.0) (setq h 0.2))
  (setq *iba-lec* (gf:lecture)
        rh (* 3.2 h) ws (* 9.0 h) wq (* 4.5 h) lmax 14
        tailles (mapcar '(lambda (x) (iba:taille x h)) items))
  (foreach tl tailles (setq ws (max ws (+ (car tl) (* 2.0 h)))))
  (foreach it items (setq lmax (max lmax (strlen (iba:description it)))))
  (setq wd (if (= *iba-desc-mode* "1")
             (* h *IBA:LEGENDE-LARGEUR-VIERGE*)        ; vierge : place pour écrire
             (* h (+ 4.0 (* 0.85 lmax))))
        wt (+ ws wq wd)
        cols (iba:colonnes items tailles)
        nc (length cols))
  (defun iba:uv (u v) (polar (polar p *iba-lec* u) (+ *iba-lec* (* 0.5 pi)) v))
  ;; titre
  (setq haut (* 1.4 rh) x0 0.0)
  (iba:leg-texte (iba:uv (/ (+ (* nc wt) (* (1- nc) 2.0 h)) 2.0) (- (/ haut 2.0))) *iba-titre* (* 1.5 h) 1)
  (foreach col cols
    (setq y (- haut))
    ;; en-tête
    (iba:leg-ligne (iba:uv x0 y) (iba:uv (+ x0 wt) y))
    (iba:leg-texte (iba:uv (+ x0 (/ ws 2.0)) (- y (/ rh 2.0))) "Symbole" h 1)
    (iba:leg-texte (iba:uv (+ x0 ws (/ wq 2.0)) (- y (/ rh 2.0))) "Qté" h 1)
    (iba:leg-texte (iba:uv (+ x0 ws wq h) (- y (/ rh 2.0))) "Description" h 0)
    (foreach dx (list 0.0 ws (+ ws wq) wt)
      (iba:leg-ligne (iba:uv (+ x0 dx) y) (iba:uv (+ x0 dx) (- y rh))))
    (setq y (- y rh))
    (iba:leg-ligne (iba:uv x0 y) (iba:uv (+ x0 wt) y))
    (foreach li col
      (if (= (car li) 'FAM)
        ;; ligne de famille : titre sur toute la largeur, double trait dessous
        (progn
          (iba:leg-texte (iba:uv (+ x0 h) (- y (/ rh 2.0))) (cadr li) (* 1.15 h) 0)
          (foreach dx (list 0.0 wt)
            (iba:leg-ligne (iba:uv (+ x0 dx) y) (iba:uv (+ x0 dx) (- y rh))))
          (setq y (- y rh))
          (iba:leg-ligne (iba:uv x0 (+ y (* 0.25 h))) (iba:uv (+ x0 wt) (+ y (* 0.25 h)))))
        ;; ligne de symbole
        (progn
          (setq it (cadr li) tl (caddr li)
                hl (max rh (+ (cadr tl) (* 1.2 h))))
          (iba:leg-symbole it tl (iba:uv (+ x0 (/ ws 2.0)) (- y (/ hl 2.0))))
          (iba:leg-texte (iba:uv (+ x0 ws (/ wq 2.0)) (- y (/ hl 2.0))) (itoa (cadr it)) h 1)
          (if (/= (iba:description it) "")
            (iba:leg-texte (iba:uv (+ x0 ws wq h) (- y (/ hl 2.0))) (iba:description it) h 0))
          (foreach dx (list 0.0 ws (+ ws wq) wt)
            (iba:leg-ligne (iba:uv (+ x0 dx) y) (iba:uv (+ x0 dx) (- y hl))))
          (setq y (- y hl))))
      (iba:leg-ligne (iba:uv x0 y) (iba:uv (+ x0 wt) y)))
    (setq x0 (+ x0 wt (* 2.0 h))))
)

;; tableau vierge : titre, en-tête et nb lignes vides ; p = coin haut-gauche
(defun iba:tableau-dessiner (nb p / h rh ws wq wd wt y haut k)
  (if (not (tblsearch "APPID" *IBA:LEGENDE-APPID*)) (regapp *IBA:LEGENDE-APPID*))
  (setq h (atof *IBA:LEGENDE-HAUTEUR*))
  (if (<= h 0.0) (setq h 0.2))
  (setq *iba-lec* (gf:lecture)
        rh (* 3.2 h) ws (* 9.0 h) wq (* 4.5 h) wd (* h *IBA:LEGENDE-LARGEUR-VIERGE*)
        wt (+ ws wq wd) haut (* 1.4 rh) y (- haut))
  (defun iba:uv (u v) (polar (polar p *iba-lec* u) (+ *iba-lec* (* 0.5 pi)) v))
  (if (/= *iba-titre* "") (iba:leg-texte (iba:uv (/ wt 2.0) (- (/ haut 2.0))) *iba-titre* (* 1.5 h) 1))
  (iba:leg-ligne (iba:uv 0.0 y) (iba:uv wt y))
  (iba:leg-texte (iba:uv (/ ws 2.0) (- y (/ rh 2.0))) "Symbole" h 1)
  (iba:leg-texte (iba:uv (+ ws (/ wq 2.0)) (- y (/ rh 2.0))) "Qté" h 1)
  (iba:leg-texte (iba:uv (+ ws wq h) (- y (/ rh 2.0))) "Description" h 0)
  (setq k 0)
  (repeat (1+ nb)
    (setq y (- y rh))
    (iba:leg-ligne (iba:uv 0.0 y) (iba:uv wt y)))
  (foreach dx (list 0.0 ws (+ ws wq) wt)
    (iba:leg-ligne (iba:uv dx (- haut)) (iba:uv dx y)))
)
(defun iba:tableau-placer (nb / p)
  (if (setq p (getpoint "\nCliquez le coin EN HAUT À GAUCHE du tableau : "))
    (progn
      (command "_.UNDO" "_BEGIN")
      (iba:tableau-dessiner nb (gf:scg p))
      (command "_.UNDO" "_END")
      T))
)

;; efface la légende déjà posée par cet outil
(defun iba:legende-effacer (/ ss)
  (if (setq ss (ssget "_X" (list (list -3 (list *IBA:LEGENDE-APPID*)))))
    (gf:supprimer ss))
)

;; pose la légende (lignes cochées) ; renvoie le nombre de lignes ou nil
(defun iba:legende-placer (/ items p)
  (foreach it *iba-leg* (if (caddr it) (setq items (append items (list it)))))
  (cond
    ((null items) (princ "\nAucun symbole à mettre dans la légende.") nil)
    ((setq p (getpoint "\nCliquez le coin EN HAUT À GAUCHE de la légende : "))
     (command "_.UNDO" "_BEGIN")
     (if (= *iba-rempl* "1") (iba:legende-effacer))
     (iba:legende-dessiner items (gf:scg p))
     (command "_.UNDO" "_END")
     (length items)))
)

;;; ---------------------------------------------------------------------------
;;; Fenêtres de l'onglet LISP
;;; ---------------------------------------------------------------------------
;; page LISP : pour chaque outil, une icône, son titre, sa description, un bouton
(defun iba:dcl-outils (/ k l)
  (setq k 0)
  (foreach o *IBA:OUTILS*
    (setq l (append l
              (list (strcat "    : row { : image_button { key = \"ico" (itoa k) "\"; width = 11; height = 3.4; color = -15; fixed_width = true; fixed_height = true; }")
                    "      : column { width = 96; fixed_width = true; alignment = left;"
                    (strcat "        : text { label = \"" (strcase (car o)) "\"; width = 96; fixed_width = true; alignment = left; }")
                    (strcat "        : text { label = \"" (cadr o) "\"; width = 96; fixed_width = true; alignment = left; }")
                    (strcat "        : text { label = \"" (cond ((nth 4 o)) (" ")) "\"; width = 96; fixed_width = true; alignment = left; } }")
                    (strcat "      : button { key = \"outil" (itoa k) "\"; label = \"   Lancer   \"; fixed_width = true; height = 2; } }")
                    "    : spacer { height = 0.6; }"))
          k (1+ k)))
  l
)
;; icône d'un outil, dessinée dans une image de la fenêtre
(defun iba:icone (key type / w h x0 y0 x1 y1 xc dy y k)
  (setq w (dimx_tile key) h (dimy_tile key)
        x0 6 y0 5 x1 (- w 7) y1 (- h 6) xc (+ x0 (/ (- x1 x0) 3)) dy (/ (- y1 y0) 3))
  (start_image key)
  (fill_image 0 0 w h -15)
  ;; cadre + 3 lignes + séparation de colonne (tableau)
  (foreach k '(0 1)
    (vector_image (+ x0 k) (+ y0 k) (- x1 k) (+ y0 k) -16) (vector_image (+ x0 k) (- y1 k) (- x1 k) (- y1 k) -16)
    (vector_image (+ x0 k) (+ y0 k) (+ x0 k) (- y1 k) -16) (vector_image (- x1 k) (+ y0 k) (- x1 k) (- y1 k) -16))
  (if (member type '(LEGENDE TABLEAU))
    (progn
      (vector_image xc y0 xc y1 -16)
      (setq k 1)
      (repeat 2 (vector_image x0 (+ y0 (* k dy)) x1 (+ y0 (* k dy)) -16) (setq k (1+ k)))))
  (if (= type 'LEGENDE)
    (progn
      ;; un petit symbole (bleu) et un trait de texte par ligne
      (setq k 0)
      (repeat 3
        (setq y (+ y0 (* k dy) (/ dy 2)))
        (fill_image (- (/ (+ x0 xc) 2) 3) (- y 3) 7 7 5)
        (vector_image (+ xc 5) y (- x1 (+ 6 (* 6 k))) y 5)
        (setq k (1+ k)))))
  (if (= type 'RACCORD)
    (progn
      ;; un angle arrondi (bleu)
      (foreach k '(0 1)
        (vector_image (+ x0 8) (+ y0 6 k) (- x1 22) (+ y0 6 k) 5)
        (vector_image (- x1 22) (+ y0 6 k) (- x1 14) (+ y0 9 k) 5)
        (vector_image (- x1 14) (+ y0 9 k) (- x1 10) (+ y0 16 k) 5)
        (vector_image (- x1 10 k) (+ y0 16) (- x1 10 k) (- y1 5) 5))))
  (if (= type 'LUMINAIRE)
    (progn
      ;; une pièce avec 4 luminaires
      (foreach k (list (list (+ x0 (/ (- x1 x0) 4)) (+ y0 (/ (- y1 y0) 4)))
                       (list (- x1 (/ (- x1 x0) 4)) (+ y0 (/ (- y1 y0) 4)))
                       (list (+ x0 (/ (- x1 x0) 4)) (- y1 (/ (- y1 y0) 4)))
                       (list (- x1 (/ (- x1 x0) 4)) (- y1 (/ (- y1 y0) 4))))
        (fill_image (- (car k) 5) (- (cadr k) 2) 11 5 5))))
  (if (= type 'TRACER)
    (progn
      ;; un câble (bleu) en équerre avec son raccord
      (foreach k '(0 1)
        (vector_image (+ x0 6) (- y1 6 k) (- x1 20) (- y1 6 k) 5)
        (vector_image (- x1 20) (- y1 6 k) (- x1 13) (- y1 10 k) 5)
        (vector_image (- x1 12 k) (- y1 11) (- x1 12 k) (+ y0 6) 5))
      (fill_image (+ x0 4) (- y1 9) 5 5 1)))
  (if (= type 'CABLAGE)
    (progn
      ;; un câble (bleu) avec un point rouge
      (setq y (/ (+ y0 y1) 2))
      (foreach k '(0 1) (vector_image (+ x0 6) (+ y k) (- x1 6) (+ y k) 5))
      (fill_image (- (/ (+ x0 x1) 2) 5) (- y 4) 11 9 1)))
  (if (= type 'RAIL)
    (progn
      ;; un rail (bleu) avec deux connecteurs
      (setq y (/ (+ y0 y1) 2))
      (foreach k '(-1 0 1) (vector_image (+ x0 6) (+ y k) (- x1 6) (+ y k) 5))
      (fill_image (- (+ x0 (/ (- x1 x0) 3)) 3) (- y 4) 7 9 -16)
      (fill_image (- (+ x0 (/ (* 2 (- x1 x0)) 3)) 3) (- y 4) 7 9 -16)))
  (end_image)
)

(setq *IBA:LEG-PAR-PAGE* 8)          ; symboles affichés par page dans la fenêtre
;; lignes de la fenêtre : case à cocher + aperçu du symbole + quantité et nom
(defun iba:dcl-lignes (/ k l)
  (setq k 0)
  (repeat *IBA:LEG-PAR-PAGE*
    (setq l (append l
              (list (strcat "    : row { : toggle { key = \"c" (itoa k) "\"; width = 3; fixed_width = true; }")
                    (strcat "            : image { key = \"i" (itoa k) "\"; width = 16; height = 2.4; fixed_width = true; fixed_height = true; color = -15; }")
                    (strcat "            : text { key = \"t" (itoa k) "\"; width = 75; } }")))
          k (1+ k)))
  l
)

(setq *IBA:DCL-LISP*
  (append (list
    "iba_lisp : dialog { label = \"IBA - Outils LISP\";"
    "  : spacer { height = 0.4; }"
    "  : text { label = \"I B A   -   O U T I L S   L I S P\"; alignment = centered; }"
    "  : text { label = \"Des outils conçus par IBA, pour les équipes IBA.\"; alignment = centered; }"
    "  : text { label = \"Un Lisp est une automatisation : il enchaîne à votre place des manipulations que vous pourriez faire à la main.\"; alignment = centered; }"
    "  : text { label = \"Usage strictement interne : merci de ne pas les diffuser en dehors de l'entreprise.\"; alignment = centered; }"
    "  : spacer { height = 0.6; }"
    "  : boxed_column { label = \"Outils disponibles\";"
    "    : spacer { height = 0.3; }")
    (iba:dcl-outils)
    (list
    "    : spacer { height = 0.3; } }"
    "  : boxed_column { label = \"À garder en tête\";"
    "    : text { label = \"Un dessin mal tenu (blocs éclatés, calques mélangés, objets superposés) peut conduire\"; }"
    "    : text { label = \"à un symbole mal lu, mal compté ou mal interprété. L'outil aide, il ne remplace pas votre contrôle.\"; } }"
    "  : spacer { height = 0.3; }"
    "  : button { key = \"cancel\"; label = \"   Fermer   \"; is_cancel = true; is_default = true; fixed_width = true; alignment = centered; }"
    "}"
    "iba_tableau : dialog { label = \"IBA - Tableau vierge\";"
    "  : boxed_column { label = \"Étape 1 sur 2 : nombre de lignes\";"
    "    : row { fixed_width = true;"
    "      : button { key = \"moins\"; label = \"  -  \"; fixed_width = true; }"
    "      : edit_box { key = \"nb\"; label = \"Lignes vides :\"; edit_width = 5; fixed_width = true; }"
    "      : button { key = \"plus\"; label = \"  +  \"; fixed_width = true; } }"
    "    : text { label = \"Colonnes : Symbole, Qté, Description (large, pour écrire à la main).\"; } }"
    "  : boxed_column { label = \"Étape 2 sur 2 : présentation\";"
    "    : popup_list { key = \"calleg\"; label = \"Calque du tableau :\"; width = 55; }"
    "    : row { : edit_box { key = \"haut\"; label = \"Hauteur du texte :\"; edit_width = 6; }"
    "            : edit_box { key = \"titre\"; label = \"Titre :\"; edit_width = 30; } } }"
    "  : text { key = \"info\"; width = 70; }"
    "  : row { : button { key = \"accept\"; label = \"   Placer le tableau dans le plan  <   \"; is_default = true; fixed_width = true; }"
    "          : button { key = \"retour\"; label = \"  Retour à la légende  \"; fixed_width = true; }"
    "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
    "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
    "}"
    "iba_legende : dialog { label = \"IBA - Légende des symboles\";"
    "  : boxed_column { label = \"Étape 1 sur 3 : compter les symboles du plan\";"
    "    : row { : button { key = \"zone\"; label = \"Compter une zone  <\"; fixed_width = true; }"
    "            : button { key = \"tout\"; label = \"Compter tout le dessin\"; fixed_width = true; }"
    "            : text { label = \"\"; width = 40; } }"
    "    : radio_row { key = \"genre\";"
    "      : radio_button { key = \"detail\"; label = \"Légende détaillée : par calque\"; }"
    "      : radio_button { key = \"global\"; label = \"Légende globale : un symbole, une ligne\"; } } }"
    "  : boxed_column { label = \"Étape 2 sur 3 : cochez les symboles à mettre dans la légende\";"
    "    : text { label = \"   Garder   Aperçu                    Quantité    Symbole    (Famille)\"; }")
    (iba:dcl-lignes)
    (list
    "    : row { : button { key = \"prec\"; label = \"<  Page précédente\"; fixed_width = true; }"
    "            : text { key = \"page\"; width = 40; alignment = centered; }"
    "            : button { key = \"suiv\"; label = \"Page suivante  >\"; fixed_width = true; } }"
    "    : row { : button { key = \"tous\"; label = \"Tout cocher\"; fixed_width = true; }"
    "            : button { key = \"aucun\"; label = \"Tout décocher\"; fixed_width = true; }"
    "            : button { key = \"fam\"; label = \"Cocher / décocher les familles de cette page\"; fixed_width = true; } } }"
    "  : boxed_column { label = \"Étape 3 sur 3 : présentation\";"
    "    : popup_list { key = \"calleg\"; label = \"Calque de la légende :\"; width = 60; }"
    "    : toggle { key = \"avecdesc\"; label = \"Avec la description (nom du symbole, à compléter). Décoché : colonne vide, plus large.\"; } }"
    "  : text { key = \"info\"; width = 100; }"
    "  : row { : button { key = \"accept\"; label = \"   Placer la légende dans le plan  <   \"; is_default = true; fixed_width = true; }"
    "          : button { key = \"vierge\"; label = \"  Tableau vierge...  \"; fixed_width = true; }"
    "          : button { key = \"retour\"; label = \"  Retour aux outils  \"; fixed_width = true; }"
    "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
    "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
    "}")))

;; ----- page : les outils, un bouton par outil -----
(defun iba:page-lisp (/ res fin k)
  ;; relance de la commande : on rouvre directement le dernier outil utilisé
  (if (and *iba-direct* *iba-dernier* (nth *iba-dernier* *IBA:OUTILS*))
    (progn (setq *iba-direct* nil)
           (setq fin (apply (caddr (nth *iba-dernier* *IBA:OUTILS*)) nil))))
  (setq *iba-direct* nil)
  (while (not fin)
    (new_dialog "iba_lisp" *gf-dcl*)
    (setq k 0)
    (foreach o *IBA:OUTILS*
      (iba:icone (strcat "ico" (itoa k)) (cadddr o))
      (action_tile (strcat "outil" (itoa k)) (strcat "(done_dialog " (itoa (+ 100 k)) ")"))
      (action_tile (strcat "ico" (itoa k))   (strcat "(done_dialog " (itoa (+ 100 k)) ")"))
      (setq k (1+ k)))
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond ((>= res 100) (setq *iba-dernier* (- res 100))
                        (setq fin (apply (caddr (nth (- res 100) *IBA:OUTILS*)) nil)))
          (T (setq fin "fin"))))
  fin
)

;; fenêtre masquée le temps de se déplacer dans le plan (zoom et panoramique à la molette)
(defun iba:voir-plan ()
  (getpoint "\nDéplacez-vous dans le plan (molette : zoom, clic molette maintenu : déplacement).\nEntrée, Espace ou un clic pour rouvrir la fenêtre : ")
  nil
)

;; ----- page : tableau vierge -----
(defun iba:page-tableau (/ res fin info)
  (if (null *iba-cal-leg*) (setq *iba-cal-leg* (getvar "CLAYER")))
  (if (null *iba-titre*) (setq *iba-titre* *IBA:LEGENDE-TITRE*))
  (if (null *iba-nb-lignes*) (setq *iba-nb-lignes* "10"))
  (while (not fin)
    (new_dialog "iba_tableau" *gf-dcl*)
    (set_tile "nb" *iba-nb-lignes*)
    (gf:remplir "calleg" *gf-liste-cal*)
    (set_tile "calleg" (itoa (cond ((gf:position *iba-cal-leg* *gf-liste-cal*)) (0))))
    (set_tile "haut" *IBA:LEGENDE-HAUTEUR*)
    (set_tile "titre" *iba-titre*)
    (if info (set_tile "info" info))
    (action_tile "moins"  "(set_tile \"nb\" (itoa (max 1 (1- (atoi (get_tile \"nb\"))))))")
    (action_tile "plus"   "(set_tile \"nb\" (itoa (1+ (atoi (get_tile \"nb\")))))")
    (action_tile "accept" "(iba:lire-tableau) (if (> (atoi *iba-nb-lignes*) 0) (done_dialog 1) (set_tile \"info\" \"Indiquez un nombre de lignes (au moins 1).\"))")
    (action_tile "retour" "(iba:lire-tableau) (done_dialog 5)")
    (action_tile "voir"   "(iba:lire-tableau) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 1)
       (setq info (if (iba:tableau-placer (atoi *iba-nb-lignes*))
                    (strcat "Tableau de " *iba-nb-lignes* " lignes posé.")
                    "Placement annulé.")))
      ((= res 5) (setq fin "lisp"))
      (T (setq fin "fin"))))
  fin
)
(defun iba:lire-tableau ()
  (setq *iba-nb-lignes* (get_tile "nb")
        *iba-cal-leg* (nth (atoi (get_tile "calleg")) *gf-liste-cal*)
        *IBA:LEGENDE-HAUTEUR* (get_tile "haut")
        *iba-titre* (get_tile "titre"))
)

;; ----- page : légende -----
;; segments d'un bloc pour l'aperçu : liste de ((x1 y1) (x2 y2)), gardée en mémoire
(defun iba:segs-ent (e m niv / ed typ pts c r a0 a1 k n)
  (setq ed (entget e) typ (cdr (assoc 0 ed)))
  ;; états cachés d'un bloc dynamique, calque Defpoints : pas dessinés
  (if (or (= (cdr (assoc 60 ed)) 1) (= (strcase (cdr (assoc 8 ed))) "DEFPOINTS"))
    (setq typ "INVISIBLE"))
  (cond
    ((= typ "LINE") (list (list (iba:app m (cdr (assoc 10 ed))) (iba:app m (cdr (assoc 11 ed))))))
    ((= typ "LWPOLYLINE")
     (foreach g ed (if (= (car g) 10) (setq pts (cons (iba:app m (cdr g)) pts))))
     (setq pts (reverse pts))
     (if (= 1 (logand 1 (cdr (assoc 70 ed)))) (setq pts (append pts (list (car pts)))))
     (mapcar 'list pts (cdr pts)))
    ((member typ '("CIRCLE" "ARC" "ELLIPSE"))
     (setq c (cdr (assoc 10 ed))
           r (if (= typ "ELLIPSE") (distance '(0.0 0.0) (cdr (assoc 11 ed))) (cdr (assoc 40 ed)))
           a0 (if (= typ "ARC") (cdr (assoc 50 ed)) 0.0)
           a1 (if (= typ "ARC") (cdr (assoc 51 ed)) (* 2.0 pi)))
     (if (< a1 a0) (setq a1 (+ a1 (* 2.0 pi))))
     (setq n 12 k 0)
     (repeat (1+ n)
       (setq pts (cons (iba:app m (polar c (+ a0 (* (/ (- a1 a0) n) k)) r)) pts) k (1+ k)))
     (mapcar 'list pts (cdr pts)))
    ((= typ "SOLID")
     (setq pts (mapcar '(lambda (k) (iba:app m (cdr (assoc k ed)))) '(10 11 13 12 10)))
     (mapcar 'list pts (cdr pts)))
    ((and (= typ "INSERT") (< niv 4) (tblsearch "BLOCK" (cdr (assoc 2 ed))))
     (iba:segs-bloc (cdr (assoc 2 ed)) (iba:comp m (iba:m-insert ed)) (1+ niv)))
    (T nil))
)
(defun iba:segs-bloc (nom m niv / e r)
  (setq e (entnext (tblobjname "BLOCK" nom)))
  (while (and e (/= (cdr (assoc 0 (entget e))) "ENDBLK") (< (length r) 600))
    (setq r (append (iba:segs-ent e m niv) r) e (entnext e)))
  r
)
(defun iba:segs (nom / x)
  (if (setq x (assoc nom *iba-apercus*))
    (cdr x)
    (progn (setq x (iba:segs-bloc nom *iba-id* 0)
                 *iba-apercus* (cons (cons nom x) *iba-apercus*))
           x))
)
;; dessine l'aperçu d'un bloc dans une image de la fenêtre (nil = image vide)
(defun iba:apercu (key nom / w h sg x0 y0 x1 y1 s ox oy m)
  (setq w (dimx_tile key) h (dimy_tile key))
  (start_image key)
  (fill_image 0 0 w h -15)
  (if (and nom (setq sg (iba:segs nom)))
    (progn
      ;; même redressement que dans la légende
      (setq m (iba:rot (iba:orientation nom))
            sg (mapcar '(lambda (g) (list (iba:app m (car g)) (iba:app m (cadr g)))) sg))
      (setq x0 (car (car (car sg))) x1 x0 y0 (cadr (car (car sg))) y1 y0)
      (foreach g sg
        (foreach p g
          (setq x0 (min x0 (car p)) x1 (max x1 (car p)) y0 (min y0 (cadr p)) y1 (max y1 (cadr p)))))
      (setq s  (min (/ (- w 8.0) (max (- x1 x0) 1e-9)) (/ (- h 6.0) (max (- y1 y0) 1e-9)))
            ox (- (/ w 2.0) (* s (/ (+ x0 x1) 2.0)))
            oy (+ (/ h 2.0) (* s (/ (+ y0 y1) 2.0))))
      (foreach g sg
        (vector_image (fix (+ ox (* s (car (car g)))))  (fix (- oy (* s (cadr (car g)))))
                      (fix (+ ox (* s (car (cadr g))))) (fix (- oy (* s (cadr (cadr g)))))
                      -16))))
  (end_image)
)

;; affiche la page courante : cases, aperçus, textes
(defun iba:afficher-page (/ k i it n np nc)
  (setq n (length *iba-leg*) np (max 1 (/ (+ n *IBA:LEG-PAR-PAGE* -1) *IBA:LEG-PAR-PAGE*)))
  (if (>= *iba-page* np) (setq *iba-page* (1- np)))
  (if (< *iba-page* 0) (setq *iba-page* 0))
  (setq k 0 nc 0)
  (foreach it *iba-leg* (if (caddr it) (setq nc (1+ nc))))
  (repeat *IBA:LEG-PAR-PAGE*
    (setq i (+ (* *iba-page* *IBA:LEG-PAR-PAGE*) k))
    (if (< i n)
      (progn
        (setq it (nth i *iba-leg*))
        (mode_tile (strcat "c" (itoa k)) 0)
        (set_tile (strcat "c" (itoa k)) (if (caddr it) "1" "0"))
        (iba:apercu (strcat "i" (itoa k)) (nth 4 it))
        (set_tile (strcat "t" (itoa k))
                  (strcat (itoa (cadr it)) "  x     " (car it)
                          (if (= (nth 7 it) "") "" (strcat "     (" (nth 7 it) ")")))))
      (progn
        (set_tile (strcat "c" (itoa k)) "0")
        (mode_tile (strcat "c" (itoa k)) 1)
        (iba:apercu (strcat "i" (itoa k)) nil)
        (set_tile (strcat "t" (itoa k)) "")))
    (setq k (1+ k)))
  (set_tile "page" (if (> n 0)
                     (strcat "Page " (itoa (1+ *iba-page*)) " sur " (itoa np) "   -   "
                             (itoa nc) " symboles cochés sur " (itoa n))
                     "Rien de compté pour l'instant."))
)
;; coche / décoche : la ligne i, ou toutes (i = nil), ou une liste de familles
(defun iba:cocher (i val fams / k r)
  (setq k 0)
  (foreach it *iba-leg*
    (setq r (cons (if (or (and i (= k i))
                          (and (null i) (null fams))
                          (and fams (member (nth 7 it) fams)))
                    (append (list (car it) (cadr it) val) (cdddr it))
                    it)
                  r)
          k (1+ k)))
  (setq *iba-leg* (reverse r))
)
;; coche ou décoche d'un coup toutes les familles visibles sur la page
(defun iba:familles-page (/ k i fams it tout)
  (setq k 0 tout T)
  (repeat *IBA:LEG-PAR-PAGE*
    (setq i (+ (* *iba-page* *IBA:LEG-PAR-PAGE*) k))
    (if (< i (length *iba-leg*))
      (progn (setq it (nth i *iba-leg*))
             (if (not (member (nth 7 it) fams)) (setq fams (cons (nth 7 it) fams)))))
    (setq k (1+ k)))
  ;; si tout est déjà coché dans ces familles, on décoche ; sinon on coche
  (foreach it *iba-leg* (if (and (member (nth 7 it) fams) (not (caddr it))) (setq tout nil)))
  (if fams (iba:cocher nil (not tout) fams))
  (iba:afficher-page)
)
(defun iba:lire-legende ()
  (setq *iba-cal-leg* (nth (atoi (get_tile "calleg")) *gf-liste-cal*)
        *iba-desc-mode* (if (= (get_tile "avecdesc") "1") "0" "1"))
)
(defun iba:page-legende (/ res fin info ss n k)
  (if (null *iba-cal-leg*) (setq *iba-cal-leg* (getvar "CLAYER")))
  (if (null *iba-desc-mode*) (setq *iba-desc-mode* "0"))
  ;; détaillée (une famille par calque) ou globale (un symbole, une ligne) ;
  ;; titre standard, la légende précédente est remplacée
  (if (not (member *iba-groupe* '("0" "2"))) (setq *iba-groupe* "0"))
  (setq *iba-titre* *IBA:LEGENDE-TITRE* *iba-rempl* "1")
  (while (not fin)
    (new_dialog "iba_legende" *gf-dcl*)
    (gf:remplir "calleg" *gf-liste-cal*)
    (set_tile "calleg" (itoa (cond ((gf:position *iba-cal-leg* *gf-liste-cal*)) (0))))
    (set_tile "avecdesc" (if (= *iba-desc-mode* "1") "0" "1"))
    (set_tile "genre" (if (= *iba-groupe* "2") "global" "detail"))
    (if (null *iba-page*) (setq *iba-page* 0))
    (iba:afficher-page)
    (setq k 0)
    (repeat *IBA:LEG-PAR-PAGE*
      (action_tile (strcat "c" (itoa k))
                   (strcat "(iba:cocher (+ (* *iba-page* *IBA:LEG-PAR-PAGE*) " (itoa k) ") (= $value \"1\") nil) (iba:afficher-page)"))
      (setq k (1+ k)))
    (action_tile "genre"  "(setq *iba-groupe* (if (= $value \"global\") \"2\" \"0\") *iba-leg* (iba:regrouper) *iba-page* 0) (iba:afficher-page)")
    (action_tile "prec"   "(setq *iba-page* (1- *iba-page*)) (iba:afficher-page)")
    (action_tile "suiv"   "(setq *iba-page* (1+ *iba-page*)) (iba:afficher-page)")
    (action_tile "tous"   "(iba:cocher nil T nil) (iba:afficher-page)")
    (action_tile "aucun"  "(iba:cocher nil nil nil) (iba:afficher-page)")
    (action_tile "fam"    "(iba:familles-page)")
    (if info (set_tile "info" info))
    (action_tile "zone"   "(iba:lire-legende) (done_dialog 2)")
    (action_tile "tout"   "(iba:lire-legende) (done_dialog 4)")
    (action_tile "accept" "(iba:lire-legende) (if *iba-leg* (done_dialog 1) (set_tile \"info\" \"Comptez d'abord une zone ou tout le dessin.\"))")
    (action_tile "retour" "(iba:lire-legende) (done_dialog 5)")
    (action_tile "vierge" "(iba:lire-legende) (done_dialog 6)")
    (action_tile "voir"   "(iba:lire-legende) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ;; tableau vierge : sa propre page, puis retour ici
      ((= res 6) (if (= (iba:page-tableau) "fin") (setq fin "fin")))
      ((= res 2) (if (setq ss (iba:selection-blocs)) (setq *iba-brut* (iba:compter ss) *iba-leg* (iba:regrouper) *iba-page* 0 info nil)))
      ((= res 4) (if (setq ss (iba:tous-les-blocs)) (setq *iba-brut* (iba:compter ss) *iba-leg* (iba:regrouper) *iba-page* 0 info nil)))
      ((= res 1)
       (setq info (if (setq n (iba:legende-placer))
                    (strcat "Légende posée : " (itoa n) " lignes.")
                    "Placement annulé.")))
      ((= res 5) (setq fin "lisp"))
      (T (setq fin "fin"))))
  fin
)

;; ----- tableau vierge en ligne de commande -----
(defun iba:ligne-tableau (/ n v)
  (initget 6)
  (setq n (getint "\nNombre de lignes vides du tableau <10> : "))
  (if (null n) (setq n 10))
  (setq *iba-cal-leg* (gf:choisir-calque "Tableau" "choisissez le calque du tableau"))
  (if (setq v (getreal (strcat "\nHauteur du texte <" *IBA:LEGENDE-HAUTEUR* "> : ")))
    (setq *IBA:LEGENDE-HAUTEUR* (rtos v 2 3)))
  (setq *iba-titre* *IBA:LEGENDE-TITRE*)
  (iba:tableau-placer n)
)

;; ----- légende en ligne de commande (si les fenêtres ne sont pas disponibles) -----
(defun iba:ligne-legende (/ ss v r)
  (princ "\n(Entrée sans rien sélectionner = tout le dessin.)")
  (if (null (setq ss (iba:selection-blocs))) (setq ss (iba:tous-les-blocs)))
  (if ss
    (progn
      (initget "Detaillee Globale")
      (setq *iba-groupe* (if (= (getkword "\nLégende [Detaillee (par calque)/Globale (un symbole, une ligne)] <Detaillee> : ") "Globale") "2" "0"))
      (setq *iba-brut* (iba:compter ss) *iba-leg* (iba:regrouper))
      (foreach it *iba-leg* (princ (strcat "\n  " (itoa (cadr it)) "\t" (car it) "\t" (nth 7 it))))
      (setq *iba-cal-leg* (gf:choisir-calque "Légende" "choisissez le calque de la légende"))
      (initget "Avec Sans")
      (setq *iba-desc-mode* (if (= (getkword "\nLégende avec ou sans description ? [Avec/Sans] <Avec> : ") "Sans") "1" "0"))
      (setq *iba-titre* *IBA:LEGENDE-TITRE* *iba-rempl* "1")
      (iba:legende-placer))
    (princ "\nAucun symbole trouvé."))
)

;;; ===========================================================================
;;;  OUTIL : RACCORDS MULTIPLES
;;;  Arrondit tous les angles des polylignes choisies. Pour chaque angle, on
;;;  essaie les rayons du plus grand au plus petit (0.5, puis 0.4, 0.3...) et on
;;;  garde le premier qui tient sur les deux côtés de l'angle.
;;; ===========================================================================
(setq *IBA:RACCORD-RAYONS* "0.5 0.4 0.3 0.2 0.1")   ; rayons essayés, dans l'ordre

;; "0.5 0,4 ; 0.3" -> (0.5 0.4 0.3)   (séparateurs : espace, point-virgule ; virgule = décimale)
(defun iba:nombres (s / i c mot r v)
  (setq i 1 mot "")
  (while (<= i (1+ (strlen s)))
    (setq c (if (<= i (strlen s)) (substr s i 1) " "))
    (if (member c '("0" "1" "2" "3" "4" "5" "6" "7" "8" "9" "." ","))
      (setq mot (strcat mot (if (= c ",") "." c)))
      (progn (if (and (/= mot "") (> (setq v (atof mot)) 0.0)) (setq r (cons v r)))
             (setq mot "")))
    (setq i (1+ i)))
  (reverse r)
)

;; angle ramené entre -pi et pi
(defun iba:angle-norm (a)
  (while (> a pi) (setq a (- a (* 2.0 pi))))
  (while (<= a (- pi)) (setq a (+ a (* 2.0 pi))))
  a
)

;; raccorde les angles d'une polyligne ; renvoie (nombre-par-rayon ... impossibles)
;; sous la forme d'une liste de rayons utilisés (0.0 = angle impossible)
(defun iba:raccorder (e rayons / ed tete queue vs v n ferme i prv nxt a1 a2 d L1 L2 av1 av2 r ok tg res nv coin b)
  (setq ed (entget e) ferme (= 1 (logand 1 (cdr (assoc 70 ed)))))
  ;; découpage : en-tête, sommets (point largeur-début largeur-fin bombement), fin
  (foreach g ed
    (cond
      ((= (car g) 10) (if v (setq vs (cons v vs))) (setq v (list (list (cadr g) (caddr g)) 0.0 0.0 0.0)))
      ((and v (= (car g) 40)) (setq v (list (car v) (cdr g) (caddr v) (cadddr v))))
      ((and v (= (car g) 41)) (setq v (list (car v) (cadr v) (cdr g) (cadddr v))))
      ((and v (= (car g) 42)) (setq v (list (car v) (cadr v) (caddr v) (cdr g))))
      ((and v (= (car g) 91)) nil)
      ((and v (= (car g) 210)) (setq queue (append queue (list g))))
      (v (setq queue (append queue (list g))))
      (T (setq tete (append tete (list g))))))
  (if v (setq vs (cons v vs)))
  (setq vs (reverse vs) n (length vs) i 0)
  ;; un sommet est un "coin" si les deux segments qui s'y rejoignent sont droits
  (defun coin (k / p q)
    (and (or ferme (and (> k 0) (< k (1- n))))
         (> n 2)
         (setq p (nth (if (= k 0) (1- n) (1- k)) vs))
         (= (cadddr p) 0.0)
         (= (cadddr (nth k vs)) 0.0)))
  (while (< i n)
    (setq v (nth i vs))
    (if (coin i)
      (progn
        (setq prv (if (= i 0) (1- n) (1- i)) nxt (if (= i (1- n)) 0 (1+ i))
              a1 (angle (car (nth prv vs)) (car v))
              a2 (angle (car v) (car (nth nxt vs)))
              d  (iba:angle-norm (- a2 a1))
              L1 (distance (car (nth prv vs)) (car v))
              L2 (distance (car v) (car (nth nxt vs)))
              ;; un côté partagé avec un autre coin : chacun peut en prendre la moitié
              av1 (* L1 (if (coin prv) 0.5 1.0))
              av2 (* L2 (if (coin nxt) 0.5 1.0))
              ok nil)
        (if (and (> (abs d) (/ pi 180.0)) (< (abs d) (* pi (/ 179.0 180.0))))
          (progn
            (foreach r rayons
              (if (null ok)
                (progn
                  (setq tg (* r (/ (sin (/ (abs d) 2.0)) (cos (/ (abs d) 2.0)))))    ; longueur prise sur chaque côté
                  (if (and (<= tg (- av1 1e-6)) (<= tg (- av2 1e-6))) (setq ok r)))))
            (if ok
              (progn
                (setq tg (* ok (/ (sin (/ (abs d) 2.0)) (cos (/ (abs d) 2.0))))
                      b  (/ (sin (/ d 4.0)) (cos (/ d 4.0))))                        ; bombement de l'arc
                (setq nv (append nv (list (list (polar (car v) (+ a1 pi) tg) (cadr v) (caddr v) b)
                                          (list (polar (car v) a2 tg) (cadr v) (caddr v) 0.0)))
                      res (cons ok res)))
              (setq nv (append nv (list v)) res (cons 0.0 res))))
          (setq nv (append nv (list v)))))
      (setq nv (append nv (list v))))
    (setq i (1+ i)))
  ;; réécriture de la polyligne si au moins un raccord a été fait
  (if (> (length nv) n)
    (progn
      (setq tete (subst (cons 90 (length nv)) (assoc 90 tete) tete))
      (foreach x nv
        (setq tete (append tete (list (cons 10 (car x)) (cons 40 (cadr x)) (cons 41 (caddr x)) (cons 42 (cadddr x))))))
      (entmod (append tete queue))))
  res
)

;; polylignes des calques donnés (espace courant)
(defun iba:polylignes-calques (cals / f ss)
  (if cals
    (progn
      (setq f (car cals))
      (foreach c (cdr cals) (setq f (strcat f "," c)))
      (ssget "_X" (list '(0 . "LWPOLYLINE") (cons 8 f) (cons 410 (getvar "CTAB"))))))
)

;; lance les raccords sur une sélection ; renvoie les lignes du bilan
(defun iba:raccords-executer (ss / rayons i res r n l imp)
  (setq rayons (iba:nombres *IBA:RACCORD-RAYONS*) i 0)
  (command "_.UNDO" "_BEGIN")
  (while (< i (sslength ss))
    (setq res (append (iba:raccorder (ssname ss i) rayons) res) i (1+ i)))
  (command "_.UNDO" "_END")
  (setq l (list (strcat (itoa (sslength ss)) " polyligne(s) traitée(s).")))
  (foreach r rayons
    (setq n 0)
    (foreach x res (if (equal x r 1e-9) (setq n (1+ n))))
    (if (> n 0) (setq l (append l (list (strcat "Raccords de " (rtos r 2 2) " : " (itoa n)))))))
  (setq imp 0)
  (foreach x res (if (= x 0.0) (setq imp (1+ imp))))
  (if (> imp 0) (setq l (append l (list (strcat "Angles trop courts, laissés tels quels : " (itoa imp))))))
  (if (= (length l) 1) (setq l (append l (list "Aucun angle à raccorder (déjà arrondis ou segments alignés)."))))
  l
)

;; liste des index cochés d'une liste à choix multiple ("0 3 5" -> (0 3 5))
(defun iba:index (s) (mapcar 'fix (iba:nombres-zero s)))
(defun iba:nombres-zero (s / i c mot r)
  (setq i 1 mot "")
  (while (<= i (1+ (strlen s)))
    (setq c (if (<= i (strlen s)) (substr s i 1) " "))
    (if (wcmatch c "#")
      (setq mot (strcat mot c))
      (progn (if (/= mot "") (setq r (cons (atof mot) r))) (setq mot "")))
    (setq i (1+ i)))
  (reverse r)
)

;; ----- page -----
(defun iba:page-raccords (/ res fin info ss cals l)
  (while (not fin)
    (new_dialog "iba_raccords" *gf-dcl*)
    (set_tile "nbsel" (cond ((null *iba-rac-ss*) "Aucune polyligne sélectionnée.")
                            (T (strcat (itoa (sslength *iba-rac-ss*)) " polyligne(s) sélectionnée(s)."))))
    (gf:remplir "calques" *gf-liste-cal*)
    (if *iba-rac-cal* (set_tile "calques" *iba-rac-cal*))
    (set_tile "rayons" *IBA:RACCORD-RAYONS*)
    (if info (progn (start_list "bilan") (foreach x info (add_list x)) (end_list)))
    (action_tile "sel"    "(setq *iba-rac-cal* (get_tile \"calques\") *IBA:RACCORD-RAYONS* (get_tile \"rayons\")) (done_dialog 2)")
    (action_tile "accept" "(setq *iba-rac-cal* (get_tile \"calques\") *IBA:RACCORD-RAYONS* (get_tile \"rayons\")) (cond ((null (iba:nombres *IBA:RACCORD-RAYONS*)) (set_tile \"err\" \"Indiquez au moins un rayon, par exemple 0.5 0.4 0.3\")) ((and (null *iba-rac-ss*) (= *iba-rac-cal* \"\")) (set_tile \"err\" \"Sélectionnez des polylignes ou cochez au moins un calque.\")) (T (done_dialog 1)))")
    (action_tile "retour" "(done_dialog 5)")
    (action_tile "voir"   "(setq *iba-rac-cal* (get_tile \"calques\") *IBA:RACCORD-RAYONS* (get_tile \"rayons\")) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 2)
       (princ "\nSélectionnez les polylignes dont il faut arrondir les angles, puis Entrée :")
       (setq *iba-rac-ss* (ssget '((0 . "LWPOLYLINE"))) info nil))
      ((= res 1)
       ;; polylignes sélectionnées, sinon toutes celles des calques cochés
       (setq ss *iba-rac-ss*)
       (if (null ss)
         (setq ss (iba:polylignes-calques
                    (mapcar '(lambda (k) (nth k *gf-liste-cal*)) (iba:index *iba-rac-cal*)))))
       (setq info (if ss (iba:raccords-executer ss) (list "Aucune polyligne sur les calques choisis."))
             *iba-rac-ss* nil))
      ((= res 5) (setq fin "lisp"))
      (T (setq fin "fin"))))
  fin
)
(defun iba:ligne-raccords (/ ss v)
  (princ "\nSélectionnez les polylignes dont il faut arrondir les angles, puis Entrée :")
  (if (setq ss (ssget '((0 . "LWPOLYLINE"))))
    (progn
      (setq v (getstring T (strcat "\nRayons à essayer, du plus grand au plus petit <" *IBA:RACCORD-RAYONS* "> : ")))
      (if (/= v "") (setq *IBA:RACCORD-RAYONS* v))
      (foreach x (iba:raccords-executer ss) (princ (strcat "\n" x))))
    (princ "\nAucune polyligne sélectionnée."))
)

;;; ===========================================================================
;;;  OUTIL : PLACEMENT DE LUMINAIRES
;;;  On choisit un luminaire (sur le plan ou dans la liste des blocs), son sens,
;;;  le calque, le nombre de colonnes et de lignes, la règle d'espacement, puis
;;;  on dessine la zone (2 coins, rien n'est tracé). Les luminaires sont posés
;;;  par leur CENTRE, dans le sens de l'écran.
;;;   règle "A" : 1/4 - 1/2 - 1/4   (demi-espace entre le bord et le 1er luminaire)
;;;   règle "B" : 1/3 - 1/3 - 1/3   (espaces tous égaux, bords compris)
;;; ===========================================================================
(if (null *lum-col*)   (setq *lum-col* "2"))
(if (null *lum-lig*)   (setq *lum-lig* "2"))
(if (null *lum-regle*) (setq *lum-regle* "A"))
(if (null *lum-ang*)   (setq *lum-ang* 0.0))     ; degrés, par rapport à l'écran

;; blocs du dessin qu'on peut poser (ni xref, ni blocs anonymes)
(defun iba:blocs (/ e r)
  (setq e (tblnext "BLOCK" T))
  (while e
    (if (and (not (wcmatch (cdr (assoc 2 e)) "`**,*|*"))
             (= 0 (logand 4 (cdr (assoc 70 e)))))
      (setq r (cons (cdr (assoc 2 e)) r)))
    (setq e (tblnext "BLOCK")))
  (acad_strlsort r)
)

;; aperçu d'un bloc tourné de "ang" degrés (sens où il sera posé à l'écran)
(defun iba:apercu-angle (key nom ang / w h sg m x0 y0 x1 y1 s ox oy)
  (setq w (dimx_tile key) h (dimy_tile key))
  (start_image key)
  (fill_image 0 0 w h -15)
  (if (and nom (tblsearch "BLOCK" nom) (setq sg (iba:segs nom)))
    (progn
      (setq m (iba:rot (gf:rad ang))
            sg (mapcar '(lambda (g) (list (iba:app m (car g)) (iba:app m (cadr g)))) sg)
            x0 (car (car (car sg))) x1 x0 y0 (cadr (car (car sg))) y1 y0)
      (foreach g sg
        (foreach p g
          (setq x0 (min x0 (car p)) x1 (max x1 (car p)) y0 (min y0 (cadr p)) y1 (max y1 (cadr p)))))
      (setq s  (min (/ (- w 16.0) (max (- x1 x0) 1e-9)) (/ (- h 12.0) (max (- y1 y0) 1e-9)))
            ox (- (/ w 2.0) (* s (/ (+ x0 x1) 2.0)))
            oy (+ (/ h 2.0) (* s (/ (+ y0 y1) 2.0))))
      (foreach g sg
        (vector_image (fix (+ ox (* s (car (car g)))))  (fix (- oy (* s (cadr (car g)))))
                      (fix (+ ox (* s (car (cadr g))))) (fix (- oy (* s (cadr (cadr g)))))
                      -16))
      ;; croix du centre de pose
      (vector_image (- (/ w 2) 5) (/ h 2) (+ (/ w 2) 5) (/ h 2) 1)
      (vector_image (/ w 2) (- (/ h 2) 5) (/ w 2) (+ (/ h 2) 5) 1)))
  (end_image)
)

;; choix d'un luminaire en cliquant sur le plan
(defun iba:lum-choisir (/ e ed)
  (if (and (setq e (entsel "\nCliquez sur le luminaire à reproduire (un bloc du plan) : "))
           (= (cdr (assoc 0 (setq ed (entget (car e))))) "INSERT"))
    (setq *lum-src* (car e)
          *lum-nom* (cdr (assoc 2 ed))
          *lum-cal* (cdr (assoc 8 ed))
          ;; sens actuel du luminaire, vu à l'écran
          *lum-ang* (iba:deg-norm (* 180.0 (/ (- (cdr (assoc 50 ed)) (gf:lecture)) pi))))
    (princ "\nCe n'est pas un bloc : rien n'a changé."))
)
(defun iba:deg-norm (a)
  (while (>= a 360.0) (setq a (- a 360.0)))
  (while (< a 0.0) (setq a (+ a 360.0)))
  (if (< (abs (- a (fix (+ a 0.5)))) 0.01) (float (fix (+ a 0.5))) a)
)

;; positions le long d'un côté : n luminaires entre a et b, selon la règle
(defun iba:lum-positions (a b n / i r)
  (setq i 0)
  (repeat n
    (setq r (cons (if (= *lum-regle* "B")
                    (+ a (* (- b a) (/ (+ i 1.0) (+ n 1.0))))      ; 1/3 - 1/3 - 1/3
                    (+ a (* (- b a) (/ (+ i 0.5) n))))             ; 1/4 - 1/2 - 1/4
                  r)
          i (1+ i)))
  (reverse r)
)

;; pose les luminaires dans la zone ; renvoie le nombre posé ou nil
(defun iba:lum-placer (/ p1 p2 lec up w1 w2 u1 u2 v1 v2 src tmp ed ins r0 sx sy bp bb cx cy d cs cible delta nb g gu ancien e2 nc nl)
  (setq nc (max 1 (atoi *lum-col*)) nl (max 1 (atoi *lum-lig*)))
  (if (and (setq p1 (getpoint "\nZone à équiper : cliquez un premier coin de la pièce : "))
           (setq p2 (getcorner p1 "\nCliquez le coin opposé : ")))
    (progn
      (setq lec (gf:lecture) up (+ lec (* 0.5 pi))
            w1 (gf:scg p1) w2 (gf:scg p2)
            ;; coordonnées "écran" des deux coins
            u1 (+ (* (car w1) (cos lec)) (* (cadr w1) (sin lec))) u2 (+ (* (car w2) (cos lec)) (* (cadr w2) (sin lec)))
            v1 (+ (* (car w1) (cos up)) (* (cadr w1) (sin up)))   v2 (+ (* (car w2) (cos up)) (* (cadr w2) (sin up)))
            cible (+ lec (gf:rad *lum-ang*)))
      (command "_.UNDO" "_BEGIN")
      ;; luminaire modèle : celui cliqué sur le plan, sinon un exemplaire provisoire
      (if (and *lum-src* (entget *lum-src*))
        (setq src *lum-src*)
        (progn
          (entmake (list '(0 . "INSERT") (cons 2 *lum-nom*) (cons 8 *lum-cal*) (list 10 (car w1) (cadr w1) 0.0)
                         '(41 . 1.0) '(42 . 1.0) '(43 . 1.0) (cons 50 cible)))
          (setq src (entlast) tmp T)))
      (setq ed (entget src) ins (cdr (assoc 10 ed)) r0 (cdr (assoc 50 ed))
            sx (cond ((cdr (assoc 41 ed))) (1.0)) sy (cond ((cdr (assoc 42 ed))) (1.0))
            bp (cdr (assoc 10 (tblsearch "BLOCK" (cdr (assoc 2 ed)))))
            bb (iba:boite-pts (iba:pts (cdr (assoc 2 ed)) *iba-id*)))
      ;; centre du dessin du luminaire modèle, dans le plan
      (if bb
        (setq cx (/ (+ (car bb) (caddr bb)) 2.0) cy (/ (+ (cadr bb) (cadddr bb)) 2.0))
        (setq cx (car bp) cy (cadr bp)))
      (setq d  (list (* sx (- cx (car bp))) (* sy (- cy (cadr bp))))
            cs (list (+ (car ins) (- (* (car d) (cos r0)) (* (cadr d) (sin r0))))
                     (+ (cadr ins) (+ (* (car d) (sin r0)) (* (cadr d) (cos r0)))))
            delta (- cible r0)
            ancien (getvar "COPYMODE") nb 0)
      (setvar "COPYMODE" 1)
      (foreach u (iba:lum-positions (min u1 u2) (max u1 u2) nc)
        (foreach v (iba:lum-positions (min v1 v2) (max v1 v2) nl)
          (setq g  (polar (polar '(0.0 0.0) lec u) up v)          ; centre voulu (repère général)
                gu (trans (list (car g) (cadr g) 0.0) 0 1))
          ;; copie du modèle, centre sur le point, puis mise dans le bon sens
          (command "_.COPY" src "" "_non" (trans (list (car cs) (cadr cs) 0.0) 0 1) "_non" gu)
          (setq e2 (entlast))
          (if (> (abs (sin (/ delta 2.0))) 1e-6)
            (command "_.ROTATE" e2 "" "_non" gu "_R" "_non" gu "_non" (polar gu 0.0 1.0) "_non" (polar gu delta 1.0)))
          (setq ed (entget e2))
          (if (/= (cdr (assoc 8 ed)) *lum-cal*) (entmod (subst (cons 8 *lum-cal*) (assoc 8 ed) ed)))
          (setq nb (1+ nb))))
      (setvar "COPYMODE" ancien)
      (if tmp (entdel src))
      (command "_.UNDO" "_END")
      nb))
)

;; ----- page -----
(defun iba:lum-afficher ()
  (iba:apercu-angle "apercu" *lum-nom* *lum-ang*)
  (set_tile "angle" (strcat "Sens : " (rtos *lum-ang* 2 0) " degrés" (if *lum-src* "   (luminaire pris sur le plan)" "")))
  (set_tile "nom" (if *lum-nom* (strcat "Luminaire : " *lum-nom*) "Aucun luminaire choisi."))
)
(defun iba:lum-lire ()
  (setq *lum-cal* (nth (atoi (get_tile "calque")) *gf-liste-cal*)
        *lum-col* (get_tile "col") *lum-lig* (get_tile "lig")
        *lum-regle* (get_tile "regle"))
)
(defun iba:page-luminaires (/ res fin info blocs n)
  (setq blocs (iba:blocs))
  (if (null *lum-cal*) (setq *lum-cal* (getvar "CLAYER")))
  (while (not fin)
    (new_dialog "iba_luminaires" *gf-dcl*)
    (gf:remplir "blocs" blocs)
    (if (and *lum-nom* (gf:position *lum-nom* blocs)) (set_tile "blocs" (itoa (gf:position *lum-nom* blocs))))
    (gf:remplir "calque" *gf-liste-cal*)
    (set_tile "calque" (itoa (cond ((gf:position *lum-cal* *gf-liste-cal*)) (0))))
    (set_tile "col" *lum-col*) (set_tile "lig" *lum-lig*)
    (set_tile "regle" *lum-regle*)
    (iba:lum-afficher)
    (if info (set_tile "info" info))
    (action_tile "plan"   "(iba:lum-lire) (done_dialog 2)")
    (action_tile "blocs"  "(setq *lum-nom* (nth (atoi $value) blocs) *lum-src* nil *lum-ang* 0.0) (iba:lum-afficher)")
    (action_tile "g90"    "(setq *lum-ang* (iba:deg-norm (+ *lum-ang* 90.0))) (iba:lum-afficher)")
    (action_tile "d90"    "(setq *lum-ang* (iba:deg-norm (- *lum-ang* 90.0))) (iba:lum-afficher)")
    (action_tile "g15"    "(setq *lum-ang* (iba:deg-norm (+ *lum-ang* 15.0))) (iba:lum-afficher)")
    (action_tile "d15"    "(setq *lum-ang* (iba:deg-norm (- *lum-ang* 15.0))) (iba:lum-afficher)")
    (action_tile "accept" "(iba:lum-lire) (cond ((null *lum-nom*) (set_tile \"err\" \"Étape 1 : choisissez d'abord un luminaire.\")) ((or (< (atoi *lum-col*) 1) (< (atoi *lum-lig*) 1)) (set_tile \"err\" \"Étape 3 : indiquez au moins 1 colonne et 1 ligne.\")) (T (done_dialog 1)))")
    (action_tile "retour" "(iba:lum-lire) (done_dialog 5)")
    (action_tile "voir"   "(iba:lum-lire) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 2) (iba:lum-choisir) (setq info nil))
      ((= res 1)
       (setq info (if (setq n (iba:lum-placer))
                    (strcat (itoa n) " luminaires posés. Vous pouvez dessiner une autre zone.")
                    "Placement annulé.")))
      ((= res 5) (setq fin "lisp"))
      (T (setq fin "fin"))))
  fin
)
(defun iba:ligne-luminaires (/ v n)
  (iba:lum-choisir)
  (if *lum-nom*
    (progn
      (if (setq v (getint (strcat "\nNombre de colonnes <" *lum-col* "> : "))) (setq *lum-col* (itoa v)))
      (if (setq v (getint (strcat "\nNombre de lignes <" *lum-lig* "> : "))) (setq *lum-lig* (itoa v)))
      (initget "Quart Tiers")
      (setq *lum-regle* (if (= (getkword "\nRègle d'espacement [Quart (1/4 - 1/2 - 1/4)/Tiers (1/3 - 1/3 - 1/3)] <Quart> : ") "Tiers") "B" "A"))
      (if (setq n (iba:lum-placer)) (princ (strcat "\n" (itoa n) " luminaires posés.")))))
)

;;; ---------------------------------------------------------------------------
;;; Fenêtres des deux outils
;;; ---------------------------------------------------------------------------
;;; ---------------------------------------------------------------------------
;;; Vérification du câblage
;;;   - calques dont le nom contient "câblage" : les câbles et leurs repères
;;;   - calque du même nom sans "câblage"      : les équipements
;;; Chaque anomalie reçoit un point rouge sur le calque "Erreur" (non imprimé).
;;; ---------------------------------------------------------------------------
(setq *IBA:CAB-CALQUE*      "*C?BLAGE*")      ; calques de câblage (majuscules, ? = lettre accentuée)
(setq *IBA:CAB-REPERES*     "REPERE*,REP?RE*") ; blocs étiquette / repère de câble
(setq *IBA:CAB-CONNEX*      "CONNEX*")        ; blocs point de connexion
(setq *IBA:CAB-TOL*         "0.10")           ; écart toléré entre un câble et ce qu'il touche (m)
(setq *IBA:CAB-ANNOTATIONS* '("MTEXT" "TEXT" "MULTILEADER" "LEADER" "DIMENSION"))  ; tolérés sur un calque câblage
(setq *IBA:CAB-COUPURE*     1.0)              ; longueur maxi d'une coupure de câble faite pour en laisser passer un autre (m)
(setq *IBA:CAB-ERREUR*      "Erreur")         ; calque des points rouges (non imprimé)
(setq *IBA:CAB-DIAMETRE*    1.0)              ; diamètre du point rouge (m)
(setq *IBA:CAB-PLEIN*       nil)              ; T = disque plein, nil = anneau (on voit l'erreur au centre)
;; équipements qui ne reçoivent pas de câble (pièces de rail, pictos...)
(setq *IBA:CAB-IGNORES*
  "DANGER,RAIL*,GF RAIL*,GF T *,GF BOUCHON,*ANGLE*,*JONCTION*,*EMBOUT*,*CONNECTEUR*,CONN *,EPICERIE*,CREMERIE*,NL24*,SUSPENSION*,FERM *,A$C*")
;; pièces de rail : un luminaire posé dessus est alimenté par le rail, il n'a pas de câble à lui
;; (les alimentations de rail, elles, doivent toujours recevoir un câble)
(setq *IBA:CAB-RAILS*
  "RAIL*,GF RAIL*,GF T *,*ANGLE*,*JONCTION*,EPICERIE*,CREMERIE*,NL24*")
(setq *IBA:CAB-RAIL-MARGE* 0.35)   ; un luminaire à moins de cette distance d'un rail est "sur le rail" (m)

(defun iba:cab-calque-p (lay) (wcmatch (strcase lay) *IBA:CAB-CALQUE*))

;; tronçons (pa pb bombement) d'un câble : polyligne, ligne ou arc
(defun iba:cab-segs (ed / typ pts segs x c r)
  (setq typ (cdr (assoc 0 ed)))
  (cond
    ((= typ "LINE")
     (list (list (gf:2d (cdr (assoc 10 ed))) (gf:2d (cdr (assoc 11 ed))) 0.0)))
    ((= typ "ARC")
     (setq c (gf:2d (cdr (assoc 10 ed))) r (cdr (assoc 40 ed)))
     (list (list (polar c (cdr (assoc 50 ed)) r) (polar c (cdr (assoc 51 ed)) r) 1.0)))
    ((= typ "LWPOLYLINE")
     (foreach x ed
       (cond ((= (car x) 10) (setq pts (cons (list (gf:2d (cdr x)) 0.0) pts)))
             ((and (= (car x) 42) pts) (setq pts (cons (list (car (car pts)) (cdr x)) (cdr pts))))))
     (setq pts (reverse pts))
     (if (and (= 1 (logand 1 (cond ((cdr (assoc 70 ed))) (0)))) (> (length pts) 2))
       (setq pts (append pts (list (car pts)))))
     (while (cdr pts)
       (if (> (distance (car (car pts)) (car (cadr pts))) 1e-6)
         (setq segs (cons (list (car (car pts)) (car (cadr pts)) (cadr (car pts))) segs)))
       (setq pts (cdr pts)))
     (reverse segs)))
)

;; encombrement (x0 y0 x1 y1) d'une liste de tronçons
(defun iba:cab-boite-segs (segs / x0 y0 x1 y1 p)
  (foreach s segs
    (foreach p (list (car s) (cadr s))
      (if x0
        (setq x0 (min x0 (car p)) x1 (max x1 (car p)) y0 (min y0 (cadr p)) y1 (max y1 (cadr p)))
        (setq x0 (car p) x1 x0 y0 (cadr p) y1 y0))))
  (list x0 y0 x1 y1)
)
(defun iba:cab-dans (p bb tol)
  (and (>= (car p) (- (car bb) tol)) (<= (car p) (+ (caddr bb) tol))
       (>= (cadr p) (- (cadr bb) tol)) (<= (cadr p) (+ (cadddr bb) tol)))
)
(defun iba:cab-recouvre (a b tol)
  (and (<= (car a) (+ (caddr b) tol)) (>= (caddr a) (- (car b) tol))
       (<= (cadr a) (+ (cadddr b) tol)) (>= (cadddr a) (- (cadr b) tol)))
)
;; distance d'un point à un tronçon (la corde, pour un arc)
(defun iba:cab-dist (p a b / dx dy l2 u)
  (setq dx (- (car b) (car a)) dy (- (cadr b) (cadr a)) l2 (+ (* dx dx) (* dy dy)))
  (if (< l2 1e-12)
    (distance p a)
    (progn
      (setq u (/ (+ (* (- (car p) (car a)) dx) (* (- (cadr p) (cadr a)) dy)) l2))
      (setq u (max 0.0 (min 1.0 u)))
      (distance p (list (+ (car a) (* u dx)) (+ (cadr a) (* u dy))))))
)
;; encombrement dans le plan d'un bloc inséré ; nil si le bloc est vide
(defun iba:cab-boite-insert (ed / bb m x0 y0 x1 y1 q)
  (if (setq bb (iba:boite-bloc (cdr (assoc 2 ed))))
    (progn
      (setq m (iba:m-insert ed))
      (foreach p (list (list (car bb) (cadr bb)) (list (caddr bb) (cadr bb))
                       (list (caddr bb) (cadddr bb)) (list (car bb) (cadddr bb)))
        (setq q (iba:app m p))
        (if x0
          (setq x0 (min x0 (car q)) x1 (max x1 (car q)) y0 (min y0 (cadr q)) y1 (max y1 (cadr q)))
          (setq x0 (car q) x1 x0 y0 (cadr q) y1 y0)))
      (list x0 y0 x1 y1)))
)
;; nom réel d'un bloc (blocs dynamiques compris), gardé en mémoire
(defun iba:cab-nom (nom / x r)
  (if (setq x (assoc nom *cab-noms*))
    (cdr x)
    (progn (setq r (strcase (iba:nom-effectif nom)) *cab-noms* (cons (cons nom r) *cab-noms*)) r))
)
;; contenu d'une étiquette : toutes ses valeurs d'attribut, mises bout à bout
(defun iba:cab-contenu (e / ed r n)
  (setq r "" n 0)
  (if (= 1 (cond ((cdr (assoc 66 (entget e)))) (0)))
    (progn
      (setq e (entnext e))
      (while (and e (< n 50) (= "ATTRIB" (cdr (assoc 0 (setq ed (entget e))))))
        (setq r (strcat r (if (= r "") "" " | ") (gf:trim (cdr (assoc 1 ed)))) n (1+ n) e (entnext e)))))
  r
)
(defun gf:trim (s)
  (while (and (> (strlen s) 0) (= " " (substr s 1 1))) (setq s (substr s 2)))
  (while (and (> (strlen s) 0) (= " " (substr s (strlen s) 1))) (setq s (substr s 1 (1- (strlen s)))))
  s
)
(defun iba:cab-milieu (bb) (list (/ (+ (car bb) (caddr bb)) 2.0) (/ (+ (cadr bb) (cadddr bb)) 2.0)))
;; réunit deux circuits (numéros dans *cab-comp*)
(defun iba:cab-unir (i j / a b)
  (setq a (nth i *cab-comp*) b (nth j *cab-comp*))
  (if (/= a b) (setq *cab-comp* (mapcar '(lambda (c) (if (= c b) a c)) *cab-comp*)))
)
(defun iba:cab-erreur (pt cat txt) (setq *cab-err* (cons (list pt cat txt) *cab-err*)))

;; ----- la vérification : renvoie la liste des anomalies (point catégorie texte) -----
(defun iba:cab-verifier (ss tol ignores / i e ed typ lay nom cables reperes connex equip calcab x n k j c d
                            bb segs p q m pts touche memes autres cle vus ok a1 a2 dev ci cj si sj ni nj
                            s1 s2 fin libelle sansrep y rails ponts tolc)
  (setq *cab-err* nil *cab-noms* nil i 0 tolc (min tol 0.05))
  ;; calques de câblage existants (pour reconnaître les calques d'équipements associés)
  (foreach x (gf:calques) (if (iba:cab-calque-p x) (setq calcab (cons (strcase x) calcab))))
  ;; 1. tri des objets
  (while (< i (sslength ss))
    (setq e (ssname ss i) ed (entget e) typ (cdr (assoc 0 ed)) lay (cdr (assoc 8 ed)) i (1+ i))
    (if (iba:cab-calque-p lay)
      (cond
        ((= typ "INSERT")
         (setq nom (iba:cab-nom (cdr (assoc 2 ed))))
         (cond
           ((wcmatch nom *IBA:CAB-REPERES*)
            (if (setq bb (iba:cab-boite-insert ed))
              (setq reperes (cons (list e lay bb (iba:cab-contenu e)) reperes))))
           ((wcmatch nom *IBA:CAB-CONNEX*)
            (setq connex (cons (gf:2d (cdr (assoc 10 ed))) connex)))
           ((or (wcmatch nom "*ALIM*") (and (/= ignores "") (wcmatch nom (strcase ignores)))))   ; pièces de rail : rien à signaler
           (T (iba:cab-erreur (gf:2d (cdr (assoc 10 ed))) "Équipement sur un calque câblage"
                              (strcat nom " (calque " lay ")")))))
        ((member typ '("LWPOLYLINE" "LINE" "ARC"))
         (if (setq segs (iba:cab-segs ed))
           (setq cables (cons (list e lay segs (iba:cab-boite-segs segs)) cables))))
        ((member typ *IBA:CAB-ANNOTATIONS*))
        ((member typ '("ATTRIB" "SEQEND" "VIEWPORT")))
        (T (iba:cab-erreur (gf:2d (cond ((cdr (assoc 10 ed))) ('(0.0 0.0)))) "Objet étranger sur un calque câblage"
                           (strcat typ " (calque " lay ")"))))
      (if (= typ "INSERT")
        (progn
          (setq nom (iba:cab-nom (cdr (assoc 2 ed))))
          (cond
            ((or (wcmatch nom *IBA:CAB-REPERES*) (wcmatch nom *IBA:CAB-CONNEX*))
             (iba:cab-erreur (gf:2d (cdr (assoc 10 ed))) "Repère ou connexion hors calque câblage"
                             (strcat nom " (calque " lay ")")))
            ((and (/= ignores "") (wcmatch nom (strcase ignores)))
             (if (and (wcmatch nom *IBA:CAB-RAILS*) (setq bb (iba:cab-boite-insert ed)))
               (setq rails (cons bb rails))))
            ((/= 0 (logand 4 (cond ((cdr (assoc 70 (tblsearch "BLOCK" (cdr (assoc 2 ed)))))) (0)))))
            (T
             ;; équipement : seulement si son calque a un calque "câblage" associé
             (setq ok nil n (strlen lay))
             (foreach x calcab (if (and (> (strlen x) n) (= (substr x 1 n) (strcase lay))) (setq ok T)))
             (if (setq bb (iba:cab-boite-insert ed))
               (progn
                 ;; tout bloc de taille raisonnable peut relier deux câbles (luminaires en chaîne...)
                 (if (and (< (- (caddr bb) (car bb)) 15.0) (< (- (cadddr bb) (cadr bb)) 15.0))
                   (setq ponts (cons bb ponts)))
                 (if ok (setq equip (cons (list e lay bb nom) equip)))))))))))
  ;; luminaires posés sur un rail : pas de câble attendu. Un modèle de luminaire
  ;; dont au moins la moitié des exemplaires est sur un rail est un luminaire de
  ;; rail : aucun de ses exemplaires n'est contrôlé.
  (if rails
    (progn
      (setq m nil vus nil)
      (foreach x equip
        (setq ok nil)
        (if (not (wcmatch (cadddr x) "*ALIM*"))
          (foreach bb rails (if (and (not ok) (iba:cab-recouvre (caddr x) bb *IBA:CAB-RAIL-MARGE*)) (setq ok T))))
        (setq m (cons ok m))
        (if (setq c (assoc (cadddr x) vus))
          (setq vus (subst (list (cadddr x) (+ (cadr c) (if ok 1 0)) (1+ (caddr c))) c vus))
          (setq vus (cons (list (cadddr x) (if ok 1 0) 1) vus))))
      (setq m (reverse m) y nil)
      (foreach x equip
        (setq c (assoc (cadddr x) vus))
        (if (not (or (car m) (and (> (cadr c) 0) (>= (* 2 (cadr c)) (caddr c)))))
          (setq y (cons x y)))
        (setq m (cdr m)))
      (setq equip (reverse y) vus nil m nil)))
  (setq n (length cables) *cab-comp* nil k 0)
  (repeat n (setq *cab-comp* (cons k *cab-comp*) k (1+ k)))
  (setq *cab-comp* (reverse *cab-comp*))
  (princ (strcat "\nVérification : " (itoa n) " câbles, " (itoa (length reperes)) " repères, "
                 (itoa (length equip)) " équipements..."))
  ;; 3. câbles entre eux (même calque) : liaisons et croisements
  (setq i 0)
  (foreach ci cables
    (setq si (caddr ci) j 0)
    (foreach k '(0 1)
      (setq p (if (= k 0) (car (car si)) (cadr (last si))) j 0)
      (foreach cj cables
        ;; une extrémité posée sur un autre câble est une liaison, même d'un calque à l'autre
        (if (and (/= i j) (iba:cab-dans p (cadddr cj) tol))
          (progn
            (setq ok nil)
            (foreach s (caddr cj) (if (and (not ok) (<= (iba:cab-dist p (car s) (cadr s)) tol)) (setq ok T)))
            (if ok
              (iba:cab-unir i j))))
        ;; câble interrompu pour laisser passer un autre câble : l'extrémité d'en face,
        ;; sur le même calque et dans le prolongement, est la suite du même câble
        (if (and (/= i j) (= (cadr ci) (cadr cj)) (iba:cab-dans p (cadddr cj) *IBA:CAB-COUPURE*))
          (progn
            (setq s1 (if (= k 0) (car si) (last si))
                  a1 (if (= k 0) (angle (cadr s1) (car s1)) (angle (car s1) (cadr s1)))
                  sj (caddr cj))
            (foreach n '(0 1)
              (setq s2 (if (= n 0) (car sj) (last sj))
                    q  (if (= n 0) (car s2) (cadr s2))
                    a2 (if (= n 0) (angle (cadr s2) (car s2)) (angle (car s2) (cadr s2)))
                    d  (distance p q))
              (if (and (> d tol) (<= d *IBA:CAB-COUPURE*)
                       (< (abs (iba:angle-norm (- (angle p q) a1))) 0.2)
                       (> (abs (iba:angle-norm (- a2 a1))) (- pi 0.3)))
                (iba:cab-unir i j)))))
        (setq j (1+ j))))
    ;; croisements droits (sans arc) avec les câbles suivants du même calque, et avec lui-même
    (setq j 0)
    (foreach cj cables
      (if (and (>= j i) (= (cadr ci) (cadr cj)) (iba:cab-recouvre (cadddr ci) (cadddr cj) 0.0))
        (progn
          (setq ni 0)
          (foreach s1 si
            (if (equal (caddr s1) 0.0 1e-9)
              (progn
                (setq nj 0)
                (foreach s2 (caddr cj)
                  (if (and (equal (caddr s2) 0.0 1e-9) (or (/= i j) (> nj (1+ ni)))
                           (setq q (inters (car s1) (cadr s1) (car s2) (cadr s2) T))
                           (> (distance q (car s1)) tolc) (> (distance q (cadr s1)) tolc)
                           (> (distance q (car s2)) tolc) (> (distance q (cadr s2)) tolc))
                    (progn
                      ;; un point de connexion sur le croisement : c'est une jonction, pas un croisement
                      (setq ok nil)
                      (foreach x connex (if (<= (distance q x) (max tol 0.1)) (setq ok T)))
                      (if ok
                        (iba:cab-unir i j)
                        (iba:cab-erreur (gf:2d q) "Croisement sans arc" (strcat "calque " (cadr ci))))))
                  (setq nj (1+ nj)))))
            (setq ni (1+ ni)))))
      (setq j (1+ j)))
    (setq i (1+ i)))
  ;; 4. équipements : chacun doit toucher un câble, ou être collé à un équipement
  ;;    qui en touche un (prises côte à côte, potelet...). Un équipement, ou un
  ;;    groupe d'équipements collés, relie entre eux les câbles qui le touchent.
  (setq *cab-grp* nil k 0)
  (repeat (length equip) (setq *cab-grp* (cons k *cab-grp*) k (1+ k)))
  (setq *cab-grp* (reverse *cab-grp*) i 0)
  (foreach x equip
    (setq bb (caddr x) j 0)
    (foreach y equip
      (if (and (> j i) (= (cadr x) (cadr y)) (iba:cab-recouvre bb (caddr y) tol)
               (/= (setq a1 (nth i *cab-grp*)) (setq a2 (nth j *cab-grp*))))
        (setq *cab-grp* (mapcar '(lambda (c) (if (= c a2) a1 c)) *cab-grp*)))
      (setq j (1+ j)))
    (setq i (1+ i)))
  (setq i 0 m nil)
  (foreach x equip
    (setq bb (caddr x) touche nil j 0)
    (foreach cj cables
      (if (iba:cab-recouvre bb (cadddr cj) tol)
        (progn
          (setq ok nil)
          (foreach s (caddr cj)
            (if (and (not ok) (or (iba:cab-dans (car s) bb tol) (iba:cab-dans (cadr s) bb tol))) (setq ok T)))
          (if ok (setq touche (cons j touche)))))
      (setq j (1+ j)))
    (setq k (nth i *cab-grp*))
    (if touche
      (if (setq c (assoc k m))
        (setq m (subst (cons k (append touche (cdr c))) c m))
        (setq m (cons (cons k touche) m))))
    (setq i (1+ i)))
  (foreach c m (foreach j (cddr c) (iba:cab-unir (cadr c) j)))
  (setq i 0)
  (foreach x equip
    (if (null (assoc (nth i *cab-grp*) m))
      (iba:cab-erreur (iba:cab-milieu (caddr x)) "Équipement sans câble" (strcat (cadddr x) " (calque " (cadr x) ")")))
    (setq i (1+ i)))
  ;; les autres blocs traversés par des câbles les relient aussi entre eux
  (foreach bb ponts
    (setq touche nil j 0)
    (foreach cj cables
      (if (iba:cab-recouvre bb (cadddr cj) tol)
        (progn
          (setq ok nil)
          (foreach s (caddr cj)
            (if (and (not ok) (or (iba:cab-dans (car s) bb tol) (iba:cab-dans (cadr s) bb tol))) (setq ok T)))
          (if ok (setq touche (cons j touche)))))
      (setq j (1+ j)))
    (foreach j (cdr touche) (iba:cab-unir (car touche) j)))
  ;; 5. repères : reliés à un câble de leur calque, tous différents
  (foreach x reperes
    (setq bb (caddr x) memes nil autres nil j 0)
    (foreach cj cables
      (setq sj (caddr cj))
      (if (or (iba:cab-dans (car (car sj)) bb tol) (iba:cab-dans (cadr (last sj)) bb tol))
        (if (= (cadr cj) (cadr x)) (setq memes (cons j memes)) (setq autres (cons j autres))))
      (setq j (1+ j)))
    (cond
      ((and (null memes) (null autres))
       (iba:cab-erreur (iba:cab-milieu bb) "Repère relié à aucun câble" (strcat (cadddr x) " (calque " (cadr x) ")")))
      ((null memes)
       (iba:cab-erreur (iba:cab-milieu bb) "Repère pas sur le calque de son câble"
                       (strcat (cadddr x) " : repère sur " (cadr x) ", câble sur " (cadr (nth (car autres) cables))))))
    (foreach j (append memes autres) (setq vus (cons (nth j *cab-comp*) vus)))
    ;; doublons
    (setq cle (strcase (cadddr x)))
    (if (/= cle "")
      (if (setq c (assoc cle libelle))
        (setq libelle (subst (cons cle (cons x (cdr c))) c libelle))
        (setq libelle (cons (list cle x) libelle)))))
  (foreach c libelle
    (if (> (length (cdr c)) 1)
      (foreach x (cdr c)
        (iba:cab-erreur (iba:cab-milieu (caddr x)) "Repère en double"
                        (strcat (cadddr x) " (" (itoa (length (cdr c))) " fois)")))))
  ;; 6. circuits (câbles reliés entre eux ou par un équipement) sans aucun repère
  (setq j 0)
  (foreach cj cables
    (setq k (nth j *cab-comp*))
    (if (not (member k vus))
      (if (setq c (assoc k sansrep))
        (setq sansrep (subst (list k (cadr c) (1+ (caddr c))) c sansrep))
        (setq sansrep (cons (list k cj 1) sansrep))))
    (setq j (1+ j)))
  (foreach c sansrep
    (setq s1 (car (caddr (cadr c))))
    (iba:cab-erreur (list (/ (+ (car (car s1)) (car (cadr s1))) 2.0) (/ (+ (cadr (car s1)) (cadr (cadr s1))) 2.0))
                    "Câble sans repère"
                    (strcat (itoa (caddr c)) " tronçon(s), calque " (cadr (cadr c)))))
  (reverse *cab-err*)
)

;; ----- points rouges -----
(defun iba:cab-calque-erreur ()
  (if (not (tblsearch "LAYER" *IBA:CAB-ERREUR*))
    (entmake (list '(0 . "LAYER") '(100 . "AcDbSymbolTableRecord") '(100 . "AcDbLayerTableRecord")
                   (cons 2 *IBA:CAB-ERREUR*) '(70 . 0) '(62 . 1) '(6 . "Continuous") '(290 . 0))))
)
(defun iba:cab-effacer (/ ss i)
  (if (setq ss (ssget "_X" (list (cons 8 *IBA:CAB-ERREUR*))))
    (progn (setq i 0) (repeat (sslength ss) (entdel (ssname ss i)) (setq i (1+ i)))))
)
(defun iba:cab-marquer (errs / r w p)
  (iba:cab-calque-erreur)
  (setq w (if *IBA:CAB-PLEIN* (/ *IBA:CAB-DIAMETRE* 2.0) (/ *IBA:CAB-DIAMETRE* 5.0))
        r (- (/ *IBA:CAB-DIAMETRE* 2.0) (/ w 2.0)))
  (foreach x errs
    (setq p (car x))
    (entmake (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 *IBA:CAB-ERREUR*) '(62 . 256)
                   '(100 . "AcDbPolyline") '(90 . 2) '(70 . 1) (cons 43 w)
                   (list 10 (- (car p) r) (cadr p)) '(42 . 1.0)
                   (list 10 (+ (car p) r) (cadr p)) '(42 . 1.0)))
    (entmake (list '(0 . "TEXT") (cons 8 *IBA:CAB-ERREUR*) '(62 . 256)
                   (list 10 (+ (car p) (* 0.6 *IBA:CAB-DIAMETRE*)) (- (cadr p) 0.08) 0.0)
                   '(40 . 0.16) (cons 1 (cadr x)))))
)
;; bilan : une ligne par type d'anomalie
(defun iba:cab-bilan (errs / l c)
  (foreach x errs
    (if (setq c (assoc (cadr x) l))
      (setq l (subst (cons (cadr x) (1+ (cdr c))) c l))
      (setq l (append l (list (cons (cadr x) 1))))))
  (if l
    (cons (strcat (itoa (length errs)) " anomalie(s) : un point rouge sur chacune, calque \"" *IBA:CAB-ERREUR* "\" (non imprimé).")
          (mapcar '(lambda (c) (strcat "   " (itoa (cdr c)) "  x  " (car c))) l))
    (list "Aucune anomalie trouvée."))
)
(defun iba:cab-lancer (ss / tol)
  (setq tol (atof *IBA:CAB-TOL*))
  (if (<= tol 0.0) (setq tol 0.1))
  (command "_.UNDO" "_BEGIN")
  (iba:cab-effacer)
  (setq *cab-liste* (if ss (iba:cab-verifier ss tol *IBA:CAB-IGNORES*)))
  (iba:cab-marquer *cab-liste*)
  (command "_.UNDO" "_END")
  (iba:cab-bilan *cab-liste*)
)
;; zoom sur une anomalie, fenêtre masquée
(defun iba:cab-aller (k / x p)
  (if (setq x (nth k *cab-liste*))
    (progn
      (setq p (trans (list (car (car x)) (cadr (car x)) 0.0) 0 1))
      (command "_.ZOOM" "_C" p 12.0)
      (princ (strcat "\n" (cadr x) " : " (caddr x)))
      (iba:voir-plan)))
)

;; ----- page -----
(defun iba:page-cablage (/ res fin info ss k)
  (while (not fin)
    (new_dialog "iba_cablage" *gf-dcl*)
    (set_tile "tol" *IBA:CAB-TOL*)
    (set_tile "ignores" *IBA:CAB-IGNORES*)
    (if info (gf:remplir "bilan" info))
    (if *cab-liste*
      (progn (gf:remplir "erreurs" (mapcar '(lambda (x) (strcat (cadr x) "  -  " (caddr x))) *cab-liste*))
             (set_tile "erreurs" (itoa (cond (*cab-choix*) (0))))))
    (action_tile "accept"  "(iba:cab-lire) (done_dialog 1)")
    (action_tile "zone"    "(iba:cab-lire) (done_dialog 2)")
    (action_tile "aller"   "(iba:cab-lire) (if *cab-liste* (done_dialog 3) (set_tile \"err\" \"Lancez d'abord une vérification.\"))")
    (action_tile "effacer" "(iba:cab-lire) (done_dialog 4)")
    (action_tile "retour"  "(iba:cab-lire) (done_dialog 5)")
    (action_tile "voir"    "(iba:cab-lire) (done_dialog 9)")
    (action_tile "cancel"  "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 1) (setq info (iba:cab-lancer (ssget "_X" '((410 . "Model")))) *cab-choix* 0))
      ((= res 2)
       (princ "\nSélectionnez la zone à vérifier (équipements, câbles et repères), puis Entrée :")
       (if (setq ss (ssget)) (setq info (iba:cab-lancer ss) *cab-choix* 0)))
      ((= res 3) (iba:cab-aller (cond (*cab-choix*) (0))))
      ((= res 4) (iba:cab-effacer) (setq *cab-liste* nil info (list "Points rouges effacés.")))
      ((= res 5) (setq fin "lisp"))
      (T (setq fin "fin"))))
  fin
)
(defun iba:cab-lire ()
  (setq *IBA:CAB-TOL* (get_tile "tol") *IBA:CAB-IGNORES* (get_tile "ignores")
        *cab-choix* (atoi (get_tile "erreurs")))
)
(defun iba:ligne-cablage ()
  (foreach x (iba:cab-lancer (ssget "_X" '((410 . "Model")))) (princ (strcat "\n" x)))
  (foreach x *cab-liste* (princ (strcat "\n   " (cadr x) " - " (caddr x))))
)

;;; ---------------------------------------------------------------------------
;;; Tracer un câble
;;;   On sélectionne l'étiquette (repère) de départ : le câble prend son calque
;;;   et part du milieu d'un de ses côtés. On clique ensuite les équipements
;;;   dans l'ordre. Le trajet est choisi pour ne pas longer les autres câbles ;
;;;   raccords, croisements et points de connexion reprennent le style du plan.
;;; ---------------------------------------------------------------------------
(setq *IBA:TRACE-RAYON*  "0.2")              ; rayon des raccords (m)
(setq *IBA:TRACE-SAUT*   "0.08")             ; rayon de l'arc de croisement, ou demi-coupure (m)
(setq *IBA:TRACE-ESPACE* "0.25")             ; espace mini entre deux câbles qui se longent (m)
(setq *IBA:TRACE-CONNEX* '("connex" 0.5))    ; bloc point de connexion et son échelle
(setq *IBA:TRACE-TOL*    0.10)               ; distance à laquelle un clic "accroche" un câble existant (m)
(setq *IBA:TRACE-POINTILLE* "CACHE2")        ; type de ligne des câbles tracés « en pointillé »
(setq *IBA:TRACE-VIOLET* 6)                  ; couleur des câbles tracés « en violet » (6 = magenta)

(defun iba:echapper (s / r i c)
  (setq r "" i 1)
  (while (<= i (strlen s))
    (setq c (substr s i 1)
          r (strcat r (if (member c '("#" "@" "." "*" "?" "~" "[" "]" "-" "," "`")) (strcat "`" c) c))
          i (1+ i)))
  r
)
(defun iba:tan (x) (/ (sin x) (cos x)))
(defun iba:ecran (p) (gf:2d (trans (list (car p) (cadr p) 0.0) 0 2)))   ; plan -> écran
(defun iba:plan  (p) (gf:2d (trans (list (car p) (cadr p) 0.0) 2 0)))   ; écran -> plan
(defun iba:trier (l / r m)
  (while l (setq m (apply 'min l) r (cons m r) l (iba:retirer m l)))
  (reverse r)
)
(defun iba:retirer (x l / r fait)
  (foreach y l (if (and (not fait) (= y x)) (setq fait T) (setq r (cons y r))))
  (reverse r)
)
;; valeur la plus fréquente d'une liste de nombres (arrondis au centimètre)
(defun iba:frequent (l / c r x best)
  (foreach v l
    (setq x (/ (fix (+ 0.5 (* 100.0 v))) 100.0))
    (if (setq c (assoc x r)) (setq r (subst (cons x (1+ (cdr c))) c r)) (setq r (cons (cons x 1) r))))
  (foreach c r (if (or (null best) (> (cdr c) (cdr best))) (setq best c)))
  (if best (car best))
)

;; ----- style du plan : rayon des raccords, arcs ou coupures aux croisements -----
(defun iba:trace-style (/ ss i ed pts ray arcs x a b bu ch th r)
  (if (setq ss (ssget "_X" '((0 . "LWPOLYLINE,ARC"))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq ed (entget (ssname ss i)) i (1+ i))
        (if (iba:cab-calque-p (cdr (assoc 8 ed)))
          (if (= (cdr (assoc 0 ed)) "ARC")
            (if (< (cdr (assoc 40 ed)) 0.3) (setq arcs (cons (cdr (assoc 40 ed)) arcs)))
            (foreach s (iba:cab-segs ed)
              (setq bu (abs (caddr s)))
              (if (and (> bu 0.2) (< bu 0.6))
                (progn
                  (setq ch (distance (car s) (cadr s)) th (* 4.0 (atan bu)) r (/ ch (* 2.0 (sin (/ th 2.0)))))
                  (if (and (> r 0.03) (< r 1.5)) (setq ray (cons r ray)))))))))))
  (if (setq x (iba:frequent ray)) (setq *IBA:TRACE-RAYON* (rtos x 2 2)))
  (if (setq x (iba:frequent arcs)) (setq *IBA:TRACE-SAUT* (rtos x 2 2) *trace-crois* "arc"))
  (strcat "Style repris du plan : raccords de " *IBA:TRACE-RAYON* " m"
          (if arcs (strcat ", arcs de croisement de " *IBA:TRACE-SAUT* " m.") "."))
)

;; ----- câbles déjà dessinés : tronçons droits (a b calque), dans le plan -----
(defun iba:trace-existants (/ ss i ed lay r)
  (if (setq ss (ssget "_X" '((0 . "LWPOLYLINE,LINE"))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq ed (entget (ssname ss i)) lay (cdr (assoc 8 ed)) i (1+ i))
        (if (iba:cab-calque-p lay)
          (foreach s (iba:cab-segs ed)
            (if (equal (caddr s) 0.0 1e-9) (setq r (cons (list (car s) (cadr s) lay) r))))))))
  r
)
;; un point posé sur un câble du calque : (point dérivation? angle-du-câble)
(defun iba:trace-accrocher (p exist lay / best d dx dy l2 u q s)
  (foreach s exist
    (if (= (strcase (caddr s)) (strcase lay))
      (progn
        (setq d (iba:cab-dist p (car s) (cadr s)))
        (if (and (<= d *IBA:TRACE-TOL*) (or (null best) (< d (car best)))) (setq best (list d s))))))
  (if best
    (progn
      (setq s (cadr best) dx (- (car (cadr s)) (car (car s))) dy (- (cadr (cadr s)) (cadr (car s)))
            l2 (+ (* dx dx) (* dy dy))
            u (if (< l2 1e-12) 0.0 (max 0.0 (min 1.0 (/ (+ (* (- (car p) (car (car s))) dx) (* (- (cadr p) (cadr (car s))) dy)) l2))))
            q (list (+ (car (car s)) (* u dx)) (+ (cadr (car s)) (* u dy))))
      (list q (and (> (distance q (car s)) *IBA:TRACE-TOL*) (> (distance q (cadr s)) *IBA:TRACE-TOL*))
            (angle (car s) (cadr s)) T))
    (list p nil nil nil))
)
;; axe à l'écran d'une direction du plan : "H" ou "V"
(defun iba:trace-axe (ang) (if (> (abs (cos (- ang (gf:lecture)))) 0.7) "H" "V"))

;; ----- départ : l'étiquette (ou un câble pour une dérivation) -----
;; renvoie (calque boîte) pour une étiquette, (calque nil point) pour un câble
;; couleur (et type de ligne, pour une étiquette) propres à l'objet de départ : le câble les reprend
;; D'un câble on ne reprend que la couleur : sur les plans IBA le pointillé est réservé au câble
;; principal, ses dérivations sont en trait continu.
(defun iba:trace-aspect (ed / r)
  (foreach c (if (= (cdr (assoc 0 ed)) "INSERT") '(420 62 6) '(420 62))
    (if (assoc c ed) (setq r (cons (assoc c ed) r))))
  r
)
;; aspect du câble à tracer : celui du départ, ou le choix fait dans la fenêtre (pointillé / violet)
(defun iba:trace-aspect-voulu (asp / r)
  (cond
    ((= *trace-aspect* "1")
     (if (iba:trace-charger-pointille)
       (progn
         (foreach x asp (if (/= (car x) 6) (setq r (cons x r))))
         (append (reverse r) (list (cons 6 *IBA:TRACE-POINTILLE*))))
       (progn (princ (strcat "\nType de ligne " *IBA:TRACE-POINTILLE* " introuvable : câble tracé en trait continu.")) asp)))
    ((= *trace-aspect* "2")
     (foreach x asp (if (= (car x) 6) (setq r (cons x r))))
     (cons (cons 62 *IBA:TRACE-VIOLET*) (reverse r)))
    (T asp))
)
(defun iba:trace-depart (/ e ed typ lay r fin)
  (while (not fin)
    (setq e (entsel "\nSélectionnez l'étiquette de départ (ou un câble pour une dérivation) <revenir à la fenêtre> : "))
    (cond
      ((null e) (setq fin T))
      (T
       (setq ed (entget (car e)) typ (cdr (assoc 0 ed)) lay (cdr (assoc 8 ed)))
       (cond
         ((and (= typ "INSERT") (wcmatch (iba:cab-nom (cdr (assoc 2 ed))) *IBA:CAB-REPERES*))
          (setq r (list lay (iba:cab-boite-insert ed) nil (iba:trace-aspect ed)) fin T))
         ((and (member typ '("LWPOLYLINE" "LINE")) (iba:cab-calque-p lay))
          (setq r (list lay nil (gf:2d (trans (cadr e) 1 0)) (iba:trace-aspect ed)) fin T))
         (T (princ "\nCe n'est ni une étiquette ni un câble d'un calque câblage."))))))
  r
)
;; point de départ sur l'étiquette : milieu du côté tourné vers la cible ; (point angle-de-sortie)
;; comme sur les plans IBA : le câble sort toujours d'équerre ; si la cible est en face de
;; l'étiquette, il part tout droit vers elle (le départ glisse le long du côté), sinon du milieu du côté
(defun iba:trace-cote (bb cible / cx cy hx hy dx dy x y)
  (setq cx (/ (+ (car bb) (caddr bb)) 2.0) cy (/ (+ (cadr bb) (cadddr bb)) 2.0)
        hx (/ (- (caddr bb) (car bb)) 2.0) hy (/ (- (cadddr bb) (cadr bb)) 2.0)
        x (car cible) y (cadr cible) dx (- x cx) dy (- y cy))
  (cond
    ((and (<= (abs dx) hx) (> (abs dy) hy))
     (if (> dy 0.0) (list (list x (+ cy hy)) (/ pi 2.0)) (list (list x (- cy hy)) (* 1.5 pi))))
    ((and (<= (abs dy) hy) (> (abs dx) hx))
     (if (> dx 0.0) (list (list (+ cx hx) y) 0.0) (list (list (- cx hx) y) pi)))
    ((> (* (abs dx) hy) (* (abs dy) hx))
     (if (> dx 0.0) (list (list (+ cx hx) cy) 0.0) (list (list (- cx hx) cy) pi)))
    (T (if (> dy 0.0) (list (list cx (+ cy hy)) (/ pi 2.0)) (list (list cx (- cy hy)) (* 1.5 pi)))))
)

;; ----- choix du trajet (coordonnées écran) -----
;; trajets possibles entre a et b ; a1 / a2 : axe imposé au départ / à l'arrivée ("H" "V" nil)
(defun iba:trace-candidats (a b a1 a2 / dx dy l r f xm ym ok)
  (setq dx (- (car b) (car a)) dy (- (cadr b) (cadr a)))
  (if (or (< (abs dx) 1e-4) (< (abs dy) 1e-4) (= *trace-mode* "0"))
    (list (list a b))
    (progn
      (setq l (list (list "H" "V" (list a (list (car b) (cadr a)) b))
                    (list "V" "H" (list a (list (car a) (cadr b)) b))))
      (foreach f '(0.5 0.3 0.7 0.15 0.85)
        (setq xm (+ (car a) (* f dx)) ym (+ (cadr a) (* f dy))
              l (cons (list "H" "H" (list a (list xm (cadr a)) (list xm (cadr b)) b)) l)
              l (cons (list "V" "V" (list a (list (car a) ym) (list (car b) ym) b)) l)))
      (foreach c (reverse l)
        (if (and (or (null a1) (= a1 (car c))) (or (null a2) (= a2 (cadr c)))) (setq r (cons (caddr c) r))))
      (if (null r) (foreach c (reverse l) (if (or (null a1) (= a1 (car c))) (setq r (cons (caddr c) r)))))
      (if (null r) (setq r (mapcar 'caddr l)))
      (reverse r)))
)
;; note d'un trajet : plus elle est basse, plus il est propre.
;; Longer un autre câble de trop près coûte très cher, croiser coûte un peu, chaque angle aussi.
(defun iba:trace-note (ch exist lay esp / n a b ang e d1 d2 t1 t2 lg rec q)
  (setq n (* 1.0 (- (length ch) 2)))
  (while (cdr ch)
    (setq a (car ch) b (cadr ch) lg (distance a b) n (+ n (* 0.02 lg)))
    (if (> lg 1e-6)
      (progn
        (setq ang (angle a b))
        (foreach e exist
          (if (and (<= (min (car (car e)) (car (cadr e))) (+ (max (car a) (car b)) esp))
                   (>= (max (car (car e)) (car (cadr e))) (- (min (car a) (car b)) esp))
                   (<= (min (cadr (car e)) (cadr (cadr e))) (+ (max (cadr a) (cadr b)) esp))
                   (>= (max (cadr (car e)) (cadr (cadr e))) (- (min (cadr a) (cadr b)) esp)))
            (if (< (abs (sin (- (angle (car e) (cadr e)) ang))) 0.05)
              ;; parallèles : écart et longueur côte à côte
              (progn
                (setq d1 (abs (- (* (- (car (car e)) (car a)) (sin ang)) (* (- (cadr (car e)) (cadr a)) (cos ang))))
                      t1 (+ (* (- (car (car e)) (car a)) (cos ang)) (* (- (cadr (car e)) (cadr a)) (sin ang)))
                      t2 (+ (* (- (car (cadr e)) (car a)) (cos ang)) (* (- (cadr (cadr e)) (cadr a)) (sin ang)))
                      rec (- (min lg (max t1 t2)) (max 0.0 (min t1 t2))))
                (if (and (< d1 esp) (> rec 0.05)) (setq n (+ n 30.0 (* 40.0 rec)))))
              ;; croisement
              (if (and (setq q (inters a b (car e) (cadr e) T))
                       (> (distance q a) 0.02) (> (distance q b) 0.02))
                (setq n (+ n 1.5))))))))
    (setq ch (cdr ch)))
  n
)
;; trajet complet (écran) passant par les points, en gardant ses distances
(defun iba:trace-router (pts exist lay a1 a2 / esp r i n best nb c note ex pa pb pres)
  (setq esp (atof *IBA:TRACE-ESPACE*) i 0 n (- (length pts) 2) r (list (car pts)))
  (setq ex (mapcar '(lambda (e) (list (iba:ecran (car e)) (iba:ecran (cadr e)) (caddr e))) exist))
  (while (cdr pts)
    ;; seuls les câbles proches de ce tronçon comptent
    (setq best nil pa (car pts) pb (cadr pts) pres nil)
    (foreach e ex
      (if (and (<= (min (car (car e)) (car (cadr e))) (+ (max (car pa) (car pb)) esp))
               (>= (max (car (car e)) (car (cadr e))) (- (min (car pa) (car pb)) esp))
               (<= (min (cadr (car e)) (cadr (cadr e))) (+ (max (cadr pa) (cadr pb)) esp))
               (>= (max (cadr (car e)) (cadr (cadr e))) (- (min (cadr pa) (cadr pb)) esp)))
        (setq pres (cons e pres))))
    (foreach c (iba:trace-candidats pa pb (if (= i 0) a1) (if (= i n) a2))
      (setq note (iba:trace-note c pres lay esp))
      (if (or (null best) (< note (- nb 1e-6))) (setq best c nb note)))
    (setq r (append r (cdr best)) pts (cdr pts) i (1+ i)))
  r
)

;; ----- mise en forme -----
(defun iba:trace-nettoyer (pts / r)
  (foreach p pts
    (cond ((null r) (setq r (list p)))
          ((< (distance p (car r)) 1e-4))
          ((and (cdr r) (< (abs (iba:angle-norm (- (angle (cadr r) (car r)) (angle (car r) p)))) 1e-4))
           (setq r (cons p (cdr r))))
          (T (setq r (cons p r)))))
  (reverse r)
)
(defun iba:trace-raccords (pts rayon / v n i a b c a1 a2 dev d d1 d2 ajouter)
  (defun ajouter (p bu)
    (if (and v (< (distance p (car (car v))) 1e-6))
      (setq v (cons (list p bu) (cdr v)))
      (setq v (cons (list p bu) v))))
  (setq n (length pts) i 1)
  (ajouter (car pts) 0.0)
  (while (< i (1- n))
    (setq a (nth (1- i) pts) b (nth i pts) c (nth (1+ i) pts)
          a1 (angle a b) a2 (angle b c) dev (iba:angle-norm (- a2 a1)))
    (if (or (<= rayon 0.0) (< (abs dev) 1e-3) (> (abs dev) (- pi 0.02)))
      (ajouter b 0.0)
      (progn
        (setq d1 (if (= i 1) (* 0.95 (distance a b)) (/ (distance a b) 2.0))
              d2 (if (= i (- n 2)) (* 0.95 (distance b c)) (/ (distance b c) 2.0))
              d  (min (* rayon (iba:tan (/ (abs dev) 2.0))) d1 d2))
        (ajouter (polar b (+ a1 pi) d) (iba:tan (/ dev 4.0)))
        (ajouter (polar b a2 d) 0.0)))
    (setq i (1+ i)))
  (ajouter (last pts) 0.0)
  (reverse v)
)
;; croisements avec tous les autres câbles, quel que soit leur calque : un arc (pont), ou une coupure (bombement = COUPE)
(defun iba:trace-croisements (v exist lay rs / r a b q l d ang sens x ok)
  (while v
    (setq a (car (car v)) r (cons (car v) r))
    (if (and (cdr v) (equal (cadr (car v)) 0.0 1e-9))
      (progn
        (setq b (car (cadr v)) l nil)
        (foreach s exist
          (if (and (setq q (inters a b (car s) (cadr s) T))
                   (> (distance q a) (+ rs 0.02)) (> (distance q b) (+ rs 0.02))
                   (> (distance q (car s)) 0.02) (> (distance q (cadr s)) 0.02))
            (progn
              (setq d (distance a q) ok T)
              (foreach x l (if (< (abs (- x d)) (* 2.2 rs)) (setq ok nil)))
              (if ok (setq l (cons d l))))))
        (if l
          (progn
            ;; la bosse de l'arc vers le haut de l'écran (vers la gauche pour un câble vertical)
            (setq ang (angle a b) x (- ang (gf:lecture))
                  sens (cond ((= *trace-crois* "coupe") 'COUPE)
                             ((>= (abs (cos x)) (abs (sin x))) (if (> (cos x) 0.0) -1.0 1.0))
                             ((> (sin x) 0.0) -1.0) (T 1.0)))
            (foreach d (iba:trier l)
              (setq r (cons (list (polar a ang (- d rs)) sens) r)
                    r (cons (list (polar a ang (+ d rs)) 0.0) r)))))))
    (setq v (cdr v)))
  (reverse r)
)
(defun iba:trace-polyligne (v lay asp)
  (if (cdr v)
    (entmake (append (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 lay)) asp
                     (list '(100 . "AcDbPolyline") (cons 90 (length v)) '(70 . 0))
                     (apply 'append (mapcar '(lambda (x) (list (list 10 (car (car x)) (cadr (car x))) (cons 42 (cadr x)))) v)))))
)
(defun iba:trace-connex (p lay asp / nom ech ss i deja)
  (setq nom (car *IBA:TRACE-CONNEX*) ech (cadr *IBA:TRACE-CONNEX*))
  (if (not (tblsearch "BLOCK" nom))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 nom) '(70 . 0) '(10 0.0 0.0 0.0)))
      (entmake '((0 . "LWPOLYLINE") (100 . "AcDbEntity") (8 . "0") (62 . 0) (100 . "AcDbPolyline") (90 . 2) (70 . 1) (43 . 0.06)
                 (10 -0.03 0.0) (42 . 1.0) (10 0.03 0.0) (42 . 1.0)))
      (entmake '((0 . "ENDBLK"))))
    (if (setq ss (ssget "_X" (list '(0 . "INSERT") (cons 2 nom))))
      (progn
        (setq ech (abs (cdr (assoc 41 (entget (ssname ss 0))))) i 0)
        ;; pas deux points au même endroit
        (while (< i (sslength ss))
          (if (< (distance (list (car p) (cadr p))
                           (list (cadr (assoc 10 (entget (ssname ss i)))) (caddr (assoc 10 (entget (ssname ss i))))))
                 0.02)
            (setq deja T))
          (setq i (1+ i))))))
  (if (not deja)
    (entmake (append (list '(0 . "INSERT") (cons 8 lay)) asp
                     (list (cons 2 nom) (list 10 (car p) (cadr p) 0.0)
                           (cons 41 ech) (cons 42 ech) (cons 43 ech) '(50 . 0.0)))))
)

;; ----- dessin d'un câble -----
;; dep = (calque boîte nil aspect) ou (calque nil point aspect) ; clics = points suivants, dans le plan
;; aspect = couleur / type de ligne de l'étiquette ou du câble de départ, repris par le nouveau câble
;; Un câble de commande (violet) part de l'alimentation principale : celle-ci (le câble qui va de
;; l'étiquette à la première jonction) passe en pointillé, comme sur les plans IBA.
(defun iba:trace-charger-pointille ()
  (if (not (tblsearch "LTYPE" *IBA:TRACE-POINTILLE*))
    (command "_.-LINETYPE" "_L" *IBA:TRACE-POINTILLE* "acadiso.lin" ""))
  (tblsearch "LTYPE" *IBA:TRACE-POINTILLE*)
)
(defun iba:trace-principal (p lay / ss i ed boites pts sur fin r)
  (if (setq ss (ssget "_X" (list '(0 . "INSERT") (cons 8 lay))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq ed (entget (ssname ss i)) i (1+ i))
        (if (and (wcmatch (iba:cab-nom (cdr (assoc 2 ed))) *IBA:CAB-REPERES*) (setq r (iba:cab-boite-insert ed)))
          (setq boites (cons r boites))))))
  (if (and boites (setq ss (ssget "_X" (list '(0 . "LWPOLYLINE") (cons 8 lay)))))
    (progn
      (setq i 0)
      (while (and (< i (sslength ss)) (null fin))
        (setq ed (entget (ssname ss i)) i (1+ i) pts nil sur nil)
        (foreach s (iba:cab-segs ed)
          (if (<= (iba:cab-dist p (car s) (cadr s)) *IBA:TRACE-TOL*) (setq sur T)))
        (if sur
          (progn
            (foreach x ed (if (= (car x) 10) (setq pts (cons (gf:2d (cdr x)) pts))))
            (setq sur nil)
            (foreach b boites
              (if (or (iba:cab-dans (car pts) b *IBA:TRACE-TOL*) (iba:cab-dans (last pts) b *IBA:TRACE-TOL*)) (setq sur T)))
            (if (and sur (null (assoc 6 ed)) (iba:trace-charger-pointille))
              (progn
                (setq r nil)
                (foreach x ed
                  (setq r (cons x r))
                  (if (= (car x) 8) (setq r (cons (cons 6 *IBA:TRACE-POINTILLE*) r))))
                (entmod (reverse r))))
            (if sur (setq fin T)))))))
  fin
)
;; départ ou arrivée sur l'angle arrondi d'un câble du même calque : comme sur les plans IBA,
;; l'angle redevient droit et reçoit le point de connexion. Renvoie le sommet de l'angle, ou nil.
;; lim : distance maximale entre le clic et le sommet de l'angle
(defun iba:trace-coin (p lay lim / ss i ed v n k a b c d q trouve tete fini)
  (if (setq ss (ssget "_X" (list '(0 . "LWPOLYLINE") (cons 8 lay))))
    (progn
      (setq i 0)
      (while (and (< i (sslength ss)) (null trouve))
        (setq ed (entget (ssname ss i)) v nil i (1+ i))
        (foreach x ed
          (cond ((= (car x) 10) (setq v (cons (list (gf:2d (cdr x)) 0.0) v)))
                ((and (= (car x) 42) v) (setq v (cons (list (car (car v)) (cdr x)) (cdr v))))))
        (setq v (reverse v) n (length v) k 1)
        (while (and (< k (- n 2)) (null trouve))
          (setq a (nth (1- k) v) b (nth k v) c (nth (1+ k) v) d (nth (+ k 2) v))
          (if (and (equal (cadr a) 0.0 1e-9) (equal (cadr c) 0.0 1e-9)
                   (> (abs (cadr b)) 1e-6) (< (abs (cadr b)) 0.9)
                   (setq q (inters (car a) (car b) (car c) (car d) nil))
                   (<= (distance (gf:2d p) q) lim))
            (setq trouve (list ed k q)))
          (setq k (1+ k))))))
  (if trouve
    (progn
      (setq ed (car trouve) k (cadr trouve) q (caddr trouve) i 0 a nil)
      (foreach x ed (if (= (car x) 10) (setq fini T)) (if (not fini) (setq tete (cons x tete))))
      (foreach x v
        (cond ((= i k) (setq a (cons (list q 0.0) a)))
              ((/= i (1+ k)) (setq a (cons x a))))
        (setq i (1+ i)))
      (setq a (reverse a))
      (entmod (append (subst (cons 90 (length a)) (assoc 90 ed) (reverse tete))
                      (apply 'append (mapcar '(lambda (x) (list (list 10 (car (car x)) (cadr (car x))) (cons 42 (cadr x)))) a))))
      q))
)
(defun iba:trace-dessiner (dep clics / lay asp exist deb fin a1 a2 pts v cur rayon rs x cd cf ok)
  (setq lay (car dep) asp (iba:trace-aspect-voulu (cadddr dep)) rayon (atof *IBA:TRACE-RAYON*) rs (atof *IBA:TRACE-SAUT*))
  (command "_.UNDO" "_BEGIN")
  ;; un clic sur l'angle arrondi d'un câble (plus près de l'angle que de tout tronçon droit) : l'angle redevient droit
  (setq exist (iba:trace-existants))
  (if (null (cadr dep))
    (setq x (iba:trace-accrocher (caddr dep) exist lay)
          cd (iba:trace-coin (caddr dep) lay (if (cadddr x) (distance (gf:2d (caddr dep)) (car x)) *IBA:TRACE-TOL*))))
  (setq x (iba:trace-accrocher (last clics) exist lay)
        cf (iba:trace-coin (last clics) lay (if (cadddr x) (distance (gf:2d (last clics)) (car x)) *IBA:TRACE-TOL*)))
  (if (or cd cf) (setq exist (iba:trace-existants)))
  ;; départ : côté de l'étiquette tourné vers le premier clic, ou dérivation d'un câble
  (cond
    ((cadr dep) (setq x (iba:trace-cote (cadr dep) (car clics)) deb (list (car x) nil) a1 (iba:trace-axe (cadr x))))
    (cd (setq deb (list cd nil nil T)))
    (T (setq deb (iba:trace-accrocher (caddr dep) exist lay))
       (if (cadr deb) (setq a1 (if (= (iba:trace-axe (caddr deb)) "H") "V" "H")))))
  ;; arrivée sur un câble du calque : on le rejoint d'équerre
  (if cf
    (setq fin (list cf nil nil T))
    (progn
      (setq fin (iba:trace-accrocher (last clics) exist lay))
      (if (cadr fin) (setq a2 (if (= (iba:trace-axe (caddr fin)) "H") "V" "H")))))
  ;; un petit trait posé à cheval sur un câble : on le laisse tel quel
  (if (and (null (cdr clics)) (< (distance (car deb) (car fin)) 1e-3) (null (cadr dep)))
    (setq deb (list (caddr dep) nil nil nil) fin (list (car clics) nil nil nil) a1 nil a2 nil))
  (setq pts (append (list (car deb)) (reverse (cdr (reverse clics))) (list (car fin))))
  (setq pts (mapcar 'iba:plan (iba:trace-router (mapcar 'iba:ecran pts) exist lay a1 a2)))
  (setq pts (iba:trace-nettoyer pts))
  (if (cdr pts)
    (progn
      (setq v (iba:trace-raccords pts rayon))
      (if (> rs 0.0) (setq v (iba:trace-croisements v exist lay rs)))
      ;; une coupure sépare le câble en plusieurs polylignes
      (foreach x v
        (if (= (cadr x) 'COUPE)
          (progn (iba:trace-polyligne (reverse (cons (list (car x) 0.0) cur)) lay asp) (setq cur nil))
          (setq cur (cons x cur))))
      (iba:trace-polyligne (reverse cur) lay asp)
      ;; un point de connexion partout où le câble part d'un autre ou le rejoint (même par son bout)
      (if (cadddr deb) (iba:trace-connex (car deb) lay asp))
      (if (cadddr fin) (iba:trace-connex (car fin) lay asp))
      ;; une commande (violet) qui part d'un câble : son alimentation principale passe en pointillé
      (if (and (= *trace-aspect* "2") (null (cadr dep)) (cadddr deb)) (iba:trace-principal (car deb) lay))
      (setq ok T)))
  (command "_.UNDO" "_END")
  ok
)
;; saisie des points après le départ ; renvoie les points (plan), dans l'ordre
(defun iba:trace-saisir (base / pts p fin der)
  (setq der (trans (list (car base) (cadr base) 0.0) 0 1))
  (while (not fin)
    (initget "Annuler")
    (setq p (getpoint der (if pts "\nÉquipement ou point suivant [Annuler le dernier point] <terminer le câble> : "
                                  "\nPremier équipement (ou point de passage) : ")))
    (cond ((null p) (setq fin T))
          ((= p "Annuler")
           (if pts (setq pts (cdr pts)))
           (setq der (if pts (trans (list (car (car pts)) (cadr (car pts)) 0.0) 0 1)
                             (trans (list (car base) (cadr base) 0.0) 0 1))))
          (T (setq pts (cons (gf:2d (trans p 1 0)) pts) der p))))
  (reverse pts)
)
;; trace des câbles à la suite ; renvoie le nombre de câbles
(defun iba:trace-boucle (/ n dep clics base)
  (setq n 0 *cab-noms* nil)
  (while (setq dep (iba:trace-depart))
    (setq base (if (cadr dep) (iba:cab-milieu (cadr dep)) (caddr dep)))
    (princ (strcat "\nCalque du câble : " (car dep)))
    (if (setq clics (iba:trace-saisir base))
      (if (iba:trace-dessiner dep clics) (setq n (1+ n)))))
  n
)
(defun iba:trace-lire ()
  (setq *trace-mode* (if (= (get_tile "m0") "1") "0" "1")
        *trace-aspect* (cond ((= (get_tile "a1") "1") "1") ((= (get_tile "a2") "1") "2") (T "0"))
        *trace-crois* (if (= (get_tile "coupe") "1") "coupe" "arc")
        *IBA:TRACE-RAYON* (get_tile "rayon") *IBA:TRACE-SAUT* (get_tile "saut")
        *IBA:TRACE-ESPACE* (get_tile "espace"))
)
(defun iba:trace-defauts ()
  (if (null *trace-mode*) (setq *trace-mode* "1"))
  (if (null *trace-crois*) (setq *trace-crois* "arc"))
  (if (null *trace-aspect*) (setq *trace-aspect* "0"))
)
(defun iba:page-tracer (/ res fin info n)
  (iba:trace-defauts)
  ;; première ouverture sur ce dessin : on reprend son style
  (if (/= *trace-dessin* (strcat (getvar "DWGPREFIX") (getvar "DWGNAME")))
    (setq info (iba:trace-style) *trace-dessin* (strcat (getvar "DWGPREFIX") (getvar "DWGNAME"))))
  (while (not fin)
    (new_dialog "iba_tracer" *gf-dcl*)
    (set_tile (if (= *trace-mode* "0") "m0" "m1") "1")
    (set_tile (if (= *trace-crois* "coupe") "coupe" "arc") "1")
    (set_tile (strcat "a" *trace-aspect*) "1")
    (set_tile "rayon" *IBA:TRACE-RAYON*) (set_tile "saut" *IBA:TRACE-SAUT*) (set_tile "espace" *IBA:TRACE-ESPACE*)
    (if info (set_tile "info" info))
    (action_tile "accept" "(iba:trace-lire) (done_dialog 1)")
    (action_tile "retour" "(iba:trace-lire) (done_dialog 5)")
    (action_tile "voir"   "(iba:trace-lire) (done_dialog 9)")
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 9) (iba:voir-plan))
      ((= res 1) (setq n (iba:trace-boucle) info (strcat (itoa n) " câble(s) tracé(s).")))
      ((= res 5) (setq fin "lisp"))
      (T (setq fin "fin"))))
  fin
)
(defun iba:ligne-tracer ()
  (iba:trace-defauts)
  (princ (strcat "\n" (iba:trace-style)))
  (princ (strcat "\n" (itoa (iba:trace-boucle)) " câble(s) tracé(s)."))
)

(setq *IBA:DCL-NOUVEAUX*
  (list
    "iba_tracer : dialog { label = \"IBA - Tracer un câble\";"
    "  : boxed_column { label = \"Comment faire\";"
    "    : text { label = \"1. Posez l'étiquette (le repère) du câble sur son calque, comme d'habitude.\"; }"
    "    : text { label = \"2. Cliquez « Tracer », sélectionnez l'étiquette : le câble prend son calque et sa couleur, et part de son bord.\"; }"
    "    : text { label = \"3. Cliquez les équipements dans l'ordre, puis Entrée. Recommencez avec une autre étiquette, ou Entrée pour revenir.\"; }"
    "    : text { label = \"Pour une dérivation, sélectionnez un câble à la place de l'étiquette : un point de connexion est posé.\"; } }"
    "  : boxed_column { label = \"Le trajet\";"
    "    : radio_column { key = \"mode\";"
    "      : radio_button { key = \"m1\"; label = \"En équerre, choisi tout seul pour ne pas longer les autres câbles\"; }"
    "      : radio_button { key = \"m0\"; label = \"Direct : tout droit d'un clic à l'autre\"; } }"
    "    : edit_box { key = \"espace\"; label = \"Espace à garder entre deux câbles qui se longent (m) :\"; edit_width = 8; } }"
    "  : boxed_column { label = \"Le style (repris du plan à l'ouverture)\";"
    "    : edit_box { key = \"rayon\"; label = \"Rayon des raccords (m) :\"; edit_width = 8; }"
    "    : radio_row { key = \"crois\"; label = \"Quand le câble croise un autre câble (tous calques)\";"
    "      : radio_button { key = \"arc\"; label = \"Un pont (arc)\"; }"
    "      : radio_button { key = \"coupe\"; label = \"Une coupure\"; } }"
    "    : edit_box { key = \"saut\"; label = \"Rayon de l'arc, ou demi-largeur de la coupure (m) :\"; edit_width = 8; }"
    "    : radio_row { key = \"aspect\"; label = \"Couleur et type de ligne du câble\";"
    "      : radio_button { key = \"a0\"; label = \"Couleur de l'étiquette ou du câble de départ\"; }"
    "      : radio_button { key = \"a1\"; label = \"En pointillé (alimentation principale)\"; }"
    "      : radio_button { key = \"a2\"; label = \"En violet (commande)\"; } }"
    "    : text { label = \"Une commande en violet met toute seule en pointillé le câble d'étiquette d'où elle part.\"; } }"
    "  : text { key = \"info\"; width = 90; }"
    "  : row { : button { key = \"accept\"; label = \"   Tracer  <   \"; is_default = true; fixed_width = true; }"
    "          : button { key = \"retour\"; label = \"  Retour aux outils  \"; fixed_width = true; }"
    "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
    "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
    "}"
    "iba_cablage : dialog { label = \"IBA - Vérification du câblage\";"
    "  : boxed_column { label = \"Ce qui est contrôlé\";"
    "    : text { label = \"Calques dont le nom contient « câblage » : les câbles et leurs repères. Même nom sans « câblage » : les équipements.\"; }"
    "    : text { label = \"1. Chaque équipement touche un câble, et chaque câble mène à un repère.\"; }"
    "    : text { label = \"2. Un calque câblage ne contient que des câbles et des repères ; le repère est sur le calque de son câble.\"; }"
    "    : text { label = \"3. Aucun repère en double. Pas de croisement sans arc entre deux câbles d'un même calque.\"; }"
    "    : text { label = \"Les rails et les luminaires posés dessus ne sont pas contrôlés.\"; } }"
    "  : boxed_column { label = \"Réglages\";"
    "    : edit_box { key = \"tol\"; label = \"Écart toléré entre un câble et ce qu'il touche (m) :\"; edit_width = 8; }"
    "    : edit_box { key = \"ignores\"; label = \"Blocs sans câble (pièces de rail, pictos...) :\"; edit_width = 70; edit_limit = 250; } }"
    "  : row { : button { key = \"accept\"; label = \"   Vérifier tout le dessin   \"; is_default = true; fixed_width = true; }"
    "          : button { key = \"zone\"; label = \"Vérifier une zone  <\"; fixed_width = true; } }"
    "  : text { key = \"err\"; width = 80; }"
    "  : list_box { key = \"bilan\"; label = \"Bilan\"; height = 8; width = 100; }"
    "  : list_box { key = \"erreurs\"; label = \"Anomalies (choisissez-en une puis « Aller voir »)\"; height = 10; width = 100; }"
    "  : row { : button { key = \"aller\"; label = \"Aller voir  <\"; fixed_width = true; }"
    "          : button { key = \"effacer\"; label = \"Effacer les points rouges\"; fixed_width = true; }"
    "          : button { key = \"retour\"; label = \"  Retour aux outils  \"; fixed_width = true; }"
    "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
    "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
    "}"
    "iba_raccords : dialog { label = \"IBA - Raccords multiples\";"
    "  : text { label = \"Arrondit tous les angles des polylignes. Chaque angle reçoit le plus grand rayon qui tient.\"; }"
    "  : boxed_column { label = \"Étape 1 sur 2 : les polylignes\";"
    "    : row { : button { key = \"sel\"; label = \"Sélectionner sur le plan  <\"; fixed_width = true; }"
    "            : text { key = \"nbsel\"; width = 45; } }"
    "    : text { label = \"ou bien : cochez les calques (plusieurs possibles) - toutes leurs polylignes seront traitées\"; }"
    "    : list_box { key = \"calques\"; height = 9; width = 70; multiple_select = true; } }"
    "  : boxed_column { label = \"Étape 2 sur 2 : les rayons à essayer, du plus grand au plus petit\";"
    "    : edit_box { key = \"rayons\"; label = \"Rayons :\"; edit_width = 40; }"
    "    : text { label = \"Si le premier rayon ne tient pas sur l'angle, le suivant est essayé, et ainsi de suite.\"; } }"
    "  : text { key = \"err\"; width = 80; }"
    "  : list_box { key = \"bilan\"; height = 6; width = 70; }"
    "  : row { : button { key = \"accept\"; label = \"   Faire les raccords   \"; is_default = true; fixed_width = true; }"
    "          : button { key = \"retour\"; label = \"  Retour aux outils  \"; fixed_width = true; }"
    "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
    "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
    "}"
    "iba_luminaires : dialog { label = \"IBA - Placement de luminaires\";"
    "  : boxed_column { label = \"Étape 1 sur 4 : le luminaire et son sens\";"
    "    : row {"
    "      : column {"
    "        : button { key = \"plan\"; label = \"Choisir sur le plan  <\"; }"
    "        : popup_list { key = \"blocs\"; label = \"ou dans la liste :\"; width = 45; }"
    "        : text { key = \"nom\"; width = 55; }"
    "        : text { key = \"angle\"; width = 55; }"
    "        : row { : button { key = \"g90\"; label = \"Tourner à gauche\"; }"
    "                : button { key = \"d90\"; label = \"Tourner à droite\"; } }"
    "        : row { : button { key = \"g15\"; label = \"+ 15 degrés\"; }"
    "                : button { key = \"d15\"; label = \"- 15 degrés\"; } } }"
    "      : column { : text { label = \"Aperçu (croix rouge = centre de pose)\"; }"
    "                 : image { key = \"apercu\"; width = 34; height = 10; color = -15; fixed_width = true; fixed_height = true; } } } }"
    "  : boxed_column { label = \"Étape 2 sur 4 : le calque\";"
    "    : popup_list { key = \"calque\"; width = 60; } }"
    "  : boxed_column { label = \"Étape 3 sur 4 : combien, et quelle règle d'espacement\";"
    "    : row { : edit_box { key = \"col\"; label = \"Colonnes (gauche - droite) :\"; edit_width = 5; }"
    "            : edit_box { key = \"lig\"; label = \"Lignes (haut - bas) :\"; edit_width = 5; } }"
    "    : radio_column { key = \"regle\";"
    "      : radio_button { key = \"A\"; label = \"1/4 - 1/2 - 1/4 : demi-espace entre le mur et le premier luminaire\"; }"
    "      : radio_button { key = \"B\"; label = \"1/3 - 1/3 - 1/3 : espaces tous égaux, murs compris\"; } } }"
    "  : boxed_column { label = \"Étape 4 sur 4 : la zone\";"
    "    : text { label = \"Cliquez sur le bouton, puis deux coins opposés de la pièce. Rien n'est tracé.\"; } }"
    "  : text { key = \"err\"; width = 80; }"
    "  : text { key = \"info\"; width = 80; }"
    "  : row { : button { key = \"accept\"; label = \"   Dessiner la zone et placer  <   \"; is_default = true; fixed_width = true; }"
    "          : button { key = \"retour\"; label = \"  Retour aux outils  \"; fixed_width = true; }"
    "          : button { key = \"voir\"; label = \"Voir le plan  <\"; fixed_width = true; }"
    "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
    "}"))

;;; ---------------------------------------------------------------------------
;;; Commandes
;;; ---------------------------------------------------------------------------
(defun gf:lancer (onglet / *error* oldecho)
  (defun *error* (msg)
    (if (not (wcmatch (strcase msg) "*CANCEL*,*QUIT*,*ANNUL*,*ABANDON*"))
      (princ (strcat "\nErreur : " msg)))
    (command "_.UNDO" "_END")
    (if oldecho (setvar "CMDECHO" oldecho))
    (princ))
  (setq oldecho (getvar "CMDECHO"))
  (setvar "CMDECHO" 0)
  (setq *gf-ss* nil *gf-tab-pt* nil *gf-metre-tab* nil *gf-metre-lignes* nil *iba-leg* nil *iba-brut* nil
        *iba-boites* nil *iba-apercus* nil *iba-orients* nil *iba-empreintes* nil
        *iba-rac-ss* nil *lum-src* nil)
  (if (gf:dcl)
    (gf:interface onglet)
    (progn
      (initget "Legende Tableau Raccords Luminaires Cable Verification Pose Manuel Commander")
      (setq onglet (getkword "\nQue voulez-vous faire ? [Legende des symboles/Tableau vierge/Raccords multiples/Luminaires (placement)/Cable (tracer)/Verification du câblage/Pose de rails sur un tracé/Manuel (ajout de rails)/Commander (rails à commander)] <Legende> : "))
      (cond ((= onglet "Manuel")    (gf:ligne-manuel))
            ((= onglet "Raccords")  (iba:ligne-raccords))
            ((= onglet "Luminaires") (iba:ligne-luminaires))
            ((= onglet "Verification") (iba:ligne-cablage))
            ((= onglet "Cable") (iba:ligne-tracer))
            ((= onglet "Commander") (gf:ligne-metre))
            ((= onglet "Pose")      (gf:ligne-pose))
            ((= onglet "Tableau")   (iba:ligne-tableau))
            ((or (null onglet) (= onglet "Legende")) (iba:ligne-legende))
            (T                      (gf:ligne-pose)))))
  (setvar "CMDECHO" oldecho)
  (princ)
)
(defun c:IBALISP () (gf:lancer "lisp"))
;; une seule commande : les anciennes sont retirées, même si un ancien fichier
;; a été chargé avant celui-ci dans la session
(setq c:IBA nil c:GRANDFRAIS nil c:RAILS nil c:GFMANUEL nil c:RAILSMETRES nil c:RAILAUTO nil)

(princ "\nIBA chargé : tapez IBALISP.")
(princ)
