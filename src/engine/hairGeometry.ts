import * as THREE from 'three';

export interface HairLivingParts {
  earLeft?: THREE.Object3D;
  earRight?: THREE.Object3D;
}

const sculptedCapCache = new Map<string, THREE.BufferGeometry>();
const sculptedLockCache = new Map<string, THREE.BufferGeometry>();
const sculptedBunCache = new Map<string, THREE.BufferGeometry>();
const sculptedCoilCache = new Map<string, THREE.BufferGeometry>();

function addHairMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  name = 'HairPart',
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  m.name = name;
  parent.add(m);
  return m;
}

function clampOutsideSkull(
  x: number,
  y: number,
  z: number,
  clearance = 0.022,
): [number, number, number] {
  // HeadBase in HairSocket space: center (0, 0.325, 0), half-extents (0.39, 0.31, 0.35)
  // Upper head (y_local > -0.02) tapers cylindrically in XZ and rounds cleanly at the top
  const cy = 0.325;
  const hw = 0.39;
  const hh = 0.31;
  const hd = 0.35;
  const dyLocal = y - cy;

  const smoothstep = (e0: number, e1: number, v: number) => {
    const t = THREE.MathUtils.clamp((v - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const cylT = smoothstep(-0.02, 0.22, dyLocal);
  const nx = x / hw;
  const nz = z / hd;
  const lInf = Math.max(Math.abs(nx), Math.abs(nz));
  const l2 = Math.hypot(nx, nz);
  const xzScale = l2 > 1e-5 && cylT > 0 ? THREE.MathUtils.lerp(1, lInf / l2, 0.78 * cylT) : 1;

  // Un-cylindrify X/Z before testing against the rounded-top box core
  const ux = x / xzScale;
  const uz = z / xzScale;

  const topW = smoothstep(0.0, 0.14, dyLocal);
  const rBase = 0.038;
  const effRx = THREE.MathUtils.lerp(rBase, 0.14, topW);
  const effRy = THREE.MathUtils.lerp(rBase, 0.135, topW);
  const effRz = THREE.MathUtils.lerp(rBase, 0.14, topW);

  const cx = hw - effRx;
  const cyBot = -hh + rBase;
  const cyTop = hh - effRy;
  const cz = hd - effRz;

  const qx = THREE.MathUtils.clamp(ux, -cx, cx);
  const qy = THREE.MathUtils.clamp(dyLocal, cyBot, cyTop);
  const qz = THREE.MathUtils.clamp(uz, -cz, cz);

  const dx = ux - qx;
  const dy = dyLocal - qy;
  const dz = uz - qz;
  const rxLoc = effRx + clearance / xzScale;
  const ryLoc = effRy + clearance;
  const rzLoc = effRz + clearance / xzScale;
  const u = Math.hypot(dx / rxLoc, dy / ryLoc, dz / rzLoc);

  if (u < 1) {
    if (u > 1e-6) {
      return [(qx + dx / u) * xzScale, cy + qy + dy / u, (qz + dz / u) * xzScale];
    }
    return [x, cy + hh + clearance, z];
  }
  return [x, y, z];
}

function weldBoundaryNormals(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position;
  const nAttr = geo.attributes.normal;
  const accMap = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
    let acc = accMap.get(k);
    if (!acc) {
      acc = new THREE.Vector3();
      accMap.set(k, acc);
    }
    acc.x += nAttr.getX(i);
    acc.y += nAttr.getY(i);
    acc.z += nAttr.getZ(i);
  }
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
    const avg = accMap.get(k)!;
    const len = avg.length() || 1;
    nAttr.setXYZ(i, avg.x / len, avg.y / len, avg.z / len);
  }
  nAttr.needsUpdate = true;
}

interface HairCapOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  baseY?: number;
  frontRimY?: number;
  sideRimY?: number;
  backRimY?: number;
  partOffsetX?: number;
  partDepth?: number;
  ridgeCount?: number;
  ridgeDepth?: number;
  widowPeak?: number;
  heartPart?: number;
  curlBumps?: number;
  flatTop?: number;
  halfSide?: -1 | 0 | 1;
  clearance?: number;
}

/**
 * Generates a sculpted superellipsoid hair dome that conforms smoothly to the character's head
 * without boxy corners, with natural hairline curves, optional hair parting, and directional grooves.
 */
function getSculptedHairCapGeo(opts: HairCapOptions = {}): THREE.BufferGeometry {
  const {
    rx = 0.422,
    ry = 0.345,
    rz = 0.386,
    baseY = 0.365,
    frontRimY = 0.49,
    sideRimY = 0.31,
    backRimY = 0.16,
    partOffsetX = 0,
    partDepth = 0.016,
    ridgeCount = 14,
    ridgeDepth = 0.007,
    widowPeak = 0,
    heartPart = 0,
    curlBumps = 0,
    flatTop = 0,
    halfSide = 0,
    clearance = 0.024,
  } = opts;

  const key = [
    rx.toFixed(3), ry.toFixed(3), rz.toFixed(3), baseY.toFixed(3),
    frontRimY.toFixed(3), sideRimY.toFixed(3), backRimY.toFixed(3),
    partOffsetX.toFixed(2), partDepth.toFixed(3), ridgeCount, ridgeDepth.toFixed(3),
    widowPeak.toFixed(2), heartPart.toFixed(2), curlBumps.toFixed(3),
    flatTop.toFixed(2), halfSide, clearance.toFixed(3),
  ].join('_');

  const cached = sculptedCapCache.get(key);
  if (cached) return cached;

  const segU = halfSide === 0 ? 44 : 24;
  const segV = 22;
  const phiStart = halfSide === 1 ? 0 : halfSide === -1 ? Math.PI : 0;
  const phiLen = halfSide === 0 ? Math.PI * 2 : Math.PI;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const vFrac = iv / segV; // 0 at crown apex, 1 at hairline rim
    const theta = vFrac * (Math.PI * 0.56);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let iu = 0; iu <= segU; iu++) {
      const uFrac = iu / segU;
      const phi = phiStart + uFrac * phiLen;
      const ux = Math.sin(phi);
      const uz = Math.cos(phi);

      // Superellipse blending cleanly from oval crown (p=2.0) to cylindrical skull contour (p=2.55)
      const rimWeight = Math.pow(vFrac, 1.35);
      const p = THREE.MathUtils.lerp(2.0, 2.55, rimWeight);
      const absUx = Math.max(1e-5, Math.abs(ux));
      const absUz = Math.max(1e-5, Math.abs(uz));
      const superR = 1 / Math.pow(Math.pow(absUx, p) + Math.pow(absUz, p), 1 / p);

      let curRx = rx * superR;
      let curRz = rz * superR;
      let curRy = ry;

      // Sculpted crown flattening (for hi-top / pompadour / winged styles)
      let yDome = cosT * curRy;
      if (flatTop > 0) {
        const topFlat = Math.pow(Math.max(0, cosT), 2.2) * flatTop;
        yDome = THREE.MathUtils.lerp(yDome, curRy * (0.86 + 0.14 * (1 - flatTop)), topFlat);
        curRx *= 1 + flatTop * 0.09 * rimWeight;
      }

      // Compute natural hairline rim height around the circumference
      const frontAmt = Math.max(0, uz);
      const backAmt = Math.max(0, -uz);
      const sideAmt = Math.abs(ux);

      let rimTarget =
        frontAmt * frontRimY +
        backAmt * backRimY +
        sideAmt * sideRimY;
      const normSum = frontAmt + backAmt + sideAmt || 1;
      rimTarget /= normSum;

      // Ear arch cutout when sideRimY is above ear level or dips cleanly around ear
      const earArch = Math.exp(-Math.pow((uz + 0.04) / 0.34, 2)) * Math.max(0, sideAmt - 0.55) / 0.45;
      rimTarget += earArch * 0.055;

      // Optional widow's peak (M hairline) or heart part at center front
      if (frontAmt > 0.5) {
        const centerFront = Math.exp(-Math.pow(ux / 0.24, 2));
        if (widowPeak > 0) {
          rimTarget -= centerFront * 0.08 * widowPeak;
          const templeRecede = Math.exp(-Math.pow((Math.abs(ux) - 0.52) / 0.22, 2));
          rimTarget += templeRecede * 0.07 * widowPeak;
        }
        if (heartPart > 0) {
          rimTarget -= centerFront * 0.055 * heartPart;
        }
      }

      // Smoothly interpolate vertical coordinate from crown apex down to contoured hairline
      const crownTopY = baseY + curRy;
      let y = THREE.MathUtils.lerp(crownTopY, rimTarget, Math.pow(vFrac, 1.35));
      if (vFrac < 0.78) {
        y = Math.max(y, baseY + yDome * 0.90);
      }

      let x = ux * sinT * curRx;
      let z = uz * sinT * curRz;

      // Subtle hair parting indentation along the crown
      if (partDepth > 0 && vFrac < 0.85) {
        const distPart = Math.abs(x - partOffsetX);
        if (distPart < 0.11 && z > -0.22) {
          const groove = Math.cos((distPart / 0.11) * Math.PI * 0.5);
          const partFade = 1 - Math.pow(vFrac / 0.85, 2);
          y -= groove * groove * partDepth * partFade;
        }
      }

      // Flowing directional strand ridges across the dome
      if (ridgeDepth > 0 && vFrac > 0.08) {
        const ridgeFade = Math.sin(vFrac * Math.PI * 0.92);
        const wave = Math.sin(phi * ridgeCount + vFrac * 1.4) * ridgeDepth * ridgeFade;
        x += ux * wave;
        z += uz * wave;
      }

      // Curly puff bumps for textured / afro caps
      if (curlBumps > 0) {
        const bump =
          (Math.sin(phi * 11 + vFrac * 9) * 0.5 +
            Math.cos(phi * 17 - vFrac * 13) * 0.35 +
            Math.sin(vFrac * 19 + phi * 5) * 0.25) *
          curlBumps *
          Math.min(1, vFrac * 2.5);
        x += ux * bump;
        y += Math.max(0, cosT) * bump * 0.85;
        z += uz * bump;
      }

      // Tuck rim softly inward at very bottom so it hugs scalp without sharp floating skirt edge
      if (vFrac > 0.88) {
        const tuck = ((vFrac - 0.88) / 0.12) * 0.012;
        x -= ux * tuck;
        z -= uz * tuck;
      }

      // Enforce guaranteed clearance outside HeadBase rounded block
      const clamped = clampOutsideSkull(x, y, z, clearance);
      positions.push(clamped[0], clamped[1], clamped[2]);
      uvs.push(uFrac * 3, 1 - vFrac);
    }
  }

  const rowLen = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * rowLen + iu;
      const b = a + 1;
      const c = (iv + 1) * rowLen + iu;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldBoundaryNormals(geo);

  sculptedCapCache.set(key, geo);
  return geo;
}

/**
 * Generates a close-cropped sculpted undercut / fade scalp shell wrapping sides and nape cleanly.
 */
function getSculptedUndercutGeo(sideHeight = 0.36, backHeight = 0.24): THREE.BufferGeometry {
  return getSculptedHairCapGeo({
    rx: 0.402,
    ry: 0.305,
    rz: 0.365,
    baseY: 0.35,
    frontRimY: 0.50,
    sideRimY: sideHeight,
    backRimY: backHeight,
    partDepth: 0,
    ridgeCount: 18,
    ridgeDepth: 0.002,
    clearance: 0.009,
  });
}

/**
 * Builds an organic curved hair ribbon / lock along a CatmullRomCurve3 with an almond/crescent
 * cross-section that curves seamlessly with the head and tapers to a soft sculpted tip.
 */
function getSculptedRibbonLockGeo(
  pts: [number, number, number][],
  wStart: number,
  wMid: number,
  wEnd: number,
  tStart: number,
  tMid: number,
  tEnd: number,
  radialBias = 0.25,
  tubularSegs = 14,
  radialSegs = 10,
): THREE.BufferGeometry {
  const key = `rib_${pts.map((p) => p.map((n) => n.toFixed(3)).join(',')).join(';')}_${wStart.toFixed(3)}_${wMid.toFixed(3)}_${wEnd.toFixed(3)}_${tStart.toFixed(3)}_${tMid.toFixed(3)}_${tEnd.toFixed(3)}_${radialBias.toFixed(2)}`;
  const cached = sculptedLockCache.get(key);
  if (cached) return cached;

  const vectors = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vectors);
  const headCenter = new THREE.Vector3(0, 0.34, -0.02);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tangent).normalize();

    outward.subVectors(pt, headCenter);
    if (outward.lengthSq() < 1e-4) outward.set(0, 0, 1);
    outward.normalize();
    // Orthogonalize outward against tangent for twist-free ribbon orientation
    outward.addScaledVector(tangent, -outward.dot(tangent));
    if (outward.lengthSq() < 1e-4) {
      outward.set(0, 0, 1).addScaledVector(tangent, -tangent.z);
    }
    outward.normalize();
    binormal.crossVectors(tangent, outward).normalize();

    // Smooth quadratic Bezier interpolation of width & thickness along the lock
    const omt = 1 - t;
    const halfW = (omt * omt * wStart + 2 * omt * t * wMid + t * t * wEnd) * 0.5;
    const halfT = (omt * omt * tStart + 2 * omt * t * tMid + t * t * tEnd) * 0.5;

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);

      // Almond / crescent cross-section: rounded outer face, subtly cupped inner face, crisp feather edges
      const ridgeCrease = sinA > 0 ? Math.pow(sinA, 1.35) : sinA * 0.65;
      const cupCurve = -(1 - cosA * cosA) * halfT * radialBias;

      const localB = cosA * halfW;
      const localN = ridgeCrease * halfT + cupCurve;

      const vx = pt.x + binormal.x * localB + outward.x * localN;
      const vy = pt.y + binormal.y * localB + outward.y * localN;
      const vz = pt.z + binormal.z * localB + outward.z * localN;

      positions.push(vx, vy, vz);
      uvs.push(j / radialSegs, 1 - t);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = a + 1;
      const c = (i + 1) * ringStride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Cap root and tip cleanly
  const rootCenterIdx = positions.length / 3;
  const pStart = curve.getPointAt(0);
  positions.push(pStart.x, pStart.y, pStart.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(rootCenterIdx, j, j + 1);
  }

  const tipCenterIdx = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  positions.push(pEnd.x, pEnd.y, pEnd.z);
  uvs.push(0.5, 0);
  const tipRingStart = tubularSegs * ringStride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(tipCenterIdx, tipRingStart + j + 1, tipRingStart + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldBoundaryNormals(geo);

  sculptedLockCache.set(key, geo);
  return geo;
}

/**
 * Builds a curved sculpted 3D spike / horn lock tapering smoothly to a crisp point.
 */
function getSculptedSpikeGeo(
  pts: [number, number, number][],
  rxBase: number,
  rzBase: number,
  tipSharp = 0.005,
  flutes = 4,
): THREE.BufferGeometry {
  const key = `spk_${pts.map((p) => p.map((n) => n.toFixed(3)).join(',')).join(';')}_${rxBase.toFixed(3)}_${rzBase.toFixed(3)}_${tipSharp.toFixed(3)}_${flutes}`;
  const cached = sculptedLockCache.get(key);
  if (cached) return cached;

  const vectors = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vectors);
  const headCenter = new THREE.Vector3(0, 0.34, 0);
  const tubularSegs = 12;
  const radialSegs = 10;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tangent).normalize();

    outward.subVectors(pt, headCenter);
    if (outward.lengthSq() < 1e-4) outward.set(0, 0, 1);
    outward.normalize();
    outward.addScaledVector(tangent, -outward.dot(tangent));
    if (outward.lengthSq() < 1e-4) outward.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
    outward.normalize();
    binormal.crossVectors(tangent, outward).normalize();

    const taper = Math.pow(1 - t, 0.78);
    const bulge = 1 + Math.sin(t * Math.PI) * 0.14;
    const rx = Math.max(tipSharp, rxBase * taper * bulge);
    const rz = Math.max(tipSharp, rzBase * taper * bulge);

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const fluteFactor = flutes > 0 ? 1 + 0.08 * Math.cos(a * flutes) : 1;
      const localB = Math.cos(a) * rx * fluteFactor;
      const localN = Math.sin(a) * rz * fluteFactor;
      positions.push(
        pt.x + binormal.x * localB + outward.x * localN,
        pt.y + binormal.y * localB + outward.y * localN,
        pt.z + binormal.z * localB + outward.z * localN,
      );
      uvs.push(j / radialSegs, 1 - t);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = a + 1;
      const c = (i + 1) * ringStride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const rootIdx = positions.length / 3;
  const p0 = curve.getPointAt(0);
  positions.push(p0.x, p0.y, p0.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < radialSegs; j++) indices.push(rootIdx, j, j + 1);

  const tipIdx = positions.length / 3;
  const p1 = curve.getPointAt(1);
  positions.push(p1.x, p1.y, p1.z);
  uvs.push(0.5, 0);
  const tipRing = tubularSegs * ringStride;
  for (let j = 0; j < radialSegs; j++) indices.push(tipIdx, tipRing + j + 1, tipRing + j);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldBoundaryNormals(geo);

  sculptedLockCache.set(key, geo);
  return geo;
}

/**
 * Generates a braided / twisted curved tube lock along a path.
 */
function getCurvedBraidGeo(
  pts: [number, number, number][],
  rStart: number,
  rEnd: number,
  plaits = 10,
): THREE.BufferGeometry {
  const key = `brd_${pts.map((p) => p.map((n) => n.toFixed(3)).join(',')).join(';')}_${rStart.toFixed(3)}_${rEnd.toFixed(3)}_${plaits}`;
  const cached = sculptedLockCache.get(key);
  if (cached) return cached;

  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const tubularSegs = Math.max(18, plaits * 3);
  const radialSegs = 10;
  const headCenter = new THREE.Vector3(0, 0.34, 0);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tangent).normalize();

    outward.subVectors(pt, headCenter).normalize();
    outward.addScaledVector(tangent, -outward.dot(tangent));
    if (outward.lengthSq() < 1e-4) outward.set(0, 0, 1).addScaledVector(tangent, -tangent.z);
    outward.normalize();
    binormal.crossVectors(tangent, outward).normalize();

    const rBase = THREE.MathUtils.lerp(rStart, rEnd, t);
    const waveX = Math.sin(t * Math.PI * plaits) * rBase * 0.28;
    const waveZ = Math.cos(t * Math.PI * plaits) * rBase * 0.16;

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const plaitLobe = 1 + 0.18 * Math.sin(a * 2 + t * Math.PI * plaits);
      const localB = Math.cos(a) * rBase * plaitLobe + waveX;
      const localN = Math.sin(a) * rBase * 0.85 * plaitLobe + waveZ;
      positions.push(
        pt.x + binormal.x * localB + outward.x * localN,
        pt.y + binormal.y * localB + outward.y * localN,
        pt.z + binormal.z * localB + outward.z * localN,
      );
      uvs.push(j / radialSegs, 1 - t);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = a + 1;
      const c = (i + 1) * ringStride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldBoundaryNormals(geo);

  sculptedLockCache.set(key, geo);
  return geo;
}

/**
 * Builds a corkscrew spiral drill tail descending from origin (0,0,0) downward.
 */
function getSpiralDrillGeo(
  length = 0.56,
  coilTop = 0.065,
  coilBot = 0.015,
  tubeTop = 0.055,
  turns = 3.5,
): THREE.BufferGeometry {
  const key = `drl_${length.toFixed(2)}_${coilTop.toFixed(3)}_${coilBot.toFixed(3)}_${tubeTop.toFixed(3)}_${turns.toFixed(1)}`;
  const cached = sculptedLockCache.get(key);
  if (cached) return cached;

  const steps = 28;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    const coilR = THREE.MathUtils.lerp(coilTop, coilBot, Math.pow(t, 0.85));
    pts.push(new THREE.Vector3(Math.cos(ang) * coilR, -t * length, Math.sin(ang) * coilR));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubularSegs = 36;
  const radialSegs = 10;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const pt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const rad = Math.max(0.006, tubeTop * Math.pow(1 - t, 0.65));

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      positions.push(
        pt.x + (cosA * N.x + sinA * B.x) * rad,
        pt.y + (cosA * N.y + sinA * B.y) * rad,
        pt.z + (cosA * N.z + sinA * B.z) * rad,
      );
      uvs.push(j / radialSegs, 1 - t);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = a + 1;
      const c = (i + 1) * ringStride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  sculptedLockCache.set(key, geo);
  return geo;
}

/**
 * Generates an organic multi-lobe curly puff sphere for afros, curly locks, and space buns.
 */
function getSculptedCoilGeo(radius = 0.14, bumps = 0.18, squishY = 0.92, seed = 1): THREE.BufferGeometry {
  const key = `coil_${radius.toFixed(3)}_${bumps.toFixed(3)}_${squishY.toFixed(2)}_${seed}`;
  const cached = sculptedCoilCache.get(key);
  if (cached) return cached;

  const geo = new THREE.SphereGeometry(radius, 24, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const theta = Math.atan2(nx, nz);
    const phi = Math.acos(THREE.MathUtils.clamp(ny, -1, 1));
    const lobe =
      1 +
      bumps *
        (0.55 * Math.sin(theta * 7 + seed) * Math.sin(phi * 5) +
          0.45 * Math.cos(theta * 11 - phi * 7 + seed * 1.7));
    pos.setXYZ(i, x * lobe, y * squishY * lobe, z * lobe);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  sculptedCoilCache.set(key, geo);
  return geo;
}

/**
 * Generates a smoothly swirled round hair bun.
 */
function getSwirledBunGeo(rx = 0.14, ry = 0.11, rz = 0.14, swirl = 0.012): THREE.BufferGeometry {
  const key = `bun_${rx.toFixed(3)}_${ry.toFixed(3)}_${rz.toFixed(3)}_${swirl.toFixed(3)}`;
  const cached = sculptedBunCache.get(key);
  if (cached) return cached;

  const geo = new THREE.SphereGeometry(1, 24, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const theta = Math.atan2(x, z);
    const ridge = 1 + swirl * 6 * Math.sin(theta * 5 + y * 5);
    const pinch = y < -0.35 ? 1 - ((-0.35 - y) / 0.65) * 0.25 : 1;
    pos.setXYZ(i, x * rx * ridge * pinch, y * ry, z * rz * ridge * pinch);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  sculptedBunCache.set(key, geo);
  return geo;
}

/**
 * Generates a curved wraparound headband/bandana loop conforming smoothly to the superellipse head.
 */
function getWrappedBandGeo(
  rx = 0.422,
  rz = 0.386,
  bandH = 0.09,
  thick = 0.022,
): THREE.BufferGeometry {
  const key = `band_${rx.toFixed(3)}_${rz.toFixed(3)}_${bandH.toFixed(3)}_${thick.toFixed(3)}`;
  const cached = sculptedCapCache.get(key);
  if (cached) return cached;

  const segU = 40;
  const segV = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const vFrac = iv / segV;
    const angV = vFrac * Math.PI * 2;
    const localY = Math.sin(angV) * (bandH * 0.5);
    const radialOffset = Math.cos(angV) * (thick * 0.5);

    for (let iu = 0; iu <= segU; iu++) {
      const uFrac = iu / segU;
      const phi = uFrac * Math.PI * 2;
      const ux = Math.sin(phi);
      const uz = Math.cos(phi);
      const p = 3.7;
      const superR = 1 / Math.pow(Math.pow(Math.max(1e-5, Math.abs(ux)), p) + Math.pow(Math.max(1e-5, Math.abs(uz)), p), 1 / p);
      const curRx = rx * superR + radialOffset;
      const curRz = rz * superR + radialOffset;
      positions.push(ux * curRx, localY, uz * curRz);
      uvs.push(uFrac * 4, vFrac);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  sculptedCapCache.set(key, geo);
  return geo;
}

/**
 * Helper to place a symmetrical pair of curved ribbon locks (left & right mirrored).
 */
function addMirroredRibbonPair(
  parent: THREE.Object3D,
  ptsRight: [number, number, number][],
  wStart: number,
  wMid: number,
  wEnd: number,
  tStart: number,
  tMid: number,
  tEnd: number,
  matLeft: THREE.Material,
  matRight: THREE.Material,
  radialBias = 0.25,
) {
  addHairMesh(
    parent,
    getSculptedRibbonLockGeo(ptsRight, wStart, wMid, wEnd, tStart, tMid, tEnd, radialBias),
    matRight,
  );
  const ptsLeft: [number, number, number][] = ptsRight.map(([x, y, z]) => [-x, y, z]);
  addHairMesh(
    parent,
    getSculptedRibbonLockGeo(ptsLeft, wStart, wMid, wEnd, tStart, tMid, tEnd, radialBias),
    matLeft,
  );
}

/**
 * Helper to place natural sculpted curtain bangs framing the forehead.
 */
function addCurvedCurtainBangs(
  parent: THREE.Object3D,
  leftMat: THREE.Material,
  rightMat: THREE.Material,
  length = 0.19,
) {
  const drop = length;
  addMirroredRibbonPair(
    parent,
    [
      [0.03, 0.59, 0.34],
      [0.12, 0.55 - drop * 0.35, 0.382],
      [0.19, 0.56 - drop * 0.92, 0.368],
    ],
    0.13, 0.145, 0.025, 0.06, 0.065, 0.016,
    leftMat, rightMat, 0.28,
  );
  addMirroredRibbonPair(
    parent,
    [
      [0.15, 0.58, 0.28],
      [0.27, 0.53 - drop * 0.42, 0.355],
      [0.34, 0.54 - drop * 1.05, 0.312],
    ],
    0.13, 0.14, 0.024, 0.06, 0.062, 0.016,
    leftMat, rightMat, 0.28,
  );
}

/**
 * Helper to add curved side cheek locks framing the temples/jaw.
 */
function addCurvedSideLocks(
  parent: THREE.Object3D,
  leftMat: THREE.Material,
  rightMat: THREE.Material,
  dropY = 0.19,
  flareX = 0.0,
  frontZ = 0.23,
) {
  addMirroredRibbonPair(
    parent,
    [
      [0.37, 0.49, frontZ - 0.04],
      [0.415 + flareX * 0.35, (0.49 + dropY) * 0.52, frontZ + 0.03],
      [0.375 + flareX, dropY, frontZ + 0.05],
    ],
    0.12, 0.13, 0.022, 0.058, 0.064, 0.015,
    leftMat, rightMat, 0.26,
  );
}

/**
 * Helper to add flowing sculpted back hair strands cascading down the nape/back.
 */
function addFlowingBackLocks(
  parent: THREE.Object3D,
  main: THREE.Material,
  dark: THREE.Material,
  bottomY = 0.02,
  flareOut = 0.02,
  waveAmp = 0.0,
) {
  const xs = [-0.30, -0.18, -0.06, 0.06, 0.18, 0.30];
  xs.forEach((bx, idx) => {
    const midZ = -0.39 - waveAmp * (idx % 2 === 0 ? 0.03 : -0.01);
    const botZ = -0.37 - flareOut + (waveAmp > 0 ? Math.sin(idx) * 0.025 : 0);
    const midY = (0.38 + bottomY) * 0.52;
    const pts: [number, number, number][] = [
      [bx * 0.92, 0.42, -0.32],
      [bx * 1.04, midY, midZ],
      [bx * (1.06 + flareOut), bottomY + (idx === 0 || idx === 5 ? 0.04 : 0), botZ],
    ];
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo(pts, 0.16, 0.175, 0.045, 0.07, 0.075, 0.02, 0.24),
      idx % 2 === 0 ? main : dark,
    );
  });
}

/**
 * Helper to add sculpted curved full straight/feathered bangs across the forehead.
 */
function addFullCurvedBangs(
  parent: THREE.Object3D,
  main: THREE.Material,
  dark: THREE.Material,
  bottomY = 0.40,
  feathered = true,
) {
  const specs: [number, number, number, number][] = [
    [-0.29, 0.33, 0.13, 0.01],
    [-0.17, 0.365, 0.135, 0],
    [-0.055, 0.378, 0.135, -0.01],
    [0.055, 0.378, 0.135, 0.01],
    [0.17, 0.365, 0.135, 0],
    [0.29, 0.33, 0.13, -0.01],
  ];
  specs.forEach(([x, zFront, w, yOff], idx) => {
    const tipW = feathered ? 0.025 : 0.095;
    const pts: [number, number, number][] = [
      [x * 0.88, 0.59, zFront - 0.08],
      [x, 0.51, zFront + 0.022],
      [x * 1.04, bottomY + yOff + (feathered && idx % 2 === 1 ? 0.02 : 0), zFront + 0.008],
    ];
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo(pts, w * 0.92, w, tipW, 0.058, 0.062, 0.018, 0.28),
      idx % 2 === 0 ? main : dark,
    );
  });
}

/**
 * Builds sculpted non-boxy 3D hair geometry for all 72 modular hair styles.
 */
export function buildSculptedHairGeometry(
  parent: THREE.Group,
  kind: string,
  main: THREE.Material,
  dark: THREE.Material,
  accent: THREE.Material,
  _skin: THREE.Material,
  trim: THREE.Material,
  livingParts: HairLivingParts,
  hasHat = false,
) {
  if (kind === 'hair_none') {
    return;
  }

  // If wearing a full hat, use a slim sculpted inner cap + preserved style-appropriate front fringe/tail
  if (hasHat) {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.402,
        ry: 0.25,
        rz: 0.366,
        baseY: 0.38,
        frontRimY: 0.49,
        sideRimY: 0.35,
        backRimY: 0.20,
        clearance: 0.012,
      }),
      main,
      0, 0, 0, 0, 0, 0,
      'HairUnderHatCap',
    );
  }

  // =========================================================================
  // 1. BALD / SPARSE / BUZZ / CREW / BOWL / SHORT CROPS
  // =========================================================================
  if (kind === 'hair_grandpa_wisps') {
    const wisps: [number, number, number, number][] = [
      [-0.14, 0.635, 0.14, -0.05],
      [-0.04, 0.64, 0.16, 0.01],
      [0.06, 0.64, 0.15, 0.04],
      [0.15, 0.63, 0.12, 0.08],
      [0, 0.645, 0.02, -0.03],
      [-0.22, 0.61, 0.04, -0.10],
      [0.22, 0.61, 0.04, 0.10],
    ];
    wisps.forEach(([x, y, z, dx], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [
            [x, y - 0.02, z],
            [x + dx * 0.5, y + 0.06, z + 0.01],
            [x + dx * 1.3, y + 0.11, z + 0.03],
          ],
          0.014,
          0.014,
          0.002,
          0,
        ),
        idx % 2 === 0 ? main : dark,
      );
    });
  } else if (kind === 'hair_buzz_fade') {
    addHairMesh(parent, getSculptedUndercutGeo(0.39, 0.32), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.408,
        ry: 0.312,
        rz: 0.372,
        baseY: 0.355,
        frontRimY: 0.515,
        sideRimY: 0.44,
        backRimY: 0.38,
        ridgeCount: 22,
        ridgeDepth: 0.003,
        clearance: 0.014,
      }),
      main,
    );
  } else if (kind === 'hair_caesar') {
    addHairMesh(parent, getSculptedUndercutGeo(0.38, 0.30), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.412,
        ry: 0.318,
        rz: 0.376,
        baseY: 0.358,
        frontRimY: 0.485,
        sideRimY: 0.41,
        backRimY: 0.34,
        ridgeCount: 18,
        ridgeDepth: 0.005,
        clearance: 0.016,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.445, true);
  } else if (kind === 'hair_bowl_undercut') {
    addHairMesh(parent, getSculptedUndercutGeo(0.33, 0.25), accent);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.428,
        ry: 0.345,
        rz: 0.392,
        baseY: 0.365,
        frontRimY: 0.44,
        sideRimY: 0.42,
        backRimY: 0.40,
        ridgeCount: 16,
        ridgeDepth: 0.005,
        clearance: 0.024,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.41, false);
  } else if (kind === 'hair_sawtooth_bowl') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.422,
        ry: 0.34,
        rz: 0.385,
        baseY: 0.36,
        frontRimY: 0.495,
        sideRimY: 0.36,
        backRimY: 0.26,
        ridgeCount: 16,
        ridgeDepth: 0.006,
      }),
      main,
    );
    // Sharp sawtooth triangular fringe teeth across forehead
    [-0.27, -0.16, -0.055, 0.055, 0.16, 0.27].forEach((bx, idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [
            [bx, 0.54, 0.335],
            [bx, 0.47, 0.376],
            [bx, 0.405, 0.366],
          ],
          0.062,
          0.036,
          0.004,
          4,
        ),
        idx % 2 === 0 ? main : dark,
      );
    });
  } else if (kind === 'hair_short') {
    if (!hasHat) {
      addHairMesh(
        parent,
        getSculptedHairCapGeo({
          rx: 0.424,
          ry: 0.348,
          rz: 0.388,
          baseY: 0.36,
          frontRimY: 0.495,
          sideRimY: 0.34,
          backRimY: 0.18,
          partOffsetX: -0.08,
          partDepth: 0.014,
          ridgeCount: 16,
          ridgeDepth: 0.007,
        }),
        main,
      );
    }
    addFullCurvedBangs(parent, main, dark, 0.39, true);
    addCurvedSideLocks(parent, dark, dark, 0.22, 0.0, 0.21);
    // Subtle fluffy top tufts
    addHairMesh(
      parent,
      getSculptedSpikeGeo([[0.02, 0.67, 0.04], [0.06, 0.72, -0.02], [0.10, 0.75, -0.08]], 0.055, 0.04, 0.005),
      main,
    );
  } else if (kind === 'hair_side') {
    if (!hasHat) {
      addHairMesh(
        parent,
        getSculptedHairCapGeo({
          rx: 0.424,
          ry: 0.348,
          rz: 0.388,
          baseY: 0.36,
          frontRimY: 0.50,
          sideRimY: 0.33,
          backRimY: 0.18,
          partOffsetX: 0.18,
          partDepth: 0.020,
        }),
        main,
      );
    }
    // Sweeping side-parted locks arcing across forehead from right to left
    [
      { x0: 0.18, x1: -0.02, x2: -0.25, y2: 0.39, w: 0.15, mat: main },
      { x0: 0.15, x1: 0.04, x2: -0.10, y2: 0.40, w: 0.14, mat: dark },
      { x0: 0.20, x1: 0.14, x2: 0.04, y2: 0.415, w: 0.13, mat: main },
      { x0: 0.22, x1: 0.28, x2: 0.34, y2: 0.42, w: 0.12, mat: dark },
    ].forEach((s) => {
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo(
          [
            [s.x0, 0.59, 0.28],
            [s.x1, 0.50, 0.382],
            [s.x2, s.y2, 0.355],
          ],
          s.w * 0.9, s.w, 0.022, 0.058, 0.062, 0.015, 0.28,
        ),
        s.mat,
      );
    });
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo([[-0.35, 0.49, 0.22], [-0.41, 0.34, 0.25], [-0.36, 0.19, 0.26]], 0.12, 0.13, 0.022, 0.055, 0.06, 0.015),
      main,
    );
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo([[0.36, 0.49, 0.20], [0.40, 0.38, 0.21], [0.37, 0.26, 0.21]], 0.10, 0.11, 0.02, 0.05, 0.054, 0.014),
      dark,
    );
  } else if (kind === 'hair_emo_undercut') {
    addHairMesh(parent, getSculptedUndercutGeo(0.32, 0.22), accent);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.426,
        ry: 0.35,
        rz: 0.39,
        baseY: 0.36,
        frontRimY: 0.50,
        sideRimY: 0.38,
        backRimY: 0.28,
        partOffsetX: 0.22,
        partDepth: 0.02,
      }),
      main,
    );
    // Dramatic long sweeping bangs draping across left eye down to cheek
    [
      { x0: 0.20, x1: -0.05, x2: -0.32, y2: 0.25, w: 0.16, mat: main },
      { x0: 0.16, x1: -0.02, x2: -0.22, y2: 0.27, w: 0.15, mat: dark },
      { x0: 0.14, x1: 0.04, x2: -0.10, y2: 0.31, w: 0.14, mat: main },
      { x0: 0.24, x1: 0.32, x2: 0.37, y2: 0.38, w: 0.11, mat: dark },
    ].forEach((s) => {
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo(
          [
            [s.x0, 0.60, 0.25],
            [s.x1, 0.46, 0.388],
            [s.x2, s.y2, 0.355],
          ],
          s.w * 0.9, s.w * 1.05, 0.02, 0.06, 0.065, 0.015, 0.30,
        ),
        s.mat,
      );
    });
  } else if (kind === 'hair_gentleman_part') {
    addHairMesh(parent, getSculptedUndercutGeo(0.38, 0.26), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.418,
        ry: 0.342,
        rz: 0.382,
        baseY: 0.36,
        frontRimY: 0.535,
        sideRimY: 0.40,
        backRimY: 0.28,
        partOffsetX: 0.20,
        partDepth: 0.022,
        ridgeCount: 20,
        ridgeDepth: 0.005,
      }),
      main,
    );
    // Smooth combed wave crest sweeping smoothly to the side
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo(
        [[0.20, 0.61, 0.22], [0.02, 0.625, 0.31], [-0.25, 0.56, 0.31], [-0.36, 0.45, 0.20]],
        0.14, 0.17, 0.04, 0.065, 0.075, 0.02, 0.25,
      ),
      main,
    );
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo(
        [[0.22, 0.59, 0.14], [0.34, 0.54, 0.20], [0.38, 0.42, 0.18]],
        0.10, 0.11, 0.03, 0.05, 0.05, 0.015, 0.2,
      ),
      dark,
    );
  } else if (kind === 'hair_two_tone') {
    // Split sculpted crown left/right in contrasting shades
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424,
        ry: 0.348,
        rz: 0.388,
        baseY: 0.36,
        frontRimY: 0.50,
        sideRimY: 0.32,
        backRimY: 0.16,
        halfSide: -1,
        partDepth: 0.018,
      }),
      main,
    );
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424,
        ry: 0.348,
        rz: 0.388,
        baseY: 0.36,
        frontRimY: 0.50,
        sideRimY: 0.32,
        backRimY: 0.16,
        halfSide: 1,
        partDepth: 0.018,
      }),
      dark,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.20);
    addCurvedSideLocks(parent, main, dark, 0.16, 0.01, 0.23);
    addFlowingBackLocks(parent, main, dark, 0.10, 0.01, 0);

  // =========================================================================
  // 2. BOB / HIME / LONG / WAVY / SHAGGY / WOLF / MULLET
  // =========================================================================
  } else if (kind === 'hair_bob' || kind === 'hair_hime_flip') {
    const isFlip = kind === 'hair_hime_flip';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.428,
        ry: 0.348,
        rz: 0.392,
        baseY: 0.36,
        frontRimY: 0.495,
        sideRimY: 0.24,
        backRimY: 0.12,
        ridgeCount: 16,
        ridgeDepth: 0.006,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.40, !isFlip);
    // Inward-curling chin-length cheek locks or outward flip tips
    addMirroredRibbonPair(
      parent,
      [
        [0.37, 0.50, 0.18],
        [0.425, 0.29, 0.21],
        [isFlip ? 0.36 : 0.34, 0.11, 0.22],
      ],
      0.16, 0.175, 0.04, 0.065, 0.072, 0.022,
      main, main, 0.32,
    );
    addFlowingBackLocks(parent, main, dark, 0.08, isFlip ? 0.065 : -0.02, 0);
  } else if (kind === 'hair_long' || kind === 'hair_wavy' || kind === 'hair_wavy_long' || kind === 'hair_curtain_drills' || kind === 'hair_long_wavy_curl') {
    const isWavy = kind !== 'hair_long' && kind !== 'hair_curtain_drills';
    const isUltraLong = kind === 'hair_wavy_long' || kind === 'hair_long' || kind === 'hair_curtain_drills' || kind === 'hair_long_wavy_curl';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.428,
        ry: 0.35,
        rz: 0.392,
        baseY: 0.36,
        frontRimY: 0.50,
        sideRimY: 0.26,
        backRimY: 0.12,
        partOffsetX: kind === 'hair_curtain_drills' ? 0.12 : 0,
        partDepth: 0.020,
        ridgeCount: 18,
        ridgeDepth: 0.007,
      }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.21);
    const botY = isUltraLong ? -0.22 : -0.02;
    // Sculpted S-waved or sleek side-shoulder locks
    addMirroredRibbonPair(
      parent,
      isWavy
        ? [
            [0.37, 0.49, 0.16],
            [0.43, 0.31, 0.19],
            [0.38, 0.12, 0.24],
            [0.43, (0.12 + botY) * 0.5, 0.21],
            [0.35, botY + 0.08, 0.26],
          ]
        : [
            [0.37, 0.49, 0.16],
            [0.42, 0.24, 0.21],
            [0.38, botY + 0.08, 0.24],
          ],
      0.14, 0.155, 0.03, 0.062, 0.068, 0.02,
      main, dark, 0.28,
    );
    addFlowingBackLocks(parent, main, dark, botY, isWavy ? 0.04 : 0.02, isWavy ? 1.0 : 0);
  } else if (kind === 'hair_single_shoulder_wave') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.426,
        ry: 0.348,
        rz: 0.39,
        baseY: 0.36,
        frontRimY: 0.51,
        sideRimY: 0.30,
        backRimY: 0.14,
        partOffsetX: 0.16,
        partDepth: 0.022,
      }),
      main,
    );
    // Swept parted bang + lush cascading wave gathered over right shoulder (-x viewer left)
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo(
        [[0.15, 0.59, 0.28], [0.02, 0.52, 0.38], [-0.24, 0.42, 0.35]],
        0.15, 0.165, 0.026, 0.06, 0.065, 0.016,
      ),
      main,
    );
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo(
        [[0.18, 0.58, 0.26], [0.34, 0.45, 0.32], [0.39, 0.26, 0.20], [0.34, 0.10, 0.05]],
        0.13, 0.14, 0.025, 0.055, 0.06, 0.015,
      ),
      dark,
    );
    // Hero shoulder wave cascading forward over left cheek & chest
    [
      { dx: -0.37, dz: 0.20, mat: main },
      { dx: -0.31, dz: 0.26, mat: dark },
    ].forEach((w) => {
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo(
          [
            [-0.28, 0.53, 0.22],
            [w.dx - 0.05, 0.34, w.dz],
            [w.dx + 0.02, 0.12, w.dz + 0.06],
            [w.dx - 0.03, -0.10, w.dz + 0.04],
          ],
          0.145, 0.165, 0.032, 0.065, 0.07, 0.018,
        ),
        w.mat,
      );
    });
    addFlowingBackLocks(parent, main, dark, 0.04, 0.02, 0.6);
  } else if (kind === 'hair_wolf_cut' || kind === 'hair_messy_shaggy' || kind === 'hair_mullet' || kind === 'hair_shaggy_mane') {
    const isMullet = kind === 'hair_mullet';
    const isMane = kind === 'hair_shaggy_mane';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.43,
        ry: 0.352,
        rz: 0.394,
        baseY: 0.36,
        frontRimY: 0.495,
        sideRimY: 0.32,
        backRimY: 0.16,
        ridgeCount: 18,
        ridgeDepth: 0.010,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, isMullet ? 0.43 : 0.38, !isMullet);
    // Flared feathered side wisps curling outward around jawline
    addMirroredRibbonPair(
      parent,
      [
        [0.36, 0.48, 0.18],
        [0.44, 0.32, 0.20],
        [0.49, 0.18, 0.22],
      ],
      0.13, 0.13, 0.018, 0.058, 0.06, 0.015,
      dark, main, 0.2,
    );
    // Top crown shaggy flared spikes
    [
      [0.36, 0.56, 0.02, 0.52, 0.62, -0.02],
      [-0.36, 0.56, 0.02, -0.52, 0.62, -0.02],
      [0.24, 0.63, -0.10, 0.38, 0.72, -0.18],
      [-0.24, 0.63, -0.10, -0.38, 0.72, -0.18],
    ].forEach(([x0, y0, z0, x1, y1, z1], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [[x0, y0, z0], [(x0 + x1) * 0.52, (y0 + y1) * 0.52 + 0.02, (z0 + z1) * 0.5], [x1, y1, z1]],
          0.075, 0.055, 0.005,
        ),
        idx % 2 === 0 ? main : dark,
      );
    });
    if (isMane) {
      addMirroredRibbonPair(
        parent,
        [[0.39, 0.42, 0.0], [0.51, 0.26, -0.05], [0.46, 0.08, 0.08]],
        0.14, 0.15, 0.02, 0.06, 0.065, 0.016,
        main, dark, 0.2,
      );
    }
    if (isMullet || kind === 'hair_wolf_cut' || isMane) {
      addFlowingBackLocks(parent, main, dark, isMane ? -0.16 : -0.10, 0.09, 0.6);
    }

  // =========================================================================
  // 3. SPIKY / POMPADOUR / SLICKED / HI-TOP / MOHAWK / FLAME / ICE / DINO
  // =========================================================================
  } else if (kind === 'hair_spiky' || kind === 'hair_wild_fire' || kind === 'hair_frost_icy' || kind === 'hair_frosted_tips' || kind === 'hair_cyber_glow') {
    const isUndercut = kind === 'hair_frosted_tips' || kind === 'hair_cyber_glow';
    const isFire = kind === 'hair_wild_fire';
    const isIce = kind === 'hair_frost_icy';
    const tipMat = isFire || isIce || isUndercut ? accent : dark;

    if (isUndercut) {
      addHairMesh(parent, getSculptedUndercutGeo(0.37, 0.29), dark);
      if (kind === 'hair_cyber_glow') {
        // Curved neon cyber strips hugging temples
        addMirroredRibbonPair(
          parent,
          [[0.398, 0.44, 0.12], [0.405, 0.44, -0.02], [0.398, 0.42, -0.16]],
          0.026, 0.028, 0.018, 0.014, 0.016, 0.012,
          accent, accent, 0.1,
        );
      }
    } else {
      addHairMesh(
        parent,
        getSculptedHairCapGeo({
          rx: 0.422,
          ry: 0.345,
          rz: 0.386,
          baseY: 0.36,
          frontRimY: 0.50,
          sideRimY: 0.34,
          backRimY: 0.19,
        }),
        main,
      );
      addFullCurvedBangs(parent, main, tipMat, 0.40, true);
      addCurvedSideLocks(parent, dark, dark, 0.22, 0.015, 0.20);
    }

    const spikeH = isFire ? 0.26 : isIce ? 0.24 : 0.18;
    const crownSpikes: [number, number, number, number, number, number][] = [
      [0, 0.65, 0.14, 0.02, 0.65 + spikeH, 0.24],
      [-0.17, 0.63, 0.15, -0.28, 0.63 + spikeH * 0.9, 0.24],
      [0.17, 0.63, 0.15, 0.28, 0.63 + spikeH * 0.9, 0.24],
      [-0.24, 0.64, -0.02, -0.39, 0.64 + spikeH * 0.85, -0.06],
      [0.24, 0.64, -0.02, 0.39, 0.64 + spikeH * 0.85, -0.06],
      [0, 0.66, -0.05, 0, 0.68 + spikeH, -0.14],
      [-0.15, 0.62, -0.18, -0.26, 0.62 + spikeH * 0.85, -0.32],
      [0.15, 0.62, -0.18, 0.26, 0.62 + spikeH * 0.85, -0.32],
    ];
    crownSpikes.forEach(([x0, y0, z0, x1, y1, z1], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [
            [x0, y0 - 0.02, z0],
            [(x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.02, (z0 + z1) * 0.5 + (isFire ? 0.03 : 0)],
            [x1, y1, z1],
          ],
          0.088, 0.072, 0.005, 4,
        ),
        idx % 2 === 0 ? tipMat : main,
      );
    });
  } else if (kind === 'hair_slicked_back' || kind === 'hair_pompadour_fade') {
    const isPomp = kind === 'hair_pompadour_fade';
    addHairMesh(parent, getSculptedUndercutGeo(0.36, 0.26), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.418,
        ry: isPomp ? 0.37 : 0.34,
        rz: 0.384,
        baseY: 0.36,
        frontRimY: isPomp ? 0.545 : 0.525,
        sideRimY: 0.41,
        backRimY: 0.26,
        ridgeCount: 16,
        ridgeDepth: 0.008,
      }),
      main,
    );
    // Swept-back sculpted wave ridges arcing cleanly over the crown
    [-0.22, -0.075, 0.075, 0.22].forEach((bx, idx) => {
      const lift = isPomp ? 0.075 - Math.abs(bx) * 0.14 : 0.025;
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo(
          [
            [bx, 0.54, 0.33],
            [bx * 0.96, 0.68 + lift, 0.10],
            [bx * 0.90, 0.63 + lift * 0.3, -0.22],
            [bx * 0.85, 0.45, -0.36],
          ],
          0.135, 0.15, 0.055, 0.07, 0.085, 0.025, 0.2,
        ),
        idx % 2 === 0 ? main : dark,
      );
    });
    if (isPomp) {
      // Iconic single loose comma curl strand dipping onto forehead
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo(
          [[-0.04, 0.60, 0.35], [-0.08, 0.50, 0.39], [-0.02, 0.43, 0.375]],
          0.045, 0.04, 0.012, 0.032, 0.028, 0.012,
        ),
        main,
      );
    }
  } else if (kind === 'hair_punk_mohawk' || kind === 'hair_dino_spikes' || kind === 'hair_fauxhawk_burns') {
    const isDino = kind === 'hair_dino_spikes';
    const isFaux = kind === 'hair_fauxhawk_burns';
    addHairMesh(parent, getSculptedUndercutGeo(0.39, 0.32), dark);
    if (isFaux) {
      // Receding pointed hairline + sharp cheek sideburns
      addHairMesh(
        parent,
        getSculptedHairCapGeo({
          rx: 0.415, ry: 0.335, rz: 0.38, baseY: 0.355, frontRimY: 0.52, sideRimY: 0.42, backRimY: 0.30, widowPeak: 1.0,
        }),
        main,
      );
      addMirroredRibbonPair(
        parent,
        [[0.38, 0.43, 0.18], [0.40, 0.28, 0.21], [0.37, 0.15, 0.24]],
        0.09, 0.08, 0.015, 0.045, 0.04, 0.012, dark, dark,
      );
    }
    const fins: [number, number, number, number][] = [
      [0.64, 0.24, 0.80, 0.36],
      [0.66, 0.08, 0.87, 0.11],
      [0.65, -0.09, 0.84, -0.14],
      [0.57, -0.24, 0.71, -0.38],
      [0.43, -0.33, 0.52, -0.49],
    ];
    fins.forEach(([y0, z0, y1, z1], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [
            [0, y0 - 0.03, z0],
            [0, (y0 + y1) * 0.5 + 0.01, (z0 + z1) * 0.5],
            [0, y1, z1],
          ],
          isDino ? 0.09 : 0.072,
          0.11,
          0.008,
          2,
        ),
        isDino ? (idx % 2 === 0 ? main : accent) : idx % 2 === 0 ? main : dark,
      );
    });
  } else if (kind === 'hair_hi_top_fade' || kind === 'hair_winged_flattop') {
    const isWing = kind === 'hair_winged_flattop';
    addHairMesh(parent, getSculptedUndercutGeo(0.40, 0.32), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: isWing ? 0.52 : 0.425,
        ry: isWing ? 0.38 : 0.41,
        rz: 0.385,
        baseY: 0.37,
        frontRimY: 0.52,
        sideRimY: 0.44,
        backRimY: 0.34,
        flatTop: 0.9,
        curlBumps: isWing ? 0 : 0.016,
      }),
      main,
    );
    if (isWing) {
      // Dramatic flared wings left & right (Guile / Polnareff silhouette)
      addMirroredRibbonPair(
        parent,
        [[0.22, 0.68, 0.06], [0.46, 0.72, 0.02], [0.58, 0.74, -0.08]],
        0.24, 0.22, 0.14, 0.12, 0.11, 0.05,
        main, main, 0.1,
      );
    }
  } else if (kind === 'hair_futuristic') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.418, ry: 0.34, rz: 0.384, baseY: 0.36, frontRimY: 0.505, sideRimY: 0.37, backRimY: 0.22,
      }),
      main,
    );
    // Sleek sculpted aerodynamic central crest + luminous fin
    addHairMesh(
      parent,
      getSculptedSpikeGeo(
        [[0, 0.59, 0.34], [0, 0.72, 0.04], [0, 0.68, -0.34], [0, 0.54, -0.48]],
        0.10, 0.11, 0.012, 2,
      ),
      main,
    );
    addHairMesh(
      parent,
      getSculptedSpikeGeo(
        [[0, 0.61, 0.32], [0, 0.75, 0.04], [0, 0.70, -0.35], [0, 0.55, -0.50]],
        0.038, 0.085, 0.006, 2,
      ),
      accent,
    );
    addCurvedSideLocks(parent, dark, dark, 0.22, 0.0, 0.20);

  // =========================================================================
  // 4. CURLY / AFRO / AFRO PUFFS / DREADLOCKS / SPIRAL CURL
  // =========================================================================
  } else if (kind === 'hair_curly' || kind === 'hair_curly_fade' || kind === 'hair_afro_cloud' || kind === 'hair_spiral_curl_afro') {
    const isFade = kind === 'hair_curly_fade';
    const isAfro = kind === 'hair_afro_cloud';
    const isLoop = kind === 'hair_spiral_curl_afro';

    if (isFade) {
      addHairMesh(parent, getSculptedUndercutGeo(0.41, 0.34), dark);
    }
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: isAfro ? 0.54 : 0.44,
        ry: isAfro ? 0.44 : 0.37,
        rz: isAfro ? 0.50 : 0.40,
        baseY: isAfro ? 0.34 : 0.36,
        frontRimY: isFade ? 0.50 : 0.47,
        sideRimY: isFade ? 0.44 : isAfro ? 0.22 : 0.30,
        backRimY: isFade ? 0.36 : isAfro ? 0.12 : 0.16,
        curlBumps: isAfro ? 0.048 : 0.032,
      }),
      main,
    );

    const puffCoords: [number, number, number, number][] = isFade
      ? [
          [-0.25, 0.63, 0.22, 0.12], [0, 0.66, 0.25, 0.13], [0.25, 0.63, 0.22, 0.12],
          [-0.27, 0.69, 0.0, 0.13], [0, 0.72, 0.02, 0.14], [0.27, 0.69, 0.0, 0.13],
          [-0.22, 0.66, -0.20, 0.12], [0, 0.69, -0.22, 0.13], [0.22, 0.66, -0.20, 0.12],
        ]
      : isAfro
      ? [
          [-0.36, 0.62, 0.22, 0.18], [0, 0.68, 0.26, 0.19], [0.36, 0.62, 0.22, 0.18],
          [-0.47, 0.46, 0.0, 0.19], [0.47, 0.46, 0.0, 0.19],
          [-0.38, 0.68, -0.14, 0.19], [0, 0.75, -0.02, 0.20], [0.38, 0.68, -0.14, 0.19],
          [-0.34, 0.34, -0.32, 0.17], [0, 0.36, -0.40, 0.18], [0.34, 0.34, -0.32, 0.17],
          [0, 0.60, -0.34, 0.19],
        ]
      : [
          [-0.31, 0.56, 0.25, 0.135], [-0.11, 0.59, 0.30, 0.14], [0.11, 0.59, 0.30, 0.14], [0.31, 0.56, 0.25, 0.135],
          [-0.41, 0.44, 0.06, 0.135], [0.41, 0.44, 0.06, 0.135],
          [-0.40, 0.30, 0.12, 0.125], [0.40, 0.30, 0.12, 0.125],
          [-0.24, 0.66, -0.16, 0.14], [0, 0.70, -0.14, 0.145], [0.24, 0.66, -0.16, 0.14],
        ];
    puffCoords.forEach(([x, y, z, rad], idx) => {
      addHairMesh(parent, getSculptedCoilGeo(rad, 0.18, 0.92, idx + 1), idx % 2 === 0 ? main : dark, x, y, z);
    });

    if (isLoop) {
      // Signature dangling spiral curl ringlet on forehead
      const loopCurve: [number, number, number][] = [
        [0, 0.56, 0.35],
        [-0.03, 0.49, 0.385],
        [0.02, 0.44, 0.385],
        [0.04, 0.48, 0.378],
      ];
      addHairMesh(parent, getCurvedBraidGeo(loopCurve, 0.022, 0.015, 2), main);
    }
  } else if (kind === 'hair_afro_puffs' || kind === 'hair_space_buns') {
    const isSpaceBuns = kind === 'hair_space_buns';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.418, ry: 0.335, rz: 0.384, baseY: 0.36, frontRimY: 0.505, sideRimY: 0.38, backRimY: 0.24,
        heartPart: isSpaceBuns ? 0.9 : 0,
        curlBumps: isSpaceBuns ? 0 : 0.018,
      }),
      main,
    );
    ([-1, 1] as const).forEach((side) => {
      const puffGeo = isSpaceBuns
        ? getSwirledBunGeo(0.16, 0.15, 0.16, 0.012)
        : getSculptedCoilGeo(0.19, 0.22, 0.96, side + 2);
      addHairMesh(parent, puffGeo, main, side * 0.40, 0.67, -0.02);
      // Curved hair tie ring around base of puff/bun
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 10, 20), accent);
      tie.position.set(side * 0.33, 0.62, -0.02);
      tie.rotation.set(Math.PI / 2, side * 0.55, 0);
      tie.castShadow = true;
      parent.add(tie);
    });
    if (isSpaceBuns) {
      // Cute scalloped baby curls framing forehead + thin side wisps
      [-0.21, -0.07, 0.07, 0.21].forEach((bx, idx) => {
        addHairMesh(
          parent,
          getSculptedRibbonLockGeo([[bx, 0.54, 0.34], [bx, 0.49, 0.365], [bx * 1.05, 0.46, 0.35]], 0.11, 0.10, 0.03, 0.04, 0.04, 0.015),
          idx % 2 === 0 ? main : dark,
        );
      });
    }
  } else if (kind === 'hair_dreadlocks') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.418, ry: 0.335, rz: 0.382, baseY: 0.36, frontRimY: 0.51, sideRimY: 0.36, backRimY: 0.22,
        curlBumps: 0.015,
      }),
      main,
    );
    const frontXs = [-0.34, -0.22, 0.22, 0.34];
    frontXs.forEach((lx, idx) => {
      const s = lx < 0 ? -1 : 1;
      addHairMesh(
        parent,
        getCurvedBraidGeo(
          [[lx * 0.9, 0.56, 0.22], [lx + s * 0.03, 0.35, 0.27], [lx + s * 0.06, 0.12, 0.25]],
          0.048, 0.036, 9,
        ),
        idx % 2 === 0 ? main : dark,
      );
      const bead = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.016, 8, 16), idx % 2 === 0 ? accent : trim);
      bead.position.set(lx + s * 0.045, 0.20, 0.26);
      bead.rotation.x = Math.PI / 2;
      parent.add(bead);
    });
    [-0.41, -0.39, 0.39, 0.41].forEach((lx, idx) => {
      const s = lx < 0 ? -1 : 1;
      const zOff = idx % 2 === 0 ? 0.05 : -0.14;
      addHairMesh(
        parent,
        getCurvedBraidGeo([[lx * 0.9, 0.54, zOff], [lx + s * 0.04, 0.30, zOff], [lx + s * 0.06, 0.08, zOff]], 0.048, 0.036, 9),
        idx % 2 === 0 ? dark : main,
      );
    });
    [-0.26, -0.13, 0, 0.13, 0.26].forEach((bx, idx) => {
      addHairMesh(
        parent,
        getCurvedBraidGeo([[bx, 0.54, -0.28], [bx * 1.04, 0.28, -0.37], [bx * 1.06, -0.02, -0.36]], 0.052, 0.038, 11),
        idx % 2 === 0 ? main : dark,
      );
      const bead = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.016, 8, 16), idx % 2 === 0 ? accent : trim);
      bead.position.set(bx * 1.05, 0.08, -0.365);
      bead.rotation.x = Math.PI / 2;
      parent.add(bead);
    });

  // =========================================================================
  // 5. BUNS / PONYTAILS / BRAIDS / TWIN-TAILS / DRILLS
  // =========================================================================
  } else if (
    kind === 'hair_topknot' ||
    kind === 'hair_samurai' ||
    kind === 'hair_half_up_bun' ||
    kind === 'hair_messy_side_bun' ||
    kind === 'hair_retro_pomp_updo' ||
    kind === 'hair_braided_crown' ||
    kind === 'hair_double_horn_buns'
  ) {
    const isSamurai = kind === 'hair_samurai';
    const isHalfUp = kind === 'hair_half_up_bun';
    const isSideBun = kind === 'hair_messy_side_bun';
    const isRetro = kind === 'hair_retro_pomp_updo';
    const isBraidedCrown = kind === 'hair_braided_crown';
    const isDoubleHorn = kind === 'hair_double_horn_buns';

    if (isSamurai) {
      addHairMesh(parent, getSculptedUndercutGeo(0.39, 0.30), dark);
    }
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.42,
        ry: 0.34,
        rz: 0.384,
        baseY: 0.36,
        frontRimY: isSamurai || isRetro || isDoubleHorn ? 0.525 : 0.495,
        sideRimY: isHalfUp ? 0.28 : isSamurai ? 0.42 : 0.36,
        backRimY: isHalfUp ? 0.12 : isSamurai ? 0.32 : 0.22,
        ridgeCount: 18,
        ridgeDepth: 0.006,
      }),
      main,
    );

    if (isDoubleHorn) {
      ([-1, 1] as const).forEach((side) => {
        addHairMesh(
          parent,
          getSculptedSpikeGeo(
            [[side * 0.22, 0.62, -0.02], [side * 0.31, 0.78, -0.04], [side * 0.38, 0.90, -0.08]],
            0.095, 0.085, 0.012, 4,
          ),
          main,
        );
        addHairMesh(
          parent,
          getSculptedSpikeGeo(
            [[side * 0.18, 0.58, 0.14], [side * 0.26, 0.71, 0.14], [side * 0.32, 0.80, 0.12]],
            0.06, 0.055, 0.008, 4,
          ),
          dark,
        );
      });
    } else if (isBraidedCrown) {
      // Halo braid wrapping neatly around top crown + delicate temple tendrils
      addHairMesh(
        parent,
        getCurvedBraidGeo(
          [[-0.36, 0.54, 0.08], [-0.24, 0.64, 0.26], [0, 0.67, 0.29], [0.24, 0.64, 0.26], [0.36, 0.54, 0.08]],
          0.055, 0.055, 14,
        ),
        main,
      );
      addCurvedSideLocks(parent, dark, dark, 0.18, 0.01, 0.25);
    } else {
      const bunX = isSideBun ? -0.30 : 0;
      const bunY = isSamurai ? 0.69 : isRetro ? 0.72 : 0.73;
      const bunZ = isSamurai ? -0.24 : isRetro ? -0.14 : isSideBun ? -0.05 : -0.10;
      addHairMesh(parent, getSwirledBunGeo(0.145, 0.125, 0.145, 0.015), main, bunX, bunY, bunZ);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 10, 24), accent);
      band.position.set(bunX, bunY - 0.04, bunZ);
      band.rotation.x = Math.PI / 2;
      parent.add(band);

      if (kind === 'hair_topknot') {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.34, 12), accent);
        pin.position.set(0, bunY, bunZ);
        pin.rotation.z = Math.PI / 2 - 0.25;
        parent.add(pin);
      }
      if (isRetro) {
        // Sculpted front pompadour loop puff above forehead
        addHairMesh(
          parent,
          getSculptedRibbonLockGeo([[0, 0.54, 0.35], [0, 0.68, 0.32], [0, 0.68, 0.10]], 0.24, 0.26, 0.16, 0.09, 0.11, 0.05),
          main,
        );
      } else if (isHalfUp) {
        addCurvedCurtainBangs(parent, main, dark, 0.20);
        addCurvedSideLocks(parent, dark, dark, 0.12, 0.01, 0.21);
        addFlowingBackLocks(parent, main, dark, 0.06, 0.02, 0.4);
      } else if (isSideBun) {
        addCurvedCurtainBangs(parent, main, dark, 0.19);
        addCurvedSideLocks(parent, dark, main, 0.20, 0.01, 0.23);
      } else if (!isSamurai) {
        addCurvedCurtainBangs(parent, dark, dark, 0.18);
      }
    }
  } else if (kind === 'hair_high_ponytail' || kind === 'hair_side_ponytail_ahoge' || kind === 'hair_side_braid') {
    const isSideTail = kind === 'hair_side_ponytail_ahoge';
    const isSideBraid = kind === 'hair_side_braid';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424, ry: 0.346, rz: 0.388, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.34, backRimY: 0.20,
      }),
      main,
    );
    if (isSideTail) {
      addFullCurvedBangs(parent, main, dark, 0.39, true);
      // Iconic ahoge top curl + playful tied high side ponytail
      addHairMesh(
        parent,
        getSculptedSpikeGeo([[0, 0.66, 0.06], [-0.14, 0.78, 0.06], [-0.28, 0.74, 0.04]], 0.045, 0.035, 0.004),
        main,
      );
      const tailGroup = new THREE.Group();
      tailGroup.position.set(0.32, 0.62, -0.16);
      tailGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.02, 8, 18), accent));
      addHairMesh(
        tailGroup,
        getSculptedRibbonLockGeo([[0, 0, 0], [0.18, 0.06, -0.12], [0.28, -0.18, -0.18]], 0.10, 0.13, 0.02, 0.08, 0.09, 0.015),
        main,
      );
      parent.add(tailGroup);
      livingParts.earRight = tailGroup;
    } else if (isSideBraid) {
      addFullCurvedBangs(parent, main, dark, 0.41, false);
      addHairMesh(
        parent,
        getCurvedBraidGeo(
          [[-0.24, 0.42, -0.26], [-0.36, 0.22, -0.05], [-0.36, 0.02, 0.16], [-0.30, -0.16, 0.22]],
          0.075, 0.036, 12,
        ),
        main,
      );
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.016, 8, 16), accent);
      tie.position.set(-0.31, -0.12, 0.21);
      tie.rotation.x = Math.PI / 2;
      parent.add(tie);
    } else {
      // Sleek high ponytail flowing dynamically down the back
      addFullCurvedBangs(parent, main, dark, 0.40, true);
      addCurvedSideLocks(parent, dark, dark, 0.21, 0.0, 0.21);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 10, 20), accent);
      tie.position.set(0, 0.62, -0.34);
      tie.rotation.x = 0.5;
      parent.add(tie);
      const tailGroup = new THREE.Group();
      tailGroup.position.set(0, 0.62, -0.35);
      addHairMesh(
        tailGroup,
        getSculptedRibbonLockGeo([[0, 0, 0], [0, -0.08, -0.18], [0, -0.38, -0.22], [0, -0.68, -0.14]], 0.15, 0.22, 0.03, 0.12, 0.13, 0.02),
        main,
      );
      addHairMesh(
        tailGroup,
        getSculptedRibbonLockGeo([[0, 0, 0], [0.06, -0.12, -0.16], [0.08, -0.44, -0.18]], 0.11, 0.15, 0.025, 0.09, 0.09, 0.015),
        dark,
      );
      parent.add(tailGroup);
      livingParts.earLeft = tailGroup;
    }
  } else if (kind === 'hair_fantasy' || kind === 'hair_anime_odango' || kind === 'hair_drill_twintails') {
    const isOdango = kind === 'hair_anime_odango';
    const isDrill = kind === 'hair_drill_twintails';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424, ry: 0.348, rz: 0.388, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.33, backRimY: 0.18,
      }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.20);
    if (isOdango) {
      addHairMesh(
        parent,
        getSculptedSpikeGeo([[0, 0.56, 0.35], [0.02, 0.47, 0.375], [0, 0.41, 0.365]], 0.045, 0.035, 0.005),
        main,
      );
    }
    addCurvedSideLocks(parent, dark, dark, 0.16, 0.01, 0.23);

    const buildTail = (side: -1 | 1) => {
      const g = new THREE.Group();
      const baseX = isOdango ? side * 0.34 : side * 0.41;
      const baseY = isOdango ? 0.66 : 0.50;
      const baseZ = isOdango ? -0.05 : -0.06;
      g.position.set(baseX, baseY, baseZ);

      if (isOdango) {
        addHairMesh(g, getSwirledBunGeo(0.135, 0.125, 0.135, 0.014), main, 0, 0.05, 0);
      }
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.024, 10, 20), accent);
      tie.rotation.set(Math.PI / 2, side * 0.35, 0);
      tie.position.set(0, isOdango ? -0.03 : 0, 0);
      g.add(tie);

      if (isDrill) {
        addHairMesh(g, getSpiralDrillGeo(0.56, 0.072, 0.014, 0.060, 3.6), main, side * 0.06, -0.02, 0);
      } else {
        const len = isOdango ? 0.62 : 0.48;
        addHairMesh(
          g,
          getSculptedRibbonLockGeo(
            [[0, 0, 0], [side * 0.13, -len * 0.32, -0.04], [side * 0.18, -len * 0.72, 0.02], [side * 0.11, -len, -0.04]],
            0.14, 0.19, 0.028, 0.10, 0.11, 0.02, 0.22,
          ),
          main,
        );
        addHairMesh(
          g,
          getSculptedRibbonLockGeo(
            [[0, -0.02, 0.03], [side * 0.09, -len * 0.38, 0.04], [side * 0.11, -len * 0.82, 0.02]],
            0.10, 0.13, 0.022, 0.08, 0.085, 0.016, 0.2,
          ),
          dark,
        );
      }
      parent.add(g);
      return g;
    };
    livingParts.earLeft = buildTail(-1);
    livingParts.earRight = buildTail(1);

  // =========================================================================
  // 6. HEADPHONES / HEADBAND / BANDANA / NEON VISOR / NEKO TUFTS
  // =========================================================================
  } else if (kind === 'hair_headphones_sport' || kind === 'hair_futuristic_neon') {
    const isNeon = kind === 'hair_futuristic_neon';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.422, ry: 0.346, rz: 0.386, baseY: 0.36, frontRimY: 0.50, sideRimY: 0.33, backRimY: 0.18,
      }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.19);
    addCurvedSideLocks(parent, dark, dark, 0.21, 0.0, 0.21);

    // Sculpted curved overhead headphone arch (TubeGeometry!) + cylindrical padded earcups
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.34, -0.02),
      new THREE.Vector3(-0.46, 0.58, -0.02),
      new THREE.Vector3(-0.24, 0.71, -0.02),
      new THREE.Vector3(0, 0.73, -0.02),
      new THREE.Vector3(0.24, 0.71, -0.02),
      new THREE.Vector3(0.46, 0.58, -0.02),
      new THREE.Vector3(0.46, 0.34, -0.02),
    ]);
    const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.032, 10, false), trim);
    archMesh.castShadow = true;
    parent.add(archMesh);

    ([-1, 1] as const).forEach((side) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.09, 20), trim);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.46, 0.30, -0.02);
      cup.castShadow = true;
      parent.add(cup);

      const pad = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.026, 10, 20), dark);
      pad.rotation.y = Math.PI / 2;
      pad.position.set(side * 0.425, 0.30, -0.02);
      parent.add(pad);

      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.096, 16), accent);
      core.rotation.z = Math.PI / 2;
      core.position.set(side * 0.468, 0.30, -0.02);
      parent.add(core);
    });

    if (!isNeon) {
      addHairMesh(parent, getWrappedBandGeo(0.426, 0.39, 0.075, 0.022), trim, 0, 0.525, 0);
    } else {
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo([[-0.18, 0.62, 0.24], [-0.04, 0.54, 0.36], [0.06, 0.42, 0.37]], 0.085, 0.09, 0.02, 0.045, 0.05, 0.015),
        accent,
      );
    }
  } else if (kind === 'hair_headband' || kind === 'hair_bandana') {
    const isBandana = kind === 'hair_bandana';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.422, ry: 0.346, rz: 0.386, baseY: 0.36, frontRimY: 0.50, sideRimY: 0.33, backRimY: 0.18,
      }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.19);
    addCurvedSideLocks(parent, dark, dark, 0.21, 0.0, 0.21);
    addHairMesh(parent, getWrappedBandGeo(0.432, 0.396, 0.095, 0.026), isBandana ? accent : trim, 0, 0.535, 0);
    addHairMesh(parent, getWrappedBandGeo(0.436, 0.400, 0.032, 0.028), isBandana ? trim : accent, 0, 0.535, 0);
    if (isBandana) {
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo([[-0.42, 0.53, -0.04], [-0.50, 0.46, -0.08], [-0.52, 0.36, -0.10]], 0.09, 0.10, 0.02, 0.035, 0.03, 0.01),
        accent,
      );
      addHairMesh(
        parent,
        getSculptedRibbonLockGeo([[-0.42, 0.52, -0.08], [-0.48, 0.42, -0.14], [-0.46, 0.34, -0.18]], 0.08, 0.085, 0.018, 0.03, 0.025, 0.01),
        accent,
      );
    }
  } else if (kind === 'hair_neko_tufts') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424, ry: 0.346, rz: 0.388, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.32, backRimY: 0.18,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.395, true);
    addCurvedSideLocks(parent, dark, dark, 0.18, 0.01, 0.22);
    // Cute sculpted cat-ear hair peaks sprouting cleanly from crown
    ([-1, 1] as const).forEach((side) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [[side * 0.21, 0.59, 0.06], [side * 0.30, 0.72, 0.04], [side * 0.35, 0.84, 0.01]],
          0.11, 0.09, 0.008, 3,
        ),
        main,
      );
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [[side * 0.22, 0.60, 0.10], [side * 0.29, 0.70, 0.08], [side * 0.33, 0.78, 0.06]],
          0.065, 0.045, 0.005, 3,
        ),
        dark,
      );
    });

  // =========================================================================
  // 7. ICONIC ANIME SILHOUETTES (SCULPTED CURVED LOCKS & SPIKES)
  // =========================================================================
  } else if (kind === 'hair_anime_naruto' || kind === 'hair_ahoge_twin_sprouts') {
    const isAhoge = kind === 'hair_ahoge_twin_sprouts';
    addHairMesh(parent, getSculptedUndercutGeo(0.37, 0.28), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424, ry: 0.348, rz: 0.388, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.36, backRimY: 0.25,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.385, true);
    addCurvedSideLocks(parent, main, main, 0.22, 0.02, 0.24);

    if (isAhoge) {
      addHairMesh(
        parent,
        getSculptedSpikeGeo([[0, 0.65, 0.04], [-0.10, 0.79, 0.06], [-0.22, 0.84, 0.10]], 0.045, 0.035, 0.004),
        main,
      );
      addHairMesh(
        parent,
        getSculptedSpikeGeo([[0.04, 0.65, 0.02], [0.14, 0.76, -0.02], [0.24, 0.79, -0.06]], 0.04, 0.032, 0.004),
        dark,
      );
      addFlowingBackLocks(parent, main, dark, 0.14, 0.04, 0.3);
    } else {
      const radial: [number, number, number, number, number, number][] = [
        [0, 0.65, 0.05, 0, 0.86, 0.08],
        [-0.20, 0.63, 0.10, -0.34, 0.81, 0.16],
        [0.20, 0.63, 0.10, 0.34, 0.81, 0.16],
        [-0.36, 0.56, 0.05, -0.52, 0.69, 0.08],
        [0.36, 0.56, 0.05, 0.52, 0.69, 0.08],
        [-0.22, 0.62, -0.18, -0.35, 0.75, -0.34],
        [0.22, 0.62, -0.18, 0.35, 0.75, -0.34],
        [0, 0.62, -0.25, 0, 0.73, -0.44],
        [-0.25, 0.44, -0.32, -0.38, 0.48, -0.49],
        [0.25, 0.44, -0.32, 0.38, 0.48, -0.49],
      ];
      radial.forEach(([x0, y0, z0, x1, y1, z1], idx) => {
        addHairMesh(
          parent,
          getSculptedSpikeGeo([[x0, y0, z0], [(x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.02, (z0 + z1) * 0.5], [x1, y1, z1]], 0.082, 0.070, 0.005),
          idx % 2 === 0 ? main : dark,
        );
      });
    }
  } else if (kind === 'hair_anime_sasuke') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.422, ry: 0.346, rz: 0.388, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.35, backRimY: 0.24,
      }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.22);
    // Long dramatic inward-sweeping jaw locks
    addMirroredRibbonPair(
      parent,
      [[0.36, 0.49, 0.22], [0.39, 0.30, 0.30], [0.32, 0.11, 0.31]],
      0.115, 0.11, 0.018, 0.055, 0.055, 0.014, main, main, 0.25,
    );
    // Iconic fanned-back ducktail spikes
    const duck: [number, number, number, number, number, number][] = [
      [0, 0.58, -0.30, 0, 0.72, -0.58],
      [-0.16, 0.55, -0.30, -0.28, 0.67, -0.55],
      [0.16, 0.55, -0.30, 0.28, 0.67, -0.55],
      [-0.30, 0.48, -0.28, -0.45, 0.56, -0.50],
      [0.30, 0.48, -0.28, 0.45, 0.56, -0.50],
      [0, 0.44, -0.34, 0, 0.52, -0.58],
      [-0.16, 0.42, -0.33, -0.26, 0.46, -0.52],
      [0.16, 0.42, -0.33, 0.26, 0.46, -0.52],
    ];
    duck.forEach(([x0, y0, z0, x1, y1, z1], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo([[x0, y0, z0], [(x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.02, (z0 + z1) * 0.5], [x1, y1, z1]], 0.095, 0.076, 0.006),
        idx % 2 === 0 ? main : dark,
      );
    });
  } else if (kind === 'hair_anime_goku' || kind === 'hair_anime_emospike' || kind === 'hair_yugi_starburst') {
    const isYugi = kind === 'hair_yugi_starburst';
    const isEmo = kind === 'hair_anime_emospike';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.424, ry: 0.348, rz: 0.388, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.35, backRimY: 0.22,
      }),
      main,
    );
    // Bold signature front bangs
    if (isYugi) {
      // Tri-color bold front spikes (accent gold)
      [-0.22, -0.07, 0.08, 0.22].forEach((bx) => {
        addHairMesh(
          parent,
          getSculptedSpikeGeo([[bx * 0.8, 0.58, 0.33], [bx, 0.49, 0.38], [bx * 1.1, 0.37, 0.35]], 0.068, 0.045, 0.004),
          accent,
        );
      });
    } else {
      [
        [-0.19, 0.57, 0.33, -0.22, 0.36, 0.36],
        [0.02, 0.58, 0.34, 0.06, 0.37, 0.36],
        [0.20, 0.57, 0.33, 0.25, 0.38, 0.35],
      ].forEach(([x0, y0, z0, x1, y1, z1], idx) => {
        addHairMesh(
          parent,
          getSculptedSpikeGeo([[x0, y0, z0], [(x0 + x1) * 0.5, 0.49, 0.382], [x1, y1, z1]], 0.068, 0.046, 0.004),
          idx % 2 === 0 ? main : dark,
        );
      });
    }
    addCurvedSideLocks(parent, dark, dark, 0.21, 0.02, 0.21);

    // Massive asymmetric Saiyan / Starburst curved wing spikes
    const wings: [number, number, number, number, number, number, number][] = isEmo
      ? [
          [0.34, 0.56, 0.02, 0.64, 0.68, -0.02, 0.11],
          [0.36, 0.46, -0.02, 0.66, 0.52, -0.06, 0.10],
          [0.34, 0.38, -0.06, 0.58, 0.38, -0.10, 0.09],
          [-0.32, 0.58, 0.02, -0.46, 0.68, -0.04, 0.09],
          [0.0, 0.64, -0.06, 0.08, 0.78, -0.16, 0.10],
        ]
      : [
          [0.34, 0.60, 0.02, 0.66, 0.80, -0.02, 0.115],
          [0.38, 0.52, 0.0, 0.74, 0.62, -0.04, 0.12],
          [0.36, 0.43, -0.04, 0.66, 0.43, -0.08, 0.105],
          [0.30, 0.36, -0.12, 0.54, 0.32, -0.18, 0.095],
          [-0.34, 0.60, 0.02, -0.62, 0.78, -0.02, 0.11],
          [-0.37, 0.50, 0.0, -0.68, 0.57, -0.05, 0.11],
          [-0.34, 0.40, -0.06, -0.58, 0.38, -0.12, 0.095],
          [-0.08, 0.66, -0.04, -0.14, 0.90, -0.12, 0.11],
          [0.12, 0.66, -0.04, 0.22, 0.90, -0.12, 0.11],
          [0.0, 0.58, -0.26, 0.04, 0.70, -0.48, 0.11],
        ];
    wings.forEach(([x0, y0, z0, x1, y1, z1, rBase], idx) => {
      const matChoice = isYugi && idx % 3 === 1 ? trim : idx % 2 === 0 ? main : dark;
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [[x0, y0, z0], [(x0 + x1) * 0.52, (y0 + y1) * 0.52 + 0.02, (z0 + z1) * 0.5], [x1, y1, z1]],
          rBase, rBase * 0.78, 0.006, 4,
        ),
        matChoice,
      );
    });
  } else if (kind === 'hair_anime_vegeta') {
    addHairMesh(parent, getSculptedUndercutGeo(0.38, 0.28), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.418, ry: 0.34, rz: 0.384, baseY: 0.36, frontRimY: 0.525, sideRimY: 0.40, backRimY: 0.26, widowPeak: 1.15,
      }),
      main,
    );
    // Tall sculptural royal flame crest swept upward
    const flames: [number, number, number, number, number, number, number][] = [
      [0, 0.62, -0.02, 0, 1.02, -0.08, 0.145],
      [-0.14, 0.60, 0.01, -0.22, 0.94, -0.04, 0.11],
      [0.14, 0.60, 0.01, 0.22, 0.94, -0.04, 0.11],
      [-0.24, 0.56, -0.04, -0.35, 0.82, -0.10, 0.095],
      [0.24, 0.56, -0.04, 0.35, 0.82, -0.10, 0.095],
      [0, 0.58, -0.18, 0, 0.90, -0.28, 0.125],
    ];
    flames.forEach(([x0, y0, z0, x1, y1, z1, rB], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo([[x0, y0, z0], [(x0 + x1) * 0.5, (y0 + y1) * 0.52, (z0 + z1) * 0.5], [x1, y1, z1]], rB, rB * 0.82, 0.008, 4),
        idx % 2 === 0 ? main : dark,
      );
    });
    addMirroredRibbonPair(
      parent,
      [[0.38, 0.44, 0.16], [0.40, 0.32, 0.19], [0.38, 0.21, 0.21]],
      0.085, 0.075, 0.015, 0.04, 0.036, 0.012, dark, dark,
    );
  } else if (kind === 'hair_anime_gojo' || kind === 'hair_anime_deku') {
    const isDeku = kind === 'hair_anime_deku';
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.43, ry: 0.355, rz: 0.394, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.34, backRimY: 0.20,
        curlBumps: isDeku ? 0.016 : 0.008,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.37, true);
    addCurvedSideLocks(parent, dark, dark, 0.20, 0.02, 0.22);

    const spikes: [number, number, number, number, number, number][] = [
      [0, 0.64, 0.08, 0.04, 0.82, 0.10],
      [-0.18, 0.62, 0.12, -0.28, 0.78, 0.18],
      [0.18, 0.62, 0.12, 0.28, 0.78, 0.18],
      [-0.33, 0.56, 0.04, -0.48, 0.68, 0.06],
      [0.33, 0.56, 0.04, 0.48, 0.68, 0.06],
      [-0.20, 0.62, -0.14, -0.32, 0.77, -0.28],
      [0.20, 0.62, -0.14, 0.32, 0.77, -0.28],
      [0, 0.62, -0.20, 0, 0.78, -0.36],
    ];
    spikes.forEach(([x0, y0, z0, x1, y1, z1], idx) => {
      addHairMesh(
        parent,
        getSculptedSpikeGeo(
          [[x0, y0, z0], [(x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.03, (z0 + z1) * 0.5], [x1, y1, z1]],
          isDeku ? 0.10 : 0.085, isDeku ? 0.09 : 0.072, isDeku ? 0.018 : 0.005, 4,
        ),
        idx % 2 === 0 ? main : dark,
      );
    });
  } else if (kind === 'hair_anime_hime') {
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.428, ry: 0.35, rz: 0.392, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.26, backRimY: 0.10,
      }),
      main,
    );
    addFullCurvedBangs(parent, main, dark, 0.405, false);
    // Crisp cheek-cut hime side locks
    addMirroredRibbonPair(
      parent,
      [[0.37, 0.50, 0.21], [0.405, 0.33, 0.24], [0.395, 0.14, 0.24]],
      0.12, 0.125, 0.085, 0.058, 0.062, 0.038, main, main, 0.28,
    );
    // Cute curved ribbon clip on left temple
    addHairMesh(
      parent,
      getSculptedRibbonLockGeo([[-0.35, 0.54, 0.33], [-0.28, 0.55, 0.375], [-0.21, 0.56, 0.365]], 0.052, 0.058, 0.052, 0.025, 0.028, 0.025, 0.1),
      accent,
    );
    addFlowingBackLocks(parent, main, dark, -0.28, 0.02, 0);
  } else if (kind === 'hair_anime_levi') {
    addHairMesh(parent, getSculptedUndercutGeo(0.36, 0.28), dark);
    addHairMesh(
      parent,
      getSculptedHairCapGeo({
        rx: 0.42, ry: 0.344, rz: 0.386, baseY: 0.36, frontRimY: 0.495, sideRimY: 0.39, backRimY: 0.28, partDepth: 0.022,
      }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.22);
    addMirroredRibbonPair(
      parent,
      [[0.36, 0.49, 0.20], [0.405, 0.41, 0.22], [0.395, 0.33, 0.20]],
      0.11, 0.11, 0.03, 0.05, 0.05, 0.015, main, main,
    );
  } else {
    // Fallback sculpted medium hair
    addHairMesh(
      parent,
      getSculptedHairCapGeo({ rx: 0.424, ry: 0.348, rz: 0.388, baseY: 0.36 }),
      main,
    );
    addCurvedCurtainBangs(parent, main, dark, 0.19);
    addCurvedSideLocks(parent, dark, dark, 0.20, 0.0, 0.21);
  }
}
