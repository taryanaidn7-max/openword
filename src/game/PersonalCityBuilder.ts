import * as THREE from 'three';
import { CityBuildObject, ColliderBox, ElevatorDef, InteractZone } from './types';
import {
  buildKotaUtamaResidentialHouse,
  createEnterableSkyscraper,
  getBilingualSignMaterial,
  getPBRMat,
} from './AssetBuilder';
import { InteriorBounds, WalkableSurface, evaluateWalkableSurfaceY } from './ChunkManager';

export interface PersonalCityLotDef {
  id: string;
  label: string;
  district: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export const PERSONAL_CITY_BLOCKS: PersonalCityLotDef[] = [
  // Blok Jalan Utama Barat (X = -20, menghadap Timur +X ke Jalan Utama)
  { id: 'lot_w1', label: 'Blok B1', district: 'Boulevard Barat', x: -20, z: -86, halfW: 10, halfD: 10 },
  { id: 'lot_w2', label: 'Blok B2', district: 'Boulevard Barat', x: -20, z: -62, halfW: 10, halfD: 10 },
  { id: 'lot_w3', label: 'Blok B3', district: 'Boulevard Barat', x: -20, z: -38, halfW: 10, halfD: 10 },
  { id: 'lot_w4', label: 'Blok B4', district: 'Boulevard Barat', x: -20, z: -14, halfW: 10, halfD: 10 },
  { id: 'lot_w5', label: 'Blok B5', district: 'Boulevard Barat', x: -20, z: 10, halfW: 10, halfD: 10 },
  // Blok Jalan Utama Timur (X = +20, menghadap Barat -X ke Jalan Utama)
  { id: 'lot_e1', label: 'Blok T1', district: 'Boulevard Timur', x: 20, z: -86, halfW: 10, halfD: 10 },
  { id: 'lot_e2', label: 'Blok T2', district: 'Boulevard Timur', x: 20, z: -62, halfW: 10, halfD: 10 },
  { id: 'lot_e3', label: 'Blok T3', district: 'Boulevard Timur', x: 20, z: -38, halfW: 10, halfD: 10 },
  { id: 'lot_e4', label: 'Blok T4', district: 'Boulevard Timur', x: 20, z: -14, halfW: 10, halfD: 10 },
  { id: 'lot_e5', label: 'Blok T5', district: 'Boulevard Timur', x: 20, z: 10, halfW: 10, halfD: 10 },
  // Blok Sisi Barat Luar (X = -46)
  { id: 'lot_ww1', label: 'Blok BB1', district: 'Sektor Barat', x: -46, z: -86, halfW: 10, halfD: 10 },
  { id: 'lot_ww2', label: 'Blok BB2', district: 'Sektor Barat', x: -46, z: -62, halfW: 10, halfD: 10 },
  { id: 'lot_ww3', label: 'Blok BB3', district: 'Sektor Barat', x: -46, z: -38, halfW: 10, halfD: 10 },
  { id: 'lot_ww4', label: 'Blok BB4', district: 'Sektor Barat', x: -46, z: -14, halfW: 10, halfD: 10 },
  { id: 'lot_ww5', label: 'Blok BB5', district: 'Sektor Barat', x: -46, z: 10, halfW: 10, halfD: 10 },
  // Blok Sisi Timur Luar (X = +46)
  { id: 'lot_ee1', label: 'Blok TT1', district: 'Sektor Timur', x: 46, z: -86, halfW: 10, halfD: 10 },
  { id: 'lot_ee2', label: 'Blok TT2', district: 'Sektor Timur', x: 46, z: -62, halfW: 10, halfD: 10 },
  { id: 'lot_ee3', label: 'Blok TT3', district: 'Sektor Timur', x: 46, z: -38, halfW: 10, halfD: 10 },
  { id: 'lot_ee4', label: 'Blok TT4', district: 'Sektor Timur', x: 46, z: -14, halfW: 10, halfD: 10 },
  { id: 'lot_ee5', label: 'Blok TT5', district: 'Sektor Timur', x: 46, z: 10, halfW: 10, halfD: 10 },
  // Blok Bundaran Selatan (Z = +50, menghadap Utara -Z ke Bundaran Jalan)
  { id: 'lot_s1', label: 'Blok S1', district: 'Bundaran Selatan', x: -36, z: 50, halfW: 10, halfD: 10 },
  { id: 'lot_s2', label: 'Blok S2', district: 'Bundaran Selatan', x: -12, z: 50, halfW: 10, halfD: 10 },
  { id: 'lot_s3', label: 'Blok S3', district: 'Bundaran Selatan', x: 12, z: 50, halfW: 10, halfD: 10 },
  { id: 'lot_s4', label: 'Blok S4', district: 'Bundaran Selatan', x: 36, z: 50, halfW: 10, halfD: 10 },
];

/**
 * Computes the 90-degree snapped rotation.y yaw so a building's front doorway (local +Z)
 * faces directly toward the nearest road centerline (starter boulevard, turnaround plaza,
 * or any user-placed road_segment).
 */
export function getPersonalCityRoadFacingYaw(
  x: number,
  z: number,
  placedObjects: CityBuildObject[] = []
): number {
  // Nearest point on central starter road (X = 0, Z in [-106..27])
  const clampedZ = THREE.MathUtils.clamp(z, -106, 27);
  let bestX = 0;
  let bestZ = clampedZ;
  let bestDistSq = x * x + (z - clampedZ) * (z - clampedZ);

  // Also check South roundabout plaza perimeter (center (0, 27), radius 9.5)
  const dPlaza = Math.hypot(x, z - 27);
  if (dPlaza > 0.5) {
    const px = (x / dPlaza) * 9.5;
    const pz = 27 + ((z - 27) / dPlaza) * 9.5;
    const pDistSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (pDistSq < bestDistSq) {
      bestDistSq = pDistSq;
      bestX = px;
      bestZ = pz;
    }
  }

  // Also check any custom placed road segments (12m long along their local Z axis)
  for (let i = 0; i < placedObjects.length; i++) {
    const obj = placedObjects[i];
    if (obj.kind !== 'road_segment') continue;
    const ry = obj.rotY || 0;
    const dirX = Math.sin(ry);
    const dirZ = Math.cos(ry);
    const proj = THREE.MathUtils.clamp((x - obj.x) * dirX + (z - obj.z) * dirZ, -6, 6);
    const rx = obj.x + dirX * proj;
    const rz = obj.z + dirZ * proj;
    const dSq = (x - rx) * (x - rx) + (z - rz) * (z - rz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = rx;
      bestZ = rz;
    }
  }

  // For South Plaza lots south of Z=34 without a closer custom side road, uniformly face North (-Z) toward the boulevard plaza
  if (z >= 34 && bestX === 0 && bestZ === 27) {
    return Math.PI;
  }

  const rawYaw = Math.atan2(bestX - x, bestZ - z);
  return Math.round(rawYaw / (Math.PI / 2)) * (Math.PI / 2);
}

export interface PersonalCityContext {
  group: THREE.Group;
  placedObjectsGroup: THREE.Group;
  colliders: ColliderBox[];
  walkables: WalkableSurface[];
  interiors: InteriorBounds[];
  elevators: ElevatorDef[];
  interactZones: InteractZone[];
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  getGroundHeight: (x: number, z: number, refY?: number) => number;
  syncPlacedObjects: (objects: CityBuildObject[]) => void;
  setSelectedLot: (lotId: string | null, objects?: CityBuildObject[]) => void;
  setBuilderOverlayVisible: (visible: boolean) => void;
}

export const PERSONAL_CITY_SPAWN = {
  x: 0,
  z: -95,
  yaw: 0, // Facing +Z (South into the buildable green valley)
};

export const PERSONAL_CITY_TUNNEL_TRIGGER = {
  minZ: -156.0,
  maxZ: -121.5,
  halfWidth: 7.4,
};

export const ADVENTURE_TUNNEL_SPAWN_EXIT = {
  x: -104.5,
  z: 72,
  yaw: Math.PI / 2, // Facing +X (East onto Adventure City Western Ring Road)
};

export const ADVENTURE_TUNNEL_TRIGGER = {
  minX: -160.0,
  maxX: -140.5,
  maxY: -2.0,
  centerZ: 72,
  halfWidth: 6.2,
};

/**
 * Builds a reusable shaded Dark Valley Tunnel arch + mountain rock frame + glowing portal.
 * Local coordinates:
 *  - Entrance mouth at local Z = 0, extending into the dark mountain toward local Z = -30
 *  - Opening width: 14.4m (fits 4 cars wide / buses cleanly), height: 7.4m
 */
export function createDarkValleyTunnelAssembly(signText: string, subText: string): THREE.Group {
  const g = new THREE.Group();

  const darkRockMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.96,
    metalness: 0.04,
    flatShading: true,
  });
  const slateRockMat = new THREE.MeshStandardMaterial({
    color: 0x333c4a,
    roughness: 0.94,
    metalness: 0.05,
    flatShading: true,
  });
  const mossRockMat = new THREE.MeshStandardMaterial({
    color: 0x2a4534,
    roughness: 0.95,
    metalness: 0.02,
    flatShading: true,
  });
  const concreteRimMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85,
    metalness: 0.08,
  });
  const darkTunnelWallMat = new THREE.MeshStandardMaterial({
    color: 0x0b101b,
    roughness: 0.95,
    metalness: 0.05,
  });
  const voidPortalMat = new THREE.MeshBasicMaterial({
    color: 0x04070f,
    side: THREE.DoubleSide,
  });
  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });
  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });

  // 1. Concrete tunnel portal frame at mouth (Z = 0..-2.6)
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.2, 3.2), concreteRimMat);
  leftPillar.position.set(-8.6, 4.1, -1.2);
  leftPillar.castShadow = true;
  leftPillar.receiveShadow = true;
  g.add(leftPillar);

  const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.2, 3.2), concreteRimMat);
  rightPillar.position.set(8.6, 4.1, -1.2);
  rightPillar.castShadow = true;
  rightPillar.receiveShadow = true;
  g.add(rightPillar);

  const topLint = new THREE.Mesh(new THREE.BoxGeometry(19.8, 2.2, 3.4), concreteRimMat);
  topLint.position.set(0, 8.4, -1.2);
  topLint.castShadow = true;
  topLint.receiveShadow = true;
  g.add(topLint);

  // Overhead sign board above portal mouth
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(14.6, 2.3, 0.4), darkRockMat);
  signFrame.position.set(0, 8.7, 0.55);
  g.add(signFrame);

  const signMat = getBilingualSignMaterial(signText, subText, '#0f172a', '#fbbf24');
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(14.1, 1.95), signMat);
  signFace.position.set(0, 8.7, 0.78);
  g.add(signFace);

  // 2. Deep dark interior tunnel walls & roof (Z = -1 to -30)
  const tunnelLen = 29;
  const innerLeft = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.0, tunnelLen), darkTunnelWallMat);
  innerLeft.position.set(-8.2, 4.0, -15.5);
  g.add(innerLeft);

  const innerRight = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.0, tunnelLen), darkTunnelWallMat);
  innerRight.position.set(8.2, 4.0, -15.5);
  g.add(innerRight);

  const innerRoof = new THREE.Mesh(new THREE.BoxGeometry(17.8, 1.6, tunnelLen), darkTunnelWallMat);
  innerRoof.position.set(0, 8.2, -15.5);
  g.add(innerRoof);

  // Inner tunnel asphalt floor
  const tunnelFloor = new THREE.Mesh(
    new THREE.BoxGeometry(15.4, 0.24, tunnelLen + 4),
    getPBRMat('asphalt', 0x1e2430, 0.9, 0.05)
  );
  tunnelFloor.position.set(0, 0.06, -14.0);
  tunnelFloor.receiveShadow = true;
  g.add(tunnelFloor);

  // Center dashed yellow markings leading into darkness
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 });
  for (let i = 0; i < 6; i++) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 2.5), yellowLineMat);
    dash.position.set(0, 0.19, -1.5 - i * 4.4);
    g.add(dash);
  }

  // Glowing side guide strips & wall lamps fading into the dark tunnel
  for (let i = 0; i < 5; i++) {
    const zPos = -3.2 - i * 4.8;
    const mat = i >= 3 ? cyanGlowMat : amberGlowMat;
    for (const side of [-1, 1]) {
      const curbLight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 1.15), mat);
      curbLight.position.set(side * 7.2, 0.3, zPos);
      g.add(curbLight);

      const wallLamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.85), mat);
      wallLamp.position.set(side * 7.35, 5.2, zPos);
      g.add(wallLamp);
    }
  }

  // Deep pitch-dark portal veil + subtle glowing cyan frame inside tunnel (Z = -23)
  const portalCurtain = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 7.6), voidPortalMat);
  portalCurtain.position.set(0, 3.8, -23.5);
  g.add(portalCurtain);

  const portalGlowTop = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.24, 0.24), cyanGlowMat);
  portalGlowTop.position.set(0, 7.2, -23.2);
  g.add(portalGlowTop);

  // 3. Clean rectangular stepped concrete outer box shell + earth cap (strictly behind Z = 0, zero road overlap)
  const outerBoxShell = new THREE.Mesh(new THREE.BoxGeometry(20.4, 9.8, tunnelLen + 2.0), darkRockMat);
  outerBoxShell.position.set(0, 4.9, -15.8);
  outerBoxShell.castShadow = true;
  outerBoxShell.receiveShadow = true;
  g.add(outerBoxShell);

  const roofDeckCap = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.7, tunnelLen + 2.6), slateRockMat);
  roofDeckCap.position.set(0, 10.05, -15.8);
  roofDeckCap.receiveShadow = true;
  g.add(roofDeckCap);

  // Subtle yellow/black corner safety bollards at mouth flanks (strictly Z <= -0.2)
  for (const side of [-1, 1]) {
    const bollard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 0.42), amberGlowMat);
    bollard.position.set(side * 7.6, 0.68, -0.3);
    g.add(bollard);
  }

  return g;
}

/**
 * Builds an underground descending dark rectangular box-tunnel ("terowongan bawah tanah kotak gelap")
 * branching cleanly from a flat road edge without protruding onto the main street.
 *
 * Local coordinates (before rotating +PI/2 around Y so local -Z goes West along -X):
 *  - Local Z = 0.0 : Flush edge of Western Ring Road (X = -111.0). ZERO geometry extends into Z > 0!
 *  - Local Z = 0.0..-2.0 : Flat road apron transition at y = +0.16
 *  - Local Z = -2.0..-28.0 : Open-cut descending asphalt ramp sloping smoothly from y = +0.16 down to y = -6.20
 *  - Local Z = -20.0..-45.0 : Dark rectangular concrete box-tunnel ("kotak gelap") buried underground
 *  - Local Z = -38.5 : Pitch-dark portal veil + glowing cyan rectangular threshold inside underground box
 */
export function createUndergroundBoxTunnelAssembly(signText: string, subText: string): THREE.Group {
  const g = new THREE.Group();

  const asphaltMat = getPBRMat('asphalt', 0x1e2430, 0.9, 0.05);
  const concreteWallMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.88,
    metalness: 0.08,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.86,
    metalness: 0.12,
  });
  const boxInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.96,
    metalness: 0.04,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.65,
  });
  const grassApronMat = new THREE.MeshStandardMaterial({
    color: 0x3f8f4e,
    roughness: 0.94,
    metalness: 0.0,
  });
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  const whiteLineMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 });
  const blackStripeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });
  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const voidPortalMat = new THREE.MeshBasicMaterial({
    color: 0x02040a,
    side: THREE.DoubleSide,
  });

  const roadHalfW = 6.0; // 12.0m clear 2-lane road (fits buses/trucks easily)
  const wallThick = 1.4;
  const wallCenterX = roadHalfW + wallThick / 2; // ±6.7m (outer face at ±7.4m)

  const topY = 0.16;
  const botY = -6.2;
  const rampStartZ = -2.0; // X = -113.0
  const boxMouthZ = -20.0; // X = -131.0
  const rampEndZ = -28.0; // X = -139.0
  const tunnelEndZ = -45.0; // X = -156.0
  const rampRun = Math.abs(rampEndZ - rampStartZ); // 26.0m
  const rampDrop = topY - botY; // 6.36m
  const slopeAngle = Math.atan2(rampDrop, rampRun); // ~0.2399 rad (~13.7 deg)
  const rampHyp = Math.hypot(rampRun, rampDrop);

  // 1. Flat road transition apron (local Z = 0.0..-2.2, strictly west of road edge)
  const apronSlab = new THREE.Mesh(new THREE.BoxGeometry(roadHalfW * 2, 0.24, 2.4), asphaltMat);
  apronSlab.position.set(0, topY - 0.12, -1.1);
  apronSlab.receiveShadow = true;
  g.add(apronSlab);

  // 2. Smoothly inclined descending asphalt ramp (Z = -2.0 -> -28.0, y = +0.16 -> -6.20)
  const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(roadHalfW * 2, 0.36, rampHyp + 0.5), asphaltMat);
  rampDeck.position.set(0, (topY + botY) / 2 - 0.18, (rampStartZ + rampEndZ) / 2);
  rampDeck.rotation.x = -slopeAngle;
  rampDeck.receiveShadow = true;
  g.add(rampDeck);

  // 3. Flat deep underground chamber floor (Z = -27.8 -> -45.5, y = -6.20)
  const chamberLen = Math.abs(tunnelEndZ - rampEndZ) + 1.0;
  const chamberFloor = new THREE.Mesh(new THREE.BoxGeometry(roadHalfW * 2 + 0.4, 0.36, chamberLen), asphaltMat);
  chamberFloor.position.set(0, botY - 0.18, (rampEndZ + tunnelEndZ) / 2);
  chamberFloor.receiveShadow = true;
  g.add(chamberFloor);

  // Dashed yellow center guide stripes & crisp white edge stripes going down into darkness
  const numRampDashes = 7;
  for (let i = 0; i < numRampDashes; i++) {
    const t = (i + 0.35) / numRampDashes;
    const dz = rampStartZ - t * rampRun;
    const dy = topY - t * rampDrop + 0.025;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 2.2), yellowLineMat);
    dash.position.set(0, dy, dz);
    dash.rotation.x = -slopeAngle;
    g.add(dash);
  }
  for (const side of [-1, 1]) {
    const edgeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, rampHyp), whiteLineMat);
    edgeStrip.position.set(side * (roadHalfW - 0.45), (topY + botY) / 2 + 0.02, (rampStartZ + rampEndZ) / 2);
    edgeStrip.rotation.x = -slopeAngle;
    g.add(edgeStrip);

    const deepEdge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, chamberLen - 1.5), whiteLineMat);
    deepEdge.position.set(side * (roadHalfW - 0.45), botY + 0.02, (rampEndZ + tunnelEndZ) / 2);
    g.add(deepEdge);
  }
  for (let z = -30.0; z >= -40.0; z -= 4.0) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 2.0), yellowLineMat);
    dash.position.set(0, botY + 0.025, z);
    g.add(dash);
  }

  // 4. Open-cut concrete retaining walls flanking the descending ramp (Z = -1.2..-20.2)
  const openWallLen = Math.abs(boxMouthZ - -1.2); // 18.8m
  const openWallCenterZ = (-1.2 + boxMouthZ) / 2;
  const openWallTopY = 0.85;
  const openWallBotY = botY - 0.6;
  const openWallH = openWallTopY - openWallBotY;

  for (const side of [-1, 1]) {
    const retWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, openWallH, openWallLen), concreteWallMat);
    retWall.position.set(side * wallCenterX, (openWallTopY + openWallBotY) / 2, openWallCenterZ);
    retWall.castShadow = true;
    retWall.receiveShadow = true;
    g.add(retWall);

    // Dark charcoal coping cap along top of retaining wall
    const coping = new THREE.Mesh(new THREE.BoxGeometry(wallThick + 0.16, 0.18, openWallLen + 0.2), darkConcreteMat);
    coping.position.set(side * wallCenterX, openWallTopY + 0.09, openWallCenterZ);
    g.add(coping);

    // Sleek steel safety guardrail atop retaining wall
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, openWallLen), steelMat);
    railTop.position.set(side * (wallCenterX + side * 0.25), openWallTopY + 0.65, openWallCenterZ);
    g.add(railTop);
    const railMid = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, openWallLen), steelMat);
    railMid.position.set(side * (wallCenterX + side * 0.25), openWallTopY + 0.38, openWallCenterZ);
    g.add(railMid);

    for (let pz = -2.0; pz >= boxMouthZ + 0.5; pz -= 3.6) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.12), steelMat);
      post.position.set(side * (wallCenterX + side * 0.25), openWallTopY + 0.36, pz);
      g.add(post);
    }

    // Yellow/black striped hazard pylon at ramp entrance corner (Z = -1.25, never on the road!)
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.2, 0.55), yellowLineMat);
    pylon.position.set(side * wallCenterX, 0.6, -1.25);
    g.add(pylon);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.58), blackStripeMat);
    band.position.set(side * wallCenterX, 0.65, -1.25);
    g.add(band);

    // Warm amber guide wall lights descending along the concrete retaining walls
    for (let i = 0; i < 4; i++) {
      const lz = -4.2 - i * 4.4;
      const t = THREE.MathUtils.clamp((rampStartZ - lz) / rampRun, 0, 1);
      const floorHere = topY - t * rampDrop;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.95), amberGlowMat);
      lamp.position.set(side * (roadHalfW - 0.02), floorHere + 0.72, lz);
      g.add(lamp);
    }
  }

  // 5. Overhead Rectangular Entrance Sign Gantry at local Z = -3.2 (strictly west of main road!)
  const gantryZ = -3.2;
  const gantryHeight = 5.6;
  for (const side of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, gantryHeight, 0.45), steelMat);
    col.position.set(side * wallCenterX, openWallTopY + gantryHeight / 2, gantryZ);
    col.castShadow = true;
    g.add(col);
  }
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(wallCenterX * 2 + 0.6, 0.45, 0.48), steelMat);
  crossBeam.position.set(0, openWallTopY + gantryHeight - 0.22, gantryZ);
  crossBeam.castShadow = true;
  g.add(crossBeam);

  const gantrySignBox = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.95, 0.34), darkConcreteMat);
  gantrySignBox.position.set(0, openWallTopY + gantryHeight - 0.25, gantryZ + 0.14);
  g.add(gantrySignBox);

  const mainSignMat = getBilingualSignMaterial(signText, subText, '#0b1120', '#fbbf24');
  const gantrySignFace = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 1.68), mainSignMat);
  gantrySignFace.position.set(0, openWallTopY + gantryHeight - 0.25, gantryZ + 0.33);
  g.add(gantrySignFace);

  // 6. DARK RECTANGULAR BOX TUNNEL ("KOTAK GELAP") buried underground (local Z = -20.0..-45.0)
  const boxLen = Math.abs(tunnelEndZ - boxMouthZ); // 25.0m
  const boxCenterZ = (boxMouthZ + tunnelEndZ) / 2;
  const roofBottomY = 0.45; // 4.69m clearance at mouth, 6.65m inside chamber (fits buses + camera!)
  const roofTopY = 1.25; // Crisp dark rectangular concrete portal brow above ground
  const boxWallH = roofTopY - (botY - 0.6);

  // Dark rectangular portal mouth frame (strict 90-degree geometric box)
  const portalLint = new THREE.Mesh(new THREE.BoxGeometry(wallCenterX * 2 + wallThick + 0.6, 1.35, 2.2), darkConcreteMat);
  portalLint.position.set(0, roofBottomY + 0.675, boxMouthZ - 0.8);
  portalLint.castShadow = true;
  portalLint.receiveShadow = true;
  g.add(portalLint);

  // Rectangular portal header sign right above the dark box mouth facing up the ramp
  const mouthSignMat = getBilingualSignMaterial('TEROWONGAN KOTAK GELAP', 'TURUN KE KOTA PRIBADI', '#050810', '#38bdf8');
  const mouthSign = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 1.05), mouthSignMat);
  mouthSign.position.set(0, roofBottomY + 0.68, boxMouthZ + 0.33);
  g.add(mouthSign);

  // Recessed amber clearance stripe along bottom edge of box lintel
  const clearanceBar = new THREE.Mesh(new THREE.BoxGeometry(roadHalfW * 2, 0.16, 0.2), amberGlowMat);
  clearanceBar.position.set(0, roofBottomY + 0.04, boxMouthZ + 0.26);
  g.add(clearanceBar);

  // Pitch-dark rectangular box interior walls, ceiling, and back enclosure
  for (const side of [-1, 1]) {
    const innerWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, boxWallH, boxLen), boxInteriorMat);
    innerWall.position.set(side * wallCenterX, (roofTopY + botY - 0.6) / 2, boxCenterZ);
    g.add(innerWall);
  }
  const innerCeiling = new THREE.Mesh(new THREE.BoxGeometry(wallCenterX * 2 + wallThick, 0.8, boxLen), boxInteriorMat);
  innerCeiling.position.set(0, roofBottomY + 0.4, boxCenterZ);
  g.add(innerCeiling);

  // Recessed dark-tunnel ceiling LED light strips & curb lights receding into darkness
  for (let i = 0; i < 4; i++) {
    const lz = boxMouthZ - 2.6 - i * 4.5;
    const lightMat = i >= 2 ? cyanGlowMat : amberGlowMat;
    const ceilStrip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.1, 0.36), lightMat);
    ceilStrip.position.set(0, roofBottomY - 0.04, lz);
    g.add(ceilStrip);

    const t = THREE.MathUtils.clamp((rampStartZ - lz) / rampRun, 0, 1);
    const floorHere = topY - t * rampDrop;
    for (const side of [-1, 1]) {
      const lowLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 1.0), lightMat);
      lowLight.position.set(side * (roadHalfW - 0.04), floorHere + 0.4, lz);
      g.add(lowLight);
    }
  }

  // Deep pitch-black portal curtain + crisp rectangular glowing cyan portal frame inside dark box
  const portalZ = -38.5; // X = -149.5
  const portalH = roofBottomY - botY;
  const portalCurtain = new THREE.Mesh(new THREE.PlaneGeometry(roadHalfW * 2, portalH), voidPortalMat);
  portalCurtain.position.set(0, botY + portalH / 2, portalZ);
  g.add(portalCurtain);

  const portalFrameTop = new THREE.Mesh(new THREE.BoxGeometry(roadHalfW * 2 - 0.4, 0.22, 0.22), cyanGlowMat);
  portalFrameTop.position.set(0, roofBottomY - 0.25, portalZ + 0.25);
  g.add(portalFrameTop);
  for (const side of [-1, 1]) {
    const portalFrameSide = new THREE.Mesh(new THREE.BoxGeometry(0.22, portalH - 0.4, 0.22), cyanGlowMat);
    portalFrameSide.position.set(side * (roadHalfW - 0.2), botY + portalH / 2, portalZ + 0.25);
    g.add(portalFrameSide);
  }

  // 7. Seamless grass collar aprons sealing the coarse chunk terrain cutout on left/right flanks & above buried box
  for (const side of [-1, 1]) {
    const sideApron = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 54.0), grassApronMat);
    sideApron.rotation.x = -Math.PI / 2;
    sideApron.position.set(side * (wallCenterX + wallThick / 2 + 4.8), 0.015, -27.5);
    sideApron.receiveShadow = true;
    g.add(sideApron);
  }
  // Buried grass roof cap covering the underground box behind the concrete portal brow (Z = -21.8..-54.5)
  const roofGrassCap = new THREE.Mesh(new THREE.BoxGeometry(wallCenterX * 2 + wallThick + 18.0, 0.24, 33.0), grassApronMat);
  roofGrassCap.position.set(0, 0.02, -38.2);
  roofGrassCap.receiveShadow = true;
  g.add(roofGrassCap);

  return g;
}

/**
 * Builds the player's empty Personal City Valley map:
 *  - Flat lush low-poly buildable green valley (240m x 240m: X/Z in [-120, 120])
 *  - Wide 4-car-equivalent starter entrance road (2-lane central asphalt 9m + left/right compacted soil shoulders 4.2m each)
 *  - Matching Dark Valley Return Tunnel at the North cliff (X = 0, Z = -108..-138)
 *  - Encircling low-poly mountain valley walls + subtle land boundary markers
 */
export function buildPersonalCityValley(): PersonalCityContext {
  const group = new THREE.Group();
  group.name = 'PersonalCityValleyRoot';
  const colliders: ColliderBox[] = [];
  const interactZones: InteractZone[] = [];

  // 1. Wide outer valley base + vibrant flat buildable green terrain
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: 0x3b6e35,
    roughness: 0.95,
    metalness: 0.0,
  });
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.04;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Buildable 240m x 240m lush meadow pad
  const meadowMat = getPBRMat('grass', 0x56a34a, 0.92, 0.0);
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), meadowMat);
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.y = 0.0;
  meadow.receiveShadow = true;
  group.add(meadow);

  // Subtle low-poly land parcel plot lines (8x8m city building grid hints along road)
  const plotLineMat = new THREE.MeshBasicMaterial({
    color: 0xa7f3d0,
    transparent: true,
    opacity: 0.2,
  });
  for (let gx = -96; gx <= 96; gx += 24) {
    if (Math.abs(gx) < 12) continue;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 210), plotLineMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(gx, 0.02, 0);
    group.add(strip);
  }
  for (let gz = -96; gz <= 96; gz += 24) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(210, 0.18), plotLineMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0.02, gz);
    group.add(strip);
  }

  // 2. Starter Wide Entrance Road (X = 0, Z = -108 to +26):
  //    Central 2-lane dark asphalt (9.0m wide) + left & right compacted earth shoulders (4.2m wide each)
  //    Total drivable width = 17.4m (~4 cars side by side), upgradeable in Tahap 3.
  const roadLen = 136;
  const roadCenterZ = -41; // spans Z = -109 to +27

  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0xb5976d,
    roughness: 0.96,
    metalness: 0.0,
  });
  const shoulderBase = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.16, roadLen), shoulderMat);
  shoulderBase.position.set(0, 0.04, roadCenterZ);
  shoulderBase.receiveShadow = true;
  group.add(shoulderBase);

  const asphaltMat = getPBRMat('asphalt', 0x2c3340, 0.88, 0.05);
  const centralRoad = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.16, roadLen), asphaltMat);
  centralRoad.position.set(0, 0.08, roadCenterZ);
  centralRoad.receiveShadow = true;
  group.add(centralRoad);

  // Turnaround plaza at south end of starter boulevard (Z = 27)
  const plazaDirt = new THREE.Mesh(new THREE.CylinderGeometry(14.0, 14.4, 0.16, 20), shoulderMat);
  plazaDirt.position.set(0, 0.04, 27);
  plazaDirt.receiveShadow = true;
  group.add(plazaDirt);

  const plazaAsphalt = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.8, 0.16, 20), asphaltMat);
  plazaAsphalt.position.set(0, 0.08, 27);
  plazaAsphalt.receiveShadow = true;
  group.add(plazaAsphalt);

  // Crisp road markings: dashed yellow center line + white edge lines
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  for (let z = -104; z <= 22; z += 6) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 3.0), yellowMat);
    dash.position.set(0, 0.17, z);
    group.add(dash);
  }
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, roadLen - 4), whiteMat);
    edge.position.set(side * 4.25, 0.17, roadCenterZ);
    group.add(edge);
  }

  // Friendly Starter Valley Signboard beside the entrance road (clear of all buildable lots)
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.2 });
  const welcomeSignGroup = new THREE.Group();
  welcomeSignGroup.position.set(11.5, 0, -103);
  welcomeSignGroup.rotation.y = -0.35;
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), postMat);
  pL.position.set(-2.2, 2.1, 0);
  const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), postMat);
  pR.position.set(2.2, 2.1, 0);
  const board = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.1, 0.22), postMat);
  board.position.set(0, 3.6, 0);
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(5.3, 1.85),
    getBilingualSignMaterial(
      'pc_welcome',
      'LEMBAH KOTA PRIBADI',
      'PERSONAL CITY VALLEY',
      '#065f46',
      'LAHAN SIAP BANGUN 240×240M',
      '240×240M BUILDABLE LAND'
    )
  );
  boardFace.position.set(0, 3.6, 0.13);
  welcomeSignGroup.add(pL, pR, board, boardFace);
  group.add(welcomeSignGroup);

  // Subtle corner land boundary pylons at (+/-114, +/-114)
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.7,
    roughness: 0.4,
  });
  for (const cx of [-114, 114]) {
    for (const cz of [-114, 114]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 1.1), postMat);
      pylon.position.set(cx, 1.3, cz);
      group.add(pylon);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.55, 1.25), beaconMat);
      cap.position.set(cx, 2.85, cz);
      group.add(cap);
    }
  }

  // 3. Matching Dark Valley Return Tunnel on the North Cliff (X = 0, Z = -108..-138)
  const returnTunnel = createDarkValleyTunnelAssembly(
    'TEROWONGAN LEMBAH',
    'MENUJU ADVENTURE CITY & KOTA LAIN'
  );
  returnTunnel.position.set(0, 0, -108);
  group.add(returnTunnel);

  // Tunnel side wall colliders (keeps vehicles smoothly inside tunnel lane)
  colliders.push(
    { minX: -18, maxX: -7.6, minZ: -140, maxZ: -107.5, maxY: 12 },
    { minX: 7.6, maxX: 18, minZ: -140, maxZ: -107.5, maxY: 12 },
    // Back stop behind portal veil
    { minX: -12, maxX: 12, minZ: -142, maxZ: -133, maxY: 12 }
  );

  // Interact zone right inside the dark valley return tunnel mouth
  interactZones.push({
    id: 'personal_city_return_tunnel',
    type: 'valley_tunnel',
    label: 'Terowongan Lembah (Pilih Tujuan)',
    x: 0,
    z: -115,
    radius: 10.5,
  });

  // 4. Encircling Low-Poly Green/Slate Valley Mountain Ring (leaving gap at North tunnel X in [-16, 16])
  const hillDarkMat = new THREE.MeshStandardMaterial({
    color: 0x36593c,
    roughness: 0.94,
    flatShading: true,
  });
  const hillMidMat = new THREE.MeshStandardMaterial({
    color: 0x457548,
    roughness: 0.93,
    flatShading: true,
  });
  const cliffStoneMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.95,
    flatShading: true,
  });
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.95 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x255e36, roughness: 0.9, flatShading: true });

  const numPeaks = 44;
  for (let i = 0; i < numPeaks; i++) {
    const angle = (i / numPeaks) * Math.PI * 2;
    const dist = 148 + ((i * 19) % 24);
    const px = Math.sin(angle) * dist;
    const pz = -Math.cos(angle) * dist;

    // Leave clean opening around the North Dark Valley Return Tunnel
    if (pz < -100 && Math.abs(px) < 24) continue;

    const h = 24 + ((i * 13) % 28);
    const r = 24 + ((i * 7) % 16);
    const mat = i % 3 === 0 ? cliffStoneMat : i % 2 === 0 ? hillDarkMat : hillMidMat;
    const peak = new THREE.Mesh(coneGeo, mat);
    peak.position.set(px, h * 0.44, pz);
    peak.scale.set(r, h, r * 0.92);
    peak.rotation.y = i * 0.85;
    peak.receiveShadow = true;
    group.add(peak);

    // Scatter scenic low-poly trees near the valley rim (strictly outside 240x240 buildable interior)
    const rimDist = 124 + ((i * 5) % 8);
    const tx = Math.sin(angle + 0.04) * rimDist;
    const tz = -Math.cos(angle + 0.04) * rimDist;
    if (tz < -105 && Math.abs(tx) < 18) continue;
    const s = 1.1 + ((i * 3) % 5) * 0.14;
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.34 * s, 2.0 * s, 6), pineTrunkMat);
    tr.position.y = 1.0 * s;
    const lv1 = new THREE.Mesh(new THREE.ConeGeometry(1.8 * s, 3.6 * s, 7), pineLeafMat);
    lv1.position.y = 3.0 * s;
    const lv2 = new THREE.Mesh(new THREE.ConeGeometry(1.3 * s, 2.8 * s, 7), pineLeafMat);
    lv2.position.y = 4.9 * s;
    tree.add(tr, lv1, lv2);
    group.add(tree);
  }

  // Valley perimeter safety colliders so player/vehicles stay within the valley bowl
  colliders.push(
    { minX: -128, maxX: -121, minZ: -128, maxZ: 128, maxY: 20 },
    { minX: 121, maxX: 128, minZ: -128, maxZ: 128, maxY: 20 },
    { minX: -128, maxX: 128, minZ: 121, maxZ: 128, maxY: 20 },
    // North perimeter left & right of tunnel mouth
    { minX: -128, maxX: -14, minZ: -128, maxZ: -119, maxY: 20 },
    { minX: 14, maxX: 128, minZ: -128, maxZ: -119, maxY: 20 }
  );

  const walkables: WalkableSurface[] = [];
  const interiors: InteriorBounds[] = [];
  const elevators: ElevatorDef[] = [];

  const getGroundHeight = (x: number, z: number, refY?: number): number => {
    let h = 0.0;
    // Inside central asphalt road or roundabout plaza
    if (Math.abs(x) <= 4.5 && z >= -134 && z <= 27) h = 0.16;
    else if (Math.hypot(x, z - 27) <= 9.5) h = 0.16;
    // Compacted earth shoulders or tunnel approach
    else if (Math.abs(x) <= 8.7 && z >= -134 && z <= 27) h = 0.12;
    else if (Math.hypot(x, z - 27) <= 14.0) h = 0.12;

    const maxStepY = refY !== undefined ? refY + 1.35 : h + 2.5;
    for (let i = 0; i < walkables.length; i++) {
      const w = walkables[i];
      if (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ) {
        const sy = evaluateWalkableSurfaceY(w, x, z);
        if (sy <= maxStepY && sy > h) {
          h = sy;
        }
      }
    }
    return h;
  };

  // Interactive 3D Parcel Lot Outlines + Front-Door Road Orientation Arrow
  const lotsOverlayGroup = new THREE.Group();
  lotsOverlayGroup.name = 'PersonalCityLotsOverlay';
  lotsOverlayGroup.visible = false;
  group.add(lotsOverlayGroup);

  const freeBorderMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.45 });
  const occupiedBorderMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.28 });
  const selectedBorderMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 });
  const selectedFillMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.16 });
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.1,
    roughness: 0.25,
  });

  const lotVisuals = new Map<string, { borderMeshes: THREE.Mesh[]; fillMesh: THREE.Mesh }>();
  for (const lot of PERSONAL_CITY_BLOCKS) {
    const lotGrp = new THREE.Group();
    lotGrp.position.set(lot.x, 0.04, lot.z);
    const w = lot.halfW * 2;
    const d = lot.halfD * 2;
    const t = 0.28;
    const topBar = new THREE.Mesh(new THREE.PlaneGeometry(w, t), freeBorderMat);
    topBar.rotation.x = -Math.PI / 2;
    topBar.position.set(0, 0, -lot.halfD + t * 0.5);
    const botBar = topBar.clone();
    botBar.position.set(0, 0, lot.halfD - t * 0.5);
    const leftBar = new THREE.Mesh(new THREE.PlaneGeometry(t, d), freeBorderMat);
    leftBar.rotation.x = -Math.PI / 2;
    leftBar.position.set(-lot.halfW + t * 0.5, 0, 0);
    const rightBar = leftBar.clone();
    rightBar.position.set(lot.halfW - t * 0.5, 0, 0);

    const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.6, d - 0.6), selectedFillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.y = -0.005;
    fillMesh.visible = false;

    lotGrp.add(topBar, botBar, leftBar, rightBar, fillMesh);
    lotsOverlayGroup.add(lotGrp);
    lotVisuals.set(lot.id, { borderMeshes: [topBar, botBar, leftBar, rightBar], fillMesh });
  }

  // Glowing 3D Arrow indicating where the selected lot's front door will face (toward nearest road!)
  const selectedArrowGroup = new THREE.Group();
  selectedArrowGroup.visible = false;
  const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 3.2), arrowMat);
  arrowShaft.position.set(0, 0.12, 1.8);
  const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.8, 4), arrowMat);
  arrowTip.rotation.x = Math.PI / 2;
  arrowTip.rotation.y = Math.PI / 4;
  arrowTip.position.set(0, 0.14, 4.1);
  selectedArrowGroup.add(arrowShaft, arrowTip);
  lotsOverlayGroup.add(selectedArrowGroup);

  let currentSelectedLotId: string | null = null;
  let lastPlacedObjectsRef: CityBuildObject[] = [];

  const refreshLotVisuals = (lotId: string | null, objects: CityBuildObject[]) => {
    for (const lot of PERSONAL_CITY_BLOCKS) {
      const vis = lotVisuals.get(lot.id);
      if (!vis) continue;
      const isSelected = lot.id === lotId;
      const isOccupied = objects.some(
        (o) =>
          o.kind !== 'road_segment' &&
          o.kind !== 'street_lamp' &&
          Math.abs(o.x - lot.x) < lot.halfW * 0.85 &&
          Math.abs(o.z - lot.z) < lot.halfD * 0.85
      );
      const targetMat = isSelected ? selectedBorderMat : isOccupied ? occupiedBorderMat : freeBorderMat;
      for (const bm of vis.borderMeshes) {
        bm.material = targetMat;
      }
      vis.fillMesh.visible = isSelected;
    }

    const activeLot = lotId ? PERSONAL_CITY_BLOCKS.find((l) => l.id === lotId) : null;
    if (activeLot) {
      const yaw = getPersonalCityRoadFacingYaw(activeLot.x, activeLot.z, objects);
      selectedArrowGroup.position.set(activeLot.x, 0.08, activeLot.z);
      selectedArrowGroup.rotation.y = yaw;
      selectedArrowGroup.visible = true;
    } else {
      selectedArrowGroup.visible = false;
    }
  };

  const setSelectedLot = (lotId: string | null, objects?: CityBuildObject[]) => {
    currentSelectedLotId = lotId;
    if (objects) lastPlacedObjectsRef = objects;
    refreshLotVisuals(currentSelectedLotId, lastPlacedObjectsRef);
  };

  const setBuilderOverlayVisible = (visible: boolean) => {
    lotsOverlayGroup.visible = visible;
    if (visible) {
      refreshLotVisuals(currentSelectedLotId, lastPlacedObjectsRef);
    }
  };

  const baseCollidersCount = colliders.length;
  const baseZonesCount = interactZones.length;
  const placedObjectsGroup = new THREE.Group();
  placedObjectsGroup.name = 'PersonalCityPlacedObjects';
  group.add(placedObjectsGroup);

  const syncPlacedObjects = (objects: CityBuildObject[]) => {
    lastPlacedObjectsRef = objects;
    while (placedObjectsGroup.children.length > 0) {
      placedObjectsGroup.remove(placedObjectsGroup.children[0]);
    }
    colliders.length = baseCollidersCount;
    interactZones.length = baseZonesCount;
    walkables.length = 0;
    interiors.length = 0;
    elevators.length = 0;

    for (const obj of objects) {
      const built = createPersonalCityObjectMesh(obj, objects);
      if (built.worldPositioned) {
        placedObjectsGroup.add(built.group);
      } else {
        built.group.position.set(obj.x, 0, obj.z);
        built.group.rotation.y = obj.rotY || 0;
        placedObjectsGroup.add(built.group);
        if (built.halfW > 0 && built.halfD > 0) {
          colliders.push({
            minX: obj.x - built.halfW,
            maxX: obj.x + built.halfW,
            minZ: obj.z - built.halfD,
            maxZ: obj.z + built.halfD,
            maxY: built.height,
          });
        }
      }

      if (built.colliders) {
        for (const c of built.colliders) colliders.push(c);
      }
      if (built.walkables) {
        for (const w of built.walkables) walkables.push(w);
      }
      if (built.interiors) {
        for (const room of built.interiors) interiors.push(room);
      }
      if (built.interactZones) {
        for (const z of built.interactZones) interactZones.push(z);
      }
      if (built.elevator) {
        elevators.push(built.elevator);
      }
    }

    refreshLotVisuals(currentSelectedLotId, objects);
  };

  return {
    group,
    placedObjectsGroup,
    colliders,
    walkables,
    interiors,
    elevators,
    interactZones,
    bounds: {
      minX: -120,
      maxX: 120,
      minZ: -120,
      maxZ: 120,
    },
    getGroundHeight,
    syncPlacedObjects,
    setSelectedLot,
    setBuilderOverlayVisible,
  };
}

interface BuiltPersonalCityObject {
  group: THREE.Group;
  halfW: number;
  halfD: number;
  height: number;
  worldPositioned?: boolean;
  colliders?: ColliderBox[];
  walkables?: WalkableSurface[];
  interiors?: InteriorBounds[];
  interactZones?: InteractZone[];
  elevator?: ElevatorDef;
}

function createPersonalCityObjectMesh(
  obj: CityBuildObject,
  allObjects: CityBuildObject[]
): BuiltPersonalCityObject {
  const g = new THREE.Group();
  const lvl = Math.max(1, Math.min(5, Math.floor(obj.level || 1)));
  // Always orient placed buildings' front doorways toward the nearest road if rotY isn't explicitly aimed or needs consistency
  const yaw = typeof obj.rotY === 'number' ? obj.rotY : getPersonalCityRoadFacingYaw(obj.x, obj.z, allObjects);

  switch (obj.kind) {
    case 'road_segment': {
      const asphalt = getPBRMat('asphalt', 0x2c3340, 0.88, 0.05);
      const curbMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
      const dashMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
      const width = 8.4 + (lvl - 1) * 1.2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 12.0), asphalt);
      slab.position.y = 0.07;
      slab.receiveShadow = true;
      g.add(slab);
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 12.0), curbMat);
        curb.position.set(side * (width / 2 + 0.2), 0.09, 0);
        g.add(curb);
      }
      for (const dz of [-3.5, 0, 3.5]) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 2.0), dashMat);
        dash.position.set(0, 0.15, dz);
        g.add(dash);
      }
      return { group: g, halfW: 0, halfD: 0, height: 0.2 };
    }

    case 'street_lamp': {
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 });
      const glowMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.5 + lvl * 0.25,
        roughness: 0.2,
      });
      const h = 4.8 + (lvl - 1) * 0.6;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, h, 8), poleMat);
      pole.position.y = h / 2;
      pole.castShadow = true;
      g.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), poleMat);
      arm.position.set(0.6, h - 0.12, 0);
      g.add(arm);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.34), glowMat);
      lamp.position.set(1.15, h - 0.22, 0);
      g.add(lamp);
      return { group: g, halfW: 0.45, halfD: 0.45, height: h };
    }

    case 'park_fountain': {
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.15,
        metalness: 0.2,
        emissive: 0x0284c7,
        emissiveIntensity: 0.3,
      });
      const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.9 });
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.9, 0.22, 16), stoneMat);
      pad.position.y = 0.11;
      pad.receiveShadow = true;
      g.add(pad);
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, 0.7, 16), stoneMat);
      basin.position.y = 0.52;
      g.add(basin);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.5, 16), waterMat);
      pool.position.y = 0.65;
      g.add(pool);
      const spireH = 1.6 + lvl * 0.45;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.65, spireH, 10), stoneMat);
      spire.position.y = 0.8 + spireH / 2;
      g.add(spire);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), waterMat);
      crown.position.y = 0.95 + spireH;
      g.add(crown);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 6), hedgeMat);
        bush.position.set(Math.cos(ang) * 4.4, 0.8, Math.sin(ang) * 4.4);
        g.add(bush);
      }
      return { group: g, halfW: 3.4, halfD: 3.4, height: spireH + 1.4 };
    }

    // =========================================================================
    // KOTA UTAMA RESIDENTIAL HOUSES (Lantai 1, Lantai 2, Lantai 3)
    // =========================================================================
    case 'house_cozy':
    case 'house_small':
    case 'house_medium': {
      const palette =
        obj.kind === 'house_small'
          ? { wall: 0xfde68a, roof: 0xb91c1c, accent: 0x7c2d12, w: 9.4, d: 8.4, label: 'Rumah Sederhana 1 Lt' }
          : obj.kind === 'house_medium'
          ? { wall: 0xe0f2fe, roof: 0x0369a1, accent: 0x1e3a8a, w: 10.6, d: 9.4, label: 'Rumah Keluarga 1 Lt' }
          : { wall: 0xfef3c7, roof: 0xc2410c, accent: 0x78350f, w: 10.0, d: 9.0, label: 'Rumah Hangat 1 Lt' };
      const res = buildKotaUtamaResidentialHouse({
        id: `pc_${obj.objectId}`,
        x: obj.x,
        y: 0,
        z: obj.z,
        rotY: yaw,
        floors: 1,
        width: palette.w,
        depth: palette.d,
        wallColor: palette.wall,
        roofColor: palette.roof,
        accentColor: palette.accent,
        houseLabel: palette.label,
      });
      return {
        group: res.group,
        halfW: res.halfW,
        halfD: res.halfD,
        height: res.height,
        worldPositioned: true,
        colliders: res.colliders,
        walkables: res.walkables,
        interiors: res.interiors,
        interactZones: res.interactZones,
      };
    }

    case 'house_2f':
    case 'villa_modern': {
      const isVilla = obj.kind === 'villa_modern';
      const res = buildKotaUtamaResidentialHouse({
        id: `pc_${obj.objectId}`,
        x: obj.x,
        y: 0,
        z: obj.z,
        rotY: yaw,
        floors: 2,
        width: isVilla ? 11.2 : 10.6,
        depth: isVilla ? 9.6 : 9.4,
        wallColor: isVilla ? 0xf1f5f9 : 0xfef3c7,
        roofColor: isVilla ? 0x0f766e : 0xb45309,
        accentColor: isVilla ? 0x134e4a : 0x78350f,
        houseLabel: isVilla ? 'Vila Modern 2 Lantai' : 'Rumah Kota 2 Lantai',
      });
      return {
        group: res.group,
        halfW: res.halfW,
        halfD: res.halfD,
        height: res.height,
        worldPositioned: true,
        colliders: res.colliders,
        walkables: res.walkables,
        interiors: res.interiors,
        interactZones: res.interactZones,
      };
    }

    case 'house_3f': {
      const res = buildKotaUtamaResidentialHouse({
        id: `pc_${obj.objectId}`,
        x: obj.x,
        y: 0,
        z: obj.z,
        rotY: yaw,
        floors: 3,
        width: 11.0,
        depth: 9.6,
        wallColor: 0xfef2f2,
        roofColor: 0x9f1239,
        accentColor: 0x4c0519,
        houseLabel: 'Rumah Mewah 3 Lantai',
      });
      return {
        group: res.group,
        halfW: res.halfW,
        halfD: res.halfD,
        height: res.height,
        worldPositioned: true,
        colliders: res.colliders,
        walkables: res.walkables,
        interiors: res.interiors,
        interactZones: res.interactZones,
      };
    }

    // =========================================================================
    // KOTA UTAMA APARTMENTS & SKYSCRAPERS (4F, 6F, 8F + Offices/Commercial)
    // =========================================================================
    case 'apt_4f':
    case 'apt_6f':
    case 'apt_8f':
    case 'office_tower': {
      const numFloors =
        obj.kind === 'apt_8f'
          ? 8
          : obj.kind === 'apt_6f'
          ? 6
          : obj.kind === 'apt_4f'
          ? 4
          : 4 + Math.min(3, lvl - 1);
      const width = numFloors >= 8 ? 16.5 : numFloors >= 6 ? 15.5 : 14.5;
      const depth = numFloors >= 8 ? 15.5 : numFloors >= 6 ? 14.5 : 13.5;
      const bodyColor =
        obj.kind === 'office_tower'
          ? 0x1e293b
          : numFloors >= 8
          ? 0x0f172a
          : numFloors >= 6
          ? 0x334155
          : 0x475569;
      const accentColor =
        obj.kind === 'office_tower'
          ? 0xf59e0b
          : numFloors >= 8
          ? 0x0284c7
          : numFloors >= 6
          ? 0x0ea5e9
          : 0x38bdf8;
      const modelVariant =
        obj.kind === 'office_tower'
          ? 'chamfer_prism'
          : numFloors >= 8
          ? 'stepped_spire'
          : numFloors >= 6
          ? 'cantilever_modern'
          : 'standard';
      const title =
        obj.kind === 'office_tower'
          ? 'Menara Perkantoran'
          : `Apartemen Kota ${numFloors} Lt`;
      const sky = createEnterableSkyscraper({
        id: `pc_${obj.objectId}`,
        name: title,
        nameEn: obj.kind === 'office_tower' ? 'Office Tower' : `City Apartment ${numFloors}F`,
        x: obj.x,
        y: 0,
        z: obj.z,
        rotY: yaw,
        width,
        depth,
        numFloors,
        floorHeight: 4.4,
        bodyColor,
        accentColor,
        windowStyle: numFloors >= 8 ? 'panoramic' : numFloors >= 6 ? 'tall_narrow' : 'grid',
        modelVariant,
      });
      return {
        group: sky.group,
        halfW: width * 0.5 + 0.4,
        halfD: depth * 0.5 + 0.4,
        height: numFloors * 4.4 + 2.0,
        worldPositioned: true,
        colliders: sky.colliders,
        walkables: sky.walkables,
        interiors: sky.interiors,
        interactZones: sky.interactZones,
        elevator: sky.elevator,
      };
    }

    case 'hospital_clinic': {
      const floors = 2 + Math.min(2, lvl - 1);
      const sky = createEnterableSkyscraper({
        id: `pc_${obj.objectId}`,
        name: 'Klinik & RS Kota',
        nameEn: 'City Medical Clinic',
        x: obj.x,
        y: 0,
        z: obj.z,
        rotY: yaw,
        width: 14.8,
        depth: 12.8,
        numFloors: floors,
        floorHeight: 4.5,
        bodyColor: 0xf8fafc,
        accentColor: 0xef4444,
        windowStyle: 'grid',
        modelVariant: 'standard',
      });
      const redCrossMat = getPBRMat('pcClinicCross', 0xef4444, 0.3, 0.2, 0xdc2626, 0.65);
      const topY = floors * 4.5 + 1.4;
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.0, 0.24), redCrossMat);
      crossV.position.set(0, topY, 6.45);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, 0.24), redCrossMat);
      crossH.position.set(0, topY, 6.45);
      sky.group.add(crossV, crossH);
      return {
        group: sky.group,
        halfW: 7.6,
        halfD: 6.6,
        height: topY + 1.2,
        worldPositioned: true,
        colliders: sky.colliders,
        walkables: sky.walkables,
        interiors: sky.interiors,
        interactZones: sky.interactZones,
        elevator: sky.elevator,
      };
    }

    case 'shop_mini':
    case 'cafe_plaza':
    default: {
      const isCafe = obj.kind === 'cafe_plaza';
      const floors = 1 + Math.min(2, lvl - 1);
      const sky = createEnterableSkyscraper({
        id: `pc_${obj.objectId}`,
        name: isCafe ? 'Kafe Plaza Kota' : 'Minimarket 24 Jam',
        nameEn: isCafe ? 'City Plaza Cafe' : '24H Minimarket',
        x: obj.x,
        y: 0,
        z: obj.z,
        rotY: yaw,
        width: 11.4,
        depth: 10.2,
        numFloors: floors,
        floorHeight: 4.3,
        bodyColor: isCafe ? 0xfef3c7 : 0xe0f2fe,
        accentColor: isCafe ? 0xd97706 : 0x0284c7,
        windowStyle: 'panoramic',
        modelVariant: isCafe ? 'boutique_cafe' : 'shophouse_ruko',
      });
      return {
        group: sky.group,
        halfW: 5.9,
        halfD: 5.3,
        height: floors * 4.3 + 2.0,
        worldPositioned: true,
        colliders: sky.colliders,
        walkables: sky.walkables,
        interiors: sky.interiors,
        interactZones: sky.interactZones,
        elevator: sky.elevator,
      };
    }
  }
}

