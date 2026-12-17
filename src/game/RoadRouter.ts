import { getMacroCellCoords, getMacroCellData } from './ChunkManager';

export interface RoutePoint {
  x: number;
  z: number;
}

export interface RouteChevron {
  x: number;
  z: number;
  angle: number;
}

export interface RoadRouteResult {
  points: RoutePoint[];
  totalDistance: number;
  isRoadRouted: boolean;
}

interface RawSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

interface GraphNode {
  id: number;
  x: number;
  z: number;
  edges: Array<{ to: number; weight: number }>;
}

// Build Core City (mx = 0, mz = 0) exact street grid, bridges, tunnels & park footpaths
function buildCoreCityRoadSegments(): RawSegment[] {
  const segs: RawSegment[] = [];
  const add = (ax: number, az: number, bx: number, bz: number) => {
    if (Math.hypot(bx - ax, bz - az) < 0.5) return;
    segs.push({ ax, az, bx, bz });
  };

  const xs = [-105, -40, 0, 40, 105];
  const zs = [-105, -40, 0, 40, 105];

  // Horizontal Core City streets
  for (const z of zs) {
    for (let i = 0; i < xs.length - 1; i++) {
      add(xs[i], z, xs[i + 1], z);
    }
  }

  // Vertical Core City streets (split x=-105 at z=72 for Dark Valley Tunnel, x=105 at z=82 for Wooden Footbridge)
  for (const x of xs) {
    for (let j = 0; j < zs.length - 1; j++) {
      const z0 = zs[j];
      const z1 = zs[j + 1];
      if (x === -105 && z0 === 40 && z1 === 105) {
        add(x, 40, x, 72);
        add(x, 72, x, 105);
      } else if (x === 105 && z0 === 40 && z1 === 105) {
        add(x, 40, x, 82);
        add(x, 82, x, 105);
      } else {
        add(x, z0, x, z1);
      }
    }
  }

  // Outer highway border connectors matching getHorizontalPort / getVerticalPort in ChunkManager
  add(0, -105, 0, -160); // North Tunnel Highway -> (0, -1)
  add(-105, 0, -160, 0); // West Tunnel Highway -> (-1, 0)
  add(105, -105, 160, -105); // East River Bridge -> (1, 0)

  // 260m Grand Suspension Bridge over Danau Raya -> connects to (0, 1) South Landmass at (0, 362)
  add(0, 105, 0, 234);
  add(0, 234, 0, 362);

  // Dark Valley Tunnel portal spur
  add(-105, 72, -115, 72);

  // Wooden Footbridge over East River -> Camping Ground & Sakura Blossom Park footpaths
  add(105, 82, 162, 82);
  add(162, 82, 193, 82);
  add(193, 82, 193, 145);
  add(193, 145, 217, 196);

  return segs;
}

const CORE_CITY_SEGMENTS: RawSegment[] = buildCoreCityRoadSegments();

// Cache normalized (intersection-split) segments per macro-cell so T-junctions & village loops stay 100% connected
const normalizedCellSegsCache = new Map<string, RawSegment[]>();

function segmentIntersectionParams(a: RawSegment, b: RawSegment): { t: number; u: number } | null {
  const dax = a.bx - a.ax;
  const daz = a.bz - a.az;
  const dbx = b.bx - b.ax;
  const dbz = b.bz - b.az;
  const denom = dax * dbz - daz * dbx;
  if (Math.abs(denom) < 1e-6) return null;

  const qpx = b.ax - a.ax;
  const qpz = b.az - a.az;
  const t = (qpx * dbz - qpz * dbx) / denom;
  const u = (qpx * daz - qpz * dax) / denom;
  if (t < -1e-4 || t > 1 + 1e-4 || u < -1e-4 || u > 1 + 1e-4) return null;
  return {
    t: Math.max(0, Math.min(1, t)),
    u: Math.max(0, Math.min(1, u)),
  };
}

function splitIntersectingSegments(rawSegs: RawSegment[]): RawSegment[] {
  const n = rawSegs.length;
  const splits: number[][] = Array.from({ length: n }, () => [0, 1]);

  for (let i = 0; i < n; i++) {
    const a = rawSegs[i];
    for (let j = i + 1; j < n; j++) {
      const b = rawSegs[j];
      const hit = segmentIntersectionParams(a, b);
      if (!hit) continue;
      if (hit.t > 0.015 && hit.t < 0.985) {
        splits[i].push(hit.t);
      }
      if (hit.u > 0.015 && hit.u < 0.985) {
        splits[j].push(hit.u);
      }
    }
  }

  const out: RawSegment[] = [];
  for (let i = 0; i < n; i++) {
    const s = rawSegs[i];
    const ts = splits[i].sort((p, q) => p - q);
    const deduped: number[] = [ts[0]];
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - deduped[deduped.length - 1] > 0.015) {
        deduped.push(ts[k]);
      }
    }
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    for (let k = 0; k < deduped.length - 1; k++) {
      const t0 = deduped[k];
      const t1 = deduped[k + 1];
      const ax = s.ax + dx * t0;
      const az = s.az + dz * t0;
      const bx = s.ax + dx * t1;
      const bz = s.az + dz * t1;
      if (Math.hypot(bx - ax, bz - az) >= 0.5) {
        out.push({ ax, az, bx, bz });
      }
    }
  }
  return out;
}

function getNormalizedCellSegments(mx: number, mz: number): RawSegment[] {
  if (mx === 0 && mz === 0) return CORE_CITY_SEGMENTS;
  const key = `${mx},${mz}`;
  const cached = normalizedCellSegsCache.get(key);
  if (cached) return cached;

  const cell = getMacroCellData(mx, mz);
  const raw: RawSegment[] = cell.roadSegs.map((s) => ({
    ax: s.ax,
    az: s.az,
    bx: s.bx,
    bz: s.bz,
  }));

  // Village loops and (0, 1) South Landmass streets have T-junctions/crossings that must be split into shared graph nodes
  const needsSplit = (mx === 0 && mz === 1) || cell.biome === 'village';
  const result = needsSplit && raw.length > 1 ? splitIntersectingSegments(raw) : raw;

  if (normalizedCellSegsCache.size > 260) {
    const firstKey = normalizedCellSegsCache.keys().next().value;
    if (firstKey) normalizedCellSegsCache.delete(firstKey);
  }
  normalizedCellSegsCache.set(key, result);
  return result;
}

// Fast binary min-heap for A* shortest-path search
class MinHeap {
  private ids: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, fScore: number): void {
    this.ids.push(id);
    this.scores.push(fScore);
    let idx = this.ids.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.scores[parent] <= this.scores[idx]) break;
      this.swap(parent, idx);
      idx = parent;
    }
  }

  pop(): number {
    const top = this.ids[0];
    const lastId = this.ids.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.ids.length > 0) {
      this.ids[0] = lastId;
      this.scores[0] = lastScore;
      let idx = 0;
      const len = this.ids.length;
      while (true) {
        const left = (idx << 1) + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && this.scores[left] < this.scores[smallest]) smallest = left;
        if (right < len && this.scores[right] < this.scores[smallest]) smallest = right;
        if (smallest === idx) break;
        this.swap(idx, smallest);
        idx = smallest;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const tmpId = this.ids[a];
    this.ids[a] = this.ids[b];
    this.ids[b] = tmpId;
    const tmpScore = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = tmpScore;
  }
}

function projectPointToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { x: number; z: number; t: number; distSq: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const x = ax + dx * t;
  const z = az + dz * t;
  const ex = px - x;
  const ez = pz - z;
  return { x, z, t, distSq: ex * ex + ez * ez };
}

function simplifyPolyline(pts: RoutePoint[]): RoutePoint[] {
  if (pts.length <= 2) return pts;
  // Pass 1: remove consecutive near-duplicate points
  const deduped: RoutePoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = deduped[deduped.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].z - prev.z) >= 1.2 || i === pts.length - 1) {
      deduped.push(pts[i]);
    }
  }
  if (deduped.length <= 2) return deduped;

  // Pass 2: collapse strictly collinear intermediate nodes (keep turns & curves crisp!)
  const simplified: RoutePoint[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i++) {
    const a = simplified[simplified.length - 1];
    const b = deduped[i];
    const c = deduped[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const acx = c.x - a.x;
    const acz = c.z - a.z;
    const acLen = Math.hypot(acx, acz);
    if (acLen < 1e-3) continue;
    const perpDist = Math.abs(abx * acz - abz * acx) / acLen;
    // Keep point if it bends by > 0.35m or reverses direction
    const dot = abx * (c.x - b.x) + abz * (c.z - b.z);
    if (perpDist > 0.35 || dot < 0) {
      simplified.push(b);
    }
  }
  simplified.push(deduped[deduped.length - 1]);
  return simplified;
}

export function computePolylineLength(points: RoutePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return total;
}

/**
 * Computes the mathematically shortest road-following route (A* search)
 * across Core City streets, bridges, tunnels, and infinite procedural inter-city roads.
 */
export function computeShortestRoadRoute(
  startX: number,
  startZ: number,
  endX: number,
  endZ: number
): RoadRouteResult {
  const directDist = Math.hypot(endX - startX, endZ - startZ);
  if (directDist <= 24) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: endX, z: endZ },
      ],
      totalDistance: directDist,
      isRoadRouted: false,
    };
  }

  const sCell = getMacroCellCoords(startX, startZ);
  const eCell = getMacroCellCoords(endX, endZ);

  const spanX = Math.abs(eCell.mx - sCell.mx);
  const spanZ = Math.abs(eCell.mz - sCell.mz);
  const pad = spanX + spanZ > 8 ? 1 : 2;

  let minMx = Math.min(sCell.mx, eCell.mx) - pad;
  let maxMx = Math.max(sCell.mx, eCell.mx) + pad;
  let minMz = Math.min(sCell.mz, eCell.mz) - pad;
  let maxMz = Math.max(sCell.mz, eCell.mz) + pad;

  // Cap search grid size on extreme ultra-long cross-world pins to guarantee <4ms UI latency
  if (maxMx - minMx > 12) {
    const midX = Math.round((sCell.mx + eCell.mx) * 0.5);
    minMx = Math.min(sCell.mx, eCell.mx, midX - 6);
    maxMx = Math.max(sCell.mx, eCell.mx, midX + 6);
  }
  if (maxMz - minMz > 12) {
    const midZ = Math.round((sCell.mz + eCell.mz) * 0.5);
    minMz = Math.min(sCell.mz, eCell.mz, midZ - 6);
    maxMz = Math.max(sCell.mz, eCell.mz, midZ + 6);
  }

  // Collect road segments in the active macro-cell corridor
  const nodes: GraphNode[] = [];
  const nodeKeyToId = new Map<string, number>();

  const getOrCreateNode = (x: number, z: number): number => {
    // 0.5m quantization cleanly fuses shared macro-cell port coordinates & exact intersections
    const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    const existing = nodeKeyToId.get(key);
    if (existing !== undefined) return existing;
    const id = nodes.length;
    nodes.push({ id, x, z, edges: [] });
    nodeKeyToId.set(key, id);
    return id;
  };

  interface GraphEdgeSeg {
    u: number;
    v: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
  }
  const graphSegs: GraphEdgeSeg[] = [];

  const includeCell = (mx: number, mz: number) => {
    const segs = getNormalizedCellSegments(mx, mz);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const u = getOrCreateNode(s.ax, s.az);
      const v = getOrCreateNode(s.bx, s.bz);
      if (u === v) continue;
      const w = Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
      nodes[u].edges.push({ to: v, weight: w });
      nodes[v].edges.push({ to: u, weight: w });
      graphSegs.push({
        u,
        v,
        ax: nodes[u].x,
        az: nodes[u].z,
        bx: nodes[v].x,
        bz: nodes[v].z,
      });
    }
  };

  const addedCells = new Set<string>();
  const tryIncludeCell = (mx: number, mz: number) => {
    const k = `${mx},${mz}`;
    if (addedCells.has(k)) return;
    addedCells.add(k);
    includeCell(mx, mz);
  };

  for (let mz = minMz; mz <= maxMz; mz++) {
    for (let mx = minMx; mx <= maxMx; mx++) {
      // For very large corridors, skip far off-diagonal corners to stay fast
      if (maxMx - minMx > 7 && maxMz - minMz > 7) {
        const cx = mx * 320;
        const cz = mz * 320;
        const proj = projectPointToSegment(cx, cz, startX, startZ, endX, endZ);
        if (proj.distSq > 760 * 760) continue;
      }
      tryIncludeCell(mx, mz);
    }
  }

  // Ensure Core City (0,0) and South Landmass (0,1) stay paired if either is inside the window (for Suspension Bridge)
  if (addedCells.has('0,0')) tryIncludeCell(0, 1);
  if (addedCells.has('0,1')) tryIncludeCell(0, 0);

  if (graphSegs.length === 0) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: endX, z: endZ },
      ],
      totalDistance: directDist,
      isRoadRouted: false,
    };
  }

  // Find nearest road segment projection for start & destination
  let bestStartIdx = -1;
  let bestStartProj = { x: startX, z: startZ, t: 0, distSq: Infinity };
  let bestEndIdx = -1;
  let bestEndProj = { x: endX, z: endZ, t: 0, distSq: Infinity };

  for (let i = 0; i < graphSegs.length; i++) {
    const seg = graphSegs[i];
    const ps = projectPointToSegment(startX, startZ, seg.ax, seg.az, seg.bx, seg.bz);
    if (ps.distSq < bestStartProj.distSq) {
      bestStartProj = ps;
      bestStartIdx = i;
    }
    const pe = projectPointToSegment(endX, endZ, seg.ax, seg.az, seg.bx, seg.bz);
    if (pe.distSq < bestEndProj.distSq) {
      bestEndProj = pe;
      bestEndIdx = i;
    }
  }

  if (bestStartIdx === -1 || bestEndIdx === -1) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: endX, z: endZ },
      ],
      totalDistance: directDist,
      isRoadRouted: false,
    };
  }

  const startSnapDist = Math.sqrt(bestStartProj.distSq);
  const endSnapDist = Math.sqrt(bestEndProj.distSq);

  // If both points are very close together in an open area and closer to each other than to roads, go direct
  if (directDist <= 38 && startSnapDist + endSnapDist > directDist * 1.15) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: endX, z: endZ },
      ],
      totalDistance: directDist,
      isRoadRouted: false,
    };
  }

  // Inject virtual START & END nodes onto their projected road segments
  const startNodeId = nodes.length;
  nodes.push({ id: startNodeId, x: bestStartProj.x, z: bestStartProj.z, edges: [] });

  const endNodeId = nodes.length;
  nodes.push({ id: endNodeId, x: bestEndProj.x, z: bestEndProj.z, edges: [] });

  const connectVirtual = (virtualId: number, seg: GraphEdgeSeg) => {
    const vn = nodes[virtualId];
    const wu = Math.hypot(nodes[seg.u].x - vn.x, nodes[seg.u].z - vn.z);
    const wv = Math.hypot(nodes[seg.v].x - vn.x, nodes[seg.v].z - vn.z);
    vn.edges.push({ to: seg.u, weight: wu }, { to: seg.v, weight: wv });
    nodes[seg.u].edges.push({ to: virtualId, weight: wu });
    nodes[seg.v].edges.push({ to: virtualId, weight: wv });
  };

  const sSeg = graphSegs[bestStartIdx];
  const eSeg = graphSegs[bestEndIdx];
  connectVirtual(startNodeId, sSeg);
  connectVirtual(endNodeId, eSeg);

  if (bestStartIdx === bestEndIdx) {
    const sameSegDist = Math.hypot(bestEndProj.x - bestStartProj.x, bestEndProj.z - bestStartProj.z);
    nodes[startNodeId].edges.push({ to: endNodeId, weight: sameSegDist });
    nodes[endNodeId].edges.push({ to: startNodeId, weight: sameSegDist });
  }

  // Run A* shortest-path search
  const nodeCount = nodes.length;
  const gScore = new Float64Array(nodeCount);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(nodeCount);
  cameFrom.fill(-1);
  const closed = new Uint8Array(nodeCount);

  gScore[startNodeId] = 0;
  const open = new MinHeap();
  const goalX = nodes[endNodeId].x;
  const goalZ = nodes[endNodeId].z;
  open.push(startNodeId, Math.hypot(goalX - nodes[startNodeId].x, goalZ - nodes[startNodeId].z));

  let reachedGoal = false;
  while (open.size > 0) {
    const current = open.pop();
    if (current === endNodeId) {
      reachedGoal = true;
      break;
    }
    if (closed[current]) continue;
    closed[current] = 1;

    const curG = gScore[current];
    const edges = nodes[current].edges;
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      if (closed[edge.to]) continue;
      const tentativeG = curG + edge.weight;
      if (tentativeG < gScore[edge.to]) {
        cameFrom[edge.to] = current;
        gScore[edge.to] = tentativeG;
        const nextNode = nodes[edge.to];
        const h = Math.hypot(goalX - nextNode.x, goalZ - nextNode.z);
        open.push(edge.to, tentativeG + h);
      }
    }
  }

  if (!reachedGoal) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: endX, z: endZ },
      ],
      totalDistance: directDist,
      isRoadRouted: false,
    };
  }

  // Reconstruct road path from endNodeId back to startNodeId
  const revRoad: RoutePoint[] = [];
  let cursor = endNodeId;
  while (cursor !== -1) {
    revRoad.push({ x: nodes[cursor].x, z: nodes[cursor].z });
    cursor = cameFrom[cursor];
  }
  revRoad.reverse();

  const fullPoints: RoutePoint[] = [];
  fullPoints.push({ x: startX, z: startZ });
  for (let i = 0; i < revRoad.length; i++) {
    fullPoints.push(revRoad[i]);
  }
  fullPoints.push({ x: endX, z: endZ });

  const cleanPoints = simplifyPolyline(fullPoints);
  return {
    points: cleanPoints,
    totalDistance: computePolylineLength(cleanPoints),
    isRoadRouted: true,
  };
}

/**
 * Smoothly attaches live player position (liveX, liveZ) to a cached road route
 * by trimming any already-passed prefix segments so the line never pulls backward.
 */
export function attachLiveStartToRoute(
  route: RoadRouteResult,
  liveX: number,
  liveZ: number
): RoadRouteResult {
  const pts = route.points;
  if (pts.length < 2) return route;

  let bestSegIdx = 0;
  let bestProj = projectPointToSegment(liveX, liveZ, pts[0].x, pts[0].z, pts[1].x, pts[1].z);
  let walked = 0;

  // Inspect prefix segments up to 85m ahead so driving smoothly trims passed waypoints
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const proj = projectPointToSegment(liveX, liveZ, a.x, a.z, b.x, b.z);
    if (proj.distSq < bestProj.distSq) {
      bestProj = proj;
      bestSegIdx = i;
    }
    walked += segLen;
    if (walked > 85) break;
  }

  const out: RoutePoint[] = [{ x: liveX, z: liveZ }];
  if (Math.sqrt(bestProj.distSq) > 2.2) {
    out.push({ x: bestProj.x, z: bestProj.z });
  }
  for (let i = bestSegIdx + 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].z - prev.z) >= 1.0 || i === pts.length - 1) {
      out.push(pts[i]);
    }
  }

  return {
    points: out,
    totalDistance: computePolylineLength(out),
    isRoadRouted: route.isRoadRouted,
  };
}

/**
 * Samples directional chevrons evenly along any road-following polyline.
 */
export function sampleChevronsAlongPolyline(
  points: RoutePoint[],
  spacing: number,
  maxCount: number,
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number }
): RouteChevron[] {
  if (points.length < 2 || spacing <= 1) return [];
  const chevrons: RouteChevron[] = [];
  const totalLen = computePolylineLength(points);
  if (totalLen < Math.max(24, spacing * 0.7)) return [];

  let nextDist = Math.min(spacing * 0.75, totalLen * 0.5);
  let accum = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.5) continue;

    const angle = (Math.atan2(dz, dx) * 180) / Math.PI;
    while (accum + segLen >= nextDist && nextDist <= totalLen - 14) {
      const localT = (nextDist - accum) / segLen;
      const cx = a.x + dx * localT;
      const cz = a.z + dz * localT;
      const insideBounds =
        !bounds || (cx >= bounds.minX && cx <= bounds.maxX && cz >= bounds.minZ && cz <= bounds.maxZ);
      if (insideBounds) {
        chevrons.push({ x: cx, z: cz, angle });
        if (chevrons.length >= maxCount) return chevrons;
      }
      nextDist += spacing;
    }
    accum += segLen;
  }

  return chevrons;
}

/**
 * Computes the exact edge-clamped guidance arrow where a road route exits the minimap box.
 */
export function findPolylineMinimapExit(
  points: RoutePoint[],
  centerX: number,
  centerZ: number,
  halfExtent: number
): { x: number; z: number; angle: number; isClamped: boolean } {
  const last = points[points.length - 1];
  const minX = centerX - halfExtent;
  const maxX = centerX + halfExtent;
  const minZ = centerZ - halfExtent;
  const maxZ = centerZ + halfExtent;

  const isInside = (p: RoutePoint) => p.x >= minX && p.x <= maxX && p.z >= minZ && p.z <= maxZ;

  // Walk along route segments to find the first point where the road leaves the minimap window
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (isInside(a) && !isInside(b)) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      let tExit = 1;
      if (dx > 1e-5) tExit = Math.min(tExit, (maxX - a.x) / dx);
      else if (dx < -1e-5) tExit = Math.min(tExit, (minX - a.x) / dx);
      if (dz > 1e-5) tExit = Math.min(tExit, (maxZ - a.z) / dz);
      else if (dz < -1e-5) tExit = Math.min(tExit, (minZ - a.z) / dz);
      tExit = Math.max(0, Math.min(1, tExit));

      return {
        x: a.x + dx * tExit,
        z: a.z + dz * tExit,
        angle: (Math.atan2(dz, dx) * 180) / Math.PI,
        isClamped: true,
      };
    }
  }

  if (isInside(last)) {
    const prev = points.length >= 2 ? points[points.length - 2] : { x: centerX, z: centerZ };
    return {
      x: last.x,
      z: last.z,
      angle: (Math.atan2(last.z - prev.z, last.x - prev.x) * 180) / Math.PI,
      isClamped: false,
    };
  }

  // Fallback clamp to box boundary
  const dx = last.x - centerX;
  const dz = last.z - centerZ;
  const scale = Math.min(
    halfExtent / Math.max(1e-5, Math.abs(dx)),
    halfExtent / Math.max(1e-5, Math.abs(dz))
  );
  return {
    x: centerX + dx * scale,
    z: centerZ + dz * scale,
    angle: (Math.atan2(dz, dx) * 180) / Math.PI,
    isClamped: true,
  };
}
