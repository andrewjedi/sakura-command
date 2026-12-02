import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { VRMLoaderPlugin, VRMUtils, VRM } from '@pixiv/three-vrm';

const MODELS = [
  { file: 'AvatarSample_B.vrm', label: 'AvatarSample B (Twin-Tails)' },
  { file: 'Victoria_Rubin.vrm', label: 'Victoria Rubin (CC0)' },
  { file: 'Sendagaya_Shino.vrm', label: 'Sendagaya Shino (CC0)' },
  { file: 'Vita.vrm', label: 'Vita Cyber (CC0)' },
  { file: 'Darkness_Shibu.vrm', label: 'Darkness Shibu (CC0)' },
  { file: 'AliciaSolid.vrm', label: 'Alicia Solid (7.5MB)' },
];

const params = new URLSearchParams(window.location.search);
const shotFile = params.get('shot');
const shotAngle = parseFloat(params.get('angle') || '0.28');

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const controlsEl = document.getElementById('controls')!;
const hintEl = document.getElementById('hint')!;

if (shotFile) {
  controlsEl.classList.add('hidden');
  hintEl.classList.add('hidden');
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(28, window.innerWidth / window.innerHeight, 0.1, 50);
camera.position.set(0, 1.0, 3.6);

const orbit = new OrbitControls(camera, canvas);
orbit.target.set(0, 0.86, 0);
orbit.enableDamping = true;
orbit.update();

// Crisp studio 3-point anime lighting
const hemi = new THREE.HemisphereLight(0xf6f0ff, 0x3b324a, 1.15);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xfff7ee, 1.75);
keyLight.position.set(2.5, 4.2, 3.5);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xffa6d0, 0.9);
rimLight.position.set(-2.6, 2.5, -2.8);
scene.add(rimLight);

// Subtle studio turntable pedestal
const disc = new THREE.Mesh(
  new THREE.CylinderGeometry(0.68, 0.72, 0.04, 48),
  new THREE.MeshStandardMaterial({ color: 0x262038, roughness: 0.45, metalness: 0.3 })
);
disc.position.y = -0.02;
scene.add(disc);

const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.66, 0.7, 48),
  new THREE.MeshBasicMaterial({ color: 0xff82b2, side: THREE.DoubleSide })
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.004;
scene.add(ring);

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

let currentVrm: VRM | null = null;

function applyRelaxedPose(vrm: VRM) {
  const h = vrm.humanoid;
  if (!h) return;
  const setRot = (name: Parameters<typeof h.getNormalizedBoneNode>[0], x: number, y: number, z: number) => {
    const node = h.getNormalizedBoneNode(name);
    if (node) node.rotation.set(x, y, z);
  };
  // Relax arms naturally out of T-pose into a confident anime stance!
  setRot('leftUpperArm', 0.06, 0.05, 1.18);
  setRot('rightUpperArm', 0.06, -0.05, -1.18);
  setRot('leftLowerArm', 0.0, 0.12, 0.14);
  setRot('rightLowerArm', 0.0, -0.12, -0.14);
  setRot('hips', 0.0, 0.08, 0.02);
  setRot('spine', 0.0, -0.04, -0.02);
  setRot('head', -0.02, -0.06, 0.02);
  setRot('leftUpperLeg', -0.02, 0.06, -0.03);
  setRot('rightUpperLeg', 0.03, -0.06, 0.03);
}

async function loadModel(file: string) {
  if (currentVrm) {
    scene.remove(currentVrm.scene);
    VRMUtils.deepDispose(currentVrm.scene);
    currentVrm = null;
  }

  const gltf = await loader.loadAsync(`/vrm/${file}`);
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.rotateVRM0(vrm);
  applyRelaxedPose(vrm);
  // rotateVRM0 sets rotation.y = Math.PI for VRM0 so it faces +Z; add angle instead of overwriting!
  vrm.scene.rotation.y += shotFile ? shotAngle : 0.22;
  vrm.update(0.016);
  scene.add(vrm.scene);
  currentVrm = vrm;

  // Auto-frame full body from head to toe cleanly inside viewport!
  const box = new THREE.Box3().setFromObject(vrm.scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Align feet cleanly to pedestal y=0
  vrm.scene.position.y -= box.min.y;
  const h = Math.max(1.2, size.y);
  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const dist = (h * 0.57) / Math.tan(fovRad * 0.5);
  camera.position.set(0, h * 0.51, dist);
  orbit.target.set(0, h * 0.49, 0);
  orbit.update();

  // Settle spring bones for crisp hair/skirt drape
  for (let i = 0; i < 20; i++) vrm.update(0.016);
  renderer.render(scene, camera);
  (window as unknown as { __VRM_READY__?: boolean }).__VRM_READY__ = true;
}

if (!shotFile) {
  MODELS.forEach((m, idx) => {
    const btn = document.createElement('button');
    btn.className = 'model-btn' + (idx === 0 ? ' active' : '');
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      document.querySelectorAll('.model-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      loadModel(m.file);
    });
    controlsEl.appendChild(btn);
  });
}

loadModel(shotFile || MODELS[0].file);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, clock.getDelta());
  if (currentVrm) {
    currentVrm.update(dt);
  }
  orbit.update();
  renderer.render(scene, camera);
}
tick();
