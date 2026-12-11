# EverBreeze — Locked Decision Record (M1)

**Date:** December 11, 2026  
**Status:** LOCKED  
**Owner:** Founder (Product/Direction) + Reviewer/Architect + Antigravity (Implementation)

---

## 1. Core Decisions & Evidence

| Area | Locked Choice | Evidence / Rationale |
| :--- | :--- | :--- |
| **Title & Concept** | **EverBreeze** — Cozy 3D Environmental & Life-Sim | Combines real-time airflow/comfort physics with an expandable 3D living space |
| **Engine & Stack** | **Vite + TypeScript + Three.js (`0.187.0`)** | Single codebase, strict TS safety, highest AI agent reliability, instant browser + Android preview |
| **Android Wrapper** | **Capacitor 8 (`@capacitor/android`)** | Bundles web assets 100% offline inside `.apk`; native `@capacitor/app`, `@capacitor/haptics`, `@capacitor/status-bar` |
| **Target SDK & OS** | **Android 16 (`targetSdkVersion = 36`, `minSdkVersion = 24`)** | Mandatory Google Play compliance standard (enforced since Aug 31, 2026) |
| **Screen Orientation** | **Landscape (`sensorLandscape`)** | Two-thumb spatial controls (left move stick, right look/interact) with wide 3D room visibility |
| **APK Build Pipeline** | **GitHub Actions** (`ubuntu-latest`, Node 22, JDK 21) | Zero local Android Studio install; produces downloadable `.apk` artifact on every push |

---

## 2. Milestone 1 Contract — "Studio Breeze & Living Loop"

### IN-Scope (Must Ship in M1)
1. **Sunlit 3D Studio Apartment:** Floor, walls with panoramic window, bed, sofa, desk, floor lamp, houseplant, ceiling fan, split AC unit, and warm directional sunlight + soft shadows.
2. **Playable Character & 3 Cameras:** Animated character (CC0 `.glb` or clean articulated fallback if `.glb` not yet dropped in) supporting `ISO 3D` (orbit/pinch zoom), `3RD` (over-shoulder follow), and `1ST` (eye-level) views.
3. **Two-Thumb Landscape Controls:** Left virtual thumbstick + right-screen drag look + `INTERACT` action button + desktop WASD/mouse parity for fast browser testing.
4. **Signature Airflow & Comfort Loop:**
   - Outdoor sun/weather heats the studio; opening/closing the Window, toggling the Ceiling Fan, or running the Split AC updates a 2D/3D thermal-airflow grid.
   - Visible 3D airflow ribbons change color by temperature (icy cyan -> mint -> amber -> coral) and curve around room furniture.
   - Higher comfort increases passive income (`$/min`), allowing the player to buy and toggle upgrades.
5. **Offline Persistence:** Cash balance, upgrade states, device states, and player position persist across app restarts via `localStorage` (with a `Reset Save` button).
6. **Minimal Audio & Haptics:** Max 3 synthesized WebAudio sounds (switch click, breeze/fan hum, earn chime) + light haptic tap on interactions.

### OUT-List (Strictly Forbidden in M1)
- No exterior city streets, voxel chunk streaming, or driveable vehicles (deferred to M3/M4).
- No scheduled NPCs, dialogue trees, or multiplayer/backend servers.
- No multi-item crafting inventory, seasons, or complex multi-tab tycoon menus.
- No external font/script CDNs or unverified Sketchfab models.

---

## 3. Postponement Roadmap
- **Milestone 2:** Furniture Move/Rotate mode (dynamically reshaping airflow wakes), autonomous daily routines (sofa/desk/bed), 4-outfit wardrobe switcher, and Mochi the Cat.
- **Milestone 3:** Step outside the apartment door onto one sunlit street block, 1 errand job, 1 convenience shop, and `1.0m` grid block placement.
- **Milestone 4:** Driveable vehicle, 3–5 neighbourhood NPCs, day/night + rain weather cycle, and multi-zone apartment expansion.
