export type Team = 'player' | 'enemy';
export type FactionTheme = 'sakura' | 'azure';

export type BuildingId =
  | 'conyard'
  | 'power'
  | 'barracks'
  | 'refinery'
  | 'warfactory'
  | 'radar'
  | 'turret'
  | 'tesla'
  | 'wall';

export type UnitId = 'rifle' | 'rocket' | 'tank' | 'heavy_tank' | 'harvester';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  shortName: string;
  cost: number;
  buildTime: number;
  width: number;
  depth: number;
  maxHp: number;
  power: number;
  requires?: BuildingId[];
  description: string;
  buildable: boolean;
  range?: number;
  damage?: number;
  fireRate?: number;
  category: 'base' | 'defense';
}

export interface UnitDef {
  id: UnitId;
  name: string;
  shortName: string;
  cost: number;
  trainTime: number;
  maxHp: number;
  speed: number;
  range: number;
  damage: number;
  fireRate: number;
  producer: 'barracks' | 'warfactory';
  requires?: BuildingId[];
  radius: number;
  isInfantry: boolean;
  projectileType: 'bullet' | 'rocket' | 'shell' | 'heavy_shell' | 'none';
  description: string;
}

export const GRID_SIZE = 48;
export const CELL_SIZE = 2.5;
export const WORLD_SIZE = GRID_SIZE * CELL_SIZE; // 120
export const HALF_WORLD = WORLD_SIZE / 2; // 60
export const BUILD_RADIUS_CELLS = 10;

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  conyard: {
    id: 'conyard',
    name: 'Sakura Castle Keep',
    shortName: 'CITADEL',
    cost: 2500,
    buildTime: 8,
    width: 3,
    depth: 3,
    maxHp: 1400,
    power: 25,
    description: 'Central Japanese castle keep. Enables base construction.',
    buildable: false,
    category: 'base',
  },
  power: {
    id: 'power',
    name: 'Spirit Shrine',
    shortName: 'SHRINE',
    cost: 300,
    buildTime: 3.0,
    width: 2,
    depth: 2,
    maxHp: 500,
    power: 100,
    description: 'Generates +100 Spirit Power for your castle & defenses.',
    buildable: true,
    category: 'base',
  },
  barracks: {
    id: 'barracks',
    name: 'Sakura Dojo',
    shortName: 'DOJO',
    cost: 400,
    buildTime: 3.8,
    width: 2,
    depth: 2,
    maxHp: 650,
    power: -20,
    description: 'Trains Sakura Rifle Girls & Miko Rocket Girls who march out.',
    buildable: true,
    category: 'base',
  },
  warfactory: {
    id: 'warfactory',
    name: 'Armor Hangar',
    shortName: 'HANGAR',
    cost: 1200,
    buildTime: 5.2,
    width: 3,
    depth: 2,
    maxHp: 1000,
    power: -35,
    description: 'Builds stylized Anime Tanks that roll through sliding gates.',
    buildable: true,
    category: 'base',
  },
  refinery: {
    id: 'refinery',
    name: 'Crystal Pavilion',
    shortName: 'REFINERY',
    cost: 1100,
    buildTime: 5.0,
    width: 3,
    depth: 2,
    maxHp: 850,
    power: -30,
    description: 'Includes a free Kitsune Harvester to mine Spirit Crystals.',
    buildable: true,
    category: 'base',
  },
  radar: {
    id: 'radar',
    name: 'Star Pagoda',
    shortName: 'PAGODA',
    cost: 750,
    buildTime: 4.2,
    width: 2,
    depth: 2,
    maxHp: 600,
    power: -40,
    description: 'Unlocks Shogun Heavy Tanks & Raijin Lightning Shrines.',
    buildable: true,
    category: 'base',
  },
  turret: {
    id: 'turret',
    name: 'Yagura Turret',
    shortName: 'YAGURA',
    cost: 450,
    buildTime: 3.0,
    width: 1,
    depth: 1,
    maxHp: 450,
    power: -15,
    range: 17,
    damage: 34,
    fireRate: 0.75,
    description: 'Japanese watchtower bunker with twin rapid autocannons.',
    buildable: true,
    category: 'defense',
  },
  tesla: {
    id: 'tesla',
    name: 'Raijin Spire',
    shortName: 'RAIJIN',
    cost: 1000,
    buildTime: 4.8,
    width: 1,
    depth: 1,
    maxHp: 520,
    power: -65,
    requires: ['radar'],
    range: 19,
    damage: 130,
    fireRate: 2.1,
    description: 'Thunder-god shrine firing branching anime lightning arcs.',
    buildable: true,
    category: 'defense',
  },
  wall: {
    id: 'wall',
    name: 'Castle Wall',
    shortName: 'WALL',
    cost: 100,
    buildTime: 1.0,
    width: 1,
    depth: 1,
    maxHp: 400,
    power: 0,
    description: 'Traditional tiled Japanese stone & plaster defense wall.',
    buildable: true,
    category: 'defense',
  },
};

export const BUILDING_ORDER: BuildingId[] = [
  'power',
  'barracks',
  'warfactory',
  'refinery',
  'radar',
  'turret',
  'tesla',
  'wall',
];

export const UNITS: Record<UnitId, UnitDef> = {
  rifle: {
    id: 'rifle',
    name: 'Sakura Rifle Girl',
    shortName: 'RIFLE GIRL',
    cost: 100,
    trainTime: 1.6,
    maxHp: 115,
    speed: 6.0,
    range: 10.5,
    damage: 15,
    fireRate: 0.48,
    producer: 'barracks',
    radius: 0.55,
    isInfantry: true,
    projectileType: 'bullet',
    description: 'Twin-tail sailor-uniform marksman deployed from the Dojo.',
  },
  rocket: {
    id: 'rocket',
    name: 'Miko Rocket Girl',
    shortName: 'MIKO RKT',
    cost: 250,
    trainTime: 2.4,
    maxHp: 135,
    speed: 5.2,
    range: 14.5,
    damage: 46,
    fireRate: 1.38,
    producer: 'barracks',
    radius: 0.58,
    isInfantry: true,
    projectileType: 'rocket',
    description: 'Shrine-maiden anti-armor ace with Starlight Rocket Launcher.',
  },
  tank: {
    id: 'tank',
    name: 'Sakura Tank',
    shortName: 'MED TANK',
    cost: 700,
    trainTime: 3.8,
    maxHp: 440,
    speed: 6.5,
    range: 15.5,
    damage: 62,
    fireRate: 1.5,
    producer: 'warfactory',
    radius: 1.25,
    isInfantry: false,
    projectileType: 'shell',
    description: 'Cel-shaded battle tank rolled out of the Armor Hangar.',
  },
  heavy_tank: {
    id: 'heavy_tank',
    name: 'Shogun Heavy Tank',
    shortName: 'SHOGUN',
    cost: 1100,
    trainTime: 5.2,
    maxHp: 720,
    speed: 5.2,
    range: 17.0,
    damage: 98,
    fireRate: 1.85,
    producer: 'warfactory',
    requires: ['radar'],
    radius: 1.45,
    isInfantry: false,
    projectileType: 'heavy_shell',
    description: 'Twin-cannon samurai juggernaut. Requires Star Pagoda.',
  },
  harvester: {
    id: 'harvester',
    name: 'Kitsune Carrier',
    shortName: 'HARVEST',
    cost: 900,
    trainTime: 4.5,
    maxHp: 680,
    speed: 4.6,
    range: 0,
    damage: 0,
    fireRate: 0,
    producer: 'warfactory',
    requires: ['refinery'],
    radius: 1.4,
    isInfantry: false,
    projectileType: 'none',
    description: 'Autonomous crystal carrier that mines Spirit Crystals.',
  },
};

export const UNIT_ORDER: UnitId[] = ['rifle', 'rocket', 'tank', 'heavy_tank', 'harvester'];

export interface BuildQueueState {
  buildingId: BuildingId | null;
  progress: number;
  ready: boolean;
}

export interface UnitQueueState {
  barracks: { unitId: UnitId | null; progress: number; queued: UnitId[] };
  warfactory: { unitId: UnitId | null; progress: number; queued: UnitId[] };
}

export interface HudSnapshot {
  credits: number;
  powerProduced: number;
  powerConsumed: number;
  lowPower: boolean;
  hasRadar: boolean;
  ownedBuildingTypes: Set<BuildingId>;
  buildQueue: BuildQueueState;
  unitQueue: UnitQueueState;
  activeTool: 'none' | 'place' | 'repair' | 'sell';
  placingId: BuildingId | null;
  faction: FactionTheme;
  fpsMode: boolean;
  selectedSummary: {
    title: string;
    details: string;
    hint: string;
  } | null;
  perf: {
    fps: number;
    drawCalls: number;
    triangles: number;
  };
}

export function gridToWorld(gx: number, gz: number, w = 1, d = 1): { x: number; z: number } {
  return {
    x: -HALF_WORLD + (gx + w * 0.5) * CELL_SIZE,
    z: -HALF_WORLD + (gz + d * 0.5) * CELL_SIZE,
  };
}

export function worldToGrid(wx: number, wz: number): { gx: number; gz: number } {
  return {
    gx: Math.floor((wx + HALF_WORLD) / CELL_SIZE),
    gz: Math.floor((wz + HALF_WORLD) / CELL_SIZE),
  };
}
