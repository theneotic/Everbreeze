# EverBreeze — Project Memory

## Current Status
- **Active Milestone:** Milestone 1 — *"Studio Breeze & Living Loop"* (Implemented & Verified)
- **Date:** December 11, 2026

## What Was Built
1. **Project Foundation & Capacitor 8 Shell**
   - Vite + TypeScript + Three.js `0.187.0` + Vitest + Capacitor 8 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`, `@capacitor/haptics`, `@capacitor/status-bar`).
   - Preserved `capacitor.config.ts` (`com.valecrest.everbreeze`) and `.github/workflows/build-apk.yml` (fixed unescaped Python quote syntax inside the `AndroidManifest.xml` `sensorLandscape` step so GitHub Actions executes cleanly).
2. **Owned CC0 Binary `.glb` Assets (`public/assets/` + `src/data/asset-catalogue.json`)**
   - Converted all 8 studio `.obj`/`.mtl` props from `s:\cozybreeze\models\` (`Bed_King`, `Couch_Medium1`, `Drawer_2`, `Chair_3`, `Light_Floor1`, `Houseplant_6`, `Kitchen_Bar` combined from `Kitchen_2Drawers + Kitchen_Sink`, and `Door_3`) into normalized `1 unit = 1 meter` bottom-center `(0,0,0)` `.glb` files via `scripts/build-glb-assets.mjs` (preserving linear `.mtl` diffuse colors with warm daylight balance).
   - Exported all 4 rigged & animated male outfits (`Male_Casual`, `Male_Shirt`, `Male_LongSleeve`, `Male_Suit`, exact `1834`/`1836`/`1952`/`2040` tris, 28-bone skeleton, 7 clips: `idle`, `walk`, `run`, `sit`, `type`, `clap`, `nap`) into `.glb` and staged `UAL2_Standard.glb` under `public/assets/animations/`.
3. **Pure TypeScript Simulation (`src/engine/`)**
   - `thermalGrid.ts`: `28x28` thermal-airflow solver for the `9.0m x 8.0m` studio (`outdoorTempC = 36°C`, window breeze, blinds solar shading, ceiling fan swirl, split AC jet, solid furniture collision obstacles, `feelsLikeC`, and `comfortPct`).
   - `economy.ts`: `$250` starting cash, comfort-scaled `$/min` passive income, and the 4 M1 upgrades (`window_seal`, `bldc_fan`, `split_ac`, `espresso_bar`).
   - `saveManager.ts`: Offline `localStorage` persistence (`everbreeze_save_v1`) with `sanitizeSave()`.
   - `audio.ts`: Minimal 3-sound WebAudio controller (switch click, fan hum, earn chime).
   - `simulationLoop.ts`: Decoupled `50ms` simulation loop with zero imports from `three` or DOM and zero gameplay math inside `requestAnimationFrame`.
4. **Sunlit 3D Studio & Two-Thumb Landscape HUD (`src/scene/`, `src/ui/`)**
   - Three.js `0.187.0` renderer (`PCFShadowMap`, `ACESFilmicToneMapping`, DPR <= `1.5`, `performance.now()` delta loop, `.dispose()` cleanup).
   - Single-draw-call `64`-trail temperature-colored 3D `AirflowRibbons`, `InstancedMesh` Venetian blinds, animated `Male_Casual.glb` character, 3 cameras (`ISO 3D`, `3RD`, `1ST`), single-finger orbit + two-finger pinch-to-zoom, interactive Window, Blinds, Ceiling Fan, Split AC, Sofa (with aligned cushion sit pose), Desk, and lounge TV on `Drawer_2`.
   - Frosted-glass monochrome landscape HUD (`env(safe-area-inset-*)` padding, zero emoji clutter, virtual thumbstick, `INTERACT` button + context cue, dismissible portrait rotate prompt, Upgrades & Settings modals, soft screen-orientation lock, and Capacitor `backButton` stack).

## Verified Results
- `npx tsc --noEmit`: Passed (`0` errors).
- `npm test -- --run`: Passed (`8/8` tests in `tests/engine.test.ts`).
- `npm run build`: Clean Vite production bundle in `dist/` with all `.glb` models parsed cleanly by `GLTFLoader`.
- **M1 Asset Budget**: `25` GLB meshes (`6,712` tris) + `64`-ribbon mesh (`1,152` tris) + `InstancedMesh` blinds + procedural studio (`< 56` total scene meshes, `< 9,000` triangles total).
- **Live Browser QA (`http://127.0.0.1:5174/`)**: Verified at `1280x720` desktop and `800x360` landscape mobile with `0` console errors, `0` failed requests, working `ISO 3D / 3RD / 1ST` cameras, `FLOW / SHDW` toggles, thumbstick movement, sofa sit interaction, upgrade purchase (`$80`), and `localStorage` reload persistence.

## Next Steps (Milestone 2 Preview)
- Furniture Move/Rotate layout editing with live airflow wake recalculation.
- Autonomous resident routines (`sofa`, `desk`, `bed`), 4-outfit wardrobe switcher (`Male_Shirt`, `Male_LongSleeve`, `Male_Suit`), and roaming Mochi the Cat.
- Push repository to GitHub (`theneotic/everbreeze`) to trigger `.github/workflows/build-apk.yml` Android APK build.
