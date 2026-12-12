import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ColliderBox } from './types';
import { getPBRMat } from './AssetBuilder';

export const CHUNK_SIZE = 64;
export const CHUNK_LOAD_RADIUS = 3; // 7x7 chunks = 448m x 448m active window
export const CHUNK_UNLOAD_RADIUS = 4;
export const CELL_SIZE = 320;

export type MacroBiome = 'core' | 'city' | 'village' | 'lake' | 'hills';

export interface InteriorBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
  name: string;
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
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
    x: 18,
    z: -77,
    rotY: 0,
    loopDist: findClosestRailDist(18, -70),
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

function getMinDistToRailLoop(x: number, z: number): number {
  // Broad bounding reject for infinite chunks far outside the railway loop
  if (x < -360 || x > 360 || z < -580 || z > -35) return 999;

  let minSq = 999999;
  const pts = RAIL_LOOP_POINTS;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dSq = distToSegmentSq(x, z, a.x, a.z, b.x, b.z, dx * dx + dz * dz);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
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
  // Force Satellite Cities right at the 3 outer Train Station hubs!
  if ((mx === 1 && mz === -1) || (mx === -1 && mz === -1) || (mx === 0 && mz === -2)) {
    return 'city';
  }
  const h = hash2D(mx, mz, 777);
  if (h < 0.24) return 'city';
  if (h < 0.52) return 'village';
  if (h < 0.72) return 'lake';
  return 'hills';
}

function hasHorizontalEdge(mx: number, mz: number): boolean {
  // Top edge of cell (mx, mz) at z = mz * 320 - 160
  if (mx === 0 && mz === 1) return false; // Keep Southern Beach cove open
  if (mx === 0 && mz === 0) return true;  // North Tunnel exit
  return mz % 2 === 0 || hash2D(mx, mz, 501) > 0.34;
}

function hasVerticalEdge(mx: number, mz: number): boolean {
  // Left edge of cell (mx, mz) at x = mx * 320 - 160
  if ((mx === 0 || mx === 1) && mz === 0) return true; // Core West Tunnel & East exit
  return mx % 2 === 0 || hash2D(mx, mz, 601) > 0.34;
}

function getHorizontalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeZ = mz * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: 0, z: edgeZ }; // North tunnel alignment
  if (mx === 0 && mz === -1) return { x: 0, z: edgeZ };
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

  // Internal junction / curve hub (shifted slightly for organic winding layout)
  let hubX = cx + (hash2D(mx, mz, 33) - 0.5) * 100;
  let hubZ = cz + (hash2D(mx, mz, 44) - 0.5) * 100;
  if (mx === 1 && mz === -1) {
    hubX = 300;
    hubZ = -265;
  } else if (mx === -1 && mz === -1) {
    hubX = -300;
    hubZ = -265;
  } else if (mx === 0 && mz === -2) {
    hubX = 0;
    hubZ = -580;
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

  // Build smooth quadratic Bezier curves from each active port into the cell's internal junction/curve
  ports.forEach((pt, idx) => {
    const curveSwirl = (hash2D(mx, mz, 90 + idx) - 0.5) * 70;
    // Control point enters perpendicular from border so cross-cell transitions stay smooth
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
      const dx = nx - prevX;
      const dz = nz - prevZ;
      const lenSq = dx * dx + dz * dz;
      const len = Math.sqrt(lenSq);
      const midX = (prevX + nx) * 0.5;
      const midZ = (prevZ + nz) * 0.5;
      const isTunnel = biome === 'hills' && s >= 3 && s <= 5 && idx % 2 === 0;
      roadSegs.push({
        ax: prevX,
        az: prevZ,
        bx: nx,
        bz: nz,
        len,
        lenSq,
        mx: midX,
        mz: midZ,
        isTunnel,
      });
      prevX = nx;
      prevZ = nz;
    }
  });

  // In 'city' cells, add an urban cross-loop street around hub so cities feel dense & lively
  if (biome === 'city') {
    const r = 34;
    const corners: [number, number][] = [
      [hubX - r, hubZ - r],
      [hubX + r, hubZ - r],
      [hubX + r, hubZ + r],
      [hubX - r, hubZ + r],
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      roadSegs.push({
        ax: a[0],
        az: a[1],
        bx: b[0],
        bz: b[1],
        len: Math.hypot(dx, dz),
        lenSq: dx * dx + dz * dz,
        mx: (a[0] + b[0]) * 0.5,
        mz: (a[1] + b[1]) * 0.5,
      });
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

export function getActiveRoadSegmentsNear(x: number, z: number): RoadSeg[] {
  const { mx, mz } = getMacroCellCoords(x, z);
  const segs: RoadSeg[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = getMacroCellData(mx + dx, mz + dz);
      for (const s of cell.roadSegs) segs.push(s);
    }
  }
  return segs;
}

export function sampleNearbyRoadPoint(x: number, z: number, minDist = 55, maxDist = 210): {
  x: number;
  z: number;
  yaw: number;
  biome: MacroBiome;
} | null {
  const { mx, mz } = getMacroCellCoords(x, z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = getMacroCellData(mx + dx, mz + dz);
      if (cell.roadSegs.length === 0) continue;
      for (let i = 0; i < cell.roadSegs.length; i++) {
        const seg = cell.roadSegs[(i * 3 + Math.abs(mx + mz)) % cell.roadSegs.length];
        const d = Math.hypot(seg.mx - x, seg.mz - z);
        if (d >= minDist && d <= maxDist) {
          const yaw = Math.atan2(seg.bx - seg.ax, seg.bz - seg.az);
          return { x: seg.mx, z: seg.mz, yaw, biome: cell.biome };
        }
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

function getProceduralRoadAndLakeMask(x: number, z: number): {
  roadDist: number;
  lakeDepth: number;
  biome: MacroBiome;
  bridgeHeight: number;
} {
  const { mx, mz } = getMacroCellCoords(x, z);
  const cell = getMacroCellData(mx, mz);
  let minDistSq = 999999;
  let lakeDepth = 0;

  // Check current cell + adjacent cell only if near border (within 26m)
  const localX = x - (mx * CELL_SIZE - CELL_SIZE / 2);
  const localZ = z - (mz * CELL_SIZE - CELL_SIZE / 2);
  const checkX = localX < 28 ? -1 : localX > CELL_SIZE - 28 ? 1 : 0;
  const checkZ = localZ < 28 ? -1 : localZ > CELL_SIZE - 28 ? 1 : 0;

  const inspectCell = (c: MacroCellData) => {
    for (let i = 0; i < c.roadSegs.length; i++) {
      const s = c.roadSegs[i];
      const dSq = distToSegmentSq(x, z, s.ax, s.az, s.bx, s.bz, s.lenSq);
      if (dSq < minDistSq) minDistSq = dSq;
    }
    if (c.lake) {
      const dl = Math.hypot(x - c.lake.x, z - c.lake.z);
      if (dl < c.lake.r + 8) {
        const depth = smoothstep(c.lake.r + 8, c.lake.r - 4, dl);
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
  // If road crosses over a procedural lake, elevate smoothly onto a 1.6m bridge
  const bridgeHeight = roadDist < 8.5 && lakeDepth > 0.15 ? 1.65 * smoothstep(0.15, 0.55, lakeDepth) : 0;

  return { roadDist, lakeDepth, biome: cell.biome, bridgeHeight };
}

/**
 * Smooth continuous non-blocky terrain height across the infinite procedural world.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Core City & Southern Beach Bay (X in [-160..160], Z in [-160..160])
  if (x >= -160 && x <= 160 && z >= -160 && z <= 160) {
    if (z > 108) {
      if (z <= 118 && Math.abs(x) <= 62) return 0.45; // Boardwalk
      if (z >= 118 && z <= 130 && Math.abs(x) <= 105) {
        const t = smoothstep(118, 130, z);
        const startH = Math.abs(x) <= 62 ? 0.45 : 0.15;
        return THREE.MathUtils.lerp(startH, 0.02, t);
      }
      if (z > 130 && Math.abs(x) <= 105) return 0.02;
      if (Math.abs(x) <= 105) return 0.15 * smoothstep(108, 118, z);
    }
    if (x >= -124 && x <= 156 && z >= -122 && z <= 112) {
      return 0;
    }
  }

  // Keep Grand Closed Railway Loop flat at y = 0 so train tracks & stations sit flush
  const railDist = getMinDistToRailLoop(x, z);
  if (railDist < 12) return 0;

  const { roadDist, lakeDepth, biome, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  if (bridgeHeight > 0) return bridgeHeight;
  if (roadDist < 10.5) return 0;

  // Lower terrain cleanly under procedural lake water (y = -0.9m basin)
  if (lakeDepth > 0.05 && roadDist > 11) {
    return -0.9 * lakeDepth;
  }

  const roadMask = smoothstep(10.5, 25, roadDist);
  const railMask = smoothstep(12, 26, railDist);
  const flatMask = Math.min(roadMask, railMask);
  if (flatMask <= 0.001) return 0;

  // Biome-driven elevation amplitude
  const w1 = Math.sin(x * 0.011) * Math.cos(z * 0.012);
  const w2 = Math.sin((x * 0.8 + z * 0.6) * 0.024 + 1.1) * 0.55;
  const w3 = Math.cos(x * 0.045 - z * 0.039) * 0.22;

  let amp = 5.5;
  if (biome === 'city') amp = 1.8;
  else if (biome === 'village') amp = 3.8;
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
  // Lake Bridge approach connector road X = 60
  if (Math.abs(x - 60) <= 6.8 && ((z >= -81 && z <= -63) || (z >= -16 && z <= 40))) {
    return Math.abs(x - 60) <= 5.5 ? 0.16 : 0.14;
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

  // 2. Core Elevated Lake Bridge (X in [53, 67], Z in [-64, -16])
  if (x >= 53 && x <= 67 && z >= -64 && z <= -16) {
    const maxBridgeHeight = 3.8;
    if (z < -50) return THREE.MathUtils.clamp((z - -64) / 14, 0, 1) * maxBridgeHeight + 0.15;
    if (z <= -30) return maxBridgeHeight + 0.28;
    return THREE.MathUtils.clamp((-16 - z) / 14, 0, 1) * maxBridgeHeight + 0.15;
  }

  // 3. Core Eastern Lake Pier (deck at y=0.35, height=0.35 -> top=0.525)
  if (x >= 67 && x <= 89 && z >= 18.7 && z <= 25.3) return 0.525;
  // 4. Core Beach Boardwalk (deck at y=0.45, height=0.35 -> top=0.625)
  if (z >= 108.2 && z <= 115.8 && x >= -82 && x <= 82) return 0.625;
  // 5. Core Beach Fishing Pier (deck at y=0.55, height=0.38 -> top=0.74)
  if (Math.abs(x) <= 3.1 && z >= 114 && z <= 138) return 0.74;

  // 6. Procedural Lake Wooden Piers (deck at y=0.35, height=0.35 -> top=0.525)
  const lake = isNearProceduralLake(x, z);
  if (lake && Math.abs(z - lake.pierZ) <= 2.35 && x >= lake.pierX - 6 && x <= lake.pierX + 10) {
    return 0.525;
  }

  // 7. Railway Gravel Bed & Ties (top ~0.22m)
  if (getMinDistToRailLoop(x, z) < 2.2) {
    return 0.22;
  }

  // 8. Core City Roads & Sidewalks
  const coreRoadH = getCoreCityRoadSurfaceHeight(x, z);
  if (coreRoadH > 0) return coreRoadH;

  // 9. Procedural Curvy Roads, Shoulders & Lake Bridges
  const { roadDist, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  if (bridgeHeight > 0) {
    return roadDist < 5.7 ? bridgeHeight + 0.03 : bridgeHeight;
  }
  if (roadDist < 5.7) return 0.19;
  if (roadDist < 7.0) return 0.14;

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

  // Shared materials
  private terrainMat: THREE.MeshStandardMaterial;
  private roadMat: THREE.MeshStandardMaterial;
  private shoulderMat: THREE.MeshStandardMaterial;
  private lineYellowMat: THREE.MeshStandardMaterial;
  private trunkMat: THREE.MeshStandardMaterial;
  private crownMat: THREE.MeshStandardMaterial;
  private rockMat: THREE.MeshStandardMaterial;
  private waterLakeMat: THREE.MeshPhysicalMaterial;
  private sandMat: THREE.MeshStandardMaterial;
  private poleMat: THREE.MeshStandardMaterial;
  private lampBulbMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshStandardMaterial;
  private railBedMat: THREE.MeshStandardMaterial;
  private railSteelMat: THREE.MeshStandardMaterial;
  private tunnelConcMat: THREE.MeshStandardMaterial;
  private tunnelLightMat: THREE.MeshStandardMaterial;
  private tunnelStripeMat: THREE.MeshStandardMaterial;
  private winGlassMat: THREE.MeshPhysicalMaterial;
  private balconyGlassMat: THREE.MeshPhysicalMaterial;
  private frameWhiteMat: THREE.MeshStandardMaterial;
  private fenceDarkMat: THREE.MeshStandardMaterial;
  private flowerMat: THREE.MeshStandardMaterial;

  // Shared geometries
  private trunkGeo: THREE.BufferGeometry;
  private canopyGeos: THREE.BufferGeometry[];
  private rockGeo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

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
    this.waterLakeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      roughness: 0.12,
      metalness: 0.16,
      transparent: true,
      opacity: 0.86,
      clearcoat: 0.95,
    });
    this.poleMat = getPBRMat('pole', 0x334155, 0.5, 0.7);
    this.lampBulbMat = getPBRMat('chunkLamp', 0xfef08a, 0.2, 0.1, 0xfef08a, 0.8);
    this.woodMat = getPBRMat('wood', 0x92400e, 0.8, 0.05);
    this.railBedMat = getPBRMat('gravel', 0x475569, 0.95, 0.05);
    this.railSteelMat = getPBRMat('railSteel', 0xcbd5e1, 0.3, 0.85);
    this.tunnelConcMat = getPBRMat('tunnelConc', 0x334155, 0.7, 0.2);
    this.tunnelLightMat = getPBRMat('tLight', 0xfef08a, 0.2, 0.1, 0xfef08a, 1.4);
    this.tunnelStripeMat = getPBRMat('tunnelStripe', 0xf59e0b, 0.3, 0.1);
    this.winGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c192c,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    this.balconyGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      roughness: 0.05,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.45,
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

    if (pcx === this.lastPlayerChunkX && pcz === this.lastPlayerChunkZ) {
      return;
    }
    this.lastPlayerChunkX = pcx;
    this.lastPlayerChunkZ = pcz;

    // 1. Unload distant chunks infinitely
    for (const [key, chunk] of this.loadedChunks.entries()) {
      const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
      if (dist > CHUNK_UNLOAD_RADIUS) {
        this.scene.remove(chunk.group);
        for (const geo of chunk.disposables) {
          geo.dispose();
        }
        this.loadedChunks.delete(key);
      }
    }

    // 2. Load nearby chunks infinitely in EVERY direction
    for (let dz = -CHUNK_LOAD_RADIUS; dz <= CHUNK_LOAD_RADIUS; dz++) {
      for (let dx = -CHUNK_LOAD_RADIUS; dx <= CHUNK_LOAD_RADIUS; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        if (!this.loadedChunks.has(key)) {
          const chunk = this.createChunk(cx, cz, key);
          this.loadedChunks.set(key, chunk);
          this.scene.add(chunk.group);
        }
      }
    }

    // Rebuild cached colliders, enterable room bounds & walkable porches/floors
    const nextColliders: ColliderBox[] = [];
    const nextInteriors: InteriorBounds[] = [];
    const nextWalkables: WalkableSurface[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (const c of chunk.colliders) nextColliders.push(c);
      for (const room of chunk.interiors) nextInteriors.push(room);
      for (const w of chunk.walkables) nextWalkables.push(w);
    }
    this.activeCollidersCache = nextColliders;
    this.activeInteriorsCache = nextInteriors;
    this.activeWalkablesCache = nextWalkables;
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

  public getLoadedChunkCount(): number {
    return this.loadedChunks.size;
  }

  private createChunk(cx: number, cz: number, key: string): LoadedChunk {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];
    const interiors: InteriorBounds[] = [];
    const walkables: WalkableSurface[] = [];
    const disposables: THREE.BufferGeometry[] = [];

    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const endX = startX + CHUNK_SIZE;
    const endZ = startZ + CHUNK_SIZE;
    const centerX = startX + CHUNK_SIZE / 2;
    const centerZ = startZ + CHUNK_SIZE / 2;

    // 1. Smooth Infinite Terrain Mesh
    const segs = 12;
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

      if (wy < -0.15 || (wz > 113 && wz < 160 && Math.abs(wx) < 110)) {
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
            const sandGeo = new THREE.CircleGeometry(nc.lake.r + 6, 32);
            sandGeo.rotateX(-Math.PI / 2);
            const lakeGeo = new THREE.CircleGeometry(nc.lake.r, 32);
            lakeGeo.rotateX(-Math.PI / 2);
            const pierGeo = new THREE.BoxGeometry(16, 0.35, 4.6);
            disposables.push(sandGeo, lakeGeo, pierGeo);

            const sandMesh = new THREE.Mesh(sandGeo, this.sandMat);
            sandMesh.position.set(nc.lake.x, 0.01, nc.lake.z);
            sandMesh.receiveShadow = true;

            const lakeMesh = new THREE.Mesh(lakeGeo, this.waterLakeMat);
            lakeMesh.position.set(nc.lake.x, 0.04, nc.lake.z);

            const pierMesh = new THREE.Mesh(pierGeo, this.woodMat);
            pierMesh.position.set(nc.lake.pierX + 2, 0.35, nc.lake.pierZ);
            pierMesh.castShadow = true;

            group.add(sandMesh, lakeMesh, pierMesh);
          }
        }
      }
    }

    // 3. Render Winding Curvy Roads, Bridges & Mountain Tunnels
    const renderedMidKeys = new Set<string>();
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nc = getMacroCellData(mx + dx, mz + dz);
        for (const s of nc.roadSegs) {
          // Render segment in the chunk that owns its midpoint
          if (s.mx < startX || s.mx >= endX || s.mz < startZ || s.mz >= endZ) continue;
          const segKey = `${s.mx.toFixed(1)},${s.mz.toFixed(1)}`;
          if (renderedMidKeys.has(segKey)) continue;
          renderedMidKeys.add(segKey);

          const angle = Math.atan2(s.bx - s.ax, s.bz - s.az);
          const segLen = s.len + 2.4; // slight overlap hides polygon seams on curves
          const overLake = nc.lake && Math.hypot(s.mx - nc.lake.x, s.mz - nc.lake.z) < nc.lake.r + 2;
          const roadY = overLake ? 1.65 : 0.16;

          const swGeo = new THREE.BoxGeometry(13.8, overLake ? 0.38 : 0.14, segLen);
          const rGeo = new THREE.BoxGeometry(11.4, 0.06, segLen);
          const dashGeo = new THREE.BoxGeometry(0.28, 0.04, Math.min(3.5, s.len * 0.48));
          disposables.push(swGeo, rGeo, dashGeo);

          const sw = new THREE.Mesh(swGeo, overLake ? this.woodMat : this.shoulderMat);
          sw.position.set(s.mx, overLake ? 1.48 : 0.07, s.mz);
          sw.rotation.y = angle;
          sw.receiveShadow = true;

          const rMesh = new THREE.Mesh(rGeo, this.roadMat);
          rMesh.position.set(s.mx, roadY, s.mz);
          rMesh.rotation.y = angle;
          rMesh.receiveShadow = true;

          const dash = new THREE.Mesh(dashGeo, this.lineYellowMat);
          dash.position.set(s.mx, roadY + 0.05, s.mz);
          dash.rotation.y = angle;

          group.add(sw, rMesh, dash);

          if (overLake) {
            const railGeo = new THREE.BoxGeometry(0.32, 0.9, segLen);
            disposables.push(railGeo);
            for (const side of [-6.4, 6.4]) {
              const rail = new THREE.Mesh(railGeo, this.woodMat);
              rail.position.set(
                s.mx + Math.cos(angle) * side,
                2.0,
                s.mz - Math.sin(angle) * side
              );
              rail.rotation.y = angle;
              group.add(rail);
            }
          }

          // Streetlamp every second segment
          if (Math.floor(Math.abs(s.mx + s.mz)) % 2 === 0 && !s.isTunnel) {
            const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 4.8, 6);
            const bulbGeo = new THREE.BoxGeometry(0.55, 0.2, 0.38);
            disposables.push(poleGeo, bulbGeo);
            const lx = s.mx + Math.cos(angle) * 6.6;
            const lz = s.mz - Math.sin(angle) * 6.6;
            const pole = new THREE.Mesh(poleGeo, this.poleMat);
            pole.position.set(lx, roadY + 2.4, lz);
            const bulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
            bulb.position.set(lx - Math.cos(angle) * 0.3, roadY + 4.8, lz + Math.sin(angle) * 0.3);
            group.add(pole, bulb);
          }

          // Mountain Road Tunnel along hill ridge segments
          if (s.isTunnel) {
            const wallGeo = new THREE.BoxGeometry(2.0, 6.5, segLen * 0.96);
            const roofGeo = new THREE.BoxGeometry(15.6, 1.6, segLen * 0.96);
            const hillCapGeo = new THREE.ConeGeometry(13.5, 9.5, 7);
            const lightGeo = new THREE.BoxGeometry(3.2, 0.16, 1.8);
            const stripeGeo = new THREE.BoxGeometry(12.2, 0.85, 0.35);
            disposables.push(wallGeo, roofGeo, hillCapGeo, lightGeo, stripeGeo);

            for (const side of [-7.0, 7.0]) {
              const wall = new THREE.Mesh(wallGeo, this.tunnelConcMat);
              wall.position.set(s.mx + Math.cos(angle) * side, 3.25, s.mz - Math.sin(angle) * side);
              wall.rotation.y = angle;
              group.add(wall);
            }
            const roof = new THREE.Mesh(roofGeo, this.tunnelConcMat);
            roof.position.set(s.mx, 6.9, s.mz);
            roof.rotation.y = angle;
            const hillCap = new THREE.Mesh(hillCapGeo, getPBRMat('tunnelMountain', 0x274e31, 0.85, 0.05));
            hillCap.position.set(s.mx, 10.8, s.mz);
            const strip = new THREE.Mesh(lightGeo, this.tunnelLightMat);
            strip.position.set(s.mx, 5.9, s.mz);
            strip.rotation.y = angle;
            const portal = new THREE.Mesh(stripeGeo, this.tunnelStripeMat);
            portal.position.set(s.mx, 6.9, s.mz);
            portal.rotation.y = angle;
            group.add(roof, hillCap, strip, portal);
          }
        }
      }
    }

    // Core Tunnel Connector Stubs (X=-160..-135, Z=0 | Z=-160..-135, X=0 | X=110..160, Z=-105)
    if (isCoreChunk) {
      const addStub = (rx: number, rz: number, w: number, d: number) => {
        const rGeo = new THREE.PlaneGeometry(w, d);
        rGeo.rotateX(-Math.PI / 2);
        const sGeo = new THREE.BoxGeometry(w + 2.4, 0.14, d + 2.4);
        disposables.push(rGeo, sGeo);
        const sw = new THREE.Mesh(sGeo, this.shoulderMat);
        sw.position.set(rx, 0.07, rz);
        const r = new THREE.Mesh(rGeo, this.roadMat);
        r.position.set(rx, 0.16, rz);
        group.add(sw, r);
      };
      if (startX <= -135 && endX >= -160 && startZ <= 12 && endZ >= -12) {
        addStub(-147.5, 0, 26, 12);
      }
      if (startZ <= -135 && endZ >= -160 && startX <= 12 && endX >= -12) {
        addStub(0, -147.5, 12, 26);
      }
      if (startX <= 160 && endX >= 105 && startZ <= -95 && endZ >= -115) {
        addStub(132.5, -105, 56, 12);
      }
    }

    // 4. Grand Closed-Loop Railway Tracks streamed cleanly per chunk
    if (endX >= -340 && startX <= 340 && endZ >= -560 && startZ <= -55) {
      const pts = RAIL_LOOP_POINTS;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        if (midX < startX || midX >= endX || midZ < startZ || midZ >= endZ) continue;
        // Core City straightaway [-170..170, -70] is already rendered in WorldBuilder with gates
        if (Math.abs(midZ + 70) < 2 && Math.abs(midX) < 172) continue;

        const segLen = Math.hypot(b.x - a.x, b.z - a.z) + 0.5;
        const angle = Math.atan2(b.x - a.x, b.z - a.z);

        const bedGeo = new THREE.BoxGeometry(4.4, 0.18, segLen);
        const railGeo = new THREE.BoxGeometry(0.14, 0.14, segLen);
        const tieGeo = new THREE.BoxGeometry(2.8, 0.12, 0.45);
        disposables.push(bedGeo, railGeo, tieGeo);

        const bed = new THREE.Mesh(bedGeo, this.railBedMat);
        bed.position.set(midX, 0.09, midZ);
        bed.rotation.y = angle;

        for (const side of [-0.9, 0.9]) {
          const rBar = new THREE.Mesh(railGeo, this.railSteelMat);
          rBar.position.set(midX + Math.cos(angle) * side, 0.24, midZ - Math.sin(angle) * side);
          rBar.rotation.y = angle;
          group.add(rBar);
        }

        const tie = new THREE.Mesh(tieGeo, this.woodMat);
        tie.position.set(midX, 0.17, midZ);
        tie.rotation.y = angle;

        group.add(bed, tie);
      }
    }

    // 5. Realistic Enterable Houses, Shophouses & Balcony Apartments inside Cities & Villages
    if (!isCoreChunk && (cell.biome === 'city' || cell.biome === 'village' || hash2D(cx, cz, 99) > 0.65)) {
      const maxBuildings = cell.biome === 'city' ? 2 : 1;
      for (let b = 0; b < maxBuildings; b++) {
        const bx = startX + 14 + hash2D(cx, cz, 102 + b * 20) * (CHUNK_SIZE - 28);
        const bz = startZ + 14 + hash2D(cx, cz, 103 + b * 20) * (CHUNK_SIZE - 28);
        if (!this.isClearForProp(bx, bz, 11.2)) continue;
        if (colliders.some((c) => bx > c.minX - 10.5 && bx < c.maxX + 10.5 && bz > c.minZ - 10.5 && bz < c.maxZ + 10.5)) {
          continue;
        }
        const by = getTerrainHeight(bx, bz);
        if (by < 0 || by > 2.4) continue;

        const isEnterableHouse = b === 0 && (cell.biome === 'village' || hash2D(cx, cz, 108) > 0.35);
        if (isEnterableHouse) {
          this.buildEnterableChunkHouse(
            group,
            colliders,
            interiors,
            walkables,
            disposables,
            bx,
            by,
            bz,
            cell.biome === 'city',
            hash2D(cx, cz, 107 + b * 20)
          );
        } else {
          this.buildDetailedCityTower(
            group,
            colliders,
            disposables,
            bx,
            by,
            bz,
            cell.biome === 'city',
            hash2D(cx, cz, 104 + b * 20),
            hash2D(cx, cz, 105 + b * 20),
            hash2D(cx, cz, 106 + b * 20),
            hash2D(cx, cz, 107 + b * 20)
          );
        }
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
      trunkInst.castShadow = true;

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
        inst.castShadow = true;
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
        rMesh.castShadow = true;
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

    return { key, cx, cz, group, colliders, interiors, walkables, disposables };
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
    cSeed: number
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
    colliders.push({
      minX: x - bw / 2 - 0.45,
      maxX: x + bw / 2 + 0.45,
      minZ: z - bd / 2 - 0.45,
      maxZ: z + bd / 2 + 0.45,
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
    disposables: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    isCityHouse: boolean,
    colorSeed: number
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

    // 1. Raised Interior Tiled Floor & Front Porch Terrace (Teras)
    const floorGeo = new THREE.BoxGeometry(w - 0.15, 0.24, d - 0.15);
    const porchGeo = new THREE.BoxGeometry(w * 0.85, 0.24, 2.6);
    const stepGeo = new THREE.BoxGeometry(3.8, 0.12, 0.75);
    const ceilGeo = new THREE.BoxGeometry(w, 0.25, d);
    const lampGeo = new THREE.BoxGeometry(1.4, 0.1, 1.4);
    disposables.push(floorGeo, porchGeo, stepGeo, ceilGeo, lampGeo);

    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, floorTopOffset - 0.12, 0);
    floorMesh.receiveShadow = true;

    const porchMesh = new THREE.Mesh(porchGeo, floorMat);
    porchMesh.position.set(0, floorTopOffset - 0.12, d / 2 + 1.25);
    porchMesh.receiveShadow = true;

    const stepMesh = new THREE.Mesh(stepGeo, this.shoulderMat);
    stepMesh.position.set(0, 0.05, d / 2 + 2.85);

    const ceilMesh = new THREE.Mesh(ceilGeo, this.frameWhiteMat);
    ceilMesh.position.set(0, h, 0);
    const lamp = new THREE.Mesh(lampGeo, this.tunnelLightMat);
    lamp.position.set(0, h - 0.15, 0);
    hGroup.add(floorMesh, porchMesh, stepMesh, ceilMesh, lamp);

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

    // 4. Optional 2nd Floor Loft + Glass Balcony Terrace (Kaca Balkon Teras) + Pitched Atap Genteng
    let roofBaseY = h;
    if (isCityHouse) {
      const upperH = 2.9;
      const upperW = w * 0.72;
      const upperD = d * 0.65;
      const upperGeo = new THREE.BoxGeometry(upperW, upperH, upperD);
      const balcSlabGeo = new THREE.BoxGeometry(upperW + 0.4, 0.2, 2.2);
      const balcGlassGeo = new THREE.BoxGeometry(upperW + 0.3, 0.95, 0.08);
      const balcRailGeo = new THREE.BoxGeometry(upperW + 0.4, 0.08, 0.12);
      disposables.push(upperGeo, balcSlabGeo, balcGlassGeo, balcRailGeo);

      const upperBody = new THREE.Mesh(upperGeo, wallMat);
      upperBody.position.set(0, h + upperH / 2, -d * 0.16);
      upperBody.castShadow = true;

      const balcSlab = new THREE.Mesh(balcSlabGeo, this.frameWhiteMat);
      balcSlab.position.set(0, h + 0.14, d * 0.28);
      const balcGlass = new THREE.Mesh(balcGlassGeo, this.balconyGlassMat);
      balcGlass.position.set(0, h + 0.72, d * 0.28 + 1.05);
      const balcRail = new THREE.Mesh(balcRailGeo, this.poleMat);
      balcRail.position.set(0, h + 1.22, d * 0.28 + 1.05);

      // Upper floor window
      const uwf = new THREE.Mesh(winFrameGeo, this.frameWhiteMat);
      uwf.position.set(0, h + 1.55, -d * 0.16 + upperD / 2 + 0.03);
      const uwg = new THREE.Mesh(winGlassGeo, this.winGlassMat);
      uwg.position.set(0, h + 1.55, -d * 0.16 + upperD / 2 + 0.05);
      hGroup.add(upperBody, balcSlab, balcGlass, balcRail, uwf, uwg);
      roofBaseY = h + upperH;
    }

    // Pitched Gable Tiled Roof (Atap Genteng) + Lisplang + Nok
    const roofW = isCityHouse ? w * 0.72 : w;
    const roofD = isCityHouse ? d * 0.65 : d;
    const roofZOffset = isCityHouse ? -d * 0.16 : 0;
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

    // 6. Interior Furniture (Bed & Table)
    const bedGeo = new THREE.BoxGeometry(2.4, 0.65, 1.5);
    const tableGeo = new THREE.BoxGeometry(1.8, 0.85, 1.2);
    disposables.push(bedGeo, tableGeo);
    const bed = new THREE.Mesh(bedGeo, getPBRMat('bed', 0x3b82f6, 0.7, 0.05));
    bed.position.set(-2.6, floorTopOffset + 0.32, -2.5);
    const table = new THREE.Mesh(tableGeo, this.woodMat);
    table.position.set(2.5, floorTopOffset + 0.42, -2.0);
    hGroup.add(bed, table);

    group.add(hGroup);

    // Register Walkable Floor + Porch Surface so feet sit flush at y + floorTopOffset
    walkables.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2 + 2.7,
      topY: y + floorTopOffset,
    });

    // Hollow wall + yard fence colliders around open south doorway & open front gate
    colliders.push(
      { minX: x - w / 2 - 0.2, maxX: x + w / 2 + 0.2, minZ: z - d / 2 - 0.2, maxZ: z - d / 2 + wallT + 0.2, tag: 'house_wall' },
      { minX: x - w / 2 - 0.2, maxX: x - w / 2 + wallT + 0.2, minZ: z - d / 2 - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      { minX: x + w / 2 - wallT - 0.2, maxX: x + w / 2 + 0.2, minZ: z - d / 2 - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      { minX: x - w / 2 - 0.2, maxX: x - doorW / 2 + 0.2, minZ: z + d / 2 - wallT - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      { minX: x + doorW / 2 - 0.2, maxX: x + w / 2 + 0.2, minZ: z + d / 2 - wallT - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      // Front yard fences (leaving center 4m gate open)
      { minX: x - w / 2 - 0.9, maxX: x - 2.0, minZ: z + fenceZ - 0.25, maxZ: z + fenceZ + 0.25, tag: 'yard_fence' },
      { minX: x + 2.0, maxX: x + w / 2 + 0.9, minZ: z + fenceZ - 0.25, maxZ: z + fenceZ + 0.25, tag: 'yard_fence' },
      // Front yard ornamental tree
      { minX: x + yardTreeX - 0.4, maxX: x + yardTreeX + 0.4, minZ: z + yardTreeZ - 0.4, maxZ: z + yardTreeZ + 0.4, tag: 'tree' }
    );

    interiors.push({
      minX: x - w / 2 + wallT,
      maxX: x + w / 2 - wallT,
      minZ: z - d / 2 + wallT,
      maxZ: z + d / 2 - wallT,
      ceilingY: y + h,
      name: isCityHouse ? 'Rumah Kota' : 'Rumah Pedesaan',
    });
  }

  private isClearForProp(tx: number, tz: number, margin: number): boolean {
    // Keep Core City center clear
    if (tx > -135 && tx < 165 && tz > -135 && tz < 155) return false;
    // Keep Grand Railway Loop & Stations clear
    if (getMinDistToRailLoop(tx, tz) < 12 + margin) return false;
    for (const st of TRAIN_STATIONS) {
      if (Math.hypot(tx - st.x, tz - st.z) < 22) return false;
    }
    // Keep curvy procedural roads & lakes clear
    const { roadDist, lakeDepth } = getProceduralRoadAndLakeMask(tx, tz);
    if (roadDist < 10.5 + margin || lakeDepth > 0.05) return false;
    return true;
  }
}
