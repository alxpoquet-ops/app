# -*- coding: utf-8 -*-
"""
bijoux.py : ecrin a bijoux musical en bois clair, OUVERT (miroir dans le
couvercle, mouvement dore a gauche, compartiment garni de velours rouge a droite).

Reference : moitie gauche de refs/ecrin-bijoux-et-erable.png. Releves (voir
DIMENSIONS) : boite basse (11,9 x 6,5 x 2,75 cm, couvercle 1,45) aux coins tres
arrondis en plan, deux compartiments cote a cote presque de meme taille separes
par une cloison mince, mouvement 18 notes dore loge a nu (aucune vitre visible
au-dessus), compartiment a bijoux garni de velours rouge sombre a coussin
rembourre, couvercle epais a cadre de bois entourant un miroir encastre, ouvert
a 96 degres (presque vertical : le miroir renvoie l'interieur sur sa moitie
basse comme sur la photo), deux petites charnieres de laiton a l'arriere.

Lancement :
    PY=/tmp/claude-0/s/036622984608/scratchpad/rendu-venv/bin/python
    $PY bijoux.py                                # brouillons ouvert + face, sombre (800 x 600)
    $PY bijoux.py brouillon ouvert,face sombre,clair
    $PY bijoux.py final ouvert sombre            # PNG + assets/rendus/bijoux-ouvert-sombre.webp
    $PY bijoux.py brouillon controle-photo clair # point de vue de la photo (controle, jamais livre)
    Un final dure 85 a 245 s (machine partagee) : au plus deux par commande.

Dans un autre script :
    import bijoux
    studio.reinitialiser()
    e = bijoux.construire(angle=96.0)            # dict : racine, corps, couvercle, miroir,
                                                 # velours, coussin, mecanisme, charnieres, axe
    bijoux.proteger_miroir(e['miroir'])          # avant studio.rendre() : aucune lampe du
                                                 # studio dans le miroir
    bijoux.drapeau_miroir(e['miroir'], 'sombre') # avant chaque rendre() : degrade doux dans le
                                                 # miroir en fond sombre (masque en 'clair')
    studio.rendre('bijoux-ouvert', 'sombre', **bijoux.VUES['ouvert'])
"""
import math
import os
import sys

import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio  # noqa: E402
import mecanisme  # noqa: E402
import erable  # noqa: E402  (bois massif procedural commun a la famille erable)

# ---------------------------------------------------------------------------
# DIMENSIONS (cm). Echelle donnee par le mouvement (4,92 x 4,35 x 2,215) qui
# remplit la largeur de son compartiment ; proportions mesurees sur la photo et
# verifiees depuis son point de vue (vue 'controle-photo') : face avant / largeur
# 0,129 contre 0,135 sur la photo ; parois laterales ~0,85, cloison ~0,4, paroi
# arriere un peu plus epaisse que l'avant (cote charnieres) ; dessus du mouvement
# au ras du rebord.
# ---------------------------------------------------------------------------
PAROI_COTE = 0.85
PAROI_AVANT = 0.80
PAROI_ARRIERE = 0.95
CLOISON = 0.40
MECA_LX, MECA_LY = 5.05, 4.75        # compartiment du mouvement (jeu 0,065 en X ; en Y le
                                     # mouvement est pousse vers l'arriere, vide devant le peigne)
VELOURS_LX = 4.75                    # compartiment a bijoux (meme profondeur)
L = PAROI_COTE * 2 + MECA_LX + CLOISON + VELOURS_LX           # 11,90
P = PAROI_AVANT + MECA_LY + PAROI_ARRIERE                       # 6,50
H = 2.75              # corps
T = 1.45              # couvercle
JEU = 0.012           # ligne de joint
RAYON_PLAN = 1.30     # coins en plan (tres arrondis sur la photo)
CONGE_BAS = 0.32      # arete inferieure du corps
CONGE_JOINT = 0.14    # aretes de part et d'autre du joint
CONGE_HAUT = 0.45     # arete exterieure du couvercle
FOND_MECA = H - 2.215 - 0.005 - 0.03   # dessus du mouvement a 0,03 sous le rebord (photo)
PROF_VELOURS = 2.05   # profondeur de la cavite a velours (bois)
CADRE = 0.85          # largeur du cadre de bois autour du miroir
FEUILLURE = 0.34      # profondeur de l'encastrement du miroir
EP_MIROIR = 0.14
H_COUSSIN = 0.62     # coussin de velours au fond du compartiment a bijoux
ANGLE = 96.0          # ouverture du couvercle (degres depuis la position fermee) : le miroir
                      # renvoie l'interieur de la boite sur sa moitie basse, comme sur la photo
X_CHARNIERES = 3.40

COULEURS = ('#dfc2a2', '#c8a580')     # releve photo : bois clair un peu plus chaud que l'erable
VELOURS = '#720a0c'

# abscisses des compartiments
X_MECA = -L / 2 + PAROI_COTE + MECA_LX / 2
X_VELOURS = L / 2 - PAROI_COTE - VELOURS_LX / 2
Y_COMP = -P / 2 + PAROI_AVANT + MECA_LY / 2


def _ancrer(obj):
    """Reporte la position dans le maillage (origine = origine du monde) : le
    motif du bois (coordonnees objet) est commun au corps et au couvercle."""
    obj.data.transform(Matrix.Translation(obj.location))
    obj.location = (0.0, 0.0, 0.0)
    obj.data.update()
    return obj


def mat_velours_ecrin(couleur=VELOURS, nom='Ecrin.Velours'):
    """Velours de l'ecrin : variante de studio.mat_velours au lustre plus marque.
    Fond plus sombre de face, reflet de fibres rose pale en incidence rasante :
    c'est ce contraste (creux sombres, bords bombes lustres) qui fait le velours
    sur la photo."""
    c = studio.rvb(couleur)
    fond = tuple(v * 0.62 for v in c[:3]) + (1.0,)
    lustre = (min(1.0, c[0] * 3.4 + 0.16), min(1.0, c[1] * 3.0 + 0.055), min(1.0, c[2] * 3.0 + 0.055), 1.0)
    mat, a = studio._nouveau_materiau(nom)
    tc = a.n('ShaderNodeTexCoord')
    nuage = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 1.7,
                                       'Detail': 2.0, 'Roughness': 0.55})
    fibre = a.n('ShaderNodeTexNoise', {'Vector': tc.outputs['Object'], 'Scale': 190.0,
                                       'Detail': 1.0, 'Roughness': 0.5})
    base = a.melange(a.m('MULTIPLY', nuage.outputs[0], 0.5), fond,
                     tuple(v * 0.75 for v in fond[:3]) + (1.0,))
    bosse = a.n('ShaderNodeBump', {'Strength': 0.25, 'Distance': 0.01, 'Height': fibre.outputs[0]})
    bsdf = a.n('ShaderNodeBsdfPrincipled', {
        'Base Color': base, 'Metallic': 0.0, 'Roughness': 0.95,
        'Specular IOR Level': 0.06, 'Sheen Weight': 1.0, 'Sheen Roughness': 0.33,
        'Sheen Tint': lustre, 'Normal': bosse.outputs[0],
    })
    studio._sortie(a, bsdf.outputs[0])
    return mat


def construire(angle=ANGLE, graine=0.0):
    bois = erable.mat_bois_massif('Ecrin.Bois', COULEURS, axe='X', graine=graine, contraste=0.45)
    laiton = studio.mat_metal('Ecrin.Laiton', couleur=(0.89, 0.72, 0.38), rugosite=0.22)

    # --- corps : bloc arrondi creuse de deux compartiments --------------------
    corps = studio.boite_arrondie('Ecrin.Corps', L, P, H, rayon=RAYON_PLAN, chanfrein=CONGE_JOINT,
                                  chanfrein_bas=CONGE_BAS, segments=16, seg_chanfrein=6, mat=bois)
    c1 = studio.boite_arrondie('Ecrin.Creux1', MECA_LX, MECA_LY, H, rayon=0.35, chanfrein=0.0,
                               segments=10, position=(X_MECA, Y_COMP, FOND_MECA))
    studio.booleen(corps, c1)
    c2 = studio.boite_arrondie('Ecrin.Creux2', VELOURS_LX, MECA_LY, H, rayon=0.45, chanfrein=0.0,
                               segments=10, position=(X_VELOURS, Y_COMP, H - PROF_VELOURS))
    studio.booleen(corps, c2)
    studio.biseau(corps, largeur=0.10, segments=4, angle=30)

    # --- garniture de velours : bac (parois, arete superieure arrondie) et
    #     coussin rembourre au fond ; sur la photo, le pli entre coussin et paroi
    #     arriere fait un trait sombre suivi du lustre clair du bord du coussin
    mat_v = mat_velours_ecrin(VELOURS)
    jeu, ep_v, fond_v = 0.015, 0.15, 0.15
    v_lx, v_ly = VELOURS_LX - 2 * jeu, MECA_LY - 2 * jeu
    z_v = H - PROF_VELOURS + 0.005
    velours = studio.boite_creuse('Ecrin.Velours', v_lx, v_ly, PROF_VELOURS - 0.02,
                                  rayon=0.45 - jeu, epaisseur_paroi=ep_v, epaisseur_fond=fond_v,
                                  chanfrein=0.07, conge_fond=0.04, segments=10,
                                  position=(X_VELOURS, Y_COMP, z_v), mat=mat_v)
    # coussin legerement bombe (profil : flanc, arrondi genereux, dome tres plat)
    pli = 0.05
    hc = H_COUSSIN
    coussin = studio.profil_arrondi('Ecrin.Coussin', v_lx - 2 * (ep_v + pli), v_ly - 2 * (ep_v + pli),
                                    0.45 - jeu - ep_v - pli,
                                    [(0.03, 0.0), (0.0, 0.03), (0.0, hc - 0.32), (0.34, hc),
                                     (1.1, hc + 0.07), (1.5, hc + 0.08)],
                                    conges=[0.0, 0.03, 0.30, 0.30, 0.6, 0.0], segments=10, seg_conge=6,
                                    position=(X_VELOURS, Y_COMP, z_v + fond_v + 0.003), mat=mat_v)

    # --- mouvement dore -------------------------------------------------------
    m = mecanisme.construire(finition='laiton', cle=False, prefixe='MecaEcrin')
    y_meca = Y_COMP + MECA_LY / 2 - 0.10 - m['dimensions'][1] / 2     # 0,10 de jeu a l'arriere
    studio.placer(m['racine'], position=(X_MECA, y_meca, FOND_MECA + 0.005))

    # --- couvercle : cadre de bois + miroir encastre ---------------------------
    z0 = H + JEU
    couv = studio.boite_arrondie('Ecrin.Couvercle', L, P, T, rayon=RAYON_PLAN, chanfrein=CONGE_HAUT,
                                 chanfrein_bas=CONGE_JOINT, segments=16, seg_chanfrein=7,
                                 position=(0.0, 0.0, z0), mat=bois)
    _ancrer(couv)
    lm, pm = L - 2 * CADRE, P - 2 * CADRE
    feuillure = studio.boite_arrondie('Ecrin.Feuillure', lm, pm, FEUILLURE + 0.2, rayon=0.40,
                                      chanfrein=0.0, segments=10, position=(0.0, 0.0, z0 - 0.2))
    studio.booleen(couv, feuillure)
    studio.biseau(couv, largeur=0.05, segments=3, angle=30)
    miroir = studio.plaque('Ecrin.Miroir', lm - 0.04, pm - 0.04, EP_MIROIR, rayon=0.38, chanfrein=0.02,
                           position=(0.0, 0.0, z0 + FEUILLURE - EP_MIROIR - 0.003),
                           mat=studio.mat_miroir('Ecrin.Miroir'))

    # --- charnieres (noeuds de laiton sur l'arete arriere) ---------------------
    noeuds = []
    for i, x in enumerate((-X_CHARNIERES, X_CHARNIERES)):
        noeuds.append(studio.cylindre('Ecrin.Charniere%d' % i, 0.11, 0.85, axe='X', chanfrein=0.02,
                                      segments=24, position=(x, P / 2 - 0.03, H + JEU / 2), mat=laiton))

    axe = studio.regrouper([couv, miroir], 'Ecrin.Ouverture', position=(0.0, P / 2, H + JEU / 2))
    axe.rotation_euler = (-math.radians(angle), 0.0, 0.0)
    bpy.context.view_layer.update()

    racine = studio.regrouper([corps, velours, coussin, m['racine'], axe] + noeuds, 'Ecrin')
    return {'racine': racine, 'corps': corps, 'couvercle': couv, 'miroir': miroir,
            'velours': velours, 'coussin': coussin, 'mecanisme': m, 'charnieres': noeuds, 'axe': axe}


# ---------------------------------------------------------------------------
# Miroir : pas de lampe du studio dans le reflet
# ---------------------------------------------------------------------------
_MIROIRS = []
_ORIGINE = studio._installer_decor


def _installer_decor_sans_lampe_au_miroir(*args, **kw):
    racine = _ORIGINE(*args, **kw)
    cols = set()
    for o in bpy.context.scene.objects:
        if studio.est_decor(o) and o.type == 'LIGHT' and o.light_linking.receiver_collection:
            if o.data.type == 'AREA':
                cols.add(o.light_linking.receiver_collection)
    for col in cols:
        for mo in _MIROIRS:
            if mo.name not in col.objects:
                col.objects.link(mo)
        # collection_objects suit l'ordre de col.objects (pas d'attribut .object)
        for o, co in zip(col.objects, col.collection_objects):
            if o in _MIROIRS:
                co.light_linking.link_state = 'EXCLUDE'
    return racine


def proteger_miroir(miroir):
    """Exclut le miroir de l'eclairage des boites a lumiere du studio : il ne
    reflete que la boite, le sol et le fond (aucune carte lumineuse brulee)."""
    if miroir not in _MIROIRS:
        _MIROIRS.append(miroir)
    studio._installer_decor = _installer_decor_sans_lampe_au_miroir


#: drapeau de reflet du miroir, par ambiance : (couleur vue au pied, couleur vue
#: en haut), en sRGB d'affichage. Le pied egale la couleur de bord du studio, que
#: le miroir voit aussi sur le sol entre la boite et le drapeau : aucun raccord.
#: Converties en lineaire de scene par l'inverse de la transformation de vue
#: (Khronos PBR Neutral ecrase les tons sombres : 6,25 c^2 sous 0,08).
DRAPEAU = {'sombre': ('#121317', '#34363b'), 'clair': None}
REFLECTANCE_MIROIR = (0.93, 0.945, 0.94)        # couleur de base de studio.mat_miroir
H_DEGRADE = 4.0       # hauteur (cm) a laquelle le drapeau atteint sa luminance haute


def drapeau_miroir(miroir, fond, couleurs=None):
    """Drapeau gradue pour le miroir (fond sombre) : grand panneau vertical pose
    devant la boite, invisible pour la camera, sans ombre ni eclairage diffus, lie
    au seul miroir. Le miroir y voit un degrade doux (de la valeur du sol en bas a
    un gris anthracite a peine plus clair en haut) au-dessus du reflet de
    l'interieur, au lieu d'un aplat noir ; aucune source n'y apparait. Le fond
    clair n'en a pas besoin (le miroir y renvoie le sol clair du studio)."""
    coul = DRAPEAU.get(fond) if couleurs is None else couleurs
    obj = bpy.data.objects.get('Ecrin.DrapeauMiroir')
    if obj is None:
        lx, lz = 44.0, 9.0
        me = bpy.data.meshes.new('Ecrin.DrapeauMiroir')
        me.from_pydata([(-lx / 2, 0, 0), (lx / 2, 0, 0), (lx / 2, 0, lz), (-lx / 2, 0, lz)], [],
                       [(0, 3, 2, 1)])                     # normale vers +Y : face au miroir
        me.update()
        obj = bpy.data.objects.new('Ecrin.DrapeauMiroir', me)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = (0.0, -8.0, -0.5)                    # pied sous le sol : pas de jour
        obj['hors_cadrage'] = True
        for attr in ('visible_camera', 'visible_diffuse', 'visible_shadow', 'visible_transmission',
                     'visible_volume_scatter'):
            setattr(obj, attr, False)
        obj.visible_glossy = True
        mat, a = studio._nouveau_materiau('Ecrin.DrapeauMiroir')
        tc = a.n('ShaderNodeTexCoord')
        sp = a.n('ShaderNodeSeparateXYZ', {0: tc.outputs['Object']})
        pied = a.n('ShaderNodeRGB')
        pied.name = 'Pied'
        sommet = a.n('ShaderNodeRGB')
        sommet.name = 'Sommet'
        # hauteur au-dessus du sol (objet pose a z = -0,5)
        t = a.n('ShaderNodeMapRange', {0: sp.outputs[2], 1: 0.5, 2: 0.5 + H_DEGRADE, 3: 0.0, 4: 1.0},
                interpolation_type='SMOOTHSTEP').outputs[0]
        # attenuation douce vers les extremites laterales
        cote = a.n('ShaderNodeMapRange', {0: a.m('ABSOLUTE', sp.outputs[0]), 1: 12.0, 2: 22.0,
                                          3: 1.0, 4: 0.0}, interpolation_type='SMOOTHSTEP').outputs[0]
        teinte = a.melange(a.m('MULTIPLY', t, cote), pied.outputs[0], sommet.outputs[0])
        em = a.n('ShaderNodeEmission', {'Color': teinte, 'Strength': 1.0})
        studio._sortie(a, em.outputs[0])
        me.materials.append(mat)
        col = bpy.data.collections.new('Ecrin.MiroirSeul')
        col.objects.link(miroir)
        col.collection_objects[0].light_linking.link_state = 'INCLUDE'
        obj.light_linking.receiver_collection = col
    nds = obj.active_material.node_tree.nodes
    if coul:
        for nom, c in zip(('Pied', 'Sommet'), coul):
            lin = studio._inverse_vue(studio._hex_rgb(c))
            nds[nom].outputs[0].default_value = tuple(v / r for v, r in zip(lin, REFLECTANCE_MIROIR)) + (1.0,)
    obj.hide_render = not coul
    return obj


# ---------------------------------------------------------------------------
# Prises de vue
# ---------------------------------------------------------------------------
VUES = {
    'ouvert': dict(vue='trois-quarts', azimut=-30.0, elevation=36.0, marge=1.28),
    'face': dict(vue='face', azimut=0.0, elevation=29.0, marge=1.30),
    # controle : point de vue approche de la photo de reference (telephone tout
    # pres, peu tourne) pour comparer les proportions ; jamais livre
    'controle-photo': dict(vue='trois-quarts', azimut=-17.0, elevation=38.0, focale=30, marge=1.30),
}


def main(argv):
    mode = argv[0] if argv else 'brouillon'
    vues = argv[1].split(',') if len(argv) > 1 else ['ouvert', 'face']
    fonds = argv[2].split(',') if len(argv) > 2 else ['sombre']
    nom = argv[3] if len(argv) > 3 else 'bijoux'
    essais = os.path.join(studio.DOSSIER_PNG, '_webp-essais')
    studio.reinitialiser()
    e = construire()
    proteger_miroir(e['miroir'])
    for v in vues:
        for f in fonds:
            drapeau_miroir(e['miroir'], f)
            # seuls les visuels livres (nom 'bijoux', vues ouvert/face) vont dans assets/rendus
            livre = nom == 'bijoux' and not v.startswith('controle')
            r = studio.rendre('%s-%s' % (nom, v), f, brouillon=(mode != 'final'),
                              dossier=None if livre else essais, **VUES[v])
            print('RESULTAT', r['png'], r['webp'], r['avertissements'],
                  {k: r['statistiques'].get(k) for k in ('ecart_bord_png', 'ecart_bord_webp')},
                  '%.0f s' % r['duree'])


if __name__ == '__main__':
    main(sys.argv[1:])
