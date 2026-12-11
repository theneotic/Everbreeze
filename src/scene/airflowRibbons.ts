import * as THREE from 'three';
import { STUDIO_DEPTH, STUDIO_WIDTH, type ThermalGrid } from '../engine/thermalGrid';

const RIBBON_COUNT = 64;
const SEGMENTS = 10;
const HALF_WIDTH = 0.045;

interface RibbonSeed {
  x: number;
  y: number;
  z: number;
  phase: number;
}

const C_COOL = new THREE.Color('#38bdf8');
const C_MINT = new THREE.Color('#34d399');
const C_AMBER = new THREE.Color('#fbbf24');
const C_CORAL = new THREE.Color('#fb7185');
const TMP_COL = new THREE.Color();

function sampleTempColor(tempC: number, out: THREE.Color): void {
  if (tempC <= 22.0) {
    out.copy(C_COOL);
  } else if (tempC <= 25.0) {
    out.copy(C_COOL).lerp(C_MINT, (tempC - 22.0) / 3.0);
  } else if (tempC <= 29.5) {
    out.copy(C_MINT).lerp(C_AMBER, (tempC - 25.0) / 4.5);
  } else {
    out.copy(C_AMBER).lerp(C_CORAL, Math.min(1, (tempC - 29.5) / 5.0));
  }
}

export class AirflowRibbons {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.BufferGeometry;
  private material: THREE.MeshBasicMaterial;
  private posArr: Float32Array;
  private colArr: Float32Array;
  private seeds: RibbonSeed[] = [];
  private simTime = 0;

  constructor() {
    const vertsPerRibbon = SEGMENTS * 2;
    const totalVerts = RIBBON_COUNT * vertsPerRibbon;
    const trisPerRibbon = (SEGMENTS - 1) * 2;
    const indices = new Uint16Array(RIBBON_COUNT * trisPerRibbon * 3);

    let iPtr = 0;
    for (let r = 0; r < RIBBON_COUNT; r++) {
      const base = r * vertsPerRibbon;
      for (let s = 0; s < SEGMENTS - 1; s++) {
        const a = base + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices[iPtr++] = a;
        indices[iPtr++] = c;
        indices[iPtr++] = b;
        indices[iPtr++] = b;
        indices[iPtr++] = c;
        indices[iPtr++] = d;
      }

      // Deterministic pseudo-random spread inside studio (seeded for stable visual feel)
      const u = ((r * 37) % RIBBON_COUNT) / RIBBON_COUNT;
      const v = ((r * 23 + 11) % RIBBON_COUNT) / RIBBON_COUNT;
      this.seeds.push({
        x: (u - 0.5) * (STUDIO_WIDTH - 1.2),
        y: 0.72 + ((r % 5) * 0.34),
        z: (v - 0.5) * (STUDIO_DEPTH - 1.2),
        phase: (r / RIBBON_COUNT) * Math.PI * 2
      });
    }

    this.posArr = new Float32Array(totalVerts * 3);
    this.colArr = new Float32Array(totalVerts * 3);

    this.geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.posArr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(this.colArr, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('color', colAttr);
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  update(dt: number, grid: ThermalGrid): void {
    if (!this.mesh.visible) return;
    this.simTime += dt;

    let vCursor = 0;
    const halfW = STUDIO_WIDTH * 0.5 - 0.45;
    const halfD = STUDIO_DEPTH * 0.5 - 0.45;

    for (let r = 0; r < RIBBON_COUNT; r++) {
      const seed = this.seeds[r];
      // Advect starting seed slightly through local velocity so ribbons flow continuously
      const baseSample = grid.sampleFieldAt(seed.x, seed.z);
      seed.x += baseSample.vx * dt * 0.75;
      seed.z += baseSample.vz * dt * 0.75;

      // Wrap gracefully when exiting bounds or stalling inside solid
      const speedMag = baseSample.speedMs;
      if (
        Math.abs(seed.x) > halfW ||
        Math.abs(seed.z) > halfD ||
        (speedMag < 0.03 && Math.sin(this.simTime * 0.7 + seed.phase) > 0.992)
      ) {
        seed.x = (Math.sin(r * 12.989 + this.simTime * 0.4) * 0.5) * (STUDIO_WIDTH - 1.4);
        seed.z = (Math.cos(r * 7.233 + this.simTime * 0.3) * 0.5) * (STUDIO_DEPTH - 1.4);
      }

      let px = seed.x;
      let py = seed.y + Math.sin(this.simTime * 1.8 + seed.phase) * 0.08;
      let pz = seed.z;

      for (let s = 0; s < SEGMENTS; s++) {
        const samp = grid.sampleFieldAt(px, pz);
        const dirLen = Math.hypot(samp.vx, samp.vz);
        const dx = dirLen > 0.03 ? samp.vx / dirLen : Math.cos(seed.phase + this.simTime * 0.5);
        const dz = dirLen > 0.03 ? samp.vz / dirLen : Math.sin(seed.phase + this.simTime * 0.5);

        // Perpendicular vector for horizontal ribbon width
        const perpX = -dz;
        const perpZ = dx;
        const taper = Math.sin((s / (SEGMENTS - 1)) * Math.PI);
        const w = HALF_WIDTH * (0.25 + 0.85 * taper) * (0.55 + Math.min(1, dirLen * 0.6));

        sampleTempColor(samp.tempC, TMP_COL);

        // Left vertex
        this.posArr[vCursor * 3] = px - perpX * w;
        this.posArr[vCursor * 3 + 1] = py;
        this.posArr[vCursor * 3 + 2] = pz - perpZ * w;
        this.colArr[vCursor * 3] = TMP_COL.r;
        this.colArr[vCursor * 3 + 1] = TMP_COL.g;
        this.colArr[vCursor * 3 + 2] = TMP_COL.b;
        vCursor++;

        // Right vertex
        this.posArr[vCursor * 3] = px + perpX * w;
        this.posArr[vCursor * 3 + 1] = py;
        this.posArr[vCursor * 3 + 2] = pz + perpZ * w;
        this.colArr[vCursor * 3] = TMP_COL.r;
        this.colArr[vCursor * 3 + 1] = TMP_COL.g;
        this.colArr[vCursor * 3 + 2] = TMP_COL.b;
        vCursor++;

        const stepDist = 0.09 + Math.min(0.18, dirLen * 0.07);
        px += dx * stepDist;
        pz += dz * stepDist;
        py += Math.sin(this.simTime * 2.4 + s * 0.6 + seed.phase) * 0.025;
      }
    }

    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
