import './styles.css';
import { GameEngine } from './game/engine';
import { SidebarUI } from './ui/sidebar';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const selectionBox = document.getElementById('selection-box') as HTMLElement;

let ui: SidebarUI | null = null;

const engine = new GameEngine(
  canvas,
  minimapCanvas,
  selectionBox,
  (snap) => ui?.update(snap),
  (msg, tone) => ui?.showEva(msg, tone)
);

ui = new SidebarUI(engine);
