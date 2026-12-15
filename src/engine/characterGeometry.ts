import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BASE_PROPORTIONS,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_TRANSFORM,
} from '@/src/assets/characters/catalog';
import {
  cloneCustomHeadForRig,
  DEFAULT_CUSTOM_HEAD_ID,
} from '@/src/engine/customHeadGlb';
import { cloneCustomHairForRig } from '@/src/engine/customHairGlb';
import {
  createHairBumpTexture,
  createHairStrandTexture,
  createPatternTexture,
  createShirtSideTexture,
  DynamicFaceTexture,
} from '@/src/engine/proceduralTextures';
import {
  CharacterConfig,
  ColorConfig,
  ModularAsset,
  StudioStats,
  TransformConfig,
} from '@/src/types/character';
import {
  buildClassicGlassesGeometry,
  buildExtraBottomLegDetails,
  buildExtraBottomPelvisDetails,
  buildExtraGlassesGeometry,
  buildExtraTopDetails,
  hasContrastSleeves,
  isHakamaBottom,
  isShortSleeveTop,
  isShortsBottom,
  isSleevelessTop,
  WearableGeoHelpers,
} from '@/src/engine/wearableGeometry';

export interface CharacterRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  basePelvisY: number;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  headGroup: THREE.Group;
  armLeftPivot: THREE.Group;
  armRightPivot: THREE.Group;
  elbowLeftPivot: THREE.Group;
  elbowRightPivot: THREE.Group;
  legLeftPivot: THREE.Group;
  legRightPivot: THREE.Group;
  kneeLeftPivot: THREE.Group;
  kneeRightPivot: THREE.Group;
  carrySocket: THREE.Group;
  companionSocket: THREE.Group;
  groundFxSocket: THREE.Group;
  expressionSocket: THREE.Group;
  livingParts: {
    earLeft?: THREE.Object3D;
    earRight?: THREE.Object3D;
    antenna?: THREE.Object3D;
    backpack?: THREE.Object3D;
    scarfTail?: THREE.Object3D;
    wingLeft?: THREE.Object3D;
    wingRight?: THREE.Object3D;
    companion?: THREE.Object3D;
    robotPropeller?: THREE.Object3D;
    critter?: THREE.Object3D;
    motes?: THREE.Object3D;
    auraRing?: THREE.Object3D;
    longSkirt?: THREE.Object3D;
  };
  faceTexture: DynamicFaceTexture;
  isMech: boolean;
  stats: StudioStats;
  dispose: () => void;
}

// Geometry cache for low-poly reuse & fast updates
const roundedBoxCache = new Map<string, RoundedBoxGeometry>();
function getRoundedBox(w: number, h: number, d: number, r = 0.04, seg = 2): RoundedBoxGeometry {
  const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${seg}`;
  let g = roundedBoxCache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
    roundedBoxCache.set(key, g);
  }
  return g;
}

let chunkyShoeUpperGeoCache: THREE.BufferGeometry | null = null;
function getChunkyShoeUpperGeo(): THREE.BufferGeometry {
  if (!chunkyShoeUpperGeoCache) {
    // Side profile in (z, y) extruded along X and rotated -90 deg around Y so +x2d -> +z
    const shape = new THREE.Shape();
    shape.moveTo(-0.130, -0.032);
    shape.lineTo(0.188, -0.032);
    shape.lineTo(0.188, 0.034);
    shape.lineTo(0.105, 0.078);
    shape.lineTo(-0.130, 0.078);
    shape.closePath();

    const bevelSize = 0.014;
    const bevelThickness = 0.014;
    const totalW = 0.272;
    const depth = totalW - bevelThickness * 2;

    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness,
      bevelSize,
      bevelSegments: 1,
      curveSegments: 4,
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();

    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    if (uv) {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        uv.setXY(i, (pz + 0.15) / 0.36 + px * 0.35, (py + 0.05) / 0.14);
      }
      uv.needsUpdate = true;
    }

    chunkyShoeUpperGeoCache = g;
  }
  return chunkyShoeUpperGeoCache;
}

let chamferedToeCapGeoCache: THREE.BufferGeometry | null = null;
function getChamferedToeCapGeo(): THREE.BufferGeometry {
  if (!chamferedToeCapGeoCache) {
    // Side profile in (z, y) with a bold 45-degree chamfer on the top-front edge
    const shape = new THREE.Shape();
    shape.moveTo(0.180, -0.033);
    shape.lineTo(0.262, -0.033);
    shape.lineTo(0.262, -0.002);
    shape.lineTo(0.220, 0.036);
    shape.lineTo(0.180, 0.036);
    shape.closePath();

    const bevelSize = 0.012;
    const bevelThickness = 0.012;
    const totalW = 0.264;
    const depth = totalW - bevelThickness * 2;

    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness,
      bevelSize,
      bevelSegments: 1,
      curveSegments: 4,
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    chamferedToeCapGeoCache = g;
  }
  return chamferedToeCapGeoCache;
}

const flareBoxCache = new Map<string, THREE.BufferGeometry>();
function getAsymmetricFlareBoxGeo(
  topW: number,
  bottomW: number,
  h: number,
  topD: number,
  bottomD: number,
  r = 0.024,
  side: -1 | 0 | 1 = 0,
  roundEnds: 'both' | 'top' | 'bottom' = 'both',
): THREE.BufferGeometry {
  const key = `flare_${topW.toFixed(3)}_${bottomW.toFixed(3)}_${h.toFixed(3)}_${topD.toFixed(3)}_${bottomD.toFixed(3)}_${r.toFixed(3)}_${side}_${roundEnds}`;
  let g = flareBoxCache.get(key);
  if (!g) {
    const seg = 8;
    g = new THREE.BoxGeometry(1, h, 1, seg, 6, seg);
    const pos = g.attributes.position;
    const avgW = (topW + bottomW) / 2;
    const hh = h / 2;

    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i);
      let y = pos.getY(i);
      const uz = pos.getZ(i);

      const t = THREE.MathUtils.clamp((hh - y) / h, 0, 1);
      const curW = THREE.MathUtils.lerp(topW, bottomW, t);
      const curD = THREE.MathUtils.lerp(topD, bottomD, t);

      let x = ux * curW;
      let z = uz * curD;

      const clampedR = Math.min(r, curW * 0.42, h * 0.42, curD * 0.42);
      const cx = curW / 2 - clampedR;
      const cyTop = roundEnds === 'bottom' ? hh : hh - clampedR;
      const cyBot = roundEnds === 'top' ? -hh : -hh + clampedR;
      const cz = curD / 2 - clampedR;

      const qx = THREE.MathUtils.clamp(x, -cx, cx);
      const qy = THREE.MathUtils.clamp(y, cyBot, cyTop);
      const qz = THREE.MathUtils.clamp(z, -cz, cz);
      const dx = x - qx;
      const dy = y - qy;
      const dz = z - qz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-6) {
        x = qx + (dx / len) * clampedR;
        y = qy + (dy / len) * clampedR;
        z = qz + (dz / len) * clampedR;
      }

      if (side === -1) {
        x += (avgW - curW) / 2;
      } else if (side === 1) {
        x -= (avgW - curW) / 2;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();

    const nAttr = g.attributes.normal;
    const normalSum = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const ny = nAttr.getY(i);
      const isFlatBottomCap = roundEnds === 'top' && py < -hh + 1e-4 && ny < -0.95;
      const isFlatTopCap = roundEnds === 'bottom' && py > hh - 1e-4 && ny > 0.95;
      if (isFlatBottomCap || isFlatTopCap) continue;

      const k = `${pos.getX(i).toFixed(4)}_${py.toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      let acc = normalSum.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        normalSum.set(k, acc);
      }
      acc.x += nAttr.getX(i);
      acc.y += ny;
      acc.z += nAttr.getZ(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const ny = nAttr.getY(i);
      const isFlatBottomCap = roundEnds === 'top' && py < -hh + 1e-4 && ny < -0.95;
      const isFlatTopCap = roundEnds === 'bottom' && py > hh - 1e-4 && ny > 0.95;
      if (isFlatBottomCap || isFlatTopCap) continue;

      const k = `${pos.getX(i).toFixed(4)}_${py.toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      const avg = normalSum.get(k);
      if (avg) {
        const nLen = avg.length() || 1;
        nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
      }
    }
    nAttr.needsUpdate = true;

    flareBoxCache.set(key, g);
  }
  return g;
}

const shoulderSleeveCache = new Map<string, THREE.BufferGeometry>();
function getShoulderSleeveGeo(
  w: number,
  h: number,
  d: number,
  topR = 0.068,
  botR = 0.022,
): THREE.BufferGeometry {
  const key = `sleeve_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${topR.toFixed(3)}_${botR.toFixed(3)}`;
  let g = shoulderSleeveCache.get(key);
  if (!g) {
    const seg = 8;
    g = new THREE.BoxGeometry(w, h, d, seg, 10, seg);
    const pos = g.attributes.position;
    const hw = w / 2;
    const hh = h / 2;
    const hd = d / 2;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const tTop = THREE.MathUtils.clamp((y + hh) / h, 0, 1);
      const r = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(botR, topR, Math.pow(tTop, 1.35)),
        0.008,
        Math.min(hw * 0.65, hh * 0.45, hd * 0.65),
      );
      const cx = hw - r;
      const cy = hh - r;
      const cz = hd - r;

      const qx = THREE.MathUtils.clamp(x, -cx, cx);
      const qy = THREE.MathUtils.clamp(y, -cy, cy);
      const qz = THREE.MathUtils.clamp(z, -cz, cz);
      const dx = x - qx;
      const dy = y - qy;
      const dz = z - qz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-6) {
        x = qx + (dx / len) * r;
        y = qy + (dy / len) * r;
        z = qz + (dz / len) * r;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();

    const nAttr = g.attributes.normal;
    const normalSum = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      let acc = normalSum.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        normalSum.set(k, acc);
      }
      acc.x += nAttr.getX(i);
      acc.y += nAttr.getY(i);
      acc.z += nAttr.getZ(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      const avg = normalSum.get(k)!;
      const nLen = avg.length() || 1;
      nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
    }
    nAttr.needsUpdate = true;

    shoulderSleeveCache.set(key, g);
  }
  return g;
}

const openJacketCache = new Map<string, THREE.BufferGeometry>();
function getOpenJacketShellGeo(
  innerW: number,
  depth: number,
  backZ: number,
  frontZ: number,
  gapW: number,
  bevelS = 0.016,
  bevelT = 0.016,
): THREE.BufferGeometry {
  const key = `jacket_${innerW.toFixed(3)}_${depth.toFixed(3)}_${backZ.toFixed(3)}_${frontZ.toFixed(3)}_${gapW.toFixed(3)}_${bevelS.toFixed(3)}_${bevelT.toFixed(3)}`;
  let g = openJacketCache.get(key);
  if (!g) {
    const hw = innerW / 2;
    const gapHw = gapW / 2;
    const syFront = -frontZ;
    const syBack = -backZ;
    const syChest = -0.02;

    const shape = new THREE.Shape();
    shape.moveTo(-gapHw, syFront);
    shape.lineTo(-gapHw, syChest);
    shape.lineTo(gapHw, syChest);
    shape.lineTo(gapHw, syFront);
    shape.lineTo(hw, syFront);
    shape.lineTo(hw, syBack);
    shape.lineTo(-hw, syBack);
    shape.lineTo(-hw, syFront);
    shape.closePath();

    g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevelT,
      bevelSize: bevelS,
      bevelSegments: 2,
      curveSegments: 4,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, bevelT, 0);
    g.computeVertexNormals();
    openJacketCache.set(key, g);
  }
  return g;
}

const pelvisGeoCache = new Map<string, THREE.BufferGeometry>();
function getBluntTrianglePelvisGeo(
  topW: number,
  cornerW: number,
  crotchFlatW: number,
  sideH: number,
  dropH: number,
  topD: number,
  botD: number,
  r = 0.018,
  leftX = 0,
  leftZ = 0,
  rightX = 0,
  rightZ = 0,
): THREE.BufferGeometry {
  const key = `pelvis_v3_${topW.toFixed(3)}_${cornerW.toFixed(3)}_${crotchFlatW.toFixed(3)}_${sideH.toFixed(3)}_${dropH.toFixed(3)}_${topD.toFixed(3)}_${botD.toFixed(3)}_${r.toFixed(3)}_${leftX.toFixed(2)}_${leftZ.toFixed(2)}_${rightX.toFixed(2)}_${rightZ.toFixed(2)}`;
  let g = pelvisGeoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(1, 1, 1, 18, 8, 12);
    const pos = g.attributes.position;
    const hh = sideH / 2;
    const flatHalf = THREE.MathUtils.clamp(crotchFlatW / (cornerW || 1), 0.1, 0.45);

    const lFracX = Math.min(0.92, (Math.max(0, leftX) * 0.066) / 0.29);
    const lFracZ = Math.min(0.96, (Math.max(0, leftZ) * 0.043) / 0.18);
    const rFracX = Math.min(0.92, (Math.max(0, rightX) * 0.066) / 0.29);
    const rFracZ = Math.min(0.96, (Math.max(0, rightZ) * 0.043) / 0.18);

    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i);
      const uy = pos.getY(i);
      const uz = pos.getZ(i);

      const ny = uy + 0.5; // 0 at bottom, 1 at top
      const ax = Math.min(1, Math.abs(ux * 2));
      const curW = THREE.MathUtils.lerp(cornerW, topW, ny);
      const curD = THREE.MathUtils.lerp(botD, topD, ny);

      let x = ux * curW;
      let z = uz * curD;

      const tSlope = ax <= flatHalf ? 0 : (ax - flatHalf) / (1 - flatHalf);
      const yBot = -hh - dropH * (1 - tSlope);
      const yTop = hh;
      let y = THREE.MathUtils.lerp(yBot, yTop, ny);

      const clampedR = Math.min(r, curW * 0.18, curD * 0.25, sideH * 0.35);
      const cx = curW / 2 - clampedR;
      const cz = curD / 2 - clampedR;
      const qx = THREE.MathUtils.clamp(x, -cx, cx);
      const qz = THREE.MathUtils.clamp(z, -cz, cz);
      const qy = THREE.MathUtils.clamp(y, yBot + clampedR * 0.7, yTop - clampedR * 0.7);
      const dx = x - qx;
      const dy = y - qy;
      const dz = z - qz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-6) {
        x = qx + (dx / len) * clampedR;
        y = qy + (dy / len) * (clampedR * 0.7);
        z = qz + (dz / len) * clampedR;
      }

      // Mirror torso left & right chamfers onto both front and back of pelvis/hips
      const hwCur = curW / 2;
      const hdCur = curD / 2;
      if ((lFracX > 0.002 || lFracZ > 0.002) && x <= 0) {
        const lDx = lFracX * hwCur;
        const lDz = lFracZ * hdCur;
        const effDx = lDx > 0.0005 ? Math.max(0.012, lDx) : 0.024;
        const effDz = lDz > 0.0005 ? Math.max(0.012, lDz) : 0.024;
        const distX = Math.max(0, hwCur + x);
        const distZ = z >= 0 ? Math.max(0, hdCur - z) : Math.max(0, hdCur + z);
        const s = distX / effDx + distZ / effDz;
        if (s < 1) {
          const denom = (lDx > 0.0005 ? lDx / effDx : 0) + (lDz > 0.0005 ? lDz / effDz : 0);
          if (denom > 1e-5) {
            const t = (1 - s) / denom;
            if (lDx > 0.0005) x += t * lDx;
            if (lDz > 0.0005) z += (z >= 0 ? -1 : 1) * t * lDz;
          }
        }
      }
      if ((rFracX > 0.002 || rFracZ > 0.002) && x > 0) {
        const rDx = rFracX * hwCur;
        const rDz = rFracZ * hdCur;
        const effDx = rDx > 0.0005 ? Math.max(0.012, rDx) : 0.024;
        const effDz = rDz > 0.0005 ? Math.max(0.012, rDz) : 0.024;
        const distX = Math.max(0, hwCur - x);
        const distZ = z >= 0 ? Math.max(0, hdCur - z) : Math.max(0, hdCur + z);
        const s = distX / effDx + distZ / effDz;
        if (s < 1) {
          const denom = (rDx > 0.0005 ? rDx / effDx : 0) + (rDz > 0.0005 ? rDz / effDz : 0);
          if (denom > 1e-5) {
            const t = (1 - s) / denom;
            if (rDx > 0.0005) x -= t * rDx;
            if (rDz > 0.0005) z += (z >= 0 ? -1 : 1) * t * rDz;
          }
        }
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();

    const nAttr = g.attributes.normal;
    const normalSum = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      let acc = normalSum.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        normalSum.set(k, acc);
      }
      acc.x += nAttr.getX(i);
      acc.y += nAttr.getY(i);
      acc.z += nAttr.getZ(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      const avg = normalSum.get(k)!;
      const nLen = avg.length() || 1;
      nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
    }
    nAttr.needsUpdate = true;
    pelvisGeoCache.set(key, g);
  }
  return g;
}

const collarTorusCache = new Map<string, THREE.TorusGeometry>();
function getCollarTorus(radius: number, tube: number, radialSeg = 10, tubularSeg = 24): THREE.TorusGeometry {
  const key = `${radius.toFixed(3)}_${tube.toFixed(3)}_${radialSeg}_${tubularSeg}`;
  let g = collarTorusCache.get(key);
  if (!g) {
    g = new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg);
    collarTorusCache.set(key, g);
  }
  return g;
}

const hairGeoCache = new Map<string, THREE.BufferGeometry>();

function getDomedHairCapGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `hair_cap_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
  let g = hairGeoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d, 10, 6, 10);
    const pos = g.attributes.position;
    const hw = w / 2;
    const hh = h / 2;
    const hd = d / 2;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const ny = y / hh; // -1..1
      const nx = x / hw;
      const nz = z / hd;
      const rad2 = Math.min(1, nx * nx * 0.55 + nz * nz * 0.55);
      if (ny > -0.2) {
        const t = (ny + 0.2) / 1.2;
        const domeShrink = 1 - Math.pow(t, 1.5) * 0.16;
        x *= domeShrink;
        z *= domeShrink;
        y += Math.pow(t, 1.1) * (1 - rad2 * 0.85) * (h * 0.22);
      }
      // Softly round side corners
      const rEdge = 0.04;
      const cx = hw - rEdge;
      const cz = hd - rEdge;
      const qx = THREE.MathUtils.clamp(x, -cx, cx);
      const qz = THREE.MathUtils.clamp(z, -cz, cz);
      const dx = x - qx;
      const dz = z - qz;
      const len = Math.hypot(dx, dz);
      if (len > rEdge) {
        x = qx + (dx / len) * rEdge;
        z = qz + (dz / len) * rEdge;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    hairGeoCache.set(key, g);
  }
  return g;
}

function getTaperedHairStrandGeo(
  w: number,
  h: number,
  d: number,
  tipTaperX = 0.34,
  tipTaperZ = 0.42,
  curveZ = 0.032,
  curveX = 0,
): THREE.BufferGeometry {
  const key = `strand_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${tipTaperX.toFixed(2)}_${tipTaperZ.toFixed(2)}_${curveZ.toFixed(3)}_${curveX.toFixed(3)}`;
  let g = hairGeoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d, 4, 7, 3);
    const pos = g.attributes.position;
    const hw = w / 2;
    const hh = h / 2;
    const hd = d / 2;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const t = THREE.MathUtils.clamp((hh - y) / h, 0, 1); // 0 at root, 1 at tip

      // Round cross-section slightly so each strand looks sculpted, not rectangular
      const nx = x / (hw || 1);
      const nz = z / (hd || 1);
      const edgeBulge = 1 - 0.14 * (nx * nx * nz * nz);

      const sx = THREE.MathUtils.lerp(1.0, tipTaperX, Math.pow(t, 1.2)) * edgeBulge;
      const sz = THREE.MathUtils.lerp(1.0, tipTaperZ, Math.pow(t, 1.15)) * edgeBulge;

      x = x * sx + Math.sin(t * Math.PI * 0.85) * curveX;
      z = z * sz + Math.sin(t * Math.PI * 0.85) * curveZ;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    hairGeoCache.set(key, g);
  }
  return g;
}

const taperedHeadCache = new Map<string, THREE.BufferGeometry>();
function getTaperedBlockHeadGeo(
  w: number,
  h: number,
  d: number,
  r: number,
  cheekChamfer = 1,
  cheekChamferHeight = 1,
  faceSideChamferX = 0.5,
  faceSideChamferZ = 0.5,
  headBackBottomChamfer = 0.5,
): THREE.BufferGeometry {
  const key = `chibi_block_head_v18_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${cheekChamfer.toFixed(2)}_${cheekChamferHeight.toFixed(2)}_${faceSideChamferX.toFixed(2)}_${faceSideChamferZ.toFixed(2)}_${headBackBottomChamfer.toFixed(2)}`;
  let g = taperedHeadCache.get(key);
  if (!g) {
    const seg = 28;
    const clampedR = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
    g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
    const pos = g.attributes.position;
    const hw = w / 2;
    const hh = h / 2;
    const hd = d / 2;
    const baseEdgeR = Math.min(0.016, clampedR);
    const topR = Math.max(clampedR, Math.min(0.14, hw * 0.36, hh * 0.45, hd * 0.40));
    const cyTop = hh - topR;

    // 1. Radius Bawah Kepala (2 horizontal bottom-side edges under the ears: -X/-Y and +X/-Y)
    //    Controlled independently by Lebar (cheekChamfer -> botRx) and Tinggi (cheekChamferHeight -> botRy)
    const botRx = THREE.MathUtils.clamp(
      0.014 + Math.max(0, cheekChamfer) * 0.055 * (hw / 0.39),
      0.014,
      hw * 0.85,
    );
    const botRy = THREE.MathUtils.clamp(
      0.014 + Math.max(0, cheekChamferHeight) * 0.052 * (hh / 0.31),
      0.014,
      hh * 0.85,
    );

    // 2. Radius Vertikal Kepala (4 vertical corner edges: front-left, front-right, back-left, back-right)
    //    Controlled independently by Lebar (faceSideChamferX -> vertRx) and Tebal (faceSideChamferZ -> vertRz)
    const vertRx = THREE.MathUtils.clamp(
      0.014 + Math.max(0, faceSideChamferX) * 0.065 * (hw / 0.39),
      0.014,
      hw * 0.85,
    );
    const vertRz = THREE.MathUtils.clamp(
      0.014 + Math.max(0, faceSideChamferZ) * 0.065 * (hd / 0.35),
      0.014,
      hd * 0.85,
    );

    // 3. Radius Bawah Belakang Kepala (sweeping back-bottom horizontal edge rounding up to neck & mid-occiput)
    const maxBackBotRy = Math.min(hh * 1.48, hh + Math.max(0.05, cyTop - 0.02));
    const backBotRz = THREE.MathUtils.clamp(
      0.014 + Math.max(0, headBackBottomChamfer) * 0.095 * (hd / 0.35),
      0.014,
      hd * 1.10,
    );
    const backBotRy = THREE.MathUtils.clamp(
      0.014 + Math.max(0, headBackBottomChamfer) * 0.112 * (hh / 0.31),
      0.014,
      maxBackBotRy,
    );

    const smoothstep = (edge0: number, edge1: number, val: number) => {
      const t = THREE.MathUtils.clamp((val - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    };

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Stage 0a: Back-bottom horizontal edge rounding (runs before side/vertical stages to avoid side pinching)
      const qyBackBot = -hh + backBotRy;
      const qzBackBot = -hd + backBotRz;
      if (y < qyBackBot && z < qzBackBot) {
        const ey = qyBackBot - y;
        const ez = qzBackBot - z;
        const el = Math.hypot(ey / backBotRy, ez / backBotRz);
        if (el > 1) {
          y = qyBackBot - ey / el;
          z = qzBackBot - ez / el;
        }
      }

      // Stage 0b: Subtle bevel along front-bottom chin rim
      if (y <= 0 && z > 0) {
        const qyBot = -hh + baseEdgeR;
        const qzBot = hd - baseEdgeR;
        if (y < qyBot && z > qzBot) {
          const ey = qyBot - y;
          const ez = z - qzBot;
          const el = Math.hypot(ey / baseEdgeR, ez / baseEdgeR);
          if (el > 1) {
            y = qyBot - ey / el;
            z = qzBot + ez / el;
          }
        }
      }

      // Stage 1: Round ONLY the 2 horizontal bottom-side edges (-X/-Y and +X/-Y) in (X, Y)
      if (y < 0) {
        const qxSide = hw - botRx;
        const qySide = -hh + botRy;
        const absX = Math.abs(x);
        if (absX > qxSide && y < qySide) {
          const ex = absX - qxSide;
          const ey = qySide - y;
          const el = Math.hypot(ex / botRx, ey / botRy);
          if (el > 1) {
            x = Math.sign(x || 1) * (qxSide + ex / el);
            y = qySide - ey / el;
          }
        }
      }

      // Smooth blend for top head dome so hair & crown fit cleanly
      const topWeight = smoothstep(0.0, Math.max(0.04, cyTop - 0.015), y);
      const effRx = THREE.MathUtils.lerp(vertRx, Math.max(topR, vertRx), topWeight);
      const effRz = THREE.MathUtils.lerp(vertRz, Math.max(topR, vertRz), topWeight);

      // Stage 2: Round ONLY the 4 vertical corner edges in (X, Z)
      const cxVert = hw - effRx;
      const czVert = hd - effRz;
      const vx = Math.abs(x) - cxVert;
      const vz = Math.abs(z) - czVert;
      if (vx > 0 && vz > 0) {
        const vl = Math.hypot(vx / effRx, vz / effRz);
        if (vl > 1) {
          x = Math.sign(x || 1) * (cxVert + vx / vl);
          z = Math.sign(z || 1) * (czVert + vz / vl);
        }
      }

      // Stage 3a: Top dome rounding (y > 0) blending smoothly up to topR
      if (y > 0) {
        const effRy = THREE.MathUtils.lerp(baseEdgeR, topR, topWeight);
        const cyTopLoc = hh - effRy;
        if (y > cyTopLoc) {
          const qx = THREE.MathUtils.clamp(x, -cxVert, cxVert);
          const qz = THREE.MathUtils.clamp(z, -czVert, czVert);
          const dx = x - qx;
          const dy = y - cyTopLoc;
          const dz = z - qz;
          const u = Math.hypot(dx / effRx, dy / effRy, dz / effRz);
          if (u > 1) {
            x = qx + dx / u;
            y = cyTopLoc + dy / u;
            z = qz + dz / u;
          }
        }
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();

    // Smooth normals across face boundaries so chamfered edges shade cleanly
    const nAttr = g.attributes.normal;
    const normalSum = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      let acc = normalSum.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        normalSum.set(k, acc);
      }
      acc.x += nAttr.getX(i);
      acc.y += nAttr.getY(i);
      acc.z += nAttr.getZ(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      const avg = normalSum.get(k)!;
      const nLen = avg.length() || 1;
      nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
    }
    nAttr.needsUpdate = true;

    taperedHeadCache.set(key, g);
  }
  return g;
}

function projectCubeToSphere(nx: number, ny: number, nz: number): [number, number, number] {
  const nx2 = nx * nx;
  const ny2 = ny * ny;
  const nz2 = nz * nz;
  const sx = nx * Math.sqrt(Math.max(0, 1 - ny2 * 0.5 - nz2 * 0.5 + (ny2 * nz2) / 3));
  const sy = ny * Math.sqrt(Math.max(0, 1 - nz2 * 0.5 - nx2 * 0.5 + (nz2 * nx2) / 3));
  const sz = nz * Math.sqrt(Math.max(0, 1 - nx2 * 0.5 - ny2 * 0.5 + (nx2 * ny2) / 3));
  return [sx, sy, sz];
}

function evalCylinderHeadPoint(
  sx: number,
  sy: number,
  sz: number,
  w: number,
  h: number,
  d: number,
): [number, number, number] {
  const rx = w / 2;
  const ry = h / 2;
  const rz = d / 2;
  const rHoriz = Math.hypot(sx, sz);

  // Smooth C1 tangent-continuous rounded cylinder (capsule-style dome caps + stretchable cylindrical middle)
  const capH = Math.min(ry * 0.92, Math.max(0.05, Math.min(rx, rz) * 0.88));
  const cylHalfH = Math.max(0, ry - capH);
  const band = 0.36;
  const absSy = Math.abs(sy);

  let py: number;
  let rProfile: number;
  if (absSy <= band) {
    py = (sy / band) * cylHalfH;
    rProfile = 1;
  } else {
    const capT = (absSy - band) / (1 - band);
    const alpha = capT * (Math.PI * 0.5);
    py = Math.sign(sy) * (cylHalfH + Math.sin(alpha) * capH);
    rProfile = Math.cos(alpha);
  }

  const px = rHoriz > 1e-6 ? (sx / rHoriz) * rProfile * rx : 0;
  const pz = rHoriz > 1e-6 ? (sz / rHoriz) * rProfile * rz : 0;
  return [px, py, pz];
}

function averageSharedVertexNormals(g: THREE.BufferGeometry) {
  const pos = g.attributes.position;
  const nAttr = g.attributes.normal;
  const normalSum = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
    let acc = normalSum.get(k);
    if (!acc) {
      acc = new THREE.Vector3();
      normalSum.set(k, acc);
    }
    acc.x += nAttr.getX(i);
    acc.y += nAttr.getY(i);
    acc.z += nAttr.getZ(i);
  }
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
    const avg = normalSum.get(k)!;
    const nLen = avg.length() || 1;
    nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
  }
  nAttr.needsUpdate = true;
}

const cartoonSculptedHeadCache = new Map<string, THREE.BufferGeometry>();
function getCartoonSculptedHeadGeo(w = 0.62, h = 0.72, d = 0.62): THREE.BufferGeometry {
  const key = `cylinder_head_v1_${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}`;
  let g = cartoonSculptedHeadCache.get(key);
  if (!g) {
    if (cartoonSculptedHeadCache.size > 24) {
      cartoonSculptedHeadCache.clear();
    }
    const seg = 36;
    g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
    const pos = g.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const [sx, sy, sz] = projectCubeToSphere(pos.getX(i) * 2, pos.getY(i) * 2, pos.getZ(i) * 2);
      const [px, py, pz] = evalCylinderHeadPoint(sx, sy, sz, w, h, d);
      pos.setXYZ(i, px, py, pz);
    }

    pos.needsUpdate = true;
    g.computeVertexNormals();
    averageSharedVertexNormals(g);
    cartoonSculptedHeadCache.set(key, g);
  }
  return g;
}

const chamferedTorsoCache = new Map<string, THREE.BufferGeometry>();
function getChamferedTorsoGeo(
  w: number,
  h: number,
  d: number,
  r: number,
  leftX = 0.75,
  leftZ = 0.75,
  rightX = 0.75,
  rightZ = 0.75,
  topY = 0.75,
  topZ = 0.75,
  backTopY = 0.75,
  backTopZ = 0.75,
): THREE.BufferGeometry {
  const key = `torso_chamfer_v3_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${leftX.toFixed(2)}_${leftZ.toFixed(2)}_${rightX.toFixed(2)}_${rightZ.toFixed(2)}_${topY.toFixed(2)}_${topZ.toFixed(2)}_${backTopY.toFixed(2)}_${backTopZ.toFixed(2)}`;
  let g = chamferedTorsoCache.get(key);
  if (!g) {
    const segX = 20;
    const segY = 14;
    const segZ = 16;
    const clampedR = Math.min(r, w * 0.42, h * 0.42, d * 0.42);
    g = new THREE.BoxGeometry(w, h, d, segX, segY, segZ);
    const pos = g.attributes.position;
    const hw = w / 2;
    const hh = h / 2;
    const hd = d / 2;
    const cx = hw - clampedR;
    const cy = hh - clampedR;
    const cz = hd - clampedR;

    const smoothstep = (edge0: number, edge1: number, val: number) => {
      const t = THREE.MathUtils.clamp((val - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    };

    const lDx = Math.min(hw * 0.92, Math.max(0, leftX) * 0.066 * (hw / 0.29));
    const lDz = Math.min(hd * 0.96, Math.max(0, leftZ) * 0.043 * (hd / 0.18));
    const rDx = Math.min(hw * 0.92, Math.max(0, rightX) * 0.066 * (hw / 0.29));
    const rDz = Math.min(hd * 0.96, Math.max(0, rightZ) * 0.043 * (hd / 0.18));
    const tDy = Math.min(hh * 1.35, Math.max(0, topY) * 0.072 * (hh / 0.225));
    const tDz = Math.min(hd * 0.85, Math.max(0, topZ) * 0.038 * (hd / 0.18));
    const btDy = Math.min(hh * 1.35, Math.max(0, backTopY) * 0.072 * (hh / 0.225));
    const btDz = Math.min(hd * 0.85, Math.max(0, backTopZ) * 0.038 * (hd / 0.18));

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Project onto soft rounded-box surface while keeping 6 material groups
      const qx = THREE.MathUtils.clamp(x, -cx, cx);
      const qy = THREE.MathUtils.clamp(y, -cy, cy);
      const qz = THREE.MathUtils.clamp(z, -cz, cz);
      const dx = x - qx;
      const dy = y - qy;
      const dz = z - qz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-6) {
        x = qx + (dx / len) * clampedR;
        y = qy + (dy / len) * clampedR;
        z = qz + (dz / len) * clampedR;
      }

      // 1. Left vertical chamfer (x <= 0, applied to both front and back)
      if ((lDx > 0.0005 || lDz > 0.0005) && x <= 0) {
        const effDx = lDx > 0.0005 ? Math.max(0.014, lDx) : 0.028;
        const effDz = lDz > 0.0005 ? Math.max(0.014, lDz) : 0.028;
        const ax = Math.max(0, hw + x);
        const az = z >= 0 ? Math.max(0, hd - z) : Math.max(0, hd + z);
        const s = ax / effDx + az / effDz;
        if (s < 1) {
          const denom = (lDx > 0.0005 ? lDx / effDx : 0) + (lDz > 0.0005 ? lDz / effDz : 0);
          if (denom > 1e-5) {
            const t = (1 - s) / denom;
            if (lDx > 0.0005) x += t * lDx;
            if (lDz > 0.0005) z += (z >= 0 ? -1 : 1) * t * lDz;
          }
        }
      }

      // 2. Right vertical chamfer (x > 0, applied to both front and back)
      if ((rDx > 0.0005 || rDz > 0.0005) && x > 0) {
        const effDx = rDx > 0.0005 ? Math.max(0.014, rDx) : 0.028;
        const effDz = rDz > 0.0005 ? Math.max(0.014, rDz) : 0.028;
        const ax = Math.max(0, hw - x);
        const az = z >= 0 ? Math.max(0, hd - z) : Math.max(0, hd + z);
        const s = ax / effDx + az / effDz;
        if (s < 1) {
          const denom = (rDx > 0.0005 ? rDx / effDx : 0) + (rDz > 0.0005 ? rDz / effDz : 0);
          if (denom > 1e-5) {
            const t = (1 - s) / denom;
            if (rDx > 0.0005) x -= t * rDx;
            if (rDz > 0.0005) z += (z >= 0 ? -1 : 1) * t * rDz;
          }
        }
      }

      // 3a. Top front horizontal chamfer (y > 0, z >= 0, protects circular collar base at center top)
      if ((tDy > 0.0005 || tDz > 0.0005) && y > 0 && z >= 0) {
        const neckHold = smoothstep(0.088, 0.155, Math.hypot(x, Math.min(Math.abs(z), 0.145)));
        if (neckHold > 0.001) {
          const effDy = tDy > 0.0005 ? Math.max(0.014, tDy) : 0.028;
          const effDz = tDz > 0.0005 ? Math.max(0.014, tDz) : 0.028;
          const ay = Math.max(0, hh - y);
          const az = Math.max(0, hd - z);
          const s = ay / effDy + az / effDz;
          if (s < 1) {
            const denom = (tDy > 0.0005 ? tDy / effDy : 0) + (tDz > 0.0005 ? tDz / effDz : 0);
            if (denom > 1e-5) {
              const t = ((1 - s) / denom) * neckHold;
              if (tDy > 0.0005) y -= t * tDy;
              if (tDz > 0.0005) z -= t * tDz;
            }
          }
        }
      }

      // 3b. Top back horizontal chamfer (y > 0, z < 0, independent back-top sliders)
      if ((btDy > 0.0005 || btDz > 0.0005) && y > 0 && z < 0) {
        const neckHold = smoothstep(0.088, 0.155, Math.hypot(x, Math.min(Math.abs(z), 0.145)));
        if (neckHold > 0.001) {
          const effDy = btDy > 0.0005 ? Math.max(0.014, btDy) : 0.028;
          const effDz = btDz > 0.0005 ? Math.max(0.014, btDz) : 0.028;
          const ay = Math.max(0, hh - y);
          const az = Math.max(0, hd + z);
          const s = ay / effDy + az / effDz;
          if (s < 1) {
            const denom = (btDy > 0.0005 ? btDy / effDy : 0) + (btDz > 0.0005 ? btDz / effDz : 0);
            if (denom > 1e-5) {
              const t = ((1 - s) / denom) * neckHold;
              if (btDy > 0.0005) y -= t * btDy;
              if (btDz > 0.0005) z += t * btDz;
            }
          }
        }
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();

    // Smooth normals across face boundaries so chamfered edges shade cleanly
    const nAttr = g.attributes.normal;
    const normalSum = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      let acc = normalSum.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        normalSum.set(k, acc);
      }
      acc.x += nAttr.getX(i);
      acc.y += nAttr.getY(i);
      acc.z += nAttr.getZ(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      const avg = normalSum.get(k)!;
      const nLen = avg.length() || 1;
      nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
    }
    nAttr.needsUpdate = true;

    chamferedTorsoCache.set(key, g);
  }
  return g;
}

const longSkirtGeoCache = new Map<string, THREE.BufferGeometry>();
function getLongSkirtGeo(
  topW: number,
  botW: number,
  h: number,
  topD: number,
  botD: number,
  pleats = 14,
  r = 0.038,
): THREE.BufferGeometry {
  const key = `lskirt_${topW.toFixed(3)}_${botW.toFixed(3)}_${h.toFixed(3)}_${topD.toFixed(3)}_${botD.toFixed(3)}_${pleats}_${r.toFixed(3)}`;
  let g = longSkirtGeoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(1, 1, 1, 20, 12, 16);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i);
      const uy = pos.getY(i);
      const uz = pos.getZ(i);

      const t = THREE.MathUtils.clamp(0.5 - uy, 0, 1); // 0 at waist, 1 at hem
      const flareT = Math.pow(t, 0.88);
      const curW = THREE.MathUtils.lerp(topW, botW, flareT);
      const curD = THREE.MathUtils.lerp(topD, botD, flareT);

      let x = ux * curW;
      let z = uz * curD;
      const y = uy * h;

      const clampedR = Math.min(r, curW * 0.34, curD * 0.34);
      const cx = curW / 2 - clampedR;
      const cz = curD / 2 - clampedR;
      const qx = THREE.MathUtils.clamp(x, -cx, cx);
      const qz = THREE.MathUtils.clamp(z, -cz, cz);
      const dx = x - qx;
      const dz = z - qz;
      const len = Math.hypot(dx, dz);
      if (len > 1e-6) {
        x = qx + (dx / len) * clampedR;
        z = qz + (dz / len) * clampedR;
      }

      // Soft vertical fabric pleats fanning toward the hem on outer skirt walls
      const edgeFactor = THREE.MathUtils.clamp((Math.max(Math.abs(ux), Math.abs(uz)) - 0.35) / 0.15, 0, 1);
      if (edgeFactor > 0.01 && t > 0.01) {
        const theta = Math.atan2(x, z);
        const pleatWave = Math.sin(theta * pleats);
        const pleatAmp = 0.013 * Math.pow(t, 0.78) * edgeFactor;
        const rad = Math.hypot(x, z) || 1;
        x += (x / rad) * pleatWave * pleatAmp;
        z += (z / rad) * pleatWave * pleatAmp;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();

    // Smooth vertex normals across box face seams
    const nAttr = g.attributes.normal;
    const normalSum = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      let acc = normalSum.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        normalSum.set(k, acc);
      }
      acc.x += nAttr.getX(i);
      acc.y += nAttr.getY(i);
      acc.z += nAttr.getZ(i);
    }
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(4)}_${pos.getY(i).toFixed(4)}_${pos.getZ(i).toFixed(4)}`;
      const avg = normalSum.get(k)!;
      const nLen = avg.length() || 1;
      nAttr.setXYZ(i, avg.x / nLen, avg.y / nLen, avg.z / nLen);
    }
    nAttr.needsUpdate = true;
    longSkirtGeoCache.set(key, g);
  }
  return g;
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, THREE.Group>();

async function loadCustomGltf(dataUrl: string): Promise<THREE.Group | null> {
  const cached = gltfCache.get(dataUrl);
  if (cached) return cached.clone(true);
  try {
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      gltfLoader.load(dataUrl, resolve, undefined, reject);
    });
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const wrapper = new THREE.Group();
    const model = gltf.scene;
    model.position.sub(center);
    model.scale.setScalar(0.6 / maxDim);
    model.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    wrapper.add(model);
    gltfCache.set(dataUrl, wrapper);
    return wrapper.clone(true);
  } catch {
    return null;
  }
}

function makeMat(
  colorOrColors: string | ColorConfig,
  roughness = 0.6,
  metalness = 0.05,
  usePattern = false,
  maxAnisotropy = 4,
): THREE.MeshStandardMaterial {
  if (typeof colorOrColors === 'string') {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorOrColors),
      roughness,
      metalness,
    });
  }
  if (usePattern && (colorOrColors.pattern !== 'solid' || colorOrColors.customTextureDataUrl)) {
    const map = createPatternTexture(colorOrColors, maxAnisotropy);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      roughness,
      metalness,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorOrColors.primary),
    roughness,
    metalness,
  });
}

function applyTransform(obj: THREE.Object3D, t?: TransformConfig) {
  if (!t) return;
  obj.position.x += t.position[0];
  obj.position.y += t.position[1];
  obj.position.z += t.position[2];
  obj.rotation.x += THREE.MathUtils.degToRad(t.rotation[0]);
  obj.rotation.y += THREE.MathUtils.degToRad(t.rotation[1]);
  obj.rotation.z += THREE.MathUtils.degToRad(t.rotation[2]);
  obj.scale.multiply(new THREE.Vector3(t.scale[0], t.scale[1], t.scale[2]));
}

function createCrownEmblemGeometry(scale = 1): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.08 * scale, -0.05 * scale);
  shape.lineTo(0.08 * scale, -0.05 * scale);
  shape.lineTo(0.095 * scale, 0.05 * scale);
  shape.lineTo(0.04 * scale, 0.01 * scale);
  shape.lineTo(0, 0.075 * scale);
  shape.lineTo(-0.04 * scale, 0.01 * scale);
  shape.lineTo(-0.095 * scale, 0.05 * scale);
  shape.closePath();

  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.025 * scale,
    bevelEnabled: true,
    bevelThickness: 0.008 * scale,
    bevelSize: 0.006 * scale,
    bevelSegments: 2,
  });
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  name = '',
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  if (name) m.name = name;
  parent.add(m);
  return m;
}

// =========================================================================
// MAIN MODULAR CHARACTER BUILDER
// =========================================================================
export function buildCharacterRig(
  config: CharacterConfig,
  assetCatalog: ModularAsset[],
  maxAnisotropy = 4,
): CharacterRig {
  const assetMap = new Map(assetCatalog.map((a) => [a.id, a]));
  const profile = BASE_PROPORTIONS[config.baseModel] || BASE_PROPORTIONS.base_01;
  const isMech = Boolean(profile.isMech);
  const bodyProps = {
    ...DEFAULT_BODY_PROPORTIONS,
    ...(config.proportions || {}),
  };

  const root = new THREE.Group();
  root.name = `Character_${config.characterId}`;

  const bodyHeight = bodyProps.bodyHeight ?? 1;
  const thighSx = 0.72 * profile.legScale[0] * bodyProps.legs;
  const legSy = 0.86 * profile.legScale[1] * bodyHeight;
  const thighSz = 0.72 * profile.legScale[2] * bodyProps.legs;
  const calfFactor = bodyProps.calves ?? bodyProps.legs;
  const calfSx = 0.72 * profile.legScale[0] * calfFactor;
  const calfSz = 0.72 * profile.legScale[2] * calfFactor;

  const torsoSx = 0.72 * profile.torsoScale[0] * bodyProps.torsoWidth;
  const torsoSy = 0.84 * profile.torsoScale[1] * bodyHeight;
  const torsoSz = 0.72 * profile.torsoScale[2] * bodyProps.torsoDepth;

  const armSx = 0.74 * profile.armScale[0] * bodyProps.arms;
  const armSy = 0.84 * profile.armScale[1] * bodyHeight;
  const armSz = 0.74 * profile.armScale[2] * bodyProps.arms;

  const shoeSize = 0.72 * calfFactor;
  const bottomAssetForHeight = assetMap.get(config.clothing.bottom.assetId);
  const isShortsForHeight = isShortsBottom(bottomAssetForHeight?.modelKind);
  const shinDropOffset = isShortsForHeight ? 0.1925 : 0.190;
  const shoeTransY = config.clothing.shoes.transform?.position?.[1] ?? 0;
  const shoeTransSy = config.clothing.shoes.transform?.scale?.[1] ?? 1;
  let basePelvisY =
    (0.265 + shinDropOffset) * legSy +
    0.095 * shoeSize * shoeTransSy -
    shoeTransY;
  const pelvis = new THREE.Group();
  pelvis.name = 'Pelvis';
  pelvis.position.set(0, basePelvisY, 0);
  root.add(pelvis);

  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'TorsoPivot';
  pelvis.add(torsoPivot);

  const neckHeight = bodyProps.neckHeight ?? 1;
  const neckSize = bodyProps.neckSize ?? 1;
  const extraNeckY = (neckHeight - 1) * 0.11;

  const neckPivot = new THREE.Group();
  neckPivot.name = 'NeckPivot';
  neckPivot.position.set(0, 0.45 * torsoSy, 0);
  torsoPivot.add(neckPivot);

  const isCustomGlbHead = config.headModel === 'custom_glb';
  const isAnimeHead =
    !isCustomGlbHead &&
    (config.headModel === 'anime' ||
      (config.headModel as string) === 'dummy13' ||
      (!config.headModel && config.baseModel === 'base_05'));
  const isSculptedHeadMode = isAnimeHead || isCustomGlbHead;

  const headGroup = new THREE.Group();
  headGroup.name = 'HeadGroup';
  const headSizeFactor = 0.45 * bodyProps.head;
  const headWidthFactor = isCustomGlbHead ? 1 : (bodyProps.headWidth ?? 1);
  const headHeightFactor = isCustomGlbHead ? 1 : (bodyProps.headHeight ?? 1);
  const headDepthFactor = isCustomGlbHead ? 1 : (bodyProps.headDepth ?? 1);
  const cheekChamfer = isSculptedHeadMode ? 1 : (bodyProps.cheekChamfer ?? 1);
  const cheekChamferHeight = isSculptedHeadMode ? 1 : (bodyProps.cheekChamferHeight ?? 1);
  const headBackBottomChamfer = isSculptedHeadMode ? 0.5 : (bodyProps.headBackBottomChamfer ?? 0.5);
  const faceSideChamferX = isSculptedHeadMode ? 0.5 : (bodyProps.faceSideChamferX ?? 0.5);
  const faceSideChamferZ = isSculptedHeadMode ? 0.5 : (bodyProps.faceSideChamferZ ?? 0.5);
  headGroup.position.set(0, extraNeckY, 0);
  if (isSculptedHeadMode) {
    headGroup.scale.setScalar(headSizeFactor);
  } else {
    headGroup.scale.set(
      profile.headScale[0] * headSizeFactor * headWidthFactor,
      profile.headScale[1] * headSizeFactor * headHeightFactor,
      profile.headScale[2] * headSizeFactor * headDepthFactor,
    );
  }
  neckPivot.add(headGroup);

  const shoulderOffsetX = 0.29 * torsoSx + 0.062 * armSx;

  const armLeftPivot = new THREE.Group();
  armLeftPivot.name = 'ArmLeftPivot';
  armLeftPivot.position.set(-shoulderOffsetX, 0.415 * torsoSy, 0);
  torsoPivot.add(armLeftPivot);

  const armRightPivot = new THREE.Group();
  armRightPivot.name = 'ArmRightPivot';
  armRightPivot.position.set(shoulderOffsetX, 0.415 * torsoSy, 0);
  torsoPivot.add(armRightPivot);

  const hipOffsetX = 0.155 * thighSx;

  const legLeftPivot = new THREE.Group();
  legLeftPivot.name = 'LegLeftPivot';
  legLeftPivot.position.set(-hipOffsetX, 0, 0);
  pelvis.add(legLeftPivot);

  const legRightPivot = new THREE.Group();
  legRightPivot.name = 'LegRightPivot';
  legRightPivot.position.set(hipOffsetX, 0, 0);
  pelvis.add(legRightPivot);

  const carrySocket = new THREE.Group();
  carrySocket.name = 'CarrySocket';
  carrySocket.position.set(0, 0.20, 0.38);
  torsoPivot.add(carrySocket);

  const companionSocket = new THREE.Group();
  companionSocket.name = 'CompanionSocket';
  companionSocket.position.set(0.60, 1.05, -0.08);
  root.add(companionSocket);

  const groundFxSocket = new THREE.Group();
  groundFxSocket.name = 'GroundFxSocket';
  groundFxSocket.position.set(0, 0.015, 0);
  root.add(groundFxSocket);

  const expressionSocket = new THREE.Group();
  expressionSocket.name = 'ExpressionPopupSocket';
  expressionSocket.position.set(0.46, 0.703, 0.16);
  headGroup.add(expressionSocket);

  const createdMaterials: THREE.Material[] = [];
  const createdGeometries: THREE.BufferGeometry[] = [];
  const regMat = <T extends THREE.Material>(m: T): T => {
    createdMaterials.push(m);
    return m;
  };
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    createdGeometries.push(g);
    return g;
  };

  const livingParts: CharacterRig['livingParts'] = {};

  // ---------------- 1. BASE SKIN & HEAD ----------------
  const skinMat = regMat(
    makeMat(config.skinColor, isMech ? 0.35 : 0.68, isMech ? 0.42 : 0.02),
  );
  const faceCompX = isCustomGlbHead
    ? 1
    : isAnimeHead
      ? 1 / Math.max(0.45, headWidthFactor)
      : DEFAULT_BODY_PROPORTIONS.headWidth / Math.max(0.25, headWidthFactor);
  const faceCompY = isCustomGlbHead
    ? 1
    : isAnimeHead
      ? 1 / Math.max(0.45, headHeightFactor)
      : DEFAULT_BODY_PROPORTIONS.headHeight / Math.max(0.25, headHeightFactor);
  const faceTexture = new DynamicFaceTexture(maxAnisotropy, faceCompX, faceCompY, isSculptedHeadMode);
  const faceMat = regMat(
    new THREE.MeshStandardMaterial({
      map: faceTexture.texture,
      roughness: isMech ? (isSculptedHeadMode ? 0.35 : 0.3) : 0.68,
      metalness: isMech ? (isSculptedHeadMode ? 0.42 : 0.15) : 0.02,
    }),
  );

  // Wide crisp chamfered chibi block head OR smooth rounded-cylinder 3D head OR user-imported Custom GLB head
  const headW = isSculptedHeadMode ? 0.62 * headWidthFactor : 0.78;
  const headH = isSculptedHeadMode ? 0.72 * headHeightFactor : 0.62;
  const headD = isSculptedHeadMode ? 0.62 * headDepthFactor : 0.70;
  const customHeadCfg = config.customHead;
  const customGlbGroup = isCustomGlbHead
    ? cloneCustomHeadForRig(
        customHeadCfg?.id || DEFAULT_CUSTOM_HEAD_ID,
        skinMat,
        Boolean(customHeadCfg?.useSkinColor),
        regGeo,
        regMat,
      )
    : null;
  const usingActiveCustomGlb = Boolean(isCustomGlbHead && customGlbGroup);

  const hairAsset = assetMap.get(config.hair.assetId);
  const hatAsset = assetMap.get(config.clothing.headwear.assetId);
  const isHijab = hatAsset?.modelKind === 'hijab';

  if (customGlbGroup) {
    customGlbGroup.position.set(0, customHeadCfg?.offsetY ?? 0, customHeadCfg?.offsetZ ?? 0);
    customGlbGroup.scale.setScalar(customHeadCfg?.scale ?? 1);
    customGlbGroup.rotation.y = ((customHeadCfg?.rotY ?? 0) * Math.PI) / 180;
    customGlbGroup.name = 'HeadBase';
    headGroup.add(customGlbGroup);
  } else if (isSculptedHeadMode) {
    // Clean blank rounded-cylinder head (no hair, eyes, eyebrows, nose, or mouth)
    const headGeo = getCartoonSculptedHeadGeo(headW, headH, headD);
    const headMesh = new THREE.Mesh(headGeo, [
      skinMat, // +x
      skinMat, // -x
      skinMat, // +y
      skinMat, // -y
      faceMat, // +z (front face)
      skinMat, // -z
    ]);
    headMesh.position.set(0, headH / 2 + 0.085, 0.008);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headMesh.name = 'HeadBase';
    headGroup.add(headMesh);
  } else {
    const headGeo = getTaperedBlockHeadGeo(
      headW,
      headH,
      headD,
      Math.min(profile.headRoundness, 0.038),
      cheekChamfer,
      cheekChamferHeight,
      faceSideChamferX,
      faceSideChamferZ,
      headBackBottomChamfer,
    );
    const headMesh = new THREE.Mesh(headGeo, [
      skinMat, // +x
      skinMat, // -x
      skinMat, // +y
      skinMat, // -y
      faceMat, // +z (front face)
      skinMat, // -z
    ]);
    headMesh.position.set(0, headH / 2 + 0.095, 0);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headMesh.name = 'HeadBase';
    headGroup.add(headMesh);
  }
  const hasHat = Boolean(
    hatAsset &&
      hatAsset.modelKind !== 'none' &&
      hatAsset.modelKind !== 'headband' &&
      hatAsset.modelKind !== 'crown',
  );

  const hatC = config.clothing.headwear.colors;
  const hatPrimary =
    hatAsset && hatAsset.modelKind !== 'none'
      ? regMat(makeMat(hatC, hatAsset.material.roughness, hatAsset.material.metalness, true, maxAnisotropy))
      : null;
  const hatSecondary =
    hatAsset && hatAsset.modelKind !== 'none'
      ? regMat(makeMat(hatC.secondary, hatAsset.material.roughness, hatAsset.material.metalness))
      : null;
  const hatAccent =
    hatAsset && hatAsset.modelKind !== 'none'
      ? regMat(makeMat(hatC.accent, 0.35, 0.15))
      : null;

  const earCompX = isSculptedHeadMode ? 1 : THREE.MathUtils.clamp(faceCompX, 0.65, 1.65);
  const earCompY = isSculptedHeadMode ? 1 : THREE.MathUtils.clamp(faceCompY, 0.65, 1.65);
  const hideGlbDefaultEars = usingActiveCustomGlb && (customHeadCfg?.hideDefaultEars ?? true);

  if (isSculptedHeadMode && !isHijab && !hideGlbDefaultEars) {
    // Neat smooth ears anchored along the sides of the cylinder head
    const earGeo = regGeo(new THREE.SphereGeometry(0.068, 18, 16));
    const earInnerGeo = regGeo(new THREE.SphereGeometry(0.044, 14, 12));
    const earInnerCol = new THREE.Color(config.skinColor).lerp(new THREE.Color('#C26D4A'), 0.28);
    const earInnerMat = regMat(
      new THREE.MeshStandardMaterial({
        color: earInnerCol,
        roughness: 0.72,
        metalness: 0.02,
      }),
    );
    const earX = headW / 2 - 0.008;
    const earY = headH * 0.44 + 0.085;
    ([-1, 1] as const).forEach((side) => {
      const ear = addMesh(
        headGroup,
        earGeo,
        skinMat,
        side * earX,
        earY,
        -0.012,
        -0.12,
        side * 0.22,
        -side * 0.16,
        side < 0 ? 'EarL' : 'EarR',
      );
      ear.scale.set(0.50, 0.90, 0.74);
      const earIn = addMesh(
        headGroup,
        earInnerGeo,
        earInnerMat,
        side * (earX + 0.008),
        earY,
        -0.005,
        -0.12,
        side * 0.22,
        -side * 0.16,
        side < 0 ? 'EarInnerL' : 'EarInnerR',
      );
      earIn.scale.set(0.38, 0.72, 0.58);
    });
  } else if (!isSculptedHeadMode && !isHijab) {
    // Snug stylized block ears at eye-to-cheek height with warm recessed inner ear detail (hidden cleanly when wearing hijab)
    const earGeo = getRoundedBox(0.088, 0.145, 0.115, 0.022, 2);
    const earL = addMesh(headGroup, earGeo, skinMat, -headW / 2 - 0.012 * earCompX, 0.295, -0.038, 0, 0, 0, 'EarL');
    const earR = addMesh(headGroup, earGeo, skinMat, headW / 2 + 0.012 * earCompX, 0.295, -0.038, 0, 0, 0, 'EarR');
    earL.scale.set(earCompX, earCompY, 1);
    earR.scale.set(earCompX, earCompY, 1);

    const earInnerCol = new THREE.Color(config.skinColor);
    if (isMech) {
      earInnerCol.set('#475569');
    } else {
      earInnerCol.lerp(new THREE.Color('#C26D4A'), 0.34);
    }
    const earInnerMat = regMat(
      new THREE.MeshStandardMaterial({
        color: earInnerCol,
        roughness: 0.72,
        metalness: isMech ? 0.2 : 0.02,
      }),
    );
    const earInnerGeo = getRoundedBox(0.052, 0.084, 0.068, 0.014, 2);
    const earInL = addMesh(headGroup, earInnerGeo, earInnerMat, -headW / 2 - 0.022 * earCompX, 0.292, -0.022, 0, 0, 0, 'EarInnerL');
    const earInR = addMesh(headGroup, earInnerGeo, earInnerMat, headW / 2 + 0.022 * earCompX, 0.292, -0.022, 0, 0, 0, 'EarInnerR');
    earInL.scale.set(earCompX, earCompY, 1);
    earInR.scale.set(earCompX, earCompY, 1);
  }

  // Visible smooth rounded neck anchored to torso top and stretching seamlessly into skull base
  const neckW = isHijab ? Math.max(0.105 * neckSize, 0.22) : (isSculptedHeadMode ? 0.112 * neckSize : 0.105 * neckSize);
  const neckD = isHijab ? Math.max(0.105 * neckSize, 0.22) : (isSculptedHeadMode ? 0.114 * neckSize : 0.105 * neckSize);
  const neckBottomY = -0.025;
  const chinBaseY =
    0.095 * (isSculptedHeadMode ? 1 : profile.headScale[1]) * headSizeFactor * headHeightFactor + extraNeckY;
  const neckTopY = Math.max(neckBottomY + 0.04, chinBaseY + (isSculptedHeadMode ? 0.065 : 0.02));
  const neckTotalH = neckTopY - neckBottomY;
  const neckCenterY = (neckBottomY + neckTopY) / 2;
  addMesh(
    neckPivot,
    isSculptedHeadMode && !isHijab
      ? regGeo(new THREE.CylinderGeometry(neckW * 0.50, neckW * 0.58, neckTotalH, 18))
      : getRoundedBox(neckW, neckTotalH, neckD, Math.min(neckW * 0.42, neckTotalH * 0.45, 0.09), 2),
    isHijab && hatPrimary ? hatPrimary : skinMat,
    0,
    neckCenterY,
    isSculptedHeadMode && !isHijab ? -0.008 : 0,
    0,
    0,
    0,
    'Neck',
  );

  // ---------------- 2. HAIR SYSTEM ----------------
  const hairSocket = new THREE.Group();
  hairSocket.name = 'HairSocket';
  if (isSculptedHeadMode) {
    hairSocket.position.set(
      0,
      0.115 + (usingActiveCustomGlb ? (customHeadCfg?.offsetY ?? 0) : 0),
      0.006 + (usingActiveCustomGlb ? (customHeadCfg?.offsetZ ?? 0) : 0),
    );
    const hsScale = usingActiveCustomGlb ? (customHeadCfg?.scale ?? 1) : 1;
    hairSocket.scale.set(
      (headW / 0.74) * hsScale,
      (headH / 0.70) * hsScale,
      (headD / 0.68) * hsScale,
    );
  } else {
    hairSocket.position.set(0, 0.080, 0);
  }
  headGroup.add(hairSocket);

  const isCustomGlbHair = config.hair.assetId === 'hair_custom_glb' && Boolean(config.hair.customGlb?.id);
  if (isCustomGlbHair && !isHijab && config.hair.customGlb) {
    const customHairGroup = cloneCustomHairForRig(
      config.hair.customGlb.id,
      config.hair.colors,
      config.hair.customGlb.colorMode,
      config.hair.customGlb.finish,
      regGeo,
      regMat,
    );
    if (customHairGroup) {
      hairSocket.add(customHairGroup);
    }
    applyTransform(hairSocket, config.hair.transform);
  } else if (hairAsset && hairAsset.modelKind !== 'hair_none' && !isHijab) {
    const hc = config.hair.colors;
    const strandMapMain = createHairStrandTexture(hc.primary, hc.secondary, hc.accent, maxAnisotropy);
    const strandMapDark = createHairStrandTexture(hc.secondary, hc.primary, hc.accent, maxAnisotropy);
    const hairBump = createHairBumpTexture(maxAnisotropy);
    const hairFinish = config.hair.finish ?? 'normal';

    const makeStyledHairMat = (mapTex: THREE.Texture, baseRough: number): THREE.Material => {
      if (hairFinish === 'glossy' || hairFinish === 'pearl' || hairFinish === 'transparent') {
        return regMat(
          new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            map: mapTex,
            bumpMap: hairBump,
            bumpScale: 0.014,
            roughness: hairFinish === 'glossy' ? 0.14 : hairFinish === 'pearl' ? 0.26 : 0.1,
            metalness: hairFinish === 'glossy' ? 0.08 : hairFinish === 'pearl' ? 0.22 : 0.05,
            clearcoat: hairFinish === 'pearl' ? 0.55 : 0.95,
            clearcoatRoughness: 0.1,
            ...(hairFinish === 'pearl' ? { iridescence: 0.85, iridescenceIOR: 1.45 } : {}),
            ...(hairFinish === 'transparent' ? { transparent: true, opacity: 0.72 } : {}),
          }),
        );
      }
      const rough =
        hairFinish === 'matte'
          ? 0.94
          : hairFinish === 'metallic'
            ? 0.22
            : hairFinish === 'neon'
              ? 0.34
              : baseRough;
      const metal =
        hairFinish === 'matte'
          ? 0.0
          : hairFinish === 'metallic'
            ? 0.88
            : hairFinish === 'neon'
              ? 0.12
              : hairAsset.material.metalness;
      return regMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: mapTex,
          bumpMap: hairBump,
          bumpScale: 0.016,
          roughness: rough,
          metalness: metal,
          ...(hairFinish === 'neon'
            ? { emissive: new THREE.Color(hc.primary), emissiveIntensity: 0.48 }
            : {}),
        }),
      );
    };

    const hairMainMat = makeStyledHairMat(strandMapMain, Math.max(0.42, hairAsset.material.roughness - 0.12));
    const hairDarkMat = makeStyledHairMat(strandMapDark, Math.max(0.48, hairAsset.material.roughness - 0.06));
    const isLuminousHair =
      hairFinish === 'neon' ||
      hairAsset.modelKind === 'hair_cyber_glow' ||
      hairAsset.modelKind === 'hair_futuristic_neon' ||
      hairAsset.modelKind === 'hair_futuristic' ||
      hairAsset.modelKind === 'hair_wild_fire' ||
      hairAsset.modelKind === 'hair_frost_icy';
    const hairAccentMat = regMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hc.accent),
        roughness: hairFinish === 'glossy' ? 0.16 : hairFinish === 'matte' ? 0.9 : 0.4,
        metalness: hairFinish === 'metallic' ? 0.85 : 0.18,
        emissive: isLuminousHair ? new THREE.Color(hc.accent) : new THREE.Color('#000000'),
        emissiveIntensity: isLuminousHair ? 0.42 : 0,
      }),
    );

    const hairTrimMat = regMat(makeMat(hc.secondary, 0.52, 0.08));

    if (hairAsset.customGltfDataUrl) {
      loadCustomGltf(hairAsset.customGltfDataUrl).then((g) => {
        if (g) {
          g.position.set(0, 0.44, 0);
          hairSocket.add(g);
        }
      });
    } else {
      buildHairGeometry(
        hairSocket,
        hairAsset.modelKind,
        hairMainMat,
        hairDarkMat,
        hairAccentMat,
        skinMat,
        hairTrimMat,
        livingParts,
        hasHat,
        isSculptedHeadMode,
      );
    }
    applyTransform(hairSocket, config.hair.transform);
  }

  // ---------------- 3. HEADWEAR SYSTEM ----------------
  const headTopSocket = new THREE.Group();
  headTopSocket.name = 'HeadTopSocket';
  if (isSculptedHeadMode) {
    headTopSocket.position.set(
      0,
      headH + 0.068 + (usingActiveCustomGlb ? (customHeadCfg?.offsetY ?? 0) : 0),
      0.008 + (usingActiveCustomGlb ? (customHeadCfg?.offsetZ ?? 0) : 0),
    );
    const htScale = usingActiveCustomGlb ? (customHeadCfg?.scale ?? 1) : 1;
    headTopSocket.scale.set(
      (headW / 0.74) * htScale,
      (headH / 0.70) * htScale,
      (headD / 0.68) * htScale,
    );
  } else {
    headTopSocket.position.set(0, headH + 0.080, 0);
  }
  headGroup.add(headTopSocket);

  if (hatAsset && hatAsset.modelKind !== 'none' && hatPrimary && hatSecondary && hatAccent) {
    if (hatAsset.customGltfDataUrl) {
      loadCustomGltf(hatAsset.customGltfDataUrl).then((g) => {
        if (g) headTopSocket.add(g);
      });
    } else {
      buildHeadwearGeometry(
        headTopSocket,
        hatAsset.modelKind,
        hatPrimary,
        hatSecondary,
        hatAccent,
        regGeo,
        livingParts,
      );
    }
    applyTransform(headTopSocket, config.clothing.headwear.transform);
  }

  // ---------------- 4. TORSO & TOP CLOTHING ----------------
  const topAsset = assetMap.get(config.clothing.top.assetId);
  const torsoBaseGroup = new THREE.Group();
  torsoBaseGroup.name = 'TorsoGroup';
  torsoBaseGroup.scale.set(torsoSx, torsoSy, torsoSz);
  torsoPivot.add(torsoBaseGroup);

  const topC = config.clothing.top.colors;
  const topPrimary = regMat(makeMat(topC, topAsset?.material.roughness ?? 0.7, topAsset?.material.metalness ?? 0.03, true, maxAnisotropy));
  const topSecondary = regMat(makeMat(topC.secondary, 0.72, 0.02));
  const topAccent = regMat(makeMat(topC.accent, 0.4, 0.25));

  // Compact balanced torso block matching stylized hero proportions (open jackets render a single seamless shell instead)
  const torsoH = 0.45;
  const torsoW = 0.58;
  const torsoD = 0.36;
  const topKind = topAsset?.modelKind || 'top_hoodie';
  const isOpenJacketTop =
    !topAsset?.customGltfDataUrl && (topKind === 'top_hoodie' || topKind === 'top_jacket');
  if (!isOpenJacketTop) {
    const rough = topAsset?.material.roughness ?? 0.7;
    const metal = topAsset?.material.metalness ?? 0.03;
    const decals = config.clothing.top.shirtDecals;
    const hasFrontDecal = Boolean(decals?.front?.text?.trim() || decals?.front?.logoDataUrl);
    const hasBackDecal = Boolean(decals?.back?.text?.trim() || decals?.back?.logoDataUrl);

    let torsoMat: THREE.Material | THREE.Material[] = topPrimary;
    if (hasFrontDecal || hasBackDecal) {
      const frontMat =
        hasFrontDecal && decals?.front
          ? regMat(
              new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: createShirtSideTexture(topC, decals.front, 'front', maxAnisotropy),
                roughness: rough,
                metalness: metal,
              }),
            )
          : topPrimary;
      const backMat =
        hasBackDecal && decals?.back
          ? regMat(
              new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: createShirtSideTexture(topC, decals.back, 'back', maxAnisotropy),
                roughness: rough,
                metalness: metal,
              }),
            )
          : topPrimary;
      torsoMat = [topPrimary, topPrimary, topPrimary, topPrimary, frontMat, backMat];
    }

    addMesh(
      torsoBaseGroup,
      getChamferedTorsoGeo(
        torsoW,
        torsoH,
        torsoD,
        0.036,
        bodyProps.torsoChamferLeftX,
        bodyProps.torsoChamferLeftZ,
        bodyProps.torsoChamferRightX,
        bodyProps.torsoChamferRightZ,
        bodyProps.torsoChamferTopY,
        bodyProps.torsoChamferTopZ,
        bodyProps.torsoChamferBackTopY,
        bodyProps.torsoChamferBackTopZ,
      ),
      torsoMat,
      0,
      torsoH / 2,
      0,
      0,
      0,
      0,
      'TorsoCore',
    );
  }

  const neckHalfWLocal = (0.0525 * neckSize) / torsoSx;
  const neckHalfDLocal = (0.0525 * neckSize) / torsoSz;
  const collarRadius = THREE.MathUtils.clamp(
    Math.max(0.110, Math.max(neckHalfWLocal, neckHalfDLocal) + 0.028),
    0.110,
    0.152,
  );

  // Build top clothing details (collars for all tops, open hoodie lapels/drawstrings, pockets, armor plates)
  if (topAsset?.customGltfDataUrl) {
    loadCustomGltf(topAsset.customGltfDataUrl).then((g) => {
      if (g) {
        g.position.set(0, torsoH / 2, 0);
        torsoBaseGroup.add(g);
      }
    });
  } else {
    buildTopDetails(
      torsoBaseGroup,
      topAsset?.modelKind || 'top_hoodie',
      topPrimary,
      topSecondary,
      topAccent,
      collarRadius,
      bodyProps.torsoChamferLeftX,
      bodyProps.torsoChamferLeftZ,
      bodyProps.torsoChamferRightX,
      bodyProps.torsoChamferRightZ,
      skinMat,
    );
  }

  // Shoulder & chest tudung drape when wearing hijab
  if (isHijab && hatPrimary && hatSecondary) {
    addMesh(torsoBaseGroup, getRoundedBox(0.62, 0.145, 0.40, 0.055, 2), hatPrimary, 0, 0.415, -0.006, 0, 0, 0, 'HijabShoulderDrape');
    addMesh(torsoBaseGroup, getRoundedBox(0.42, 0.22, 0.09, 0.04, 2), hatPrimary, 0, 0.315, 0.172, -0.14, 0, 0, 'HijabChestBib');
    addMesh(torsoBaseGroup, getRoundedBox(0.32, 0.032, 0.042, 0.015, 1), hatSecondary, 0, 0.220, 0.194, -0.14, 0, 0, 'HijabChestTrim');
  }

  applyTransform(torsoBaseGroup, config.clothing.top.transform);

  // Arms (left & right) with articulated elbow joints, sleeves, cuffs, and chunky rounded fists

  const buildArm = (pivot: THREE.Group, side: -1 | 1) => {
    const upperContainer = new THREE.Group();
    upperContainer.scale.set(armSx, armSy, armSz);
    pivot.add(upperContainer);

    const tKind = topAsset?.modelKind;
    const isSleeveless = isSleevelessTop(tKind);
    const isShortSleeve = isShortSleeveTop(tKind);
    const isPuffSleeve = tKind === 'top_puff_bodice' || tKind === 'top_maid_blouse';
    const isContrastSleeve = hasContrastSleeves(tKind);
    const upperArmMat = isSleeveless
      ? skinMat
      : isContrastSleeve
        ? topSecondary
        : topPrimary;
    const forearmMat =
      isSleeveless || isShortSleeve
        ? skinMat
        : isContrastSleeve
          ? topSecondary
          : topPrimary;
    const upperW = isSleeveless ? 0.194 : isPuffSleeve ? 0.238 : 0.216;
    const upperD = isSleeveless ? 0.194 : isPuffSleeve ? 0.236 : 0.214;

    // Upper sleeve: generous smooth shoulder cap tucked snugly into torso, crisp sleeve cuff toward elbow
    addMesh(
      upperContainer,
      getShoulderSleeveGeo(upperW, 0.252, upperD, isSleeveless ? 0.062 : 0.068, 0.022),
      upperArmMat,
      0,
      -0.095,
      0,
      0,
      0,
      side * 0.04,
      'ArmUpper',
    );

    // Chamfered elbow bridge
    addMesh(
      upperContainer,
      getRoundedBox(0.180, 0.120, 0.180, 0.042, 2),
      forearmMat,
      side * 0.012,
      -0.232,
      0,
      0,
      0,
      0,
      side < 0 ? 'ElbowCapLeft' : 'ElbowCapRight',
    );

    // Articulated Elbow Pivot (uniform scale 1,1,1 to avoid shear on X rotation)
    const elbowPivot = new THREE.Group();
    elbowPivot.name = side < 0 ? 'ElbowLeftPivot' : 'ElbowRightPivot';
    elbowPivot.position.set(side * 0.012 * armSx, -0.232 * armSy, 0);
    pivot.add(elbowPivot);

    const forearmContainer = new THREE.Group();
    forearmContainer.scale.set(armSx, armSy, armSz);
    elbowPivot.add(forearmContainer);

    // Longer forearm reaching cleanly down to mid-thigh without hip collision
    addMesh(
      forearmContainer,
      getRoundedBox(0.180, 0.230, 0.180, 0.026, 2),
      forearmMat,
      side * 0.012,
      -0.095,
      0,
      0,
      0,
      side * 0.03,
      'ArmLower',
    );

    // Signature crisp white sleeve band + rolled cuff
    if (!isShortSleeve && !isSleeveless) {
      addMesh(
        forearmContainer,
        getRoundedBox(0.214, 0.044, 0.214, 0.015, 2),
        topSecondary,
        side * 0.014,
        -0.118,
        0,
        0,
        0,
        side * 0.03,
        'ArmStripe',
      );
      addMesh(
        forearmContainer,
        getRoundedBox(0.220, 0.042, 0.220, 0.015, 2),
        topPrimary,
        side * 0.016,
        -0.154,
        0,
        0,
        0,
        side * 0.03,
        'ArmCuff',
      );
    }

    // Chunky blocky fist reaching mid-thigh level cleanly outside the hip silhouette
    addMesh(
      forearmContainer,
      getRoundedBox(0.202, 0.180, 0.202, 0.030, 2),
      skinMat,
      side * 0.018,
      -0.275,
      0.014,
      0,
      0,
      side * 0.03,
      side < 0 ? 'HandLeft' : 'HandRight',
    );
    // Thumb block on inner-front side of fist
    addMesh(
      forearmContainer,
      getRoundedBox(0.072, 0.094, 0.086, 0.020, 2),
      skinMat,
      side * 0.018 - side * 0.086,
      -0.252,
      0.074,
      0.14,
      0,
      side * 0.03,
      side < 0 ? 'ThumbLeft' : 'ThumbRight',
    );
    // Subtle curled finger ridge on front lower fist
    addMesh(
      forearmContainer,
      getRoundedBox(0.150, 0.074, 0.054, 0.016, 2),
      skinMat,
      side * 0.018,
      -0.295,
      0.093,
      0,
      0,
      side * 0.03,
      side < 0 ? 'FingersLeft' : 'FingersRight',
    );

    return { elbowPivot, forearmContainer };
  };
  const armLeftBuilt = buildArm(armLeftPivot, -1);
  const armRightBuilt = buildArm(armRightPivot, 1);

  // ---------------- 5. BOTTOM CLOTHING & FOOTWEAR ----------------
  const bottomAsset = assetMap.get(config.clothing.bottom.assetId);
  const botC = config.clothing.bottom.colors;
  const botPrimary = regMat(makeMat(botC, bottomAsset?.material.roughness ?? 0.72, bottomAsset?.material.metalness ?? 0.02, true, maxAnisotropy));
  const botSecondary = regMat(makeMat(botC.secondary, 0.72, 0.02));
  const botAccent = regMat(makeMat(botC.accent, 0.4, 0.2));

  const hipWidthFactor = torsoSx;
  const hipDepthFactor = torsoSz;
  const cLeftX = bodyProps.torsoChamferLeftX ?? 0;
  const cLeftZ = bodyProps.torsoChamferLeftZ ?? 0;
  const cRightX = bodyProps.torsoChamferRightX ?? 0;
  const cRightZ = bodyProps.torsoChamferRightZ ?? 0;

  // Blunt downward-triangle pelvis matching torso width, depth & front chamfers automatically
  addMesh(
    pelvis,
    getBluntTrianglePelvisGeo(
      0.525 * hipWidthFactor,
      0.548 * hipWidthFactor,
      0.115 * Math.min(1, hipWidthFactor / 0.52),
      0.095,
      0.036,
      0.32 * hipDepthFactor,
      0.34 * hipDepthFactor,
      0.018,
      cLeftX,
      cLeftZ,
      cRightX,
      cRightZ,
    ),
    botPrimary,
    0,
    0.015,
    0,
    0,
    0,
    0,
    'WaistBand',
  );

  const botKind = bottomAsset?.modelKind || 'bottom_pants';
  const wearableHelpers: WearableGeoHelpers = {
    getRoundedBox,
    getChamferedTorsoGeo,
    getLongSkirtGeo,
    getAsymmetricFlareBoxGeo,
    addMesh,
    addCircularCollar,
    skinMat,
  };

  // Skirt or specialized waist/belt overlays
  if (
    buildExtraBottomPelvisDetails(wearableHelpers, {
      pelvis,
      kind: botKind,
      botPrimary,
      botSecondary,
      botAccent,
      hipWidthFactor,
      hipDepthFactor,
      bodyHeight,
      legSy,
      thighSx,
      thighSz,
      calfSx,
      calfSz,
      cLeftX,
      cLeftZ,
      cRightX,
      cRightZ,
      livingParts,
    })
  ) {
    // Handled by extra bottom pelvis builder
  } else if (bottomAsset?.modelKind === 'bottom_adventurer') {
    addMesh(
      pelvis,
      getChamferedTorsoGeo(0.68 * hipWidthFactor, 0.24 * bodyHeight, 0.46 * hipDepthFactor, 0.05, cLeftX, cLeftZ, cRightX, cRightZ, 0, 0),
      botPrimary,
      0,
      -0.12 * bodyHeight,
      0,
      0,
      0,
      0,
      'PleatedSkirt',
    );
    addMesh(
      pelvis,
      getChamferedTorsoGeo(0.69 * hipWidthFactor, 0.05 * bodyHeight, 0.47 * hipDepthFactor, 0.02, cLeftX, cLeftZ, cRightX, cRightZ, 0, 0),
      botSecondary,
      0,
      -0.21 * bodyHeight,
      0,
      0,
      0,
      0,
      'SkirtTrim',
    );
  } else if (bottomAsset?.modelKind === 'bottom_long_skirt') {
    const skirtTopW = 0.56 * hipWidthFactor;
    const skirtTopD = 0.355 * hipDepthFactor;
    const skirtBotW = Math.max(0.78 * hipWidthFactor, 0.72 * Math.max(thighSx, calfSx));
    const skirtBotD = Math.max(0.58 * hipDepthFactor, 0.52 * Math.max(thighSz, calfSz));
    const bodyH = Math.max(0.30, 0.43 * legSy);
    const hemH = 0.062;
    const midW = THREE.MathUtils.lerp(skirtTopW, skirtBotW, 0.88);
    const midD = THREE.MathUtils.lerp(skirtTopD, skirtBotD, 0.88);

    // Fixed high waistband + front bow detail anchored to pelvis
    addMesh(
      pelvis,
      getChamferedTorsoGeo(skirtTopW * 1.01, 0.070, skirtTopD * 1.01, 0.02, cLeftX, cLeftZ, cRightX, cRightZ, 0, 0),
      botSecondary,
      0,
      0.045,
      0,
      0,
      0,
      0,
      'LongSkirtWaist',
    );
    const bowZ = skirtTopD * 0.51;
    addMesh(pelvis, getRoundedBox(0.075, 0.042, 0.026, 0.012, 2), botAccent, -0.04, 0.043, bowZ, 0, 0, 0.22, 'SkirtBowL');
    addMesh(pelvis, getRoundedBox(0.075, 0.042, 0.026, 0.012, 2), botAccent, 0.04, 0.043, bowZ, 0, 0, -0.22, 'SkirtBowR');
    addMesh(pelvis, getRoundedBox(0.036, 0.038, 0.032, 0.012, 2), botAccent, 0, 0.043, bowZ + 0.004, 0, 0, 0, 'SkirtBowKnot');

    // Swaying pleated maxi skirt drape + contrasting bottom border hem
    const skirtPivot = new THREE.Group();
    skirtPivot.name = 'LongSkirtPivot';
    skirtPivot.position.set(0, 0.045, 0);
    pelvis.add(skirtPivot);

    addMesh(
      skirtPivot,
      getLongSkirtGeo(skirtTopW, midW, bodyH, skirtTopD, midD, 14, 0.038),
      botPrimary,
      0,
      -bodyH / 2,
      0,
      0,
      0,
      0,
      'LongSkirtBody',
    );
    addMesh(
      skirtPivot,
      getLongSkirtGeo(midW * 0.992, skirtBotW, hemH, midD * 0.992, skirtBotD, 14, 0.038),
      botSecondary,
      0,
      -bodyH - hemH / 2 + 0.008,
      0,
      0,
      0,
      0,
      'LongSkirtHem',
    );

    livingParts.longSkirt = skirtPivot;
  }

  const shoeAsset = assetMap.get(config.clothing.shoes.assetId);
  const shoeC = config.clothing.shoes.colors;
  const shoePrimary = regMat(makeMat(shoeC, shoeAsset?.material.roughness ?? 0.5, shoeAsset?.material.metalness ?? 0.05, true, maxAnisotropy));
  const shoeSecondary = regMat(makeMat(shoeC.secondary, 0.55, 0.02));
  const shoeAccent = regMat(makeMat(shoeC.accent, 0.35, 0.2));
  const shoeCollarColor = new THREE.Color(shoeC.primary || '#EF4444').multiplyScalar(0.38);
  const shoeCollar = regMat(
    new THREE.MeshStandardMaterial({
      color: shoeCollarColor,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );

  const buildLeg = (pivot: THREE.Group, side: -1 | 1) => {
    const thighContainer = new THREE.Group();
    thighContainer.scale.set(thighSx, legSy, thighSz);
    pivot.add(thighContainer);

    const isShorts = isShortsBottom(bottomAsset?.modelKind);
    const isHakama = isHakamaBottom(bottomAsset?.modelKind);
    const hakamaMul = isHakama ? 1.22 : 1.0;
    const shinMat = isShorts ? skinMat : botPrimary;

    // Uniform center gap from crotch down to soles; widening expands outward only!
    const pivotDistFromCenter = 0.155;
    const innerTarget = 0.042;
    const innerAlignedX = (avgW: number, target = innerTarget) =>
      side * (target + avgW / 2 - pivotDistFromCenter);
    const shinInnerAlignedX = (avgW: number, target = innerTarget) =>
      side * (((target - pivotDistFromCenter) * thighSx) / calfSx + avgW / 2);

    // Co-linear thigh -> knee -> shin taper keeping inner walls vertical and outer walls straight without a knee step
    const hipTopTuckW = Math.min(1, hipWidthFactor / (thighSx * 0.82));
    const hipTopTuckD = Math.min(1, hipDepthFactor / (thighSz * 0.82));
    const thighTopW = 0.184 * hipTopTuckW * (isHakama ? 1.12 : 1);
    const thighBotW = (isShorts ? 0.214 : 0.222) * hakamaMul;
    const thighAvgW = (thighTopW + thighBotW) / 2;
    const thighH = isShorts ? 0.23 : 0.265;
    const thighX = innerAlignedX(thighAvgW);
    // Strictly straight and vertical symmetric thigh column
    const thighUniformW = (thighTopW + thighBotW) / 2;
    const thighUniformD = (0.184 * hipTopTuckD * (isHakama ? 1.12 : 1) + (isShorts ? 0.216 : 0.224) * hakamaMul) / 2;
    addMesh(
      thighContainer,
      getAsymmetricFlareBoxGeo(
        thighUniformW,
        thighUniformW,
        thighH,
        thighUniformD,
        thighUniformD,
        0.020,
        0,
        isShorts ? 'both' : 'top',
      ),
      botPrimary,
      thighX,
      isShorts ? -0.115 : -0.1325,
      0,
      0,
      0,
      0,
      'Thigh',
    );

    // Recessed knee bridge blending cleanly between thigh and calf thickness
    const baseKneeW = (isShorts ? 0.200 : 0.208) * hakamaMul;
    const baseKneeD = (isShorts ? 0.196 : 0.208) * hakamaMul;
    const kneeW = THREE.MathUtils.lerp(baseKneeW, baseKneeW * (calfSx / thighSx), 0.35);
    const kneeD = THREE.MathUtils.lerp(baseKneeD, baseKneeD * (calfSz / thighSz), 0.35);
    addMesh(
      thighContainer,
      getRoundedBox(kneeW, 0.12, kneeD, 0.034, 2),
      shinMat,
      innerAlignedX(kneeW),
      -0.265,
      0,
      0,
      0,
      0,
      side < 0 ? 'KneeCapLeft' : 'KneeCapRight',
    );

    // Cargo pocket block hugging outer thigh wall
    const thighOuterX = thighX + side * (thighAvgW / 2);
    if (bottomAsset?.modelKind === 'bottom_cargo') {
      addMesh(
        thighContainer,
        getRoundedBox(0.045, 0.13, 0.12, 0.012, 2),
        botSecondary,
        thighOuterX + side * 0.010,
        -0.165,
        0,
        0,
        0,
        -side * 0.142,
        'CargoPocket',
      );
    }

    // Track stripe or signature jeans vertical side seam stripe (upper segment)
    if (bottomAsset?.modelKind === 'bottom_sport') {
      addMesh(
        thighContainer,
        getRoundedBox(0.024, 0.20, 0.05, 0.008, 1),
        botSecondary,
        thighOuterX,
        -0.14,
        0,
        0,
        0,
        -side * 0.142,
        'TrackStripeUpper',
      );
    } else if (bottomAsset?.modelKind === 'bottom_jeans') {
      addMesh(
        thighContainer,
        getRoundedBox(0.022, 0.20, 0.05, 0.008, 1),
        botAccent,
        thighOuterX,
        -0.14,
        0,
        0,
        0,
        -side * 0.142,
        'JeansSideStripeUpper',
      );
    }

    // Articulated Knee Pivot (uniform scale 1,1,1 to avoid shear on X rotation)
    const kneePivot = new THREE.Group();
    kneePivot.name = side < 0 ? 'KneeLeftPivot' : 'KneeRightPivot';
    kneePivot.position.set(0, -0.265 * legSy, 0);
    pivot.add(kneePivot);

    const shinContainer = new THREE.Group();
    shinContainer.scale.set(calfSx, legSy, calfSz);
    kneePivot.add(shinContainer);

    // Lower shin / calf driven by independent Betis (calves) scale, bridging smoothly from thigh at knee
    const rawShinTopW = (isShorts ? 0.204 : 0.222) * hakamaMul;
    const rawShinTopD = (isShorts ? 0.204 : 0.224) * hakamaMul;
    const shinTopW = THREE.MathUtils.lerp(rawShinTopW, rawShinTopW * (thighSx / calfSx), 0.7);
    const shinTopD = THREE.MathUtils.lerp(rawShinTopD, rawShinTopD * (thighSz / calfSz), 0.7);
    const shinBotW = (isShorts ? 0.238 : 0.260) * (isHakama ? 1.24 : 1);
    const shinBotD = (isShorts ? 0.236 : 0.260) * (isHakama ? 1.24 : 1);
    const shinAvgW = (shinTopW + shinBotW) / 2;
    const shinH = isShorts ? 0.215 : 0.190;
    const shinX = shinInnerAlignedX(shinAvgW);
    const shinTilt = Math.atan2(shinBotW - shinTopW, shinH);
    addMesh(
      shinContainer,
      getAsymmetricFlareBoxGeo(
        shinTopW,
        shinBotW,
        shinH,
        shinTopD,
        shinBotD,
        0.020,
        side,
        isShorts ? 'both' : 'bottom',
      ),
      shinMat,
      shinX,
      isShorts ? -0.085 : -0.095,
      0,
      0,
      0,
      0,
      'Shin',
    );
    // Lower side stripes on outer calf wall
    const shinOuterX = shinX + side * (shinAvgW / 2);
    if (
      buildExtraBottomLegDetails(
        wearableHelpers,
        botKind,
        side,
        thighContainer,
        shinContainer,
        thighOuterX,
        thighX,
        shinOuterX,
        shinTilt,
        shinInnerAlignedX,
        botPrimary,
        botSecondary,
        botAccent,
      )
    ) {
      // Handled by extra bottom leg details
    } else if (bottomAsset?.modelKind === 'bottom_sport') {
      addMesh(
        shinContainer,
        getRoundedBox(0.026, 0.175, 0.055, 0.008, 1),
        botSecondary,
        shinOuterX,
        -0.095,
        0,
        0,
        0,
        -side * shinTilt,
        'TrackStripeLower',
      );
    } else if (bottomAsset?.modelKind === 'bottom_jeans') {
      addMesh(
        shinContainer,
        getRoundedBox(0.024, 0.175, 0.055, 0.008, 1),
        botAccent,
        shinOuterX,
        -0.095,
        0,
        0,
        0,
        -side * shinTilt,
        'JeansSideStripeLower',
      );
    }

    // Bold flared rolled denim cuff expanding outward and larger toward bottom above sneaker
    if (bottomAsset?.modelKind === 'bottom_jeans') {
      const cuffTopW = 0.264;
      const cuffBotW = 0.315;
      const cuffAvgW = (cuffTopW + cuffBotW) / 2;
      addMesh(
        shinContainer,
        getAsymmetricFlareBoxGeo(cuffTopW, cuffBotW, 0.135, 0.260, 0.305, 0.022, side),
        botSecondary,
        shinInnerAlignedX(cuffAvgW, 0.040),
        -0.145,
        0,
        0,
        0,
        0,
        'JeansCuff',
      );
    }

    // Seamless bare ankle column bridging lower shin cleanly into sandal foot across all calf/shoe sizes
    if (shoeAsset?.modelKind === 'shoes_sandals') {
      const ankleTopY = -0.145;
      const ankleBotY = -0.26 - 0.012 * shoeSize;
      const ankleH = ankleTopY - ankleBotY;
      const ankleCenterY = (ankleTopY + ankleBotY) / 2;
      const ankleTopW = Math.min(shinBotW * 0.82, 0.215);
      const ankleBotW = 0.200 * shoeSize;
      const ankleTopD = Math.min(shinBotD * 0.80, 0.220);
      const ankleBotD = 0.192 * shoeSize;
      addMesh(
        shinContainer,
        getAsymmetricFlareBoxGeo(ankleTopW, ankleBotW, ankleH, ankleTopD, ankleBotD, 0.022, side, 'both'),
        skinMat,
        shinInnerAlignedX((ankleTopW + ankleBotW) / 2, 0.044),
        ankleCenterY,
        -0.008 * shoeSize,
        0,
        0,
        0,
        'BareAnkleBridge',
      );
    }

    // Footwear attached to kneePivot: sandals preserve original sizing, all shoes follow leg width/depth closely
    const shoeGroup = new THREE.Group();
    const isSandal = shoeAsset?.modelKind === 'shoes_sandals';
    const shinBottomY = (isShorts ? -0.085 - 0.215 / 2 : -0.095 - 0.190 / 2) * legSy;
    if (isSandal) {
      const shoeLocalX = shinInnerAlignedX(0.240 * shoeSize, 0.088) * calfSx;
      shoeGroup.position.set(shoeLocalX, shinBottomY, 0.045 * shoeSize * calfSz);
      shoeGroup.scale.setScalar(shoeSize);
    } else {
      const legBottomCenterX = shinInnerAlignedX(shinBotW) * calfSx;
      const shoeScaleX = (shinBotW * calfSx) / 0.250;
      const shoeScaleZ = (shinBotD * calfSz) / 0.250;
      shoeGroup.position.set(legBottomCenterX, shinBottomY, 0);
      shoeGroup.scale.set(shoeScaleX, shoeSize, shoeScaleZ);
    }
    kneePivot.add(shoeGroup);

    buildFootwearGeometry(
      shoeGroup,
      shoeAsset?.modelKind || 'shoes_sneakers',
      shoePrimary,
      shoeSecondary,
      shoeAccent,
      skinMat,
      shoeCollar,
    );
    applyTransform(shoeGroup, config.clothing.shoes.transform);

    return { kneePivot, shinContainer, shoeGroup };
  };
  const legLeftBuilt = buildLeg(legLeftPivot, -1);
  const legRightBuilt = buildLeg(legRightPivot, 1);

  // Measure exact bottom of both shoe soles in root space so footwear sits 100% flush on y = 0.000
  root.updateMatrixWorld(true);
  const soleBounds = new THREE.Box3();
  soleBounds.expandByObject(legLeftBuilt.shoeGroup);
  soleBounds.expandByObject(legRightBuilt.shoeGroup);
  if (!soleBounds.isEmpty() && Number.isFinite(soleBounds.min.y)) {
    basePelvisY -= soleBounds.min.y;
    pelvis.position.y = basePelvisY;
    root.updateMatrixWorld(true);
  }

  // ---------------- 6. SIGNATURE DETAIL ----------------
  const sigAsset = assetMap.get(config.signature.assetId);
  if (sigAsset) {
    const sc = config.signature.colors;
    const sigPrimary = regMat(makeMat(sc, sigAsset.material.roughness, sigAsset.material.metalness));
    const sigSecondary = regMat(makeMat(sc.secondary, 0.4, 0.3));
    buildSignatureGeometry(
      sigAsset.modelKind,
      torsoBaseGroup,
      armRightBuilt.forearmContainer,
      legLeftBuilt.shoeGroup,
      legRightBuilt.shoeGroup,
      sigPrimary,
      sigSecondary,
      regGeo,
    );
  }

  // ---------------- 7. ACCESSORIES (MULTI-SLOT, NON-COLLIDING) ----------------
  config.accessories.forEach((accId) => {
    const acc = assetMap.get(accId);
    if (!acc) return;
    const custom = config.accessoryCustomizations[accId];
    const ac = custom?.colors || acc.defaultColors;
    const accP = regMat(makeMat(ac, acc.material.roughness, acc.material.metalness));
    let accS: THREE.MeshStandardMaterial;
    if (acc.slot === 'head_face') {
      const mk = acc.modelKind;
      if (mk === 'acc_glasses_round_sun') {
        accS = regMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(ac.secondary),
            roughness: 0.08,
            metalness: 0.25,
            transparent: true,
            opacity: 0.94,
          }),
        );
      } else if (mk === 'acc_glasses_tinted_sun' || mk === 'acc_glasses_visor_angular') {
        accS = regMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(ac.secondary),
            roughness: 0.08,
            metalness: 0.15,
            transparent: true,
            opacity: 0.68,
            depthWrite: false,
          }),
        );
      } else if (mk === 'acc_glasses_steampunk') {
        accS = regMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(ac.secondary),
            roughness: 0.12,
            metalness: 0.2,
            emissive: new THREE.Color(ac.secondary),
            emissiveIntensity: 0.25,
            transparent: true,
            opacity: 0.85,
          }),
        );
      } else {
        accS = regMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(ac.secondary),
            roughness: 0.06,
            metalness: 0.1,
            transparent: true,
            opacity: 0.18,
            depthWrite: false,
          }),
        );
      }
    } else {
      accS = regMat(makeMat(ac.secondary, acc.material.roughness, acc.material.metalness));
    }
    const accA = regMat(makeMat(ac.accent, 0.3, 0.4));

    const accGroup = new THREE.Group();
    accGroup.name = `Accessory_${acc.id}`;

    if (acc.customGltfDataUrl) {
      loadCustomGltf(acc.customGltfDataUrl).then((g) => {
        if (g) accGroup.add(g);
      });
    } else {
      buildAccessoryGeometry(accGroup, acc.modelKind, accP, accS, accA, regGeo, livingParts);
    }

    if (acc.slot === 'head_face') {
      accGroup.position.set(
        0,
        (isSculptedHeadMode ? headH * 0.48 + 0.036 : 0.304) +
          0.044 * faceCompY +
          (config.face.glassesOffsetY ?? 0) +
          (usingActiveCustomGlb ? (customHeadCfg?.offsetY ?? 0) : 0),
        (isSculptedHeadMode ? headD * 0.57 : 0.36) + (usingActiveCustomGlb ? (customHeadCfg?.offsetZ ?? 0) : 0),
      );
      accGroup.scale.set(
        isSculptedHeadMode ? (headW / 0.62) * 0.88 : 1,
        earCompY * (isSculptedHeadMode ? 0.92 : 1),
        1,
      );
      headGroup.add(accGroup);
    } else if (acc.slot === 'head_ears') {
      accGroup.position.set(0, 0.300, -0.02);
      headGroup.add(accGroup);
    } else if (acc.slot === 'torso_back') {
      accGroup.position.set(0, 0.24, -0.22);
      torsoBaseGroup.add(accGroup);
    } else if (acc.slot === 'torso_chest') {
      accGroup.position.set(0.17, 0.31, isOpenJacketTop ? 0.214 : 0.195);
      torsoBaseGroup.add(accGroup);
    } else if (acc.slot === 'neck') {
      accGroup.position.set(0, 0.46, 0);
      torsoBaseGroup.add(accGroup);
    } else if (acc.slot === 'wrist_right') {
      accGroup.position.set(0.016, -0.176, 0);
      armRightBuilt.forearmContainer.add(accGroup);
    } else if (acc.slot === 'hands') {
      const gloveL = accGroup.clone();
      gloveL.position.set(-0.018, -0.275, 0.014);
      armLeftBuilt.forearmContainer.add(gloveL);
      accGroup.position.set(0.018, -0.275, 0.014);
      armRightBuilt.forearmContainer.add(accGroup);
    }

    if (custom?.transform) applyTransform(accGroup, custom.transform);
  });

  // ---------------- 8. SPECIAL ITEMS & LIVING COMPANIONS ----------------
  config.specialItems.forEach((spId) => {
    const sp = assetMap.get(spId);
    if (!sp) return;
    const custom = config.specialCustomizations[spId];
    const sc = custom?.colors || sp.defaultColors;
    const spP = regMat(makeMat(sc, sp.material.roughness, sp.material.metalness));
    const spS = regMat(makeMat(sc.secondary, 0.4, 0.1));
    const spA = regMat(makeMat(sc.accent, 0.25, 0.45));

    const spGroup = new THREE.Group();
    spGroup.name = `Special_${sp.id}`;
    buildSpecialItemGeometry(spGroup, sp.modelKind, spP, spS, spA, livingParts, regMat);

    if (sp.slot === 'companion_orbit') {
      companionSocket.add(spGroup);
    } else {
      groundFxSocket.add(spGroup);
    }
    if (custom?.transform) applyTransform(spGroup, custom.transform);
  });

  // ---------------- 9. INITIAL FACE RENDER & STATS ----------------
  faceTexture.render(
    config.face,
    config.skinColor,
    { blinkAmount: 0, lookX: 0, lookY: 0, mouthOpenDelta: 0 },
    isMech,
  );

  // Compute exact triangle & material count for performance telemetry
  let triangles = 0;
  const matSet = new Set<THREE.Material>();
  let activeParts = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      activeParts++;
      const mesh = obj as THREE.Mesh;
      const g = mesh.geometry;
      if (g.index) triangles += g.index.count / 3;
      else if (g.attributes.position) triangles += g.attributes.position.count / 3;
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => matSet.add(m));
      else matSet.add(mesh.material);
    }
  });

  const dispose = () => {
    faceTexture.dispose();
    createdMaterials.forEach((m) => m.dispose());
    createdGeometries.forEach((g) => g.dispose());
  };

  return {
    root,
    pelvis,
    basePelvisY,
    torsoPivot,
    neckPivot,
    headGroup,
    armLeftPivot,
    armRightPivot,
    elbowLeftPivot: armLeftBuilt.elbowPivot,
    elbowRightPivot: armRightBuilt.elbowPivot,
    legLeftPivot,
    legRightPivot,
    kneeLeftPivot: legLeftBuilt.kneePivot,
    kneeRightPivot: legRightBuilt.kneePivot,
    carrySocket,
    companionSocket,
    groundFxSocket,
    expressionSocket,
    livingParts,
    faceTexture,
    isMech,
    stats: {
      triangles: Math.round(triangles),
      materials: matSet.size,
      drawCalls: activeParts,
      activeParts,
    },
    dispose,
  };
}

// =========================================================================
// PART BUILDERS (MODULAR LOW-POLY GEOMETRY)
// =========================================================================

function buildHairGeometry(
  parent: THREE.Group,
  kind: string,
  main: THREE.Material,
  dark: THREE.Material,
  accent: THREE.Material,
  _skin: THREE.Material,
  trim: THREE.Material,
  livingParts: CharacterRig['livingParts'],
  hasHat = false,
  isAnimeHead = false,
) {
  if (kind === 'hair_none') return;
  const isTwoTone = kind === 'hair_two_tone';
  const crownLiftY = isAnimeHead ? 0.008 : 0;
  const isShortFadeBack =
    kind === 'hair_frosted_tips' ||
    kind === 'hair_samurai' ||
    kind === 'hair_curly_fade' ||
    kind === 'hair_cyber_glow' ||
    kind === 'hair_caesar' ||
    kind === 'hair_slicked_back' ||
    kind === 'hair_punk_mohawk' ||
    kind === 'hair_topknot' ||
    kind === 'hair_dino_spikes' ||
    kind === 'hair_anime_naruto' ||
    kind === 'hair_anime_sasuke' ||
    kind === 'hair_anime_goku' ||
    kind === 'hair_anime_vegeta' ||
    kind === 'hair_anime_gojo' ||
    kind === 'hair_anime_levi';

  // Softly domed hair crown fitted around 0.78 x 0.62 x 0.70 chibi block head (or Anime 3D contoured dome)
  if (hasHat) {
    addMesh(parent, getDomedHairCapGeo(0.68, 0.11, 0.62), main, 0, 0.60 + crownLiftY, -0.02, 0, 0, 0, 'HairCrown');
  } else if (isTwoTone) {
    // Split crown: left half primary, right half secondary
    addMesh(parent, getDomedHairCapGeo(0.42, 0.20, 0.76), main, -0.205, 0.58 + crownLiftY, -0.01, 0, 0, 0, 'HairCrownL');
    addMesh(parent, getDomedHairCapGeo(0.42, 0.20, 0.76), dark, 0.205, 0.58 + crownLiftY, -0.01, 0, 0, 0, 'HairCrownR');
    addMesh(parent, getTaperedHairStrandGeo(0.18, 0.30, 0.08, 0.32, 0.45, 0.04, -0.02), main, -0.15, 0.64 + crownLiftY, 0.06, -1.28, -0.18, 0.22);
    addMesh(parent, getTaperedHairStrandGeo(0.18, 0.30, 0.08, 0.32, 0.45, 0.04, 0.02), dark, 0.15, 0.64 + crownLiftY, 0.06, -1.28, 0.18, -0.22);
  } else if (kind === 'hair_punk_mohawk') {
    // Low close-cropped stubble base along center/top so mohawk crest pops without forehead Z-fighting
    addMesh(parent, getDomedHairCapGeo(0.76, 0.11, 0.68), dark, 0, 0.59 + crownLiftY, -0.01, 0, 0, 0, 'HairCrown');
  } else {
    const capH = kind === 'hair_caesar' ? 0.14 : 0.20;
    addMesh(parent, getDomedHairCapGeo(0.83, capH, 0.76), main, 0, 0.58 + crownLiftY, -0.01, 0, 0, 0, 'HairCrown');
    if (
      kind !== 'hair_curly_fade' &&
      kind !== 'hair_caesar' &&
      kind !== 'hair_anime_vegeta' &&
      kind !== 'hair_anime_goku' &&
      kind !== 'hair_anime_naruto' &&
      kind !== 'hair_anime_gojo'
    ) {
      addMesh(parent, getTaperedHairStrandGeo(0.18, 0.30, 0.08, 0.32, 0.45, 0.04, -0.02), main, -0.14, 0.64 + crownLiftY, 0.06, -1.28, -0.18, 0.22);
      addMesh(parent, getTaperedHairStrandGeo(0.17, 0.32, 0.08, 0.30, 0.45, 0.04, 0.02), dark, 0.12, 0.64 + crownLiftY, 0.06, -1.28, 0.18, -0.22);
      addMesh(parent, getTaperedHairStrandGeo(0.16, 0.28, 0.075, 0.28, 0.4, 0.035, 0), main, 0.0, 0.65 + crownLiftY, -0.04, 1.32, 0, 0);
    }
  }

  // Style-aware layered back nape strands (skip full back curtain on punk mohawk)
  if (kind !== 'hair_punk_mohawk') {
    const backH = isShortFadeBack ? 0.20 : 0.44;
    const backStrands = [
      { x: -0.31, w: 0.15, h: backH - 0.02, d: 0.10, rz: -0.08, ry: 0.18, mat: isTwoTone ? main : dark },
      { x: -0.18, w: 0.17, h: backH, d: 0.12, rz: -0.04, ry: 0.08, mat: isShortFadeBack ? dark : main },
      { x: -0.05, w: 0.18, h: backH + 0.02, d: 0.13, rz: 0, ry: 0, mat: isTwoTone ? main : dark },
      { x: 0.09, w: 0.18, h: backH + 0.01, d: 0.13, rz: 0.03, ry: -0.06, mat: isTwoTone || isShortFadeBack ? dark : main },
      { x: 0.22, w: 0.16, h: backH - 0.01, d: 0.12, rz: 0.06, ry: -0.12, mat: dark },
      { x: 0.33, w: 0.14, h: backH - 0.03, d: 0.10, rz: 0.10, ry: -0.20, mat: isTwoTone ? dark : main },
    ];
    backStrands.forEach((s) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(s.w, s.h, s.d, 0.44, 0.45, -0.025, 0),
        s.mat,
        s.x,
        0.58 - s.h * 0.48,
        -0.33,
        -0.06,
        s.ry,
        s.rz,
        'HairBackStrand',
      );
    });

    // Continuous over-ear & behind-ear side hair bridging top crown cleanly to back nape hair
    ([-1, 1] as const).forEach((side) => {
      const sideMain = isTwoTone ? (side < 0 ? main : dark) : main;
      const sideDark = isTwoTone ? (side < 0 ? main : dark) : dark;
      const bridgeMat = isShortFadeBack ? sideDark : sideMain;

      // Upper temple / over-ear bridge (clears ear top y=0.288 while sealing gap up into crown)
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.110, 0.26, 0.56, 0.86, 0.94, 0, 0),
        bridgeMat,
        side * 0.384,
        0.43,
        -0.05,
        0,
        0,
        side * 0.03,
        'HairSideUpperBridge',
      );

      // Front temple corner bridge joining upper side bridge with front bangs
      if (
        kind !== 'hair_slicked_back' &&
        kind !== 'hair_samurai' &&
        kind !== 'hair_curly_fade' &&
        kind !== 'hair_anime_vegeta'
      ) {
        addMesh(
          parent,
          getTaperedHairStrandGeo(0.106, 0.24, 0.15, 0.75, 0.82, 0, 0),
          sideMain,
          side * 0.376,
          0.435,
          0.258,
          0,
          0,
          side * 0.03,
          'HairSideFrontBridge',
        );
      }

      // Behind-the-ear curved nape wrap connecting over-ear hair down into back hair
      if (isShortFadeBack) {
        addMesh(
          parent,
          getTaperedHairStrandGeo(0.102, 0.24, 0.18, 0.72, 0.80, -0.012, 0),
          sideDark,
          side * 0.378,
          0.34,
          -0.245,
          0,
          0,
          side * 0.04,
          'HairSideBackRear',
        );
        addMesh(
          parent,
          getTaperedHairStrandGeo(0.096, 0.20, 0.12, 0.70, 0.78, -0.008, 0),
          sideDark,
          side * 0.376,
          0.37,
          -0.15,
          0,
          0,
          side * 0.03,
          'HairSideBackMid',
        );
      } else {
        addMesh(
          parent,
          getTaperedHairStrandGeo(0.108, 0.38, 0.18, 0.72, 0.80, -0.015, 0),
          sideDark,
          side * 0.382,
          0.30,
          -0.255,
          0,
          0,
          side * 0.04,
          'HairSideBackRear',
        );
        addMesh(
          parent,
          getTaperedHairStrandGeo(0.102, 0.31, 0.13, 0.68, 0.78, -0.01, 0),
          sideMain,
          side * 0.380,
          0.34,
          -0.155,
          0,
          0,
          side * 0.03,
          'HairSideBackMid',
        );
      }
    });
  }

  // Helper for classic parted curtain bangs (hug curved anime forehead closer)
  const bangZShift = isAnimeHead ? -0.022 : 0;
  const bangPitchShift = isAnimeHead ? -0.05 : 0;
  const addCurtainBangs = (leftMat: THREE.Material, rightMat: THREE.Material) => {
    addMesh(parent, getTaperedHairStrandGeo(0.18, 0.22, 0.115, 0.28, 0.36, 0.035, -0.03), leftMat, -0.23, 0.50, 0.362 + bangZShift, -0.10 + bangPitchShift, 0, 0.22);
    addMesh(parent, getTaperedHairStrandGeo(0.14, 0.21, 0.115, 0.26, 0.36, 0.032, -0.02), leftMat, -0.09, 0.51, 0.368 + bangZShift, -0.11 + bangPitchShift, 0, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.14, 0.21, 0.115, 0.26, 0.36, 0.032, 0.02), rightMat, 0.09, 0.51, 0.368 + bangZShift, -0.11 + bangPitchShift, 0, -0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.18, 0.22, 0.115, 0.28, 0.36, 0.035, 0.03), rightMat, 0.23, 0.50, 0.362 + bangZShift, -0.10 + bangPitchShift, 0, -0.22);
  };

  if (kind === 'hair_short' || kind === 'hair_bob') {
    const bangs = [
      { x: -0.32, w: 0.13, h: 0.20, d: 0.11, rz: 0.10, rx: -0.09, mat: dark },
      { x: -0.21, w: 0.14, h: 0.22, d: 0.115, rz: 0.06, rx: -0.10, mat: main },
      { x: -0.09, w: 0.14, h: 0.19, d: 0.115, rz: 0.03, rx: -0.11, mat: dark },
      { x: 0.03, w: 0.15, h: 0.21, d: 0.12, rz: -0.02, rx: -0.11, mat: main },
      { x: 0.16, w: 0.14, h: 0.20, d: 0.115, rz: -0.05, rx: -0.10, mat: dark },
      { x: 0.28, w: 0.13, h: 0.21, d: 0.11, rz: -0.09, rx: -0.09, mat: main },
      { x: 0.36, w: 0.10, h: 0.18, d: 0.10, rz: -0.14, rx: -0.08, mat: dark },
    ];
    bangs.forEach((b) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(b.w, b.h, b.d, 0.30, 0.38, 0.032, 0),
        b.mat,
        b.x,
        0.59 - b.h * 0.42,
        0.365 + bangZShift,
        b.rx + bangPitchShift,
        0,
        b.rz,
      );
    });
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.14, 0.30, 0.42, 0.02, -0.02), dark, -0.39, 0.43, 0.14, -0.05, 0, 0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.14, 0.30, 0.42, 0.02, 0.02), dark, 0.39, 0.43, 0.14, -0.05, 0, -0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.30, 0.16, 0.35, 0.45, -0.01, -0.025), main, -0.40, 0.41, -0.06, 0.04, 0, 0.08);
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.30, 0.16, 0.35, 0.45, -0.01, 0.025), main, 0.40, 0.41, -0.06, 0.04, 0, -0.08);

    if (kind === 'hair_bob') {
      addMesh(parent, getTaperedHairStrandGeo(0.13, 0.44, 0.22, 0.42, 0.55, 0.03, 0.035), main, -0.40, 0.30, 0.05, 0.06, 0, 0.04);
      addMesh(parent, getTaperedHairStrandGeo(0.13, 0.44, 0.22, 0.42, 0.55, 0.03, -0.035), main, 0.40, 0.30, 0.05, 0.06, 0, -0.04);
      [-0.25, -0.08, 0.09, 0.26].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.18, 0.40, 0.15, 0.48, 0.50, 0.045, 0), idx % 2 === 0 ? main : dark, bx, 0.22, -0.31, 0.08, 0, 0);
      });
    }
  } else if (kind === 'hair_long' || kind === 'hair_wavy' || kind === 'hair_wavy_long') {
    const isWavy = kind === 'hair_wavy' || kind === 'hair_wavy_long';
    addCurtainBangs(main, dark);
    // Flowing layered side locks down past cheeks/shoulders
    const sideLen = kind === 'hair_wavy_long' ? 0.58 : 0.46;
    addMesh(parent, getTaperedHairStrandGeo(0.13, sideLen, 0.16, 0.36, 0.45, 0.03, isWavy ? -0.05 : -0.015), dark, -0.40, 0.56 - sideLen / 2, 0.10, -0.04, 0, 0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.13, sideLen, 0.16, 0.36, 0.45, 0.03, isWavy ? 0.05 : 0.015), dark, 0.40, 0.56 - sideLen / 2, 0.10, -0.04, 0, -0.06);
    if (kind === 'hair_wavy_long') {
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.46, 0.14, 0.38, 0.45, 0.04, 0.04), main, -0.35, 0.28, 0.22, -0.06, 0, 0.12);
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.46, 0.14, 0.38, 0.45, 0.04, -0.04), main, 0.35, 0.28, 0.22, -0.06, 0, -0.12);
    }
    const backLen = kind === 'hair_wavy' ? 0.48 : 0.68;
    [-0.30, -0.18, -0.06, 0.06, 0.18, 0.30].forEach((bx, idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.155, backLen, 0.16, 0.38, 0.42, isWavy ? -0.055 : -0.025, isWavy ? (idx % 2 === 0 ? 0.035 : -0.035) : 0),
        idx % 2 === 0 ? main : dark,
        bx,
        0.46 - backLen / 2,
        -0.33,
        -0.06,
        0,
        bx * 0.15,
      );
    });
  } else if (kind === 'hair_spiky' || kind === 'hair_frost_icy' || kind === 'hair_wild_fire') {
    const isFire = kind === 'hair_wild_fire';
    const isIce = kind === 'hair_frost_icy';
    const spikeMat = isIce ? main : main;
    const tipMat = isFire || isIce ? accent : dark;
    const spikeH = isFire ? 0.36 : isIce ? 0.34 : 0.29;
    const spike = getTaperedHairStrandGeo(0.17, spikeH, 0.14, 0.14, 0.18, 0.035, 0);
    addMesh(parent, spike, spikeMat, -0.23, 0.66, 0.15, -2.55, 0, -0.38);
    addMesh(parent, spike, tipMat, 0, 0.72, 0.16, -2.52, 0, 0);
    addMesh(parent, spike, spikeMat, 0.23, 0.66, 0.15, -2.55, 0, 0.38);
    addMesh(parent, spike, dark, -0.16, 0.68, -0.08, 2.55, 0, -0.30);
    addMesh(parent, spike, dark, 0.16, 0.68, -0.08, 2.55, 0, 0.30);
    if (isFire || isIce) {
      addMesh(parent, getTaperedHairStrandGeo(0.15, 0.34, 0.13, 0.12, 0.15, 0.04, 0), tipMat, -0.11, 0.74, 0.04, -2.75, 0, -0.18);
      addMesh(parent, getTaperedHairStrandGeo(0.15, 0.34, 0.13, 0.12, 0.15, 0.04, 0), tipMat, 0.11, 0.74, 0.04, -2.75, 0, 0.18);
      addMesh(parent, getTaperedHairStrandGeo(0.13, 0.28, 0.12, 0.14, 0.20, 0.04, 0), spikeMat, -0.41, 0.55, 0.05, 0, 0, 0.65);
      addMesh(parent, getTaperedHairStrandGeo(0.13, 0.28, 0.12, 0.14, 0.20, 0.04, 0), spikeMat, 0.41, 0.55, 0.05, 0, 0, -0.65);
    }
    [-0.22, -0.08, 0.07, 0.21].forEach((bx, idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.13, 0.22, 0.115, 0.16, 0.22, 0.04, 0),
        isFire || isIce ? (idx % 2 === 0 ? accent : main) : idx % 2 === 0 ? main : dark,
        bx,
        0.51,
        0.362,
        -0.14,
        0,
        -bx * 0.35,
      );
    });
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.13, 0.22, 0.32, 0.02, -0.02), dark, -0.39, 0.42, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.13, 0.22, 0.32, 0.02, 0.02), dark, 0.39, 0.42, 0.12);
  } else if (kind === 'hair_frosted_tips' || kind === 'hair_cyber_glow') {
    const isCyber = kind === 'hair_cyber_glow';
    // Tapered clean fade sides + brushed-up frosted/cyber spikes on top
    const topSpikes: [number, number, number, number, number][] = [
      [-0.24, 0.68, 0.18, -2.55, -0.26],
      [-0.08, 0.71, 0.20, -2.45, -0.10],
      [0.09, 0.71, 0.20, -2.45, 0.10],
      [0.24, 0.68, 0.18, -2.55, 0.26],
      [-0.18, 0.70, 0.0, 2.65, -0.22],
      [0.0, 0.73, -0.02, 2.60, 0],
      [0.18, 0.70, 0.0, 2.65, 0.22],
    ];
    topSpikes.forEach(([x, y, z, rx, rz], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.14, 0.24, 0.12, 0.16, 0.22, 0.03, 0),
        idx % 2 === 0 ? accent : main,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
    // Short tapered fade sideburns above ears
    addMesh(parent, getTaperedHairStrandGeo(0.08, 0.17, 0.14, 0.35, 0.45, 0, 0), dark, -0.39, 0.48, 0.08);
    addMesh(parent, getTaperedHairStrandGeo(0.08, 0.17, 0.14, 0.35, 0.45, 0, 0), dark, 0.39, 0.48, 0.08);
    if (isCyber) {
      // Glowing neon side undercut circuit streaks
      addMesh(parent, getRoundedBox(0.03, 0.028, 0.24, 0.008, 1), accent, -0.405, 0.47, 0.02);
      addMesh(parent, getRoundedBox(0.03, 0.028, 0.24, 0.008, 1), accent, 0.405, 0.47, 0.02);
      addMesh(parent, getRoundedBox(0.03, 0.024, 0.16, 0.008, 1), accent, -0.405, 0.42, -0.02);
      addMesh(parent, getRoundedBox(0.03, 0.024, 0.16, 0.008, 1), accent, 0.405, 0.42, -0.02);
    }
  } else if (kind === 'hair_wolf_cut' || kind === 'hair_messy_shaggy' || kind === 'hair_mullet') {
    const isMullet = kind === 'hair_mullet';
    const isWolf = kind === 'hair_wolf_cut';
    if (isMullet) {
      // Straight chopped blunt fringe on forehead
      [-0.28, -0.14, 0.0, 0.14, 0.28].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.135, 0.17, 0.11, 0.58, 0.45, 0.02, 0), idx % 2 === 0 ? main : dark, bx, 0.52, 0.364, -0.09, 0, 0);
      });
    } else {
      // Feathered layered wolf / shaggy bangs
      [-0.30, -0.17, -0.04, 0.09, 0.22, 0.33].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.135, 0.22, 0.115, 0.22, 0.32, 0.038, (idx % 2 === 0 ? -0.02 : 0.02)), idx % 2 === 0 ? main : dark, bx, 0.50, 0.365, -0.11, 0, -bx * 0.28);
      });
    }
    // Flared cheek/side wolf wisps
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.34, 0.15, 0.25, 0.35, 0.03, -0.055), dark, -0.40, 0.38, 0.10, -0.05, 0, 0.16);
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.34, 0.15, 0.25, 0.35, 0.03, 0.055), dark, 0.40, 0.38, 0.10, -0.05, 0, -0.16);
    if (isWolf || kind === 'hair_messy_shaggy') {
      addMesh(parent, getTaperedHairStrandGeo(0.14, 0.24, 0.12, 0.22, 0.30, 0.03, -0.03), main, -0.41, 0.54, -0.02, 0, 0, 0.55);
      addMesh(parent, getTaperedHairStrandGeo(0.14, 0.24, 0.12, 0.22, 0.30, 0.03, 0.03), main, 0.41, 0.54, -0.02, 0, 0, -0.55);
    }
    if (isWolf || isMullet) {
      // Shaggy flared mullet tail behind neck
      [-0.26, -0.09, 0.09, 0.26].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.16, 0.44, 0.14, 0.28, 0.36, -0.045, bx * 0.12), idx % 2 === 0 ? main : dark, bx, 0.22, -0.33, -0.12, 0, bx * 0.25);
      });
    }
  } else if (kind === 'hair_side' || kind === 'hair_two_tone') {
    if (isTwoTone) {
      addCurtainBangs(main, dark);
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.34, 0.15, 0.30, 0.40, 0.02, -0.02), main, -0.39, 0.40, 0.10, 0, 0, 0.06);
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.34, 0.15, 0.30, 0.40, 0.02, 0.02), dark, 0.39, 0.40, 0.10, 0, 0, -0.06);
    } else {
      [-0.24, -0.11, 0.02, 0.14].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.14, 0.24 - idx * 0.015, 0.115, 0.28, 0.35, 0.036, -0.025), idx % 2 === 0 ? main : dark, bx, 0.50, 0.364, -0.10, 0, 0.24);
      });
      addMesh(parent, getTaperedHairStrandGeo(0.13, 0.16, 0.11, 0.30, 0.38, 0.025, 0.02), dark, 0.29, 0.54, 0.352, -0.10, 0, -0.22);
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.38, 0.16, 0.32, 0.40, 0.02, -0.025), main, -0.39, 0.37, 0.10, 0, 0, 0.06);
      addMesh(parent, getTaperedHairStrandGeo(0.10, 0.26, 0.13, 0.32, 0.40, 0.02, 0.015), dark, 0.39, 0.43, 0.08, 0, 0, -0.05);
    }
  } else if (kind === 'hair_curly' || kind === 'hair_curly_fade') {
    const isFade = kind === 'hair_curly_fade';
    const curlStrand = getTaperedHairStrandGeo(0.16, 0.19, 0.16, 0.65, 0.65, 0.03, 0);
    const coords: [number, number, number, number][] = isFade
      ? [
          [-0.26, 0.63, 0.24, 0.14], [-0.09, 0.65, 0.27, 0.05], [0.09, 0.65, 0.27, -0.05], [0.26, 0.63, 0.24, -0.14],
          [-0.28, 0.69, 0.02, 0.16], [0, 0.72, 0.06, 0], [0.28, 0.69, 0.02, -0.16],
          [-0.22, 0.66, -0.20, 0.12], [0, 0.69, -0.22, 0], [0.22, 0.66, -0.20, -0.12],
        ]
      : [
          [-0.31, 0.56, 0.26, 0.18], [-0.12, 0.58, 0.32, 0.08], [0.12, 0.58, 0.32, -0.08], [0.31, 0.56, 0.26, -0.18],
          [-0.39, 0.46, 0.08, 0.22], [0.39, 0.46, 0.08, -0.22],
          [-0.38, 0.32, 0.14, 0.15], [0.38, 0.32, 0.14, -0.15],
          [-0.25, 0.65, -0.18, 0.14], [0, 0.68, -0.20, 0], [0.25, 0.65, -0.18, -0.14],
          [-0.14, 0.70, 0.06, 0.08], [0.14, 0.70, 0.06, -0.08],
        ];
    coords.forEach(([x, y, z, rz], idx) => {
      addMesh(parent, curlStrand, idx % 2 === 0 ? main : dark, x, y, z, -0.10, 0, rz);
    });
    if (isFade) {
      addMesh(parent, getTaperedHairStrandGeo(0.07, 0.16, 0.14, 0.35, 0.45, 0, 0), dark, -0.39, 0.49, 0.08);
      addMesh(parent, getTaperedHairStrandGeo(0.07, 0.16, 0.14, 0.35, 0.45, 0, 0), dark, 0.39, 0.49, 0.08);
    }
  } else if (kind === 'hair_afro_puffs') {
    const puffMat = main;
    const puffGeo = getDomedHairCapGeo(0.32, 0.30, 0.32);
    // Twin round fluffy puffs on left & right crown with accent hair ties
    addMesh(parent, puffGeo, puffMat, -0.44, 0.67, -0.02);
    addMesh(parent, puffGeo, puffMat, 0.44, 0.67, -0.02);
    addMesh(parent, getRoundedBox(0.14, 0.06, 0.14, 0.02, 2), accent, -0.34, 0.62, -0.02, 0, 0, 0.55);
    addMesh(parent, getRoundedBox(0.14, 0.06, 0.14, 0.02, 2), accent, 0.34, 0.62, -0.02, 0, 0, -0.55);
    // Neat edge baby-curls along hairline
    [-0.24, -0.08, 0.08, 0.24].forEach((bx, idx) => {
      addMesh(parent, getTaperedHairStrandGeo(0.13, 0.12, 0.105, 0.45, 0.45, 0.02, 0), idx % 2 === 0 ? dark : main, bx, 0.56, 0.358, -0.09, 0, 0);
    });
  } else if (kind === 'hair_dreadlocks') {
    // Dreadlock rows hanging from front-side & back with bright beads
    const locGeo = getTaperedHairStrandGeo(0.10, 0.48, 0.10, 0.72, 0.72, 0.025, 0);
    const frontLocs = [-0.34, -0.22, 0.22, 0.34];
    frontLocs.forEach((lx, idx) => {
      const sideSign = lx < 0 ? -1 : 1;
      addMesh(parent, locGeo, idx % 2 === 0 ? main : dark, lx, 0.35, 0.24, -0.08, 0, sideSign * -0.14);
      addMesh(parent, getRoundedBox(0.115, 0.055, 0.115, 0.02, 2), idx % 2 === 0 ? accent : trim, lx + sideSign * 0.03, 0.24, 0.25);
    });
    [-0.41, -0.39, 0.39, 0.41].forEach((lx, idx) => {
      addMesh(parent, locGeo, idx % 2 === 0 ? dark : main, lx, 0.32, idx % 2 === 0 ? 0.04 : -0.14, 0, 0, lx < 0 ? 0.12 : -0.12);
    });
    [-0.26, -0.12, 0.02, 0.16, 0.28].forEach((bx, idx) => {
      addMesh(parent, getTaperedHairStrandGeo(0.11, 0.56, 0.11, 0.72, 0.72, -0.03, 0), idx % 2 === 0 ? main : dark, bx, 0.26, -0.33, -0.08, 0, 0);
      addMesh(parent, getRoundedBox(0.12, 0.05, 0.12, 0.02, 2), idx % 2 === 0 ? accent : trim, bx, 0.10, -0.35);
    });
  } else if (kind === 'hair_caesar' || kind === 'hair_slicked_back') {
    if (kind === 'hair_caesar') {
      [-0.28, -0.17, -0.06, 0.06, 0.17, 0.28].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.105, 0.13, 0.105, 0.55, 0.45, 0.015, 0), idx % 2 === 0 ? main : dark, bx, 0.54, 0.362, -0.08, 0, 0);
      });
    } else {
      // Swept-back slicked ridges keeping forehead open
      [-0.22, -0.07, 0.07, 0.22].forEach((bx, idx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.14, 0.52, 0.12, 0.42, 0.48, 0.035, 0), idx % 2 === 0 ? main : dark, bx, 0.67, 0.04, -1.52, 0, 0);
      });
    }
    addMesh(parent, getTaperedHairStrandGeo(0.08, 0.22, 0.14, 0.32, 0.40, 0, 0), dark, -0.39, 0.46, 0.08);
    addMesh(parent, getTaperedHairStrandGeo(0.08, 0.22, 0.14, 0.32, 0.40, 0, 0), dark, 0.39, 0.46, 0.08);
  } else if (kind === 'hair_punk_mohawk' || kind === 'hair_dino_spikes') {
    const isDino = kind === 'hair_dino_spikes';
    const finPositions = [
      { y: 0.69, z: 0.22, rx: 0.35, h: 0.26 },
      { y: 0.74, z: 0.06, rx: 0.05, h: 0.30 },
      { y: 0.73, z: -0.12, rx: -0.25, h: 0.28 },
      { y: 0.64, z: -0.29, rx: -0.68, h: 0.24 },
      { y: 0.48, z: -0.40, rx: -1.10, h: 0.20 },
    ];
    finPositions.forEach((f, idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(isDino ? 0.16 : 0.14, f.h, 0.15, 0.24, 0.32, 0.02, 0),
        isDino ? (idx % 2 === 0 ? main : accent) : idx % 2 === 0 ? main : dark,
        0,
        f.y,
        f.z,
        f.rx,
        0,
        0,
      );
    });
  } else if (kind === 'hair_headphones_sport' || kind === 'hair_futuristic_neon') {
    const isNeon = kind === 'hair_futuristic_neon';
    addCurtainBangs(main, dark);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.27, 0.14, 0.30, 0.40, 0.02, -0.02), dark, -0.39, 0.43, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.27, 0.14, 0.30, 0.40, 0.02, 0.02), dark, 0.39, 0.43, 0.12);

    if (isNeon) {
      // Glowing neon diagonal hair streak + sleek cyber headset
      addMesh(parent, getTaperedHairStrandGeo(0.08, 0.30, 0.10, 0.25, 0.32, 0.035, 0), accent, -0.18, 0.62, 0.24, -0.65, 0, 0.28);
      addMesh(parent, getRoundedBox(0.10, 0.21, 0.19, 0.035, 2), trim, -0.44, 0.33, -0.02);
      addMesh(parent, getRoundedBox(0.10, 0.21, 0.19, 0.035, 2), trim, 0.44, 0.33, -0.02);
      addMesh(parent, getRoundedBox(0.05, 0.12, 0.11, 0.02, 2), accent, -0.47, 0.33, -0.02);
      addMesh(parent, getRoundedBox(0.05, 0.12, 0.11, 0.02, 2), accent, 0.47, 0.33, -0.02);
      addMesh(parent, getRoundedBox(0.88, 0.06, 0.10, 0.02, 2), trim, 0, 0.68, -0.02);
    } else {
      // Forehead dark athletic strap + gaming headphones with gold star badge
      addMesh(parent, getRoundedBox(0.82, 0.08, 0.74, 0.025, 2), trim, 0, 0.54, 0.01);
      addMesh(parent, getRoundedBox(0.90, 0.065, 0.11, 0.02, 2), trim, 0, 0.68, -0.02);
      addMesh(parent, getRoundedBox(0.07, 0.34, 0.09, 0.02, 2), trim, -0.44, 0.50, -0.02);
      addMesh(parent, getRoundedBox(0.07, 0.34, 0.09, 0.02, 2), trim, 0.44, 0.50, -0.02);
      addMesh(parent, getRoundedBox(0.11, 0.22, 0.20, 0.035, 2), trim, -0.46, 0.32, -0.02);
      addMesh(parent, getRoundedBox(0.11, 0.22, 0.20, 0.035, 2), trim, 0.46, 0.32, -0.02);
      addMesh(parent, getRoundedBox(0.05, 0.11, 0.11, 0.02, 2), accent, -0.50, 0.32, -0.02);
      addMesh(parent, getRoundedBox(0.05, 0.11, 0.11, 0.02, 2), accent, 0.50, 0.32, -0.02);
    }
  } else if (kind === 'hair_headband' || kind === 'hair_bandana') {
    const isBandana = kind === 'hair_bandana';
    addCurtainBangs(main, dark);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.14, 0.30, 0.40, 0.02, -0.02), dark, -0.39, 0.42, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.14, 0.30, 0.40, 0.02, 0.02), dark, 0.39, 0.42, 0.12);
    // Wraparound sport headband or explorer bandana
    addMesh(parent, getRoundedBox(0.84, 0.11, 0.76, 0.025, 2), isBandana ? accent : trim, 0, 0.55, 0.0);
    addMesh(parent, getRoundedBox(0.85, 0.036, 0.77, 0.01, 1), isBandana ? trim : accent, 0, 0.55, 0.0);
    if (isBandana) {
      // Tied bandana knot tails flaring on the left side
      addMesh(parent, getTaperedHairStrandGeo(0.10, 0.20, 0.06, 0.35, 0.45, 0.02, -0.03), accent, -0.45, 0.50, -0.04, 0, 0, 0.45);
      addMesh(parent, getTaperedHairStrandGeo(0.09, 0.17, 0.05, 0.35, 0.45, 0.02, -0.02), accent, -0.44, 0.44, -0.10, 0, 0, 0.78);
    }
  } else if (kind === 'hair_futuristic') {
    addMesh(parent, getTaperedHairStrandGeo(0.20, 0.62, 0.24, 0.45, 0.55, 0.04, 0), main, 0, 0.67, 0.02, -Math.PI / 2 + 0.15, 0, 0);
    addMesh(parent, getTaperedHairStrandGeo(0.07, 0.64, 0.26, 0.40, 0.50, 0.04, 0), accent, 0, 0.69, 0.04, -Math.PI / 2 + 0.15, 0, 0);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.16, 0.26, 0.35, 0.02, -0.02), dark, -0.39, 0.43, 0.09);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.28, 0.16, 0.26, 0.35, 0.02, 0.02), dark, 0.39, 0.43, 0.09);
  } else if (kind === 'hair_fantasy') {
    addMesh(parent, getTaperedHairStrandGeo(0.20, 0.21, 0.115, 0.30, 0.38, 0.035, -0.02), main, -0.21, 0.51, 0.362, -0.09, 0, 0.15);
    addMesh(parent, getTaperedHairStrandGeo(0.14, 0.18, 0.11, 0.26, 0.35, 0.03, 0), dark, -0.06, 0.53, 0.368, -0.10, 0, 0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.14, 0.18, 0.11, 0.26, 0.35, 0.03, 0), dark, 0.06, 0.53, 0.368, -0.10, 0, -0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.20, 0.21, 0.115, 0.30, 0.38, 0.035, 0.02), main, 0.21, 0.51, 0.362, -0.09, 0, -0.15);

    const tailL = new THREE.Group();
    tailL.position.set(-0.42, 0.50, -0.06);
    addMesh(tailL, getRoundedBox(0.11, 0.10, 0.11, 0.03, 2), accent, 0, 0, 0);
    addMesh(tailL, getTaperedHairStrandGeo(0.17, 0.48, 0.17, 0.32, 0.36, 0.02, -0.045), main, -0.05, -0.23, -0.02, 0, 0, -0.14);
    addMesh(tailL, getTaperedHairStrandGeo(0.12, 0.40, 0.12, 0.28, 0.32, 0.02, -0.03), dark, -0.02, -0.21, 0.03, 0, 0, -0.08);
    parent.add(tailL);

    const tailR = new THREE.Group();
    tailR.position.set(0.42, 0.50, -0.06);
    addMesh(tailR, getRoundedBox(0.11, 0.10, 0.11, 0.03, 2), accent, 0, 0, 0);
    addMesh(tailR, getTaperedHairStrandGeo(0.17, 0.48, 0.17, 0.32, 0.36, 0.02, 0.045), main, 0.05, -0.23, -0.02, 0, 0, 0.14);
    addMesh(tailR, getTaperedHairStrandGeo(0.12, 0.40, 0.12, 0.28, 0.32, 0.02, 0.03), dark, 0.02, -0.21, 0.03, 0, 0, 0.08);
    parent.add(tailR);

    livingParts.earLeft = tailL;
    livingParts.earRight = tailR;
  } else if (kind === 'hair_topknot' || kind === 'hair_samurai' || kind === 'hair_half_up_bun') {
    const isSamurai = kind === 'hair_samurai';
    const isHalfUp = kind === 'hair_half_up_bun';
    // High bun at crown/back + hair band
    const bunZ = isSamurai ? -0.24 : -0.10;
    const bunY = isSamurai ? 0.69 : 0.72;
    addMesh(parent, getDomedHairCapGeo(0.25, 0.21, 0.25), main, 0, bunY, bunZ);
    addMesh(parent, getRoundedBox(0.27, 0.048, 0.27, 0.02, 2), accent, 0, bunY - 0.04, bunZ);
    if (kind === 'hair_topknot') {
      addMesh(parent, getRoundedBox(0.36, 0.038, 0.038, 0.012, 2), accent, 0, bunY, bunZ, 0, 0, 0.25);
    }
    if (isHalfUp) {
      addCurtainBangs(main, dark);
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.46, 0.15, 0.34, 0.42, 0.025, -0.02), dark, -0.39, 0.34, 0.11, -0.04, 0, 0.06);
      addMesh(parent, getTaperedHairStrandGeo(0.12, 0.46, 0.15, 0.34, 0.42, 0.025, 0.02), dark, 0.39, 0.34, 0.11, -0.04, 0, -0.06);
    } else if (isSamurai) {
      // Pulled-back swept ridges + clean undercut sides
      [-0.16, 0, 0.16].forEach((bx) => {
        addMesh(parent, getTaperedHairStrandGeo(0.14, 0.46, 0.10, 0.38, 0.45, 0.03, 0), dark, bx, 0.66, 0.02, -1.48, 0, 0);
      });
      addMesh(parent, getTaperedHairStrandGeo(0.07, 0.16, 0.13, 0.35, 0.45, 0, 0), dark, -0.39, 0.48, 0.08);
      addMesh(parent, getTaperedHairStrandGeo(0.07, 0.16, 0.13, 0.35, 0.45, 0, 0), dark, 0.39, 0.48, 0.08);
    } else {
      addMesh(parent, getTaperedHairStrandGeo(0.15, 0.19, 0.11, 0.28, 0.35, 0.03, -0.02), dark, -0.20, 0.52, 0.360, -0.09, 0, 0.18);
      addMesh(parent, getTaperedHairStrandGeo(0.15, 0.19, 0.11, 0.28, 0.35, 0.03, 0.02), dark, 0.20, 0.52, 0.360, -0.09, 0, -0.18);
      addMesh(parent, getTaperedHairStrandGeo(0.10, 0.26, 0.12, 0.26, 0.35, 0.02, -0.02), main, -0.39, 0.43, 0.10);
      addMesh(parent, getTaperedHairStrandGeo(0.10, 0.26, 0.12, 0.26, 0.35, 0.02, 0.02), main, 0.39, 0.43, 0.10);
    }
  } else if (kind === 'hair_anime_naruto') {
    // Golden sunburst ninja spikes radiating outward + jagged forehead bangs + cheek wisps
    const narutoBangs: [number, number, number, number, number][] = [
      [-0.29, 0.50, 0.362, 0.18, 0.20],
      [-0.17, 0.49, 0.368, 0.21, 0.10],
      [-0.05, 0.50, 0.370, 0.19, 0.04],
      [0.07, 0.49, 0.370, 0.22, -0.06],
      [0.19, 0.50, 0.368, 0.20, -0.14],
      [0.30, 0.51, 0.362, 0.18, -0.22],
    ];
    narutoBangs.forEach(([x, y, z, h, rz], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.125, h, 0.11, 0.12, 0.18, 0.036, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        -0.14,
        0,
        rz,
      );
    });
    // Cheek-framing temple spikes
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.28, 0.12, 0.14, 0.22, 0.03, -0.02), main, -0.37, 0.37, 0.24, -0.08, 0, 0.10);
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.28, 0.12, 0.14, 0.22, 0.03, 0.02), main, 0.37, 0.37, 0.24, -0.08, 0, -0.10);

    // Radial starburst spikes fanning around top, sides, and back
    const starSpikes: [number, number, number, number, number, number, number][] = [
      [0, 0.74, 0.06, -2.75, 0, 0.34, 0.16],
      [-0.19, 0.71, 0.12, -2.55, -0.32, 0.32, 0.15],
      [0.19, 0.71, 0.12, -2.55, 0.32, 0.32, 0.15],
      [-0.36, 0.62, 0.08, -0.18, -2.18, 0.30, 0.14],
      [0.36, 0.62, 0.08, -0.18, 2.18, 0.30, 0.14],
      [-0.39, 0.49, -0.04, 0.10, -1.85, 0.27, 0.13],
      [0.39, 0.49, -0.04, 0.10, 1.85, 0.27, 0.13],
      [-0.22, 0.69, -0.18, 2.42, -0.35, 0.32, 0.15],
      [0.22, 0.69, -0.18, 2.42, 0.35, 0.32, 0.15],
      [0, 0.67, -0.28, 2.15, 0, 0.31, 0.16],
      [-0.24, 0.46, -0.36, 1.65, -0.25, 0.25, 0.13],
      [0.24, 0.46, -0.36, 1.65, 0.25, 0.25, 0.13],
    ];
    starSpikes.forEach(([x, y, z, rx, rz, h, w], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(w, h, w * 0.85, 0.09, 0.12, 0.03, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
  } else if (kind === 'hair_anime_sasuke') {
    // Parted inward-curving jagged bangs + dramatic long jaw locks + flared back ducktail spikes
    const frontLocks: [number, number, number, number, number, number][] = [
      [-0.23, 0.48, 0.365, 0.24, 0.18, 0.13],
      [-0.10, 0.50, 0.370, 0.21, 0.10, 0.12],
      [0.10, 0.50, 0.370, 0.21, -0.10, 0.12],
      [0.23, 0.48, 0.365, 0.24, -0.18, 0.13],
    ];
    frontLocks.forEach(([x, y, z, h, rz, w], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(w, h, 0.11, 0.14, 0.20, 0.036, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        -0.10,
        0,
        rz,
      );
    });
    // Long signature face-framing jaw strands
    addMesh(parent, getTaperedHairStrandGeo(0.115, 0.39, 0.13, 0.18, 0.28, 0.035, -0.02), main, -0.365, 0.32, 0.27, -0.08, 0, -0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.115, 0.39, 0.13, 0.18, 0.28, 0.035, 0.02), main, 0.365, 0.32, 0.27, -0.08, 0, 0.06);
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.30, 0.14, 0.22, 0.30, 0.02, -0.015), dark, -0.39, 0.40, 0.11);
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.30, 0.14, 0.22, 0.30, 0.02, 0.015), dark, 0.39, 0.40, 0.11);

    // Iconic fanned-back ducktail crest exploding behind the head
    const ducktail: [number, number, number, number, number, number, number][] = [
      [0, 0.67, -0.34, 2.02, 0, 0.40, 0.18],
      [-0.17, 0.64, -0.34, 1.98, -0.34, 0.38, 0.16],
      [0.17, 0.64, -0.34, 1.98, 0.34, 0.38, 0.16],
      [-0.31, 0.56, -0.32, 1.80, -0.58, 0.34, 0.15],
      [0.31, 0.56, -0.32, 1.80, 0.58, 0.34, 0.15],
      [0, 0.51, -0.38, 1.64, 0, 0.36, 0.17],
      [-0.16, 0.48, -0.37, 1.58, -0.28, 0.32, 0.15],
      [0.16, 0.48, -0.37, 1.58, 0.28, 0.32, 0.15],
      [-0.11, 0.70, -0.18, 2.42, -0.18, 0.28, 0.15],
      [0.11, 0.70, -0.18, 2.42, 0.18, 0.28, 0.15],
    ];
    ducktail.forEach(([x, y, z, rx, rz, h, w], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(w, h, w * 0.8, 0.10, 0.14, 0.032, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
  } else if (kind === 'hair_anime_goku') {
    // Classic 3 thick curved forehead bangs + unmistakable asymmetric Saiyan wing spikes
    const gokuBangs: [number, number, number, number, number, number][] = [
      [-0.18, 0.48, 0.366, 0.24, 0.16, 0.025],
      [0.02, 0.49, 0.370, 0.22, -0.10, -0.02],
      [0.20, 0.49, 0.366, 0.21, -0.22, -0.025],
    ];
    gokuBangs.forEach(([x, y, z, h, rz, cx], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.14, h, 0.115, 0.11, 0.16, 0.04, cx),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        -0.12,
        0,
        rz,
      );
    });
    // Cheek / sideburn spikes
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.27, 0.13, 0.15, 0.24, 0.025, -0.02), dark, -0.38, 0.37, 0.18, -0.05, 0, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.27, 0.13, 0.15, 0.24, 0.025, 0.02), dark, 0.38, 0.37, 0.18, -0.05, 0, -0.12);

    // Massive asymmetric Saiyan spikes: 4 sweeping right (+x), 3 sweeping left (-x), 2 crown spikes
    const saiyanSpikes: [number, number, number, number, number, number, number][] = [
      // Right wing (viewer's right, iconic larger cascade)
      [0.42, 0.69, 0.02, 0.05, 2.52, 0.46, 0.19],
      [0.48, 0.60, 0.0, 0.08, 2.18, 0.52, 0.20],
      [0.46, 0.49, -0.04, 0.12, 1.82, 0.46, 0.18],
      [0.37, 0.41, -0.12, 0.18, 1.48, 0.36, 0.16],
      // Left wing (viewer's left)
      [-0.38, 0.70, 0.03, 0.05, -2.58, 0.42, 0.18],
      [-0.44, 0.59, 0.0, 0.08, -2.20, 0.44, 0.19],
      [-0.41, 0.47, -0.06, 0.14, -1.78, 0.38, 0.17],
      // Crown & upper back volume
      [-0.08, 0.76, -0.04, 2.86, -0.18, 0.36, 0.18],
      [0.14, 0.75, -0.06, 2.78, 0.26, 0.38, 0.18],
      [0.0, 0.66, -0.28, 2.12, 0.10, 0.34, 0.19],
      [-0.22, 0.62, -0.28, 2.02, -0.45, 0.30, 0.16],
      [0.24, 0.61, -0.28, 2.02, 0.45, 0.32, 0.16],
    ];
    saiyanSpikes.forEach(([x, y, z, rx, rz, h, w], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(w, h, w * 0.78, 0.08, 0.12, 0.035, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
  } else if (kind === 'hair_anime_vegeta') {
    // Iconic sharp central widow's peak + receding temples + tall swept-up royal flame crest
    addMesh(parent, getTaperedHairStrandGeo(0.16, 0.16, 0.10, 0.06, 0.18, 0.02, 0), main, 0, 0.555, 0.360, -0.08, 0, 0);
    // Receding temple sweep ridges framing the M hairline (sweeping up & back)
    addMesh(parent, getTaperedHairStrandGeo(0.14, 0.24, 0.12, 0.18, 0.28, 0.02, 0), dark, -0.24, 0.61, 0.26, 2.35, 0, -0.22);
    addMesh(parent, getTaperedHairStrandGeo(0.14, 0.24, 0.12, 0.18, 0.28, 0.02, 0), dark, 0.24, 0.61, 0.26, 2.35, 0, 0.22);

    // Tall vertical layered flame crest
    const flameSpikes: [number, number, number, number, number, number, number][] = [
      [0, 0.84, -0.02, 2.94, 0, 0.56, 0.26],
      [-0.14, 0.80, 0.02, 2.96, -0.14, 0.48, 0.20],
      [0.14, 0.80, 0.02, 2.96, 0.14, 0.48, 0.20],
      [-0.25, 0.73, -0.03, 2.86, -0.26, 0.38, 0.17],
      [0.25, 0.73, -0.03, 2.86, 0.26, 0.38, 0.17],
      [0, 0.75, -0.18, 2.66, 0, 0.46, 0.24],
      [-0.15, 0.72, -0.18, 2.62, -0.16, 0.38, 0.18],
      [0.15, 0.72, -0.18, 2.62, 0.16, 0.38, 0.18],
    ];
    flameSpikes.forEach(([x, y, z, rx, rz, h, w], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(w, h, w * 0.82, 0.08, 0.12, 0.025, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
    // Sharp temple sideburns
    addMesh(parent, getTaperedHairStrandGeo(0.09, 0.24, 0.12, 0.16, 0.25, 0.02, 0), dark, -0.385, 0.42, 0.14);
    addMesh(parent, getTaperedHairStrandGeo(0.09, 0.24, 0.12, 0.16, 0.25, 0.02, 0), dark, 0.385, 0.42, 0.14);
  } else if (kind === 'hair_anime_gojo') {
    // Voluminous snow-white tousled upward spikes + light airy wispy fringe
    const airySpikes: [number, number, number, number, number, number, number][] = [
      [0, 0.74, 0.05, -2.72, 0.06, 0.32, 0.17],
      [-0.16, 0.72, 0.12, -2.56, -0.22, 0.30, 0.16],
      [0.16, 0.72, 0.12, -2.56, 0.22, 0.30, 0.16],
      [-0.31, 0.65, 0.06, -2.42, -0.44, 0.28, 0.15],
      [0.31, 0.65, 0.06, -2.42, 0.44, 0.28, 0.15],
      [-0.18, 0.72, -0.14, 2.52, -0.20, 0.30, 0.16],
      [0.18, 0.72, -0.14, 2.52, 0.20, 0.30, 0.16],
      [0, 0.72, -0.20, 2.42, -0.05, 0.31, 0.17],
      [-0.34, 0.56, -0.12, 2.15, -0.52, 0.26, 0.14],
      [0.34, 0.56, -0.12, 2.15, 0.52, 0.26, 0.14],
    ];
    airySpikes.forEach(([x, y, z, rx, rz, h, w], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(w, h, w * 0.85, 0.16, 0.20, 0.045, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
    // Wispy asymmetric bangs & cheek locks
    [
      [-0.24, 0.48, 0.364, 0.23, 0.14],
      [-0.10, 0.49, 0.368, 0.21, 0.06],
      [0.05, 0.48, 0.370, 0.24, -0.08],
      [0.20, 0.49, 0.366, 0.22, -0.15],
      [0.32, 0.50, 0.358, 0.20, -0.22],
    ].forEach(([x, y, z, h, rz], idx) => {
      addMesh(parent, getTaperedHairStrandGeo(0.12, h, 0.105, 0.15, 0.22, 0.04, 0), idx % 2 === 0 ? main : dark, x, y, z, -0.12, 0, rz);
    });
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.28, 0.13, 0.20, 0.28, 0.025, -0.02), dark, -0.38, 0.37, 0.16, -0.04, 0, 0.08);
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.28, 0.13, 0.20, 0.28, 0.025, 0.02), dark, 0.38, 0.37, 0.16, -0.04, 0, -0.08);
  } else if (kind === 'hair_anime_deku') {
    // Fluffy rounded-tip curly-spiky shonen clusters framing forehead, sides, and crown
    const dekuPuffs: [number, number, number, number, number, number][] = [
      [-0.26, 0.64, 0.24, -2.28, -0.30, 0.26],
      [-0.08, 0.69, 0.22, -2.42, -0.10, 0.28],
      [0.10, 0.69, 0.22, -2.42, 0.12, 0.28],
      [0.26, 0.64, 0.24, -2.28, 0.30, 0.26],
      [-0.36, 0.56, 0.04, -0.10, -2.05, 0.26],
      [0.36, 0.56, 0.04, -0.10, 2.05, 0.26],
      [-0.36, 0.44, -0.08, 0.12, -1.80, 0.24],
      [0.36, 0.44, -0.08, 0.12, 1.80, 0.24],
      [-0.18, 0.70, -0.14, 2.48, -0.22, 0.27],
      [0.18, 0.70, -0.14, 2.48, 0.22, 0.27],
      [0, 0.72, -0.06, 2.65, 0, 0.28],
    ];
    dekuPuffs.forEach(([x, y, z, rx, rz, h], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.19, h, 0.16, 0.26, 0.30, 0.055, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        rx,
        0,
        rz,
      );
    });
    // Thick forward-curling forehead bangs
    [-0.26, -0.10, 0.08, 0.25].forEach((bx, idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.16, 0.22, 0.13, 0.24, 0.30, 0.052, idx % 2 === 0 ? -0.02 : 0.02),
        idx % 2 === 0 ? main : dark,
        bx,
        0.49,
        0.366,
        -0.14,
        0,
        -bx * 0.3,
      );
    });
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.28, 0.14, 0.26, 0.34, 0.035, -0.02), dark, -0.39, 0.38, 0.14);
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.28, 0.14, 0.26, 0.34, 0.035, 0.02), dark, 0.39, 0.38, 0.14);
  } else if (kind === 'hair_anime_odango') {
    // Curved anime bangs + front curl locks + twin high odango buns + sweeping long pigtails
    addCurtainBangs(main, dark);
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.16, 0.095, 0.24, 0.30, 0.035, 0), main, 0, 0.53, 0.368, -0.10, 0, 0);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.34, 0.13, 0.28, 0.35, 0.04, -0.025), dark, -0.37, 0.35, 0.22, -0.06, 0, 0.08);
    addMesh(parent, getTaperedHairStrandGeo(0.11, 0.34, 0.13, 0.28, 0.35, 0.04, 0.025), dark, 0.37, 0.35, 0.22, -0.06, 0, -0.08);

    const bunGeo = getDomedHairCapGeo(0.24, 0.22, 0.24);
    const tailL = new THREE.Group();
    tailL.position.set(-0.35, 0.67, -0.05);
    addMesh(tailL, bunGeo, main, 0, 0.05, 0);
    addMesh(tailL, getRoundedBox(0.21, 0.055, 0.21, 0.02, 2), accent, 0, -0.04, 0);
    addMesh(tailL, getTaperedHairStrandGeo(0.16, 0.62, 0.15, 0.22, 0.28, 0.045, -0.05), main, -0.10, -0.32, -0.04, 0.06, 0, -0.18);
    addMesh(tailL, getTaperedHairStrandGeo(0.12, 0.50, 0.12, 0.20, 0.26, 0.035, -0.03), dark, -0.06, -0.28, 0.03, 0.04, 0, -0.10);
    parent.add(tailL);

    const tailR = new THREE.Group();
    tailR.position.set(0.35, 0.67, -0.05);
    addMesh(tailR, bunGeo, main, 0, 0.05, 0);
    addMesh(tailR, getRoundedBox(0.21, 0.055, 0.21, 0.02, 2), accent, 0, -0.04, 0);
    addMesh(tailR, getTaperedHairStrandGeo(0.16, 0.62, 0.15, 0.22, 0.28, 0.045, 0.05), main, 0.10, -0.32, -0.04, 0.06, 0, 0.18);
    addMesh(tailR, getTaperedHairStrandGeo(0.12, 0.50, 0.12, 0.20, 0.26, 0.035, 0.03), dark, 0.06, -0.28, 0.03, 0.04, 0, 0.10);
    parent.add(tailR);

    livingParts.earLeft = tailL;
    livingParts.earRight = tailR;
  } else if (kind === 'hair_anime_hime') {
    // Straight blunt hime bangs + cheek-cut side locks + ribbon clip + extra-long silky back curtain
    [-0.27, -0.14, 0, 0.14, 0.27].forEach((bx, idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.14, 0.19, 0.11, 0.65, 0.45, 0.022, 0),
        idx % 2 === 0 ? main : dark,
        bx,
        0.515,
        0.365,
        -0.08,
        0,
        0,
      );
    });
    // Crisp cheek-cut straight side locks
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.38, 0.15, 0.58, 0.45, 0.02, 0), main, -0.39, 0.34, 0.20, -0.03, 0, 0.04);
    addMesh(parent, getTaperedHairStrandGeo(0.12, 0.38, 0.15, 0.58, 0.45, 0.02, 0), main, 0.39, 0.34, 0.20, -0.03, 0, -0.04);
    // Cute ribbon clip accent on left temple
    addMesh(parent, getRoundedBox(0.12, 0.055, 0.045, 0.015, 2), accent, -0.30, 0.56, 0.36, 0, 0, 0.16);
    // Extra-long silky cascading back curtain
    [-0.31, -0.18, -0.06, 0.06, 0.18, 0.31].forEach((bx, idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.16, 0.76, 0.16, 0.48, 0.48, -0.025, 0),
        idx % 2 === 0 ? main : dark,
        bx,
        0.10,
        -0.33,
        -0.05,
        0,
        bx * 0.08,
      );
    });
  } else if (kind === 'hair_anime_levi') {
    // Sharp center-parted sleek curtain bangs + clean shaved undercut sides & nape
    [
      [-0.23, 0.47, 0.364, 0.25, 0.20],
      [-0.09, 0.48, 0.368, 0.24, 0.14],
      [0.09, 0.48, 0.368, 0.24, -0.14],
      [0.23, 0.47, 0.364, 0.25, -0.20],
    ].forEach(([x, y, z, h, rz], idx) => {
      addMesh(
        parent,
        getTaperedHairStrandGeo(0.145, h, 0.11, 0.18, 0.26, 0.036, 0),
        idx % 2 === 0 ? main : dark,
        x,
        y,
        z,
        -0.11,
        0,
        rz,
      );
    });
    // Swept upper temple hair over clean close-cropped undercut sideburns
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.20, 0.16, 0.32, 0.42, 0.02, 0), main, -0.39, 0.47, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.10, 0.20, 0.16, 0.32, 0.42, 0.02, 0), main, 0.39, 0.47, 0.12);
    addMesh(parent, getTaperedHairStrandGeo(0.07, 0.14, 0.12, 0.45, 0.45, 0, 0), dark, -0.385, 0.36, 0.08);
    addMesh(parent, getTaperedHairStrandGeo(0.07, 0.14, 0.12, 0.45, 0.45, 0, 0), dark, 0.385, 0.36, 0.08);
  }
}

function buildHeadwearGeometry(
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
  _regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  livingParts: CharacterRig['livingParts'],
) {
  if (kind === 'cap') {
    // Explorer cap fitted cleanly to 0.78 x 0.70 head + hair bangs
    addMesh(parent, getRoundedBox(0.84, 0.23, 0.77, 0.045, 2), primary, 0, 0.05, -0.01, 0, 0, 0, 'CapCrown');
    addMesh(parent, getRoundedBox(0.74, 0.065, 0.67, 0.025, 2), primary, 0, 0.17, -0.01, 0, 0, 0, 'CapTopTier');
    // Crisp white front panel
    addMesh(parent, getRoundedBox(0.49, 0.20, 0.045, 0.015, 2), secondary, 0, 0.07, 0.37, 0, 0, 0, 'CapFrontPanel');
    // Signature crisp horizontal badge inside white panel
    addMesh(parent, getRoundedBox(0.22, 0.08, 0.03, 0.01, 1), accent, 0, 0.075, 0.39, 0, 0, 0, 'CapEmblem');
    // Wide slightly angled front visor
    addMesh(parent, getRoundedBox(0.78, 0.06, 0.30, 0.02, 2), primary, 0, -0.04, 0.455, 0.09, 0, 0, 'CapBrim');
  } else if (kind === 'adventurer_hat') {
    addMesh(parent, getRoundedBox(1.12, 0.06, 1.12, 0.025, 2), primary, 0, -0.02, 0, 0, 0, 0, 'HatBrim');
    addMesh(parent, getRoundedBox(0.70, 0.24, 0.68, 0.05, 2), primary, 0, 0.11, 0, 0, 0, 0, 'HatCrown');
    addMesh(parent, getRoundedBox(0.72, 0.06, 0.70, 0.02, 2), secondary, 0, 0.03, 0, 0, 0, 0, 'HatBand');
    addMesh(parent, getRoundedBox(0.10, 0.10, 0.035, 0.015, 2), accent, 0.30, 0.06, 0.35);
  } else if (kind === 'beanie') {
    addMesh(parent, getRoundedBox(0.82, 0.12, 0.75, 0.04, 2), secondary, 0, -0.02, 0);
    addMesh(parent, getRoundedBox(0.78, 0.22, 0.71, 0.07, 2), primary, 0, 0.09, -0.01);
    addMesh(parent, getRoundedBox(0.17, 0.15, 0.17, 0.06, 2), accent, 0, 0.22, -0.02);
  } else if (kind === 'futuristic_helmet') {
    addMesh(parent, getRoundedBox(0.86, 0.38, 0.80, 0.11, 2), primary, 0, 0.04, -0.02);
    addMesh(parent, getRoundedBox(0.74, 0.15, 0.13, 0.03, 2), accent, 0, -0.06, 0.36);
    const ant = new THREE.Group();
    ant.position.set(0.39, 0.11, -0.05);
    addMesh(ant, getRoundedBox(0.05, 0.20, 0.05, 0.015, 1), secondary, 0, 0.10, 0);
    addMesh(ant, getRoundedBox(0.08, 0.08, 0.08, 0.025, 2), accent, 0, 0.22, 0);
    parent.add(ant);
    livingParts.antenna = ant;
  } else if (kind === 'beach_hat') {
    addMesh(parent, getRoundedBox(1.24, 0.05, 1.24, 0.025, 2), primary, 0, -0.02, 0);
    addMesh(parent, getRoundedBox(0.76, 0.19, 0.71, 0.06, 2), primary, 0, 0.08, 0);
    addMesh(parent, getRoundedBox(0.78, 0.06, 0.73, 0.02, 2), secondary, 0, 0.025, 0);
    addMesh(parent, getRoundedBox(0.11, 0.11, 0.05, 0.03, 2), accent, -0.30, 0.04, 0.365);
  } else if (kind === 'animal_ears') {
    addMesh(parent, getRoundedBox(0.83, 0.20, 0.75, 0.065, 2), primary, 0, 0.01, -0.02);
    addMesh(parent, getRoundedBox(0.83, 0.46, 0.19, 0.05, 2), primary, 0, -0.18, -0.30);

    const earL = new THREE.Group();
    earL.position.set(-0.27, 0.12, 0.03);
    addMesh(earL, getRoundedBox(0.19, 0.23, 0.13, 0.035, 2), primary, 0, 0.10, 0, 0, 0, 0.15);
    addMesh(earL, getRoundedBox(0.10, 0.13, 0.05, 0.015, 2), secondary, 0, 0.09, 0.05, 0, 0, 0.15);
    parent.add(earL);

    const earR = new THREE.Group();
    earR.position.set(0.27, 0.12, 0.03);
    addMesh(earR, getRoundedBox(0.19, 0.23, 0.13, 0.035, 2), primary, 0, 0.10, 0, 0, 0, -0.15);
    addMesh(earR, getRoundedBox(0.10, 0.13, 0.05, 0.015, 2), secondary, 0, 0.09, 0.05, 0, 0, -0.15);
    parent.add(earR);

    livingParts.earLeft = earL;
    livingParts.earRight = earR;
  } else if (kind === 'headband') {
    addMesh(parent, getRoundedBox(0.88, 0.11, 0.79, 0.025, 2), primary, 0, -0.08, 0);
    addMesh(parent, getRoundedBox(0.20, 0.10, 0.05, 0.015, 2), accent, 0, -0.08, 0.395);
  } else if (kind === 'hijab') {
    // Layered modest hijab framing the face cleanly with inner underscarf trim, chin wrap & side emblem pin
    addMesh(parent, getRoundedBox(0.84, 0.22, 0.77, 0.075, 2), primary, 0, -0.01, -0.01, 0, 0, 0, 'HijabCrown');
    addMesh(parent, getRoundedBox(0.84, 0.72, 0.26, 0.07, 2), primary, 0, -0.32, -0.27, 0, 0, 0, 'HijabBack');
    addMesh(parent, getRoundedBox(0.125, 0.63, 0.68, 0.055, 2), primary, -0.375, -0.29, -0.03, 0, 0, 0, 'HijabSideL');
    addMesh(parent, getRoundedBox(0.125, 0.63, 0.68, 0.055, 2), primary, 0.375, -0.29, -0.03, 0, 0, 0, 'HijabSideR');
    // Inner underscarf border framing forehead & cheeks
    addMesh(parent, getRoundedBox(0.72, 0.085, 0.10, 0.025, 2), secondary, 0, -0.08, 0.325, 0, 0, 0, 'HijabInnerForehead');
    addMesh(parent, getRoundedBox(0.065, 0.46, 0.14, 0.02, 2), secondary, -0.335, -0.29, 0.285, 0, 0, 0, 'HijabInnerSideL');
    addMesh(parent, getRoundedBox(0.065, 0.46, 0.14, 0.02, 2), secondary, 0.335, -0.29, 0.285, 0, 0, 0, 'HijabInnerSideR');
    // Chin/jaw wrap & sporty brow stripe
    addMesh(parent, getRoundedBox(0.58, 0.17, 0.46, 0.06, 2), primary, 0, -0.61, -0.02, 0, 0, 0, 'HijabChinWrap');
    addMesh(parent, getRoundedBox(0.855, 0.062, 0.18, 0.02, 2), secondary, 0, -0.02, 0.26, 0, 0, 0, 'HijabSportBand');
    // Signature round badge pin on left side temple
    addMesh(parent, _regGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.036, 18)), accent, -0.435, -0.15, 0.18, 0, 0, Math.PI / 2, 'HijabBadge');
    addMesh(parent, _regGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.042, 16)), secondary, -0.437, -0.15, 0.18, 0, 0, Math.PI / 2, 'HijabBadgeCore');
  } else if (kind === 'crown') {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0.10, 0.03, 0.04);
    crownGroup.rotation.z = -0.14;
    addMesh(crownGroup, getRoundedBox(0.38, 0.10, 0.38, 0.025, 2), primary, 0, 0.04, 0);
    const spike = getRoundedBox(0.085, 0.13, 0.085, 0.015, 2);
    addMesh(crownGroup, spike, primary, -0.13, 0.13, 0.13);
    addMesh(crownGroup, spike, primary, 0.13, 0.13, 0.13);
    addMesh(crownGroup, spike, primary, 0, 0.15, -0.13);
    addMesh(crownGroup, getRoundedBox(0.085, 0.085, 0.05, 0.015, 1), accent, 0, 0.05, 0.19);
    parent.add(crownGroup);
  } else if (kind === 'hoodie_hood') {
    addMesh(parent, getRoundedBox(0.88, 0.24, 0.80, 0.065, 2), primary, 0, 0.04, -0.02);
    addMesh(parent, getRoundedBox(0.88, 0.64, 0.20, 0.05, 2), primary, 0, -0.28, -0.31);
    addMesh(parent, getRoundedBox(0.13, 0.58, 0.74, 0.04, 2), primary, -0.40, -0.25, -0.02);
    addMesh(parent, getRoundedBox(0.13, 0.58, 0.74, 0.04, 2), primary, 0.40, -0.25, -0.02);
    addMesh(parent, getRoundedBox(0.80, 0.21, 0.12, 0.035, 2), secondary, 0, -0.50, 0.31);
    addMesh(parent, getRoundedBox(0.20, 0.065, 0.035, 0.012, 1), accent, 0, -0.50, 0.37);
  }
}

function addCircularCollar(
  parent: THREE.Group,
  radius: number,
  mat: THREE.Material,
  y = 0.453,
  tube = 0.027,
  scaleY = 0.80,
) {
  const collar = addMesh(
    parent,
    getCollarTorus(radius, tube, 10, 24),
    mat,
    0,
    y,
    0.004,
    Math.PI / 2,
    0,
    0,
    'TopCollar',
  );
  collar.scale.set(1, 1, scaleY);
  return collar;
}

function buildTopDetails(
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
  collarRadius = 0.125,
  leftX = 0.75,
  leftZ = 0.75,
  rightX = 0.75,
  rightZ = 0.75,
  skinMat?: THREE.Material,
) {
  const getHemGeo = (w: number, h: number, d: number, r = 0.016) =>
    getChamferedTorsoGeo(w, h, d, r, leftX, leftZ, rightX, rightZ, 0, 0);

  if (kind === 'top_hoodie' || kind === 'top_jacket') {
    // Seamless single-piece U-shaped jacket shell (zero side seams) + folded bottom hem + raised inner tee
    addMesh(
      parent,
      getOpenJacketShellGeo(0.562, 0.338, -0.170, 0.194, 0.236, 0.016, 0.016),
      primary,
      0,
      0.080,
      0,
      0,
      0,
      0,
      'JacketShell',
    );
    // Crisp folded bottom jacket hem wrapping seamlessly around front, sides & back
    addMesh(
      parent,
      getOpenJacketShellGeo(0.580, 0.056, -0.178, 0.204, 0.228, 0.017, 0.015),
      primary,
      0,
      -0.004,
      0,
      0,
      0,
      0,
      'JacketBottomFold',
    );
    // Raised inner crew tee ending cleanly above jacket hem + subtle folded tee hem crease
    addMesh(parent, getRoundedBox(0.27, 0.386, 0.34, 0.024, 2), secondary, 0, 0.245, -0.004, 0, 0, 0, 'InnerTee');
    addMesh(parent, getRoundedBox(0.22, 0.022, 0.022, 0.008, 1), secondary, 0, 0.072, 0.164, 0, 0, 0, 'InnerTeeFold');

    addCircularCollar(parent, collarRadius * 0.96, secondary, 0.452, 0.024, 0.78);
    if (kind === 'top_jacket') {
      addCircularCollar(parent, collarRadius + 0.015, primary, 0.458, 0.028, 1.0);
    }
    // Angled collar lapels flush onto jacket front
    addMesh(parent, getRoundedBox(0.11, 0.13, 0.04, 0.015, 2), primary, -0.15, 0.39, 0.212, 0.12, 0, 0.22);
    addMesh(parent, getRoundedBox(0.11, 0.13, 0.04, 0.015, 2), primary, 0.15, 0.39, 0.212, 0.12, 0, -0.22);
    // Crisp white hoodie drawstrings + aglet tips
    addMesh(parent, getRoundedBox(0.022, 0.18, 0.025, 0.008, 1), secondary, -0.12, 0.31, 0.220);
    addMesh(parent, getRoundedBox(0.022, 0.18, 0.025, 0.008, 1), secondary, 0.12, 0.31, 0.220);
    addMesh(parent, getRoundedBox(0.036, 0.038, 0.036, 0.01, 1), secondary, -0.12, 0.21, 0.225);
    addMesh(parent, getRoundedBox(0.036, 0.038, 0.036, 0.01, 1), secondary, 0.12, 0.21, 0.225);
    // Lower front pocket trim bars cleanly above folded bottom hem
    addMesh(parent, getRoundedBox(0.11, 0.026, 0.03, 0.01, 1), accent, -0.20, 0.155, 0.214, 0, 0, 0.42);
    addMesh(parent, getRoundedBox(0.11, 0.026, 0.03, 0.01, 1), accent, 0.20, 0.155, 0.214, 0, 0, -0.42);
    // Rolled hood resting behind neck (kept compact so neck remains visible from front)
    if (kind === 'top_hoodie') {
      addMesh(parent, getRoundedBox(0.54, 0.11, 0.18, 0.04, 2), primary, 0, 0.43, -0.14);
    }
  } else if (kind === 'top_tee') {
    // Classic circular crew-neck collar (kerah lingkaran kaos) + folded bottom hem
    addCircularCollar(parent, collarRadius, secondary, 0.453, 0.028, 0.80);
    addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
  } else if (kind === 'top_sweater') {
    // Circular knit turtleneck collar + ribbed bottom hem
    addCircularCollar(parent, collarRadius * 1.02, secondary, 0.454, 0.032, 0.95);
    addCircularCollar(parent, collarRadius * 0.97, secondary, 0.482, 0.029, 0.95);
    addMesh(parent, getHemGeo(0.60, 0.075, 0.38, 0.02), secondary, 0, 0.045, 0);
  } else if (kind === 'top_shirt') {
    // Full circular shirt collar band + folded front shirt collar points + tie/placket + bottom fold hem
    addCircularCollar(parent, collarRadius, secondary, 0.454, 0.026, 0.88);
    addMesh(parent, getRoundedBox(0.16, 0.095, 0.055, 0.02, 2), secondary, -0.12, 0.415, 0.17, 0, 0, -0.2);
    addMesh(parent, getRoundedBox(0.16, 0.095, 0.055, 0.02, 2), secondary, 0.12, 0.415, 0.17, 0, 0, 0.2);
    addMesh(parent, getRoundedBox(0.08, 0.30, 0.04, 0.01, 1), accent, 0, 0.255, 0.185);
    addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
  } else if (kind === 'top_blouse') {
    // Rounded Peter-Pan collar + front button placket + delicate neck ribbon bow + folded blouse hem
    addCircularCollar(parent, collarRadius, secondary, 0.454, 0.026, 0.86);
    addMesh(parent, getRoundedBox(0.165, 0.075, 0.065, 0.026, 2), secondary, -0.105, 0.422, 0.155, 0.16, 0, -0.12);
    addMesh(parent, getRoundedBox(0.165, 0.075, 0.065, 0.026, 2), secondary, 0.105, 0.422, 0.155, 0.16, 0, 0.12);
    addMesh(parent, getRoundedBox(0.055, 0.34, 0.024, 0.01, 1), secondary, 0, 0.23, 0.182);
    // Cute neck bow
    addMesh(parent, getRoundedBox(0.085, 0.048, 0.032, 0.014, 2), accent, -0.048, 0.382, 0.194, 0, 0, 0.24);
    addMesh(parent, getRoundedBox(0.085, 0.048, 0.032, 0.014, 2), accent, 0.048, 0.382, 0.194, 0, 0, -0.24);
    addMesh(parent, getRoundedBox(0.038, 0.040, 0.038, 0.012, 2), accent, 0, 0.382, 0.200);
    addMesh(parent, getRoundedBox(0.028, 0.085, 0.022, 0.008, 1), accent, -0.024, 0.325, 0.192, 0, 0, -0.14);
    addMesh(parent, getRoundedBox(0.028, 0.085, 0.022, 0.008, 1), accent, 0.024, 0.325, 0.192, 0, 0, 0.14);
    addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
  } else if (kind === 'top_modest_tunic') {
    // Sporty modest tunic with contrasting vest yoke, zipper, waist belt, and flared hip peplum hem
    addCircularCollar(parent, collarRadius, secondary, 0.456, 0.030, 0.90);
    addMesh(parent, getRoundedBox(0.46, 0.17, 0.04, 0.02, 2), secondary, 0, 0.34, 0.168, 0, 0, 0, 'TunicChestVest');
    addMesh(parent, getRoundedBox(0.036, 0.28, 0.026, 0.01, 1), accent, 0, 0.21, 0.182, 0, 0, 0, 'TunicZip');
    addMesh(parent, getHemGeo(0.61, 0.072, 0.39, 0.02), secondary, 0, 0.04, 0, 0, 0, 0, 'TunicBelt');
    addMesh(parent, getRoundedBox(0.115, 0.080, 0.045, 0.016, 2), accent, 0, 0.04, 0.196, 0, 0, 0, 'TunicBuckle');
    addMesh(parent, getLongSkirtGeo(0.59, 0.69, 0.19, 0.37, 0.45, 8, 0.038), primary, 0, -0.065, 0, 0, 0, 0, 'TunicSkirt');
    addMesh(parent, getLongSkirtGeo(0.675, 0.70, 0.045, 0.435, 0.46, 8, 0.025), secondary, 0, -0.15, 0, 0, 0, 0, 'TunicSkirtTrim');
  } else if (kind === 'top_adventurer' || kind === 'top_worker' || kind === 'top_mechanic') {
    // Circular collar band + folded front lapels/trim + utility belt & pockets
    addCircularCollar(parent, collarRadius, secondary, 0.454, 0.027, 0.85);
    if (kind === 'top_worker') {
      addMesh(parent, getRoundedBox(0.11, 0.13, 0.045, 0.015, 2), accent, -0.13, 0.39, 0.185, 0.08, 0, 0.26);
      addMesh(parent, getRoundedBox(0.11, 0.13, 0.045, 0.015, 2), accent, 0.13, 0.39, 0.185, 0.08, 0, -0.26);
    } else {
      addMesh(parent, getRoundedBox(0.15, 0.085, 0.05, 0.018, 2), secondary, -0.12, 0.42, 0.168, 0, 0, -0.18);
      addMesh(parent, getRoundedBox(0.15, 0.085, 0.05, 0.018, 2), secondary, 0.12, 0.42, 0.168, 0, 0, 0.18);
    }
    addMesh(parent, getHemGeo(0.61, 0.08, 0.39, 0.02), secondary, 0, 0.07, 0);
    addMesh(parent, getRoundedBox(0.13, 0.09, 0.05, 0.015, 2), accent, 0, 0.07, 0.195);
    addMesh(parent, getRoundedBox(0.15, 0.115, 0.05, 0.02, 2), secondary, -0.16, 0.29, 0.185);
    addMesh(parent, getRoundedBox(0.15, 0.115, 0.05, 0.02, 2), secondary, 0.16, 0.29, 0.185);
  } else if (kind === 'top_futuristic') {
    // Sleek circular tech stand collar + glowing clasp + chest armor band + bottom hem
    addCircularCollar(parent, collarRadius + 0.008, secondary, 0.456, 0.028, 0.95);
    addMesh(parent, getRoundedBox(0.09, 0.05, 0.045, 0.015, 2), accent, 0, 0.455, collarRadius + 0.018);
    addMesh(parent, getHemGeo(0.60, 0.14, 0.39, 0.04), secondary, 0, 0.33, 0);
    addMesh(parent, getRoundedBox(0.19, 0.14, 0.05, 0.03, 2), accent, 0, 0.33, 0.195);
    addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
  } else if (kind === 'top_sport') {
    // Circular athletic crew-neck collar + shoulder stripe + bottom fold hem
    addCircularCollar(parent, collarRadius, secondary, 0.453, 0.028, 0.82);
    addMesh(parent, getHemGeo(0.60, 0.08, 0.38, 0.02), secondary, 0, 0.39, 0);
    addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
  } else {
    const handledExtra = buildExtraTopDetails(
      {
        getRoundedBox,
        getChamferedTorsoGeo,
        getLongSkirtGeo,
        getAsymmetricFlareBoxGeo,
        addMesh,
        addCircularCollar,
        skinMat,
      },
      parent,
      kind,
      primary,
      secondary,
      accent,
      collarRadius,
      leftX,
      leftZ,
      rightX,
      rightZ,
    );
    if (!handledExtra) {
      // Fallback circular collar + bottom fold hem for any other top style
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.027, 0.80);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
    }
  }
}

function buildFootwearGeometry(
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
  skinMat: THREE.Material,
  collarMat: THREE.Material,
) {
  if (kind === 'shoes_sandals') {
    // Grounded sandal sole (bottom flush at y = -0.095)
    addMesh(parent, getRoundedBox(0.258, 0.068, 0.385, 0.018, 2), secondary, 0, -0.061, 0.015, 0, 0, 0, 'SandalSole');
    // Bare foot sitting directly on sole and bridging upward into BareAnkleBridge
    addMesh(parent, getRoundedBox(0.216, 0.084, 0.290, 0.028, 2), skinMat, 0, -0.003, -0.010, 0, 0, 0, 'SandalFoot');
    // Front forefoot strap & rear ankle-heel strap
    addMesh(parent, getRoundedBox(0.242, 0.042, 0.096, 0.014, 2), primary, 0, 0.036, 0.045, 0, 0, 0, 'SandalFrontStrap');
    addMesh(parent, getRoundedBox(0.228, 0.034, 0.065, 0.012, 2), accent, 0, 0.030, -0.105, 0, 0, 0, 'SandalHeelStrap');
    return;
  }

  // Slimmer flat-bottomed outsole (bottom flush at y = -0.095, top at y = -0.043)
  addMesh(parent, getRoundedBox(0.292, 0.052, 0.448, 0.014, 2), secondary, 0, -0.069, 0.064, 0, 0, 0, 'ShoeSole');
  // Chamfered front toe cap bumper rising cleanly from outsole
  addMesh(parent, getChamferedToeCapGeo(), secondary, 0, 0, 0, 0, 0, 0, 'ShoeToeCap');
  // Sloped/chamfered main chunky shoe upper body
  addMesh(parent, getChunkyShoeUpperGeo(), primary, 0, 0, 0, 0, 0, 0, 'ShoeUpper');
  // Side accent tabs sitting right on top of the outsole
  addMesh(parent, getRoundedBox(0.024, 0.056, 0.056, 0.008, 2), accent, -0.132, -0.014, 0.085, 0, 0, 0, 'ShoeSideTabLeft');
  addMesh(parent, getRoundedBox(0.024, 0.056, 0.056, 0.008, 2), accent, 0.132, -0.014, 0.085, 0, 0, 0, 'ShoeSideTabRight');
  // Crisp white horizontal padded lace bar across sloped vamp in front of ankle
  addMesh(parent, getRoundedBox(0.188, 0.042, 0.072, 0.013, 2), secondary, 0, 0.080, 0.158, 0.24, 0, 0, 'ShoeLaceBar');
  // Chunky padded accent tongue standing tall in front of ankle collar
  addMesh(parent, getRoundedBox(0.178, 0.080, 0.056, 0.014, 2), accent, 0, 0.114, 0.125, -0.12, 0, 0, 'ShoeTongue');
  // Deep-toned ankle collar / sock cuff hugging leg snugly
  addMesh(parent, getRoundedBox(0.266, 0.082, 0.266, 0.020, 2), collarMat, 0, 0.096, 0, 0, 0, 0, 'ShoeAnkleCollar');
}

function buildAccessoryGeometry(
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
  regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  livingParts: CharacterRig['livingParts'],
) {
  const glassesHelpers: WearableGeoHelpers = {
    getRoundedBox,
    getChamferedTorsoGeo,
    getLongSkirtGeo,
    getAsymmetricFlareBoxGeo,
    addMesh,
    addCircularCollar,
  };
  if (buildExtraGlassesGeometry(glassesHelpers, parent, kind, primary, secondary, accent)) {
    return;
  }
  if (kind === 'acc_glasses') {
    buildClassicGlassesGeometry(glassesHelpers, parent, primary, secondary);
  } else if (kind === 'acc_backpack' || kind === 'acc_heavy_pack') {
    const w = kind === 'acc_heavy_pack' ? 0.5 : 0.44;
    const h = kind === 'acc_heavy_pack' ? 0.52 : 0.44;
    addMesh(parent, getRoundedBox(w, h, 0.22, 0.05, 2), primary, 0, 0, -0.08);
    addMesh(parent, getRoundedBox(w * 0.78, h * 0.44, 0.08, 0.03, 2), secondary, 0, -0.08, -0.18);
    addMesh(parent, getRoundedBox(0.12, 0.07, 0.04, 0.015, 1), accent, 0, 0.04, -0.2);
    if (kind === 'acc_heavy_pack') {
      addMesh(parent, getRoundedBox(0.54, 0.12, 0.12, 0.05, 2), secondary, 0, 0.28, -0.08);
      addMesh(parent, getRoundedBox(0.1, 0.14, 0.1, 0.02, 2), accent, 0.22, -0.14, -0.16);
    }
    livingParts.backpack = parent;
  } else if (kind === 'acc_watch') {
    addMesh(parent, getRoundedBox(0.195, 0.065, 0.195, 0.02, 2), primary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.078, 0.06, 0.088, 0.015, 2), secondary, 0.086, 0, 0);
    addMesh(parent, getRoundedBox(0.048, 0.04, 0.048, 0.01, 1), accent, 0.105, 0, 0);
  } else if (kind === 'acc_necklace') {
    addMesh(parent, getRoundedBox(0.32, 0.05, 0.32, 0.02, 2), secondary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.1, 0.1, 0.04, 0.02, 2), primary, 0, -0.06, 0.17, 0, 0, Math.PI / 4);
    addMesh(parent, getRoundedBox(0.05, 0.05, 0.05, 0.01, 1), accent, 0, -0.06, 0.18);
  } else if (kind === 'acc_scarf') {
    addMesh(parent, getRoundedBox(0.56, 0.14, 0.44, 0.05, 2), primary, 0, 0.01, 0);
    const tail = new THREE.Group();
    tail.position.set(0.16, -0.05, 0.225);
    tail.rotation.x = -0.10;
    addMesh(tail, getRoundedBox(0.14, 0.26, 0.06, 0.025, 2), primary, 0, -0.1, 0);
    addMesh(tail, getRoundedBox(0.14, 0.06, 0.065, 0.02, 2), secondary, 0, -0.22, 0);
    parent.add(tail);
    livingParts.scarfTail = tail;
  } else if (kind === 'acc_gloves') {
    addMesh(parent, getRoundedBox(0.218, 0.188, 0.218, 0.03, 2), primary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.20, 0.05, 0.20, 0.02, 2), secondary, 0, 0.08, 0);
  } else if (kind === 'acc_earrings') {
    const stud = getRoundedBox(0.055, 0.08, 0.055, 0.018, 2);
    addMesh(parent, stud, primary, -0.40, 0, 0, Math.PI / 4, 0, 0);
    addMesh(parent, stud, primary, 0.40, 0, 0, Math.PI / 4, 0, 0);
    addMesh(parent, getRoundedBox(0.035, 0.035, 0.035, 0.01, 1), accent, -0.40, -0.045, 0);
    addMesh(parent, getRoundedBox(0.035, 0.035, 0.035, 0.01, 1), accent, 0.40, -0.045, 0);
  } else if (kind === 'acc_pin') {
    const pinGeo = regGeo(createCrownEmblemGeometry(0.65));
    addMesh(parent, pinGeo, primary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.04, 0.04, 0.03, 0.01, 1), secondary, 0, -0.01, 0.015);
  } else if (kind === 'acc_wings') {
    const wingL = new THREE.Group();
    wingL.position.set(-0.12, 0.08, 0);
    addMesh(wingL, getRoundedBox(0.46, 0.26, 0.05, 0.02, 2), primary, -0.24, 0.06, -0.04, 0, 0.28, 0.22);
    addMesh(wingL, getRoundedBox(0.32, 0.16, 0.045, 0.02, 2), secondary, -0.18, -0.12, -0.03, 0, 0.22, -0.12);
    parent.add(wingL);

    const wingR = new THREE.Group();
    wingR.position.set(0.12, 0.08, 0);
    addMesh(wingR, getRoundedBox(0.46, 0.26, 0.05, 0.02, 2), primary, 0.24, 0.06, -0.04, 0, -0.28, -0.22);
    addMesh(wingR, getRoundedBox(0.32, 0.16, 0.045, 0.02, 2), secondary, 0.18, -0.12, -0.03, 0, -0.22, 0.12);
    parent.add(wingR);

    livingParts.wingLeft = wingL;
    livingParts.wingRight = wingR;
  }
}

function buildSpecialItemGeometry(
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
  livingParts: CharacterRig['livingParts'],
  regMat: <T extends THREE.Material>(m: T) => T,
) {
  if (kind === 'sp_companion_cube') {
    addMesh(parent, getRoundedBox(0.26, 0.24, 0.26, 0.06, 2), primary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.06, 0.08, 0.04, 0.015, 1), secondary, -0.06, 0.02, 0.12);
    addMesh(parent, getRoundedBox(0.06, 0.08, 0.04, 0.015, 1), secondary, 0.06, 0.02, 0.12);
    addMesh(parent, getRoundedBox(0.12, 0.08, 0.04, 0.02, 1), accent, 0, 0.15, 0);
    livingParts.companion = parent;
  } else if (kind === 'sp_mini_robot') {
    addMesh(parent, getRoundedBox(0.28, 0.22, 0.24, 0.05, 2), primary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.22, 0.1, 0.04, 0.02, 1), secondary, 0, 0.02, 0.11);
    addMesh(parent, getRoundedBox(0.06, 0.04, 0.05, 0.01, 1), accent, -0.05, 0.02, 0.125);
    addMesh(parent, getRoundedBox(0.06, 0.04, 0.05, 0.01, 1), accent, 0.05, 0.02, 0.125);
    const prop = new THREE.Group();
    prop.position.set(0, 0.15, 0);
    addMesh(prop, getRoundedBox(0.32, 0.02, 0.05, 0.01, 1), accent, 0, 0, 0);
    addMesh(prop, getRoundedBox(0.05, 0.02, 0.32, 0.01, 1), accent, 0, 0, 0);
    parent.add(prop);
    livingParts.companion = parent;
    livingParts.robotPropeller = prop;
  } else if (kind === 'sp_geo_critter') {
    parent.position.set(-0.72, 0.12, 0.14);
    addMesh(parent, getRoundedBox(0.28, 0.22, 0.3, 0.07, 2), primary, 0, 0, 0);
    addMesh(parent, getRoundedBox(0.08, 0.12, 0.08, 0.02, 2), secondary, -0.09, 0.13, 0.04);
    addMesh(parent, getRoundedBox(0.08, 0.12, 0.08, 0.02, 2), secondary, 0.09, 0.13, 0.04);
    addMesh(parent, getRoundedBox(0.05, 0.06, 0.03, 0.01, 1), accent, -0.06, 0.02, 0.145);
    addMesh(parent, getRoundedBox(0.05, 0.06, 0.03, 0.01, 1), accent, 0.06, 0.02, 0.145);
    livingParts.critter = parent;
  } else if (kind === 'sp_particles') {
    parent.position.set(-0.86, -0.4, 0.1);
    const moteGeo = new THREE.OctahedronGeometry(0.055, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      addMesh(
        parent,
        moteGeo,
        i % 2 === 0 ? primary : accent,
        Math.cos(ang) * 0.65,
        Math.sin(i * 1.4) * 0.45,
        Math.sin(ang) * 0.65,
      );
    }
    livingParts.motes = parent;
  } else if (kind === 'sp_aura') {
    const ringGeo = new THREE.RingGeometry(0.54, 0.68, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const auraMat = regMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color((primary as THREE.MeshStandardMaterial).color),
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(ringGeo, auraMat);
    mesh.position.y = 0.01;
    parent.add(mesh);
    livingParts.auraRing = parent;
  }
}

function buildSignatureGeometry(
  kind: string,
  torso: THREE.Group,
  armR: THREE.Group,
  shoeL: THREE.Group,
  shoeR: THREE.Group,
  primary: THREE.Material,
  secondary: THREE.Material,
  regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
) {
  if (kind === 'sig_emblem') {
    const g = regGeo(createCrownEmblemGeometry(0.7));
    addMesh(torso, g, primary, -0.165, 0.29, 0.214);
  } else if (kind === 'sig_stitch') {
    const stitch = getRoundedBox(0.06, 0.02, 0.02, 0.005, 1);
    addMesh(torso, stitch, primary, -0.165, 0.34, 0.214, 0, 0, 0.5);
    addMesh(torso, stitch, primary, -0.165, 0.34, 0.214, 0, 0, -0.5);
  } else if (kind === 'sig_shoulder') {
    addMesh(torso, getRoundedBox(0.24, 0.13, 0.28, 0.04, 2), primary, -0.34, 0.44, 0);
    addMesh(torso, getRoundedBox(0.08, 0.08, 0.08, 0.02, 1), secondary, -0.42, 0.47, 0.08);
  } else if (kind === 'sig_wristband') {
    addMesh(armR, getRoundedBox(0.195, 0.055, 0.195, 0.02, 2), primary, 0.016, -0.176, 0, 0, 0, 0.03);
    addMesh(armR, getRoundedBox(0.06, 0.048, 0.07, 0.015, 1), secondary, 0.091, -0.176, 0, 0, 0, 0.03);
  } else if (kind === 'sig_sole_motif') {
    const isSandal = Boolean(shoeL.getObjectByName('SandalSole'));
    const motifW = isSandal ? 0.268 : 0.298;
    const motifH = isSandal ? 0.032 : 0.024;
    const motifY = isSandal ? -0.052 : -0.069;
    const motifZ = isSandal ? 0.02 : 0.045;
    addMesh(shoeL, getRoundedBox(motifW, motifH, 0.11, 0.01, 1), primary, 0, motifY, motifZ);
    addMesh(shoeR, getRoundedBox(motifW, motifH, 0.11, 0.01, 1), primary, 0, motifY, motifZ);
  }
}
