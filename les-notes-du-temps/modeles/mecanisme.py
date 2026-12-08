# -*- coding: utf-8 -*-
"""
mecanisme.py : mouvement musical 18 notes a ressort (type Sankyo « standard »)
===============================================================================

Module reutilisable : construit le mouvement a l'echelle reelle dans la scene
du studio commun (studio.py), pour le montrer seul ou l'installer dans une boite.

UTILISATION
    import sys
    sys.path.insert(0, '/home/user/app/les-notes-du-temps/modeles')
    import studio, mecanisme

    studio.reinitialiser()                                # toujours en premier
    m = mecanisme.construire(finition='nickel', cle=False)
    print(m['dimensions'])                                # (lx, ly, lz) en cm
    studio.placer(m['racine'], position=(0, 0, 0.45))     # p. ex. sur le fond d'une boite

SIGNATURE
    construire(finition='nickel', cle=True, degagement_cle=0.55, angle_cle=0.0,
               phase=0.0, pincer=True, note_en_prise=0, prefixe='Meca')
      finition       'nickel' : mouvement argente des photos (platine zinc moule,
                     cylindre nickele, capots plastique gris-beige, roue blanche) ;
                     'laiton' : mouvement dore de l'ecrin (platine, cylindre,
                     barillet et pont dores, roue jaune) ; peigne acier et vis
                     nickelees dans les deux cas, comme sur les photos.
      cle            True : ajoute la cle de remontage SOUS la platine, sur l'axe
                     du barillet (elle se visse par-dessous, a travers le fond de
                     la boite). Les objets de la cle portent obj['meca_cle'] = True
                     et ne comptent pas dans « dimensions ».
      degagement_cle distance (cm) entre le dessous de la platine (z = 0) et le
                     dessus de la palette de la cle. La tige filetee monte de la
                     palette jusqu'a z = 0 ; le canon occupe les 0,14 cm du haut
                     de la palette : epaisseur du fond traverse = degagement_cle
                     - 0,14 - jeu (defaut 0,55 -> fond de 0,40 cm environ).
                     La palette (2,5 x 0,9 x 0,26 cm) descend jusqu'a
                     z = -(degagement_cle + 0,26).
      angle_cle      orientation de la palette (degres autour de Z, 0 = palette
                     allongee selon X ; a 0 elle depasse de 0,14 cm le bord
                     gauche de la platine, vers 40 degres elle reste dessous).
      phase          rotation du cylindre (degres) : decale tous les picots.
      pincer         True (et phase = 0) : le cylindre est tourne pour qu'un picot
                     soit en prise sous la pointe de sa lame et la souleve
                     (~0,05 cm, detail visible en macro). phase != 0 desactive
                     pincer.
      note_en_prise  rang (0..34, 35 notes) de la note de la melodie dont le picot
                     est en prise (0 = premiere note, mi aigu sur la lame 16 ;
                     2 = lame 17 ; 8 = la, lame 6, utilise par la vue macro).
      prefixe        prefixe des noms d'objets et de materiaux.

    Retour : dict
      'racine'      Empty parent de tout (a deplacer / tourner pour installer)
      'dimensions'  (lx, ly, lz) boite englobante du mouvement sans la cle
      'objets'      liste de tous les objets crees
      'pieces'      dict nom -> objet ('platine', 'cylindre', 'picots', 'peigne',
                    'barillet' (= 'carter', capot + bras plastique), 'pont',
                    'ailette', 'roue', 'flasque', 'vis' (liste de 2), 'cle' si cle)
      'materiaux'   dict des materiaux crees (noms prefixes)
      'reperes'     points utiles, dans le repere de la racine (cm) :
                    'axe_cle' (x, y) ; 'axe_cylindre' (y, z) et 'x_cylindre' (x0, x1) ;
                    'pointes_peigne' (y, z dessus) ; 'x_lames' (18 abscisses) ;
                    'hauteur_platine' (dessus de la semelle) ;
                    'boite' ((xmin, ymin, 0), (xmax, ymax, zmax)) sans la cle ;
                    'note_pincee' (lame, x, y, z de la pointe, nom de la note,
                    levee en cm) ; si cle=True : 'encombrement_cle' (z mini
                    atteint par la cle, negatif).
    Valeurs (finition indifferente, verifiees) : dimensions = (4.92, 4.35, 2.215) ;
    boite = (-2.46, -2.175, 0) .. (2.46, 2.175, 2.215) ; axe_cle = (-1.35, 1.185) ;
    axe_cylindre = (y 1.06, z 1.45), cylindre de x 0.08 a 1.815, rayon 0.625
    (picots : saillie 0.062, diametre 0.04) ; pointes_peigne = (y 0.488, z 1.195) ;
    lames de x 0.365 (grave) a 1.7335 (aigue), pas 0.0805 ; semelle 0.28.
    Avec cle=True (defauts) : la cle descend a z = -0.81 et, palette selon X,
    deborde a x = -2.60 (boite englobante totale x -2.60..2.46).

ORIENTATION (repere de la racine, avant = -Y, comme sur le plan coté fournisseur)
    * Peigne devant a droite (+X, -Y) : 18 lames dirigees vers +Y, pointes sous
      l'avant du cylindre ; graves a gauche (lames longues), aigues a droite
      (lames courtes) ; 2 vis cruciformes sur le talon du peigne, devant.
    * Cylindre a picots derriere a droite : axe parallele a X ; roue dentee blanche
      a son extremite -X, flasque blanc et ressort de poussee a l'extremite +X
      (le bout d'axe depasse a droite, c'est le point le plus a droite).
    * Barillet (capot carre tres arrondi gris-beige, 2.06 x 1.98, dessus a
      z 2.12 + goupille) derriere a gauche (-X, +Y) ; la cle se visse sous la
      platine sur son axe. Point le plus haut : la roue dentee (z 2.215).
    * Regulateur devant a gauche (-X, -Y) : pont metallique rond dont la patte
      descend vers l'avant, ailette noire dessous ; carter plastique (bras du
      capot du barillet) entre le barillet et le peigne.
    * Platine en zinc moule : dessous plan a z = 0, trous de fixation.

INTEGRATION DANS UNE BOITE
    * Laisser au moins 0,05 cm entre le mouvement et toute paroi (acrylique :
      jamais de faces coplanaires). Pour le poser sur un fond, placer la racine a
      z = hauteur du fond + 0,005 environ.
    * Le bout d'axe du cylindre (+X) et le capot du barillet (+Y) definissent
      l'encombrement : utiliser 'dimensions' et boite_englobante().
    * Cle : axe vertical en reperes['axe_cle'] ; percer le fond de la boite a cet
      endroit (diametre ~0,5 cm) et regler degagement_cle = epaisseur du fond
      + 0,14 + jeu. La boite doit alors avoir des pieds plus hauts que
      degagement_cle + 0,26 sous la platine, sinon construire avec cle=False.
    * Pour tourner le mouvement dans la boite : studio.tourner(m['racine'], angle)
      ou m['racine'].rotation_euler ; les reperes sont exprimes dans le repere de
      la racine (les transformer par m['racine'].matrix_world au besoin).
    * Les materiaux sont crees a chaque appel (noms prefixes) : deux appels dans
      une meme scene sont possibles.

MELODIE DES PICOTS
    La Lettre a Elise (domaine public), un tour de cylindre = l'air entier.
    Les hauteurs distinctes, triees du grave a l'aigu, occupent les lames (9
    hauteurs ou moins : deux lames voisines par hauteur, en alternance ; sinon
    une lame par hauteur repartie sur les 18). L'angle d'un picot est
    proportionnel a l'instant de sa note.

LIGNE DE COMMANDE (vues propres du mouvement seul, finition argentee, sans cle)
    python mecanisme.py brouillon|final [vues] [fonds]
        vues  = trois-quarts,macro (defaut : les deux) ; fonds = sombre,clair
        brouillon -> PNG 800 px dans le dossier de brouillons du studio ;
        final -> 1600x1200, PNG + WebP mecanisme-<vue>-<fond>.webp dans
        assets/rendus (un rendu final ~3 min sur 4 coeurs).
    python mecanisme.py dore [fonds]         # brouillon PNG de la finition doree
        (fonds = clair,sombre ; PNG rendus-png/mecanisme-dore-<fond>-brouillon.png)
    Fonctions : rendre_ensemble(fond, brouillon, finition, nom, **options studio)
    et rendre_macro(fond, brouillon, nom, echantillons, dossier, **options MACRO) ;
    reglages des vues dans VUE_ENSEMBLE et MACRO. La macro remplit l'image :
    l'avertissement « le produit entre dans la zone de fondu » y est normal.
    Un rendu final macro dure 6 a 9 min : le lancer en arriere-plan.
"""

import math
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
if ICI not in sys.path:
    sys.path.insert(0, ICI)

import bpy
import bmesh
from mathutils import Vector, Matrix

import studio


# ---------------------------------------------------------------------------
# Cotes (cm), dans le repere de conception (recentre a la fin de construire)
# ---------------------------------------------------------------------------

Z_PLATINE = 0.28            # dessus de la semelle de la platine
YC, ZC = 1.055, 1.45        # axe du cylindre
R_CYL = 0.625               # rayon du cylindre
X_CYL = (0.12, 1.855)       # corps du cylindre
PICOT_R = 0.020             # rayon d'un picot (fil d'acier de 0,4 mm)
PICOT_L = 0.062             # saillie d'un picot
JEU_POINTE = 0.035          # jeu entre le cylindre et le dessous des pointes
ANGLE_POINTE = 30.0         # pointes sous l'avant du cylindre (degres sous l'horizontale)
DECALAGE_PRISE = 4.0        # avance (degres) du picot en prise au-dela du premier contact
EP_LAME = 0.075             # epaisseur des lames
EP_TALON = 0.19             # epaisseur du talon du peigne
NB_LAMES = 18
PAS_LAME = 0.0805
LARG_LAME = 0.058
X_LAME0 = 0.405             # axe de la lame la plus grave
X_PEIGNE = (0.33, 1.95)     # talon du peigne
Y_PEIGNE_AVANT = -2.05
RACINES = (-0.92, -0.36)    # fond des fentes : lame grave, lame aigue

BARILLET = (-1.31, 1.18)    # axe du barillet (et de la cle)
BARILLET_TAILLE = (2.06, 1.98, 0.74)   # lx, ly, rayon des coins (carre tres arrondi, cf. plan cote)
Z_BARILLET = (0.85, 2.12)

PONT = (-1.15, -0.64)       # axe du regulateur
R_PONT = 0.60
Z_PONT = 1.58               # dessus du pont
EP_PONT = 0.055

VIS_PEIGNE = ((0.70, -1.35), (1.50, -1.10))

MELODIE = ('E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4 R:.5 C4:.5 E4:.5 A4:.5 B4 '
           'R:.5 E4:.5 G#4:.5 B4:.5 C5 R:.5 E4:.5 E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 '
           'C5:.5 A4 R:.5 C4:.5 E4:.5 A4:.5 B4 R:.5 E4:.5 C5:.5 B4:.5 A4:2 R:2')


def z_dessus_peigne():
    """Hauteur du dessus des lames (le dessous des pointes est a JEU_POINTE du cylindre)."""
    d = R_CYL + JEU_POINTE
    return ZC - d * math.sin(math.radians(ANGLE_POINTE)) + EP_LAME


def y_pointes():
    d = R_CYL + JEU_POINTE
    return YC - d * math.cos(math.radians(ANGLE_POINTE))


Z_PEIGNE = z_dessus_peigne()        # ~1.195
Y_POINTE = y_pointes()              # ~0.483


# ---------------------------------------------------------------------------
# Melodie -> picots
# ---------------------------------------------------------------------------

_DEMI_TONS = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def _midi(nom):
    lettre, reste = nom[0].upper(), nom[1:]
    alt = 0
    while reste and reste[0] in '#b':
        alt += 1 if reste[0] == '#' else -1
        reste = reste[1:]
    return 12 * (int(reste) + 1) + _DEMI_TONS[lettre] + alt


def notes_melodie(texte=MELODIE):
    """[(instant, hauteur), ...] et duree totale (en temps)."""
    t, notes = 0.0, []
    for jeton in texte.split():
        nom, _, duree = jeton.partition(':')
        d = float(duree) if duree else 1.0
        if nom.upper() != 'R':
            notes.append((t, nom))
        t += d
    return notes, t


def picots_melodie(texte=MELODIE, nb_lames=NB_LAMES):
    """[(lame, fraction_de_tour, hauteur), ...] : lame 0 = la plus grave (a gauche)."""
    notes, total = notes_melodie(texte)
    hauteurs = sorted({h for _, h in notes}, key=_midi)
    n = len(hauteurs)
    if n <= nb_lames // 2:
        lames = {h: [2 * i, 2 * i + 1] for i, h in enumerate(hauteurs)}
    else:
        lames = {h: [int(round(i * (nb_lames - 1) / max(1, n - 1)))] for i, h in enumerate(hauteurs)}
    compte = {h: 0 for h in hauteurs}
    res = []
    for t, h in notes:
        choix = lames[h]
        res.append((choix[compte[h] % len(choix)], t / total, h))
        compte[h] += 1
    return res


# ---------------------------------------------------------------------------
# Petits outils de geometrie
# ---------------------------------------------------------------------------

def _arrondir(points, rayons, n=4):
    return studio._conges(points, rayons, n, boucle=True)


def _cercle(cx, cy, r, n=48, a0=0.0, a1=360.0, ferme=True):
    k = n if ferme else n + 1
    pas = (a1 - a0) / n
    return [(cx + r * math.cos(math.radians(a0 + i * pas)), cy + r * math.sin(math.radians(a0 + i * pas)))
            for i in range(k)]


def _prisme(nom, contour, a0, a1, axe='Z', mat=None, biseau=None, seg=2, angle_lisse=40.0):
    """Prisme droit d'un contour 2D simple (sens quelconque) entre a0 et a1 le long de « axe ».

    axe 'Z' : contour en (x, y) ; 'X' : contour en (y, z) ; 'Y' : contour en (x, z).
    """
    n = len(contour)

    def p3(u, v, a):
        if axe == 'Z':
            return (u, v, a)
        if axe == 'X':
            return (a, u, v)
        return (u, a, v)

    som = [p3(u, v, a0) for u, v in contour] + [p3(u, v, a1) for u, v in contour]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    obj = studio.maillage(nom, som, faces, mat=mat, lisse=True)
    if angle_lisse != 40.0:
        studio.lisser(obj, angle=angle_lisse)
    if biseau:
        studio.biseau(obj, largeur=biseau, segments=seg, angle=30)
    return obj


def _joindre(objets, nom):
    """Fusionne des objets maillage en un seul (meme materiau ou materiaux multiples)."""
    objets = [o for o in objets if o is not None]
    if len(objets) == 1:
        objets[0].name = nom
        return objets[0]
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    mats = []
    for o in objets:
        oe = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(oe)
        me.transform(o.matrix_world)
        indices = []
        for m in o.data.materials:
            if m not in mats:
                mats.append(m)
            indices.append(mats.index(m))
        for p in me.polygons:
            if indices:
                p.material_index = indices[p.material_index] if p.material_index < len(indices) else indices[0]
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(nom, me)
    bpy.context.scene.collection.objects.link(obj)
    for o in objets:
        donnees = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if donnees is not None and donnees.users == 0:
            bpy.data.meshes.remove(donnees)
    studio._normales_ponderees(obj)
    return obj


def _uv_planaire(obj, u='Y', v='X'):
    """UV = coordonnees locales (pour orienter l'anisotropie d'un brossage)."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    iu, iv = 'XYZ'.index(u), 'XYZ'.index(v)
    for p in me.polygons:
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co[iu], co[iv])


# ---------------------------------------------------------------------------
# Materiaux
# ---------------------------------------------------------------------------

def _mat_acier_peigne(nom):
    """Acier du peigne : rectifie dans le sens des lames (stries fines selon Y)."""
    mat = bpy.data.materials.new(nom)
    mat.use_nodes = True
    a = studio._Arbre(mat.node_tree)
    tc = a.n('ShaderNodeTexCoord')
    stries = a.n('ShaderNodeMapping', {'Vector': tc.outputs['Object'], 'Scale': (260.0, 1.6, 260.0)})
    bruit = a.n('ShaderNodeTexNoise', {'Vector': stries.outputs[0], 'Scale': 1.0, 'Detail': 4.0,
                                       'Roughness': 0.62})
    nuage = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 3.0, 'Detail': 2.0})
    rug = a.m('ADD', 0.32, a.m('MULTIPLY', a.m('SUBTRACT', bruit.outputs[0], 0.5), 0.16))
    rug = a.m('ADD', rug, a.m('MULTIPLY', a.m('SUBTRACT', nuage.outputs[0], 0.5), 0.06), borne=True)
    bosse = a.n('ShaderNodeBump', {'Strength': 0.035, 'Distance': 0.01, 'Height': bruit.outputs[0]})
    tang = a.n('ShaderNodeTangent', direction_type='UV_MAP')
    tang.uv_map = 'UVMap'
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': (0.47, 0.48, 0.49, 1.0), 'Metallic': 1.0, 'Roughness': rug,
        'Normal': bosse.outputs[0], 'Anisotropic': 0.55,
    })
    a.lier(tang.outputs[0], bsdf.inputs['Tangent'])
    studio._sortie(a, bsdf.outputs[0])
    return mat


def materiaux(finition, prefixe='Meca'):
    p = prefixe + '.'
    m = {}
    m['peigne'] = _mat_acier_peigne(p + 'Acier peigne')
    m['vis'] = studio.mat_metal('nickel_poli', rugosite=0.11)
    m['vis'].name = p + 'Vis nickel'
    m['picot'] = studio.mat_metal('acier_poli', rugosite=0.14)
    m['picot'].name = p + 'Acier picots'
    m['acier'] = studio.mat_metal('acier_poli', rugosite=0.24)
    m['acier'].name = p + 'Acier axe'
    m['ailette'] = studio.mat_plastique('#151515', rugosite=0.42, nom=p + 'Plastique noir')
    m['ombre'] = studio.mat_plastique('#0d0d0d', rugosite=0.6, nom=p + 'Fond sombre')
    if finition == 'laiton':
        m['platine'] = studio.mat_metal('laiton_dore', rugosite=0.24, grain=0.3)
        m['cylindre'] = studio.mat_metal('laiton_dore', rugosite=0.16, anisotropie=0.45, axe='X')
        m['barillet'] = studio.mat_metal('laiton_dore', rugosite=0.21)
        m['carter'] = studio.mat_metal('laiton_dore', rugosite=0.24)
        m['pont'] = studio.mat_metal('laiton', couleur=(0.93, 0.80, 0.52), rugosite=0.24)
        m['roue'] = studio.mat_plastique('#d2a93a', rugosite=0.32, nom=p + 'Plastique jaune')
        m['cle'] = studio.mat_metal('laiton_dore', rugosite=0.2)
        m['bague'] = studio.mat_plastique('#efe6cf', rugosite=0.35, nom=p + 'Bague')
    else:
        m['platine'] = studio.mat_metal('zinc_moule', couleur=(0.50, 0.505, 0.51), rugosite=0.48, grain=0.6)
        m['cylindre'] = studio.mat_metal('nickel_poli', couleur=(0.66, 0.645, 0.61), rugosite=0.3,
                                         anisotropie=0.5, axe='X')
        m['barillet'] = studio.mat_plastique('#b0aa9e', rugosite=0.5, nom=p + 'Plastique gris-beige')
        m['carter'] = m['barillet']
        m['pont'] = studio.mat_metal('nickel_poli', couleur=(0.66, 0.65, 0.63), rugosite=0.33)
        m['roue'] = studio.mat_plastique('#dcd9d1', rugosite=0.38, nom=p + 'Plastique blanc')
        m['cle'] = studio.mat_metal('nickel_poli', couleur=(0.66, 0.65, 0.62), rugosite=0.22)
        m['bague'] = studio.mat_plastique('#ece9e2', rugosite=0.3, nom=p + 'Bague')
    for cle in ('platine', 'cylindre', 'barillet', 'pont', 'cle'):
        if not m[cle].name.startswith(p):
            m[cle].name = p + m[cle].name
    return m


# ---------------------------------------------------------------------------
# Pieces
# ---------------------------------------------------------------------------

def _y_racine(x):
    """Fond des fentes du peigne (ligne de racine des lames), en fonction de x."""
    x0 = X_LAME0 - LARG_LAME / 2
    x1 = X_LAME0 + (NB_LAMES - 1) * PAS_LAME + LARG_LAME / 2
    u = min(1.0, max(0.0, (x - x0) / (x1 - x0)))
    return RACINES[0] + (RACINES[1] - RACINES[0]) * u ** 0.85


def x_lames():
    return [X_LAME0 + k * PAS_LAME for k in range(NB_LAMES)]


def _vis_cruciforme(nom, x, y, z, r, mat, h=None, angle=0.0):
    """Vis a tete cylindrique bombee (embase) et empreinte cruciforme."""
    h = h or r * 0.55
    prof = [(0.0, 0.0), (r, 0.0), (r, h * 0.28), (r * 0.9, h * 0.42), (r * 0.62, h * 0.86),
            (r * 0.3, h), (0.0, h)]
    tete = studio.revolution(nom, prof, segments=40, conges=[0, 0.01, 0.006, 0.03, 0.04, 0.03, 0], seg_conge=3)
    # empreinte cruciforme : deux fentes a fond incline (plus courtes au fond) + cone central
    lg, la = r * 1.02, r * 0.19
    zb, zh = h * 0.42, h + 0.05
    for ang in (angle, angle + 90.0):
        outil = studio.maillage(nom + '.croix', [
            (-lg * 0.18, -la / 2, zb), (lg * 0.18, -la / 2, zb), (lg * 0.18, la / 2, zb), (-lg * 0.18, la / 2, zb),
            (-lg / 2, -la / 2, zh), (lg / 2, -la / 2, zh), (lg / 2, la / 2, zh), (-lg / 2, la / 2, zh)],
            [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
        outil.rotation_euler = (0, 0, math.radians(ang))
        bpy.context.view_layer.update()
        studio.booleen(tete, outil)
    cone = studio.revolution(nom + '.cone', [(0.0, h * 0.38), (r * 0.24, h + 0.02), (0.0, h + 0.02)], segments=24)
    studio.booleen(tete, cone)
    studio.lisser(tete, angle=35)
    studio.placer(tete, position=(x, y, z))
    studio.appliquer(tete, mat)
    return tete


def _platine(M, objets, P):
    """Platine en zinc moule : semelle, berceau du barillet, lit du peigne, palier, bossages."""
    bx, by = BARILLET
    contour = [(-2.42, -1.88), (-2.10, -2.18), (2.02, -2.18), (2.28, -1.92), (2.28, 0.32),
               (2.18, 0.46), (2.18, 1.78), (-0.22, 1.78), (-0.40, 2.02), (-2.05, 2.02), (-2.42, 1.62)]
    rayons = [0.12, 0.12, 0.12, 0.12, 0.08, 0.08, 0.12, 0.2, 0.3, 0.45, 0.3]
    semelle = _prisme(P + 'Platine', _arrondir(contour, rayons), 0.0, Z_PLATINE)
    # trous de fixation fraises
    for (hx, hy) in ((-2.17, -0.92), (-1.90, -1.80), (-0.30, -1.92), (2.03, -0.74), (2.02, -1.70)):
        outil = studio.revolution(P + 'trou', [(0.0, -0.1), (0.105, -0.1), (0.105, Z_PLATINE - 0.07),
                                              (0.18, Z_PLATINE + 0.01), (0.18, Z_PLATINE + 0.3),
                                              (0.0, Z_PLATINE + 0.3)], segments=32)
        studio.placer(outil, position=(hx, hy, 0.0))
        studio.booleen(semelle, outil)
    # poche de fonderie sous l'ailette du regulateur (sombre sur les photos)
    poche = studio.cylindre(P + 'poche', R_PONT + 0.02, 0.3, chanfrein=0.0, segments=48,
                            position=(PONT[0], PONT[1] + 0.02, Z_PLATINE - 0.13))
    studio.booleen(semelle, poche)
    pieces = [semelle]

    # berceau sous le capot du barillet, avec une fenetre sombre cote -X
    lx, ly, rc = BARILLET_TAILLE
    berceau = studio.boite_arrondie(P + 'Berceau', lx - 0.08, ly - 0.10, Z_BARILLET[0] - Z_PLATINE + 0.002,
                                    rc - 0.04, chanfrein=0.02, chanfrein_bas=0.0,
                                    position=(bx, by, Z_PLATINE - 0.002))
    fen = studio.pave(P + 'fenetre', 0.5, 0.9, 0.34, chanfrein=0.03, position=(bx - 1.05, by - 0.05, 0.43))
    studio.booleen(berceau, fen)
    pieces.append(berceau)

    # lit du peigne (sous le talon), legerement en retrait
    zt = Z_PEIGNE - EP_TALON
    lit = [(X_PEIGNE[0] + 0.05, Y_PEIGNE_AVANT + 0.16), (X_PEIGNE[1] - 0.06, Y_PEIGNE_AVANT + 0.16),
           (X_PEIGNE[1] - 0.06, RACINES[1] - 0.12), (X_PEIGNE[0] + 0.05, RACINES[0] - 0.12)]
    lit = _prisme(P + 'Lit peigne', _arrondir(lit, [0.06] * 4), Z_PLATINE - 0.002, zt)
    pieces.append(lit)

    # palier du cylindre a droite (+X) : flasque vertical arrondi autour de l'axe
    rp = 0.43
    prof = [(YC - rp, Z_PLATINE - 0.002), (YC + 0.62, Z_PLATINE - 0.002), (YC + 0.62, Z_PLATINE + 0.35),
            (YC + rp, ZC - 0.25)]
    prof += _cercle(YC, ZC, rp, n=24, a0=0.0, a1=180.0, ferme=False)
    prof = [prof[0], prof[1], prof[2], prof[3]] + prof[4:]
    palier = _prisme(P + 'Palier', prof, 2.04, 2.18, axe='X')
    pieces.append(palier)

    # patin de la patte du regulateur (devant a gauche)
    pad = studio.boite_arrondie(P + 'Patin', 1.04, 0.52, 0.10, 0.08, chanfrein=0.03,
                                position=(PONT[0] + 0.08, -1.80, Z_PLATINE - 0.002))
    pieces.append(pad)

    # bossages de fixation a l'arriere (visibles sous le cylindre)
    for bxx in (0.56, 1.10, 1.78):
        pieces.append(studio.tube(P + 'Bossage', 0.12, 0.065, 0.14, chanfrein=0.02,
                                  position=(bxx, 1.56, Z_PLATINE - 0.002)))
    platine = _joindre(pieces, P + 'Platine')
    studio.appliquer(platine, M['platine'])
    studio.biseau(platine, largeur=0.012, segments=2, angle=35)
    objets.append(platine)
    # fond sombre de la fenetre du berceau (on y devine le ressort)
    objets.append(studio.cylindre(P + 'Ressort ombre', 0.86, 0.36, chanfrein=0.0,
                                  position=(bx, by - 0.05, 0.42), mat=M['ombre']))
    return platine


def _peigne(M, objets, P, lame_pincee=None, levee=0.0):
    """Peigne acier : talon visse + 18 lames (graves longues a gauche, aigues courtes a droite)."""
    zt = Z_PEIGNE
    xs = x_lames()
    x_fin = xs[-1] + LARG_LAME / 2
    # talon : contour avant + ligne de racine
    arriere = [(X_PEIGNE[1], _y_racine(x_fin))]
    for k in range(NB_LAMES - 1, -1, -1):
        for x in (xs[k] + LARG_LAME / 2, xs[k] - LARG_LAME / 2):
            arriere.append((x, _y_racine(x)))
    arriere.append((X_PEIGNE[0], _y_racine(X_PEIGNE[0])))
    avant = [(X_PEIGNE[0], Y_PEIGNE_AVANT + 0.24), (X_PEIGNE[0] + 0.24, Y_PEIGNE_AVANT),
             (X_PEIGNE[1], Y_PEIGNE_AVANT)]
    contour = _arrondir(avant + arriere, [0.04, 0.04, 0.05] + [0.0] * len(arriere))
    talon = _prisme(P + 'Talon', contour, zt - EP_TALON, zt)
    pieces = [talon]
    # lames
    for k, x in enumerate(xs):
        y0 = _y_racine(x) - 0.03
        x0, x1 = x - LARG_LAME / 2, x + LARG_LAME / 2
        z1, z0 = zt - 0.0006, zt - EP_LAME     # 6 microns sous le talon : pas de faces coplanaires
        som = [(x0, y0, z0), (x1, y0, z0), (x1, Y_POINTE, z0), (x0, Y_POINTE, z0),
               (x0, y0, z1), (x1, y0, z1), (x1, Y_POINTE, z1), (x0, Y_POINTE, z1)]
        if k == lame_pincee and levee:
            # flexion : rotation autour de la racine, proportionnelle a la distance
            L = Y_POINTE - y0
            ang = levee / L
            som = [(sx, y0 + (sy - y0) * math.cos(ang) - (sz - z1) * math.sin(ang) * 0.0,
                    sz + (sy - y0) * math.sin(ang)) for sx, sy, sz in som]
        lame = studio.maillage(P + 'Lame', som, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2),
                                                 (2, 6, 7, 3), (3, 7, 4, 0)], lisse=True)
        pieces.append(lame)
    peigne = _joindre(pieces, P + 'Peigne')
    studio.appliquer(peigne, M['peigne'])
    _uv_planaire(peigne, 'Y', 'X')
    studio.biseau(peigne, largeur=0.006, segments=2, angle=30)
    objets.append(peigne)
    # vis cruciformes du talon
    vis = []
    for i, (vx, vy) in enumerate(VIS_PEIGNE):
        v = _vis_cruciforme(P + 'Vis peigne', vx, vy, zt - 0.001, 0.215, M['vis'], angle=17 + 31 * i)
        vis.append(v)
        objets.append(v)
    return peigne, vis


def _engrenage(nom, r_tete, r_pied, nb, x0, x1, mat):
    pas = 2 * math.pi / nb
    pts = []
    for i in range(nb):
        t = i * pas
        for frac, r in ((-0.25, r_pied), (-0.09, r_tete), (0.09, r_tete), (0.25, r_pied)):
            a = t + frac * pas
            pts.append((YC + r * math.cos(a), ZC + r * math.sin(a)))
    obj = _prisme(nom, pts, x0, x1, axe='X', mat=mat, angle_lisse=30.0)
    studio.biseau(obj, largeur=0.008, segments=2, angle=30)
    return obj


def _cylindre(M, objets, P, phase=0.0, pincer=True, note_en_prise=0):
    x0, x1 = X_CYL
    corps = studio.revolution(P + 'Cylindre', [(0.0, x0), (R_CYL, x0), (R_CYL, x1), (0.0, x1)],
                              segments=96, axe='X', mat=M['cylindre'])
    studio.placer(corps, position=(0.0, YC, ZC))
    objets.append(corps)
    # axe d'acier traversant
    objets.append(studio.cylindre(P + 'Axe cylindre', 0.07, 2.52, axe='X', chanfrein=0.015,
                                  position=(0.94, YC, ZC), mat=M['acier']))
    # roue dentee (plastique) a gauche, avec son moyeu-flasque
    roue = _engrenage(P + 'Roue', 0.765, 0.695, 36, -0.255, -0.055, M['roue'])
    flasque_g = studio.cylindre(P + 'Moyeu roue', 0.69, 0.19, axe='X', chanfrein=0.025,
                                position=(0.035, YC, ZC), mat=M['roue'])
    flasque_d = studio.cylindre(P + 'Flasque', 0.705, 0.17, axe='X', chanfrein=0.03,
                                position=(1.935, YC, ZC), mat=M['roue'])
    roue = _joindre([roue, flasque_g], P + 'Roue')
    objets += [roue, flasque_d]
    # ressort de poussee au bout d'axe (+X), au-dela du palier
    prof = [(0.0, 2.185), (0.17, 2.185)]
    z = 2.195
    while z < 2.47:
        prof += [(0.205, z), (0.175, z + 0.0175)]
        z += 0.035
    prof += [(0.19, 2.49), (0.12, 2.50), (0.0, 2.50)]
    ressort = studio.revolution(P + 'Ressort axe', prof, segments=40, axe='X', mat=M['acier'])
    studio.placer(ressort, position=(0.0, YC, ZC))
    objets.append(ressort)

    # picots de la melodie
    a_pointe = 180.0 + ANGLE_POINTE
    liste = picots_melodie()
    xs = x_lames()
    note_pincee = None
    if pincer:
        # le cylindre tourne pour amener la note choisie en prise sous sa lame
        note_en_prise = int(note_en_prise) % len(liste)
        phase = -360.0 * liste[note_en_prise][1] - DECALAGE_PRISE
    som, faces = [], []
    seg = 10
    for i, (lame, frac, h) in enumerate(liste):
        alpha = a_pointe + 360.0 * frac + phase
        if pincer and i == note_en_prise:
            # en prise : le picot est passe sous la pointe et la souleve
            a = math.radians(alpha)
            rr = R_CYL + PICOT_L - 0.006
            z_haut = ZC + rr * math.sin(a) + PICOT_R * abs(math.cos(a))
            y_haut = YC + rr * math.cos(a) + PICOT_R * math.sin(a)
            y0 = _y_racine(xs[lame]) - 0.03
            levee = (z_haut - (Z_PEIGNE - EP_LAME)) * (Y_POINTE - y0) / (y_haut - y0) - 0.0006
            note_pincee = (lame, xs[lame], h, max(0.0, levee))
        a = math.radians(alpha)
        u = Vector((0.0, math.cos(a), math.sin(a)))
        e1 = Vector((1.0, 0.0, 0.0))
        e2 = u.cross(e1)
        c = Vector((xs[lame], YC, ZC))
        base = len(som)
        anneaux = ((R_CYL - 0.02, PICOT_R), (R_CYL + PICOT_L - 0.006, PICOT_R),
                   (R_CYL + PICOT_L, PICOT_R * 0.62))
        for rr, ra in anneaux:
            for k in range(seg):
                t = 2 * math.pi * k / seg
                p = c + u * rr + (e1 * math.cos(t) + e2 * math.sin(t)) * ra
                som.append(tuple(p))
        for j in range(len(anneaux) - 1):
            for k in range(seg):
                kk = (k + 1) % seg
                faces.append((base + j * seg + k, base + j * seg + kk, base + (j + 1) * seg + kk,
                              base + (j + 1) * seg + k))
        faces.append(tuple(base + (len(anneaux) - 1) * seg + k for k in range(seg)))
        faces.append(tuple(reversed([base + k for k in range(seg)])))
    picots = studio.maillage(P + 'Picots', som, faces, mat=M['picot'], lisse=True)
    studio.lisser(picots, angle=60)
    objets.append(picots)
    return corps, picots, roue, flasque_d, note_pincee


def _barillet(M, objets, P):
    bx, by = BARILLET
    lx, ly, rc = BARILLET_TAILLE
    z0, z1 = Z_BARILLET
    capot = studio.boite_arrondie(P + 'Capot barillet', lx, ly, z1 - z0, rc, chanfrein=0.13,
                                  chanfrein_bas=0.03, segments=14, position=(bx, by, z0))
    # bras du carter (vers le peigne) et pilier du regulateur contre le peigne
    bras = [(-0.55, -0.40), (0.27, -0.40), (0.27, 0.22), (-0.29, 0.22), (-0.29, 0.62), (-0.55, 0.62)]
    bras = _prisme(P + 'Bras carter', _arrondir(bras, [0.05, 0.05, 0.03, 0.03, 0.0, 0.0]), 1.20, 1.93)
    # chanfrein avant du bras (pan incline vers l'avant, comme sur la photo)
    pan = _prisme(P + 'pan', [(-0.5, 1.93 + 0.01), (-0.5, 1.70), (-0.22, 1.93 + 0.01)], -0.70, 0.40, axe='X')
    studio.booleen(bras, pan)
    pilier = studio.boite_arrondie(P + 'Pilier carter', 0.39, 0.62, 1.205 - Z_PLATINE + 0.004, 0.04,
                                   chanfrein=0.02, chanfrein_bas=0.0, position=(0.075, -0.09, Z_PLATINE - 0.002))
    avancee = studio.boite_arrondie(P + 'Avancee carter', 0.42, 0.66, 1.10 - Z_PLATINE + 0.002, 0.04,
                                    chanfrein=0.03, chanfrein_bas=0.0, position=(0.06, -0.70, Z_PLATINE - 0.002))
    fen = studio.pave(P + 'fen carter', 0.26, 0.2, 0.28, chanfrein=0.015, position=(0.06, -1.03, 0.70))
    studio.booleen(avancee, fen)
    # oreille de fixation (avant gauche) et sa petite vis
    oreille = studio.boite_arrondie(P + 'Oreille', 0.5, 0.62, 0.20, 0.2, chanfrein=0.04,
                                    position=(bx - 0.62, by - 0.92, 1.0))
    carter = _joindre([capot, bras, pilier, avancee, oreille], P + 'Capot barillet')
    studio.appliquer(carter, M['barillet'])
    studio.biseau(carter, largeur=0.02, segments=2, angle=35)
    objets.append(carter)
    objets.append(_vis_cruciforme(P + 'Vis oreille', bx - 0.64, by - 1.05, 1.199, 0.11, M['vis'], angle=40))
    # fond sombre de la fenetre du pilier (vis sans fin du regulateur)
    objets.append(studio.pave(P + 'Fond fenetre', 0.24, 0.03, 0.26, chanfrein=0.0,
                              position=(0.06, -0.90, 0.71), mat=M['ombre']))
    # goupille centrale de l'arbre de barillet, avec rondelle
    objets.append(studio.cylindre(P + 'Rondelle barillet', 0.17, 0.025, chanfrein=0.008,
                                  position=(bx, by, z1 - 0.004), mat=M['vis']))
    objets.append(studio.revolution(P + 'Arbre barillet', [(0.0, 0.0), (0.095, 0.0), (0.095, 0.05),
                                                          (0.07, 0.075), (0.0, 0.078)],
                                    conges=[0, 0, 0.015, 0.015, 0], position=(bx, by, z1 + 0.012),
                                    mat=M['acier']))
    return carter


def _regulateur(M, objets, P):
    cx, cy = PONT
    z1 = Z_PONT
    z0 = z1 - EP_PONT
    larg = 0.84
    xc = cx + 0.08
    # plaque : disque + amorce de la patte (une seule tole)
    yb = cy - R_PONT - 0.06          # debut du pli
    a_lim = math.degrees(math.asin(larg / 2 / R_PONT))
    arc = _cercle(cx, cy, R_PONT, n=40, a0=-90 + a_lim + 4, a1=270 - a_lim + 4, ferme=False)
    arc = [(x + 0.0, y) for x, y in arc]
    contour = arc + [(xc - larg / 2, yb), (xc + larg / 2, yb)]
    disque = _prisme(P + 'Pont', contour, z0, z1)
    # patte pliee : profil (y, z) de la tole, extrude selon X
    e, rp = EP_PONT, 0.09
    zb = Z_PLATINE + 0.098            # dessus du patin
    ypied = -1.98
    contour_p = _tole_pliee(yb, z1, e, rp, zb, ypied)
    patte = _prisme(P + 'Patte', contour_p, xc - larg / 2, xc + larg / 2, axe='X', angle_lisse=50.0)
    # union exacte : le recouvrement disque / patte avait des faces coplanaires (bande noire au rendu)
    studio.booleen(disque, patte, operation='UNION')
    pont = disque
    pont.name = P + 'Pont'
    studio.lisser(pont, angle=50)
    studio.appliquer(pont, M['pont'])
    studio.biseau(pont, largeur=0.01, segments=2, angle=40)
    objets.append(pont)
    # rivet du pied et bague centrale du pivot
    objets.append(studio.revolution(P + 'Rivet', [(0.0, 0.0), (0.085, 0.0), (0.085, 0.02), (0.05, 0.045),
                                                  (0.0, 0.05)], conges=[0, 0, 0.01, 0.01, 0],
                                    position=(xc - 0.22, ypied + 0.14, zb + e - 0.003), mat=M['vis']))
    objets.append(studio.cylindre(P + 'Bague pivot', 0.062, 0.016, chanfrein=0.006,
                                  position=(cx, cy, z1 - 0.004), mat=M['bague']))
    # ailette (frein a air) et son arbre, sous le pont
    arbre = studio.cylindre(P + 'Arbre regulateur', 0.028, z0 - Z_PLATINE + 0.14, chanfrein=0.005,
                            position=(cx, cy, Z_PLATINE - 0.14), mat=M['acier'])
    objets.append(arbre)
    moyeu = studio.cylindre(P + 'Moyeu ailette', 0.13, 0.42, chanfrein=0.02, position=(cx, cy, z0 - 0.52))
    pales = []
    for s in (1, -1):
        pale = studio.pave(P + 'Pale', 0.46, 0.06, 0.32, chanfrein=0.012,
                           position=(cx + s * 0.34, cy, z0 - 0.47))
        pales.append(pale)
    ailette = _joindre([moyeu] + pales, P + 'Ailette')
    ailette.rotation_euler = (0, 0, 0)
    me = ailette.data
    rot = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.radians(22), 4, 'Z') @ Matrix.Translation((-cx, -cy, 0))
    me.transform(rot)
    studio.appliquer(ailette, M['ailette'])
    objets.append(ailette)
    return pont, ailette


def _tole_pliee(yb, z1, e, rp, zb, ypied):
    """Contour (y, z) d'une tole d'epaisseur e : horizontale a z1 (dessus) jusqu'a yb,
    pli de rayon interieur rp vers le bas, verticale jusqu'a zb, pli vers l'avant,
    pied horizontal (dessous a zb) jusqu'a ypied."""
    ext, inte = [], []
    # depart : un peu en arriere du pli (recouvre le disque)
    ext.append((yb + 0.25, z1))
    inte.append((yb + 0.25, z1 - e))
    # pli superieur : centre (yb, z1 - e - rp) ; exterieur rayon rp + e, interieur rp
    c1 = (yb, z1 - e - rp)
    for t in range(0, 91, 10):
        a = math.radians(t)
        ext.append((c1[0] - (rp + e) * math.sin(a), c1[1] + (rp + e) * math.cos(a)))
        inte.append((c1[0] - rp * math.sin(a), c1[1] + rp * math.cos(a)))
    # verticale : face exterieure a y = yb - rp - e, interieure a y = yb - rp
    yv_ext, yv_int = yb - rp - e, yb - rp
    # pli inferieur vers l'avant : le pied part vers -Y, dessous a zb
    # centre (yv_ext - rp2, zb + e + rp2) pour la face exterieure (cote +Y, interieure du pli)
    rp2 = 0.07
    c2 = (yv_int - (rp2 + e), zb + rp2 + e)
    for t in range(0, 91, 10):
        a = math.radians(t)
        # face +Y (yv_int) : rayon rp2 + e
        inte.append((c2[0] + (rp2 + e) * math.cos(a), c2[1] - (rp2 + e) * math.sin(a)))
        ext.append((c2[0] + rp2 * math.cos(a), c2[1] - rp2 * math.sin(a)))
    ext.append((ypied, zb + e))
    inte.append((ypied, zb))
    # le contour : ext (dessus / face avant) puis inte a rebours
    # ext suit la face superieure puis la face -Y de la verticale puis le DESSUS du pied
    return ext + list(reversed(inte))


def _cle(M, objets, P, degagement, angle):
    """Cle de remontage plate (palette ovale a rebord) vissee sous la platine sur l'axe du barillet."""
    bx, by = BARILLET
    res = []
    zp = -degagement                  # dessus de la palette
    z = zp + 0.16
    tige = [(0.0, zp - 0.05), (0.135, zp - 0.05), (0.135, z)]
    while z < -0.03:
        tige += [(0.15, z + 0.012), (0.125, z + 0.025)]
        z += 0.03
    tige += [(0.12, 0.0), (0.0, 0.0)]
    res.append(studio.revolution(P + 'Cle tige', tige, segments=32, mat=M['cle']))
    res.append(studio.revolution(P + 'Cle canon', [(0.0, zp - 0.04), (0.27, zp - 0.04), (0.25, zp + 0.06),
                                                   (0.17, zp + 0.14), (0.0, zp + 0.14)],
                                 conges=[0, 0.02, 0.03, 0.02, 0], segments=40, mat=M['cle']))
    pal = studio.boite_arrondie(P + 'Cle palette', 2.5, 0.9, 0.26, 0.44, chanfrein=0.09, segments=16,
                                position=(0.0, 0.0, zp - 0.26))
    champ = studio.boite_arrondie(P + 'champ', 2.18, 0.62, 0.2, 0.30, chanfrein=0.03, segments=16,
                                  position=(0.0, 0.0, zp - 0.26 - 0.17))
    studio.booleen(pal, champ)
    studio.appliquer(pal, M['cle'])
    res.append(pal)
    cle = _joindre(res, P + 'Cle')
    me = cle.data
    me.transform(Matrix.Translation((bx, by, 0.0)) @ Matrix.Rotation(math.radians(angle), 4, 'Z'))
    cle['meca_cle'] = True
    objets.append(cle)
    return cle


# ---------------------------------------------------------------------------
# Construction
# ---------------------------------------------------------------------------

def construire(finition='nickel', cle=True, degagement_cle=0.55, angle_cle=0.0, phase=0.0,
               pincer=True, note_en_prise=0, prefixe='Meca'):
    """Construit le mouvement 18 notes (voir le mode d'emploi en tete de fichier)."""
    if finition not in ('nickel', 'laiton'):
        raise ValueError("finition : 'nickel' ou 'laiton'")
    P = prefixe + '.'
    M = materiaux(finition, prefixe)
    objets = []
    pieces = {}

    pieces['platine'] = _platine(M, objets, P)
    corps, picots, roue, flasque, note = _cylindre(M, objets, P, phase=phase,
                                                   pincer=pincer and abs(phase) < 1e-9,
                                                   note_en_prise=note_en_prise)
    pieces.update(cylindre=corps, picots=picots, roue=roue, flasque=flasque)
    lame_p, levee = None, 0.0
    if note is not None:
        lame_p, levee = note[0], note[3]
    peigne, vis = _peigne(M, objets, P, lame_pincee=lame_p, levee=levee)
    pieces.update(peigne=peigne, vis=vis)
    pieces['barillet'] = _barillet(M, objets, P)
    pieces['carter'] = pieces['barillet']
    pieces['pont'], pieces['ailette'] = _regulateur(M, objets, P)
    if cle:
        pieces['cle'] = _cle(M, objets, P, degagement_cle, angle_cle)

    # recentrage : boite englobante (sans la cle) centree en X et Y, dessous a z = 0
    bpy.context.view_layer.update()
    sans_cle = [o for o in objets if not o.get('meca_cle', False)]
    mini, maxi = studio.boite_englobante(sans_cle)
    d = Vector((-(mini.x + maxi.x) / 2.0, -(mini.y + maxi.y) / 2.0, -mini.z))
    for o in objets:
        o.matrix_world = Matrix.Translation(d) @ o.matrix_world
    racine = studio.regrouper(objets, prefixe)
    bpy.context.view_layer.update()
    mini, maxi = studio.boite_englobante(sans_cle)
    dims = tuple(round(v, 4) for v in (maxi - mini))

    xs = [x + d.x for x in x_lames()]
    reperes = {
        'axe_cle': (BARILLET[0] + d.x, BARILLET[1] + d.y),
        'axe_cylindre': (YC + d.y, ZC + d.z),
        'x_cylindre': (X_CYL[0] + d.x, X_CYL[1] + d.x),
        'pointes_peigne': (Y_POINTE + d.y, Z_PEIGNE + d.z),
        'x_lames': xs,
        'hauteur_platine': Z_PLATINE + d.z,
        'boite': (tuple(mini), tuple(maxi)),
    }
    if note is not None:
        reperes['note_pincee'] = (note[0], note[1] + d.x, Y_POINTE + d.y, Z_PEIGNE + d.z, note[2], note[3])
    if cle:
        reperes['encombrement_cle'] = -degagement_cle - 0.26
    return {'racine': racine, 'dimensions': dims, 'objets': objets, 'pieces': pieces,
            'reperes': reperes, 'materiaux': M}


# ---------------------------------------------------------------------------
# Vues propres du mouvement seul
# ---------------------------------------------------------------------------

#: Vue d'ensemble : un peu plus haute que la « trois-quarts » du studio (le peigne
#: et les picots se lisent mieux), proche de l'angle des photos du fournisseur.
VUE_ENSEMBLE = dict(vue='trois-quarts', azimut=-25.0, elevation=40.0)

#: Macro : le picot de la 9e note (la, lame 6) souleve sa lame ; au-dessus des
#: pointes, l'escalier des 8 picots qui viennent de jouer (mi re# mi re# mi si re do).
#: Vue de l'avant un peu a gauche, longue focale, faible profondeur de champ.
#: cible et mise_au_point sont des decalages (cm) par rapport a la pointe pincee.
MACRO = dict(note_en_prise=8, azimut=-14.0, elevation=14.0, focale=150.0, ouverture=0.45,
             distance=7.0, cible=(0.36, 0.12, 0.07), mise_au_point=(0.0, -0.02, -0.03))


def scene_ensemble(finition='nickel'):
    studio.reinitialiser()
    return construire(finition=finition, cle=False)


def rendre_ensemble(fond, brouillon=True, finition='nickel', nom=None, **options):
    m = scene_ensemble(finition)
    kw = dict(VUE_ENSEMBLE)
    kw.update(options)
    return studio.rendre(nom or 'mecanisme-trois-quarts', fond, brouillon=brouillon, **kw)


def scene_macro(**options):
    p = dict(MACRO)
    p.update(options)
    studio.reinitialiser()
    m = construire(finition='nickel', cle=False, note_en_prise=p['note_en_prise'])
    return m, tuple(m['reperes']['note_pincee'][1:4]), p


def rendre_macro(fond, brouillon=True, nom=None, echantillons=220, dossier=None, **options):
    """Gros plan « chaque picot souleve une lame » (reglages : MACRO, remplacables
    par mot-cle). Le produit remplit l'image : l'avertissement « zone de fondu »
    du studio est attendu pour cette vue (fondu doux du bord vers le fond)."""
    m, pointe, p = scene_macro(**options)
    x, y, z = pointe
    c, f = p['cible'], p['mise_au_point']
    return studio.rendre(nom or 'mecanisme-macro', fond, vue='trois-quarts', azimut=p['azimut'],
                         elevation=p['elevation'], focale=p['focale'], ouverture=p['ouverture'],
                         mise_au_point=(x + f[0], y + f[1], z + f[2]),
                         cible=(x + c[0], y + c[1], z + c[2]), distance=p['distance'],
                         brouillon=brouillon, echantillons=echantillons, dossier=dossier)


if __name__ == '__main__':
    args = sys.argv[1:]
    mode = args[0] if args else 'brouillon'
    if mode == 'dore':
        fonds = [f for a in args[1:] for f in a.split(',') if f] or ['clair']
        for fd in fonds:
            r = rendre_ensemble(fd, brouillon=True, finition='laiton', nom='mecanisme-dore')
            print(r['png'], r['avertissements'])
    else:
        final = mode == 'final'
        vues = args[1].split(',') if len(args) > 1 else ['trois-quarts', 'macro']
        fonds = args[2].split(',') if len(args) > 2 else ['sombre', 'clair']
        for v in vues:
            for fd in fonds:
                if v == 'macro':
                    r = rendre_macro(fd, brouillon=not final)
                else:
                    r = rendre_ensemble(fd, brouillon=not final)
                print('RESULTAT', r['png'], r['webp'], r['avertissements'], '%.0f s' % r['duree'])
