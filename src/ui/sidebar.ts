import {
  BUILDINGS,
  BUILDING_ORDER,
  BuildingId,
  FactionTheme,
  HudSnapshot,
  UNITS,
  UNIT_ORDER,
  UnitId,
} from '../game/types';
import { generateCameoDataUrl } from '../game/textures';
import { GameEngine } from '../game/engine';

interface CameoCard {
  btn: HTMLButtonElement;
  img: HTMLImageElement;
  progressEl: HTMLDivElement;
  statusEl: HTMLDivElement;
  countEl: HTMLDivElement;
  lockEl: HTMLDivElement;
}

export class SidebarUI {
  private engine: GameEngine;
  private buildingCards = new Map<BuildingId, CameoCard>();
  private unitCards = new Map<UnitId, CameoCard>();
  private lastFaction: FactionTheme = 'sakura';
  private displayedCredits = 6000;
  private targetCredits = 6000;

  private creditsEl = document.getElementById('credits-display')!;
  private powerFillEl = document.getElementById('power-fill')!;
  private powerMarkerEl = document.getElementById('power-drain-marker')!;
  private powerReadoutEl = document.getElementById('power-readout')!;
  private radarStatusEl = document.getElementById('radar-status')!;

  private btnRepair = document.getElementById('btn-repair') as HTMLButtonElement;
  private btnSell = document.getElementById('btn-sell') as HTMLButtonElement;
  private btnHome = document.getElementById('btn-home') as HTMLButtonElement;
  private btnFaction = document.getElementById('btn-faction') as HTMLButtonElement;
  private btnRaid = document.getElementById('btn-raid') as HTMLButtonElement;
  private btnCamera = document.getElementById('btn-camera') as HTMLButtonElement;
  private btnSound = document.getElementById('btn-sound') as HTMLButtonElement;

  private perfFps = document.getElementById('perf-fps')!;
  private perfCalls = document.getElementById('perf-calls')!;
  private perfTris = document.getElementById('perf-tris')!;

  private selHud = document.getElementById('selection-hud')!;
  private selTitle = document.getElementById('sel-title')!;
  private selDetails = document.getElementById('sel-details')!;
  private selHint = document.getElementById('sel-hint')!;
  private fpsOverlay = document.getElementById('fps-overlay')!;
  private evaToast = document.getElementById('eva-toast')!;
  private evaTimer: number | null = null;

  constructor(engine: GameEngine) {
    this.engine = engine;
    this.buildCameoLists();
    this.bindButtons();
    this.animateCreditsTicker();
  }

  private buildCameoLists() {
    const bGrid = document.getElementById('buildings-grid')!;
    const uGrid = document.getElementById('units-grid')!;
    bGrid.innerHTML = '';
    uGrid.innerHTML = '';

    for (const id of BUILDING_ORDER) {
      const def = BUILDINGS[id];
      const card = this.createCameoCard(def.id, def.shortName, def.cost, def.description, 'sakura');
      card.btn.addEventListener('click', () => this.engine.clickBuildingCameo(id));
      card.btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.engine.cancelBuildingCameo(id);
      });
      bGrid.appendChild(card.btn);
      this.buildingCards.set(id, card);
    }

    for (const id of UNIT_ORDER) {
      const def = UNITS[id];
      const card = this.createCameoCard(def.id, def.shortName, def.cost, def.description, 'sakura');
      card.btn.addEventListener('click', () => this.engine.clickUnitCameo(id));
      card.btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.engine.cancelUnitCameo(id);
      });
      uGrid.appendChild(card.btn);
      this.unitCards.set(id, card);
    }
  }

  private createCameoCard(
    id: string,
    shortName: string,
    cost: number,
    tooltip: string,
    faction: FactionTheme
  ): CameoCard {
    const btn = document.createElement('button');
    btn.className = 'cameo-btn';
    btn.title = `${shortName} ($${cost}) — ${tooltip}`;

    const img = document.createElement('img');
    img.src = generateCameoDataUrl(id, faction);
    img.alt = shortName;
    img.draggable = false;

    const costTag = document.createElement('div');
    costTag.className = 'cameo-cost';
    costTag.textContent = `$${cost}`;

    const label = document.createElement('div');
    label.className = 'cameo-label';
    label.textContent = shortName;

    const progressEl = document.createElement('div');
    progressEl.className = 'cameo-progress';

    const statusEl = document.createElement('div');
    statusEl.className = 'cameo-status';

    const countEl = document.createElement('div');
    countEl.className = 'cameo-count';

    const lockEl = document.createElement('div');
    lockEl.className = 'cameo-lock';

    btn.append(img, costTag, label, progressEl, statusEl, countEl, lockEl);
    return { btn, img, progressEl, statusEl, countEl, lockEl };
  }

  private bindButtons() {
    this.btnRepair.addEventListener('click', () => this.engine.setTool('repair'));
    this.btnSell.addEventListener('click', () => this.engine.setTool('sell'));
    this.btnHome.addEventListener('click', () => this.engine.centerOnBase());
    this.btnFaction.addEventListener('click', () => this.engine.toggleFaction());
    this.btnRaid.addEventListener('click', () => this.engine.triggerEnemyRaid());
    this.btnCamera.addEventListener('click', () => this.engine.toggleFpsMode());
    this.btnSound.addEventListener('click', () => {
      const on = this.engine.toggleSound();
      this.btnSound.textContent = on ? 'SFX: ON' : 'SFX: OFF';
    });
  }

  public showEva(message: string, tone: 'info' | 'warn' | 'good' = 'info') {
    this.evaToast.textContent = message;
    this.evaToast.className = `show tone-${tone}`;
    if (this.evaTimer !== null) window.clearTimeout(this.evaTimer);
    this.evaTimer = window.setTimeout(() => {
      this.evaToast.classList.remove('show');
    }, 4200);
  }

  private animateCreditsTicker = () => {
    requestAnimationFrame(this.animateCreditsTicker);
    if (this.displayedCredits !== this.targetCredits) {
      const diff = this.targetCredits - this.displayedCredits;
      const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * 0.22));
      this.displayedCredits += step;
      if (Math.sign(this.targetCredits - this.displayedCredits) !== Math.sign(diff)) {
        this.displayedCredits = this.targetCredits;
      }
      this.creditsEl.textContent = String(this.displayedCredits);
    }
  };

  public update(snap: HudSnapshot) {
    this.targetCredits = snap.credits;

    // Refresh cameo faction art if palette switched
    if (snap.faction !== this.lastFaction) {
      this.lastFaction = snap.faction;
      this.btnFaction.textContent = snap.faction === 'sakura' ? 'SAKURA CLAN' : 'AZURE SHRINE';
      for (const [id, card] of this.buildingCards) {
        card.img.src = generateCameoDataUrl(id, snap.faction);
      }
      for (const [id, card] of this.unitCards) {
        card.img.src = generateCameoDataUrl(id, snap.faction);
      }
    }

    // Power Bar
    const maxScale = Math.max(200, snap.powerProduced, snap.powerConsumed);
    const prodPct = Math.min(100, (snap.powerProduced / maxScale) * 100);
    const drainPct = Math.min(100, (snap.powerConsumed / maxScale) * 100);
    this.powerFillEl.style.height = `${prodPct}%`;
    this.powerMarkerEl.style.bottom = `${drainPct}%`;
    this.powerFillEl.className = snap.lowPower
      ? 'low'
      : snap.powerConsumed > snap.powerProduced * 0.8
        ? 'warn'
        : 'good';
    this.powerReadoutEl.textContent = `${snap.powerProduced}/${snap.powerConsumed}`;
    this.powerReadoutEl.className = snap.lowPower ? 'low' : '';

    // Radar status
    this.radarStatusEl.textContent = snap.lowPower
      ? 'LOW POWER'
      : snap.hasRadar
        ? 'RADAR ACTIVE'
        : 'TACTICAL MAP';
    this.radarStatusEl.className = snap.lowPower ? 'low' : snap.hasRadar ? 'active' : '';

    // Tool buttons
    this.btnRepair.classList.toggle('active', snap.activeTool === 'repair');
    this.btnSell.classList.toggle('active', snap.activeTool === 'sell');
    this.btnCamera.classList.toggle('active', snap.fpsMode);
    this.btnCamera.textContent = snap.fpsMode ? 'RTS VIEW [V]' : 'FPS VIEW [V]';
    this.fpsOverlay.classList.toggle('hidden', !snap.fpsMode);

    // Update Buildings Column
    for (const id of BUILDING_ORDER) {
      const def = BUILDINGS[id];
      const card = this.buildingCards.get(id)!;
      const missingReq = def.requires?.find((r) => !snap.ownedBuildingTypes.has(r));
      const isBuilding = snap.buildQueue.buildingId === id;
      const isReady = isBuilding && snap.buildQueue.ready;
      const isPlacing = snap.placingId === id;

      card.btn.classList.toggle('locked', Boolean(missingReq));
      card.btn.classList.toggle('ready', isReady);
      card.btn.classList.toggle('placing', isPlacing);
      card.btn.classList.toggle('unaffordable', !isBuilding && !missingReq && snap.credits < def.cost);

      if (missingReq) {
        card.lockEl.textContent = `NEED ${BUILDINGS[missingReq].shortName}`;
        card.progressEl.style.height = '0%';
        card.statusEl.textContent = '';
      } else {
        card.lockEl.textContent = '';
        if (isReady) {
          card.progressEl.style.height = '0%';
          card.statusEl.textContent = isPlacing ? 'PLACE' : 'READY';
        } else if (isBuilding) {
          card.progressEl.style.height = `${Math.round((1 - snap.buildQueue.progress) * 100)}%`;
          card.statusEl.textContent = `${Math.round(snap.buildQueue.progress * 100)}%`;
        } else {
          card.progressEl.style.height = '0%';
          card.statusEl.textContent = '';
        }
      }
    }

    // Update Units Column (Troops from Barracks + Tanks from War Factory!)
    for (const id of UNIT_ORDER) {
      const def = UNITS[id];
      const card = this.unitCards.get(id)!;
      const hasProducer = snap.ownedBuildingTypes.has(def.producer);
      const missingReq = !hasProducer
        ? def.producer
        : def.requires?.find((r) => !snap.ownedBuildingTypes.has(r));

      const q = snap.unitQueue[def.producer];
      const isActive = q.unitId === id;
      const count = (isActive ? 1 : 0) + q.queued.filter((x) => x === id).length;

      card.btn.classList.toggle('locked', Boolean(missingReq));
      card.btn.classList.toggle('training', isActive);
      card.btn.classList.toggle('unaffordable', !missingReq && snap.credits < def.cost);

      if (missingReq) {
        card.lockEl.textContent = `NEED ${BUILDINGS[missingReq].shortName}`;
        card.progressEl.style.height = '0%';
        card.statusEl.textContent = '';
        card.countEl.textContent = '';
      } else {
        card.lockEl.textContent = '';
        card.countEl.textContent = count > 0 ? `x${count}` : '';
        if (isActive) {
          card.progressEl.style.height = `${Math.round((1 - q.progress) * 100)}%`;
          card.statusEl.textContent = `${Math.round(q.progress * 100)}%`;
        } else {
          card.progressEl.style.height = '0%';
          card.statusEl.textContent = '';
        }
      }
    }

    // Selection Inspector Bar
    if (snap.selectedSummary && !snap.fpsMode) {
      this.selHud.classList.remove('hidden');
      this.selTitle.textContent = snap.selectedSummary.title;
      this.selDetails.textContent = snap.selectedSummary.details;
      this.selHint.textContent = snap.selectedSummary.hint;
    } else {
      this.selHud.classList.add('hidden');
    }

    // Live Perf HUD
    this.perfFps.textContent = `${snap.perf.fps} FPS`;
    this.perfCalls.textContent = `${snap.perf.drawCalls} DC`;
    this.perfTris.textContent = `${(snap.perf.triangles / 1000).toFixed(1)}K TRI`;
  }
}
