import * as THREE from 'three';
import { CELL_SIZE, GRID_SIZE, HALF_WORLD, WORLD_SIZE, gridToWorld } from './types';
import { createToonGradientMap, fbm } from './textures';

export interface OrePatch {
  id: number;
  gx: number;
  gz: number;
  wx: number;
  wz: number;
  amount: number;
  maxAmount: number;
  instanceIndex: number;
}

interface SakuraPetal {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  speed: number;
  swayPhase: number;
}

const PETAL_COUNT = 160;

export class GameTerrain {
  public readonly group = new THREE.Group();
  public readonly groundMesh: THREE.Mesh;
  public readonly waterMesh: THREE.Mesh;
  public readonly waterMat: THREE.MeshToonMaterial;
  public readonly minimapBaseCanvas: HTMLCanvasElement;

  // 0 = buildable/walkable, 1 = water, 2 = bridge, 3 = sakura/rock, 4 = crystal ore, 5 = building
  public readonly cellType = new Uint8Array(GRID_SIZE * GRID_SIZE);
  public readonly orePatches: OrePatch[] = [];
  private oreMesh!: THREE.InstancedMesh;
  private oreBaseMatrices: THREE.Matrix4[] = [];
  private petalMesh!: THREE.InstancedMesh;
  private petals: SakuraPetal[] = [];
  private petalDummy = new THREE.Object3D();
  private waterTime = 0;
  private gradientMap: THREE.DataTexture;

  public readonly bridgeCenter = { x: 0, z: 0 };

  constructor(maxAnisotropy = 8) {
    this.gradientMap = createToonGradientMap();
    this.buildMapGrid();

    const { terrainTex, minimapCanvas } = this.createTerrainTexture(maxAnisotropy);
    this.minimapBaseCanvas = minimapCanvas;

    const groundGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID_SIZE * 2, GRID_SIZE * 2);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const distRiver = this.riverDistance(wx, wz);
      let y = 0;
      if (distRiver < 4.8 && !this.isBridgeWorld(wx, wz)) {
        const t = Math.max(0, 1 - distRiver / 4.8);
        y = -1.35 * t * t;
      } else {
        const n = fbm(wx * 0.045 + 10, wz * 0.045 + 10, 2);
        y = (n - 0.5) * 0.12;
      }
      pos.setY(i, y);
    }
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshToonMaterial({
      map: terrainTex,
      gradientMap: this.gradientMap,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.receiveShadow = true;
    this.groundMesh.name = 'ground';
    this.group.add(this.groundMesh);

    // Bright anime sky-blue sparkling river
    const waterTex = this.createWaterTexture();
    this.waterMat = new THREE.MeshToonMaterial({
      map: waterTex,
      color: 0x5cc4ff,
      gradientMap: this.gradientMap,
      transparent: true,
      opacity: 0.9,
    });
    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = -0.32;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);

    this.buildJapaneseBridge();
    this.buildInstancedProps();
    this.buildDriftingSakuraPetals();
  }

  public riverCenterZ(wx: number): number {
    return wx * 0.44 - 4.0 + Math.sin(wx * 0.065) * 6.5;
  }

  public riverDistance(wx: number, wz: number): number {
    const cz = this.riverCenterZ(wx);
    const dz = wz - cz;
    const slope = 0.44 + Math.cos(wx * 0.065) * 6.5 * 0.065;
    return Math.abs(dz) / Math.sqrt(1 + slope * slope);
  }

  public isBridgeWorld(wx: number, wz: number): boolean {
    const bx = this.bridgeCenter.x;
    const bz = this.bridgeCenter.z;
    return Math.abs(wx - bx) < 5.2 && Math.abs(wz - bz) < 6.8;
  }

  public isRoadWorld(wx: number, wz: number): boolean {
    const d1 = distToSegment(wx, wz, -30, 26, this.bridgeCenter.x, this.bridgeCenter.z);
    const d2 = distToSegment(wx, wz, this.bridgeCenter.x, this.bridgeCenter.z, 35, -35);
    const d3 = distToSegment(wx, wz, -30, 26, -42, 4);
    return Math.min(d1, d2, d3) < 3.4;
  }

  private buildMapGrid() {
    const bx = 2.0;
    const bz = this.riverCenterZ(bx);
    this.bridgeCenter.x = bx;
    this.bridgeCenter.z = bz;

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const idx = gz * GRID_SIZE + gx;
        const { x, z } = gridToWorld(gx, gz);
        const rDist = this.riverDistance(x, z);
        if (this.isBridgeWorld(x, z)) {
          this.cellType[idx] = 2;
        } else if (rDist < 4.5) {
          this.cellType[idx] = 1;
        } else {
          this.cellType[idx] = 0;
        }
      }
    }

    const oreCenters = [
      { gx: 7, gz: 24, radius: 3.4 },
      { gx: 28, gz: 38, radius: 3.0 },
    ];
    let oreId = 0;
    for (const field of oreCenters) {
      for (let gz = 0; gz < GRID_SIZE; gz++) {
        for (let gx = 0; gx < GRID_SIZE; gx++) {
          const idx = gz * GRID_SIZE + gx;
          if (this.cellType[idx] !== 0) continue;
          const d = Math.hypot(gx - field.gx, gz - field.gz);
          const jitter = fbm(gx * 0.6, gz * 0.6, 2) * 1.4;
          if (d + jitter * 0.6 < field.radius) {
            this.cellType[idx] = 4;
            const { x, z } = gridToWorld(gx, gz);
            this.orePatches.push({
              id: oreId++,
              gx,
              gz,
              wx: x,
              wz: z,
              amount: 900,
              maxAmount: 900,
              instanceIndex: -1,
            });
          }
        }
      }
    }

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const idx = gz * GRID_SIZE + gx;
        if (this.cellType[idx] !== 0) continue;
        const { x, z } = gridToWorld(gx, gz);
        if (this.isRoadWorld(x, z)) continue;
        if (gx >= 5 && gx <= 23 && gz >= 26 && gz <= 43) continue;
        if (gx >= 30 && gx <= 44 && gz >= 4 && gz <= 18) continue;
        if (Math.hypot(x - bx, z - bz) < 12) continue;

        const borderDist = Math.min(gx, gz, GRID_SIZE - 1 - gx, GRID_SIZE - 1 - gz);
        const forestNoise = fbm(gx * 0.19 + 3.1, gz * 0.19 + 7.4, 3);
        const nearRiver = this.riverDistance(x, z) < 9.5;

        if (borderDist <= 1 || (borderDist <= 3 && forestNoise > 0.42) || forestNoise > 0.63 || (nearRiver && forestNoise > 0.56)) {
          this.cellType[idx] = 3;
        }
      }
    }
  }

  private createTerrainTexture(maxAnisotropy: number) {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    const mmSize = 196;
    const mmCanvas = document.createElement('canvas');
    mmCanvas.width = mmSize;
    mmCanvas.height = mmSize;
    const mmCtx = mmCanvas.getContext('2d')!;
    const mmImg = mmCtx.createImageData(mmSize, mmSize);
    const mmData = mmImg.data;

    const samplePixel = (wx: number, wz: number): [number, number, number] => {
      const n1 = fbm(wx * 0.06 + 5, wz * 0.06 + 5, 3);
      const n2 = fbm(wx * 0.25 + 31, wz * 0.25 + 17, 2);
      const grain = ((Math.sin(wx * 17.3 + wz * 21.7) * 43758.5453) % 1 + 1) % 1;

      // Vibrant sunlit anime spring meadow greens (Ghibli / Valkyria palette!)
      const band = n1 > 0.54 ? 1 : n1 > 0.42 ? 0.5 : 0;
      let r = 82 + band * 26 + n2 * 12 + (grain - 0.5) * 6;
      let g = 148 + band * 34 + n2 * 14 + (grain - 0.5) * 8;
      let b = 68 + band * 16 + n2 * 8;

      // Scattered soft fallen sakura petals on the grass!
      if (grain > 0.986 && n1 > 0.38) {
        r = 252;
        g = 196;
        b = 216;
      }

      // Warm sandy Japanese temple stone path
      const d1 = distToSegment(wx, wz, -30, 26, this.bridgeCenter.x, this.bridgeCenter.z);
      const d2 = distToSegment(wx, wz, this.bridgeCenter.x, this.bridgeCenter.z, 35, -35);
      const d3 = distToSegment(wx, wz, -30, 26, -42, 4);
      const roadD = Math.min(d1, d2, d3) + (n2 - 0.5) * 0.7;
      if (roadD < 3.4) {
        const blend = Math.min(1, (3.4 - roadD) / 1.1);
        const rr = 212 + n2 * 14;
        const rg = 196 + n2 * 12;
        const rb = 158 + n2 * 10;
        r = r * (1 - blend) + rr * blend;
        g = g * (1 - blend) + rg * blend;
        b = b * (1 - blend) + rb * blend;
      }

      // Spirit Crystal sacred moss patch
      const gx = Math.floor((wx + HALF_WORLD) / CELL_SIZE);
      const gz = Math.floor((wz + HALF_WORLD) / CELL_SIZE);
      if (gx >= 0 && gx < GRID_SIZE && gz >= 0 && gz < GRID_SIZE) {
        if (this.cellType[gz * GRID_SIZE + gx] === 4) {
          r = r * 0.5 + 152 * 0.5;
          g = g * 0.5 + 132 * 0.5;
          b = b * 0.5 + 168 * 0.5;
        }
      }

      // Riverbank sandy pebbles & turquoise riverbed
      const rDist = this.riverDistance(wx, wz);
      if (rDist < 6.4 && !this.isBridgeWorld(wx, wz)) {
        if (rDist < 4.2) {
          r = 56 + n2 * 18;
          g = 132 + n2 * 22;
          b = 178 + n2 * 26;
        } else {
          const bankT = 1 - (rDist - 4.2) / 2.2;
          r = r * (1 - bankT) + (196 + n2 * 18) * bankT;
          g = g * (1 - bankT) + (184 + n2 * 16) * bankT;
          b = b * (1 - bankT) + (148 + n2 * 14) * bankT;
        }
      }

      return [
        Math.max(0, Math.min(255, r)),
        Math.max(0, Math.min(255, g)),
        Math.max(0, Math.min(255, b)),
      ];
    };

    for (let y = 0; y < size; y++) {
      const wz = -HALF_WORLD + (y / size) * WORLD_SIZE;
      for (let x = 0; x < size; x++) {
        const wx = -HALF_WORLD + (x / size) * WORLD_SIZE;
        const [r, g, b] = samplePixel(wx, wz);
        const idx = (y * size + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle crisp grid hint
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    const cellPx = size / GRID_SIZE;
    for (let i = 0; i <= GRID_SIZE; i++) {
      const p = i * cellPx;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Minimap base
    for (let y = 0; y < mmSize; y++) {
      const wz = -HALF_WORLD + (y / mmSize) * WORLD_SIZE;
      for (let x = 0; x < mmSize; x++) {
        const wx = -HALF_WORLD + (x / mmSize) * WORLD_SIZE;
        let [r, g, b] = samplePixel(wx, wz);
        const rDist = this.riverDistance(wx, wz);
        if (this.isBridgeWorld(wx, wz)) {
          r = 224;
          g = 76;
          b = 68;
        } else if (rDist < 4.5) {
          r = 76;
          g = 176;
          b = 235;
        } else {
          const gx = Math.floor((wx + HALF_WORLD) / CELL_SIZE);
          const gz = Math.floor((wz + HALF_WORLD) / CELL_SIZE);
          if (gx >= 0 && gx < GRID_SIZE && gz >= 0 && gz < GRID_SIZE) {
            const ct = this.cellType[gz * GRID_SIZE + gx];
            if (ct === 3) {
              // Pink sakura canopy blips on minimap!
              r = 242;
              g = 152;
              b = 186;
            } else if (ct === 4) {
              r = 250;
              g = 205;
              b = 82;
            }
          }
        }
        const idx = (y * mmSize + x) * 4;
        mmData[idx] = r;
        mmData[idx + 1] = g;
        mmData[idx + 2] = b;
        mmData[idx + 3] = 255;
      }
    }
    mmCtx.putImageData(mmImg, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 8);
    tex.needsUpdate = true;
    return { terrainTex: tex, minimapCanvas: mmCanvas };
  }

  private createWaterTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#4bb8f5';
    ctx.fillRect(0, 0, size, size);
    // Crisp anime water wave sparkles
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = 16 + Math.random() * 28;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.52)' : 'rgba(42,135,205,0.32)';
      ctx.fillRect(x, y, w, 2.5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    return tex;
  }

  private buildJapaneseBridge() {
    const bridge = new THREE.Group();
    bridge.position.set(this.bridgeCenter.x, 0, this.bridgeCenter.z);

    const plankMat = new THREE.MeshToonMaterial({ color: 0xc99663, gradientMap: this.gradientMap });
    const vermilionMat = new THREE.MeshToonMaterial({ color: 0xe03230, gradientMap: this.gradientMap });
    const stoneMat = new THREE.MeshToonMaterial({ color: 0x9fa4ad, gradientMap: this.gradientMap });
    const goldMat = new THREE.MeshToonMaterial({ color: 0xf7ca48, gradientMap: this.gradientMap });

    // Warm Japanese cedar plank bridge deck flush with riverbank roads
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.34, 13.4), plankMat);
    deck.position.y = -0.11;
    deck.receiveShadow = true;
    deck.castShadow = true;
    bridge.add(deck);

    // Stone castle bridge abutments
    for (const sz of [-7.1, 7.1]) {
      const abutment = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.45, 1.4), stoneMat);
      abutment.position.set(0, -0.18, sz);
      abutment.receiveShadow = true;
      abutment.castShadow = true;
      bridge.add(abutment);
    }

    // Vermilion-red lacquered Japanese railings + golden Giboshi post finials!
    for (const sx of [-4.45, 4.45]) {
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 13.4), vermilionMat);
      railTop.position.set(sx, 0.85, 0);
      railTop.castShadow = true;
      bridge.add(railTop);

      const railMid = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 13.2), vermilionMat);
      railMid.position.set(sx, 0.45, 0);
      bridge.add(railMid);

      for (let z = -6; z <= 6; z += 3) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.42), vermilionMat);
        post.position.set(sx, 0.5, z);
        post.castShadow = true;
        bridge.add(post);

        // Classic golden Giboshi ornament on top of each bridge post
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), goldMat);
        finial.position.set(sx, 1.06, z);
        bridge.add(finial);
      }
    }

    this.group.add(bridge);
  }

  private buildInstancedProps() {
    const treeMatrices: { trunk: THREE.Matrix4; canopyA: THREE.Matrix4; canopyB: THREE.Matrix4 }[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (this.cellType[gz * GRID_SIZE + gx] !== 3) continue;
        const { x, z } = gridToWorld(gx, gz);
        const isRock = rand() < 0.2;
        if (isRock) {
          const count = 1 + (rand() > 0.5 ? 1 : 0);
          for (let k = 0; k < count; k++) {
            dummy.position.set(x + (rand() - 0.5) * 1.4, 0.35, z + (rand() - 0.5) * 1.4);
            dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
            dummy.scale.set(0.75 + rand() * 0.85, 0.55 + rand() * 0.6, 0.75 + rand() * 0.85);
            dummy.updateMatrix();
            rockMatrices.push(dummy.matrix.clone());
          }
        } else {
          const count = rand() > 0.5 ? 2 : 1;
          for (let k = 0; k < count; k++) {
            const tx = x + (rand() - 0.5) * 1.65;
            const tz = z + (rand() - 0.5) * 1.65;
            const s = 0.85 + rand() * 0.5;
            const rotY = rand() * Math.PI * 2;

            // Cherry-wood trunk
            dummy.position.set(tx, 1.05 * s, tz);
            dummy.rotation.set((rand() - 0.5) * 0.14, rotY, (rand() - 0.5) * 0.14);
            dummy.scale.set(s, s, s);
            dummy.updateMatrix();
            const trunk = dummy.matrix.clone();

            // Lush fluffy anime Sakura blossom canopy (two overlapping clouds)
            dummy.position.set(tx, 2.65 * s, tz);
            dummy.rotation.set(0, rotY, 0);
            dummy.scale.set(s * 1.35, s * 0.95, s * 1.35);
            dummy.updateMatrix();
            const canopyA = dummy.matrix.clone();

            dummy.position.set(tx + Math.cos(rotY) * 0.55 * s, 3.35 * s, tz + Math.sin(rotY) * 0.55 * s);
            dummy.scale.set(s * 0.95, s * 0.8, s * 0.95);
            dummy.updateMatrix();
            const canopyB = dummy.matrix.clone();

            treeMatrices.push({ trunk, canopyA, canopyB });
          }
        }
      }
    }

    // Cherry-wood trunks (1 draw call)
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 2.1, 7);
    const trunkMat = new THREE.MeshToonMaterial({ color: 0x5c3c31, gradientMap: this.gradientMap });
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeMatrices.length);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;

    // Sakura Blossom Clouds (2 draw calls for ~400 anime cherry blossom trees!)
    const puffGeo = new THREE.IcosahedronGeometry(1.18, 1);
    const sakuraMatA = new THREE.MeshToonMaterial({ color: 0xffa6c9, gradientMap: this.gradientMap });
    const sakuraMatB = new THREE.MeshToonMaterial({ color: 0xffd4e6, gradientMap: this.gradientMap });
    const canopyAMesh = new THREE.InstancedMesh(puffGeo, sakuraMatA, treeMatrices.length);
    const canopyBMesh = new THREE.InstancedMesh(puffGeo, sakuraMatB, treeMatrices.length);
    canopyAMesh.castShadow = true;
    canopyAMesh.receiveShadow = true;
    canopyBMesh.castShadow = true;

    const tint = new THREE.Color();
    treeMatrices.forEach((m, i) => {
      trunkMesh.setMatrixAt(i, m.trunk);
      canopyAMesh.setMatrixAt(i, m.canopyA);
      canopyBMesh.setMatrixAt(i, m.canopyB);
      // Mix vibrant sakura pinks, soft blossom whites, and occasional spring-green accent trees!
      if (i % 7 === 0) {
        tint.setRGB(0.45, 0.85, 0.42);
      } else {
        const v = 0.92 + (i % 5) * 0.02;
        tint.setRGB(v, v * (0.94 + (i % 3) * 0.03), v);
      }
      canopyAMesh.setColorAt(i, tint);
      canopyBMesh.setColorAt(i, tint);
    });
    trunkMesh.instanceMatrix.needsUpdate = true;
    canopyAMesh.instanceMatrix.needsUpdate = true;
    canopyBMesh.instanceMatrix.needsUpdate = true;
    if (canopyAMesh.instanceColor) canopyAMesh.instanceColor.needsUpdate = true;
    if (canopyBMesh.instanceColor) canopyBMesh.instanceColor.needsUpdate = true;
    this.group.add(trunkMesh, canopyAMesh, canopyBMesh);

    // Japanese garden moss boulders (1 draw call)
    const rockGeo = new THREE.DodecahedronGeometry(0.95, 0);
    const rockMat = new THREE.MeshToonMaterial({ color: 0x8a929e, gradientMap: this.gradientMap });
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockMatrices.length);
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    rockMatrices.forEach((m, i) => rockMesh.setMatrixAt(i, m));
    rockMesh.instanceMatrix.needsUpdate = true;
    this.group.add(rockMesh);

    // Sparkling Spirit Crystal Ore Clusters (1 draw call)
    const oreGeo = new THREE.OctahedronGeometry(0.76, 0);
    const oreMat = new THREE.MeshToonMaterial({
      color: 0xffd24d,
      emissive: 0x8f5a08,
      emissiveIntensity: 0.45,
      gradientMap: this.gradientMap,
    });
    this.oreMesh = new THREE.InstancedMesh(oreGeo, oreMat, Math.max(1, this.orePatches.length));
    this.oreMesh.castShadow = true;
    this.oreMesh.receiveShadow = true;

    this.orePatches.forEach((patch, i) => {
      patch.instanceIndex = i;
      dummy.position.set(patch.wx, 0.45, patch.wz);
      dummy.rotation.set((i % 5) * 0.2, i * 1.1, (i % 3) * 0.25);
      const s = 0.85 + (i % 4) * 0.14;
      dummy.scale.set(s * 0.95, s * 1.35, s * 0.95);
      dummy.updateMatrix();
      this.oreBaseMatrices.push(dummy.matrix.clone());
      this.oreMesh.setMatrixAt(i, dummy.matrix);
    });
    this.oreMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.oreMesh);
  }

  private buildDriftingSakuraPetals() {
    const geo = new THREE.PlaneGeometry(0.32, 0.22);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb7d5,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    this.petalMesh = new THREE.InstancedMesh(geo, mat, PETAL_COUNT);
    this.petalMesh.frustumCulled = false;

    for (let i = 0; i < PETAL_COUNT; i++) {
      this.petals.push({
        x: (Math.random() - 0.5) * WORLD_SIZE,
        y: 1 + Math.random() * 14,
        z: (Math.random() - 0.5) * WORLD_SIZE,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        rz: Math.random() * Math.PI,
        speed: 1.2 + Math.random() * 1.4,
        swayPhase: Math.random() * Math.PI * 2,
      });
    }
    this.group.add(this.petalMesh);
  }

  public updateOreVisual(patch: OrePatch) {
    const ratio = Math.max(0.001, patch.amount / patch.maxAmount);
    const m = this.oreBaseMatrices[patch.instanceIndex].clone();
    const scaleMat = new THREE.Matrix4().makeScale(
      patch.amount <= 0 ? 0.001 : 0.4 + 0.6 * ratio,
      patch.amount <= 0 ? 0.001 : 0.3 + 0.7 * ratio,
      patch.amount <= 0 ? 0.001 : 0.4 + 0.6 * ratio
    );
    m.multiply(scaleMat);
    this.oreMesh.setMatrixAt(patch.instanceIndex, m);
    this.oreMesh.instanceMatrix.needsUpdate = true;
  }

  public isCellBuildable(gx: number, gz: number): boolean {
    if (gx < 1 || gz < 1 || gx >= GRID_SIZE - 1 || gz >= GRID_SIZE - 1) return false;
    return this.cellType[gz * GRID_SIZE + gx] === 0;
  }

  public isCellWalkable(gx: number, gz: number): boolean {
    if (gx < 0 || gz < 0 || gx >= GRID_SIZE || gz >= GRID_SIZE) return false;
    const t = this.cellType[gz * GRID_SIZE + gx];
    return t === 0 || t === 2 || t === 4;
  }

  public setBuildingFootprint(gx: number, gz: number, w: number, d: number, occupied: boolean) {
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = gx + dx;
        const cz = gz + dz;
        if (cx >= 0 && cx < GRID_SIZE && cz >= 0 && cz < GRID_SIZE) {
          this.cellType[cz * GRID_SIZE + cx] = occupied ? 5 : 0;
        }
      }
    }
  }

  public update(dt: number) {
    this.waterTime += dt;
    if (this.waterMat.map) {
      this.waterMat.map.offset.x = (this.waterTime * 0.055) % 1;
      this.waterMat.map.offset.y = (this.waterTime * 0.028) % 1;
    }

    // Gently float cherry blossom petals across the valley!
    for (let i = 0; i < PETAL_COUNT; i++) {
      const p = this.petals[i];
      p.swayPhase += dt * 2.1;
      p.x += (1.8 + Math.sin(p.swayPhase) * 0.9) * dt;
      p.y -= p.speed * 0.75 * dt;
      p.z += (0.85 + Math.cos(p.swayPhase * 0.8) * 0.6) * dt;
      p.rx += dt * 1.6;
      p.ry += dt * 2.1;

      if (p.y < 0.2) {
        p.y = 13 + Math.random() * 4;
        p.x = (Math.random() - 0.5) * WORLD_SIZE;
        p.z = (Math.random() - 0.5) * WORLD_SIZE;
      }
      if (p.x > HALF_WORLD) p.x = -HALF_WORLD;
      if (p.z > HALF_WORLD) p.z = -HALF_WORLD;

      this.petalDummy.position.set(p.x, p.y, p.z);
      this.petalDummy.rotation.set(p.rx, p.ry, p.rz);
      this.petalDummy.scale.setScalar(1);
      this.petalDummy.updateMatrix();
      this.petalMesh.setMatrixAt(i, this.petalDummy.matrix);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.orePatches.length; i++) {
      const p = this.orePatches[i];
      if (p.amount < p.maxAmount) {
        p.amount = Math.min(p.maxAmount, p.amount + dt * 4.5);
        if (Math.floor(p.amount) % 40 === 0) {
          this.updateOreVisual(p);
        }
      }
    }
  }
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return Math.hypot(px - cx, pz - cz);
}
