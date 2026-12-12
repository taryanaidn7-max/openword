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

  // Keep Core City straightaway [-170..-70] -> [170..-70] exact, curve the outer multi-city loop
  for (let i = 0; i < n; i++) {
    const [ax, az] = RAIL_CONTROL_PTS[i];
    const [bx, bz] = RAIL_CONTROL_PTS[(i + 1) % n];

    // Straight leg across Kota Utama
    if (i === 0 || i === 1) {
      const steps = 10;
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
    const steps = 10;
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

  const points: RailPoint[] = [];
  let accum = 0;
  for (let i = 0; i < rawPts.length; i++) {
    if (i > 0) {
      accum += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
    }
    points.push({ x: rawPts[i].x, z: rawPts[i].z, dist: accum });
  }
  const closingSeg = Math.hypot(rawPts[0].x - rawPts[rawPts.length - 1].x, rawPts[0].z - rawPts[rawPts.length - 1].z);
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
  let d = ((distInput % len) + len) % len;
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
  // Yaw in Three.js where +X local is train forward
  const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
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

/**
 * Full ground height including bridges, docks, boardwalk, and infinite terrain.
 */
export function getWorldGroundHeight(x: number, z: number): number {
  // Core Elevated Lake Bridge (X in [53, 67], Z in [-64, -16])
  if (x >= 53 && x <= 67 && z >= -64 && z <= -16) {
    const maxBridgeHeight = 3.8;
    if (z < -50) return THREE.MathUtils.clamp((z - -64) / 14, 0, 1) * maxBridgeHeight;
    if (z <= -30) return maxBridgeHeight;
    return THREE.MathUtils.clamp((-16 - z) / 14, 0, 1) * maxBridgeHeight;
  }
  // Core Eastern Lake Pier
  if (x >= 65 && x <= 86 && z >= 18 && z <= 26) return 0.45;
  // Core Beach Boardwalk
  if (z >= 106 && z <= 118 && x >= -62 && x <= 62) return 0.45;
  // Core Beach Fishing Pier
  if (Math.abs(x) <= 3.2 && z >= 114 && z <= 138) return 0.58;

  // Procedural lake wooden piers
  const lake = isNearProceduralLake(x, z);
  if (lake && Math.abs(z - lake.pierZ) <= 2.4 && x >= lake.pierX - 6 && x <= lake.pierX + 10) {
    return 0.45;
  }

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
  disposables: THREE.BufferGeometry[];
}

export class ChunkManager {
  private scene: THREE.Scene;
  private loadedChunks = new Map<string, LoadedChunk>();
  private lastPlayerChunkX = Number.NaN;
  private lastPlayerChunkZ = Number.NaN;
  private activeCollidersCache: ColliderBox[] = [];
  private activeInteriorsCache: InteriorBounds[] = [];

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

    // Rebuild cached colliders & enterable room bounds
    const nextColliders: ColliderBox[] = [];
    const nextInteriors: InteriorBounds[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (const c of chunk.colliders) nextColliders.push(c);
      for (const room of chunk.interiors) nextInteriors.push(room);
    }
    this.activeCollidersCache = nextColliders;
    this.activeInteriorsCache = nextInteriors;
  }

  public getActiveColliders(): ColliderBox[] {
    return this.activeCollidersCache;
  }

  public getActiveInteriors(): InteriorBounds[] {
    return this.activeInteriorsCache;
  }

  public getLoadedChunkCount(): number {
    return this.loadedChunks.size;
  }

  private createChunk(cx: number, cz: number, key: string): LoadedChunk {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];
    const interiors: InteriorBounds[] = [];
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

    // 5. Enterable Houses, Shops & District Skyscrapers inside Cities & Villages
    if (!isCoreChunk && (cell.biome === 'city' || cell.biome === 'village' || hash2D(cx, cz, 99) > 0.65)) {
      const maxBuildings = cell.biome === 'city' ? 2 : 1;
      for (let b = 0; b < maxBuildings; b++) {
        const bx = startX + 12 + hash2D(cx, cz, 102 + b * 20) * (CHUNK_SIZE - 24);
        const bz = startZ + 12 + hash2D(cx, cz, 103 + b * 20) * (CHUNK_SIZE - 24);
        if (!this.isClearForProp(bx, bz, 9.5)) continue;
        if (colliders.some((c) => bx > c.minX - 9 && bx < c.maxX + 9 && bz > c.minZ - 9 && bz < c.maxZ + 9)) {
          continue;
        }
        const by = getTerrainHeight(bx, bz);
        if (by < 0 || by > 2.8) continue;

        const isEnterableHouse = b === 0 && (cell.biome === 'village' || hash2D(cx, cz, 108) > 0.35);
        if (isEnterableHouse) {
          this.buildEnterableChunkHouse(
            group,
            colliders,
            interiors,
            disposables,
            bx,
            by,
            bz,
            cell.biome === 'city',
            hash2D(cx, cz, 107 + b * 20)
          );
        } else {
          // Tall City Tower / Warehouse
          const bw = 8.5 + hash2D(cx, cz, 104 + b * 20) * 6;
          const bd = 8.5 + hash2D(cx, cz, 105 + b * 20) * 6;
          const bh = cell.biome === 'city' ? 11 + hash2D(cx, cz, 106 + b * 20) * 11 : 5 + hash2D(cx, cz, 106 + b * 20) * 3;
          const palette = [0x3b82f6, 0x0284c7, 0xe2e8f0, 0xf97316, 0x10b981, 0x6366f1];
          const bColor = palette[Math.floor(hash2D(cx, cz, 107 + b * 20) * palette.length)];

          const bodyGeo = new THREE.BoxGeometry(bw, bh, bd);
          const roofGeo = new THREE.BoxGeometry(bw + 0.5, 0.45, bd + 0.5);
          const winGeo = new THREE.BoxGeometry(bw + 0.12, 1.1, bd * 0.78);
          disposables.push(bodyGeo, roofGeo, winGeo);

          const body = new THREE.Mesh(bodyGeo, getPBRMat('ruralBldg', bColor, 0.65, 0.12));
          body.position.set(bx, by + bh / 2, bz);
          body.castShadow = true;
          body.receiveShadow = true;

          const roof = new THREE.Mesh(roofGeo, getPBRMat('ruralRoof', 0x1e293b, 0.5, 0.25));
          roof.position.set(bx, by + bh + 0.22, bz);

          const winBand = new THREE.Mesh(winGeo, getPBRMat('bwin', 0xbae6fd, 0.2, 0.6, 0x38bdf8, 0.25));
          winBand.position.set(bx, by + bh * 0.55, bz);

          group.add(body, roof, winBand);
          colliders.push({
            minX: bx - bw / 2 - 0.4,
            maxX: bx + bw / 2 + 0.4,
            minZ: bz - bd / 2 - 0.4,
            maxZ: bz + bd / 2 + 0.4,
            tag: 'rural_building',
          });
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

    return { key, cx, cz, group, colliders, interiors, disposables };
  }

  /**
   * Builds a hollow, walkable house or shop in any infinite satellite city or village chunk
   * with open south entrance, warm indoor ceiling lamp, and cozy furniture.
   */
  private buildEnterableChunkHouse(
    group: THREE.Group,
    colliders: ColliderBox[],
    interiors: InteriorBounds[],
    disposables: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    isCityHouse: boolean,
    colorSeed: number
  ) {
    const w = 10.5;
    const d = 9.5;
    const h = 4.6;
    const wallT = 0.45;
    const doorW = 3.2;
    const doorH = 3.2;

    const palette = [0xfef08a, 0xfda4af, 0xa7f3d0, 0xbfdbfe, 0xfed7aa, 0xe2e8f0];
    const wallColor = palette[Math.floor(colorSeed * palette.length)];
    const wallMat = getPBRMat('chunkWall', wallColor, 0.72, 0.08);
    const floorMat = getPBRMat('chunkFloor', isCityHouse ? 0xe2e8f0 : 0xd6d3d1, 0.4, 0.08);
    const roofMat = getPBRMat('chunkRoof', isCityHouse ? 0x334155 : 0x991b1b, 0.55, 0.2);

    const floorGeo = new THREE.BoxGeometry(w - 0.2, 0.16, d - 0.2);
    const ceilGeo = new THREE.BoxGeometry(w, 0.25, d);
    const backWallGeo = new THREE.BoxGeometry(w, h, wallT);
    const sideWallGeo = new THREE.BoxGeometry(wallT, h, d);
    const pierSpan = (w - doorW) / 2;
    const pierGeo = new THREE.BoxGeometry(pierSpan, h, wallT);
    const lintelGeo = new THREE.BoxGeometry(doorW + 0.1, h - doorH, wallT);
    const roofGeo = isCityHouse
      ? new THREE.BoxGeometry(w + 0.6, 0.5, d + 0.6)
      : new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.4, 4);
    const bedGeo = new THREE.BoxGeometry(2.4, 0.65, 1.5);
    const tableGeo = new THREE.BoxGeometry(1.8, 0.85, 1.2);
    const lampGeo = new THREE.BoxGeometry(1.4, 0.1, 1.4);

    disposables.push(floorGeo, ceilGeo, backWallGeo, sideWallGeo, pierGeo, lintelGeo, roofGeo, bedGeo, tableGeo, lampGeo);

    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(x, y - 0.05, z);
    floorMesh.receiveShadow = true;

    const ceilMesh = new THREE.Mesh(ceilGeo, floorMat);
    ceilMesh.position.set(x, y + h, z);

    const lamp = new THREE.Mesh(lampGeo, this.tunnelLightMat);
    lamp.position.set(x, y + h - 0.15, z);

    const northWall = new THREE.Mesh(backWallGeo, wallMat);
    northWall.position.set(x, y + h / 2, z - d / 2 + wallT / 2);
    northWall.castShadow = true;

    const westWall = new THREE.Mesh(sideWallGeo, wallMat);
    westWall.position.set(x - w / 2 + wallT / 2, y + h / 2, z);
    westWall.castShadow = true;

    const eastWall = new THREE.Mesh(sideWallGeo, wallMat);
    eastWall.position.set(x + w / 2 - wallT / 2, y + h / 2, z);
    eastWall.castShadow = true;

    const leftPier = new THREE.Mesh(pierGeo, wallMat);
    leftPier.position.set(x - doorW / 2 - pierSpan / 2, y + h / 2, z + d / 2 - wallT / 2);
    const rightPier = new THREE.Mesh(pierGeo, wallMat);
    rightPier.position.set(x + doorW / 2 + pierSpan / 2, y + h / 2, z + d / 2 - wallT / 2);
    const lintel = new THREE.Mesh(lintelGeo, wallMat);
    lintel.position.set(x, y + doorH + (h - doorH) / 2, z + d / 2 - wallT / 2);

    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(x, y + h + (isCityHouse ? 0.35 : 1.2), z);
    if (!isCityHouse) roof.rotation.y = Math.PI / 4;

    const bed = new THREE.Mesh(bedGeo, getPBRMat('bed', 0x3b82f6, 0.7, 0.05));
    bed.position.set(x - 2.6, y + 0.35, z - 2.5);
    const table = new THREE.Mesh(tableGeo, this.woodMat);
    table.position.set(x + 2.5, y + 0.45, z - 2.0);

    group.add(floorMesh, ceilMesh, lamp, northWall, westWall, eastWall, leftPier, rightPier, lintel, roof, bed, table);

    // Hollow wall colliders around open south doorway
    colliders.push(
      { minX: x - w / 2 - 0.2, maxX: x + w / 2 + 0.2, minZ: z - d / 2 - 0.2, maxZ: z - d / 2 + wallT + 0.2, tag: 'house_wall' },
      { minX: x - w / 2 - 0.2, maxX: x - w / 2 + wallT + 0.2, minZ: z - d / 2 - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      { minX: x + w / 2 - wallT - 0.2, maxX: x + w / 2 + 0.2, minZ: z - d / 2 - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      { minX: x - w / 2 - 0.2, maxX: x - doorW / 2 + 0.2, minZ: z + d / 2 - wallT - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' },
      { minX: x + doorW / 2 - 0.2, maxX: x + w / 2 + 0.2, minZ: z + d / 2 - wallT - 0.2, maxZ: z + d / 2 + 0.2, tag: 'house_wall' }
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
