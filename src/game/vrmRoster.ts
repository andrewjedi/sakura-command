import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { VRMLoaderPlugin, VRMUtils, VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { MaterialBank } from './textures';

export type VrmHeroineKey =
  | 'Vita'
  | 'AvatarSample_B'
  | 'Victoria_Rubin'
  | 'AliciaSolid'
  | 'Sendagaya_Shino'
  | 'Darkness_Shibu';

export const ALL_VRM_KEYS: VrmHeroineKey[] = [
  'Vita',
  'AvatarSample_B',
  'Victoria_Rubin',
  'AliciaSolid',
  'Sendagaya_Shino',
  'Darkness_Shibu',
];

export const PLAYER_RIFLE_CYCLE: VrmHeroineKey[] = [
  'AvatarSample_B',
  'Victoria_Rubin',
  'AliciaSolid',
  'Sendagaya_Shino',
];

export interface VrmBoneRig {
  wrapper: THREE.Group;
  hips?: THREE.Object3D;
  spine?: THREE.Object3D;
  head?: THREE.Object3D;
  leftUpperArm?: THREE.Object3D;
  rightUpperArm?: THREE.Object3D;
  leftLowerArm?: THREE.Object3D;
  rightLowerArm?: THREE.Object3D;
  leftUpperLeg?: THREE.Object3D;
  rightUpperLeg?: THREE.Object3D;
  leftLowerLeg?: THREE.Object3D;
  rightLowerLeg?: THREE.Object3D;
  rightHand?: THREE.Object3D;
  hipsRestY: number;
}

interface VrmTemplate {
  scene: THREE.Group;
  boneNames: Partial<Record<VRMHumanBoneName, string>>;
  scaleFactor: number;
  footOffsetY: number;
}

const TARGET_BONES: VRMHumanBoneName[] = [
  'hips',
  'spine',
  'head',
  'leftUpperArm',
  'rightUpperArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftUpperLeg',
  'rightUpperLeg',
  'leftLowerLeg',
  'rightLowerLeg',
  'rightHand',
];

export class VrmRosterManager {
  private loader: GLTFLoader;
  private templates = new Map<VrmHeroineKey, VrmTemplate>();
  private loadingStarted = false;
  private onModelReady?: (key: VrmHeroineKey, loadedCount: number, total: number) => void;

  constructor(onModelReady?: (key: VrmHeroineKey, loadedCount: number, total: number) => void) {
    this.onModelReady = onModelReady;
    this.loader = new GLTFLoader();
    this.loader.register((parser) => new VRMLoaderPlugin(parser));
  }

  public preloadAll() {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    // Load sequentially/in small batches of 2 so main thread stays responsive at 60fps while streaming
    const queue = [...ALL_VRM_KEYS];
    const worker = async () => {
      while (queue.length > 0) {
        const key = queue.shift()!;
        try {
          await this.loadTemplate(key);
          this.onModelReady?.(key, this.templates.size, ALL_VRM_KEYS.length);
        } catch (err) {
          console.warn(`[VRM] Failed to load ${key}:`, err);
        }
      }
    };
    worker();
    worker();
  }

  private async loadTemplate(key: VrmHeroineKey) {
    const gltf = await this.loader.loadAsync(`/vrm/${key}.vrm`);
    const vrm = gltf.userData.vrm as VRM;

    // Rotate VRM 0.x models cleanly to face +Z and run one vrm.update(0) so MToonMaterial
    // uploads alphaTest & UV uniforms (prevents alpha-masked skirts/cutouts from rendering black!)
    VRMUtils.rotateVRM0(vrm);
    vrm.update(0);

    const boneNames: Partial<Record<VRMHumanBoneName, string>> = {};
    if (vrm.humanoid) {
      for (const b of TARGET_BONES) {
        const raw = vrm.humanoid.getRawBoneNode(b);
        if (raw && raw.name) {
          boneNames[b] = raw.name;
        }
      }
    }

    // Performance pass:
    // 1. Strip MToon's duplicate BackSide outline material pass (cuts VRM draw calls & vertex skinning in HALF!)
    // 2. Disable shadow-map skinning on 30K-tri characters (replaced by crisp fast contact shadow disc!)
    // 3. Keep frustumCulled = false so animated limbs never pop out
    vrm.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (Array.isArray(obj.material)) {
          const surfaceOnly = obj.material.filter(
            (m) => !(m as { isOutline?: boolean })?.isOutline
          );
          if (surfaceOnly.length === 1 && obj.material.length > 1) {
            obj.material = surfaceOnly[0];
            obj.geometry.clearGroups();
          }
        }
        obj.frustumCulled = false;
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });

    vrm.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(vrm.scene);
    const rawHeight = Math.max(1.0, box.max.y - box.min.y);
    // Normalize every anime heroine to ~2.35 world units tall (readable in RTS + eye-level in FPS!)
    const targetHeight = 2.35;
    const scaleFactor = targetHeight / rawHeight;
    const footOffsetY = -box.min.y * scaleFactor;

    this.templates.set(key, {
      scene: vrm.scene,
      boneNames,
      scaleFactor,
      footOffsetY,
    });
  }

  public isLoaded(key: VrmHeroineKey): boolean {
    return this.templates.has(key);
  }

  public getLoadedCount(): number {
    return this.templates.size;
  }

  // Ultra-fast SkeletonUtils.clone() sharing 100% of GPU vertex buffers & textures!
  public instantiate(
    key: VrmHeroineKey,
    weapon: 'rifle' | 'rocket',
    mats: MaterialBank
  ): VrmBoneRig | null {
    const tpl = this.templates.get(key);
    if (!tpl) return null;

    const clonedScene = SkeletonUtils.clone(tpl.scene);
    clonedScene.scale.setScalar(tpl.scaleFactor);
    clonedScene.position.y = tpl.footOffsetY;

    const wrapper = new THREE.Group();
    wrapper.add(clonedScene);

    // Fast soft contact shadow disc right under her feet (1 draw call, zero 30K-tri shadow-map overhead!)
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 16),
      new THREE.MeshBasicMaterial({ color: 0x0e1810, transparent: true, opacity: 0.36, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    wrapper.add(shadowDisc);

    const findBone = (b: VRMHumanBoneName): THREE.Object3D | undefined => {
      const n = tpl.boneNames[b];
      return n ? clonedScene.getObjectByName(n) : undefined;
    };

    const hips = findBone('hips');
    const rightHand = findBone('rightHand');

    // Attach a sleek compact anime weapon neatly in her right hand (pointing cleanly forward-downward!)
    if (rightHand) {
      const wep = new THREE.Group();
      wep.rotation.set(0.32, 0.22, 0);
      if (weapon === 'rifle') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.058, 0.34), mats.gunMetal);
        body.position.set(0.02, -0.02, -0.12);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 6), mats.ribbonGold);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0.02, -0.008, -0.36);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.08, 0.042), mats.bootDark);
        grip.position.set(0.02, -0.06, -0.04);
        wep.add(body, barrel, grip);
      } else {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.56, 10), mats.whiteCloth);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(0.04, 0.02, -0.12);
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.11, 10), mats.ribbonGold);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(0.04, 0.02, -0.4);
        const rear = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 10), mats.outfitCrimson);
        rear.rotation.x = Math.PI / 2;
        rear.position.set(0.04, 0.02, 0.16);
        wep.add(tube, tip, rear);
      }
      rightHand.add(wep);
    }

    const rig: VrmBoneRig = {
      wrapper,
      hips,
      spine: findBone('spine'),
      head: findBone('head'),
      leftUpperArm: findBone('leftUpperArm'),
      rightUpperArm: findBone('rightUpperArm'),
      leftLowerArm: findBone('leftLowerArm'),
      rightLowerArm: findBone('rightLowerArm'),
      leftUpperLeg: findBone('leftUpperLeg'),
      rightUpperLeg: findBone('rightUpperLeg'),
      leftLowerLeg: findBone('leftLowerLeg'),
      rightLowerLeg: findBone('rightLowerLeg'),
      rightHand,
      hipsRestY: hips ? hips.position.y : 0,
    };

    // Apply immediate natural relaxed anime stance (never T-pose!)
    animateVrmHeroine(rig, 0, 0, false, 0);
    return rig;
  }
}

// Fast zero-allocation procedural skeletal animation for VRM 0.x cloned heroines
export function animateVrmHeroine(
  rig: VrmBoneRig,
  walkPhase: number,
  speed: number,
  aiming: boolean,
  timeSec: number
) {
  const moving = speed > 0.35;
  const s = moving ? Math.sin(walkPhase) : 0;
  const c = moving ? Math.cos(walkPhase) : 0;

  // Natural feminine run cycle (VRM0 local axes: +X is right, -Z is forward -> +rotX swings limb forward!)
  if (rig.leftUpperLeg) rig.leftUpperLeg.rotation.set(s * 0.58, 0, -0.02);
  if (rig.rightUpperLeg) rig.rightUpperLeg.rotation.set(-s * 0.58, 0, 0.02);

  // Knees only bend anatomically backward (negative rotX in VRM0 space!)
  if (rig.leftLowerLeg) rig.leftLowerLeg.rotation.set(moving ? -Math.max(0, -s * 0.85 + 0.15) : 0, 0, 0);
  if (rig.rightLowerLeg) rig.rightLowerLeg.rotation.set(moving ? -Math.max(0, s * 0.85 + 0.15) : 0, 0, 0);

  // Relaxed arms out of T-pose (+z drops left arm, -z drops right arm) + aiming weapon forward (+rotX)!
  if (rig.leftUpperArm) {
    rig.leftUpperArm.rotation.set(moving ? -s * 0.45 : 0.06, 0.05, 1.24);
  }
  if (rig.leftLowerArm) {
    rig.leftLowerArm.rotation.set(0, moving ? 0.35 : 0.14, 0.12);
  }
  if (rig.rightUpperArm) {
    if (aiming) {
      // Raise right arm smoothly forward to aim rifle / launcher at target!
      rig.rightUpperArm.rotation.set(1.22, -0.1, -1.28);
    } else {
      rig.rightUpperArm.rotation.set(moving ? s * 0.42 + 0.18 : 0.14, -0.06, -1.22);
    }
  }
  if (rig.rightLowerArm) {
    rig.rightLowerArm.rotation.set(0, aiming ? -0.22 : -0.2, -0.1);
  }

  // Graceful feminine hip sway while walking + gentle breathing when idle
  if (rig.hips) {
    rig.hips.rotation.set(moving ? 0.06 : 0, moving ? c * 0.09 : 0.06, moving ? s * 0.045 : 0.015);
    rig.hips.position.y = rig.hipsRestY + (moving ? Math.abs(c) * 0.045 : Math.sin(timeSec * 2.4) * 0.012);
  }
  if (rig.spine) {
    rig.spine.rotation.set(moving ? 0.05 : Math.sin(timeSec * 2.4) * 0.018, moving ? -c * 0.07 : -0.04, 0);
  }
  if (rig.head) {
    rig.head.rotation.set(-0.02, Math.sin(timeSec * 0.9) * 0.05, 0.02);
  }
}
