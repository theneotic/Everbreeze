# AGENTS.md — EverBreeze Master Engineering & Design Rules

You are the autonomous implementation partner for **EverBreeze**, a cozy-realism 3D environmental & life-sim game built for **Android (Landscape APK)** via **Vite + TypeScript + Three.js + Capacitor 8**.

Follow every rule in this file strictly. Do not invent features outside the active milestone spec.

---

## 1. Non-Negotiable Architecture Rules
1. **Pure Simulation Decoupled from Rendering:**
   - All physics, airflow grid math, comfort calculation, economy, time, and save serialization MUST live in pure TypeScript modules under `src/engine/` with zero imports from `three` or React/DOM.
   - Never run gameplay or economy math inside `requestAnimationFrame` / `useFrame`.
2. **Zero External CDN Dependencies (100% Offline APK):**
   - Never link Google Fonts, unpkg, jsdelivr, or remote texture/model URLs. Every font, icon (inline SVG), `.glb` model, and audio asset must be bundled locally so the APK works completely offline.
3. **Asset Registry Gate:**
   - Every `.glb` file referenced in code MUST exist in `public/assets/` and be registered in `src/data/asset-catalogue.json` (`1 unit = 1 meter`, bottom-center pivot `(0,0,0)`, forward `+Z`, `CC0-1.0`).
   - Never leave broken asset paths or silent empty fallbacks.
4. **Three.js `0.187.0` Compatibility Rules:**
   - Do NOT use `THREE.Clock` (deprecated in r183) — use `performance.now()` clamped delta time (`dt = Math.min(0.05, (now - last) / 1000)`).
   - Do NOT use `THREE.PCFSoftShadowMap` (removed in r186) — use `THREE.PCFShadowMap`.
   - Do NOT use `THREE.CubeUVReflectionMapping` (removed in r187).
   - Always call `.dispose()` on geometries, materials, and render targets when unmounting scenes.

---

## 2. Android 16 (API 36) & Landscape Ergonomics
1. **Landscape Only (`sensorLandscape`):**
   - The app runs strictly in **Landscape** (`sensorLandscape` in `AndroidManifest.xml` so both left-handed and right-handed landscape orientations work naturally).
2. **Mandatory Edge-to-Edge Safe Areas:**
   - Android 16 (API 36) enforces edge-to-edge rendering. Do NOT use deprecated `android.adjustMarginsForEdgeToEdge`.
   - All HUD containers MUST pad against `env(safe-area-inset-top)`, `env(safe-area-inset-right)`, `env(safe-area-inset-bottom)`, and `env(safe-area-inset-left)` so camera punch-holes and gesture bars never cover controls.
3. **Two-Thumb Landscape Layout:**
   - **Left thumb zone (bottom-left):** Virtual movement joystick (`touch-action: none`, deadzone `0.12`).
   - **Right thumb zone (right half of screen):** Drag to orbit/look + dedicated tactile `INTERACT` button + camera pill switcher (`ISO 3D` | `3RD` | `1ST`).
   - **Top HUD strip:** Compact monochrome/frosted-glass pills for Room Temp / Feels-Like, Comfort %, Cash (`$`), and `UPGRADES` / `SETTINGS` buttons.
4. **Android Hardware Back Button:**
   - Intercept `@capacitor/app` `backButton` events with a clean stack: `Close Open Modal -> Exit 1ST/3RD Walk Mode -> Toggle Pause/Exit Confirm` (never abruptly kill the app mid-session).

---

## 3. Visual & UI Anti-Slop Contract
1. **Cozy Daylight 3D Palette:**
   - Warm sunlight, soft `PCFShadowMap` shadows, warm timber (`#80634C`), cream plaster (`#F5F0E6`), sage foliage (`#87977A`), muted sky blue (`#849BAA`), and soft gold highlights (`#C5A66B`).
2. **Tactile Monochrome / Frosted-Glass HUD:**
   - Clean rounded cards (`border-radius: 14px`), crisp `tabular-nums` typography, subtle borders, high contrast for mobile readability.
   - **Strictly NO emoji clutter** in UI buttons, badges, or labels — use crisp inline SVG icons.
   - **Strictly NO generic obsidian-and-neon-purple gradients.**

---

## 4. Mobile Performance Budget
- Cap renderer pixel ratio: `Math.min(window.devicePixelRatio || 1, 1.5)`.
- Keep active draw calls `< 60` and triangle count `< 35,000` in Milestone 1.
- Provide a 1-tap **Shadows: High / Off** toggle in Settings for entry-level Android GPUs.
- Keep Capacitor Android Gradle Plugin on the Capacitor 8 supported range (`AGP 8.12–8.13`, `compileSdkVersion = 36`, `targetSdkVersion = 36`, `JDK 21`, `Node 22+`). Do NOT upgrade to AGP 9.

---

## 5. Mandatory Verification Gate (Every Task)
Before declaring any milestone or task complete, you MUST run and pass:
1. `npx tsc --noEmit` (0 TypeScript errors)
2. `npm test` (all Vitest unit tests passing)
3. `npm run build` (clean production `dist/` bundle with zero missing asset warnings)
4. Update `docs/PROJECT_MEMORY.md` with what was built, verified, and what remains next.
