import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { PACKED_CHARACTER_DATA } from 'file:///s:/cozybreeze/cozy-breeze-v8-3-character-3d/js/packed-character.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_MODELS = 's:/cozybreeze/models';
const OUT_PROPS = path.join(ROOT, 'public/assets/props');
const OUT_CHARS = path.join(ROOT, 'public/assets/characters');
const OUT_ANIMS = path.join(ROOT, 'public/assets/animations');

fs.mkdirSync(OUT_PROPS, { recursive: true });
fs.mkdirSync(OUT_CHARS, { recursive: true });
fs.mkdirSync(OUT_ANIMS, { recursive: true });

function pad4(n) {
  return (n + 3) & ~3;
}

function writeGlb(outPath, gltfJson, binParts) {
  const jsonBuf = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPadLen = pad4(jsonBuf.length);
  const jsonPadded = Buffer.alloc(jsonPadLen, 0x20);
  jsonBuf.copy(jsonPadded);

  let totalBinLen = 0;
  for (const part of binParts) totalBinLen += pad4(part.length);
  const binBuf = Buffer.alloc(totalBinLen, 0);
  let cursor = 0;
  for (const part of binParts) {
    part.copy(binBuf, cursor);
    cursor += pad4(part.length);
  }

  const totalLen = 12 + 8 + jsonPadLen + 8 + totalBinLen;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);

  out.writeUInt32LE(jsonPadLen, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonPadded.copy(out, 20);

  const binOffset = 20 + jsonPadLen;
  out.writeUInt32LE(totalBinLen, binOffset);
  out.writeUInt32LE(0x004e4942, binOffset + 4); // 'BIN\0'
  binBuf.copy(out, binOffset + 8);

  fs.writeFileSync(outPath, out);
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function parseMtl(mtlPath) {
  const mats = new Map();
  if (!fs.existsSync(mtlPath)) return mats;
  const txt = fs.readFileSync(mtlPath, 'utf8');
  let cur = null;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'newmtl') {
      cur = { name: parts[1], kd: [0.8, 0.78, 0.72], rough: 0.75, metal: 0.05, emissive: null };
      const low = parts[1].toLowerCase();
      if (low.includes('metal') || low.includes('steel') || low.includes('chrome') || low.includes('handle')) {
        cur.rough = 0.32;
        cur.metal = 0.72;
      } else if (low.includes('glass') || low.includes('screen') || low.includes('mirror')) {
        cur.rough = 0.16;
        cur.metal = 0.15;
      } else if (low.includes('wood') || low.includes('bark') || low.includes('oak')) {
        cur.rough = 0.74;
        cur.metal = 0.04;
      } else if (low.includes('leaf') || low.includes('plant') || low.includes('foliage')) {
        cur.rough = 0.68;
        cur.metal = 0.02;
      } else if (low.includes('fabric') || low.includes('cushion') || low.includes('sheet') || low.includes('rug') || low.includes('couch')) {
        cur.rough = 0.88;
        cur.metal = 0.0;
      } else if (low === 'light') {
        cur.emissive = [0.95, 0.82, 0.56];
      }
      mats.set(parts[1], cur);
    } else if (parts[0] === 'Kd' && cur) {
      // Blender MTL Kd values from this pack are already linear-space (0.03..0.36); avoid double-gamma darkening.
      const boost = 2.15;
      cur.kd = [
        Math.min(0.92, (Number(parts[1]) || 0.2) * boost),
        Math.min(0.92, (Number(parts[2]) || 0.2) * boost),
        Math.min(0.92, (Number(parts[3]) || 0.2) * boost)
      ];
    }
  }
  return mats;
}

function parseObj(objPath, offset = [0, 0, 0]) {
  const txt = fs.readFileSync(objPath, 'utf8');
  const dir = path.dirname(objPath);
  const verts = [];
  const norms = [];
  const mats = new Map();
  const buckets = new Map();
  let activeMat = 'default';

  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'mtllib') {
      const m = parseMtl(path.join(dir, parts.slice(1).join(' ')));
      for (const [k, v] of m.entries()) mats.set(k, v);
    } else if (cmd === 'usemtl') {
      activeMat = parts[1] || 'default';
    } else if (cmd === 'v') {
      verts.push([
        Number(parts[1]) + offset[0],
        Number(parts[2]) + offset[1],
        Number(parts[3]) + offset[2]
      ]);
    } else if (cmd === 'vn') {
      norms.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
    } else if (cmd === 'f') {
      const face = parts.slice(1).map((tok) => {
        const [vi, , ni] = tok.split('/');
        return {
          v: Number(vi) - 1,
          n: ni ? Number(ni) - 1 : -1
        };
      });
      if (!buckets.has(activeMat)) buckets.set(activeMat, []);
      const list = buckets.get(activeMat);
      for (let k = 1; k + 1 < face.length; k++) {
        list.push([face[0], face[k], face[k + 1]]);
      }
    }
  }
  return { verts, norms, mats, buckets };
}

function buildPropGlb(name, objSpecs, targetScale, rotY = 0) {
  // Combine 1 or more OBJs (e.g., Kitchen_2Drawers + Kitchen_Sink for Kitchen_Bar)
  const rawParts = [];
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];

  for (const spec of objSpecs) {
    const parsed = parseObj(path.join(SRC_MODELS, spec.file), spec.offset ?? [0, 0, 0]);
    for (const v of parsed.verts) {
      const rx = v[0] * Math.cos(rotY) + v[2] * Math.sin(rotY);
      const rz = -v[0] * Math.sin(rotY) + v[2] * Math.cos(rotY);
      v[0] = rx * targetScale;
      v[1] = v[1] * targetScale;
      v[2] = rz * targetScale;
      min[0] = Math.min(min[0], v[0]);
      min[1] = Math.min(min[1], v[1]);
      min[2] = Math.min(min[2], v[2]);
      max[0] = Math.max(max[0], v[0]);
      max[1] = Math.max(max[1], v[1]);
      max[2] = Math.max(max[2], v[2]);
    }
    for (const n of parsed.norms) {
      const rx = n[0] * Math.cos(rotY) + n[2] * Math.sin(rotY);
      const rz = -n[0] * Math.sin(rotY) + n[2] * Math.cos(rotY);
      n[0] = rx;
      n[2] = rz;
    }
    rawParts.push(parsed);
  }

  // Ground minY = 0 and bottom-center X/Z = 0
  const cx = (min[0] + max[0]) * 0.5;
  const cy = min[1];
  const cz = (min[2] + max[2]) * 0.5;

  const groupedPrims = new Map();
  for (const part of rawParts) {
    for (const [matName, tris] of part.buckets.entries()) {
      if (!groupedPrims.has(matName)) {
        const matDef = part.mats.get(matName) ?? {
          kd: [0.8, 0.76, 0.68],
          rough: 0.78,
          metal: 0.04
        };
        groupedPrims.set(matName, { matDef, pos: [], norm: [], idx: [] });
      }
      const g = groupedPrims.get(matName);
      for (const tri of tris) {
        const p0 = part.verts[tri[0].v];
        const p1 = part.verts[tri[1].v];
        const p2 = part.verts[tri[2].v];
        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
        const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
        let fnx = uy * vz - uz * vy;
        let fny = uz * vx - ux * vz;
        let fnz = ux * vy - uy * vx;
        const fl = Math.hypot(fnx, fny, fnz) || 1;
        fnx /= fl; fny /= fl; fnz /= fl;

        for (const corner of tri) {
          const pv = part.verts[corner.v];
          const nv = corner.n >= 0 && part.norms[corner.n] ? part.norms[corner.n] : [fnx, fny, fnz];
          const nl = Math.hypot(nv[0], nv[1], nv[2]) || 1;
          const vIdx = g.pos.length / 3;
          g.pos.push(pv[0] - cx, pv[1] - cy, pv[2] - cz);
          g.norm.push(nv[0] / nl, nv[1] / nl, nv[2] / nl);
          g.idx.push(vIdx);
        }
      }
    }
  }

  const binParts = [];
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const primitives = [];
  let byteOffset = 0;

  for (const g of groupedPrims.values()) {
    if (g.idx.length === 0) continue;
    const pArr = new Float32Array(g.pos);
    const nArr = new Float32Array(g.norm);
    const iArr = g.pos.length / 3 > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx);
    const iComponent = g.pos.length / 3 > 65535 ? 5125 : 5123;

    const pMin = [Infinity, Infinity, Infinity];
    const pMax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pArr.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        pMin[k] = Math.min(pMin[k], pArr[i + k]);
        pMax[k] = Math.max(pMax[k], pArr[i + k]);
      }
    }

    const pBuf = Buffer.from(pArr.buffer);
    const nBuf = Buffer.from(nArr.buffer);
    const iBuf = Buffer.from(iArr.buffer);

    const bvPos = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: pBuf.length, target: 34962 });
    byteOffset += pad4(pBuf.length);
    binParts.push(pBuf);

    const bvNorm = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: nBuf.length, target: 34962 });
    byteOffset += pad4(nBuf.length);
    binParts.push(nBuf);

    const bvIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: iBuf.length, target: 34963 });
    byteOffset += pad4(iBuf.length);
    binParts.push(iBuf);

    const accPos = accessors.length;
    accessors.push({
      bufferView: bvPos,
      componentType: 5126,
      count: pArr.length / 3,
      type: 'VEC3',
      min: pMin,
      max: pMax
    });
    const accNorm = accessors.length;
    accessors.push({
      bufferView: bvNorm,
      componentType: 5126,
      count: nArr.length / 3,
      type: 'VEC3'
    });
    const accIdx = accessors.length;
    accessors.push({
      bufferView: bvIdx,
      componentType: iComponent,
      count: iArr.length,
      type: 'SCALAR'
    });

    const matIdx = materials.length;
    const matEntry = {
      pbrMetallicRoughness: {
        baseColorFactor: [g.matDef.kd[0], g.matDef.kd[1], g.matDef.kd[2], 1.0],
        metallicFactor: g.matDef.metal,
        roughnessFactor: g.matDef.rough
      }
    };
    if (g.matDef.emissive) {
      matEntry.emissiveFactor = g.matDef.emissive;
    }
    materials.push(matEntry);

    primitives.push({
      attributes: { POSITION: accPos, NORMAL: accNorm },
      indices: accIdx,
      material: matIdx
    });
  }

  const gltf = {
    asset: { version: '2.0', generator: 'EverBreeze CC0 Asset Builder', copyright: 'Quaternius CC0-1.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }]
  };

  const outFile = path.join(OUT_PROPS, `${name}.glb`);
  writeGlb(outFile, gltf, binParts);
  console.log('Wrote prop GLB:', outFile, (fs.statSync(outFile).size / 1024).toFixed(1), 'KB');
}

function buildCharacterGlb(outfitKey, outName) {
  const src = PACKED_CHARACTER_DATA.outfits[outfitKey];
  const nv = src.nv;
  const ni = src.ni;
  const vb = Buffer.from(src.vb, 'base64');
  const ib = Buffer.from(src.ib, 'base64');
  const vDv = new DataView(vb.buffer, vb.byteOffset, vb.byteLength);
  const iDv = new DataView(ib.buffer, ib.byteOffset, ib.byteLength);

  const pos = new Float32Array(nv * 3);
  const norm = new Float32Array(nv * 3);
  const col = new Float32Array(nv * 3);
  const joints = new Uint8Array(nv * 4);
  const weights = new Float32Array(nv * 4);
  const indices = new Uint16Array(ni);

  const pMin = [Infinity, Infinity, Infinity];
  const pMax = [-Infinity, -Infinity, -Infinity];

  for (let i = 0; i < nv; i++) {
    const o = i * 18;
    const x = vDv.getInt16(o, true) * PACKED_CHARACTER_DATA.vsc;
    const y = vDv.getInt16(o + 2, true) * PACKED_CHARACTER_DATA.vsc;
    const z = vDv.getInt16(o + 4, true) * PACKED_CHARACTER_DATA.vsc;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    pMin[0] = Math.min(pMin[0], x); pMin[1] = Math.min(pMin[1], y); pMin[2] = Math.min(pMin[2], z);
    pMax[0] = Math.max(pMax[0], x); pMax[1] = Math.max(pMax[1], y); pMax[2] = Math.max(pMax[2], z);

    const nx = vDv.getInt8(o + 6) / 127;
    const ny = vDv.getInt8(o + 7) / 127;
    const nz = vDv.getInt8(o + 8) / 127;
    const nl = Math.hypot(nx, ny, nz) || 1;
    norm[i * 3] = nx / nl;
    norm[i * 3 + 1] = ny / nl;
    norm[i * 3 + 2] = nz / nl;

    const m = src.mats[vDv.getUint8(o + 9)] ?? src.mats[0];
    col[i * 3] = srgbToLinear(m[0]);
    col[i * 3 + 1] = srgbToLinear(m[1]);
    col[i * 3 + 2] = srgbToLinear(m[2]);

    joints[i * 4] = vDv.getUint8(o + 10);
    joints[i * 4 + 1] = vDv.getUint8(o + 11);
    joints[i * 4 + 2] = vDv.getUint8(o + 12);
    joints[i * 4 + 3] = vDv.getUint8(o + 13);

    const w0 = vDv.getUint8(o + 14) / 255;
    const w1 = vDv.getUint8(o + 15) / 255;
    const w2 = vDv.getUint8(o + 16) / 255;
    const w3 = vDv.getUint8(o + 17) / 255;
    const wSum = w0 + w1 + w2 + w3 || 1;
    weights[i * 4] = w0 / wSum;
    weights[i * 4 + 1] = w1 / wSum;
    weights[i * 4 + 2] = w2 / wSum;
    weights[i * 4 + 3] = w3 / wSum;
  }
  for (let i = 0; i < ni; i++) indices[i] = iDv.getUint16(i * 2, true);

  const nb = PACKED_CHARACTER_DATA.nb;
  const ibm = new Float32Array(nb * 16);
  for (let b = 0; b < nb; b++) {
    ibm[b * 16 + 0] = 1;
    ibm[b * 16 + 5] = 1;
    ibm[b * 16 + 10] = 1;
    ibm[b * 16 + 15] = 1;
  }

  const binParts = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function addData(typedArr, type, componentType, target, withMinMax = false) {
    const buf = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset, byteLength: buf.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    byteOffset += pad4(buf.length);
    binParts.push(buf);

    const compCount = type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : 16;
    const acc = {
      bufferView: bvIdx,
      componentType,
      count: typedArr.length / compCount,
      type
    };
    if (withMinMax) {
      const min = new Array(compCount).fill(Infinity);
      const max = new Array(compCount).fill(-Infinity);
      for (let i = 0; i < typedArr.length; i += compCount) {
        for (let k = 0; k < compCount; k++) {
          if (typedArr[i + k] < min[k]) min[k] = typedArr[i + k];
          if (typedArr[i + k] > max[k]) max[k] = typedArr[i + k];
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const accIdx = accessors.length;
    accessors.push(acc);
    return accIdx;
  }

  const accPos = addData(pos, 'VEC3', 5126, 34962, true);
  const accNorm = addData(norm, 'VEC3', 5126, 34962);
  const accCol = addData(col, 'VEC3', 5126, 34962);
  const accJoints = addData(joints, 'VEC4', 5121, 34962);
  const accWeights = addData(weights, 'VEC4', 5126, 34962);
  const accIdx = addData(indices, 'SCALAR', 5123, 34963);
  const accIbm = addData(ibm, 'MAT4', 5126);

  // Nodes: 0 = Armature root, 1..28 = Bones, 29 = SkinnedMesh
  const jointIndices = [];
  const nodes = [{ name: 'Armature', children: [] }];
  for (let b = 0; b < nb; b++) {
    const nodeIdx = nodes.length;
    jointIndices.push(nodeIdx);
    nodes[0].children.push(nodeIdx);
    nodes.push({ name: `Bone_${String(b).padStart(2, '0')}` });
  }
  const meshNodeIdx = nodes.length;
  nodes.push({ name: outName, mesh: 0, skin: 0 });

  // Export all 7 animations
  const animations = [];
  for (const [clipName, rawClip] of Object.entries(PACKED_CHARACTER_DATA.clips)) {
    const nf = rawClip.nf;
    const times = new Float32Array(nf);
    const frameCount = rawClip.loop ? nf : Math.max(1, nf - 1);
    for (let f = 0; f < nf; f++) {
      times[f] = (f / frameCount) * rawClip.dur;
    }
    const accTime = addData(times, 'SCALAR', 5126, undefined, true);

    const cBuf = Buffer.from(rawClip.d, 'base64');
    const cDv = new DataView(cBuf.buffer, cBuf.byteOffset, cBuf.byteLength);
    const samplers = [];
    const channels = [];

    for (let b = 0; b < nb; b++) {
      const trans = new Float32Array(nf * 3);
      const rots = new Float32Array(nf * 4);
      for (let f = 0; f < nf; f++) {
        const o = (f * nb + b) * 14;
        let qx = cDv.getInt16(o, true) / 32767;
        let qy = cDv.getInt16(o + 2, true) / 32767;
        let qz = cDv.getInt16(o + 4, true) / 32767;
        let qw = cDv.getInt16(o + 6, true) / 32767;
        const ql = Math.hypot(qx, qy, qz, qw) || 1;
        rots[f * 4] = qx / ql;
        rots[f * 4 + 1] = qy / ql;
        rots[f * 4 + 2] = qz / ql;
        rots[f * 4 + 3] = qw / ql;
        trans[f * 3] = cDv.getInt16(o + 8, true) * PACKED_CHARACTER_DATA.tsc;
        trans[f * 3 + 1] = cDv.getInt16(o + 10, true) * PACKED_CHARACTER_DATA.tsc;
        trans[f * 3 + 2] = cDv.getInt16(o + 12, true) * PACKED_CHARACTER_DATA.tsc;
      }
      const accT = addData(trans, 'VEC3', 5126);
      const accR = addData(rots, 'VEC4', 5126);

      const sT = samplers.length;
      samplers.push({ input: accTime, output: accT, interpolation: 'LINEAR' });
      channels.push({ sampler: sT, target: { node: jointIndices[b], path: 'translation' } });

      const sR = samplers.length;
      samplers.push({ input: accTime, output: accR, interpolation: 'LINEAR' });
      channels.push({ sampler: sR, target: { node: jointIndices[b], path: 'rotation' } });
    }

    animations.push({ name: clipName, samplers, channels });
  }

  const gltf = {
    asset: { version: '2.0', generator: 'EverBreeze CC0 Character Builder', copyright: 'Quaternius CC0-1.0' },
    scene: 0,
    scenes: [{ nodes: [0, meshNodeIdx] }],
    nodes,
    meshes: [
      {
        name: outName,
        primitives: [
          {
            attributes: {
              POSITION: accPos,
              NORMAL: accNorm,
              COLOR_0: accCol,
              JOINTS_0: accJoints,
              WEIGHTS_0: accWeights
            },
            indices: accIdx,
            material: 0
          }
        ]
      }
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.05,
          roughnessFactor: 0.72
        }
      }
    ],
    skins: [{ inverseBindMatrices: accIbm, skeleton: 0, joints: jointIndices }],
    animations,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }]
  };

  const outFile = path.join(OUT_CHARS, `${outName}.glb`);
  writeGlb(outFile, gltf, binParts);
  console.log(
    'Wrote character GLB:',
    outFile,
    `tris=${ni / 3}`,
    `clips=${animations.length}`,
    `${(fs.statSync(outFile).size / 1024).toFixed(1)} KB`
  );
}

// 1. Build all 8 interior props normalized to 1 unit = 1 meter, bottom-center pivot (0,0,0)
buildPropGlb('Bed_King', [{ file: 'Bed_King.obj' }], 0.56);
buildPropGlb('Couch_Medium1', [{ file: 'Couch_Medium1.obj' }], 0.50);
buildPropGlb('Drawer_2', [{ file: 'Drawer_2.obj' }], 0.46);
buildPropGlb('Chair_3', [{ file: 'Chair_3.obj' }], 0.62);
buildPropGlb('Light_Floor1', [{ file: 'Light_Floor1.obj' }], 1.0);
buildPropGlb('Houseplant_6', [{ file: 'Houseplant_6.obj' }], 0.85);
buildPropGlb('Kitchen_Bar', [
  { file: 'Kitchen_2Drawers.obj', offset: [-0.505, 0, 0] },
  { file: 'Kitchen_Sink.obj', offset: [0.505, 0, 0] }
], 0.72);
buildPropGlb('Door_3', [{ file: 'Door_3.obj' }], 0.54);

// 2. Build all 4 rigged & animated character GLBs
buildCharacterGlb('casual', 'Male_Casual');
buildCharacterGlb('shirt', 'Male_Shirt');
buildCharacterGlb('longsleeve', 'Male_LongSleeve');
buildCharacterGlb('suit', 'Male_Suit');

// 3. Stage UAL2_Standard.glb from Universal Animation Library 2[Standard].zip
const ualDest = path.join(OUT_ANIMS, 'UAL2_Standard.glb');
if (!fs.existsSync(ualDest)) {
  execSync(
    `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('s:/cozybreeze/Universal Animation Library 2[Standard].zip'); $e=$z.GetEntry('Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb'); $fs=[System.IO.File]::Create('${ualDest.replace(/\\/g, '/')}'); $s=$e.Open(); $s.CopyTo($fs); $s.Close(); $fs.Close(); $z.Dispose()"`,
    { stdio: 'inherit' }
  );
  console.log('Copied UAL2_Standard.glb:', (fs.statSync(ualDest).size / 1048576).toFixed(2), 'MB');
}
