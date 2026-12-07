# -*- coding: utf-8 -*-
"""
studio.py : studio de prise de vue virtuel commun (Blender Cycles, module bpy)
=============================================================================

MODE D'EMPLOI
-------------
Lancement d'un script de modele :
    /tmp/claude-0/s/036622984608/scratchpad/rendu-venv/bin/python \
        /home/user/app/les-notes-du-temps/modeles/<script>.py

    import sys
    sys.path.insert(0, '/home/user/app/les-notes-du-temps/modeles')
    import studio

    studio.reinitialiser()                       # scene vide, Cycles CPU, cm
    corps = studio.boite_arrondie('Corps', 6, 6, 4, rayon=0.8,
                                  mat=studio.mat_bois('erable', axe='X'))
    produit = studio.regrouper([corps], 'Produit')
    studio.rendre('essai', 'sombre', vue='trois-quarts', brouillon=True)
    studio.rendre('essai', 'clair',  vue='trois-quarts', brouillon=True)

Conventions
    * 1 unite Blender = 1 cm. Produit pose sur le sol z = 0, centre sur
      l'origine, face avant vers -Y, largeur le long de X.
    * Les primitives de ce module ont leur origine AU CENTRE DE LEUR FACE
      INFERIEURE (base a z = 0 local), sauf les cylindres/tubes couches
      (axe 'X' ou 'Y') et les spheres, centres sur leur origine.
    * Couleurs : soit une chaine '#rrggbb' (sRGB, pratique pour relever une
      teinte sur une photo), soit un triplet de flottants LINEAIRES (r, v, b).
      Attention : un pixel de photo n'est pas un albedo ; une teinte relevee
      sur une photo tres exposee doit etre un peu assombrie (x 0,8 environ).
    * Tout objet du decor porte la propriete obj['studio_decor'] ; le reste de
      la scene est « le produit » (cadrage, masquage pour la plaque de fond).

Ambiances (parametre « fond » de rendre)
    'sombre' : fond anthracite, bord exact #121317, halo discret derriere le
               produit, reflet doux au sol.
    'clair'  : fond papier chaud, bord exact #f1eee8, ombre de contact douce.

Scene
    reinitialiser(transformation=None, look=None)
        Scene vide, Cycles CPU, debruiteur OIDN, unite cm, gestion des
        couleurs retenue apres essais (voir TRANSFORMATION ci-dessous).

Materiaux (retournent un bpy.types.Material)
    mat_acrylique(nom='Acrylique', teinte=(0.985, 0.995, 1.0), rugosite=0.0,
                  ior=1.49)
        PMMA transparent. Les rayons d'ombre le traversent (ombre legere, plus
        dense sur les aretes) : ce qui est DANS une boite en acrylique est
        donc eclaire normalement par les lampes. Modeliser l'acrylique en
        volume ferme (paroi avec epaisseur : boite_creuse), jamais en simple
        surface.
    mat_metal(nom, couleur=None, rugosite=None, anisotropie=0, grain=None,
              axe='Z')
        « nom » peut etre un prereglage de METAUX : 'nickel_poli',
        'acier_poli', 'zinc_moule' (gris satine, grain de fonderie),
        'laiton_dore', 'laiton', 'acier_brosse'. couleur/rugosite/grain
        remplacent alors les valeurs du prereglage. Sinon donner couleur et
        rugosite. anisotropie 0..1 (stries de tournage autour de « axe »).
    mat_plastique(couleur, rugosite=0.4, nom=None)
    mat_bois(essence='erable', axe='X', echelle=1.0, vernis=0.0, graine=0.0,
             couleurs=None, nom=None)
        essences : 'erable' (tres clair, creme, fil fin) et 'bois_clair'
        (hetre/pin clair, cernes un peu plus marques, mouchetures). « axe » =
        direction du fil dans le repere LOCAL de l'objet ('X', 'Y' ou 'Z').
        graine : decale le veinage (pieces voisines differentes).
        couleurs=(clair, fonce) pour imposer d'autres teintes.
    mat_velours(couleur='#7d1620', nom=None)
    mat_miroir(nom='Miroir')

Geometrie (retournent un bpy.types.Object deja lie a la scene, lisse ;
tous acceptent position=(x, y, z), rotation=(rx, ry, rz) en degres, mat=...)
    boite_arrondie(nom, lx, ly, lz, rayon, chanfrein=0.05, segments=12)
        prisme plein a coins arrondis en plan (rayon), aretes haut/bas
        adoucies (chanfrein = rayon du conge).
    boite_creuse(nom, lx, ly, lz, rayon, epaisseur_paroi, epaisseur_fond,
                 chanfrein=0.05, segments=12, rayon_int=None, conge_fond=None)
        meme enveloppe, evidee par le dessus (maillage ferme, sans booleen).
        rayon_int = rayon des coins de la cavite (defaut rayon - paroi).
    profil_arrondi(nom, lx, ly, rayon, profil, conges=None, segments=12, ...)
        outil general : profil = [(retrait, z), ...] du bas vers le haut ;
        retrait = distance vers l'interieur depuis le contour lx x ly.
        conges = rayon d'arrondi de chaque point du profil (0 = vif).
    plaque(nom, lx, ly, epaisseur, rayon=0.0, chanfrein=0.02, segments=8)
    pave(nom, lx, ly, lz, chanfrein=0.03)
    cylindre(nom, rayon, hauteur, axe='Z', chanfrein=0.02, segments=48,
             centre=None)       axe 'Z' = debout (base a z=0), 'X'/'Y' = couche
                                (centre sur l'origine : poser a z = rayon)
    tube(nom, rayon_ext, rayon_int, hauteur, axe='Z', chanfrein=0.02, ...)
    revolution(nom, profil, segments=48, axe='Z', conges=None, boucle=False,
               centre=False)    profil = [(r, z), ...] ; tour general
    sphere(nom, rayon, segments=32)
    maillage(nom, sommets, faces)        maillage libre
    booleen(obj, outil, operation='DIFFERENCE', garder_outil=False)
        booleen exact APPLIQUE (creuser, percer, unir) ; l'outil est supprime.
    biseau(obj, largeur=0.03, segments=3, angle=30)   adoucit les aretes vives
    lisser(obj, angle=40)       ombrage lisse + aretes vives au-dela de l'angle
    appliquer(obj, mat)         materiau unique (obj ou liste d'objets)
    placer(obj, position=None, rotation=None)
    regrouper(objets, nom)      Empty parent a l'origine, le retourne
    tourner(racine, angle_degres)   plateau tournant (lampes et camera fixes)
    poser_au_sol(racine)        translate pour que le point le plus bas soit z=0
    objets_produit()            objets hors decor

Prise de vue
    rendre(nom, fond, vue='trois-quarts', taille=(1600, 1200),
           echantillons=220, brouillon=False, dossier=None, cible=None,
           azimut=None, elevation=None, focale=85, marge=1.25, ouverture=None,
           mise_au_point=None, distance=None, decalage=(0, 0), cadrer_sur=None)
        -> dict {'png', 'webp', 'avertissements', 'duree', 'camera', ...}
        vues : 'trois-quarts' (-35, 28), 'face' (0, 12), 'dessus' (-20, 62),
               'heros' (-40, 16), 'profil' (-80, 15)  (azimut, elevation).
        azimut 0 = camera devant (-Y) ; azimut NEGATIF = camera vers -X (on
        voit la face avant et le flanc -X). Les lampes tournent avec la
        camera (cle toujours en haut a gauche de l'image).
        brouillon=True : moitie de la taille, 48 echantillons, PNG seul,
        suffixe -brouillon.
        PNG : /tmp/claude-0/s/036622984608/scratchpad/rendus-png/<nom>-<fond>.png
        WebP (qualite 86, method 6) : assets/rendus/<nom>-<fond>.webp, ou
        dans « dossier ».
        ouverture = nombre f (profondeur de champ), mise_au_point = point 3D.
    verifier_bords(chemin, fond) -> (ok, ecart_max)

Pieges
    * Appeler reinitialiser() AVANT de creer materiaux et objets.
    * rendre() remplace le decor a chaque appel et ne touche pas au produit.
    * Les lampes du produit n'eclairent pas le sol (liaison de lumiere) : le
      sol a son propre eclairage uniforme, d'ou un fond parfaitement regulier.
    * Caustiques desactivees : pas de lumiere concentree par l'acrylique.
    * Un objet avec obj['hors_cadrage'] = True est rendu mais ignore par le
      cadrage automatique.
"""

import math
import os
import time
import warnings

import bpy  # doit preceder bmesh et mathutils (fournis par le module bpy)
import bmesh
import numpy as np
from mathutils import Matrix, Vector

warnings.filterwarnings('ignore', category=DeprecationWarning)

# ---------------------------------------------------------------------------
# Constantes
# ---------------------------------------------------------------------------

RACINE = '/home/user/app/les-notes-du-temps'
DOSSIER_PNG = '/tmp/claude-0/s/036622984608/scratchpad/rendus-png'
DOSSIER_WEBP = RACINE + '/assets/rendus'

#: Gestion des couleurs retenue (voir essais dans la validation du studio).
TRANSFORMATION = 'Khronos PBR Neutral'
LOOK = 'None'

FRACTION_FONDU = 0.10

VUES = {
    'trois-quarts': (-35.0, 28.0),
    'face': (0.0, 12.0),
    'dessus': (-20.0, 62.0),
    'heros': (-40.0, 16.0),
    'profil': (-80.0, 15.0),
}

AMBIANCES = {
    'sombre': {
        'bord': '#121317',
        'ambiance': (0.020, 0.021, 0.024),   # ce que voient reflets et ombres
        'reflet_sol': 0.045,                 # part speculaire du sol
        'rugosite_sol': 0.22,
        'halo': 0.8,                         # gain d'albedo au centre de l'image
        'soleil': 2.0, 'dome': 1.2,          # eclairage propre au sol
        'gain_lampes': 1.0,
    },
    'clair': {
        'bord': '#f1eee8',
        'ambiance': (0.25, 0.25, 0.25),
        'reflet_sol': 0.035,
        'rugosite_sol': 0.30,
        'halo': 0.0,
        'soleil': 3.4, 'dome': 1.4,
        'gain_lampes': 1.0,
    },
}

#: Rayon (cm) de la sphere englobante en dessous duquel le plateau garde sa
#: taille nominale ; au-dela tout le plateau est agrandi en proportion.
RAYON_NOMINAL = 11.0

_ETAT = {'inverse': {}, 'k_sol': {}}


def _hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _srgb_vers_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _lin_vers_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0.0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def rvb(c, alpha=1.0):
    """'#rrggbb' (sRGB) ou triplet lineaire -> (r, v, b, a) lineaire."""
    if isinstance(c, str):
        r, g, b = _srgb_vers_lin(np.array(_hex_rgb(c)) / 255.0)
        return (float(r), float(g), float(b), alpha)
    c = tuple(c)
    return (float(c[0]), float(c[1]), float(c[2]), alpha)


# ---------------------------------------------------------------------------
# Scene
# ---------------------------------------------------------------------------

def reinitialiser(transformation=None, look=None):
    """Scene vide, Cycles CPU, debruitage OIDN, unite = cm, gestion des couleurs."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 0.01
    sc.unit_settings.length_unit = 'CENTIMETERS'

    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device = 'CPU'
    c.use_denoising = True
    try:
        c.denoiser = 'OPENIMAGEDENOISE'
        c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
        c.denoising_prefilter = 'ACCURATE'
    except Exception as e:  # pragma: no cover
        print('[studio] debruiteur :', e)
    c.use_adaptive_sampling = True
    c.max_bounces = 16
    c.diffuse_bounces = 3
    c.glossy_bounces = 8
    c.transmission_bounces = 16
    c.transparent_max_bounces = 32
    c.volume_bounces = 0
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.blur_glossy = 0.6
    c.sample_clamp_indirect = 8.0
    c.sample_clamp_direct = 0.0
    try:
        c.use_light_tree = True
    except Exception:
        pass

    sc.display_settings.display_device = 'sRGB'
    vs = sc.view_settings
    vs.view_transform = transformation or TRANSFORMATION
    try:
        vs.look = look or LOOK
    except Exception:
        vs.look = 'None'
    vs.exposure = 0.0
    vs.gamma = 1.0
    sc.render.film_transparent = False
    sc.render.use_persistent_data = False
    _ETAT['inverse'].clear()
    return sc


# ---------------------------------------------------------------------------
# Petits outils de noeuds
# ---------------------------------------------------------------------------

class _Arbre:
    """Construction compacte d'un arbre de noeuds."""

    def __init__(self, arbre):
        self.nt = arbre
        arbre.nodes.clear()

    def n(self, idname, entrees=None, **props):
        noeud = self.nt.nodes.new(idname)
        for k, v in props.items():
            setattr(noeud, k, v)
        for k, v in (entrees or {}).items():
            prise = noeud.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.nt.links.new(v, prise)
            else:
                prise.default_value = v
        return noeud

    def lier(self, sortie, entree):
        self.nt.links.new(sortie, entree)

    def m(self, op, a, b=None, c=None, borne=False):
        """Noeud Math ; a, b, c = prises ou nombres. Retourne la prise de sortie."""
        e = {0: a}
        if b is not None:
            e[1] = b
        if c is not None:
            e[2] = c
        nd = self.n('ShaderNodeMath', e, operation=op)
        nd.use_clamp = borne
        return nd.outputs[0]

    def melange(self, fac, a, b):
        """Melange de couleurs (interpolation lineaire). Retourne la prise."""
        nd = self.n('ShaderNodeMix', {0: fac, 6: a, 7: b}, data_type='RGBA')
        return nd.outputs[2]

    def rampe(self, valeur, points):
        """ColorRamp en niveaux de gris : points = [(pos, val), ...]."""
        nd = self.n('ShaderNodeValToRGB', {0: valeur})
        el = nd.color_ramp.elements
        while len(el) < len(points):
            el.new(0.5)
        for e, (p, v) in zip(el, points):
            e.position = p
            e.color = (v, v, v, 1.0)
        return nd.outputs[0]


def _nouveau_materiau(nom):
    mat = bpy.data.materials.new(nom)
    mat.use_nodes = True
    # indispensable a l'acrylique : les rayons d'ombre traversent le BSDF transparent
    for cible in (mat, getattr(mat, 'cycles', None)):
        if cible is not None and hasattr(cible, 'use_transparent_shadow'):
            try:
                cible.use_transparent_shadow = True
            except Exception:
                pass
    a = _Arbre(mat.node_tree)
    return mat, a


def _sortie(a, shader):
    out = a.n('ShaderNodeOutputMaterial')
    a.lier(shader, out.inputs['Surface'])
    return out


# ---------------------------------------------------------------------------
# Materiaux
# ---------------------------------------------------------------------------

def mat_acrylique(nom='Acrylique', teinte=(0.985, 0.995, 1.0), rugosite=0.0, ior=1.49):
    """PMMA transparent (IOR 1,49), tres legere teinte froide.

    Les rayons d'ombre traversent la matiere (ombre legere, plus marquee sur
    les aretes vues de biais) : le contenu d'une boite reste bien eclaire.
    """
    mat, a = _nouveau_materiau(nom)
    verre = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': rvb(teinte), 'Metallic': 0.0, 'Roughness': rugosite,
        'IOR': ior, 'Transmission Weight': 1.0, 'Specular IOR Level': 0.5,
    })
    # ombre : transparence teintee, plus dense en incidence rasante
    bord = a.n('ShaderNodeLayerWeight', {'Blend': 0.22})
    teinte_ombre = a.melange(bord.outputs['Facing'], (0.90, 0.92, 0.93, 1.0), (0.35, 0.37, 0.38, 1.0))
    transp = a.n('ShaderNodeBsdfTransparent', {'Color': teinte_ombre})
    chemin = a.n('ShaderNodeLightPath')
    mix = a.n('ShaderNodeMixShader', {0: chemin.outputs['Is Shadow Ray'],
                                     1: verre.outputs[0], 2: transp.outputs[0]})
    _sortie(a, mix.outputs[0])
    return mat


#: Prereglages de metaux : couleur lineaire (reflectance F0), rugosite,
#: anisotropie, grain (relief de fonderie 0..1).
METAUX = {
    'nickel_poli':  dict(couleur=(0.70, 0.66, 0.59), rugosite=0.10, anisotropie=0.0, grain=0.0),
    'acier_poli':   dict(couleur=(0.62, 0.63, 0.64), rugosite=0.16, anisotropie=0.0, grain=0.0),
    'zinc_moule':   dict(couleur=(0.50, 0.51, 0.52), rugosite=0.46, anisotropie=0.0, grain=0.5),
    'laiton_dore':  dict(couleur=(1.00, 0.74, 0.30), rugosite=0.14, anisotropie=0.0, grain=0.0),
    'laiton':       dict(couleur=(0.89, 0.74, 0.40), rugosite=0.22, anisotropie=0.0, grain=0.0),
    'acier_brosse': dict(couleur=(0.60, 0.61, 0.62), rugosite=0.30, anisotropie=0.6, grain=0.0),
}


def mat_metal(nom, couleur=None, rugosite=None, anisotropie=0.0, grain=None, axe='Z'):
    """Metal. « nom » = prereglage de METAUX ou nom libre (alors couleur et rugosite requis).

    anisotropie : 0..1, reflets etires (stries de tournage autour de « axe » local).
    grain : 0..1, relief fin de fonderie (zinc moule).
    """
    p = dict(METAUX.get(nom, {}))
    if couleur is None:
        couleur = p.get('couleur', (0.62, 0.63, 0.64))
    if rugosite is None:
        rugosite = p.get('rugosite', 0.2)
    if not anisotropie:
        anisotropie = p.get('anisotropie', 0.0)
    if grain is None:
        grain = p.get('grain', 0.0)

    mat, a = _nouveau_materiau('Metal ' + nom)
    tc = a.n('ShaderNodeTexCoord')
    # micro-variations de rugosite : evite l'aspect « image de synthese »
    bruit = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 2.3,
                                       'Detail': 3.0, 'Roughness': 0.6})
    rug = a.m('ADD', rugosite, a.m('MULTIPLY', a.m('SUBTRACT', bruit.outputs[0], 0.5),
                                   0.25 * rugosite + 0.02), borne=True)
    entrees = {'Base Color': rvb(couleur), 'Metallic': 1.0, 'Roughness': rug}
    bsdf = a.n('ShaderNodeBsdfPrincipled', entrees)
    if anisotropie:
        tang = a.n('ShaderNodeTangent', direction_type='RADIAL', axis=axe.upper())
        bsdf.inputs['Anisotropic'].default_value = anisotropie
        a.lier(tang.outputs[0], bsdf.inputs['Tangent'])
    if grain:
        g = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 38.0,
                                       'Detail': 2.0, 'Roughness': 0.55})
        bosse = a.n('ShaderNodeBump', {'Strength': 0.22 * grain, 'Distance': 0.02,
                                       'Height': g.outputs[0]})
        a.lier(bosse.outputs[0], bsdf.inputs['Normal'])
    _sortie(a, bsdf.outputs[0])
    return mat


def mat_plastique(couleur='#8c8c8c', rugosite=0.4, nom=None):
    """Plastique opaque (ABS, POM...) : couleur, rugosite."""
    mat, a = _nouveau_materiau(nom or 'Plastique')
    tc = a.n('ShaderNodeTexCoord')
    bruit = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 3.1,
                                       'Detail': 2.0, 'Roughness': 0.5})
    rug = a.m('ADD', rugosite, a.m('MULTIPLY', a.m('SUBTRACT', bruit.outputs[0], 0.5), 0.06), borne=True)
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': rvb(couleur), 'Metallic': 0.0, 'Roughness': rug,
        'IOR': 1.46, 'Specular IOR Level': 0.5,
    })
    _sortie(a, bsdf.outputs[0])
    return mat


#: Essences de bois : teintes sRGB (claire / foncee), pas des cernes (cm),
#: contraste des cernes, force des fibres, mouchetures, rugosite.
ESSENCES = {
    'erable':     dict(clair='#e3cba3', fonce='#cfb083', pas=0.19, contraste=0.55,
                       fibres=0.40, mouchetures=0.0, rugosite=0.50),
    'bois_clair': dict(clair='#dcbd8e', fonce='#bf9a66', pas=0.27, contraste=0.80,
                       fibres=0.55, mouchetures=0.55, rugosite=0.55),
}


def mat_bois(essence='erable', axe='X', echelle=1.0, vernis=0.0, graine=0.0, couleurs=None, nom=None):
    """Bois a veinage procedural fin. « axe » = direction du fil (repere local de l'objet)."""
    p = dict(ESSENCES[essence])
    clair, fonce = couleurs or (p['clair'], p['fonce'])
    clair, fonce = rvb(clair), rvb(fonce)
    sombre = tuple(v * 0.62 for v in fonce[:3]) + (1.0,)
    mat, a = _nouveau_materiau(nom or ('Bois ' + essence))

    tc = a.n('ShaderNodeTexCoord')
    rot = {'X': (0.0, math.pi / 2, 0.0), 'Y': (math.pi / 2, 0.0, 0.0), 'Z': (0.0, 0.0, 0.0)}[axe.upper()]
    base = a.n('ShaderNodeMapping', {
        'Vector': tc.outputs['Object'], 'Rotation': rot,
        'Location': (3.1 * graine + 0.37, 1.7 * graine + 0.11, 5.3 * graine),
        'Scale': (1.0 / echelle,) * 3,
    }).outputs[0]

    def carte(sx, sy, sz):
        return a.n('ShaderNodeMapping', {'Vector': base, 'Scale': (sx, sy, sz)}).outputs[0]

    def bruit(vec, detail=2.0, rug=0.5):
        return a.n('ShaderNodeTexNoise', {'Vector': vec, 'Scale': 1.0, 'Detail': detail, 'Roughness': rug})

    # ondulation lente du fil
    onde = bruit(carte(0.11, 0.11, 0.028), 2.0)
    so = a.n('ShaderNodeSeparateXYZ', {0: onde.outputs[1]})
    sp = a.n('ShaderNodeSeparateXYZ', {0: base})
    x2 = a.m('ADD', a.m('ADD', sp.outputs[0], 41.0), a.m('MULTIPLY', a.m('SUBTRACT', so.outputs[0], 0.5), 1.1))
    y2 = a.m('ADD', a.m('ADD', sp.outputs[1], 23.0), a.m('MULTIPLY', a.m('SUBTRACT', so.outputs[1], 0.5), 1.1))
    r = a.m('SQRT', a.m('ADD', a.m('MULTIPLY', x2, x2), a.m('MULTIPLY', y2, y2)))
    # cernes de largeur irreguliere
    irr = bruit(carte(0.45, 0.45, 0.04), 1.0)
    r2 = a.m('ADD', r, a.m('MULTIPLY', a.m('SUBTRACT', irr.outputs[0], 0.5), 1.6 * p['pas']))
    t = a.m('FRACT', a.m('DIVIDE', r2, p['pas']))
    cernes = a.rampe(t, [(0.0, 0.10), (0.45, 0.0), (0.80, 0.55), (0.94, 1.0), (1.0, 0.10)])
    # fibres fines etirees le long du fil
    fib = bruit(carte(62.0, 62.0, 1.1), 3.0, 0.65)
    f2 = a.n('ShaderNodeMapRange', {0: fib.outputs[0], 1: 0.30, 2: 0.70, 3: 0.0, 4: 1.0}).outputs[0]
    # variation lente de teinte
    ton = bruit(carte(0.30, 0.30, 0.05), 1.0)

    fac = a.m('ADD', a.m('MULTIPLY', cernes, 0.70 * p['contraste']),
              a.m('MULTIPLY', a.m('SUBTRACT', f2, 0.5), p['fibres']))
    fac = a.m('ADD', fac, a.m('MULTIPLY', a.m('SUBTRACT', ton.outputs[0], 0.5), 0.45))
    fac = a.m('ADD', fac, 0.12, borne=True)
    teinte = a.melange(fac, clair, fonce)
    if p['mouchetures'] > 0:
        mch = bruit(carte(17.0, 17.0, 1.25), 0.0)
        mm = a.rampe(mch.outputs[0], [(0.0, 0.0), (0.61, 0.0), (0.70, 1.0), (1.0, 1.0)])
        teinte = a.melange(a.m('MULTIPLY', mm, 0.45 * p['mouchetures']), teinte, sombre)

    rug = a.m('ADD', p['rugosite'], a.m('MULTIPLY', a.m('SUBTRACT', f2, 0.5), 0.12), borne=True)
    relief = a.m('ADD', a.m('MULTIPLY', f2, 0.6), a.m('MULTIPLY', cernes, 0.4))
    bosse = a.n('ShaderNodeBump', {'Strength': 0.07, 'Distance': 0.02, 'Height': relief})
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': teinte, 'Metallic': 0.0, 'Roughness': rug, 'IOR': 1.5,
        'Specular IOR Level': 0.38, 'Normal': bosse.outputs[0],
        'Coat Weight': vernis, 'Coat Roughness': 0.12,
    })
    _sortie(a, bsdf.outputs[0])
    return mat


def mat_velours(couleur='#7d1620', nom=None):
    """Velours (floc) : fond mat sombre + reflet de fibres (sheen) en incidence rasante."""
    c = rvb(couleur)
    fond = tuple(v * 0.75 for v in c[:3]) + (1.0,)
    clair = tuple(min(1.0, v * 1.6 + 0.06) for v in c[:3]) + (1.0,)
    mat, a = _nouveau_materiau(nom or 'Velours')
    tc = a.n('ShaderNodeTexCoord')
    nuage = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 1.7,
                                       'Detail': 2.0, 'Roughness': 0.55})
    fibre = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 190.0,
                                       'Detail': 1.0, 'Roughness': 0.5})
    base = a.melange(a.m('MULTIPLY', nuage.outputs[0], 0.5), fond,
                     tuple(v * 0.72 for v in fond[:3]) + (1.0,))
    bosse = a.n('ShaderNodeBump', {'Strength': 0.25, 'Distance': 0.01, 'Height': fibre.outputs[0]})
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': base, 'Metallic': 0.0, 'Roughness': 0.95,
        'Specular IOR Level': 0.08, 'Sheen Weight': 1.0, 'Sheen Roughness': 0.38,
        'Sheen Tint': clair, 'Normal': bosse.outputs[0],
    })
    _sortie(a, bsdf.outputs[0])
    return mat


def mat_miroir(nom='Miroir'):
    """Miroir argente (reflet net, tres legerement froid)."""
    mat, a = _nouveau_materiau(nom)
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': (0.93, 0.945, 0.94, 1.0), 'Metallic': 1.0, 'Roughness': 0.012,
    })
    _sortie(a, bsdf.outputs[0])
    return mat


# ---------------------------------------------------------------------------
# Geometrie
# ---------------------------------------------------------------------------

def _scene():
    return bpy.context.scene


def placer(obj, position=None, rotation=None):
    """Place un objet : position (cm), rotation (degres, XYZ)."""
    if position is not None:
        obj.location = Vector(position)
    if rotation is not None:
        obj.rotation_euler = tuple(math.radians(v) for v in rotation)
    return obj


def appliquer(obj, mat):
    """Donne un materiau unique a un objet (ou a une liste d'objets)."""
    if isinstance(obj, (list, tuple, set)):
        for o in obj:
            appliquer(o, mat)
        return obj
    if getattr(obj, 'data', None) is not None and hasattr(obj.data, 'materials'):
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return obj


def _normales_ponderees(obj):
    for m in list(obj.modifiers):
        if m.type == 'WEIGHTED_NORMAL':
            obj.modifiers.remove(m)
    m = obj.modifiers.new('NormalesPonderees', 'WEIGHTED_NORMAL')
    m.mode = 'FACE_AREA'
    m.weight = 50
    m.keep_sharp = True
    return m


def lisser(obj, angle=40.0, ponderer=True):
    """Ombrage lisse, aretes vives au-dela de « angle » degres, normales ponderees
    par l'aire des faces (grandes faces planes impeccables a cote des conges)."""
    me = obj.data
    if len(me.polygons):
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(angle))
        me.update()
    if ponderer:
        _normales_ponderees(obj)
    return obj


def _finir(obj, position, rotation, mat, lisse=True):
    if lisse:
        lisser(obj)
    placer(obj, position, rotation)
    if mat is not None:
        appliquer(obj, mat)
    return obj


def maillage(nom, sommets, faces, position=None, rotation=None, mat=None, lisse=False):
    """Maillage libre a partir de sommets et de faces (normales recalculees vers l'exterieur)."""
    me = bpy.data.meshes.new(nom)
    me.from_pydata([tuple(v) for v in sommets], [], [tuple(f) for f in faces])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    obj = bpy.data.objects.new(nom, me)
    _scene().collection.objects.link(obj)
    return _finir(obj, position, rotation, mat, lisse)


def _conges(points, rayons, n, boucle=False):
    """Arrondit les sommets d'une polyligne 2D (rayons[i] = rayon du conge au point i)."""
    pts = [Vector((float(p[0]), float(p[1]))) for p in points]
    nb = len(pts)
    rayons = list(rayons) if rayons else [0.0] * nb
    rayons += [0.0] * (nb - len(rayons))

    def arrondi(i):
        if rayons[i] <= 1e-7:
            return False
        return boucle or 0 < i < nb - 1

    out = []
    for i, p in enumerate(pts):
        if not arrondi(i):
            out.append(p.copy())
            continue
        ia, ib = (i - 1) % nb, (i + 1) % nb
        u, w = pts[ia] - p, pts[ib] - p
        lu, lw = u.length, w.length
        if lu < 1e-9 or lw < 1e-9:
            out.append(p.copy())
            continue
        u, w = u / lu, w / lw
        ang = math.acos(max(-1.0, min(1.0, u.dot(w))))
        if ang < 1e-3 or abs(ang - math.pi) < 1e-3:
            out.append(p.copy())
            continue
        r = rayons[i]
        t = r / math.tan(ang / 2)
        tmax = min(lu * (0.5 if arrondi(ia) else 1.0), lw * (0.5 if arrondi(ib) else 1.0))
        if t > tmax:
            t = tmax
            r = t * math.tan(ang / 2)
        centre = p + (u + w).normalized() * (r / math.sin(ang / 2))
        d0, d1 = p + u * t - centre, p + w * t - centre
        a0 = math.atan2(d0.y, d0.x)
        da = math.atan2(d1.y, d1.x) - a0
        while da > math.pi:
            da -= 2 * math.pi
        while da < -math.pi:
            da += 2 * math.pi
        for k in range(n + 1):
            ak = a0 + da * k / n
            out.append(centre + Vector((math.cos(ak), math.sin(ak))) * r)
    propre = []
    for p in out:
        if not propre or (p - propre[-1]).length > 1e-6:
            propre.append(p)
    if boucle and len(propre) > 1 and (propre[0] - propre[-1]).length <= 1e-6:
        propre.pop()
    return [(p.x, p.y) for p in propre]


def _contour_arrondi(hx, hy, r, seg):
    """Rectangle arrondi (sens trigonometrique) : 4 * (seg + 1) points, ou 4 si seg = 0."""
    if seg <= 0:
        return [(hx, hy), (-hx, hy), (-hx, -hy), (hx, -hy)]
    r = max(1e-4, min(r, hx - 1e-4, hy - 1e-4))
    pts = []
    for cx, cy, a0 in ((hx - r, hy - r, 0.0), (-(hx - r), hy - r, 90.0),
                       (-(hx - r), -(hy - r), 180.0), (hx - r, -(hy - r), 270.0)):
        for k in range(seg + 1):
            ang = math.radians(a0 + 90.0 * k / seg)
            pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return pts


def profil_arrondi(nom, lx, ly, rayon, profil, conges=None, segments=12, seg_conge=4,
                   boucher=(True, True), rayon_de=None, position=None, rotation=None, mat=None):
    """Solide « rectangle arrondi » de section variable.

    profil : [(retrait, z), ...] du bas vers le haut, retrait = distance vers
    l'interieur depuis le contour exterieur lx x ly (coins de rayon « rayon »).
    conges : rayon d'arrondi de chaque point du profil (0 = angle vif).
    boucher : (debut, fin) ferme le premier et le dernier contour.
    rayon_de : fonction retrait -> rayon de coin (defaut : rayon - retrait).
    """
    hx, hy = lx / 2.0, ly / 2.0
    pts = _conges(profil, conges, seg_conge) if conges else [tuple(p) for p in profil]
    coins = segments if rayon > 1e-6 else 0
    sommets, n = [], 0
    for d, z in pts:
        if hx - d <= 1e-5 or hy - d <= 1e-5:
            raise ValueError('profil_arrondi %s : retrait %.3f trop grand' % (nom, d))
        r = rayon_de(d) if rayon_de else rayon - d
        anneau = _contour_arrondi(hx - d, hy - d, max(r, 0.01), coins)
        n = len(anneau)
        sommets += [(x, y, z) for x, y in anneau]
    faces = []
    for k in range(len(pts) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    if boucher[0]:
        faces.append(tuple(reversed(range(n))))
    if boucher[1]:
        faces.append(tuple(range((len(pts) - 1) * n, len(pts) * n)))
    return maillage(nom, sommets, faces, position, rotation, mat, lisse=True)


def boite_arrondie(nom, lx, ly, lz, rayon, chanfrein=0.05, segments=12, chanfrein_bas=None,
                   seg_chanfrein=4, position=None, rotation=None, mat=None):
    """Prisme plein lx x ly x lz, coins arrondis en plan (rayon), aretes du haut
    et du bas adoucies (chanfrein = rayon du conge). Origine au centre de la base."""
    cb = chanfrein if chanfrein_bas is None else chanfrein_bas
    c = min(chanfrein, lz * 0.45, lx * 0.45, ly * 0.45)
    cb = min(cb, lz * 0.45, lx * 0.45, ly * 0.45)
    profil = [(cb, 0.0), (0.0, 0.0), (0.0, lz), (c, lz)]
    cg = [0.0, cb, c, 0.0]
    if cb <= 1e-6:
        profil, cg = profil[1:], cg[1:]
    if c <= 1e-6:
        profil, cg = profil[:-1], cg[:-1]
    return profil_arrondi(nom, lx, ly, rayon, profil, cg, segments, seg_chanfrein,
                          position=position, rotation=rotation, mat=mat)


def plaque(nom, lx, ly, epaisseur, rayon=0.0, chanfrein=0.02, segments=8,
           position=None, rotation=None, mat=None):
    """Plaque mince lx x ly x epaisseur (coins vifs si rayon = 0), aretes adoucies."""
    return boite_arrondie(nom, lx, ly, epaisseur, rayon, min(chanfrein, epaisseur * 0.45),
                          segments, position=position, rotation=rotation, mat=mat)


def pave(nom, lx, ly, lz, chanfrein=0.03, position=None, rotation=None, mat=None):
    """Pave droit dont toutes les aretes sont adoucies du meme rayon."""
    return boite_arrondie(nom, lx, ly, lz, chanfrein, chanfrein, 3, seg_chanfrein=3,
                          position=position, rotation=rotation, mat=mat)


def boite_creuse(nom, lx, ly, lz, rayon, epaisseur_paroi, epaisseur_fond, chanfrein=0.05,
                 segments=12, rayon_int=None, conge_fond=None, seg_chanfrein=4,
                 position=None, rotation=None, mat=None):
    """Boite ouverte sur le dessus : enveloppe lx x ly x lz, parois et fond epais.

    Maillage ferme d'un seul tenant (convient a l'acrylique). rayon_int =
    rayon des coins de la cavite (defaut rayon - paroi, minimum 0,05).
    conge_fond = rayon du raccord paroi/fond dans la cavite.
    """
    e, ef = float(epaisseur_paroi), float(epaisseur_fond)
    if rayon_int is None:
        rayon_int = max(rayon - e, 0.05)
    c = min(chanfrein, lz * 0.45)
    cr = min(chanfrein, e * 0.45)
    cf = chanfrein if conge_fond is None else conge_fond
    cf = min(cf, (lz - ef) * 0.45, min(lx, ly) / 2 - e - 0.02)
    profil = [(c, 0.0), (0.0, 0.0), (0.0, lz), (e / 2, lz), (e, lz), (e, ef), (e + max(cf, 0.02), ef)]
    cg = [0.0, c, cr, 0.0, cr, cf, 0.0]

    def rayon_de(d):
        if d <= e * 0.5 + 1e-6:
            return rayon - d
        return rayon_int + (e - d)

    return profil_arrondi(nom, lx, ly, rayon, profil, cg, segments, seg_chanfrein,
                          rayon_de=rayon_de, position=position, rotation=rotation, mat=mat)


def revolution(nom, profil, segments=48, axe='Z', conges=None, seg_conge=4, boucle=False,
               centre=False, position=None, rotation=None, mat=None):
    """Solide de revolution. profil = [(r, z), ...] du bas vers le haut.

    r = 0 a une extremite ferme en pointe ; sinon l'extremite est bouchee par
    un disque. boucle=True : profil ferme (tube, anneau). axe 'Z', 'X' ou 'Y'
    (pour 'X'/'Y' le « z » du profil devient la position le long de l'axe).
    centre=True : centre le solide sur l'origine le long de son axe.
    """
    pts = _conges(profil, conges, seg_conge, boucle) if conges else [tuple(p) for p in profil]
    if centre:
        zs = [p[1] for p in pts]
        z0 = (min(zs) + max(zs)) / 2.0
        pts = [(r, z - z0) for r, z in pts]
    sommets, anneaux = [], []
    for r, z in pts:
        if r < 1e-7:
            anneaux.append([len(sommets)])
            sommets.append((0.0, 0.0, z))
        else:
            deb = len(sommets)
            for k in range(segments):
                ang = 2 * math.pi * k / segments
                sommets.append((r * math.cos(ang), r * math.sin(ang), z))
            anneaux.append(list(range(deb, deb + segments)))
    faces = []
    paires = list(zip(anneaux[:-1], anneaux[1:]))
    if boucle:
        paires.append((anneaux[-1], anneaux[0]))
    for a, b in paires:
        if len(a) == 1 and len(b) == 1:
            continue
        for k in range(segments):
            j = (k + 1) % segments
            if len(a) == 1:
                faces.append((a[0], b[k], b[j]))
            elif len(b) == 1:
                faces.append((a[k], a[j], b[0]))
            else:
                faces.append((a[k], a[j], b[j], b[k]))
    if not boucle:
        if len(anneaux[0]) > 1:
            faces.append(tuple(reversed(anneaux[0])))
        if len(anneaux[-1]) > 1:
            faces.append(tuple(anneaux[-1]))
    ax = axe.upper()
    if ax == 'X':
        sommets = [(z, y, -x) for x, y, z in sommets]
    elif ax == 'Y':
        sommets = [(x, z, -y) for x, y, z in sommets]
    return maillage(nom, sommets, faces, position, rotation, mat, lisse=True)


def cylindre(nom, rayon, hauteur, axe='Z', chanfrein=0.02, segments=48, centre=None,
             position=None, rotation=None, mat=None):
    """Cylindre plein aux aretes adoucies.

    axe='Z' : debout, base a z = 0. axe='X' ou 'Y' : couche, centre sur son
    origine (le poser a z = rayon). centre force l'un ou l'autre comportement.
    """
    if centre is None:
        centre = axe.upper() != 'Z'
    c = min(chanfrein, rayon * 0.45, hauteur * 0.45)
    if c > 1e-6:
        profil = [(rayon - c, 0.0), (rayon, 0.0), (rayon, hauteur), (rayon - c, hauteur)]
        cg = [0.0, c, c, 0.0]
    else:
        profil, cg = [(rayon, 0.0), (rayon, hauteur)], None
    return revolution(nom, profil, segments, axe, cg, centre=centre,
                      position=position, rotation=rotation, mat=mat)


def tube(nom, rayon_ext, rayon_int, hauteur, axe='Z', chanfrein=0.02, segments=48, centre=None,
         position=None, rotation=None, mat=None):
    """Tube (cylindre creux traversant), memes conventions que cylindre()."""
    if centre is None:
        centre = axe.upper() != 'Z'
    c = min(chanfrein, (rayon_ext - rayon_int) * 0.45, hauteur * 0.45)
    profil = [(rayon_int, 0.0), (rayon_ext, 0.0), (rayon_ext, hauteur), (rayon_int, hauteur)]
    return revolution(nom, profil, segments, axe, [c] * 4, boucle=True, centre=centre,
                      position=position, rotation=rotation, mat=mat)


def sphere(nom, rayon, segments=32, position=None, rotation=None, mat=None):
    """Sphere centree sur son origine."""
    n = max(8, segments // 2)
    profil = [(rayon * math.sin(math.pi * k / n), -rayon * math.cos(math.pi * k / n)) for k in range(n + 1)]
    profil[0], profil[-1] = (0.0, -rayon), (0.0, rayon)
    return revolution(nom, profil, segments, position=position, rotation=rotation, mat=mat)


def booleen(obj, outil, operation='DIFFERENCE', garder_outil=False):
    """Booleen exact applique a « obj » : 'DIFFERENCE' (creuser, percer), 'UNION', 'INTERSECT'.

    L'outil est supprime (sauf garder_outil=True). A appeler avant biseau().
    """
    ponderes = [m for m in obj.modifiers if m.type == 'WEIGHTED_NORMAL']
    for m in ponderes:
        obj.modifiers.remove(m)
    mod = obj.modifiers.new('Booleen', 'BOOLEAN')
    mod.operation = operation
    mod.object = outil
    try:
        mod.solver = 'EXACT'
    except Exception:
        pass
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    neuf = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    ancien = obj.data
    obj.modifiers.remove(mod)
    neuf.name = ancien.name
    obj.data = neuf
    if ancien.users == 0:
        bpy.data.meshes.remove(ancien)
    if not garder_outil:
        donnees = outil.data
        bpy.data.objects.remove(outil, do_unlink=True)
        if donnees is not None and donnees.users == 0:
            bpy.data.meshes.remove(donnees)
    lisser(obj)
    return obj


def biseau(obj, largeur=0.03, segments=3, angle=30.0):
    """Adoucit les aretes vives (modificateur Biseau limite par l'angle)."""
    for m in list(obj.modifiers):
        if m.type == 'WEIGHTED_NORMAL':
            obj.modifiers.remove(m)
    m = obj.modifiers.new('Biseau', 'BEVEL')
    m.width = largeur
    m.segments = segments
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    try:
        m.harden_normals = False
    except Exception:
        pass
    obj.data.polygons.foreach_set('use_smooth', [True] * len(obj.data.polygons))
    _normales_ponderees(obj)
    return obj


def regrouper(objets, nom, position=(0.0, 0.0, 0.0)):
    """Cree un Empty parent des objets (transformations conservees) et le retourne."""
    racine = bpy.data.objects.new(nom, None)
    racine.empty_display_size = 1.0
    racine.location = Vector(position)
    _scene().collection.objects.link(racine)
    bpy.context.view_layer.update()
    inv = racine.matrix_world.inverted()
    for o in objets:
        if o is None or o == racine:
            continue
        monde = o.matrix_world.copy()
        o.parent = racine
        o.matrix_parent_inverse = inv
        o.matrix_world = monde
    bpy.context.view_layer.update()
    return racine


def tourner(racine, angle_degres, centre=None):
    """Plateau tournant : fait pivoter le produit autour de l'axe vertical passant
    par « centre » (defaut : l'origine de « racine »). Angle positif = sens
    trigonometrique vu de dessus. Lampes et camera ne bougent pas."""
    bpy.context.view_layer.update()
    objets = racine if isinstance(racine, (list, tuple)) else [racine]
    c = Vector(centre) if centre is not None else objets[0].matrix_world.translation.copy()
    rot = Matrix.Translation(c) @ Matrix.Rotation(math.radians(angle_degres), 4, 'Z') @ Matrix.Translation(-c)
    for o in objets:
        o.matrix_world = rot @ o.matrix_world
    bpy.context.view_layer.update()
    return racine


def est_decor(obj):
    return bool(obj.get('studio_decor', False))


def objets_produit(geometrie_seule=False):
    """Objets de la scene qui n'appartiennent pas au decor du studio."""
    res = []
    for o in _scene().objects:
        if est_decor(o):
            continue
        if geometrie_seule and o.type not in {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}:
            continue
        res.append(o)
    return res


def _points_produit(objets=None):
    """Sommets (monde) de la geometrie evaluee du produit : tableau (N, 3)."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    objets = objets if objets is not None else [o for o in objets_produit(True)
                                                if not o.hide_render and not o.get('hors_cadrage', False)]
    blocs = []
    for o in objets:
        if o.type not in {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}:
            continue
        oe = o.evaluated_get(dg)
        try:
            me = oe.to_mesh()
        except RuntimeError:
            continue
        if me is None or len(me.vertices) == 0:
            oe.to_mesh_clear()
            continue
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        mw = np.array(oe.matrix_world)
        blocs.append(co @ mw[:3, :3].T + mw[:3, 3])
        oe.to_mesh_clear()
    if not blocs:
        raise RuntimeError('studio : aucun objet de produit a cadrer')
    return np.vstack(blocs)


def boite_englobante(objets=None):
    """(mini, maxi) de la boite englobante monde du produit, en cm."""
    p = _points_produit(objets)
    return Vector(p.min(axis=0)), Vector(p.max(axis=0))


def poser_au_sol(racine=None, centrer=False):
    """Translate le produit pour que son point le plus bas soit a z = 0
    (et, si centrer=True, que sa boite englobante soit centree en X et Y)."""
    mini, maxi = boite_englobante()
    d = Vector((0.0, 0.0, -mini.z))
    if centrer:
        d.x, d.y = -(mini.x + maxi.x) / 2.0, -(mini.y + maxi.y) / 2.0
    cibles = [racine] if racine is not None else [o for o in objets_produit() if o.parent is None]
    for o in cibles:
        o.matrix_world = Matrix.Translation(d) @ o.matrix_world
    bpy.context.view_layer.update()
    return d


# ---------------------------------------------------------------------------
# Decor : sol sans raccord, lampes, monde
# ---------------------------------------------------------------------------

def _marquer(obj):
    obj['studio_decor'] = True
    return obj


def _supprimer_decor():
    for o in list(bpy.data.objects):
        if est_decor(o):
            donnees = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if donnees is not None and donnees.users == 0:
                if isinstance(donnees, bpy.types.Mesh):
                    bpy.data.meshes.remove(donnees)
                elif isinstance(donnees, bpy.types.Light):
                    bpy.data.lights.remove(donnees)
                elif isinstance(donnees, bpy.types.Camera):
                    bpy.data.cameras.remove(donnees)
    for c in list(bpy.data.collections):
        if c.name.startswith('Studio.'):
            bpy.data.collections.remove(c)
    for m in list(bpy.data.materials):
        if m.name.startswith('Studio.') and m.users == 0:
            bpy.data.materials.remove(m)
    for w in list(bpy.data.worlds):
        if w.name.startswith('Studio.'):
            bpy.data.worlds.remove(w)


def _appliquer_vue(couleurs):
    """Applique la transformation de vue courante a des couleurs lineaires de scene.

    Retourne un tableau (n, 3) de couleurs d'affichage LINEARISEES (EOTF sRGB inverse).
    """
    sc = _scene()
    n = len(couleurs)
    os.makedirs(os.path.join(DOSSIER_PNG, '_brut'), exist_ok=True)
    chemin = os.path.join(DOSSIER_PNG, '_brut', '_vue_%d.png' % os.getpid())
    img = bpy.data.images.new('studio_vue', n, 1, float_buffer=True, is_data=False)
    img.colorspace_settings.name = 'Linear Rec.709'
    rs = sc.render.image_settings
    anc = (rs.file_format, rs.color_mode, rs.color_depth)
    rs.file_format, rs.color_mode, rs.color_depth = 'PNG', 'RGB', '16'
    try:
        t = np.ones((n, 4), dtype=np.float32)
        t[:, :3] = np.asarray(couleurs, dtype=np.float32)
        img.pixels.foreach_set(t.ravel())
        img.save_render(chemin, scene=sc)
        res = _srgb_vers_lin(_lire(chemin)[0].astype(np.float64))
    finally:
        rs.file_format, rs.color_mode, rs.color_depth = anc
        bpy.data.images.remove(img)
        if os.path.exists(chemin):
            os.remove(chemin)
    return res


def _inverse_vue(rgb_affichage):
    """Couleur lineaire de scene qui, apres la transformation de vue courante,
    donne exactement la couleur d'affichage sRGB 0..255 demandee."""
    vs = _scene().view_settings
    cle = (vs.view_transform, vs.look, round(vs.exposure, 4), tuple(rgb_affichage))
    if cle in _ETAT['inverse']:
        return _ETAT['inverse'][cle]
    cible = _srgb_vers_lin(np.array(rgb_affichage, dtype=np.float64) / 255.0)
    x = cible.copy()
    if not (vs.view_transform == 'Standard' and vs.look == 'None' and abs(vs.exposure) < 1e-6):
        x = np.maximum(cible * 2.0 ** (-vs.exposure), 0.02)
        for _ in range(30):
            h = np.maximum(0.04 * x, 1e-3)
            essais = [x] + [x + np.eye(3)[i] * h[i] for i in range(3)]
            y = _appliquer_vue(essais)
            ecart = cible - y[0]
            if np.abs(_lin_vers_srgb(y[0]) - _lin_vers_srgb(cible)).max() < 0.15 / 255.0:
                break
            jac = np.stack([(y[i + 1] - y[0]) / h[i] for i in range(3)], axis=1)
            try:
                dx = np.linalg.solve(jac, ecart)
            except np.linalg.LinAlgError:
                dx = ecart
            x = np.clip(x + np.clip(dx, -0.5 * x - 0.01, 1.0 * x + 0.05), 1e-5, 60.0)
    res = tuple(float(v) for v in x)
    _ETAT['inverse'][cle] = res
    return res


def _halo(a, k):
    """Noeuds : facteur 1 + k * tache douce centree dans l'image (coordonnees ecran)."""
    tc = a.n('ShaderNodeTexCoord')
    sp = a.n('ShaderNodeSeparateXYZ', {0: tc.outputs['Window']})
    dx = a.m('DIVIDE', a.m('SUBTRACT', sp.outputs[0], 0.5), 0.47)
    dy = a.m('DIVIDE', a.m('SUBTRACT', sp.outputs[1], 0.50), 0.47)
    d = a.m('SQRT', a.m('ADD', a.m('MULTIPLY', dx, dx), a.m('MULTIPLY', dy, dy)))
    g = a.n('ShaderNodeMapRange', {0: d, 1: 0.0, 2: 1.0, 3: 1.0, 4: 0.0}, interpolation_type='SMOOTHERSTEP')
    return a.m('ADD', 1.0, a.m('MULTIPLY', g.outputs[0], k))


def _materiau_sol(fond, albedo, reflet=None):
    p = dict(AMBIANCES[fond])
    if reflet is not None:
        p['reflet_sol'] = reflet
    mat, a = _nouveau_materiau('Studio.Sol.' + fond)
    teinte = (albedo[0], albedo[1], albedo[2], 1.0)
    if p['halo']:
        vm = a.n('ShaderNodeVectorMath', {0: teinte[:3], 'Scale': _halo(a, p['halo'])}, operation='SCALE')
        teinte = vm.outputs[0]
    diff = a.n('ShaderNodeBsdfDiffuse', {'Color': teinte, 'Roughness': 0.0})
    refl = a.n('ShaderNodeBsdfGlossy', {'Color': (1.0, 1.0, 1.0, 1.0), 'Roughness': p['rugosite_sol']})
    mix = a.n('ShaderNodeMixShader', {0: p['reflet_sol'], 1: diff.outputs[0], 2: refl.outputs[0]})
    _sortie(a, mix.outputs[0])
    return mat


def _monde(fond, couleur_camera):
    p = AMBIANCES[fond]
    w = bpy.data.worlds.new('Studio.Monde.' + fond)
    w.use_nodes = True
    a = _Arbre(w.node_tree)
    cam = (couleur_camera[0], couleur_camera[1], couleur_camera[2], 1.0)
    force = 1.0
    if p['halo']:
        force = _halo(a, p['halo'])
    fond_cam = a.n('ShaderNodeBackground', {'Color': cam, 'Strength': force})
    amb = a.n('ShaderNodeBackground', {'Color': tuple(p['ambiance']) + (1.0,), 'Strength': 1.0})
    chemin = a.n('ShaderNodeLightPath')
    vu = a.m('MAXIMUM', chemin.outputs['Is Camera Ray'], chemin.outputs['Is Transmission Ray'])
    mix = a.n('ShaderNodeMixShader', {0: vu, 1: amb.outputs[0], 2: fond_cam.outputs[0]})
    out = a.n('ShaderNodeOutputWorld')
    a.lier(mix.outputs[0], out.inputs['Surface'])
    _scene().world = w
    return w


def _viser(obj, position, cible):
    obj.location = Vector(position)
    d = Vector(cible) - Vector(position)
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def _boite_a_lumiere(nom, position, cible, taille, puissance, parent, degrade=0.35, plancher=0.18):
    """Boite a lumiere (lampe surfacique) dont la face est plus douce sur les bords,
    pour des reflets au degrade naturel dans les metaux et l'acrylique."""
    lum = bpy.data.lights.new('Studio.' + nom, 'AREA')
    lum.shape = 'RECTANGLE'
    lum.size, lum.size_y = taille
    lum.energy = puissance
    lum.color = (1.0, 1.0, 1.0)
    lum.use_nodes = True
    a = _Arbre(lum.node_tree)
    geo = a.n('ShaderNodeNewGeometry')
    sp = a.n('ShaderNodeSeparateXYZ', {0: geo.outputs['Parametric']})

    def fenetre(u):
        bord = a.m('MINIMUM', u, a.m('SUBTRACT', 1.0, u))
        return a.n('ShaderNodeMapRange', {0: bord, 1: 0.0, 2: degrade, 3: 0.0, 4: 1.0},
                   interpolation_type='SMOOTHSTEP').outputs[0]

    f = a.m('MULTIPLY', fenetre(sp.outputs[0]), fenetre(sp.outputs[1]))
    norme = 1.0 / (plancher + (1.0 - plancher) * (1.0 - degrade) ** 2)
    force = a.m('MULTIPLY', a.m('ADD', plancher, a.m('MULTIPLY', f, 1.0 - plancher)), norme)
    em = a.n('ShaderNodeEmission', {'Color': (1.0, 1.0, 1.0, 1.0), 'Strength': force})
    out = a.n('ShaderNodeOutputLight')
    a.lier(em.outputs[0], out.inputs['Surface'])
    obj = bpy.data.objects.new('Studio.' + nom, lum)
    _marquer(obj)
    _scene().collection.objects.link(obj)
    _viser(obj, position, cible)
    obj.visible_camera = False
    obj.parent = parent
    return obj


def _soleil(nom, direction_depuis, force, angle, parent):
    lum = bpy.data.lights.new('Studio.' + nom, 'SUN')
    lum.energy = force
    lum.angle = math.radians(angle)
    obj = bpy.data.objects.new('Studio.' + nom, lum)
    _marquer(obj)
    _scene().collection.objects.link(obj)
    _viser(obj, direction_depuis, (0.0, 0.0, 0.0))
    obj.visible_camera = False
    obj.visible_glossy = False      # le sol ne reflete que le produit : fond uniforme
    obj.parent = parent
    return obj


#: Plateau de lampes, dans le repere de la camera (camera en -Y, +X a droite
#: de l'image) : (nom, position, taille, puissance en W pour l'echelle 1).
LAMPES = [
    ('Cle',         (-74.0, -62.0, 70.0), (120.0, 120.0), 1.63e5),  # haut gauche devant
    ('Debouchage',  (88.0, -48.0, 32.0),  (100.0, 100.0), 0.50e5),  # droite, large et faible
    ('ContreJour',  (10.0, 96.0, 68.0),   (150.0, 120.0), 1.10e5),  # derriere, large
    ('Plafond',     (0.0, 8.0, 118.0),    (120.0, 120.0), 0.30e5),  # au-dessus
    ('LisereG',     (-86.0, 52.0, 40.0),  (26.0, 100.0),  0.55e5),  # bande arriere gauche
    ('LisereD',     (82.0, 62.0, 44.0),   (26.0, 100.0),  0.70e5),  # bande arriere droite
    ('CarteFace',   (0.0, -165.0, 50.0),  (230.0, 150.0), 0.35e5),  # derriere la camera
]
DIRECTION_SOLEIL = (-74.0, -62.0, 70.0)


#: Luminance du sol par unite d'albedo et par unite de force (mesures de
#: etalonner(), vue Standard) : soleil incline, soleil « dome ».
K_SOLEIL = 0.1869
K_DOME = 0.3180
ANGLE_SOLEIL = 26.0
ANGLE_DOME = 150.0
ALBEDO_MAX = 0.90
Z_SOL = -0.003          # lame d'air : evite les faces coplanaires avec le produit


def _albedo_sol(fond, couleur_camera):
    """Albedo du sol (et gain des lampes du sol) tels que le sol eclaire rende
    exactement la couleur du fond. Retourne (albedo, gain)."""
    p = AMBIANCES[fond]
    f = p['reflet_sol']
    amb = p['ambiance']
    e = p['soleil'] * K_SOLEIL + p['dome'] * K_DOME
    besoin = [max(0.0, (couleur_camera[i] - f * amb[i]) / (1.0 - f)) for i in range(3)]
    gain = max(1.0, max((besoin[i] / ALBEDO_MAX - amb[i]) / e for i in range(3)))
    return tuple(besoin[i] / (gain * e + amb[i]) for i in range(3)), gain


def _installer_decor(fond, centre_sol, hauteur_visee, azimut, echelle, albedo_force=None, reflet=None,
                     soleil=None, dome=None, lampes=True):
    """Installe sol, monde et lampes de l'ambiance ; supprime le decor precedent."""
    _supprimer_decor()
    p = AMBIANCES[fond]
    sc = _scene()
    racine = bpy.data.objects.new('Studio', None)
    _marquer(racine)
    racine.location = (centre_sol[0], centre_sol[1], 0.0)
    racine.rotation_euler = (0.0, 0.0, math.radians(azimut))
    sc.collection.objects.link(racine)

    couleur_camera = _inverse_vue(_hex_rgb(p['bord']))
    albedo, gain_sol = _albedo_sol(fond, couleur_camera) if albedo_force is None else (albedo_force, 1.0)

    # sol : grand disque en anneaux (precision au centre), eclaire uniformement,
    # qui se fond dans le monde de la meme couleur : aucun raccord, aucun horizon
    n = 64
    rayons = (25.0, 100.0, 400.0, 1600.0, 8000.0)
    som = [(0.0, 0.0, 0.0)]
    for r in rayons:
        som += [(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), 0.0) for k in range(n)]
    faces = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)]
    for a in range(len(rayons) - 1):
        d0, d1 = 1 + a * n, 1 + (a + 1) * n
        faces += [(d0 + k, d1 + k, d1 + (k + 1) % n, d0 + (k + 1) % n) for k in range(n)]
    me = bpy.data.meshes.new('Studio.Sol')
    me.from_pydata(som, [], faces)
    me.update()
    sol = bpy.data.objects.new('Studio.Sol', me)
    _marquer(sol)
    sc.collection.objects.link(sol)
    sol.parent = racine
    sol.location = (0.0, 0.0, Z_SOL)
    me.materials.append(_materiau_sol(fond, albedo, reflet))

    # liaisons de lumiere : lampes du produit sans le sol, lampes du sol seules
    sans_sol = bpy.data.collections.new('Studio.SansSol')
    sans_sol.objects.link(sol)
    sans_sol.collection_objects[0].light_linking.link_state = 'EXCLUDE'
    sol_seul = bpy.data.collections.new('Studio.SolSeul')
    sol_seul.objects.link(sol)
    sol_seul.collection_objects[0].light_linking.link_state = 'INCLUDE'

    e = echelle
    cible = (0.0, 0.0, hauteur_visee)
    for nom, pos, taille, puissance in (LAMPES if lampes else []):
        o = _boite_a_lumiere(nom, (pos[0] * e, pos[1] * e, pos[2] * e + hauteur_visee),
                             cible, (taille[0] * e, taille[1] * e),
                             puissance * e * e * p['gain_lampes'], racine)
        o.light_linking.receiver_collection = sans_sol

    f_soleil = p['soleil'] * gain_sol if soleil is None else soleil
    f_dome = p['dome'] * gain_sol if dome is None else dome
    if f_soleil > 0:
        s1 = _soleil('SoleilSol', DIRECTION_SOLEIL, f_soleil, ANGLE_SOLEIL, racine)
        s1.light_linking.receiver_collection = sol_seul
    if f_dome > 0:
        s2 = _soleil('DomeSol', (0.0, 0.0, 100.0), f_dome, ANGLE_DOME, racine)
        s2.light_linking.receiver_collection = sol_seul

    _monde(fond, couleur_camera)
    bpy.context.view_layer.update()
    return racine


# ---------------------------------------------------------------------------
# Camera et cadrage
# ---------------------------------------------------------------------------

def _cadrer(points, azimut, elevation, focale, taille, marge, cible, distance, decalage):
    larg, haut = taille
    a, e = math.radians(azimut), math.radians(elevation)
    vers_cam = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    f = -vers_cam
    r = f.cross(Vector((0.0, 0.0, 1.0)))
    if r.length < 1e-6:
        r = Vector((math.cos(a), math.sin(a), 0.0))
    r.normalize()
    u = r.cross(f).normalized()
    tmax = 18.0 / focale
    tx = tmax if larg >= haut else tmax * larg / haut
    ty = tmax * haut / larg if larg >= haut else tmax

    mini, maxi = points.min(axis=0), points.max(axis=0)
    centre = Vector(cible) if cible is not None else Vector((mini + maxi) / 2.0)
    rel = points - np.array(centre)
    x, y, z = rel @ np.array(r), rel @ np.array(u), rel @ np.array(f)
    rayon = float(np.linalg.norm(maxi - mini)) / 2.0
    dist = distance if distance else max(rayon * 6.0, 5.0)
    sx = sy = 0.0
    cx_voulu, cy_voulu = decalage[0] * 2.0 * tx, decalage[1] * 2.0 * ty
    for _ in range(40):
        prof = np.maximum(dist + z, 1e-3)
        px, py = (x - sx) / prof, (y - sy) / prof
        if cible is None:
            sx += ((px.max() + px.min()) / 2.0 - cx_voulu) * dist
            sy += ((py.max() + py.min()) / 2.0 - cy_voulu) * dist
            prof = np.maximum(dist + z, 1e-3)
            px, py = (x - sx) / prof, (y - sy) / prof
            k = max((px.max() - px.min()) / 2.0 / (tx / marge), (py.max() - py.min()) / 2.0 / (ty / marge))
        else:
            k = max(np.abs(px).max() / (tx / marge), np.abs(py).max() / (ty / marge))
        if distance:
            break
        dist *= k
    vise = centre + r * sx + u * sy
    pos = vise + vers_cam * dist
    rot = Matrix((r, u, vers_cam)).transposed().to_4x4()
    return {
        'position': pos, 'rotation': rot, 'distance': dist, 'vise': vise, 'centre': centre,
        'avant': f, 'z_proche': float(dist + z.min()), 'z_loin': float(dist + z.max()),
        'rayon': rayon, 'mini': mini, 'maxi': maxi,
    }


def _camera(cadre, focale, ouverture, mise_au_point):
    cam = bpy.data.cameras.new('Studio.Camera')
    cam.lens = focale
    cam.sensor_width = 36.0
    cam.sensor_fit = 'AUTO'
    cam.clip_start = max(0.5, cadre['z_proche'] * 0.3)
    cam.clip_end = 30000.0
    obj = bpy.data.objects.new('Studio.Camera', cam)
    _marquer(obj)
    _scene().collection.objects.link(obj)
    obj.matrix_world = Matrix.Translation(cadre['position']) @ cadre['rotation']
    if ouverture:
        cam.dof.use_dof = True
        cam.dof.aperture_fstop = float(ouverture)
        if mise_au_point is not None:
            d = (Vector(mise_au_point) - cadre['position']).dot(cadre['avant'])
        else:
            d = cadre['z_proche'] + 0.4 * (cadre['z_loin'] - cadre['z_proche'])
        cam.dof.focus_distance = max(d, 0.1)
    _scene().camera = obj
    return obj


# ---------------------------------------------------------------------------
# Post-traitement : fond exact et fondu de bord
# ---------------------------------------------------------------------------

def _lire(chemin):
    """PNG -> tableau (H, L, 3) float32, valeurs d'affichage 0..1 (haut en premier)."""
    img = bpy.data.images.load(chemin, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    larg, haut = img.size
    t = np.empty(larg * haut * 4, dtype=np.float32)
    img.pixels.foreach_get(t)
    bpy.data.images.remove(img)
    return np.ascontiguousarray(t.reshape(haut, larg, 4)[::-1, :, :3])


def _doux(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def _poids_bord(n, fraction):
    i = np.arange(n, dtype=np.float64)
    return np.minimum(i, n - 1 - i) / (fraction * n)


def _flou(t, sigma=1.2):
    """Flou gaussien separable (bords prolonges) d'un tableau (H, L, C)."""
    r = max(1, int(math.ceil(3 * sigma)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    for axe in (0, 1):
        marge = [(0, 0)] * t.ndim
        marge[axe] = (r, r)
        b = np.pad(t, marge, mode='edge')
        n = t.shape[axe]
        acc = np.zeros_like(t, dtype=np.float64)
        for i, w in enumerate(k):
            acc += w * (b[i:i + n] if axe == 0 else b[:, i:i + n])
        t = acc
    return t


def _agrandir(t, larg, haut):
    """Lisse puis agrandit (bicubique) un tableau flottant (H, L, 3)."""
    from PIL import Image
    t = _flou(np.asarray(t, dtype=np.float64))
    canaux = []
    for c in range(3):
        im = Image.fromarray(t[:, :, c].astype(np.float32), mode='F')
        canaux.append(np.asarray(im.resize((larg, haut), Image.BICUBIC), dtype=np.float32))
    return np.stack(canaux, axis=2)


def _post_traiter(brut, plaque, fond, avertir):
    """Corrige le fond vers la couleur de bord exacte puis applique le fondu.

    Retourne (image uint8, statistiques).
    """
    bord = np.array(_hex_rgb(AMBIANCES[fond]['bord']), dtype=np.float64) / 255.0
    img = _lire(brut).astype(np.float64)
    haut, larg = img.shape[:2]
    pl = _agrandir(_lire(plaque), larg, haut).astype(np.float64)

    fx, fy = _poids_bord(larg, FRACTION_FONDU), _poids_bord(haut, FRACTION_FONDU)
    poids = np.outer(_doux(fy), _doux(fx))                       # 0 au bord, 1 a l'interieur
    # zone de correction du fond : totale dans la bande de fondu, nulle au centre
    cx = _doux((fx * FRACTION_FONDU - FRACTION_FONDU) / (0.30 - FRACTION_FONDU))
    cy = _doux((fy * FRACTION_FONDU - FRACTION_FONDU) / (0.30 - FRACTION_FONDU))
    masque = 1.0 - np.outer(cy, cx)

    ecart_plaque = np.abs(pl - bord).max(axis=2)
    bande = poids < 0.999
    stats = {
        'ecart_fond_bande': float(ecart_plaque[bande].mean() * 255.0),
        'ecart_fond_max': float(ecart_plaque[bande].max() * 255.0),
        'fond_centre': tuple(int(round(v * 255)) for v in pl[haut // 2, larg // 2]),
    }

    # produit ou ombre dense dans la bande de fondu ?
    diff = np.abs(img - pl).max(axis=2)
    dense = (diff > 0.10) & bande
    stats['pixels_dans_fondu'] = int(dense.sum())
    if dense.sum() > 0.0004 * larg * haut:
        ys, xs = np.nonzero(dense)
        cotes = []
        if (xs < FRACTION_FONDU * larg).any():
            cotes.append('gauche')
        if (xs >= larg - FRACTION_FONDU * larg).any():
            cotes.append('droite')
        if (ys < FRACTION_FONDU * haut).any():
            cotes.append('haut')
        if (ys >= haut - FRACTION_FONDU * haut).any():
            cotes.append('bas')
        avertir('le produit ou son ombre dense entre dans la zone de fondu (%s, %d px) : '
                'augmenter « marge » ou recentrer avec « cible »/« decalage »'
                % (', '.join(cotes), int(dense.sum())))
    if stats['ecart_fond_bande'] > 4.0:
        avertir('fond rendu a %.1f niveaux (sur 255) de la couleur de bord : etalonnage a revoir'
                % stats['ecart_fond_bande'])

    out = img + (bord - pl) * masque[:, :, None]
    out = bord + (out - bord) * poids[:, :, None]
    # tramage leger contre les bandes dans les degrades sombres (nul sur le bord)
    if fond == 'sombre':
        gen = np.random.default_rng(20261206)
        bruit = (gen.random(out.shape[:2]) - gen.random(out.shape[:2])) * 0.6 / 255.0
        out = out + (bruit * poids)[:, :, None]
    out8 = np.clip(np.floor(out * 255.0 + 0.5), 0, 255).astype(np.uint8)
    return out8, stats


def verifier_bords(chemin, fond, tolerance=0):
    """Verifie que les pixels du bord valent la couleur de bord de l'ambiance.

    Retourne (ok, ecart_max) ; ecart_max en niveaux 0..255.
    """
    from PIL import Image
    t = np.asarray(Image.open(chemin).convert('RGB')).astype(np.int32)
    bord = np.array(_hex_rgb(AMBIANCES[fond]['bord']), dtype=np.int32)
    lignes = np.concatenate([t[0], t[-1], t[:, 0], t[:, -1]])
    ecart = int(np.abs(lignes - bord).max())
    return ecart <= tolerance, ecart


# ---------------------------------------------------------------------------
# Rendu
# ---------------------------------------------------------------------------

def _lancer_rendu(chemin, pourcentage, echantillons, seuil, mini):
    sc = _scene()
    sc.render.resolution_percentage = pourcentage
    c = sc.cycles
    c.samples = echantillons
    c.adaptive_threshold = seuil
    c.adaptive_min_samples = mini
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '16'
    sc.render.image_settings.compression = 15
    sc.render.filepath = chemin
    bpy.ops.render.render(write_still=True)


def rendre(nom, fond, vue='trois-quarts', taille=(1600, 1200), echantillons=220, brouillon=False,
           dossier=None, cible=None, azimut=None, elevation=None, focale=85, marge=1.25,
           ouverture=None, mise_au_point=None, distance=None, decalage=(0.0, 0.0), cadrer_sur=None):
    """Photographie le produit dans l'ambiance « fond » ('sombre' ou 'clair').

    Voir le mode d'emploi en tete de fichier. Retourne un dict :
    {'png', 'webp' (None en brouillon), 'avertissements', 'duree', 'camera',
     'distance', 'statistiques'}.
    """
    if fond not in AMBIANCES:
        raise ValueError("fond : 'sombre' ou 'clair'")
    if vue not in VUES:
        raise ValueError('vue inconnue : %s (choix : %s)' % (vue, ', '.join(VUES)))
    t0 = time.time()
    avertissements = []

    def avertir(msg):
        avertissements.append(msg)
        print('[studio] ATTENTION %s-%s : %s' % (nom, fond, msg))

    az = VUES[vue][0] if azimut is None else float(azimut)
    el = VUES[vue][1] if elevation is None else float(elevation)
    larg, haut = int(taille[0]), int(taille[1])
    if brouillon:
        larg, haut = max(16, larg // 2), max(16, haut // 2)
        echantillons = min(echantillons, 48)

    sc = _scene()
    points = _points_produit(cadrer_sur)
    cadre = _cadrer(points, az, el, focale, (larg, haut), marge, cible, distance, decalage)
    echelle = max(1.0, cadre['rayon'] / RAYON_NOMINAL)
    centre_sol = ((cadre['mini'][0] + cadre['maxi'][0]) / 2.0, (cadre['mini'][1] + cadre['maxi'][1]) / 2.0)
    hauteur = (cadre['mini'][2] + cadre['maxi'][2]) / 2.0
    _installer_decor(fond, centre_sol, hauteur, az, echelle)
    cam = _camera(cadre, focale, ouverture, mise_au_point)

    sc.render.resolution_x, sc.render.resolution_y = larg, haut
    os.makedirs(DOSSIER_PNG, exist_ok=True)
    brut_dir = os.path.join(DOSSIER_PNG, '_brut')
    os.makedirs(brut_dir, exist_ok=True)
    suffixe = '-brouillon' if brouillon else ''
    base = '%s-%s%s' % (nom, fond, suffixe)
    chemin_brut = os.path.join(brut_dir, base + '-brut.png')
    chemin_plaque = os.path.join(brut_dir, base + '-plaque.png')

    # 1. plaque de fond (studio vide), petite : sert au fond exact et aux controles
    produit = objets_produit()
    etats = [(o, o.hide_render) for o in produit]
    dof = cam.data.dof.use_dof
    try:
        for o in produit:
            o.hide_render = True
        cam.data.dof.use_dof = False
        pc = max(10, min(100, int(round(100.0 * 400.0 / max(larg, haut)))))
        _lancer_rendu(chemin_plaque, pc, 24, 0.02, 8)
    finally:
        for o, h in etats:
            o.hide_render = h
        cam.data.dof.use_dof = dof

    # 2. image
    if brouillon:
        _lancer_rendu(chemin_brut, 100, echantillons, 0.03, 16)
    else:
        _lancer_rendu(chemin_brut, 100, echantillons, 0.012, 40)

    # 3. fond exact, fondu de bord, ecriture
    image, stats = _post_traiter(chemin_brut, chemin_plaque, fond, avertir)
    from PIL import Image
    chemin_png = os.path.join(DOSSIER_PNG, base + '.png')
    im = Image.fromarray(image, mode='RGB')
    im.save(chemin_png, optimize=True)
    chemin_webp = None
    if not brouillon:
        dossier_webp = dossier or DOSSIER_WEBP
        os.makedirs(dossier_webp, exist_ok=True)
        chemin_webp = os.path.join(dossier_webp, base + '.webp')
        im.save(chemin_webp, 'WEBP', quality=86, method=6)
    ok, ecart = verifier_bords(chemin_png, fond)
    if not ok:
        avertir('pixels de bord a %d niveaux de la couleur demandee' % ecart)
    duree = time.time() - t0
    print('[studio] %s : %dx%d, %s, azimut %.0f, elevation %.0f, distance %.1f cm, %.0f s -> %s'
          % (base, larg, haut, vue, az, el, cadre['distance'], duree, chemin_png))
    return {
        'png': chemin_png, 'webp': chemin_webp, 'avertissements': avertissements, 'duree': duree,
        'camera': cam, 'distance': cadre['distance'], 'statistiques': stats,
    }


# ---------------------------------------------------------------------------
# Produit de demonstration
# ---------------------------------------------------------------------------

def demo():
    """Construit le produit de demonstration (matieres du catalogue) et retourne sa racine."""
    objets = []
    objets.append(boite_arrondie('Demo.Erable', 6.0, 6.0, 4.0, 0.8, chanfrein=0.12,
                                 position=(-2.6, 0.6, 0.0), mat=mat_bois('erable', axe='X')))
    objets.append(cylindre('Demo.Nickel', 1.3, 4.2, axe='Z', chanfrein=0.08,
                           position=(3.2, 2.6, 0.0), mat=mat_metal('nickel_poli')))
    objets.append(boite_arrondie('Demo.Acrylique', 4.2, 3.6, 3.0, 0.5, chanfrein=0.06,
                                 position=(3.4, -2.4, 0.0), mat=mat_acrylique()))
    objets.append(cylindre('Demo.Laiton', 0.75, 1.5, axe='X', chanfrein=0.06,
                           position=(-0.4, -4.3, 0.75), mat=mat_metal('laiton_dore')))
    objets.append(boite_arrondie('Demo.Velours', 3.4, 2.6, 0.9, 0.9, chanfrein=0.4,
                                 position=(-4.6, -4.4, 0.0), mat=mat_velours()))
    return regrouper(objets, 'Demo')


if __name__ == '__main__':
    import sys
    args = [a for a in sys.argv[1:] if not a.startswith('-')]
    final = '--final' in sys.argv
    vues = args[0].split(',') if args else ['trois-quarts']
    fonds = args[1].split(',') if len(args) > 1 else ['sombre', 'clair']
    reinitialiser()
    demo()
    for v in vues:
        for fd in fonds:
            res = rendre('demo-' + v, fd, vue=v, brouillon=not final,
                         dossier=os.path.join(DOSSIER_PNG, '_webp-demo'))
            print(res['statistiques'], res['avertissements'])
