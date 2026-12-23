import { NeutralToneMapping, Color, DirectionalLight, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Lumière douce de fin d'après-midi, ombre au sol : la même partout dans l'appli. */
export function studio(toile: HTMLCanvasElement, fond?: string) {
  const rendu = new WebGLRenderer({ canvas: toile, antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendu.toneMapping = NeutralToneMapping; rendu.toneMappingExposure = 1;
  rendu.shadowMap.enabled = true; rendu.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  if (fond) scene.background = new Color(fond);
  const eclairer = () => { const pm = new PMREMGenerator(rendu); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); };
  eclairer(); scene.environmentIntensity = .42;
  // Android reprend parfois la carte graphique, appli en arrière-plan : au retour, la lumière est à refaire.
  toile.addEventListener('webglcontextrestored', eclairer);
  scene.add(new HemisphereLight('#fff6ea', '#e0a78e', .75));
  const cle = new DirectionalLight('#fff0dc', 2.05);
  cle.position.set(1.4, 3, 2.4); cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); cle.shadow.radius = 6; cle.shadow.bias = -.0004; cle.shadow.normalBias = .012;
  Object.assign(cle.shadow.camera, { left: -1.6, right: 1.6, top: 1.9, bottom: -1, near: .5, far: 8 });
  const contre = new DirectionalLight('#cfe4ff', .9); contre.position.set(-2, 2, -2.4);
  scene.add(cle, contre);
  const sol = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ color: '#5b4a6b', opacity: .22 }));
  sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  const camera = new PerspectiveCamera(26, 1, .1, 30);
  return { rendu, scene, camera, cle, sol };
}
