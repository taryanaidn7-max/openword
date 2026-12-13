import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CharacterAssetDef,
  CharacterConfigJSON,
  ClothingPatternId,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
  MaterialFinish,
  SlotTransform,
  cssToHexNumber,
} from './types';
import { characterAssetLibrary } from './assetLibrary';
import { DynamicFaceController } from './faceSystem';
import { CharacterAnimationController, LivingRigHandles } from './animationController';

export interface ModularCharacterRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightKneePivot: THREE.Group;
  fishingRod: THREE.Group;
  bobber: THREE.Mesh;
  disposables: { dispose(): void }[];
  controller: CharacterAnimationController;
  faceController: DynamicFaceController;
  triangleCount: number;
  materialCount: number;
}

// Shared low-poly geometry cache for ultra-fast spawning & low memory usage
export const CHARACTER_WORLD_SCALE = 1.30;
const sharedGeoCache = new Map<string, THREE.BufferGeometry>();
const sharedMatCache = new Map<string, THREE.MeshStandardMaterial>();
const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

function getRoundedBox(w: number, h: number, d: number, r = 0.06, seg = 1): THREE.BufferGeometry {
  const key = `rb_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${seg}`;
  let geo = sharedGeoCache.get(key);
  if (!geo) {
    geo = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
    sharedGeoCache.set(key, geo);
  }
  return geo;
}

function getTaperedBlock(
  topW: number,
  topD: number,
  botW: number,
  botD: number,
  h: number,
  shiftBottomX = 0
): THREE.BufferGeometry {
  const key = `tb_${topW.toFixed(3)}_${topD.toFixed(3)}_${botW.toFixed(3)}_${botD.toFixed(3)}_${h.toFixed(3)}_${shiftBottomX.toFixed(3)}`;
  let geo = sharedGeoCache.get(key);
  if (!geo) {
    const ht = topW * 0.5;
    const dt = topD * 0.5;
    const hb = botW * 0.5;
    const db = botD * 0.5;
    const hy = h * 0.5;
    const bMinX = -hb + shiftBottomX;
    const bMaxX = hb + shiftBottomX;

    const positions: number[] = [];
    const uvs: number[] = [];
    const addQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number
    ) => {
      positions.push(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        ax, ay, az, cx, cy, cz, dx, dy, dz
      );
      uvs.push(
        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1
      );
    };

    // Front (+Z), Back (-Z), Right (+X), Left (-X), Top (+Y), Bottom (-Y)
    addQuad(bMinX, -hy, db, bMaxX, -hy, db, ht, hy, dt, -ht, hy, dt);
    addQuad(bMaxX, -hy, -db, bMinX, -hy, -db, -ht, hy, -dt, ht, hy, -dt);
    addQuad(bMaxX, -hy, db, bMaxX, -hy, -db, ht, hy, -dt, ht, hy, dt);
    addQuad(bMinX, -hy, -db, bMinX, -hy, db, -ht, hy, dt, -ht, hy, -dt);
    addQuad(-ht, hy, dt, ht, hy, dt, ht, hy, -dt, -ht, hy, -dt);
    addQuad(bMinX, -hy, -db, bMaxX, -hy, -db, bMaxX, -hy, db, bMinX, -hy, db);

    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    sharedGeoCache.set(key, geo);
  }
  return geo;
}

function getChamferedHeadGeometry(
  w: number,
  h: number,
  d: number,
  chinTaperX = 0.14,
  bevel = 0.028
): THREE.BufferGeometry {
  const key = `chg_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${chinTaperX.toFixed(3)}_${bevel.toFixed(3)}`;
  let geo = sharedGeoCache.get(key);
  if (geo) return geo;

  const rings = [
    { y: -h * 0.5, hx: w * 0.5 * (1 - chinTaperX) - bevel, hzF: d * 0.5 - bevel * 1.15, hzB: d * 0.5 - bevel * 1.6, bx: 0.042, bz: 0.036 },
    { y: -h * 0.5 + bevel * 1.2, hx: w * 0.5 * (1 - chinTaperX * 0.72), hzF: d * 0.5, hzB: d * 0.5 - bevel * 0.5, bx: 0.046, bz: 0.036 },
    { y: -h * 0.14, hx: w * 0.5, hzF: d * 0.5, hzB: d * 0.5, bx: 0.026, bz: 0.024 },
    { y: h * 0.5 - bevel, hx: w * 0.5, hzF: d * 0.5, hzB: d * 0.5, bx: 0.026, bz: 0.024 },
    { y: h * 0.5, hx: w * 0.5 - bevel, hzF: d * 0.5 - bevel, hzB: d * 0.5 - bevel, bx: 0.024, bz: 0.022 },
  ];

  const getRingPts = (r: typeof rings[number]): [number, number][] => {
    const cx = Math.max(0.01, r.hx - r.bx);
    const czF = Math.max(0.01, r.hzF - r.bz);
    const czB = Math.max(0.01, r.hzB - r.bz);
    return [
      [r.hx, -czB],
      [cx, -r.hzB],
      [-cx, -r.hzB],
      [-r.hx, -czB],
      [-r.hx, czF],
      [-cx, r.hzF],
      [cx, r.hzF],
      [r.hx, czF],
    ];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const addTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    const pts0 = getRingPts(r0);
    const pts1 = getRingPts(r1);
    const v0 = i / (rings.length - 1);
    const v1 = (i + 1) / (rings.length - 1);
    for (let j = 0; j < 8; j++) {
      const jn = (j + 1) % 8;
      const p0a = pts0[j], p0b = pts0[jn];
      const p1a = pts1[j], p1b = pts1[jn];
      const u0 = j / 8;
      const u1 = (j + 1) / 8;
      addTri(p0a[0], r0.y, p0a[1], u0, v0, p0b[0], r0.y, p0b[1], u1, v0, p1b[0], r1.y, p1b[1], u1, v1);
      addTri(p0a[0], r0.y, p0a[1], u0, v0, p1b[0], r1.y, p1b[1], u1, v1, p1a[0], r1.y, p1a[1], u0, v1);
    }
  }

  // Bottom chin cap (-Y) & top crown cap (+Y)
  const rBot = rings[0];
  const ptsBot = getRingPts(rBot);
  const czBot = (rBot.hzF - rBot.hzB) * 0.5;
  for (let j = 0; j < 8; j++) {
    const jn = (j + 1) % 8;
    addTri(0, rBot.y, czBot, 0.5, 0, ptsBot[jn][0], rBot.y, ptsBot[jn][1], 1, 0, ptsBot[j][0], rBot.y, ptsBot[j][1], 0, 0);
  }
  const rTop = rings[rings.length - 1];
  const ptsTop = getRingPts(rTop);
  for (let j = 0; j < 8; j++) {
    const jn = (j + 1) % 8;
    addTri(0, rTop.y, 0, 0.5, 1, ptsTop[j][0], rTop.y, ptsTop[j][1], 0, 1, ptsTop[jn][0], rTop.y, ptsTop[jn][1], 1, 1);
  }

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  sharedGeoCache.set(key, geo);
  return geo;
}

function getCrystalStrandGeometry(
  topW: number,
  topD: number,
  botW: number,
  botD: number,
  h: number,
  chamfer = 0.30,
  ridge = 0.24
): THREE.BufferGeometry {
  const key = `csg_${topW.toFixed(3)}_${topD.toFixed(3)}_${botW.toFixed(3)}_${botD.toFixed(3)}_${h.toFixed(3)}_${chamfer.toFixed(2)}_${ridge.toFixed(2)}`;
  let geo = sharedGeoCache.get(key);
  if (geo) return geo;

  const tipIsBot = botW + botD <= topW + topD;
  const levels = [0, 0.30, 0.68, 1.0];
  const getSizeAt = (t: number): [number, number] => {
    const s = tipIsBot ? 1 - t : t; // s=0 at root, s=1 at tip
    // Slight sculptural swell near root-mid, tapering smoothly to a crisp crystal blade tip
    const swell = 1 + Math.sin(Math.min(1, s * 1.45) * Math.PI) * 0.085;
    const taper = Math.pow(s, 1.18);
    const rootW = tipIsBot ? topW : botW;
    const rootD = tipIsBot ? topD : botD;
    const tipW = tipIsBot ? botW : topW;
    const tipD = tipIsBot ? botD : topD;
    return [
      Math.max(0.004, THREE.MathUtils.lerp(rootW, tipW, taper) * swell),
      Math.max(0.004, THREE.MathUtils.lerp(rootD, tipD, taper) * swell),
    ];
  };

  const getOctRing = (w: number, d: number, t: number): [number, number][] => {
    const hx = w * 0.5;
    const hz = d * 0.5;
    const cx = hx * (1 - chamfer);
    const cz = hz * (1 - chamfer);
    // Subtle natural flow curve along strand length
    const s = tipIsBot ? 1 - t : t;
    const zCurve = Math.sin(s * Math.PI) * Math.min(0.018, hz * 0.30);
    return [
      [0, hz * (1 + ridge) + zCurve],
      [cx, cz + zCurve],
      [hx, zCurve],
      [cx, -cz + zCurve],
      [0, -hz * (1 + ridge) + zCurve],
      [-cx, -cz + zCurve],
      [-hx, zCurve],
      [-cx, cz + zCurve],
    ];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const addTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  const rings = levels.map((t) => {
    const [w, d] = getSizeAt(t);
    return {
      y: (t - 0.5) * h,
      v: tipIsBot ? 1 - t : t,
      pts: getOctRing(w, d, t),
    };
  });

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let j = 0; j < 8; j++) {
      const jn = (j + 1) % 8;
      const p0a = r0.pts[j], p0b = r0.pts[jn];
      const p1a = r1.pts[j], p1b = r1.pts[jn];
      const u0 = j / 8;
      const u1 = (j + 1) / 8;
      addTri(p0a[0], r0.y, p0a[1], u0, r0.v, p0b[0], r0.y, p0b[1], u1, r0.v, p1b[0], r1.y, p1b[1], u1, r1.v);
      addTri(p0a[0], r0.y, p0a[1], u0, r0.v, p1b[0], r1.y, p1b[1], u1, r1.v, p1a[0], r1.y, p1a[1], u0, r1.v);
    }
  }

  // Bottom crystal point/cap & top root cap
  const rBot = rings[0];
  const rTop = rings[rings.length - 1];
  const botCenterZ = rBot.pts[0][1] * 0.5 + rBot.pts[4][1] * 0.5;
  const topCenterZ = rTop.pts[0][1] * 0.5 + rTop.pts[4][1] * 0.5;
  for (let j = 0; j < 8; j++) {
    const jn = (j + 1) % 8;
    addTri(0, rBot.y, botCenterZ, 0.5, rBot.v, rBot.pts[jn][0], rBot.y, rBot.pts[jn][1], 1, rBot.v, rBot.pts[j][0], rBot.y, rBot.pts[j][1], 0, rBot.v);
    addTri(0, rTop.y, topCenterZ, 0.5, rTop.v, rTop.pts[j][0], rTop.y, rTop.pts[j][1], 0, rTop.v, rTop.pts[jn][0], rTop.y, rTop.pts[jn][1], 1, rTop.v);
  }

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  sharedGeoCache.set(key, geo);
  return geo;
}

function getCrystalCrownCapGeometry(
  w: number,
  h: number,
  d: number,
  topTaper = 0.82,
  bevel = 0.056,
  crestH = 0.038,
  halfSide: -1 | 0 | 1 = 0
): THREE.BufferGeometry {
  const key = `ccc_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${topTaper.toFixed(2)}_${bevel.toFixed(3)}_${crestH.toFixed(3)}_${halfSide}`;
  let geo = sharedGeoCache.get(key);
  if (geo) return geo;

  const hx0 = w * 0.5;
  const hz0 = d * 0.5;
  const ringDefs = [
    { y: -h * 0.5, hx: hx0, hz: hz0, bx: bevel, bz: bevel },
    { y: -h * 0.04, hx: hx0 * 1.015, hz: hz0 * 1.015, bx: bevel * 1.15, bz: bevel * 1.15 },
    { y: h * 0.34, hx: hx0 * (topTaper + (1 - topTaper) * 0.48), hz: hz0 * (topTaper + (1 - topTaper) * 0.48), bx: bevel * 1.35, bz: bevel * 1.35 },
    { y: h * 0.5, hx: hx0 * topTaper, hz: hz0 * topTaper, bx: bevel * 1.5, bz: bevel * 1.5 },
  ];

  const getPts = (r: typeof ringDefs[number]): [number, number][] => {
    const minX = halfSide === 1 ? 0 : -r.hx;
    const maxX = halfSide === -1 ? 0 : r.hx;
    const cxL = halfSide === 1 ? 0 : Math.max(0.01, r.hx - r.bx);
    const cxR = halfSide === -1 ? 0 : Math.max(0.01, r.hx - r.bx);
    const cz = Math.max(0.01, r.hz - r.bz);
    if (halfSide !== 0) {
      const s = halfSide;
      return [
        [s * Math.max(cxL, cxR), -r.hz],
        [s * 0.002, -r.hz],
        [s * 0.002, r.hz],
        [s * Math.max(cxL, cxR), r.hz],
        [s * r.hx, cz],
        [s * r.hx, -cz],
      ].sort((a, b) => Math.atan2(a[1], a[0] - s * r.hx * 0.4) - Math.atan2(b[1], b[0] - s * r.hx * 0.4)) as [number, number][];
    }
    return [
      [maxX, -cz],
      [cxR, -r.hz],
      [-cxL, -r.hz],
      [minX, -cz],
      [minX, cz],
      [-cxL, r.hz],
      [cxR, r.hz],
      [maxX, cz],
    ];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const addTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  const rings = ringDefs.map((r, idx) => ({
    y: r.y,
    v: 1 - idx / (ringDefs.length - 1),
    pts: getPts(r),
  }));
  const count = rings[0].pts.length;

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let j = 0; j < count; j++) {
      const jn = (j + 1) % count;
      const p0a = r0.pts[j], p0b = r0.pts[jn];
      const p1a = r1.pts[j], p1b = r1.pts[jn];
      const u0 = j / count;
      const u1 = (j + 1) / count;
      addTri(p0a[0], r0.y, p0a[1], u0, r0.v, p0b[0], r0.y, p0b[1], u1, r0.v, p1b[0], r1.y, p1b[1], u1, r1.v);
      addTri(p0a[0], r0.y, p0a[1], u0, r0.v, p1b[0], r1.y, p1b[1], u1, r1.v, p1a[0], r1.y, p1a[1], u0, r1.v);
    }
  }

  const rBot = rings[0];
  const rTop = rings[rings.length - 1];
  const cxPeak = halfSide * hx0 * 0.35;
  for (let j = 0; j < count; j++) {
    const jn = (j + 1) % count;
    addTri(cxPeak, rBot.y, 0, 0.5, 1, rBot.pts[jn][0], rBot.y, rBot.pts[jn][1], 1, 1, rBot.pts[j][0], rBot.y, rBot.pts[j][1], 0, 1);
    addTri(cxPeak, rTop.y + crestH, 0, 0.5, 0, rTop.pts[j][0], rTop.y, rTop.pts[j][1], 0, 0.15, rTop.pts[jn][0], rTop.y, rTop.pts[jn][1], 1, 0.15);
  }

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  sharedGeoCache.set(key, geo);
  return geo;
}

function getCrystalCurlGeometry(r: number, stretchY = 1.0): THREE.BufferGeometry {
  const key = `ccurl2_${r.toFixed(3)}_${stretchY.toFixed(2)}`;
  let geo = sharedGeoCache.get(key);
  if (geo) return geo;

  // Crisp faceted crystal icosahedron cluster (neither round ball nor flat box!)
  const rawBase = new THREE.IcosahedronGeometry(r, 0);
  const base = rawBase.index ? rawBase.toNonIndexed() : rawBase;
  const pos = base.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const facetPull = 1 + 0.12 * Math.sin(x * 23 + z * 17);
    pos.setXYZ(i, x * facetPull, y * stretchY * facetPull, z * facetPull);
  }
  base.computeVertexNormals();
  geo = base;
  sharedGeoCache.set(key, geo);
  return geo;
}

function getCrystalRopeGeometry(r: number, len: number): THREE.BufferGeometry {
  const key = `crope_${r.toFixed(3)}_${len.toFixed(3)}`;
  let geo = sharedGeoCache.get(key);
  if (geo) return geo;

  const segs = 4;
  const rings: { y: number; v: number; pts: [number, number][] }[] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs; // 0 = bottom tip, 1 = top root
    const twist = t * 0.9;
    const pinch = s === 0 ? 0.52 : s % 2 === 1 ? 1.08 : 0.92;
    const rad = r * pinch;
    const pts: [number, number][] = [];
    for (let k = 0; k < 6; k++) {
      const ang = twist + (k / 6) * Math.PI * 2;
      pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }
    rings.push({ y: (t - 0.5) * len, v: 1 - t, pts });
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const addTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let j = 0; j < 6; j++) {
      const jn = (j + 1) % 6;
      addTri(r0.pts[j][0], r0.y, r0.pts[j][1], j / 6, r0.v, r0.pts[jn][0], r0.y, r0.pts[jn][1], (j + 1) / 6, r0.v, r1.pts[jn][0], r1.y, r1.pts[jn][1], (j + 1) / 6, r1.v);
      addTri(r0.pts[j][0], r0.y, r0.pts[j][1], j / 6, r0.v, r1.pts[jn][0], r1.y, r1.pts[jn][1], (j + 1) / 6, r1.v, r1.pts[j][0], r1.y, r1.pts[j][1], j / 6, r1.v);
    }
  }
  const rBot = rings[0];
  const rTop = rings[rings.length - 1];
  for (let j = 0; j < 6; j++) {
    const jn = (j + 1) % 6;
    addTri(0, rBot.y - r * 0.45, 0, 0.5, 1, rBot.pts[jn][0], rBot.y, rBot.pts[jn][1], 1, 0.9, rBot.pts[j][0], rBot.y, rBot.pts[j][1], 0, 0.9);
    addTri(0, rTop.y, 0, 0.5, 0, rTop.pts[j][0], rTop.y, rTop.pts[j][1], 0, 0, rTop.pts[jn][0], rTop.y, rTop.pts[jn][1], 1, 0);
  }

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  sharedGeoCache.set(key, geo);
  return geo;
}

let cachedHairStrandTex: THREE.CanvasTexture | null = null;
function getHairStrandTexture(): THREE.CanvasTexture {
  if (cachedHairStrandTex) return cachedHairStrandTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#DCDCDC');
  grad.addColorStop(0.28, '#FFFFFF');
  grad.addColorStop(0.65, '#F4F4F4');
  grad.addColorStop(1, '#E2E2E2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Fine natural combed hair-fiber grooves & crystalline sheen lines along Y (root -> tip)
  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * 128 + ((i * 7) % 3);
    const isLight = i % 3 === 1;
    ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.45)' : 'rgba(130,130,130,0.22)';
    ctx.lineWidth = isLight ? 1.4 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + ((i % 2) * 2 - 1) * 2.5, 85, x - ((i % 2) * 2 - 1) * 2.5, 175, x, 256);
    ctx.stroke();
  }
  // Subtle silky horizontal sheen band around upper-mid crown
  const shine = ctx.createLinearGradient(0, 48, 0, 118);
  shine.addColorStop(0, 'rgba(255,255,255,0)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 48, 128, 70);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cachedHairStrandTex = tex;
  return tex;
}

function getHairMat(
  hexCss: string,
  finish: MaterialFinish = 'satin',
  emissiveHex?: string,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const key = `hair_${hexCss}_${finish}_${emissiveHex || ''}_${emissiveIntensity.toFixed(2)}`;
  let mat = sharedMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: cssToHexNumber(hexCss),
      map: getHairStrandTexture(),
      roughness: finish === 'glossy' ? 0.24 : 0.46,
      metalness: finish === 'glossy' ? 0.14 : 0.06,
      emissive: emissiveHex ? cssToHexNumber(emissiveHex) : 0x000000,
      emissiveIntensity,
    });
    sharedMatCache.set(key, mat);
  }
  return mat;
}

function finishProps(finish: MaterialFinish = 'matte'): { roughness: number; metalness: number } {
  switch (finish) {
    case 'fabric':
      return { roughness: 0.84, metalness: 0.02 };
    case 'satin':
      return { roughness: 0.42, metalness: 0.14 };
    case 'glossy':
      return { roughness: 0.2, metalness: 0.25 };
    case 'metallic':
      return { roughness: 0.24, metalness: 0.82 };
    default:
      return { roughness: 0.72, metalness: 0.02 };
  }
}

function getSharedMat(
  hexCss: string,
  finish: MaterialFinish = 'matte',
  emissiveHex?: string,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const key = `${hexCss}_${finish}_${emissiveHex || ''}_${emissiveIntensity.toFixed(2)}`;
  let mat = sharedMatCache.get(key);
  if (!mat) {
    const p = finishProps(finish);
    mat = new THREE.MeshStandardMaterial({
      color: cssToHexNumber(hexCss),
      roughness: p.roughness,
      metalness: p.metalness,
      emissive: emissiveHex ? cssToHexNumber(emissiveHex) : 0x000000,
      emissiveIntensity,
    });
    sharedMatCache.set(key, mat);
  }
  return mat;
}

function createClothingPatternTexture(
  primary: string,
  secondary: string,
  accent: string,
  patternColor: string,
  pattern: ClothingPatternId = 'solid',
  topStyleId: string,
  signatureDetail: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base fill or pattern
  if (pattern === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, primary);
    grad.addColorStop(1, patternColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  } else {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 256, 256);
  }

  if (pattern === 'geo_lines') {
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 10;
    for (let y = 26; y < 256; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    for (let x = 32; x < 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 28, 256);
      ctx.stroke();
    }
  } else if (pattern === 'polkadot') {
    ctx.fillStyle = patternColor;
    for (let y = 24; y < 256; y += 46) {
      for (let x = 24; x < 256; x += 46) {
        const ox = (Math.floor(y / 46) % 2) * 22;
        ctx.beginPath();
        ctx.arc(x + ox, y, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'abstract') {
    ctx.fillStyle = patternColor;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(0, 170);
    ctx.lineTo(105, 90);
    ctx.lineTo(185, 150);
    ctx.lineTo(256, 65);
    ctx.lineTo(256, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(64, 64, 24, 0, Math.PI * 2);
    ctx.arc(204, 188, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (pattern === 'adventure') {
    // Original geometric mountain-compass chevron motif
    ctx.fillStyle = patternColor;
    ctx.beginPath();
    ctx.moveTo(0, 200);
    ctx.lineTo(64, 130);
    ctx.lineTo(128, 186);
    ctx.lineTo(192, 118);
    ctx.lineTo(256, 200);
    ctx.lineTo(256, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 198);
    ctx.lineTo(64, 128);
    ctx.lineTo(128, 184);
    ctx.lineTo(192, 116);
    ctx.lineTo(256, 198);
    ctx.stroke();
  }

  // Style-specific clean geometric front details (inspired by reference hoodies, jackets, parkas!)
  if (topStyleId === 'top_hoodie' || topStyleId === 'top_jacket' || topStyleId === 'top_adventure_jacket') {
    // Crisp open front inner shirt panel
    ctx.fillStyle = secondary;
    ctx.fillRect(88, 0, 80, 256);
    // Clean zip/lapel seams
    ctx.fillStyle = accent;
    ctx.fillRect(82, 0, 8, 256);
    ctx.fillRect(166, 0, 8, 256);
    // Hoodie drawstrings
    if (topStyleId === 'top_hoodie' || topStyleId === 'top_adventure_jacket') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(108, 16);
      ctx.lineTo(108, 92);
      ctx.moveTo(148, 16);
      ctx.lineTo(148, 92);
      ctx.stroke();
    }
    // Lower front pockets
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.roundRect(16, 164, 54, 52, 10);
    ctx.roundRect(186, 164, 54, 52, 10);
    ctx.fill();
  } else if (topStyleId === 'top_shirt') {
    // Crisp collar + vertical button placket
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(74, 0);
    ctx.lineTo(128, 52);
    ctx.lineTo(182, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(122, 42, 12, 214);
    ctx.fillStyle = '#FFFFFF';
    for (const y of [76, 124, 172, 216]) {
      ctx.beginPath();
      ctx.arc(128, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (topStyleId === 'top_worker') {
    // High-vis reflective twin strips
    ctx.fillStyle = accent;
    ctx.fillRect(0, 148, 256, 24);
    ctx.fillRect(0, 194, 256, 20);
    ctx.fillRect(54, 0, 24, 256);
    ctx.fillRect(178, 0, 24, 256);
  } else if (topStyleId === 'top_mechanic') {
    // Overalls bib + chest pocket
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, 256, 56);
    ctx.fillStyle = primary;
    ctx.fillRect(46, 0, 32, 256);
    ctx.fillRect(178, 0, 32, 256);
    ctx.fillRect(46, 56, 164, 200);
    ctx.fillStyle = accent;
    ctx.fillRect(88, 94, 80, 56);
  } else if (topStyleId === 'top_futuristic') {
    // Sleek glowing geometric energy chest lines
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(32, 40);
    ctx.lineTo(128, 118);
    ctx.lineTo(224, 40);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(128, 90);
    ctx.lineTo(154, 122);
    ctx.lineTo(128, 154);
    ctx.lineTo(102, 122);
    ctx.closePath();
    ctx.fill();
  } else if (topStyleId === 'top_sport') {
    // Clean V-neck + diagonal athletic sash
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.lineTo(128, 44);
    ctx.lineTo(170, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(0, 122, 256, 28);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 152, 256, 10);
  } else if (topStyleId === 'top_sweater') {
    // Cozy diamond knit chest band
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 74, 256, 42);
    ctx.fillStyle = accent;
    for (let x = 22; x < 256; x += 42) {
      ctx.beginPath();
      ctx.moveTo(x, 80);
      ctx.lineTo(x + 14, 95);
      ctx.lineTo(x, 110);
      ctx.lineTo(x - 14, 95);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Clean T-shirt crew collar
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(128, 4, 42, 0, Math.PI);
    ctx.fill();
  }

  // Signature Detail: Artisan Stitch Trim
  if (signatureDetail === 'sig_stitch') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(12, 12, 232, 232);
    ctx.setLineDash([]);
  }

  // Signature Detail: Abstract Original Geometric Chest Emblem (omitted on open hoodie/jacket so center t-shirt stays clean!)
  if (
    signatureDetail === 'sig_emblem' &&
    topStyleId !== 'top_hoodie' &&
    topStyleId !== 'top_jacket' &&
    topStyleId !== 'top_adventure_jacket'
  ) {
    ctx.save();
    ctx.translate(128, 114);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(24, 0);
    ctx.lineTo(0, 28);
    ctx.lineTo(-24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applySlotTransform(obj: THREE.Object3D, transform?: SlotTransform, asset?: CharacterAssetDef) {
  const ox = (asset?.offset.x || 0) + (transform?.offset.x || 0);
  const oy = (asset?.offset.y || 0) + (transform?.offset.y || 0);
  const oz = (asset?.offset.z || 0) + (transform?.offset.z || 0);
  obj.position.x += ox;
  obj.position.y += oy;
  obj.position.z += oz;

  const rx = ((asset?.rotation.x || 0) + (transform?.rotation.x || 0)) * (Math.PI / 180);
  const ry = ((asset?.rotation.y || 0) + (transform?.rotation.y || 0)) * (Math.PI / 180);
  const rz = ((asset?.rotation.z || 0) + (transform?.rotation.z || 0)) * (Math.PI / 180);
  obj.rotation.x += rx;
  obj.rotation.y += ry;
  obj.rotation.z += rz;

  const s = (asset?.scale || 1) * (transform?.scale || 1);
  if (Math.abs(s - 1) > 0.001) {
    obj.scale.multiplyScalar(Math.max(0.4, Math.min(2.2, s)));
  }
}

function attachCustomGlbIfPresent(
  parent: THREE.Group,
  asset: CharacterAssetDef | undefined,
  targetSize: number,
  disposables: { dispose(): void }[]
): boolean {
  if (!asset?.isCustom || !asset.customGlbDataUrl) return false;
  const holder = new THREE.Group();
  parent.add(holder);

  fetch(asset.customGlbDataUrl)
    .then((r) => r.arrayBuffer())
    .then((buf) => {
      gltfLoader.parse(
        buf,
        '',
        (gltf) => {
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const normScale = targetSize / maxDim;
          model.scale.setScalar(normScale);
          model.position.sub(center.multiplyScalar(normScale));
          model.traverse((ch) => {
            if ((ch as THREE.Mesh).isMesh) {
              const mesh = ch as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              disposables.push(mesh.geometry);
            }
          });
          holder.add(model);
        },
        () => {}
      );
    })
    .catch(() => {});

  return true;
}

export function buildModularCharacter(
  inputConfig: CharacterConfigJSON = DEFAULT_CHARACTER_CONFIG,
  hasFishingRod = true
): ModularCharacterRig {
  const config = inputConfig || DEFAULT_CHARACTER_CONFIG;
  const baseMeta = characterAssetLibrary.getBaseModelMeta(config.baseModel);

  const root = new THREE.Group();
  root.name = 'OriginalCharacterRoot';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const living: LivingRigHandles = {
    earPivots: [],
    wingLeftPivot: null,
    wingRightPivot: null,
    backpackPivot: null,
    antennaPivot: null,
    scarfTailPivot: null,
    companionPivot: null,
    particleGroup: null,
    auraRing: null,
    footstepPool: [],
  };

  const skinMat = getSharedMat(config.skinColor, baseMeta.isBot ? 'satin' : 'matte');
  const hairPrimaryMat = getHairMat(config.hair.color, 'satin');
  const hairSecondaryMat = getHairMat(config.hair.secondaryColor || config.hair.color, 'satin');
  const hairDarkTint = new THREE.Color(cssToHexNumber(config.hair.color)).multiplyScalar(0.74);
  const hairShadowMat = getHairMat(`#${hairDarkTint.getHexString()}`, 'satin');

  const topCol = config.colors.top;
  const botCol = config.colors.bottom;
  const shoeCol = config.colors.shoes;
  const hatCol = config.colors.headwear;
  const accCol = config.colors.accessories;
  const specCol = config.colors.special;

  const topMatPrimary = getSharedMat(topCol.primary, topCol.material || 'fabric');
  const topMatSecondary = getSharedMat(topCol.secondary, topCol.material || 'fabric');
  const topMatAccent = getSharedMat(topCol.accent, 'satin');
  const botMatPrimary = getSharedMat(botCol.primary, botCol.material || 'fabric');
  const botMatSecondary = getSharedMat(botCol.secondary, botCol.material || 'fabric');
  const botMatAccent = getSharedMat(botCol.accent, 'satin');
  const shoeMatPrimary = getSharedMat(shoeCol.primary, shoeCol.material || 'satin');
  const shoeMatSecondary = getSharedMat(shoeCol.secondary, 'matte');
  const shoeMatAccent = getSharedMat(shoeCol.accent, 'satin');
  const hatMatPrimary = getSharedMat(hatCol.primary, hatCol.material || 'fabric');
  const hatMatSecondary = getSharedMat(hatCol.secondary, 'satin');
  const hatMatAccent = getSharedMat(hatCol.accent, 'satin');
  const accMatPrimary = getSharedMat(accCol.primary, accCol.material || 'matte');
  const accMatSecondary = getSharedMat(accCol.secondary, 'satin');
  const accMatAccent = getSharedMat(accCol.accent, 'metallic');
  const specMatPrimary = getSharedMat(specCol.primary, 'glossy', specCol.primary, 0.35);
  const specMatSecondary = getSharedMat(specCol.secondary, 'glossy', specCol.secondary, 0.28);

  const rawBp = config.bodyProportions || DEFAULT_BODY_PROPORTIONS;
  const clampBp = (val: unknown, fallback: number, min: number, max: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
  const bp = {
    headWidth: clampBp(rawBp.headWidth, 1, 0.78, 1.28),
    torsoWidth: clampBp(rawBp.torsoWidth, 1, 0.72, 1.4),
    armThickness: clampBp(rawBp.armThickness, 1, 0.72, 1.4),
    thighThickness: clampBp(rawBp.thighThickness, 1, 0.72, 1.4),
    calfThickness: clampBp(rawBp.calfThickness, 1, 0.72, 1.45),
  };

  // Proportional dimensions matching image_f4aa72e0.png (~1.84m tall, balanced compact head, shoe bottom flush at y = 0.00!)
  const legLen = 0.54 * baseMeta.limbScale[1];
  const shoeH = 0.15;
  const hipY = legLen + shoeH; // ~0.69
  const torsoH = 0.45 * baseMeta.torsoScale[1];
  const torsoW = 0.52 * baseMeta.torsoScale[0] * bp.torsoWidth;
  const torsoD = 0.28 * baseMeta.torsoScale[2] * (1 + (bp.torsoWidth - 1) * 0.85);
  const torsoCenterY = hipY + torsoH * 0.5; // ~0.915

  // ---- 1. TORSO GROUP ----
  const torso = new THREE.Group();
  torso.name = 'CharTorso';
  torso.position.set(0, torsoCenterY, 0);
  root.add(torso);

  const topAsset = characterAssetLibrary.getAssetById(config.clothing.top, 'top');
  const topGroup = new THREE.Group();
  topGroup.name = 'Slot_Top';

  const customTopTexture = config.customTextureMap?.top || topAsset?.customTextureDataUrl;
  let frontTorsoMat: THREE.MeshStandardMaterial;
  if (customTopTexture) {
    const tex = track(textureLoader.load(customTopTexture));
    tex.colorSpace = THREE.SRGBColorSpace;
    frontTorsoMat = track(
      new THREE.MeshStandardMaterial({ map: tex, ...finishProps(topCol.material || 'fabric') })
    );
  } else {
    const tex = track(
      createClothingPatternTexture(
        topCol.primary,
        topCol.secondary,
        topCol.accent,
        topCol.patternColor,
        topCol.pattern || 'solid',
        config.clothing.top,
        config.signatureDetail
      )
    );
    frontTorsoMat = track(
      new THREE.MeshStandardMaterial({ map: tex, ...finishProps(topCol.material || 'fabric') })
    );
  }

  const isOpenFrontJacket =
    config.clothing.top === 'top_hoodie' ||
    config.clothing.top === 'top_jacket' ||
    config.clothing.top === 'top_adventure_jacket';

  if (!attachCustomGlbIfPresent(topGroup, topAsset, 0.72, disposables)) {
    // Crisp beveled geometric core torso with subtle shoulder radius (matching image_f4aa72e0.png!)
    const coreTorso = new THREE.Mesh(
      getRoundedBox(torsoW, torsoH, torsoD, 0.036, 1),
      topMatPrimary
    );
    coreTorso.castShadow = true;
    coreTorso.receiveShadow = true;
    topGroup.add(coreTorso);

    // Inner white T-shirt / patterned front panel
    if (isOpenFrontJacket && !customTopTexture && (topCol.pattern || 'solid') === 'solid') {
      const innerShirt = new THREE.Mesh(
        getRoundedBox(torsoW * 0.42, torsoH * 0.96, 0.036, 0.012, 1),
        topMatSecondary
      );
      innerShirt.position.set(0, -0.005, torsoD * 0.5 + 0.004);
      innerShirt.castShadow = true;
      topGroup.add(innerShirt);

      // Subtle twin vertical golden chest graphic accents on inner white shirt (matching image_f4aa72e0.png)
      if (config.clothing.top === 'top_hoodie') {
        const chestScaleX = Math.min(1.18, bp.torsoWidth);
        for (const [sx, sh, sy] of [[-0.042 * chestScaleX, 0.15, 0.02], [0.045 * chestScaleX, 0.20, -0.01]] as const) {
          const bar = new THREE.Mesh(getRoundedBox(0.026, sh, 0.01, 0.003, 1), topMatAccent);
          bar.position.set(sx, sy, torsoD * 0.5 + 0.022);
          topGroup.add(bar);
        }
      }
    } else {
      const frontPanelGeo = track(new THREE.PlaneGeometry(torsoW * 0.88, torsoH * 0.88));
      frontTorsoMat.polygonOffset = true;
      frontTorsoMat.polygonOffsetFactor = -1;
      const frontPanel = new THREE.Mesh(frontPanelGeo, frontTorsoMat);
      frontPanel.position.set(0, 0, torsoD * 0.5 + 0.004);
      topGroup.add(frontPanel);
    }

    // 3D layered open hoodie / jacket silhouettes (crisp chamfered panels, collar & drawstrings matching image_f4aa72e0.png!)
    if (isOpenFrontJacket) {
      for (const side of [-1, 1]) {
        const lapel = new THREE.Mesh(
          getRoundedBox(torsoW * 0.34, torsoH * 0.92, 0.052, 0.016, 1),
          topMatPrimary
        );
        lapel.position.set(side * (torsoW * 0.34), 0.005, torsoD * 0.5 + 0.014);
        lapel.castShadow = true;
        topGroup.add(lapel);

        const frontHem = new THREE.Mesh(
          getRoundedBox(torsoW * 0.355, 0.068, 0.062, 0.014, 1),
          topMatPrimary
        );
        frontHem.position.set(side * (torsoW * 0.34), -torsoH * 0.43, torsoD * 0.5 + 0.018);
        topGroup.add(frontHem);

        const pocketWelt = new THREE.Mesh(
          getRoundedBox(0.105, 0.026, 0.02, 0.006, 1),
          topMatPrimary
        );
        pocketWelt.position.set(side * (torsoW * 0.335), -torsoH * 0.24, torsoD * 0.5 + 0.04);
        pocketWelt.rotation.z = side * 0.58;
        const pocketDot = new THREE.Mesh(getRoundedBox(0.02, 0.02, 0.016, 0.004, 1), topMatAccent);
        pocketDot.position.set(side * (torsoW * 0.365), torsoH * 0.05, torsoD * 0.5 + 0.04);
        topGroup.add(pocketWelt, pocketDot);

        const collarFront = new THREE.Mesh(
          getRoundedBox(0.145, 0.08, 0.13, 0.018, 1),
          config.clothing.top === 'top_adventure_jacket' ? topMatAccent : topMatPrimary
        );
        collarFront.position.set(side * (torsoW * 0.25), torsoH * 0.45, torsoD * 0.24);
        collarFront.rotation.y = -side * 0.22;
        topGroup.add(collarFront);

        if (config.clothing.top === 'top_hoodie' || config.clothing.top === 'top_adventure_jacket') {
          const cord = new THREE.Mesh(
            getRoundedBox(0.016, 0.16, 0.016, 0.004, 1),
            topMatSecondary
          );
          cord.position.set(side * (torsoW * 0.155), torsoH * 0.21, torsoD * 0.5 + 0.04);
          const aglet = new THREE.Mesh(
            getRoundedBox(0.028, 0.034, 0.024, 0.005, 1),
            topMatSecondary
          );
          aglet.position.set(side * (torsoW * 0.155), torsoH * 0.045, torsoD * 0.5 + 0.042);
          topGroup.add(cord, aglet);
        }
      }

      const collarBack = new THREE.Mesh(
        getRoundedBox(torsoW * 0.88, 0.125, torsoD * 0.76, 0.024, 1),
        config.clothing.top === 'top_adventure_jacket' ? topMatAccent : topMatPrimary
      );
      collarBack.position.set(0, torsoH * 0.46, -torsoD * 0.25);
      collarBack.castShadow = true;
      topGroup.add(collarBack);
    } else if (config.clothing.top === 'top_futuristic' || baseMeta.isBot) {
      const coreDiamond = new THREE.Mesh(
        track(new THREE.OctahedronGeometry(0.105, 0)),
        getSharedMat(topCol.secondary, 'glossy', topCol.secondary, 0.6)
      );
      coreDiamond.scale.set(1, 1, 0.35);
      coreDiamond.position.set(0, 0.05, torsoD * 0.5 + 0.025);
      topGroup.add(coreDiamond);
    } else if (config.clothing.top === 'top_worker' || config.clothing.top === 'top_mechanic') {
      const belt = new THREE.Mesh(
        getRoundedBox(torsoW + 0.04, 0.085, torsoD + 0.04, 0.018, 1),
        topMatSecondary
      );
      belt.position.set(0, -torsoH * 0.4, 0);
      const buckle = new THREE.Mesh(getRoundedBox(0.12, 0.095, 0.045, 0.014, 1), topMatAccent);
      buckle.position.set(0, -torsoH * 0.4, torsoD * 0.5 + 0.02);
      topGroup.add(belt, buckle);
    }

    const waistHem = new THREE.Mesh(
      getRoundedBox(
        torsoW + 0.018,
        0.072,
        isOpenFrontJacket ? torsoD - 0.012 : torsoD + 0.016,
        0.018,
        1
      ),
      isOpenFrontJacket ? topMatPrimary : botMatPrimary
    );
    waistHem.position.set(0, -torsoH * 0.43, isOpenFrontJacket ? -0.016 : -0.005);
    topGroup.add(waistHem);
  }

  // Signature Detail: Shoulder Crest Ornament
  if (config.signatureDetail === 'sig_shoulder') {
    for (const side of [-1, 1]) {
      const crest = new THREE.Mesh(
        getRoundedBox(0.14, 0.065, 0.2, 0.02, 1),
        getSharedMat(topCol.accent, 'metallic')
      );
      crest.position.set(side * (torsoW * 0.5 + 0.035), torsoH * 0.42, 0);
      crest.rotation.z = -side * 0.22;
      topGroup.add(crest);
    }
  }

  // Signature Detail: 3D Geometric Chest Emblem badge
  if (config.signatureDetail === 'sig_emblem' && !isOpenFrontJacket) {
    const badge = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.062, 0)),
      getSharedMat(topCol.accent, 'metallic')
    );
    badge.scale.set(1, 1, 0.35);
    badge.position.set(-torsoW * 0.26, torsoH * 0.18, torsoD * 0.5 + 0.04);
    topGroup.add(badge);
  }

  applySlotTransform(topGroup, config.transforms.top, topAsset);
  torso.add(topGroup);

  // Clean short neck bridging collar & lowered head
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.076, 0.09, 0.068, 10)), skinMat);
  neck.position.set(0, torsoH * 0.5 + 0.002, 0);
  torso.add(neck);

  // ---- 2. CHAMFERED BLOCK HEAD WITH SUBTLE CHIN TAPER + DYNAMIC FACE (Matching image_f4aa72e0.png!) ----
  const headW = 0.56 * baseMeta.headScale[0] * bp.headWidth;
  const headH = 0.44 * baseMeta.headScale[1];
  const headD = 0.48 * baseMeta.headScale[2] * (1 + (bp.headWidth - 1) * 0.65);

  const head = new THREE.Group();
  head.name = 'CharHead';
  head.position.set(0, torsoH * 0.5 + 0.012 + headH * 0.5, 0);
  torso.add(head);

  const headMesh = new THREE.Mesh(
    getChamferedHeadGeometry(headW, headH, headD, 0.14, 0.026),
    skinMat
  );
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Clean beveled peach ears clearly peeking below the flared side hair tufts
  const earGeo = getRoundedBox(0.065, 0.095, 0.075, 0.014, 1);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * (headW * 0.5 + 0.02), -headH * 0.13, -0.025);
    head.add(ear);
  }

  // Geo-Bot Base 04 signature head antenna (living!)
  if (baseMeta.isBot) {
    const antPivot = new THREE.Group();
    antPivot.position.set(0, headH * 0.5 + 0.02, 0);
    const stem = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.02, 0.025, 0.18, 8)),
      getSharedMat('#94A3B8', 'metallic')
    );
    stem.position.y = 0.09;
    const tip = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.055, 10, 10)),
      getSharedMat('#38BDF8', 'glossy', '#38BDF8', 0.85)
    );
    tip.position.y = 0.2;
    antPivot.add(stem, tip);
    head.add(antPivot);
    living.antennaPivot = antPivot;
  }

  // Dynamic Modular Face Engine sitting flush on the flat front face
  const faceController = new DynamicFaceController(config);
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      map: faceController.texture,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.45,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const facePlane = new THREE.Mesh(track(new THREE.PlaneGeometry(headW * 0.84, headH * 0.78)), faceMat);
  facePlane.position.set(0, -headH * 0.085, headD * 0.5 + 0.004);
  head.add(facePlane);

  // ---- 3. MODULAR HAIR SYSTEM (Multi-Layer Sculpted Crown, Dual-Tier Strands, Side Framing & Chiseled Bangs) ----
  const hasHeadwear = config.clothing.headwear && config.clothing.headwear !== 'none';
  const hairAsset = characterAssetLibrary.getAssetById(config.hair.assetId, 'hair');
  const hairGroup = new THREE.Group();
  hairGroup.name = 'Slot_Hair';

  if (!attachCustomGlbIfPresent(hairGroup, hairAsset, 0.62, disposables)) {
    const hStyle = config.hair.assetId;
    const hideCrown =
      hasHeadwear && config.clothing.headwear !== 'hat_crown' && config.clothing.headwear !== 'hat_headband';
    const hwRatio = headW / 0.56;
    const matFor = (tone: 'shadow' | 'primary' | 'secondary' = 'primary') =>
      tone === 'shadow' ? hairShadowMat : tone === 'secondary' ? hairSecondaryMat : hairPrimaryMat;

    const isFadeScalp =
      hStyle === 'hair_mohawk' ||
      hStyle === 'hair_dino_spikes' ||
      hStyle === 'hair_samurai_topknot' ||
      hStyle === 'hair_curly_fade' ||
      hStyle === 'hair_frosted_tips' ||
      hStyle === 'hair_undercut';
    const isCustomCrownHandled =
      hStyle === 'hair_split_twotone' ||
      hStyle === 'hair_afro_puffs' ||
      hStyle === 'hair_curly_fade';

    // 1. Chamfered Crystal-Beveled Crown Shell & Radial Hair Strand Flow (no boxy corners!)
    if (isFadeScalp) {
      const buzzCap = new THREE.Mesh(
        getCrystalCrownCapGeometry(headW + 0.036, headH * 0.23, headD + 0.036, 0.88, 0.058, 0.018),
        hairShadowMat
      );
      buzzCap.position.set(0, headH * 0.425, -0.006);
      hairGroup.add(buzzCap);
      if (hideCrown) {
        const fadeRim = new THREE.Mesh(
          getCrystalCrownCapGeometry(headW + 0.042, headH * 0.11, headD + 0.042, 0.94, 0.052, 0.006),
          hairShadowMat
        );
        fadeRim.position.set(0, headH * 0.34, -0.006);
        hairGroup.add(fadeRim);
      } else if (hStyle !== 'hair_mohawk' && hStyle !== 'hair_dino_spikes') {
        const crownCrest = new THREE.Mesh(
          getCrystalCrownCapGeometry(headW + 0.02, headH * 0.09, headD + 0.02, 0.82, 0.056, 0.024),
          hairPrimaryMat
        );
        crownCrest.position.set(0, headH * 0.515, -0.006);
        hairGroup.add(crownCrest);
      }
      if (hStyle !== 'hair_mohawk' && hStyle !== 'hair_dino_spikes') {
        for (const side of [-1, 1]) {
          const templeFade = new THREE.Mesh(
            getCrystalStrandGeometry(0.064, headD * 0.28, 0.032, headD * 0.14, headH * 0.24, 0.34, 0.18),
            hairShadowMat
          );
          templeFade.position.set(side * (headW * 0.485), headH * 0.31, -headD * 0.36);
          templeFade.rotation.y = side * 0.35;
          hairGroup.add(templeFade);
        }
      }
    } else if (!isCustomCrownHandled) {
      if (!hideCrown) {
        const capExtra = hStyle === 'hair_curly' ? 0.032 : hStyle === 'hair_caesar' ? 0.042 : 0.056;
        const crownShell = new THREE.Mesh(
          getCrystalCrownCapGeometry(headW + capExtra, headH * 0.215, headD + capExtra, 0.74, 0.082, 0.016),
          hairShadowMat
        );
        crownShell.position.set(0, headH * 0.428, -0.008);
        crownShell.castShadow = true;
        hairGroup.add(crownShell);

        if (hStyle !== 'hair_curly') {
          const templeRim = new THREE.Mesh(
            getCrystalCrownCapGeometry(headW + 0.054, headH * 0.11, headD + 0.052, 0.92, 0.068, 0.004),
            hairShadowMat
          );
          templeRim.position.set(0, headH * 0.34, -0.006);
          hairGroup.add(templeRim);
        }

        const skipGenericCrownLocks =
          hStyle === 'hair_curly' ||
          hStyle === 'hair_caesar' ||
          hStyle === 'hair_slicked_back' ||
          hStyle === 'hair_wild_fire' ||
          hStyle === 'hair_frost_icy' ||
          hStyle === 'hair_tech_mecha' ||
          hStyle === 'hair_dreadlocks' ||
          hStyle === 'hair_dreadlock_bun' ||
          hStyle === 'hair_golden_crown';

        if (!skipGenericCrownLocks) {
          const partBiasX = hStyle === 'hair_side' ? 0.045 : 0;
          // 14 visible faceted crystal-chamfered hair ribbons radiating across the top crown so natural strand flow ("uraian") reads clearly above the under-cap!
          const crownLocks: [number, number, number, number, number, number, number, number, number, 'shadow' | 'primary' | 'secondary'][] = [
            [-0.20, 0.515, 0.13, 0.092, 0.048, 0.22, -1.24, 0.38, 0.42, 'shadow'],
            [-0.10, 0.545, 0.14, 0.102, 0.054, 0.25, -1.28, 0.16, 0.18, 'primary'],
            [0.0, 0.558, 0.15, 0.108, 0.056, 0.26, -1.30, 0.0, -0.04, 'secondary'],
            [0.10, 0.545, 0.14, 0.102, 0.054, 0.25, -1.28, -0.16, -0.18, 'primary'],
            [0.20, 0.515, 0.13, 0.092, 0.048, 0.22, -1.24, -0.38, -0.42, 'shadow'],
            [-0.21, 0.510, -0.11, 0.096, 0.050, 0.24, 1.24, -0.34, 0.38, 'primary'],
            [-0.10, 0.542, -0.13, 0.106, 0.054, 0.26, 1.28, -0.14, 0.16, 'secondary'],
            [0.02, 0.552, -0.14, 0.108, 0.056, 0.27, 1.30, 0.04, -0.05, 'primary'],
            [0.12, 0.538, -0.12, 0.102, 0.052, 0.25, 1.26, 0.18, -0.20, 'secondary'],
            [0.22, 0.508, -0.10, 0.092, 0.048, 0.22, 1.22, 0.36, -0.40, 'shadow'],
            [-0.19, 0.525, 0.0, 0.094, 0.048, 0.23, 0.0, 0.0, 1.18, 'primary'],
            [-0.08, 0.562, 0.0, 0.092, 0.050, 0.21, 0.14, 0.0, 1.04, 'secondary'],
            [0.08, 0.562, 0.0, 0.092, 0.050, 0.21, -0.12, 0.0, -1.04, 'primary'],
            [0.19, 0.525, 0.0, 0.094, 0.048, 0.23, 0.0, 0.0, -1.18, 'secondary'],
          ];
          for (const [lx, ly, lz, lw, ld, lh, rx, ry, rz, tone] of crownLocks) {
            const lock = new THREE.Mesh(
              getCrystalStrandGeometry(lw * 0.26 * hwRatio, ld * 0.42, lw * hwRatio, ld, lh, 0.36, 0.34),
              matFor(tone)
            );
            lock.position.set((lx + partBiasX) * hwRatio, headH * ly, lz);
            lock.rotation.set(rx, ry, rz + (hStyle === 'hair_side' ? -0.12 : 0));
            lock.castShadow = true;
            hairGroup.add(lock);
          }

          if (
            hStyle === 'hair_bangs' ||
            hStyle === 'hair_ponytail' ||
            hStyle === 'hair_twintails' ||
            hStyle === 'hair_fantasy' ||
            hStyle === 'hair_twin_buns' ||
            hStyle === 'hair_messy_shaggy'
          ) {
            const wispRoot = new THREE.Mesh(getCrystalStrandGeometry(0.012, 0.014, 0.048, 0.042, 0.095, 0.36, 0.32), hairPrimaryMat);
            wispRoot.position.set(0.02 * hwRatio, headH * 0.59, 0.018);
            wispRoot.rotation.set(-0.22, 0, -0.28);
            const wispTip = new THREE.Mesh(getCrystalStrandGeometry(0.006, 0.006, 0.028, 0.024, 0.085, 0.36, 0.32), hairSecondaryMat);
            wispTip.position.set(0.055 * hwRatio, headH * 0.65, 0.032);
            wispTip.rotation.set(-0.46, 0.14, -0.66);
            hairGroup.add(wispRoot, wispTip);
          }
        }
      } else {
        const hairlineCollar = new THREE.Mesh(
          getCrystalCrownCapGeometry(headW + 0.054, headH * 0.115, headD + 0.054, 0.92, 0.054, 0.006),
          hairShadowMat
        );
        hairlineCollar.position.set(0, headH * 0.345, -0.006);
        hairGroup.add(hairlineCollar);
      }

      if (hStyle !== 'hair_curly') {
        for (const side of [-1, 1]) {
          const frontCorner = new THREE.Mesh(
            getCrystalStrandGeometry(0.068, 0.12, 0.036, 0.065, headH * 0.24, 0.34, 0.2),
            hairShadowMat
          );
          frontCorner.position.set(side * (headW * 0.485), headH * 0.325, headD * 0.35);
          frontCorner.rotation.set(-0.12, side * 0.25, side * 0.10);
          const rearCorner = new THREE.Mesh(
            getCrystalStrandGeometry(0.078, 0.14, 0.042, 0.075, headH * 0.28, 0.34, 0.2),
            hairShadowMat
          );
          rearCorner.position.set(side * (headW * 0.475), headH * 0.295, -headD * 0.39);
          rearCorner.rotation.set(0.14, -side * 0.28, side * 0.08);
          hairGroup.add(frontCorner, rearCorner);
        }
      }
    }

    // 2. Dual-Tier Crystal-Chamfered Back Hair Uraian (Inner Depth + Fine Layered Outer Strands & Surface Wisps)
    const backH =
      hStyle === 'hair_long' || hStyle === 'hair_half_up_bun' || hStyle === 'hair_fantasy' || hStyle === 'hair_braids'
        ? headH * 1.46
        : hStyle === 'hair_wavy' || hStyle === 'hair_wolf_cut' || hStyle === 'hair_classic_mullet'
          ? headH * 1.24
          : hStyle === 'hair_bob'
            ? headH * 0.98
            : hStyle === 'hair_short' ||
                hStyle === 'hair_undercut' ||
                hStyle === 'hair_mohawk' ||
                hStyle === 'hair_caesar' ||
                hStyle === 'hair_slicked_back' ||
                hStyle === 'hair_samurai_topknot' ||
                hStyle === 'hair_curly_fade' ||
                hStyle === 'hair_frosted_tips' ||
                hStyle === 'hair_dino_spikes'
              ? headH * 0.68
              : headH * 0.88;
    const backOuterMat = isFadeScalp ? hairShadowMat : hairPrimaryMat;

    if (!isCustomCrownHandled && hStyle !== 'hair_dreadlocks' && hStyle !== 'hair_dreadlock_bun') {
      const backInner = new THREE.Mesh(
        getCrystalStrandGeometry(
          hStyle === 'hair_mohawk' || hStyle === 'hair_dino_spikes' ? headW * 0.30 : headW * 0.84,
          0.068,
          hStyle === 'hair_mohawk' || hStyle === 'hair_dino_spikes' ? headW * 0.12 : headW * 0.64,
          0.028,
          backH * 0.74,
          0.36,
          0.22
        ),
        hairShadowMat
      );
      backInner.position.set(0, headH * 0.43 - backH * 0.37, -(headD * 0.5 - 0.004));
      backInner.castShadow = true;
      hairGroup.add(backInner);
    }

    const skipGenericBackCurtain =
      isCustomCrownHandled ||
      hStyle === 'hair_mohawk' ||
      hStyle === 'hair_dino_spikes' ||
      hStyle === 'hair_curly' ||
      hStyle === 'hair_dreadlocks' ||
      hStyle === 'hair_dreadlock_bun';

    if (!skipGenericBackCurtain) {
      const underCount = isFadeScalp ? 5 : 10;
      for (let i = 0; i < underCount; i++) {
        const normX = (i / (underCount - 1)) * 2 - 1;
        const uH = backH * (0.74 + (i % 2) * 0.12 - Math.abs(normX) * 0.11);
        const uW = (headW / underCount) * 1.12;
        const underTip = new THREE.Mesh(
          getCrystalStrandGeometry(uW, 0.052, uW * 0.18, 0.014, uH, 0.36, 0.30),
          hairShadowMat
        );
        underTip.position.set(normX * headW * 0.44, headH * 0.42 - uH * 0.5, -(headD * 0.5 + 0.012));
        underTip.rotation.x = hStyle === 'hair_bob' ? -0.09 : hStyle === 'hair_classic_mullet' || hStyle === 'hair_wolf_cut' ? 0.28 : 0.08;
        underTip.rotation.z = normX * 0.08;
        hairGroup.add(underTip);
      }

      const outerCount = isFadeScalp ? 7 : 15;
      for (let i = 0; i < outerCount; i++) {
        const normX = (i / (outerCount - 1)) * 2 - 1;
        const edgeDip = Math.abs(normX) * (hStyle === 'hair_long' || hStyle === 'hair_half_up_bun' || hStyle === 'hair_fantasy' ? 0.08 : 0.17);
        const waveVar = i % 3 === 1 ? 0.11 : i % 2 === 0 ? -0.06 : 0.04;
        const sH = backH * Math.max(0.56, 1.0 + waveVar - edgeDip);
        const sW = (headW / outerCount) * 1.08;
        const useSec =
          ((hStyle === 'hair_wavy' || hStyle === 'hair_fantasy' || hStyle === 'hair_futuristic' || hStyle === 'hair_frost_icy') && i % 3 === 1) ||
          (!isFadeScalp && i % 4 === 2);
        const strand = new THREE.Mesh(
          getCrystalStrandGeometry(sW, 0.056, sW * 0.14, 0.014, sH, 0.36, 0.34),
          useSec ? hairSecondaryMat : backOuterMat
        );
        strand.position.set(
          normX * headW * 0.46,
          headH * 0.45 - sH * 0.5,
          -(headD * 0.5 + 0.028 + (i % 3) * 0.011)
        );
        strand.rotation.x =
          hStyle === 'hair_bob' ? -0.07 : hStyle === 'hair_classic_mullet' || hStyle === 'hair_wolf_cut' ? 0.30 : 0.08 + (i % 3) * 0.042;
        strand.rotation.z = normX * (hStyle === 'hair_long' || hStyle === 'hair_wavy' || hStyle === 'hair_wolf_cut' ? 0.13 : 0.06);
        strand.castShadow = true;
        hairGroup.add(strand);
      }

      // Fine outer uraian feather wisps along the back silhouette
      if (!isFadeScalp) {
        const wispCount = hStyle === 'hair_long' || hStyle === 'hair_wavy' || hStyle === 'hair_fantasy' || hStyle === 'hair_half_up_bun' || hStyle === 'hair_wolf_cut' ? 9 : 6;
        for (let i = 0; i < wispCount; i++) {
          const normX = (i / (wispCount - 1)) * 2 - 1;
          const tailLen = headH * (hStyle === 'hair_long' || hStyle === 'hair_half_up_bun' || hStyle === 'hair_fantasy' ? 0.64 : 0.44) - Math.abs(normX) * 0.06;
          const tail = new THREE.Mesh(
            getCrystalStrandGeometry(0.052 * hwRatio, 0.038, 0.009 * hwRatio, 0.010, tailLen, 0.36, 0.34),
            i % 2 === 1 && hStyle !== 'hair_half_up_bun' ? hairSecondaryMat : hairPrimaryMat
          );
          tail.position.set(normX * headW * 0.40, -backH * 0.36 - tailLen * 0.22, -(headD * 0.5 + 0.054));
          tail.rotation.x = 0.24 + (i % 2) * 0.10;
          tail.rotation.z = normX * 0.18;
          tail.castShadow = true;
          hairGroup.add(tail);
        }
      }
    }

    // 3. Crystal-Chamfered Multi-Strand Sideburns & Feathered Ear-Arch Framing
    const skipGenericSides =
      isCustomCrownHandled ||
      hStyle === 'hair_mohawk' ||
      hStyle === 'hair_dino_spikes' ||
      hStyle === 'hair_curly' ||
      hStyle === 'hair_dreadlocks' ||
      hStyle === 'hair_dreadlock_bun' ||
      hStyle === 'hair_samurai_topknot';

    if (!skipGenericSides) {
      const sideH =
        hStyle === 'hair_long' || hStyle === 'hair_half_up_bun' || hStyle === 'hair_wavy' || hStyle === 'hair_fantasy' || hStyle === 'hair_braids'
          ? headH * 1.08
          : hStyle === 'hair_wolf_cut' || hStyle === 'hair_bob'
            ? headH * 0.90
            : hStyle === 'hair_short' || hStyle === 'hair_undercut' || hStyle === 'hair_caesar' || hStyle === 'hair_classic_mullet' || hStyle === 'hair_slicked_back' || hStyle === 'hair_frosted_tips'
              ? headH * 0.30
              : headH * 0.48;

      for (const side of [-1, 1]) {
        if (hStyle === 'hair_undercut' || hStyle === 'hair_frosted_tips' || hStyle === 'hair_caesar' || hStyle === 'hair_slicked_back') {
          const fadeLow = new THREE.Mesh(
            getCrystalStrandGeometry(0.032, headD * 0.62, 0.018, headD * 0.48, headH * 0.34, 0.32, 0.16),
            hairShadowMat
          );
          fadeLow.position.set(side * (headW * 0.5 + 0.006), headH * 0.17, -0.02);
          const fadeHigh = new THREE.Mesh(
            getCrystalStrandGeometry(0.048, headD * 0.66, 0.034, headD * 0.56, headH * 0.16, 0.32, 0.18),
            hStyle === 'hair_frosted_tips' ? hairShadowMat : hairPrimaryMat
          );
          fadeHigh.position.set(side * (headW * 0.5 + 0.014), headH * 0.36, -0.01);
          const razorTip = new THREE.Mesh(
            getCrystalStrandGeometry(0.038, 0.075, 0.012, 0.026, 0.12, 0.34, 0.24),
            hairShadowMat
          );
          razorTip.position.set(side * (headW * 0.5 + 0.012), headH * 0.16, headD * 0.25);
          razorTip.rotation.x = -0.14;
          hairGroup.add(fadeLow, fadeHigh, razorTip);
        } else {
          const upperArch = new THREE.Mesh(
            getCrystalStrandGeometry(0.068, headD * 0.54, 0.052, headD * 0.40, headH * 0.22, 0.32, 0.22),
            hairPrimaryMat
          );
          upperArch.position.set(side * (headW * 0.5 + 0.016), headH * 0.31, -0.01);
          upperArch.rotation.z = side * 0.09;
          upperArch.castShadow = true;

          const innerSideburn = new THREE.Mesh(
            getCrystalStrandGeometry(0.048, headD * 0.30, 0.018, headD * 0.12, sideH * 0.86, 0.34, 0.24),
            hairShadowMat
          );
          innerSideburn.position.set(side * (headW * 0.5 + 0.008), headH * 0.33 - sideH * 0.43, headD * 0.14);
          innerSideburn.rotation.z = side * (hStyle === 'hair_bob' ? -0.10 : 0.05);

          const frontCheekLock = new THREE.Mesh(
            getCrystalStrandGeometry(0.066, 0.105, 0.016, 0.032, sideH, 0.34, 0.28),
            hStyle === 'hair_futuristic' && side === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          frontCheekLock.position.set(side * (headW * 0.5 + 0.024), headH * 0.35 - sideH * 0.5, headD * 0.23);
          frontCheekLock.rotation.z = side * (hStyle === 'hair_bob' ? -0.14 : hStyle === 'hair_wolf_cut' ? 0.18 : 0.11);
          frontCheekLock.rotation.x = -0.10;
          frontCheekLock.castShadow = true;

          const midEarWisp = new THREE.Mesh(
            getCrystalStrandGeometry(0.046, 0.08, 0.012, 0.024, sideH * 0.72, 0.34, 0.28),
            hStyle === 'hair_half_up_bun' ? hairPrimaryMat : hairSecondaryMat
          );
          midEarWisp.position.set(side * (headW * 0.5 + 0.036), headH * 0.29 - sideH * 0.36, headD * 0.09);
          midEarWisp.rotation.z = side * 0.18;
          midEarWisp.rotation.x = -0.05;

          const fineOuterWisp = new THREE.Mesh(
            getCrystalStrandGeometry(0.034, 0.058, 0.008, 0.014, sideH * 0.56, 0.35, 0.30),
            hairSecondaryMat
          );
          fineOuterWisp.position.set(side * (headW * 0.5 + 0.042), headH * 0.26 - sideH * 0.28, headD * 0.19);
          fineOuterWisp.rotation.set(-0.14, 0, side * 0.24);

          hairGroup.add(upperArch, innerSideburn, frontCheekLock, midEarWisp, fineOuterWisp);

          if (hStyle !== 'hair_short' && hStyle !== 'hair_classic_mullet') {
            for (const [bz, bh, brx, tone] of [
              [-headD * 0.24, hStyle === 'hair_bob' ? 0.24 : 0.19, 0.12, 'primary'],
              [-headD * 0.34, hStyle === 'hair_bob' ? 0.20 : 0.16, 0.18, 'shadow'],
            ] as const) {
              const backEarTuft = new THREE.Mesh(
                getCrystalStrandGeometry(0.062, 0.095, 0.016, 0.028, bh, 0.34, 0.26),
                matFor(tone)
              );
              backEarTuft.position.set(side * (headW * 0.5 + 0.018), -headH * 0.31, bz);
              backEarTuft.rotation.set(brx, 0, side * (hStyle === 'hair_bob' ? -0.08 : 0.09));
              hairGroup.add(backEarTuft);
            }
          }
        }
      }
    }

    // 4. Dual-Tier Chiseled Bangs + Style-Specific Fine Sculpting
    interface BangSpec {
      x: number;
      y: number;
      w: number;
      tipW?: number;
      h: number;
      d: number;
      zOff?: number;
      rx?: number;
      ry?: number;
      rz?: number;
      tone?: 'shadow' | 'primary' | 'secondary';
    }
    const bangConfigs: BangSpec[] = [];

    if (hStyle === 'hair_bangs') {
      // Multi-tier sculpted crystal-chamfered bangs with fine feather highlight strands
      bangConfigs.push(
        { x: -0.18, y: headH * 0.28, w: 0.10, tipW: 0.026, h: 0.155, d: 0.058, zOff: -0.008, rz: 0.10, tone: 'shadow' },
        { x: -0.04, y: headH * 0.275, w: 0.10, tipW: 0.024, h: 0.165, d: 0.058, zOff: -0.008, rz: -0.03, tone: 'shadow' },
        { x: 0.11, y: headH * 0.28, w: 0.10, tipW: 0.026, h: 0.155, d: 0.058, zOff: -0.008, rz: -0.09, tone: 'shadow' },
        { x: -0.25, y: headH * 0.28, w: 0.088, tipW: 0.018, h: 0.155, d: 0.078, rz: 0.18 },
        { x: -0.16, y: headH * 0.295, w: 0.082, tipW: 0.016, h: 0.132, d: 0.084, zOff: 0.008, rz: 0.08 },
        { x: -0.07, y: headH * 0.27, w: 0.078, tipW: 0.014, h: 0.16, d: 0.088, zOff: 0.014, rz: 0.04, tone: 'secondary' },
        { x: 0.02, y: headH * 0.30, w: 0.074, tipW: 0.016, h: 0.128, d: 0.086, zOff: 0.007, rz: -0.04 },
        { x: 0.10, y: headH * 0.275, w: 0.082, tipW: 0.014, h: 0.156, d: 0.088, zOff: 0.012, rz: -0.08, tone: 'secondary' },
        { x: 0.18, y: headH * 0.29, w: 0.080, tipW: 0.016, h: 0.142, d: 0.082, zOff: 0.006, rz: -0.14 },
        { x: 0.25, y: headH * 0.29, w: 0.085, tipW: 0.018, h: 0.145, d: 0.078, rz: -0.20 }
      );
    } else if (hStyle === 'hair_short') {
      bangConfigs.push(
        { x: -0.14, y: headH * 0.34, w: 0.095, tipW: 0.028, h: 0.105, d: 0.058, zOff: -0.006, rz: 0.12, tone: 'shadow' },
        { x: 0.06, y: headH * 0.34, w: 0.095, tipW: 0.028, h: 0.105, d: 0.058, zOff: -0.006, rz: -0.10, tone: 'shadow' },
        { x: -0.22, y: headH * 0.35, w: 0.082, tipW: 0.022, h: 0.098, d: 0.074, rz: 0.20 },
        { x: -0.10, y: headH * 0.335, w: 0.088, tipW: 0.018, h: 0.115, d: 0.082, zOff: 0.008, rz: 0.09, tone: 'secondary' },
        { x: 0.02, y: headH * 0.345, w: 0.082, tipW: 0.018, h: 0.106, d: 0.082, zOff: 0.008, rz: -0.04 },
        { x: 0.13, y: headH * 0.35, w: 0.082, tipW: 0.02, h: 0.098, d: 0.078, zOff: 0.004, rz: -0.12 },
        { x: 0.23, y: headH * 0.365, w: 0.076, tipW: 0.02, h: 0.088, d: 0.072, rz: -0.22 }
      );
      if (!hideCrown) {
        const cropTufts: [number, number, number, number, 'primary' | 'secondary'][] = [
          [-0.13, 0.09, 0.26, 0.10, 'primary'],
          [-0.02, 0.04, 0.10, 0.115, 'secondary'],
          [0.09, -0.01, -0.18, 0.10, 'primary'],
          [-0.06, -0.08, 0.18, 0.09, 'secondary'],
          [0.14, 0.06, -0.26, 0.09, 'primary'],
        ];
        for (const [tx, tz, rz, th, tone] of cropTufts) {
          const cropTuft = new THREE.Mesh(getCrystalStrandGeometry(0.016, 0.018, 0.082, 0.072, th, 0.34, 0.28), matFor(tone));
          cropTuft.position.set(tx * hwRatio, headH * 0.545, tz);
          cropTuft.rotation.set(-0.24, 0, rz);
          cropTuft.castShadow = true;
          hairGroup.add(cropTuft);
        }
      }
    } else if (hStyle === 'hair_side') {
      bangConfigs.push(
        { x: -0.14, y: headH * 0.24, w: 0.15, tipW: 0.036, h: 0.175, d: 0.066, zOff: -0.008, rz: -0.28, tone: 'shadow' },
        { x: 0.08, y: headH * 0.26, w: 0.14, tipW: 0.034, h: 0.155, d: 0.066, zOff: -0.008, rz: -0.22, tone: 'shadow' },
        { x: -0.22, y: headH * 0.23, w: 0.115, tipW: 0.022, h: 0.185, d: 0.088, zOff: 0.008, rz: -0.26 },
        { x: -0.07, y: headH * 0.245, w: 0.13, tipW: 0.024, h: 0.175, d: 0.094, zOff: 0.014, rz: -0.32, tone: 'secondary' },
        { x: 0.09, y: headH * 0.275, w: 0.12, tipW: 0.024, h: 0.155, d: 0.088, zOff: 0.01, rz: -0.28 },
        { x: 0.23, y: headH * 0.26, w: 0.098, tipW: 0.02, h: 0.168, d: 0.084, zOff: 0.006, rz: -0.16 }
      );
    } else if (hStyle === 'hair_spike') {
      bangConfigs.push(
        { x: -0.17, y: headH * 0.26, w: 0.095, tipW: 0.014, h: 0.188, d: 0.072, zOff: -0.006, rz: 0.24, tone: 'shadow' },
        { x: 0.02, y: headH * 0.25, w: 0.095, tipW: 0.014, h: 0.198, d: 0.072, zOff: -0.006, rz: -0.04, tone: 'shadow' },
        { x: 0.19, y: headH * 0.26, w: 0.092, tipW: 0.014, h: 0.184, d: 0.072, zOff: -0.006, rz: -0.24, tone: 'shadow' },
        { x: -0.24, y: headH * 0.26, w: 0.085, tipW: 0.012, h: 0.178, d: 0.088, zOff: 0.01, rx: -0.16, rz: 0.34 },
        { x: -0.10, y: headH * 0.23, w: 0.084, tipW: 0.012, h: 0.208, d: 0.092, zOff: 0.014, rx: -0.18, rz: 0.12, tone: 'secondary' },
        { x: 0.06, y: headH * 0.235, w: 0.086, tipW: 0.012, h: 0.202, d: 0.092, zOff: 0.012, rx: -0.16, rz: -0.10 },
        { x: 0.22, y: headH * 0.265, w: 0.084, tipW: 0.012, h: 0.175, d: 0.088, zOff: 0.01, rx: -0.16, rz: -0.34, tone: 'secondary' }
      );
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const kick = new THREE.Mesh(
            getCrystalStrandGeometry(0.076, 0.072, 0.012, 0.014, 0.18 - k * 0.025, 0.34, 0.3),
            k === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          kick.position.set(side * (headW * 0.5 + 0.055), headH * (0.08 - k * 0.16), -headD * (0.08 + k * 0.18));
          kick.rotation.set(0.18, 0, side * (0.70 - k * 0.12));
          kick.castShadow = true;
          hairGroup.add(kick);
        }
      }
      if (!hideCrown) {
        const spikeOffsets: [number, number, number, number, number, boolean, boolean][] = [
          [-0.22 * hwRatio, 0.55, 0.11, 0.28, 0.44, false, false],
          [-0.08 * hwRatio, 0.62, 0.14, 0.24, 0.16, true, false],
          [0.09 * hwRatio, 0.63, 0.13, 0.22, -0.14, false, false],
          [0.23 * hwRatio, 0.55, 0.10, 0.28, -0.44, true, false],
          [-0.17 * hwRatio, 0.58, -0.06, -0.12, 0.34, true, true],
          [0.0, 0.65, -0.02, -0.06, 0.02, false, false],
          [0.17 * hwRatio, 0.58, -0.06, -0.12, -0.34, false, true],
          [-0.13 * hwRatio, 0.54, -0.20, -0.38, 0.22, false, true],
          [0.13 * hwRatio, 0.54, -0.20, -0.38, -0.22, true, true],
          [0.0, 0.49, -0.25, -0.52, 0, false, false],
        ];
        for (const [sx, sy, sz, rx, rz, sec, small] of spikeOffsets) {
          const sp = new THREE.Mesh(
            getCrystalStrandGeometry(small ? 0.012 : 0.016, small ? 0.012 : 0.016, small ? 0.092 : 0.12, small ? 0.088 : 0.115, small ? 0.21 : 0.27, 0.36, 0.32),
            sec ? hairSecondaryMat : hairPrimaryMat
          );
          sp.position.set(sx, sy * headH, sz);
          sp.rotation.set(rx, Math.PI / 6, rz);
          sp.castShadow = true;
          hairGroup.add(sp);
        }
      }
    } else if (hStyle === 'hair_curly') {
      const curlSmall = getCrystalCurlGeometry(0.068, 1.05);
      const curlMed = getCrystalCurlGeometry(0.092, 1.02);
      const curlLarge = getCrystalCurlGeometry(0.112, 0.96);
      const ringCount = 16;
      for (let i = 0; i < ringCount; i++) {
        const ang = (i / ringCount) * Math.PI * 2;
        const mat = i % 4 === 0 ? hairSecondaryMat : i % 3 === 0 ? hairShadowMat : hairPrimaryMat;
        const puff = new THREE.Mesh(i % 2 === 0 ? curlLarge : curlMed, mat);
        puff.position.set(
          Math.cos(ang) * (headW * 0.46),
          headH * (hideCrown ? 0.16 : 0.32) + (i % 3) * 0.032,
          Math.sin(ang) * (headD * 0.44)
        );
        puff.rotation.set(i * 0.4, ang, i * 0.3);
        puff.castShadow = true;
        hairGroup.add(puff);
      }
      for (let i = 0; i < 8; i++) {
        const ang = Math.PI * 0.15 + (i / 7) * Math.PI * 0.7;
        for (const side of [-1, 1]) {
          const sub = new THREE.Mesh(curlSmall, i % 2 === 0 ? hairShadowMat : hairPrimaryMat);
          sub.position.set(
            side * (headW * 0.46 + (i % 2) * 0.025),
            headH * (0.14 - i * 0.065),
            Math.cos(ang) * (headD * 0.42)
          );
          sub.rotation.set(i * 0.5, side * 0.4, i * 0.25);
          hairGroup.add(sub);
        }
      }
      for (const [fx, fy, fz, tone] of [
        [-0.18, 0.27, 0.47, 'primary'],
        [-0.06, 0.25, 0.49, 'secondary'],
        [0.07, 0.26, 0.49, 'primary'],
        [0.19, 0.27, 0.47, 'shadow'],
      ] as const) {
        const drop = new THREE.Mesh(getCrystalStrandGeometry(0.056, 0.052, 0.022, 0.022, 0.095, 0.36, 0.28), matFor(tone));
        drop.position.set(fx * hwRatio, headH * fy, headD * fz);
        drop.rotation.x = -0.18;
        drop.castShadow = true;
        hairGroup.add(drop);
      }
      if (!hideCrown) {
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * Math.PI * 2 + 0.25;
          const rRatio = i % 3 === 0 ? 0.12 : 0.28;
          const topCurl = new THREE.Mesh(
            i % 2 === 0 ? curlLarge : curlMed,
            i % 3 === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          topCurl.position.set(
            Math.cos(ang) * (headW * rRatio),
            headH * (0.53 + (i % 3 === 0 ? 0.05 : 0.01)),
            Math.sin(ang) * (headD * rRatio)
          );
          topCurl.rotation.set(ang * 0.5, ang, i * 0.3);
          topCurl.castShadow = true;
          hairGroup.add(topCurl);
        }
      }
    } else if (hStyle === 'hair_futuristic') {
      bangConfigs.push(
        { x: -0.15, y: headH * 0.25, w: 0.135, tipW: 0.022, h: 0.168, d: 0.072, zOff: -0.008, rz: 0.18, tone: 'shadow' },
        { x: 0.08, y: headH * 0.24, w: 0.145, tipW: 0.022, h: 0.178, d: 0.072, zOff: -0.008, rz: -0.18, tone: 'shadow' },
        { x: -0.22, y: headH * 0.26, w: 0.115, tipW: 0.018, h: 0.158, d: 0.088, zOff: 0.008, rz: 0.22 },
        { x: -0.04, y: headH * 0.24, w: 0.11, tipW: 0.016, h: 0.174, d: 0.094, zOff: 0.012, rz: -0.12 },
        { x: 0.14, y: headH * 0.22, w: 0.13, tipW: 0.016, h: 0.195, d: 0.098, zOff: 0.016, rz: -0.26, tone: 'secondary' }
      );
      const neonCyan = getSharedMat('#22D3EE', 'glossy', '#22D3EE', 0.85);
      const neonPink = getSharedMat('#F472B6', 'glossy', '#F472B6', 0.85);
      const cupDark = getSharedMat('#1E293B', 'satin');
      for (const side of [-1, 1]) {
        const streak = new THREE.Mesh(
          getCrystalStrandGeometry(0.022, 0.17, 0.010, 0.09, 0.055, 0.34, 0.26),
          side < 0 ? neonPink : neonCyan
        );
        streak.position.set(side * (headW * 0.5 + 0.042), headH * 0.22, 0.02);
        streak.rotation.x = -0.16;
        const cup = new THREE.Mesh(getRoundedBox(0.068, 0.17, 0.16, 0.024, 1), cupDark);
        cup.position.set(side * (headW * 0.5 + 0.045), -headH * 0.08, -0.02);
        const core = new THREE.Mesh(getRoundedBox(0.024, 0.095, 0.095, 0.01, 1), neonCyan);
        core.position.set(side * (headW * 0.5 + 0.072), -headH * 0.08, -0.02);
        hairGroup.add(streak, cup, core);
      }
      if (!hideCrown) {
        const fin1 = new THREE.Mesh(getCrystalStrandGeometry(0.022, 0.22, 0.095, 0.48, 0.19, 0.36, 0.3), hairSecondaryMat);
        fin1.position.set(0, headH * 0.56, -0.02);
        fin1.castShadow = true;
        const fin2 = new THREE.Mesh(getCrystalStrandGeometry(0.012, 0.14, 0.055, 0.32, 0.125, 0.36, 0.3), neonCyan);
        fin2.position.set(-0.04, headH * 0.64, 0.02);
        const sideFinL = new THREE.Mesh(getCrystalStrandGeometry(0.012, 0.16, 0.042, 0.34, 0.115, 0.36, 0.3), neonPink);
        sideFinL.position.set(-0.08 * hwRatio, headH * 0.54, -0.05);
        sideFinL.rotation.z = 0.22;
        const sideFinR = new THREE.Mesh(getCrystalStrandGeometry(0.012, 0.16, 0.042, 0.34, 0.115, 0.36, 0.3), hairPrimaryMat);
        sideFinR.position.set(0.08 * hwRatio, headH * 0.54, -0.05);
        sideFinR.rotation.z = -0.22;
        hairGroup.add(fin1, fin2, sideFinL, sideFinR);
      }
    } else if (hStyle === 'hair_split_twotone') {
      const splitSpecs: [number, THREE.Material][] = [
        [-1, hairPrimaryMat],
        [1, hairSecondaryMat],
      ];
      for (const [side, sMat] of splitSpecs) {
        const sDark = side < 0 ? hairShadowMat : hairSecondaryMat;
        if (!hideCrown) {
          const halfCrown = new THREE.Mesh(
            getCrystalCrownCapGeometry(headW + 0.056, headH * 0.21, headD + 0.056, 0.74, 0.08, 0.014, side as -1 | 1),
            sDark
          );
          halfCrown.position.set(0, headH * 0.428, -0.008);
          halfCrown.castShadow = true;
          hairGroup.add(halfCrown);
          const splitCrownSpecs: [number, number, number, number, number, number][] = [
            [0.08, 0.55, 0.13, -1.26, 0.16, 0.24],
            [0.18, 0.525, 0.12, -1.22, 0.34, 0.22],
            [0.09, 0.545, -0.12, 1.26, 0.16, 0.25],
            [0.19, 0.515, -0.10, 1.22, 0.34, 0.22],
            [0.16, 0.545, 0.0, 0.0, 1.12, 0.22],
          ];
          for (const [cx, cy, cz, rx, rzOut, cLen] of splitCrownSpecs) {
            const cLock = new THREE.Mesh(
              getCrystalStrandGeometry(0.026 * hwRatio, 0.022, 0.098 * hwRatio, 0.050, cLen, 0.36, 0.34),
              sMat
            );
            cLock.position.set(side * cx * hwRatio, headH * cy, cz);
            cLock.rotation.set(rx, -side * 0.12, -side * rzOut);
            cLock.castShadow = true;
            hairGroup.add(cLock);
          }
        } else {
          const halfCollar = new THREE.Mesh(
            getCrystalCrownCapGeometry(headW + 0.056, headH * 0.12, headD + 0.056, 0.92, 0.054, 0.006, side as -1 | 1),
            sMat
          );
          halfCollar.position.set(0, headH * 0.35, -0.006);
          hairGroup.add(halfCollar);
        }

        const sideCurtain = new THREE.Mesh(
          getCrystalStrandGeometry(0.074, headD * 0.52, 0.024, headD * 0.20, headH * 0.58, 0.34, 0.26),
          sMat
        );
        sideCurtain.position.set(side * (headW * 0.5 + 0.02), headH * 0.19, 0.02);
        sideCurtain.rotation.z = side * 0.11;
        sideCurtain.castShadow = true;

        const sideCheek = new THREE.Mesh(
          getCrystalStrandGeometry(0.064, 0.10, 0.016, 0.028, headH * 0.50, 0.35, 0.28),
          sMat
        );
        sideCheek.position.set(side * (headW * 0.5 + 0.026), headH * 0.13, headD * 0.24);
        sideCheek.rotation.z = side * 0.15;
        sideCheek.rotation.x = -0.10;

        hairGroup.add(sideCurtain, sideCheek);

        for (let i = 0; i < 6; i++) {
          const bx = side * (0.032 + i * 0.044) * hwRatio;
          const bStrand = new THREE.Mesh(
            getCrystalStrandGeometry(0.056 * hwRatio, 0.066, 0.016 * hwRatio, 0.020, headH * (0.96 - i * 0.05), 0.34, 0.28),
            i % 3 === 2 ? sDark : sMat
          );
          bStrand.position.set(bx, headH * 0.02, -(headD * 0.5 + 0.022 + (i % 2) * 0.01));
          bStrand.rotation.x = 0.07 + (i % 2) * 0.03;
          bStrand.rotation.z = side * i * 0.018;
          hairGroup.add(bStrand);
        }

        for (const [bxOff, bh, bW, brZ] of [
          [0.055, 0.175, 0.088, 0.15],
          [0.145, 0.165, 0.086, 0.21],
          [0.235, 0.15, 0.078, 0.27],
        ] as const) {
          const fLock = new THREE.Mesh(
            getCrystalStrandGeometry(bW * hwRatio, 0.086, 0.016 * hwRatio, 0.024, bh, 0.34, 0.28),
            sMat
          );
          fLock.position.set(side * bxOff * hwRatio, headH * 0.245, headD * 0.5 + 0.022);
          fLock.rotation.set(-0.12, 0, -side * brZ);
          fLock.castShadow = true;
          hairGroup.add(fLock);
        }
      }
    } else if (hStyle === 'hair_cyber_glow') {
      const neonCyan = getSharedMat('#22D3EE', 'glossy', '#22D3EE', 0.9);
      const neonMagenta = getSharedMat('#E879F9', 'glossy', '#E879F9', 0.9);
      bangConfigs.push(
        { x: -0.18, y: headH * 0.30, w: 0.095, tipW: 0.016, h: 0.145, d: 0.076, rz: 0.24, tone: 'shadow' },
        { x: -0.04, y: headH * 0.28, w: 0.105, tipW: 0.016, h: 0.16, d: 0.088, zOff: 0.01, rz: -0.12 },
        { x: 0.12, y: headH * 0.26, w: 0.115, tipW: 0.014, h: 0.17, d: 0.092, zOff: 0.014, rz: -0.26 }
      );
      for (const side of [-1, 1]) {
        for (let barIdx = 0; barIdx < 2; barIdx++) {
          const glowBar = new THREE.Mesh(
            getCrystalStrandGeometry(0.018, headD * 0.42 - barIdx * 0.06, 0.010, headD * 0.28, 0.024, 0.34, 0.24),
            barIdx === 0 ? neonCyan : neonMagenta
          );
          glowBar.position.set(side * (headW * 0.5 + 0.026), headH * (0.28 - barIdx * 0.065), -0.01);
          hairGroup.add(glowBar);
        }
      }
      if (!hideCrown) {
        const blades: [number, number, number, number, number, number, 'primary' | 'cyan' | 'magenta'][] = [
          [-0.14, 0.56, 0.12, 0.16, -0.35, -0.24, 'primary'],
          [0.02, 0.59, 0.15, 0.19, -0.38, -0.32, 'cyan'],
          [0.16, 0.57, 0.13, 0.18, -0.34, -0.44, 'magenta'],
          [-0.08, 0.58, -0.02, 0.17, -0.18, -0.28, 'primary'],
          [0.09, 0.60, -0.01, 0.20, -0.22, -0.38, 'cyan'],
          [0.20, 0.55, -0.06, 0.16, -0.16, -0.46, 'magenta'],
        ];
        for (const [bx, by, bz, bh, rx, rz, kind] of blades) {
          const base = new THREE.Mesh(getCrystalStrandGeometry(0.044, 0.056, 0.078, 0.10, bh * 0.55, 0.34, 0.28), hairPrimaryMat);
          base.position.set(bx * hwRatio, headH * (by - 0.04), bz);
          base.rotation.set(rx, 0, rz);
          const tipMat = kind === 'cyan' ? neonCyan : kind === 'magenta' ? neonMagenta : hairPrimaryMat;
          const tip = new THREE.Mesh(getCrystalStrandGeometry(0.010, 0.012, 0.044, 0.056, bh * 0.55, 0.34, 0.32), tipMat);
          tip.position.set((bx + 0.032) * hwRatio, headH * by + bh * 0.26, bz);
          tip.rotation.set(rx, 0, rz);
          hairGroup.add(base, tip);
        }
      }
    } else if (hStyle === 'hair_wild_fire') {
      const fireGold = getHairMat('#FACC15', 'satin', '#FACC15', 0.35);
      const fireOrange = getHairMat('#F97316', 'satin', '#F97316', 0.18);
      bangConfigs.push(
        { x: -0.22, y: headH * 0.28, w: 0.098, tipW: 0.014, h: 0.155, d: 0.076, rz: 0.28 },
        { x: -0.08, y: headH * 0.26, w: 0.098, tipW: 0.014, h: 0.17, d: 0.086, zOff: 0.01, rz: 0.08, tone: 'secondary' },
        { x: 0.08, y: headH * 0.26, w: 0.098, tipW: 0.014, h: 0.17, d: 0.086, zOff: 0.01, rz: -0.08, tone: 'secondary' },
        { x: 0.22, y: headH * 0.28, w: 0.098, tipW: 0.014, h: 0.155, d: 0.076, rz: -0.28 }
      );
      if (!hideCrown) {
        const flames: [number, number, number, number, number, boolean][] = [
          [-0.24 * hwRatio, 0.56, 0.06, 0.12, 0.42, false],
          [-0.12 * hwRatio, 0.66, 0.11, 0.14, 0.16, true],
          [0.0, 0.72, 0.08, 0.08, 0.0, true],
          [0.12 * hwRatio, 0.66, 0.11, 0.14, -0.16, true],
          [0.24 * hwRatio, 0.56, 0.06, 0.12, -0.42, false],
          [-0.18 * hwRatio, 0.60, -0.10, -0.16, 0.32, false],
          [-0.04 * hwRatio, 0.68, -0.08, -0.14, 0.08, true],
          [0.08 * hwRatio, 0.67, -0.10, -0.18, -0.12, false],
          [0.20 * hwRatio, 0.59, -0.11, -0.20, -0.34, true],
          [0.0, 0.55, -0.22, -0.40, 0.0, false],
        ];
        for (const [fx, fy, fz, rx, rz, inner] of flames) {
          const fl = new THREE.Mesh(
            getCrystalStrandGeometry(inner ? 0.010 : 0.014, inner ? 0.010 : 0.014, inner ? 0.095 : 0.13, inner ? 0.092 : 0.125, inner ? 0.26 : 0.32, 0.36, 0.34),
            inner ? fireGold : fireOrange
          );
          fl.position.set(fx, headH * fy, fz);
          fl.rotation.set(rx, Math.PI / 6, rz);
          fl.castShadow = true;
          hairGroup.add(fl);
        }
      }
      for (const side of [-1, 1]) {
        const sideLick = new THREE.Mesh(getCrystalStrandGeometry(0.072, 0.082, 0.012, 0.014, 0.22, 0.36, 0.32), fireOrange);
        sideLick.position.set(side * (headW * 0.5 + 0.055), headH * 0.18, 0.0);
        sideLick.rotation.z = side * 0.58;
        hairGroup.add(sideLick);
      }
    } else if (hStyle === 'hair_afro_puffs') {
      const baseCap = new THREE.Mesh(
        getCrystalCrownCapGeometry(headW + 0.048, headH * 0.24, headD + 0.048, 0.84, 0.06, 0.022),
        hairShadowMat
      );
      baseCap.position.set(0, headH * 0.43, -0.008);
      const backCover = new THREE.Mesh(
        getCrystalStrandGeometry(headW * 0.92, 0.075, headW * 0.78, 0.036, headH * 0.72, 0.34, 0.22),
        hairShadowMat
      );
      backCover.position.set(0, headH * 0.12, -(headD * 0.5 + 0.004));
      hairGroup.add(baseCap, backCover);

      if (!hideCrown) {
        for (const rX of [-0.15, -0.05, 0.05, 0.15]) {
          const row = new THREE.Mesh(getCrystalStrandGeometry(0.038, 0.036, 0.048, 0.042, headD * 0.92, 0.34, 0.28), hairSecondaryMat);
          row.rotation.x = Math.PI / 2;
          row.position.set(rX * hwRatio, headH * 0.545, -0.01);
          hairGroup.add(row);
        }
      }

      const puffCore = getCrystalCurlGeometry(0.158, 0.98);
      const puffCurl = getCrystalCurlGeometry(0.074, 1.04);
      const bandGeo = track(new THREE.TorusGeometry(0.105, 0.018, 6, 8));
      for (const side of [-1, 1]) {
        const px = side * (headW * 0.54);
        const py = headH * 0.44;
        const pz = -0.03;
        const core = new THREE.Mesh(puffCore, hairPrimaryMat);
        core.position.set(px, py, pz);
        core.rotation.set(0.3, side * 0.4, 0.2);
        core.castShadow = true;
        const band = new THREE.Mesh(bandGeo, hairSecondaryMat);
        band.position.set(side * (headW * 0.47), headH * 0.40, pz);
        band.rotation.y = Math.PI / 2;
        hairGroup.add(core, band);

        for (let k = 0; k < 7; k++) {
          const ang = (k / 7) * Math.PI * 2;
          const bump = new THREE.Mesh(puffCurl, k % 2 === 0 ? hairPrimaryMat : hairShadowMat);
          bump.position.set(
            px + side * 0.055 + Math.cos(ang) * 0.06,
            py + Math.sin(ang) * 0.112,
            pz + Math.cos(ang) * 0.112
          );
          bump.rotation.set(ang, k * 0.5, side * 0.3);
          bump.castShadow = true;
          hairGroup.add(bump);
        }

        const babyCurl = new THREE.Mesh(getCrystalStrandGeometry(0.046, 0.044, 0.014, 0.014, 0.095, 0.36, 0.28), hairShadowMat);
        babyCurl.position.set(side * (headW * 0.36), headH * 0.32, headD * 0.49);
        babyCurl.rotation.z = side * 0.34;
        hairGroup.add(babyCurl);
      }
    } else if (hStyle === 'hair_dino_spikes') {
      const limeGlow = getHairMat('#86EFAC', 'satin');
      for (const side of [-1, 1]) {
        const fade = new THREE.Mesh(
          getCrystalStrandGeometry(0.016, headD * 0.68, 0.012, headD * 0.58, headH * 0.34, 0.34, 0.16),
          hairShadowMat
        );
        fade.position.set(side * (headW * 0.5 + 0.005), headH * 0.22, -0.01);
        hairGroup.add(fade);
      }
      const dinoSpines: [number, number, number, number, number, number][] = [
        [headH * 0.56, headD * 0.30, 0.145, 0.135, 0.20, 0.24],
        [headH * 0.60, headD * 0.08, 0.165, 0.155, 0.235, 0.06],
        [headH * 0.58, -headD * 0.16, 0.155, 0.145, 0.215, -0.16],
        [headH * 0.44, -headD * 0.42, 0.13, 0.12, 0.175, -0.58],
        [headH * 0.16, -headD * 0.54, 0.11, 0.10, 0.155, -0.92],
      ];
      for (let i = 0; i < dinoSpines.length; i++) {
        if (hideCrown && i < 3) continue;
        const [sy, sz, bw, bd, bh, rx] = dinoSpines[i];
        const block = new THREE.Mesh(
          getCrystalStrandGeometry(bw * 0.22, bd * 0.24, bw, bd, bh, 0.36, 0.34),
          i % 2 === 1 ? limeGlow : hairPrimaryMat
        );
        block.position.set(0, sy, sz);
        block.rotation.x = rx;
        block.castShadow = true;
        hairGroup.add(block);
      }
      bangConfigs.push({ x: 0, y: headH * 0.38, w: 0.115, tipW: 0.036, h: 0.115, d: 0.085, zOff: 0.01 });
    } else if (hStyle === 'hair_frosted_tips') {
      bangConfigs.push(
        { x: -0.15, y: headH * 0.34, w: 0.09, tipW: 0.022, h: 0.105, d: 0.068, rz: 0.14, tone: 'shadow' },
        { x: 0.0, y: headH * 0.34, w: 0.098, tipW: 0.022, h: 0.108, d: 0.068, tone: 'shadow' },
        { x: 0.15, y: headH * 0.34, w: 0.09, tipW: 0.022, h: 0.105, d: 0.068, rz: -0.14, tone: 'shadow' }
      );
      if (!hideCrown) {
        const tipGrid: [number, number, number, number][] = [
          [-0.20, 0.56, 0.14, 0.25], [-0.07, 0.60, 0.16, 0.08], [0.07, 0.60, 0.16, -0.08], [0.20, 0.56, 0.14, -0.25],
          [-0.14, 0.60, 0.01, 0.18], [0.0, 0.63, 0.01, 0.0], [0.14, 0.60, 0.01, -0.18],
          [-0.10, 0.56, -0.12, 0.16], [0.10, 0.56, -0.12, -0.16],
        ];
        for (const [fx, fy, fz, rz] of tipGrid) {
          const root = new THREE.Mesh(getCrystalStrandGeometry(0.058, 0.058, 0.086, 0.086, 0.095, 0.34, 0.28), hairPrimaryMat);
          root.position.set(fx * hwRatio, headH * (fy - 0.04), fz);
          root.rotation.z = rz;
          const frost = new THREE.Mesh(getCrystalStrandGeometry(0.010, 0.010, 0.068, 0.068, 0.155, 0.36, 0.32), hairSecondaryMat);
          frost.position.set((fx * 1.08) * hwRatio, headH * fy + 0.065, fz);
          frost.rotation.set(0.12, Math.PI / 6, rz);
          frost.castShadow = true;
          hairGroup.add(root, frost);
        }
      }
    } else if (hStyle === 'hair_wolf_cut') {
      bangConfigs.push(
        { x: -0.24, y: headH * 0.24, w: 0.095, tipW: 0.016, h: 0.18, d: 0.084, zOff: 0.008, rz: 0.18, tone: 'shadow' },
        { x: -0.12, y: headH * 0.255, w: 0.088, tipW: 0.014, h: 0.16, d: 0.09, zOff: 0.014, rz: 0.09 },
        { x: -0.01, y: headH * 0.265, w: 0.084, tipW: 0.014, h: 0.15, d: 0.092, zOff: 0.012, rz: -0.04, tone: 'secondary' },
        { x: 0.11, y: headH * 0.25, w: 0.09, tipW: 0.014, h: 0.17, d: 0.092, zOff: 0.014, rz: -0.10 },
        { x: 0.23, y: headH * 0.24, w: 0.095, tipW: 0.016, h: 0.18, d: 0.084, zOff: 0.008, rz: -0.18 }
      );
      for (const side of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const flare = new THREE.Mesh(
            getCrystalStrandGeometry(0.068, 0.078, 0.012, 0.016, 0.19 - k * 0.018, 0.35, 0.30),
            k % 2 === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          flare.position.set(side * (headW * 0.52 + 0.036), headH * (0.06 - k * 0.15), 0.08 - k * 0.10);
          flare.rotation.set(0.14, 0, side * (0.36 - k * 0.05));
          flare.castShadow = true;
          hairGroup.add(flare);
        }
      }
    } else if (hStyle === 'hair_samurai_topknot') {
      const tieGold = getSharedMat('#F59E0B', 'metallic');
      for (const side of [-1, 1]) {
        const templeFade = new THREE.Mesh(getCrystalStrandGeometry(0.030, headD * 0.62, 0.016, headD * 0.46, headH * 0.34, 0.34, 0.18), hairShadowMat);
        templeFade.position.set(side * (headW * 0.5 + 0.008), headH * 0.18, -0.02);
        hairGroup.add(templeFade);
      }
      if (!hideCrown) {
        for (let r = -2; r <= 2; r++) {
          const sweepRibbon = new THREE.Mesh(
            getCrystalStrandGeometry(0.058 * hwRatio, 0.048, 0.034 * hwRatio, 0.034, headD * 0.84, 0.34, 0.28),
            r === 0 ? hairSecondaryMat : hairPrimaryMat
          );
          sweepRibbon.rotation.x = Math.PI / 2 - 0.08;
          sweepRibbon.position.set(r * 0.068 * hwRatio, headH * 0.545, -0.02);
          hairGroup.add(sweepRibbon);
        }
        const knotTie = new THREE.Mesh(track(new THREE.TorusGeometry(0.072, 0.018, 6, 8)), tieGold);
        knotTie.position.set(0, headH * 0.58, -headD * 0.24);
        knotTie.rotation.x = Math.PI / 2 - 0.35;
        const bunBody = new THREE.Mesh(getCrystalCurlGeometry(0.115, 1.15), hairPrimaryMat);
        bunBody.position.set(0, headH * 0.68, -headD * 0.32);
        bunBody.rotation.x = -0.35;
        bunBody.castShadow = true;
        const knotTail = new THREE.Mesh(getCrystalStrandGeometry(0.064, 0.056, 0.012, 0.014, 0.16, 0.36, 0.30), hairSecondaryMat);
        knotTail.position.set(0, headH * 0.59, -headD * 0.45);
        knotTail.rotation.x = -0.82;
        hairGroup.add(knotTie, bunBody, knotTail);
      }
      bangConfigs.push({ x: 0, y: headH * 0.40, w: 0.32, tipW: 0.22, h: 0.065, d: 0.056, zOff: -0.006, tone: 'shadow' });
    } else if (hStyle === 'hair_golden_crown') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.28, w: 0.092, tipW: 0.014, h: 0.155, d: 0.082, rz: 0.28 },
        { x: -0.04, y: headH * 0.27, w: 0.092, tipW: 0.014, h: 0.165, d: 0.088, zOff: 0.01, rz: 0.10, tone: 'secondary' },
        { x: 0.10, y: headH * 0.27, w: 0.092, tipW: 0.014, h: 0.16, d: 0.086, zOff: 0.01, rz: -0.14 },
        { x: 0.22, y: headH * 0.29, w: 0.084, tipW: 0.014, h: 0.145, d: 0.078, rz: -0.30 }
      );
      for (const side of [-1, 1]) {
        for (let s = 0; s < 3; s++) {
          const sp = new THREE.Mesh(
            getCrystalStrandGeometry(0.074, 0.074, 0.012, 0.014, 0.185 - s * 0.02, 0.35, 0.30),
            s === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          sp.position.set(side * (headW * 0.5 + 0.055), headH * (0.38 - s * 0.18), 0.08 - s * 0.14);
          sp.rotation.z = side * (0.62 - s * 0.12);
          hairGroup.add(sp);
        }
      }
      if (!hideCrown) {
        const royalGold = getSharedMat('#FACC15', 'metallic');
        const rubyMat = getSharedMat('#EF4444', 'glossy', '#EF4444', 0.4);
        const sapphMat = getSharedMat('#38BDF8', 'glossy', '#38BDF8', 0.4);
        const cBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.21, 0.11, 8)), royalGold);
        cBand.position.set(0, headH * 0.56, 0);
        hairGroup.add(cBand);
        const prongGeo = track(new THREE.ConeGeometry(0.058, 0.15, 6));
        const gemGeo = track(new THREE.OctahedronGeometry(0.036, 0));
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2;
          const prong = new THREE.Mesh(prongGeo, royalGold);
          prong.position.set(Math.sin(ang) * 0.185, headH * 0.68, Math.cos(ang) * 0.185);
          prong.rotation.y = Math.PI / 6;
          hairGroup.add(prong);
        }
        const ruby = new THREE.Mesh(gemGeo, rubyMat);
        ruby.position.set(0, headH * 0.57, 0.23);
        const gemL = new THREE.Mesh(gemGeo, sapphMat);
        gemL.position.set(-0.14, headH * 0.57, 0.18);
        const gemR = new THREE.Mesh(gemGeo, sapphMat);
        gemR.position.set(0.14, headH * 0.57, 0.18);
        hairGroup.add(ruby, gemL, gemR);
      }
    } else if (hStyle === 'hair_curly_fade') {
      // Clean fade sides + compact top cluster of faceted crystal polyhedral curls!
      const cap = new THREE.Mesh(
        getCrystalCrownCapGeometry(headW + 0.03, headH * 0.21, headD + 0.03, 0.86, 0.052, 0.015),
        hairShadowMat
      );
      cap.position.set(0, headH * 0.415, -0.006);
      const backFade = new THREE.Mesh(
        getCrystalStrandGeometry(headW * 0.92, 0.068, headW * 0.68, 0.028, headH * 0.62, 0.32, 0.16),
        hairShadowMat
      );
      backFade.position.set(0, headH * 0.14, -(headD * 0.5 + 0.004));
      hairGroup.add(cap, backFade);
      if (!hideCrown) {
        const curlCrystalGeo = getCrystalCurlGeometry(0.056, 0.94);
        for (let ix = -2; ix <= 2; ix++) {
          for (let iz = -2; iz <= 2; iz++) {
            const distEdge = Math.abs(ix) + Math.abs(iz);
            if (distEdge >= 4) continue;
            const cMesh = new THREE.Mesh(
              curlCrystalGeo,
              (ix + iz) % 2 === 0 ? hairPrimaryMat : hairSecondaryMat
            );
            cMesh.position.set(
              ix * (headW * 0.195),
              headH * (0.545 + (distEdge <= 1 ? 0.045 : 0.005) + ((ix * 7 + iz * 3) & 1) * 0.022),
              iz * (headD * 0.195) + 0.01
            );
            cMesh.rotation.set(ix * 0.3, iz * 0.45, (ix + iz) * 0.25);
            cMesh.castShadow = true;
            hairGroup.add(cMesh);
          }
        }
        for (let fx = -2; fx <= 2; fx++) {
          const fc = new THREE.Mesh(curlCrystalGeo, fx % 2 === 0 ? hairPrimaryMat : hairShadowMat);
          fc.position.set(fx * (headW * 0.18), headH * 0.41, headD * 0.47);
          fc.rotation.set(0.2, fx * 0.4, 0);
          hairGroup.add(fc);
        }
      }
    } else if (hStyle === 'hair_headphones_sport') {
      // Wispy center-parted crystal bangs + sporty black & glowing gold star headset
      bangConfigs.push(
        { x: -0.23, y: headH * 0.24, w: 0.105, tipW: 0.024, h: 0.17, d: 0.09, zOff: 0.008, rz: 0.18 },
        { x: -0.11, y: headH * 0.25, w: 0.098, tipW: 0.022, h: 0.16, d: 0.094, zOff: 0.012, rz: 0.11, tone: 'secondary' },
        { x: -0.02, y: headH * 0.27, w: 0.068, tipW: 0.014, h: 0.135, d: 0.072, zOff: 0.018, rz: 0.14, tone: 'shadow' },
        { x: 0.02, y: headH * 0.27, w: 0.068, tipW: 0.014, h: 0.135, d: 0.072, zOff: 0.018, rz: -0.14, tone: 'shadow' },
        { x: 0.11, y: headH * 0.25, w: 0.098, tipW: 0.022, h: 0.16, d: 0.094, zOff: 0.012, rz: -0.11 },
        { x: 0.23, y: headH * 0.24, w: 0.105, tipW: 0.024, h: 0.17, d: 0.09, zOff: 0.008, rz: -0.18, tone: 'secondary' }
      );
      const hpShell = getSharedMat('#1E293B', 'satin');
      const hpGrey = getSharedMat('#475569', 'matte');
      const hpGold = getSharedMat('#F59E0B', 'glossy', '#F59E0B', 0.65);
      const arch = new THREE.Mesh(getRoundedBox(headW + 0.15, 0.068, 0.11, 0.022, 1), hpShell);
      arch.position.set(0, headH * 0.56, -0.02);
      const frontStrap = new THREE.Mesh(getRoundedBox(headW * 0.72, 0.064, 0.05, 0.014, 1), hpGrey);
      frontStrap.position.set(0, headH * 0.37, headD * 0.5 + 0.02);
      hairGroup.add(arch, frontStrap);
      for (const side of [-1, 1]) {
        const stem = new THREE.Mesh(getRoundedBox(0.052, headH * 0.44, 0.086, 0.015, 1), hpGrey);
        stem.position.set(side * (headW * 0.5 + 0.048), headH * 0.30, -0.02);
        const earCup = new THREE.Mesh(getRoundedBox(0.086, 0.205, 0.185, 0.032, 1), hpShell);
        earCup.position.set(side * (headW * 0.5 + 0.065), -headH * 0.06, -0.02);
        earCup.castShadow = true;
        const glowRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.064, 0.064, 0.026, 8)), hpGold);
        glowRing.rotation.z = Math.PI / 2;
        glowRing.position.set(side * (headW * 0.5 + 0.108), -headH * 0.06, -0.02);
        const starGem = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.034, 0)), getSharedMat('#FEF08A', 'glossy', '#FDE047', 0.8));
        starGem.position.set(side * (headW * 0.5 + 0.118), -headH * 0.06, -0.02);
        hairGroup.add(stem, earCup, glowRing, starGem);
      }
    } else if (hStyle === 'hair_dreadlock_bun' || hStyle === 'hair_dreadlocks') {
      // Crystal-rope dreadlocks (full hanging ropes with faceted beads OR coiled high Dreadlock Bun!)
      const beadMats = [
        getSharedMat('#EF4444', 'glossy'),
        getSharedMat('#FACC15', 'glossy'),
        getSharedMat('#38BDF8', 'glossy'),
        getSharedMat('#22C55E', 'glossy'),
      ];
      const dCore = new THREE.Mesh(
        getCrystalCrownCapGeometry(headW + 0.048, headH * 0.25, headD + 0.048, 0.84, 0.058, 0.025),
        hairShadowMat
      );
      dCore.position.set(0, headH * 0.425, -0.008);
      hairGroup.add(dCore);

      if (!hideCrown) {
        for (let r = -3; r <= 3; r++) {
          const cornrow = new THREE.Mesh(
            getCrystalRopeGeometry(0.034, headD * 0.94),
            r % 2 === 0 ? hairPrimaryMat : hairSecondaryMat
          );
          cornrow.position.set(r * 0.072 * hwRatio, headH * (0.545 - Math.abs(r) * 0.012), -0.015);
          cornrow.rotation.set(Math.PI / 2 + 0.06, 0, r * 0.04);
          hairGroup.add(cornrow);
        }
      }

      if (hStyle === 'hair_dreadlock_bun') {
        if (!hideCrown) {
          for (let b = 0; b < 4; b++) {
            const ang = (b / 4) * Math.PI * 2;
            const coil = new THREE.Mesh(getCrystalRopeGeometry(0.044, 0.19), b % 2 === 0 ? hairPrimaryMat : hairShadowMat);
            coil.position.set(Math.cos(ang) * 0.055, headH * (0.54 + b * 0.038), -(headD * 0.34) + Math.sin(ang) * 0.045);
            coil.rotation.set(0.75, ang, 0.45);
            hairGroup.add(coil);
          }
          for (const [tx, tz, rz] of [[-0.04, -headD * 0.42, 0.25], [0.05, -headD * 0.44, -0.22]]) {
            const bunTail = new THREE.Mesh(getCrystalStrandGeometry(0.056, 0.056, 0.016, 0.016, 0.17, 0.34, 0.25), hairSecondaryMat);
            bunTail.position.set(tx, headH * 0.67, tz);
            bunTail.rotation.set(-0.68, 0, rz);
            hairGroup.add(bunTail);
          }
        }
        for (let i = -3; i <= 3; i++) {
          const backLoc = new THREE.Mesh(
            getCrystalRopeGeometry(0.032, headH * 0.64),
            i % 2 === 0 ? hairShadowMat : hairPrimaryMat
          );
          backLoc.position.set(i * 0.072 * hwRatio, headH * 0.12, -(headD * 0.5 + 0.014));
          backLoc.rotation.set(0.08, 0, i * 0.04);
          hairGroup.add(backLoc);
        }
        for (const side of [-1, 1]) {
          for (let f = 0; f < 2; f++) {
            const rope = new THREE.Mesh(
              getCrystalRopeGeometry(0.036, headH * (0.98 - f * 0.15)),
              f === 0 ? hairPrimaryMat : hairSecondaryMat
            );
            rope.position.set(side * (headW * 0.5 + 0.036), headH * 0.04, headD * (0.28 - f * 0.24));
            rope.rotation.z = side * 0.11;
            hairGroup.add(rope);
          }
        }
      } else {
        const ropeSpecs: [number, number, number, number, number, number][] = [
          [-headW * 0.52, headD * 0.25, 0.50, 0.12, -0.06, 0],
          [-headW * 0.54, 0.02, 0.56, 0.16, 0.0, 1],
          [-headW * 0.51, -headD * 0.22, 0.54, 0.14, 0.08, 2],
          [headW * 0.52, headD * 0.25, 0.50, -0.12, -0.06, 3],
          [headW * 0.54, 0.02, 0.56, -0.16, 0.0, 0],
          [headW * 0.51, -headD * 0.22, 0.54, -0.14, 0.08, 2],
          [-0.22, -(headD * 0.5 + 0.04), 0.58, 0.10, 0.14, 1],
          [-0.08, -(headD * 0.5 + 0.05), 0.62, 0.04, 0.16, 3],
          [0.08, -(headD * 0.5 + 0.05), 0.62, -0.04, 0.16, 0],
          [0.22, -(headD * 0.5 + 0.04), 0.58, -0.10, 0.14, 2],
        ];
        const beadGeo = track(new THREE.CylinderGeometry(0.044, 0.044, 0.048, 8));
        for (const [rx, rz, len, rotZ, rotX, bIdx] of ropeSpecs) {
          const rope = new THREE.Mesh(getCrystalRopeGeometry(0.036, len), bIdx % 2 === 0 ? hairPrimaryMat : hairShadowMat);
          rope.position.set(rx, headH * 0.36 - len * 0.45, rz);
          rope.rotation.set(rotX, 0, rotZ);
          rope.castShadow = true;
          const bead1 = new THREE.Mesh(beadGeo, beadMats[bIdx % beadMats.length]);
          bead1.position.set(rx * 1.03, headH * 0.36 - len * 0.35, rz);
          bead1.rotation.set(rotX, 0, rotZ);
          const bead2 = new THREE.Mesh(beadGeo, beadMats[(bIdx + 1) % beadMats.length]);
          bead2.position.set(rx * 1.05, headH * 0.36 - len * 0.72, rz);
          bead2.rotation.set(rotX, 0, rotZ);
          hairGroup.add(rope, bead1, bead2);
        }
        bangConfigs.push(
          { x: -0.22, y: headH * 0.28, w: 0.076, tipW: 0.042, h: 0.16, d: 0.078, rz: 0.14 },
          { x: 0.22, y: headH * 0.28, w: 0.076, tipW: 0.042, h: 0.16, d: 0.078, rz: -0.14 }
        );
      }
    } else if (hStyle === 'hair_tech_mecha') {
      // Titanium mecha crown shell + crystal-angled energy crests + glowing slits + swept crystal locks
      const mechDark = getSharedMat('#334155', 'metallic');
      const mechLight = getSharedMat('#94A3B8', 'metallic');
      const ventOrange = getSharedMat('#F97316', 'glossy', '#F97316', 0.9);
      const ventCyan = getSharedMat('#22D3EE', 'glossy', '#22D3EE', 0.9);
      bangConfigs.push(
        { x: -0.17, y: headH * 0.30, w: 0.095, tipW: 0.022, h: 0.135, d: 0.08, rz: 0.16 },
        { x: 0.0, y: headH * 0.29, w: 0.105, tipW: 0.022, h: 0.145, d: 0.085, rz: -0.04, tone: 'secondary' },
        { x: 0.17, y: headH * 0.30, w: 0.095, tipW: 0.022, h: 0.135, d: 0.08, rz: -0.16 }
      );
      if (!hideCrown) {
        const browPlate = new THREE.Mesh(
          getCrystalCrownCapGeometry(headW + 0.082, 0.125, headD + 0.09, 0.84, 0.055, 0.02),
          mechDark
        );
        browPlate.position.set(0, headH * 0.44, -0.01);
        const centerFin = new THREE.Mesh(getCrystalStrandGeometry(0.11, 0.42, 0.032, 0.26, 0.17, 0.35, 0.32), mechLight);
        centerFin.position.set(0, headH * 0.59, -0.02);
        centerFin.rotation.x = Math.PI;
        const slitCenter = new THREE.Mesh(getCrystalStrandGeometry(0.036, 0.22, 0.016, 0.14, 0.095, 0.32, 0.24), ventOrange);
        slitCenter.position.set(0, headH * 0.56, headD * 0.22);
        hairGroup.add(browPlate, centerFin, slitCenter);
      }
      for (const side of [-1, 1]) {
        const wingPlate = new THREE.Mesh(getCrystalStrandGeometry(0.042, 0.11, 0.092, 0.22, 0.23, 0.34, 0.28), mechLight);
        wingPlate.position.set(side * (headW * 0.5 + 0.05), headH * 0.42, 0.02);
        wingPlate.rotation.set(-0.22, 0, -side * 0.28);
        const sidePod = new THREE.Mesh(getRoundedBox(0.076, 0.18, 0.17, 0.024, 1), mechDark);
        sidePod.position.set(side * (headW * 0.5 + 0.05), -headH * 0.06, 0.0);
        const glowDot = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.034, 0)), ventOrange);
        glowDot.position.set(side * (headW * 0.5 + 0.084), -headH * 0.05, 0.0);
        const cheekRim = new THREE.Mesh(getCrystalStrandGeometry(0.038, 0.085, 0.016, 0.04, 0.11, 0.34, 0.24), ventCyan);
        cheekRim.position.set(side * (headW * 0.5 + 0.032), -headH * 0.22, headD * 0.24);
        hairGroup.add(wingPlate, sidePod, glowDot, cheekRim);
      }
    } else if (hStyle === 'hair_classic_mullet') {
      // Feathered multi-strand crystal brow fringe + short temples + flared nape mullet
      bangConfigs.push(
        { x: -0.23, y: headH * 0.30, w: 0.082, tipW: 0.036, h: 0.14, d: 0.082, zOff: 0.008, rz: 0.06 },
        { x: -0.15, y: headH * 0.30, w: 0.082, tipW: 0.034, h: 0.145, d: 0.086, zOff: 0.01, tone: 'shadow' },
        { x: -0.07, y: headH * 0.30, w: 0.084, tipW: 0.034, h: 0.145, d: 0.088, zOff: 0.012 },
        { x: 0.0, y: headH * 0.30, w: 0.084, tipW: 0.032, h: 0.148, d: 0.088, zOff: 0.014, tone: 'secondary' },
        { x: 0.07, y: headH * 0.30, w: 0.084, tipW: 0.034, h: 0.145, d: 0.088, zOff: 0.012 },
        { x: 0.15, y: headH * 0.30, w: 0.082, tipW: 0.034, h: 0.145, d: 0.086, zOff: 0.01, tone: 'shadow' },
        { x: 0.23, y: headH * 0.30, w: 0.082, tipW: 0.036, h: 0.14, d: 0.082, zOff: 0.008, rz: -0.06 }
      );
    } else if (hStyle === 'hair_frost_icy') {
      // Faceted crystalline ice-prism hair shards radiating around forehead and crown
      const iceGloss = getHairMat(config.hair.color, 'glossy', config.hair.secondaryColor, 0.25);
      const iceCoreMat = getHairMat(config.hair.secondaryColor || '#F0F9FF', 'glossy', '#FFFFFF', 0.35);
      bangConfigs.push(
        { x: -0.22, y: headH * 0.26, w: 0.088, tipW: 0.012, h: 0.175, d: 0.085, rz: 0.28 },
        { x: -0.08, y: headH * 0.24, w: 0.092, tipW: 0.012, h: 0.188, d: 0.095, zOff: 0.01, rz: 0.09, tone: 'secondary' },
        { x: 0.08, y: headH * 0.24, w: 0.092, tipW: 0.012, h: 0.184, d: 0.095, zOff: 0.01, rz: -0.10 },
        { x: 0.22, y: headH * 0.27, w: 0.088, tipW: 0.012, h: 0.17, d: 0.085, rz: -0.28, tone: 'secondary' }
      );
      if (!hideCrown) {
        const shardBig = getCrystalStrandGeometry(0.012, 0.012, 0.115, 0.11, 0.31, 0.36, 0.34);
        const shardSmall = getCrystalStrandGeometry(0.010, 0.010, 0.082, 0.082, 0.23, 0.36, 0.32);
        const shards: [number, number, number, number, number, boolean][] = [
          [-0.22 * hwRatio, 0.58, 0.10, 0.22, 0.48, false],
          [-0.08 * hwRatio, 0.65, 0.13, 0.18, 0.16, true],
          [0.09 * hwRatio, 0.66, 0.12, 0.18, -0.18, false],
          [0.22 * hwRatio, 0.58, 0.10, 0.22, -0.48, true],
          [-0.16 * hwRatio, 0.62, -0.08, -0.16, 0.36, true],
          [0.0, 0.68, -0.04, -0.10, 0.0, true],
          [0.16 * hwRatio, 0.62, -0.08, -0.16, -0.36, false],
          [-0.12 * hwRatio, 0.56, -0.20, -0.40, 0.24, false],
          [0.12 * hwRatio, 0.56, -0.20, -0.40, -0.24, true],
        ];
        for (const [sx, sy, sz, rx, rz, sec] of shards) {
          const sh = new THREE.Mesh(sec ? shardSmall : shardBig, sec ? iceCoreMat : iceGloss);
          sh.position.set(sx, headH * sy, sz);
          sh.rotation.set(rx, 0.2, rz);
          sh.castShadow = true;
          hairGroup.add(sh);
        }
      }
      for (const side of [-1, 1]) {
        const sideShard = new THREE.Mesh(getCrystalStrandGeometry(0.012, 0.012, 0.085, 0.085, 0.21, 0.36, 0.32), iceCoreMat);
        sideShard.position.set(side * (headW * 0.5 + 0.054), headH * 0.22, 0.0);
        sideShard.rotation.set(0, 0, -side * 0.64);
        hairGroup.add(sideShard);
      }
    } else if (hStyle === 'hair_caesar') {
      // Short cropped cut with crisp 7-strand tapered crystal micro-fringe + subtle combed crown ribbons
      bangConfigs.push(
        { x: -0.22, y: headH * 0.36, w: 0.072, tipW: 0.036, h: 0.08, d: 0.068, zOff: 0.005, rz: 0.04 },
        { x: -0.15, y: headH * 0.362, w: 0.074, tipW: 0.038, h: 0.082, d: 0.072, zOff: 0.007, tone: 'shadow' },
        { x: -0.08, y: headH * 0.362, w: 0.076, tipW: 0.038, h: 0.084, d: 0.074, zOff: 0.008 },
        { x: 0.0, y: headH * 0.362, w: 0.076, tipW: 0.038, h: 0.084, d: 0.074, zOff: 0.009, tone: 'secondary' },
        { x: 0.08, y: headH * 0.362, w: 0.076, tipW: 0.038, h: 0.084, d: 0.074, zOff: 0.008 },
        { x: 0.15, y: headH * 0.362, w: 0.074, tipW: 0.038, h: 0.082, d: 0.072, zOff: 0.007, tone: 'shadow' },
        { x: 0.22, y: headH * 0.36, w: 0.072, tipW: 0.036, h: 0.08, d: 0.068, zOff: 0.005, rz: -0.04 }
      );
      if (!hideCrown) {
        for (let r = -2; r <= 2; r++) {
          const shortRibbon = new THREE.Mesh(
            getCrystalStrandGeometry(0.032 * hwRatio, 0.022, 0.076 * hwRatio, 0.040, headD * 0.78, 0.36, 0.32),
            r % 2 === 0 ? hairPrimaryMat : hairSecondaryMat
          );
          shortRibbon.position.set(r * 0.082 * hwRatio, headH * (0.535 - Math.abs(r) * 0.012), 0.02);
          shortRibbon.rotation.set(-Math.PI / 2 + 0.06, 0, -r * 0.06);
          hairGroup.add(shortRibbon);
        }
      }
    } else if (hStyle === 'hair_anime_spikes') {
      // Bold multi-faceted crystal-blade anime spikes radiating across brow, temples, and crown
      bangConfigs.push(
        { x: -0.22, y: headH * 0.255, w: 0.10, tipW: 0.012, h: 0.175, d: 0.092, zOff: 0.008, rz: 0.30 },
        { x: -0.09, y: headH * 0.235, w: 0.102, tipW: 0.012, h: 0.19, d: 0.098, zOff: 0.014, rz: 0.10, tone: 'secondary' },
        { x: 0.01, y: headH * 0.25, w: 0.078, tipW: 0.010, h: 0.165, d: 0.082, zOff: 0.018, rz: -0.04, tone: 'shadow' },
        { x: 0.10, y: headH * 0.235, w: 0.102, tipW: 0.012, h: 0.19, d: 0.098, zOff: 0.014, rz: -0.14 },
        { x: 0.22, y: headH * 0.255, w: 0.10, tipW: 0.012, h: 0.175, d: 0.092, zOff: 0.008, rz: -0.30, tone: 'secondary' }
      );
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const wideSp = new THREE.Mesh(
            getCrystalStrandGeometry(0.012, 0.014, 0.112, 0.096, 0.29 - k * 0.035, 0.36, 0.34),
            k === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          wideSp.position.set(side * (headW * 0.5 + 0.092), headH * (0.42 - k * 0.24), 0.04 - k * 0.11);
          wideSp.rotation.set(0.12, 0, -side * (0.86 - k * 0.16));
          wideSp.castShadow = true;
          hairGroup.add(wideSp);
        }
      }
      if (!hideCrown) {
        const bigCrystalSp = getCrystalStrandGeometry(0.014, 0.014, 0.13, 0.125, 0.35, 0.36, 0.34);
        const animeCrown: [number, number, number, number, number, boolean][] = [
          [-0.20 * hwRatio, 0.61, 0.09, 0.16, 0.46, false],
          [0.01, 0.68, 0.11, 0.18, 0.06, true],
          [0.20 * hwRatio, 0.61, 0.09, 0.16, -0.46, false],
          [-0.14 * hwRatio, 0.60, -0.13, -0.28, 0.34, true],
          [0.14 * hwRatio, 0.60, -0.13, -0.28, -0.34, false],
          [0.0, 0.63, -0.18, -0.36, 0.0, true],
        ];
        for (const [ax, ay, az, rx, rz, sec] of animeCrown) {
          const sp = new THREE.Mesh(bigCrystalSp, sec ? hairSecondaryMat : hairPrimaryMat);
          sp.position.set(ax, headH * ay, az);
          sp.rotation.set(rx, 0.2, rz);
          sp.castShadow = true;
          hairGroup.add(sp);
        }
      }
    } else if (hStyle === 'hair_slicked_back') {
      // Combed-back crystal hair ribbons showing natural parting flow ("uraian")
      if (!hideCrown) {
        for (let i = -3; i <= 3; i++) {
          const norm = i / 3;
          const rib = new THREE.Mesh(
            getCrystalStrandGeometry(0.088 * hwRatio, 0.072, 0.042 * hwRatio, 0.036, headD * 0.96, 0.32, 0.28),
            i % 2 === 0 ? hairPrimaryMat : hairSecondaryMat
          );
          rib.position.set(i * 0.068 * hwRatio, headH * (0.555 - Math.abs(norm) * 0.025), -0.02);
          rib.rotation.set(-Math.PI / 2 - 0.14, 0, norm * 0.12);
          rib.castShadow = true;
          hairGroup.add(rib);
        }
        const pompadourLift = new THREE.Mesh(
          getCrystalStrandGeometry(headW * 0.62, 0.088, headW * 0.42, 0.042, 0.16, 0.34, 0.28),
          hairPrimaryMat
        );
        pompadourLift.position.set(0, headH * 0.51, headD * 0.36);
        pompadourLift.rotation.set(-Math.PI / 2 - 0.35, 0, 0);
        hairGroup.add(pompadourLift);
      }
      bangConfigs.push(
        { x: -0.14, y: headH * 0.41, w: 0.13, tipW: 0.06, h: 0.068, d: 0.07, zOff: -0.004, rz: 0.18, tone: 'shadow' },
        { x: 0.0, y: headH * 0.42, w: 0.14, tipW: 0.07, h: 0.065, d: 0.075, zOff: -0.002 },
        { x: 0.14, y: headH * 0.41, w: 0.13, tipW: 0.06, h: 0.068, d: 0.07, zOff: -0.004, rz: -0.18, tone: 'shadow' }
      );
    } else if (hStyle === 'hair_headband') {
      // Crystal spiky hair + crisp white-and-red striped athletic sweatband
      const bandWhite = getSharedMat('#F8FAFC', 'matte');
      const bandRed = getSharedMat('#EF4444', 'matte');
      bangConfigs.push(
        { x: -0.21, y: headH * 0.33, w: 0.095, tipW: 0.022, h: 0.12, d: 0.088, zOff: 0.01, rz: 0.20 },
        { x: -0.07, y: headH * 0.32, w: 0.10, tipW: 0.02, h: 0.13, d: 0.094, zOff: 0.014, rz: 0.06, tone: 'secondary' },
        { x: 0.08, y: headH * 0.32, w: 0.10, tipW: 0.02, h: 0.128, d: 0.094, zOff: 0.014, rz: -0.08 },
        { x: 0.22, y: headH * 0.33, w: 0.092, tipW: 0.022, h: 0.115, d: 0.088, zOff: 0.01, rz: -0.22, tone: 'shadow' }
      );
      const sweatWhite = new THREE.Mesh(getRoundedBox(headW + 0.075, 0.092, headD + 0.075, 0.016, 1), bandWhite);
      sweatWhite.position.set(0, headH * 0.34, -0.005);
      const stripeTop = new THREE.Mesh(getRoundedBox(headW + 0.082, 0.022, headD + 0.082, 0.006, 1), bandRed);
      stripeTop.position.set(0, headH * 0.365, -0.005);
      const stripeBot = new THREE.Mesh(getRoundedBox(headW + 0.082, 0.022, headD + 0.082, 0.006, 1), bandRed);
      stripeBot.position.set(0, headH * 0.315, -0.005);
      hairGroup.add(sweatWhite, stripeTop, stripeBot);
      if (!hideCrown) {
        const crownBlade = getCrystalStrandGeometry(0.012, 0.012, 0.088, 0.085, 0.20, 0.36, 0.32);
        for (const [kx, kz, rz, sec] of [
          [-0.18, 0.12, 0.28, false],
          [0, 0.14, 0.04, true],
          [0.18, 0.12, -0.28, false],
          [-0.11, -0.08, 0.18, true],
          [0.11, -0.08, -0.18, false],
          [0, -0.14, 0, false],
        ] as const) {
          const sp = new THREE.Mesh(crownBlade, sec ? hairSecondaryMat : hairPrimaryMat);
          sp.position.set(kx * hwRatio, headH * 0.57, kz);
          sp.rotation.set(0.14, 0.2, rz);
          hairGroup.add(sp);
        }
      }
    } else if (hStyle === 'hair_half_up_bun') {
      // Flowing brown hair + faceted crystal top bun & trailing uraian lock
      const tieRed = getSharedMat('#EF4444', 'satin');
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.105, tipW: 0.026, h: 0.17, d: 0.092, zOff: 0.01, rz: 0.16 },
        { x: -0.09, y: headH * 0.26, w: 0.10, tipW: 0.024, h: 0.155, d: 0.096, zOff: 0.012, rz: 0.07, tone: 'secondary' },
        { x: 0.09, y: headH * 0.26, w: 0.10, tipW: 0.024, h: 0.155, d: 0.096, zOff: 0.012, rz: -0.07 },
        { x: 0.22, y: headH * 0.25, w: 0.105, tipW: 0.026, h: 0.17, d: 0.092, zOff: 0.01, rz: -0.16 }
      );
      if (!hideCrown) {
        const tie = new THREE.Mesh(track(new THREE.TorusGeometry(0.085, 0.02, 8, 12)), tieRed);
        tie.position.set(0, headH * 0.56, -0.06);
        tie.rotation.x = Math.PI / 2;
        const bun = new THREE.Mesh(getCrystalCurlGeometry(0.118, 0.90), hairPrimaryMat);
        bun.position.set(0, headH * 0.66, -0.08);
        bun.castShadow = true;
        const bunTip = new THREE.Mesh(getCrystalStrandGeometry(0.072, 0.068, 0.014, 0.014, 0.14, 0.34, 0.28), hairSecondaryMat);
        bunTip.position.set(0.04, headH * 0.72, -0.12);
        bunTip.rotation.set(-0.55, 0, -0.35);
        hairGroup.add(tie, bun, bunTip);
      }
    } else if (hStyle === 'hair_messy_shaggy') {
      // Multi-directional tousled shaggy crystal bangs + flared side uraian tips
      bangConfigs.push(
        { x: -0.23, y: headH * 0.24, w: 0.105, tipW: 0.02, h: 0.17, d: 0.09, zOff: 0.008, rz: 0.20 },
        { x: -0.11, y: headH * 0.25, w: 0.10, tipW: 0.018, h: 0.16, d: 0.095, zOff: 0.012, rz: 0.09, tone: 'secondary' },
        { x: 0.02, y: headH * 0.24, w: 0.098, tipW: 0.018, h: 0.168, d: 0.095, zOff: 0.014, rz: -0.06 },
        { x: 0.15, y: headH * 0.25, w: 0.10, tipW: 0.02, h: 0.16, d: 0.092, zOff: 0.01, rz: -0.16 },
        { x: 0.25, y: headH * 0.26, w: 0.09, tipW: 0.02, h: 0.15, d: 0.086, zOff: 0.006, rz: -0.26, tone: 'shadow' }
      );
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const wisp = new THREE.Mesh(
            getCrystalStrandGeometry(0.076, 0.082, 0.014, 0.016, 0.17 - k * 0.03, 0.34, 0.28),
            k === 0 ? hairPrimaryMat : hairSecondaryMat
          );
          wisp.position.set(side * (headW * 0.5 + 0.042), headH * (0.09 - k * 0.12), -0.04 - k * 0.08);
          wisp.rotation.z = side * (0.45 + k * 0.14);
          hairGroup.add(wisp);
        }
      }
    } else if (hStyle === 'hair_bandana') {
      // Parted crystal bangs + red pixel-dot bandana + flowing crystal-chamfered back tails
      const bandRed = getSharedMat('#EF333A', 'matte');
      const bandWhite = getSharedMat('#F8FAFC', 'matte');
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.105, tipW: 0.026, h: 0.155, d: 0.09, zOff: 0.01, rz: 0.15 },
        { x: -0.08, y: headH * 0.26, w: 0.10, tipW: 0.024, h: 0.145, d: 0.095, zOff: 0.012, rz: 0.07, tone: 'secondary' },
        { x: 0.08, y: headH * 0.26, w: 0.10, tipW: 0.024, h: 0.145, d: 0.095, zOff: 0.012, rz: -0.07 },
        { x: 0.22, y: headH * 0.25, w: 0.105, tipW: 0.026, h: 0.155, d: 0.09, zOff: 0.01, rz: -0.15 }
      );
      const wrap = new THREE.Mesh(getRoundedBox(headW + 0.075, 0.11, headD + 0.075, 0.018, 1), bandRed);
      wrap.position.set(0, headH * 0.34, -0.005);
      hairGroup.add(wrap);
      for (let px = -3; px <= 3; px++) {
        const dot = new THREE.Mesh(getRoundedBox(0.026, 0.026, 0.016, 0.003, 1), bandWhite);
        dot.position.set(px * 0.07 * hwRatio, headH * (px % 2 === 0 ? 0.355 : 0.325), headD * 0.5 + 0.034);
        hairGroup.add(dot);
      }
      const knot = new THREE.Mesh(getCrystalCurlGeometry(0.048, 0.88), bandRed);
      knot.position.set(0, headH * 0.32, -(headD * 0.5 + 0.045));
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, headH * 0.32, -(headD * 0.5 + 0.055));
      for (const side of [-1, 1]) {
        const tail = new THREE.Mesh(getCrystalStrandGeometry(0.062, 0.024, 0.024, 0.010, 0.25, 0.34, 0.22), bandRed);
        tail.position.set(side * 0.065, -0.10, -0.035);
        tail.rotation.set(0.26, 0, side * 0.30);
        tailPivot.add(tail);
      }
      living.scarfTailPivot = tailPivot;
      hairGroup.add(knot, tailPivot);
    } else if (hStyle === 'hair_fantasy') {
      // Sweeping asymmetrical anime crystal locks + twin faceted crystal hair gems + flowing hip wisps
      const gemMat = getSharedMat(config.hair.secondaryColor || '#38BDF8', 'glossy', config.hair.secondaryColor || '#38BDF8', 0.45);
      bangConfigs.push(
        { x: -0.23, y: headH * 0.23, w: 0.11, tipW: 0.018, h: 0.19, d: 0.095, zOff: 0.008, rz: 0.16 },
        { x: -0.09, y: headH * 0.22, w: 0.115, tipW: 0.016, h: 0.195, d: 0.10, zOff: 0.014, rz: 0.20, tone: 'secondary' },
        { x: 0.06, y: headH * 0.22, w: 0.115, tipW: 0.016, h: 0.195, d: 0.10, zOff: 0.014, rz: 0.16 },
        { x: 0.22, y: headH * 0.24, w: 0.105, tipW: 0.018, h: 0.185, d: 0.092, zOff: 0.01, rz: -0.18, tone: 'shadow' }
      );
      for (const side of [-1, 1]) {
        const pin = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.042, 0)), gemMat);
        pin.position.set(side * (headW * 0.42), headH * 0.33, headD * 0.44);
        const dropWisp = new THREE.Mesh(
          getCrystalStrandGeometry(0.068, 0.062, 0.012, 0.014, 0.36, 0.34, 0.30),
          side === 1 ? hairSecondaryMat : hairPrimaryMat
        );
        dropWisp.position.set(side * (headW * 0.54), -headH * 0.36, headD * 0.14);
        dropWisp.rotation.set(-0.08, 0, side * 0.16);
        hairGroup.add(pin, dropWisp);
      }
    } else if (hStyle === 'hair_twin_buns') {
      // Cute parted crystal bangs + twin faceted high odango buns + red ribbons + side wisps
      const ribbonRed = getSharedMat('#F43F5E', 'satin');
      bangConfigs.push(
        { x: -0.22, y: headH * 0.26, w: 0.10, tipW: 0.026, h: 0.155, d: 0.09, zOff: 0.008, rz: 0.15 },
        { x: -0.09, y: headH * 0.27, w: 0.098, tipW: 0.024, h: 0.145, d: 0.094, zOff: 0.012, rz: 0.07, tone: 'secondary' },
        { x: 0.09, y: headH * 0.27, w: 0.098, tipW: 0.024, h: 0.145, d: 0.094, zOff: 0.012, rz: -0.07 },
        { x: 0.22, y: headH * 0.26, w: 0.10, tipW: 0.026, h: 0.155, d: 0.09, zOff: 0.008, rz: -0.15 }
      );
      if (!hideCrown) {
        const bunGeo = getCrystalCurlGeometry(0.115, 0.92);
        for (const side of [-1, 1]) {
          const tie = new THREE.Mesh(track(new THREE.TorusGeometry(0.085, 0.018, 8, 12)), ribbonRed);
          tie.position.set(side * (headW * 0.44), headH * 0.57, -0.02);
          tie.rotation.set(Math.PI / 2, side * 0.35, 0);
          const bun = new THREE.Mesh(bunGeo, side === 1 ? hairSecondaryMat : hairPrimaryMat);
          bun.position.set(side * (headW * 0.47), headH * 0.66, -0.03);
          bun.castShadow = true;
          hairGroup.add(tie, bun);
        }
      }
    } else if (hStyle === 'hair_ponytail') {
      // Side-parted crystal bangs + high back hair-tie + cascading 5-strand crystal ponytail!
      const tieMat = getSharedMat(config.hair.secondaryColor || '#F59E0B', 'satin');
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.105, tipW: 0.024, h: 0.165, d: 0.092, zOff: 0.008, rz: 0.16 },
        { x: -0.08, y: headH * 0.25, w: 0.105, tipW: 0.022, h: 0.16, d: 0.096, zOff: 0.012, rz: 0.10, tone: 'secondary' },
        { x: 0.09, y: headH * 0.25, w: 0.105, tipW: 0.022, h: 0.16, d: 0.096, zOff: 0.012, rz: -0.10 },
        { x: 0.22, y: headH * 0.25, w: 0.105, tipW: 0.024, h: 0.165, d: 0.092, zOff: 0.008, rz: -0.16 }
      );
      const tie = new THREE.Mesh(track(new THREE.TorusGeometry(0.072, 0.018, 8, 12)), tieMat);
      tie.position.set(0, headH * 0.34, -(headD * 0.5 + 0.055));
      tie.rotation.x = 0.35;
      hairGroup.add(tie);
      const ponyOffsets: [number, number, number, number, 'shadow' | 'primary' | 'secondary'][] = [
        [-0.06, 0.52, -0.16, 0.18, 'shadow'],
        [-0.03, 0.60, -0.08, 0.10, 'primary'],
        [0.0, 0.64, 0.0, 0.0, 'secondary'],
        [0.03, 0.60, 0.08, -0.10, 'primary'],
        [0.06, 0.52, 0.16, -0.18, 'shadow'],
      ];
      for (const [px, len, rz, ry, tone] of ponyOffsets) {
        const tailStrand = new THREE.Mesh(
          getCrystalStrandGeometry(0.085, 0.082, 0.012, 0.014, len, 0.34, 0.30),
          matFor(tone)
        );
        tailStrand.position.set(px, headH * 0.32 - len * 0.45, -(headD * 0.5 + 0.12));
        tailStrand.rotation.set(0.32, ry, rz);
        tailStrand.castShadow = true;
        hairGroup.add(tailStrand);
      }
    } else if (hStyle === 'hair_twintails') {
      // Parted crystal bangs + twin side ribbons + flowing multi-strand crystal twintails!
      const ribMat = getSharedMat('#EC4899', 'satin');
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.105, tipW: 0.024, h: 0.165, d: 0.09, zOff: 0.008, rz: 0.16 },
        { x: -0.09, y: headH * 0.26, w: 0.10, tipW: 0.022, h: 0.155, d: 0.095, zOff: 0.012, rz: 0.08, tone: 'secondary' },
        { x: 0.09, y: headH * 0.26, w: 0.10, tipW: 0.022, h: 0.155, d: 0.095, zOff: 0.012, rz: -0.08 },
        { x: 0.22, y: headH * 0.25, w: 0.105, tipW: 0.024, h: 0.165, d: 0.09, zOff: 0.008, rz: -0.16 }
      );
      for (const side of [-1, 1]) {
        const bow = new THREE.Mesh(getCrystalCurlGeometry(0.048, 0.85), ribMat);
        bow.position.set(side * (headW * 0.52), headH * 0.34, -0.08);
        hairGroup.add(bow);
        for (let t = 0; t < 3; t++) {
          const tailLen = 0.58 - t * 0.08;
          const tailLock = new THREE.Mesh(
            getCrystalStrandGeometry(0.086 - t * 0.014, 0.082, 0.012, 0.014, tailLen, 0.34, 0.30),
            t === 1 ? hairSecondaryMat : t === 2 ? hairShadowMat : hairPrimaryMat
          );
          tailLock.position.set(side * (headW * 0.58 + t * 0.024), headH * 0.30 - tailLen * 0.45, -0.10 - t * 0.035);
          tailLock.rotation.set(0.14 + t * 0.05, 0, side * (0.24 + t * 0.06));
          tailLock.castShadow = true;
          hairGroup.add(tailLock);
        }
      }
    } else if (hStyle === 'hair_bob') {
      // Sleek inward-curved chin-length crystal bob with clean layered fringe
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.098, tipW: 0.032, h: 0.165, d: 0.088, zOff: 0.008, rz: 0.10 },
        { x: -0.11, y: headH * 0.26, w: 0.096, tipW: 0.03, h: 0.155, d: 0.092, zOff: 0.012, rz: 0.04, tone: 'secondary' },
        { x: 0.0, y: headH * 0.26, w: 0.096, tipW: 0.03, h: 0.155, d: 0.094, zOff: 0.013 },
        { x: 0.11, y: headH * 0.26, w: 0.096, tipW: 0.03, h: 0.155, d: 0.092, zOff: 0.012, rz: -0.04, tone: 'secondary' },
        { x: 0.22, y: headH * 0.25, w: 0.098, tipW: 0.032, h: 0.165, d: 0.088, zOff: 0.008, rz: -0.10 }
      );
      for (const side of [-1, 1]) {
        const bobCurl = new THREE.Mesh(
          getCrystalStrandGeometry(0.088, 0.125, 0.032, 0.046, 0.22, 0.34, 0.24),
          hairPrimaryMat
        );
        bobCurl.position.set(side * (headW * 0.48), -headH * 0.32, 0.04);
        bobCurl.rotation.set(-0.08, 0, -side * 0.28);
        hairGroup.add(bobCurl);
      }
    } else if (hStyle === 'hair_undercut') {
      // Crisp fade sides + bold diagonally swept crystal top crest
      bangConfigs.push(
        { x: -0.16, y: headH * 0.31, w: 0.105, tipW: 0.022, h: 0.135, d: 0.084, zOff: 0.01, rz: 0.28, tone: 'secondary' },
        { x: -0.02, y: headH * 0.32, w: 0.11, tipW: 0.024, h: 0.125, d: 0.088, zOff: 0.014, rz: 0.34 },
        { x: 0.13, y: headH * 0.34, w: 0.095, tipW: 0.024, h: 0.105, d: 0.08, zOff: 0.008, rz: 0.38, tone: 'shadow' }
      );
      if (!hideCrown) {
        for (let u = 0; u < 4; u++) {
          const crest = new THREE.Mesh(
            getCrystalStrandGeometry(0.115 * hwRatio, 0.086, 0.024 * hwRatio, 0.022, 0.28 - u * 0.02, 0.34, 0.30),
            u === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          crest.position.set((u - 1.3) * 0.065 * hwRatio, headH * (0.55 - u * 0.015), 0.10 - u * 0.09);
          crest.rotation.set(-Math.PI / 2 - 0.18, 0.24, 0.28);
          crest.castShadow = true;
          hairGroup.add(crest);
        }
      }
    } else if (hStyle === 'hair_braids') {
      // Center-parted crystal bangs + twin braided crystal ropes with hair bands & crystal tips
      const bandMat = getSharedMat(config.hair.secondaryColor || '#F43F5E', 'satin');
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.105, tipW: 0.024, h: 0.165, d: 0.09, zOff: 0.008, rz: 0.16 },
        { x: -0.09, y: headH * 0.26, w: 0.10, tipW: 0.022, h: 0.155, d: 0.094, zOff: 0.012, rz: 0.09, tone: 'secondary' },
        { x: 0.09, y: headH * 0.26, w: 0.10, tipW: 0.022, h: 0.155, d: 0.094, zOff: 0.012, rz: -0.09 },
        { x: 0.22, y: headH * 0.25, w: 0.105, tipW: 0.024, h: 0.165, d: 0.09, zOff: 0.008, rz: -0.16 }
      );
      for (const side of [-1, 1]) {
        const braidRope = new THREE.Mesh(getCrystalRopeGeometry(0.044, 0.56), hairPrimaryMat);
        braidRope.position.set(side * (headW * 0.49), -headH * 0.22, 0.08);
        braidRope.rotation.set(-0.08, 0, side * 0.10);
        braidRope.castShadow = true;
        const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.048, 0.036, 8)), bandMat);
        band.position.set(side * (headW * 0.50), -headH * 0.52, 0.095);
        const braidTip = new THREE.Mesh(getCrystalStrandGeometry(0.056, 0.056, 0.010, 0.010, 0.14, 0.34, 0.28), hairSecondaryMat);
        braidTip.position.set(side * (headW * 0.51), -headH * 0.62, 0.10);
        braidTip.rotation.z = side * 0.10;
        hairGroup.add(braidRope, band, braidTip);
      }
    } else if (hStyle === 'hair_mohawk') {
      // Shaved fade scalp + tall central spine of 6 faceted crystal mohawk blades
      bangConfigs.push(
        { x: 0.0, y: headH * 0.32, w: 0.095, tipW: 0.014, h: 0.125, d: 0.092, zOff: 0.016, rz: 0.0 }
      );
      if (!hideCrown) {
        const bladeGeo = getCrystalStrandGeometry(0.012, 0.016, 0.092, 0.135, 0.26, 0.36, 0.34);
        for (let m = 0; m < 6; m++) {
          const t = m / 5;
          const blade = new THREE.Mesh(bladeGeo, m % 2 === 1 ? hairSecondaryMat : hairPrimaryMat);
          const ang = -0.35 + t * 1.45;
          blade.position.set(0, headH * (0.58 + Math.cos(ang * 0.6) * 0.06) - t * 0.18, headD * (0.34 - t * 0.86));
          blade.rotation.set(-ang, 0, 0);
          blade.castShadow = true;
          hairGroup.add(blade);
        }
      }
    } else {
      // hair_long & hair_wavy: rich 8-piece layered crystal bangs + flowing wavy ribbons
      bangConfigs.push(
        { x: -0.17, y: headH * 0.24, w: 0.11, tipW: 0.028, h: 0.17, d: 0.068, zOff: -0.008, rz: 0.10, tone: 'shadow' },
        { x: 0.0, y: headH * 0.24, w: 0.115, tipW: 0.026, h: 0.175, d: 0.068, zOff: -0.008, tone: 'shadow' },
        { x: 0.17, y: headH * 0.24, w: 0.11, tipW: 0.028, h: 0.17, d: 0.068, zOff: -0.008, rz: -0.10, tone: 'shadow' },
        { x: -0.24, y: headH * 0.24, w: 0.105, tipW: 0.024, h: 0.18, d: 0.094, zOff: 0.008, rz: 0.15 },
        { x: -0.10, y: headH * 0.23, w: 0.105, tipW: 0.024, h: 0.185, d: 0.098, zOff: 0.012, rz: 0.06 },
        { x: 0.0, y: headH * 0.24, w: 0.078, tipW: 0.016, h: 0.155, d: 0.076, zOff: 0.018, rz: -0.02, tone: 'secondary' },
        { x: 0.10, y: headH * 0.23, w: 0.105, tipW: 0.024, h: 0.185, d: 0.098, zOff: 0.012, rz: -0.06, tone: 'secondary' },
        { x: 0.24, y: headH * 0.24, w: 0.105, tipW: 0.024, h: 0.18, d: 0.094, zOff: 0.008, rz: -0.15 }
      );
      if (hStyle === 'hair_wavy') {
        for (const side of [-1, 1]) {
          for (let w = 0; w < 6; w++) {
            const tone = w % 3 === 1 ? 'secondary' : w % 3 === 2 ? 'shadow' : 'primary';
            const waveTier = new THREE.Mesh(
              getCrystalStrandGeometry(0.088 - w * 0.006, 0.105, 0.026 - w * 0.002, 0.036, 0.165, 0.34, 0.28),
              matFor(tone)
            );
            waveTier.position.set(
              side * (headW * 0.51 + (w % 2) * 0.036),
              0.08 - w * 0.088,
              0.02 - w * 0.024
            );
            waveTier.rotation.set(w * 0.04, 0, side * (w % 2 === 0 ? 0.26 : -0.18));
            waveTier.castShadow = true;
            hairGroup.add(waveTier);
          }
        }
      }
    }

    for (const b of bangConfigs) {
      const bangDepth = b.d * 0.80;
      const m = new THREE.Mesh(
        getCrystalStrandGeometry(b.w * hwRatio, bangDepth, (b.tipW ?? b.w * 0.30) * hwRatio, bangDepth * 0.32, b.h, 0.36, 0.34),
        matFor(b.tone ?? 'primary')
      );
      m.position.set(b.x * hwRatio, b.y, headD * 0.5 + 0.012 + (b.zOff ?? 0));
      m.rotation.set(b.rx ?? -0.11, b.ry ?? 0, b.rz ?? 0);
      m.castShadow = true;
      hairGroup.add(m);
    }
  }
  applySlotTransform(hairGroup, config.transforms.hair, hairAsset);
  head.add(hairGroup);

  // ---- 4. MODULAR HEADWEAR (Crisp Faceted Style Matching image_f4aa72e0.png!) ----
  if (hasHeadwear) {
    const hatAsset = characterAssetLibrary.getAssetById(config.clothing.headwear, 'headwear');
    const hatGroup = new THREE.Group();
    hatGroup.name = 'Slot_Headwear';

    if (!attachCustomGlbIfPresent(hatGroup, hatAsset, 0.85, disposables)) {
      const hw = config.clothing.headwear;
      if (hw === 'hat_casual') {
        const crownBase = new THREE.Mesh(
          getRoundedBox(headW + 0.075, 0.125, headD + 0.075, 0.018, 1),
          hatMatPrimary
        );
        crownBase.position.set(0, headH * 0.42, -0.005);
        crownBase.castShadow = true;

        const crownDome = new THREE.Mesh(
          getTaperedBlock(headW - 0.11, headD - 0.11, headW + 0.075, headD + 0.075, 0.125),
          hatMatPrimary
        );
        crownDome.position.set(0, headH * 0.42 + 0.125, -0.005);
        crownDome.castShadow = true;

        const topButton = new THREE.Mesh(
          getRoundedBox(0.068, 0.026, 0.068, 0.008, 1),
          hatMatPrimary
        );
        topButton.position.set(0, headH * 0.42 + 0.195, -0.005);

        const frontPatch = new THREE.Mesh(
          getTaperedBlock(headW * 0.52, 0.046, headW * 0.64, 0.046, 0.19),
          hatMatSecondary
        );
        frontPatch.position.set(0, headH * 0.50, headD * 0.5 + 0.016);
        frontPatch.rotation.x = -0.22;

        // 3-Point Golden Crown Emblem centered on the white front panel
        const crownGroup = new THREE.Group();
        crownGroup.position.set(0, headH * 0.50, headD * 0.5 + 0.044);
        crownGroup.rotation.x = -0.22;
        const cBase = new THREE.Mesh(getRoundedBox(0.15, 0.042, 0.022, 0.004, 1), hatMatAccent);
        cBase.position.y = -0.022;
        const cMid = new THREE.Mesh(track(new THREE.ConeGeometry(0.036, 0.075, 4)), hatMatAccent);
        cMid.position.set(0, 0.026, 0);
        cMid.rotation.y = Math.PI / 4;
        const cLeft = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.056, 4)), hatMatAccent);
        cLeft.position.set(-0.056, 0.014, 0);
        cLeft.rotation.set(0, Math.PI / 4, 0.24);
        const cRight = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.056, 4)), hatMatAccent);
        cRight.position.set(0.056, 0.014, 0);
        cRight.rotation.set(0, Math.PI / 4, -0.24);
        crownGroup.add(cBase, cMid, cLeft, cRight);

        const brimCenter = new THREE.Mesh(
          getRoundedBox(headW * 0.78, 0.046, 0.26, 0.012, 1),
          hatMatPrimary
        );
        brimCenter.position.set(0, headH * 0.34, headD * 0.5 + 0.115);
        brimCenter.rotation.x = -0.02;
        brimCenter.castShadow = true;
        hatGroup.add(crownBase, crownDome, topButton, frontPatch, crownGroup, brimCenter);

        for (const side of [-1, 1]) {
          const brimWing = new THREE.Mesh(
            getRoundedBox(headW * 0.23, 0.044, 0.21, 0.012, 1),
            hatMatPrimary
          );
          brimWing.position.set(side * (headW * 0.42), headH * 0.326, headD * 0.5 + 0.085);
          brimWing.rotation.set(0.02, 0, -side * 0.15);
          brimWing.castShadow = true;
          hatGroup.add(brimWing);
        }
      } else if (hw === 'hat_explorer') {
        const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.58, 0.05, 16)), hatMatPrimary);
        brim.position.set(0, headH * 0.36, 0);
        const crown = new THREE.Mesh(getRoundedBox(headW * 0.82, 0.28, headD * 0.82, 0.04, 1), hatMatPrimary);
        crown.position.set(0, headH * 0.5, 0);
        const band = new THREE.Mesh(getRoundedBox(headW * 0.85, 0.075, headD * 0.85, 0.015, 1), hatMatSecondary);
        band.position.set(0, headH * 0.41, 0);
        hatGroup.add(brim, crown, band);
      } else if (hw === 'hat_beanie') {
        const dome = new THREE.Mesh(getRoundedBox(headW + 0.07, 0.32, headD + 0.07, 0.14, 2), hatMatPrimary);
        dome.position.set(0, headH * 0.44, 0);
        const cuff = new THREE.Mesh(getRoundedBox(headW + 0.11, 0.13, headD + 0.11, 0.05, 2), hatMatSecondary);
        cuff.position.set(0, headH * 0.32, 0);
        const pom = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 10, 8)), hatMatAccent);
        pom.position.set(0, headH * 0.62 + 0.04, 0);
        hatGroup.add(dome, cuff, pom);
      } else if (hw === 'hat_futuristic') {
        const shell = new THREE.Mesh(getRoundedBox(headW + 0.12, 0.38, headD + 0.12, 0.14, 2), hatMatPrimary);
        shell.position.set(0, headH * 0.42, -0.02);
        const visor = new THREE.Mesh(
          getRoundedBox(headW + 0.08, 0.2, 0.12, 0.04, 2),
          getSharedMat(hatCol.secondary, 'glossy', hatCol.secondary, 0.45)
        );
        visor.position.set(0, headH * 0.26, headD * 0.5 + 0.02);
        const antPivot = new THREE.Group();
        antPivot.position.set(headW * 0.52, headH * 0.38, -0.02);
        const antRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 8)), hatMatAccent);
        antRod.position.y = 0.13;
        const antBulb = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.045, 8, 8)),
          getSharedMat(hatCol.secondary, 'glossy', hatCol.secondary, 0.8)
        );
        antBulb.position.y = 0.27;
        antPivot.add(antRod, antBulb);
        living.antennaPivot = antPivot;
        hatGroup.add(shell, visor, antPivot);
      } else if (hw === 'hat_beach') {
        const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.66, 0.045, 20)), hatMatPrimary);
        brim.position.set(0, headH * 0.36, 0);
        const dome = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.38, 0.22, 16)), hatMatPrimary);
        dome.position.set(0, headH * 0.48, 0);
        const ribbon = new THREE.Mesh(track(new THREE.CylinderGeometry(0.39, 0.39, 0.065, 16)), hatMatSecondary);
        ribbon.position.set(0, headH * 0.41, 0);
        hatGroup.add(brim, dome, ribbon);
      } else if (hw === 'hat_animal_ears') {
        // Adorable original plush hood/cap with living animated geometric animal ears!
        const hoodTop = new THREE.Mesh(getRoundedBox(headW + 0.1, 0.3, headD + 0.1, 0.11, 2), hatMatPrimary);
        hoodTop.position.set(0, headH * 0.44, 0);
        hatGroup.add(hoodTop);
        // Cute side flaps framing cheeks
        for (const side of [-1, 1]) {
          const flap = new THREE.Mesh(getRoundedBox(0.1, headH * 0.62, headD * 0.64, 0.04, 2), hatMatPrimary);
          flap.position.set(side * (headW * 0.5 + 0.03), headH * 0.08, -0.06);
          hatGroup.add(flap);

          // Living Ear Pivot
          const earPivot = new THREE.Group();
          earPivot.position.set(side * (headW * 0.34), headH * 0.58, 0.02);
          earPivot.userData.baseRotZ = -side * 0.18;
          earPivot.rotation.z = -side * 0.18;

          const outerEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.27, 4)), hatMatPrimary);
          outerEar.position.y = 0.12;
          outerEar.rotation.y = Math.PI / 4;
          const innerEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.075, 0.18, 4)), hatMatSecondary);
          innerEar.position.set(0, 0.1, 0.035);
          innerEar.rotation.y = Math.PI / 4;
          earPivot.add(outerEar, innerEar);
          hatGroup.add(earPivot);
          living.earPivots.push(earPivot);
        }
      } else if (hw === 'hat_headband') {
        const band = new THREE.Mesh(getRoundedBox(headW + 0.07, 0.11, headD + 0.07, 0.03, 2), hatMatPrimary);
        band.position.set(0, headH * 0.33, 0);
        const crest = new THREE.Mesh(getRoundedBox(0.18, 0.09, 0.05, 0.02, 2), hatMatSecondary);
        crest.position.set(0, headH * 0.33, headD * 0.5 + 0.03);
        const tailPivot = new THREE.Group();
        tailPivot.position.set(0, headH * 0.32, -(headD * 0.5 + 0.05));
        for (const side of [-1, 1]) {
          const ribbon = new THREE.Mesh(getRoundedBox(0.07, 0.24, 0.025, 0.01, 2), hatMatPrimary);
          ribbon.position.set(side * 0.06, -0.1, -0.02);
          ribbon.rotation.z = side * 0.22;
          tailPivot.add(ribbon);
        }
        living.scarfTailPivot = tailPivot;
        hatGroup.add(band, crest, tailPivot);
      } else if (hw === 'hat_crown') {
        const baseBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.2, 0.1, 8)), hatMatPrimary);
        baseBand.position.set(0, headH * 0.55, 0);
        hatGroup.add(baseBand);
        const prongGeo = track(new THREE.ConeGeometry(0.055, 0.14, 4));
        const gemGeo = track(new THREE.OctahedronGeometry(0.036, 0));
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const prong = new THREE.Mesh(prongGeo, hatMatPrimary);
          prong.position.set(Math.sin(ang) * 0.17, headH * 0.65, Math.cos(ang) * 0.17);
          hatGroup.add(prong);
        }
        const gem = new THREE.Mesh(gemGeo, hatMatSecondary);
        gem.position.set(0, headH * 0.56, 0.21);
        hatGroup.add(gem);
      } else if (hw === 'hat_hoodie_hood') {
        // Full cozy pullover cowl/hood wrapping back, top, and sides with open face window!
        const topHood = new THREE.Mesh(getRoundedBox(headW + 0.16, 0.2, headD + 0.16, 0.08, 2), hatMatPrimary);
        topHood.position.set(0, headH * 0.48, -0.02);
        const backHood = new THREE.Mesh(getRoundedBox(headW + 0.16, headH + 0.18, 0.22, 0.08, 2), hatMatPrimary);
        backHood.position.set(0, 0.02, -(headD * 0.5 + 0.02));
        for (const side of [-1, 1]) {
          const sideWall = new THREE.Mesh(getRoundedBox(0.14, headH + 0.14, headD + 0.1, 0.06, 2), hatMatPrimary);
          sideWall.position.set(side * (headW * 0.5 + 0.05), 0.02, -0.02);
          hatGroup.add(sideWall);
        }
        const rimTrim = new THREE.Mesh(getRoundedBox(headW + 0.14, 0.06, 0.08, 0.02, 2), hatMatSecondary);
        rimTrim.position.set(0, headH * 0.42, headD * 0.5 + 0.05);
        hatGroup.add(topHood, backHood, rimTrim);
      } else if (hw === 'hat_cat_hoodie') {
        // Cat Ears Hoodie wrapping back, crown & cheeks with open front face and animated pointed cat ears
        const topHood = new THREE.Mesh(getRoundedBox(headW + 0.15, 0.19, headD + 0.15, 0.06, 2), hatMatPrimary);
        topHood.position.set(0, headH * 0.47, -0.02);
        topHood.castShadow = true;
        const backHood = new THREE.Mesh(getRoundedBox(headW + 0.15, headH + 0.16, 0.21, 0.06, 2), hatMatPrimary);
        backHood.position.set(0, 0.01, -(headD * 0.5 + 0.02));
        backHood.castShadow = true;
        const rimTrim = new THREE.Mesh(getRoundedBox(headW + 0.14, 0.065, 0.075, 0.018, 1), hatMatAccent);
        rimTrim.position.set(0, headH * 0.41, headD * 0.5 + 0.04);
        hatGroup.add(topHood, backHood, rimTrim);
        for (const side of [-1, 1]) {
          const sideWall = new THREE.Mesh(getRoundedBox(0.125, headH + 0.12, headD + 0.08, 0.045, 2), hatMatPrimary);
          sideWall.position.set(side * (headW * 0.5 + 0.048), 0.01, -0.015);
          const cheekTrim = new THREE.Mesh(getRoundedBox(0.055, headH * 0.85, 0.06, 0.014, 1), hatMatAccent);
          cheekTrim.position.set(side * (headW * 0.5 + 0.055), -0.01, headD * 0.45);
          const earPivot = new THREE.Group();
          earPivot.position.set(side * (headW * 0.34), headH * 0.56, 0.02);
          earPivot.userData.baseRotZ = -side * 0.16;
          earPivot.rotation.z = -side * 0.16;
          const catOuter = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.25, 4)), hatMatPrimary);
          catOuter.position.y = 0.11;
          catOuter.rotation.y = Math.PI / 4;
          catOuter.castShadow = true;
          const catInner = new THREE.Mesh(track(new THREE.ConeGeometry(0.072, 0.16, 4)), hatMatSecondary);
          catInner.position.set(0, 0.095, 0.04);
          catInner.rotation.y = Math.PI / 4;
          earPivot.add(catOuter, catInner);
          hatGroup.add(sideWall, cheekTrim, earPivot);
          living.earPivots.push(earPivot);
        }
      } else if (hw === 'hat_ushanka') {
        // Warm Bomber / Ushanka Fur Hat with cream fur cuff, golden crown badge & hanging side ear flaps
        const crownShell = new THREE.Mesh(getRoundedBox(headW + 0.11, 0.24, headD + 0.11, 0.04, 1), hatMatPrimary);
        crownShell.position.set(0, headH * 0.47, -0.01);
        crownShell.castShadow = true;
        const furFront = new THREE.Mesh(getRoundedBox(headW + 0.13, 0.20, 0.10, 0.032, 1), hatMatSecondary);
        furFront.position.set(0, headH * 0.44, headD * 0.5 + 0.035);
        furFront.castShadow = true;
        const badge = new THREE.Group();
        badge.position.set(0, headH * 0.45, headD * 0.5 + 0.088);
        const bBase = new THREE.Mesh(getRoundedBox(0.13, 0.038, 0.02, 0.004, 1), hatMatAccent);
        bBase.position.y = -0.018;
        const bMid = new THREE.Mesh(track(new THREE.ConeGeometry(0.03, 0.06, 4)), hatMatAccent);
        bMid.position.y = 0.022;
        bMid.rotation.y = Math.PI / 4;
        const bL = new THREE.Mesh(track(new THREE.ConeGeometry(0.024, 0.046, 4)), hatMatAccent);
        bL.position.set(-0.048, 0.012, 0);
        bL.rotation.set(0, Math.PI / 4, 0.24);
        const bR = bL.clone();
        bR.position.x = 0.048;
        bR.rotation.z = -0.24;
        badge.add(bBase, bMid, bL, bR);
        hatGroup.add(crownShell, furFront, badge);
        for (const side of [-1, 1]) {
          const flap = new THREE.Mesh(getRoundedBox(0.095, headH * 0.72, headD * 0.56, 0.028, 1), hatMatPrimary);
          flap.position.set(side * (headW * 0.5 + 0.055), headH * 0.06, -0.02);
          flap.rotation.z = side * 0.08;
          flap.castShadow = true;
          const furTrim = new THREE.Mesh(getRoundedBox(0.065, headH * 0.64, 0.085, 0.02, 1), hatMatSecondary);
          furTrim.position.set(side * (headW * 0.5 + 0.048), headH * 0.06, headD * 0.20);
          const tasselTip = new THREE.Mesh(getRoundedBox(0.075, 0.075, 0.085, 0.02, 1), hatMatSecondary);
          tasselTip.position.set(side * (headW * 0.5 + 0.068), -headH * 0.34, -0.02);
          hatGroup.add(flap, furTrim, tasselTip);
        }
      } else if (hw === 'hat_reverse_cap') {
        // Red street baseball cap worn backwards with front adjustment strap cutout & rear visor brim!
        const cBase = new THREE.Mesh(getRoundedBox(headW + 0.075, 0.125, headD + 0.075, 0.018, 1), hatMatPrimary);
        cBase.position.set(0, headH * 0.42, -0.005);
        cBase.castShadow = true;
        const cDome = new THREE.Mesh(
          getTaperedBlock(headW - 0.11, headD - 0.11, headW + 0.075, headD + 0.075, 0.125),
          hatMatPrimary
        );
        cDome.position.set(0, headH * 0.42 + 0.125, -0.005);
        const topBtn = new THREE.Mesh(getRoundedBox(0.068, 0.026, 0.068, 0.008, 1), hatMatPrimary);
        topBtn.position.set(0, headH * 0.42 + 0.195, -0.005);
        const frontCutout = new THREE.Mesh(getRoundedBox(headW * 0.46, 0.085, 0.042, 0.01, 1), hatMatAccent);
        frontCutout.position.set(0, headH * 0.45, headD * 0.5 + 0.022);
        const snapStrap = new THREE.Mesh(getRoundedBox(headW * 0.42, 0.042, 0.052, 0.008, 1), hatMatSecondary);
        snapStrap.position.set(0, headH * 0.385, headD * 0.5 + 0.028);
        const rearBrim = new THREE.Mesh(getRoundedBox(headW * 0.82, 0.046, 0.27, 0.012, 1), hatMatPrimary);
        rearBrim.position.set(0, headH * 0.34, -(headD * 0.5 + 0.12));
        rearBrim.rotation.x = 0.04;
        rearBrim.castShadow = true;
        hatGroup.add(cBase, cDome, topBtn, frontCutout, snapStrap, rearBrim);
      } else if (hw === 'hat_gentleman') {
        // Dapper Fedora / Gentleman Hat with crisp flat brim, dark ribbon & tapered pinched crown
        const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.50, 0.52, 0.046, 16)), hatMatPrimary);
        brim.position.set(0, headH * 0.38, 0);
        brim.castShadow = true;
        const crown = new THREE.Mesh(
          getTaperedBlock(headW * 0.66, headD * 0.68, headW * 0.80, headD * 0.82, 0.24),
          hatMatPrimary
        );
        crown.position.set(0, headH * 0.52, 0);
        crown.castShadow = true;
        const band = new THREE.Mesh(getRoundedBox(headW * 0.82, 0.068, headD * 0.84, 0.012, 1), hatMatSecondary);
        band.position.set(0, headH * 0.425, 0);
        const crestDent = new THREE.Mesh(getRoundedBox(0.08, 0.024, headD * 0.54, 0.008, 1), hatMatAccent);
        crestDent.position.set(0, headH * 0.635, 0);
        hatGroup.add(brim, crown, band, crestDent);
      } else if (hw === 'hat_street_beanie') {
        // Cozy vertical-ribbed street knit beanie worn tilted slightly back so front bangs show!
        const beanieGrp = new THREE.Group();
        beanieGrp.rotation.x = -0.14;
        const dome = new THREE.Mesh(
          getTaperedBlock(headW * 0.82, headD * 0.82, headW + 0.08, headD + 0.08, 0.25),
          hatMatPrimary
        );
        dome.position.set(0, headH * 0.48, -0.01);
        dome.castShadow = true;
        const cuff = new THREE.Mesh(getRoundedBox(headW + 0.125, 0.125, headD + 0.125, 0.032, 1), hatMatSecondary);
        cuff.position.set(0, headH * 0.36, -0.01);
        cuff.castShadow = true;
        beanieGrp.add(dome, cuff);
        for (let r = -2; r <= 2; r++) {
          const rib = new THREE.Mesh(getRoundedBox(0.048, 0.14, headD + 0.135, 0.012, 1), hatMatAccent);
          rib.position.set(r * 0.105, headH * 0.365, -0.01);
          beanieGrp.add(rib);
        }
        hatGroup.add(beanieGrp);
      }
    }

    applySlotTransform(hatGroup, config.transforms.headwear, hatAsset);
    head.add(hatGroup);
  }

  // ---- 5. ARTICULATED CHAMFERED ARMS WITH SHOULDER RADIUS, ELBOWS & CLENCHED FISTS ----
  const isShortSleeve = config.clothing.top === 'top_tshirt' || config.clothing.top === 'top_sport';
  const hasGloves = config.accessories.includes('acc_gloves');
  const handMat = hasGloves ? accMatPrimary : skinMat;
  const fistCreaseMat = getSharedMat(
    hasGloves ? accCol.secondary : config.skinColor,
    'matte',
    undefined,
    0
  );
  const creaseMat = track(fistCreaseMat.clone());
  creaseMat.color.multiplyScalar(0.84);

  const buildArm = (side: -1 | 1): { shoulderPivot: THREE.Group; elbowPivot: THREE.Group } => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.name = side < 0 ? 'LeftArmPivot' : 'RightArmPivot';

    const armW = 0.118 * baseMeta.limbScale[0] * bp.armThickness;
    const armH = 0.36 * baseMeta.limbScale[1];
    const upperLen = armH * 0.48;
    const foreLen = armH * 0.48;
    shoulderPivot.position.set(side * (torsoW * 0.5 + armW * 0.44), torsoH * 0.32, 0);

    // Subtle beveled shoulder cap giving a clean corner radius without looking tubular
    const shoulderRadiusCap = new THREE.Mesh(
      getRoundedBox(armW + 0.008, armW * 0.85, armW + 0.008, 0.032, 2),
      topMatPrimary
    );
    shoulderRadiusCap.position.set(0, -armW * 0.26, 0);
    shoulderRadiusCap.castShadow = true;
    shoulderPivot.add(shoulderRadiusCap);

    // Upper sleeve segment (0 down to -upperLen)
    const upperArm = new THREE.Mesh(
      getRoundedBox(armW, upperLen + 0.012, armW, 0.016, 1),
      topMatPrimary
    );
    upperArm.position.set(0, -upperLen * 0.5 - 0.006, 0);
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    // Elbow joint pivot at -upperLen
    const elbowPivot = new THREE.Group();
    elbowPivot.name = side < 0 ? 'LeftElbowPivot' : 'RightElbowPivot';
    elbowPivot.position.set(0, -upperLen, 0);
    shoulderPivot.add(elbowPivot);

    // Crisp chamfered elbow bridge so bending forearm forward never opens a gap
    const elbowBridge = new THREE.Mesh(
      getRoundedBox(armW * 0.94, armW * 0.78, armW * 0.94, 0.018, 1),
      isShortSleeve ? skinMat : topMatPrimary
    );
    elbowPivot.add(elbowBridge);

    if (isShortSleeve) {
      const lowerFore = new THREE.Mesh(
        getRoundedBox(armW * 0.84, foreLen, armW * 0.84, 0.014, 1),
        skinMat
      );
      lowerFore.position.set(0, -foreLen * 0.5, 0);
      lowerFore.castShadow = true;
      elbowPivot.add(lowerFore);
    } else {
      const lowerSleeve = new THREE.Mesh(
        getRoundedBox(armW, foreLen * 0.50, armW, 0.014, 1),
        topMatPrimary
      );
      lowerSleeve.position.set(0, -foreLen * 0.25, 0);
      lowerSleeve.castShadow = true;

      const stripe1 = new THREE.Mesh(
        getRoundedBox(armW + 0.012, 0.022, armW + 0.012, 0.006, 1),
        topMatSecondary
      );
      stripe1.position.set(0, -foreLen * 0.53, 0);

      const sleeveMid = new THREE.Mesh(
        getRoundedBox(armW + 0.006, 0.020, armW + 0.006, 0.006, 1),
        topMatPrimary
      );
      sleeveMid.position.set(0, -foreLen * 0.65, 0);

      const stripe2 = new THREE.Mesh(
        getRoundedBox(armW + 0.012, 0.022, armW + 0.012, 0.006, 1),
        topMatSecondary
      );
      stripe2.position.set(0, -foreLen * 0.77, 0);

      const sleeveEnd = new THREE.Mesh(
        getRoundedBox(armW + 0.004, 0.028, armW + 0.004, 0.008, 1),
        topMatPrimary
      );
      sleeveEnd.position.set(0, -foreLen * 0.89, 0);

      const bareWrist = new THREE.Mesh(
        getRoundedBox(armW * 0.80, 0.036, armW * 0.80, 0.012, 1),
        handMat
      );
      bareWrist.position.set(0, -foreLen * 0.96, 0);
      elbowPivot.add(lowerSleeve, stripe1, sleeveMid, stripe2, sleeveEnd, bareWrist);
    }

    // Watch Accessory on left wrist or Identity Wristband on right wrist (mounted on elbowPivot!)
    if (side < 0 && config.accessories.includes('acc_watch')) {
      const strap = new THREE.Mesh(
        getRoundedBox(armW * 0.90, 0.034, armW * 0.90, 0.008, 1),
        accMatPrimary
      );
      strap.position.set(0, -foreLen * 0.94, 0);
      const watchCase = new THREE.Mesh(getRoundedBox(0.056, 0.054, 0.024, 0.008, 1), accMatPrimary);
      watchCase.position.set(side * (armW * 0.42), -foreLen * 0.94, 0.010);
      watchCase.rotation.y = side * Math.PI * 0.4;
      const dial = new THREE.Mesh(
        getRoundedBox(0.038, 0.036, 0.008, 0.003, 1),
        getSharedMat(accCol.accent || '#FBBF24', 'glossy', accCol.accent || '#FBBF24', 0.35)
      );
      dial.position.set(side * (armW * 0.435), -foreLen * 0.94, 0.012);
      dial.rotation.y = side * Math.PI * 0.4;
      elbowPivot.add(strap, watchCase, dial);
    } else if (side > 0 && config.signatureDetail === 'sig_wristband') {
      const band = new THREE.Mesh(
        getRoundedBox(armW * 0.88, 0.036, armW * 0.88, 0.008, 1),
        getSharedMat(topCol.accent, 'satin')
      );
      band.position.set(0, -foreLen * 0.94, 0);
      elbowPivot.add(band);
    }

    // Crisp faceted clenched fist matching image_747d409e.png
    const fistGroup = new THREE.Group();
    fistGroup.position.set(0, -foreLen - 0.036, 0.004);
    fistGroup.rotation.x = -0.06;

    const fistBody = new THREE.Mesh(
      getRoundedBox(armW * 0.88, 0.088, armW * 0.86, 0.014, 1),
      handMat
    );
    fistBody.castShadow = true;

    const curledFingers = new THREE.Mesh(
      getRoundedBox(armW * 0.62, 0.042, armW * 0.50, 0.010, 1),
      handMat
    );
    curledFingers.position.set(-side * armW * 0.12, -0.022, armW * 0.17);

    const fingerCrease = new THREE.Mesh(
      getRoundedBox(armW * 0.52, 0.009, armW * 0.36, 0.003, 1),
      creaseMat
    );
    fingerCrease.position.set(-side * armW * 0.14, -0.002, armW * 0.28);

    const thumbRidge = new THREE.Mesh(
      getRoundedBox(armW * 0.30, 0.044, armW * 0.44, 0.010, 1),
      handMat
    );
    thumbRidge.position.set(-side * armW * 0.34, 0.014, armW * 0.22);
    thumbRidge.rotation.z = side * 0.16;

    fistGroup.add(fistBody, curledFingers, fingerCrease, thumbRidge);
    elbowPivot.add(fistGroup);

    return { shoulderPivot, elbowPivot };
  };

  const leftArmBuilt = buildArm(-1);
  const rightArmBuilt = buildArm(1);
  const leftArmPivot = leftArmBuilt.shoulderPivot;
  const rightArmPivot = rightArmBuilt.shoulderPivot;
  const leftElbowPivot = leftArmBuilt.elbowPivot;
  const rightElbowPivot = rightArmBuilt.elbowPivot;
  torso.add(leftArmPivot, rightArmPivot);

  // ---- 6. FISHING ROD & BOBBER (Gameplay Integration) ----
  const fishingRod = new THREE.Group();
  fishingRod.position.set(0, -0.26, 0.12);
  const rodShaft = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.015, 0.032, 2.2, 8)),
    getSharedMat('#78350F', 'matte')
  );
  rodShaft.rotation.x = Math.PI / 3;
  rodShaft.position.set(0, 0.55, 0.85);
  const reel = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.065, 0.065, 0.075, 10)),
    getSharedMat('#94A3B8', 'metallic')
  );
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.05, 0.15, 0.25);
  fishingRod.add(rodShaft, reel);
  fishingRod.visible = false;
  if (hasFishingRod) {
    rightElbowPivot.add(fishingRod);
  }

  const bobber = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.17, 10, 10)),
    getSharedMat('#EF4444', 'glossy', '#EF4444', 0.35)
  );
  bobber.visible = false;

  // ---- 7. MODULAR BOTTOM CLOTHING (Articulated Knees + Crisp Tapered Thigh -> Wider Calf!) ----
  const botStyle = config.clothing.bottom;
  const shoeStyle = config.clothing.shoes;
  const isSkirt = botStyle === 'bot_skirt';

  const innerHalfGap = 0.009;
  const thighWBase = 0.214 * baseMeta.limbScale[0] * bp.thighThickness;
  const thighDBase = 0.178 * baseMeta.limbScale[2] * bp.thighThickness;

  if (isSkirt) {
    const skirt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(torsoW * 0.5, torsoW * 0.64, 0.28, 10)),
      botMatPrimary
    );
    skirt.position.set(0, -torsoH * 0.5 - 0.09, 0);
    skirt.scale.set(1.02, 1, 0.72);
    skirt.castShadow = true;
    const skirtTrim = new THREE.Mesh(
      track(new THREE.CylinderGeometry(torsoW * 0.63, torsoW * 0.66, 0.042, 10)),
      botMatSecondary
    );
    skirtTrim.position.set(0, -torsoH * 0.5 - 0.22, 0);
    skirtTrim.scale.set(1.02, 1, 0.72);
    torso.add(skirt, skirtTrim);
  } else {
    const hipSpanW = Math.max(torsoW * 0.90, (innerHalfGap + thighWBase) * 2);
    const hipBand = new THREE.Mesh(
      getRoundedBox(hipSpanW, 0.042, torsoD * 0.88, 0.012, 1),
      botMatPrimary
    );
    hipBand.position.set(0, -torsoH * 0.5 - 0.010, 0);

    // Inverted-triangle pelvic crotch block meeting cleanly between the tight inner thighs
    const hipTriangle = new THREE.Mesh(
      getTaperedBlock(
        hipSpanW * 0.97,
        torsoD * 0.84,
        innerHalfGap * 2 + 0.024 * bp.torsoWidth,
        Math.min(torsoD * 0.70, thighDBase * 0.92),
        0.082
      ),
      botMatPrimary
    );
    hipTriangle.position.set(0, -torsoH * 0.5 - 0.068, 0);
    hipTriangle.castShadow = true;
    torso.add(hipBand, hipTriangle);
  }

  const buildLegAndShoe = (side: -1 | 1): { hipPivot: THREE.Group; kneePivot: THREE.Group } => {
    const thighLen = legLen * 0.46;
    const shinLen = legLen * 0.54;
    const thighW = thighWBase;
    const thighD = thighDBase;
    const kneeScale = 0.55 * bp.thighThickness + 0.45 * bp.calfThickness;
    const kneeW = Math.max(thighW + 0.022, 0.238 * baseMeta.limbScale[0] * kneeScale);
    const kneeD = 0.198 * baseMeta.limbScale[2] * kneeScale;
    const calfW = Math.max(kneeW + 0.006, 0.246 * baseMeta.limbScale[0] * bp.calfThickness);
    const calfD = 0.228 * baseMeta.limbScale[2] * bp.calfThickness;

    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'LeftLegPivot' : 'RightLegPivot';
    const legOffsetX = innerHalfGap + thighW * 0.5;
    legPivot.position.set(side * legOffsetX, -torsoH * 0.5, 0);

    const kneeShiftX = side * ((kneeW - thighW) * 0.5);
    const calfShiftX = side * ((calfW - kneeW) * 0.5);

    const kneePivot = new THREE.Group();
    kneePivot.name = side < 0 ? 'LeftKneePivot' : 'RightKneePivot';
    kneePivot.position.set(kneeShiftX, -thighLen, 0);
    legPivot.add(kneePivot);

    const isShortLegs = botStyle === 'bot_shorts' || isSkirt;
    if (isShortLegs) {
      const upper = new THREE.Mesh(
        getTaperedBlock(thighW + 0.008, thighD + 0.01, kneeW, kneeD, thighLen, kneeShiftX),
        botMatPrimary
      );
      upper.position.set(0, -thighLen * 0.5, 0);
      upper.castShadow = true;

      const kneeCap = new THREE.Mesh(
        getRoundedBox(kneeW * 0.84, 0.068, kneeD * 0.84, 0.014, 1),
        skinMat
      );
      kneePivot.add(kneeCap);

      const shin = new THREE.Mesh(
        getTaperedBlock(kneeW * 0.84, kneeD * 0.84, calfW * 0.86, calfD * 0.86, shinLen * 0.90, calfShiftX * 0.86),
        skinMat
      );
      shin.position.set(0, -shinLen * 0.45, 0);
      shin.castShadow = true;
      legPivot.add(upper);
      kneePivot.add(shin);
    } else {
      const thighMesh = new THREE.Mesh(
        getTaperedBlock(thighW, thighD, kneeW, kneeD, thighLen, kneeShiftX),
        botMatPrimary
      );
      thighMesh.position.set(0, -thighLen * 0.5, 0);
      thighMesh.castShadow = true;
      legPivot.add(thighMesh);

      // Crisp chamfered knee bridge so knee flexion never creates a visual gap
      const kneeBridge = new THREE.Mesh(
        getRoundedBox(kneeW * 0.96, 0.072, kneeD * 0.96, 0.016, 1),
        botMatPrimary
      );
      kneeBridge.castShadow = true;
      kneePivot.add(kneeBridge);

      const pantShinH = shinLen * 0.78;
      const shinMesh = new THREE.Mesh(
        getTaperedBlock(kneeW, kneeD, calfW, calfD, pantShinH, calfShiftX),
        botMatPrimary
      );
      shinMesh.position.set(0, -pantShinH * 0.5, 0);
      shinMesh.castShadow = true;
      kneePivot.add(shinMesh);

      if (botStyle === 'bot_jeans' || botStyle === 'bot_sport') {
        const thighSlope = Math.atan2(kneeW - thighW, thighLen);
        const thighStripe = new THREE.Mesh(getRoundedBox(0.018, thighLen * 0.94, 0.056, 0.005, 1), botMatAccent);
        thighStripe.position.set(side * (kneeW * 0.5 + 0.002), -thighLen * 0.5, 0);
        thighStripe.rotation.z = side * thighSlope;
        legPivot.add(thighStripe);

        const shinSlope = Math.atan2(calfW - kneeW, pantShinH);
        const shinStripe = new THREE.Mesh(getRoundedBox(0.018, pantShinH * 0.94, 0.058, 0.005, 1), botMatAccent);
        shinStripe.position.set(side * (calfW * 0.5 + 0.002), -pantShinH * 0.5, 0);
        shinStripe.rotation.z = side * shinSlope;
        kneePivot.add(shinStripe);
      }

      if (botStyle === 'bot_jeans') {
        const cuff = new THREE.Mesh(
          getRoundedBox(calfW + 0.024, 0.11, calfD + 0.024, 0.014, 1),
          botMatSecondary
        );
        cuff.position.set(calfShiftX + side * 0.012, -shinLen + 0.055, 0);
        cuff.castShadow = true;
        kneePivot.add(cuff);
      } else if (botStyle === 'bot_cargo') {
        const pocket = new THREE.Mesh(getRoundedBox(0.052, 0.145, 0.15, 0.014, 1), botMatSecondary);
        pocket.position.set(side * (kneeW * 0.5 + 0.015), 0.01, 0.01);
        kneePivot.add(pocket);
      } else if (botStyle === 'bot_adventure') {
        const kneepad = new THREE.Mesh(getRoundedBox(kneeW * 0.70, 0.115, 0.052, 0.016, 1), botMatSecondary);
        kneepad.position.set(0, 0, kneeD * 0.5 + 0.012);
        kneePivot.add(kneepad);
      }
    }

    // Footwear attached to kneePivot: bottom sits strictly at -(shinLen + shoeH) so standing world Y bottom = 0.00!
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(calfShiftX + side * 0.022, 0, 0);
    const shoeBottomY = -(shinLen + shoeH);

    if (shoeStyle === 'shoe_boots') {
      const upper = new THREE.Mesh(getRoundedBox(calfW + 0.026, 0.19, calfD + 0.1, 0.016, 1), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.135, 0.04);
      upper.castShadow = true;
      const sole = new THREE.Mesh(getRoundedBox(calfW + 0.038, 0.058, calfD + 0.12, 0.012, 1), shoeMatSecondary);
      sole.position.set(0, shoeBottomY + 0.029, 0.04);
      const strap = new THREE.Mesh(getRoundedBox(calfW + 0.032, 0.036, calfD + 0.05, 0.01, 1), shoeMatAccent);
      strap.position.set(0, shoeBottomY + 0.195, 0.01);
      shoeGroup.add(upper, sole, strap);
    } else if (shoeStyle === 'shoe_sandals') {
      const foot = new THREE.Mesh(getRoundedBox(calfW * 0.88, 0.085, calfD + 0.06, 0.016, 1), skinMat);
      foot.position.set(0, shoeBottomY + 0.09, 0.03);
      const sole = new THREE.Mesh(getRoundedBox(calfW + 0.03, 0.048, calfD + 0.1, 0.012, 1), shoeMatPrimary);
      sole.position.set(0, shoeBottomY + 0.024, 0.035);
      const strap = new THREE.Mesh(getRoundedBox(calfW + 0.024, 0.042, 0.085, 0.01, 1), shoeMatAccent);
      strap.position.set(0, shoeBottomY + 0.115, 0.07);
      shoeGroup.add(foot, sole, strap);
    } else if (shoeStyle === 'shoe_futuristic') {
      const upper = new THREE.Mesh(getRoundedBox(calfW + 0.03, 0.13, calfD + 0.12, 0.016, 1), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.11, 0.048);
      upper.castShadow = true;
      const hoverSole = new THREE.Mesh(
        getRoundedBox(calfW + 0.04, 0.052, calfD + 0.14, 0.014, 1),
        getSharedMat(shoeCol.secondary, 'glossy', shoeCol.secondary, 0.55)
      );
      hoverSole.position.set(0, shoeBottomY + 0.026, 0.048);
      shoeGroup.add(upper, hoverSole);
    } else {
      const sole = new THREE.Mesh(getRoundedBox(calfW + 0.032, 0.048, calfD + 0.12, 0.012, 1), shoeMatSecondary);
      sole.position.set(0, shoeBottomY + 0.024, 0.042);
      const upper = new THREE.Mesh(getRoundedBox(calfW + 0.022, 0.108, calfD + 0.095, 0.014, 1), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.102, 0.032);
      upper.castShadow = true;
      const toeCap = new THREE.Mesh(getRoundedBox(calfW + 0.032, 0.078, 0.098, 0.012, 1), shoeMatSecondary);
      toeCap.position.set(0, shoeBottomY + 0.062, calfD * 0.5 + 0.068);
      const tongue = new THREE.Mesh(getRoundedBox(calfW * 0.62, 0.038, 0.095, 0.008, 1), shoeMatAccent);
      tongue.position.set(0, shoeBottomY + 0.155, 0.065);
      tongue.rotation.x = -0.22;
      const sideDot = new THREE.Mesh(getRoundedBox(0.018, 0.022, 0.022, 0.005, 1), shoeMatAccent);
      sideDot.position.set(side * ((calfW + 0.022) * 0.5 + 0.003), shoeBottomY + 0.088, 0.048);
      const heelTab = new THREE.Mesh(getRoundedBox(calfW * 0.42, 0.04, 0.024, 0.008, 1), shoeMatSecondary);
      heelTab.position.set(0, shoeBottomY + 0.08, -(calfD * 0.5 + 0.018));
      shoeGroup.add(sole, upper, toeCap, tongue, sideDot, heelTab);
    }

    if (config.signatureDetail === 'sig_sole_motif') {
      const motif = new THREE.Mesh(
        getRoundedBox(calfW + 0.068, 0.022, calfD + 0.15, 0.008, 1),
        getSharedMat(topCol.accent, 'glossy', topCol.accent, 0.45)
      );
      motif.position.set(0, shoeBottomY + 0.05, 0.048);
      shoeGroup.add(motif);
    }

    kneePivot.add(shoeGroup);
    return { hipPivot: legPivot, kneePivot };
  };

  const leftLegBuilt = buildLegAndShoe(-1);
  const rightLegBuilt = buildLegAndShoe(1);
  const leftLegPivot = leftLegBuilt.hipPivot;
  const rightLegPivot = rightLegBuilt.hipPivot;
  const leftKneePivot = leftLegBuilt.kneePivot;
  const rightKneePivot = rightLegBuilt.kneePivot;
  torso.add(leftLegPivot, rightLegPivot);

  // ---- 8. INDEPENDENT MODULAR ACCESSORIES (zero slot collision!) ----
  const accList = config.accessories || [];

  // Glasses on Head front
  if (accList.includes('acc_glasses')) {
    const gGroup = new THREE.Group();
    gGroup.position.set(0, -headH * 0.01, headD * 0.5 + 0.035);
    const frameMat = accMatPrimary;
    const lensMat = track(
      new THREE.MeshStandardMaterial({
        color: cssToHexNumber(accCol.secondary),
        transparent: true,
        opacity: 0.38,
        roughness: 0.1,
        metalness: 0.2,
      })
    );
    const ringGeo = track(new THREE.TorusGeometry(0.11, 0.018, 8, 16));
    const lensGeo = track(new THREE.CircleGeometry(0.1, 14));
    const gRatio = headW / 0.56;
    const eyeSpan = 0.145 * gRatio;
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(ringGeo, frameMat);
      rim.position.set(side * eyeSpan, 0, 0);
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * eyeSpan, 0, -0.005);
      gGroup.add(rim, lens);
    }
    const bridge = new THREE.Mesh(getRoundedBox(Math.max(0.04, 0.08 * gRatio), 0.024, 0.025, 0.008, 2), frameMat);
    gGroup.add(bridge);
    applySlotTransform(gGroup, config.transforms.accessories);
    head.add(gGroup);
  }

  // Earrings on outer Ears
  if (accList.includes('acc_earrings')) {
    const ringGeo = track(new THREE.TorusGeometry(0.045, 0.012, 8, 12));
    for (const side of [-1, 1]) {
      const earring = new THREE.Mesh(ringGeo, accMatAccent);
      earring.position.set(side * (headW * 0.5 + 0.04), -0.09, -0.02);
      earring.rotation.y = Math.PI / 2;
      head.add(earring);
    }
  }

  // Necklace on Neck
  if (accList.includes('acc_necklace')) {
    const chain = new THREE.Mesh(track(new THREE.TorusGeometry(0.16, 0.018, 8, 18)), accMatAccent);
    chain.rotation.x = Math.PI / 2 + 0.25;
    chain.position.set(0, torsoH * 0.48, 0.03);
    const gem = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.055, 0)),
      getSharedMat(accCol.secondary, 'glossy', accCol.secondary, 0.4)
    );
    gem.position.set(0, torsoH * 0.36, torsoD * 0.5 + 0.035);
    torso.add(chain, gem);
  }

  // Scarf on Neck (living tail!)
  if (accList.includes('acc_scarf')) {
    const wrap = new THREE.Mesh(
      getRoundedBox(torsoW * 0.72, 0.095, torsoD + 0.11, 0.04, 2),
      accMatPrimary
    );
    wrap.position.set(0, torsoH * 0.485, 0);
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0.12, torsoH * 0.44, -(torsoD * 0.5 + 0.06));
    const tail = new THREE.Mesh(getRoundedBox(0.13, 0.34, 0.045, 0.02, 2), accMatSecondary);
    tail.position.set(0, -0.15, -0.02);
    tailPivot.add(tail);
    living.scarfTailPivot = tailPivot;
    torso.add(wrap, tailPivot);
  }

  // Chest Pin
  if (accList.includes('acc_pin')) {
    const pin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 6)), accMatAccent);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(torsoW * 0.24, torsoH * 0.2, torsoD * 0.5 + 0.045);
    torso.add(pin);
  }

  // Backpacks (City Backpack or Adventure Rucksack — flush back mount + clean shoulder straps wrapping front hoodie!)
  const hasBackpack = accList.includes('acc_backpack') || accList.includes('acc_adventure_pack');
  if (hasBackpack) {
    const isAdv = accList.includes('acc_adventure_pack');
    const bpPivot = new THREE.Group();
    const bpZ = -(torsoD * 0.5 + 0.072);
    bpPivot.position.set(0, -0.01, bpZ);
    bpPivot.userData.baseY = -0.01;

    const mainBag = new THREE.Mesh(
      getRoundedBox(0.42, isAdv ? 0.44 : 0.39, isAdv ? 0.19 : 0.15, 0.02, 1),
      accMatPrimary
    );
    mainBag.castShadow = true;
    const pocket = new THREE.Mesh(getRoundedBox(0.34, 0.17, 0.058, 0.014, 1), accMatSecondary);
    pocket.position.set(0, -0.09, -0.082);
    const buckle = new THREE.Mesh(getRoundedBox(0.082, 0.046, 0.035, 0.01, 1), accMatAccent);
    buckle.position.set(0, 0.015, -0.1);
    const topLoop = new THREE.Mesh(getRoundedBox(0.12, 0.042, 0.04, 0.01, 1), accMatSecondary);
    topLoop.position.set(0, 0.21, 0.01);
    bpPivot.add(mainBag, pocket, buckle, topLoop);

    if (isAdv) {
      const roll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.072, 0.44, 12)), accMatSecondary);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.27, 0);
      bpPivot.add(roll);
    }

    living.backpackPivot = bpPivot;
    applySlotTransform(bpPivot, config.transforms.accessories);
    torso.add(bpPivot);
  }

  // Decorative Origami Wings (offset cleanly behind backpack if both equipped -> zero overlap!)
  if (accList.includes('acc_wings')) {
    const zBack = hasBackpack ? -(torsoD * 0.5 + 0.25) : -(torsoD * 0.5 + 0.06);
    const buildWing = (side: -1 | 1) => {
      const wPivot = new THREE.Group();
      wPivot.position.set(side * 0.1, 0.12, zBack);
      const upperBlade = new THREE.Mesh(getRoundedBox(0.48, 0.2, 0.04, 0.02, 2), accMatPrimary);
      upperBlade.position.set(side * 0.25, 0.1, 0);
      upperBlade.rotation.z = side * 0.28;
      const lowerBlade = new THREE.Mesh(getRoundedBox(0.36, 0.15, 0.035, 0.018, 2), accMatSecondary);
      lowerBlade.position.set(side * 0.2, -0.07, 0);
      lowerBlade.rotation.z = -side * 0.12;
      wPivot.add(upperBlade, lowerBlade);
      return wPivot;
    };
    const wL = buildWing(-1);
    const wR = buildWing(1);
    living.wingLeftPivot = wL;
    living.wingRightPivot = wR;
    torso.add(wL, wR);
  }

  // ---- 9. SPECIAL UNIQUE IDENTITY ITEMS ----
  const spec = config.specialItem;
  if (spec && spec !== 'none') {
    if (spec === 'spec_floating_orb' || spec === 'spec_mini_robot' || spec === 'spec_geo_critter') {
      const compPivot = new THREE.Group();
      compPivot.position.set(0.78, 1.56, -0.1);
      if (spec === 'spec_floating_orb') {
        const core = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.13, 1)), specMatPrimary);
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.2, 0.02, 8, 20)), specMatSecondary);
        ring.rotation.x = Math.PI / 2.6;
        compPivot.add(core, ring);
      } else if (spec === 'spec_mini_robot') {
        const body = new THREE.Mesh(getRoundedBox(0.24, 0.22, 0.2, 0.06, 2), specMatPrimary);
        const visor = new THREE.Mesh(getRoundedBox(0.18, 0.08, 0.04, 0.02, 2), getSharedMat('#0F172A', 'glossy'));
        visor.position.set(0, 0.02, 0.1);
        const eyeL = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.04, 0.02)), specMatSecondary);
        eyeL.position.set(-0.045, 0.02, 0.12);
        const eyeR = eyeL.clone();
        eyeR.position.x = 0.045;
        const prop = new THREE.Mesh(getRoundedBox(0.22, 0.02, 0.04, 0.008, 2), specMatSecondary);
        prop.position.y = 0.15;
        compPivot.add(body, visor, eyeL, eyeR, prop);
      } else {
        // Cute Geometric Critter (original floating star-fox cube buddy!)
        const body = new THREE.Mesh(getRoundedBox(0.22, 0.19, 0.22, 0.07, 2), specMatPrimary);
        for (const side of [-1, 1]) {
          const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.12, 4)), specMatSecondary);
          ear.position.set(side * 0.075, 0.14, 0);
          ear.rotation.z = -side * 0.22;
          const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 8, 8)), getSharedMat('#0F172A', 'glossy'));
          eye.position.set(side * 0.05, 0.02, 0.11);
          compPivot.add(ear, eye);
        }
        compPivot.add(body);
      }
      living.companionPivot = compPivot;
      root.add(compPivot);
    } else if (spec === 'spec_particles') {
      const pGroup = new THREE.Group();
      const gemGeo = track(new THREE.OctahedronGeometry(0.048, 0));
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const m = new THREE.Mesh(gemGeo, i % 2 === 0 ? specMatPrimary : specMatSecondary);
        const baseY = 0.45 + (i % 4) * 0.38;
        m.position.set(Math.cos(ang) * 0.68, baseY, Math.sin(ang) * 0.68);
        m.userData.baseY = baseY;
        pGroup.add(m);
      }
      living.particleGroup = pGroup;
      root.add(pGroup);
    } else if (spec === 'spec_aura') {
      const auraMat = track(
        new THREE.MeshBasicMaterial({
          color: cssToHexNumber(specCol.primary),
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(track(new THREE.RingGeometry(0.56, 0.72, 28)), auraMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      living.auraRing = ring;
      root.add(ring);
    } else if (spec === 'spec_footstep_fx') {
      const puffGeo = track(new THREE.OctahedronGeometry(0.09, 0));
      for (let i = 0; i < 6; i++) {
        const puffMat = track(
          new THREE.MeshBasicMaterial({
            color: cssToHexNumber(i % 2 === 0 ? specCol.primary : specCol.secondary),
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
          })
        );
        const puff = new THREE.Mesh(puffGeo, puffMat);
        puff.visible = false;
        root.add(puff);
        living.footstepPool.push(puff);
      }
    }
  }

  // ---- 10. SOFT GROUND CONTACT SHADOW ----
  const shadowGeo = track(new THREE.CircleGeometry(0.54, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  // Compute exact triangle & unique material counts for performance transparency
  let triangleCount = 0;
  const matSet = new Set<THREE.Material>();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const geo = mesh.geometry;
      if (geo.index) triangleCount += geo.index.count / 3;
      else if (geo.attributes.position) triangleCount += geo.attributes.position.count / 3;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => matSet.add(m));
    }
  });

  // Apply base height scale multiplied by world NPC proportion factor (~2.16m tall matching NPCs)
  const finalScale = baseMeta.heightScale * CHARACTER_WORLD_SCALE;
  root.scale.setScalar(finalScale);
  root.userData.baseScale = finalScale;

  const controller = new CharacterAnimationController({
    config,
    root,
    torso,
    head,
    leftArm: leftArmPivot,
    rightArm: rightArmPivot,
    leftElbow: leftElbowPivot,
    rightElbow: rightElbowPivot,
    leftLeg: leftLegPivot,
    rightLeg: rightLegPivot,
    leftKnee: leftKneePivot,
    rightKnee: rightKneePivot,
    face: faceController,
    living,
  });

  return {
    root,
    torso,
    head,
    leftArmPivot,
    rightArmPivot,
    leftElbowPivot,
    rightElbowPivot,
    leftLegPivot,
    rightLegPivot,
    leftKneePivot,
    rightKneePivot,
    fishingRod,
    bobber,
    disposables,
    controller,
    faceController,
    triangleCount: Math.round(triangleCount),
    materialCount: matSet.size,
  };
}

export function disposeModularCharacterRig(rig: ModularCharacterRig) {
  rig.controller.dispose();
  for (const d of rig.disposables) {
    d.dispose();
  }
  rig.disposables.length = 0;
}

export function generateRandomCharacterConfig(): CharacterConfigJSON {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const bases: CharacterConfigJSON['baseModel'][] = ['base_01', 'base_02', 'base_03', 'base_04'];
  const skins = ['#FFE2C6', '#FBC99D', '#F5B583', '#E49B65', '#C27A48', '#FDE68A'];
  const palette = [
    '#EF4444', '#F97316', '#F59E0B', '#FACC15', '#10B981', '#0EA5E9',
    '#2563EB', '#8B5CF6', '#EC4899', '#1E293B', '#334155', '#F8FAFC',
  ];
  const hairPalette = ['#6B3E26', '#3B2314', '#1E293B', '#B45309', '#D97706', '#EF4444', '#0EA5E9', '#A855F7'];

  const hats = characterAssetLibrary.getAssetsByCategory('headwear').map((a) => a.id);
  const hairs = characterAssetLibrary.getAssetsByCategory('hair').map((a) => a.id);
  const tops = characterAssetLibrary.getAssetsByCategory('top').map((a) => a.id);
  const bottoms = characterAssetLibrary.getAssetsByCategory('bottom').map((a) => a.id);
  const shoes = characterAssetLibrary.getAssetsByCategory('shoes').map((a) => a.id);
  const accs = characterAssetLibrary.getAssetsByCategory('accessories').map((a) => a.id);
  const specials = characterAssetLibrary.getAssetsByCategory('special').map((a) => a.id);
  const sigs = characterAssetLibrary.getAssetsByCategory('signature').map((a) => a.id);
  const patterns: ClothingPatternId[] = ['solid', 'gradient', 'geo_lines', 'polkadot', 'abstract', 'adventure'];
  const emotions: CharacterConfigJSON['face']['emotion'][] = [
    'happy', 'very_happy', 'laughing', 'excited', 'wink', 'thinking', 'determined', 'love',
  ];
  const personalities: CharacterConfigJSON['personality'][] = [
    'cheerful', 'curious', 'calm', 'brave', 'shy', 'playful',
  ];

  const chosenEmotion = pick(emotions);
  const preset = characterAssetLibrary.getEmotionPreset(chosenEmotion);
  const chosenAccs = Array.from(new Set([pick(accs), ...(Math.random() > 0.5 ? [pick(accs)] : [])]));
  const primaryTop = pick(palette);

  const chosenBase = pick(bases);
  const chosenBottom = pick(bottoms);

  return {
    characterId: `char_${Date.now()}`,
    name: 'Karakter Acak',
    version: DEFAULT_CHARACTER_CONFIG.version,
    baseModel: chosenBase,
    skinColor: pick(skins),
    personality: pick(personalities),
    mood: 'happy',
    signatureDetail: pick(sigs) as CharacterConfigJSON['signatureDetail'],
    face: {
      eyes: preset.eyes,
      eyebrows: preset.eyebrows,
      mouth: preset.mouth,
      emotion: chosenEmotion,
      eyeColor: '#1E293B',
      blushColor: '#FB7185',
      lipColor: chosenBase === 'base_02' && chosenBottom === 'bot_skirt' ? '#E25059' : '#141824',
    },
    hair: {
      assetId: pick(hairs),
      color: pick(hairPalette),
      secondaryColor: pick(hairPalette),
    },
    clothing: {
      headwear: pick(hats),
      top: pick(tops),
      bottom: chosenBottom,
      shoes: pick(shoes),
    },
    accessories: chosenAccs,
    specialItem: Math.random() > 0.45 ? pick(specials) : 'none',
    colors: {
      headwear: { primary: primaryTop, secondary: '#FFFFFF', accent: pick(palette), patternColor: '#FFFFFF', pattern: 'solid', material: 'fabric' },
      top: { primary: primaryTop, secondary: '#F8FAFC', accent: pick(palette), patternColor: pick(palette), pattern: pick(patterns), material: 'fabric' },
      bottom: { primary: pick(['#2B3A55', '#1E293B', '#334155', '#4D5D3B', '#78350F', '#0284C7']), secondary: '#1E293B', accent: pick(palette), patternColor: '#94A3B8', pattern: 'solid', material: 'fabric' },
      shoes: { primary: primaryTop, secondary: '#FFFFFF', accent: pick(palette), patternColor: '#FFFFFF', pattern: 'solid', material: 'satin' },
      accessories: { primary: pick(palette), secondary: '#1E293B', accent: '#FACC15', patternColor: '#FFFFFF', pattern: 'solid', material: 'fabric' },
      special: { primary: pick(['#38BDF8', '#F472B6', '#34D399', '#FACC15', '#A855F7']), secondary: '#FEF08A', accent: '#FFFFFF', patternColor: '#FFFFFF', pattern: 'solid', material: 'glossy' },
    },
    transforms: {},
    bodyProportions: { ...DEFAULT_BODY_PROPORTIONS },
    updatedAt: Date.now(),
  };
}
