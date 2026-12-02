# Sakura Command (FPS / RTS Three.js Prototype)

A **Red Alert '95–inspired** real-time strategy base builder with a toggleable **First-Person Base Inspect (`V`)** camera inside the same Three.js world — themed around cel-shaded Japanese architecture, cherry-blossom landscapes, and real rigged 3D `.vrm` anime characters powered by `@pixiv/three-vrm`.

## Quick Start

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5173/** to play, or **http://127.0.0.1:5173/vrm-gallery.html** to spin all 6 rigged `.vrm` characters in a 360° 3D studio turntable.

## Gameplay & Controls

- **Build Your Base (Right Sidebar — Structures):**
  - **Spirit Shrine (`$300`)** — Generates `+100` power
  - **Sakura Dojo (`$400`)** — Trains **Rifle Girls** & **Miko Rocket Girls** who march out through the Torii gate
  - **Armor Hangar (`$1200`)** — Produces **Sakura Medium Tanks** & **Shogun Twin-Barrel Heavy Tanks** rolling through animated sliding bay doors
  - **Crystal Pavilion (`$1100`)** — Deploys an autonomous **Kitsune Harvester** to mine Spirit Crystals for credits
  - **Star Pagoda (`$750`)** — Enhances tactical radar and unlocks **Shogun Heavy Tanks** & **Raijin Lightning Spires**
  - **Yagura Turret (`$450`)**, **Raijin Spire (`$1000`)**, and **Castle Walls (`$100`)** — Base perimeter defenses
- **Controls:**
  - `LMB` / Drag — Select unit, box-select squad, or place building
  - `RMB` — Move in formation (auto-routes across the river bridge), attack target, set Dojo/Hangar rally point, or cancel placement
  - `WASD` / Arrow Keys / Middle-Mouse Drag / Minimap Click — Pan camera
  - Scroll Wheel — Zoom orthographic RTS camera
  - `V` — Toggle **First-Person Ground View** (`WASD` walk, click viewport for mouse look, `V` or `ESC` to return)
  - `R` / `X` / `H` — Repair mode, Sell mode (50% refund), Center on Castle Keep
  - **SEND RAID** (top bar) — Spawns an enemy Shadow Clan wave across the vermilion bridge

## Tech & Performance Notes

- **Stack:** Vite, TypeScript, Three.js, `@pixiv/three-vrm`
- **Single World, Dual Cameras:** Screen-aligned orthographic bird's-eye camera for classic Red Alert '95 RTS readability + perspective eye-level camera for first-person walkthroughs.
- **Instanced & Shared GPU Assets:** Cherry-blossom forests, boulders, drifting sakura petals, mineable Spirit Crystals, projectiles, and explosions use `InstancedMesh` pools.
- **60 FPS Multi-VRM Roster:** Each `.vrm` character in `public/vrm/` is loaded once in the background and instantiated via `SkeletonUtils.clone()`, sharing GPU buffers and textures across squads with stripped MToon `BackSide` outline passes and zero-allocation procedural bone animation.

## Project Structure

- `src/game/engine.ts` — Main Three.js loop, dual RTS/FPS cameras, grid placement, queues, combat AI, minimap
- `src/game/vrmRoster.ts` — Background VRM loader, `SkeletonUtils.clone` pooling, procedural skeletal animations
- `src/game/models.ts` — Procedural Japanese architecture, animated hangar doors, anime tanks, fallback units
- `src/game/terrain.ts` — Spring valley terrain, river & vermilion bridge, instanced sakura forests & drifting petals
- `src/game/textures.ts` — Procedural toon/PBR textures, anime cameo icons
- `src/game/effects.ts` — Pooled explosions, projectiles, and 3D Raijin lightning arcs
- `src/game/audio.ts` — Procedural Web Audio SFX synthesizer
- `src/ui/sidebar.ts` — Lacquer & gold RTS sidebar, rolling credits, vertical power bar, build queues
- `vrm-gallery.html` & `src/vrm-gallery.ts` — Interactive 360° turntable viewer for staged `.vrm` models

## 3D VRM Sample Credits & Licenses

The prototype bundles 6 publicly available sample `.vrm` avatars in `public/vrm/`:

- **Vita**, **Victoria Rubin**, **Sendagaya Shino**, **Darkness Shibu** — CC0 (from [madjin/vrm-samples](https://github.com/madjin/vrm-samples))
- **AvatarSample B** — VRoid Official Sample (Commercial use allowed, from [madjin/vrm-samples](https://github.com/madjin/vrm-samples))
- **Alicia Solid** — © DWANGO Co., Ltd. ([License terms](https://3d.nicovideo.jp/alicia/rule.html), from [vrm-c/UniVRM](https://github.com/vrm-c/UniVRM))

You can drop any custom `.vrm` character exported from [VRoid Studio](https://vroid.com/en/studio) into `public/vrm/` and register it in `src/game/vrmRoster.ts`.
