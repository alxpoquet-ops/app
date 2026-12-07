# -*- coding: utf-8 -*-
"""
manivelle.py : petite boite a musique a manivelle en contreplaque decoupe au
laser, assemblage a queues droites (entailles), FERMEE, couvercle vierge.

Reference : refs/manivelle-fournisseur.png (annonce fournisseur ; interface,
prix et motifs graves ignores). Ce qu'on y lit :
  * contreplaque mince (3 plis visibles en chant), face creme, chants brules
    par le laser : plis brun clair separes de lignes de colle sombres ;
  * parois assemblees par entailles fines aux quatre aretes verticales ;
  * couvercle plat pose sur les parois avant et arriere, ENTRE les deux parois
    laterales (qui montent jusqu'a son dessus) ;
  * fond a tenons traversants : petites mortaises rectangulaires au bas des
    parois, ou affleurent les bouts brules des tenons ;
  * manivelle sur la paroi droite, pres du haut et vers l'arriere : fil d'acier
    coude en S doux pres de la paroi, partie droite, puis manchon-poignee
    cylindrique chrome (~ 6 mm x 9 mm, bout plat) enfile sur le fil avec une
    rondelle sombre a sa base ; saillie totale ~ 2,4 cm.

Lancement :
    PY=/tmp/claude-0/s/036622984608/scratchpad/rendu-venv/bin/python
    $PY manivelle.py                                 # brouillons trois-quarts + profil, sombre
    $PY manivelle.py brouillon trois-quarts,profil sombre,clair
    $PY manivelle.py final profil clair              # PNG + assets/rendus/manivelle-profil-clair.webp
    $PY manivelle.py gros-plan                       # controle des assemblages (brouillon)
    $PY manivelle.py brouillon gros-plan-manivelle clair   # controle de la manivelle
    # essais : cle=valeur remplace un parametre de rendre(), angle= l'angle du bras,
    # nom= le nom de sortie (ne jamais lancer un essai en mode final sans nom=)
    $PY manivelle.py brouillon profil sombre nom=essai azimut=45 elevation=8 angle=-30
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio  # noqa: E402
import erable  # noqa: E402  (outils de noeuds, bois massif procedural)

# ---------------------------------------------------------------------------
# Dimensions (cm)
# ---------------------------------------------------------------------------
LARG = 6.4          # X (paroi avant, parallele a l'arbre de la manivelle)
PROF = 5.2          # Y
HAUT = 4.2          # Z (dessus du couvercle)
EP = 0.30           # epaisseur du contreplaque
H_PAROI = HAUT - EP  # parois avant/arriere : le couvercle repose dessus
N_ENTAILLES = 9     # segments d'entailles sur la hauteur des parois avant/arriere
JEU = 0.010         # trait de coupe laser entre pieces emboitees
JEU_COUV = 0.015    # jeu du couvercle entre les parois laterales
Z_FOND = 0.30       # dessous du fond (tenons visibles dans les mortaises)
TENONS_AV = (-2.5, -1.25, 0.0, 1.25, 2.5)   # centres en X, parois avant/arriere
TENONS_COTE = (-1.5, 0.0, 1.5)              # centres en Y, parois laterales
L_TENON = 0.60

# manivelle (paroi droite +X). Proportions relevees sur les quatre manivelles
# nettes de l'annonce (boite ouverte au centre, boite noire en bas a droite,
# boites de gauche et du haut) a l'echelle de la boite (6,4 cm de large) :
#   * fil d'acier d'environ 1,8 a 2 mm qui sort de la paroi sans bague, coude
#     en S doux tout pres de la paroi (deport ~ 0,4 a 0,5 cm) ;
#   * puis une partie droite aussi longue que la poignee (~ 0,7 a 0,9 cm) ;
#   * poignee : manchon chrome satine ~ 0,6 cm de diametre sur ~ 0,9 cm, bout
#     plat a arete arrondie, enfile sur le fil avec une rondelle sombre a sa
#     base (anneau noir bien visible sur la boite noire) ;
#   * saillie totale ~ 2,3 a 2,4 cm, axe de la poignee parallele a l'arbre.
Y_ARBRE = 0.75      # vers l'arriere
Z_ARBRE = 3.05      # pres du haut
R_TIGE = 0.095
R_TROU = 0.13
SORTIE = 0.30       # longueur droite hors paroi avant le coude
DEPORT = 0.46       # entraxe arbre / poignee (bras du coude en S)
AVANCE_COUDE = 0.30  # le coude est oblique : il avance aussi vers l'exterieur
L_DROIT = 0.72      # partie droite entre le coude et la rondelle
RAYON_COUDE = 0.17
ANGLE_BRAS = 18.0   # 0 = poignee sous l'arbre ; >0 = bras incline vers l'avant (-Y)
R_RONDELLE = 0.215
EP_RONDELLE = 0.05
L_POIGNEE = 0.88
R_POIGNEE = 0.29

# Teintes : faces releves sur les boites naturelles de l'annonce ~ (213, 201, 152)
# sous eclairage chaud -> creme legerement jaune ; chants : plis ~ (160, 140, 110)
# et lignes de colle ~ (95, 80, 60) sur photo, assombris pour l'albedo.
COULEURS_FACE = ('#dccdab', '#c6b18b')
CHANT_PLI = '#9c8770'
CHANT_PLI_CLAIR = '#b09b80'
CHANT_COLLE = '#463829'


# ---------------------------------------------------------------------------
# Materiaux
# ---------------------------------------------------------------------------
def mat_face(nom, graine, axe='X'):
    """Placage du contreplaque (deroule) : veinage large et doux, fibres fines."""
    return erable.mat_bois_massif(nom, COULEURS_FACE, axe=axe, pas=0.24, centre=(2.0, 9.0),
                                  pente=(0.07, 0.015), onde=0.45, contraste=0.42, fibres=0.30,
                                  pores=0.16, bout=0.0, rugosite=0.55, graine=graine, ton=0.40)


def mat_chant(nom='Chant laser', graine=0.0):
    """Chant de contreplaque decoupe au laser, en coordonnees objet du panneau
    (epaisseur le long de z local, de 0 a EP) : trois plis brun clair de teintes
    inegales, deux lignes de colle sombres d'epaisseur irreguliere, aretes un
    peu plus brulees, brulure inegale et stries de coupe dans l'epaisseur."""
    mat, a = erable.nouveau_materiau(nom)
    tc = a.n('ShaderNodeTexCoord')
    obj = tc.outputs['Object']
    s = a.n('ShaderNodeSeparateXYZ', {0: obj})
    p = a.m('DIVIDE', s.outputs[2], EP)                  # 0..1 dans l'epaisseur
    # plis ondules a deux echelles (deroulage, pressage)
    o1 = a.bruit(obj, (0.9, 0.9, 0.0), 1.0, 0.5, (graine * 3.3, graine, 0.0))
    o2 = a.bruit(obj, (7.0, 7.0, 0.0), 1.0, 0.5, (0.0, graine * 1.7, 0.0))
    p = a.m('ADD', p, a.m('MULTIPLY', a.m('SUBTRACT', o1.outputs[0], 0.5), 0.12))
    p = a.m('ADD', p, a.m('MULTIPLY', a.m('SUBTRACT', o2.outputs[0], 0.5), 0.05))
    d1 = a.m('ABSOLUTE', a.m('SUBTRACT', p, 1.0 / 3.0))
    d2 = a.m('ABSOLUTE', a.m('SUBTRACT', p, 2.0 / 3.0))
    # lignes de colle d'epaisseur variable
    ec = a.bruit(obj, (3.0, 3.0, 0.0), 1.0, 0.5, (graine * 2.9, 0.0, 0.0))
    e0 = a.plage(ec.outputs[0], 0.3, 0.7, 0.008, 0.030)
    e1 = a.m('ADD', e0, 0.022)
    colle = a.m('MAXIMUM', a.plage(d1, e0, e1, 1.0, 0.0), a.plage(d2, e0, e1, 1.0, 0.0))
    arete = a.m('MAXIMUM', a.plage(p, 0.0, 0.07, 0.6, 0.0), a.plage(p, 0.93, 1.0, 0.0, 0.6))
    # teinte propre a chaque pli
    pli = a.m('FLOOR', a.m('MINIMUM', a.m('MAXIMUM', a.m('MULTIPLY', p, 3.0), 0.0), 2.99))
    t_pli = a.bruit_1d(a.m('ADD', a.m('MULTIPLY', pli, 1.73), 5.0 + graine * 2.3))
    t_pli = a.m('MULTIPLY', a.m('SUBTRACT', t_pli, 0.5), 0.55)
    # brulure irreguliere le long du chant, stries de coupe (dans l'epaisseur), grain carbonise
    brul = a.bruit(obj, (2.2, 2.2, 2.2), 2.0, 0.55, (graine * 5.1, 0.0, 0.0))
    stries = a.bruit(obj, (38.0, 38.0, 1.6), 1.0, 0.5, (0.0, 0.0, graine))
    fin = a.bruit(obj, (70.0, 70.0, 25.0), 2.0, 0.6, (0.0, graine * 2.0, 0.0))
    fac_clair = a.m('ADD', a.plage(brul.outputs[0], 0.32, 0.72, 0.0, 1.0), t_pli, borne=True)
    base = a.melange(fac_clair, studio.rvb(CHANT_PLI), studio.rvb(CHANT_PLI_CLAIR))
    sombre = studio.rvb(CHANT_COLLE)
    f_sombre = a.m('ADD', colle, a.m('MULTIPLY', arete, 0.55))
    f_sombre = a.m('ADD', f_sombre, a.m('MULTIPLY', a.m('SUBTRACT', stries.outputs[0], 0.5), 0.40))
    f_sombre = a.m('ADD', f_sombre, a.m('MULTIPLY', a.m('SUBTRACT', fin.outputs[0], 0.5), 0.45), borne=True)
    teinte = a.melange(f_sombre, base, sombre)
    relief = a.m('ADD', a.m('MULTIPLY', fin.outputs[0], 0.5),
                 a.m('ADD', a.m('MULTIPLY', stries.outputs[0], 0.4), a.m('MULTIPLY', colle, -0.4)))
    bosse = a.n('ShaderNodeBump', {'Strength': 0.14, 'Distance': 0.01, 'Height': relief})
    rug = a.m('ADD', 0.74, a.m('MULTIPLY', colle, 0.12), borne=True)
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': teinte, 'Metallic': 0.0, 'Roughness': rug, 'IOR': 1.5,
        'Specular IOR Level': 0.25, 'Normal': bosse.outputs[0],
    })
    a.sortie(bsdf.outputs[0])
    return mat


# ---------------------------------------------------------------------------
# Geometrie : panneaux de contreplaque
# ---------------------------------------------------------------------------
def _pave_local(nom, u0, u1, v0, v1, w0, w1):
    sommets = [(u0, v0, w0), (u1, v0, w0), (u1, v1, w0), (u0, v1, w0),
               (u0, v0, w1), (u1, v0, w1), (u1, v1, w1), (u0, v1, w1)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(nom)
    me.from_pydata(sommets, [], faces)
    me.update()
    o = bpy.data.objects.new(nom, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def panneau(nom, contour, matrice, mortaises=(), percages=(), mat_f=None, mat_c=None, biseau=0.016):
    """Panneau plat de contreplaque.

    contour : polygone (u, v) dans le plan du panneau (sens trigonometrique) ;
    epaisseur EP le long de w (z local, 0 = face interieure, EP = exterieure).
    mortaises : rectangles (u0, u1, v0, v1) evides ; percages : (u, v, rayon).
    matrice : repere du panneau dans le monde (colonnes u, v, w + origine).
    Faces (normale selon w) -> mat_f ; chants -> mat_c.
    """
    n = len(contour)
    sommets = [(u, v, 0.0) for u, v in contour] + [(u, v, EP) for u, v in contour]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    me = bpy.data.meshes.new(nom)
    me.from_pydata(sommets, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    obj = bpy.data.objects.new(nom, me)
    bpy.context.scene.collection.objects.link(obj)
    for k, (u0, u1, v0, v1) in enumerate(mortaises):
        outil = _pave_local('%s.mortaise%d' % (nom, k), u0, u1, v0, v1, -0.1, EP + 0.1)
        studio.booleen(obj, outil)
    for k, (u, v, r) in enumerate(percages):
        outil = studio.cylindre('%s.percage%d' % (nom, k), r, EP + 0.2, axe='Z', chanfrein=0.0,
                                segments=40, position=(u, v, -0.1))
        studio.booleen(obj, outil)
    obj.data.materials.clear()
    obj.data.materials.append(mat_f)
    obj.data.materials.append(mat_c)
    for poly in obj.data.polygons:
        poly.material_index = 0 if abs(poly.normal.z) > 0.99 else 1
    obj.data.update()
    studio.biseau(obj, largeur=biseau, segments=2, angle=30)
    obj.matrix_world = matrice
    return obj


def _repere(u, v, w, origine):
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0], m[i][1], m[i][2], m[i][3] = u[i], v[i], w[i], origine[i]
    return m


def _bord_entaille(plein, retrait, n, garde_pairs, h_paroi, h_total):
    """Points (u, v) d'un bord vertical a entailles, du bas vers le haut.

    plein = abscisse du bord sur un segment plein ; retrait = abscisse sur un
    segment entaille ; segments pairs pleins si garde_pairs. Le trait de coupe
    (JEU) est retire des segments pleins aux jonctions internes. Au-dessus de
    h_paroi (jusqu'a h_total) le bord reste plein."""
    hs = h_paroi / n
    pts = []
    for k in range(n):
        est_plein = (k % 2 == 0) == garde_pairs
        z0, z1 = k * hs, (k + 1) * hs
        s = 1.0 if est_plein else -1.0
        a = z0 + (s * JEU / 2 if k > 0 else 0.0)
        b = z1 - (s * JEU / 2 if k < n - 1 else 0.0)
        x = plein if est_plein else retrait
        pts += [(x, a), (x, b)]
    if h_total > h_paroi + 1e-9:
        if pts[-1][0] == plein:
            pts[-1] = (plein, h_total)
        else:
            pts += [(plein, h_paroi), (plein, h_total)]
    return pts


def _contour_symetrique(droite):
    """Ferme un contour symetrique par rapport a u = 0 a partir de son bord droit."""
    gauche = [(-u, v) for u, v in reversed(droite)]
    return _sens_trigo(droite + gauche)


def contour_cote():
    """Paroi laterale (u le long de la profondeur) : pleine hauteur, segments
    pairs pleins jusqu'aux bords avant/arriere, pleine au niveau du couvercle."""
    hu = PROF / 2.0
    return _contour_symetrique(_bord_entaille(hu, hu - EP - JEU, N_ENTAILLES, True, H_PAROI, HAUT))


def contour_avant():
    """Paroi avant/arriere (u le long de la largeur) : hauteur H_PAROI, segments
    impairs pleins jusqu'aux bords, segments pairs entailles."""
    hu = LARG / 2.0
    return _contour_symetrique(_bord_entaille(hu, hu - EP - JEU, N_ENTAILLES, False, H_PAROI, H_PAROI))


def _sens_trigo(pts):
    aire = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        aire += x0 * y1 - x1 * y0
    return pts if aire > 0 else list(reversed(pts))


def contour_fond():
    hx, hy = LARG / 2.0 - EP, PROF / 2.0 - EP
    l2 = L_TENON / 2.0
    pts = []
    # bas (y = -hy) de gauche a droite, tenons vers -Y
    pts.append((-hx, -hy))
    for c in TENONS_AV:
        pts += [(c - l2, -hy), (c - l2, -hy - EP), (c + l2, -hy - EP), (c + l2, -hy)]
    pts.append((hx, -hy))
    for c in TENONS_COTE:
        pts += [(hx, c - l2), (hx + EP, c - l2), (hx + EP, c + l2), (hx, c + l2)]
    pts.append((hx, hy))
    for c in reversed(TENONS_AV):
        pts += [(c + l2, hy), (c + l2, hy + EP), (c - l2, hy + EP), (c - l2, hy)]
    pts.append((-hx, hy))
    for c in reversed(TENONS_COTE):
        pts += [(-hx, c + l2), (-hx - EP, c + l2), (-hx - EP, c - l2), (-hx, c - l2)]
    return _sens_trigo(pts)


def _arrondir_3d(points, rayon, n=8):
    """Polyligne 3D aux coins arrondis (arcs de rayon donne)."""
    pts = [Vector(p) for p in points]
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        p, a, b = pts[i], (pts[i - 1] - pts[i]), (pts[i + 1] - pts[i])
        la, lb = a.length, b.length
        a.normalize()
        b.normalize()
        ang = a.angle(b)
        if ang > math.pi - 1e-3:
            out.append(p)
            continue
        t = min(rayon / math.tan(ang / 2.0), la * 0.5, lb * 0.5)
        r = t * math.tan(ang / 2.0)
        bis = (a + b).normalized()
        centre = p + bis * (r / math.sin(ang / 2.0))
        d0 = (p + a * t) - centre
        d1 = (p + b * t) - centre
        axe = d0.cross(d1).normalized()
        theta = d0.angle(d1)
        for k in range(n + 1):
            q = Matrix.Rotation(theta * k / n, 3, axe) @ d0
            out.append(centre + q)
    out.append(pts[-1])
    return out


def tige(nom, points, rayon, mat):
    """Fil d'acier : courbe a section ronde le long d'une polyligne 3D."""
    cu = bpy.data.curves.new(nom, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = rayon
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points):
        p.co = (q[0], q[1], q[2], 1.0)
    o = bpy.data.objects.new(nom + '.courbe', cu)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.curves.remove(cu)
    obj = bpy.data.objects.new(nom, me)
    bpy.context.scene.collection.objects.link(obj)
    studio.lisser(obj, angle=60)
    studio.appliquer(obj, mat)
    return obj


def manivelle(hx, angle_bras=ANGLE_BRAS):
    """Manivelle de la paroi droite (x = hx) : fil d'acier coude en S, rondelle
    sombre, manchon-poignee chrome satine enfile sur le bout du fil."""
    acier = studio.mat_metal('acier_poli')
    chrome = studio.mat_metal('Chrome poignee', couleur=(0.64, 0.65, 0.66), rugosite=0.16)
    rondelle_m = studio.mat_plastique('#2b2a29', rugosite=0.42, nom='Rondelle sombre')
    a = math.radians(angle_bras)
    bras = Vector((0.0, -math.sin(a), -math.cos(a)))       # direction du deport
    p0 = Vector((hx - EP - 0.35, Y_ARBRE, Z_ARBRE))         # l'arbre traverse la paroi
    p1 = Vector((hx + SORTIE, Y_ARBRE, Z_ARBRE))
    p2 = p1 + Vector((AVANCE_COUDE, 0, 0)) + bras * DEPORT
    x_rondelle = p2.x + L_DROIT
    x0 = x_rondelle + EP_RONDELLE + 0.004                   # base de la poignee
    p3 = Vector((x0 + L_POIGNEE - 0.08, p2.y, p2.z))        # le fil finit dans la poignee
    chemin = _arrondir_3d([p0, p1, p2, p3], RAYON_COUDE, 10)
    objets = [tige('Manivelle.Tige', chemin, R_TIGE, acier)]
    cy, cz = p2.y, p2.z
    objets.append(studio.cylindre('Manivelle.Rondelle', R_RONDELLE, EP_RONDELLE, axe='X',
                                  chanfrein=0.014, segments=48,
                                  position=(x_rondelle + EP_RONDELLE / 2.0, cy, cz), mat=rondelle_m))
    # profil explicite : leger chanfrein a la base, bout plat a arete arrondie
    # (r = 0,06) comme sur l'annonce. Une face plane renvoie un reflet uniforme et
    # se lit comme un embout (un dome dessinait une encoche trompeuse).
    R, L, ra, cb = R_POIGNEE, L_POIGNEE, 0.06, 0.035
    profil = [(0.0, 0.0), (R - cb, 0.0)]
    for k in range(1, 5):
        phi = math.radians(90.0 * k / 4)
        profil.append((R - cb + cb * math.sin(phi), cb - cb * math.cos(phi)))
    profil.append((R, L - ra))
    for k in range(1, 9):
        phi = math.radians(90.0 * k / 8)
        profil.append((R - ra + ra * math.cos(phi), L - ra + ra * math.sin(phi)))
    profil.append((0.0, L))
    poignee = studio.revolution('Manivelle.Poignee', profil, segments=64, axe='X', mat=chrome)
    # face d'embout dressee au tour : stries concentriques (anisotropie radiale
    # autour de l'axe X local) ; un chrome miroir y refleterait le noir du studio
    # et se lirait comme un tube creux
    poignee.data.materials.append(studio.mat_metal('Embout', couleur=(0.62, 0.63, 0.64), rugosite=0.26,
                                                   anisotropie=0.85, axe='X'))
    for poly in poignee.data.polygons:
        if poly.normal.x > 0.97:
            poly.material_index = 1
    # revolution axe X : le z du profil devient x ; placer la base en x0
    studio.placer(poignee, position=(x0, cy, cz))
    objets.append(poignee)
    return objets


def construire(angle_bras=ANGLE_BRAS):
    objets = []
    hx, hy = LARG / 2.0, PROF / 2.0
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    l2 = L_TENON / 2.0 + JEU
    zf0, zf1 = Z_FOND - JEU, Z_FOND + EP + JEU

    # parois laterales (u = Y pour la droite, -Y pour la gauche)
    mort_cote = [(c - l2, c + l2, zf0, zf1) for c in TENONS_COTE]
    perc = [(Y_ARBRE, Z_ARBRE, R_TROU)]
    objets.append(panneau('Manivelle.CoteDroit', contour_cote(),
                          _repere(Y, Z, X, (hx - EP, 0, 0)), mort_cote, perc,
                          mat_face('Face cote droit', 1.0, axe='X'), mat_chant('Chant cote droit', 1.0)))
    objets.append(panneau('Manivelle.CoteGauche', contour_cote(),
                          _repere(-Y, Z, -X, (-hx + EP, 0, 0)),
                          [(-u1, -u0, v0, v1) for u0, u1, v0, v1 in mort_cote], (),
                          mat_face('Face cote gauche', 2.0, axe='X'), mat_chant('Chant cote gauche', 2.0)))
    # parois avant / arriere
    mort_av = [(c - l2, c + l2, zf0, zf1) for c in TENONS_AV]
    objets.append(panneau('Manivelle.Avant', contour_avant(),
                          _repere(X, Z, -Y, (0, -hy + EP, 0)), mort_av, (),
                          mat_face('Face avant', 3.0, axe='X'), mat_chant('Chant avant', 3.0)))
    objets.append(panneau('Manivelle.Arriere', contour_avant(),
                          _repere(-X, Z, Y, (0, hy - EP, 0)),
                          [(-u1, -u0, v0, v1) for u0, u1, v0, v1 in mort_av], (),
                          mat_face('Face arriere', 4.0, axe='X'), mat_chant('Chant arriere', 4.0)))
    # fond a tenons
    objets.append(panneau('Manivelle.Fond', contour_fond(),
                          _repere(X, Y, Z, (0, 0, Z_FOND)), (), (),
                          mat_face('Face fond', 5.0, axe='X'), mat_chant('Chant fond', 5.0)))
    # couvercle : entre les parois laterales, pose sur l'avant et l'arriere
    hc = hx - EP - JEU_COUV
    couv = [(-hc, -hy), (hc, -hy), (hc, hy), (-hc, hy)]
    objets.append(panneau('Manivelle.Couvercle', couv,
                          _repere(X, Y, Z, (0, 0, H_PAROI + 0.008)), (), (),
                          mat_face('Face couvercle', 6.0, axe='X'), mat_chant('Chant couvercle', 6.0)))

    # manivelle
    objets += manivelle(hx, angle_bras)
    return studio.regrouper(objets, 'Manivelle')


# ---------------------------------------------------------------------------
# Prises de vue
# ---------------------------------------------------------------------------
VUES = {
    # trois-quarts depuis l'avant droit : la manivelle (paroi droite) est visible
    'trois-quarts': dict(vue='trois-quarts', azimut=35.0, marge=1.3, decalage=(-0.02, 0.0)),
    # profil droit, appareil bas : la paroi de la manivelle domine et la poignee
    # sort de la silhouette de la boite (fil coude et manchon lisibles sur le fond)
    'profil': dict(vue='profil', azimut=50.0, elevation=11.0, marge=1.45, decalage=(-0.04, 0.0)),
    'gros-plan': dict(vue='trois-quarts', azimut=35.0, focale=135, marge=0.6),
    'gros-plan-manivelle': dict(vue='trois-quarts', azimut=35.0, focale=135, marge=1.6,
                                cadrer_sur=('Manivelle.Tige', 'Manivelle.Poignee')),
}
#: angle du bras de la manivelle propre a une vue (la manivelle tourne librement)
ANGLES_VUE = {'profil': -30.0, 'gros-plan-manivelle': -30.0}


def _valeur(v):
    try:
        return float(v)
    except ValueError:
        if ',' in v:
            return tuple(float(x) for x in v.split(','))
        return v


def main(argv):
    """argv : mode vues fonds [cle=valeur ...] ; les cles remplacent les
    parametres de rendre() (azimut=50 elevation=10 marge=1.4 decalage=-0.03,0),
    angle=.. fixe l'angle du bras, nom=.. renomme la sortie (essais)."""
    mode = argv[0] if argv else 'brouillon'
    if mode == 'gros-plan':
        mode, argv = 'brouillon', ['brouillon', 'gros-plan'] + argv[1:]
    vues = argv[1].split(',') if len(argv) > 1 else ['trois-quarts', 'profil']
    fonds = argv[2].split(',') if len(argv) > 2 else ['sombre']
    extra = dict(x.split('=', 1) for x in argv[3:])
    nom = extra.pop('nom', None)
    angle_force = extra.pop('angle', None)
    extra = {k: _valeur(v) for k, v in extra.items()}
    angle_courant = None
    for v in vues:
        angle = float(angle_force) if angle_force is not None else ANGLES_VUE.get(v, ANGLE_BRAS)
        if angle != angle_courant:
            studio.reinitialiser()
            construire(angle)
            angle_courant = angle
        for f in fonds:
            p = dict(VUES[v])
            p.update(extra)
            if 'cadrer_sur' in p:
                p['cadrer_sur'] = [bpy.data.objects[n] for n in p['cadrer_sur']]
            r = studio.rendre(nom or ('manivelle-' + v), f, brouillon=(mode != 'final'), **p)
            print('RESULTAT', r['png'], r['webp'], r['avertissements'],
                  {k: r['statistiques'].get(k) for k in ('ecart_bord_png', 'ecart_bord_webp')},
                  '%.0f s' % r['duree'])


if __name__ == '__main__':
    main(sys.argv[1:])
