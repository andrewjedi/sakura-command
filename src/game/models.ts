import * as THREE from 'three';
import { BuildingId, BUILDINGS, CELL_SIZE, Team, UnitId } from './types';
import { MaterialBank } from './textures';

export interface BuildingModelRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  turretPivot?: THREE.Object3D;
  cranePivot?: THREE.Object3D;
  radarDish?: THREE.Object3D;
  flagMesh?: THREE.Mesh;
  doorLeft?: THREE.Mesh;
  doorRight?: THREE.Mesh;
  bayLight?: THREE.Mesh;
  teslaOrb?: THREE.Mesh;
  beacon?: THREE.Mesh;
  muzzlePoint?: THREE.Object3D;
  spawnLocalOffset: THREE.Vector3;
  exitLocalOffset: THREE.Vector3;
}

export interface UnitModelRig {
  root: THREE.Group;
  hull: THREE.Object3D;
  turret?: THREE.Object3D;
  barrel?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  hairLeft?: THREE.Object3D;
  hairRight?: THREE.Object3D;
  oreLoadMesh?: THREE.Mesh;
  muzzleOffset: THREE.Vector3;
  selectionRing: THREE.Mesh;
}

// High-resolution sculpted anatomical geometries (shared across all anime heroines for 60fps performance!)
let cachedHourglassBodyGeo: THREE.LatheGeometry | null = null;
let cachedCorsetTopGeo: THREE.LatheGeometry | null = null;
let cachedMiniSkirtGeo: THREE.LatheGeometry | null = null;
let cachedThighGeo: THREE.LatheGeometry | null = null;
let cachedStockingGeo: THREE.LatheGeometry | null = null;

function getHourglassBodyGeo(): THREE.LatheGeometry {
  if (!cachedHourglassBodyGeo) {
    // Realistic 1:6.8 anime heroine bare torso/hip silhouette (y: 0.0 = pelvis base -> 0.72 = collarbone/neck)
    const pts = [
      new THREE.Vector2(0.16, 0.0),    // lower pelvis
      new THREE.Vector2(0.215, 0.09),  // curvy full hips
      new THREE.Vector2(0.205, 0.17),  // upper hip curve
      new THREE.Vector2(0.145, 0.25),  // lower waist taper
      new THREE.Vector2(0.118, 0.33),  // narrow cinched hourglass waist!
      new THREE.Vector2(0.138, 0.42),  // slim ribcage
      new THREE.Vector2(0.178, 0.51),  // upper chest
      new THREE.Vector2(0.165, 0.6),   // upper chest taper
      new THREE.Vector2(0.135, 0.67),  // delicate collarbone / shoulders
      new THREE.Vector2(0.056, 0.72),  // slender neck base
    ];
    cachedHourglassBodyGeo = new THREE.LatheGeometry(pts, 24);
    cachedHourglassBodyGeo.scale(1.16, 1.0, 0.84);
  }
  return cachedHourglassBodyGeo;
}

function getCorsetTopGeo(): THREE.LatheGeometry {
  if (!cachedCorsetTopGeo) {
    // Form-fitting sleek anime battle-corset / cropped top hugging the waist & bust (leaves midriff + collarbone peek!)
    const pts = [
      new THREE.Vector2(0.132, 0.35),  // cropped cinched hem just above waist
      new THREE.Vector2(0.146, 0.42),
      new THREE.Vector2(0.19, 0.51),   // hugs chest
      new THREE.Vector2(0.178, 0.59),  // sweetheart neckline top edge
    ];
    cachedCorsetTopGeo = new THREE.LatheGeometry(pts, 24);
    cachedCorsetTopGeo.scale(1.18, 1.0, 0.86);
  }
  return cachedCorsetTopGeo;
}

function getMiniSkirtGeo(): THREE.LatheGeometry {
  if (!cachedMiniSkirtGeo) {
    // Sleek fitted-waist flared anime battle mini-skirt (y: 0 = hem -> 0.36 = high waist)
    const pts = [
      new THREE.Vector2(0.32, 0.0),    // graceful flared hem
      new THREE.Vector2(0.285, 0.1),
      new THREE.Vector2(0.242, 0.21),  // hugs curvy hips
      new THREE.Vector2(0.19, 0.29),
      new THREE.Vector2(0.142, 0.36),  // narrow fitted waistband
    ];
    cachedMiniSkirtGeo = new THREE.LatheGeometry(pts, 24);
    cachedMiniSkirtGeo.scale(1.14, 1.0, 0.9);
  }
  return cachedMiniSkirtGeo;
}

function getThighGeo(): THREE.LatheGeometry {
  if (!cachedThighGeo) {
    // Sculpted upper bare thigh from hip pivot (0) down to mid-thigh stocking line (-0.38)
    const pts = [
      new THREE.Vector2(0.072, -0.38),
      new THREE.Vector2(0.084, -0.26),
      new THREE.Vector2(0.098, -0.12), // full feminine upper thigh
      new THREE.Vector2(0.094, 0.0),
    ];
    cachedThighGeo = new THREE.LatheGeometry(pts, 16);
    cachedThighGeo.scale(0.95, 1.0, 1.06);
  }
  return cachedThighGeo;
}

function getStockingGeo(): THREE.LatheGeometry {
  if (!cachedStockingGeo) {
    // Sleek thigh-high stocking down through sculpted knee & shapely calf to ankle (-0.34 -> -0.96)
    const pts = [
      new THREE.Vector2(0.044, -0.96), // delicate ankle
      new THREE.Vector2(0.062, -0.82),
      new THREE.Vector2(0.076, -0.68), // sculpted calf curve
      new THREE.Vector2(0.064, -0.54), // slim knee
      new THREE.Vector2(0.074, -0.42),
      new THREE.Vector2(0.08, -0.34),  // thigh-high top edge
    ];
    cachedStockingGeo = new THREE.LatheGeometry(pts, 16);
    cachedStockingGeo.scale(0.95, 1.0, 1.05);
  }
  return cachedStockingGeo;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Authentic sweeping Japanese Pagoda / Castle Roof with flared eaves & golden ridge!
function addJapaneseRoof(
  parent: THREE.Object3D,
  w: number,
  d: number,
  h: number,
  y: number,
  roofMat: THREE.Material,
  goldMat: THREE.Material,
  x = 0,
  z = 0
) {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  // Lower flared eave skirt
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, h * 0.45, 4), roofMat);
  lower.rotation.y = Math.PI / 4;
  lower.scale.set(w * 0.78, 1, d * 0.78);
  lower.position.y = h * 0.22;
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  // Upper steeper gabled roof tier
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.62, h * 0.62, 4), roofMat);
  upper.rotation.y = Math.PI / 4;
  upper.scale.set(w * 0.72, 1, d * 0.72);
  upper.position.y = h * 0.68;
  upper.castShadow = true;
  upper.receiveShadow = true;
  group.add(upper);

  // Golden top ridge beam + upturned shachihoko/gold end caps
  const ridgeLen = Math.max(0.8, w * 0.45);
  addBox(group, ridgeLen, 0.2, 0.22, goldMat, 0, h * 1.02, 0, false);
  for (const sx of [-ridgeLen * 0.5, ridgeLen * 0.5]) {
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 5), goldMat);
    cap.position.set(sx, h * 1.15, 0);
    group.add(cap);
  }

  parent.add(group);
  return group;
}

// Iconic Vermilion Japanese Torii Shrine Gate!
function addToriiGate(parent: THREE.Object3D, scale: number, vermilion: THREE.Material, dark: THREE.Material, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  // Two crimson pillars with stone/dark footing
  for (const sx of [-1.05, 1.05]) {
    addCyl(g, 0.14, 0.17, 2.35, 8, vermilion, sx, 1.18, 0);
    addCyl(g, 0.19, 0.21, 0.32, 8, dark, sx, 0.16, 0);
  }
  // Upper sweeping kasagi lintel + dark cap
  addBox(g, 3.1, 0.22, 0.28, vermilion, 0, 2.32, 0);
  addBox(g, 3.28, 0.12, 0.32, dark, 0, 2.48, 0);
  // Lower nuki tie-beam + central tablet
  addBox(g, 2.55, 0.16, 0.2, vermilion, 0, 1.85, 0);
  addBox(g, 0.34, 0.42, 0.24, dark, 0, 2.08, 0);

  parent.add(g);
  return g;
}

export function createBuildingModel(id: BuildingId, team: Team, mats: MaterialBank): BuildingModelRig {
  const def = BUILDINGS[id];
  const W = def.width * CELL_SIZE;
  const D = def.depth * CELL_SIZE;
  const armor = team === 'player' ? mats.playerArmor : mats.enemyArmor;
  const trim = team === 'player' ? mats.playerTrim : mats.enemyTrim;
  const roof = team === 'player' ? mats.playerRoof : mats.enemyRoof;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const rig: BuildingModelRig = {
    root,
    bodyGroup,
    spawnLocalOffset: new THREE.Vector3(0, 0, D * 0.5 + 1.2),
    exitLocalOffset: new THREE.Vector3(0, 0, D * 0.5 + 3.4),
  };

  // Japanese stone courtyard / apron base
  if (id !== 'wall') {
    const padMat = id === 'warfactory' || id === 'refinery' || id === 'conyard' ? mats.hangarApron : mats.stoneBase;
    addBox(root, W - 0.12, 0.24, D - 0.12, padMat, 0, 0.12, 0, false, true);
  }

  switch (id) {
    case 'conyard': {
      // Multi-Tiered Sakura Tenshukaku Castle Keep! (3x3 = 7.5 x 7.5)
      // Sloped Ishigaki stone castle base
      const stoneBase = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.1, 1.4, 4), mats.stoneBase);
      stoneBase.rotation.y = Math.PI / 4;
      stoneBase.position.set(0, 0.85, 0);
      stoneBase.castShadow = true;
      stoneBase.receiveShadow = true;
      bodyGroup.add(stoneBase);

      // Tier 1 white shikkui plaster keep + glowing shoji windows + crimson porch
      addBox(bodyGroup, 4.8, 1.75, 4.6, mats.plasterWhite, 0, 2.35, 0);
      addBox(bodyGroup, 1.8, 1.35, 0.35, mats.shojiGlow, 0, 2.25, 2.35, false);
      addBox(bodyGroup, 2.2, 0.25, 0.65, mats.vermilion, 0, 3.05, 2.45);
      addJapaneseRoof(bodyGroup, 6.2, 5.9, 1.25, 3.15, roof, mats.goldTrim);

      // Tier 2 upper Tenshukaku lookout floor
      addBox(bodyGroup, 3.1, 1.35, 3.0, mats.plasterWhite, 0, 4.55, 0);
      addBox(bodyGroup, 1.4, 0.72, 3.08, mats.shojiGlow, 0, 4.6, 0, false);
      addBox(bodyGroup, 3.08, 0.72, 1.4, mats.shojiGlow, 0, 4.6, 0, false);
      addJapaneseRoof(bodyGroup, 4.4, 4.2, 1.2, 5.18, roof, mats.goldTrim);

      // Spinning golden sakura-crest celestial spire on top
      const spirePivot = new THREE.Group();
      spirePivot.position.set(0, 6.55, 0);
      addCyl(spirePivot, 0.08, 0.14, 1.2, 8, mats.goldTrim, 0, 0.35, 0);
      const crest = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.09, 6, 12), mats.goldTrim);
      crest.position.y = 0.75;
      spirePivot.add(crest);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mats.powerGlow);
      orb.position.y = 0.75;
      spirePivot.add(orb);
      bodyGroup.add(spirePivot);
      rig.cranePivot = spirePivot;
      break;
    }

    case 'power': {
      // Japanese Spirit Reactor Shrine (2x2 = 5.0 x 5.0)
      addBox(bodyGroup, 3.9, 0.55, 3.7, mats.stoneBase, 0, 0.45, 0);
      addBox(bodyGroup, 3.4, 1.45, 3.0, mats.plasterWhite, 0, 1.4, 0.1);
      addBox(bodyGroup, 1.3, 1.0, 0.22, mats.shojiGlow, 0, 1.3, 1.62, false);
      addJapaneseRoof(bodyGroup, 4.6, 4.1, 1.15, 2.08, roof, mats.goldTrim, 0, 0.1);

      // Twin Glowing Spirit-Energy Lantern Towers!
      for (const sx of [-1.45, 1.45]) {
        addCyl(bodyGroup, 0.48, 0.56, 0.7, 8, mats.vermilion, sx, 0.8, -1.15);
        addCyl(bodyGroup, 0.38, 0.38, 1.65, 10, mats.powerGlow, sx, 1.95, -1.15, false);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 6, 12), mats.goldTrim);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(sx, 2.05, -1.15);
        bodyGroup.add(ring);
        addJapaneseRoof(bodyGroup, 1.3, 1.3, 0.55, 2.75, roof, mats.goldTrim, sx, -1.15);
      }
      break;
    }

    case 'barracks': {
      // Traditional Japanese Martial Sakura Dojo + Front Torii Gate! (2x2 = 5.0 x 5.0)
      // Elevated wooden engawa veranda
      addBox(bodyGroup, 4.4, 0.4, 3.5, mats.timberDark, 0, 0.38, -0.35);
      // White plaster dojo hall + warm sliding shoji doorway
      addBox(bodyGroup, 3.9, 1.75, 2.95, mats.plasterWhite, 0, 1.42, -0.45);
      addBox(bodyGroup, 1.85, 1.35, 0.18, mats.shojiGlow, 0, 1.25, 1.04, false);
      addBox(bodyGroup, 4.05, 0.25, 3.1, armor, 0, 2.18, -0.45);

      // Sweeping Japanese Dojo tiled roof
      addJapaneseRoof(bodyGroup, 5.1, 4.0, 1.35, 2.22, roof, mats.goldTrim, 0, -0.45);

      // Iconic Vermilion Torii Gate right in front of the entrance where Anime Girls march out!
      addToriiGate(bodyGroup, 0.78, mats.vermilion, mats.timberDark, 0, 0.22, 1.92);

      // Fluttering Japanese Nobori Clan Banner!
      addCyl(bodyGroup, 0.05, 0.06, 3.6, 6, mats.timberDark, -1.95, 1.95, 1.65);
      addBox(bodyGroup, 0.85, 0.06, 0.06, mats.goldTrim, -1.55, 3.62, 1.65, false);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.65, 3, 2), trim);
      flag.position.set(-1.55, 2.76, 1.65);
      flag.castShadow = true;
      bodyGroup.add(flag);
      rig.flagMesh = flag;

      rig.spawnLocalOffset.set(0, 0, 1.35);
      rig.exitLocalOffset.set(0, 0, 4.1);
      break;
    }

    case 'warfactory': {
      // Anime Japanese Mecha / Armor Hangar (3x2 = 7.5 x 5.0)
      // Left & right castle-plaster hangar pillars leaving a wide open bay for tanks!
      addBox(bodyGroup, 1.4, 2.75, 4.0, mats.plasterWhite, -2.7, 1.55, -0.25);
      addBox(bodyGroup, 1.4, 2.75, 4.0, mats.plasterWhite, 2.7, 1.55, -0.25);
      addBox(bodyGroup, 1.48, 0.32, 4.08, armor, -2.7, 2.75, -0.25);
      addBox(bodyGroup, 1.48, 0.32, 4.08, armor, 2.7, 2.75, -0.25);

      // Rear hangar wall + warm illuminated workshop interior
      addBox(bodyGroup, 6.75, 2.75, 0.85, mats.steelDark, 0, 1.55, -1.85);
      const bayLight = addBox(bodyGroup, 3.5, 0.28, 0.9, mats.shojiGlow, 0, 2.6, -0.9, false);
      rig.bayLight = bayLight;

      // Sweeping Japanese curved Pagoda-Hangar roof!
      addJapaneseRoof(bodyGroup, 7.6, 5.2, 1.45, 2.9, roof, mats.goldTrim, 0, -0.25);

      // Vermilion overhead frame + golden crest plaque
      addBox(bodyGroup, 4.3, 0.32, 0.36, mats.vermilion, 0, 2.55, 1.66);
      addBox(bodyGroup, 0.9, 0.45, 0.42, mats.goldTrim, 0, 2.6, 1.72);

      // Animated Sliding Shoji-Armored Hangar Bay Doors!
      const doorLeft = addBox(bodyGroup, 2.02, 2.2, 0.24, armor, -1.01, 1.34, 1.58);
      const doorRight = addBox(bodyGroup, 2.02, 2.2, 0.24, armor, 1.01, 1.34, 1.58);
      rig.doorLeft = doorLeft;
      rig.doorRight = doorRight;

      // Warm red Japanese lanterns flanking the hangar entrance
      for (const sx of [-2.35, 2.35]) {
        const lan = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), mats.vermilion);
        lan.scale.set(1, 1.25, 1);
        lan.position.set(sx, 1.8, 1.9);
        bodyGroup.add(lan);
      }

      rig.spawnLocalOffset.set(0, 0, 0.15);
      rig.exitLocalOffset.set(0, 0, 4.6);
      break;
    }

    case 'refinery': {
      // Crystal Processing Tea-House Pavilion (3x2 = 7.5 x 5.0)
      addBox(bodyGroup, 3.4, 2.2, 3.7, mats.plasterWhite, -1.65, 1.3, -0.2);
      addBox(bodyGroup, 1.4, 1.0, 0.2, mats.shojiGlow, -1.65, 1.3, 1.7, false);
      addJapaneseRoof(bodyGroup, 4.4, 4.4, 1.25, 2.38, roof, mats.goldTrim, -1.65, -0.2);

      // Right crystal hopper deck + glowing Spirit Crystal mound
      addBox(bodyGroup, 2.7, 0.65, 2.9, mats.stoneBase, 1.65, 0.55, -0.45);
      const chute = addBox(bodyGroup, 2.1, 0.4, 1.3, mats.vermilion, 0.35, 1.35, -0.45);
      chute.rotation.z = -0.35;

      const crystalMat = new THREE.MeshToonMaterial({
        color: 0xffd24d,
        emissive: 0x995800,
        emissiveIntensity: 0.45,
        gradientMap: mats.gradientMap,
      });
      const mound = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), crystalMat);
      mound.scale.set(1.15, 0.9, 1.15);
      mound.position.set(1.7, 1.2, -0.45);
      bodyGroup.add(mound);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd858 })
      );
      beacon.position.set(2.9, 1.4, 1.4);
      bodyGroup.add(beacon);
      rig.beacon = beacon;

      rig.spawnLocalOffset.set(1.7, 0, 2.7);
      rig.exitLocalOffset.set(1.7, 0, 4.6);
      break;
    }

    case 'radar': {
      // Iconic 3-Story Japanese Star Observatory Pagoda! (2x2 = 5.0 x 5.0)
      addBox(bodyGroup, 3.8, 0.55, 3.8, mats.stoneBase, 0, 0.45, 0);

      // Tier 1
      addBox(bodyGroup, 3.0, 1.15, 3.0, mats.plasterWhite, 0, 1.28, 0);
      addBox(bodyGroup, 1.2, 0.65, 3.08, mats.shojiGlow, 0, 1.3, 0, false);
      addJapaneseRoof(bodyGroup, 4.4, 4.4, 0.82, 1.85, roof, mats.goldTrim);

      // Tier 2
      addBox(bodyGroup, 2.2, 1.05, 2.2, mats.plasterWhite, 0, 2.9, 0);
      addBox(bodyGroup, 2.28, 0.55, 1.0, mats.shojiGlow, 0, 2.9, 0, false);
      addJapaneseRoof(bodyGroup, 3.4, 3.4, 0.75, 3.4, roof, mats.goldTrim);

      // Tier 3 + Rotating Golden Celestial Radar Astrolabe!
      addBox(bodyGroup, 1.45, 0.85, 1.45, mats.plasterWhite, 0, 4.35, 0);
      addJapaneseRoof(bodyGroup, 2.5, 2.5, 0.7, 4.75, roof, mats.goldTrim);

      const radarDish = new THREE.Group();
      radarDish.position.set(0, 5.75, 0);
      const astroRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.08, 6, 16), mats.goldTrim);
      astroRing.rotation.x = 0.5;
      radarDish.add(astroRing);
      const starOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mats.powerGlow);
      radarDish.add(starOrb);
      bodyGroup.add(radarDish);
      rig.radarDish = radarDish;
      break;
    }

    case 'turret': {
      // Japanese Yagura Stone Watchtower Turret (1x1 = 2.5 x 2.5)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 1.05, 4), mats.stoneBase);
      base.rotation.y = Math.PI / 4;
      base.position.y = 0.68;
      base.castShadow = true;
      bodyGroup.add(base);

      const turretPivot = new THREE.Group();
      turretPivot.position.set(0, 1.35, 0);
      addBox(turretPivot, 1.15, 0.72, 1.15, mats.plasterWhite, 0, 0.34, 0);
      addJapaneseRoof(turretPivot, 1.75, 1.75, 0.55, 0.7, roof, mats.goldTrim);
      // Twin polished autocannon barrels
      addCyl(turretPivot, 0.09, 0.11, 1.35, 6, mats.gunMetal, -0.22, 0.32, 0.92).rotation.x = Math.PI / 2;
      addCyl(turretPivot, 0.09, 0.11, 1.35, 6, mats.gunMetal, 0.22, 0.32, 0.92).rotation.x = Math.PI / 2;
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.32, 1.65);
      turretPivot.add(muzzle);
      bodyGroup.add(turretPivot);
      rig.turretPivot = turretPivot;
      rig.muzzlePoint = muzzle;
      break;
    }

    case 'tesla': {
      // Raijin Thunder-God Lightning Spire! (1x1 = 2.5 x 2.5)
      addCyl(bodyGroup, 0.95, 1.12, 0.65, 8, mats.vermilion, 0, 0.48, 0);
      addCyl(bodyGroup, 0.28, 0.42, 3.1, 8, mats.timberDark, 0, 2.2, 0);
      // 3 Golden Raijin thunder-rings
      for (const [ry, rad] of [
        [1.55, 0.88],
        [2.3, 0.68],
        [3.0, 0.48],
      ] as [number, number][]) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.1, 7, 14), mats.goldTrim);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = ry;
        bodyGroup.add(torus);
      }
      // Floating anime lightning spirit orb
      const orbMat = mats.teslaGlow.clone();
      const teslaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), orbMat);
      teslaOrb.position.set(0, 3.9, 0);
      bodyGroup.add(teslaOrb);
      rig.teslaOrb = teslaOrb;

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 3.9, 0);
      bodyGroup.add(muzzle);
      rig.muzzlePoint = muzzle;
      break;
    }

    case 'wall': {
      // Traditional White Plaster Japanese Castle Wall (Neribei) with Tiled Roof Cap!
      addBox(bodyGroup, CELL_SIZE - 0.06, 0.55, CELL_SIZE - 0.06, mats.stoneBase, 0, 0.28, 0);
      addBox(bodyGroup, CELL_SIZE - 0.24, 0.85, CELL_SIZE - 0.24, mats.plasterWhite, 0, 0.95, 0);
      addJapaneseRoof(bodyGroup, CELL_SIZE + 0.12, CELL_SIZE + 0.12, 0.52, 1.35, roof, mats.goldTrim);
      break;
    }
  }

  return rig;
}

// ==================== REALISTIC-ANIME HEROINES & CEL-SHADED TANKS ====================

function buildAnimeGirlRig(
  id: 'rifle' | 'rocket',
  team: Team,
  mats: MaterialBank,
  hull: THREE.Object3D,
  rig: UnitModelRig
) {
  const outfitMain = team === 'player' ? mats.outfitPlayer : mats.outfitEnemy;
  const faceMat = team === 'player' ? mats.animeFacePlayer : mats.animeFaceEnemy;

  const isMiko = id === 'rocket';
  const hairMat =
    team === 'enemy'
      ? mats.hairIndigo
      : isMiko
        ? mats.hairIndigo
        : mats.hairPink;
  const skirtMat = isMiko && team === 'player' ? mats.outfitCrimson : outfitMain;
  const stockingMat = isMiko ? mats.sockWhite : mats.sockSheer;

  // Graceful 1:6.8 realistic-anime heroine scale (~2.2 world units tall so she looks stunning in both RTS & FPS views!)
  const charRoot = new THREE.Group();
  charRoot.scale.setScalar(1.12);
  hull.add(charRoot);

  // 1. Long, Shapely Sculpted Legs (Bare Upper Thigh + Silk Thigh-High Stockings + Garter Trim + Glossy Heeled Boots!)
  const makeLeg = (sideX: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(sideX, 1.02, 0);

    // Smooth bare upper thigh
    const thigh = new THREE.Mesh(getThighGeo(), mats.skin);
    thigh.castShadow = true;
    legPivot.add(thigh);

    // Sleek thigh-high stocking (dark sheer silk or ivory miko silk)
    const stocking = new THREE.Mesh(getStockingGeo(), stockingMat);
    stocking.castShadow = true;
    legPivot.add(stocking);

    // Delicate lace / gold-accented thigh-high garter band
    const garter = new THREE.Mesh(new THREE.TorusGeometry(0.079, 0.011, 8, 18), isMiko ? mats.outfitCrimson : mats.ribbonGold);
    garter.rotation.x = Math.PI / 2;
    garter.position.y = -0.35;
    legPivot.add(garter);

    // Glossy leather heeled combat boot (ankle cuff + sleek vamp + stiletto/block heel!)
    addCyl(legPivot, 0.056, 0.052, 0.22, 12, mats.bootDark, 0, -0.86, 0);
    // Gold ankle boot buckle ring
    const buckle = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.008, 6, 14), mats.ribbonGold);
    buckle.rotation.x = Math.PI / 2;
    buckle.position.y = -0.76;
    legPivot.add(buckle);
    // Sleek tapered boot toe
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), mats.bootDark);
    foot.scale.set(0.88, 0.65, 1.85);
    foot.position.set(0, -0.97, 0.07);
    legPivot.add(foot);
    // Sculpted boot heel
    addCyl(legPivot, 0.022, 0.016, 0.09, 8, mats.bootDark, 0, -0.97, -0.045, false);

    return legPivot;
  };

  const leftLeg = makeLeg(-0.105);
  const rightLeg = makeLeg(0.105);
  charRoot.add(leftLeg, rightLeg);
  rig.leftLeg = leftLeg;
  rig.rightLeg = rightLeg;

  // 2. Sculpted Hourglass Core Body (Rounded Hips -> Cinched Bare Midriff -> Slender Ribcage & Collarbones)
  const body = new THREE.Mesh(getHourglassBodyGeo(), mats.skin);
  body.position.set(0, 0.94, 0);
  body.castShadow = true;
  charRoot.add(body);

  // Subtle natural feminine hip/glute contour under the fitted skirt
  for (const sx of [-0.09, 0.09]) {
    const hipCurve = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skirtMat);
    hipCurve.scale.set(1.0, 0.95, 1.05);
    hipCurve.position.set(sx, 1.03, -0.045);
    charRoot.add(hipCurve);
  }

  // 3. Flattering Fitted-Waist Flared Mini-Skirt + Gold Waist Belt + Flowing Back Ribbon!
  const skirt = new THREE.Mesh(getMiniSkirtGeo(), skirtMat);
  skirt.position.set(0, 0.85, 0);
  skirt.castShadow = true;
  charRoot.add(skirt);

  // Crisp satin & gold hem trim around skirt bottom
  const skirtHem = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.014, 8, 24), isMiko ? mats.ribbonGold : mats.whiteCloth);
  skirtHem.rotation.x = Math.PI / 2;
  skirtHem.scale.set(1.14, 0.9, 1);
  skirtHem.position.set(0, 0.87, 0);
  charRoot.add(skirtHem);

  // Cinched high-waist belt / Obi sash emphasizing the narrow hourglass waist!
  const waistBelt = new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.026, 10, 22), isMiko ? mats.ribbonGold : mats.bootDark);
  waistBelt.rotation.x = Math.PI / 2;
  waistBelt.scale.set(1.15, 0.85, 1);
  waistBelt.position.set(0, 1.21, 0);
  charRoot.add(waistBelt);

  // Cute gold front waist clasp + flowing back sash bow
  const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), mats.ribbonGold);
  clasp.position.set(0, 1.21, 0.135);
  charRoot.add(clasp);

  const backBow = new THREE.Group();
  backBow.position.set(0, 1.2, -0.145);
  addBox(backBow, 0.22, 0.08, 0.05, isMiko ? mats.outfitCrimson : mats.ribbonGold, 0, 0, 0, false);
  const tailL = addBox(backBow, 0.055, 0.32, 0.02, isMiko ? mats.outfitCrimson : mats.whiteCloth, -0.055, -0.17, -0.02, false);
  tailL.rotation.z = 0.2;
  const tailR = addBox(backBow, 0.055, 0.32, 0.02, isMiko ? mats.outfitCrimson : mats.whiteCloth, 0.055, -0.17, -0.02, false);
  tailR.rotation.z = -0.2;
  charRoot.add(backBow);

  // 4. Form-Fitting Stylish Battle Corset / Cropped Anime Top + Sculpted Bust Contour
  const topMat = isMiko ? mats.whiteCloth : mats.whiteCloth;
  const corset = new THREE.Mesh(getCorsetTopGeo(), topMat);
  corset.position.set(0, 0.94, 0);
  corset.castShadow = true;
  charRoot.add(corset);

  // Smooth, realistic contoured bust sculpted into the fitted sweetheart-neckline battle top
  for (const sx of [-0.072, 0.072]) {
    const bust = new THREE.Mesh(new THREE.SphereGeometry(0.108, 16, 14), topMat);
    bust.scale.set(0.96, 0.9, 1.06);
    bust.position.set(sx, 1.41, 0.105);
    bust.castShadow = true;
    charRoot.add(bust);
  }
  // Sweetheart neckline gold/faction accent trim & sleek choker collar!
  const bustTrim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.012, 8, 22), skirtMat);
  bustTrim.rotation.x = Math.PI / 2 + 0.18;
  bustTrim.scale.set(1.14, 0.92, 1);
  bustTrim.position.set(0, 1.49, 0.035);
  charRoot.add(bustTrim);

  // Stylish ribbon choker with golden pendant around slender neck
  const choker = new THREE.Mesh(new THREE.TorusGeometry(0.059, 0.011, 8, 16), skirtMat);
  choker.rotation.x = Math.PI / 2;
  choker.position.set(0, 1.66, 0.01);
  charRoot.add(choker);
  const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), mats.ribbonGold);
  pendant.position.set(0, 1.635, 0.072);
  charRoot.add(pendant);

  // 5. Graceful Sculpted Bare Shoulders, Detached Anime Sleeves & Articulated Arms
  for (const dir of [-1, 1]) {
    // Smooth bare shoulder cap
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), mats.skin);
    shoulder.position.set(dir * 0.185, 1.54, 0.0);
    charRoot.add(shoulder);

    // Upper arm (bare skin)
    const upperArm = addCyl(charRoot, 0.044, 0.038, 0.24, 10, mats.skin, dir * 0.215, 1.43, 0.03);
    upperArm.rotation.z = dir * 0.22;
    upperArm.rotation.x = -0.25;

    // Stylish detached anime sleeve / fingerless combat gauntlet on forearm!
    const forearm = addCyl(
      charRoot,
      isMiko ? 0.068 : 0.042,
      isMiko ? 0.092 : 0.036,
      0.26,
      10,
      isMiko ? mats.whiteCloth : mats.bootDark,
      dir * 0.22,
      1.29,
      0.16
    );
    forearm.rotation.x = -1.05;
    forearm.rotation.z = dir * -0.18;

    // Delicate hand gripping weapon
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), mats.skin);
    hand.position.set(dir * 0.19, 1.24, 0.28);
    charRoot.add(hand);
  }

  // 6. Refined 1:6.8 Realistic-Anime Head & Silky Flowing Hair!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.78, 0.02);
  charRoot.add(headGroup);

  // Slender neck
  addCyl(headGroup, 0.046, 0.054, 0.15, 12, mats.skin, 0, -0.12, 0, false);

  // Refined oval head (much sleeker & more realistic than chibi!)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.148, 22, 18), faceMat);
  head.scale.set(0.95, 1.08, 0.96);
  head.rotation.y = -Math.PI / 2;
  head.castShadow = true;
  headGroup.add(head);

  // Silky crown hair volume with specular sheen
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.162, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCap.scale.set(0.98, 1.06, 1.02);
  hairCap.position.set(0, 0.02, -0.015);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Soft back hair layer
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.152, 14, 12), hairMat);
  backHair.scale.set(1.0, 1.25, 0.85);
  backHair.position.set(0, -0.05, -0.065);
  headGroup.add(backHair);

  // Swept realistic anime bangs + long silky face-framing side locks
  for (const [bx, rotZ] of [
    [-0.085, 0.2],
    [-0.032, 0.06],
    [0.032, -0.06],
    [0.085, -0.2],
  ]) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.145, 7), hairMat);
    bang.rotation.x = Math.PI + 0.22;
    bang.rotation.z = rotZ;
    bang.position.set(bx, 0.075, 0.135);
    headGroup.add(bang);
  }
  for (const sx of [-0.132, 0.132]) {
    const sideLock = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.34, 8), hairMat);
    sideLock.rotation.x = Math.PI;
    sideLock.position.set(sx, -0.1, 0.055);
    headGroup.add(sideLock);
  }

  if (!isMiko) {
    // Lush Long Flowing Glossy Twin-Tails cascading past her waist with gold hair clasps!
    const makeTwinTail = (dir: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(dir * 0.148, 0.055, -0.055);
      // Gold & ribbon hair clasp
      const claspRing = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 8, 12), mats.ribbonGold);
      claspRing.rotation.y = Math.PI / 2;
      pivot.add(claspRing);

      // Upper sweeping wave of twin-tail
      const upper = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), hairMat);
      upper.scale.set(0.85, 2.0, 0.85);
      upper.position.set(dir * 0.065, -0.16, -0.045);
      upper.rotation.z = dir * 0.24;
      upper.castShadow = true;
      pivot.add(upper);

      // Long flowing tapered lower cascade
      const lower = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.56, 10), hairMat);
      lower.rotation.x = Math.PI + 0.08;
      lower.rotation.z = dir * -0.12;
      lower.position.set(dir * 0.095, -0.52, -0.095);
      lower.castShadow = true;
      pivot.add(lower);
      return pivot;
    };
    const hl = makeTwinTail(-1);
    const hr = makeTwinTail(1);
    headGroup.add(hl, hr);
    rig.hairLeft = hl;
    rig.hairRight = hr;

    // Sleek White & Gold Anime Tactical Carbine
    addBox(charRoot, 0.065, 0.095, 0.86, mats.whiteCloth, 0.18, 1.24, 0.42);
    addBox(charRoot, 0.045, 0.05, 0.34, mats.ribbonGold, 0.18, 1.26, 0.85, false);
    rig.muzzleOffset.set(0.2, 1.38, 1.15);
  } else {
    // Sleek Long Midnight-Indigo Flowing High Ponytail + Crimson & Gold Shrine Ribbon!
    const ponyPivot = new THREE.Group();
    ponyPivot.position.set(0, 0.07, -0.14);
    addBox(ponyPivot, 0.22, 0.08, 0.05, mats.outfitCrimson, 0, 0.03, 0, false);
    addBox(ponyPivot, 0.05, 0.05, 0.06, mats.ribbonGold, 0, 0.03, 0.015, false);

    const ponyUpper = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), hairMat);
    ponyUpper.scale.set(1.0, 2.2, 0.85);
    ponyUpper.position.set(0, -0.22, -0.075);
    ponyUpper.rotation.x = 0.24;
    ponyUpper.castShadow = true;
    ponyPivot.add(ponyUpper);

    const ponyCascade = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.65, 10), hairMat);
    ponyCascade.rotation.x = Math.PI + 0.14;
    ponyCascade.position.set(0, -0.62, -0.16);
    ponyCascade.castShadow = true;
    ponyPivot.add(ponyCascade);

    headGroup.add(ponyPivot);
    rig.hairLeft = ponyPivot;

    // Stylized White & Gold Starlight Anti-Armor Launcher
    addCyl(charRoot, 0.085, 0.085, 1.2, 10, mats.whiteCloth, 0.24, 1.48, 0.14).rotation.x = Math.PI / 2;
    addCyl(charRoot, 0.105, 0.105, 0.2, 10, mats.ribbonGold, 0.24, 1.48, 0.72).rotation.x = Math.PI / 2;
    addCyl(charRoot, 0.095, 0.095, 0.16, 10, mats.outfitCrimson, 0.24, 1.48, -0.45).rotation.x = Math.PI / 2;
    rig.muzzleOffset.set(0.28, 1.65, 1.05);
  }
}

export function createUnitModel(id: UnitId, team: Team, mats: MaterialBank): UnitModelRig {
  const armor = team === 'player' ? mats.playerArmor : mats.enemyArmor;
  const trim = team === 'player' ? mats.playerTrim : mats.enemyTrim;

  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);

  const ringRadius = id === 'rifle' || id === 'rocket' ? 0.72 : id === 'heavy_tank' ? 1.75 : 1.5;
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(ringRadius * 0.78, ringRadius, 22),
    new THREE.MeshBasicMaterial({ color: 0x6dff88, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.06;
  selRing.visible = false;
  root.add(selRing);

  const rig: UnitModelRig = {
    root,
    hull,
    muzzleOffset: new THREE.Vector3(0, 1.0, 1.2),
    selectionRing: selRing,
  };

  if (id === 'rifle' || id === 'rocket') {
    buildAnimeGirlRig(id, team, mats, hull, rig);
  } else if (id === 'tank' || id === 'heavy_tank') {
    // Stylized Cel-Shaded Anime Tank (Girls und Panzer / Valkyria style!)
    const heavy = id === 'heavy_tank';
    const scale = heavy ? 1.18 : 1.0;

    addBox(hull, 0.52 * scale, 0.56 * scale, 2.52 * scale, mats.tread, -0.82 * scale, 0.32 * scale, 0);
    addBox(hull, 0.52 * scale, 0.56 * scale, 2.52 * scale, mats.tread, 0.82 * scale, 0.32 * scale, 0);
    // Bright faction hull + crisp white anime racing/clan stripe
    addBox(hull, 1.56 * scale, 0.52 * scale, 2.32 * scale, armor, 0, 0.64 * scale, -0.05);
    addBox(hull, 1.6 * scale, 0.14 * scale, 2.1 * scale, mats.whiteCloth, 0, 0.68 * scale, -0.05, false);
    // Glowing anime headlights
    addBox(hull, 0.22, 0.14, 0.08, mats.shojiGlow, -0.52 * scale, 0.68 * scale, 1.12 * scale, false);
    addBox(hull, 0.22, 0.14, 0.08, mats.shojiGlow, 0.52 * scale, 0.68 * scale, 1.12 * scale, false);

    // Rounded Cel-Shaded Turret + Antenna Flag / Samurai Crest
    const turret = new THREE.Group();
    turret.position.set(0, 0.96 * scale, 0.05);
    addBox(turret, 1.22 * scale, 0.54 * scale, 1.34 * scale, trim, 0, 0.24 * scale, -0.08);
    addCyl(turret, 0.28 * scale, 0.3 * scale, 0.18 * scale, 10, mats.whiteCloth, -0.18 * scale, 0.56 * scale, -0.2 * scale);

    if (heavy) {
      // Shogun Samurai V-Crest fin on Heavy Tank turret!
      const crestL = addBox(turret, 0.55, 0.12, 0.08, mats.goldTrim, -0.25, 0.72, 0.35, false);
      crestL.rotation.z = 0.45;
      const crestR = addBox(turret, 0.55, 0.12, 0.08, mats.goldTrim, 0.25, 0.72, 0.35, false);
      crestR.rotation.z = -0.45;
    }

    const barrelGroup = new THREE.Group();
    if (heavy) {
      addCyl(barrelGroup, 0.1, 0.12, 1.95 * scale, 8, mats.gunMetal, -0.22 * scale, 0.25 * scale, 1.25 * scale).rotation.x = Math.PI / 2;
      addCyl(barrelGroup, 0.1, 0.12, 1.95 * scale, 8, mats.gunMetal, 0.22 * scale, 0.25 * scale, 1.25 * scale).rotation.x = Math.PI / 2;
    } else {
      addCyl(barrelGroup, 0.1, 0.13, 1.85, 8, mats.gunMetal, 0, 0.25, 1.2).rotation.x = Math.PI / 2;
      addCyl(barrelGroup, 0.14, 0.14, 0.16, 8, mats.goldTrim, 0, 0.25, 2.05).rotation.x = Math.PI / 2;
    }
    turret.add(barrelGroup);
    hull.add(turret);
    rig.turret = turret;
    rig.barrel = barrelGroup;
    rig.muzzleOffset.set(0, 1.25 * scale, 2.2 * scale);
  } else if (id === 'harvester') {
    // Cute Kitsune Spirit Crystal Carrier
    addBox(hull, 0.48, 0.52, 2.75, mats.tread, -0.88, 0.28, 0);
    addBox(hull, 0.48, 0.52, 2.75, mats.tread, 0.88, 0.28, 0);
    addBox(hull, 1.65, 0.45, 2.6, mats.steelDark, 0, 0.58, 0);
    addBox(hull, 1.55, 0.85, 0.95, mats.whiteCloth, 0, 1.15, 0.85);
    addBox(hull, 1.58, 0.24, 0.98, armor, 0, 0.92, 0.85);
    addBox(hull, 1.2, 0.34, 0.12, mats.windowDark, 0, 1.26, 1.32, false);
    addBox(hull, 1.85, 0.42, 0.55, mats.goldTrim, 0, 0.42, 1.58);
    addBox(hull, 1.6, 0.72, 1.55, mats.steelLight, 0, 1.05, -0.58);

    const oreLoad = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.72, 0),
      new THREE.MeshToonMaterial({
        color: 0xffd24d,
        emissive: 0x8f5a08,
        emissiveIntensity: 0.45,
        gradientMap: mats.gradientMap,
      })
    );
    oreLoad.position.set(0, 1.4, -0.58);
    oreLoad.scale.set(1.05, 0.01, 1.1);
    hull.add(oreLoad);
    rig.oreLoadMesh = oreLoad;
  }

  return rig;
}
