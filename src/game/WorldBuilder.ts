import * as THREE from 'three';
import { ColliderBox, InteractZone } from './types';
import { getPBRMat, createTrainSet } from './AssetBuilder';

export interface TrafficLightGroup {
  intersectionX: number;
  intersectionZ: number;
  nsRed: THREE.MeshStandardMaterial;
  nsYellow: THREE.MeshStandardMaterial;
  nsGreen: THREE.MeshStandardMaterial;
  ewRed: THREE.MeshStandardMaterial;
  ewYellow: THREE.MeshStandardMaterial;
  ewGreen: THREE.MeshStandardMaterial;
  phase: 'NS_GREEN' | 'NS_YELLOW' | 'EW_GREEN' | 'EW_YELLOW';
}

export interface RailwaySystem {
  train: THREE.Group;
  gateArms: THREE.Group[];
  warningLights: THREE.MeshStandardMaterial[];
  isGateClosed: boolean;
  trainX: number;
  railZ: number;
}

export interface WorldContext {
  colliders: ColliderBox[];
  interactZones: InteractZone[];
  trafficLights: TrafficLightGroup[];
  railway: RailwaySystem;
  waterMesh: THREE.Mesh;
  streetLightBulbs: THREE.MeshStandardMaterial[];
  clouds: THREE.Group;
  getGroundHeight: (x: number, z: number) => number;
}

/**
 * Generates the entire Open-World 3D City, Lake, Bridge, Railway, Buildings,
 * Traffic Lights, and Instanced Foliage with zero external file dependencies.
 */
export function buildOpenWorld(scene: THREE.Scene): WorldContext {
  const colliders: ColliderBox[] = [];
  const interactZones: InteractZone[] = [];
  const trafficLights: TrafficLightGroup[] = [];
  const streetLightBulbs: THREE.MeshStandardMaterial[] = [];

  // Ground Height Function (handles the Lake Bridge at x = 60, z in [-62, -18])
  const getGroundHeight = (x: number, z: number): number => {
    // Lake Bridge span: X between 53 and 67, Z between -64 and -16
    if (x >= 53 && x <= 67 && z >= -64 && z <= -16) {
      // Smooth ramp up from -64 to -50, flat deck from -50 to -30, ramp down from -30 to -16
      const maxBridgeHeight = 3.8;
      if (z < -50) {
        const t = (z - -64) / 14;
        return THREE.MathUtils.clamp(t, 0, 1) * maxBridgeHeight;
      } else if (z <= -30) {
        return maxBridgeHeight;
      } else {
        const t = (-16 - z) / 14;
        return THREE.MathUtils.clamp(t, 0, 1) * maxBridgeHeight;
      }
    }
    // Dock over the eastern lake: X between 66 and 86, Z between 18 and 26
    if (x >= 65 && x <= 86 && z >= 18 && z <= 26) {
      return 0.45;
    }
    // Beach Boardwalk along South coast (Z between 108 and 118, X between -60 and 60)
    if (z >= 106 && z <= 118 && x >= -62 && x <= 62) {
      return 0.45;
    }
    // Beach Sand Shoreline slopes down smoothly to sea level (0.05)
    if (z >= 118 && z <= 130 && x >= -85 && x <= 85) {
      const t = (z - 118) / 12;
      return THREE.MathUtils.lerp(0.45, 0.05, t);
    }
    // Shallow Beach Sea Water area for Jetski (Z > 130)
    if (z > 130 && x >= -95 && x <= 95) {
      return 0.02;
    }
    return 0;
  };

  // 1. Base Grass Terrain
  const grassGeo = new THREE.PlaneGeometry(340, 340);
  grassGeo.rotateX(-Math.PI / 2);
  const grassMat = getPBRMat('grass', 0x3f8f4e, 0.9, 0.02);
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.receiveShadow = true;
  scene.add(grassMesh);

  // 2. Eastern Lake Basin & Animated 3D Water (Positioned safely at X = 105, Z = 20)
  // Water basin depression visual shore
  const sandShoreGeo = new THREE.CircleGeometry(42, 36);
  sandShoreGeo.rotateX(-Math.PI / 2);
  const sandMat = getPBRMat('sand', 0xe2c792, 0.85, 0.05);
  const sandShore = new THREE.Mesh(sandShoreGeo, sandMat);
  sandShore.position.set(106, 0.02, 20);
  sandShore.receiveShadow = true;
  scene.add(sandShore);

  // River Channel flowing North under the Bridge at (x=60, z=-40)
  // Road bridge is at X=60, Z=-64 to -16 with bridge deck elevated at Y=1.9-3.8.
  // The river is confined between X=50 and X=130, Z=-46 to -34, at Y=-0.15 (below road level)
  const riverSandGeo = new THREE.PlaneGeometry(70, 16);
  riverSandGeo.rotateX(-Math.PI / 2);
  const riverSand = new THREE.Mesh(riverSandGeo, sandMat);
  riverSand.position.set(95, 0.02, -40);
  scene.add(riverSand);

  const riverWaterGeo = new THREE.PlaneGeometry(68, 12, 16, 4);
  riverWaterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.84,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const riverWater = new THREE.Mesh(riverWaterGeo, waterMat);
  riverWater.position.set(95, 0.04, -40);
  scene.add(riverWater);

  // Main Lake Water (Kept safely east of X=72 so the road at X=60 and X=85 is completely dry!)
  const lakeGeo = new THREE.CircleGeometry(36, 36);
  lakeGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(lakeGeo, waterMat);
  waterMesh.position.set(108, 0.04, 20);
  scene.add(waterMesh);

  // Lake Deep Water Collider - only blocks deep water inside the lake (X > 88, Z in [-10, 50]),
  // completely leaving the roads and bridge free!
  colliders.push({
    minX: 92,
    maxX: 142,
    minZ: -10,
    maxZ: 50,
    tag: 'lake_deep_water',
  });

  // 3. Wooden Fishing Pier / Dock at (75, 22)
  const dockGroup = new THREE.Group();
  const woodMat = getPBRMat('wood', 0x92400e, 0.8, 0.05);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 6.5), woodMat);
  deck.position.set(78, 0.35, 22);
  deck.castShadow = true;
  deck.receiveShadow = true;
  dockGroup.add(deck);

  for (let px = 68; px <= 88; px += 4) {
    for (const pz of [19.2, 24.8]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.4, 8), woodMat);
      post.position.set(px, 0.6, pz);
      post.castShadow = true;
      dockGroup.add(post);
    }
  }
  scene.add(dockGroup);

  interactZones.push({
    id: 'zone_fishing_dock',
    label: 'Dermaga Danau Biru - Tekan MEMANCING / INTERAKSI (E)',
    type: 'fishing',
    x: 78,
    z: 22,
    radius: 9.5,
  });

  // -------------------------------------------------------------
  // 3b. SOUTHERN COASTAL BEACH, PROMENADE & JETSKI MARINA (Z = 110 to 150)
  // Pantai pasir emas, jalan setapak tepi pantai, dermaga mancing, dan arena jetski
  // -------------------------------------------------------------
  const beachGroup = new THREE.Group();

  // 1. Golden Sand Shoreline
  const beachSandGeo = new THREE.PlaneGeometry(190, 24);
  beachSandGeo.rotateX(-Math.PI / 2);
  const beachSandMat = getPBRMat('beachSand', 0xf0c068, 0.9, 0.02);
  const beachSand = new THREE.Mesh(beachSandGeo, beachSandMat);
  beachSand.position.set(0, 0.03, 124);
  beachSand.receiveShadow = true;
  beachGroup.add(beachSand);

  // 2. Coastal Ocean Water Plane
  const oceanWaterGeo = new THREE.PlaneGeometry(192, 42);
  oceanWaterGeo.rotateX(-Math.PI / 2);
  const oceanWaterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.12,
    metalness: 0.18,
    transparent: true,
    opacity: 0.88,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const oceanWater = new THREE.Mesh(oceanWaterGeo, oceanWaterMat);
  oceanWater.position.set(0, 0.04, 142);
  beachGroup.add(oceanWater);

  // Shore Foam / Surf line where ocean meets sand
  const foamGeo = new THREE.PlaneGeometry(190, 2.2);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
  });
  const foamMesh = new THREE.Mesh(foamGeo, foamMat);
  foamMesh.position.set(0, 0.048, 127.5);
  beachGroup.add(foamMesh);

  // 3. Elevated Wooden Boardwalk / Promenade along shore (Z = 112, X = -80 to 80)
  const boardwalkMat = getPBRMat('boardwalk', 0xb45309, 0.75, 0.05);
  const boardwalkDeck = new THREE.Mesh(
    new THREE.BoxGeometry(164, 0.35, 7.5),
    boardwalkMat
  );
  boardwalkDeck.position.set(0, 0.45, 112);
  boardwalkDeck.receiveShadow = true;
  beachGroup.add(boardwalkDeck);

  // Promenade Wooden Railings & Nautical Posts with Lanterns
  for (let bx = -78; bx <= 78; bx += 6) {
    const bPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 1.2, 6),
      woodMat
    );
    bPost.position.set(bx, 1.05, 115.5);
    beachGroup.add(bPost);

    // Warm lantern every 18m
    if (Math.abs(bx) % 18 === 0) {
      const lantern = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.45, 0.35),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xfef08a,
          emissiveIntensity: 1.2,
        })
      );
      lantern.position.set(bx, 1.8, 115.5);
      beachGroup.add(lantern);
    }
  }

  // 4. Beach Fishing Pier extending out into the ocean at X = 0 (Z = 114 to 138)
  const beachPier = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.38, 24),
    woodMat
  );
  beachPier.position.set(0, 0.55, 126);
  beachPier.castShadow = true;
  beachPier.receiveShadow = true;
  beachGroup.add(beachPier);

  // Pier support posts into the seabed
  for (let pz = 116; pz <= 138; pz += 4.5) {
    for (const px of [-2.8, 2.8]) {
      const pierPost = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.22, 1.8, 8),
        woodMat
      );
      pierPost.position.set(px, 0.3, pz);
      pierPost.castShadow = true;
      beachGroup.add(pierPost);
    }
  }

  // Pier fishing bench & red lifebuoy ring at the pier head
  const pierBench = new THREE.Mesh(
    new THREE.BoxGeometry(3.5, 0.4, 0.8),
    woodMat
  );
  pierBench.position.set(0, 0.9, 137);
  beachGroup.add(pierBench);

  const lifeBuoy = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.14, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  lifeBuoy.position.set(2.8, 1.2, 137);
  beachGroup.add(lifeBuoy);

  // Beach Fishing Interact Zone
  interactZones.push({
    id: 'zone_beach_fishing',
    label: 'Dermaga Pantai Tropis - Tekan MEMANCING / INTERAKSI (E)',
    type: 'fishing',
    x: 0,
    z: 135,
    radius: 9.0,
  });

  // 5. Tropical Palm Trees along the beach shore
  const palmTrunkGeo = new THREE.CylinderGeometry(0.26, 0.42, 5.5, 6);
  const palmTrunkMat = getPBRMat('palmTrunk', 0x78350f, 0.9, 0.05);
  const palmFrondMat = getPBRMat('palmFrond', 0x16a34a, 0.7, 0.05);

  const palmPositions = [
    { x: -55, z: 122 },
    { x: -38, z: 124 },
    { x: -22, z: 121 },
    { x: 22, z: 121 },
    { x: 42, z: 123 },
    { x: 62, z: 122 },
  ];

  palmPositions.forEach((pos, pIdx) => {
    const palm = new THREE.Group();
    palm.position.set(pos.x, 0, pos.z);

    const trunk = new THREE.Mesh(palmTrunkGeo, palmTrunkMat);
    trunk.position.set(0, 2.75, 0);
    trunk.rotation.z = (pIdx % 2 === 0 ? 0.12 : -0.12);
    trunk.castShadow = true;
    palm.add(trunk);

    // Crown fronds
    for (let f = 0; f < 5; f++) {
      const frond = new THREE.Mesh(
        new THREE.ConeGeometry(1.6, 3.8, 4),
        palmFrondMat
      );
      frond.position.set(0, 5.4, 0);
      frond.rotation.y = (f * Math.PI * 2) / 5;
      frond.rotation.z = Math.PI / 3;
      palm.add(frond);
    }
    beachGroup.add(palm);

    colliders.push({
      minX: pos.x - 0.6,
      maxX: pos.x + 0.6,
      minZ: pos.z - 0.6,
      maxZ: pos.z + 0.6,
      tag: 'palm_tree',
    });
  });

  // 6. Colorful Beach Umbrellas & Sun Loungers
  const beachWhiteMat = getPBRMat('beachWhite', 0xf8fafc, 0.4, 0.05);
  const umbrellaColors = [0xef4444, 0x0284c7, 0xf59e0b, 0x10b981];
  const umbrellaPositions = [
    { x: -30, z: 123 },
    { x: -14, z: 124 },
    { x: 14, z: 124 },
    { x: 32, z: 123 },
  ];

  umbrellaPositions.forEach((up, uIdx) => {
    const umb = new THREE.Group();
    umb.position.set(up.x, 0.05, up.z);

    const uPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6),
      beachWhiteMat
    );
    uPole.position.y = 1.4;
    umb.add(uPole);

    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 1.2, 8),
      getPBRMat(`umb_${uIdx}`, umbrellaColors[uIdx % umbrellaColors.length], 0.6, 0.1)
    );
    canopy.position.y = 2.7;
    canopy.castShadow = true;
    umb.add(canopy);

    // Lounger chair
    const lounger = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.25, 2.1),
      beachWhiteMat
    );
    lounger.position.set(0.8, 0.15, 0.2);
    umb.add(lounger);

    beachGroup.add(umb);
  });

  // 7. Maritime Safety Buoys along water boundary (Z = 146 & X = +/- 92)
  // "mai jetski pantai tapi tidak bisa ketengah krena mapnya membatasi"
  const buoyMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.3,
    metalness: 0.2,
  });
  const buoyWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
  });

  for (let bx = -90; bx <= 90; bx += 10) {
    const buoy = new THREE.Group();
    buoy.position.set(bx, 0.25, 146);
    const bMesh1 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.6, 8), buoyMat);
    const bMesh2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 8), buoyWhiteMat);
    bMesh2.position.y = 0.15;
    buoy.add(bMesh1, bMesh2);
    beachGroup.add(buoy);
  }

  // Lateral buoys on west and east cove limits
  for (let bz = 126; bz <= 146; bz += 8) {
    for (const bx of [-92, 92]) {
      const buoy = new THREE.Group();
      buoy.position.set(bx, 0.25, bz);
      const bMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.6, 8), buoyMat);
      buoy.add(bMesh);
      beachGroup.add(buoy);
    }
  }

  scene.add(beachGroup);

  // Outer Deep Ocean Collider Barrier
  colliders.push({
    minX: -145,
    maxX: 145,
    minZ: 147,
    maxZ: 165,
    tag: 'ocean_boundary_barrier',
  });

  // 4. Road Network with Markings & Zebra Crossings
  const roadMat = getPBRMat('asphalt', 0x1e293b, 0.85, 0.08);
  const sidewalkMat = getPBRMat('sidewalk', 0x94a3b8, 0.8, 0.05);
  const lineWhiteMat = getPBRMat('lineWhite', 0xf8fafc, 0.5, 0.05);
  const lineYellowMat = getPBRMat('lineYellow', 0xfacc15, 0.5, 0.05);

  const createRoadSegment = (
    x: number,
    z: number,
    length: number,
    width: number,
    isNorthSouth: boolean
  ) => {
    const roadGroup = new THREE.Group();
    const w = isNorthSouth ? width : length;
    const d = isNorthSouth ? length : width;

    // Sidewalk base
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w + 2.6, 0.14, d + 2.6), sidewalkMat);
    sw.position.set(x, 0.07, z);
    sw.receiveShadow = true;
    roadGroup.add(sw);

    // Asphalt surface
    const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set(x, 0.16, z);
    rMesh.receiveShadow = true;
    roadGroup.add(rMesh);

    // Dashed Center Line
    const numDashes = Math.max(1, Math.floor(length / 7));
    for (let i = -numDashes / 2; i < numDashes / 2; i++) {
      const dashW = isNorthSouth ? 0.25 : 3.2;
      const dashD = isNorthSouth ? 3.2 : 0.25;
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(dashW, dashD), lineYellowMat);
      dash.rotation.x = -Math.PI / 2;
      const offset = (i + 0.5) * 7;
      dash.position.set(
        isNorthSouth ? x : x + offset,
        0.18,
        isNorthSouth ? z + offset : z
      );
      roadGroup.add(dash);
    }

    scene.add(roadGroup);
  };

  // Main North-South Avenues (inner grid)
  createRoadSegment(-40, 0, 210, 12, true);
  createRoadSegment(0, 0, 210, 12, true);
  createRoadSegment(40, 0, 210, 12, true);

  // Main East-West Streets (inner grid)
  createRoadSegment(0, -40, 180, 12, false);
  createRoadSegment(0, 0, 160, 12, false);
  createRoadSegment(0, 40, 160, 12, false);

  // Eastern Lake Connector & Bridge Approach Road at X = 60
  createRoadSegment(60, -72, 18, 11, true);
  createRoadSegment(60, 12, 56, 11, true);

  // -------------------------------------------------------------
  // RING HIGHWAY (JALAN LINGKAR LUAR KOTA YANG MENYAMBUNG SELURUH UJUNG JALAN)
  // Tidak ada jalan buntu: keliling map dihubungkan oleh Outer Ring Road
  // -------------------------------------------------------------
  // North Outer Ring: Z = -105, membentang dari X = -105 s/d +105
  createRoadSegment(0, -105, 210, 12, false);
  // South Outer Ring: Z = 105, membentang dari X = -105 s/d +105
  createRoadSegment(0, 105, 210, 12, false);
  // West Outer Ring: X = -105, membentang dari Z = -105 s/d +105
  createRoadSegment(-105, 0, 210, 12, true);
  // East Outer Ring: X = 105, membentang dari Z = -105 s/d +105
  createRoadSegment(105, 0, 210, 12, true);

  // Penghubung dari jalan dalam ke Ring Road luar:
  // North extensions
  createRoadSegment(-40, -90, 30, 12, true);
  createRoadSegment(0, -90, 30, 12, true);
  createRoadSegment(40, -90, 30, 12, true);
  // South extensions
  createRoadSegment(-40, 90, 30, 12, true);
  createRoadSegment(0, 90, 30, 12, true);
  createRoadSegment(40, 90, 30, 12, true);
  // West extensions
  createRoadSegment(-90, -40, 30, 12, false);
  createRoadSegment(-90, 0, 30, 12, false);
  createRoadSegment(-90, 40, 30, 12, false);
  // East extensions
  createRoadSegment(85, -40, 40, 12, false);
  createRoadSegment(85, 40, 40, 12, false);

  // -------------------------------------------------------------
  // 2 TEROWONGAN KELUAR KOTA (TUNNEL TO OTHER MAPS)
  // Terowongan 1: West Mountain Tunnel di X = -105 s/d -138, Z = 0
  // Terowongan 2: North Mountain Highway Tunnel di Z = -105 s/d -138, X = 0
  // -------------------------------------------------------------
  const tunnelConcreteMat = getPBRMat('tunnelConc', 0x334155, 0.7, 0.2);
  const tunnelDarkMat = getPBRMat('tunnelDark', 0x020617, 0.9, 0.1);
  const tunnelStripeMat = getPBRMat('tunnelStripe', 0xf59e0b, 0.3, 0.1);

  const createExitTunnel = (
    tx: number,
    tz: number,
    rotationY: number,
    tunnelName: string,
    targetMapLabel: string,
    zoneId: string
  ) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);
    tGroup.rotation.y = rotationY;

    // Road entering tunnel
    const tRoad = new THREE.Mesh(new THREE.PlaneGeometry(12, 34), roadMat);
    tRoad.rotation.x = -Math.PI / 2;
    tRoad.position.set(0, 0.16, -17);
    tGroup.add(tRoad);

    // Mountain hill surrounding tunnel mouth (compact rocky facade)
    const mountainMouth = new THREE.Mesh(
      new THREE.ConeGeometry(18, 16, 8),
      getPBRMat('tunnelMountain', 0x274e31, 0.85, 0.05)
    );
    mountainMouth.position.set(0, 8, -24);
    mountainMouth.scale.set(1.2, 1, 1);
    tGroup.add(mountainMouth);

    // Tunnel Arch Portal Structure
    const portalArch = new THREE.Mesh(
      new THREE.BoxGeometry(18, 8.5, 5),
      tunnelConcreteMat
    );
    portalArch.position.set(0, 4.25, -5);
    portalArch.castShadow = true;
    tGroup.add(portalArch);

    // Tunnel interior black void / portal interior
    const voidBox = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 6.2, 28),
      tunnelDarkMat
    );
    voidBox.position.set(0, 3.1, -19);
    tGroup.add(voidBox);

    // Warning sign above tunnel
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(14, 1.4, 0.4),
      tunnelStripeMat
    );
    signBoard.position.set(0, 7.8, -2.4);
    tGroup.add(signBoard);

    // Barricade at end of tunnel (dead-end gate for current map)
    const barricadeBar = new THREE.Mesh(
      new THREE.BoxGeometry(12, 1.2, 0.8),
      getPBRMat('barricade', 0xef4444, 0.3, 0.1, 0xef4444, 0.6)
    );
    barricadeBar.position.set(0, 1.6, -30);
    tGroup.add(barricadeBar);

    scene.add(tGroup);

    // Interaction zone and collider
    interactZones.push({
      id: zoneId,
      label: `[Terowongan Keluar Kota] ${tunnelName} → Menuju ${targetMapLabel} (Gerbang Antar Map)`,
      type: 'secret_spot',
      x: tx,
      z: tz,
      radius: 9.0,
    });
  };

  // Terowongan 1 (Barat): Menuju "San Fierro & Grand Valley"
  createExitTunnel(
    -112,
    0,
    Math.PI / 2,
    'Terowongan Lembah Barat (West Valley Tunnel)',
    'Kota Metropolitan Sektor B',
    'zone_tunnel_west'
  );
  // Solid collider di ujung terowongan barat
  colliders.push({
    minX: -144,
    maxX: -136,
    minZ: -8,
    maxZ: 8,
    tag: 'tunnel_west_block',
  });

  // Terowongan 2 (Utara): Menuju "Liberty State & Greenfields"
  // Rotasi 0 mengarah ke Utara (keluar kota), menjauh dari rel kereta api di Z = -70
  createExitTunnel(
    0,
    -112,
    0,
    'Terowongan Tol Lintas Utara (North Express Tunnel)',
    'Provinsi Pedesaan Sektor Utara',
    'zone_tunnel_north'
  );
  // Solid collider di ujung terowongan utara
  colliders.push({
    minX: -8,
    maxX: 8,
    minZ: -144,
    maxZ: -136,
    tag: 'tunnel_north_block',
  });

  // Zebra Crossings at central intersections
  const addZebraCrossing = (cx: number, cz: number, isNS: boolean) => {
    for (let s = -4; s <= 4; s += 1.6) {
      const zw = isNS ? 0.8 : 2.8;
      const zd = isNS ? 2.8 : 0.8;
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(zw, zd), lineWhiteMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(
        isNS ? cx + s : cx,
        0.19,
        isNS ? cz : cz + s
      );
      scene.add(stripe);
    }
  };

  const intersections = [
    { x: 0, z: 0 },
    { x: -40, z: 0 },
    { x: 40, z: 0 },
    { x: 0, z: 40 },
    { x: 0, z: -40 },
    // Ring intersections
    { x: -105, z: -105 },
    { x: 105, z: -105 },
    { x: -105, z: 105 },
    { x: 105, z: 105 },
  ];

  intersections.forEach((pt) => {
    addZebraCrossing(pt.x, pt.z - 8.5, true);
    addZebraCrossing(pt.x, pt.z + 8.5, true);
    addZebraCrossing(pt.x - 8.5, pt.z, false);
    addZebraCrossing(pt.x + 8.5, pt.z, false);
  });

  // 5. Elevated 3D Bridge over the River at (X = 60, Z = -64 to -16)
  const bridgeGroup = new THREE.Group();
  const bridgeConcrete = getPBRMat('bridgeConc', 0x64748b, 0.7, 0.2);
  const railGuardMat = getPBRMat('bridgeRail', 0xf59e0b, 0.4, 0.6);

  // North Ramp (-64 to -50)
  const rampLen = Math.hypot(14, 3.8);
  const rampAngle = Math.atan2(3.8, 14);

  const northRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  northRamp.position.set(60, 1.9, -57);
  northRamp.rotation.x = rampAngle;
  bridgeGroup.add(northRamp);

  // Center Deck (-50 to -30)
  const centerDeck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 20.4), roadMat);
  centerDeck.position.set(60, 3.8, -40);
  centerDeck.castShadow = true;
  bridgeGroup.add(centerDeck);

  // South Ramp (-30 to -16)
  const southRamp = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, rampLen), roadMat);
  southRamp.position.set(60, 1.9, -23);
  southRamp.rotation.x = -rampAngle;
  bridgeGroup.add(southRamp);

  // Bridge Guardrails & Suspension Arches
  for (const sideX of [53.6, 66.4]) {
    const railBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.3, 48), railGuardMat);
    railBar.position.set(sideX, 3.2, -40);
    bridgeGroup.add(railBar);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(9.5, 0.35, 10, 24, Math.PI),
      railGuardMat
    );
    arch.rotation.y = Math.PI / 2;
    arch.position.set(sideX, 3.8, -40);
    bridgeGroup.add(arch);

    // Bridge side rail colliders so cars stay safely on the bridge
    colliders.push({
      minX: sideX - 0.5,
      maxX: sideX + 0.5,
      minZ: -64,
      maxZ: -16,
      tag: 'bridge_rail',
    });
  }

  scene.add(bridgeGroup);

  // 6. Traffic Lights at Major Intersections
  const poleMat = getPBRMat('pole', 0x334155, 0.5, 0.7);
  intersections.slice(0, 3).forEach((inter) => {
    const nsRed = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
    const nsYellow = new THREE.MeshStandardMaterial({ color: 0x422006, emissive: 0xfacc15, emissiveIntensity: 0 });
    const nsGreen = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 1.5 });

    const ewRed = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 1.5 });
    const ewYellow = new THREE.MeshStandardMaterial({ color: 0x422006, emissive: 0xfacc15, emissiveIntensity: 0 });
    const ewGreen = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 0 });

    const corners = [
      { dx: -7.5, dz: -7.5, rotY: 0, isNS: true },
      { dx: 7.5, dz: 7.5, rotY: Math.PI, isNS: true },
      { dx: -7.5, dz: 7.5, rotY: Math.PI / 2, isNS: false },
      { dx: 7.5, dz: -7.5, rotY: -Math.PI / 2, isNS: false },
    ];

    corners.forEach((c) => {
      const tlGroup = new THREE.Group();
      tlGroup.position.set(inter.x + c.dx, 0, inter.z + c.dz);
      tlGroup.rotation.y = c.rotY;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.2, 8), poleMat);
      pole.position.y = 2.6;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.16), poleMat);
      arm.position.set(1.1, 4.9, 0);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 0.35), poleMat);
      housing.position.set(2.1, 4.6, 0);

      const rBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), c.isNS ? nsRed : ewRed);
      rBulb.position.set(2.1, 4.95, 0.18);
      const yBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), c.isNS ? nsYellow : ewYellow);
      yBulb.position.set(2.1, 4.6, 0.18);
      const gBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), c.isNS ? nsGreen : ewGreen);
      gBulb.position.set(2.1, 4.25, 0.18);

      tlGroup.add(pole, arm, housing, rBulb, yBulb, gBulb);
      scene.add(tlGroup);
    });

    trafficLights.push({
      intersectionX: inter.x,
      intersectionZ: inter.z,
      nsRed,
      nsYellow,
      nsGreen,
      ewRed,
      ewYellow,
      ewGreen,
      phase: 'NS_GREEN',
    });
  });

  // 7. Northern Railway Track & Crossing Gates (Z = -70)
  const railZ = -70;
  const railGroup = new THREE.Group();
  const gravelBed = new THREE.Mesh(
    new THREE.BoxGeometry(280, 0.18, 4.4),
    getPBRMat('gravel', 0x475569, 0.95, 0.05)
  );
  gravelBed.position.set(0, 0.09, railZ);
  railGroup.add(gravelBed);

  const railSteelMat = getPBRMat('railSteel', 0xcbd5e1, 0.3, 0.85);
  const railBar1 = new THREE.Mesh(new THREE.BoxGeometry(280, 0.14, 0.14), railSteelMat);
  railBar1.position.set(0, 0.24, railZ - 0.9);
  const railBar2 = railBar1.clone();
  railBar2.position.z = railZ + 0.9;
  railGroup.add(railBar1, railBar2);

  // Wooden sleepers via InstancedMesh
  const sleeperGeo = new THREE.BoxGeometry(0.45, 0.12, 2.8);
  const sleeperMesh = new THREE.InstancedMesh(sleeperGeo, woodMat, 110);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 110; i++) {
    dummy.position.set(-135 + i * 2.5, 0.17, railZ);
    dummy.updateMatrix();
    sleeperMesh.setMatrixAt(i, dummy.matrix);
  }
  sleeperMesh.instanceMatrix.needsUpdate = true;
  sleeperMesh.computeBoundingSphere();
  railGroup.add(sleeperMesh);
  scene.add(railGroup);

  // Railway Crossing Gates at X = -40, 0, 40
  const gateArms: THREE.Group[] = [];
  const warningLights: THREE.MeshStandardMaterial[] = [];
  const gateBarMat = getPBRMat('gateRed', 0xef4444, 0.4, 0.2);

  [-40, 0, 40].forEach((roadX) => {
    [
      { gx: roadX - 6.8, gz: railZ + 4.5, dir: 1 },
      { gx: roadX + 6.8, gz: railZ - 4.5, dir: -1 },
    ].forEach((g) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.2, 8), poleMat);
      post.position.set(g.gx, 1.6, g.gz);
      scene.add(post);

      const wMat = new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0xef4444,
        emissiveIntensity: 0.1,
      });
      warningLights.push(wMat);
      const wBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), wMat);
      wBulb.position.set(g.gx, 3.2, g.gz);
      scene.add(wBulb);

      const armPivot = new THREE.Group();
      armPivot.position.set(g.gx, 1.25, g.gz);
      const armBar = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.18, 0.18), gateBarMat);
      armBar.position.set(g.dir * 3.1, 0, 0);
      armPivot.add(armBar);
      // Initially open (raised vertically)
      armPivot.rotation.z = g.dir * (Math.PI / 2.2);
      armPivot.userData = { dir: g.dir };
      scene.add(armPivot);
      gateArms.push(armPivot);
    });
  });

  const train = createTrainSet();
  train.position.set(-150, 0.2, railZ);
  scene.add(train);

  // 7b. Railway Mountain Tunnels at West & East Track Ends (X = -136 and X = +136, Z = -70)
  // Rel kereta api masuk dan keluar melalui terowongan gunung di kedua ujung map agar tidak buntu
  const createRailTunnelPortal = (tx: number, dir: 1 | -1, name: string) => {
    const rGroup = new THREE.Group();
    rGroup.position.set(tx, 0, railZ);

    // Mountain hill around railway portal
    const mountainGeo = new THREE.ConeGeometry(20, 16, 8);
    const mountain = new THREE.Mesh(
      mountainGeo,
      getPBRMat('railMtn', 0x22422c, 0.85, 0.05)
    );
    mountain.position.set(dir * 12, 7.5, 0);
    mountain.scale.set(1.1, 1, 1.4);
    rGroup.add(mountain);

    // Concrete Arch Portal Structure
    const portal = new THREE.Mesh(
      new THREE.BoxGeometry(10, 8.5, 7.8),
      tunnelConcreteMat
    );
    portal.position.set(0, 4.25, 0);
    portal.castShadow = true;
    rGroup.add(portal);

    // Dark void inside portal where train enters/emerges
    const voidBox = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 6.2, 6.6),
      tunnelDarkMat
    );
    voidBox.position.set(dir * 1.5, 3.1, 0);
    rGroup.add(voidBox);

    // Hazard Stripes & Clearance Header above portal
    const stripeHeader = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 1.2, 8.2),
      tunnelStripeMat
    );
    stripeHeader.position.set(0, 7.8, 0);
    rGroup.add(stripeHeader);

    // Red clearance signal lamp
    const signalLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 2.5,
      })
    );
    signalLight.position.set(0, 8.8, 0);
    rGroup.add(signalLight);

    scene.add(rGroup);

    // Boundary collider behind tunnel
    colliders.push({
      minX: dir === 1 ? tx + 2 : tx - 16,
      maxX: dir === 1 ? tx + 16 : tx - 2,
      minZ: railZ - 6,
      maxZ: railZ + 6,
      tag: 'rail_tunnel_end',
    });
  };

  createRailTunnelPortal(-136, -1, 'Terowongan Rel Barat');
  createRailTunnelPortal(136, 1, 'Terowongan Rel Timur');

  // 8. Buildings, Landmarks, Shops, Gas Station, Workshop, Fish Market
  const addBuilding = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    roofColor = 0x1e293b,
    labelColor?: number
  ) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0, z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      getPBRMat('bldg', color, 0.65, 0.15)
    );
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.6, 0.45, d + 0.6),
      getPBRMat('roof', roofColor, 0.5, 0.3)
    );
    roof.position.y = h + 0.22;
    roof.castShadow = true;
    bGroup.add(roof);

    // Lit Windows
    const winMat = getPBRMat('bwin', 0xbae6fd, 0.2, 0.6, 0x38bdf8, 0.25);
    const floors = Math.max(1, Math.floor(h / 3.2));
    for (let f = 0; f < floors; f++) {
      const wy = 2.0 + f * 3.0;
      const winBand = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.12, 1.1, d * 0.78),
        winMat
      );
      winBand.position.y = wy;
      bGroup.add(winBand);
    }

    if (labelColor !== undefined) {
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.75, 0.9, d + 0.3),
        getPBRMat('sign', labelColor, 0.3, 0.2, labelColor, 0.6)
      );
      sign.position.y = Math.min(h - 0.8, 3.8);
      bGroup.add(sign);
    }

    scene.add(bGroup);

    colliders.push({
      minX: x - w / 2 - 0.4,
      maxX: x + w / 2 + 0.4,
      minZ: z - d / 2 - 0.4,
      maxZ: z + d / 2 + 0.4,
      tag: 'building',
    });
  };

  // Downtown Skyscrapers & Commercial Blocks
  addBuilding(-20, 20, 14, 18, 14, 0x3b82f6, 0x1e293b);
  addBuilding(20, 20, 15, 22, 14, 0x6366f1, 0x0f172a);
  addBuilding(20, -20, 14, 15, 14, 0x0284c7, 0x1e293b);

  // Minimarket (Delivery Pickup at -24, -22)
  addBuilding(-24, -22, 12, 5.5, 10, 0xf8fafc, 0x10b981, 0x10b981);
  interactZones.push({
    id: 'zone_minimarket',
    label: 'Minimarket 24 Jam - Tekan INTERAKSI (E) Ambil Paket Barang',
    type: 'delivery_pickup',
    x: -24,
    z: -14,
    radius: 6.5,
  });

  // Bengkel Kota / Auto Workshop (at -22, 56)
  addBuilding(-22, 56, 14, 6.5, 11, 0xf97316, 0x1e293b, 0xf59e0b);
  interactZones.push({
    id: 'zone_workshop',
    label: 'Bengkel Kota - Tekan INTERAKSI (E) Servis Mobil / Antar Barang',
    type: 'workshop',
    x: -22,
    z: 48,
    radius: 7.5,
  });

  // Pom Bensin / Gas Station (at -58, -18)
  const gasCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(11, 0.5, 14),
    getPBRMat('gasRoof', 0xef4444, 0.3, 0.4, 0xef4444, 0.25)
  );
  gasCanopy.position.set(-58, 5.2, -18);
  gasCanopy.castShadow = true;
  scene.add(gasCanopy);
  [-62, -54].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 5.2, 10), poleMat);
    pillar.position.set(px, 2.6, -18);
    scene.add(pillar);
  });
  const pumpIsland = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 2.1, 4.5),
    getPBRMat('pump', 0xfacc15, 0.4, 0.3)
  );
  pumpIsland.position.set(-58, 1.05, -18);
  scene.add(pumpIsland);

  interactZones.push({
    id: 'zone_gas',
    label: 'Pom Bensin Pertamina Mini - Tekan INTERAKSI (E) Isi Bensin ($25)',
    type: 'gas_station',
    x: -55,
    z: -18,
    radius: 7.5,
  });

  // Pasar Ikan / Fish Market near Lake (at 58, 45)
  addBuilding(58, 52, 11, 5.2, 9, 0x06b6d4, 0x0f172a, 0x38bdf8);
  interactZones.push({
    id: 'zone_fish_market',
    label: 'Pasar Ikan Segar - Tekan INTERAKSI (E) Jual Semua Ikan',
    type: 'fish_market',
    x: 58,
    z: 45,
    radius: 7.0,
  });

  // Showroom / Toko Kendaraan (at 22, 56)
  addBuilding(22, 56, 15, 6.8, 11, 0x8b5cf6, 0x0f172a, 0xa855f7);
  interactZones.push({
    id: 'zone_car_shop',
    label: 'Showroom Kendaraan - Tekan INTERAKSI (E) Buka Toko & Spawn Mobil',
    type: 'car_shop',
    x: 22,
    z: 48,
    radius: 7.5,
  });

  // Suburban Houses (South-West & North-West neighborhoods)
  const houseColors = [0xfef08a, 0xfda4af, 0xa7f3d0, 0xbfdbfe, 0xfed7aa];
  const houseCoords = [
    { x: -65, z: 20 },
    { x: -65, z: 45 },
    { x: -65, z: 70 },
    { x: -20, z: -55 },
    { x: 20, z: -55 },
  ];
  houseCoords.forEach((hc, idx) => {
    addBuilding(hc.x, hc.z, 9.5, 4.8, 9.5, houseColors[idx % houseColors.length], 0x991b1b);
  });

  // Hidden Secret Golden Monument in North-West Countryside (-95, -95)
  const monumentGroup = new THREE.Group();
  monumentGroup.position.set(-95, 0, -95);
  const ped = new THREE.Mesh(
    new THREE.BoxGeometry(5, 1.4, 5),
    getPBRMat('ped', 0x334155, 0.6, 0.3)
  );
  ped.position.y = 0.7;
  const obelisk = new THREE.Mesh(
    new THREE.ConeGeometry(1.8, 9, 4),
    getPBRMat('goldMon', 0xf59e0b, 0.15, 0.9, 0xf59e0b, 0.4)
  );
  obelisk.position.y = 5.9;
  obelisk.castShadow = true;
  monumentGroup.add(ped, obelisk);
  scene.add(monumentGroup);

  interactZones.push({
    id: 'zone_secret',
    label: 'Monumen Emas Rahasia! Tekan INTERAKSI (E) Klaim Penemuan',
    type: 'secret_spot',
    x: -95,
    z: -95,
    radius: 8.5,
  });

  // 9. Instanced Low-Poly Trees & Rocks around Parks, Lake & Countryside
  const treeCount = 120;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 2.4, 7);
  const crownGeo = new THREE.ConeGeometry(2.1, 4.8, 7);
  const trunkMat = getPBRMat('trunk', 0x78350f, 0.9, 0.05);
  const crownMat = getPBRMat('crown', 0x15803d, 0.75, 0.05);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  trunkInst.castShadow = true;
  crownInst.castShadow = true;

  let tIdx = 0;
  const isRoadOrLake = (tx: number, tz: number) => {
    // Inner roads
    if (Math.abs(tx) < 10 || Math.abs(tx + 40) < 10 || Math.abs(tx - 40) < 10 || Math.abs(tx - 60) < 10) return true;
    if (Math.abs(tz) < 10 || Math.abs(tz + 40) < 10 || Math.abs(tz - 40) < 10 || Math.abs(tz + 70) < 7) return true;
    // Outer Ring road
    if (Math.abs(tx + 105) < 10 || Math.abs(tx - 105) < 10) return true;
    if (Math.abs(tz + 105) < 10 || Math.abs(tz - 105) < 10) return true;
    // Tunnel entrance corridors
    if (tx <= -100 && Math.abs(tz) < 12) return true;
    if (tz <= -100 && Math.abs(tx) < 12) return true;
    // Lake & River
    if (Math.hypot(tx - 92, tz - 20) < 44) return true;
    if (tx > 35 && tx < 110 && tz > -52 && tz < -28) return true;
    // Check building colliders
    for (const c of colliders) {
      if (tx > c.minX - 2 && tx < c.maxX + 2 && tz > c.minZ - 2 && tz < c.maxZ + 2) return true;
    }
    return false;
  };

  for (let attempt = 0; attempt < 500 && tIdx < treeCount; attempt++) {
    const angle = (attempt * 137.5) * (Math.PI / 180);
    const radius = 28 + (attempt % 115);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    if (isRoadOrLake(tx, tz)) continue;

    const scale = 0.85 + (attempt % 5) * 0.12;
    dummy.position.set(tx, 1.2 * scale, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx, dummy.matrix);

    dummy.position.set(tx, 3.8 * scale, tz);
    dummy.updateMatrix();
    crownInst.setMatrixAt(tIdx, dummy.matrix);

    colliders.push({
      minX: tx - 0.5,
      maxX: tx + 0.5,
      minZ: tz - 0.5,
      maxZ: tz + 0.5,
      tag: 'tree',
    });

    tIdx++;
  }
  trunkInst.count = tIdx;
  crownInst.count = tIdx;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  scene.add(trunkInst, crownInst);

  // 10. Street Lamps along main avenues
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 0.4,
  });
  streetLightBulbs.push(bulbMat);

  for (let sz = -60; sz <= 60; sz += 30) {
    for (const sx of [-7.5, 7.5]) {
      const lamp = new THREE.Group();
      lamp.position.set(sx, 0, sz);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.5, 6), poleMat);
      p.position.y = 2.75;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.4), bulbMat);
      head.position.set(sx < 0 ? 0.3 : -0.3, 5.5, 0);
      lamp.add(p, head);
      scene.add(lamp);
    }
  }

  // 11. Low-Poly Volumetric Clouds in the Sky
  const clouds = new THREE.Group();
  const cloudMat = getPBRMat('cloud', 0xffffff, 0.95, 0.0);
  for (let c = 0; c < 18; c++) {
    const cCluster = new THREE.Group();
    const cx = -140 + (c * 43) % 280;
    const cz = -140 + (c * 67) % 280;
    const cy = 42 + (c % 4) * 5;
    cCluster.position.set(cx, cy, cz);

    const p1 = new THREE.Mesh(new THREE.BoxGeometry(10, 3.2, 6), cloudMat);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(6, 4.2, 5), cloudMat);
    p2.position.set(2, 0.8, 0);
    cCluster.add(p1, p2);
    clouds.add(cCluster);
  }
  scene.add(clouds);

  return {
    colliders,
    interactZones,
    trafficLights,
    railway: {
      train,
      gateArms,
      warningLights,
      isGateClosed: false,
      trainX: -150,
      railZ,
    },
    waterMesh,
    streetLightBulbs,
    clouds,
    getGroundHeight,
  };
}
