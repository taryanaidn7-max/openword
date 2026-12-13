import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ColliderBox, ElevatorDef, InteractZone } from './types';
import {
  AmusementParkAnimRefs,
  createAmusementParkRides,
  createEnterableSkyscraper,
  createRetailShopGroup,
  getPBRMat,
} from './AssetBuilder';

export const CHUNK_SIZE = 64;
export const CHUNK_LOAD_RADIUS = 3; // 7x7 chunks = 448m x 448m active window
export const CHUNK_UNLOAD_RADIUS = 4;
export const CELL_SIZE = 320;
export const WATER_SURFACE_Y = 0.04;

export const waterWaveUniform = { value: 0 };

let cachedWaterBumpTex: THREE.CanvasTexture | null = null;
function getWaterRippleBumpTexture(): THREE.CanvasTexture {
  if (cachedWaterBumpTex) return cachedWaterBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const h =
        Math.sin(u * 3 + Math.cos(v * 2)) * 0.35 +
        Math.cos(v * 4 - Math.sin(u * 2)) * 0.3 +
        Math.sin((u + v) * 6) * 0.2 +
        Math.cos((u - v) * 5) * 0.15;
      const val = Math.max(0, Math.min(255, Math.round(128 + h * 115)));
      const idx = (y * 256 + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedWaterBumpTex = tex;
  return tex;
}

export function updateWaterWaves(elapsed: number) {
  waterWaveUniform.value = elapsed;
  if (cachedWaterBumpTex) {
    cachedWaterBumpTex.offset.set((elapsed * 0.028) % 1, (elapsed * 0.019) % 1);
  }
}

export function createWavyWaterMaterial(color: number, opacity = 0.85): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.12,
    metalness: 0.24,
    transparent: true,
    opacity,
    bumpMap: getWaterRippleBumpTexture(),
    bumpScale: 0.036,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterWaveUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterTime;
        varying float vWaveCrest;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec4 wPosN = modelMatrix * vec4(position, 1.0);
        float dHx = (
          0.42 * cos(wPosN.x * 0.42 + uWaterTime * 2.1) * cos(wPosN.z * 0.36 + uWaterTime * 1.6)
          + 0.36 * cos((wPosN.x * 0.72 - wPosN.z * 0.55) * 0.55 - uWaterTime * 2.5) * 0.5
          - 0.25 * sin(wPosN.x * 0.9 + wPosN.z * 0.8 + uWaterTime * 3.0)
        ) * 0.08;
        float dHz = (
          -0.36 * sin(wPosN.x * 0.42 + uWaterTime * 2.1) * sin(wPosN.z * 0.36 + uWaterTime * 1.6)
          - 0.28 * cos((wPosN.x * 0.72 - wPosN.z * 0.55) * 0.55 - uWaterTime * 2.5) * 0.5
          - 0.22 * sin(wPosN.x * 0.9 + wPosN.z * 0.8 + uWaterTime * 3.0)
        ) * 0.08;
        objectNormal = normalize(vec3(-dHx, 1.0, -dHz));`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPosV = modelMatrix * vec4(transformed, 1.0);
        float w1 = sin(wPosV.x * 0.42 + uWaterTime * 2.1) * cos(wPosV.z * 0.36 + uWaterTime * 1.6);
        float w2 = sin((wPosV.x * 0.72 - wPosV.z * 0.55) * 0.55 - uWaterTime * 2.5) * 0.55;
        float w3 = cos(wPosV.x * 0.9 + wPosV.z * 0.8 + uWaterTime * 3.0) * 0.28;
        float waveH = (w1 + w2 + w3) * 0.085;
        transformed.y += waveH;
        vWaveCrest = clamp((waveH + 0.08) * 3.8, 0.0, 1.0);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vWaveCrest;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 foamTint = vec3(0.75, 0.95, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, foamTint, smoothstep(0.58, 1.0, vWaveCrest) * 0.28);`
      );
  };
  return mat;
}

export type MacroBiome = 'core' | 'city' | 'village' | 'lake' | 'hills';

export interface InteriorBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY?: number;
  ceilingY: number;
  name: string;
  bedX?: number;
  bedY?: number;
  bedZ?: number;
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  rampAxis?: 'x' | 'z';
  rampStartY?: number;
  rampEndY?: number;
}

export function evaluateWalkableSurfaceY(w: WalkableSurface, x: number, z: number): number {
  if (!w.rampAxis || w.rampStartY === undefined || w.rampEndY === undefined) {
    return w.topY;
  }
  const t =
    w.rampAxis === 'x'
      ? THREE.MathUtils.clamp((x - w.minX) / Math.max(0.01, w.maxX - w.minX), 0, 1)
      : THREE.MathUtils.clamp((z - w.minZ) / Math.max(0.01, w.maxZ - w.minZ), 0, 1);
  return THREE.MathUtils.lerp(w.rampStartY, w.rampEndY, t);
}

export interface TrainStationDef {
  id: string;
  name: string;
  cityName: string;
  x: number;
  z: number;
  rotY: number;
  loopDist: number;
}

export interface RailSample {
  x: number;
  z: number;
  yaw: number;
}

export interface RoadSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
  lenSq: number;
  mx: number;
  mz: number;
  isTunnel?: boolean;
  isTunnelPortal?: boolean;
}

export interface LakeDef {
  x: number;
  z: number;
  r: number;
  pierX: number;
  pierZ: number;
}

interface MacroCellData {
  mx: number;
  mz: number;
  biome: MacroBiome;
  hubX: number;
  hubZ: number;
  roadSegs: RoadSeg[];
  lake: LakeDef | null;
}

// =========================================================================
// GRAND CLOSED-LOOP RAILWAY CONNECTING MULTIPLE CITIES & STATIONS
// =========================================================================
interface RailPoint {
  x: number;
  z: number;
  dist: number;
  yaw: number;
}

const RAIL_CONTROL_PTS: [number, number][] = [
  [-170, -70],
  [0, -70],
  [170, -70],
  [275, -96],
  [320, -165],
  [320, -240], // Stasiun Kota Timur
  [316, -345],
  [235, -468],
  [110, -532],
  [0, -540],   // Stasiun Kota Utara
  [-110, -532],
  [-235, -468],
  [-316, -345],
  [-320, -240], // Stasiun Kota Barat
  [-320, -165],
  [-275, -96],
];

function buildClosedRailSamples(): { points: RailPoint[]; totalLen: number } {
  const rawPts: THREE.Vector3[] = [];
  const n = RAIL_CONTROL_PTS.length;
  const steps = 24;

  // Keep Core City straightaway [-170..-70] -> [170..-70] exact, curve the outer multi-city loop
  for (let i = 0; i < n; i++) {
    const [ax, az] = RAIL_CONTROL_PTS[i];
    const [bx, bz] = RAIL_CONTROL_PTS[(i + 1) % n];

    // Straight leg across Kota Utama
    if (i === 0 || i === 1) {
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        rawPts.push(new THREE.Vector3(ax + (bx - ax) * t, 0, az + (bz - az) * t));
      }
      continue;
    }

    // Smooth Catmull-Rom interpolation for curved city connectors
    const p0 = RAIL_CONTROL_PTS[(i - 1 + n) % n];
    const p1 = [ax, az];
    const p2 = [bx, bz];
    const p3 = RAIL_CONTROL_PTS[(i + 2) % n];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      rawPts.push(new THREE.Vector3(x, 0, z));
    }
  }

  // Lightly smooth the straight-to-curve junction while keeping Core City crossings fixed at Z=-70
  const m = rawPts.length;
  for (let pass = 0; pass < 3; pass++) {
    const copy = rawPts.map((p) => p.clone());
    for (let i = 0; i < m; i++) {
      const cur = copy[i];
      if (Math.abs(cur.x) < 155 && Math.abs(cur.z + 70) < 1.5) continue;
      const prev = copy[(i - 1 + m) % m];
      const next = copy[(i + 1) % m];
      rawPts[i].set(
        prev.x * 0.25 + cur.x * 0.5 + next.x * 0.25,
        0,
        prev.z * 0.25 + cur.z * 0.5 + next.z * 0.25
      );
    }
  }

  const points: RailPoint[] = [];
  let accum = 0;
  for (let i = 0; i < m; i++) {
    if (i > 0) {
      accum += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
    }
    const prev = rawPts[(i - 1 + m) % m];
    const next = rawPts[(i + 1) % m];
    const yaw = Math.atan2(-(next.z - prev.z), next.x - prev.x);
    points.push({ x: rawPts[i].x, z: rawPts[i].z, dist: accum, yaw });
  }
  const closingSeg = Math.hypot(rawPts[0].x - rawPts[m - 1].x, rawPts[0].z - rawPts[m - 1].z);
  const totalLen = accum + closingSeg;

  return { points, totalLen };
}

const RAIL_DATA = buildClosedRailSamples();
export const RAIL_LOOP_POINTS = RAIL_DATA.points;
export const RAIL_LOOP_LENGTH = RAIL_DATA.totalLen;

function findClosestRailDist(tx: number, tz: number): number {
  let bestD = Infinity;
  let bestLoopDist = 0;
  for (const pt of RAIL_LOOP_POINTS) {
    const d = Math.hypot(pt.x - tx, pt.z - tz);
    if (d < bestD) {
      bestD = d;
      bestLoopDist = pt.dist;
    }
  }
  return bestLoopDist;
}

export const TRAIN_STATIONS: TrainStationDef[] = [
  {
    id: 'st_core',
    name: 'Stasiun Kota Utama',
    cityName: 'Kota Utama',
    x: 20,
    z: -77,
    rotY: 0,
    loopDist: findClosestRailDist(20, -70),
  },
  {
    id: 'st_east',
    name: 'Stasiun Kota Timur',
    cityName: 'Kota Timur',
    x: 328,
    z: -240,
    rotY: -Math.PI / 2,
    loopDist: findClosestRailDist(320, -240),
  },
  {
    id: 'st_north',
    name: 'Stasiun Bukit Utara',
    cityName: 'Kota Bukit Utara',
    x: 0,
    z: -548,
    rotY: Math.PI,
    loopDist: findClosestRailDist(0, -540),
  },
  {
    id: 'st_west',
    name: 'Stasiun Lembah Barat',
    cityName: 'Kota Lembah Barat',
    x: -328,
    z: -240,
    rotY: Math.PI / 2,
    loopDist: findClosestRailDist(-320, -240),
  },
];

export function sampleRailAtDist(distInput: number): RailSample {
  const len = RAIL_LOOP_LENGTH;
  const d = ((distInput % len) + len) % len;
  const pts = RAIL_LOOP_POINTS;
  const count = pts.length;

  // Binary search on sorted dist
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }

  const a = pts[lo];
  const b = pts[(lo + 1) % count];
  const segLen = lo === count - 1 ? len - a.dist : b.dist - a.dist;
  const t = segLen > 0.0001 ? (d - a.dist) / segLen : 0;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  let dyaw = b.yaw - a.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  const yaw = a.yaw + dyaw * t;
  return { x, z, yaw };
}

function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number, lenSq: number): number {
  if (lenSq < 0.0001) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  let t = ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * (bx - ax);
  const projZ = az + t * (bz - az);
  const dx = px - projX;
  const dz = pz - projZ;
  return dx * dx + dz * dz;
}

interface RailChunkBox {
  start: number;
  end: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const RAIL_CHUNK_BOXES: RailChunkBox[] = (() => {
  const boxes: RailChunkBox[] = [];
  const pts = RAIL_LOOP_POINTS;
  const n = pts.length;
  const stride = 24;
  for (let start = 0; start < n; start += stride) {
    const end = Math.min(n, start + stride);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = start; i < end; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (a.x < minX) minX = a.x;
      if (a.x > maxX) maxX = a.x;
      if (a.z < minZ) minZ = a.z;
      if (a.z > maxZ) maxZ = a.z;
      if (b.x < minX) minX = b.x;
      if (b.x > maxX) maxX = b.x;
      if (b.z < minZ) minZ = b.z;
      if (b.z > maxZ) maxZ = b.z;
    }
    boxes.push({ start, end, minX, maxX, minZ, maxZ });
  }
  return boxes;
})();

function getMinDistToRailLoop(x: number, z: number): number {
  // Broad bounding reject for infinite chunks far outside the railway loop
  if (x < -360 || x > 360 || z < -580 || z > -35) return 999;

  let minSq = 999999;
  const pts = RAIL_LOOP_POINTS;
  const n = pts.length;

  for (let bi = 0; bi < RAIL_CHUNK_BOXES.length; bi++) {
    const box = RAIL_CHUNK_BOXES[bi];
    const dxBox = x < box.minX ? box.minX - x : x > box.maxX ? x - box.maxX : 0;
    const dzBox = z < box.minZ ? box.minZ - z : z > box.maxZ ? z - box.maxZ : 0;
    if (dxBox * dxBox + dzBox * dzBox >= minSq) continue;

    for (let i = box.start; i < box.end; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = distToSegmentSq(x, z, a.x, a.z, b.x, b.z, dx * dx + dz * dz);
      if (dSq < minSq) minSq = dSq;
    }
  }
  return Math.sqrt(minSq);
}

// =========================================================================
// INTER-CITY SUSPENDED MONORAIL / KRL GANTUNG LOOP (5 CITIES, ~2.24 KM!)
// =========================================================================
export interface CableCarTowerDef {
  x: number;
  z: number;
  height: number;
  isStation?: boolean;
  stationId?: string;
  stationName?: string;
}

export interface CableCarStationDef {
  id: string;
  name: string;
  x: number;
  z: number;
  towerHeight: number;
  loopDist: number;
}

export interface CableCarSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const CABLE_CAR_TOWERS: CableCarTowerDef[] = [
  // 1. Core City Central Station (dead-straight NE tangent, wide curve clearance)
  { x: -10, z: -13, height: 17.2, isStation: true, stationId: 'cc_central', stationName: 'Stasiun KRL Gantung Pusat Kota' },
  { x: 30, z: -52, height: 18.0 },
  { x: 34, z: -128, height: 19.0 },
  { x: -4, z: -206, height: 19.5 },
  { x: -26, z: -272, height: 19.0 },
  // 2. Outer Northern City (Kota Utara downtown plaza, gentle tangent < 10 deg)
  { x: 14, z: -332, height: 17.5, isStation: true, stationId: 'cc_north_city', stationName: 'Stasiun KRL Gantung Kota Utara' },
  { x: 74, z: -368, height: 19.5 },
  { x: 168, z: -368, height: 20.5 },
  { x: 258, z: -302, height: 21.5 },
  { x: 312, z: -196, height: 21.0 },
  { x: 322, z: -84, height: 19.0 },
  // 3. Outer Eastern City (Kota Timur downtown plaza, dead-straight N->S tangent)
  { x: 320, z: -6, height: 17.5, isStation: true, stationId: 'cc_east_city', stationName: 'Stasiun KRL Gantung Kota Timur' },
  { x: 316, z: 76, height: 19.0 },
  { x: 286, z: 190, height: 21.0 },
  { x: 214, z: 298, height: 20.0 },
  { x: 112, z: 366, height: 18.5 },
  { x: 44, z: 384, height: 18.0 },
  // 4. South Landmass across Grand Lake (Danau Selatan, dead-straight E->W tangent)
  { x: -24, z: 384, height: 17.5, isStation: true, stationId: 'cc_south_lake', stationName: 'Stasiun KRL Gantung Danau Selatan' },
  { x: -98, z: 382, height: 18.0 },
  { x: -198, z: 346, height: 19.0 },
  { x: -284, z: 270, height: 21.0 },
  { x: -324, z: 182, height: 20.5 },
  // 5. Outer Western City (Kota Barat downtown plaza, gentle S->N tangent)
  { x: -330, z: 108, height: 17.5, isStation: true, stationId: 'cc_west_city', stationName: 'Stasiun KRL Gantung Kota Barat' },
  { x: -322, z: 46, height: 18.5 },
  { x: -272, z: 10, height: 19.5 },
  { x: -186, z: 16, height: 19.0 },
  { x: -108, z: 28, height: 18.5 },
  { x: -52, z: 18, height: 17.8 },
];

// Smooth dense closed spline (~252 pts) for overhead steel monorail box-girder & articulated KRL cars
const MONORAIL_SAMPLES_PER_SEG = 9;
interface MonorailSplinePt {
  x: number;
  y: number;
  z: number;
  cumDist: number;
}

let cachedMonorailSpline: MonorailSplinePt[] | null = null;
let cachedMonorailLoopLen = 1;
let cachedStationLoopDists: Map<string, number> | null = null;

function ensureMonorailSpline(): MonorailSplinePt[] {
  if (cachedMonorailSpline) return cachedMonorailSpline;

  const ctrlPts = CABLE_CAR_TOWERS.map((t) => {
    const groundY = Math.max(0, getTerrainHeight(t.x, t.z));
    const beamY = Math.max(t.height, groundY + 13.0);
    return new THREE.Vector3(t.x, beamY, t.z);
  });
  const curve = new THREE.CatmullRomCurve3(ctrlPts, true, 'centripetal', 0.5);
  const totalSamples = CABLE_CAR_TOWERS.length * MONORAIL_SAMPLES_PER_SEG;
  const rawPts: { x: number; y: number; z: number }[] = [];

  for (let i = 0; i < totalSamples; i++) {
    const p = curve.getPoint(i / totalSamples);
    const groundY = Math.max(0, getTerrainHeight(p.x, p.z));
    rawPts.push({
      x: p.x,
      y: Math.max(p.y, groundY + 12.0),
      z: p.z,
    });
  }

  // Keep station indices pinned while applying 2-pass gentle horizontal + vertical smoothing
  const stationSampleIndices = new Set<number>();
  CABLE_CAR_TOWERS.forEach((t, idx) => {
    if (t.isStation) {
      const centerIdx = idx * MONORAIL_SAMPLES_PER_SEG;
      stationSampleIndices.add(centerIdx);
      stationSampleIndices.add((centerIdx - 1 + totalSamples) % totalSamples);
      stationSampleIndices.add((centerIdx + 1) % totalSamples);
    }
  });

  for (let pass = 0; pass < 2; pass++) {
    const copy = rawPts.map((p) => ({ x: p.x, y: p.y, z: p.z }));
    for (let i = 0; i < totalSamples; i++) {
      const prev = copy[(i - 1 + totalSamples) % totalSamples];
      const next = copy[(i + 1) % totalSamples];
      rawPts[i].y = Math.max(rawPts[i].y, prev.y * 0.25 + copy[i].y * 0.5 + next.y * 0.25);
      if (!stationSampleIndices.has(i)) {
        rawPts[i].x = prev.x * 0.22 + copy[i].x * 0.56 + next.x * 0.22;
        rawPts[i].z = prev.z * 0.22 + copy[i].z * 0.56 + next.z * 0.22;
      }
    }
  }

  const pts: MonorailSplinePt[] = [];
  let acc = 0;
  for (let i = 0; i < totalSamples; i++) {
    if (i > 0) {
      acc += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
    }
    pts.push({ x: rawPts[i].x, y: rawPts[i].y, z: rawPts[i].z, cumDist: acc });
  }
  acc += Math.hypot(rawPts[0].x - rawPts[totalSamples - 1].x, rawPts[0].z - rawPts[totalSamples - 1].z);
  cachedMonorailLoopLen = Math.max(1, acc);
  cachedMonorailSpline = pts;

  cachedStationLoopDists = new Map<string, number>();
  CABLE_CAR_TOWERS.forEach((t, idx) => {
    if (t.isStation && t.stationId) {
      const sampleIdx = idx * MONORAIL_SAMPLES_PER_SEG;
      cachedStationLoopDists!.set(t.stationId, pts[sampleIdx].cumDist);
    }
  });

  // Update station loopDist values in-place so consumers have exact spline distances
  for (const st of CABLE_CAR_STATIONS) {
    const d = cachedStationLoopDists.get(st.id);
    if (d !== undefined) st.loopDist = d;
  }

  return pts;
}

export function getMonorailSplinePoints(): { x: number; y: number; z: number }[] {
  return ensureMonorailSpline();
}

export function getMonorailLoopLength(): number {
  ensureMonorailSpline();
  return cachedMonorailLoopLen;
}

// Coarse polygon for fast SVG minimap & world map rendering (3 points per segment = 84 smooth vertices)
export const CABLE_CAR_LOOP_POINTS: { x: number; z: number }[] = (() => {
  const ctrl = CABLE_CAR_TOWERS.map((t) => new THREE.Vector3(t.x, 0, t.z));
  const c = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.5);
  const res: { x: number; z: number }[] = [];
  const count = CABLE_CAR_TOWERS.length * 3;
  for (let i = 0; i < count; i++) {
    const p = c.getPoint(i / count);
    res.push({ x: p.x, z: p.z });
  }
  return res;
})();

export const CABLE_CAR_LOOP_LENGTH: number = (() => {
  let acc = 0;
  const n = CABLE_CAR_LOOP_POINTS.length;
  for (let i = 0; i < n; i++) {
    const a = CABLE_CAR_LOOP_POINTS[i];
    const b = CABLE_CAR_LOOP_POINTS[(i + 1) % n];
    acc += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return acc;
})();

export const CABLE_CAR_STATIONS: CableCarStationDef[] = CABLE_CAR_TOWERS
  .map((t, idx) =>
    t.isStation && t.stationId && t.stationName
      ? {
          id: t.stationId,
          name: t.stationName,
          x: t.x,
          z: t.z,
          towerHeight: t.height,
          loopDist: (idx / CABLE_CAR_TOWERS.length) * CABLE_CAR_LOOP_LENGTH,
        }
      : null
  )
  .filter((s): s is CableCarStationDef => s !== null);

export function sampleCableCarAtDist(dist: number): CableCarSample {
  const pts = ensureMonorailSpline();
  const totalLen = cachedMonorailLoopLen;
  const n = pts.length;
  const wrapped = ((dist % totalLen) + totalLen) % totalLen;

  // Binary search along monotonic cumDist
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].cumDist <= wrapped) lo = mid;
    else hi = mid - 1;
  }

  const a = pts[lo];
  const b = pts[(lo + 1) % n];
  const nextDist = lo === n - 1 ? totalLen : b.cumDist;
  const segLen = Math.max(0.001, nextDist - a.cumDist);
  const t = THREE.MathUtils.clamp((wrapped - a.cumDist) / segLen, 0, 1);

  return {
    x: THREE.MathUtils.lerp(a.x, b.x, t),
    y: THREE.MathUtils.lerp(a.y, b.y, t),
    z: THREE.MathUtils.lerp(a.z, b.z, t),
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
  };
}

// =========================================================================
// GRAND CITY-SIZED LAKE (DANAU RAYA), LONG SUSPENSION BRIDGE & RAIL OVERPASS
// =========================================================================
export const GRAND_LAKE_BOUNDS = {
  minX: -148,
  maxX: 148,
  minZ: 125.5,
  maxZ: 345,
};

export function getGrandBridgeHeight(x: number, z: number): number {
  if (Math.abs(x) > 7.1 || z < 105 || z > 365) return 0;
  const deckMax = 7.4;
  if (z < 152) {
    const t = smoothstep(105, 152, z);
    return THREE.MathUtils.lerp(0.16, deckMax, t);
  }
  if (z <= 318) return deckMax;
  const t = smoothstep(318, 365, z);
  return THREE.MathUtils.lerp(deckMax, 0.16, t);
}

/**
 * Elevated Arch Flyover Bridge relocated onto Main North Ave (X = 0, Z in [-92.5, -47.5]),
 * aligned straight with the Northern Mountain Tunnel so traffic flows cleanly OVER passing trains!
 */
export function getRailwayOverpassHeight(x: number, z: number): number {
  if (Math.abs(x) > 6.6 || z < -92.5 || z > -47.5) return 0;
  const deckTop = 5.25;
  const rampRise = deckTop - 0.16;
  if (z < -77.5) {
    return 0.16 + THREE.MathUtils.clamp((z - -92.5) / 15.0, 0, 1) * rampRise;
  }
  if (z <= -62.5) {
    return deckTop;
  }
  return 0.16 + THREE.MathUtils.clamp((-47.5 - z) / 15.0, 0, 1) * rampRise;
}

// =========================================================================
// DEDICATED INTER-CITY NAVIGABLE RIVER ("SUNGAI LINTAS KOTA") & BOAT BRIDGES
// Zero overlap with Core City streets; links Danau Raya <-> Danau Biru <-> Outer Cities!
// =========================================================================
export const INTER_CITY_RIVER_HALF_WIDTH = 10.2;

export function getInterCityRiverCenterX(z: number): number {
  // Inside Core City east corridor: runs cleanly at X = 146 (41m east of X=105 East Ring Road),
  // gently curving into Danau Biru (X=142 at Z=20) and Danau Raya (X=132 at Z=128)
  if (z >= -135 && z <= 132) {
    if (z >= 20) {
      const t = smoothstep(20, 132, z);
      return THREE.MathUtils.lerp(141, 130, t);
    }
    const t = smoothstep(-50, 20, z);
    return THREE.MathUtils.lerp(146, 141, t);
  }
  if (z < -135) {
    const dz = -135 - z;
    return 146 + Math.sin(dz * 0.0044) * 58 + Math.sin(dz * 0.0017) * 26;
  }
  // Continuing south out of Danau Raya (z > 342) toward southern cities
  const dz = z - 342;
  return 126 + Math.sin(dz * 0.0045) * 54;
}

export function getEastRiverCenterZ(x: number): number {
  // Branches straight East out of Danau Biru (X >= 134) toward Kota Timur & endless eastern cities!
  const dx = Math.max(0, x - 134);
  return 20 + Math.sin(dx * 0.0048) * 44;
}

/**
 * Returns 0 on dry land, smoothly ramping to 1 in the center of the navigable inter-city river channel.
 */
export function getInterCityRiverDepth(x: number, z: number): number {
  let depth = 0;

  // 1. North-South Main Inter-City River (skips middle of Danau Raya Z in [132..340] where Grand Lake owns the water)
  if (z <= 136 || z >= 338) {
    const rx = getInterCityRiverCenterX(z);
    const dx = Math.abs(x - rx);
    if (dx < INTER_CITY_RIVER_HALF_WIDTH + 9) {
      depth = Math.max(depth, smoothstep(INTER_CITY_RIVER_HALF_WIDTH + 8, INTER_CITY_RIVER_HALF_WIDTH - 2.5, dx));
    }
  }

  // 2. East Inter-City River Branch flowing from Danau Biru (X >= 134) to Kota Timur & beyond
  if (x >= 132) {
    const rz = getEastRiverCenterZ(x);
    const dz = Math.abs(z - rz);
    if (dz < INTER_CITY_RIVER_HALF_WIDTH + 9) {
      const eastFade = smoothstep(132, 146, x);
      const dEast = smoothstep(INTER_CITY_RIVER_HALF_WIDTH + 8, INTER_CITY_RIVER_HALF_WIDTH - 2.5, dz) * eastFade;
      if (dEast > depth) depth = dEast;
    }
  }

  return depth;
}

/**
 * High Boat-Clearance Bridge carrying Core East Connector Road (Z = -105) over the Inter-City River at X = 146.
 * Deck top = 4.65m (underside ~4.2m > water surface 0.04m -> >4.1m clearance for boats & jetskis!).
 */
export function getCoreEastRiverBridgeHeight(x: number, z: number): number {
  if (Math.abs(z + 105) > 7.2 || x < 110 || x > 161.5) return 0;
  const deckTop = 4.64;
  const rampRise = deckTop - 0.16;
  if (x < 130) {
    return 0.16 + smoothstep(110, 130, x) * rampRise;
  }
  return deckTop;
}

/**
 * Smooth elevated steel railway bridge lift wherever the railway loop crosses the Inter-City River,
 * allowing boats & jetskis to glide cleanly underneath passing trains!
 */
export function getRailBridgeY(x: number, z: number): number {
  const rd = getInterCityRiverDepth(x, z);
  if (rd <= 0.005) return 0;
  return 4.35 * smoothstep(0.005, 0.36, rd);
}

// =========================================================================
// INFINITE PROCEDURAL MACRO-CELLS, CURVY ROADS, T-JUNCTIONS & BIOMES
// =========================================================================
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2D(x: number, z: number, salt = 0): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function getMacroCellCoords(x: number, z: number): { mx: number; mz: number } {
  return {
    mx: Math.floor((x + CELL_SIZE / 2) / CELL_SIZE),
    mz: Math.floor((z + CELL_SIZE / 2) / CELL_SIZE),
  };
}

export function getMacroBiome(mx: number, mz: number): MacroBiome {
  if (mx === 0 && mz === 0) return 'core';
  if (mx === 0 && mz === 1) return 'village'; // South Landmass across Grand Lake!
  if (mx === 0 && mz === 2) return 'city';    // Bustling South City connected beyond the Long Bridge!
  // Force major bustling cities at all 3 outer Train Station hubs AND right beyond main tunnels!
  if (
    (mx === 1 && mz === -1) ||
    (mx === -1 && mz === -1) ||
    (mx === 0 && mz === -2) ||
    (mx === -1 && mz === 0) ||
    (mx === 0 && mz === -1) ||
    (mx === 1 && mz === 0)
  ) {
    return 'city';
  }
  const h = hash2D(mx, mz, 777);
  if (h < 0.36) return 'city';
  if (h < 0.68) return 'village';
  if (h < 0.84) return 'lake';
  return 'hills';
}

function hasHorizontalEdge(mx: number, mz: number): boolean {
  // Top edge of cell (mx, mz) at z = mz * 320 - 160
  if (mx === 0 && mz === 1) return false; // Spanned by the Grand Long Suspension Bridge instead of flat procedural road!
  if (mx === 0 && mz === 2) return true;  // South Landmass connects straight into South City!
  if (mx === 0 && mz === 0) return true;  // North Tunnel exit
  return mz % 2 === 0 || hash2D(mx, mz, 501) > 0.34;
}

function hasVerticalEdge(mx: number, mz: number): boolean {
  // Left edge of cell (mx, mz) at x = mx * 320 - 160
  if ((mx === 0 || mx === 1) && mz === 0) return true; // Core West Tunnel & East exit
  if ((mx === 0 || mx === 1) && mz === 1) return false; // Keep Grand Lake east/west peninsulas intact without submerged roads
  return mx % 2 === 0 || hash2D(mx, mz, 601) > 0.34;
}

function getHorizontalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeZ = mz * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: 0, z: edgeZ }; // North tunnel alignment
  if (mx === 0 && mz === -1) return { x: 0, z: edgeZ };
  if (mx === 0 && mz === 2) return { x: 0, z: edgeZ }; // South Bridge highway alignment
  const centerX = mx * CELL_SIZE;
  const offset = (hash2D(mx, mz, 22) - 0.5) * 140;
  return { x: centerX + offset, z: edgeZ };
}

function getVerticalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeX = mx * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: edgeX, z: 0 }; // West tunnel alignment
  if (mx === 1 && mz === 0) return { x: edgeX, z: -105 }; // East core ring alignment
  const centerZ = mz * CELL_SIZE;
  const offset = (hash2D(mx, mz, 11) - 0.5) * 140;
  return { x: edgeX, z: centerZ + offset };
}

const macroCellCache = new Map<string, MacroCellData>();

export function getMacroCellData(mx: number, mz: number): MacroCellData {
  const key = `${mx},${mz}`;
  const cached = macroCellCache.get(key);
  if (cached) return cached;

  const biome = getMacroBiome(mx, mz);
  const cx = mx * CELL_SIZE;
  const cz = mz * CELL_SIZE;

  const roadSegs: RoadSeg[] = [];
  let lake: LakeDef | null = null;

  if (biome === 'core') {
    // Core City roads are constructed directly by WorldBuilder; connect outer tunnel stubs cleanly
    const coreData: MacroCellData = { mx, mz, biome, hubX: 0, hubZ: 0, roadSegs, lake: null };
    macroCellCache.set(key, coreData);
    return coreData;
  }

  // Internal junction / city center hub
  let hubX = cx + (hash2D(mx, mz, 33) - 0.5) * (biome === 'city' ? 40 : 100);
  let hubZ = cz + (hash2D(mx, mz, 44) - 0.5) * (biome === 'city' ? 40 : 100);
  if (mx === 1 && mz === -1) {
    hubX = 310;
    hubZ = -310;
  } else if (mx === -1 && mz === -1) {
    hubX = -310;
    hubZ = -310;
  } else if (mx === 0 && mz === -2) {
    hubX = 0;
    hubZ = -635;
  } else if (mx === -1 && mz === 0) {
    hubX = -320;
    hubZ = 0;
  } else if (mx === 0 && mz === -1) {
    hubX = 0;
    hubZ = -320;
  } else if (mx === 1 && mz === 0) {
    hubX = 320;
    hubZ = -20;
  } else if (mx === 0 && mz === 1) {
    // South Landmass town sits cleanly on the dry southern shore across Grand Lake!
    hubX = 0;
    hubZ = 420;
  }

  if (biome === 'lake') {
    const lx = cx + (hash2D(mx, mz, 81) - 0.5) * 70;
    const lz = cz + (hash2D(mx, mz, 82) - 0.5) * 70;
    const lr = 42 + hash2D(mx, mz, 83) * 18;
    lake = {
      x: lx,
      z: lz,
      r: lr,
      pierX: lx - lr + 4,
      pierZ: lz,
    };
  }

  // Gather active edge ports for this cell
  interface Port {
    x: number;
    z: number;
    inX: number;
    inZ: number;
  }
  const ports: Port[] = [];
  if (hasHorizontalEdge(mx, mz)) {
    const p = getHorizontalPort(mx, mz);
    ports.push({ x: p.x, z: p.z, inX: 0, inZ: 1 });
  }
  if (hasHorizontalEdge(mx, mz + 1)) {
    const p = getHorizontalPort(mx, mz + 1);
    ports.push({ x: p.x, z: p.z, inX: 0, inZ: -1 });
  }
  if (hasVerticalEdge(mx, mz)) {
    const p = getVerticalPort(mx, mz);
    ports.push({ x: p.x, z: p.z, inX: 1, inZ: 0 });
  }
  if (hasVerticalEdge(mx + 1, mz)) {
    const p = getVerticalPort(mx + 1, mz);
    ports.push({ x: p.x, z: p.z, inX: -1, inZ: 0 });
  }

  const pushSeg = (ax: number, az: number, bx: number, bz: number, isTunnel = false, isTunnelPortal = false) => {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1) return;
    roadSegs.push({
      ax,
      az,
      bx,
      bz,
      len: Math.sqrt(lenSq),
      lenSq,
      mx: (ax + bx) * 0.5,
      mz: (az + bz) * 0.5,
      isTunnel,
      isTunnelPortal,
    });
  };

  if (biome === 'city') {
    // True dense 3x3 Urban Street Grid (4 N-S avenues x 4 E-W avenues = 9 city blocks!)
    const gridOffsets = [-84, -28, 28, 84];
    for (let r = 0; r < gridOffsets.length; r++) {
      const oz = hubZ + gridOffsets[r];
      for (let c = 0; c < gridOffsets.length - 1; c++) {
        // Split each 56m block into 2 clean 28m segments for smooth chunk culling & traffic turns
        const x0 = hubX + gridOffsets[c];
        const x1 = hubX + gridOffsets[c + 1];
        const xm = (x0 + x1) * 0.5;
        pushSeg(x0, oz, xm, oz);
        pushSeg(xm, oz, x1, oz);
      }
    }
    for (let c = 0; c < gridOffsets.length; c++) {
      const ox = hubX + gridOffsets[c];
      for (let r = 0; r < gridOffsets.length - 1; r++) {
        const z0 = hubZ + gridOffsets[r];
        const z1 = hubZ + gridOffsets[r + 1];
        const zm = (z0 + z1) * 0.5;
        pushSeg(ox, z0, ox, zm);
        pushSeg(ox, zm, ox, z1);
      }
    }

    // Connect each outer highway border port smoothly into the nearest perimeter city intersection
    ports.forEach((pt) => {
      let targetX = hubX;
      let targetZ = hubZ;
      if (pt.inZ === 1) {
        targetZ = hubZ - 84;
        targetX = hubX + (pt.x < hubX ? -28 : 28);
      } else if (pt.inZ === -1) {
        targetZ = hubZ + 84;
        targetX = hubX + (pt.x < hubX ? -28 : 28);
      } else if (pt.inX === 1) {
        targetX = hubX - 84;
        targetZ = hubZ + (pt.z < hubZ ? -28 : 28);
      } else {
        targetX = hubX + 84;
        targetZ = hubZ + (pt.z < hubZ ? -28 : 28);
      }

      const ctrlX = pt.x + pt.inX * 36;
      const ctrlZ = pt.z + pt.inZ * 36;
      const steps = 4;
      let prevX = pt.x;
      let prevZ = pt.z;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const nx = omt * omt * pt.x + 2 * omt * t * ctrlX + t * t * targetX;
        const nz = omt * omt * pt.z + 2 * omt * t * ctrlZ + t * t * targetZ;
        pushSeg(prevX, prevZ, nx, nz);
        prevX = nx;
        prevZ = nz;
      }
    });
  } else {
    // Build smooth quadratic Bezier curves from each active port into the cell's internal junction/curve
    ports.forEach((pt, idx) => {
      const curveSwirl = (hash2D(mx, mz, 90 + idx) - 0.5) * 70;
      const ctrlX = pt.x + pt.inX * 82 + (pt.inX === 0 ? curveSwirl : 0);
      const ctrlZ = pt.z + pt.inZ * 82 + (pt.inZ === 0 ? curveSwirl : 0);

      const steps = 8;
      let prevX = pt.x;
      let prevZ = pt.z;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const nx = omt * omt * pt.x + 2 * omt * t * ctrlX + t * t * hubX;
        const nz = omt * omt * pt.z + 2 * omt * t * ctrlZ + t * t * hubZ;
        const isTunnel = biome === 'hills' && s >= 3 && s <= 5 && idx % 2 === 0;
        const isTunnelPortal = isTunnel && (s === 3 || s === 5);
        pushSeg(prevX, prevZ, nx, nz, isTunnel, isTunnelPortal);
        prevX = nx;
        prevZ = nz;
      }
    });

    // In 'village' cells, add a cozy side street loop around the village center
    if (mx === 0 && mz === 1) {
      // Connect South Bridge landing (0, 365) smoothly into South Landmass village & lakeside boulevard
      pushSeg(0, 362, 0, 392);
      pushSeg(0, 392, 0, 420);
      pushSeg(-88, 378, -44, 378);
      pushSeg(-44, 378, 0, 378);
      pushSeg(0, 378, 44, 378);
      pushSeg(44, 378, 88, 378);
      pushSeg(-52, 420, 0, 420);
      pushSeg(0, 420, 52, 420);
      pushSeg(-52, 378, -52, 420);
      pushSeg(52, 378, 52, 420);
    } else if (biome === 'village') {
      const r = 32;
      const corners: [number, number][] = [
        [hubX - r, hubZ - r],
        [hubX + r, hubZ - r],
        [hubX + r, hubZ + r],
        [hubX - r, hubZ + r],
      ];
      for (let i = 0; i < 4; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        pushSeg(a[0], a[1], b[0], b[1]);
      }
    }
  }

  if (macroCellCache.size > 160) {
    const firstKey = macroCellCache.keys().next().value;
    if (firstKey) macroCellCache.delete(firstKey);
  }
  const data: MacroCellData = { mx, mz, biome, hubX, hubZ, roadSegs, lake };
  macroCellCache.set(key, data);
  return data;
}

const activeRoadSegsCache = new Map<string, RoadSeg[]>();
export function getActiveRoadSegmentsNear(x: number, z: number): RoadSeg[] {
  const { mx, mz } = getMacroCellCoords(x, z);
  const key = `${mx},${mz}`;
  const cached = activeRoadSegsCache.get(key);
  if (cached) return cached;

  const segs: RoadSeg[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = getMacroCellData(mx + dx, mz + dz);
      for (const s of cell.roadSegs) segs.push(s);
    }
  }
  if (activeRoadSegsCache.size > 64) {
    const firstKey = activeRoadSegsCache.keys().next().value;
    if (firstKey) activeRoadSegsCache.delete(firstKey);
  }
  activeRoadSegsCache.set(key, segs);
  return segs;
}

export function isUrbanOrResidentialArea(x: number, z: number): boolean {
  if (Math.abs(x) < 120 && z > -115 && z < 118) return true;
  const { mx, mz } = getMacroCellCoords(x, z);
  const cell = getMacroCellData(mx, mz);
  if (cell.biome === 'city') {
    return Math.hypot(x - cell.hubX, z - cell.hubZ) <= 122;
  }
  if (cell.biome === 'village') {
    return Math.hypot(x - cell.hubX, z - cell.hubZ) <= 84;
  }
  return false;
}

export function sampleNearbyRoadPoint(
  x: number,
  z: number,
  minDist = 55,
  maxDist = 210,
  seedOffset = Math.floor(Math.random() * 997),
  urbanOnly = false
): {
  x: number;
  z: number;
  yaw: number;
  biome: MacroBiome;
} | null {
  const { mx, mz } = getMacroCellCoords(x, z);
  // Check current cell first so pedestrians & traffic prioritize the city the player is actually inside
  const offsets: [number, number][] = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [dx, dz] of offsets) {
    const cell = getMacroCellData(mx + dx, mz + dz);
    if (urbanOnly && cell.biome !== 'city' && cell.biome !== 'village') continue;
    const len = cell.roadSegs.length;
    if (len === 0) continue;
    const maxHubRadius = cell.biome === 'city' ? 112 : 76;
    const seedInt = Number.isFinite(seedOffset) ? Math.floor(Math.abs(seedOffset)) : 0;
    const startIdx = Math.abs(seedInt + mx * 13 + mz * 29) % len;
    for (let i = 0; i < len; i++) {
      const seg = cell.roadSegs[(startIdx + i * 5) % len];
      if (!seg || seg.isTunnel || seg.isTunnelPortal) continue;
      if (urbanOnly && Math.hypot(seg.mx - cell.hubX, seg.mz - cell.hubZ) > maxHubRadius) continue;
      if (getProceduralLakeLiftAt(seg.mx, seg.mz).lakeDepth > 0.05) continue;
      const d = Math.hypot(seg.mx - x, seg.mz - z);
      if (d >= minDist && d <= maxDist) {
        const yaw = Math.atan2(seg.bx - seg.ax, seg.bz - seg.az);
        return { x: seg.mx, z: seg.mz, yaw, biome: cell.biome };
      }
    }
  }
  return null;
}

export function isNearProceduralLake(x: number, z: number): LakeDef | null {
  const { mx, mz } = getMacroCellCoords(x, z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = getMacroCellData(mx + dx, mz + dz);
      if (cell.lake) {
        const d = Math.hypot(x - cell.lake.x, z - cell.lake.z);
        if (d <= cell.lake.r + 10) return cell.lake;
      }
    }
  }
  return null;
}

function getProceduralLakeLiftAt(x: number, z: number): { lakeDepth: number; riverDepth: number; bridgeLift: number } {
  const { mx, mz } = getMacroCellCoords(x, z);
  let lakeDepth = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = getMacroCellData(mx + dx, mz + dz);
      if (!c.lake) continue;
      const dl = Math.hypot(x - c.lake.x, z - c.lake.z);
      if (dl < c.lake.r + 22) {
        const depth = smoothstep(c.lake.r + 22, c.lake.r - 4, dl);
        if (depth > lakeDepth) lakeDepth = depth;
      }
    }
  }
  const riverDepth = getInterCityRiverDepth(x, z);
  const lakeLift = lakeDepth > 0.05 ? 2.85 * smoothstep(0.05, 0.65, lakeDepth) : 0;
  // River bridges rise to +4.45m so boats & jetskis can sail effortlessly underneath!
  const riverLift = riverDepth > 0.01 ? 4.45 * smoothstep(0.01, 0.34, riverDepth) : 0;
  const bridgeLift = Math.max(lakeLift, riverLift);
  return { lakeDepth, riverDepth, bridgeLift };
}

function getNearestRoadInfo(x: number, z: number): {
  dist: number;
  roadX: number;
  roadZ: number;
  rotY: number;
} {
  const { mx, mz } = getMacroCellCoords(x, z);
  let minDistSq = Infinity;
  let nearestX = x;
  let nearestZ = z + 10;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = getMacroCellData(mx + dx, mz + dz);
      for (let i = 0; i < c.roadSegs.length; i++) {
        const s = c.roadSegs[i];
        let t = 0;
        if (s.lenSq > 1e-6) {
          t = Math.max(0, Math.min(1, ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / s.lenSq));
        }
        const px = s.ax + t * (s.bx - s.ax);
        const pz = s.az + t * (s.bz - s.az);
        const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (dSq < minDistSq) {
          minDistSq = dSq;
          nearestX = px;
          nearestZ = pz;
        }
      }
    }
  }

  const rawYaw = Math.atan2(nearestX - x, nearestZ - z);
  const rotSteps = Math.round(rawYaw / (Math.PI / 2));
  return {
    dist: Math.sqrt(minDistSq),
    roadX: nearestX,
    roadZ: nearestZ,
    rotY: rotSteps * (Math.PI / 2),
  };
}

export function getProceduralRoadAndLakeMask(x: number, z: number): {
  roadDist: number;
  lakeDepth: number;
  biome: MacroBiome;
  bridgeHeight: number;
} {
  const { mx, mz } = getMacroCellCoords(x, z);
  const cell = getMacroCellData(mx, mz);
  let minDistSq = 999999;
  let lakeDepth = 0;

  // Check current cell + adjacent cell whenever within 96m of border (covers wide lakes + roads seamlessly)
  const localX = x - (mx * CELL_SIZE - CELL_SIZE / 2);
  const localZ = z - (mz * CELL_SIZE - CELL_SIZE / 2);
  const checkX = localX < 96 ? -1 : localX > CELL_SIZE - 96 ? 1 : 0;
  const checkZ = localZ < 96 ? -1 : localZ > CELL_SIZE - 96 ? 1 : 0;

  const inspectCell = (c: MacroCellData) => {
    for (let i = 0; i < c.roadSegs.length; i++) {
      const s = c.roadSegs[i];
      const dSq = distToSegmentSq(x, z, s.ax, s.az, s.bx, s.bz, s.lenSq);
      if (dSq < minDistSq) minDistSq = dSq;
    }
    if (c.lake) {
      const dl = Math.hypot(x - c.lake.x, z - c.lake.z);
      if (dl < c.lake.r + 22) {
        const depth = smoothstep(c.lake.r + 22, c.lake.r - 4, dl);
        if (depth > lakeDepth) lakeDepth = depth;
      }
    }
  };

  inspectCell(cell);
  if (checkX !== 0) inspectCell(getMacroCellData(mx + checkX, mz));
  if (checkZ !== 0) inspectCell(getMacroCellData(mx, mz + checkZ));
  if (checkX !== 0 && checkZ !== 0) inspectCell(getMacroCellData(mx + checkX, mz + checkZ));

  // Core city straight extensions connecting tunnels to borders
  if (x >= -165 && x <= -110 && Math.abs(z) < 28) {
    minDistSq = Math.min(minDistSq, z * z);
  }
  if (z >= -165 && z <= -110 && Math.abs(x) < 28) {
    minDistSq = Math.min(minDistSq, x * x);
  }
  if (x >= 105 && x <= 165 && Math.abs(z + 105) < 28) {
    minDistSq = Math.min(minDistSq, (z + 105) * (z + 105));
  }

  const roadDist = Math.sqrt(minDistSq);
  const riverDepth = getInterCityRiverDepth(x, z);
  const combinedWater = Math.max(lakeDepth, riverDepth);
  // Smooth continuous boat-clearance bridge lift above standard road surface
  const lakeLift = roadDist < 8.5 && lakeDepth > 0.05 ? 2.85 * smoothstep(0.05, 0.65, lakeDepth) : 0;
  const riverLift = roadDist < 8.5 && riverDepth > 0.01 ? 4.45 * smoothstep(0.01, 0.34, riverDepth) : 0;
  const bridgeHeight = Math.max(lakeLift, riverLift);

  return { roadDist, lakeDepth: combinedWater, biome: cell.biome, bridgeHeight };
}

export function getWaterSurfaceAndDepth(x: number, z: number): {
  inWater: boolean;
  waterSurfaceY: number;
  bedY: number;
  depth: number;
} {
  // Elevated piers, boardwalk and paved crossing avenues sit DRY above water
  if (x >= 67 && x <= 89 && z >= 18.7 && z <= 25.3) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.525, depth: 0 };
  }
  if (z >= 108.2 && z <= 115.8 && Math.abs(x) <= 95 && Math.abs(x) > 7.5) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.625, depth: 0 };
  }
  // North Grand Lake Fishing Pier (x = -36) & JetSki/Boat Marina Pier (x = 36)
  if (Math.abs(x + 36) <= 3.1 && z >= 114 && z <= 138) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.74, depth: 0 };
  }
  if (Math.abs(x - 36) <= 3.1 && z >= 114 && z <= 138) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.74, depth: 0 };
  }
  // South Shore Marina Dock (x = 28, z in [330, 354])
  if (Math.abs(x - 28) <= 3.1 && z >= 330 && z <= 354) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.74, depth: 0 };
  }

  // 1. Core Eastern Lake (center 108, 20, radius 36) excluding East Ring Ave asphalt (|x - 105| <= 6.2)
  const dl = Math.hypot(x - 108, z - 20);
  if (dl < 35.8 && Math.abs(x - 105) > 6.2) {
    const bedY = 0.02 - 0.58 * smoothstep(35.8, 25.5, dl);
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  // 2. Dedicated Inter-City Navigable River ("Sungai Lintas Kota") — remains navigable RIGHT UNDER high bridges!
  const riverDepth = getInterCityRiverDepth(x, z);
  if (riverDepth > 0.14) {
    const bedY = 0.02 - 0.7 * riverDepth;
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  // 3. GRAND CITY-SIZED LAKE (Danau Raya: 296m x 220m separating North Core City & South Landmass!)
  if (
    x >= GRAND_LAKE_BOUNDS.minX &&
    x <= GRAND_LAKE_BOUNDS.maxX &&
    z >= GRAND_LAKE_BOUNDS.minZ &&
    z <= GRAND_LAKE_BOUNDS.maxZ
  ) {
    const northEdge = smoothstep(GRAND_LAKE_BOUNDS.minZ, GRAND_LAKE_BOUNDS.minZ + 10.5, z);
    const southEdge = smoothstep(GRAND_LAKE_BOUNDS.maxZ, GRAND_LAKE_BOUNDS.maxZ - 10.5, z);
    const westEdge = smoothstep(GRAND_LAKE_BOUNDS.minX, GRAND_LAKE_BOUNDS.minX + 12.0, x);
    const eastEdge = smoothstep(GRAND_LAKE_BOUNDS.maxX, GRAND_LAKE_BOUNDS.maxX - 12.0, x);
    const basinFactor = northEdge * southEdge * westEdge * eastEdge;
    const bedY = 0.02 - 0.72 * basinFactor;
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  // 4. Procedural Infinite Lakes (outside wooden piers)
  const lake = isNearProceduralLake(x, z);
  if (lake && Math.abs(z - lake.pierZ) <= 2.35 && x >= lake.pierX - 6 && x <= lake.pierX + 10) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.525, depth: 0 };
  }
  const { roadDist, lakeDepth, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  if (lakeDepth > 0.14 && (bridgeHeight > 1.8 || roadDist > 10.5)) {
    const bedY = -0.58 * lakeDepth;
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0, depth: 0 };
}

/**
 * Smooth continuous non-blocky terrain height across the infinite procedural world.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Grand City-Sized Lake Basin & Smooth Sandy Shores (X in [-160..160], Z in [115..365])
  if (x >= -160 && x <= 160 && z >= 115 && z <= 368) {
    if (
      x >= GRAND_LAKE_BOUNDS.minX &&
      x <= GRAND_LAKE_BOUNDS.maxX &&
      z >= GRAND_LAKE_BOUNDS.minZ &&
      z <= GRAND_LAKE_BOUNDS.maxZ
    ) {
      const northEdge = smoothstep(GRAND_LAKE_BOUNDS.minZ, GRAND_LAKE_BOUNDS.minZ + 10.5, z);
      const southEdge = smoothstep(GRAND_LAKE_BOUNDS.maxZ, GRAND_LAKE_BOUNDS.maxZ - 10.5, z);
      const westEdge = smoothstep(GRAND_LAKE_BOUNDS.minX, GRAND_LAKE_BOUNDS.minX + 12.0, x);
      const eastEdge = smoothstep(GRAND_LAKE_BOUNDS.maxX, GRAND_LAKE_BOUNDS.maxX - 12.0, x);
      return 0.02 - 0.72 * northEdge * southEdge * westEdge * eastEdge;
    }
    // Flat dry sandy shore perimeter around the Grand Lake + South Landmass landing apron
    if (z <= 125.5 && Math.abs(x) <= 154) {
      if (z <= 118 && Math.abs(x) <= 92 && Math.abs(x) > 8) return 0.45;
      return 0.04;
    }
    return 0.02;
  }

  // Keep South Shore Village town apron flat for clean houses & roads across the Long Bridge
  if (x >= -125 && x <= 125 && z > 368 && z <= 455) {
    return 0;
  }

  // Core City Basin (X in [-160..160], Z in [-160..115])
  if (x >= -160 && x <= 160 && z >= -160 && z <= 115) {
    const lakeWater = getWaterSurfaceAndDepth(x, z);
    if (lakeWater.inWater) {
      return lakeWater.bedY;
    }
    if (x >= -124 && x <= 156 && z >= -122 && z <= 115) {
      return 0;
    }
  }

  // Carve dedicated Inter-City Navigable River channel cleanly across ALL biomes & under bridges
  const riverDepthHere = getInterCityRiverDepth(x, z);
  if (riverDepthHere > 0.04) {
    return 0.02 - 0.72 * riverDepthHere;
  }

  // Keep Grand Closed Railway Loop flat at y = 0 (outside river crossings) so tracks & stations sit flush
  const railDist = getMinDistToRailLoop(x, z);
  if (railDist < 12) return 0;

  const { roadDist, lakeDepth, biome, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  // Keep lakebed smoothly depressed underneath elevated bridges so water flows visibly under bridge decks
  if (lakeDepth > 0.08 && (bridgeHeight > 0.05 || roadDist > 13.5)) {
    return -0.58 * lakeDepth;
  }
  // Wide flat road corridor (13.5m) depressed slightly beneath asphalt so terrain triangles never poke through road curves
  if (roadDist < 8.0) return -0.06;
  if (roadDist < 13.5) return 0;

  // Keep the entire dense multi-block downtown footprint of every 'city' cell flat for clean houses & streets
  if (biome === 'city') {
    const { mx, mz } = getMacroCellCoords(x, z);
    const cityCell = getMacroCellData(mx, mz);
    if (Math.abs(x - cityCell.hubX) < 112 && Math.abs(z - cityCell.hubZ) < 112) {
      return 0;
    }
  }

  // Gentle shallow basin under procedural lake water (submerges user slightly while remaining drivable/walkable)
  if (lakeDepth > 0.05 && roadDist > 13.5) {
    return -0.58 * lakeDepth;
  }

  const roadMask = smoothstep(13.5, 29, roadDist);
  const railMask = smoothstep(12, 26, railDist);
  const flatMask = Math.min(roadMask, railMask);
  if (flatMask <= 0.001) return 0;

  // Biome-driven elevation amplitude
  const w1 = Math.sin(x * 0.011) * Math.cos(z * 0.012);
  const w2 = Math.sin((x * 0.8 + z * 0.6) * 0.024 + 1.1) * 0.55;
  const w3 = Math.cos(x * 0.045 - z * 0.039) * 0.22;

  let amp = 5.5;
  if (biome === 'city') amp = 1.4;
  else if (biome === 'village') amp = 3.2;
  else if (biome === 'lake') amp = 4.2;
  else if (biome === 'hills') amp = 12.5;

  const hills = Math.max(0, (w1 + w2 + 0.58) * amp + w3 * 2.1);
  return hills * flatMask;
}

function getCoreCityRoadSurfaceHeight(x: number, z: number): number {
  if (x < -162 || x > 162 || z < -162 || z > 115) return 0;

  // North-South Avenues (X = -105, -40, 0, 40, 105)
  if (z >= -106.3 && z <= 106.3) {
    for (const rx of [-105, -40, 0, 40, 105]) {
      const d = Math.abs(x - rx);
      if (d <= 6.0) return 0.16;
      if (d <= 7.3) return 0.14;
    }
  }
  // East-West Avenues
  if (x >= -106.3 && x <= 106.3) {
    for (const rz of [-105, -40, 40, 105]) {
      const d = Math.abs(z - rz);
      if (d <= 6.0) return 0.16;
      if (d <= 7.3) return 0.14;
    }
  }
  if (x >= -106.3 && x <= 80 && Math.abs(z) <= 7.3) {
    return Math.abs(z) <= 6.0 ? 0.16 : 0.14;
  }
  // Tunnel & Outer Connector Stubs
  if (x >= -160 && x <= -105 && Math.abs(z) <= 7.3) return Math.abs(z) <= 6.0 ? 0.16 : 0.14;
  if (z >= -160 && z <= -105 && Math.abs(x) <= 7.3) return Math.abs(x) <= 6.0 ? 0.16 : 0.14;
  if (x >= 105 && x <= 160 && Math.abs(z + 105) <= 7.3) return Math.abs(z + 105) <= 6.0 ? 0.16 : 0.14;

  return 0;
}

/**
 * Full ground height including bridges, train stations, docks, boardwalk, roads, and infinite terrain.
 */
export function getWorldGroundHeight(x: number, z: number): number {
  // 1. All 4 Grand Train Station Platforms (top at 0.55m) & Back Access Stairs
  for (const st of TRAIN_STATIONS) {
    const dx = x - st.x;
    const dz = z - st.z;
    if (Math.abs(dx) > 16 || Math.abs(dz) > 16) continue;
    const cos = Math.cos(st.rotY);
    const sin = Math.sin(st.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= 11.15 && lz >= -3.15 && lz <= 3.15) {
      return 0.55;
    }
    if (Math.abs(lx) <= 10.2 && lz >= -4.95 && lz < -3.15) {
      return THREE.MathUtils.clamp((lz + 4.95) / 1.8, 0, 1) * 0.55;
    }
  }

  // 2. Relocated Elevated Railway Overpass Bridge (X = 0, Z in [-92.5, -47.5]) straight with North Tunnel
  const railOverpassH = getRailwayOverpassHeight(x, z);
  if (railOverpassH > 0) return railOverpassH;

  // 2a. High Boat-Clearance Bridge over Inter-City River on Core East Connector (Z = -105, X in [114, 178])
  const eastRiverBridgeH = getCoreEastRiverBridgeHeight(x, z);
  if (eastRiverBridgeH > 0) return eastRiverBridgeH;

  // 2b. Grand Long Suspension Bridge across Danau Raya (X in [-7.1, 7.1], Z in [105, 365])
  const grandBridgeH = getGrandBridgeHeight(x, z);
  if (grandBridgeH > 0) return grandBridgeH;

  // 3. Core Eastern Lake Pier (deck at y=0.35, height=0.35 -> top=0.525)
  if (x >= 67 && x <= 89 && z >= 18.7 && z <= 25.3) return 0.525;
  // 4. Core Waterfront Boardwalk (split cleanly on left/right of the Grand Bridge at x = 0)
  if (z >= 108.2 && z <= 115.8 && Math.abs(x) <= 95 && Math.abs(x) > 7.5) return 0.625;
  // 5. North Fishing Pier (x = -36), North Marina Pier (x = 36), & South Shore Marina Pier (x = 28)
  if (Math.abs(x + 36) <= 3.1 && z >= 114 && z <= 138) return 0.74;
  if (Math.abs(x - 36) <= 3.1 && z >= 114 && z <= 138) return 0.74;
  if (Math.abs(x - 28) <= 3.1 && z >= 330 && z <= 354) return 0.74;

  // 6. Procedural Lake Wooden Piers (deck at y=0.35, height=0.35 -> top=0.525)
  const lake = isNearProceduralLake(x, z);
  if (lake && Math.abs(z - lake.pierZ) <= 2.35 && x >= lake.pierX - 6 && x <= lake.pierX + 10) {
    return 0.525;
  }

  // 7. Railway Gravel Bed & Elevated River Railway Bridge
  if (getMinDistToRailLoop(x, z) < 2.2) {
    return 0.22 + getRailBridgeY(x, z);
  }

  // 8. Core City Roads & Sidewalks
  const coreRoadH = getCoreCityRoadSurfaceHeight(x, z);
  if (coreRoadH > 0) return coreRoadH;

  // 9. Procedural Curvy Roads, Shoulders & Sloped Lake Bridges (100% continuous with visual deck)
  const { roadDist, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  if (roadDist < 5.7) return 0.19 + bridgeHeight;
  if (roadDist < 7.0) return 0.14 + bridgeHeight;
  if (bridgeHeight > 0) return 0.14 + bridgeHeight;

  return getTerrainHeight(x, z);
}

// =========================================================================
// PROCEDURAL TREE ARCHETYPES (4 VARIED RANDOMIZED SHAPES)
// =========================================================================
function prepPart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
  return nonIdx;
}

/**
 * Builds a watertight sloped 3D ribbon along (ax, az) -> (bx, bz) whose top surface tracks
 * getTopY(x, z) smoothly across slices. Eliminates vertical steps between land roads and bridges.
 */
function createSlopedRibbonGeo(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  thickness: number,
  slices: number,
  getTopY: (wx: number, wz: number, t: number) => number
): THREE.BufferGeometry {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const rx = -uz;
  const rz = ux;
  const hw = width * 0.5;

  const rings: {
    tlx: number;
    tlz: number;
    trx: number;
    trz: number;
    topY: number;
    botY: number;
  }[] = [];

  for (let i = 0; i <= slices; i++) {
    const t = i / slices;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const topY = getTopY(cx, cz, t);
    rings.push({
      tlx: cx - rx * hw,
      tlz: cz - rz * hw,
      trx: cx + rx * hw,
      trz: cz + rz * hw,
      topY,
      botY: topY - thickness,
    });
  }

  const pos: number[] = [];
  const pushTri = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number
  ) => {
    pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  };

  for (let i = 0; i < slices; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    // Top face (+Y normal)
    pushTri(a.tlx, a.topY, a.tlz, a.trx, a.topY, a.trz, b.tlx, b.topY, b.tlz);
    pushTri(a.trx, a.topY, a.trz, b.trx, b.topY, b.trz, b.tlx, b.topY, b.tlz);
    // Right face (+R normal)
    pushTri(a.trx, a.topY, a.trz, a.trx, a.botY, a.trz, b.trx, b.topY, b.trz);
    pushTri(a.trx, a.botY, a.trz, b.trx, b.botY, b.trz, b.trx, b.topY, b.trz);
    // Left face (-R normal)
    pushTri(a.tlx, a.topY, a.tlz, b.tlx, b.topY, b.tlz, a.tlx, a.botY, a.tlz);
    pushTri(a.tlx, a.botY, a.tlz, b.tlx, b.topY, b.tlz, b.tlx, b.botY, b.tlz);
    // Bottom face (-Y normal)
    pushTri(a.tlx, a.botY, a.tlz, b.tlx, b.botY, b.tlz, a.trx, a.botY, a.trz);
    pushTri(a.trx, a.botY, a.trz, b.tlx, b.botY, b.tlz, b.trx, b.botY, b.trz);
  }

  // Start cap (-U normal) & End cap (+U normal)
  const first = rings[0];
  pushTri(first.tlx, first.topY, first.tlz, first.tlx, first.botY, first.tlz, first.trx, first.topY, first.trz);
  pushTri(first.tlx, first.botY, first.tlz, first.trx, first.botY, first.trz, first.trx, first.topY, first.trz);

  const last = rings[slices];
  pushTri(last.trx, last.topY, last.trz, last.trx, last.botY, last.trz, last.tlx, last.topY, last.tlz);
  pushTri(last.trx, last.botY, last.trz, last.tlx, last.botY, last.tlz, last.tlx, last.topY, last.tlz);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildClusteredBubbleTreeGeo(): THREE.BufferGeometry {
  const s1 = prepPart(new THREE.IcosahedronGeometry(1.55, 1));
  s1.translate(0, 0.35, 0);
  const s2 = prepPart(new THREE.IcosahedronGeometry(1.2, 1));
  s2.translate(-1.05, -0.25, 0.45);
  const s3 = prepPart(new THREE.IcosahedronGeometry(1.18, 1));
  s3.translate(1.02, -0.2, -0.35);
  const s4 = prepPart(new THREE.IcosahedronGeometry(1.15, 1));
  s4.translate(0.15, -0.15, -1.0);
  const s5 = prepPart(new THREE.IcosahedronGeometry(1.05, 1));
  s5.translate(-0.2, -0.2, 0.95);
  return mergeGeometries([s1, s2, s3, s4, s5])!;
}

function buildLayeredPineTreeGeo(): THREE.BufferGeometry {
  const c1 = prepPart(new THREE.ConeGeometry(2.05, 3.0, 8));
  c1.translate(0, -0.6, 0);
  const c2 = prepPart(new THREE.ConeGeometry(1.55, 2.7, 8));
  c2.translate(0, 0.9, 0);
  const c3 = prepPart(new THREE.ConeGeometry(1.0, 2.0, 7));
  c3.translate(0, 2.25, 0);
  return mergeGeometries([c1, c2, c3])!;
}

function buildUmbrellaAcaciaTreeGeo(): THREE.BufferGeometry {
  const d1 = prepPart(new THREE.DodecahedronGeometry(1.85, 1));
  d1.scale(1.45, 0.48, 1.35);
  d1.translate(0, 0.3, 0);
  const d2 = prepPart(new THREE.DodecahedronGeometry(1.25, 1));
  d2.scale(1.2, 0.5, 1.15);
  d2.translate(1.2, -0.1, 0.6);
  const d3 = prepPart(new THREE.DodecahedronGeometry(1.2, 1));
  d3.scale(1.2, 0.5, 1.15);
  d3.translate(-1.1, -0.05, -0.55);
  return mergeGeometries([d1, d2, d3])!;
}

function buildTallPoplarTreeGeo(): THREE.BufferGeometry {
  const p1 = prepPart(new THREE.SphereGeometry(1.25, 10, 8));
  p1.scale(0.82, 1.85, 0.82);
  p1.translate(0, 0.55, 0);
  const p2 = prepPart(new THREE.SphereGeometry(0.9, 8, 7));
  p2.scale(0.85, 1.25, 0.85);
  p2.translate(0.5, -0.35, 0.35);
  return mergeGeometries([p1, p2])!;
}

interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  colliders: ColliderBox[];
  interiors: InteriorBounds[];
  walkables: WalkableSurface[];
  interactZones: InteractZone[];
  elevators: ElevatorDef[];
  amusementParks: AmusementParkAnimRefs[];
  disposables: THREE.BufferGeometry[];
}

export class ChunkManager {
  private scene: THREE.Scene;
  private loadedChunks = new Map<string, LoadedChunk>();
  private lastPlayerChunkX = Number.NaN;
  private lastPlayerChunkZ = Number.NaN;
  private activeCollidersCache: ColliderBox[] = [];
  private activeInteriorsCache: InteriorBounds[] = [];
  private activeWalkablesCache: WalkableSurface[] = [];
  private activeInteractZonesCache: InteractZone[] = [];
  private activeElevatorsCache: ElevatorDef[] = [];
  private activeAmusementParksCache: AmusementParkAnimRefs[] = [];
  private isMobile: boolean;
  private loadRadius: number;
  private unloadRadius: number;
  private initialLoaded = false;

  // Shared materials
  private terrainMat: THREE.MeshStandardMaterial;
  private roadMat: THREE.MeshStandardMaterial;
  private shoulderMat: THREE.MeshStandardMaterial;
  private lineYellowMat: THREE.MeshStandardMaterial;
  private trunkMat: THREE.MeshStandardMaterial;
  private crownMat: THREE.MeshStandardMaterial;
  private rockMat: THREE.MeshStandardMaterial;
  private waterLakeMat: THREE.MeshStandardMaterial;
  private sandMat: THREE.MeshStandardMaterial;
  private poleMat: THREE.MeshStandardMaterial;
  private lampBulbMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshStandardMaterial;
  private railBedMat: THREE.MeshStandardMaterial;
  private railSteelMat: THREE.MeshStandardMaterial;
  private tunnelConcMat: THREE.MeshStandardMaterial;
  private tunnelLightMat: THREE.MeshStandardMaterial;
  private tunnelStripeMat: THREE.MeshStandardMaterial;
  private tunnelMountainMat: THREE.MeshStandardMaterial;
  private winGlassMat: THREE.MeshStandardMaterial;
  private balconyGlassMat: THREE.MeshStandardMaterial;
  private frameWhiteMat: THREE.MeshStandardMaterial;
  private fenceDarkMat: THREE.MeshStandardMaterial;
  private flowerMat: THREE.MeshStandardMaterial;

  // Shared geometries
  private trunkGeo: THREE.BufferGeometry;
  private canopyGeos: THREE.BufferGeometry[];
  private rockGeo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.isMobile = typeof window !== 'undefined' && (window.innerWidth < 900 || navigator.maxTouchPoints > 0);
    this.loadRadius = this.isMobile ? 2 : CHUNK_LOAD_RADIUS;
    this.unloadRadius = this.isMobile ? 3 : CHUNK_UNLOAD_RADIUS;

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.roadMat = getPBRMat('asphalt', 0x1e293b, 0.85, 0.08);
    this.shoulderMat = getPBRMat('sidewalk', 0x94a3b8, 0.8, 0.05);
    this.lineYellowMat = getPBRMat('lineYellow', 0xfacc15, 0.5, 0.05);
    this.trunkMat = getPBRMat('trunk', 0x78350f, 0.9, 0.05);
    this.crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.04,
    });
    this.rockMat = getPBRMat('rock', 0x64748b, 0.88, 0.08);
    this.sandMat = getPBRMat('sand', 0xe2c792, 0.88, 0.04);
    this.waterLakeMat = createWavyWaterMaterial(0x0ea5e9, 0.84);
    this.poleMat = getPBRMat('pole', 0x334155, 0.5, 0.7);
    this.lampBulbMat = getPBRMat('chunkLamp', 0xfef08a, 0.2, 0.1, 0xfef08a, 0.8);
    this.woodMat = getPBRMat('wood', 0x92400e, 0.8, 0.05);
    this.railBedMat = getPBRMat('gravel', 0x475569, 0.95, 0.05);
    this.railSteelMat = getPBRMat('railSteel', 0xcbd5e1, 0.3, 0.85);
    this.tunnelConcMat = getPBRMat('tunnelConc', 0x334155, 0.7, 0.2);
    this.tunnelLightMat = getPBRMat('tLight', 0xfef08a, 0.2, 0.1, 0xfef08a, 1.4);
    this.tunnelStripeMat = getPBRMat('tunnelStripe', 0xf59e0b, 0.3, 0.1);
    this.tunnelMountainMat = getPBRMat('tunnelMountain', 0x274e31, 0.85, 0.05);
    this.winGlassMat = new THREE.MeshStandardMaterial({
      color: 0x0c192c,
      roughness: 0.06,
      metalness: 0.42,
    });
    this.balconyGlassMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.06,
      metalness: 0.3,
      transparent: true,
      opacity: 0.48,
    });
    this.frameWhiteMat = getPBRMat('winFrame', 0xf8fafc, 0.45, 0.12);
    this.fenceDarkMat = getPBRMat('fenceDark', 0x1e293b, 0.5, 0.45);
    this.flowerMat = getPBRMat('yardFlower', 0xf43f5e, 0.65, 0.05);

    this.trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 2.7, 7);
    this.canopyGeos = [
      buildClusteredBubbleTreeGeo(),
      buildLayeredPineTreeGeo(),
      buildUmbrellaAcaciaTreeGeo(),
      buildTallPoplarTreeGeo(),
    ];
    this.rockGeo = new THREE.DodecahedronGeometry(1.3, 1);
  }

  public update(playerX: number, playerZ: number): void {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    let changed = false;
    const movedChunk = pcx !== this.lastPlayerChunkX || pcz !== this.lastPlayerChunkZ;
    if (movedChunk) {
      this.lastPlayerChunkX = pcx;
      this.lastPlayerChunkZ = pcz;

      // 1. Unload distant chunks infinitely
      for (const [key, chunk] of this.loadedChunks.entries()) {
        const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
        if (dist > this.unloadRadius) {
          this.scene.remove(chunk.group);
          for (const geo of chunk.disposables) {
            geo.dispose();
          }
          this.loadedChunks.delete(key);
          changed = true;
        }
      }
    }

    // 2. Collect missing chunks within active window, closest-first
    const missing: { cx: number; cz: number; key: string; distSq: number }[] = [];
    const r = this.loadRadius;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        if (!this.loadedChunks.has(key)) {
          missing.push({ cx, cz, key, distSq: dx * dx + dz * dz });
        }
      }
    }

    if (missing.length > 0) {
      if (this.initialLoaded) {
        missing.sort((a, b) => a.distSq - b.distSq);
      }
      // Budget chunk generation to 1 chunk/frame after startup so sprinting & cycling never stutter
      const maxToBuild = this.initialLoaded ? 1 : missing.length;
      for (let i = 0; i < Math.min(maxToBuild, missing.length); i++) {
        const m = missing[i];
        const chunk = this.createChunk(m.cx, m.cz, m.key);
        this.loadedChunks.set(m.key, chunk);
        this.scene.add(chunk.group);
        changed = true;
      }
      this.initialLoaded = true;
    }

    if (!changed) return;

    // Rebuild cached colliders, enterable room bounds, walkable surfaces, interactZones, elevators & parks
    const nextColliders: ColliderBox[] = [];
    const nextInteriors: InteriorBounds[] = [];
    const nextWalkables: WalkableSurface[] = [];
    const nextInteractZones: InteractZone[] = [];
    const nextElevators: ElevatorDef[] = [];
    const nextParks: AmusementParkAnimRefs[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (const c of chunk.colliders) nextColliders.push(c);
      for (const room of chunk.interiors) nextInteriors.push(room);
      for (const w of chunk.walkables) nextWalkables.push(w);
      for (const z of chunk.interactZones) nextInteractZones.push(z);
      for (const el of chunk.elevators) nextElevators.push(el);
      for (const pk of chunk.amusementParks) nextParks.push(pk);
    }
    this.activeCollidersCache = nextColliders;
    this.activeInteriorsCache = nextInteriors;
    this.activeWalkablesCache = nextWalkables;
    this.activeInteractZonesCache = nextInteractZones;
    this.activeElevatorsCache = nextElevators;
    this.activeAmusementParksCache = nextParks;
  }

  public getActiveColliders(): ColliderBox[] {
    return this.activeCollidersCache;
  }

  public getActiveInteriors(): InteriorBounds[] {
    return this.activeInteriorsCache;
  }

  public getActiveWalkables(): WalkableSurface[] {
    return this.activeWalkablesCache;
  }

  public getActiveInteractZones(): InteractZone[] {
    return this.activeInteractZonesCache;
  }

  public getActiveElevators(): ElevatorDef[] {
    return this.activeElevatorsCache;
  }

  public getActiveAmusementParks(): AmusementParkAnimRefs[] {
    return this.activeAmusementParksCache;
  }

  public getLoadedChunkCount(): number {
    return this.loadedChunks.size;
  }

  private createChunk(cx: number, cz: number, key: string): LoadedChunk {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];
    const interiors: InteriorBounds[] = [];
    const walkables: WalkableSurface[] = [];
    const interactZones: InteractZone[] = [];
    const elevators: ElevatorDef[] = [];
    const amusementParks: AmusementParkAnimRefs[] = [];
    const dynamicRoots = new Set<THREE.Object3D>();
    const disposables: THREE.BufferGeometry[] = [];

    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const endX = startX + CHUNK_SIZE;
    const endZ = startZ + CHUNK_SIZE;
    const centerX = startX + CHUNK_SIZE / 2;
    const centerZ = startZ + CHUNK_SIZE / 2;

    // 1. Smooth Infinite Terrain Mesh
    const segs = this.isMobile ? 10 : 12;
    const terrainGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const colGrass = new THREE.Color(0x3f8f4e);
    const colHighland = new THREE.Color(0x4b773c);
    const colRock = new THREE.Color(0x64748b);
    const colSand = new THREE.Color(0xebd08c);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = centerX + lx;
      const wz = centerZ + lz;
      const wy = getTerrainHeight(wx, wz);
      posAttr.setY(i, wy);

      if (wy < -0.12 || (wz > 113 && wz < 356 && Math.abs(wx) < 158)) {
        tmpCol.copy(colSand);
      } else if (wy > 10.5) {
        tmpCol.lerpColors(colHighland, colRock, smoothstep(10.5, 17, wy));
      } else if (wy > 3.0) {
        tmpCol.lerpColors(colGrass, colHighland, smoothstep(3.0, 10.5, wy));
      } else {
        tmpCol.copy(colGrass);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    disposables.push(terrainGeo);

    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.position.set(centerX, 0, centerZ);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    const { mx, mz } = getMacroCellCoords(centerX, centerZ);
    const cell = getMacroCellData(mx, mz);
    const isCoreChunk = mx === 0 && mz === 0;

    // 2. Render Procedural Lakes & Fishing Piers in 'lake' cells
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nc = getMacroCellData(mx + dx, mz + dz);
        if (nc.lake && nc.lake.x >= startX - 68 && nc.lake.x <= endX + 68 && nc.lake.z >= startZ - 68 && nc.lake.z <= endZ + 68) {
          // Only instantiate the lake water plane in the chunk containing the lake center
          if (nc.lake.x >= startX && nc.lake.x < endX && nc.lake.z >= startZ && nc.lake.z < endZ) {
            const sandGeo = new THREE.RingGeometry(0.01, nc.lake.r + 6, 32, 8);
            sandGeo.rotateX(-Math.PI / 2);
            const sAttr = sandGeo.attributes.position as THREE.BufferAttribute;
            for (let si = 0; si < sAttr.count; si++) {
              const sx = sAttr.getX(si);
              const sz = sAttr.getZ(si);
              const dl = Math.hypot(sx, sz);
              const dDepth = smoothstep(nc.lake.r + 6, nc.lake.r - 4, dl);
              sAttr.setY(si, 0.01 - 0.62 * dDepth);
            }
            sandGeo.computeVertexNormals();

            // Subdivided concentric rings so shader water waves ripple across the full lake
            const lakeGeo = new THREE.RingGeometry(0.01, nc.lake.r, 26, 10);
            lakeGeo.rotateX(-Math.PI / 2);
            const pierGeo = new THREE.BoxGeometry(16, 0.35, 4.6);
            disposables.push(sandGeo, lakeGeo, pierGeo);

            const sandMesh = new THREE.Mesh(sandGeo, this.sandMat);
            sandMesh.position.set(nc.lake.x, 0, nc.lake.z);
            sandMesh.receiveShadow = true;

            const lakeMesh = new THREE.Mesh(lakeGeo, this.waterLakeMat);
            lakeMesh.position.set(nc.lake.x, WATER_SURFACE_Y, nc.lake.z);

            const pierMesh = new THREE.Mesh(pierGeo, this.woodMat);
            pierMesh.position.set(nc.lake.pierX + 2, 0.35, nc.lake.pierZ);
            pierMesh.castShadow = true;

            group.add(sandMesh, lakeMesh, pierMesh);
          }
        }
      }
    }

    // 2b. Render Dedicated Inter-City Navigable River Water Ribbons & Riverside Fishing Decks
    const addRiverStrip = (ax: number, az: number, bx: number, bz: number, halfW: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) return;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const rx = -dz;
      const rz = dx;
      const a0x = ax - dx * 0.8;
      const a0z = az - dz * 0.8;
      const b0x = bx + dx * 0.8;
      const b0z = bz + dz * 0.8;
      const segs = 4;
      const wSegs = 4;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const cxP = a0x + (b0x - a0x) * t;
        const czP = a0z + (b0z - a0z) * t;
        for (let j = 0; j <= wSegs; j++) {
          const s = (j / wSegs) * 2 - 1;
          positions.push(cxP + rx * s * halfW, WATER_SURFACE_Y - 0.004, czP + rz * s * halfW);
          uvs.push(j / wSegs, t);
        }
      }
      const stride = wSegs + 1;
      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < wSegs; j++) {
          const v0 = i * stride + j;
          const v1 = v0 + 1;
          const v2 = (i + 1) * stride + j;
          const v3 = v2 + 1;
          indices.push(v0, v2, v1, v1, v2, v3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      disposables.push(geo);
      group.add(new THREE.Mesh(geo, this.waterLakeMat));
    };

    // North-South Navigable River Channel (skipping middle of Danau Raya where Grand Lake renders water)
    const riverStep = 16;
    for (let z0 = startZ; z0 < endZ; z0 += riverStep) {
      const z1 = z0 + riverStep;
      const zm = (z0 + z1) * 0.5;
      if (zm > 130 && zm < 342) continue;
      const x0 = getInterCityRiverCenterX(z0);
      const x1 = getInterCityRiverCenterX(z1);
      const xm = (x0 + x1) * 0.5;
      if (xm < startX || xm >= endX) continue;
      addRiverStrip(x0, z0, x1, z1, INTER_CITY_RIVER_HALF_WIDTH + 3.8);

      // Periodic wooden riverside fishing deck on West bank (keep away from roads & rail!)
      if (Math.abs(Math.round(zm)) % 128 < riverStep) {
        const deckX = xm - (INTER_CITY_RIVER_HALF_WIDTH + 3.2);
        const mask = getProceduralRoadAndLakeMask(deckX, zm);
        if (mask.roadDist > 14 && Math.abs(zm + 105) > 16 && Math.abs(zm + 70) > 14 && getMinDistToRailLoop(deckX, zm) > 12) {
          const deckGeo = new THREE.BoxGeometry(5.2, 0.3, 9.5);
          disposables.push(deckGeo);
          const dMesh = new THREE.Mesh(deckGeo, this.woodMat);
          dMesh.position.set(deckX, 0.24, zm);
          dMesh.receiveShadow = true;
          group.add(dMesh);
          walkables.push({
            minX: deckX - 2.6,
            maxX: deckX + 2.6,
            minZ: zm - 4.75,
            maxZ: zm + 4.75,
            topY: 0.39,
          });
          interactZones.push({
            id: `zone_river_ns_${cx}_${cz}_${Math.round(zm)}`,
            label: 'Dermaga Sungai Lintas Kota - Tekan MEMANCING (F) / (E)',
            type: 'fishing',
            x: deckX,
            z: zm,
            radius: 8.5,
          });
        }
      }
    }

    // East Inter-City River Branch (X >= 134 toward Kota Timur & beyond)
    if (endX >= 134) {
      for (let x0 = Math.max(startX, 134); x0 < endX; x0 += riverStep) {
        const x1 = x0 + riverStep;
        const xm = (x0 + x1) * 0.5;
        const z0 = getEastRiverCenterZ(x0);
        const z1 = getEastRiverCenterZ(x1);
        const zm = (z0 + z1) * 0.5;
        if (zm < startZ || zm >= endZ) continue;
        addRiverStrip(x0, z0, x1, z1, INTER_CITY_RIVER_HALF_WIDTH + 3.8);

        if (xm > 190 && Math.abs(Math.round(xm)) % 144 < riverStep) {
          const deckZ = zm + (INTER_CITY_RIVER_HALF_WIDTH + 3.2);
          const mask = getProceduralRoadAndLakeMask(xm, deckZ);
          if (mask.roadDist > 14 && getMinDistToRailLoop(xm, deckZ) > 12) {
            const deckGeo = new THREE.BoxGeometry(9.5, 0.3, 5.2);
            disposables.push(deckGeo);
            const dMesh = new THREE.Mesh(deckGeo, this.woodMat);
            dMesh.position.set(xm, 0.24, deckZ);
            dMesh.receiveShadow = true;
            group.add(dMesh);
            walkables.push({
              minX: xm - 4.75,
              maxX: xm + 4.75,
              minZ: deckZ - 2.6,
              maxZ: deckZ + 2.6,
              topY: 0.39,
            });
            interactZones.push({
              id: `zone_river_ew_${cx}_${cz}_${Math.round(xm)}`,
              label: 'Dermaga Sungai Timur - Tekan MEMANCING (F) / (E)',
              type: 'fishing',
              x: xm,
              z: deckZ,
              radius: 8.5,
            });
          }
        }
      }
    }

    // 3. Render Continuous Winding Curvy Roads, Sloped Lake Bridges, Joint Discs & Mountain Tunnels
    const nearbySegs: RoadSeg[] = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nc = getMacroCellData(mx + dx, mz + dz);
        for (const s of nc.roadSegs) nearbySegs.push(s);
      }
    }

    const isPointBlockedByOtherRoad = (px: number, pz: number, selfSeg: RoadSeg, clearSq: number): boolean => {
      for (let i = 0; i < nearbySegs.length; i++) {
        const other = nearbySegs[i];
        if (other === selfSeg) continue;
        if (distToSegmentSq(px, pz, other.ax, other.az, other.bx, other.bz, other.lenSq) < clearSq) {
          return true;
        }
      }
      return false;
    };

    const renderedMidKeys = new Set<string>();
    const renderedJointKeys = new Set<string>();

    const addRoadJointAt = (vx: number, vz: number) => {
      if (vx < startX || vx >= endX || vz < startZ || vz >= endZ) return;
      const jKey = `${vx.toFixed(1)},${vz.toFixed(1)}`;
      if (renderedJointKeys.has(jKey)) return;
      renderedJointKeys.add(jKey);

      const { bridgeLift } = getProceduralLakeLiftAt(vx, vz);
      const eL1 = getProceduralLakeLiftAt(vx + 6.9, vz).bridgeLift;
      const eL2 = getProceduralLakeLiftAt(vx - 6.9, vz).bridgeLift;
      const eL3 = getProceduralLakeLiftAt(vx, vz + 6.9).bridgeLift;
      const eL4 = getProceduralLakeLiftAt(vx, vz - 6.9).bridgeLift;
      const maxEdgeLift = Math.max(bridgeLift, eL1, eL2, eL3, eL4);
      const minEdgeLift = Math.min(bridgeLift, eL1, eL2, eL3, eL4);
      const isBridge = bridgeLift > 0.14;
      const deckH = maxEdgeLift > 0.04 ? 0.42 : 0.16;

      const swDiscGeo = new THREE.CylinderGeometry(6.95, 6.95, deckH, 14);
      const rDiscGeo = new THREE.CylinderGeometry(5.72, 5.72, 0.07, 14);
      if (maxEdgeLift - minEdgeLift > 0.003) {
        const warpDisc = (geo: THREE.CylinderGeometry) => {
          const p = geo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const lx = p.getX(i);
            const lz = p.getZ(i);
            const dLift = getProceduralLakeLiftAt(vx + lx, vz + lz).bridgeLift - bridgeLift;
            p.setY(i, p.getY(i) + dLift);
          }
          p.needsUpdate = true;
          geo.computeVertexNormals();
        };
        warpDisc(swDiscGeo);
        warpDisc(rDiscGeo);
      }
      disposables.push(swDiscGeo, rDiscGeo);

      const swDisc = new THREE.Mesh(swDiscGeo, isBridge ? this.woodMat : this.shoulderMat);
      swDisc.position.set(vx, 0.136 + bridgeLift - deckH * 0.5, vz);
      swDisc.receiveShadow = true;

      const rDisc = new THREE.Mesh(rDiscGeo, this.roadMat);
      rDisc.position.set(vx, 0.186 + bridgeLift - 0.035, vz);
      rDisc.receiveShadow = true;

      group.add(swDisc, rDisc);

      // Grounded bridge pier underneath elevated over-water junctions (skip center navigable river channel so boats glide freely!)
      if (bridgeLift > 0.45 && getInterCityRiverDepth(vx, vz) < 0.22) {
        const pierH = bridgeLift + 1.25;
        const pierGeo = new THREE.CylinderGeometry(0.62, 0.78, pierH, 8);
        disposables.push(pierGeo);
        const pier = new THREE.Mesh(pierGeo, this.tunnelConcMat);
        pier.position.set(vx, 0.136 + bridgeLift - deckH - pierH * 0.5 + 0.08, vz);
        group.add(pier);
      }
    };

    for (let si = 0; si < nearbySegs.length; si++) {
      const s = nearbySegs[si];
      // Add seamless circular road/bridge joint discs at every vertex owned by this chunk
      addRoadJointAt(s.ax, s.az);
      addRoadJointAt(s.bx, s.bz);

      // Render road segment in the chunk that owns its midpoint
      if (s.mx < startX || s.mx >= endX || s.mz < startZ || s.mz >= endZ) continue;
      const segKey = `${s.mx.toFixed(1)},${s.mz.toFixed(1)}`;
      if (renderedMidKeys.has(segKey)) continue;
      renderedMidKeys.add(segKey);

      const angle = Math.atan2(s.bx - s.ax, s.bz - s.az);
      const ux = (s.bx - s.ax) / s.len;
      const uz = (s.bz - s.az) / s.len;
      const rx = -uz;
      const rz = ux;

      // Sample 5 points along segment so shore ramps are always subdivided smoothly
      const lift0 = getProceduralLakeLiftAt(s.ax, s.az).bridgeLift;
      const lift25 = getProceduralLakeLiftAt(s.ax + (s.bx - s.ax) * 0.25, s.az + (s.bz - s.az) * 0.25).bridgeLift;
      const liftM = getProceduralLakeLiftAt(s.mx, s.mz).bridgeLift;
      const lift75 = getProceduralLakeLiftAt(s.ax + (s.bx - s.ax) * 0.75, s.az + (s.bz - s.az) * 0.75).bridgeLift;
      const lift1 = getProceduralLakeLiftAt(s.bx, s.bz).bridgeLift;
      const maxLift = Math.max(lift0, lift25, liftM, lift75, lift1);
      const hasBridge = maxLift > 0.002;
      const isBridgeDeck = liftM > 0.14 || (lift0 > 0.14 && lift1 > 0.14);
      const slices = hasBridge ? 10 : 1;
      const segBias = (Math.abs(Math.round(s.mx * 3 + s.mz * 7)) % 5) * 0.002;
      const deckThickness = hasBridge ? 0.42 : 0.16;

      // Extend endpoints by 0.45m along travel tangent so consecutive sloped ribbons physically overlap with zero seams
      const exAx = s.ax - ux * 0.45;
      const exAz = s.az - uz * 0.45;
      const exBx = s.bx + ux * 0.45;
      const exBz = s.bz + uz * 0.45;

      const swGeo = createSlopedRibbonGeo(
        exAx,
        exAz,
        exBx,
        exBz,
        13.8,
        deckThickness,
        slices,
        (wx, wz) => 0.14 + getProceduralLakeLiftAt(wx, wz).bridgeLift + segBias
      );
      const rGeo = createSlopedRibbonGeo(
        exAx,
        exAz,
        exBx,
        exBz,
        11.4,
        0.07,
        slices,
        (wx, wz) => 0.19 + getProceduralLakeLiftAt(wx, wz).bridgeLift + segBias
      );
      disposables.push(swGeo, rGeo);

      const sw = new THREE.Mesh(swGeo, isBridgeDeck ? this.woodMat : this.shoulderMat);
      sw.receiveShadow = true;
      const rMesh = new THREE.Mesh(rGeo, this.roadMat);
      rMesh.receiveShadow = true;
      group.add(sw, rMesh);

      // Sloped yellow centerline dash (skip if another road crosses right over midpoint)
      if (s.len > 6 && !isPointBlockedByOtherRoad(s.mx, s.mz, s, 4.5 * 4.5)) {
        const dashHalf = Math.min(1.85, s.len * 0.24);
        const dax = s.mx - ux * dashHalf;
        const daz = s.mz - uz * dashHalf;
        const dbx = s.mx + ux * dashHalf;
        const dbz = s.mz + uz * dashHalf;
        const dashGeo = createSlopedRibbonGeo(
          dax,
          daz,
          dbx,
          dbz,
          0.28,
          0.03,
          hasBridge ? 2 : 1,
          (wx, wz) => 0.215 + getProceduralLakeLiftAt(wx, wz).bridgeLift + segBias
        );
        disposables.push(dashGeo);
        group.add(new THREE.Mesh(dashGeo, this.lineYellowMat));
      }

      // Smart Intersection-Clipped Sloped Bridge Guardrails (NEVER crosses or blocks another road!)
      if (hasBridge) {
        const railSteps = Math.max(2, Math.ceil(s.len / 4.2));
        const clearSq = 6.2 * 6.2;
        for (const side of [-6.45, 6.45]) {
          for (let k = 0; k < railSteps; k++) {
            const t0 = k / railSteps;
            const t1 = (k + 1) / railSteps;
            const tm = (t0 + t1) * 0.5;
            const c0x = s.ax + (s.bx - s.ax) * t0;
            const c0z = s.az + (s.bz - s.az) * t0;
            const cmx = s.ax + (s.bx - s.ax) * tm;
            const cmz = s.az + (s.bz - s.az) * tm;
            const c1x = s.ax + (s.bx - s.ax) * t1;
            const c1z = s.az + (s.bz - s.az) * t1;

            const l0 = getProceduralLakeLiftAt(c0x, c0z).bridgeLift;
            const lm = getProceduralLakeLiftAt(cmx, cmz).bridgeLift;
            const l1 = getProceduralLakeLiftAt(c1x, c1z).bridgeLift;
            if (lm < 0.12) continue;

            const x0 = c0x + rx * side;
            const z0 = c0z + rz * side;
            const xm = cmx + rx * side;
            const zm = cmz + rz * side;
            const x1 = c1x + rx * side;
            const z1 = c1z + rz * side;

            // Skip any rail sub-span whose inner zone comes within 6.2m of another road centerline
            const chkAX = x0 + (x1 - x0) * 0.18;
            const chkAZ = z0 + (z1 - z0) * 0.18;
            const chkBX = x0 + (x1 - x0) * 0.82;
            const chkBZ = z0 + (z1 - z0) * 0.82;
            if (
              isPointBlockedByOtherRoad(xm, zm, s, clearSq) ||
              isPointBlockedByOtherRoad(chkAX, chkAZ, s, clearSq) ||
              isPointBlockedByOtherRoad(chkBX, chkBZ, s, clearSq)
            ) {
              continue;
            }

            const railGeo = createSlopedRibbonGeo(
              x0,
              z0,
              x1,
              z1,
              0.34,
              0.92,
              1,
              (_wx, _wz, t) => 0.14 + THREE.MathUtils.lerp(l0, l1, t) + 0.92
            );
            disposables.push(railGeo);
            group.add(new THREE.Mesh(railGeo, this.woodMat));
          }
        }
      }

      // Streetlamp every second segment (skip if pole falls inside an intersecting road)
      if (Math.floor(Math.abs(s.mx + s.mz)) % 2 === 0 && !s.isTunnel) {
        const lx = s.mx + rx * 6.6;
        const lz = s.mz + rz * 6.6;
        if (!isPointBlockedByOtherRoad(lx, lz, s, 6.4 * 6.4)) {
          const roadY = 0.16 + liftM;
          const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 4.8, 6);
          const bulbGeo = new THREE.BoxGeometry(0.55, 0.2, 0.38);
          disposables.push(poleGeo, bulbGeo);
          const pole = new THREE.Mesh(poleGeo, this.poleMat);
          pole.position.set(lx, roadY + 2.4, lz);
          const bulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
          bulb.position.set(lx - rx * 0.3, roadY + 4.8, lz - rz * 0.3);
          group.add(pole, bulb);
        }
      }

      // Mountain Road Tunnel along hill ridge segments (hollow 12.8m bore, hills strictly outside walls & above roof)
      if (s.isTunnel) {
        const segLen = s.len + 2.4;
        const wallGeo = new THREE.BoxGeometry(2.0, 6.6, segLen * 0.98);
        const roofGeo = new THREE.BoxGeometry(16.8, 1.6, segLen * 0.98);
        const hillCapGeo = new THREE.ConeGeometry(12.2, 9.0, 7);
        const sideHillGeo = new THREE.ConeGeometry(9.2, 13.0, 7);
        const lightGeo = new THREE.BoxGeometry(3.2, 0.16, 1.8);
        disposables.push(wallGeo, roofGeo, hillCapGeo, sideHillGeo, lightGeo);

        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        for (const side of [-7.4, 7.4]) {
          const wx = s.mx + cosA * side;
          const wz = s.mz - sinA * side;
          const wall = new THREE.Mesh(wallGeo, this.tunnelConcMat);
          wall.position.set(wx, 3.3, wz);
          wall.rotation.y = angle;
          group.add(wall);

          // Flanking ridge hills strictly outside outer wall (|side| = 18.4, radius = 9.2 -> inner edge 9.2 > 8.4)
          const hx = s.mx + cosA * (side > 0 ? 18.4 : -18.4);
          const hz = s.mz - sinA * (side > 0 ? 18.4 : -18.4);
          const sideHill = new THREE.Mesh(sideHillGeo, this.tunnelMountainMat);
          sideHill.position.set(hx, 6.4, hz);
          group.add(sideHill);

          // Wall colliders along the tunnel flanks
          colliders.push({
            minX: wx - 1.2,
            maxX: wx + 1.2,
            minZ: wz - 1.2,
            maxZ: wz + 1.2,
            tag: 'tunnel_wall',
          });
        }

        const roof = new THREE.Mesh(roofGeo, this.tunnelConcMat);
        roof.position.set(s.mx, 7.0, s.mz);
        roof.rotation.y = angle;

        // Grassy mountain ridge cap cleanly seated ON TOP of roof (base at y = 7.7)
        const hillCap = new THREE.Mesh(hillCapGeo, this.tunnelMountainMat);
        hillCap.position.set(s.mx, 12.2, s.mz);

        const strip = new THREE.Mesh(lightGeo, this.tunnelLightMat);
        strip.position.set(s.mx, 6.0, s.mz);
        strip.rotation.y = angle;
        group.add(roof, hillCap, strip);

        if (s.isTunnelPortal) {
          const stripeGeo = new THREE.BoxGeometry(13.2, 0.85, 0.38);
          disposables.push(stripeGeo);
          const portal = new THREE.Mesh(stripeGeo, this.tunnelStripeMat);
          portal.position.set(s.mx, 7.0, s.mz);
          portal.rotation.y = angle;
          group.add(portal);
        }
      }
    }

    // Core Tunnel Connector Stubs (strictly midpoint-owned so rendered exactly once with seamless border link)
    const addStub = (rxPos: number, rzPos: number, w: number, d: number) => {
      if (rxPos < startX || rxPos >= endX || rzPos < startZ || rzPos >= endZ) return;
      const rGeo = new THREE.BoxGeometry(w, 0.06, d);
      const sGeo = new THREE.BoxGeometry(w + 2.4, 0.14, d + 2.4);
      disposables.push(rGeo, sGeo);
      const sw = new THREE.Mesh(sGeo, this.shoulderMat);
      sw.position.set(rxPos, 0.07, rzPos);
      const r = new THREE.Mesh(rGeo, this.roadMat);
      r.position.set(rxPos, 0.16, rzPos);
      group.add(sw, r);
    };
    addStub(-147.5, 0, 27, 11.4);
    addStub(0, -147.5, 11.4, 27);

    // 4. Grand Closed-Loop Railway Tracks streamed cleanly per chunk (with High Boat-Clearance River Bridges!)
    if (endX >= -340 && startX <= 340 && endZ >= -560 && startZ <= -55) {
      const pts = RAIL_LOOP_POINTS;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        if (midX < startX || midX >= endX || midZ < startZ || midZ >= endZ) continue;
        // Core City straightaway [-170..170, -70] is already rendered in WorldBuilder with gates & river bridge
        if (Math.abs(midZ + 70) < 2 && Math.abs(midX) < 172) continue;

        const segLen = Math.hypot(b.x - a.x, b.z - a.z) + 0.5;
        const angle = Math.atan2(b.x - a.x, b.z - a.z);
        const yA = getRailBridgeY(a.x, a.z);
        const yB = getRailBridgeY(b.x, b.z);
        const yM = (yA + yB) * 0.5;
        const pitch = -Math.atan2(yB - yA, Math.max(0.5, segLen));

        const bedGeo = new THREE.BoxGeometry(4.4, yM > 0.25 ? 0.42 : 0.18, segLen);
        const railGeo = new THREE.BoxGeometry(0.14, 0.14, segLen);
        const tieGeo = new THREE.BoxGeometry(2.8, 0.12, 0.45);
        disposables.push(bedGeo, railGeo, tieGeo);

        const segGrp = new THREE.Group();
        segGrp.position.set(midX, yM, midZ);
        segGrp.rotation.order = 'YXZ';
        segGrp.rotation.y = angle;
        segGrp.rotation.x = pitch;

        const bed = new THREE.Mesh(bedGeo, yM > 0.25 ? this.tunnelConcMat : this.railBedMat);
        bed.position.set(0, yM > 0.25 ? -0.1 : 0.09, 0);
        segGrp.add(bed);

        for (const side of [-0.9, 0.9]) {
          const rBar = new THREE.Mesh(railGeo, this.railSteelMat);
          rBar.position.set(side, 0.24, 0);
          segGrp.add(rBar);
        }

        const tie = new THREE.Mesh(tieGeo, this.woodMat);
        tie.position.set(0, 0.17, 0);
        segGrp.add(tie);
        group.add(segGrp);

        // Bridge piers on dry riverbanks (never blocking center navigable river channel!)
        if (yM > 0.6 && getInterCityRiverDepth(midX, midZ) < 0.28) {
          const rPierGeo = new THREE.BoxGeometry(3.6, yM + 0.8, 1.1);
          disposables.push(rPierGeo);
          const rPier = new THREE.Mesh(rPierGeo, this.tunnelConcMat);
          rPier.position.set(midX, (yM - 0.8) * 0.5, midZ);
          rPier.rotation.y = angle;
          group.add(rPier);
        }
      }
    }

    // 4b. Guaranteed City Landmarks in EVERY Procedural 'city' Macro Cell:
    //     1) Tall Enterable Skyscraper with Working Lift + Beds + Rooftop Panorama Deck
    //     2) City Amusement Park (Bianglala, Komidi Putar, Ayunan, Kora-Kora)
    //     3) Two Interactive Retail Shops with Front Etalase Showcase Artwork!
    if (!isCoreChunk && cell.biome === 'city') {
      const cityLabel =
        mx === 0 && mz === -1
          ? 'Kota Utara'
          : mx === 1 && mz === 0
            ? 'Kota Timur'
            : mx === -1 && mz === 0
              ? 'Kota Barat'
              : mx === 0 && mz === 2
                ? 'Kota Selatan'
                : `Kota Sektor (${mx},${mz})`;

      const blockSlots = [
        { ox: 28, oz: -28 }, // NE block of city grid
        { ox: -28, oz: 28 }, // SW block of city grid
        { ox: 28, oz: 28 },  // SE block of city grid
        { ox: -28, oz: -28 }, // NW block of city grid
      ];

      const isDryCityBlock = (bx: number, bz: number, pad = 12): boolean => {
        if (getInterCityRiverDepth(bx, bz) > 0.01) return false;
        if (getInterCityRiverDepth(bx + pad, bz) > 0.01 || getInterCityRiverDepth(bx - pad, bz) > 0.01) return false;
        if (getInterCityRiverDepth(bx, bz + pad) > 0.01 || getInterCityRiverDepth(bx, bz - pad) > 0.01) return false;
        if (getMinDistToRailLoop(bx, bz) < 16) return false;
        return getTerrainHeight(bx, bz) >= -0.02 && getTerrainHeight(bx, bz) <= 0.55;
      };

      const drySlots = blockSlots
        .map((s) => ({ x: cell.hubX + s.ox, z: cell.hubZ + s.oz }))
        .filter((p) => isDryCityBlock(p.x, p.z, 13));

      const skySlot = drySlots[0] ?? { x: cell.hubX + 28, z: cell.hubZ - 28 };
      const parkSlot = drySlots[1] ?? { x: cell.hubX - 28, z: cell.hubZ + 28 };
      const shopSlot = drySlots[2] ?? { x: cell.hubX + 28, z: cell.hubZ + 28 };

      // 1) Tall Enterable Skyscraper (owned by chunk containing skySlot)
      if (skySlot.x >= startX && skySlot.x < endX && skySlot.z >= startZ && skySlot.z < endZ) {
        const skyPalette = [0x0284c7, 0x4f46e5, 0x0f766e, 0x7c3aed, 0x1d4ed8];
        const accPalette = [0xf59e0b, 0x38bdf8, 0x10b981, 0xf43f5e, 0x22d3ee];
        const pIdx = Math.floor(hash2D(mx, mz, 901) * skyPalette.length);
        const skyRes = createEnterableSkyscraper({
          id: `city_${mx}_${mz}`,
          name: `Menara ${cityLabel}`,
          x: skySlot.x,
          y: Math.max(0, getTerrainHeight(skySlot.x, skySlot.z)),
          z: skySlot.z,
          rotY: 0,
          width: 16,
          depth: 16,
          numFloors: 5,
          floorHeight: 4.6,
          bodyColor: skyPalette[pIdx],
          accentColor: accPalette[pIdx],
        });
        group.add(skyRes.group);
        for (const c of skyRes.colliders) colliders.push(c);
        for (const w of skyRes.walkables) walkables.push(w);
        for (const room of skyRes.interiors) interiors.push(room);
        for (const z of skyRes.interactZones) interactZones.push(z);
        elevators.push(skyRes.elevator);
      }

      // 2) City Amusement Park (owned by chunk containing parkSlot, kept dynamic for live ride animation!)
      if (parkSlot.x >= startX && parkSlot.x < endX && parkSlot.z >= startZ && parkSlot.z < endZ) {
        const py = Math.max(0, getTerrainHeight(parkSlot.x, parkSlot.z));
        const plazaGeo = new THREE.BoxGeometry(36, 0.24, 30);
        disposables.push(plazaGeo);
        const plaza = new THREE.Mesh(plazaGeo, getPBRMat('parkPlazaTile', 0xfde68a, 0.72, 0.05));
        plaza.position.set(parkSlot.x, py + 0.12, parkSlot.z + 1.0);
        plaza.receiveShadow = true;
        group.add(plaza);

        const parkRes = createAmusementParkRides(parkSlot.x, parkSlot.z);
        parkRes.group.position.y = py;
        group.add(parkRes.group);
        dynamicRoots.add(parkRes.group);
        amusementParks.push(parkRes.anim);

        // Reserve full park plaza footprint from random procedural buildings + solid ride base colliders
        colliders.push(
          { minX: parkSlot.x + 7.5, maxX: parkSlot.x + 14.5, minZ: parkSlot.z - 7.0, maxZ: parkSlot.z - 1.5, tag: 'ride_ferris' },
          { minX: parkSlot.x - 15.5, maxX: parkSlot.x - 6.5, minZ: parkSlot.z - 9.5, maxZ: parkSlot.z - 0.5, tag: 'ride_carousel' },
          { minX: parkSlot.x - 2.5, maxX: parkSlot.x + 4.5, minZ: parkSlot.z + 7.2, maxZ: parkSlot.z + 12.8, tag: 'ride_kora' }
        );
        interactZones.push({
          id: `zone_ferris_${mx}_${mz}`,
          label: `Bianglala ${cityLabel} - Tekan (E) untuk Naik Wahana`,
          type: 'ferris_wheel',
          x: parkSlot.x + 11,
          y: py,
          z: parkSlot.z + 3.5,
          radius: 8.5,
        });
      }

      // 3) Two Interactive Etalase Retail Shops (owned by chunk containing shopSlot)
      if (shopSlot.x >= startX && shopSlot.x < endX && shopSlot.z >= startZ && shopSlot.z < endZ) {
        const shopDefs: {
          shopId: string;
          title: string;
          wall: number;
          awning: number;
          accent: number;
          prop: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir';
        }[] = [
          { shopId: 'ice_cream', title: 'Kedai Es Krim Gelato', wall: 0xfce7f3, awning: 0xec4899, accent: 0xf472b6, prop: 'ice_cream' },
          { shopId: 'cafe_bakery', title: 'Kafe Kopi & Bakery', wall: 0xfef3c7, awning: 0x92400e, accent: 0xf59e0b, prop: 'coffee' },
          { shopId: 'bakso_noodle', title: 'Warung Bakso & Mie', wall: 0xffedd5, awning: 0xdc2626, accent: 0xf97316, prop: 'bakso' },
          { shopId: 'souvenir_snack', title: 'Toko Suvenir & Jajanan', wall: 0xede9fe, awning: 0x7c3aed, accent: 0x22d3ee, prop: 'souvenir' },
        ];
        const basePick = Math.floor(hash2D(mx, mz, 933) * shopDefs.length);
        for (let si = 0; si < 2; si++) {
          const def = shopDefs[(basePick + si) % shopDefs.length];
          const sx = shopSlot.x + (si === 0 ? -7.5 : 7.5);
          const sz = shopSlot.z - 2.0;
          const sy = Math.max(0, getTerrainHeight(sx, sz));
          const shopMesh = createRetailShopGroup(def.shopId, def.title, def.wall, def.awning, def.accent, def.prop);
          shopMesh.position.set(sx, sy, sz);
          group.add(shopMesh);
          colliders.push({
            minX: sx - 5.1,
            maxX: sx + 5.1,
            minZ: sz - 4.2,
            maxZ: sz + 4.2,
            tag: 'retail_shop',
          });
          interactZones.push({
            id: `zone_shop_${mx}_${mz}_${def.shopId}`,
            label: `${def.title} (${cityLabel}) - Tekan (E) untuk Belanja`,
            type: 'retail_shop',
            shopId: def.shopId,
            x: sx,
            y: sy,
            z: sz + 6.0,
            radius: 7.5,
          });
        }
      }
    }

    // 5. Dense Realistic Enterable Houses, Shophouses & Balcony Apartments ONLY on flat roadside lots in Cities & Villages
    if (!isCoreChunk && (cell.biome === 'city' || cell.biome === 'village')) {
      const isDenseCity = cell.biome === 'city';
      const isVillage = cell.biome === 'village';
      // Structured lot grid in cities (up to 6 buildings/chunk) & cozy roadside clusters in villages (up to 3/chunk)
      const candidates: { bx: number; bz: number; idx: number }[] = [];
      if (isDenseCity) {
        const slots = [11, 27, 43, 55];
        let idx = 0;
        for (const ox of slots) {
          for (const oz of slots) {
            const jx = (hash2D(cx, cz, 100 + idx * 7) - 0.5) * 3.5;
            const jz = (hash2D(cx, cz, 101 + idx * 7) - 0.5) * 3.5;
            candidates.push({ bx: startX + ox + jx, bz: startZ + oz + jz, idx });
            idx++;
          }
        }
      } else {
        const count = 6;
        for (let b = 0; b < count; b++) {
          const bx = startX + 12 + hash2D(cx, cz, 102 + b * 20) * (CHUNK_SIZE - 24);
          const bz = startZ + 12 + hash2D(cx, cz, 103 + b * 20) * (CHUNK_SIZE - 24);
          candidates.push({ bx, bz, idx: b });
        }
      }

      const maxBuildings = isDenseCity ? 6 : 3;
      let builtCount = 0;
      const roadMargin = isDenseCity ? 4.8 : 6.0;
      const neighborMargin = isDenseCity ? 7.0 : 8.5;

      for (const cand of candidates) {
        if (builtCount >= maxBuildings) break;
        const { bx, bz, idx: b } = cand;
        if (!this.isClearForProp(bx, bz, roadMargin)) continue;
        if (
          colliders.some(
            (c) =>
              bx > c.minX - neighborMargin &&
              bx < c.maxX + neighborMargin &&
              bz > c.minZ - neighborMargin &&
              bz < c.maxZ + neighborMargin
          )
        ) {
          continue;
        }

        // Strict road proximity & flat ground check (NEVER spawn houses on isolated hills or slopes!)
        const roadInfo = getNearestRoadInfo(bx, bz);
        const maxRoadDist = isDenseCity ? 26 : 23;
        if (roadInfo.dist > maxRoadDist) continue;

        const by = getTerrainHeight(bx, bz);
        if (by < -0.02 || by > 0.45) continue;

        // Verify all 4 footprint corners sit on flat dry land (no hill clipping or floating foundations)
        const c1 = getTerrainHeight(bx - 5.2, bz - 5.2);
        const c2 = getTerrainHeight(bx + 5.2, bz - 5.2);
        const c3 = getTerrainHeight(bx - 5.2, bz + 5.2);
        const c4 = getTerrainHeight(bx + 5.2, bz + 5.2);
        if (
          Math.max(c1, c2, c3, c4) > 0.65 ||
          Math.min(c1, c2, c3, c4) < -0.08 ||
          getProceduralRoadAndLakeMask(bx, bz).lakeDepth > 0.02
        ) {
          continue;
        }

        // Orient every house & building toward the exact closest point on the nearest road!
        const rotY = roadInfo.rotY;
        const sinR = Math.sin(rotY);
        const cosR = Math.cos(rotY);

        const isEnterableHouse = isVillage
          ? b % 3 !== 2
          : hash2D(cx, cz, 108 + b * 11) > 0.44;

        if (isEnterableHouse) {
          // Ensure front gate & yard fence (8.5m ahead) stay clear of asphalt & lake water
          const gateMask = getProceduralRoadAndLakeMask(bx + sinR * 8.5, bz + cosR * 8.5);
          if (gateMask.roadDist < 6.8 || gateMask.lakeDepth > 0.04) continue;

          this.buildEnterableChunkHouse(
            group,
            colliders,
            interiors,
            walkables,
            interactZones,
            disposables,
            bx,
            by,
            bz,
            isDenseCity,
            hash2D(cx, cz, 107 + b * 20),
            rotY
          );
        } else {
          this.buildDetailedCityTower(
            group,
            colliders,
            disposables,
            bx,
            by,
            bz,
            isDenseCity,
            hash2D(cx, cz, 104 + b * 20),
            hash2D(cx, cz, 105 + b * 20),
            hash2D(cx, cz, 106 + b * 20),
            hash2D(cx, cz, 107 + b * 20),
            rotY
          );
        }
        builtCount++;
      }
    }

    // 6. Varied Random Trees (Bubble Clusters, Layered Pines, Acacia Umbrellas, Tall Poplars)
    const maxTrees = isCoreChunk ? 6 : cell.biome === 'city' ? 8 : 16;
    const placements: { tx: number; tz: number; ty: number; scale: number; rot: number; kind: number; tint: number }[] = [];
    const foliagePalette = [0x15803d, 0x16a34a, 0x22c55e, 0x4d7c0f, 0x166534, 0x65a30d];

    for (let t = 0; t < maxTrees * 2 && placements.length < maxTrees; t++) {
      const tx = startX + 4 + hash2D(cx, cz, 200 + t * 5) * (CHUNK_SIZE - 8);
      const tz = startZ + 4 + hash2D(cx, cz, 201 + t * 5) * (CHUNK_SIZE - 8);

      if (!this.isClearForProp(tx, tz, 2.5)) continue;
      if (colliders.some((c) => tx > c.minX - 2.4 && tx < c.maxX + 2.4 && tz > c.minZ - 2.4 && tz < c.maxZ + 2.4)) {
        continue;
      }

      const ty = getTerrainHeight(tx, tz);
      if (ty < -0.05) continue; // Never grow trees underwater

      const scale = 0.8 + hash2D(cx, cz, 202 + t * 5) * 0.58;
      const rot = hash2D(cx, cz, 203 + t * 5) * Math.PI * 2;
      const kind = Math.floor(hash2D(cx, cz, 204 + t * 5) * 4);
      const tint = foliagePalette[Math.floor(hash2D(cx, cz, 205 + t * 5) * foliagePalette.length)];

      placements.push({ tx, tz, ty, scale, rot, kind, tint });
      colliders.push({
        minX: tx - 0.5,
        maxX: tx + 0.5,
        minZ: tz - 0.5,
        maxZ: tz + 0.5,
        tag: 'tree',
      });
    }

    if (placements.length > 0) {
      const dummy = new THREE.Object3D();
      const trunkInst = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, placements.length);
      trunkInst.castShadow = false;

      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        dummy.position.set(p.tx, p.ty + 1.35 * p.scale, p.tz);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.set(p.scale, p.scale, p.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      group.add(trunkInst);

      const tmpColor = new THREE.Color();
      for (let k = 0; k < 4; k++) {
        const subset = placements.filter((p) => p.kind === k);
        if (subset.length === 0) continue;
        const inst = new THREE.InstancedMesh(this.canopyGeos[k], this.crownMat, subset.length);
        inst.castShadow = !this.isMobile;
        const canopyHeightOffset = k === 1 ? 3.5 : k === 3 ? 3.7 : 3.4;

        for (let i = 0; i < subset.length; i++) {
          const p = subset[i];
          dummy.position.set(p.tx, p.ty + canopyHeightOffset * p.scale, p.tz);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.set(p.scale, p.scale, p.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          tmpColor.setHex(p.tint);
          inst.setColorAt(i, tmpColor);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
      }
    }

    // 7. Countryside & Highland Rocks
    if (!isCoreChunk && cell.biome !== 'city') {
      for (let r = 0; r < 2; r++) {
        const rx = startX + 8 + hash2D(cx, cz, 400 + r) * (CHUNK_SIZE - 16);
        const rz = startZ + 8 + hash2D(cx, cz, 410 + r) * (CHUNK_SIZE - 16);
        if (!this.isClearForProp(rx, rz, 3.0)) continue;
        const ry = getTerrainHeight(rx, rz);
        if (ry < 0) continue;
        const rMesh = new THREE.Mesh(this.rockGeo, this.rockMat);
        const s = 0.8 + hash2D(cx, cz, 420 + r) * 1.15;
        rMesh.scale.set(s * 1.3, s * 0.85, s);
        rMesh.position.set(rx, ry + s * 0.4, rz);
        rMesh.rotation.set(r * 0.5, r * 1.1, 0);
        rMesh.castShadow = false;
        group.add(rMesh);

        colliders.push({
          minX: rx - s * 1.1,
          maxX: rx + s * 1.1,
          minZ: rz - s * 1.1,
          maxZ: rz + s * 1.1,
          tag: 'rock',
        });
      }
    }

    // Batch all static chunk meshes by material into merged draw calls (keep dynamicRoots unmerged!)
    this.mergeChunkStaticMeshes(group, disposables, dynamicRoots);

    return { key, cx, cz, group, colliders, interiors, walkables, interactZones, elevators, amusementParks, disposables };
  }

  /**
   * Collapses hundreds of static meshes inside a chunk (buildings, windows, balconies, roads,
   * rails, tunnels, fences, rocks) into one merged BufferGeometry per shared material.
   */
  private mergeChunkStaticMeshes(
    group: THREE.Group,
    disposables: THREE.BufferGeometry[],
    dynamicRoots?: Set<THREE.Object3D>
  ) {
    group.updateMatrixWorld(true);

    interface Bucket {
      mat: THREE.Material;
      geos: THREE.BufferGeometry[];
      castShadow: boolean;
      receiveShadow: boolean;
    }

    const buckets = new Map<THREE.Material, Bucket>();
    const keptChildren: THREE.Object3D[] = [];
    const keptGeos = new Set<THREE.BufferGeometry>();

    const collect = (obj: THREE.Object3D) => {
      if (dynamicRoots && dynamicRoots.has(obj)) {
        keptChildren.push(obj);
        return;
      }
      if (obj instanceof THREE.InstancedMesh) {
        keptChildren.push(obj);
        return;
      }
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        if (Array.isArray(mat)) {
          keptChildren.push(obj);
          keptGeos.add(obj.geometry);
          return;
        }
        const std = mat as THREE.MeshStandardMaterial;
        // Keep vertex-colored terrain and bump-mapped animated water intact
        if (std.vertexColors || std.bumpMap || std.map) {
          keptChildren.push(obj);
          keptGeos.add(obj.geometry);
          return;
        }
        const cloned = obj.geometry.clone();
        cloned.applyMatrix4(obj.matrixWorld);
        const prepped = prepPart(cloned);
        if (prepped !== cloned) cloned.dispose();

        let bucket = buckets.get(mat);
        if (!bucket) {
          bucket = { mat, geos: [], castShadow: false, receiveShadow: false };
          buckets.set(mat, bucket);
        }
        bucket.geos.push(prepped);
        if (obj.castShadow && !this.isMobile) bucket.castShadow = true;
        if (obj.receiveShadow) bucket.receiveShadow = true;
        return;
      }
      for (const child of obj.children) {
        collect(child);
      }
    };

    for (const child of group.children) {
      collect(child);
    }

    // Dispose original unmerged geometries that are not shared and not kept
    const nextDisposables: THREE.BufferGeometry[] = [];
    for (const geo of disposables) {
      if (keptGeos.has(geo)) {
        nextDisposables.push(geo);
      } else {
        geo.dispose();
      }
    }

    group.clear();
    for (const k of keptChildren) {
      if (!dynamicRoots || !dynamicRoots.has(k)) {
        k.updateMatrix();
        k.matrixAutoUpdate = false;
      }
      group.add(k);
    }

    for (const bucket of buckets.values()) {
      if (bucket.geos.length === 0) continue;
      const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      if (!merged) continue;
      merged.computeBoundingSphere();
      nextDisposables.push(merged);

      const mesh = new THREE.Mesh(merged, bucket.mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }

    group.updateMatrix();
    group.matrixAutoUpdate = false;

    disposables.length = 0;
    for (const g of nextDisposables) disposables.push(g);
  }

  /**
   * Builds a multi-story apartment/office tower or commercial shophouse with individual framed
   * glass windows, projecting glass-railed balconies (kaca balkon), entrance portico, and roof details.
   */
  private buildDetailedCityTower(
    group: THREE.Group,
    colliders: ColliderBox[],
    disposables: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    isCity: boolean,
    wSeed: number,
    dSeed: number,
    hSeed: number,
    cSeed: number,
    rotY = 0
  ) {
    const bw = 9.0 + wSeed * 5.0;
    const bd = 8.6 + dSeed * 4.8;
    const floors = isCity ? 3 + Math.floor(hSeed * 4) : 2;
    const floorH = 3.2;
    const bh = floors * floorH + 0.8;

    const palette = [0xf1f5f9, 0xe2e8f0, 0xbae6fd, 0xfde68a, 0xc7d2fe, 0xfecdd3];
    const accentPalette = [0x2563eb, 0x0284c7, 0xd97706, 0x059669, 0x4f46e5, 0xe11d48];
    const bodyColor = palette[Math.floor(cSeed * palette.length)];
    const accentColor = accentPalette[Math.floor(cSeed * accentPalette.length)];
    const bodyMat = getPBRMat('cityTowerWall', bodyColor, 0.68, 0.1);
    const accentMat = getPBRMat('cityTowerTrim', accentColor, 0.48, 0.2);

    const bGroup = new THREE.Group();
    bGroup.position.set(x, y, z);
    bGroup.rotation.y = rotY;

    // Main building volume
    const bodyGeo = new THREE.BoxGeometry(bw, bh, bd);
    const basePlinthGeo = new THREE.BoxGeometry(bw + 0.35, 0.6, bd + 0.35);
    const parapetGeo = new THREE.BoxGeometry(bw + 0.4, 0.55, bd + 0.4);
    disposables.push(bodyGeo, basePlinthGeo, parapetGeo);

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = bh / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    const plinth = new THREE.Mesh(basePlinthGeo, this.poleMat);
    plinth.position.y = 0.3;

    const roofParapet = new THREE.Mesh(parapetGeo, accentMat);
    roofParapet.position.y = bh + 0.25;
    bGroup.add(body, plinth, roofParapet);

    // Rooftop pitched tile crown on smaller 2-story buildings or rooftop penthouse on towers
    if (!isCity) {
      const roofShape = new THREE.Shape();
      roofShape.moveTo(-bw / 2 - 0.8, 0);
      roofShape.lineTo(0, 2.3);
      roofShape.lineTo(bw / 2 + 0.8, 0);
      roofShape.closePath();
      const pitchedGeo = new THREE.ExtrudeGeometry(roofShape, { depth: bd + 1.4, bevelEnabled: false });
      pitchedGeo.translate(0, 0, -(bd + 1.4) / 2);
      disposables.push(pitchedGeo);
      const pitched = new THREE.Mesh(pitchedGeo, getPBRMat('tileRoof', 0xb91c1c, 0.62, 0.12));
      pitched.position.y = bh + 0.45;
      pitched.castShadow = true;
      bGroup.add(pitched);
    } else {
      const pentGeo = new THREE.BoxGeometry(bw * 0.45, 1.8, bd * 0.45);
      disposables.push(pentGeo);
      const pent = new THREE.Mesh(pentGeo, this.poleMat);
      pent.position.y = bh + 1.2;
      bGroup.add(pent);
    }

    // Ground floor entrance canopy + double glass lobby door
    const canopyGeo = new THREE.BoxGeometry(4.2, 0.22, 2.0);
    const doorFrameGeo = new THREE.BoxGeometry(3.0, 2.6, 0.22);
    const doorGlassGeo = new THREE.BoxGeometry(2.6, 2.35, 0.26);
    disposables.push(canopyGeo, doorFrameGeo, doorGlassGeo);

    const canopy = new THREE.Mesh(canopyGeo, accentMat);
    canopy.position.set(0, 3.1, bd / 2 + 0.9);
    const dFrame = new THREE.Mesh(doorFrameGeo, this.frameWhiteMat);
    dFrame.position.set(0, 1.4, bd / 2 + 0.04);
    const dGlass = new THREE.Mesh(doorGlassGeo, this.winGlassMat);
    dGlass.position.set(0, 1.38, bd / 2 + 0.06);
    bGroup.add(canopy, dFrame, dGlass);

    // Individual Framed Windows + Projecting Glass Balconies (Kaca Balkon) across floors
    const winW = 1.65;
    const winH = 1.45;
    const winFrameGeo = new THREE.BoxGeometry(winW + 0.24, winH + 0.24, 0.14);
    const winPaneGeo = new THREE.BoxGeometry(winW, winH, 0.18);
    const balcSlabGeo = new THREE.BoxGeometry(3.2, 0.18, 1.25);
    const balcGlassGeo = new THREE.BoxGeometry(3.12, 0.95, 0.08);
    const balcRailGeo = new THREE.BoxGeometry(3.22, 0.08, 0.12);
    disposables.push(winFrameGeo, winPaneGeo, balcSlabGeo, balcGlassGeo, balcRailGeo);

    const cols = Math.max(2, Math.floor((bw - 1.6) / 2.8));
    for (let f = 1; f < floors; f++) {
      const fy = f * floorH + 1.4;
      for (let c = 0; c < cols; c++) {
        const wx = -((cols - 1) * 2.5) / 2 + c * 2.5;
        for (const zSign of [-1, 1]) {
          const wf = new THREE.Mesh(winFrameGeo, this.frameWhiteMat);
          wf.position.set(wx, fy, zSign * (bd / 2 + 0.02));
          const wp = new THREE.Mesh(winPaneGeo, this.winGlassMat);
          wp.position.set(wx, fy, zSign * (bd / 2 + 0.04));
          bGroup.add(wf, wp);
        }
      }

      // Add projecting Glass Balcony on front facade
      const slab = new THREE.Mesh(balcSlabGeo, this.frameWhiteMat);
      slab.position.set(0, fy - 0.95, bd / 2 + 0.58);
      const bGlass = new THREE.Mesh(balcGlassGeo, this.balconyGlassMat);
      bGlass.position.set(0, fy - 0.38, bd / 2 + 1.15);
      const bRail = new THREE.Mesh(balcRailGeo, this.poleMat);
      bRail.position.set(0, fy + 0.12, bd / 2 + 1.15);
      bGroup.add(slab, bGlass, bRail);
    }

    // Side windows
    const sideCols = Math.max(2, Math.floor((bd - 1.6) / 2.9));
    const sideFrameGeo = new THREE.BoxGeometry(0.14, winH + 0.24, winW + 0.24);
    const sidePaneGeo = new THREE.BoxGeometry(0.18, winH, winW);
    disposables.push(sideFrameGeo, sidePaneGeo);
    for (let f = 1; f < floors; f++) {
      const fy = f * floorH + 1.4;
      for (let c = 0; c < sideCols; c++) {
        const wz = -((sideCols - 1) * 2.6) / 2 + c * 2.6;
        for (const xSign of [-1, 1]) {
          const sf = new THREE.Mesh(sideFrameGeo, this.frameWhiteMat);
          sf.position.set(xSign * (bw / 2 + 0.02), fy, wz);
          const sp = new THREE.Mesh(sidePaneGeo, this.winGlassMat);
          sp.position.set(xSign * (bw / 2 + 0.04), fy, wz);
          bGroup.add(sf, sp);
        }
      }
    }

    group.add(bGroup);
    const swapped = Math.abs(Math.sin(rotY)) > 0.5;
    const halfX = (swapped ? bd : bw) / 2 + 0.45;
    const halfZ = (swapped ? bw : bd) / 2 + 0.45;
    colliders.push({
      minX: x - halfX,
      maxX: x + halfX,
      minZ: z - halfZ,
      maxZ: z + halfZ,
      tag: 'rural_building',
    });
  }

  /**
   * Builds a realistic, walkable house in any infinite city or village chunk with:
   * pitched genteng tiled roof, raised front porch, framed doorway & door leaf,
   * framed windows, optional 2nd-floor glass balcony, yard fence with open gate, and front yard tree.
   */
  private buildEnterableChunkHouse(
    group: THREE.Group,
    colliders: ColliderBox[],
    interiors: InteriorBounds[],
    walkables: WalkableSurface[],
    interactZones: InteractZone[],
    disposables: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    isCityHouse: boolean,
    colorSeed: number,
    rotY = 0
  ) {
    const w = 10.6;
    const d = 9.4;
    const h = 4.5;
    const wallT = 0.45;
    const doorW = 3.1;
    const doorH = 3.1;
    const floorTopOffset = 0.18;

    const palette = [0xfef3c7, 0xfde2e4, 0xd1fae5, 0xdbeafe, 0xffedd5, 0xf1f5f9];
    const roofColors = [0xb91c1c, 0xc2410c, 0x9a3412, 0x334155];
    const wallColor = palette[Math.floor(colorSeed * palette.length)];
    const roofColor = roofColors[Math.floor(colorSeed * roofColors.length)];
    const wallMat = getPBRMat('chunkWall', wallColor, 0.72, 0.08);
    const floorMat = getPBRMat('chunkFloor', isCityHouse ? 0xf8fafc : 0xe7e5e4, 0.36, 0.08);
    const roofMat = getPBRMat('chunkTileRoof', roofColor, 0.62, 0.12);
    const ridgeMat = getPBRMat('roofRidge', 0x7c2d12, 0.55, 0.15);

    const hGroup = new THREE.Group();
    hGroup.position.set(x, y, z);
    hGroup.rotation.y = rotY;

    // 1. Raised Interior Tiled Floor, Front Porch Terrace & Split Ceiling with Walkable Stairwell Opening
    const floorGeo = new THREE.BoxGeometry(w - 0.15, 0.24, d - 0.15);
    const porchGeo = new THREE.BoxGeometry(w * 0.85, 0.24, 2.6);
    const stepGeo = new THREE.BoxGeometry(3.8, 0.12, 0.75);
    // Split ceiling slab leaves an open stairwell along East side (localX: +2.1 .. +4.8, localZ: -2.6 .. +3.2)
    const ceilLeftGeo = new THREE.BoxGeometry(w - 2.9, 0.25, d);
    const ceilBackGeo = new THREE.BoxGeometry(2.9, 0.25, 2.4);
    const lampGeo = new THREE.BoxGeometry(1.4, 0.1, 1.4);
    disposables.push(floorGeo, porchGeo, stepGeo, ceilLeftGeo, ceilBackGeo, lampGeo);

    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, floorTopOffset - 0.12, 0);
    floorMesh.receiveShadow = true;

    const porchMesh = new THREE.Mesh(porchGeo, floorMat);
    porchMesh.position.set(0, floorTopOffset - 0.12, d / 2 + 1.25);
    porchMesh.receiveShadow = true;

    const stepMesh = new THREE.Mesh(stepGeo, this.shoulderMat);
    stepMesh.position.set(0, 0.05, d / 2 + 2.85);

    const ceilLeft = new THREE.Mesh(ceilLeftGeo, this.frameWhiteMat);
    ceilLeft.position.set(-1.45, h, 0);
    const ceilBack = new THREE.Mesh(ceilBackGeo, this.frameWhiteMat);
    ceilBack.position.set(w / 2 - 1.45, h, -d / 2 + 1.2);
    const lamp = new THREE.Mesh(lampGeo, this.tunnelLightMat);
    lamp.position.set(-1.0, h - 0.15, 0);
    hGroup.add(floorMesh, porchMesh, stepMesh, ceilLeft, ceilBack, lamp);

    // Interior Wooden Staircase (Tangga Dalam) along East wall climbing from localZ=+2.6 to localZ=-2.2!
    const stairSteps = 10;
    const stairStepGeo = new THREE.BoxGeometry(1.75, 0.22, 0.56);
    const stairRailGeo = new THREE.BoxGeometry(0.1, 0.9, 5.4);
    disposables.push(stairStepGeo, stairRailGeo);
    for (let st = 0; st < stairSteps; st++) {
      const t = (st + 0.5) / stairSteps;
      const sy = floorTopOffset + t * (h + 0.12 - floorTopOffset);
      const sz = 2.6 - t * 4.8;
      const step = new THREE.Mesh(stairStepGeo, this.woodMat);
      step.position.set(3.45, sy - 0.11, sz);
      hGroup.add(step);
    }
    const stairRail = new THREE.Mesh(stairRailGeo, this.woodMat);
    stairRail.position.set(2.55, (floorTopOffset + h) * 0.5 + 0.45, 0.2);
    stairRail.rotation.x = Math.atan2(h - floorTopOffset, 4.8);
    hGroup.add(stairRail);

    // Porch Canopy & Twin Terrace Columns
    const canopyGeo = new THREE.BoxGeometry(w * 0.76, 0.18, 2.5);
    const pillarGeo = new THREE.CylinderGeometry(0.14, 0.16, 3.2, 8);
    disposables.push(canopyGeo, pillarGeo);
    const porchCanopy = new THREE.Mesh(canopyGeo, roofMat);
    porchCanopy.position.set(0, 3.45, d / 2 + 1.2);
    porchCanopy.rotation.x = 0.14;
    hGroup.add(porchCanopy);
    for (const px of [-w * 0.34, w * 0.34]) {
      const pillar = new THREE.Mesh(pillarGeo, this.frameWhiteMat);
      pillar.position.set(px, 1.78, d / 2 + 2.15);
      hGroup.add(pillar);
    }

    // 2. Hollow Walls with Open South Doorway + Framed Door & Swung Open Door Leaf
    const backWallGeo = new THREE.BoxGeometry(w, h, wallT);
    const sideWallGeo = new THREE.BoxGeometry(wallT, h, d);
    const pierSpan = (w - doorW) / 2;
    const pierGeo = new THREE.BoxGeometry(pierSpan, h, wallT);
    const lintelGeo = new THREE.BoxGeometry(doorW + 0.1, h - doorH, wallT);
    const jambGeo = new THREE.BoxGeometry(0.16, doorH, wallT + 0.1);
    const doorHeaderGeo = new THREE.BoxGeometry(doorW + 0.2, 0.18, wallT + 0.1);
    const doorLeafGeo = new THREE.BoxGeometry(1.35, doorH - 0.15, 0.1);
    disposables.push(backWallGeo, sideWallGeo, pierGeo, lintelGeo, jambGeo, doorHeaderGeo, doorLeafGeo);

    const northWall = new THREE.Mesh(backWallGeo, wallMat);
    northWall.position.set(0, h / 2, -d / 2 + wallT / 2);
    northWall.castShadow = true;

    const westWall = new THREE.Mesh(sideWallGeo, wallMat);
    westWall.position.set(-w / 2 + wallT / 2, h / 2, 0);
    westWall.castShadow = true;

    const eastWall = new THREE.Mesh(sideWallGeo, wallMat);
    eastWall.position.set(w / 2 - wallT / 2, h / 2, 0);
    eastWall.castShadow = true;

    const leftPier = new THREE.Mesh(pierGeo, wallMat);
    leftPier.position.set(-doorW / 2 - pierSpan / 2, h / 2, d / 2 - wallT / 2);
    const rightPier = new THREE.Mesh(pierGeo, wallMat);
    rightPier.position.set(doorW / 2 + pierSpan / 2, h / 2, d / 2 - wallT / 2);
    const lintel = new THREE.Mesh(lintelGeo, wallMat);
    lintel.position.set(0, doorH + (h - doorH) / 2, d / 2 - wallT / 2);

    // Door Frame (Kusen) & Swung Open Wooden Door Leaf
    for (const jx of [-doorW / 2 + 0.06, doorW / 2 - 0.06]) {
      const jamb = new THREE.Mesh(jambGeo, this.woodMat);
      jamb.position.set(jx, doorH / 2 + 0.08, d / 2 - wallT / 2);
      hGroup.add(jamb);
    }
    const doorHeader = new THREE.Mesh(doorHeaderGeo, this.woodMat);
    doorHeader.position.set(0, doorH + 0.06, d / 2 - wallT / 2);
    const openDoorLeaf = new THREE.Mesh(doorLeafGeo, this.woodMat);
    openDoorLeaf.position.set(-doorW / 2 + 0.18, doorH / 2 + 0.08, d / 2 - wallT - 0.65);
    openDoorLeaf.rotation.y = Math.PI / 2.2;
    hGroup.add(northWall, westWall, eastWall, leftPier, rightPier, lintel, doorHeader, openDoorLeaf);

    // 3. Framed Windows (Front Left/Right + East/West Side Windows)
    const winFrameGeo = new THREE.BoxGeometry(1.9, 1.55, 0.14);
    const winGlassGeo = new THREE.BoxGeometry(1.62, 1.28, 0.18);
    const winSillGeo = new THREE.BoxGeometry(2.1, 0.14, 0.34);
    const mullionGeo = new THREE.BoxGeometry(0.1, 1.32, 0.22);
    disposables.push(winFrameGeo, winGlassGeo, winSillGeo, mullionGeo);

    for (const wx of [-doorW / 2 - pierSpan / 2, doorW / 2 + pierSpan / 2]) {
      const wf = new THREE.Mesh(winFrameGeo, this.frameWhiteMat);
      wf.position.set(wx, 2.25, d / 2 + 0.03);
      const wg = new THREE.Mesh(winGlassGeo, this.winGlassMat);
      wg.position.set(wx, 2.25, d / 2 + 0.05);
      const ws = new THREE.Mesh(winSillGeo, this.frameWhiteMat);
      ws.position.set(wx, 1.45, d / 2 + 0.08);
      const wm = new THREE.Mesh(mullionGeo, this.frameWhiteMat);
      wm.position.set(wx, 2.25, d / 2 + 0.06);
      hGroup.add(wf, wg, ws, wm);
    }

    const sWinFrameGeo = new THREE.BoxGeometry(0.14, 1.5, 2.1);
    const sWinGlassGeo = new THREE.BoxGeometry(0.18, 1.22, 1.82);
    disposables.push(sWinFrameGeo, sWinGlassGeo);
    for (const sx of [-w / 2 - 0.02, w / 2 + 0.02]) {
      const swf = new THREE.Mesh(sWinFrameGeo, this.frameWhiteMat);
      swf.position.set(sx, 2.3, 0);
      const swg = new THREE.Mesh(sWinGlassGeo, this.winGlassMat);
      swg.position.set(sx, 2.3, 0);
      hGroup.add(swf, swg);
    }

    // 4. Walkable Hollow 2nd Floor / Loft Bedroom (with Glass Balcony Terrace!) + Pitched Atap Genteng
    const upperH = isCityHouse ? 3.2 : 2.8;
    const upperWallMat = wallMat;
    const uBackGeo = new THREE.BoxGeometry(w, upperH, wallT);
    const uSideGeo = new THREE.BoxGeometry(wallT, upperH, d);
    const uFrontRailGeo = new THREE.BoxGeometry(w - 0.6, 1.05, 0.1);
    const uFrontBarGeo = new THREE.BoxGeometry(w - 0.4, 0.08, 0.14);
    disposables.push(uBackGeo, uSideGeo, uFrontRailGeo, uFrontBarGeo);

    const uBack = new THREE.Mesh(uBackGeo, upperWallMat);
    uBack.position.set(0, h + upperH / 2, -d / 2 + wallT / 2);
    const uWest = new THREE.Mesh(uSideGeo, upperWallMat);
    uWest.position.set(-w / 2 + wallT / 2, h + upperH / 2, 0);
    const uEast = new THREE.Mesh(uSideGeo, upperWallMat);
    uEast.position.set(w / 2 - wallT / 2, h + upperH / 2, 0);
    const uBalcGlass = new THREE.Mesh(uFrontRailGeo, this.balconyGlassMat);
    uBalcGlass.position.set(0, h + 0.65, d / 2 - 0.2);
    const uBalcRail = new THREE.Mesh(uFrontBarGeo, this.poleMat);
    uBalcRail.position.set(0, h + 1.2, d / 2 - 0.2);
    hGroup.add(uBack, uWest, uEast, uBalcGlass, uBalcRail);

    const roofBaseY = h + upperH;

    // Pitched Gable Tiled Roof (Atap Genteng) + Lisplang + Nok
    const roofW = w;
    const roofD = d;
    const roofZOffset = 0;
    const peakH = 2.6;

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-roofW / 2 - 0.85, 0);
    gableShape.lineTo(0, peakH);
    gableShape.lineTo(roofW / 2 + 0.85, 0);
    gableShape.lineTo(roofW / 2 + 0.6, -0.25);
    gableShape.lineTo(0, peakH - 0.35);
    gableShape.lineTo(-roofW / 2 - 0.6, -0.25);
    gableShape.closePath();

    const roofShellGeo = new THREE.ExtrudeGeometry(gableShape, { depth: roofD + 1.5, bevelEnabled: false });
    roofShellGeo.translate(0, 0, -(roofD + 1.5) / 2);

    const gableWallShape = new THREE.Shape();
    gableWallShape.moveTo(-roofW / 2, 0);
    gableWallShape.lineTo(0, peakH - 0.32);
    gableWallShape.lineTo(roofW / 2, 0);
    gableWallShape.closePath();
    const gableWallGeo = new THREE.ExtrudeGeometry(gableWallShape, { depth: roofD - 0.1, bevelEnabled: false });
    gableWallGeo.translate(0, 0, -(roofD - 0.1) / 2);

    const ridgeGeo = new THREE.BoxGeometry(0.45, 0.35, roofD + 1.65);
    const ribGeo = new THREE.BoxGeometry(0.18, 0.12, roofD + 1.52);
    disposables.push(roofShellGeo, gableWallGeo, ridgeGeo, ribGeo);

    const roofMesh = new THREE.Mesh(roofShellGeo, roofMat);
    roofMesh.position.set(0, roofBaseY, roofZOffset);
    roofMesh.castShadow = true;

    const gableWallMesh = new THREE.Mesh(gableWallGeo, wallMat);
    gableWallMesh.position.set(0, roofBaseY, roofZOffset);

    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridgeMesh.position.set(0, roofBaseY + peakH + 0.05, roofZOffset);
    hGroup.add(roofMesh, gableWallMesh, ridgeMesh);

    // Tile course ribs on roof slopes (genteng detail)
    for (const s of [0.35, 0.65]) {
      const rx = (roofW / 2 + 0.7) * s;
      const ry = roofBaseY + peakH * (1 - s);
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(ribGeo, ridgeMat);
        rib.position.set(side * rx, ry, roofZOffset);
        hGroup.add(rib);
      }
    }

    // 5. Yard Fence (Pagar Halaman) with Wide Open Front Gate + Front Yard Ornamental Tree & Flowers
    const fenceZ = d / 2 + 3.8;
    const fenceLeftSpan = (w + 1.8 - 4.0) / 2;
    const fWallGeo = new THREE.BoxGeometry(fenceLeftSpan, 0.45, 0.28);
    const fPicketGeo = new THREE.BoxGeometry(fenceLeftSpan, 0.65, 0.1);
    const sideFenceGeo = new THREE.BoxGeometry(0.24, 0.95, 3.8);
    const gatePillarGeo = new THREE.BoxGeometry(0.48, 1.45, 0.48);
    disposables.push(fWallGeo, fPicketGeo, sideFenceGeo, gatePillarGeo);

    for (const side of [-1, 1]) {
      const fCenter = side * (2.0 + fenceLeftSpan / 2);
      const fw = new THREE.Mesh(fWallGeo, this.frameWhiteMat);
      fw.position.set(fCenter, 0.22, fenceZ);
      const fp = new THREE.Mesh(fPicketGeo, this.fenceDarkMat);
      fp.position.set(fCenter, 0.75, fenceZ);
      const gp = new THREE.Mesh(gatePillarGeo, this.frameWhiteMat);
      gp.position.set(side * 2.15, 0.72, fenceZ);
      const sf = new THREE.Mesh(sideFenceGeo, this.frameWhiteMat);
      sf.position.set(side * (w / 2 + 0.85), 0.48, d / 2 + 1.9);
      hGroup.add(fw, fp, gp, sf);
    }

    // Ornamental Front Yard Tree + Flower Planter Box (left front yard)
    const yardTreeX = -w * 0.36;
    const yardTreeZ = d / 2 + 2.55;
    const yTrunkGeo = new THREE.CylinderGeometry(0.14, 0.2, 1.6, 6);
    const yLeafGeo = new THREE.IcosahedronGeometry(0.95, 1);
    const planterGeo = new THREE.BoxGeometry(1.8, 0.35, 1.1);
    const flowerGeo = new THREE.BoxGeometry(1.4, 0.35, 0.75);
    disposables.push(yTrunkGeo, yLeafGeo, planterGeo, flowerGeo);

    const yTrunk = new THREE.Mesh(yTrunkGeo, this.trunkMat);
    yTrunk.position.set(yardTreeX, 0.8, yardTreeZ);
    const yLeaf = new THREE.Mesh(yLeafGeo, getPBRMat('yardLeaf', 0x16a34a, 0.8, 0.04));
    yLeaf.position.set(yardTreeX, 2.05, yardTreeZ);
    yLeaf.castShadow = true;

    const planter = new THREE.Mesh(planterGeo, this.frameWhiteMat);
    planter.position.set(w * 0.34, 0.18, d / 2 + 2.8);
    const flowers = new THREE.Mesh(flowerGeo, this.flowerMat);
    flowers.position.set(w * 0.34, 0.46, d / 2 + 2.8);
    hGroup.add(yTrunk, yLeaf, planter, flowers);

    // 6. Usable Detailed Beds on BOTH Floor 1 AND Floor 2/Loft + Table!
    const bedLocalX = -2.6;
    const bedLocalZ = -2.5;
    const bed2LocalX = -2.2;
    const bed2LocalZ = -2.2;
    const floor2TopOffset = h + 0.14;
    const bedFrameGeo = new THREE.BoxGeometry(2.5, 0.34, 1.68);
    const bedHeadGeo = new THREE.BoxGeometry(0.18, 0.96, 1.72);
    const mattressGeo = new THREE.BoxGeometry(2.36, 0.24, 1.54);
    const duvetGeo = new THREE.BoxGeometry(1.66, 0.14, 1.56);
    const pillowGeo = new THREE.BoxGeometry(0.42, 0.14, 0.62);
    const tableGeo = new THREE.BoxGeometry(1.8, 0.85, 1.2);
    disposables.push(bedFrameGeo, bedHeadGeo, mattressGeo, duvetGeo, pillowGeo, tableGeo);

    const duvetPalette = [0x3b82f6, 0xec4899, 0x10b981, 0xf59e0b, 0x8b5cf6];
    const duvetColor = duvetPalette[Math.floor(colorSeed * duvetPalette.length)];
    const duvetColor2 = duvetPalette[(Math.floor(colorSeed * duvetPalette.length) + 2) % duvetPalette.length];

    const addLocalBed = (bxL: number, byL: number, bzL: number, col: number) => {
      const bf = new THREE.Mesh(bedFrameGeo, this.woodMat);
      bf.position.set(bxL, byL + 0.2, bzL);
      const bh = new THREE.Mesh(bedHeadGeo, this.woodMat);
      bh.position.set(bxL - 1.18, byL + 0.56, bzL);
      const bm = new THREE.Mesh(mattressGeo, this.frameWhiteMat);
      bm.position.set(bxL, byL + 0.44, bzL);
      const bd = new THREE.Mesh(duvetGeo, getPBRMat('chunkBedDuvet', col, 0.78, 0.04));
      bd.position.set(bxL + 0.32, byL + 0.54, bzL);
      const bp = new THREE.Mesh(pillowGeo, this.frameWhiteMat);
      bp.position.set(bxL - 0.82, byL + 0.6, bzL);
      hGroup.add(bf, bh, bm, bd, bp);
    };

    addLocalBed(bedLocalX, floorTopOffset, bedLocalZ, duvetColor);
    addLocalBed(bed2LocalX, floor2TopOffset, bed2LocalZ, duvetColor2);

    const table = new THREE.Mesh(tableGeo, this.woodMat);
    table.position.set(-2.4, floorTopOffset + 0.42, 1.6);
    hGroup.add(table);

    group.add(hGroup);

    // Exact 90-degree cardinal rotation transform for walkables, wall/fence colliders & interior bounds
    const cosR = Math.round(Math.cos(rotY));
    const sinR = Math.round(Math.sin(rotY));
    const toWorldBox = (lMinX: number, lMaxX: number, lMinZ: number, lMaxZ: number) => {
      const pts: [number, number][] = [
        [lMinX, lMinZ],
        [lMaxX, lMinZ],
        [lMinX, lMaxZ],
        [lMaxX, lMaxZ],
      ];
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [lx, lz] of pts) {
        const wx = x + lx * cosR + lz * sinR;
        const wz = z - lx * sinR + lz * cosR;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      }
      return { minX, maxX, minZ, maxZ };
    };

    // Register Walkable Floor 1 + Porch, Walkable Interior Stair Ramp, and Walkable Floor 2 / Loft!
    walkables.push(
      {
        ...toWorldBox(-w / 2, w / 2, -d / 2, d / 2 + 2.7),
        topY: y + floorTopOffset,
      },
      {
        ...toWorldBox(-w / 2 + 0.2, 2.2, -d / 2 + 0.2, d / 2 - 0.2),
        topY: y + floor2TopOffset,
      },
      {
        ...toWorldBox(2.2, w / 2 - 0.2, -d / 2 + 0.2, -2.1),
        topY: y + floor2TopOffset,
      }
    );

    // Stair Ramp Walkable aligned with cardinal house rotation (climbs from localZ=+2.6 -> localZ=-2.2)
    const stairBox = toWorldBox(2.45, w / 2 - 0.35, -2.2, 2.6);
    const stairAxis: 'x' | 'z' = Math.abs(sinR) > 0.5 ? 'x' : 'z';
    const pStartX = x + 3.45 * cosR + 2.6 * sinR;
    const pStartZ = z - 3.45 * sinR + 2.6 * cosR;
    const pEndX = x + 3.45 * cosR + -2.2 * sinR;
    const pEndZ = z - 3.45 * sinR + -2.2 * cosR;
    const ascAlongAxis = stairAxis === 'x' ? pEndX > pStartX : pEndZ > pStartZ;
    walkables.push({
      ...stairBox,
      topY: y + floor2TopOffset,
      rampAxis: stairAxis,
      rampStartY: ascAlongAxis ? y + floorTopOffset : y + floor2TopOffset,
      rampEndY: ascAlongAxis ? y + floor2TopOffset : y + floorTopOffset,
    });

    // Hollow wall + yard fence colliders (Upper Floor front glass balustrade protects Floor 2!)
    const maxWallY = y + h + upperH;
    colliders.push(
      { ...toWorldBox(-w / 2 - 0.2, w / 2 + 0.2, -d / 2 - 0.2, -d / 2 + wallT + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(-w / 2 - 0.2, -w / 2 + wallT + 0.2, -d / 2 - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(w / 2 - wallT - 0.2, w / 2 + 0.2, -d / 2 - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(-w / 2 - 0.2, -doorW / 2 + 0.2, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(doorW / 2 - 0.2, w / 2 + 0.2, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      // Floor 2 front balcony railing across doorway span (starts at h - 0.3 so Floor 1 doorway stays open!)
      { ...toWorldBox(-doorW / 2 - 0.1, doorW / 2 + 0.1, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y + h - 0.3, maxY: maxWallY, tag: 'house_wall' },
      // Front yard fences & tree (ground floor only)
      { ...toWorldBox(-w / 2 - 0.9, -2.0, fenceZ - 0.25, fenceZ + 0.25), minY: y, maxY: y + 2.2, tag: 'yard_fence' },
      { ...toWorldBox(2.0, w / 2 + 0.9, fenceZ - 0.25, fenceZ + 0.25), minY: y, maxY: y + 2.2, tag: 'yard_fence' },
      { ...toWorldBox(yardTreeX - 0.4, yardTreeX + 0.4, yardTreeZ - 0.4, yardTreeZ + 0.4), minY: y, maxY: y + 3.5, tag: 'tree' }
    );

    const bed1WorldX = x + bedLocalX * cosR + bedLocalZ * sinR;
    const bed1WorldZ = z - bedLocalX * sinR + bedLocalZ * cosR;
    const bed2WorldX = x + bed2LocalX * cosR + bed2LocalZ * sinR;
    const bed2WorldZ = z - bed2LocalX * sinR + bed2LocalZ * cosR;
    const houseLabel = isCityHouse ? 'Rumah Kota' : 'Rumah Pedesaan';

    interiors.push(
      {
        ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
        floorY: y,
        ceilingY: y + h,
        name: `${houseLabel} Lt.1`,
        bedX: bed1WorldX,
        bedY: y + floorTopOffset,
        bedZ: bed1WorldZ,
      },
      {
        ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
        floorY: y + h,
        ceilingY: y + h + upperH,
        name: `${houseLabel} Lt.2`,
        bedX: bed2WorldX,
        bedY: y + floor2TopOffset,
        bedZ: bed2WorldZ,
      }
    );

    interactZones.push(
      {
        id: `zone_bed_ch_${Math.round(x)}_${Math.round(z)}_f1`,
        label: `Tempat Tidur ${houseLabel} Lt.1 - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed1WorldX,
        y: y + floorTopOffset,
        z: bed1WorldZ,
        radius: 3.8,
      },
      {
        id: `zone_bed_ch_${Math.round(x)}_${Math.round(z)}_f2`,
        label: `Tempat Tidur ${houseLabel} Lt.2 - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed2WorldX,
        y: y + floor2TopOffset,
        z: bed2WorldZ,
        radius: 3.8,
      }
    );
  }

  private isClearForProp(tx: number, tz: number, margin: number): boolean {
    // Keep Core City center AND the entire Grand Lake (Danau Raya) + Long Bridge approaches clear
    if (tx > -158 && tx < 165 && tz > -135 && tz < 366) return false;
    // Keep Grand Railway Loop & Stations clear
    if (getMinDistToRailLoop(tx, tz) < 12 + margin) return false;
    for (const st of TRAIN_STATIONS) {
      if (Math.hypot(tx - st.x, tz - st.z) < 22) return false;
    }
    // Keep Inter-City Suspended Monorail / KRL Gantung stations & viaduct piers clear
    for (const t of CABLE_CAR_TOWERS) {
      if (Math.hypot(tx - t.x, tz - t.z) < (t.isStation ? 18 : 6.5)) return false;
    }
    // Keep curvy procedural roads & lakes clear
    const { roadDist, lakeDepth } = getProceduralRoadAndLakeMask(tx, tz);
    if (roadDist < 10.5 + margin || lakeDepth > 0.05) return false;
    return true;
  }
}
