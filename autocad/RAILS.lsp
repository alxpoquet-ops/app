;;; ===========================================================================
;;; RAILS.LSP  -  Calepinage automatique des cadres lumiere (rails)
;;; Compatible AutoCAD LT 2024 / AutoCAD 2024   -   dessin en METRES
;;;
;;; AutoCAD LT n'accepte PAS les fonctions ActiveX (vl-load-com, vla-*, vlax-*).
;;; Ce fichier n'utilise que de l'AutoLISP "pur" (entget / entmake / ssget).
;;;
;;; Chargement : APPLOAD -> RAILS.lsp   (ou glisser-deposer dans le dessin)
;;;
;;; DEUX COMMANDES, A LANCER L'UNE APRES L'AUTRE :
;;;
;;;  1. RAILAUTO : dessine AUTOMATIQUEMENT le trace des cadres a partir du fond
;;;     de plan (xref compris) : on donne la gamme et une fenetre, la commande
;;;     trouve les meubles et dessine un cadre autour de chacun, avec l'espace
;;;     de la gamme, cotes ajustees au metre si demande.
;;;     -> on verifie, on supprime / modifie a la main si besoin.
;;;
;;;  2. RAILS : pose l'installation sur le trace (rectangles, lignes,
;;;     polylignes, dessines en AXE de rail, coins = coins d'axe) :
;;;     - rails de la gamme (3 m / 2 m) avec le MOINS DE PIECES possible,
;;;       sans decoupe de moins de 1 m ; la decoupe est posee EN BOUT ;
;;;     - decoupe : rail dessine + bloc Danger + texte "Rail de 1.55m" ;
;;;     - jonction entre deux rails, coude a chaque angle ;
;;;     - T quand un trace arrive au milieu d'un autre :
;;;         T1 = derivation a GAUCHE du sens d'alimentation, T2 = a DROITE ;
;;;     - traces ouverts : ALIMENTATION au bout cote tableau, EMBOUT a l'autre
;;;       bout (une derivation est alimentee par son T) ; le sens de dessin
;;;       n'a pas d'importance ; les cadres fermes s'alimentent par un coin ;
;;;     - des lignes qui se touchent bout a bout sont reunies (coude pose) ;
;;;     - nomenclature (quantites) a la fin.
;;;     Tout est mis sur UN calque, couleur DUPLAN.
;;;
;;; Les blocs sont ceux des plans IBA (legende). S'il en manque dans le
;;; dessin, un symbole provisoire du meme nom est cree.
;;; ===========================================================================

;;; ---------------------------------------------------------------------------
;;; PARAMETRES
;;; ---------------------------------------------------------------------------
(setq *RL:CALQUE-SOURCE*    "TRACE_RAIL")   ; calque du trace
(setq *RL:CALQUE-DEST*      "RAILS")        ; calque ou l'installation est posee
(setq *RL:GAMME*            "Fl")           ; gamme proposee

;;; Gammes (blocs releves sur PE02, PE04, PE12, 27533, 27572) :
;;;  (mot-cle
;;;   coude decalage-coude jonction embout alimentation sens-alim
;;;   ((longueur bloc-rail) ...) )
;;;  - chaque bloc = (nom echelle) ; echelle 0.01 pour les blocs NL24xx
;;;  - decalage-coude : distance coin d'axe -> point de base du bloc coude
;;;  - sens-alim : INT = bloc tourne vers le rail (ALIM BOUCHERIE, alim f et l)
;;;                EXT = bloc tourne vers l'exterieur (cremerie/epicerie alim)
(setq *RL:GAMMES*
  '(("Fl"
     ("angle fl" 1.0) 0.0 ("jonction f et l" 1.0) ("ferm f et l" 1.0)
     ("alim f et l" 1.0) INT
     ((3.0 ("NL2420 239 33" 0.01)) (2.0 ("NL2420 161 33" 0.01))))
    ("Cremerie"
     ("cremerie angle" 1.0) 0.063 ("cremerie connecteur" 1.0) ("cremerie embout" 1.0)
     ("cremerie alim" 1.0) EXT
     ((3.0 ("cremerie 2.39" 1.0)) (2.0 ("cremerie 1.61" 1.0))))
    ("Epicerie"
     ("epicerie angle" 1.0) 0.063 ("conn alim" 1.0) ("embout alim" 1.0)
     ("epicerie alim" 1.0) EXT
     ((3.0 ("epicerie 2.39" 1.0)) (2.0 ("epicerie 1.61" 1.0))))
    ("Boucherie"
     ("L BOUCHERIE" 1.0) 0.0 ("JONCTION BOUCHERIE" 1.0) ("EMBOUT BOUCHERIE" 1.0)
     ("ALIM BOUCHERIE" 1.0) INT
     ((3.0 ("RAIL 3M BOUCHERIE" 1.0)) (2.0 ("RAIL 2M BOUCHERIE" 1.0))))
    ("Standard"
     ("NL2408 01 20" 0.01) 0.063 ("NL2403 20" 0.01) ("NL2400 20" 0.01)
     ("Alimentation" 0.01) EXT
     ((3.0 ("rail 3m" 1.0)) (2.0 ("rail 2m" 1.0))))))

;;; Blocs communs
(setq *RL:BLOC-T1*        '("epicerie T1" 1.0))  ; derivation a gauche
(setq *RL:BLOC-T2*        '("epicerie T2" 1.0))  ; derivation a droite
(setq *RL:BLOC-DANGER*    '("Danger" 0.0007))

;;; Calepinage
(setq *RL:COUPE-MINI*       1.0)    ; pas de decoupe plus courte (sauf trace trop court)
(setq *RL:RESTE-IGNORE*     0.005)  ; reste plus petit que ca = ignore (5 mm)

;;; Place prise par les pieces (mesuree sur les plans)
(setq *RL:RETRAIT-ANGLE*    0.063)  ; coude : sur chaque branche, depuis le coin d'axe
(setq *RL:RETRAIT-T*        0.06)   ; T : de chaque cote sur le rail principal + sur la branche
(setq *RL:RETRAIT-BOUCHON*  0.0)    ; embout
(setq *RL:RETRAIT-ALIM*     0.0)    ; alimentation
(setq *RL:RETRAIT-CLIP*     0.0)    ; jonction entre 2 rails
(setq *RL:T-INVERSER*       nil)    ; T = inverse le choix T1 / T2

;;; Dessin
(setq *RL:LARGEUR-RAIL*     0.04)   ; largeur du rail decoupe dessine
(setq *RL:HAUTEUR-TEXTE*    0.10)   ; texte "Rail de ..."
(setq *RL:ANGLE-LECTURE*    90.0)   ; sens de lecture des textes dans l'objet (degres)
                                    ; 90 = fenetres des plans IBA tournees de 270 degres
(setq *RL:DECIMALES*        2)      ; Rail de 1.15m
(setq *RL:SUPPRIMER-SOURCE* nil)    ; T = efface le trace d'origine
(setq *RL:TOL*              0.0005) ; tolerance geometrique (0,5 mm)

;;; Les reglages de RAILAUTO sont plus bas, avec la commande.

;;; ---------------------------------------------------------------------------
;;; Outils generaux
;;; ---------------------------------------------------------------------------
(defun rl:2d (p) (list (car p) (cadr p)))
(defun rl:3d (p) (list (car p) (cadr p) 0.0))
(defun rl:rad (d) (* pi (/ d 180.0)))
(defun rl:nom (spec) (car spec))
(defun rl:ech (spec) (cadr spec))

(defun rl:ask (msg def / r)
  (setq r (getstring T (strcat msg " <" def ">: ")))
  (if (= r "") def r)
)

(defun rl:remove-nth (i lst / r k)
  (setq k 0)
  (foreach x lst
    (if (/= k i) (setq r (cons x r)))
    (setq k (1+ k)))
  (reverse r)
)

(defun rl:insert-sorted (x l)
  (cond ((null l) (list x))
        ((<= x (car l)) (cons x l))
        (T (cons (car l) (rl:insert-sorted x (cdr l)))))
)
(defun rl:sort (l / r)
  (foreach x l (setq r (rl:insert-sorted x r)))
  r
)

;; produit vectoriel (b-a) x (c-b) et produit scalaire (b-a).(c-b)
(defun rl:cross (a b c)
  (- (* (- (car b) (car a)) (- (cadr c) (cadr b)))
     (* (- (cadr b) (cadr a)) (- (car c) (car b))))
)
(defun rl:dot (a b c)
  (+ (* (- (car b) (car a)) (- (car c) (car b)))
     (* (- (cadr b) (cadr a)) (- (cadr c) (cadr b))))
)
;; a, b, c alignes et dans le meme sens (b = sommet inutile)
(defun rl:colin (a b c)
  (and (< (abs (rl:cross a b c)) (* 1e-6 (distance a b) (distance b c)))
       (> (rl:dot a b c) 0.0))
)

;; compteur de quantites
(defun rl:inc (k / a)
  (if (setq a (assoc k *rl-cnt*))
    (setq *rl-cnt* (subst (cons k (1+ (cdr a))) a *rl-cnt*))
    (setq *rl-cnt* (cons (cons k 1) *rl-cnt*)))
)
(defun rl:get (k / a)
  (if (setq a (assoc k *rl-cnt*)) (cdr a) 0)
)

;; acces a la gamme courante
(defun rl:g-angle () (nth 1 *rl-g*))
(defun rl:g-decal () (nth 2 *rl-g*))
(defun rl:g-clip  () (nth 3 *rl-g*))
(defun rl:g-embout() (nth 4 *rl-g*))
(defun rl:g-alim  () (nth 5 *rl-g*))
(defun rl:g-alsens() (nth 6 *rl-g*))
(defun rl:g-rails () (nth 7 *rl-g*))   ; ((3.0 spec) (2.0 spec)) du plus grand au plus petit

;;; ---------------------------------------------------------------------------
;;; Creation d'objets (entmake = compatible LT)
;;; ---------------------------------------------------------------------------
(defun rl:mk-layer (nm)
  (if (not (tblsearch "LAYER" nm))
    (entmake (list '(0 . "LAYER")
                   '(100 . "AcDbSymbolTableRecord")
                   '(100 . "AcDbLayerTableRecord")
                   (cons 2 nm) '(70 . 0) '(62 . 7) '(6 . "Continuous"))))
)

;; ligne de bloc provisoire, coordonnees en metres divisees par l'echelle k
(defun rl:bl-line (p q k)
  (list '(0 . "LINE") '(8 . "0") '(62 . 0)
        (list 10 (/ (car p) k) (/ (cadr p) k) 0.0)
        (list 11 (/ (car q) k) (/ (cadr q) k) 0.0))
)
;; contour ferme (liste de points en metres)
(defun rl:bl-contour (pts k)
  (mapcar '(lambda (p q) (rl:bl-line p q k)) pts (append (cdr pts) (list (car pts))))
)

(defun rl:def-bloc (spec ents)
  (if (not (tblsearch "BLOCK" (rl:nom spec)))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 (rl:nom spec)) '(70 . 0) '(10 0.0 0.0 0.0)))
      (foreach e ents (entmake e))
      (entmake '((0 . "ENDBLK")))
      (princ (strcat "\n  Bloc \"" (rl:nom spec) "\" absent : symbole provisoire cree."))))
)

;; symboles provisoires, memes points de base / sens que les blocs des plans
(defun rl:blocs-provisoires (/ d k s)
  (setq d (rl:g-decal))
  (setq s (rl:g-clip) k (rl:ech s))
  (rl:def-bloc s (rl:bl-contour '((-0.037 -0.017) (0.037 -0.017) (0.037 0.017) (-0.037 0.017)) k))
  (setq s (rl:g-embout) k (rl:ech s))
  (rl:def-bloc s (rl:bl-contour '((-0.037 -0.017) (0.0 -0.017) (0.0 0.017) (-0.037 0.017)) k))
  (setq s (rl:g-alim) k (rl:ech s))
  (rl:def-bloc s
    (if (= (rl:g-alsens) 'INT)
      (rl:bl-contour '((0.0 -0.12) (-0.086 -0.12) (-0.086 0.12) (0.0 0.12)) k)
      (rl:bl-contour '((0.0 -0.12) (0.086 -0.12) (0.086 0.12) (0.0 0.12)) k)))
  (setq s (rl:g-angle) k (rl:ech s))
  (rl:def-bloc s
    (list (rl:bl-line (list 0.063 (- d)) (list 0.0 (- d)) k)
          (rl:bl-line (list 0.0 (- d)) (list 0.0 (- 0.063 d)) k)))
  (foreach s (list *RL:BLOC-T1* *RL:BLOC-T2*)
    (rl:def-bloc s
      (list (rl:bl-line '(-0.06 0.06) '(0.06 0.06) (rl:ech s))
            (rl:bl-line '(0.0 0.06) '(0.0 0.0) (rl:ech s)))))
  (foreach x (rl:g-rails)
    (setq s (cadr x) k (rl:ech s))
    (rl:def-bloc s
      (append
        (rl:bl-contour (list '(0.0 -0.02) (list (car x) -0.02) (list (car x) 0.02) '(0.0 0.02)) k)
        (list (list '(0 . "TEXT") '(8 . "0") '(62 . 0) (list 10 0.0 (/ 0.05 k) 0.0)
                    (cons 40 (/ 0.08 k)) (cons 1 (strcat (rtos (car x) 2 0) "m")))))))
  (setq s *RL:BLOC-DANGER* k (rl:ech s))           ; triangle de 0.2 m
  (rl:def-bloc s
    (append (rl:bl-contour '((-0.115 0.0) (0.115 0.0) (0.0 0.2)) k)
            (list (rl:bl-line '(0.0 0.15) '(0.0 0.06) k)
                  (rl:bl-line '(0.0 0.04) '(0.0 0.03) k))))
)

;; insertion de bloc ; spec = (nom echelle) ; ys = 1.0 ou -1.0 (miroir)
(defun rl:ins (spec pt rot ys / s)
  (setq s (rl:ech spec))
  (entmake (list '(0 . "INSERT") (cons 2 (rl:nom spec)) (cons 8 *rl-lay*)
                 (cons 10 (rl:3d pt))
                 (cons 41 s) (cons 42 (* ys s)) (cons 43 s)
                 (cons 50 rot)))
  (rl:inc (rl:nom spec))
)

;; polyligne (liste de points), fermee ou non, largeur 0
(defun rl:pl (pts ferme lay / l)
  (setq l (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 lay)
                '(100 . "AcDbPolyline") (cons 90 (length pts)) (cons 70 (if ferme 1 0))))
  (foreach p pts (setq l (append l (list (cons 10 (rl:2d p))))))
  (entmake l)
)

;; une direction est "lisible" si un texte dans ce sens se lit sur la feuille
(defun rl:lisible (ang / lec)
  (setq lec (rl:rad *RL:ANGLE-LECTURE*))
  (or (> (cos (- ang lec)) 0.01)
      (and (>= (cos (- ang lec)) -0.01) (> (sin (- ang lec)) 0.0)))
)

;; decoupe : rail dessine (contour + axe) + bloc Danger + texte sous le symbole
(defun rl:rail-coupe (p1 p2 len / ang n w lec bas m pd pt)
  (setq ang (angle p1 p2) n (+ ang (* 0.5 pi)) w (/ *RL:LARGEUR-RAIL* 2.0))
  (rl:pl (list (polar p1 n (- w)) (polar p2 n (- w)) (polar p2 n w) (polar p1 n w)) T *rl-lay*)
  (rl:pl (list p1 p2) nil *rl-lay*)
  (setq lec (rl:rad *RL:ANGLE-LECTURE*)
        bas (- lec (* 0.5 pi))                     ; "bas" de la feuille
        m   (polar p1 ang (/ (distance p1 p2) 2.0))
        pd  (polar m bas 0.085)
        pt  (polar pd bas 0.085))
  (rl:ins *RL:BLOC-DANGER* pd lec 1.0)
  (entmake (list '(0 . "TEXT") (cons 8 *rl-lay*)
                 (cons 10 (rl:3d pt)) (cons 11 (rl:3d pt))
                 (cons 40 *RL:HAUTEUR-TEXTE*)
                 (cons 1 (strcat "Rail de " (rtos len 2 *RL:DECIMALES*) "m"))
                 (cons 50 lec) '(72 . 1) '(73 . 2)))
)

;;; ---------------------------------------------------------------------------
;;; Lecture et nettoyage de la geometrie
;;; ---------------------------------------------------------------------------
;; renvoie (points ferme? arcs?) ou nil si objet non traitable
(defun rl:lire (e / ed typ pts bul nrm)
  (setq ed (entget e) typ (cdr (assoc 0 ed)))
  (cond
    ((= typ "LINE")
     (list (list (rl:2d (cdr (assoc 10 ed))) (rl:2d (cdr (assoc 11 ed)))) nil nil))
    ((= typ "LWPOLYLINE")
     (setq nrm (cdr (assoc 210 ed)))
     (if (and nrm (< (caddr nrm) 0.999))
       (progn (princ "\n  ! Polyligne hors plan XY ignoree.") nil)
       (progn
         (foreach g ed
           (cond ((= (car g) 10) (setq pts (cons (rl:2d (cdr g)) pts)))
                 ((and (= (car g) 42) (/= (cdr g) 0.0)) (setq bul T))))
         (list (reverse pts) (= 1 (logand 1 (cdr (assoc 70 ed)))) bul)))))
)

;; supprime les doublons et les sommets alignes ; une polyligne ouverte dont
;; le dernier point revient sur le premier est consideree comme fermee
;; renvoie (points ferme?)
(defun rl:clean (pts closed / out n i a b c chg)
  (foreach p pts
    (if (or (null out) (> (distance p (car out)) *RL:TOL*))
      (setq out (cons p out))))
  (setq pts (reverse out))
  (if (and (> (length pts) 3)
           (< (distance (car pts) (last pts)) *RL:TOL*))
    (setq pts (reverse (cdr (reverse pts))) closed T))
  (setq chg T)
  (while (and chg (> (length pts) (if closed 3 2)))
    (setq chg nil n (length pts) i 0)
    (while (and (not chg) (< i n))
      (if (or closed (and (> i 0) (< i (1- n))))
        (progn
          (setq a (nth (if (= i 0) (1- n) (1- i)) pts)
                b (nth i pts)
                c (nth (if (= i (1- n)) 0 (1+ i)) pts))
          (if (rl:colin a b c)
            (setq pts (rl:remove-nth i pts) chg T))))
      (setq i (1+ i))))
  (list pts (and closed (> (length pts) 2)))
)

;; liste des segments ((a b) ...)
(defun rl:segs (pts closed / s)
  (setq s (mapcar 'list pts (cdr pts)))
  (if (and closed (> (length pts) 2)) (setq s (append s (list (list (last pts) (car pts))))))
  s
)

;; si p est a l'interieur du segment ab -> distance depuis a, sinon nil
(defun rl:onseg (p a b / d tt)
  (setq d (distance a b))
  (if (> d *RL:TOL*)
    (progn
      (setq tt (/ (+ (* (- (car p) (car a)) (- (car b) (car a)))
                     (* (- (cadr p) (cadr a)) (- (cadr b) (cadr a))))
                  d))
      (if (and (> tt *RL:TOL*) (< tt (- d *RL:TOL*))
               (< (distance p (polar a (angle a b) tt)) *RL:TOL*))
        tt)))
)

;;; ---------------------------------------------------------------------------
;;; Calepinage d'un troncon droit
;;; ---------------------------------------------------------------------------
(defun rl:retrait (ty)
  (cond ((= ty 'ANGLE) *RL:RETRAIT-ANGLE*)
        ((member ty '(TB TH)) *RL:RETRAIT-T*)
        ((= ty 'ALIM) *RL:RETRAIT-ALIM*)
        (T *RL:RETRAIT-BOUCHON*))
)

;; meilleure combinaison pour une longueur utile u, avec 2 longueurs L1 > L2.
;; Regle relevee sur les plans :
;;   1. le MOINS DE PIECES possible (rails + decoupe) ;
;;   2. a nombre egal, sans decoupe plutot qu'avec ;
;;   3. puis le plus de grands rails.
;; Decoupe autorisee entre COUPE-MINI et L1 (elle est prise dans un rail de 3 m).
;;   ex : 7 -> 3+2+2   5.25 -> 3+C2.25   11.27 -> 3+3+3+C2.27   6.6 -> 3+2+C1.6
;; Renvoie (n1 n2 decoupe).
(defun rl:combinaison (u / L1 L2 n1 n2 r1 r best sc bsc)
  (setq L1 (car (car (rl:g-rails)))
        L2 (car (cadr (rl:g-rails)))
        n1 (fix (/ (+ u *RL:TOL*) L1)))
  (while (>= n1 0)
    (setq r1 (- u (* n1 L1))
          n2 (fix (/ (+ r1 *RL:TOL*) L2)))
    (while (>= n2 0)
      (setq r (- r1 (* n2 L2)))
      (if (< (abs r) *RL:RESTE-IGNORE*) (setq r 0.0))
      (if (or (= r 0.0)
              (and (>= r (- *RL:COUPE-MINI* *RL:TOL*)) (<= r (+ L1 *RL:TOL*))))
        (progn
          ;; score : pieces * 1000 + decoupe * 100 - grands rails
          (setq sc (- (+ (* 1000 (+ n1 n2 (if (> r 0.0) 1 0)))
                         (if (> r 0.0) 100 0))
                      n1))
          (if (or (null bsc) (< sc bsc))
            (setq bsc sc best (list n1 n2 r)))))
      (setq n2 (1- n2)))
    (setq n1 (1- n1)))
  ;; aucune solution (troncon tres court) : decoupe unique
  (if best best
    (progn
      (setq n1 (fix (/ (+ u *RL:TOL*) L1)) r1 (- u (* n1 L1))
            n2 (fix (/ (+ r1 *RL:TOL*) L2)) r (- r1 (* n2 L2)))
      (list n1 n2 (if (> r *RL:RESTE-IGNORE*) r 0.0))))
)

;; pose un rail de longueur len a la position pos sur l'axe (a, ang)
(defun rl:rail (a ang pos len spec premier / p1 p2)
  (setq p1 (polar a ang pos)
        p2 (polar a ang (+ pos len)))
  (if (not premier)
    (rl:ins (rl:g-clip) (polar a ang (- pos (/ *RL:RETRAIT-CLIP* 2.0))) ang 1.0))
  (cond
    ((null spec)                                    ; decoupe
     (rl:rail-coupe p1 p2 len)
     (setq *rl-coupes* (cons len *rl-coupes*)))
    ((rl:lisible ang) (rl:ins spec p1 ang 1.0))     ; bloc rail lisible
    (T (rl:ins spec p2 (+ ang pi) 1.0)))
  (setq *rl-total* (+ *rl-total* len))
)

;; remplit le troncon a->b ; ta / tb = type d'extremite (CAP ALIM ANGLE TB TH)
(defun rl:troncon (a b ta tb / ang d u pos premier combi)
  (setq ang (angle a b) d (distance a b)
        u (- d (rl:retrait ta) (rl:retrait tb))
        pos (rl:retrait ta) premier T)
  (cond ((= ta 'CAP) (rl:ins (rl:g-embout) a (+ ang pi) 1.0))
        ((= ta 'ALIM)
         (rl:ins (rl:g-alim) a (if (= (rl:g-alsens) 'INT) ang (+ ang pi)) 1.0)))
  (if (= tb 'CAP) (rl:ins (rl:g-embout) b ang 1.0))
  (if (<= u *RL:RESTE-IGNORE*)
    (progn
      (princ (strcat "\n  ! Troncon trop court (" (rtos d 2 3) ") - aucun rail pose."))
      (setq *rl-alertes* (1+ *rl-alertes*)))
    (progn
      (setq combi (rl:combinaison u))
      (foreach x (rl:g-rails)
        (repeat (car combi)
          (if (not premier) (setq pos (+ pos *RL:RETRAIT-CLIP*)))
          (rl:rail a ang pos (car x) (cadr x) premier)
          (setq pos (+ pos (car x)) premier nil))
        (setq combi (cdr combi)))
      ;; decoupe en bout
      (setq u (- d (rl:retrait tb) pos (if premier 0.0 *RL:RETRAIT-CLIP*)))
      (if (> u *RL:RESTE-IGNORE*)
        (progn
          (if (< u (- *RL:COUPE-MINI* *RL:TOL*))
            (progn
              (princ (strcat "\n  ! Decoupe courte : " (rtos u 2 3) " m"))
              (setq *rl-alertes* (1+ *rl-alertes*))))
          (if (not premier) (setq pos (+ pos *RL:RETRAIT-CLIP*)))
          (rl:rail a ang pos u nil premier)))))
)

;;; ---------------------------------------------------------------------------
;;; Traces : fusion, T, sens d'alimentation
;;;   un trace = (liste-enames points ferme?)
;;; ---------------------------------------------------------------------------
;; nombre d'extremites de traces ouverts en p
(defun rl:degre (p data / n)
  (setq n 0)
  (foreach D data
    (if (not (caddr D))
      (progn
        (if (< (distance p (car (cadr D))) *RL:TOL*) (setq n (1+ n)))
        (if (< (distance p (last (cadr D))) *RL:TOL*) (setq n (1+ n))))))
  n
)

;; essaie de reunir deux traces ouverts A et B ; renvoie les points ou nil
(defun rl:joindre (A B data / a1 a2 b1 b2)
  (setq a1 (car (cadr A)) a2 (last (cadr A)) b1 (car (cadr B)) b2 (last (cadr B)))
  (cond
    ((and (< (distance a2 b1) *RL:TOL*) (= (rl:degre a2 data) 2))
     (append (cadr A) (cdr (cadr B))))
    ((and (< (distance a2 b2) *RL:TOL*) (= (rl:degre a2 data) 2))
     (append (cadr A) (cdr (reverse (cadr B)))))
    ((and (< (distance a1 b2) *RL:TOL*) (= (rl:degre a1 data) 2))
     (append (cadr B) (cdr (cadr A))))
    ((and (< (distance a1 b1) *RL:TOL*) (= (rl:degre a1 data) 2))
     (append (reverse (cadr A)) (cdr (cadr B)))))
)

;; reunit les lignes / polylignes qui se touchent bout a bout (2 seulement)
(defun rl:fusion (data / chg pts c res)
  (setq chg T)
  (while chg
    (setq chg nil)
    (foreach A data
      (foreach B data
        (if (and (not chg) (not (eq A B)) (not (caddr A)) (not (caddr B))
                 (setq pts (rl:joindre A B data)))
          (progn
            (setq c (rl:clean pts nil) chg T res nil)
            (foreach D data (if (not (or (eq D A) (eq D B))) (setq res (cons D res))))
            (setq data (cons (list (append (car A) (car B)) (car c) (cadr c))
                             (reverse res))))))))
  data
)

;; detection des T ; renvoie (tlist brk) :
;;  tlist : (indexP extremite point pointHoteA pointHoteB pointVoisin indexHote)
;;  brk   : (indexHote indexSegment distance)
(defun rl:detect-t (data / i j k pts pe nb found tt tlist brk)
  (setq i 0)
  (foreach P data
    (if (not (caddr P))
      (foreach ext '(0 1)
        (setq pts (cadr P)
              pe  (if (= ext 0) (car pts) (last pts))
              nb  (if (= ext 0) (cadr pts) (nth (- (length pts) 2) pts))
              found nil j 0)
        (foreach Q data
          (if (and (/= i j) (not found))
            (progn
              (setq k 0)
              (foreach sg (rl:segs (cadr Q) (caddr Q))
                (if (and (not found) (setq tt (rl:onseg pe (car sg) (cadr sg))))
                  (setq found T
                        brk   (cons (list j k tt) brk)
                        tlist (cons (list i ext pe (car sg) (cadr sg) nb j) tlist)))
                (setq k (1+ k)))))
          (setq j (1+ j)))))
    (setq i (1+ i)))
  (list tlist brk)
)

(defun rl:a-un-t (i ext tlist / f)
  (foreach x tlist (if (and (= (car x) i) (= (cadr x) ext)) (setq f T)))
  f
)

;; "proximite" d'un point avec le tableau (plus grand = plus pres)
(defun rl:score (p)
  (if (numberp *rl-tab*)
    (+ (* (car p) (cos *rl-tab*)) (* (cadr p) (sin *rl-tab*)))
    (- (distance p *rl-tab*)))
)

;; oriente chaque trace ouvert dans le sens de l'alimentation ;
;; renvoie (traces liste-des-index-qui-recoivent-une-ALIMENTATION)
(defun rl:orienter (data tlist / i ts te new alim)
  (setq i 0)
  (foreach P data
    (cond
      ((caddr P) (setq new (cons P new)))                     ; ferme : par un coin
      ((progn (setq ts (rl:a-un-t i 0 tlist) te (rl:a-un-t i 1 tlist)) ts)
       (setq new (cons P new)))                               ; alimente par le T du debut
      (te (setq new (cons (list (car P) (reverse (cadr P)) nil) new)))
      ((null *rl-tab*)                                        ; pas de tableau : 2 embouts
       (princ "\n  ! Trace ouvert SANS alimentation (pas de tableau indique).")
       (setq *rl-alertes* (1+ *rl-alertes*))
       (setq new (cons P new)))
      (T
       (if (>= (rl:score (car (cadr P))) (rl:score (last (cadr P))))
         (setq new (cons P new))
         (setq new (cons (list (car P) (reverse (cadr P)) nil) new)))
       (setq alim (cons i alim))))
    (setq i (1+ i)))
  (list (reverse new) alim)
)

;;; ---------------------------------------------------------------------------
;;; Commande RAILS
;;; ---------------------------------------------------------------------------
(defun c:RAILS (/ *error* oldecho src lay gam tab ss i e r c data tlist brk alim
                  pts closed segs n k j ta tb bl p0 t0 p1 v pv nv ys rot ab ah lec f)

  (defun *error* (msg)
    (if (not (wcmatch (strcase msg) "*CANCEL*,*QUIT*,*ANNUL*,*ABANDON*"))
      (princ (strcat "\nErreur : " msg)))
    (command "_.UNDO" "_END")
    (if oldecho (setvar "CMDECHO" oldecho))
    (princ)
  )

  (setq oldecho (getvar "CMDECHO"))
  (setvar "CMDECHO" 0)
  (command "_.UNDO" "_BEGIN")

  ;; --- 1. Questions ---------------------------------------------------------
  (setq src (rl:ask "\nCalque du trace des cadres" *RL:CALQUE-SOURCE*))
  (initget "Fl Cremerie Epicerie Boucherie Standard")
  (setq gam (getkword (strcat "\nGamme [Fl/Cremerie/Epicerie/Boucherie/Standard] <"
                              *RL:GAMME* ">: ")))
  (if (not gam) (setq gam *RL:GAMME*))
  (setq lay (rl:ask "\nCalque de destination" *RL:CALQUE-DEST*))
  (initget "Haut Bas Gauche Droite Aucun")
  (setq tab (getpoint "\nCliquez le tableau electrique (ou un point dans sa direction) ou [Haut/Bas/Gauche/Droite/Aucun] <Aucun>: "))
  (setq lec (rl:rad *RL:ANGLE-LECTURE*))           ; direction "droite" de la feuille
  (setq *rl-tab*
    (cond ((= tab "Droite") lec)
          ((= tab "Gauche") (+ lec pi))
          ((= tab "Haut")   (+ lec (* 0.5 pi)))
          ((= tab "Bas")    (- lec (* 0.5 pi)))
          ((and tab (listp tab)) (rl:2d tab))
          (T nil)))

  (cond
    ((not (tblsearch "LAYER" src))
     (princ (strcat "\nLe calque \"" src "\" n'existe pas.")))
    ((not (snvalid lay))
     (princ (strcat "\nNom de calque invalide : \"" lay "\".")))
    ((not (setq ss (ssget "_X" (list '(-4 . "<OR") '(0 . "LWPOLYLINE") '(0 . "LINE")
                                    '(-4 . "OR>") (cons 8 src)
                                    (cons 410 (getvar "CTAB"))))))
     (princ (strcat "\nAucune ligne ni polyligne sur le calque \"" src "\".")))
    (T
     (setq *RL:CALQUE-SOURCE* src *RL:CALQUE-DEST* lay *RL:GAMME* gam
           *rl-g* (assoc gam *RL:GAMMES*)
           *rl-lay* lay *rl-cnt* nil *rl-coupes* nil *rl-total* 0.0 *rl-alertes* 0)
     (rl:mk-layer lay)
     (rl:blocs-provisoires)

     ;; --- 2. Lecture des objets ---------------------------------------------
     (setq i 0)
     (while (< i (sslength ss))
       (setq e (ssname ss i))
       (if (setq r (rl:lire e))
         (progn
           (if (caddr r)
             (princ "\n  ! Polyligne avec arcs : arcs traites comme des droites."))
           (setq c (rl:clean (car r) (cadr r)))
           (if (>= (length (car c)) 2)
             (setq data (cons (list (list e) (car c) (cadr c)) data)))))
       (setq i (1+ i)))
     (setq data (rl:fusion (reverse data)))

     ;; --- 3. Sens d'alimentation puis detection des T -------------------------
     (setq r     (rl:orienter data (car (rl:detect-t data)))
           data  (car r)
           alim  (cadr r)
           r     (rl:detect-t data)
           tlist (car r)
           brk   (cadr r))

     ;; --- 4. Rails, jonctions, embouts, alimentations, coudes -----------------
     (setq i 0)
     (foreach P data
       (setq pts (cadr P) closed (caddr P)
             segs (rl:segs pts closed) n (length segs) k 0)
       (foreach sg segs
         (setq ta (cond (closed 'ANGLE) ((> k 0) 'ANGLE)
                        ((rl:a-un-t i 0 tlist) 'TB)
                        ((member i alim) 'ALIM)
                        (T 'CAP))
               tb (cond (closed 'ANGLE) ((< k (1- n)) 'ANGLE)
                        ((rl:a-un-t i 1 tlist) 'TB)
                        (T 'CAP))
               bl nil)
         (foreach x brk
           (if (and (= (car x) i) (= (cadr x) k)) (setq bl (cons (caddr x) bl))))
         (setq p0 (car sg) t0 ta)
         (foreach x (rl:sort bl)
           (setq p1 (polar (car sg) (angle (car sg) (cadr sg)) x))
           (rl:troncon p0 p1 t0 'TH)
           (setq p0 p1 t0 'TH))
         (rl:troncon p0 (cadr sg) t0 tb)
         (setq k (1+ k)))

       ;; coudes : X du bloc vers le sommet precedent, Y vers le suivant
       (setq n (length pts) j 0)
       (while (< j n)
         (if (or closed (and (> j 0) (< j (1- n))))
           (progn
             (setq pv (nth (if (= j 0) (1- n) (1- j)) pts)
                   v  (nth j pts)
                   nv (nth (if (= j (1- n)) 0 (1+ j)) pts)
                   rot (angle v pv)
                   ys (if (> (- (* (- (car pv) (car v)) (- (cadr nv) (cadr v)))
                                (* (- (cadr pv) (cadr v)) (- (car nv) (car v))))
                             0.0)
                        1.0 -1.0))
             (rl:ins (rl:g-angle) (polar v (+ rot (* ys 0.5 pi)) (rl:g-decal)) rot ys)))
         (setq j (1+ j)))

       (if *RL:SUPPRIMER-SOURCE* (foreach e (car P) (entdel e)))
       (setq i (1+ i)))

     ;; --- 5. T : base du bloc sur la derivation, rail principal selon X -------
     (foreach x tlist
       ;; x = (i ext point hoteA hoteB voisin indexHote)
       (setq ab  (angle (nth 2 x) (nth 5 x))         ; sens de la derivation
             rot (+ ab (* 0.5 pi))
             ah  (angle (nth 3 x) (nth 4 x)))        ; sens d'alimentation du rail principal
       (if (caddr (nth (nth 6 x) data))
         (princ "\n  ! T sur un cadre ferme : sens d'alimentation = sens de dessin du cadre."))
       (setq f (< (sin (- ab ah)) 0.0))              ; T = derivation a DROITE
       (if *RL:T-INVERSER* (setq f (not f)))
       (rl:ins (if f *RL:BLOC-T2* *RL:BLOC-T1*) (polar (nth 2 x) ab *RL:RETRAIT-T*) rot 1.0))

     ;; --- 6. Nomenclature ----------------------------------------------------
     (princ (strcat "\n\n========== NOMENCLATURE RAILS - " gam " =========="))
     (princ (strcat "\nTraces traites : " (itoa (length data))))
     (foreach x (rl:g-rails)
       (princ (strcat "\nRails " (rtos (car x) 2 0) " m      : "
                      (itoa (rl:get (rl:nom (cadr x)))))))
     (princ (strcat "\nDecoupes       : " (itoa (length *rl-coupes*))))
     (foreach x (rl:sort *rl-coupes*)
       (princ (strcat "\n    - " (rtos x 2 *RL:DECIMALES*) " m")))
     (foreach x (list (rl:g-alim) (rl:g-clip) (rl:g-embout) (rl:g-angle)
                      *RL:BLOC-T1* *RL:BLOC-T2*)
       (princ (strcat "\n" (rl:nom x) " : " (itoa (rl:get (rl:nom x))))))
     (princ (strcat "\nLongueur totale de rail : " (rtos *rl-total* 2 *RL:DECIMALES*) " m"))
     (if (> *rl-alertes* 0)
       (princ (strcat "\nAlertes : " (itoa *rl-alertes*) " (voir messages ci-dessus)")))
     (princ "\n==================================================")
     (textscr)))

  (command "_.UNDO" "_END")
  (setvar "CMDECHO" oldecho)
  (princ)
)

;;; ===========================================================================
;;; RAILAUTO : trace automatique des cadres a partir du fond de plan
;;; ===========================================================================
;;; On donne une fenetre (zone a traiter). La commande lit TOUT le dessin, y
;;; compris l'interieur des XREF et des blocs, garde les objets dont le calque
;;; ressemble a du mobilier (*RA:CALQUES-MEUBLES*), regroupe les objets qui se
;;; touchent en "meubles", puis dessine un cadre autour de chaque meuble
;;; entierement dans la fenetre, avec le decalage de la gamme.
;;;
;;; Reglages par gamme, mesures sur le fond de plan IND I + PE04 :
;;;   F&L, boucherie : cadre au ras du meuble, cotes arrondies au metre sup.
;;;   cremerie, fruits secs (epicerie) : 0.45 m autour du meuble.
;;; Transformation 2D = (a b c d e f) : x' = a x + b y + c ; y' = d x + e y + f

(setq *RA:REGLAGES*                  ; (gamme decalage ajustement)
  '(("Fl" 0.0 "Sup") ("Cremerie" 0.45 "Non") ("Epicerie" 0.45 "Non")
    ("Boucherie" 0.0 "Sup") ("Standard" 0.0 "Sup")))
(setq *RA:CALQUES-MEUBLES* "*MOBILIER*,*ARNEG*,*GONDOLE*,*MEUBLE*") ; en MAJUSCULES
(setq *RA:REGROUPER*  0.1)   ; objets plus proches que ca = meme meuble (m)
(setq *RA:DETAIL*     0.3)   ; objets plus petits ignores (details, pieds...) (m)
(setq *RA:TAILLE-MINI* 1.0)  ; meubles plus petits (plus grand cote) ignores
(setq *RA:ANGLE*      0.0)   ; angle de la trame du magasin (degres)
(setq *RA:MODE*       "Cadre")

(setq *ra-id* '(1.0 0.0 0.0 0.0 1.0 0.0))

(defun ra:app (m p)
  (list (+ (* (nth 0 m) (car p)) (* (nth 1 m) (cadr p)) (nth 2 m))
        (+ (* (nth 3 m) (car p)) (* (nth 4 m) (cadr p)) (nth 5 m)))
)
;; m1 o m2 (m2 applique en premier)
(defun ra:comp (m1 m2 / a b c d e f)
  (setq a (nth 0 m1) b (nth 1 m1) c (nth 2 m1) d (nth 3 m1) e (nth 4 m1) f (nth 5 m1))
  (list (+ (* a (nth 0 m2)) (* b (nth 3 m2)))
        (+ (* a (nth 1 m2)) (* b (nth 4 m2)))
        (+ (* a (nth 2 m2)) (* b (nth 5 m2)) c)
        (+ (* d (nth 0 m2)) (* e (nth 3 m2)))
        (+ (* d (nth 1 m2)) (* e (nth 4 m2)))
        (+ (* d (nth 2 m2)) (* e (nth 5 m2)) f))
)
(defun ra:rot (a) (list (cos a) (- (sin a)) 0.0 (sin a) (cos a) 0.0))

;; transformation d'une insertion de bloc / xref (vers l'espace parent)
(defun ra:m-insert (ed / ins r sx sy bp co si)
  (setq ins (cdr (assoc 10 ed))
        r   (cond ((cdr (assoc 50 ed))) (0.0))
        sx  (cond ((cdr (assoc 41 ed))) (1.0))
        sy  (cond ((cdr (assoc 42 ed))) (1.0))
        bp  (cdr (assoc 10 (tblsearch "BLOCK" (cdr (assoc 2 ed)))))
        co  (cos r) si (sin r))
  (ra:comp (list (* co sx) (- (* si sy)) (car ins) (* si sx) (* co sy) (cadr ins))
           (list 1.0 0.0 (- (car bp)) 0.0 1.0 (- (cadr bp))))
)

;; points d'une entite (transformes par m) ; les blocs sont parcourus
(defun ra:points (e m / ed typ pts c r)
  (setq ed (entget e) typ (cdr (assoc 0 ed)))
  (cond
    ((= typ "LINE")
     (list (ra:app m (cdr (assoc 10 ed))) (ra:app m (cdr (assoc 11 ed)))))
    ((= typ "LWPOLYLINE")
     (foreach g ed (if (= (car g) 10) (setq pts (cons (ra:app m (cdr g)) pts))))
     pts)
    ((member typ '("CIRCLE" "ARC"))
     (setq c (cdr (assoc 10 ed)) r (cdr (assoc 40 ed)))
     (mapcar '(lambda (a) (ra:app m (polar c a r))) (list 0.0 (* 0.5 pi) pi (* 1.5 pi))))
    ((= typ "INSERT")
     (ra:points-bloc (cdr (assoc 2 ed)) (ra:comp m (ra:m-insert ed))))
    (T nil))
)
(defun ra:points-bloc (nom m / e pts)
  (setq e (entnext (tblobjname "BLOCK" nom)))
  (while (and e (/= (cdr (assoc 0 (entget e))) "ENDBLK"))
    (setq pts (append (ra:points e m) pts)
          e   (entnext e)))
  pts
)

;; boite englobante (x0 y0 x1 y1) d'une liste de points
(defun ra:bb (pts / x0 y0 x1 y1)
  (if pts
    (progn
      (setq x0 (car (car pts)) x1 x0 y0 (cadr (car pts)) y1 y0)
      (foreach p pts
        (setq x0 (min x0 (car p)) x1 (max x1 (car p))
              y0 (min y0 (cadr p)) y1 (max y1 (cadr p))))
      (list x0 y0 x1 y1)))
)

(defun ra:meuble-p (lay) (wcmatch (strcase lay) *RA:CALQUES-MEUBLES*))

;; boites des objets "meuble" contenus dans une entite (xref et blocs parcourus)
(defun ra:boites-ent (e m / ed typ lay b)
  (setq ed (entget e) typ (cdr (assoc 0 ed)) lay (cdr (assoc 8 ed)))
  (cond
    ((= typ "INSERT")
     (if (ra:meuble-p lay)
       (if (setq b (ra:bb (ra:points e m))) (list b))
       (ra:boites-bloc (cdr (assoc 2 ed)) (ra:comp m (ra:m-insert ed)))))
    ((and (member typ '("LINE" "LWPOLYLINE" "CIRCLE" "ARC")) (ra:meuble-p lay))
     (if (setq b (ra:bb (ra:points e m))) (list b)))
    (T nil))
)
(defun ra:boites-bloc (nom m / e res)
  (setq e (entnext (tblobjname "BLOCK" nom)))
  (while (and e (/= (cdr (assoc 0 (entget e))) "ENDBLK"))
    (setq res (append (ra:boites-ent e m) res)
          e   (entnext e)))
  res
)

(defun ra:touche (a b g)
  (and (<= (car b) (+ (caddr a) g)) (<= (car a) (+ (caddr b) g))
       (<= (cadr b) (+ (cadddr a) g)) (<= (cadr a) (+ (cadddr b) g)))
)
(defun ra:union (a b)
  (list (min (car a) (car b)) (min (cadr a) (cadr b))
        (max (caddr a) (caddr b)) (max (cadddr a) (cadddr b)))
)
;; regroupe les objets qui se touchent (a g pres) en meubles.
;; Un meuble = (boite membres). On compare a chaque MEMBRE (et pas seulement a
;; la boite du meuble) pour ne pas avaler les ilots situes dans un "L" de
;; meubles muraux. Renvoie la liste des boites des meubles.
(defun ra:regrouper (boxes g / cl hit rest bb mem ok l)
  (foreach b boxes
    (setq hit nil rest nil)
    (foreach c cl
      (setq ok nil)
      (if (ra:touche (car c) b g)
        (progn
          (setq l (cadr c))
          (while (and l (not ok))
            (if (ra:touche (car l) b g) (setq ok T))
            (setq l (cdr l)))))
      (if ok (setq hit (cons c hit)) (setq rest (cons c rest))))
    (setq bb b mem (list b))
    (foreach c hit (setq bb (ra:union bb (car c)) mem (append (cadr c) mem)))
    (setq cl (cons (list bb mem) rest)))
  (mapcar 'car cl)
)

;; longueur d'axe ajustee : longueur utile (entre coudes) en metres entiers >= 2
(defun ra:ajuste (L retraits mode / u)
  (setq u (- L retraits))
  (cond ((= mode "Sup")    (setq u (if (> (- u (fix u)) 0.01) (1+ (fix u)) (fix (+ u 0.01)))))
        ((= mode "Proche") (setq u (fix (+ u 0.5))))
        (T (setq u nil)))
  (if u (+ (max u 2) retraits) L)
)

;; dessine le trace d'une boite (x0 y0 x1 y1) exprimee dans la trame tournee
(defun ra:tracer (bb dec mode aj / a w h c x0 x1 y0 y1 m)
  (setq a  (rl:rad *RA:ANGLE*)
        x0 (- (car bb) dec)   y0 (- (cadr bb) dec)
        x1 (+ (caddr bb) dec) y1 (+ (cadddr bb) dec)
        c  (list (/ (+ x0 x1) 2.0) (/ (+ y0 y1) 2.0))
        w  (- x1 x0) h (- y1 y0)
        m  (ra:rot a))
  (cond
    ((= mode "Ligne")
     (if (>= w h)
       (setq w (ra:ajuste w 0.0 aj)
             x0 (- (car c) (/ w 2.0)) x1 (+ (car c) (/ w 2.0)) y0 (cadr c) y1 (cadr c))
       (setq h (ra:ajuste h 0.0 aj)
             y0 (- (cadr c) (/ h 2.0)) y1 (+ (cadr c) (/ h 2.0)) x0 (car c) x1 (car c)))
     (rl:pl (mapcar '(lambda (p) (ra:app m p)) (list (list x0 y0) (list x1 y1)))
            nil *RL:CALQUE-SOURCE*))
    (T
     (setq w (ra:ajuste w (* 2.0 *RL:RETRAIT-ANGLE*) aj)
           h (ra:ajuste h (* 2.0 *RL:RETRAIT-ANGLE*) aj)
           x0 (- (car c) (/ w 2.0)) x1 (+ (car c) (/ w 2.0))
           y0 (- (cadr c) (/ h 2.0)) y1 (+ (cadr c) (/ h 2.0)))
     (rl:pl (mapcar '(lambda (p) (ra:app m p))
                    (list (list x0 y0) (list x1 y0) (list x1 y1) (list x0 y1)))
            T *RL:CALQUE-SOURCE*)))
)

(defun c:RAILAUTO (/ *error* oldecho gam reg mode dec aj d p1 p2 zone ss i boxes
                     m0 nb tous)

  (defun *error* (msg)
    (if (not (wcmatch (strcase msg) "*CANCEL*,*QUIT*,*ANNUL*,*ABANDON*"))
      (princ (strcat "\nErreur : " msg)))
    (command "_.UNDO" "_END")
    (if oldecho (setvar "CMDECHO" oldecho))
    (princ)
  )
  (setq oldecho (getvar "CMDECHO"))
  (setvar "CMDECHO" 0)
  (command "_.UNDO" "_BEGIN")

  ;; --- questions ------------------------------------------------------------
  (initget "Fl Cremerie Epicerie Boucherie Standard")
  (setq gam (getkword (strcat "\nGamme [Fl/Cremerie/Epicerie/Boucherie/Standard] <"
                              *RL:GAMME* ">: ")))
  (if gam (setq *RL:GAMME* gam) (setq gam *RL:GAMME*))
  (setq reg (assoc gam *RA:REGLAGES*))
  (initget "Cadre Groupe Ligne")
  (setq mode (getkword (strcat "\nTrace [Cadre(1 par meuble)/Groupe(1 pour la zone)/Ligne] <"
                               *RA:MODE* ">: ")))
  (if mode (setq *RA:MODE* mode) (setq mode *RA:MODE*))
  (setq dec (getdist (strcat "\nEspace autour des meubles (m) <" (rtos (cadr reg) 2 3) ">: ")))
  (if (null dec) (setq dec (cadr reg)))
  (initget "Non Sup Proche")
  (setq aj (getkword (strcat "\nAjuster les cotes au metre (pas de decoupe) [Non/Sup/Proche] <"
                             (caddr reg) ">: ")))
  (if (null aj) (setq aj (caddr reg)))
  (setq *RA:REGLAGES* (subst (list gam dec aj) reg *RA:REGLAGES*))
  (setq *RL:CALQUE-SOURCE* (rl:ask "\nCalque du trace" *RL:CALQUE-SOURCE*))
  (rl:mk-layer *RL:CALQUE-SOURCE*)
  (setq p1 (getpoint "\nZone a traiter - premier coin : "))
  (setq p2 (if p1 (getcorner p1 "\nCoin oppose : ")))

  (if (and p1 p2)
    (progn
      ;; tout est calcule dans la trame du magasin (tournee de -ANGLE)
      (setq m0   (ra:rot (- (rl:rad *RA:ANGLE*)))
            zone (ra:bb (mapcar '(lambda (p) (ra:app m0 p))
                                (list p1 p2 (list (car p1) (cadr p2)) (list (car p2) (cadr p1))))))
      (princ "\nLecture du fond de plan (xref compris)...")
      (setq ss (ssget "_X" (list (cons 410 (getvar "CTAB")))) i 0)
      (while (and ss (< i (sslength ss)))
        (foreach b (ra:boites-ent (ssname ss i) m0)
          (if (and (>= (car b) (car zone)) (>= (cadr b) (cadr zone))
                   (<= (caddr b) (caddr zone)) (<= (cadddr b) (cadddr zone))
                   (>= (max (- (caddr b) (car b)) (- (cadddr b) (cadr b))) *RA:DETAIL*))
            (setq boxes (cons b boxes))))
        (setq i (1+ i)))
      (princ (strcat " " (itoa (length boxes)) " objets de mobilier."))
      (setq boxes (ra:regrouper boxes *RA:REGROUPER*) nb 0)
      (cond
        ((null boxes) (princ "\nAucun meuble trouve (verifiez *RA:CALQUES-MEUBLES*)."))
        ((= mode "Groupe")
         (setq tous (car boxes))
         (foreach b (cdr boxes) (setq tous (ra:union tous b)))
         (ra:tracer tous dec mode aj)
         (setq nb 1))
        (T
         (foreach b boxes
           (if (>= (max (- (caddr b) (car b)) (- (cadddr b) (cadr b))) *RA:TAILLE-MINI*)
             (progn (ra:tracer b dec mode aj) (setq nb (1+ nb)))))))
      (princ (strcat "\n" (itoa nb) " trace(s) dessine(s) sur \"" *RL:CALQUE-SOURCE*
                     "\". Supprimez / modifiez ce qui ne va pas, puis lancez RAILS."))))

  (command "_.UNDO" "_END")
  (setvar "CMDECHO" oldecho)
  (princ)
)

(princ "\nRAILS.LSP charge : RAILAUTO = trace depuis le fond de plan, RAILS = installation.")
(princ)
