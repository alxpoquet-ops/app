# -*- coding: utf-8 -*-
"""
acrylique.py : boite a musique en acrylique transparent (produit vedette),
mouvement 18 notes argente visible a l'interieur.

References : refs/acrylique-photo-1, 2, 4, 5 (photos du proprietaire ; la 3 est
l'emballage). Construction relevee sur les photos :
  * deux pieces en PMMA transparent de meme emprise : un SOCLE massif epais
    (environ le quart de la hauteur) et une CLOCHE a cinq faces posee dessus ;
    la ligne de joint se voit comme un trait horizontal fin au bas des parois ;
  * coins arrondis en plan, arete superieure de la cloche arrondie (double
    liseré blanc sur les photos), arete inferieure du socle adoucie ;
  * parois fines (~2,8 mm), le mouvement remplit presque toute la cavite
    (3 a 4 mm de jeu de chaque cote), cylindre a picots cote spectateur
    (mouvement tourne de 180 degres par rapport a son plan cote) ;
  * cle de remontage SOUS le socle, sur l'axe du barillet (on devine sa palette
    a travers la tranche du socle) : sa tige traverse le socle, sa palette tourne
    dans une poche ronde (legerement depolie) creusee sous le socle, la boite
    repose a plat sur le reste du dessous. Poche et palette ne se voient pas
    nettement sur les photos : formes supposees, gardees simples et discretes.

Lancement :
    PY=/tmp/claude-0/s/036622984608/scratchpad/rendu-venv/bin/python
    $PY acrylique.py                                   # brouillon trois-quarts, sombre
    $PY acrylique.py brouillon trois-quarts,dessus,heros sombre,clair
    $PY acrylique.py final heros clair                 # PNG + assets/rendus/acrylique-heros-clair.webp
    $PY acrylique.py tour sombre 0-7                   # plateau tournant, images 00 a 07
    $PY acrylique.py tour clair 8-15 --brouillon       # controle rapide (PNG seuls)

Dans un autre script :
    import acrylique
    studio.reinitialiser()
    pieces = acrylique.construire()      # dict : 'racine', 'socle', 'cloche', 'mouvement', ...
"""
import math
import os
import sys

import bpy
from mathutils import Vector

ICI = os.path.dirname(os.path.abspath(__file__))
if ICI not in sys.path:
    sys.path.insert(0, ICI)
import studio  # noqa: E402
import mecanisme  # noqa: E402

# ---------------------------------------------------------------------------
# Dimensions (cm), voir l'etude des photos dans le mode d'emploi ci-dessus.
# ---------------------------------------------------------------------------
LX = 6.00             # largeur (X), cote cylindre / barillet
LY = 5.90             # profondeur (Y)
R_PLAN = 0.75         # rayon des coins en plan (exterieur)
H_TOTALE = 3.95       # hauteur hors tout

# socle massif
H_SOCLE = 1.25        # epaisseur du socle (ligne de joint)
CONGE_SOCLE_BAS = 0.18
CONGE_SOCLE_HAUT = 0.035
MARCHE = 0.06         # plateau central qui centre la cloche (cache par la paroi)
JEU_MARCHE = 0.03     # jeu en plan entre le plateau et la paroi de la cloche
R_EVIDEMENT = 1.36    # poche ronde sous le socle, sur l'axe de la cle (la palette y tourne)
EVIDEMENT_PROF = 0.50 # profondeur de la poche
R_TROU_CLE = 0.20
RUGOSITE_ACRYLIQUE = 0.0  # poli (voir essais : micro-rugosite contre les motifs de refraction)
RUGOSITE_EVIDEMENT = 0.22  # faces usinees de la poche : acrylique legerement depoli
SEG_COINS = 24        # segments par coin arrondi (refraction sans facettes)
PAS_DENSIFICATION = 0.20  # longueur maxi des faces le long des parties droites

# cloche
EP_PAROI = 0.28
EP_DESSUS = 0.30
CONGE_HAUT = 0.16     # arete superieure exterieure (liseré fin sur les photos)
CONGE_PLAFOND = 0.12  # raccord paroi / plafond dans la cavite
CONGE_BAS_CLOCHE = 0.035
JOINT = 0.012         # lame d'air entre la cloche et le socle (trait de joint)

# mouvement
JEU_POSE = 0.005      # lame d'air sous la platine
ANGLE_MOUVEMENT = 180.0   # cylindre cote spectateur, comme sur les photos
ANGLE_CLE = 30.0      # palette presque entierement cachee sous la platine


def z_platine():
    return H_SOCLE + MARCHE + JEU_POSE


def mat_acrylique(nom='Acrylique'):
    return studio.mat_acrylique(nom, rugosite=RUGOSITE_ACRYLIQUE)


def _socle(mat):
    e = EP_PAROI + JEU_MARCHE
    profil = [
        (0.60, 0.0),                   # dessous plat (bouchon)
        (0.0, 0.0),                    # arete basse exterieure
        (0.0, H_SOCLE),                # arete haute (ligne de joint)
        (e, H_SOCLE),                  # portee de la cloche
        (e, H_SOCLE + MARCHE),
        (e + 0.40, H_SOCLE + MARCHE),  # dessus du plateau (bouchon)
    ]
    conges = [0.0, CONGE_SOCLE_BAS, CONGE_SOCLE_HAUT, 0.008, 0.025, 0.0]
    return studio.profil_arrondi('Acrylique.Socle', LX, LY, R_PLAN, profil, conges,
                                 segments=SEG_COINS, seg_conge=10, mat=mat)


def _cloche(mat):
    e, z0, z1 = EP_PAROI, H_SOCLE + JOINT, H_TOTALE
    zi = z1 - EP_DESSUS
    profil = [
        (e + 0.40, zi),     # plafond de la cavite (bouchon)
        (e, zi),
        (e, z0),            # bas de la paroi, cote interieur
        (0.0, z0),          # bas de la paroi, cote exterieur
        (0.0, z1),          # arete superieure
        (0.62, z1),         # dessus (bouchon)
    ]
    conges = [0.0, CONGE_PLAFOND, CONGE_BAS_CLOCHE * 0.6, CONGE_BAS_CLOCHE, CONGE_HAUT, 0.0]
    return studio.profil_arrondi('Acrylique.Cloche', LX, LY, R_PLAN, profil, conges,
                                 segments=SEG_COINS, seg_conge=16, mat=mat)


def _densifier(obj, pas=PAS_DENSIFICATION):
    """Recoupe les parties droites du contour (plans x = cte et y = cte) en bandes
    courtes. Sans cela chaque face droite d'un conge court d'un coin a l'autre ;
    coupee en deux triangles au rendu, elle interpole mal ses normales et la
    refraction dessine des zigzags le long des aretes (motifs en « M »)."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for axe, demi in ((0, LX / 2.0 - R_PLAN), (1, LY / 2.0 - R_PLAN)):
        n = max(1, int(math.ceil(2 * demi / pas)))
        for k in range(1, n):
            c = -demi + 2 * demi * k / n
            co = [0.0, 0.0, 0.0]
            no = [0.0, 0.0, 0.0]
            co[axe], no[axe] = c, 1.0
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=co, plane_no=no)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    studio.lisser(obj)
    return obj


def _retrait(x, y):
    """Distance d'un point (x, y) au contour exterieur, comptee vers l'interieur."""
    hx, hy, r = LX / 2.0, LY / 2.0, R_PLAN
    qx, qy = abs(x) - hx + r, abs(y) - hy + r
    dehors = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r
    return -dehors


def _depolir_evidement(socle, mat_depoli, axe):
    """Donne aux faces de la poche de la cle (paroi et plafond, usinees) un
    acrylique legerement depoli : la cle s'y devine floue, comme sur les photos."""
    me = socle.data
    # le booleen laisse un emplacement de materiau vide (celui du percage) : le retirer
    for i in reversed(range(len(me.materials))):
        if me.materials[i] is None and not any(p.material_index == i for p in me.polygons):
            me.materials.pop(index=i)
    me.materials.append(mat_depoli)
    idx = len(me.materials) - 1
    n = 0
    for poly in me.polygons:
        c = poly.center
        if 0.004 < c.z < EVIDEMENT_PROF + 0.004 and math.hypot(c.x - axe[0], c.y - axe[1]) < R_EVIDEMENT + 0.01:
            poly.material_index = idx
            n += 1
    me.update()
    return n


def construire(cle=True, angle_cle=ANGLE_CLE, mat=None):
    """Construit la boite complete, posee sur z = 0, centree, face avant vers -Y.

    Retour : dict 'racine' (Empty parent de tout), 'socle', 'cloche',
    'mouvement' (dict de mecanisme.construire), 'materiau'.
    """
    mat = mat or mat_acrylique()
    socle = _densifier(_socle(mat))
    cloche = _densifier(_cloche(mat))

    zp = z_platine()
    # cle : palette logee dans l'evidement, a 0,06 cm au-dessus de la table
    degagement = zp - 0.06 - 0.26
    m = mecanisme.construire(finition='nickel', cle=cle, degagement_cle=degagement,
                             angle_cle=angle_cle, prefixe='Meca')
    racine_m = m['racine']
    studio.placer(racine_m, position=(0.0, 0.0, zp))
    studio.tourner(racine_m, ANGLE_MOUVEMENT)
    bpy.context.view_layer.update()

    # poche ronde sous le socle et percage de la tige, sur l'axe du barillet
    ax, ay = m['reperes']['axe_cle']
    p = racine_m.matrix_world @ Vector((ax, ay, 0.0))
    poche = studio.cylindre('Acrylique.Poche', R_EVIDEMENT, EVIDEMENT_PROF + 0.2, chanfrein=0.06,
                            segments=96, position=(p.x, p.y, -0.2))
    studio.booleen(socle, poche)
    trou = studio.cylindre('Acrylique.TrouCle', R_TROU_CLE, H_SOCLE + MARCHE + 0.4,
                           chanfrein=0.0, segments=40, position=(p.x, p.y, EVIDEMENT_PROF - 0.2))
    studio.booleen(socle, trou)
    _depolir_evidement(socle, studio.mat_acrylique('Acrylique.Depoli', rugosite=RUGOSITE_EVIDEMENT),
                       (p.x, p.y))
    if cle:
        # le canon de la cle doit rester sous le plafond de la poche
        haut_canon = zp - degagement + 0.14
        assert haut_canon < EVIDEMENT_PROF - 0.01, haut_canon

    racine = studio.regrouper([socle, cloche, racine_m], 'Acrylique')
    return {'racine': racine, 'socle': socle, 'cloche': cloche, 'mouvement': m, 'materiau': mat}


# ---------------------------------------------------------------------------
# Prises de vue
# ---------------------------------------------------------------------------
VUES = {
    # nom du fichier : parametres de studio.rendre()
    'trois-quarts': dict(vue='trois-quarts', taille=(1600, 1200), marge=1.32),
    'dessus': dict(vue='dessus', taille=(1600, 1200), marge=1.30),
    # image d'ouverture : carree, beaucoup d'air, legere profondeur de champ
    # (ouverture 1,2 : l'arriere de la cloche s'adoucit a peine)
    'heros': dict(vue='heros', taille=(1600, 1600), marge=1.55, ouverture=1.2),
}

#: Plateau tournant : camera et lampes fixes, le produit tourne de PAS_TOUR
#: degres par image ; cadrage calcule sur un gabarit cylindrique invisible qui
#: enveloppe le produit dans toutes ses orientations (cadrage identique d'une
#: image a l'autre, produit toujours hors de la bande de fondu).
TOUR = dict(azimut=-35.0, elevation=24.0, focale=85, marge=1.42, decalage=(-0.03, 0.0), taille=(720, 720),
            echantillons=96)
PAS_TOUR = 15.0
NB_TOUR = 24
DOSSIER_TOUR = studio.RACINE + '/assets/rendus/tour'


def rendre_vue(vue, fond, brouillon=True, **options):
    reglages = dict(VUES[vue])
    reglages.update(options)
    return studio.rendre('acrylique-' + vue, fond, brouillon=brouillon, **reglages)


def gabarit_tour():
    """Cylindre invisible (hors rendu, hors cadrage par defaut) qui contient le
    produit quelle que soit sa rotation autour de la verticale de l'origine."""
    pts = studio._points_produit()
    rayon = float(max((pts[:, 0] ** 2 + pts[:, 1] ** 2) ** 0.5)) + 0.01
    haut = float(pts[:, 2].max())
    g = studio.cylindre('Acrylique.GabaritTour', rayon, haut, chanfrein=0.0, segments=72)
    g.hide_render = True
    g['hors_cadrage'] = True
    return g


def tour(fond, indices, brouillon=False, pieces=None, **options):
    """Images du plateau tournant d'indices donnes (0..23) pour un fond.

    Finals : WebP <DOSSIER_TOUR>/acrylique-<fond>-NN.webp (+ PNG de travail
    rendus-png/tour-acrylique-NN-<fond>.png). Brouillon : PNG seul.
    """
    import shutil
    pieces = pieces or construire()
    racine = pieces['racine']
    gabarit = gabarit_tour()
    reglages = dict(TOUR)
    reglages.update(options)
    angle_courant = 0.0
    resultats = []
    tmp = os.path.join(studio.DOSSIER_PNG, '_tour')
    for i in indices:
        angle = PAS_TOUR * i
        studio.tourner(racine, angle - angle_courant)
        angle_courant = angle
        r = studio.rendre('tour-acrylique-%02d' % i, fond, brouillon=brouillon, dossier=tmp,
                          cadrer_sur=[gabarit], **reglages)
        if r['webp']:
            os.makedirs(DOSSIER_TOUR, exist_ok=True)
            final = os.path.join(DOSSIER_TOUR, 'acrylique-%s-%02d.webp' % (fond, i))
            shutil.move(r['webp'], final)
            r['webp'] = final
        resultats.append(r)
        print('TOUR', i, '%.0f deg' % angle, r['png'], r['webp'], r['avertissements'],
              {k: r['statistiques'].get(k) for k in ('produit_dans_fondu', 'ombre_dans_fondu',
                                                      'ecart_bord_webp')}, '%.0f s' % r['duree'])
    studio.tourner(racine, -angle_courant)
    return resultats


def _indices(texte):
    res = []
    for bloc in texte.split(','):
        if '-' in bloc:
            a, b = bloc.split('-')
            res += list(range(int(a), int(b) + 1))
        else:
            res.append(int(bloc))
    return res


def main(argv):
    mode = argv[0] if argv else 'brouillon'
    if mode == 'tour':
        fond = argv[1] if len(argv) > 1 else 'sombre'
        indices = _indices(argv[2]) if len(argv) > 2 else list(range(NB_TOUR))
        studio.reinitialiser()
        tour(fond, indices, brouillon='--brouillon' in argv)
        return
    vues = argv[1].split(',') if len(argv) > 1 else ['trois-quarts']
    fonds = argv[2].split(',') if len(argv) > 2 else ['sombre']
    studio.reinitialiser()
    construire()
    for v in vues:
        for f in fonds:
            r = rendre_vue(v, f, brouillon=(mode != 'final'))
            print('RESULTAT', r['png'], r['webp'], r['avertissements'],
                  {k: r['statistiques'].get(k) for k in ('ecart_bord_png', 'ecart_bord_webp',
                                                          'produit_dans_fondu', 'ombre_dans_fondu')},
                  '%.0f s' % r['duree'])


if __name__ == '__main__':
    main(sys.argv[1:])
