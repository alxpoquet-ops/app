;;; ===========================================================================
;;; RAILS.LSP  -  Calepinage automatique des cadres lumiere (rails)
;;; Compatible AutoCAD LT 2024 / AutoCAD 2024   -   dessin en METRES
;;;
;;; IMPORTANT : AutoCAD LT n'accepte PAS les fonctions ActiveX (vl-load-com,
;;; vla-*, vlax-*, vlr-*). Ce fichier n'utilise que de l'AutoLISP "pur"
;;; (entget / entmake / ssget), il marche en LT comme en version complete.
;;;
;;; Chargement : APPLOAD -> RAILS.lsp   (ou glisser-deposer dans le dessin)
;;; Commande   : RAILS
;;;
;;; Principe : on dessine le trace des cadres (polylignes / lignes, rectangles
;;; fermes ou non) sur un calque "trace", en AXE de rail (coins = coins d'axe).
;;; La commande demande : calque du trace, gamme, calque de destination, puis :
;;;   - remplit chaque cote avec les blocs RAIL 3M / RAIL 2M en evitant les
;;;     coupes de moins de 1 m ; le rail coupe est pose EN BOUT de cote ;
;;;   - rail coupe : dessine (comme un rail eclate) + bloc Danger
;;;     + texte "Rail de 1.5m" ;
;;;   - pose le coude de la gamme a chaque angle ;
;;;   - demande ou est le tableau electrique (clic sur le tableau ou sur un
;;;     point dans sa direction, ou direction Haut/Bas/Gauche/Droite feuille) ;
;;;   - lignes / polylignes ouvertes : ALIMENTATION au bout cote tableau,
;;;     EMBOUT a l'autre bout ; une derivation (T) est alimentee par son T ;
;;;     le sens de dessin n'a pas d'importance, il est recalcule ;
;;;   - des lignes qui se touchent bout a bout sont reunies (coude pose) ;
;;;   - pose un T quand un trace arrive au milieu d'un autre :
;;;       T1 = la derivation part a GAUCHE du sens d'alimentation,
;;;       T2 = la derivation part a DROITE ;
;;;   - pose une jonction entre deux rails ;
;;;   - affiche la nomenclature (quantites) dans la ligne de commande.
;;; Tout est mis sur UN calque, couleur DUPLAN (selon calque).
;;;
;;; Les blocs sont ceux des plans PE02 / PE04 (legende). S'ils manquent dans
;;; le dessin, un symbole provisoire du meme nom est cree.
;;; ===========================================================================

;;; ---------------------------------------------------------------------------
;;; PARAMETRES
;;; ---------------------------------------------------------------------------
(setq *RL:CALQUE-SOURCE*    "TRACE_RAIL")   ; calque du trace
(setq *RL:CALQUE-DEST*      "RAILS")        ; calque ou tout est pose
(setq *RL:GAMME*            "Fl")           ; gamme proposee

;;; Gammes : (mot-cle bloc-coude decalage-coude embout T1 T2)
;;;  decalage-coude = distance entre le coin d'axe et le point de base du bloc
;;;  (0 pour "angle fl" / "L BOUCHERIE", 0.063 pour cremerie / epicerie).
(setq *RL:GAMMES*
  '(("Fl"        "angle fl"       0.0   "ferm f et l"      "epicerie T1" "epicerie T2")
    ("Cremerie"  "cremerie angle" 0.063 "cremerie embout"  "epicerie T1" "epicerie T2")
    ("Fs"        "epicerie angle" 0.063 "embout alim"      "epicerie T1" "epicerie T2")
    ("Boucherie" "L BOUCHERIE"    0.0   "EMBOUT BOUCHERIE" "epicerie T1" "epicerie T2")))

;;; Blocs communs a toutes les gammes
;;;  rails : point de base au debut du rail, sur l'axe, rail selon +X
(setq *RL:BLOCS-RAIL*  '((3.0 . "RAIL 3M BOUCHERIE") (2.0 . "RAIL 2M BOUCHERIE")))
(setq *RL:BLOC-CLIP*   "jonction f et l")
(setq *RL:BLOC-ALIM*   "ALIM BOUCHERIE")   ; alimentation, au bout cote tableau
(setq *RL:BLOC-DANGER* "Danger")
(setq *RL:ECHELLE-DANGER* 0.0007)

(setq *RL:LONGUEURS*        '(3.0 2.0)) ; rails standard, du plus grand au plus petit
(setq *RL:COUPE-MINI*       1.0)    ; on evite les rails coupes plus courts que ca
(setq *RL:SEUIL-ATTENTION*  99.0)   ; toute decoupe (ni 3 m ni 2 m) : Danger + texte
(setq *RL:RESTE-IGNORE*     0.005)  ; reste plus petit que ca = ignore (5 mm)

;;; Place prise par les pieces (mesuree sur les plans)
(setq *RL:RETRAIT-ANGLE*    0.063)  ; coude : sur chaque branche, depuis le coin d'axe
(setq *RL:RETRAIT-T*        0.06)   ; T : de chaque cote sur le rail principal + sur la branche
(setq *RL:RETRAIT-BOUCHON*  0.0)    ; embout
(setq *RL:RETRAIT-ALIM*     0.0)    ; alimentation
(setq *RL:RETRAIT-CLIP*     0.0)    ; jonction entre 2 rails
(setq *RL:T-INVERSER*       nil)    ; T = inverse le choix T1 / T2 (voir plus bas)

;;; Dessin
(setq *RL:LARGEUR-RAIL*     0.04)   ; largeur du rail coupe dessine
(setq *RL:HAUTEUR-TEXTE*    0.10)   ; texte "Rail de ..."
(setq *RL:ANGLE-LECTURE*    90.0)   ; sens de lecture des textes dans l'objet (degres)
                                    ; 90 = fenetres PE02 / PE04 tournees de 270 degres
(setq *RL:DECIMALES*        2)      ; Rail de 1.15m
(setq *RL:ECHELLE-BLOCS*    1.0)
(setq *RL:SUPPRIMER-SOURCE* nil)    ; T = efface le trace d'origine
(setq *RL:TOL*              0.0005) ; tolerance geometrique (0,5 mm)

;;; Regle de calepinage d'un cote (le rail coupe est toujours pose EN BOUT) :
;;;   1. combinaison 3 m / 2 m sans coupe, ou avec une coupe entre COUPE-MINI
;;;      et 2 m, avec le plus possible de 3 m ;   ex : 3,15 -> 2 + 1,15
;;;                                                   6,55 -> 3 + 2 + 1,55
;;;   2. sinon une coupe jusqu'a 3 m autorisee ;    ex : 2,30 -> coupe 2,30
;;;   3. sinon le plus de grands rails possible, le reste coupe.

;;; ---------------------------------------------------------------------------
;;; Outils generaux
;;; ---------------------------------------------------------------------------
(defun rl:2d (p) (list (car p) (cadr p)))
(defun rl:3d (p) (list (car p) (cadr p) 0.0))
(defun rl:rad (d) (* pi (/ d 180.0)))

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

;; produit vectoriel (b-a) x (c-b)
(defun rl:cross (a b c)
  (- (* (- (car b) (car a)) (- (cadr c) (cadr b)))
     (* (- (cadr b) (cadr a)) (- (car c) (car b))))
)
;; produit scalaire (b-a) . (c-b)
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
(defun rl:g-embout() (nth 3 *rl-g*))
(defun rl:g-t1    () (nth 4 *rl-g*))
(defun rl:g-t2    () (nth 5 *rl-g*))
(defun rl:g-clip  () *RL:BLOC-CLIP*)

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

(defun rl:bl-line (p q)
  (list '(0 . "LINE") '(8 . "0") '(62 . 0) (cons 10 (rl:3d p)) (cons 11 (rl:3d q)))
)

(defun rl:def-bloc (nm ents)
  (if (not (tblsearch "BLOCK" nm))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 nm) '(70 . 0) '(10 0.0 0.0 0.0)))
      (foreach e ents (entmake e))
      (entmake '((0 . "ENDBLK")))
      (princ (strcat "\n  Bloc \"" nm "\" absent : symbole provisoire cree."))))
)

;; symboles provisoires, memes points de base que les blocs du plan PE02
(defun rl:blocs-provisoires (/ a d)
  (setq a 0.063 d (rl:g-decal))
  (rl:def-bloc (rl:g-clip)
    (list (rl:bl-line '(-0.037 -0.017) '(0.037 -0.017))
          (rl:bl-line '(0.037 -0.017) '(0.037 0.017))
          (rl:bl-line '(0.037 0.017) '(-0.037 0.017))
          (rl:bl-line '(-0.037 0.017) '(-0.037 -0.017))))
  (rl:def-bloc (rl:g-embout)
    (list (rl:bl-line '(-0.037 -0.017) '(0.0 -0.017))
          (rl:bl-line '(0.0 -0.017) '(0.0 0.017))
          (rl:bl-line '(0.0 0.017) '(-0.037 0.017))))
  (rl:def-bloc (rl:g-angle)
    (list (rl:bl-line (list a (- d)) (list 0.0 (- d)))
          (rl:bl-line (list 0.0 (- d)) (list 0.0 (- a d)))))
  (foreach nm (list (rl:g-t1) (rl:g-t2))
    (rl:def-bloc nm
      (list (rl:bl-line '(-0.06 0.06) '(0.06 0.06))
            (rl:bl-line '(0.0 0.06) '(0.0 0.0)))))
  (foreach x *RL:BLOCS-RAIL*
    (rl:def-bloc (cdr x)
      (list (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") '(8 . "0") '(62 . 0)
                  '(100 . "AcDbPolyline") '(90 . 4) '(70 . 1)
                  (list 10 0.0 -0.02) (list 10 (car x) -0.02)
                  (list 10 (car x) 0.02) (list 10 0.0 0.02))
            (list '(0 . "TEXT") '(8 . "0") '(62 . 0) '(10 0.0 0.05 0.0) '(40 . 0.08)
                  (cons 1 (strcat (rtos (car x) 2 0) "m"))))))
  (rl:def-bloc *RL:BLOC-ALIM*
    (list (rl:bl-line '(0.0 -0.12) '(-0.086 -0.12))
          (rl:bl-line '(-0.086 -0.12) '(-0.086 0.12))
          (rl:bl-line '(-0.086 0.12) '(0.0 0.12))
          (rl:bl-line '(0.0 0.12) '(0.0 -0.12))))
  ;; triangle de 300 unites de haut (echelle 0.0007 -> 0.21 m)
  (rl:def-bloc *RL:BLOC-DANGER*
    (list (rl:bl-line '(-165.0 0.0) '(165.0 0.0))
          (rl:bl-line '(165.0 0.0) '(0.0 291.0))
          (rl:bl-line '(0.0 291.0) '(-165.0 0.0))
          (rl:bl-line '(0.0 220.0) '(0.0 90.0))
          (rl:bl-line '(0.0 60.0) '(0.0 40.0))))
)

;; insertion de bloc ; ys = 1.0 ou -1.0 (miroir) ; couleur DUPLAN
(defun rl:ins (nm pt rot ys)
  (rl:ins-ech nm pt rot ys *RL:ECHELLE-BLOCS*)
)
(defun rl:ins-ech (nm pt rot ys s)
  (entmake (list '(0 . "INSERT") (cons 2 nm) (cons 8 *rl-lay*)
                 (cons 10 (rl:3d pt))
                 (cons 41 s) (cons 42 (* ys s)) (cons 43 s)
                 (cons 50 rot)))
  (rl:inc nm)
)

;; polyligne (liste de points), fermee ou non, largeur 0
(defun rl:pl (pts ferme / l)
  (setq l (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 *rl-lay*)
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

;; rail coupe dessine comme un rail eclate (contour + axe)
;; + bloc Danger et texte "Rail de x.xxm" sous le symbole (sens feuille)
(defun rl:rail-coupe (p1 p2 len attention / ang n w lec bas m pd pt)
  (setq ang (angle p1 p2) n (+ ang (* 0.5 pi)) w (/ *RL:LARGEUR-RAIL* 2.0))
  (rl:pl (list (polar p1 n (- w)) (polar p2 n (- w)) (polar p2 n w) (polar p1 n w)) T)
  (rl:pl (list p1 p2) nil)
  (if attention
    (progn
      (setq lec (rl:rad *RL:ANGLE-LECTURE*)
            bas (- lec (* 0.5 pi))                   ; "bas" de la feuille
            m   (polar p1 ang (/ (distance p1 p2) 2.0))
            pd  (polar m bas 0.085)
            pt  (polar pd bas 0.085))
      (rl:ins-ech *RL:BLOC-DANGER* pd lec 1.0 *RL:ECHELLE-DANGER*)
      (entmake (list '(0 . "TEXT") (cons 8 *rl-lay*)
                     (cons 10 (rl:3d pt)) (cons 11 (rl:3d pt))
                     (cons 40 *RL:HAUTEUR-TEXTE*)
                     (cons 1 (strcat "Rail de " (rtos len 2 *RL:DECIMALES*) "m"))
                     (cons 50 lec) '(72 . 1) '(73 . 2)))))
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
  (list pts closed)
)

;; liste des segments ((a b) ...)
(defun rl:segs (pts closed / s i n)
  (setq n (length pts) i 0)
  (while (< i (1- n))
    (setq s (cons (list (nth i pts) (nth (1+ i) pts)) s) i (1+ i)))
  (if (and closed (> n 2)) (setq s (cons (list (last pts) (car pts)) s)))
  (reverse s)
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
;;; Calepinage
;;; ---------------------------------------------------------------------------
(defun rl:retrait (ty)
  (cond ((= ty 'ANGLE) *RL:RETRAIT-ANGLE*)
        ((member ty '(TB TH)) *RL:RETRAIT-T*)
        ((= ty 'ALIM) *RL:RETRAIT-ALIM*)
        (T *RL:RETRAIT-BOUCHON*))
)

;; Cherche une combinaison de rails standard pour la longueur u.
;; Renvoie (n1 n2 ... reste) avec le plus possible de grands rails, ou nil.
(defun rl:cherche (lens u ok / n res)
  (if (null lens)
    (if (apply ok (list u)) (list u))
    (progn
      (setq n (fix (/ (+ u *RL:TOL*) (car lens))))
      (while (and (>= n 0) (null res))
        (if (setq res (rl:cherche (cdr lens) (- u (* n (car lens))) ok))
          (setq res (cons n res)))
        (setq n (1- n)))
      res))
)

(defun rl:combinaison (u / mini maxi r)
  (setq mini (last *RL:LONGUEURS*) maxi (car *RL:LONGUEURS*))
  (cond
    ((setq r (rl:cherche *RL:LONGUEURS* u
               (list 'lambda '(x)
                 (list 'or (list '< '(abs x) *RL:RESTE-IGNORE*)
                       (list 'and (list '>= 'x *RL:COUPE-MINI*)
                                  (list '< 'x (- mini *RL:TOL*)))))))
     r)
    ((setq r (rl:cherche *RL:LONGUEURS* u
               (list 'lambda '(x)
                 (list 'and (list '>= 'x *RL:COUPE-MINI*)
                            (list '<= 'x (+ maxi *RL:TOL*))))))
     r)
    (T (rl:cherche *RL:LONGUEURS* u
         (list 'lambda '(x) (list '> 'x (- *RL:TOL*))))))
)

;; pose un rail de longueur len a la position pos sur l'axe (a, ang)
(defun rl:rail (a ang pos len coupe premier / p1 p2)
  (setq p1 (polar a ang pos)
        p2 (polar a ang (+ pos len)))
  (if (not premier)
    (rl:ins (rl:g-clip) (polar a ang (- pos (/ *RL:RETRAIT-CLIP* 2.0))) ang 1.0))
  (if coupe
    (progn
      (rl:rail-coupe p1 p2 len (< len (- *RL:SEUIL-ATTENTION* *RL:TOL*)))
      (setq *rl-coupes* (cons len *rl-coupes*)))
    ;; bloc rail, retourne si besoin pour que son texte se lise
    (if (rl:lisible ang)
      (rl:ins (cdr (assoc len *RL:BLOCS-RAIL*)) p1 ang 1.0)
      (rl:ins (cdr (assoc len *RL:BLOCS-RAIL*)) p2 (+ ang pi) 1.0)))
  (setq *rl-total* (+ *rl-total* len))
)

;; remplit le troncon a->b ; ta / tb = type d'extremite (CAP ANGLE TB TH)
(defun rl:troncon (a b ta tb / ang d u pos premier combi L n)
  (setq ang (angle a b) d (distance a b)
        u (- d (rl:retrait ta) (rl:retrait tb))
        pos (rl:retrait ta) premier T)
  (if (= ta 'CAP) (rl:ins (rl:g-embout) a (+ ang pi) 1.0))
  (if (= ta 'ALIM) (rl:ins *RL:BLOC-ALIM* a ang 1.0))   ; corps du bloc vers l'exterieur
  (if (= tb 'CAP) (rl:ins (rl:g-embout) b ang 1.0))
  (if (<= u *RL:RESTE-IGNORE*)
    (progn
      (princ (strcat "\n  ! Troncon trop court (" (rtos d 2 3) ") - aucun rail pose."))
      (setq *rl-alertes* (1+ *rl-alertes*)))
    (progn
      (setq combi (rl:combinaison u))
      (foreach L *RL:LONGUEURS*
        (setq n (car combi) combi (cdr combi))
        (repeat n
          (if (not premier) (setq pos (+ pos *RL:RETRAIT-CLIP*)))
          (rl:rail a ang pos L nil premier)
          (setq pos (+ pos L) premier nil)))
      ;; rail coupe en bout
      (setq u (- d (rl:retrait tb) pos (if premier 0.0 *RL:RETRAIT-CLIP*)))
      (if (> u *RL:RESTE-IGNORE*)
        (progn
          (if (< u *RL:COUPE-MINI*)
            (progn
              (princ (strcat "\n  ! Rail coupe court : " (rtos u 2 3) " m"))
              (setq *rl-alertes* (1+ *rl-alertes*))))
          (if (not premier) (setq pos (+ pos *RL:RETRAIT-CLIP*)))
          (rl:rail a ang pos u T premier)))))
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
(defun rl:fusion (data / chg A B pts c res)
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
            (setq data (cons (list (append (car A) (car B)) (car c)
                                   (and (cadr c) (> (length (car c)) 2)))
                             (reverse res))))))))
  data
)

;; detection des T
;; renvoie (tlist brk) :
;;  tlist : (indexP extremite point pointHoteA pointHoteB pointVoisin indexHote)
;;  brk   : (indexHote indexSegment distance)
(defun rl:detect-t (data / i j k P Q pts pe nb found tt sg tlist brk ext)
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

;; oriente chaque trace ouvert dans le sens de l'alimentation et renvoie
;; la liste des index dont le debut recoit le bloc ALIMENTATION
(defun rl:orienter (data tlist / i res ts te P new alim)
  (setq i 0)
  (foreach P data
    (if (caddr P)
      (setq new (cons P new))
      (progn
        (setq ts (rl:a-un-t i 0 tlist) te (rl:a-un-t i 1 tlist))
        (cond
          ((and ts te) (setq new (cons P new)))          ; entre deux T : inchange
          (ts (setq new (cons P new)))                   ; alimente par le T du debut
          (te (setq new (cons (list (car P) (reverse (cadr P)) nil) new)))
          ((null *rl-tab*) (setq new (cons P new)))      ; pas de tableau : 2 embouts
          (T
           (if (>= (rl:score (car (cadr P))) (rl:score (last (cadr P))))
             (setq new (cons P new))
             (setq new (cons (list (car P) (reverse (cadr P)) nil) new)))
           (setq alim (cons i alim))))))
    (setq i (1+ i)))
  (list (reverse new) alim)
)

;;; ---------------------------------------------------------------------------
;;; Commande principale
;;; ---------------------------------------------------------------------------
(defun c:RAILS (/ *error* oldecho src lay gam tab ss i e r c data tlist brk alim P
                  pts closed segs n sg ta tb bl p0 t0 p1 x f k j
                  v pv nv ys rot ab ah lec)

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
  (initget "Fl Cremerie Fs Boucherie")
  (setq gam (getkword (strcat "\nGamme [Fl/Cremerie/Fs(fruits secs)/Boucherie] <" *RL:GAMME* ">: ")))
  (if (not gam) (setq gam *RL:GAMME*))
  (setq lay (rl:ask "\nCalque de destination des rails" *RL:CALQUE-DEST*))
  (initget "Haut Bas Gauche Droite Aucun")
  (setq tab (getpoint "\nCliquez le tableau electrique (ou un point dans sa direction) ou [Haut/Bas/Gauche/Droite/Aucun] <Aucun>: "))
  (setq lec (rl:rad *RL:ANGLE-LECTURE*))         ; direction "droite" de la feuille
  (setq *rl-tab*
    (cond ((= tab "Droite") lec)
          ((= tab "Gauche") (+ lec pi))
          ((= tab "Haut")   (+ lec (* 0.5 pi)))
          ((= tab "Bas")    (- lec (* 0.5 pi)))
          ((listp tab) (if tab (rl:2d tab)))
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
             (setq data (cons (list (list e) (car c) (and (cadr c) (> (length (car c)) 2)))
                              data)))))
       (setq i (1+ i)))
     (setq data (rl:fusion (reverse data)))

     ;; --- 3. Sens d'alimentation puis detection des T -------------------------
     (setq r    (rl:orienter data (car (rl:detect-t data)))
           data (car r)
           alim (cadr r)
           r    (rl:detect-t data)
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
         (setq bl (rl:sort bl) p0 (car sg) t0 ta)
         (foreach x bl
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
             (rl:ins (rl:g-angle)
                     (polar v (+ rot (* ys 0.5 pi)) (rl:g-decal))
                     rot ys)))
         (setq j (1+ j)))

       (if *RL:SUPPRIMER-SOURCE* (foreach e (car P) (entdel e)))
       (setq i (1+ i)))

     ;; --- 5. T : base du bloc sur la branche, rail principal selon X ----------
     (foreach x tlist
       ;; x = (i ext point hoteA hoteB voisin indexHote)
       (setq ab  (angle (nth 2 x) (nth 5 x))        ; sens de la derivation
             rot (+ ab (* 0.5 pi))
             ah  (angle (nth 3 x) (nth 4 x)))       ; sens d'alimentation du rail principal
       (if (caddr (nth (nth 6 x) data))
         (princ "\n  ! T sur un cadre ferme : sens d'alimentation = sens de dessin du cadre."))
       ;; f = T si la derivation part a DROITE du sens d'alimentation
       (setq f (< (sin (- ab ah)) 0.0))
       (if *RL:T-INVERSER* (setq f (not f)))
       (rl:ins (if f (rl:g-t2) (rl:g-t1))
               (polar (nth 2 x) ab *RL:RETRAIT-T*) rot 1.0))

     ;; --- 6. Nomenclature ----------------------------------------------------
     (princ (strcat "\n\n========== NOMENCLATURE RAILS - " gam " =========="))
     (princ (strcat "\nTraces traites : " (itoa (length data))))
     (foreach L *RL:BLOCS-RAIL*
       (princ (strcat "\nRails " (rtos (car L) 2 0) " m      : " (itoa (rl:get (cdr L))))))
     (princ (strcat "\nDecoupes       : " (itoa (length *rl-coupes*))))
     (foreach x (rl:sort *rl-coupes*)
       (princ (strcat "\n    - " (rtos x 2 *RL:DECIMALES*) " m"
                      (if (< x *RL:COUPE-MINI*) "  (< coupe mini !)" ""))))
     (foreach x (list *RL:BLOC-ALIM* (rl:g-clip) (rl:g-embout) (rl:g-angle) (rl:g-t1) (rl:g-t2))
       (princ (strcat "\n" x " : " (itoa (rl:get x)))))
     (princ (strcat "\nLongueur totale de rail : " (rtos *rl-total* 2 *RL:DECIMALES*) " m"))
     (if (> *rl-alertes* 0)
       (princ (strcat "\nAlertes : " (itoa *rl-alertes*) " (voir messages ci-dessus)")))
     (princ "\n==================================================")
     (textscr)))

  (command "_.UNDO" "_END")
  (setvar "CMDECHO" oldecho)
  (princ)
)

(princ "\nRAILS.LSP charge. Tapez RAILS pour lancer le calepinage.")
(princ)
