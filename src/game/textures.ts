import * as THREE from 'three';
import { FactionTheme } from './types';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2d(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2d(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2d(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

// Crisp 4-band anime cel-shading gradient map (NearestFilter keeps sharp anime shadow steps!)
export function createToonGradientMap(): THREE.DataTexture {
  const bands = new Uint8Array([95, 165, 225, 255]);
  const tex = new THREE.DataTexture(bands, bands.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Procedural silky anime hair texture with fine strands & horizontal anime "angel-ring" highlight!
function createSilkyHairTexture(baseHex: string, hiHex: string, darkHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, darkHex);
  g.addColorStop(0.24, baseHex);
  g.addColorStop(0.36, hiHex);
  g.addColorStop(0.46, baseHex);
  g.addColorStop(0.82, baseHex);
  g.addColorStop(1, darkHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Fine vertical silky hair strands
  const rand = mulberry32(909);
  for (let i = 0; i < 320; i++) {
    const x = rand() * 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(25,10,25,0.14)';
    ctx.fillRect(x, 0, 1 + rand() * 1.8, 256);
  }
  // Classic bright anime hair angel-ring gloss band
  ctx.fillStyle = 'rgba(255, 245, 252, 0.34)';
  for (let x = 0; x < 256; x += 14) {
    const h = 14 + (x % 28 === 0 ? 10 : 0);
    ctx.fillRect(x, 76 + Math.sin(x * 0.15) * 6, 9, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// High-res realistic-anime heroine face texture (512x256) with sculpted shading, jewel eyes & glossy full rose lips
function createAnimeFaceTexture(eyeColor: string, lipColor = '#e3647e', skinHex = '#fad5c0'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const skinGrad = ctx.createRadialGradient(256, 124, 16, 256, 128, 195);
  skinGrad.addColorStop(0, '#ffe7d9');
  skinGrad.addColorStop(0.62, skinHex);
  skinGrad.addColorStop(1, '#e5b39c');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, 512, 256);

  const cx = 256;
  const cy = 128;

  // Warm sunlit rosy blush across cheekbones
  for (const sx of [-40, 40]) {
    const blush = ctx.createRadialGradient(cx + sx, cy + 18, 3, cx + sx, cy + 18, 28);
    blush.addColorStop(0, 'rgba(246, 108, 138, 0.42)');
    blush.addColorStop(1, 'rgba(246, 108, 138, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx + sx, cy + 18, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose bridge highlight & delicate contour
  ctx.fillStyle = 'rgba(255, 250, 246, 0.55)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 7, 3, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(176, 114, 96, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx - 2.2, cy + 19, 2.2, 1.3, 0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 2.2, cy + 19, 2.2, 1.3, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Sultry glossy almond anime eyes with lush winged lashes & gradient jewel irises
  for (const dir of [-1, 1]) {
    const ex = cx + dir * 32;
    const ey = cy - 4;

    // Rose-gold eyeshadow glow
    const shadow = ctx.createRadialGradient(ex + dir * 4, ey - 6, 4, ex, ey - 4, 26);
    shadow.addColorStop(0, 'rgba(218, 110, 146, 0.36)');
    shadow.addColorStop(1, 'rgba(218, 110, 146, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(ex, ey - 4, 26, 0, Math.PI * 2);
    ctx.fill();

    // Almond sclera
    ctx.fillStyle = '#fffefe';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 17.5, 13.8, dir * -0.09, 0, Math.PI * 2);
    ctx.fill();

    // Multi-tone jewel iris
    const ig = ctx.createLinearGradient(ex, ey - 12, ex, ey + 12);
    ig.addColorStop(0, '#160d24');
    ig.addColorStop(0.35, eyeColor);
    ig.addColorStop(0.82, '#ffd6ee');
    ig.addColorStop(1, '#ffffff');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(ex - dir * 1, ey + 0.5, 11.8, 12.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep pupil
    ctx.fillStyle = '#130b1f';
    ctx.beginPath();
    ctx.ellipse(ex - dir * 1, ey + 0.5, 5.8, 6.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sparkling dual anime catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 4.5, ey - 4.5, 4.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 4.4, ey + 5.0, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Bold winged dark eyeliner + flared outer lashes
    ctx.strokeStyle = '#1a0e1e';
    ctx.lineWidth = 5.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 16, ey + 1.5);
    ctx.quadraticCurveTo(ex, ey - 17, ex + dir * 22, ey - 6);
    ctx.stroke();

    // Delicate lower lash accent
    ctx.strokeStyle = 'rgba(42, 24, 46, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(ex - dir * 8, ey + 12);
    ctx.quadraticCurveTo(ex + dir * 4, ey + 14.5, ex + dir * 15, ey + 8);
    ctx.stroke();

    // Soft eyelid crease
    ctx.strokeStyle = 'rgba(130, 78, 72, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ex - dir * 12, ey - 13);
    ctx.quadraticCurveTo(ex, ey - 21, ex + dir * 15, ey - 14);
    ctx.stroke();

    // Graceful arched eyebrows
    ctx.strokeStyle = '#4a2636';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - dir * 14, ey - 22);
    ctx.quadraticCurveTo(ex + dir * 3, ey - 29, ex + dir * 17, ey - 21);
    ctx.stroke();
  }

  // Full sculpted glossy rose lips (Cupid's bow upper lip + plush lower lip + shine!)
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy + 35);
  ctx.quadraticCurveTo(cx - 6, cy + 29.5, cx, cy + 33);
  ctx.quadraticCurveTo(cx + 6, cy + 29.5, cx + 14, cy + 35);
  ctx.quadraticCurveTo(cx + 7, cy + 44.5, cx, cy + 44.5);
  ctx.quadraticCurveTo(cx - 7, cy + 44.5, cx - 14, cy + 35);
  ctx.closePath();
  ctx.fill();

  // Center lip shadow line
  ctx.strokeStyle = 'rgba(128, 36, 58, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 35.5);
  ctx.quadraticCurveTo(cx, cy + 37.5, cx + 12, cy + 35.5);
  ctx.stroke();

  // Wet lip gloss highlight
  ctx.fillStyle = 'rgba(255, 242, 248, 0.82)';
  ctx.beginPath();
  ctx.ellipse(cx + 2.5, cy + 39.5, 5.2, 1.8, -0.08, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface MaterialBank {
  gradientMap: THREE.DataTexture;
  stoneBase: THREE.MeshToonMaterial;
  stoneDark: THREE.MeshToonMaterial;
  plasterWhite: THREE.MeshToonMaterial;
  timberDark: THREE.MeshToonMaterial;
  vermilion: THREE.MeshToonMaterial;
  shojiGlow: THREE.MeshToonMaterial;
  hangarApron: THREE.MeshToonMaterial;
  roofTilePlayer: THREE.MeshToonMaterial;
  roofTileEnemy: THREE.MeshToonMaterial;
  goldTrim: THREE.MeshToonMaterial;
  chrome: THREE.MeshToonMaterial;
  steelLight: THREE.MeshToonMaterial;
  steelDark: THREE.MeshToonMaterial;
  windowDark: THREE.MeshToonMaterial;
  powerGlow: THREE.MeshToonMaterial;
  teslaGlow: THREE.MeshToonMaterial;
  tread: THREE.MeshToonMaterial;
  gunMetal: THREE.MeshToonMaterial;
  woodCrate: THREE.MeshToonMaterial;
  // Realistic-anime PBR heroine materials (soft subsurface-like skin, silky glossy hair, satin/leather outfits)
  skin: THREE.MeshPhysicalMaterial;
  animeFacePlayer: THREE.MeshPhysicalMaterial;
  animeFaceEnemy: THREE.MeshPhysicalMaterial;
  hairPink: THREE.MeshPhysicalMaterial;
  hairBlonde: THREE.MeshPhysicalMaterial;
  hairIndigo: THREE.MeshPhysicalMaterial;
  hairCrimson: THREE.MeshPhysicalMaterial;
  whiteCloth: THREE.MeshPhysicalMaterial;
  sockSheer: THREE.MeshPhysicalMaterial;
  sockWhite: THREE.MeshPhysicalMaterial;
  bootDark: THREE.MeshPhysicalMaterial;
  ribbonGold: THREE.MeshStandardMaterial;
  outfitPlayer: THREE.MeshPhysicalMaterial;
  outfitEnemy: THREE.MeshPhysicalMaterial;
  outfitCrimson: THREE.MeshPhysicalMaterial;
  // Team faction materials
  playerArmor: THREE.MeshToonMaterial;
  playerTrim: THREE.MeshToonMaterial;
  playerRoof: THREE.MeshToonMaterial;
  enemyArmor: THREE.MeshToonMaterial;
  enemyTrim: THREE.MeshToonMaterial;
  enemyRoof: THREE.MeshToonMaterial;
  setFaction: (faction: FactionTheme) => void;
}

export function createMaterialBank(maxAnisotropy = 8): MaterialBank {
  const aniso = Math.min(maxAnisotropy, 8);
  const gradientMap = createToonGradientMap();

  // 1. Japanese Ishigaki Castle Stone Foundation
  const stoneTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      const rand = mulberry32(701);
      ctx.fillStyle = '#8b8d92';
      ctx.fillRect(0, 0, s, s);
      // Polygonal masonry blocks
      for (let row = 0; row < 6; row++) {
        const y = (row / 6) * s;
        const h = s / 6;
        let x = -(row % 2) * 24;
        while (x < s) {
          const w = 36 + Math.floor(rand() * 34);
          const shade = 124 + Math.floor((rand() - 0.5) * 40);
          ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
          ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
          ctx.strokeStyle = '#484b52';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
          x += w;
        }
      }
    },
    1,
    aniso
  );

  // 2. Scalloped Japanese Kawara Roof Tiles
  const kawaraTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#c8ced8';
      ctx.fillRect(0, 0, s, s);
      const cols = 8;
      const rows = 8;
      const cw = s / cols;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const y = r * rh;
          ctx.fillStyle = r % 2 === 0 ? '#eef2f8' : '#dde3ee';
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 2, cw - 4, rh - 3, [2, 2, 10, 10]);
          ctx.fill();
          ctx.strokeStyle = 'rgba(35,40,56,0.5)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    },
    2,
    aniso
  );

  // 3. Warm Japanese Shoji Paper Lattice Screen
  const shojiTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#fff3d4';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#5a3825';
      ctx.lineWidth = 6;
      const step = 32;
      for (let i = 0; i <= s; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, s);
        ctx.moveTo(0, i);
        ctx.lineTo(s, i);
        ctx.stroke();
      }
      ctx.lineWidth = 10;
      ctx.strokeRect(4, 4, s - 8, s - 8);
    },
    1,
    aniso
  );

  // 4. Clean White Shikkui Castle Plaster with Dark Timber Framing
  const plasterTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#faf5ed';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#4a3228';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, s - 8, s - 8);
      ctx.beginPath();
      ctx.moveTo(s / 2, 0);
      ctx.lineTo(s / 2, s);
      ctx.moveTo(0, s * 0.72);
      ctx.lineTo(s, s * 0.72);
      ctx.stroke();
    },
    1,
    aniso
  );

  // 5. Anime Courtyard / Hangar Paved Stone Apron with Gold/Crimson Trim
  const apronTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d6cfc2';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#9c9488';
      ctx.lineWidth = 2;
      for (let i = 0; i <= s; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, s);
        ctx.moveTo(0, i);
        ctx.lineTo(s, i);
        ctx.stroke();
      }
      // Gold & vermilion anime apron edge strips
      ctx.fillStyle = '#e8b938';
      ctx.fillRect(0, 0, s, 14);
      ctx.fillRect(0, s - 14, s, 14);
      ctx.fillStyle = '#d93852';
      ctx.fillRect(0, 14, s, 6);
      ctx.fillRect(0, s - 20, s, 6);
    },
    1,
    aniso
  );

  const toon = (params: THREE.MeshToonMaterialParameters) =>
    new THREE.MeshToonMaterial({ gradientMap, ...params });

  const playerArmor = toon({ color: new THREE.Color('#e8436e') });
  const playerTrim = toon({ color: new THREE.Color('#ff739b'), side: THREE.DoubleSide });
  const playerRoof = toon({ map: kawaraTex, color: new THREE.Color('#c92d57') });

  const enemyArmor = toon({ color: new THREE.Color('#4d3ea8') });
  const enemyTrim = toon({ color: new THREE.Color('#7a68e8'), side: THREE.DoubleSide });
  const enemyRoof = toon({ map: kawaraTex, color: new THREE.Color('#3c2f87') });

  const animeFacePlayer = new THREE.MeshPhysicalMaterial({
    map: createAnimeFaceTexture('#e33e82', '#e86c84'),
    roughness: 0.48,
    metalness: 0.0,
    sheen: 0.35,
    sheenColor: new THREE.Color('#ffd8cc'),
    sheenRoughness: 0.65,
  });
  const animeFaceEnemy = new THREE.MeshPhysicalMaterial({
    map: createAnimeFaceTexture('#7452f0', '#c8507a'),
    roughness: 0.48,
    metalness: 0.0,
    sheen: 0.35,
    sheenColor: new THREE.Color('#ffd8cc'),
    sheenRoughness: 0.65,
  });

  const outfitPlayer = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e22d62'),
    roughness: 0.36,
    metalness: 0.08,
    sheen: 0.75,
    sheenColor: new THREE.Color('#ff9ec0'),
    sheenRoughness: 0.38,
    side: THREE.DoubleSide,
  });
  const outfitEnemy = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#4a37a8'),
    roughness: 0.36,
    metalness: 0.1,
    sheen: 0.75,
    sheenColor: new THREE.Color('#a494ff'),
    sheenRoughness: 0.38,
    side: THREE.DoubleSide,
  });
  const outfitCrimson = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c81f3b'),
    roughness: 0.34,
    metalness: 0.06,
    sheen: 0.8,
    sheenColor: new THREE.Color('#ff8aa2'),
    sheenRoughness: 0.35,
    side: THREE.DoubleSide,
  });

  const bank: MaterialBank = {
    gradientMap,
    stoneBase: toon({ map: stoneTex, color: 0xcbd0d6 }),
    stoneDark: toon({ map: stoneTex, color: 0x7e838e }),
    plasterWhite: toon({ map: plasterTex, color: 0xfffaf2 }),
    timberDark: toon({ color: 0x4b2f24 }),
    vermilion: toon({ color: 0xd93530 }),
    shojiGlow: toon({ map: shojiTex, color: 0xfff4d6, emissive: 0xffb84d, emissiveIntensity: 0.42 }),
    hangarApron: toon({ map: apronTex, color: 0xffffff }),
    roofTilePlayer: playerRoof,
    roofTileEnemy: enemyRoof,
    goldTrim: toon({ color: 0xf5c443, emissive: 0x5c3c00, emissiveIntensity: 0.18 }),
    chrome: toon({ color: 0xedf4fa }),
    steelLight: toon({ color: 0xdbe2ec }),
    steelDark: toon({ color: 0x4b5366 }),
    windowDark: toon({ color: 0x202536 }),
    powerGlow: toon({ color: 0x62f2ff, emissive: 0x1ed4ff, emissiveIntensity: 0.9 }),
    teslaGlow: toon({ color: 0xffd4ff, emissive: 0x7a7cff, emissiveIntensity: 1.1 }),
    tread: toon({ color: 0x2c2f3b }),
    gunMetal: toon({ color: 0x3b4154 }),
    woodCrate: toon({ color: 0xb07c4b }),
    skin: new THREE.MeshPhysicalMaterial({
      color: 0xfbd8c6,
      roughness: 0.42,
      metalness: 0.0,
      sheen: 0.55,
      sheenColor: new THREE.Color('#ffdfd2'),
      sheenRoughness: 0.52,
      clearcoat: 0.14,
      clearcoatRoughness: 0.48,
    }),
    animeFacePlayer,
    animeFaceEnemy,
    hairPink: new THREE.MeshPhysicalMaterial({
      map: createSilkyHairTexture('#ff7aa8', '#ffcce0', '#b83c6b'),
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
      sheen: 0.75,
      sheenColor: new THREE.Color('#ffe0ee'),
    }),
    hairBlonde: new THREE.MeshPhysicalMaterial({
      map: createSilkyHairTexture('#f7c75c', '#fff0b8', '#b58024'),
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    }),
    hairIndigo: new THREE.MeshPhysicalMaterial({
      map: createSilkyHairTexture('#2b2657', '#7b74cf', '#14112e'),
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.1,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
      sheen: 0.7,
      sheenColor: new THREE.Color('#958cf0'),
    }),
    hairCrimson: new THREE.MeshPhysicalMaterial({
      map: createSilkyHairTexture('#b82046', '#ff7096', '#690f26'),
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    }),
    whiteCloth: new THREE.MeshPhysicalMaterial({
      color: 0xfffbff,
      roughness: 0.44,
      metalness: 0.02,
      sheen: 0.55,
      sheenColor: new THREE.Color('#ffffff'),
      side: THREE.DoubleSide,
    }),
    sockSheer: new THREE.MeshPhysicalMaterial({
      color: 0x241d2e,
      roughness: 0.36,
      metalness: 0.05,
      sheen: 0.72,
      sheenColor: new THREE.Color('#8c78a8'),
      sheenRoughness: 0.35,
    }),
    sockWhite: new THREE.MeshPhysicalMaterial({
      color: 0xfff7fb,
      roughness: 0.4,
      metalness: 0.02,
      sheen: 0.65,
      sheenColor: new THREE.Color('#ffe3f0'),
    }),
    bootDark: new THREE.MeshPhysicalMaterial({
      color: 0x1c1624,
      roughness: 0.22,
      metalness: 0.15,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    }),
    ribbonGold: new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      roughness: 0.26,
      metalness: 0.72,
      side: THREE.DoubleSide,
    }),
    outfitPlayer,
    outfitEnemy,
    outfitCrimson,
    playerArmor,
    playerTrim,
    playerRoof,
    enemyArmor,
    enemyTrim,
    enemyRoof,
    setFaction(faction: FactionTheme) {
      if (faction === 'sakura') {
        playerArmor.color.set('#e8436e');
        playerTrim.color.set('#ff739b');
        playerRoof.color.set('#c92d57');
        outfitPlayer.color.set('#e22d62');
        enemyArmor.color.set('#4d3ea8');
        enemyTrim.color.set('#7a68e8');
        enemyRoof.color.set('#3c2f87');
        outfitEnemy.color.set('#4a37a8');
      } else {
        playerArmor.color.set('#2c82e8');
        playerTrim.color.set('#5eb5ff');
        playerRoof.color.set('#1f63b8');
        outfitPlayer.color.set('#1f72db');
        enemyArmor.color.set('#d93852');
        enemyTrim.color.set('#ff6680');
        enemyRoof.color.set('#b0253c');
        outfitEnemy.color.set('#c92a4a');
      }
    },
  };

  return bank;
}

// Classic Anime Game Cameo Portraits (Cute Anime Girls + Japanese Castles/Dojo/Pagoda + Anime Tanks!)
export function generateCameoDataUrl(id: string, faction: FactionTheme): string {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 68;
  const ctx = c.getContext('2d')!;
  const teamMain = faction === 'sakura' ? '#e8436e' : '#2c82e8';
  const teamBright = faction === 'sakura' ? '#ff7aa2' : '#66baff';
  const roofCol = faction === 'sakura' ? '#b8254d' : '#1e5ba8';

  // Vibrant anime spring sky & blossom backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, 68);
  bg.addColorStop(0, '#5fb8f5');
  bg.addColorStop(0.55, '#b8e4ff');
  bg.addColorStop(0.58, '#5eb058');
  bg.addColorStop(1, '#3d7d3d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 96, 68);

  // Cute drifting sakura petal dots in background
  ctx.fillStyle = 'rgba(255, 212, 230, 0.85)';
  ctx.beginPath();
  ctx.arc(14, 12, 2.5, 0, Math.PI * 2);
  ctx.arc(82, 16, 2.2, 0, Math.PI * 2);
  ctx.arc(74, 8, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  switch (id) {
    case 'power': {
      // Japanese Spirit Shrine with glowing cyan lanterns
      ctx.fillStyle = '#8b8e96';
      ctx.fillRect(14, 46, 68, 12);
      ctx.fillStyle = '#fff8ee';
      ctx.fillRect(22, 28, 52, 20);
      // Curved pagoda roof
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(10, 30);
      ctx.lineTo(24, 16);
      ctx.lineTo(72, 16);
      ctx.lineTo(86, 30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f5c443';
      ctx.fillRect(24, 14, 48, 3);
      // Glowing cyan spirit lanterns
      for (const x of [28, 60]) {
        ctx.fillStyle = '#58f2ff';
        ctx.beginPath();
        ctx.arc(x + 4, 38, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'barracks': {
      // Sakura Dojo + Vermilion Torii Gate!
      ctx.fillStyle = '#d4cbb8';
      ctx.fillRect(10, 48, 76, 10);
      ctx.fillStyle = '#fff8ee';
      ctx.fillRect(18, 28, 60, 22);
      ctx.fillStyle = '#ffeab8';
      ctx.fillRect(34, 34, 28, 16);
      // Sweeping tiled dojo roof
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(8, 30);
      ctx.lineTo(24, 15);
      ctx.lineTo(72, 15);
      ctx.lineTo(88, 30);
      ctx.closePath();
      ctx.fill();
      // Vermilion Torii gate in front
      ctx.fillStyle = '#e03530';
      ctx.fillRect(28, 36, 5, 22);
      ctx.fillRect(63, 36, 5, 22);
      ctx.fillRect(22, 34, 52, 5);
      ctx.fillRect(25, 41, 46, 3);
      break;
    }
    case 'warfactory': {
      // Japanese Anime Armor Hangar
      ctx.fillStyle = '#c8c0b0';
      ctx.fillRect(8, 46, 80, 12);
      ctx.fillStyle = '#f5c443';
      ctx.fillRect(12, 52, 72, 4);
      ctx.fillStyle = '#f7f2e8';
      ctx.fillRect(14, 22, 68, 26);
      // Curved hangar roof
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(6, 24);
      ctx.lineTo(20, 12);
      ctx.lineTo(76, 12);
      ctx.lineTo(90, 24);
      ctx.closePath();
      ctx.fill();
      // Open bay with anime tank inside
      ctx.fillStyle = '#222638';
      ctx.fillRect(24, 28, 48, 20);
      ctx.fillStyle = teamBright;
      ctx.fillRect(34, 37, 28, 9);
      ctx.fillRect(41, 31, 14, 7);
      break;
    }
    case 'refinery': {
      // Crystal Pavilion
      ctx.fillStyle = '#8b8e96';
      ctx.fillRect(10, 46, 76, 12);
      ctx.fillStyle = '#fff6e8';
      ctx.fillRect(14, 24, 46, 24);
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(8, 26);
      ctx.lineTo(20, 14);
      ctx.lineTo(54, 14);
      ctx.lineTo(66, 26);
      ctx.closePath();
      ctx.fill();
      // Glowing spirit crystals!
      ctx.fillStyle = '#ffd64d';
      ctx.beginPath();
      ctx.moveTo(64, 46);
      ctx.lineTo(74, 22);
      ctx.lineTo(84, 46);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff9be0';
      ctx.beginPath();
      ctx.moveTo(58, 46);
      ctx.lineTo(66, 30);
      ctx.lineTo(74, 46);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'radar': {
      // 3-Tier Japanese Star Pagoda
      ctx.fillStyle = '#8b8e96';
      ctx.fillRect(20, 50, 56, 8);
      for (let i = 0; i < 3; i++) {
        const w = 54 - i * 12;
        const y = 42 - i * 12;
        ctx.fillStyle = '#fff8ee';
        ctx.fillRect(48 - w * 0.36, y, w * 0.72, 10);
        ctx.fillStyle = roofCol;
        ctx.beginPath();
        ctx.moveTo(48 - w * 0.56, y + 2);
        ctx.lineTo(48 - w * 0.35, y - 5);
        ctx.lineTo(48 + w * 0.35, y - 5);
        ctx.lineTo(48 + w * 0.56, y + 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#f5c443';
      ctx.fillRect(46, 4, 4, 12);
      ctx.fillStyle = '#70f2ff';
      ctx.beginPath();
      ctx.arc(48, 8, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'turret': {
      // Yagura Watchtower Turret
      ctx.fillStyle = '#8c9099';
      ctx.fillRect(24, 36, 48, 22);
      ctx.fillStyle = '#fff7ec';
      ctx.fillRect(30, 24, 36, 14);
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(20, 26);
      ctx.lineTo(32, 15);
      ctx.lineTo(64, 15);
      ctx.lineTo(76, 26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#32384c';
      ctx.fillRect(58, 28, 26, 4);
      ctx.fillRect(58, 33, 26, 4);
      break;
    }
    case 'tesla': {
      // Raijin Lightning Spire
      const glow = ctx.createRadialGradient(48, 18, 2, 48, 18, 24);
      glow.addColorStop(0, 'rgba(255,165,255,0.95)');
      glow.addColorStop(1, 'rgba(110,120,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(18, 0, 60, 48);
      ctx.fillStyle = '#e03530';
      ctx.fillRect(30, 44, 36, 14);
      ctx.fillRect(43, 18, 10, 28);
      ctx.fillStyle = '#f5c443';
      ctx.fillRect(33, 36, 30, 4);
      ctx.fillRect(36, 27, 24, 4);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(48, 15, 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'wall': {
      // Traditional White Plaster Castle Wall + Tiled Roof
      ctx.fillStyle = '#8b8e96';
      ctx.fillRect(10, 44, 76, 14);
      ctx.fillStyle = '#fff9f0';
      ctx.fillRect(10, 28, 76, 18);
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(6, 30);
      ctx.lineTo(14, 20);
      ctx.lineTo(82, 20);
      ctx.lineTo(90, 30);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'rifle': {
      // Cute Classic Anime Twin-Tail Sailor Rifle Girl Portrait!
      const hair = faction === 'sakura' ? '#ff8bb3' : '#ffd773';
      // Back twin-tails
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.ellipse(24, 34, 11, 20, 0.25, 0, Math.PI * 2);
      ctx.ellipse(72, 34, 11, 20, -0.25, 0, Math.PI * 2);
      ctx.fill();
      // Sailor uniform shoulders + ribbon
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(30, 44, 36, 24, 10);
      ctx.fill();
      ctx.fillStyle = teamMain;
      ctx.beginPath();
      ctx.moveTo(32, 44);
      ctx.lineTo(48, 56);
      ctx.lineTo(64, 44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffcb42';
      ctx.beginPath();
      ctx.arc(48, 55, 4.5, 0, Math.PI * 2);
      ctx.fill();
      // Anime face
      ctx.fillStyle = '#ffe3d2';
      ctx.beginPath();
      ctx.arc(48, 28, 17, 0, Math.PI * 2);
      ctx.fill();
      // Bangs
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.arc(48, 22, 18, Math.PI, 0);
      ctx.lineTo(66, 26);
      ctx.lineTo(56, 21);
      ctx.lineTo(48, 27);
      ctx.lineTo(40, 21);
      ctx.lineTo(30, 26);
      ctx.closePath();
      ctx.fill();
      // Big anime eyes + blush
      for (const sx of [-7, 7]) {
        ctx.fillStyle = '#24152c';
        ctx.beginPath();
        ctx.ellipse(48 + sx, 30, 3.6, 4.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = teamBright;
        ctx.beginPath();
        ctx.arc(48 + sx, 31.5, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(48 + sx - 1.2, 28.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,110,145,0.45)';
        ctx.beginPath();
        ctx.ellipse(48 + sx * 1.4, 35, 3.2, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Cute ribbon hair ties
      ctx.fillStyle = teamMain;
      ctx.fillRect(24, 18, 8, 5);
      ctx.fillRect(64, 18, 8, 5);
      break;
    }
    case 'rocket': {
      // Cute Miko Shrine-Maiden Rocket Girl Portrait!
      const hair = '#312c5c';
      // Flowing dark ponytail
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.ellipse(66, 36, 12, 22, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // White miko top + red hakama collar
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(28, 44, 40, 24, 10);
      ctx.fill();
      ctx.fillStyle = '#e03530';
      ctx.fillRect(42, 46, 12, 22);
      // Face
      ctx.fillStyle = '#ffe3d2';
      ctx.beginPath();
      ctx.arc(46, 28, 17, 0, Math.PI * 2);
      ctx.fill();
      // Hime-cut bangs
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.arc(46, 22, 18, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(28, 22, 6, 22);
      ctx.fillRect(58, 22, 6, 22);
      // Big golden/red shrine ribbon
      ctx.fillStyle = '#ff425e';
      ctx.beginPath();
      ctx.moveTo(56, 12);
      ctx.lineTo(74, 8);
      ctx.lineTo(70, 20);
      ctx.closePath();
      ctx.fill();
      // Sparkling anime eyes
      for (const sx of [-6.5, 6.5]) {
        ctx.fillStyle = '#20142a';
        ctx.beginPath();
        ctx.ellipse(46 + sx, 30, 3.5, 4.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff5a7a';
        ctx.beginPath();
        ctx.arc(46 + sx, 31.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(46 + sx - 1.1, 28.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Starlight rocket tube peeking over shoulder
      ctx.fillStyle = '#f5c443';
      ctx.fillRect(66, 20, 24, 9);
      break;
    }
    case 'tank': {
      // Cute Cel-Shaded Sakura Medium Tank
      ctx.fillStyle = '#2b2f3d';
      ctx.beginPath();
      ctx.roundRect(14, 39, 66, 15, 7);
      ctx.fill();
      ctx.fillStyle = teamMain;
      ctx.beginPath();
      ctx.roundRect(18, 30, 58, 12, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(22, 34, 50, 3);
      ctx.fillStyle = teamBright;
      ctx.beginPath();
      ctx.roundRect(30, 19, 30, 13, 6);
      ctx.fill();
      ctx.fillStyle = '#3b4154';
      ctx.fillRect(58, 23, 28, 5);
      break;
    }
    case 'heavy_tank': {
      // Shogun Twin-Barrel Anime Heavy Tank
      ctx.fillStyle = '#242836';
      ctx.beginPath();
      ctx.roundRect(10, 38, 74, 17, 7);
      ctx.fill();
      ctx.fillStyle = teamMain;
      ctx.beginPath();
      ctx.roundRect(14, 28, 66, 14, 5);
      ctx.fill();
      ctx.fillStyle = '#f5c443';
      ctx.fillRect(18, 33, 58, 3);
      ctx.fillStyle = teamBright;
      ctx.beginPath();
      ctx.roundRect(24, 17, 36, 13, 5);
      ctx.fill();
      // Gold samurai crest
      ctx.fillStyle = '#f5c443';
      ctx.beginPath();
      ctx.moveTo(38, 17);
      ctx.lineTo(44, 8);
      ctx.lineTo(50, 17);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#323748';
      ctx.fillRect(58, 19, 30, 4);
      ctx.fillRect(58, 25, 30, 4);
      break;
    }
    case 'harvester': {
      ctx.fillStyle = '#2b2f3d';
      ctx.beginPath();
      ctx.roundRect(14, 42, 66, 13, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(50, 24, 28, 20, 6);
      ctx.fill();
      ctx.fillStyle = teamMain;
      ctx.fillRect(50, 32, 28, 6);
      ctx.fillStyle = '#8e96a8';
      ctx.fillRect(16, 26, 34, 18);
      ctx.fillStyle = '#ffd64d';
      ctx.beginPath();
      ctx.moveTo(20, 26);
      ctx.lineTo(33, 14);
      ctx.lineTo(46, 26);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();

  // Warm gold classic anime frame border
  ctx.strokeStyle = 'rgba(245, 204, 96, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 94, 66);
  return c.toDataURL('image/png');
}
