;;; ===========================================================================
;;; RAILS.LSP  -  Calepinage automatique de rails sur des polylignes
;;; Compatible AutoCAD LT 2024 / AutoCAD 2024
;;;
;;; IMPORTANT : AutoCAD LT n'accepte PAS les fonctions ActiveX (vl-load-com,
;;; vla-*, vlax-*, vlr-*). Ce fichier n'utilise que de l'AutoLISP "pur"
;;; (entget / entmake / ssget), donc il fonctionne en LT comme en version complete.
;;;
;;; Chargement : APPLOAD -> RAILS.lsp   (ou glisser-deposer le fichier dans le dessin)
;;; Commande   : RAILS        (dessin en metres)
;;;
;;; Ce que fait la commande :
;;;   1. Demande le calque des polylignes a traiter, puis le calque de destination.
;;;   2. Pour chaque polyligne (ou ligne) du calque source :
;;;        - remplit chaque troncon droit avec des rails de 3 m et 2 m en
;;;          evitant les petites coupes ; le rail coupe est pose en bout
;;;          (longueur ecrite au-dessus, en rouge) ;
;;;        - pose un RELIEUR (clip) entre deux rails qui se suivent ;
;;;        - pose un bloc ANGLE a chaque changement de direction ;
;;;        - pose un T gauche ou droit quand l'extremite d'une polyligne arrive
;;;          sur une autre ;
;;;        - pose un BOUCHON aux extremites libres.
;;;   3. Affiche une nomenclature (quantites) dans la ligne de commande.
;;;
;;; Si les blocs CLIP / BOUCHON / ANGLE / T n'existent pas dans le dessin,
;;; un symbole provisoire est cree. Remplacez-le par vos vrais blocs
;;; (meme nom) : point d'insertion et orientation decrits plus bas.
;;; ===========================================================================

;;; ---------------------------------------------------------------------------
;;; PARAMETRES  (a adapter - dessin en METRES)
;;; ---------------------------------------------------------------------------
(setq *RL:CALQUE-SOURCE*    "TRACE_RAIL")   ; calque propose par defaut
(setq *RL:CALQUE-DEST*      "RAILS")        ; calque de destination par defaut
(setq *RL:LONGUEURS*        '(3.0 2.0))     ; rails standard, du plus grand au plus petit
(setq *RL:COUPE-MINI*       0.50)   ; on evite les rails coupes plus courts que ca
(setq *RL:RESTE-IGNORE*     0.005)  ; reste plus petit que ca = ignore (5 mm)
(setq *RL:RETRAIT-ANGLE*    0.0)    ; longueur prise par le coude sur chaque branche
(setq *RL:RETRAIT-T*        0.0)    ; longueur prise par le T de chaque cote du point
(setq *RL:RETRAIT-BOUCHON*  0.0)    ; longueur prise par le bouchon
(setq *RL:RETRAIT-CLIP*     0.0)    ; jeu / longueur prise par un relieur entre 2 rails
(setq *RL:LARGEUR-RAIL*     0.0)    ; largeur de polyligne pour dessiner le rail (0 = trait fin)
(setq *RL:COULEUR-COUPE*    1)      ; couleur des rails coupes + cotes (1 = rouge)
(setq *RL:HAUTEUR-TEXTE*    0.10)   ; hauteur du texte de cote
(setq *RL:DECALAGE-TEXTE*   0.06)   ; distance texte / rail
(setq *RL:DECIMALES*        3)      ; 3 decimales = precision au mm
(setq *RL:SUFFIXE-TEXTE*    " m")   ; texte ajoute apres la longueur
(setq *RL:ECHELLE-BLOCS*    1.0)    ; echelle d'insertion des blocs
(setq *RL:TAILLE-SYMBOLE*   0.10)   ; taille des symboles provisoires
(setq *RL:SUPPRIMER-SOURCE* nil)    ; T = efface les polylignes d'origine
(setq *RL:TOL*              0.0005) ; tolerance geometrique (0,5 mm)

;;; Regle de calepinage d'un troncon (le rail coupe est toujours pose EN BOUT) :
;;;   1. combinaison 3 m / 2 m sans coupe, ou avec une coupe entre COUPE-MINI
;;;      et 2 m (le plus possible de 3 m) ;      ex : 3,15 -> 2 + 1,15
;;;   2. sinon une coupe jusqu'a 3 m autorisee ; ex : 2,30 -> coupe 2,30
;;;   3. sinon 3 m puis 2 m puis le reste (regle simple).

;;; Noms des blocs.  Convention pour vos vrais blocs :
;;;   CLIP    : centre sur le point de jonction, axe du rail = X
;;;   BOUCHON : point d'insertion = bout du rail, +X pointe vers l'exterieur
;;;   ANGLE   : point d'insertion = sommet, rail arrivant selon +X,
;;;             rail repartant vers +Y (tourne a gauche ; miroir auto a droite)
;;;   T       : point d'insertion = intersection, rail principal selon +X,
;;;             T_GAUCHE : branche vers +Y ; T_DROIT : branche vers -Y
(setq *RL:BLOC-CLIP*    "RAIL_CLIP")
(setq *RL:BLOC-BOUCHON* "RAIL_BOUCHON")
(setq *RL:BLOC-ANGLE*   "RAIL_ANGLE")
(setq *RL:BLOC-T-GAUCHE* "RAIL_T_GAUCHE") ; branche a gauche du rail principal
(setq *RL:BLOC-T-DROIT*  "RAIL_T_DROIT")  ; branche a droite du rail principal

;;; ---------------------------------------------------------------------------
;;; Outils generaux
;;; ---------------------------------------------------------------------------
(defun rl:2d (p) (list (car p) (cadr p)))
(defun rl:3d (p) (list (car p) (cadr p) 0.0))

(defun rl:ask (msg def / r)
  (setq r (getstring T (strcat msg " <" def ">: ")))
  (if (= r "") def r)
)

(defun rl:remove-nth (i lst / r k)
  (setq k 0)
  (foreach x lst
    (if (/= k i) (setq r (cons x r)))
    (setq k (1+ k))
  )
  (reverse r)
)

(defun rl:insert-sorted (x l)
  (cond ((null l) (list x))
        ((<= x (car l)) (cons x l))
        (T (cons (car l) (rl:insert-sorted x (cdr l))))
  )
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
;; a, b, c alignes et dans le meme sens (b est un sommet inutile)
(defun rl:colin (a b c)
  (and (< (abs (rl:cross a b c)) (* 1e-6 (distance a b) (distance b c)))
       (> (rl:dot a b c) 0.0))
)

;; compteur de quantites
(defun rl:inc (k / a)
  (if (setq a (assoc k *rl-cnt*))
    (setq *rl-cnt* (subst (cons k (1+ (cdr a))) a *rl-cnt*))
    (setq *rl-cnt* (cons (cons k 1) *rl-cnt*))
  )
)
(defun rl:get (k / a)
  (if (setq a (assoc k *rl-cnt*)) (cdr a) 0)
)

;;; ---------------------------------------------------------------------------
;;; Creation d'objets (entmake = compatible LT)
;;; ---------------------------------------------------------------------------
(defun rl:mk-layer (nm)
  (if (not (tblsearch "LAYER" nm))
    (entmake (list '(0 . "LAYER")
                   '(100 . "AcDbSymbolTableRecord")
                   '(100 . "AcDbLayerTableRecord")
                   (cons 2 nm) '(70 . 0) '(62 . 7) '(6 . "Continuous")))
  )
)

(defun rl:bl-line (p q)
  (list '(0 . "LINE") '(8 . "0") (cons 10 (rl:3d p)) (cons 11 (rl:3d q)))
)

(defun rl:def-bloc (nm ents)
  (if (not (tblsearch "BLOCK" nm))
    (progn
      (entmake (list '(0 . "BLOCK") (cons 2 nm) '(70 . 0) '(10 0.0 0.0 0.0)))
      (foreach e ents (entmake e))
      (entmake '((0 . "ENDBLK")))
      (princ (strcat "\n  Bloc \"" nm "\" absent : symbole provisoire cree."))
    )
  )
)

(defun rl:blocs-provisoires (/ s)
  (setq s *RL:TAILLE-SYMBOLE*)
  (rl:def-bloc *RL:BLOC-CLIP*
    (list (list '(0 . "CIRCLE") '(8 . "0") '(10 0.0 0.0 0.0) (cons 40 (* 0.3 s)))))
  (rl:def-bloc *RL:BLOC-BOUCHON*
    (list (rl:bl-line (list 0.0 (* -0.4 s)) (list (* 0.25 s) (* -0.4 s)))
          (rl:bl-line (list (* 0.25 s) (* -0.4 s)) (list (* 0.25 s) (* 0.4 s)))
          (rl:bl-line (list (* 0.25 s) (* 0.4 s)) (list 0.0 (* 0.4 s)))
          (rl:bl-line (list 0.0 (* 0.4 s)) (list 0.0 (* -0.4 s)))))
  (rl:def-bloc *RL:BLOC-ANGLE*
    (list (rl:bl-line (list (- s) 0.0) (list 0.0 0.0))
          (rl:bl-line (list 0.0 0.0) (list 0.0 s))))
  (rl:def-bloc *RL:BLOC-T-GAUCHE*
    (list (rl:bl-line (list (- s) 0.0) (list s 0.0))
          (rl:bl-line (list 0.0 0.0) (list 0.0 s))))
  (rl:def-bloc *RL:BLOC-T-DROIT*
    (list (rl:bl-line (list (- s) 0.0) (list s 0.0))
          (rl:bl-line (list 0.0 0.0) (list 0.0 (- s)))))
)

;; insertion de bloc ; ys = 1.0 ou -1.0 (miroir)
(defun rl:ins (nm pt rot ys / s)
  (setq s *RL:ECHELLE-BLOCS*)
  (entmake (list '(0 . "INSERT") (cons 2 nm) (cons 8 *rl-lay*)
                 (cons 10 (rl:3d pt))
                 (cons 41 s) (cons 42 (* ys s)) (cons 43 s)
                 (cons 50 rot)))
  (rl:inc nm)
)

;; rail dessine en polyligne 2 sommets
(defun rl:pl (p1 p2 col / l)
  (setq l (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 *rl-lay*)))
  (if col (setq l (append l (list (cons 62 col)))))
  (setq l (append l (list '(100 . "AcDbPolyline") '(90 . 2) '(70 . 0)
                          (cons 43 *RL:LARGEUR-RAIL*)
                          (cons 10 (rl:2d p1)) (cons 10 (rl:2d p2)))))
  (entmake l)
)

;; texte centre au-dessus du rail, toujours lisible
(defun rl:txt (p1 p2 str / ang r m pt)
  (setq ang (angle p1 p2) r ang)
  (if (and (> r (* 0.5 pi)) (<= r (* 1.5 pi))) (setq r (+ r pi)))
  (setq m  (polar p1 ang (/ (distance p1 p2) 2.0))
        pt (polar m (+ r (* 0.5 pi)) *RL:DECALAGE-TEXTE*))
  (entmake (list '(0 . "TEXT") (cons 8 *rl-lay*) (cons 62 *RL:COULEUR-COUPE*)
                 (cons 10 (rl:3d pt)) (cons 11 (rl:3d pt))
                 (cons 40 *RL:HAUTEUR-TEXTE*) (cons 1 str) (cons 50 r)
                 '(72 . 1) '(73 . 0)))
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
         (list (reverse pts) (= 1 (logand 1 (cdr (assoc 70 ed)))) bul))))
  )
)

;; supprime les doublons et les sommets alignes
(defun rl:clean (pts closed / out n i a b c chg)
  (foreach p pts
    (if (or (null out) (> (distance p (car out)) *RL:TOL*))
      (setq out (cons p out))))
  (setq pts (reverse out))
  (if (and closed (> (length pts) 2)
           (< (distance (car pts) (last pts)) *RL:TOL*))
    (setq pts (reverse (cdr (reverse pts)))))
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
  pts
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
        (T *RL:RETRAIT-BOUCHON*))
)

;; pose un rail de longueur len a la position pos sur l'axe (a, ang)
(defun rl:rail (a ang pos len coupe premier / p1 p2)
  (setq p1 (polar a ang pos)
        p2 (polar a ang (+ pos len)))
  ;; relieur au milieu du jeu entre les 2 rails
  (if (not premier)
    (rl:ins *RL:BLOC-CLIP* (polar a ang (- pos (/ *RL:RETRAIT-CLIP* 2.0))) ang 1.0))
  (if coupe
    (progn
      (rl:pl p1 p2 *RL:COULEUR-COUPE*)
      (rl:txt p1 p2 (strcat (rtos len 2 *RL:DECIMALES*) *RL:SUFFIXE-TEXTE*))
      (setq *rl-coupes* (cons len *rl-coupes*)))
    (progn
      (rl:pl p1 p2 nil)
      (rl:inc (rtos len 2 *RL:DECIMALES*))))
  (setq *rl-total* (+ *rl-total* len))
)

;; Cherche une combinaison de rails standard pour la longueur u.
;; lens = longueurs restantes ; ok = fonction de test sur le reste.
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
    ;; 1. pas de coupe, ou coupe entre COUPE-MINI et le plus petit rail
    ((setq r (rl:cherche *RL:LONGUEURS* u
               (list 'lambda '(x)
                 (list 'or (list '< '(abs x) *RL:RESTE-IGNORE*)
                       (list 'and (list '>= 'x *RL:COUPE-MINI*)
                                  (list '< 'x (- mini *RL:TOL*)))))))
     r)
    ;; 2. coupe entre COUPE-MINI et le plus grand rail
    ((setq r (rl:cherche *RL:LONGUEURS* u
               (list 'lambda '(x)
                 (list 'and (list '>= 'x *RL:COUPE-MINI*)
                            (list '<= 'x (+ maxi *RL:TOL*))))))
     r)
    ;; 3. regle simple : le plus de grands rails possible, le reste coupe
    (T (rl:cherche *RL:LONGUEURS* u
         (list 'lambda '(x) (list '> 'x (- *RL:TOL*))))))
)

;; remplit le troncon a->b ; ta / tb = type d'extremite (CAP ANGLE TB TH)
(defun rl:troncon (a b ta tb / ang d u pos premier combi L n)
  (setq ang (angle a b) d (distance a b)
        u (- d (rl:retrait ta) (rl:retrait tb))
        pos (rl:retrait ta) premier T)
  (if (= ta 'CAP) (rl:ins *RL:BLOC-BOUCHON* a (+ ang pi) 1.0))
  (if (= tb 'CAP) (rl:ins *RL:BLOC-BOUCHON* b ang 1.0))
  (if (<= u *RL:RESTE-IGNORE*)
    (progn
      (princ (strcat "\n  ! Troncon trop court (" (rtos d 2 *RL:DECIMALES*)
                     ") - aucun rail pose."))
      (setq *rl-alertes* (1+ *rl-alertes*)))
    (progn
      (setq combi (rl:combinaison u))
      ;; rails standard
      (foreach L *RL:LONGUEURS*
        (setq n (car combi) combi (cdr combi))
        (repeat n
          (if (not premier) (setq pos (+ pos *RL:RETRAIT-CLIP*)))
          (rl:rail a ang pos L nil premier)
          (setq pos (+ pos L) premier nil)))
      ;; rail coupe en bout (reste recalcule avec le jeu des relieurs)
      (setq u (- d (rl:retrait tb) pos (if premier 0.0 *RL:RETRAIT-CLIP*)))
      (if (> u *RL:RESTE-IGNORE*)
        (progn
          (if (< u *RL:COUPE-MINI*)
            (progn
              (princ (strcat "\n  ! Rail coupe court : " (rtos u 2 *RL:DECIMALES*)))
              (setq *rl-alertes* (1+ *rl-alertes*))))
          (if (not premier) (setq pos (+ pos *RL:RETRAIT-CLIP*)))
          (rl:rail a ang pos u T premier)))))
)

;;; ---------------------------------------------------------------------------
;;; Commande principale
;;; ---------------------------------------------------------------------------
(defun c:RAILS (/ *error* oldecho src lay ss i e r data tlist brk P Q pts closed
                  ext pe nb found j k tt segs n sg ta tb bl p0 t0 p1 x f v pv nv tot)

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
  (setq src (rl:ask "\nCalque des polylignes a traiter" *RL:CALQUE-SOURCE*))
  (setq lay (rl:ask "\nCalque de destination des rails" *RL:CALQUE-DEST*))

  (cond
    ((not (tblsearch "LAYER" src))
     (princ (strcat "\nLe calque \"" src "\" n'existe pas.")))
    ((not (snvalid lay))
     (princ (strcat "\nNom de calque invalide : \"" lay "\".")))
    ((not (setq ss (ssget "_X" (list '(-4 . "<OR") '(0 . "LWPOLYLINE") '(0 . "LINE")
                                    '(-4 . "OR>") (cons 8 src)
                                    (cons 410 (getvar "CTAB"))))))
     (princ (strcat "\nAucune polyligne sur le calque \"" src "\".")))
    (T
     (setq *RL:CALQUE-SOURCE* src *RL:CALQUE-DEST* lay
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
           (setq pts (rl:clean (car r) (cadr r)))
           (if (>= (length pts) 2)
             (setq data (cons (list e pts (and (cadr r) (> (length pts) 2))) data)))))
       (setq i (1+ i)))
     (setq data (reverse data))

     ;; --- 3. Detection des T ------------------------------------------------
     ;; tlist : (indexP extremite point pointHoteA pointHoteB pointVoisin)
     ;; brk   : (indexHote indexSegment distance)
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
                           tlist (cons (list i ext pe (car sg) (cadr sg) nb) tlist)))
                   (setq k (1+ k)))))
             (setq j (1+ j)))))
       (setq i (1+ i)))

     ;; --- 4. Pose des rails, clips, bouchons --------------------------------
     (setq i 0)
     (foreach P data
       (setq pts (cadr P) closed (caddr P)
             segs (rl:segs pts closed) n (length segs) k 0)
       (foreach sg segs
         (setq ta (cond (closed 'ANGLE) ((> k 0) 'ANGLE)
                        ((progn (setq f nil)
                                (foreach x tlist (if (and (= (car x) i) (= (cadr x) 0)) (setq f T)))
                                f) 'TB)
                        (T 'CAP))
               tb (cond (closed 'ANGLE) ((< k (1- n)) 'ANGLE)
                        ((progn (setq f nil)
                                (foreach x tlist (if (and (= (car x) i) (= (cadr x) 1)) (setq f T)))
                                f) 'TB)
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

       ;; --- angles ---
       (setq n (length pts) j 0)
       (while (< j n)
         (if (or closed (and (> j 0) (< j (1- n))))
           (progn
             (setq pv (nth (if (= j 0) (1- n) (1- j)) pts)
                   v  (nth j pts)
                   nv (nth (if (= j (1- n)) 0 (1+ j)) pts))
             (rl:ins *RL:BLOC-ANGLE* v (angle pv v)
                     (if (< (rl:cross pv v nv) 0.0) -1.0 1.0))))
         (setq j (1+ j)))

       (if *RL:SUPPRIMER-SOURCE* (entdel (car P)))
       (setq i (1+ i)))

     ;; --- 5. Pose des T ------------------------------------------------------
     (foreach x tlist
       ;; x = (i ext point hoteA hoteB voisin)
       (rl:ins (if (< (- (* (- (car (nth 4 x)) (car (nth 3 x)))
                            (- (cadr (nth 5 x)) (cadr (nth 2 x))))
                         (* (- (cadr (nth 4 x)) (cadr (nth 3 x)))
                            (- (car (nth 5 x)) (car (nth 2 x)))))
                      0.0)
                 *RL:BLOC-T-DROIT* *RL:BLOC-T-GAUCHE*)
               (nth 2 x) (angle (nth 3 x) (nth 4 x)) 1.0))

     ;; --- 6. Nomenclature ----------------------------------------------------
     (princ "\n\n========== NOMENCLATURE RAILS ==========")
     (princ (strcat "\nPolylignes traitees : " (itoa (length data))))
     (foreach L *RL:LONGUEURS*
       (princ (strcat "\nRails " (rtos L 2 *RL:DECIMALES*) " : " (itoa (rl:get (rtos L 2 *RL:DECIMALES*))))))
     (princ (strcat "\nRails coupes : " (itoa (length *rl-coupes*))))
     (foreach x (rl:sort *rl-coupes*)
       (princ (strcat "\n    - " (rtos x 2 *RL:DECIMALES*) *RL:SUFFIXE-TEXTE*)))
     (princ (strcat "\nRelieurs     : " (itoa (rl:get *RL:BLOC-CLIP*))))
     (princ (strcat "\nBouchons     : " (itoa (rl:get *RL:BLOC-BOUCHON*))))
     (princ (strcat "\nAngles       : " (itoa (rl:get *RL:BLOC-ANGLE*))))
     (princ (strcat "\nT gauche     : " (itoa (rl:get *RL:BLOC-T-GAUCHE*))))
     (princ (strcat "\nT droit      : " (itoa (rl:get *RL:BLOC-T-DROIT*))))
     (princ (strcat "\nLongueur totale de rail : " (rtos *rl-total* 2 *RL:DECIMALES*)))
     (if (> *rl-alertes* 0)
       (princ (strcat "\nAlertes : " (itoa *rl-alertes*) " (voir messages ci-dessus)")))
     (princ "\n========================================")
     (textscr)
    )
  )

  (command "_.UNDO" "_END")
  (setvar "CMDECHO" oldecho)
  (princ)
)

(princ "\nRAILS.LSP charge. Tapez RAILS pour lancer le calepinage.")
(princ)
