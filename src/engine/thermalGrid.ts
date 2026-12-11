export interface FurnitureObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ThermalInputs {
  outdoorTempC: number;
  windowOpen: boolean;
  blindsClosed: boolean;
  fanOn: boolean;
  acOn: boolean;
  hasWindowSeal: boolean;
  hasBldcFan: boolean;
  hasSplitAc: boolean;
}

export interface FieldSample {
  tempC: number;
  vx: number;
  vz: number;
  speedMs: number;
}

export interface ThermalSnapshot {
  avgTempC: number;
  localTempC: number;
  localWindMs: number;
  feelsLikeC: number;
  comfortPct: number;
}

export const STUDIO_WIDTH = 9.0;
export const STUDIO_DEPTH = 8.0;
export const GRID_SIZE = 28;

export const DEFAULT_FURNITURE_OBSTACLES: FurnitureObstacle[] = [
  // Bed (SW corner)
  { id: 'bed', minX: -4.1, maxX: -1.8, minZ: 1.4, maxZ: 3.6 },
  // Sofa (center-west lounge)
  { id: 'sofa', minX: -3.5, maxX: -1.3, minZ: -1.4, maxZ: -0.2 },
  // Desk (NW study corner)
  { id: 'desk', minX: -4.0, maxX: -2.3, minZ: -3.6, maxZ: -2.4 },
  // TV Console (center-east facing sofa)
  { id: 'tv_console', minX: 0.9, maxX: 1.6, minZ: -1.8, maxZ: 0.2 },
  // Kitchenette bar (SE corner)
  { id: 'kitchen', minX: 1.8, maxX: 4.1, minZ: 1.8, maxZ: 3.6 }
];

export function computeComfortPct(feelsLikeC: number): number {
  if (feelsLikeC >= 22.5 && feelsLikeC <= 25.5) return 100;
  const dist = feelsLikeC < 22.5 ? 22.5 - feelsLikeC : feelsLikeC - 25.5;
  return Math.max(0, Math.min(100, Math.round(100 - dist * 9.2)));
}

export class ThermalGrid {
  readonly n = GRID_SIZE;
  readonly width = STUDIO_WIDTH;
  readonly depth = STUDIO_DEPTH;

  readonly vx: Float32Array;
  readonly vz: Float32Array;
  readonly temp: Float32Array;
  readonly solid: Uint8Array;

  private vxNext: Float32Array;
  private vzNext: Float32Array;
  private tempNext: Float32Array;
  private div: Float32Array;
  private pressA: Float32Array;
  private pressB: Float32Array;
  private accumSec = 0;
  private readonly fixedDt = 1 / 20;

  constructor(obstacles: FurnitureObstacle[] = DEFAULT_FURNITURE_OBSTACLES) {
    const count = this.n * this.n;
    this.vx = new Float32Array(count);
    this.vz = new Float32Array(count);
    this.temp = new Float32Array(count);
    this.solid = new Uint8Array(count);

    this.vxNext = new Float32Array(count);
    this.vzNext = new Float32Array(count);
    this.tempNext = new Float32Array(count);
    this.div = new Float32Array(count);
    this.pressA = new Float32Array(count);
    this.pressB = new Float32Array(count);

    this.setObstacles(obstacles);
    this.reset(31.2);
  }

  reset(initialTempC = 31.2): void {
    this.vx.fill(0);
    this.vz.fill(0);
    this.temp.fill(initialTempC);
    this.pressA.fill(0);
    this.accumSec = 0;
  }

  setObstacles(obstacles: FurnitureObstacle[]): void {
    this.solid.fill(0);
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        if (i === 0 || j === 0 || i === this.n - 1 || j === this.n - 1) {
          this.solid[j * this.n + i] = 1;
          continue;
        }
        const { x, z } = this.cellToWorld(i, j);
        for (const box of obstacles) {
          if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
            this.solid[j * this.n + i] = 1;
            break;
          }
        }
      }
    }
  }

  cellToWorld(i: number, j: number): { x: number; z: number } {
    const x = ((i + 0.5) / this.n - 0.5) * this.width;
    const z = ((j + 0.5) / this.n - 0.5) * this.depth;
    return { x, z };
  }

  worldToGrid(x: number, z: number): { gx: number; gz: number } {
    const gx = Math.max(0.5, Math.min(this.n - 1.5, (x / this.width + 0.5) * this.n - 0.5));
    const gz = Math.max(0.5, Math.min(this.n - 1.5, (z / this.depth + 0.5) * this.n - 0.5));
    return { gx, gz };
  }

  step(dt: number, inputs: ThermalInputs): void {
    this.accumSec += Math.min(0.1, Math.max(0, dt));
    while (this.accumSec >= this.fixedDt) {
      this.stepFixed(this.fixedDt, inputs);
      this.accumSec -= this.fixedDt;
    }
  }

  private stepFixed(dt: number, inputs: ThermalInputs): void {
    const n = this.n;

    // 1. Apply sources & thermal loads
    const solarScale = inputs.blindsClosed ? (inputs.hasWindowSeal ? 0.2 : 0.48) : 1.0;
    const fanPower = inputs.fanOn ? (inputs.hasBldcFan ? 1.45 : 1.0) : 0;

    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const idx = j * n + i;
        if (this.solid[idx]) {
          this.vx[idx] = 0;
          this.vz[idx] = 0;
          continue;
        }

        const { x, z } = this.cellToWorld(i, j);

        // Panoramic East Window (right wall: x > 3.2, z in [-2.0, 1.8])
        if (x > 3.1 && z > -2.0 && z < 1.8) {
          const heatGain = inputs.windowOpen
            ? (inputs.outdoorTempC - this.temp[idx]) * 0.45 * dt
            : (inputs.outdoorTempC - this.temp[idx]) * 0.22 * solarScale * dt;
          this.temp[idx] += heatGain;

          if (inputs.windowOpen) {
            // Natural breeze pushes inward from +X window toward -X room interior
            this.vx[idx] -= 1.6 * dt;
            this.vz[idx] += Math.sin(z * 1.4) * 0.35 * dt;
          }
        }

        // Ceiling Fan radial downdraft & swirl centered around (-0.4, -0.4)
        if (fanPower > 0) {
          const dx = x + 0.4;
          const dz = z + 0.4;
          const r = Math.hypot(dx, dz);
          if (r < 2.9 && r > 0.12) {
            const falloff = (1 - r / 2.9) * fanPower;
            // Radial outward spread + gentle clockwise swirl
            this.vx[idx] += ((dx / r) * 2.2 - (dz / r) * 1.55) * falloff * dt;
            this.vz[idx] += ((dz / r) * 2.2 + (dx / r) * 1.55) * falloff * dt;
          }
        }

        // Split AC on North wall (z around -3.3, x in [0.4, 2.2])
        if (inputs.acOn) {
          if (z < -2.3 && x > 0.3 && x < 2.3) {
            const targetJetTemp = inputs.hasSplitAc ? 19.0 : 28.5;
            const jetSpeed = inputs.hasSplitAc ? 4.4 : 2.1;
            this.vz[idx] += jetSpeed * dt;
            this.vx[idx] += (1.3 - x) * 0.35 * dt;
            this.temp[idx] += (targetJetTemp - this.temp[idx]) * (inputs.hasSplitAc ? 2.4 : 0.7) * dt;
          }
        }

        // Mild ambient body/wall warmth toward outdoor equilibrium
        const passiveLeak = (inputs.outdoorTempC - this.temp[idx]) * 0.018 * solarScale * dt;
        this.temp[idx] += passiveLeak;
        this.vx[idx] *= 0.985;
        this.vz[idx] *= 0.985;
      }
    }

    // 2. Pressure projection (6 Jacobi passes) so flow deflects around furniture solids
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const idx = j * n + i;
        if (this.solid[idx]) {
          this.div[idx] = 0;
          this.pressA[idx] = 0;
          continue;
        }
        const vL = this.solid[idx - 1] ? 0 : this.vx[idx - 1];
        const vR = this.solid[idx + 1] ? 0 : this.vx[idx + 1];
        const vD = this.solid[idx - n] ? 0 : this.vz[idx - n];
        const vU = this.solid[idx + n] ? 0 : this.vz[idx + n];
        this.div[idx] = -0.5 * (vR - vL + vU - vD);
        this.pressA[idx] = 0;
      }
    }

    for (let iter = 0; iter < 6; iter++) {
      for (let j = 1; j < n - 1; j++) {
        for (let i = 1; i < n - 1; i++) {
          const idx = j * n + i;
          if (this.solid[idx]) continue;
          const pC = this.pressA[idx];
          const pL = this.solid[idx - 1] ? pC : this.pressA[idx - 1];
          const pR = this.solid[idx + 1] ? pC : this.pressA[idx + 1];
          const pD = this.solid[idx - n] ? pC : this.pressA[idx - n];
          const pU = this.solid[idx + n] ? pC : this.pressA[idx + n];
          this.pressB[idx] = (this.div[idx] + pL + pR + pD + pU) * 0.25;
        }
      }
      const swap = this.pressA;
      this.pressA = this.pressB;
      this.pressB = swap;
    }

    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const idx = j * n + i;
        if (this.solid[idx]) continue;
        const pC = this.pressA[idx];
        const pL = this.solid[idx - 1] ? pC : this.pressA[idx - 1];
        const pR = this.solid[idx + 1] ? pC : this.pressA[idx + 1];
        const pD = this.solid[idx - n] ? pC : this.pressA[idx - n];
        const pU = this.solid[idx + n] ? pC : this.pressA[idx + n];
        this.vx[idx] -= 0.5 * (pR - pL);
        this.vz[idx] -= 0.5 * (pU - pD);
      }
    }

    // 3. Semi-Lagrangian advection + diffusion for velocity and temperature
    const scaleAdv = dt * 3.1;
    const diffRate = 0.08 * dt * 20;

    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const idx = j * n + i;
        if (this.solid[idx]) {
          this.vxNext[idx] = 0;
          this.vzNext[idx] = 0;
          this.tempNext[idx] = this.temp[idx];
          continue;
        }
        const sx = Math.max(1, Math.min(n - 2, i - this.vx[idx] * scaleAdv));
        const sz = Math.max(1, Math.min(n - 2, j - this.vz[idx] * scaleAdv));

        const advVx = this.bilerp(this.vx, sx, sz);
        const advVz = this.bilerp(this.vz, sx, sz);
        const advT = this.bilerp(this.temp, sx, sz);

        const tL = this.solid[idx - 1] ? advT : this.temp[idx - 1];
        const tR = this.solid[idx + 1] ? advT : this.temp[idx + 1];
        const tD = this.solid[idx - n] ? advT : this.temp[idx - n];
        const tU = this.solid[idx + n] ? advT : this.temp[idx + n];
        const avgNeighborT = (tL + tR + tD + tU) * 0.25;

        this.vxNext[idx] = Math.max(-5, Math.min(5, advVx));
        this.vzNext[idx] = Math.max(-5, Math.min(5, advVz));
        this.tempNext[idx] = Math.max(16, Math.min(44, advT + (avgNeighborT - advT) * diffRate));
      }
    }

    this.vx.set(this.vxNext);
    this.vz.set(this.vzNext);
    this.temp.set(this.tempNext);
  }

  private bilerp(field: Float32Array, gx: number, gz: number): number {
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gz);
    const i1 = Math.min(this.n - 1, i0 + 1);
    const j1 = Math.min(this.n - 1, j0 + 1);
    const fx = gx - i0;
    const fz = gz - j0;
    const n = this.n;
    const v00 = field[j0 * n + i0];
    const v10 = field[j0 * n + i1];
    const v01 = field[j1 * n + i0];
    const v11 = field[j1 * n + i1];
    return (v00 * (1 - fx) + v10 * fx) * (1 - fz) + (v01 * (1 - fx) + v11 * fx) * fz;
  }

  sampleFieldAt(x: number, z: number): FieldSample {
    const { gx, gz } = this.worldToGrid(x, z);
    const tempC = this.bilerp(this.temp, gx, gz);
    const vx = this.bilerp(this.vx, gx, gz);
    const vz = this.bilerp(this.vz, gx, gz);
    return {
      tempC,
      vx,
      vz,
      speedMs: Math.hypot(vx, vz)
    };
  }

  getSnapshotAt(playerX: number, playerZ: number): ThermalSnapshot {
    let sumT = 0;
    let openCount = 0;
    for (let idx = 0; idx < this.temp.length; idx++) {
      if (!this.solid[idx]) {
        sumT += this.temp[idx];
        openCount++;
      }
    }
    const avgTempC = openCount > 0 ? sumT / openCount : 26;
    const sample = this.sampleFieldAt(playerX, playerZ);
    const feelsLikeC = Math.max(15, sample.tempC - sample.speedMs * 1.4);
    const comfortPct = computeComfortPct(feelsLikeC);
    return {
      avgTempC,
      localTempC: sample.tempC,
      localWindMs: sample.speedMs,
      feelsLikeC,
      comfortPct
    };
  }
}
