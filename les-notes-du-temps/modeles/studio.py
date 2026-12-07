# -*- coding: utf-8 -*-
"""
studio.py : studio de prise de vue virtuel commun (Blender Cycles, module bpy 5.x)
==================================================================================

Packshot de studio haut de gamme, identique pour tous les produits du site : meme
plateau de lumieres, memes fonds, memes cadrages, meme gestion des couleurs.

LANCEMENT
    /tmp/claude-0/s/036622984608/scratchpad/rendu-venv/bin/python \
        /home/user/app/les-notes-du-temps/modeles/<script>.py
    (le message « CUEW initialization failed » est sans importance)

EXEMPLE COMPLET
    import sys
    sys.path.insert(0, '/home/user/app/les-notes-du-temps/modeles')
    import studio

    studio.reinitialiser()                        # TOUJOURS en premier
    erable = studio.mat_bois('erable', axe='X')
    corps = studio.boite_arrondie('Corps', 6, 6, 4, rayon=0.8, chanfrein=0.12, mat=erable)
    axe = studio.cylindre('Axe', 0.3, 2.0, axe='X', position=(0, -4.0, 0.3), mat=studio.mat_metal('nickel_poli'))
    produit = studio.regrouper([corps, axe], 'Produit')
    for fond in ('sombre', 'clair'):                       # brouillons d'abord...
        r = studio.rendre('essai', fond, vue='trois-quarts', brouillon=True)
        print(r['png'], r['avertissements'])
    # ... puis, brouillons valides, les finaux 1600 x 1200 (PNG + WebP)
    for vue in ('trois-quarts', 'heros'):
        for fond in ('sombre', 'clair'):
            studio.rendre('boite-erable-' + vue, fond, vue=vue)
    # -> assets/rendus/boite-erable-trois-quarts-sombre.webp, etc.

CONVENTIONS
    * 1 unite Blender = 1 cm. Produit pose sur le sol z = 0, centre sur l'origine,
      face avant vers -Y, largeur le long de X, hauteur le long de Z.
    * Les primitives ont leur origine AU CENTRE DE LEUR FACE INFERIEURE (base a
      z = 0 local), sauf : cylindres/tubes couches (axe 'X' ou 'Y') et spheres,
      centres sur leur origine (poser a z = rayon).
    * Couleurs : chaine '#rrggbb' (sRGB, relevee sur une photo) ou triplet de
      flottants LINEAIRES (r, v, b). Un pixel de photo n'est pas un albedo : une
      teinte relevee sur une photo bien exposee doit etre assombrie (x 0,8 env.).
    * Tout objet du decor porte obj['studio_decor'] = True ; tout le reste de la
      scene est « le produit » (cadrage, controles). Ne pas prefixer ses noms
      d'objets ou de materiaux par 'Studio.' (reserve au decor).

GESTION DES COULEURS (reinitialiser)
    Transformation 'Khronos PBR Neutral', look 'None', exposition 0. Choisie apres
    essais comparatifs sur le produit de demonstration : Standard sature et brule
    les clairs (dessus de l'erable a (255, 255, 214)), Filmic et AgX delavent les
    teintes (erable gris (232, 226, 213), velours rose (221, 92, 92) en clair) et
    demandent +0,6 a +1,7 IL ; Khronos PBR Neutral
    (concue pour le e-commerce) garde les couleurs de base fideles et adoucit
    seulement les hautes lumieres. Les fonds restent exacts quel que soit ce
    choix (la couleur du fond est inversee a travers la transformation).

AMBIANCES (parametre « fond » de rendre)
    'sombre' : fond anthracite, bord exact #121317, halo discret derriere le
               produit (centre ~ (37, 39, 43)), sol tres legerement brillant :
               reflet doux du produit.
    'clair'  : fond papier chaud, bord exact #f1eee8, ombre de contact courte
               et douce, reflet a peine perceptible. Lampes x 0,88 et « drapeau
               noir » (le sol clair renvoie moitie moins de lumiere sur le produit)
               pour garder le modele des volumes.
    Plateau de lumieres (tourne avec la camera : la cle est TOUJOURS en haut a
    gauche de l'image) : grande boite a lumiere cle haut gauche devant,
    debouchage large a droite, contre-jour large derriere (degrade vertical :
    reflets degrades sur les dessus brillants), deux bandes arriere (liseres
    sur les silhouettes, reflets verticaux dans les metaux), carte de face
    derriere l'appareil, carte de plafond (reflets seulement, n'eclaire pas les
    matieres mates). Les boites a lumiere ont des bords adoucis (reflets
    naturels). Le sol a son propre eclairage (soleils lies au sol seul), d'ou
    un fond parfaitement regulier.

SCENE
    reinitialiser(transformation=None, look=None)
        Scene vide, Cycles CPU, debruiteur OpenImageDenoise (passes albedo +
        normale, prefiltre precis), echantillonnage adaptatif, caustiques
        coupees, unite cm, gestion des couleurs ci-dessus. Les arguments ne
        servent qu'aux essais (ex. reinitialiser('AgX', 'AgX - Punchy')).

MATERIAUX (retournent un bpy.types.Material)
    mat_acrylique(nom='Acrylique', teinte=(0.985, 0.995, 1.0), rugosite=0.0, ior=1.49)
        PMMA transparent, teinte lineaire tres legerement froide. Aretes
        lumineuses par reflexion totale. Les rayons d'ombre le traversent (ombre
        legere, plus dense sur les aretes vues de biais) : ce qui est DANS une
        boite en acrylique est eclaire normalement. Toujours en volume ferme
        avec epaisseur (boite_creuse, boite_arrondie), jamais en surface simple.
    mat_metal(nom, couleur=None, rugosite=None, anisotropie=0, grain=None, axe='Z')
        nom = prereglage de METAUX (couleur = reflectance lineaire) :
          'nickel_poli'  (0.70, 0.66, 0.59) rugosite 0.10           chrome/nickel chaud
          'acier_poli'   (0.62, 0.63, 0.64) rugosite 0.16           cylindre, peigne poli
          'zinc_moule'   (0.50, 0.51, 0.52) rugosite 0.46, grain 0.5 platine de mouvement, gris satine
          'laiton_dore'  (1.00, 0.74, 0.30) rugosite 0.14           mouvement dore
          'laiton'       (0.89, 0.74, 0.40) rugosite 0.22           laiton naturel
          'acier_brosse' (0.60, 0.61, 0.62) rugosite 0.30, anisotropie 0.6
        couleur / rugosite / grain explicites remplacent ceux du prereglage ; un
        nom libre (ex. 'vis') exige couleur et rugosite. anisotropie 0..1 :
        reflets etires (stries de tournage autour de « axe » LOCAL : 'X' pour un
        cylindre couche le long de X). Piege : anisotropie=0 ne desactive pas
        celle d'un prereglage (passer 1e-6). Rugosite legerement modulee
        (pas de metal « parfait » synthetique).
    mat_plastique(couleur='#8c8c8c', rugosite=0.4, nom=None)
        Plastique opaque (ABS, POM...).
    mat_bois(essence='erable', axe='X', echelle=1.0, vernis=0.0, graine=0.0, couleurs=None, nom=None)
        Veinage procedural fin (cernes de largeur et d'intensite variables,
        fibres, ondulation lente du fil) en coordonnees LOCALES de l'objet.
          'erable'     clair '#dccbb0', fonce '#c8b391' : creme pale (cale sur la
                       photo de la petite boite en erable), fil tres discret.
          'bois_clair' clair '#d9bd94', fonce '#b8986c' : hetre / pin clair des
                       boites a manivelle, cernes plus marques, mouchetures.
        axe = direction du fil dans le repere local ('X', 'Y' ou 'Z') : les
        faces paralleles au fil montrent des lignes, les faces perpendiculaires
        le bois de bout (arcs). echelle > 1 : cernes plus larges. vernis 0..1 :
        couche brillante (laisser 0 pour un bois brut satine). graine : decale le
        motif (deux panneaux voisins differents). couleurs=('#clair', '#fonce')
        pour d'autres teintes. Le motif suit l'origine et l'echelle de l'objet :
        appliquer l'echelle (pas de obj.scale) pour garder un fil a la bonne taille.
    mat_velours(couleur='#720a0c', nom=None)
        Velours / floc : rouge profond par defaut (cale sur l'ecrin a bijoux :
        rendu ~ (95..130, 3..10, 3..10)), lustre rose pale sur les aretes.
    mat_miroir(nom='Miroir')
        Miroir argente (reflet net, tres legerement froid).

GEOMETRIE (retournent un bpy.types.Object deja lie a la scene, ombrage lisse
avec aretes vives au-dela de 40 deg et normales ponderees ; toutes acceptent
position=(x, y, z), rotation=(rx, ry, rz) en DEGRES, mat=materiau)
    boite_arrondie(nom, lx, ly, lz, rayon, chanfrein=0.05, segments=12, chanfrein_bas=None, seg_chanfrein=4)
        Prisme plein lx x ly x lz, coins arrondis en plan (rayon), aretes du
        haut et du bas adoucies (chanfrein = rayon du conge, en cm).
    boite_creuse(nom, lx, ly, lz, rayon, epaisseur_paroi, epaisseur_fond, chanfrein=0.05,
                 segments=12, rayon_int=None, conge_fond=None, seg_chanfrein=4)
        Meme enveloppe, evidee par le dessus : maillage ferme d'un seul tenant,
        sans booleen (ideal pour l'acrylique). rayon_int = rayon des coins de
        la cavite (defaut rayon - paroi). Couvercle : une seconde boite_creuse
        retournee, rotation=(180, 0, 0) et position z = hauteur totale (sa base
        devient son dessus).
    profil_arrondi(nom, lx, ly, rayon, profil, conges=None, segments=12, seg_conge=4,
                   boucher=(True, True), rayon_de=None)
        Outil general « rectangle arrondi de section variable » : profil =
        [(retrait, z), ...] du bas vers le haut (retrait = distance vers
        l'interieur depuis le contour lx x ly), conges = rayon d'arrondi de chaque
        point (0 = vif). Pour moulures, couvercles a feuillure, socles...
    plaque(nom, lx, ly, epaisseur, rayon=0.0, chanfrein=0.02, segments=8)
    pave(nom, lx, ly, lz, chanfrein=0.03)          toutes aretes adoucies
    cylindre(nom, rayon, hauteur, axe='Z', chanfrein=0.02, segments=48, centre=None)
        axe 'Z' : debout, base a z = 0 ; 'X' ou 'Y' : couche, centre sur son
        origine (le poser a z = rayon). centre force l'un ou l'autre.
    tube(nom, rayon_ext, rayon_int, hauteur, axe='Z', chanfrein=0.02, segments=48, centre=None)
    revolution(nom, profil, segments=48, axe='Z', conges=None, seg_conge=4, boucle=False, centre=False)
        Tour general : profil = [(r, z), ...] ; r = 0 aux extremites ferme en
        pointe, sinon bouchon plat ; boucle=True : profil ferme (anneau, gorge).
    sphere(nom, rayon, segments=32)
    maillage(nom, sommets, faces, lisse=False)     maillage libre (normales recalculees)
    booleen(obj, outil, operation='DIFFERENCE', garder_outil=False)
        Booleen EXACT applique (creuser, percer : 'DIFFERENCE' ; 'UNION' ;
        'INTERSECT') ; l'outil est supprime. A faire AVANT biseau().
    biseau(obj, largeur=0.03, segments=3, angle=30)   adoucit les aretes vives (modificateur)
    lisser(obj, angle=40, ponderer=True)               ombrage lisse + aretes vives
    appliquer(obj, mat)        materiau unique (objet ou liste d'objets)
    placer(obj, position=None, rotation=None)
    regrouper(objets, nom, position=(0, 0, 0))   Empty parent (transformations conservees)
    tourner(racine, angle_degres, centre=None)
        Plateau tournant : pivote le produit autour de l'axe vertical passant par
        l'origine de « racine » (ou « centre »). Angle positif = sens
        trigonometrique vu de dessus (+90 : la face -Y passe vers +X). Lampes et
        camera ne bougent pas : c'est LA facon de montrer un autre cote du
        produit en gardant l'eclairage commun.
    poser_au_sol(racine=None, centrer=False)   point le plus bas a z = 0 (et centre en X, Y)
    boite_englobante(objets=None) -> (mini, maxi)    en cm, geometrie evaluee
    objets_produit(geometrie_seule=False)           objets hors decor
    obj['hors_cadrage'] = True : objet rendu mais ignore par le cadrage et par
        les controles de bord.

PRISE DE VUE
    rendre(nom, fond, vue='trois-quarts', taille=(1600, 1200), echantillons=220,
           brouillon=False, dossier=None, cible=None, azimut=None, elevation=None,
           focale=85, marge=1.25, ouverture=None, mise_au_point=None, distance=None,
           decalage=(0, 0), cadrer_sur=None, webp_sans_perte=False)
      Installe le decor de l'ambiance (supprime le precedent, ne touche pas au
      produit), cadre, rend, post-traite, ecrit, controle. Retourne un dict :
        'png'   /tmp/claude-0/s/036622984608/scratchpad/rendus-png/<nom>-<fond>.png
        'webp'  <dossier ou assets/rendus>/<nom>-<fond>.webp (None en brouillon)
        'avertissements' liste de textes (vide = tout va bien), 'duree' (s),
        'camera', 'distance' (cm), 'statistiques' : ecart_fond_bande (moyenne en
        niveaux 0..255 du fond rendu vs couleur de bord, ~0,2-0,4),
        produit_dans_fondu / ombre_dans_fondu / reflet_dans_fondu (pixels),
        ecart_bord_png (0), ecart_bord_webp (<= 1), fond_centre.
      vue (azimut, elevation en degres) :
        'trois-quarts' (-35, 28)  vue catalogue par defaut
        'face'         (0, 12)
        'dessus'       (-20, 62)
        'heros'        (-40, 16)  plus basse, plus dramatique
        'profil'       (-80, 15)
        azimut 0 = appareil devant (-Y) ; azimut NEGATIF = appareil vers -X (on
        voit la face avant et le flanc -X). azimut / elevation remplacent ceux
        de la vue ; cible=(x, y, z) fixe le point vise (sinon centre de la
        boite englobante) ; distance (cm) force le recul (sinon calcule).
      Cadrage automatique : la boite englobante projetee du produit occupe
        1/marge de l'image dans sa dimension limitante (1,25 -> 80 %, soit
        jusqu'au bord interieur de la bande de fondu). decalage=(dx, dy) en
        fraction d'image (+dx : produit vers la droite). cadrer_sur=[objets] :
        cadre sur une partie seulement. focale en mm (capteur 36 mm).
      ouverture = nombre f (ex. 4) : profondeur de champ, mise au point a 40 %
        de la profondeur du produit, ou sur le point mise_au_point=(x, y, z).
      brouillon=True : moitie de la taille, 48 echantillons max, PNG seul,
        suffixe -brouillon (ex. 800 x 600 en 25-35 s).
      Final : seuil adaptatif SEUIL_ADAPTATIF = 0,04 (indiscernable de 0,012
        apres debruitage, deux fois plus rapide). Mesure sur 4 coeurs, scene de
        demonstration 1600 x 1200 : sombre ~140 s machine libre, 150-200 s
        machine partagee avec un autre rendu ; clair 80-110 s. Une scene plus
        lourde (mouvement complet dans l'acrylique) peut prendre davantage :
        lancer au plus deux rendus finaux par commande (limite de 10 min).
      Post-traitement : (1) une « plaque » du studio vide (petite, 24 ech.)
        sert a ramener le fond exactement a la couleur de bord dans les 30 %
        exterieurs ; (2) FONDU DE BORD sur les 10 % exterieurs de chaque cote
        (courbe douce, derivees nulles) : les pixels du pourtour valent
        EXACTEMENT #121317 ou #f1eee8 dans le PNG ; (3) tramage invisible
        contre les bandes dans le fond sombre (nul sur le bord).
      WebP (qualite 86, method 6) : un WebP avec perte (YUV 4:2:0) ne peut pas
        restituer exactement ces deux couleurs (aucun triplet YUV ne s'y decode
        avec libwebp) ; la bordure est precompensee pour que le bord DECODE soit
        a 1 niveau au plus (ex. (18, 20, 22) pour #121317 ; (241, 237, 233) pour
        #f1eee8) : invisible sur une section de page de la couleur exacte.
        webp_sans_perte=True : bord exact au bit pres, fichier ~400-700 Ko au
        lieu de 30-45 Ko.
      Avertissements : « le produit entre dans la zone de fondu » (silhouette
        projetee du produit reellement estompee), « l'ombre dense du produit
        entre dans la zone de fondu » (sol assombri de plus de 10 % dans la
        bande, hors silhouette) -> augmenter marge (1,35 a 1,45) ou recentrer
        avec cible/decalage. Un reflet au sol coupe par le fondu n'est qu'une
        information (affichee, pas un avertissement).
    verifier_bords(chemin, fond, tolerance=0, profondeur=1) -> (ok, ecart_max)
        Controle Pillow des pixels du pourtour d'un PNG ou d'un WebP.
    ecrire_webp(image, fond, chemin, sans_perte=False, qualite=86) -> ecart
        (Re)encode un PNG fini (chemin ou tableau uint8) avec la precompensation.
    etalonner()
        Remesure K_SOLEIL / K_DOME (eclairage du sol) : seulement si l'on modifie
        DIRECTION_SOLEIL, ANGLE_SOLEIL ou ANGLE_DOME. Detruit la scene.
    demo()   produit de demonstration (erable, nickel, acrylique, laiton, velours)
        python studio.py [vues] [fonds] [--final]   ex. : studio.py heros clair
        (les WebP de demonstration vont dans rendus-png/_webp-demo, jamais
        dans assets/rendus).

PIEGES
    * reinitialiser() AVANT de creer materiaux et objets (il vide tout).
    * rendre() remplace le decor a chaque appel ; on peut enchainer les ambiances
      et les vues sur la meme scene. Fichiers intermediaires : rendus-png/_brut/.
    * Les lampes tournent avec la camera : changer azimut ne change pas le cote
      eclaire de l'image. Pour montrer un autre cote : tourner(racine, angle).
    * Acrylique : volume ferme avec epaisseur ; pieces internes a 0,02 cm au
      moins des parois (pas de faces confondues). Ne pas poser deux surfaces
      exactement coplanaires (lame d'air de 0,005 a 0,02 cm), ni sur le sol
      exactement (le sol est a z = -0,003 : z = 0 est correct).
    * Caustiques coupees : pas de lumiere concentree par l'acrylique au sol.
    * Rugosite < 0,05 sur un petit objet : reflets d'une seule lampe, peu
      lisibles ; preferer 0,08 a 0,2 pour des metaux « polis » lisibles.
    * Un grand produit (rayon englobant > 11 cm) agrandit tout le plateau en
      proportion : l'eclairage reste identique d'un produit a l'autre.
    * Produit large dans l'ambiance clair : l'ombre de contact part vers la
      droite et l'arriere ; si l'avertissement d'ombre apparait, marge=1.35.
    * Le brouillon sert a juger cadrage, matieres et lumiere ; ne livrer que des
      rendus finaux (brouillon=False), et ne pas ecrire de WebP de test dans
      assets/rendus (utiliser dossier=...).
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

#: Seuil de bruit de l'echantillonnage adaptatif des rendus finaux : 0,04 est
#: indiscernable de 0,012 apres debruitage OIDN (ecart moyen 0,6 niveau sur 255)
#: et deux fois plus rapide (~2 min 20 au lieu de 4 min 30 en 1600 x 1200).
SEUIL_ADAPTATIF = 0.04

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
        'rebond_sol': 1.0,                   # part de lumiere renvoyee par le sol sur le produit
        'soleil': 2.0, 'dome': 1.2,          # eclairage propre au sol
        'gain_lampes': 1.0,
    },
    'clair': {
        'bord': '#f1eee8',
        'ambiance': (0.25, 0.25, 0.25),
        'reflet_sol': 0.035,
        'rugosite_sol': 0.30,
        'halo': 0.0,
        'rebond_sol': 0.5,                 # drapeau noir : garde le modele des volumes
        'soleil': 3.4, 'dome': 1.4,
        'gain_lampes': 0.88,               # le fond clair debouche deja beaucoup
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
    'erable':     dict(clair='#dccbb0', fonce='#c8b391', pas=0.21, contraste=0.50,
                       fibres=0.36, mouchetures=0.0, rugosite=0.50, onde=0.55),
    'bois_clair': dict(clair='#d9bd94', fonce='#b8986c', pas=0.28, contraste=0.80,
                       fibres=0.50, mouchetures=0.45, rugosite=0.55, onde=0.85),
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

    def bruit_1d(w, detail=1.0):
        nd = a.n('ShaderNodeTexNoise', {'W': w, 'Scale': 1.0, 'Detail': detail, 'Roughness': 0.5},
                 noise_dimensions='1D')
        return nd.outputs[0]

    # ondulation lente du fil (sans detail fin : pas de vaguelettes en bois de bout)
    onde = bruit(carte(0.10, 0.10, 0.028), 0.0)
    so = a.n('ShaderNodeSeparateXYZ', {0: onde.outputs[1]})
    sp = a.n('ShaderNodeSeparateXYZ', {0: base})
    amp = p.get('onde', 1.0)
    x2 = a.m('ADD', a.m('ADD', sp.outputs[0], 41.0), a.m('MULTIPLY', a.m('SUBTRACT', so.outputs[0], 0.5), amp))
    y2 = a.m('ADD', a.m('ADD', sp.outputs[1], 23.0), a.m('MULTIPLY', a.m('SUBTRACT', so.outputs[1], 0.5), amp))
    r = a.m('SQRT', a.m('ADD', a.m('MULTIPLY', x2, x2), a.m('MULTIPLY', y2, y2)))
    # cernes de largeur irreguliere : variation spatiale lente + variation d'un
    # cerne a l'autre (bruit 1D sur le rayon, monotone : pas de repli)
    irr = bruit(carte(0.45, 0.45, 0.04), 1.0)
    r2 = a.m('ADD', r, a.m('MULTIPLY', a.m('SUBTRACT', irr.outputs[0], 0.5), 1.4 * p['pas']))
    largeur = bruit_1d(a.m('ADD', a.m('DIVIDE', r2, 4.0 * p['pas']), 7.3 * graine + 0.5))
    r2 = a.m('ADD', r2, a.m('MULTIPLY', a.m('SUBTRACT', largeur, 0.5), 1.2 * p['pas']))
    anneau = a.m('DIVIDE', r2, p['pas'])
    t = a.m('FRACT', anneau)
    cernes = a.rampe(t, [(0.0, 0.10), (0.45, 0.0), (0.80, 0.55), (0.94, 1.0), (1.0, 0.10)])
    # intensite propre a chaque cerne (certains bien marques, d'autres presque absents)
    force = bruit_1d(a.m('ADD', a.m('MULTIPLY', a.m('FLOOR', anneau), 0.61), 3.1 * graine + 11.0), 0.0)
    force = a.n('ShaderNodeMapRange', {0: force, 1: 0.28, 2: 0.72, 3: 0.25, 4: 1.35}).outputs[0]
    cernes = a.m('MULTIPLY', cernes, force)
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


def mat_velours(couleur='#720a0c', nom=None):
    """Velours (floc) : fond mat sombre + reflet de fibres (sheen) en incidence rasante."""
    c = rvb(couleur)
    fond = tuple(v * 0.75 for v in c[:3]) + (1.0,)
    clair = tuple(min(1.0, v * 2.0 + 0.13) for v in c[:3]) + (1.0,)   # lustre rose pale (photo)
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
        'Specular IOR Level': 0.08, 'Sheen Weight': 1.0, 'Sheen Roughness': 0.40,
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
    sortie = mix.outputs[0]
    k = p.get('rebond_sol', 1.0)
    if k < 1.0:
        # « drapeau noir » : le sol renvoie moins de lumiere diffuse sur le produit
        # (camera, reflets et refractions le voient tel quel)
        noir = a.n('ShaderNodeBsdfDiffuse', {'Color': (0.0, 0.0, 0.0, 1.0)})
        chemin = a.n('ShaderNodeLightPath')
        fac = a.m('MULTIPLY', chemin.outputs['Is Diffuse Ray'], 1.0 - k)
        sortie = a.n('ShaderNodeMixShader', {0: fac, 1: sortie, 2: noir.outputs[0]}).outputs[0]
    _sortie(a, sortie)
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
    # fond exact pour la camera, directement ou a travers l'acrylique (trajet fait
    # uniquement de transmissions) ; ambiance du studio pour tout autre rayon, y
    # compris ceux des pieces enfermees dans une boite transparente
    vu = a.n('ShaderNodeMath', {0: chemin.outputs['Ray Depth'], 1: chemin.outputs['Transmission Depth'],
                                2: 0.5}, operation='COMPARE').outputs[0]
    mix = a.n('ShaderNodeMixShader', {0: vu, 1: amb.outputs[0], 2: fond_cam.outputs[0]})
    out = a.n('ShaderNodeOutputWorld')
    a.lier(mix.outputs[0], out.inputs['Surface'])
    _scene().world = w
    return w


def _viser(obj, position, cible):
    obj.location = Vector(position)
    d = Vector(cible) - Vector(position)
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def _boite_a_lumiere(nom, position, cible, taille, puissance, parent, degrade=0.35, plancher=0.18,
                     diffus=True, gradient=0.0):
    """Boite a lumiere (lampe surfacique) dont la face est plus douce sur les bords,
    pour des reflets au degrade naturel dans les metaux et l'acrylique.
    diffus=False : carte de reflet pure (vue dans les surfaces brillantes, n'eclaire
    pas les surfaces mates). gradient : 0..1, face plus lumineuse en haut qu'en bas
    (moyenne conservee) : reflets degrades sur les dessus brillants."""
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
    if gradient:
        rampe = a.m('ADD', 1.0 - gradient, a.m('MULTIPLY', sp.outputs[1], 2.0 * gradient))
        force = a.m('MULTIPLY', force, rampe)
    em = a.n('ShaderNodeEmission', {'Color': (1.0, 1.0, 1.0, 1.0), 'Strength': force})
    out = a.n('ShaderNodeOutputLight')
    a.lier(em.outputs[0], out.inputs['Surface'])
    obj = bpy.data.objects.new('Studio.' + nom, lum)
    _marquer(obj)
    _scene().collection.objects.link(obj)
    _viser(obj, position, cible)
    obj.visible_camera = False
    obj.visible_diffuse = bool(diffus)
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
#: de l'image) : (nom, position, taille, puissance en W pour l'echelle 1, options).
#: options : {'diffus': False} = carte de reflet pure (n'eclaire pas le mat).
LAMPES = [
    ('Cle',         (-74.0, -62.0, 70.0), (120.0, 120.0), 1.63e5, {}),   # haut gauche devant
    ('Debouchage',  (88.0, -48.0, 32.0),  (100.0, 100.0), 0.50e5, {}),   # droite, large et faible
    ('ContreJour',  (10.0, 100.0, 70.0),  (200.0, 150.0), 0.90e5, {'gradient': 0.7}),  # derriere, degrade
    ('Plafond',     (0.0, 8.0, 118.0),    (120.0, 120.0), 0.30e5, {'diffus': False}),  # reflets du dessus
    ('LisereG',     (-86.0, 52.0, 40.0),  (26.0, 100.0),  0.55e5, {}),   # bande arriere gauche
    ('LisereD',     (82.0, 62.0, 44.0),   (26.0, 100.0),  0.70e5, {}),   # bande arriere droite
    ('CarteFace',   (0.0, -165.0, 50.0),  (230.0, 150.0), 0.35e5, {}),   # derriere la camera
]
#: Soleil du sol : meme azimut que la cle, mais haut (55 deg) : ombre de contact
#: courte et douce, qui reste hors de la bande de fondu.
DIRECTION_SOLEIL = (-74.0, -62.0, 138.0)


#: Luminance du sol par unite d'albedo et par unite de force (mesurees par
#: etalonner(), vue Standard) : soleil incline, soleil « dome ».
K_SOLEIL = 0.2608
K_DOME = 0.3182
ANGLE_SOLEIL = 30.0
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
    for nom, pos, taille, puissance, options in (LAMPES if lampes else []):
        o = _boite_a_lumiere(nom, (pos[0] * e, pos[1] * e, pos[2] * e + hauteur_visee),
                             cible, (taille[0] * e, taille[1] * e),
                             puissance * e * e * p['gain_lampes'], racine, **options)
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


def etalonner():
    """Mesure K_SOLEIL et K_DOME (luminance lineaire du sol par unite d'albedo et de
    force) pour la geometrie actuelle des soleils du sol. A relancer seulement si
    DIRECTION_SOLEIL, ANGLE_SOLEIL ou ANGLE_DOME changent ; reporter les valeurs
    dans les constantes. Detruit la scene courante."""
    res = {}
    for nom, so, do in (('K_SOLEIL', 1.0, 0.0), ('K_DOME', 0.0, 1.0)):
        reinitialiser('Standard', 'None')
        amb = AMBIANCES['clair']['ambiance']
        AMBIANCES['clair']['ambiance'] = (0.0, 0.0, 0.0)
        try:
            _installer_decor('clair', (0.0, 0.0), 2.0, 0.0, 1.0, albedo_force=(0.5, 0.5, 0.5),
                             reflet=0.0, soleil=so, dome=do, lampes=False)
        finally:
            AMBIANCES['clair']['ambiance'] = amb
        pts = np.array([[-5.0, -5.0, 0.0], [5.0, 5.0, 4.0]])
        _camera(_cadrer(pts, -35.0, 28.0, 85.0, (160, 120), 1.25, None, None, (0.0, 0.0)), 85.0, None, None)
        sc = _scene()
        sc.render.resolution_x, sc.render.resolution_y = 160, 120
        chemin = os.path.join(DOSSIER_PNG, '_brut', '_etalon.png')
        os.makedirs(os.path.dirname(chemin), exist_ok=True)
        _lancer_rendu(chemin, 100, 64, 0.005, 64)
        res[nom] = float(_srgb_vers_lin(_lire(chemin).astype(np.float64)).mean() / 0.5)
        os.remove(chemin)
    print('[studio] etalonnage :', res)
    return res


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


def _poids_fondu(larg, haut):
    """Poids du fondu de bord (H, L) : 0 sur le pourtour, 1 au-dela de FRACTION_FONDU."""
    return np.outer(_doux(_poids_bord(haut, FRACTION_FONDU)), _doux(_poids_bord(larg, FRACTION_FONDU)))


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


def _enveloppe(pts):
    """Enveloppe convexe 2D (chaine monotone) d'un tableau (N, 2) -> liste de points."""
    pts = np.unique(np.round(pts, 1), axis=0)
    if len(pts) < 3:
        return [tuple(p) for p in pts]
    pts = pts[np.lexsort((pts[:, 1], pts[:, 0]))]

    def demi(seq):
        h = []
        for p in seq:
            while len(h) >= 2 and ((h[-1][0] - h[-2][0]) * (p[1] - h[-2][1])
                                   - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0])) <= 0:
                h.pop()
            h.append(tuple(p))
        return h

    bas, haut = demi(pts), demi(pts[::-1])
    return bas[:-1] + haut[:-1]


def _silhouette(camera, larg, haut, objets=None):
    """Masque (H, L) booleen des pixels couverts par le produit (union des enveloppes
    convexes projetees de chaque objet) et coordonnees pixel de tous les sommets."""
    from PIL import Image, ImageDraw
    bpy.context.view_layer.update()
    vue = np.array(camera.matrix_world.inverted())
    t = camera.data.sensor_width / 2.0 / camera.data.lens
    tx, ty = (t, t * haut / larg) if larg >= haut else (t * larg / haut, t)
    masque = Image.new('L', (larg, haut), 0)
    dessin = ImageDraw.Draw(masque)
    tous = []
    objets = objets if objets is not None else [o for o in objets_produit(True) if not o.hide_render
                                                and not o.get('hors_cadrage', False)]
    for o in objets:
        try:
            p = _points_produit([o])
        except RuntimeError:
            continue
        c = p @ vue[:3, :3].T + vue[:3, 3]
        prof = np.maximum(-c[:, 2], 1e-4)
        px = (0.5 + c[:, 0] / prof / (2.0 * tx)) * larg
        py = (0.5 - c[:, 1] / prof / (2.0 * ty)) * haut
        q = np.stack([px, py], axis=1)
        tous.append(q)
        if len(q) > 40000:
            q = q[np.random.default_rng(0).choice(len(q), 40000, replace=False)]
        env = _enveloppe(q)
        if len(env) >= 3:
            dessin.polygon(env, fill=255)
    return np.asarray(masque) > 0, (np.vstack(tous) if tous else np.zeros((0, 2)))


def _post_traiter(brut, plaque, fond, avertir, silhouette=None):
    """Corrige le fond vers la couleur de bord exacte puis applique le fondu.

    Retourne (image uint8, statistiques).
    """
    bord = np.array(_hex_rgb(AMBIANCES[fond]['bord']), dtype=np.float64) / 255.0
    img = _lire(brut).astype(np.float64)
    haut, larg = img.shape[:2]
    pl = _agrandir(_lire(plaque), larg, haut).astype(np.float64)

    fx, fy = _poids_bord(larg, FRACTION_FONDU), _poids_bord(haut, FRACTION_FONDU)
    poids = _poids_fondu(larg, haut)                             # 0 au bord, 1 a l'interieur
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

    # produit, ombre dense ou reflet dans la bande de fondu ?
    def cotes(zone):
        ys, xs = np.nonzero(zone)
        c = []
        if (xs < FRACTION_FONDU * larg).any():
            c.append('gauche')
        if (xs >= larg - FRACTION_FONDU * larg).any():
            c.append('droite')
        if (ys < FRACTION_FONDU * haut).any():
            c.append('haut')
        if (ys >= haut - FRACTION_FONDU * haut).any():
            c.append('bas')
        return ', '.join(c)

    lum = np.array([0.2126, 0.7152, 0.0722])
    ecart = (img - pl) @ lum                       # > 0 : plus clair que le fond vide
    if silhouette is not None:
        masque_p, sommets = silhouette
        dans = ((sommets[:, 0] < FRACTION_FONDU * larg) | (sommets[:, 0] > larg * (1 - FRACTION_FONDU))
                | (sommets[:, 1] < FRACTION_FONDU * haut) | (sommets[:, 1] > haut * (1 - FRACTION_FONDU)))
        produit_bande = masque_p & bande
        attenue = masque_p & (poids < 0.97)          # produit reellement estompe par le fondu
        stats['produit_dans_fondu'] = int(produit_bande.sum())
        if dans.any() and attenue.sum() > 0:
            avertir('le produit entre dans la zone de fondu (%s, %d px) : augmenter « marge » '
                    'ou recentrer avec « cible »/« decalage »' % (cotes(attenue), attenue.sum()))
        hors = bande & ~masque_p
    else:
        hors = bande
    ombre = (ecart < -0.10) & hors
    reflet = (ecart > 0.10) & hors
    stats['ombre_dans_fondu'] = int(ombre.sum())
    stats['reflet_dans_fondu'] = int(reflet.sum())
    stats['pixels_dans_fondu'] = int(ombre.sum() + reflet.sum() + stats.get('produit_dans_fondu', 0))
    if ombre.sum() > 0.0004 * larg * haut:
        avertir("l'ombre dense du produit entre dans la zone de fondu (%s, %d px) : augmenter "
                "« marge » ou recentrer" % (cotes(ombre), ombre.sum()))
    if reflet.sum() > 0.0004 * larg * haut:
        print('[studio] info : reflet au sol adouci par le fondu (%s, %d px), sans gravite'
              % (cotes(reflet), reflet.sum()))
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


def verifier_bords(chemin, fond, tolerance=0, profondeur=1):
    """Verifie que les pixels du pourtour (sur « profondeur » pixels) valent la couleur
    de bord de l'ambiance. Retourne (ok, ecart_max) ; ecart_max en niveaux 0..255."""
    from PIL import Image
    t = np.asarray(Image.open(chemin).convert('RGB')).astype(np.int32)
    bord = np.array(_hex_rgb(AMBIANCES[fond]['bord']), dtype=np.int32)
    ecart = int(np.abs(_pourtour(t, profondeur) - bord).max())
    return ecart <= tolerance, ecart


def _pourtour(t, m=1):
    return np.concatenate([t[:m].reshape(-1, 3), t[-m:].reshape(-1, 3),
                           t[:, :m].reshape(-1, 3), t[:, -m:].reshape(-1, 3)])


#: Decalages (r, v, b) de la bordure envoyee a l'encodeur WebP qui donnent, apres
#: decodage, un bord a 1 niveau au plus de la couleur exacte (qualite 86, method 6).
DECALAGES_WEBP = {
    'sombre': [(-1, 1, -2), (-1, 1, -1), (0, -1, -1), (0, 0, 0)],
    'clair': [(-1, -2, 1), (-1, -1, 1), (-1, -1, 2), (0, 0, 0)],
}


def ecrire_webp(image, fond, chemin, sans_perte=False, qualite=86):
    """Ecrit l'image finale (tableau uint8 (H, L, 3) ou chemin d'un PNG fini) en WebP.

    Un WebP avec perte (YUV 4:2:0) NE PEUT PAS restituer exactement #121317 ni
    #f1eee8 (aucun triplet YUV ne s'y decode avec libwebp). La bordure envoyee a
    l'encodeur est donc precompensee (decalage fondu vers l'interieur) pour que le
    bord DECODE soit a 1 niveau au plus de la couleur exacte (ecart invisible).
    sans_perte=True : WebP sans perte, bord exact au bit pres (15 a 20 fois plus lourd).
    Retourne l'ecart maximal (niveaux 0..255) du pourtour decode.
    """
    import io
    from PIL import Image
    if isinstance(image, str):
        image = np.asarray(Image.open(image).convert('RGB'))
    image = np.asarray(image, dtype=np.uint8)
    bord = np.array(_hex_rgb(AMBIANCES[fond]['bord']), dtype=np.float64)
    if sans_perte:
        Image.fromarray(image, mode='RGB').save(chemin, 'WEBP', lossless=True, quality=100, method=6)
        return verifier_bords(chemin, fond, profondeur=2)[1]
    haut, larg = image.shape[:2]
    zone = (1.0 - _poids_fondu(larg, haut))[:, :, None]
    base = image.astype(np.float64)

    def essai(d):
        entree = np.clip(np.floor(base + np.array(d, dtype=np.float64) * zone + 0.5), 0, 255).astype(np.uint8)
        tampon = io.BytesIO()
        Image.fromarray(entree, mode='RGB').save(tampon, 'WEBP', quality=qualite, method=6)
        donnees = tampon.getvalue()
        dec = np.asarray(Image.open(io.BytesIO(donnees)).convert('RGB')).astype(np.float64)
        e = np.abs(_pourtour(dec, 2) - bord)
        return (float(e.max()), float(e.mean())), donnees

    meilleur = None
    for d in DECALAGES_WEBP.get(fond, [(0, 0, 0)]):
        score, donnees = essai(d)
        if meilleur is None or score < meilleur[0]:
            meilleur = (score, donnees, d)
        if score[0] <= 1.0:
            break
    if meilleur[0][0] > 1.0:            # cas imprevu : recherche elargie (~30 s)
        import itertools
        for d in itertools.product(range(-2, 3), repeat=3):
            score, donnees = essai(d)
            if score < meilleur[0]:
                meilleur = (score, donnees, d)
    with open(chemin, 'wb') as f:
        f.write(meilleur[1])
    return int(round(meilleur[0][0]))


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
           ouverture=None, mise_au_point=None, distance=None, decalage=(0.0, 0.0), cadrer_sur=None,
           webp_sans_perte=False):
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
        _lancer_rendu(chemin_brut, 100, echantillons, SEUIL_ADAPTATIF, 24)

    # 3. fond exact, fondu de bord, ecriture
    silhouette = _silhouette(cam, larg, haut)
    image, stats = _post_traiter(chemin_brut, chemin_plaque, fond, avertir, silhouette)
    from PIL import Image
    chemin_png = os.path.join(DOSSIER_PNG, base + '.png')
    im = Image.fromarray(image, mode='RGB')
    im.save(chemin_png, optimize=True)
    chemin_webp = None
    if not brouillon:
        dossier_webp = dossier or DOSSIER_WEBP
        os.makedirs(dossier_webp, exist_ok=True)
        chemin_webp = os.path.join(dossier_webp, base + '.webp')
        stats['ecart_bord_webp'] = ecrire_webp(image, fond, chemin_webp, sans_perte=webp_sans_perte)
        if stats['ecart_bord_webp'] > (0 if webp_sans_perte else 1):
            avertir('bord du WebP decode a %d niveaux de la couleur demandee' % stats['ecart_bord_webp'])
    ok, ecart = verifier_bords(chemin_png, fond)
    stats['ecart_bord_png'] = ecart
    if not ok:
        avertir('pixels de bord du PNG a %d niveaux de la couleur demandee' % ecart)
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
