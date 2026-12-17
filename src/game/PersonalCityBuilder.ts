import * as THREE from 'three';
import { CityBuildObject, ColliderBox, InteractZone } from './types';
import { getBilingualSignMaterial, getPBRMat } from './AssetBuilder';

export interface PersonalCityContext {
  group: THREE.Group;
  placedObjectsGroup: THREE.Group;
  colliders: ColliderBox[];
  interactZones: InteractZone[];
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  getGroundHeight: (x: number, z: number) => number;
  syncPlacedObjects: (objects: CityBuildObject[]) => void;
}

export const PERSONAL_CITY_SPAWN = {
  x: 0,
  z: -95,
  yaw: 0, // Facing +Z (South into the buildable green valley)
};

export const PERSONAL_CITY_TUNNEL_TRIGGER = {
  maxZ: -121.5,
  halfWidth: 7.4,
};

export const ADVENTURE_TUNNEL_SPAWN_EXIT = {
  x: -104.5,
  z: 72,
  yaw: Math.PI / 2, // Facing +X (East onto Adventure City Western Ring Road)
};

export const ADVENTURE_TUNNEL_TRIGGER = {
  maxX: -140.5,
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

  // Friendly Starter Valley Signboard beside the entrance road
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.2 });
  const welcomeSignGroup = new THREE.Group();
  welcomeSignGroup.position.set(11.5, 0, -76);
  welcomeSignGroup.rotation.y = -0.35;
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), postMat);
  pL.position.set(-2.2, 2.1, 0);
  const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), postMat);
  pR.position.set(2.2, 2.1, 0);
  const board = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.1, 0.22), postMat);
  board.position.set(0, 3.6, 0);
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(5.3, 1.85),
    getBilingualSignMaterial('LEMBAH KOTA PRIBADI', 'LAHAN SIAP BANGUN 240×240m', '#064e3b', '#ecfdf5')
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

  const getGroundHeight = (x: number, z: number): number => {
    // Inside central asphalt road or roundabout plaza
    if (Math.abs(x) <= 4.5 && z >= -134 && z <= 27) return 0.16;
    if (Math.hypot(x, z - 27) <= 9.5) return 0.16;
    // Compacted earth shoulders or tunnel approach
    if (Math.abs(x) <= 8.7 && z >= -134 && z <= 27) return 0.12;
    if (Math.hypot(x, z - 27) <= 14.0) return 0.12;
    return 0.0;
  };

  const baseCollidersCount = colliders.length;
  const placedObjectsGroup = new THREE.Group();
  placedObjectsGroup.name = 'PersonalCityPlacedObjects';
  group.add(placedObjectsGroup);

  const syncPlacedObjects = (objects: CityBuildObject[]) => {
    while (placedObjectsGroup.children.length > 0) {
      placedObjectsGroup.remove(placedObjectsGroup.children[0]);
    }
    colliders.length = baseCollidersCount;

    for (const obj of objects) {
      const built = createPersonalCityObjectMesh(obj);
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
  };

  return {
    group,
    placedObjectsGroup,
    colliders,
    interactZones,
    bounds: {
      minX: -120,
      maxX: 120,
      minZ: -120,
      maxZ: 120,
    },
    getGroundHeight,
    syncPlacedObjects,
  };
}

function createPersonalCityObjectMesh(obj: CityBuildObject): {
  group: THREE.Group;
  halfW: number;
  halfD: number;
  height: number;
} {
  const g = new THREE.Group();
  const lvl = Math.max(1, Math.min(5, Math.floor(obj.level || 1)));
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.2,
    metalness: 0.65,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.25,
  });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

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

    case 'office_tower': {
      const h = 11.0 + lvl * 4.2;
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(10.0, h, 9.2), bodyMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const stories = 2 + lvl;
      for (let s = 0; s < stories; s++) {
        const wy = 2.6 + s * ((h - 3.6) / Math.max(1, stories));
        const band = new THREE.Mesh(new THREE.BoxGeometry(10.18, 1.35, 9.38), glassMat);
        band.position.y = wy;
        g.add(band);
      }
      const crown = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.4, 6.4), trimMat);
      crown.position.y = h + 0.7;
      g.add(crown);
      return { group: g, halfW: 5.1, halfD: 4.7, height: h + 1.5 };
    }

    case 'hospital_clinic': {
      const h = 5.2 + lvl * 1.4;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
      const redCrossMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 0.65,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(11.0, h, 8.6), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(11.15, 1.35, 8.75), glassMat);
      winBand.position.y = h * 0.62;
      g.add(winBand);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.0, 0.22), redCrossMat);
      crossV.position.set(0, h + 1.1, 4.1);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, 0.22), redCrossMat);
      crossH.position.set(0, h + 1.1, 4.1);
      g.add(crossV, crossH);
      return { group: g, halfW: 5.6, halfD: 4.4, height: h + 2.2 };
    }

    case 'shop_mini':
    case 'cafe_plaza': {
      const isCafe = obj.kind === 'cafe_plaza';
      const h = 4.2 + (lvl - 1) * 1.5;
      const wallColor = isCafe ? 0xfef3c7 : 0xe0f2fe;
      const accentColor = isCafe ? 0xd97706 : 0x0284c7;
      const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.8 });
      const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(8.8, h, 7.6), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.65, 1.6), accentMat);
      awning.position.set(0, 3.1, 4.3);
      g.add(awning);
      const storefront = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.16), glassMat);
      storefront.position.set(0, 1.35, 3.82);
      g.add(storefront);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.55, 8.0), accentMat);
      roof.position.y = h + 0.28;
      g.add(roof);
      return { group: g, halfW: 4.5, halfD: 4.0, height: h + 0.6 };
    }

    case 'villa_modern': {
      const h = 4.8 + (lvl - 1) * 1.6;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 });
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.82 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, h, 8.2), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const woodAccent = new THREE.Mesh(new THREE.BoxGeometry(3.4, h - 0.4, 8.36), woodMat);
      woodAccent.position.set(-2.4, h / 2, 0);
      g.add(woodAccent);
      const balcony = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.32, 1.8), trimMat);
      balcony.position.set(1.6, Math.min(h - 1.2, 3.2), 4.6);
      g.add(balcony);
      const win = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.8, 0.18), glassMat);
      win.position.set(1.8, h * 0.58, 4.12);
      g.add(win);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.18), doorMat);
      door.position.set(-2.4, 1.2, 4.18);
      g.add(door);
      return { group: g, halfW: 4.9, halfD: 4.3, height: h + 0.4 };
    }

    case 'house_small': {
      const h = 3.5 + (lvl - 1) * 0.9;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.82 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, h, 6.2), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.3, 4), roofMat);
      roof.position.y = h + 1.15;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      g.add(roof);
      const porch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 1.4), trimMat);
      porch.position.set(0, 0.14, 3.6);
      g.add(porch);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.1, 0.16), doorMat);
      door.position.set(0, 1.05, 3.12);
      g.add(door);
      for (const sx of [-1.9, 1.9]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.16), glassMat);
        win.position.set(sx, 1.9, 3.12);
        g.add(win);
      }
      return { group: g, halfW: 3.6, halfD: 3.4, height: h + 2.3 };
    }

    case 'house_medium': {
      const h = 4.2 + (lvl - 1) * 1.1;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.78 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.75 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(9.2, h, 7.6), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(3.6, h * 0.85, 5.2), trimMat);
      wing.position.set(4.8, (h * 0.85) / 2, 0.6);
      wing.castShadow = true;
      g.add(wing);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 2.6, 4), roofMat);
      roof.position.y = h + 1.3;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      g.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 0.18), doorMat);
      door.position.set(-1.0, 1.1, 3.82);
      g.add(door);
      for (const sx of [-3.0, 1.5]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.4, 0.18), glassMat);
        win.position.set(sx, 2.1, 3.82);
        g.add(win);
      }
      return { group: g, halfW: 5.5, halfD: 4.0, height: h + 2.6 };
    }

    case 'house_2f': {
      const floorH = 3.4 + (lvl - 1) * 0.45;
      const h = floorH * 2;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.74 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.68 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(9.4, h, 8.2), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.35, 8.6), accentMat);
      slab.position.y = floorH;
      g.add(slab);
      const balcony = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.28, 1.8), trimMat);
      balcony.position.set(0, floorH + 0.15, 4.6);
      g.add(balcony);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.5, 8.6), accentMat);
      roof.position.y = h + 0.25;
      g.add(roof);
      for (let f = 0; f < 2; f++) {
        const wy = 1.9 + f * floorH;
        for (const sx of [-2.6, 2.6]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 0.18), glassMat);
          win.position.set(sx, wy, 4.12);
          g.add(win);
        }
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.3, 0.18), doorMat);
      door.position.set(0, 1.15, 4.14);
      g.add(door);
      return { group: g, halfW: 4.9, halfD: 4.4, height: h + 0.6 };
    }

    case 'house_3f': {
      const floorH = 3.2 + (lvl - 1) * 0.35;
      const h = floorH * 3;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xfef2f2, roughness: 0.72 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.65 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, h, 8.4), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      for (let f = 1; f <= 3; f++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.28, 8.7), accentMat);
        band.position.y = f * floorH;
        g.add(band);
      }
      for (let f = 0; f < 3; f++) {
        const wy = 1.8 + f * floorH;
        const winBand = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.35, 0.18), glassMat);
        winBand.position.set(0, wy, 4.22);
        g.add(winBand);
      }
      const penthouse = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.5, 5.2), trimMat);
      penthouse.position.y = h + 0.75;
      g.add(penthouse);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.3, 0.2), doorMat);
      door.position.set(0, 1.15, 4.24);
      g.add(door);
      return { group: g, halfW: 5.0, halfD: 4.5, height: h + 1.6 };
    }

    case 'apt_4f':
    case 'apt_6f':
    case 'apt_8f': {
      const floors = obj.kind === 'apt_8f' ? 8 : obj.kind === 'apt_6f' ? 6 : 4;
      const floorH = 3.15;
      const h = floors * floorH + (lvl - 1) * 1.1;
      const width = floors >= 8 ? 12.2 : floors >= 6 ? 11.2 : 10.4;
      const depth = floors >= 8 ? 10.2 : 9.4;
      const bodyColor = floors >= 8 ? 0x1e293b : floors >= 6 ? 0x334155 : 0x475569;
      const accentColor = floors >= 8 ? 0x0284c7 : floors >= 6 ? 0x0ea5e9 : 0x38bdf8;
      const wallMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.52, metalness: 0.25 });
      const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4, metalness: 0.35 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(width, h, depth), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      for (let f = 0; f < floors; f++) {
        const wy = 2.0 + f * floorH;
        const winBand = new THREE.Mesh(new THREE.BoxGeometry(width + 0.18, 1.35, depth + 0.18), glassMat);
        winBand.position.y = wy;
        g.add(winBand);
        if (f > 0 && f % 2 === 0) {
          const balcony = new THREE.Mesh(new THREE.BoxGeometry(width * 0.65, 0.24, 1.1), trimMat);
          balcony.position.set(0, wy - 0.78, depth / 2 + 0.45);
          g.add(balcony);
        }
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.4, 2.2), accentMat);
      canopy.position.set(0, 3.0, depth / 2 + 0.9);
      g.add(canopy);
      const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 1.2, depth * 0.72), accentMat);
      roofCrown.position.y = h + 0.6;
      g.add(roofCrown);
      return { group: g, halfW: width / 2 + 0.2, halfD: depth / 2 + 0.6, height: h + 1.3 };
    }

    case 'house_cozy':
    default: {
      const h = 3.8 + (lvl - 1) * 1.3;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.84 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.82 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(7.6, h, 6.8), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.8, 2.6, 4), roofMat);
      roof.position.y = h + 1.3;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      g.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 0.16), doorMat);
      door.position.set(0, 1.1, 3.42);
      g.add(door);
      for (const sx of [-2.2, 2.2]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 0.16), glassMat);
        win.position.set(sx, 2.0, 3.42);
        g.add(win);
      }
      return { group: g, halfW: 3.9, halfD: 3.5, height: h + 2.6 };
    }
  }
}

