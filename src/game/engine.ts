import * as THREE from 'three';
import {
  BUILD_RADIUS_CELLS,
  BUILDINGS,
  BuildingId,
  CELL_SIZE,
  FactionTheme,
  GRID_SIZE,
  HALF_WORLD,
  HudSnapshot,
  Team,
  UNITS,
  UnitId,
  gridToWorld,
  worldToGrid,
} from './types';
import { MaterialBank, createMaterialBank } from './textures';
import { GameTerrain, OrePatch } from './terrain';
import { BuildingModelRig, UnitModelRig, createBuildingModel, createUnitModel } from './models';
import { EffectsManager } from './effects';
import { sound } from './audio';
import {
  PLAYER_RIFLE_CYCLE,
  VrmBoneRig,
  VrmHeroineKey,
  VrmRosterManager,
  animateVrmHeroine,
} from './vrmRoster';

interface HealthBarRig {
  group: THREE.Group;
  fill: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  width: number;
}

interface BuildingEntity {
  uid: number;
  id: BuildingId;
  team: Team;
  gx: number;
  gz: number;
  wx: number;
  wz: number;
  hp: number;
  maxHp: number;
  rig: BuildingModelRig;
  hpBar: HealthBarRig;
  unfoldProgress: number; // 0..1
  fireCooldown: number;
  doorOpenTimer: number;
  repairing: boolean;
  rallyPoint: THREE.Vector3 | null;
  selected: boolean;
  selectionBoxMesh: THREE.LineSegments;
}

interface UnitEntity {
  uid: number;
  id: UnitId;
  team: Team;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  turretFacing: number;
  hp: number;
  maxHp: number;
  rig: UnitModelRig;
  vrmKey?: VrmHeroineKey;
  vrmRig?: VrmBoneRig | null;
  aimTimer: number;
  hpBar: HealthBarRig;
  selected: boolean;
  waypoints: THREE.Vector3[];
  targetEnemyUid: number | null;
  targetBuildingUid: number | null;
  fireCooldown: number;
  recoil: number;
  walkPhase: number;
  // Harvester state
  harvesterState?: 'seek_ore' | 'mining' | 'return_refinery' | 'unloading';
  oreCargo?: number;
  targetOre?: OrePatch | null;
  homeRefineryUid?: number | null;
  mineTimer?: number;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private selectionBoxEl: HTMLElement;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private rtsCamera: THREE.OrthographicCamera;
  private fpsCamera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;

  private mats: MaterialBank;
  private terrain: GameTerrain;
  private effects: EffectsManager;
  private vrmRoster: VrmRosterManager;
  private rifleSpawnCursor = 0;

  // Entities
  private nextUid = 1;
  private buildings: BuildingEntity[] = [];
  private units: UnitEntity[] = [];

  // Economy & Queues
  private credits = 6000;
  private faction: FactionTheme = 'sakura';
  private buildQueue: { buildingId: BuildingId | null; progress: number; ready: boolean } = {
    buildingId: null,
    progress: 0,
    ready: false,
  };
  private unitQueue = {
    barracks: { unitId: null as UnitId | null, progress: 0, queued: [] as UnitId[] },
    warfactory: { unitId: null as UnitId | null, progress: 0, queued: [] as UnitId[] },
  };

  // Tool / Interaction state
  private activeTool: 'none' | 'place' | 'repair' | 'sell' = 'none';
  private placingId: BuildingId | null = null;
  private placementGhost: THREE.Group | null = null;
  private placementGridTiles: THREE.Mesh[] = [];
  private ghostGridPos = { gx: 0, gz: 0, valid: false };

  // Camera state
  private camTarget = new THREE.Vector3(-25, 0, 26);
  private camZoom = 22; // ortho half-height
  private fpsMode = false;
  private fpsPos = new THREE.Vector3(-24, 2.2, 34);
  private fpsYaw = -0.35;
  private fpsPitch = -0.08;
  private pointerLocked = false;

  // Input state
  private keys = new Set<string>();
  private mouseNdc = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private isDraggingBox = false;
  private dragStart = { x: 0, y: 0 };
  private isPanningMouse = false;
  private panLast = { x: 0, y: 0 };
  private isDraggingMinimap = false;

  // Timers & perf
  private lastTime = 0;
  private hudTimer = 0;
  private minimapTimer = 0;
  private radarSweepAngle = 0;
  private frameCount = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private waveCount = 0;
  private animFrameId = 0;

  // Shared health bar geometry
  private hpBgGeo = new THREE.PlaneGeometry(1, 0.16);
  private hpFillGeo = new THREE.PlaneGeometry(1, 0.11);
  private hpBgMat = new THREE.MeshBasicMaterial({ color: 0x0c0e10, depthTest: false });

  // Callbacks to UI
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onEvaMessage: (msg: string, tone?: 'info' | 'warn' | 'good') => void;

  constructor(
    canvas: HTMLCanvasElement,
    minimapCanvas: HTMLCanvasElement,
    selectionBoxEl: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onEvaMessage: (msg: string, tone?: 'info' | 'warn' | 'good') => void
  ) {
    this.canvas = canvas;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas.getContext('2d')!;
    this.selectionBoxEl = selectionBoxEl;
    this.onHudUpdate = onHudUpdate;
    this.onEvaMessage = onEvaMessage;

    // 1. High-performance WebGLRenderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 2. Scene & Vibrant Japanese Spring Anime Atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x92d4ff);
    this.scene.fog = new THREE.Fog(0xdaf0ff, 125, 240);

    // 3. Screen-aligned Bird's-Eye Orthographic Camera + FPS Perspective Camera
    this.rtsCamera = new THREE.OrthographicCamera(-20, 20, 20, -20, 1, 260);
    this.fpsCamera = new THREE.PerspectiveCamera(68, 16 / 9, 0.2, 220);

    // 4. Crisp Anime Daylight Lighting (for sharp MeshToonMaterial cel bands!)
    const hemi = new THREE.HemisphereLight(0xe6f4ff, 0x73a86b, 0.95);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff6e5, 1.85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 180;
    const sf = 48;
    this.sunLight.shadow.camera.left = -sf;
    this.sunLight.shadow.camera.right = sf;
    this.sunLight.shadow.camera.top = sf;
    this.sunLight.shadow.camera.bottom = -sf;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const fill = new THREE.DirectionalLight(0xffd6eb, 0.42);
    fill.position.set(-40, 28, -35);
    this.scene.add(fill);

    // 5. Materials, Terrain, Pooled VFX & All-6 VRM Heroine Roster (shared GPU clones!)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mats = createMaterialBank(maxAniso);
    this.terrain = new GameTerrain(maxAniso);
    this.effects = new EffectsManager();
    this.scene.add(this.terrain.group);
    this.scene.add(this.effects.group);

    this.vrmRoster = new VrmRosterManager((key, count, total) => {
      this.upgradeUnitsToVrm(key);
      if (count === total) {
        this.onEvaMessage(`ALL ${total}/6 REAL 3D VRM ANIME HEROINES LOADED — PRESS [V] FOR EYE-LEVEL FPS VIEW!`, 'good');
      } else {
        this.onEvaMessage(`STREAMING 3D VRM ROSTER (${count}/${total}): ${key.replace('_', ' ')} READY`, 'info');
      }
    });

    // 6. Initialize starting bases (Player SW base + Enemy NE outpost across the river)
    this.setupInitialBattlefield();
    this.vrmRoster.preloadAll();

    // 7. Resize & Event Listeners
    this.handleResize();
    this.bindEvents();

    // 8. Start loop
    this.lastTime = performance.now();
    if (new URLSearchParams(window.location.search).get('fps') === '1') {
      this.toggleFpsMode();
    }
    this.emitHud();
    this.onEvaMessage('SAKURA CASTLE ONLINE — BUILD A DOJO & ARMOR HANGAR TO DEPLOY ANIME GIRLS & TANKS!', 'good');
    this.loop(this.lastTime);
  }

  private setupInitialBattlefield() {
    // Player starting base: Sakura Castle Keep + Spirit Shrine
    this.spawnBuilding('conyard', 'player', 11, 33, true);
    this.spawnBuilding('power', 'player', 7, 34, true);

    // Deploy all 5 Player VRM Anime Heroines right in front of the Castle Keep so you can inspect them immediately!
    const cyWorld = gridToWorld(11, 33, 3, 3);
    this.spawnUnit('rocket', 'player', cyWorld.x - 3.6, cyWorld.z + 5.8, 'Vita');
    this.spawnUnit('rifle', 'player', cyWorld.x - 1.8, cyWorld.z + 5.8, 'AvatarSample_B');
    this.spawnUnit('rifle', 'player', cyWorld.x + 0.0, cyWorld.z + 5.8, 'Victoria_Rubin');
    this.spawnUnit('rifle', 'player', cyWorld.x + 1.8, cyWorld.z + 5.8, 'AliciaSolid');
    this.spawnUnit('rifle', 'player', cyWorld.x + 3.6, cyWorld.z + 5.8, 'Sendagaya_Shino');

    // Center camera neatly on player base & starter VRM heroine squad
    this.camTarget.set(cyWorld.x + 1, 0, cyWorld.z + 1);
    this.updateCameraTransform();

    // Enemy Shadow Clan Outpost across the vermilion bridge (Darkness Shibu leads enemy troops!)
    this.spawnBuilding('power', 'enemy', 38, 6, true);
    this.spawnBuilding('barracks', 'enemy', 35, 9, true);
    this.spawnBuilding('warfactory', 'enemy', 39, 10, true);
    this.spawnBuilding('turret', 'enemy', 33, 13, true);
    this.spawnBuilding('turret', 'enemy', 36, 14, true);

    const ePos = gridToWorld(34, 15);
    this.spawnUnit('rifle', 'enemy', ePos.x - 2, ePos.z + 1, 'Darkness_Shibu');
    this.spawnUnit('rifle', 'enemy', ePos.x + 1, ePos.z + 2, 'Darkness_Shibu');
    this.spawnUnit('tank', 'enemy', ePos.x + 5, ePos.z + 1);
  }

  private createHealthBar(width: number, heightOffset: number): HealthBarRig {
    const group = new THREE.Group();
    group.position.set(0, heightOffset, 0);
    group.visible = false;

    const bg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
    bg.scale.set(width + 0.14, 1.35, 1);
    bg.renderOrder = 998;
    group.add(bg);

    const fillMat = new THREE.MeshBasicMaterial({ color: 0x3ef059, depthTest: false });
    const fill = new THREE.Mesh(this.hpFillGeo, fillMat);
    fill.scale.set(width, 1, 1);
    fill.position.z = 0.01;
    fill.renderOrder = 999;
    group.add(fill);

    return { group, fill, fillMat, width };
  }

  private updateHealthBar(bar: HealthBarRig, hp: number, maxHp: number, selected: boolean) {
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    bar.group.visible = selected || ratio < 0.995;
    if (!bar.group.visible) return;
    bar.fill.scale.x = Math.max(0.001, bar.width * ratio);
    bar.fill.position.x = -(bar.width * (1 - ratio)) * 0.5;
    if (ratio > 0.55) bar.fillMat.color.setHex(0x3ef059);
    else if (ratio > 0.28) bar.fillMat.color.setHex(0xf2c230);
    else bar.fillMat.color.setHex(0xf2382c);
  }

  private spawnBuilding(id: BuildingId, team: Team, gx: number, gz: number, instant = false): BuildingEntity {
    const def = BUILDINGS[id];
    const { x, z } = gridToWorld(gx, gz, def.width, def.depth);
    this.terrain.setBuildingFootprint(gx, gz, def.width, def.depth, true);

    const rig = createBuildingModel(id, team, this.mats);
    rig.root.position.set(x, 0, z);
    if (!instant) {
      rig.bodyGroup.scale.set(1, 0.06, 1);
    }
    this.scene.add(rig.root);

    // Selection wireframe outline around building footprint
    const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(def.width * CELL_SIZE + 0.15, 0.4, def.depth * CELL_SIZE + 0.15));
    const selBox = new THREE.LineSegments(boxGeo, new THREE.LineBasicMaterial({ color: 0x54ff75 }));
    selBox.position.y = 0.25;
    selBox.visible = false;
    rig.root.add(selBox);

    const hpBar = this.createHealthBar(def.width * 1.45, id === 'wall' ? 2.1 : 4.4);
    rig.root.add(hpBar.group);

    const entity: BuildingEntity = {
      uid: this.nextUid++,
      id,
      team,
      gx,
      gz,
      wx: x,
      wz: z,
      hp: def.maxHp,
      maxHp: def.maxHp,
      rig,
      hpBar,
      unfoldProgress: instant ? 1 : 0,
      fireCooldown: 0,
      doorOpenTimer: 0,
      repairing: false,
      rallyPoint: null,
      selected: false,
      selectionBoxMesh: selBox,
    };

    this.buildings.push(entity);

    // Ore Refinery automatically deploys a free Ore Harvester right out front!
    if (id === 'refinery' && team === 'player') {
      const spawnWorld = rig.spawnLocalOffset.clone().add(new THREE.Vector3(x, 0, z));
      const harv = this.spawnUnit('harvester', 'player', spawnWorld.x, spawnWorld.z);
      harv.homeRefineryUid = entity.uid;
      harv.harvesterState = 'seek_ore';
    }

    return entity;
  }

  private spawnUnit(
    id: UnitId,
    team: Team,
    wx: number,
    wz: number,
    explicitVrmKey?: VrmHeroineKey
  ): UnitEntity {
    const def = UNITS[id];
    const rig = createUnitModel(id, team, this.mats);
    rig.root.position.set(wx, 0, wz);
    this.scene.add(rig.root);

    let vrmKey: VrmHeroineKey | undefined;
    let vrmRig: VrmBoneRig | null = null;
    if (id === 'rifle' || id === 'rocket') {
      if (explicitVrmKey) {
        vrmKey = explicitVrmKey;
      } else if (team === 'enemy') {
        vrmKey = 'Darkness_Shibu';
      } else if (id === 'rocket') {
        vrmKey = 'Vita';
      } else {
        vrmKey = PLAYER_RIFLE_CYCLE[this.rifleSpawnCursor % PLAYER_RIFLE_CYCLE.length];
        this.rifleSpawnCursor++;
      }

      if (this.vrmRoster.isLoaded(vrmKey)) {
        vrmRig = this.vrmRoster.instantiate(vrmKey, id, this.mats);
        if (vrmRig) {
          rig.hull.clear();
          rig.hull.add(vrmRig.wrapper);
        }
      }
    }

    const hpBar = this.createHealthBar(def.isInfantry ? 1.0 : 2.1, def.isInfantry ? 2.58 : 2.55);
    rig.root.add(hpBar.group);

    const entity: UnitEntity = {
      uid: this.nextUid++,
      id,
      team,
      x: wx,
      z: wz,
      vx: 0,
      vz: 0,
      facing: 0,
      turretFacing: 0,
      hp: def.maxHp,
      maxHp: def.maxHp,
      rig,
      vrmKey,
      vrmRig,
      aimTimer: 0,
      hpBar,
      selected: false,
      waypoints: [],
      targetEnemyUid: null,
      targetBuildingUid: null,
      fireCooldown: Math.random() * 0.25,
      recoil: 0,
      walkPhase: Math.random() * Math.PI * 2,
      harvesterState: id === 'harvester' ? 'seek_ore' : undefined,
      oreCargo: 0,
      targetOre: null,
      homeRefineryUid: null,
      mineTimer: 0,
    };

    this.units.push(entity);
    return entity;
  }

  private upgradeUnitsToVrm(key: VrmHeroineKey) {
    for (const u of this.units) {
      if (u.vrmKey === key && !u.vrmRig && (u.id === 'rifle' || u.id === 'rocket')) {
        const inst = this.vrmRoster.instantiate(key, u.id, this.mats);
        if (inst) {
          u.rig.hull.clear();
          u.rig.hull.add(inst.wrapper);
          u.vrmRig = inst;
        }
      }
    }
  }

  // ==================== PUBLIC UI ACTIONS ====================

  public clickBuildingCameo(id: BuildingId) {
    const def = BUILDINGS[id];
    if (!def.buildable) return;

    // Check prerequisites
    if (!this.hasPrerequisites(def.requires)) {
      sound.playError();
      this.onEvaMessage(`REQUIRES ${def.requires?.map((r) => BUILDINGS[r].name.toUpperCase()).join(' + ')}`, 'warn');
      return;
    }

    // If this building is already READY, activate placement mode!
    if (this.buildQueue.buildingId === id && this.buildQueue.ready) {
      sound.playClick();
      this.startPlacementMode(id);
      return;
    }

    // If already building something else, notify
    if (this.buildQueue.buildingId !== null) {
      if (this.buildQueue.buildingId === id) {
        sound.playClick();
        return;
      }
      sound.playError();
      this.onEvaMessage('CONSTRUCTION ALREADY IN PROGRESS — RIGHT-CLICK CAMEO TO CANCEL', 'warn');
      return;
    }

    if (this.credits < def.cost) {
      sound.playError();
      this.onEvaMessage('INSUFFICIENT FUNDS — BUILD AN ORE REFINERY TO MINE CREDITS', 'warn');
      return;
    }

    this.credits -= def.cost;
    this.buildQueue = { buildingId: id, progress: 0, ready: false };
    sound.playClick();
    this.onEvaMessage(`BUILDING ${def.name.toUpperCase()}...`, 'info');
    this.emitHud();
  }

  public cancelBuildingCameo(id: BuildingId) {
    if (this.buildQueue.buildingId !== id) return;
    const def = BUILDINGS[id];
    this.credits += def.cost;
    this.buildQueue = { buildingId: null, progress: 0, ready: false };
    if (this.placingId === id) this.clearTool();
    sound.playSell();
    this.onEvaMessage(`${def.name.toUpperCase()} CANCELLED — CREDITS REFUNDED`, 'info');
    this.emitHud();
  }

  public clickUnitCameo(id: UnitId) {
    const def = UNITS[id];
    const hasProducer = this.buildings.some((b) => b.team === 'player' && b.id === def.producer && b.unfoldProgress >= 0.99);
    if (!hasProducer) {
      sound.playError();
      this.onEvaMessage(`BUILD A ${BUILDINGS[def.producer].name.toUpperCase()} FIRST`, 'warn');
      return;
    }
    if (!this.hasPrerequisites(def.requires)) {
      sound.playError();
      this.onEvaMessage(`REQUIRES ${def.requires?.map((r) => BUILDINGS[r].name.toUpperCase()).join(' + ')}`, 'warn');
      return;
    }
    if (this.credits < def.cost) {
      sound.playError();
      this.onEvaMessage('INSUFFICIENT FUNDS', 'warn');
      return;
    }

    const q = this.unitQueue[def.producer];
    if (q.queued.length + (q.unitId ? 1 : 0) >= 8) {
      sound.playError();
      this.onEvaMessage('PRODUCTION QUEUE FULL', 'warn');
      return;
    }

    this.credits -= def.cost;
    if (!q.unitId) {
      q.unitId = id;
      q.progress = 0;
    } else {
      q.queued.push(id);
    }
    sound.playClick();
    this.emitHud();
  }

  public cancelUnitCameo(id: UnitId) {
    const def = UNITS[id];
    const q = this.unitQueue[def.producer];
    const qIdx = q.queued.lastIndexOf(id);
    if (qIdx >= 0) {
      q.queued.splice(qIdx, 1);
      this.credits += def.cost;
      sound.playClick();
      this.emitHud();
      return;
    }
    if (q.unitId === id) {
      this.credits += def.cost;
      q.unitId = q.queued.shift() ?? null;
      q.progress = 0;
      sound.playClick();
      this.emitHud();
    }
  }

  public setTool(tool: 'repair' | 'sell') {
    if (this.activeTool === tool) {
      this.clearTool();
      return;
    }
    this.clearPlacementGhost();
    this.activeTool = tool;
    this.placingId = null;
    sound.playClick();
    this.onEvaMessage(
      tool === 'repair' ? 'REPAIR MODE — CLICK A DAMAGED BUILDING' : 'SELL MODE — CLICK A BUILDING FOR 50% REFUND',
      'info'
    );
    this.emitHud();
  }

  public clearTool() {
    this.activeTool = 'none';
    this.placingId = null;
    this.clearPlacementGhost();
    this.emitHud();
  }

  public centerOnBase() {
    const cy = this.buildings.find((b) => b.team === 'player' && b.id === 'conyard') || this.buildings.find((b) => b.team === 'player');
    if (cy) {
      this.camTarget.set(cy.wx, 0, cy.wz);
      this.updateCameraTransform();
      sound.playClick();
    }
  }

  public toggleFaction() {
    this.faction = this.faction === 'sakura' ? 'azure' : 'sakura';
    this.mats.setFaction(this.faction);
    sound.playClick();
    this.onEvaMessage(`CLAN PALETTE: ${this.faction === 'sakura' ? 'SAKURA PINK' : 'AZURE SHRINE'}`, 'info');
    this.emitHud();
  }

  public toggleFpsMode() {
    this.fpsMode = !this.fpsMode;
    this.clearTool();
    if (this.fpsMode) {
      // Drop FPS eye camera directly facing the 5 starter VRM anime heroines & Sakura Castle Keep!
      const cy = this.buildings.find((b) => b.team === 'player' && b.id === 'conyard');
      if (cy) {
        this.fpsPos.set(cy.wx, 1.78, cy.wz + 10.6);
      } else {
        this.fpsPos.set(this.camTarget.x, 1.78, this.camTarget.z + 9);
      }
      this.fpsYaw = 0.0;
      this.fpsPitch = -0.05;
      this.onEvaMessage('FIRST-PERSON BASE INSPECT — CLICK VIEWPORT TO LOOK, WASD TO WALK, V TO EXIT', 'good');
    } else {
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
      this.onEvaMessage('COMMANDER OVERHEAD VIEW RESTORED', 'info');
    }
    sound.playClick();
    this.emitHud();
  }

  public toggleSound(): boolean {
    sound.enabled = !sound.enabled;
    if (sound.enabled) sound.playClick();
    return sound.enabled;
  }

  public triggerEnemyRaid() {
    this.waveCount++;
    const eSpawn = gridToWorld(35, 13);
    const playerBase = this.buildings.find((b) => b.team === 'player' && b.id === 'conyard') || this.buildings.find((b) => b.team === 'player');
    if (!playerBase) return;

    const squad: UnitId[] = ['rifle', 'rifle', 'rocket', 'tank'];
    if (this.waveCount >= 2) squad.push('tank');
    if (this.waveCount >= 3) squad.push('heavy_tank', 'rocket');

    squad.forEach((uid, idx) => {
      const ox = (idx % 3 - 1) * 2.6;
      const oz = Math.floor(idx / 3) * 2.6;
      const unit = this.spawnUnit(uid, 'enemy', eSpawn.x + ox, eSpawn.z + oz);
      // Route neatly across the bridge straight toward player base!
      unit.waypoints = [
        new THREE.Vector3(this.terrain.bridgeCenter.x + (idx % 2 === 0 ? -1.5 : 1.5), 0, this.terrain.bridgeCenter.z),
        new THREE.Vector3(playerBase.wx + (Math.random() - 0.5) * 10, 0, playerBase.wz + (Math.random() - 0.5) * 10),
      ];
    });

    sound.playBuildReady();
    this.onEvaMessage(`WARNING: ENEMY RAID WAVE #${this.waveCount} CROSSING THE BRIDGE!`, 'warn');
  }

  // ==================== PLACEMENT GHOST ====================

  private startPlacementMode(id: BuildingId) {
    this.clearPlacementGhost();
    this.activeTool = 'place';
    this.placingId = id;

    const def = BUILDINGS[id];
    const ghost = new THREE.Group();

    // Translucent 3D preview silhouette of the building
    const previewRig = createBuildingModel(id, 'player', this.mats);
    previewRig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        const m = (obj.material as THREE.Material).clone();
        m.transparent = true;
        m.opacity = 0.6;
        obj.material = m;
      }
    });
    ghost.add(previewRig.root);

    // Classic Red Alert bright green / red per-cell placement grid tiles!
    this.placementGridTiles = [];
    const tileGeo = new THREE.PlaneGeometry(CELL_SIZE - 0.14, CELL_SIZE - 0.14);
    tileGeo.rotateX(-Math.PI / 2);
    for (let dz = 0; dz < def.depth; dz++) {
      for (let dx = 0; dx < def.width; dx++) {
        const tileMat = new THREE.MeshBasicMaterial({
          color: 0x39ff5a,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        });
        const tile = new THREE.Mesh(tileGeo, tileMat);
        tile.position.set(
          (dx - (def.width - 1) * 0.5) * CELL_SIZE,
          0.18,
          (dz - (def.depth - 1) * 0.5) * CELL_SIZE
        );
        ghost.add(tile);
        this.placementGridTiles.push(tile);
      }
    }

    this.placementGhost = ghost;
    this.scene.add(ghost);
    this.emitHud();
  }

  private clearPlacementGhost() {
    if (this.placementGhost) {
      this.scene.remove(this.placementGhost);
      this.placementGhost = null;
      this.placementGridTiles = [];
    }
  }

  private updatePlacementGhostFromRay() {
    if (!this.placementGhost || !this.placingId) return;
    const hit = this.raycastGround();
    if (!hit) return;

    const def = BUILDINGS[this.placingId];
    const gx = Math.floor((hit.x + HALF_WORLD) / CELL_SIZE - (def.width - 1) * 0.5);
    const gz = Math.floor((hit.z + HALF_WORLD) / CELL_SIZE - (def.depth - 1) * 0.5);

    const { x, z } = gridToWorld(gx, gz, def.width, def.depth);
    this.placementGhost.position.set(x, 0, z);

    // Check build radius against existing player buildings
    const cx = gx + def.width * 0.5;
    const cz = gz + def.depth * 0.5;
    const inRadius = this.buildings.some((b) => {
      if (b.team !== 'player') return false;
      const bd = BUILDINGS[b.id];
      const bx = b.gx + bd.width * 0.5;
      const bz = b.gz + bd.depth * 0.5;
      return Math.hypot(cx - bx, cz - bz) <= BUILD_RADIUS_CELLS;
    });

    let allValid = inRadius;
    let idx = 0;
    for (let dz = 0; dz < def.depth; dz++) {
      for (let dx = 0; dx < def.width; dx++) {
        const cellOk = inRadius && this.terrain.isCellBuildable(gx + dx, gz + dz) && !this.isUnitBlockingCell(gx + dx, gz + dz);
        if (!cellOk) allValid = false;
        const tile = this.placementGridTiles[idx++];
        if (tile) {
          (tile.material as THREE.MeshBasicMaterial).color.setHex(cellOk ? 0x39ff5a : 0xff2f28);
        }
      }
    }

    this.ghostGridPos = { gx, gz, valid: allValid };
  }

  private isUnitBlockingCell(gx: number, gz: number): boolean {
    const { x, z } = gridToWorld(gx, gz);
    const r = CELL_SIZE * 0.58;
    for (const u of this.units) {
      if (Math.abs(u.x - x) < r && Math.abs(u.z - z) < r) return true;
    }
    return false;
  }

  private confirmPlacement() {
    if (!this.placingId) return;
    this.updatePlacementGhostFromRay();
    if (!this.ghostGridPos.valid) {
      sound.playError();
      this.onEvaMessage('CANNOT DEPLOY HERE — PLACE ON CLEAR GROUND NEAR YOUR BASE', 'warn');
      return;
    }

    const id = this.placingId;
    const def = BUILDINGS[id];
    const placed = this.spawnBuilding(id, 'player', this.ghostGridPos.gx, this.ghostGridPos.gz, false);
    sound.playPlaceBuilding();
    this.effects.spawnDust(placed.wx, placed.wz, 14, def.width * 1.4);

    // Consume queue
    this.buildQueue = { buildingId: null, progress: 0, ready: false };
    this.clearTool();

    if (id === 'barracks') {
      this.onEvaMessage('SAKURA DOJO ONLINE — CLICK RIFLE GIRL OR MIKO RKT TO DEPLOY ANIME SQUADS!', 'good');
    } else if (id === 'warfactory') {
      this.onEvaMessage('ARMOR HANGAR ONLINE — CLICK MED TANK TO ROLL OUT ANIME ARMOR!', 'good');
    } else if (id === 'refinery') {
      this.onEvaMessage('CRYSTAL PAVILION ONLINE — KITSUNE CARRIER DEPLOYED TO SPIRIT CRYSTALS!', 'good');
    } else {
      this.onEvaMessage(`${def.name.toUpperCase()} DEPLOYED`, 'good');
    }
    this.emitHud();
  }

  // ==================== POWER & PREREQUISITES ====================

  private getPowerStats() {
    let produced = 0;
    let consumed = 0;
    for (const b of this.buildings) {
      if (b.team !== 'player') continue;
      const p = BUILDINGS[b.id].power;
      if (p > 0) produced += p;
      else consumed += -p;
    }
    return { produced, consumed, lowPower: consumed > produced };
  }

  private hasPrerequisites(reqs?: BuildingId[]): boolean {
    if (!reqs || reqs.length === 0) return true;
    return reqs.every((req) => this.buildings.some((b) => b.team === 'player' && b.id === req));
  }

  // ==================== UPDATE LOOP ====================

  private loop = (now: number) => {
    this.animFrameId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.updateCameraInput(dt);
    this.updateProduction(dt);
    this.updateBuildings(dt);
    this.updateUnits(dt);
    this.terrain.update(dt);
    this.effects.update(dt);
    this.orientHealthBars();

    // Render active camera
    this.renderer.render(this.scene, this.fpsMode ? this.fpsCamera : this.rtsCamera);

    // FPS counter & periodic UI / minimap updates
    this.frameCount++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.4) {
      this.currentFps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud();
    }

    this.minimapTimer += dt;
    this.radarSweepAngle = (this.radarSweepAngle + dt * 1.9) % (Math.PI * 2);
    if (this.minimapTimer >= 0.06) {
      this.minimapTimer = 0;
      this.drawMinimap();
    }
  };

  private updateCameraInput(dt: number) {
    if (this.fpsMode) {
      // First-person walk around base!
      const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 16 : 9.5) * dt;
      const fwd = new THREE.Vector3(-Math.sin(this.fpsYaw), 0, -Math.cos(this.fpsYaw));
      const right = new THREE.Vector3(Math.cos(this.fpsYaw), 0, -Math.sin(this.fpsYaw));
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.fpsPos.addScaledVector(fwd, speed);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.fpsPos.addScaledVector(fwd, -speed);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.fpsPos.addScaledVector(right, speed);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.fpsPos.addScaledVector(right, -speed);
      this.fpsPos.x = THREE.MathUtils.clamp(this.fpsPos.x, -HALF_WORLD + 4, HALF_WORLD - 4);
      this.fpsPos.z = THREE.MathUtils.clamp(this.fpsPos.z, -HALF_WORLD + 4, HALF_WORLD - 4);
      this.fpsPos.y = 2.15;

      this.fpsCamera.position.copy(this.fpsPos);
      const euler = new THREE.Euler(this.fpsPitch, this.fpsYaw, 0, 'YXZ');
      this.fpsCamera.quaternion.setFromEuler(euler);

      // Keep crisp shadows centered near FPS player
      this.sunLight.position.set(this.fpsPos.x + 36, 62, this.fpsPos.z + 24);
      this.sunLight.target.position.set(this.fpsPos.x, 0, this.fpsPos.z);
      return;
    }

    // RTS Camera keyboard pan
    const panSpeed = this.camZoom * 1.65 * dt;
    let dx = 0;
    let dz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;

    if (dx !== 0 || dz !== 0) {
      const len = Math.hypot(dx, dz);
      this.camTarget.x += (dx / len) * panSpeed;
      this.camTarget.z += (dz / len) * panSpeed;
      this.clampCamTarget();
      this.updateCameraTransform();
      if (this.activeTool === 'place') this.updatePlacementGhostFromRay();
    }
  }

  private clampCamTarget() {
    const limit = HALF_WORLD - 6;
    this.camTarget.x = THREE.MathUtils.clamp(this.camTarget.x, -limit, limit);
    this.camTarget.z = THREE.MathUtils.clamp(this.camTarget.z, -limit, limit);
  }

  private updateCameraTransform() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const aspect = w / h;

    this.rtsCamera.left = -this.camZoom * aspect;
    this.rtsCamera.right = this.camZoom * aspect;
    this.rtsCamera.top = this.camZoom;
    this.rtsCamera.bottom = -this.camZoom;
    this.rtsCamera.updateProjectionMatrix();

    // Screen-aligned RA95 Bird's-Eye overhead angle (no diagonal rotation!)
    this.rtsCamera.position.set(this.camTarget.x, 54, this.camTarget.z + 36);
    this.rtsCamera.lookAt(this.camTarget.x, 0, this.camTarget.z);

    // Track sun shadow frustum smoothly with camera center
    this.sunLight.position.set(this.camTarget.x + 42, 70, this.camTarget.z + 28);
    this.sunLight.target.position.set(this.camTarget.x, 0, this.camTarget.z);
  }

  private updateProduction(dt: number) {
    const { lowPower } = this.getPowerStats();
    const speedMult = lowPower ? 0.5 : 1.0;

    // 1. Building construction progress
    if (this.buildQueue.buildingId && !this.buildQueue.ready) {
      const def = BUILDINGS[this.buildQueue.buildingId];
      this.buildQueue.progress += (dt * speedMult) / def.buildTime;
      if (this.buildQueue.progress >= 1) {
        this.buildQueue.progress = 1;
        this.buildQueue.ready = true;
        sound.playBuildReady();
        this.onEvaMessage(`${def.name.toUpperCase()} READY — CLICK ON THE MAP TO DEPLOY`, 'good');
        // Automatically arm placement cursor if player isn't using another tool
        if (this.activeTool === 'none' && !this.fpsMode) {
          this.startPlacementMode(this.buildQueue.buildingId);
        }
      }
    }

    // 2. Unit training & vehicle production (Barracks & War Factory)
    for (const producer of ['barracks', 'warfactory'] as const) {
      const q = this.unitQueue[producer];
      if (!q.unitId) continue;

      const building = this.buildings.find((b) => b.team === 'player' && b.id === producer && b.unfoldProgress >= 0.99);
      if (!building) {
        // Producer destroyed — refund
        this.credits += UNITS[q.unitId].cost;
        for (const rem of q.queued) this.credits += UNITS[rem].cost;
        q.unitId = null;
        q.queued = [];
        q.progress = 0;
        continue;
      }

      const def = UNITS[q.unitId];
      q.progress += (dt * speedMult) / def.trainTime;
      if (q.progress >= 1) {
        // Deploy unit right out of the Barracks doorway or War Factory bay!
        this.deployUnitFromBuilding(q.unitId, building);
        sound.playUnitReady();
        this.onEvaMessage(`${def.name.toUpperCase()} DEPLOYED`, 'good');
        q.unitId = q.queued.shift() ?? null;
        q.progress = 0;
      }
    }
  }

  private deployUnitFromBuilding(unitId: UnitId, producer: BuildingEntity) {
    const spawnPos = producer.rig.spawnLocalOffset.clone().add(new THREE.Vector3(producer.wx, 0, producer.wz));
    const exitPos = producer.rig.exitLocalOffset.clone().add(new THREE.Vector3(producer.wx, 0, producer.wz));

    const unit = this.spawnUnit(unitId, producer.team, spawnPos.x, spawnPos.z);

    if (producer.id === 'warfactory') {
      // Slide open the War Factory bay doors as the tank rolls out!
      producer.doorOpenTimer = 2.6;
      this.effects.spawnDust(exitPos.x, exitPos.z - 1.5, 6, 1.4);
    }

    // Spread rally arrival slightly so freshly deployed squads line up neatly
    const spreadAngle = (this.nextUid * 2.39996) % (Math.PI * 2);
    const spreadRad = 1.6 + (this.nextUid % 4) * 0.9;
    const finalDest = producer.rallyPoint
      ? new THREE.Vector3(
          producer.rallyPoint.x + Math.cos(spreadAngle) * spreadRad,
          0,
          producer.rallyPoint.z + Math.sin(spreadAngle) * spreadRad
        )
      : new THREE.Vector3(
          exitPos.x + Math.cos(spreadAngle) * spreadRad,
          0,
          exitPos.z + 1.5 + Math.sin(spreadAngle) * (spreadRad * 0.7)
        );

    if (unitId === 'harvester') {
      unit.harvesterState = 'seek_ore';
      unit.waypoints = [exitPos];
    } else {
      unit.waypoints = [exitPos, finalDest];
    }
  }

  private updateBuildings(dt: number) {
    const { lowPower } = this.getPowerStats();
    const t = performance.now() * 0.001;

    for (let i = this.buildings.length - 1; i >= 0; i--) {
      const b = this.buildings[i];

      // Mechanical unfold animation on newly placed buildings
      if (b.unfoldProgress < 1) {
        b.unfoldProgress = Math.min(1, b.unfoldProgress + dt * 1.75);
        const ease = 1 - Math.pow(1 - b.unfoldProgress, 3);
        b.rig.bodyGroup.scale.set(1, 0.06 + 0.94 * ease, 1);
      }

      // Animated building parts
      if (b.rig.cranePivot) {
        b.rig.cranePivot.rotation.y = Math.sin(t * 0.45 + b.uid) * 0.65;
      }
      if (b.rig.radarDish && !(b.team === 'player' && lowPower)) {
        b.rig.radarDish.rotation.y += dt * 1.4;
      }
      if (b.rig.flagMesh) {
        b.rig.flagMesh.rotation.y = Math.sin(t * 4.2 + b.uid) * 0.25;
      }
      if (b.rig.beacon && 'emissiveIntensity' in b.rig.beacon.material) {
        const blink = Math.sin(t * 5 + b.uid) > 0 ? 1.8 : 0.25;
        (b.rig.beacon.material as THREE.MeshToonMaterial).emissiveIntensity = blink;
      }
      if (b.rig.doorLeft && b.rig.doorRight) {
        if (b.doorOpenTimer > 0) b.doorOpenTimer = Math.max(0, b.doorOpenTimer - dt);
        const openT = b.doorOpenTimer > 0 ? 1 : 0;
        const targetOffset = openT ? 2.15 : 1.01;
        b.rig.doorLeft.position.x = THREE.MathUtils.lerp(b.rig.doorLeft.position.x, -targetOffset, dt * 6);
        b.rig.doorRight.position.x = THREE.MathUtils.lerp(b.rig.doorRight.position.x, targetOffset, dt * 6);
      }

      // Repairing over time
      if (b.repairing) {
        if (b.hp >= b.maxHp || this.credits <= 0) {
          b.repairing = false;
        } else {
          const heal = dt * 55;
          const cost = dt * 18;
          this.credits = Math.max(0, this.credits - cost);
          b.hp = Math.min(b.maxHp, b.hp + heal);
        }
      }

      // Automated Defenses (Gun Turret & Tesla Coil)
      const def = BUILDINGS[b.id];
      if ((b.id === 'turret' || b.id === 'tesla') && b.unfoldProgress >= 1 && def.range && def.damage && def.fireRate) {
        const powered = b.team === 'enemy' || !lowPower || b.id === 'turret';
        if (b.rig.teslaOrb) {
          const mat = b.rig.teslaOrb.material as THREE.MeshStandardMaterial;
          mat.emissiveIntensity = powered ? 1.1 + Math.sin(t * 7 + b.uid) * 0.45 : 0.08;
        }
        if (powered) {
          b.fireCooldown = Math.max(0, b.fireCooldown - dt);
          const target = this.findNearestEnemyUnit(b.wx, b.wz, b.team, def.range);
          if (target) {
            const aimAngle = Math.atan2(target.x - b.wx, target.z - b.wz);
            if (b.rig.turretPivot) {
              b.rig.turretPivot.rotation.y = lerpAngle(b.rig.turretPivot.rotation.y, aimAngle, dt * 8);
            }
            if (b.fireCooldown <= 0) {
              b.fireCooldown = def.fireRate;
              const muzzle = new THREE.Vector3();
              if (b.rig.muzzlePoint) b.rig.muzzlePoint.getWorldPosition(muzzle);
              else muzzle.set(b.wx, 2.5, b.wz);

              if (b.id === 'tesla') {
                const end = new THREE.Vector3(target.x, 0.9, target.z);
                this.effects.spawnTeslaBolt(muzzle, end);
                sound.playTesla();
                this.damageUnit(target, def.damage);
              } else {
                this.effects.spawnMuzzleFlash(muzzle.x, muzzle.y, muzzle.z, 0.85);
                sound.playCannon(false);
                this.effects.spawnProjectile(muzzle.x, muzzle.y, muzzle.z, target.x, 0.8, target.z, 'shell', () => {
                  this.damageUnit(target, def.damage!);
                });
              }
            }
          }
        }
      }

      this.updateHealthBar(b.hpBar, b.hp, b.maxHp, b.selected);
    }
  }

  private updateUnits(dt: number) {
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const def = UNITS[u.id];
      u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      // Barrel recoil recovery
      if (u.recoil > 0 && u.rig.barrel) {
        u.recoil = Math.max(0, u.recoil - dt * 2.8);
        u.rig.barrel.position.z = -u.recoil * 0.45;
      }

      // Harvester autonomous economy AI
      if (u.id === 'harvester') {
        this.updateHarvester(u, dt);
      } else {
        this.updateCombatUnit(u, def, dt);
      }

      // Soft separation from overlapping friendly/enemy units
      let sepX = 0;
      let sepZ = 0;
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const o = this.units[j];
        const minDist = def.radius + UNITS[o.id].radius + 0.15;
        const dx = u.x - o.x;
        const dz = u.z - o.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const push = ((minDist - d) / minDist) * 4.5;
          sepX += (dx / d) * push;
          sepZ += (dz / d) * push;
        }
      }

      // Apply movement & terrain collision
      const nextX = THREE.MathUtils.clamp(u.x + (u.vx + sepX) * dt, -HALF_WORLD + 2.5, HALF_WORLD - 2.5);
      const nextZ = THREE.MathUtils.clamp(u.z + (u.vz + sepZ) * dt, -HALF_WORLD + 2.5, HALF_WORLD - 2.5);
      const cellNext = worldToGrid(nextX, nextZ);

      // Allow units exiting their own War Factory / Barracks pad to drive out cleanly
      const currentlyOnBlocked = !this.terrain.isCellWalkable(worldToGrid(u.x, u.z).gx, worldToGrid(u.x, u.z).gz);
      if (this.terrain.isCellWalkable(cellNext.gx, cellNext.gz) || currentlyOnBlocked) {
        u.x = nextX;
        u.z = nextZ;
      } else {
        // Slide along X or Z axis around obstacles
        const cellX = worldToGrid(nextX, u.z);
        const cellZ = worldToGrid(u.x, nextZ);
        if (this.terrain.isCellWalkable(cellX.gx, cellX.gz)) u.x = nextX;
        else if (this.terrain.isCellWalkable(cellZ.gx, cellZ.gz)) u.z = nextZ;
      }

      // Sync 3D transform & infantry walking stride
      u.rig.root.position.set(u.x, 0, u.z);
      const speed = Math.hypot(u.vx, u.vz);
      if (speed > 0.35) {
        const moveAngle = Math.atan2(u.vx, u.vz);
        u.facing = lerpAngle(u.facing, moveAngle, dt * (def.isInfantry ? 14 : 7));
        u.walkPhase += dt * 11;
      }
      u.rig.hull.rotation.y = u.facing;
      if (u.rig.turret) {
        u.rig.turret.rotation.y = u.turretFacing - u.facing;
      }
      if (u.vrmRig) {
        u.aimTimer = Math.max(0, u.aimTimer - dt);
        animateVrmHeroine(u.vrmRig, u.walkPhase, speed, u.aimTimer > 0, performance.now() * 0.001 + u.uid);
        u.rig.hull.rotation.z = 0;
        u.rig.hull.position.y = 0;
      } else {
        if (u.rig.leftLeg && u.rig.rightLeg) {
          const swing = speed > 0.35 ? Math.sin(u.walkPhase) * 0.56 : 0;
          u.rig.leftLeg.rotation.x = swing;
          u.rig.rightLeg.rotation.x = -swing;
          u.rig.hull.rotation.z = speed > 0.35 ? Math.sin(u.walkPhase) * 0.055 : 0;
          u.rig.hull.position.y =
            speed > 0.35
              ? Math.abs(Math.sin(u.walkPhase)) * 0.07
              : Math.sin(performance.now() * 0.0026 + u.uid) * 0.02;
        }
        if (u.rig.hairLeft) {
          const runBounce = speed > 0.35 ? Math.abs(Math.sin(u.walkPhase)) * 0.28 : 0;
          const breeze = Math.sin(performance.now() * 0.003 + u.uid) * 0.08;
          u.rig.hairLeft.rotation.x = 0.12 + runBounce;
          u.rig.hairLeft.rotation.z = breeze;
        }
        if (u.rig.hairRight) {
          const runBounce = speed > 0.35 ? Math.abs(Math.cos(u.walkPhase)) * 0.28 : 0;
          const breeze = Math.sin(performance.now() * 0.003 + u.uid + 1.1) * 0.08;
          u.rig.hairRight.rotation.x = 0.12 + runBounce;
          u.rig.hairRight.rotation.z = -breeze;
        }
      }

      this.updateHealthBar(u.hpBar, u.hp, u.maxHp, u.selected);
    }
  }

  private updateCombatUnit(u: UnitEntity, def: (typeof UNITS)[UnitId], dt: number) {
    u.vx = 0;
    u.vz = 0;

    // Resolve explicit or auto-acquired enemy target
    let targetU = u.targetEnemyUid ? this.units.find((e) => e.uid === u.targetEnemyUid && e.team !== u.team) : undefined;
    let targetB = u.targetBuildingUid ? this.buildings.find((b) => b.uid === u.targetBuildingUid && b.team !== u.team) : undefined;

    if (!targetU && !targetB) {
      u.targetEnemyUid = null;
      u.targetBuildingUid = null;
      // Auto-acquire nearby enemies when idle or within close aggro radius
      const aggroRange = u.waypoints.length === 0 ? def.range + 6.5 : def.range;
      targetU = this.findNearestEnemyUnit(u.x, u.z, u.team, aggroRange);
      if (!targetU && u.waypoints.length === 0) {
        targetB = this.findNearestEnemyBuilding(u.x, u.z, u.team, def.range + 5);
      }
    }

    const tx = targetU ? targetU.x : targetB ? targetB.wx : null;
    const tz = targetU ? targetU.z : targetB ? targetB.wz : null;
    const targetDist = tx !== null && tz !== null ? Math.hypot(tx - u.x, tz - u.z) : Infinity;

    // Follow waypoints if moving (or chase explicit target if out of range)
    if (u.waypoints.length > 0) {
      const wp = u.waypoints[0];
      const dx = wp.x - u.x;
      const dz = wp.z - u.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.9) {
        u.waypoints.shift();
      } else {
        u.vx = (dx / dist) * def.speed;
        u.vz = (dz / dist) * def.speed;
      }
    } else if (tx !== null && tz !== null && targetDist > def.range * 0.92 && (u.targetEnemyUid || u.targetBuildingUid)) {
      const dx = tx - u.x;
      const dz = tz - u.z;
      u.vx = (dx / targetDist) * def.speed;
      u.vz = (dz / targetDist) * def.speed;
    }

    // Aim & Fire when target is in weapon range!
    if (tx !== null && tz !== null && targetDist <= def.range + (targetB ? 2.5 : 0)) {
      const aimAngle = Math.atan2(tx - u.x, tz - u.z);
      if (u.rig.turret) {
        u.turretFacing = lerpAngle(u.turretFacing, aimAngle, dt * 9);
      } else {
        u.facing = lerpAngle(u.facing, aimAngle, dt * 12);
      }

      if (u.fireCooldown <= 0 && def.projectileType !== 'none') {
        u.fireCooldown = def.fireRate;
        u.recoil = 1;
        u.aimTimer = 0.85;
        const rot = u.rig.turret ? u.turretFacing : u.facing;
        const mOff = u.rig.muzzleOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
        const mx = u.x + mOff.x;
        const my = mOff.y;
        const mz = u.z + mOff.z;

        this.effects.spawnMuzzleFlash(mx, my, mz, def.isInfantry ? 0.5 : 0.95);
        if (def.projectileType === 'bullet') sound.playRifle();
        else if (def.projectileType === 'rocket') sound.playRocket();
        else sound.playCannon(def.projectileType === 'heavy_shell');

        const capturedU = targetU;
        const capturedB = targetB;
        this.effects.spawnProjectile(mx, my, mz, tx, 0.85, tz, def.projectileType, () => {
          if (capturedU) this.damageUnit(capturedU, def.damage);
          else if (capturedB) this.damageBuilding(capturedB, def.damage);
        });
      }
    } else if (u.rig.turret) {
      u.turretFacing = lerpAngle(u.turretFacing, u.facing, dt * 4);
    }
  }

  private updateHarvester(u: UnitEntity, dt: number) {
    u.vx = 0;
    u.vz = 0;
    const def = UNITS.harvester;

    // Update visible golden ore load inside truck hopper
    if (u.rig.oreLoadMesh) {
      const fill = Math.max(0.01, (u.oreCargo || 0) / 450);
      u.rig.oreLoadMesh.scale.y = fill * 0.95;
    }

    // Drive out initial exit waypoint first
    if (u.waypoints.length > 0) {
      const wp = u.waypoints[0];
      const dx = wp.x - u.x;
      const dz = wp.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.2) u.waypoints.shift();
      else {
        u.vx = (dx / d) * def.speed;
        u.vz = (dz / d) * def.speed;
        return;
      }
    }

    const refinery =
      this.buildings.find((b) => b.uid === u.homeRefineryUid && b.team === u.team) ||
      this.buildings.find((b) => b.id === 'refinery' && b.team === u.team);
    if (!refinery) return;
    u.homeRefineryUid = refinery.uid;

    if (u.harvesterState === 'seek_ore') {
      if (!u.targetOre || u.targetOre.amount < 25) {
        // Pick nearest ore patch with ore remaining
        let best: OrePatch | null = null;
        let bestD = Infinity;
        for (const p of this.terrain.orePatches) {
          if (p.amount < 25) continue;
          const d = Math.hypot(p.wx - u.x, p.wz - u.z);
          if (d < bestD) {
            bestD = d;
            best = p;
          }
        }
        u.targetOre = best;
      }
      if (!u.targetOre) return;
      const dx = u.targetOre.wx - u.x;
      const dz = u.targetOre.wz - u.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.8) {
        u.harvesterState = 'mining';
        u.mineTimer = 0;
      } else {
        u.vx = (dx / d) * def.speed;
        u.vz = (dz / d) * def.speed;
      }
    } else if (u.harvesterState === 'mining') {
      if (!u.targetOre || u.targetOre.amount <= 0) {
        u.harvesterState = (u.oreCargo || 0) >= 200 ? 'return_refinery' : 'seek_ore';
        return;
      }
      u.mineTimer = (u.mineTimer || 0) + dt;
      const taken = Math.min(u.targetOre.amount, dt * 115);
      u.targetOre.amount -= taken;
      u.oreCargo = (u.oreCargo || 0) + taken;
      if (u.mineTimer > 0.35) {
        u.mineTimer = 0;
        this.terrain.updateOreVisual(u.targetOre);
        this.effects.spawnOreSpark(u.x, 0.8, u.z);
      }
      if ((u.oreCargo || 0) >= 450) {
        u.oreCargo = 450;
        u.harvesterState = 'return_refinery';
      }
    } else if (u.harvesterState === 'return_refinery') {
      const dock = refinery.rig.spawnLocalOffset.clone().add(new THREE.Vector3(refinery.wx, 0, refinery.wz));
      const dx = dock.x - u.x;
      const dz = dock.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.2) {
        u.harvesterState = 'unloading';
        u.mineTimer = 0;
      } else {
        u.vx = (dx / d) * def.speed;
        u.vz = (dz / d) * def.speed;
      }
    } else if (u.harvesterState === 'unloading') {
      u.mineTimer = (u.mineTimer || 0) + dt;
      if (u.mineTimer >= 0.9) {
        const gain = Math.round(u.oreCargo || 0);
        if (gain > 0) {
          this.credits += gain;
          sound.playCredits();
          this.effects.spawnOreSpark(refinery.wx + 1.6, 1.4, refinery.wz);
        }
        u.oreCargo = 0;
        u.harvesterState = 'seek_ore';
      }
    }
  }

  private damageUnit(target: UnitEntity, amount: number) {
    const idx = this.units.indexOf(target);
    if (idx === -1) return;
    target.hp -= amount;
    if (target.hp <= 0) {
      const isBig = !UNITS[target.id].isInfantry;
      this.effects.spawnExplosion(target.x, 0.6, target.z, isBig ? 1.4 : 0.7);
      sound.playExplosion(isBig);
      this.scene.remove(target.rig.root);
      this.units.splice(idx, 1);
      // Small combat bounty for destroying enemy units!
      if (target.team === 'enemy') {
        this.credits += isBig ? 150 : 40;
      }
    }
  }

  private damageBuilding(target: BuildingEntity, amount: number) {
    const idx = this.buildings.indexOf(target);
    if (idx === -1) return;
    target.hp -= amount;
    if (target.hp <= 0) {
      const def = BUILDINGS[target.id];
      this.terrain.setBuildingFootprint(target.gx, target.gz, def.width, def.depth, false);
      this.effects.spawnExplosion(target.wx, 1.2, target.wz, 2.2);
      sound.playExplosion(true);
      this.scene.remove(target.rig.root);
      this.buildings.splice(idx, 1);
      if (target.team === 'enemy') {
        this.credits += 300;
        this.onEvaMessage(`ENEMY ${def.name.toUpperCase()} DESTROYED! (+$300)`, 'good');
      } else {
        this.onEvaMessage(`OUR ${def.name.toUpperCase()} WAS DESTROYED!`, 'warn');
      }
      this.emitHud();
    }
  }

  private findNearestEnemyUnit(wx: number, wz: number, myTeam: Team, maxRange: number): UnitEntity | undefined {
    let best: UnitEntity | undefined;
    let bestD = maxRange;
    for (const u of this.units) {
      if (u.team === myTeam) continue;
      const d = Math.hypot(u.x - wx, u.z - wz);
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }

  private findNearestEnemyBuilding(wx: number, wz: number, myTeam: Team, maxRange: number): BuildingEntity | undefined {
    let best: BuildingEntity | undefined;
    let bestD = maxRange;
    for (const b of this.buildings) {
      if (b.team === myTeam) continue;
      const d = Math.hypot(b.wx - wx, b.wz - wz);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  private orientHealthBars() {
    const cam = this.fpsMode ? this.fpsCamera : this.rtsCamera;
    for (const b of this.buildings) {
      if (b.hpBar.group.visible) b.hpBar.group.quaternion.copy(cam.quaternion);
    }
    for (const u of this.units) {
      if (u.hpBar.group.visible) u.hpBar.group.quaternion.copy(cam.quaternion);
    }
  }

  // ==================== INPUT & SELECTION ====================

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    // Minimap click / drag to pan camera
    this.minimapCanvas.addEventListener('mousedown', (e) => {
      if (this.fpsMode) return;
      this.isDraggingMinimap = true;
      this.panFromMinimapEvent(e);
    });
    window.addEventListener('mousemove', (e) => {
      if (this.isDraggingMinimap) this.panFromMinimapEvent(e);
    });
    window.addEventListener('mouseup', () => {
      this.isDraggingMinimap = false;
    });
  }

  private handleResize = () => {
    const parent = this.canvas.parentElement!;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    this.renderer.setSize(w, h, false);
    this.fpsCamera.aspect = w / Math.max(1, h);
    this.fpsCamera.updateProjectionMatrix();
    this.updateCameraTransform();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (e.code === 'KeyV') {
      this.toggleFpsMode();
    } else if (e.code === 'Escape') {
      if (this.fpsMode) this.toggleFpsMode();
      else if (this.activeTool !== 'none') this.clearTool();
      else this.clearSelection();
    } else if (!this.fpsMode) {
      if (e.code === 'KeyH') this.centerOnBase();
      else if (e.code === 'KeyR') this.setTool('repair');
      else if (e.code === 'KeyX') this.setTool('sell');
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.fpsMode) {
      if (!this.pointerLocked) {
        this.canvas.requestPointerLock?.();
      }
      return;
    }

    this.updateMouseNdc(e);

    if (e.button === 1) {
      // Middle mouse drag pan
      this.isPanningMouse = true;
      this.panLast = { x: e.clientX, y: e.clientY };
      return;
    }

    if (e.button === 2) {
      // Right-click: cancel tool OR issue Move / Attack / Rally order
      if (this.activeTool !== 'none') {
        this.clearTool();
        sound.playClick();
        return;
      }
      this.handleRightClickOrder();
      return;
    }

    if (e.button === 0) {
      if (this.activeTool === 'place') {
        this.confirmPlacement();
        return;
      }
      if (this.activeTool === 'sell' || this.activeTool === 'repair') {
        this.handleBuildingToolClick();
        return;
      }
      // Begin click / box selection
      this.isDraggingBox = true;
      const rect = this.canvas.getBoundingClientRect();
      this.dragStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.selectionBoxEl.style.display = 'none';
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.fpsMode) {
      if (this.pointerLocked) {
        this.fpsYaw -= e.movementX * 0.0024;
        this.fpsPitch = THREE.MathUtils.clamp(this.fpsPitch - e.movementY * 0.0022, -0.75, 0.75);
      }
      return;
    }

    if (this.isPanningMouse) {
      const dx = e.clientX - this.panLast.x;
      const dy = e.clientY - this.panLast.y;
      this.panLast = { x: e.clientX, y: e.clientY };
      const scale = (this.camZoom * 2) / Math.max(1, this.canvas.clientHeight);
      this.camTarget.x -= dx * scale;
      this.camTarget.z -= dy * scale * 1.2;
      this.clampCamTarget();
      this.updateCameraTransform();
      return;
    }

    this.updateMouseNdc(e);
    if (this.activeTool === 'place') {
      this.updatePlacementGhostFromRay();
    }

    if (this.isDraggingBox) {
      const rect = this.canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const dx = cx - this.dragStart.x;
      const dy = cy - this.dragStart.y;
      if (Math.hypot(dx, dy) > 7) {
        this.selectionBoxEl.style.display = 'block';
        this.selectionBoxEl.style.left = `${Math.min(this.dragStart.x, cx)}px`;
        this.selectionBoxEl.style.top = `${Math.min(this.dragStart.y, cy)}px`;
        this.selectionBoxEl.style.width = `${Math.abs(dx)}px`;
        this.selectionBoxEl.style.height = `${Math.abs(dy)}px`;
      }
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 1) this.isPanningMouse = false;
    if (e.button === 0 && this.isDraggingBox) {
      this.isDraggingBox = false;
      this.selectionBoxEl.style.display = 'none';
      const rect = this.canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      if (Math.hypot(cx - this.dragStart.x, cy - this.dragStart.y) > 8) {
        this.selectUnitsInScreenRect(
          Math.min(this.dragStart.x, cx),
          Math.min(this.dragStart.y, cy),
          Math.max(this.dragStart.x, cx),
          Math.max(this.dragStart.y, cy)
        );
      } else {
        this.selectEntityAtClick();
      }
    }
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.fpsMode) return;
    e.preventDefault();
    this.camZoom = THREE.MathUtils.clamp(this.camZoom + Math.sign(e.deltaY) * 2.4, 12, 38);
    this.updateCameraTransform();
  };

  private updateMouseNdc(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastGround(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.mouseNdc, this.rtsCamera);
    const hits = this.raycaster.intersectObject(this.terrain.groundMesh, false);
    return hits.length > 0 ? hits[0].point : null;
  }

  private clearSelection() {
    for (const u of this.units) {
      u.selected = false;
      u.rig.selectionRing.visible = false;
    }
    for (const b of this.buildings) {
      b.selected = false;
      b.selectionBoxMesh.visible = false;
    }
    this.emitHud();
  }

  private selectUnitsInScreenRect(x0: number, y0: number, x1: number, y1: number) {
    this.clearSelection();
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const proj = new THREE.Vector3();
    let count = 0;

    for (const u of this.units) {
      if (u.team !== 'player') continue;
      proj.set(u.x, 0.8, u.z).project(this.rtsCamera);
      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;
      if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) {
        u.selected = true;
        u.rig.selectionRing.visible = true;
        count++;
      }
    }
    if (count > 0) sound.playClick();
    this.emitHud();
  }

  private selectEntityAtClick() {
    const hit = this.raycastGround();
    if (!hit) return;
    this.clearSelection();

    // 1. Check player units near click
    let closestUnit: UnitEntity | null = null;
    let bestD = 2.0;
    for (const u of this.units) {
      if (u.team !== 'player') continue;
      const d = Math.hypot(u.x - hit.x, u.z - hit.z);
      if (d < bestD) {
        bestD = d;
        closestUnit = u;
      }
    }
    if (closestUnit) {
      closestUnit.selected = true;
      closestUnit.rig.selectionRing.visible = true;
      sound.playClick();
      this.emitHud();
      return;
    }

    // 2. Check player buildings
    for (const b of this.buildings) {
      if (b.team !== 'player') continue;
      const def = BUILDINGS[b.id];
      if (Math.abs(hit.x - b.wx) <= def.width * CELL_SIZE * 0.52 && Math.abs(hit.z - b.wz) <= def.depth * CELL_SIZE * 0.52) {
        b.selected = true;
        b.selectionBoxMesh.visible = true;
        sound.playClick();
        this.emitHud();
        return;
      }
    }
    this.emitHud();
  }

  private handleBuildingToolClick() {
    const hit = this.raycastGround();
    if (!hit) return;

    const target = this.buildings.find((b) => {
      if (b.team !== 'player') return false;
      const def = BUILDINGS[b.id];
      return Math.abs(hit.x - b.wx) <= def.width * CELL_SIZE * 0.52 && Math.abs(hit.z - b.wz) <= def.depth * CELL_SIZE * 0.52;
    });

    if (!target) {
      sound.playError();
      return;
    }

    if (this.activeTool === 'repair') {
      if (target.hp >= target.maxHp) {
        sound.playError();
        this.onEvaMessage('STRUCTURE ALREADY AT FULL INTEGRITY', 'info');
      } else {
        target.repairing = !target.repairing;
        sound.playClick();
        this.onEvaMessage(target.repairing ? `REPAIRING ${BUILDINGS[target.id].name.toUpperCase()}...` : 'REPAIR PAUSED', 'info');
      }
    } else if (this.activeTool === 'sell') {
      if (target.id === 'conyard') {
        sound.playError();
        this.onEvaMessage('CANNOT SELL CONSTRUCTION YARD', 'warn');
        return;
      }
      const def = BUILDINGS[target.id];
      const refund = Math.round(def.cost * 0.5);
      this.credits += refund;
      this.terrain.setBuildingFootprint(target.gx, target.gz, def.width, def.depth, false);
      this.effects.spawnDust(target.wx, target.wz, 10, 2.2);
      this.scene.remove(target.rig.root);
      this.buildings.splice(this.buildings.indexOf(target), 1);
      sound.playSell();
      this.onEvaMessage(`SOLD ${def.name.toUpperCase()} (+$${refund})`, 'good');
      this.clearTool();
    }
  }

  private handleRightClickOrder() {
    const hit = this.raycastGround();
    if (!hit) return;

    // Check if a producer building is selected -> set its Rally Point!
    const selBuilding = this.buildings.find((b) => b.selected && (b.id === 'barracks' || b.id === 'warfactory'));
    if (selBuilding) {
      selBuilding.rallyPoint = new THREE.Vector3(hit.x, 0, hit.z);
      this.effects.spawnOrderPing(hit.x, hit.z, false);
      sound.playOrderAck();
      this.onEvaMessage(`${BUILDINGS[selBuilding.id].name.toUpperCase()} RALLY POINT SET`, 'info');
      return;
    }

    const selectedUnits = this.units.filter((u) => u.selected && u.team === 'player');
    if (selectedUnits.length === 0) return;

    // Check if right-clicked an enemy unit or enemy building
    const enemyUnit = this.units.find((u) => u.team === 'enemy' && Math.hypot(u.x - hit.x, u.z - hit.z) < 2.3);
    const enemyBuilding = !enemyUnit
      ? this.buildings.find((b) => {
          if (b.team !== 'enemy') return false;
          const def = BUILDINGS[b.id];
          return Math.abs(hit.x - b.wx) <= def.width * CELL_SIZE * 0.6 && Math.abs(hit.z - b.wz) <= def.depth * CELL_SIZE * 0.6;
        })
      : undefined;

    if (enemyUnit || enemyBuilding) {
      const tx = enemyUnit ? enemyUnit.x : enemyBuilding!.wx;
      const tz = enemyUnit ? enemyUnit.z : enemyBuilding!.wz;
      this.effects.spawnOrderPing(tx, tz, true);
      sound.playOrderAck();
      for (const u of selectedUnits) {
        u.targetEnemyUid = enemyUnit ? enemyUnit.uid : null;
        u.targetBuildingUid = enemyBuilding ? enemyBuilding.uid : null;
        u.waypoints = this.buildSmartWaypoints(u.x, u.z, tx, tz);
      }
      return;
    }

    // Move order with neat grid formation spread!
    this.effects.spawnOrderPing(hit.x, hit.z, false);
    sound.playOrderAck();
    const cols = Math.ceil(Math.sqrt(selectedUnits.length));
    selectedUnits.forEach((u, idx) => {
      u.targetEnemyUid = null;
      u.targetBuildingUid = null;
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const spacing = UNITS[u.id].isInfantry ? 1.6 : 2.9;
      const ox = (col - (cols - 1) * 0.5) * spacing;
      const oz = (row - (Math.ceil(selectedUnits.length / cols) - 1) * 0.5) * spacing;
      u.waypoints = this.buildSmartWaypoints(u.x, u.z, hit.x + ox, hit.z + oz);
    });
  }

  // Automatically route units across the river bridge when crossing to the opposite bank!
  private buildSmartWaypoints(sx: number, sz: number, tx: number, tz: number): THREE.Vector3[] {
    const startSide = sz - this.terrain.riverCenterZ(sx);
    const endSide = tz - this.terrain.riverCenterZ(tx);
    const dest = new THREE.Vector3(
      THREE.MathUtils.clamp(tx, -HALF_WORLD + 3, HALF_WORLD - 3),
      0,
      THREE.MathUtils.clamp(tz, -HALF_WORLD + 3, HALF_WORLD - 3)
    );
    // If start and destination are on opposite sides of the river, insert bridge waypoints
    if (startSide * endSide < -12) {
      const bx = this.terrain.bridgeCenter.x;
      const bz = this.terrain.bridgeCenter.z;
      const southEntry = new THREE.Vector3(bx, 0, bz + 7.2);
      const northEntry = new THREE.Vector3(bx, 0, bz - 7.2);
      if (startSide > 0) {
        return [southEntry, northEntry, dest];
      } else {
        return [northEntry, southEntry, dest];
      }
    }
    return [dest];
  }

  // ==================== MINIMAP / TACTICAL RADAR ====================

  private panFromMinimapEvent(e: MouseEvent) {
    const rect = this.minimapCanvas.getBoundingClientRect();
    const u = THREE.MathUtils.clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const v = THREE.MathUtils.clamp((e.clientY - rect.top) / rect.height, 0, 1);
    this.camTarget.x = -HALF_WORLD + u * HALF_WORLD * 2;
    this.camTarget.z = -HALF_WORLD + v * HALF_WORLD * 2;
    this.clampCamTarget();
    this.updateCameraTransform();
  }

  private drawMinimap() {
    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    const { lowPower } = this.getPowerStats();

    ctx.drawImage(this.terrain.minimapBaseCanvas, 0, 0, W, H);

    // Slight retro tactical dark-green CRT tint when low power
    if (lowPower) {
      ctx.fillStyle = 'rgba(10, 20, 12, 0.58)';
      ctx.fillRect(0, 0, W, H);
    }

    const toMmX = (wx: number) => ((wx + HALF_WORLD) / (HALF_WORLD * 2)) * W;
    const toMmY = (wz: number) => ((wz + HALF_WORLD) / (HALF_WORLD * 2)) * H;

    const pColor = this.faction === 'sakura' ? '#ff5488' : '#3da2ff';
    const eColor = this.faction === 'sakura' ? '#6f5cff' : '#ff4769';

    // Draw buildings
    for (const b of this.buildings) {
      const def = BUILDINGS[b.id];
      const bw = Math.max(4, (def.width / GRID_SIZE) * W);
      const bh = Math.max(4, (def.depth / GRID_SIZE) * H);
      ctx.fillStyle = b.team === 'player' ? pColor : eColor;
      ctx.fillRect(toMmX(b.wx) - bw * 0.5, toMmY(b.wz) - bh * 0.5, bw, bh);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(toMmX(b.wx) - bw * 0.5, toMmY(b.wz) - bh * 0.5, bw, bh);
    }

    // Draw units
    for (const u of this.units) {
      ctx.fillStyle = u.selected ? '#63ff7c' : u.team === 'player' ? pColor : eColor;
      const sz = UNITS[u.id].isInfantry ? 2.5 : 3.6;
      ctx.fillRect(toMmX(u.x) - sz * 0.5, toMmY(u.z) - sz * 0.5, sz, sz);
    }

    // Radar sweep line if Radar Dome is built & powered
    const hasRadar = this.buildings.some((b) => b.team === 'player' && b.id === 'radar') && !lowPower;
    if (hasRadar) {
      ctx.save();
      ctx.strokeStyle = 'rgba(92, 255, 130, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W / 2, H / 2);
      ctx.lineTo(W / 2 + Math.cos(this.radarSweepAngle) * W * 0.72, H / 2 + Math.sin(this.radarSweepAngle) * H * 0.72);
      ctx.stroke();
      ctx.restore();
    }

    // White camera viewport rectangle
    if (!this.fpsMode) {
      const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
      const halfW = (this.camZoom * aspect / (HALF_WORLD * 2)) * W;
      const halfH = ((this.camZoom * 1.2) / (HALF_WORLD * 2)) * H;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(toMmX(this.camTarget.x) - halfW, toMmY(this.camTarget.z) - halfH, halfW * 2, halfH * 2);
    } else {
      // Player dot in FPS mode
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(toMmX(this.fpsPos.x), toMmY(this.fpsPos.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ==================== HUD SNAPSHOT ====================

  private emitHud() {
    const { produced, consumed, lowPower } = this.getPowerStats();
    const ownedBuildingTypes = new Set<BuildingId>();
    for (const b of this.buildings) {
      if (b.team === 'player') ownedBuildingTypes.add(b.id);
    }

    let selectedSummary: HudSnapshot['selectedSummary'] = null;
    const selUnits = this.units.filter((u) => u.selected);
    const selB = this.buildings.find((b) => b.selected);

    if (selUnits.length === 1) {
      const u = selUnits[0];
      const def = UNITS[u.id];
      const vrmLabel = u.vrmKey ? `${u.vrmKey.replace('_', ' ').toUpperCase()} · ` : '';
      selectedSummary = {
        title: `${vrmLabel}${def.name.toUpperCase()}`,
        details: `HP ${Math.ceil(u.hp)}/${u.maxHp} · DMG ${def.damage} · RNG ${def.range}`,
        hint: 'Right-click ground to Move · Right-click enemy to Attack',
      };
    } else if (selUnits.length > 1) {
      selectedSummary = {
        title: `SQUAD (${selUnits.length} UNITS)`,
        details: `Ready for orders`,
        hint: 'Right-click ground to Move in formation · Right-click enemy to Focus Fire',
      };
    } else if (selB) {
      const def = BUILDINGS[selB.id];
      selectedSummary = {
        title: def.name.toUpperCase(),
        details: `HP ${Math.ceil(selB.hp)}/${selB.maxHp} · POWER ${def.power >= 0 ? '+' + def.power : def.power}`,
        hint:
          selB.id === 'barracks' || selB.id === 'warfactory'
            ? 'Right-click anywhere on map to set unit Rally Point · Click Units in sidebar to deploy'
            : def.description,
      };
    }

    this.onHudUpdate({
      credits: Math.floor(this.credits),
      powerProduced: produced,
      powerConsumed: consumed,
      lowPower,
      hasRadar: ownedBuildingTypes.has('radar') && !lowPower,
      ownedBuildingTypes,
      buildQueue: { ...this.buildQueue },
      unitQueue: {
        barracks: {
          unitId: this.unitQueue.barracks.unitId,
          progress: this.unitQueue.barracks.progress,
          queued: [...this.unitQueue.barracks.queued],
        },
        warfactory: {
          unitId: this.unitQueue.warfactory.unitId,
          progress: this.unitQueue.warfactory.progress,
          queued: [...this.unitQueue.warfactory.queued],
        },
      },
      activeTool: this.activeTool,
      placingId: this.placingId,
      faction: this.faction,
      fpsMode: this.fpsMode,
      selectedSummary,
      perf: {
        fps: this.currentFps,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      },
    });
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}
