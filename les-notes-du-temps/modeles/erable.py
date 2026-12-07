# -*- coding: utf-8 -*-
"""
erable.py : petite boite a musique carree en erable, FERMEE (couvercle vierge).

Reference : moitie droite de refs/ecrin-bijoux-et-erable.png (boite tenue dans
une main) ; la moitie gauche (ecrin de la meme famille, ouvert) renseigne sur la
construction : couvercle et corps massifs separes par une ligne de joint, coins
arrondis en plan, aretes adoucies.

Lancement :
    PY=/tmp/claude-0/s/036622984608/scratchpad/rendu-venv/bin/python
    $PY erable.py                                  # brouillons trois-quarts + face, sombre
    $PY erable.py brouillon trois-quarts,face sombre,clair
    $PY erable.py final trois-quarts sombre        # PNG + assets/rendus/erable-trois-quarts-sombre.webp
    $PY erable.py gros-plan                        # controle du veinage (PNG 800 x 600, brouillon)

Dans un autre script :
    import erable
    studio.reinitialiser()
    racine = erable.construire()
    mat = erable.mat_bois_massif('Mon bois', ('#dccbb0', '#c8b391'), axe='X')
"""
import math
import os
import sys

import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio  # noqa: E402

# ---------------------------------------------------------------------------
# Dimensions (cm). Mesures deduites de la photo : boite carree tenue dans la
# main (6 a 7 cm de cote) ; la hauteur est deduite du mouvement 18 notes
# qu'elle contient (5 x 4,4 x 2,2 cm) : fond + mouvement + couvercle.
# ---------------------------------------------------------------------------
COTE = 6.6            # largeur (X) = profondeur (Y)
H_CORPS = 2.65        # hauteur du corps (jusqu'a la ligne de joint)
H_COUVERCLE = 1.25    # epaisseur du couvercle
JEU = 0.012           # lame d'air de la ligne de joint (trait sombre tres fin)
RAYON_PLAN = 0.55     # rayon des coins en plan
CONGE_HAUT = 0.30     # arrondi de l'arete superieure du couvercle (bande claire sur la photo)
CONGE_BAS = 0.22      # arrondi de l'arete inferieure du corps
CONGE_JOINT = 0.045   # aretes de part et d'autre de la ligne de joint

# Teinte : releve sur la photo (couvercle ~ (223, 207, 181) sous lumiere froide)
# -> clair #dccbb0 (preset 'erable' du studio) ; cernes d'ete un peu plus bruns.
COULEURS = ('#dccbb0', '#c4ab86')


# ---------------------------------------------------------------------------
# Petits outils de noeuds (independants des fonctions internes du studio)
# ---------------------------------------------------------------------------
class Noeuds:
    def __init__(self, mat):
        self.nt = mat.node_tree
        self.nt.nodes.clear()

    def n(self, idname, entrees=None, **props):
        nd = self.nt.nodes.new(idname)
        for k, v in props.items():
            setattr(nd, k, v)
        for k, v in (entrees or {}).items():
            prise = nd.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.nt.links.new(v, prise)
            else:
                prise.default_value = v
        return nd

    def m(self, op, a, b=None, borne=False):
        e = {0: a}
        if b is not None:
            e[1] = b
        nd = self.n('ShaderNodeMath', e, operation=op)
        nd.use_clamp = borne
        return nd.outputs[0]

    def plage(self, v, a0, a1, b0, b1, borne=True):
        nd = self.n('ShaderNodeMapRange', {0: v, 1: a0, 2: a1, 3: b0, 4: b1})
        nd.clamp = borne
        return nd.outputs[0]

    def melange(self, fac, a, b):
        return self.n('ShaderNodeMix', {0: fac, 6: a, 7: b}, data_type='RGBA').outputs[2]

    def rampe(self, v, points):
        nd = self.n('ShaderNodeValToRGB', {0: v})
        el = nd.color_ramp.elements
        while len(el) < len(points):
            el.new(0.5)
        for e, (p, val) in zip(el, points):
            e.position = p
            e.color = (val, val, val, 1.0)
        return nd.outputs[0]

    def bruit(self, vec, echelle=(1, 1, 1), detail=2.0, rug=0.5, decalage=(0, 0, 0)):
        v = self.n('ShaderNodeMapping', {'Vector': vec, 'Scale': echelle, 'Location': decalage}).outputs[0]
        return self.n('ShaderNodeTexNoise', {'Vector': v, 'Scale': 1.0, 'Detail': detail, 'Roughness': rug})

    def bruit_1d(self, w, detail=0.0):
        nd = self.n('ShaderNodeTexNoise', {'W': w, 'Scale': 1.0, 'Detail': detail, 'Roughness': 0.5},
                    noise_dimensions='1D')
        return nd.outputs[0]

    def sortie(self, shader):
        out = self.n('ShaderNodeOutputMaterial')
        self.nt.links.new(shader, out.inputs['Surface'])
        return out


def nouveau_materiau(nom):
    mat = bpy.data.materials.new(nom)
    mat.use_nodes = True
    return mat, Noeuds(mat)


def _axes(a, coord, axe):
    """Separe des coordonnees objet en (L le long du fil, A, B transverses)."""
    s = a.n('ShaderNodeSeparateXYZ', {0: coord})
    x, y, z = s.outputs[0], s.outputs[1], s.outputs[2]
    return {'X': (x, y, z), 'Y': (y, x, z), 'Z': (z, x, y)}[axe.upper()]


def mat_bois_massif(nom, couleurs, axe='X', pas=0.20, centre=(11.0, 4.0), pente=(0.05, 0.02),
                    onde=0.30, contraste=0.55, fibres=0.30, pores=0.30, bout=0.30, rugosite=0.46,
                    vernis=0.0, graine=0.0, echelle=1.0, ton=0.35, rayons=0.0):
    """Bois massif procedural 3D (coordonnees objet) : un seul motif volumique,
    donc fil continu et coherent d'une face a l'autre de la meme piece.

    couleurs = ('#bois de printemps', '#cernes d'ete').
    axe = direction du fil dans le repere de l'objet ; centre = position (cm) du
    coeur de la grume dans le plan transverse (rayon des cernes ~ 10 a 15 cm :
    courbure realiste d'un debit sur dosse) ; pente = inclinaison du fil par
    rapport a la piece (cernes qui traversent les faces en ogives allongees).
    onde = ondulation lente du fil (cm). bout = assombrissement du bois de bout
    (faces perpendiculaires au fil, qui boivent la finition). pores, fibres =
    texture fine. rayons = mouchetures des rayons ligneux (faces sur quartier).
    """
    clair, fonce = studio.rvb(couleurs[0]), studio.rvb(couleurs[1])
    mat, a = nouveau_materiau(nom)
    tc = a.n('ShaderNodeTexCoord')
    g = float(graine)
    coord = a.n('ShaderNodeMapping', {'Vector': tc.outputs['Object'],
                                      'Scale': (1.0 / echelle,) * 3}).outputs[0]
    L, A, B = _axes(a, coord, axe)
    vec = a.n('ShaderNodeCombineXYZ', {0: A, 1: B, 2: L}).outputs[0]   # fil = z

    # ondulation lente du fil (deplacement transverse, quasi constant en travers)
    ond = a.bruit(vec, (0.22, 0.22, 0.055), 1.0, 0.5, (3.1 * g + 0.37, 1.7 * g + 0.11, 5.3 * g))
    oc = a.n('ShaderNodeSeparateXYZ', {0: ond.outputs['Color']})
    dA = a.m('MULTIPLY', a.m('SUBTRACT', oc.outputs[0], 0.5), 2.0 * onde)
    dB = a.m('MULTIPLY', a.m('SUBTRACT', oc.outputs[1], 0.5), 2.0 * onde)
    A2 = a.m('ADD', a.m('ADD', A, centre[0]), a.m('ADD', dA, a.m('MULTIPLY', L, pente[0])))
    B2 = a.m('ADD', a.m('ADD', B, centre[1]), a.m('ADD', dB, a.m('MULTIPLY', L, pente[1])))
    r = a.m('SQRT', a.m('ADD', a.m('MULTIPLY', A2, A2), a.m('MULTIPLY', B2, B2)))
    # cernes de largeur irreguliere (bruit 1D sur le rayon : monotone, pas de repli)
    irr = a.bruit_1d(a.m('ADD', a.m('DIVIDE', r, 5.0 * pas), 7.3 * g + 0.5), 1.0)
    r2 = a.m('ADD', r, a.m('MULTIPLY', a.m('SUBTRACT', irr, 0.5), 2.2 * pas))
    anneau = a.m('DIVIDE', r2, pas)
    t = a.m('FRACT', anneau)
    # bois de printemps clair qui fonce progressivement, cerne d'ete net
    cernes = a.rampe(t, [(0.0, 0.04), (0.45, 0.0), (0.78, 0.22), (0.93, 1.0), (1.0, 0.04)])
    force = a.bruit_1d(a.m('ADD', a.m('MULTIPLY', a.m('FLOOR', anneau), 0.61), 3.1 * g + 11.0))
    force = a.plage(force, 0.30, 0.70, 0.25, 1.30)
    cernes = a.m('MULTIPLY', cernes, force)
    # fibres : stries fines etirees le long du fil
    fib = a.bruit(vec, (48.0, 48.0, 0.9), 3.0, 0.62, (0.0, 0.0, 9.1 * g))
    f2 = a.plage(fib.outputs[0], 0.32, 0.68, 0.0, 1.0)
    # pores : tirets sombres tres fins (bois a pores diffus)
    por = a.bruit(vec, (150.0, 150.0, 9.0), 0.0, 0.5, (2.0 * g, 0.0, 0.0))
    p2 = a.plage(por.outputs[0], 0.60, 0.74, 0.0, 1.0)
    # variation lente de teinte (planche non uniforme)
    tn = a.bruit(vec, (0.35, 0.35, 0.09), 1.0, 0.5, (1.3 * g + 4.0, 0.0, 0.0))
    fac = a.m('MULTIPLY', cernes, contraste)
    fac = a.m('ADD', fac, a.m('MULTIPLY', a.m('SUBTRACT', f2, 0.5), fibres))
    fac = a.m('ADD', fac, a.m('MULTIPLY', p2, pores))
    fac = a.m('ADD', fac, a.m('MULTIPLY', a.m('SUBTRACT', tn.outputs[0], 0.5), ton))
    if rayons > 0:
        # rayons ligneux : petites taches allongees dans le sens radial
        ry = a.n('ShaderNodeTexVoronoi', {'Vector': a.n('ShaderNodeMapping', {
            'Vector': vec, 'Scale': (9.0, 9.0, 2.2)}).outputs[0], 'Scale': 1.0},
            feature='F1')
        rr = a.plage(ry.outputs['Distance'], 0.0, 0.16, 1.0, 0.0)
        fac = a.m('SUBTRACT', fac, a.m('MULTIPLY', rr, rayons))
    fac = a.m('ADD', fac, 0.10, borne=True)
    teinte = a.melange(fac, clair, fonce)

    # bois de bout : faces dont la normale (repere objet) suit le fil
    geo = a.n('ShaderNodeNewGeometry')
    nobj = a.n('ShaderNodeVectorTransform', {0: geo.outputs['Normal']},
               vector_type='NORMAL', convert_from='WORLD', convert_to='OBJECT').outputs[0]
    nL, _, _ = _axes(a, nobj, axe)
    eb = a.plage(a.m('ABSOLUTE', nL), 0.55, 0.92, 0.0, 1.0)
    eb = a.m('MULTIPLY', a.m('MULTIPLY', eb, eb), bout)
    sombre = tuple(c * k for c, k in zip(fonce[:3], (0.80, 0.74, 0.66))) + (1.0,)
    teinte = a.melange(eb, teinte, sombre)

    rug = a.m('ADD', rugosite, a.m('ADD', a.m('MULTIPLY', a.m('SUBTRACT', f2, 0.5), 0.10),
                                   a.m('MULTIPLY', eb, 0.5)), borne=True)
    relief = a.m('SUBTRACT', a.m('ADD', a.m('MULTIPLY', f2, 0.5), a.m('MULTIPLY', cernes, 0.25)),
                 a.m('MULTIPLY', p2, 0.6))
    bosse = a.n('ShaderNodeBump', {'Strength': 0.06, 'Distance': 0.01, 'Height': relief})
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': teinte, 'Metallic': 0.0, 'Roughness': rug, 'IOR': 1.5,
        'Specular IOR Level': 0.40, 'Normal': bosse.outputs[0],
        'Coat Weight': vernis, 'Coat Roughness': 0.18,
    })
    a.sortie(bsdf.outputs[0])
    return mat


# ---------------------------------------------------------------------------
# Modele
# ---------------------------------------------------------------------------
def _ancrer_a_l_origine(obj):
    """Reporte la position de l'objet dans son maillage (origine = origine du
    monde) : le motif procedural du bois (coordonnees objet) devient commun au
    corps et au couvercle -> fil continu de part et d'autre de la ligne de joint,
    comme une boite taillee dans un seul bloc."""
    obj.data.transform(Matrix.Translation(obj.location))
    obj.location = (0.0, 0.0, 0.0)
    obj.data.update()
    return obj


def construire(graine=0.0, couleurs=COULEURS):
    bois = mat_bois_massif('Erable', couleurs, axe='X', graine=graine, contraste=0.42)
    corps = studio.boite_arrondie('Erable.Corps', COTE, COTE, H_CORPS, rayon=RAYON_PLAN,
                                  chanfrein=CONGE_JOINT, chanfrein_bas=CONGE_BAS,
                                  segments=14, seg_chanfrein=6, mat=bois)
    couvercle = studio.boite_arrondie('Erable.Couvercle', COTE, COTE, H_COUVERCLE,
                                      rayon=RAYON_PLAN, chanfrein=CONGE_HAUT,
                                      chanfrein_bas=CONGE_JOINT, segments=14, seg_chanfrein=7,
                                      position=(0.0, 0.0, H_CORPS + JEU), mat=bois)
    _ancrer_a_l_origine(couvercle)
    return studio.regrouper([corps, couvercle], 'Erable')


# ---------------------------------------------------------------------------
# Prises de vue
# ---------------------------------------------------------------------------
VUES = {
    # nom du fichier : parametres de rendre()
    # marge 1,32 : l'ombre de contact du fond clair reste hors de la bande de fondu
    # (meme cadrage pour les deux ambiances) ; leger decalage a gauche : l'ombre
    # portee part vers la droite (cle en haut a gauche)
    'trois-quarts': dict(vue='trois-quarts', marge=1.32, decalage=(-0.02, 0.0)),
    # face : l'ombre portee (cle en haut a gauche) file loin vers la droite sur le
    # sol vu de face ; marge 1,55 et boite decalee a gauche pour la garder hors
    # de la bande de fondu (a 1,32 elle y entrait, encore dense, en clair)
    'face': dict(vue='face', marge=1.55, decalage=(-0.065, 0.0)),
    # controle de matiere : cadre serre sur le coin avant gauche (jamais livre)
    'gros-plan': dict(vue='trois-quarts', focale=135, marge=0.55, decalage=(0.0, 0.0)),
}


def main(argv):
    mode = argv[0] if argv else 'brouillon'
    if mode == 'gros-plan':
        mode, argv = 'brouillon', ['brouillon', 'gros-plan'] + argv[1:]
    vues = argv[1].split(',') if len(argv) > 1 else ['trois-quarts', 'face']
    fonds = argv[2].split(',') if len(argv) > 2 else ['sombre']
    studio.reinitialiser()
    construire()
    for v in vues:
        for f in fonds:
            r = studio.rendre('erable-' + v, f, brouillon=(mode != 'final'), **VUES[v])
            print('RESULTAT', r['png'], r['webp'], r['avertissements'],
                  {k: r['statistiques'].get(k) for k in ('ecart_bord_png', 'ecart_bord_webp')},
                  '%.0f s' % r['duree'])


if __name__ == '__main__':
    main(sys.argv[1:])
