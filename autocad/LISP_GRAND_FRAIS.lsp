;;; ===========================================================================
;;;  LISP GRAND FRAIS  -  Rails lumière : pose automatique, ajout manuel, métré
;;;  AutoCAD LT 2024 / AutoCAD 2024  -  dessin en MÈTRES
;;;
;;;  Chargement : APPLOAD -> LISP_GRAND_FRAIS.lsp (ou glisser le fichier dans
;;;  le dessin). Une seule fenêtre à 3 onglets :
;;;     - Pose sur un tracé   : transforme des rectangles / lignes / polylignes
;;;                             tracés dans l'axe des rails en installation ;
;;;     - Ajout manuel        : on coche les côtés d'un rectangle (haut, bas,
;;;                             gauche, droite, milieu) et on tape les
;;;                             longueurs de rail : trait, L, U, cadre... ;
;;;     - Rails à commander   : 3 m pleins, 2 m pleins, 2 m à tailler,
;;;                             3 m à tailler + angles, T, connecteurs,
;;;                             bouchons, alimentations.
;;;  Une seule commande : GRANDFRAIS.
;;;
;;;  Les pièces sont les MÊMES pour toutes les gammes (seul le calque change) :
;;;  GF RAIL 3M, GF RAIL 2M, GF ANGLE, GF T GAUCHE, GF T DROIT, GF CONNECTEUR,
;;;  GF BOUCHON, GF ALIMENTATION. Elles sont créées automatiquement à partir
;;;  des blocs IBA présents dans le dessin (ou d'un symbole provisoire).
;;;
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
(setq *GF:ANGLE-LECTURE*   90.0)   ; sens de lecture dans l'objet (90 = fenêtres IBA à 270°)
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
;;; Outils
;;; ---------------------------------------------------------------------------
(defun gf:2d (p) (list (car p) (cadr p)))
(defun gf:3d (p) (list (car p) (cadr p) 0.0))
(defun gf:rad (d) (* pi (/ d 180.0)))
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
      (if src
        (entmake (list '(0 . "INSERT") '(8 . "0") '(62 . 0) (cons 2 (car src))
                       (list 10 (nth 2 src) (nth 3 src) 0.0)
                       (cons 41 (cadr src)) (cons 42 (cadr src)) (cons 43 (cadr src))
                       (cons 50 (gf:rad (nth 4 src)))))
        (foreach e (gf:provisoire key) (entmake e)))
      (entmake '((0 . "ENDBLK")))
      (if (null src)
        (gf:alerte (strcat "Aucun bloc IBA trouvé pour \"" nom "\" : symbole provisoire créé.")))))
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
  (gf:def-bloc *gf-danger*
    (append (gf:bl-contour '((-0.115 0.0) (0.115 0.0) (0.0 0.2)) (gf:ech *gf-danger*))
            (list (gf:bl-line '(0.0 0.15) '(0.0 0.06) (gf:ech *gf-danger*))
                  (gf:bl-line '(0.0 0.04) '(0.0 0.03) (gf:ech *gf-danger*)))))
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
  (setq lec (gf:rad *GF:ANGLE-LECTURE*))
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
  (setq lec (gf:rad *GF:ANGLE-LECTURE*)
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
  (setq lec (gf:rad *GF:ANGLE-LECTURE*))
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
      (while (and (<= i (strlen s)) (wcmatch (setq c (substr s i 1)) "#,.,`,"))
        (setq n (strcat n (if (= c ",") "." c)) i (1+ i)))
      (if (> (atof n) 0.0) (atof n))))
)

(setq *GF:LIGNES-METRE*
  '((R3 "Rails 3 m pleins") (R2 "Rails 2 m pleins")
    (D2 "Rails 2 m à tailler (découpes jusqu'à 2 m)") (D3 "Rails 3 m à tailler (découpes de plus de 2 m)")
    (ANG "Angles") (T1 "T gauche") (T2 "T droit")
    (CONN "Connecteurs") (BOU "Bouchons") (ALIM "Alimentations")))

;; tableau du métré : liste de (gamme désignation quantité)
(defun gf:tableau-metre (res / tab n)
  (foreach g res
    (foreach l *GF:LIGNES-METRE*
      (setq n 0)
      (foreach r (cdr g) (if (= r (car l)) (setq n (1+ n))))
      (if (> n 0) (setq tab (cons (list (car g) (cadr l) n) tab)))))
  (reverse tab)
)

(defun gf:dessiner-tableau (tab p / h y x0 c1 c2 c3 l)
  (setq h *GF:HAUTEUR-TABLEAU* x0 (car p) y (cadr p)
        c1 (* h 14) c2 (* h 34) c3 (* h 6))
  (defun l (a b) (entmake (list '(0 . "LINE") (cons 8 (getvar "CLAYER")) (cons 10 (gf:3d a)) (cons 11 (gf:3d b)))))
  (defun tx (pt s) (entmake (list '(0 . "TEXT") (cons 8 (getvar "CLAYER")) (cons 10 (gf:3d pt)) (cons 40 h) (cons 1 s))))
  (foreach r (cons (list "Gamme" "Désignation" "Qté") (mapcar '(lambda (x) (list (car x) (cadr x) (itoa (caddr x)))) tab))
    (l (list x0 y) (list (+ x0 c1 c2 c3) y))
    (tx (list (+ x0 (* 0.3 h)) (- y (* 1.4 h))) (car r))
    (tx (list (+ x0 c1 (* 0.3 h)) (- y (* 1.4 h))) (cadr r))
    (tx (list (+ x0 c1 c2 (* 0.3 h)) (- y (* 1.4 h))) (caddr r))
    (setq y (- y (* 2.0 h))))
  (l (list x0 y) (list (+ x0 c1 c2 c3) y))
  (foreach dx (list 0.0 c1 (+ c1 c2) (+ c1 c2 c3))
    (l (list (+ x0 dx) (cadr p)) (list (+ x0 dx) y)))
)

(defun gf:csv (tab / fic f)
  (setq fic (strcat (getvar "DWGPREFIX")
                    (substr (getvar "DWGNAME") 1 (max 1 (- (strlen (getvar "DWGNAME")) 4)))
                    "_rails.csv"))
  (if (setq f (open fic "w"))
    (progn
      (write-line "Gamme;Désignation;Quantité" f)
      (foreach r tab (write-line (strcat (car r) ";" (cadr r) ";" (itoa (caddr r))) f))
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
  (setq lec (gf:rad *GF:ANGLE-LECTURE*))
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
(defun gf:direction (p0 msg / a)
  (setq a (getangle p0 msg))
  (if a a (gf:rad *GF:ANGLE-LECTURE*))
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
  (setq ra *GF:RETRAIT-ANGLE* lec (gf:rad *GF:ANGLE-LECTURE*) up (+ lec (* 0.5 pi))
        h (gf:cote "haut") b (gf:cote "bas") g (gf:cote "gauche") d (gf:cote "droite") m (gf:cote "milieu")
        L (atof *gf-man-long*) W (atof *gf-man-larg*)
        Lax (+ L (gf:bout-horiz g h b m) (gf:bout-horiz d h b m))
        Wax (+ W (if (and b (or g d)) ra 0.0) (if (and h (or g d)) ra 0.0))
        tmp (ssadd))
  (if (setq p0 (getpoint "\nCliquez le coin EN BAS À GAUCHE de la forme (comme sur le schéma) : "))
    (progn
      (setq p0 (gf:2d p0))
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

(defun gf:metre (ss / cat i e ed typ x rails autres dec L res)
  (setq cat (gf:catalogue) i 0)
  (while (< i (sslength ss))
    (setq e (ssname ss i) ed (entget e) typ (cdr (assoc 0 ed)))
    (cond
      ((and (= typ "INSERT") (setq x (assoc (strcase (cdr (assoc 2 ed))) cat)))
       (cond ((member (cadr x) '(R3 R2))
              (setq rails (cons (list (gf:2d (cdr (assoc 10 ed))) (cadr x)
                                      (if (caddr x) (caddr x) (gf:gamme-calque (cdr (assoc 8 ed)))))
                                rails)))
             ((= (cadr x) 'DEC) (setq dec (cons (list (gf:2d (cdr (assoc 10 ed))) 0.4) dec)))
             (T (setq autres (cons (list (gf:2d (cdr (assoc 10 ed))) (cadr x)) autres)))))
      ((and (member typ '("TEXT" "MTEXT")) (setq L (gf:longueur-texte (cdr (assoc 1 ed)))))
       (setq dec (cons (list (gf:2d (cdr (assoc 10 ed))) L) dec))))
    (setq i (1+ i)))
  (setq *gf-rails-metre* rails res nil)
  (foreach r rails (setq res (gf:ajout-metre res (caddr r) (cadr r))))
  (foreach a autres (setq res (gf:ajout-metre res (gf:gamme-proche (car a)) (cadr a))))
  (foreach dc dec (setq res (gf:ajout-metre res (gf:gamme-proche (car dc)) (if (<= (cadr dc) 2.0) 'D2 'D3))))
  res
)
;; gamme d'une pièce = gamme du rail le plus proche
(defun gf:gamme-proche (p / b bd)
  (foreach r *gf-rails-metre*
    (if (or (null bd) (< (distance p (car r)) bd)) (setq bd (distance p (car r)) b (caddr r))))
  (if b b "Sans gamme")
)
(defun gf:ajout-metre (res gam role / k)
  (setq k (assoc gam res))
  (if (null k) (setq res (append res (list (setq k (list gam))))))
  (subst (append k (list role)) k res)
)

;; lignes affichées dans la liste
(defun gf:lignes-metre (tab / g l)
  (foreach r tab
    (if (/= (car r) g) (setq l (append l (list "" (strcat "=== " (car r) " ===")))  g (car r)))
    (setq l (append l (list (strcat "   " (cadr r) "\t" (itoa (caddr r)))))))
  (if l (cdr l) (list "Aucun rail reconnu dans la sélection."))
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
          (list "gf_pose : dialog { label = \"Lisp Grand Frais\";")
          *GF:DCL-ONGLETS*
          (list
            "  : boxed_column { label = \"Étape 1 sur 4 : formes à transformer\";"
            "    : text { label = \"Sélectionnez les rectangles, lignes ou polylignes tracés dans l'axe des rails.\"; }"
            "    : row { : button { key = \"sel\"; label = \"Sélectionner  <\"; fixed_width = true; }"
            "            : text { key = \"nbsel\"; width = 40; } } }")
          *GF:DCL-CALQUES*
          (list
            "  : boxed_column { label = \"Étape 4 sur 4 : emplacement du tableau électrique\";"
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
            "          : button { key = \"cancel\"; label = \"Fermer\"; is_cancel = true; fixed_width = true; } }"
            "}"
          ;; ----- onglet 2 : ajout manuel -----
            "gf_manuel : dialog { label = \"Lisp Grand Frais\";")
          *GF:DCL-ONGLETS*
          (list
            "  : text { label = \"Cochez les côtés à poser (ou cliquez dessus sur le schéma), tapez les longueurs de rail, puis cliquez sur Placer.\"; }"
            "  : row {"
            "    : boxed_column { label = \"Forme\";"
            "      : row { alignment = centered; fixed_width = true; : toggle { key = \"haut\"; label = \"Haut\"; } }"
            "      : row {"
            "        : column { : spacer { height = 3; } : toggle { key = \"gauche\"; label = \"Gauche\"; } }"
            "        : column {"
            "          : image_button { key = \"schema\"; width = 46; height = 14; color = -15; fixed_width = true; fixed_height = true; }"
            "          : text { key = \"txtlong\"; alignment = centered; width = 46; } }"
            "        : column { : spacer { height = 3; } : toggle { key = \"droite\"; label = \"Droite\"; }"
            "                   : text { key = \"txtlarg\"; width = 18; } } }"
            "      : row { alignment = centered; fixed_width = true; : toggle { key = \"bas\"; label = \"Bas\"; } }"
            "      : row { alignment = centered; fixed_width = true; : toggle { key = \"milieu\"; label = \"Rail au milieu (horizontal)\"; } }"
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
            "          : button { key = \"cancel\"; label = \"  Fermer  \"; is_cancel = true; fixed_width = true; } }"
            "}"
          ;; ----- onglet 3 : rails à commander -----
            "gf_metre : dialog { label = \"Lisp Grand Frais\";")
          *GF:DCL-ONGLETS*
          (list
            "  : row { : button { key = \"zone\"; label = \"Compter une zone  <\"; fixed_width = true; }"
            "          : button { key = \"tout\"; label = \"Compter tout le dessin\"; fixed_width = true; } }"
            "  : text { label = \"Un rail coupé de 2 m ou moins = un rail de 2 m à tailler ; au-delà = un rail de 3 m à tailler.\"; }"
            "  : list_box { key = \"liste\"; height = 20; width = 80; tabs = \"55\"; }"
            "  : row { : button { key = \"table\"; label = \"Mettre le tableau dans le plan  <\"; }"
            "          : button { key = \"csv\";   label = \"Enregistrer pour Excel\"; }"
            "          : button { key = \"cancel\"; label = \"Fermer\"; is_cancel = true; } }"
            "  : text { key = \"info\"; width = 80; }"
            "}"
          ;; ----- fin de pose -----
            "gf_fin : dialog { label = \"Lisp Grand Frais - Pose terminée\";"
            "  : text { key = \"titre\"; width = 80; }"
            "  : list_box { key = \"liste\"; height = 18; width = 80; tabs = \"50\"; }"
            "  : toggle { key = \"suppr\"; label = \"Supprimer le tracé d'origine (décochez pour le garder)\"; }"
            "  : button { key = \"accept\"; label = \"Terminer\"; is_default = true; is_cancel = true; fixed_width = true; alignment = centered; }"
            "}"))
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
  (action_tile "ong_pose"   "(gf:lire-tiles) (done_dialog 10)")
  (action_tile "ong_manuel" "(gf:lire-tiles) (done_dialog 11)")
  (action_tile "ong_metre"  "(gf:lire-tiles) (done_dialog 12)")
)
(defun gf:onglet-code (res)
  (cond ((= res 10) "pose") ((= res 11) "manuel") ((= res 12) "metre") (T nil))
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
  (if (setq p (getpoint "\n\nÉtape 4 sur 4 : cliquez sur le tableau électrique (ou sur un point dans sa direction) : "))
    (setq *gf-tab-pt* (gf:2d p) *gf-tab-mode* "Clic"))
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
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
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
  (set_tile "txtlong" (strcat "<----------  LONGUEUR : " (get_tile "long") " m  ---------->"))
  (set_tile "txtlarg" (strcat "LARGEUR : " (get_tile "larg") " m"))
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
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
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
    (action_tile "cancel" "(done_dialog 0)")
    (setq res (start_dialog))
    (cond
      ((= res 2) (if (setq ss (gf:selection-metre)) (gf:calculer-metre ss)))
      ((= res 4) (if (setq ss (gf:tout-le-dessin)) (gf:calculer-metre ss)))
      ((= res 5)
       (if (setq p (getpoint "\nCliquez le coin haut-gauche du tableau dans le plan : "))
         (progn (gf:dessiner-tableau *gf-metre-tab* p) (setq info "Tableau placé dans le plan."))))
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
            (T                        (gf:onglet-metre)))))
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
  (setq k (getkword "\n\nÉtape 4 sur 4 : où se trouve le tableau électrique ? [Clic/Haut/Bas/Gauche/Droite/Aucun] <Clic> : "))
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
      (cond ((= r "Tableau") (if (setq p (getpoint "\nCoin haut-gauche du tableau : ")) (gf:dessiner-tableau *gf-metre-tab* p)))
            ((= r "Excel") (princ (strcat "\nFichier : " (cond ((gf:csv *gf-metre-tab*)) ("impossible à écrire")))))))
    (princ "\nRien à compter."))
)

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
  (setq *gf-ss* nil *gf-tab-pt* nil *gf-metre-tab* nil *gf-metre-lignes* nil)
  (if (gf:dcl)
    (gf:interface onglet)
    (progn
      (initget "Pose Manuel Commander")
      (setq onglet (getkword "\nQue voulez-vous faire ? [Pose sur un tracé/Manuel (ajout manuel)/Commander (rails à commander)] <Pose> : "))
      (cond ((= onglet "Manuel")    (gf:ligne-manuel))
            ((= onglet "Commander") (gf:ligne-metre))
            (T                      (gf:ligne-pose)))))
  (setvar "CMDECHO" oldecho)
  (princ)
)
(defun c:GRANDFRAIS () (gf:lancer "pose"))

(princ "\nLISP GRAND FRAIS chargé : tapez GRANDFRAIS.")
(princ)
