# Milestone 1 Specification — "Studio Breeze & Living Loop"

## 1. Two-Thumb Landscape HUD Wireframe

```text
+-----------------------------------------------------------------------------------+
| [safe-area]  [ 26.4°C · COZY 84% ]  [ +$18/m ]            [ $340 ] [UPGRADES] [⚙] |
|                                                                                   |
|                                                                     [ISO|3RD|1ST] |
|                                                                     [FLOW] [SHDW] |
|                         3D SUNLIT STUDIO VIEWPORT                                 |
|                    (Touch-drag right side to orbit/look)                          |
|                                                                                   |
|      ( O )                                                        [ INTERACT ]    |
|   Left Virtual                                                    (Context cue:   |
|    Thumbstick                                                     "Toggle AC")    |
+-----------------------------------------------------------------------------------+
```

- Every HUD element uses `pointer-events: auto` while the overlay container uses `pointer-events: none` so touch-dragging on the canvas never gets blocked.
- All edge margins include `max(12px, env(safe-area-inset-*))`.

---

## 2. Core Simulation Modules (`src/engine/`)

### A. `thermalGrid.ts` (Pure TypeScript, `28 x 28` Studio Grid)
- Represents the `9.0m x 8.0m` apartment floor plan.
- **Inputs:** `outdoorTempC` (`36°C` default afternoon sun), `windowOpen` (`boolean`), `fanOn` (`boolean`), `acOn` (`boolean`), `blindsClosed` (`boolean`), and solid furniture AABBs (`bed`, `sofa`, `desk`).
- **Step (`dt`):**
  - Diffuses temperature across open cells and advects cool air plumes from the Split AC (`19°C` jet) and Ceiling Fan radial downdraft while blocking flow through solid furniture cells.
  - Computes local `feelsLikeC` at the player's `(x, z)` position (`tempC - windSpeed * 1.4`).
  - Maps `feelsLikeC` to `comfortPct` (`0–100%`, peaking at `100%` between `22.5°C` and `25.5°C`).

### B. `economy.ts` (Pure TypeScript)
- Starting cash: `$250`.
- Passive income rate: `baseRate ($10/min) * (0.5 + comfortPct / 100)`.
- **M1 Upgrades (`4` total):**
  1. `window_seal` — *Insulated Window Blinds* (`$80`): Cuts solar heat gain by `55%` when closed.
  2. `bldc_fan` — *BLDC Ceiling Fan* (`$140`): Boosts airflow velocity by `1.45x` with lower noise.
  3. `split_ac` — *Inverter Split AC* (`$260`): Unlocks active `19°C` chilled jet cooling.
  4. `espresso_bar` — *Studio Espresso Corner* (`$220`): Adds `+35%` passive focus income bonus.

### C. `saveManager.ts` (Pure TypeScript)
- Key: `everbreeze_save_v1` in `localStorage`.
- Stores `{ version: 1, cash, upgrades, devices, playerPos, playerYaw, cameraMode, shadowsEnabled }`.
- Includes `sanitizeSave(raw)` with safe defaults so corrupted JSON never crashes boot.

---

## 3. 3D Scene & Visuals (`src/scene/`)
- **Renderer:** `THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })`, `toneMapping = THREE.ACESFilmicToneMapping`, `toneMappingExposure = 1.05`, `shadowMap.type = THREE.PCFShadowMap`.
- **Airflow Ribbons:** `64` lightweight animated ribbon trails sampling velocity & temperature from `thermalGrid.ts` (`#38bdf8` cool cyan -> `#34d399` cozy mint -> `#fbbf24` warm amber -> `#fb7185` hot coral).
- **Raycasting & Proximity:** Highlight nearest interactable (`Window`, `Ceiling Fan`, `Split AC`, `Sofa`, `Desk`) when player is within `1.8m` (or tapped directly) and display its action label on the right-thumb `INTERACT` button.

---

## 4. Acceptance Criteria (All Must Pass)
1. **Landscape & Safe Areas:** Renders cleanly in landscape at `800x360` (mobile) and `1280x720` (desktop) with zero overlapping buttons or clipped notches.
2. **Touch Controls:** Left thumbstick moves player smoothly with wall/furniture collision; right-side touch drag orbits camera without fighting the joystick.
3. **Live Physics Loop:** Turning on Fan/AC or opening/closing Window visibly shifts ribbon colors/paths and updates `feelsLikeC` and `comfortPct` within 3 seconds.
4. **Upgrade & Persistence:** Buying an upgrade deducts cash, unlocks its effect, and reloading the page restores exact cash, upgrades, and player position.
5. **Offline & Build Clean:** `npx tsc --noEmit`, `npm test`, and `npm run build` exit `0` with zero network requests on load.
